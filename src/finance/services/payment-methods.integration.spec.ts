import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { LocalIdCounter } from '../../members/entities/local-id-counter.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { Member } from '../../members/entities/member.entity';
import { LocalIdService } from '../../members/services/local-id.service';
import { MembersService } from '../../members/services/members.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { AttachPaymentMethodDto } from '../dto/attach-payment-method.dto';
import { CreditNote } from '../entities/credit-note.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { Invoice } from '../entities/invoice.entity';
import { PaymentDispatchAttempt } from '../entities/payment-dispatch-attempt.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentProviderObservation } from '../entities/payment-provider-observation.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { Payment } from '../entities/payment.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { recordingHttpClient } from './__fixtures__/recording-http-client';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentsService } from './payments.service';
import { ProviderDispatchService } from './provider-dispatch.service';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { TaxRatesService } from './tax-rates.service';

const integration = process.env.RUN_DB_INTEGRATION === '1' && process.env.DB_DATABASE === 'gym_test_wp04f2'
  ? describe : describe.skip;
const writerNames = ['wp04f2-writer-a', 'wp04f2-writer-b'];

function source(applicationName: string): DataSource {
  return new DataSource({
    ...AppDataSource.options,
    extra: { application_name: applicationName, statement_timeout: 10_000 },
  });
}

function dto(label: string): AttachPaymentMethodDto {
  return {
    stripe_customer_id: 'cus_wp04f2', stripe_payment_method_id: `pm_${label}`, card_brand: 'visa', card_last4: '4242',
  };
}

function services(writer: DataSource, organizationId: string) {
  const tenant = { getCurrentOrganizationId: async () => organizationId } as TenantContextService;
  const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
  const outbox = new OutboxService(repo(OutboxEntity));
  const members = new MembersService(repo(Member), repo(MemberProfile), writer,
    new LocalIdService(repo(LocalIdCounter), writer), tenant, outbox);
  return { methods: new PaymentMethodsService(repo(PaymentMethod), tenant, members), tenant, repo, outbox };
}

integration('WP-04F2 saved default integrity (synthetic PostgreSQL)', () => {
  let writerA: DataSource;
  let writerB: DataSource;
  let observer: DataSource;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' || !process.env.DB_PORT || !process.env.DB_USERNAME ||
        process.env.DB_PASSWORD === undefined) {
      throw new Error('WP-04F2 requires an owned PostgreSQL database with explicit loopback connection settings');
    }
    writerA = await source(writerNames[0]).initialize();
    writerB = await source(writerNames[1]).initialize();
    observer = await source('wp04f2-observer').initialize();
    const [{ count }] = await observer.query('SELECT count(*)::int FROM typeorm_migrations');
    expect(count).toBe(66);
  });

  afterAll(async () => {
    for (const connection of [writerA, writerB, observer]) {
      if (connection?.isInitialized) await connection.destroy();
    }
  });

  async function seed() {
    const organization = await observer.getRepository(Organization).save({
      name: 'Default-method fixture', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    const branch = await observer.getRepository(Branch).save({
      organization_id: organization.id, name: 'Fixture branch', address: 'Fixture street', phone: '5550100',
    });
    const member = await observer.getRepository(Member).save({
      organization_id: organization.id, branch_id: branch.id, local_id: 1, global_uuid: randomUUID(),
      first_name: 'Synthetic', last_name: 'Member',
    });
    const scope = { organization_id: organization.id, member_id: member.id };
    const first = services(writerA, organization.id);
    const second = services(writerB, organization.id);
    const list = () => observer.getRepository(PaymentMethod).find({ where: scope, order: { id: 'ASC' } });
    return { organization, branch, member, scope, first, second, list };
  }

  async function waitForWriters(): Promise<void> {
    const deadline = Date.now() + 4_000;
    do {
      const blocked: { application_name: string }[] = await observer.query(
        `SELECT application_name FROM pg_stat_activity
         WHERE datname = current_database() AND application_name = ANY($1::text[])
           AND cardinality(pg_blocking_pids(pid)) > 0 ORDER BY application_name`, [writerNames],
      );
      if (blocked.map((row) => row.application_name).join() === writerNames.join()) return;
      await delay(20);
    } while (Date.now() < deadline);
    throw new Error('Both default writers must wait on a real PostgreSQL lock');
  }

  it.each([false, true])('serializes competing attachments with an existing default: %s', async (hasDefault) => {
    const fixture = await seed();
    const { member, organization, first, second, list } = fixture;
    if (hasDefault) await first.methods.attachPaymentMethod(member.id, dto('original'));
    const before = await list();
    const lock = observer.createQueryRunner();
    await lock.connect();
    let results: Promise<PromiseSettledResult<PaymentMethod>[]> | undefined;
    try {
      await lock.startTransaction();
      await lock.manager.getRepository(Member).findOneOrFail({
        where: { id: member.id, organization_id: organization.id }, lock: { mode: 'for_no_key_update' },
      });
      results = Promise.allSettled([
        first.methods.attachPaymentMethod(member.id, dto('first')),
        second.methods.attachPaymentMethod(member.id, dto('second')),
      ]);
      await waitForWriters();
      expect(await list()).toEqual(before);
    } finally {
      if (lock.isTransactionActive) await lock.rollbackTransaction();
      await lock.release();
      await results;
    }
    expect(await results).toEqual([
      { status: 'fulfilled', value: expect.objectContaining({ stripe_payment_method_id: 'pm_first', is_default: true }) },
      { status: 'fulfilled', value: expect.objectContaining({ stripe_payment_method_id: 'pm_second', is_default: true }) },
    ]);
    const after = await list();
    expect(after.map((row) => row.stripe_payment_method_id).sort()).toEqual(
      hasDefault ? ['pm_first', 'pm_original', 'pm_second'] : ['pm_first', 'pm_second'],
    );
    expect(after.filter((row) => row.is_default)).toEqual([
      expect.objectContaining({ stripe_payment_method_id: expect.stringMatching(/^pm_(first|second)$/) }),
    ]);
  });

  it('preserves the committed default and method history when inserting a duplicate fails', async () => {
    const { member, first, second, list } = await seed();
    await first.methods.attachPaymentMethod(member.id, dto('older'));
    const original = await first.methods.attachPaymentMethod(member.id, dto('current'));
    const before = await list();
    await expect(second.methods.attachPaymentMethod(member.id, dto('older'))).rejects.toMatchObject({
      driverError: { code: '23505', constraint: 'UQ_finance_payment_methods_org_member_provider' },
    });
    expect(await list()).toEqual(before);
    expect(await first.methods.getDefaultPaymentMethod(member.id)).toMatchObject({ id: original.id });
  });

  it('cannot replace a foreign tenant default or attach a method to a foreign member', async () => {
    const tenant = await seed();
    const foreign = await seed();
    await tenant.first.methods.attachPaymentMethod(tenant.member.id, dto('tenant'));
    await foreign.first.methods.attachPaymentMethod(foreign.member.id, dto('foreign'));
    const before = [await tenant.list(), await foreign.list()];
    await expect(tenant.first.methods.attachPaymentMethod(foreign.member.id, dto('refused')))
      .rejects.toThrow('Member not found');
    expect([await tenant.list(), await foreign.list()]).toEqual(before);
  });

  it('keeps a prepared binding frozen after the default changes and refuses dispatch', async () => {
    const { member, branch, organization, scope, first, second } = await seed();
    const { methods, repo, tenant, outbox } = first;
    const original = await methods.attachPaymentMethod(member.id, dto('frozen'));
    const invoice = await observer.getRepository(Invoice).save({
      ...scope, branch_id: branch.id, invoice_number: 'F2-fixture', status: 'sent', currency: 'USD',
      subtotal: '10.00', total_amount: '10.00', tax_amount: '0.00', invoice_date: new Date(), due_date: new Date(),
    });
    const directory = await mkdtemp(join(tmpdir(), 'wp04f2-synthetic-authority-'));
    try {
      const config = new ConfigService({
        STRIPE_ACCOUNT_ID: 'acct_wp04f2', STRIPE_ENVIRONMENT: 'test', STRIPE_SECRET_KEY: 'sk_test_synthetic',
      });
      const recording = recordingHttpClient([]);
      const gateway = new StripePaymentGatewayAdapter(config, recording.client);
      const charge = jest.spyOn(gateway, 'charge');
      const supervisor = await SyntheticProviderSupervisor.start(observer, directory);
      const dispatcher = new ProviderDispatchService(writerA, config, gateway, supervisor.service());
      const invoices = new InvoicesService(
        repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
        writerA, tenant, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writerA),
        new TaxRatesService(repo(TaxRate), tenant),
      );
      const payments = new PaymentsService(repo(Payment), repo(Invoice), writerA, tenant, outbox, invoices,
        methods, gateway, dispatcher);
      const payment = await writerA.transaction(manager => payments.prepareRenewalPayment(manager,
        manager.getRepository(Payment).create({
          ...scope, branch_id: branch.id, invoice_id: invoice.id, amount: '10.00', status: 'pending',
          payment_method: 'card', operation_kind: 'renewal', payment_date: new Date(), idempotency_key: randomUUID(),
        }),
      ));
      const paymentWhere = { id: payment.id, organization_id: organization.id };
      const bindingWhere = { payment_id: payment.id, organization_id: organization.id };
      const snapshot = async () => {
        const binding = await observer.getRepository(PaymentProviderOperation).findOneByOrFail(bindingWhere);
        const evidenceWhere = { provider_operation_id: binding.id, organization_id: organization.id };
        return {
          binding,
          payment: await observer.getRepository(Payment).findOneByOrFail(paymentWhere),
          invoice: await observer.getRepository(Invoice).findOneByOrFail({ id: invoice.id, organization_id: organization.id }),
          attempts: await observer.getRepository(PaymentDispatchAttempt).countBy(evidenceWhere),
          observations: await observer.getRepository(PaymentProviderObservation).countBy(evidenceWhere),
          events: await observer.getRepository(OutboxEntity).countBy({ correlationId: invoice.id }),
        };
      };
      const before = await snapshot();
      expect(before.binding).toMatchObject({ state: 'prepared', provider_key: payment.idempotency_key,
        request_identity: { paymentMethod: original.stripe_payment_method_id } });
      const replacement = await second.methods.attachPaymentMethod(member.id, dto('replacement'));
      expect(await methods.getDefaultPaymentMethodForOrganization(member.id, organization.id)).toMatchObject({ id: replacement.id });
      expect(await snapshot()).toEqual(before);
      const warning = jest.spyOn(dispatcher['logger'], 'warn').mockImplementation(() => undefined);
      expect(await payments.attemptWithSavedMethod(payment)).toMatchObject({ status: 'pending', retryCount: 0 });
      expect(warning).toHaveBeenCalledWith(expect.objectContaining({ code: 'request_conflict', paymentId: payment.id }));
      expect(charge).not.toHaveBeenCalled();
      expect(recording.invocations).toEqual([]);
      expect(await snapshot()).toEqual(before);
    } finally {
      jest.restoreAllMocks();
      await rm(directory, { recursive: true });
    }
  });
});
