import { ConfigService } from '@nestjs/config';
import { PAYMENT_GATEWAY, UnavailablePaymentGateway } from './payment-gateway.port';
import { ProviderDispatchService } from './provider-dispatch.service';
import { preparePre66History, seedPre66History } from './__fixtures__/provider-crash-child';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { Member } from '../../members/entities/member.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { CreditNote } from '../entities/credit-note.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { Refund } from '../entities/refund.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { CreditNotesService } from './credit-notes.service';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { TaxRatesService } from './tax-rates.service';

const database = process.env.DB_DATABASE ?? '';
const baseline = database === 'gym_test_wp04b_baseline';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_wp04b_(?:baseline|manual(?:_[a-f0-9]{24})?|controls)$/.test(database) ? describe : describe.skip;
const writerName = 'wp04b-settlement';
const paymentDate = '2020-02-03T04:05:06.000Z';
const repositories = [
  Invoice, InvoiceItem, InvoiceNumberCounter, Payment, CreditNote, TaxLine, TaxRate, Refund, OutboxEntity, Branch,
  IdentityUser, IdentityRole, IdentityPermission, IdentityUserRole, IdentityRolePermission, IdentityUserOrganization,
];
type Scope = { org: string; member: string; branch: string; invoice: string };

function barrier() {
  let release!: () => void;
  const reached = new Promise<void>(resolve => { release = resolve; });
  return { reached, release };
}

integration('WP-04B manual payments on PostgreSQL', () => {
  let observer: DataSource;
  let writer: DataSource;
  let module: TestingModule;
  let invoices: InvoicesService;
  let payments: PaymentsService;
  let credits: CreditNotesService;
  let refunds: RefundsService;
  let outbox: OutboxService;
  let tenant: TenantContextService;
  let actor: string;
  let role: IdentityRole;
  let own: Scope;
  let historical: { scope: Scope; payment: Payment };

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04B requires loopback PostgreSQL');
    observer = new DataSource(AppDataSource.options);
    await preparePre66History(observer);
    writer = await new DataSource({
      ...AppDataSource.options, extra: { application_name: writerName, max: 6, statement_timeout: 12000 },
    }).initialize();
    module = await Test.createTestingModule({
      providers: [
        InvoicesService, PaymentsService, CreditNotesService, RefundsService, TaxRatesService,
        InvoiceNumberService, OutboxService, IdentityService, TenantContextService, ProviderDispatchService,
        { provide: ConfigService, useValue: new ConfigService() },
        { provide: PAYMENT_GATEWAY, useValue: new UnavailablePaymentGateway() },
        { provide: getDataSourceToken(), useValue: writer },
        ...repositories.map(entity => ({
          provide: getRepositoryToken(entity), useValue: writer.getRepository(entity as EntityTarget<ObjectLiteral>),
        })),
      ],
    }).compile();
    invoices = module.get(InvoicesService);
    payments = module.get(PaymentsService);
    credits = module.get(CreditNotesService);
    refunds = module.get(RefundsService);
    outbox = module.get(OutboxService);
    tenant = module.get(TenantContextService);
    role = await observer.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' });
    actor = (await observer.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture', first_name: 'Payment', last_name: 'Fixture',
    })).id;
    historical = await seedPre66History(observer, async () => {
      const scope = await fixture();
      const payment = await observer.getRepository(Payment).save({
        organization_id: scope.org, branch_id: scope.branch, member_id: scope.member, invoice_id: scope.invoice,
        payment_method: 'card', amount: '25.00', status: 'pending', payment_date: new Date(paymentDate),
        idempotency_key: randomUUID(), retry_count: 0,
      });
      return { scope, payment };
    });
  }, 20000);

  const scoped = <T>(org: string, fn: () => Promise<T>, userId = actor) =>
    tenant.runWithContext({ userId, requestedOrganizationId: org }, fn);

  async function fixture(issue = true): Promise<Scope> {
    const org = (await observer.getRepository(Organization).save({
      name: 'Manual payment fixture', timezone: 'UTC', currency: 'USD', locale: 'en-US',
    })).id;
    const branch = (await observer.getRepository(Branch).save({
      organization_id: org, name: 'Fixture branch', address: 'Fixture street', phone: '5550100',
    })).id;
    const member = (await observer.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: 1,
      first_name: 'Manual', last_name: 'Fixture', is_active: true,
    })).id;
    await observer.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: role.id, is_active: true,
    });
    const { invoice } = await scoped(org, () => invoices.create({
      member_id: member, branch_id: branch, issue, line_items: [{ description: 'Manual settlement', quantity: 1, unit_price: 100 }],
    }));
    return { org, branch, member, invoice: invoice.id };
  }

  beforeEach(async () => { own = await fixture(); }, 15000);
  afterEach(() => { jest.restoreAllMocks(); });
  afterAll(async () => {
    await module?.close();
    if (writer?.isInitialized) await writer.destroy();
    if (observer?.isInitialized) await observer.destroy();
  });

  const pay = (amount: number, options: { scope?: Scope; org?: string; key?: string; userId?: string; date?: string } = {}) =>
    scoped(options.org ?? options.scope?.org ?? own.org, () => payments.recordForInvoice(
      options.scope?.invoice ?? own.invoice,
      { amount, payment_method: 'cash', payment_date: options.date ?? paymentDate, idempotency_key: options.key ?? randomUUID() },
    ), options.userId);

  const credit = (amount: number) => scoped(own.org, () => credits.create(own.invoice, { amount, reason: 'Fixture adjustment' }));
  const voidInvoice = (scope = own) => scoped(scope.org, () => invoices.voidInvoice(scope.invoice));

  async function snapshot(scope = own) {
    const where = { organization_id: scope.org, invoice_id: scope.invoice };
    const [invoice, records, notes, adjustments, items, events] = await Promise.all([
      observer.getRepository(Invoice).findOneByOrFail({ id: scope.invoice, organization_id: scope.org }),
      observer.getRepository(Payment).find({ where, order: { id: 'ASC' } }),
      observer.getRepository(CreditNote).find({ where, order: { id: 'ASC' } }),
      observer.getRepository(Refund).find({ where: { organization_id: scope.org }, order: { id: 'ASC' } }),
      observer.getRepository(InvoiceItem).find({ where, order: { id: 'ASC' } }),
      observer.query(
        'SELECT "correlationId", payload::jsonb AS envelope FROM shared.outbox WHERE "eventType" = $1 AND "correlationId" = $2 ORDER BY id',
        ['PaymentSucceeded', scope.invoice],
      ) as Promise<Array<{ correlationId: string; envelope: unknown }>>,
    ]);
    return { invoice, records, notes, adjustments, items, events };
  }

  async function expectState(status: string, amounts: string[], credited: string, outstanding: string) {
    const state = await snapshot();
    expect(state.invoice).toMatchObject({ status, total_amount: '100.00', subtotal: '100.00', tax_amount: '0.00' });
    expect(state.invoice.paid_at === null).toBe(status !== 'paid');
    expect(state.records.map(row => row.amount).sort()).toEqual([...amounts].sort());
    const detail = await scoped(own.org, () => invoices.findOne(own.invoice));
    const paidCents = amounts.reduce((sum, amount) => sum + Math.round(Number(amount) * 100), 0);
    expect(detail).toMatchObject({
      amount_paid: (paidCents / 100).toFixed(2), amount_credited: credited, outstanding_amount: outstanding,
    });
    expect(state.events).toHaveLength(amounts.length);
    for (const row of state.records) {
      expect(row).toMatchObject({
        status: 'succeeded', organization_id: own.org, member_id: own.member, branch_id: own.branch,
        invoice_id: own.invoice, payment_date: new Date(paymentDate), last_attempt_at: new Date(paymentDate), retry_count: 0,
      });
      expect(state.events).toContainEqual({
        correlationId: own.invoice,
        envelope: expect.objectContaining({
          eventType: 'PaymentSucceeded', eventVersion: 'v1', organizationId: own.org,
          payload: { paymentId: row.id, invoiceId: own.invoice, amount: row.amount, paymentMethod: 'cash', paymentDate },
        }),
      });
    }
    return state;
  }

  if (baseline) {
    it('reproduces F-11 against the accepted baseline and preserves final settlement', async () => {
      const before = await expectState('sent', [], '0.00', '100.00');
      const first = await pay(20);
      const partial = await expectState('partially_paid', ['20.00'], '0.00', '80.00');
      await expect(pay(25)).rejects.toMatchObject({
        status: 400, message: "Invalid invoice transition from 'partially_paid' to 'partially_paid'",
      });
      expect(await snapshot()).toEqual(partial);
      const start = Date.now();
      await pay(80);
      const final = await expectState('paid', ['20.00', '80.00'], '0.00', '0.00');
      expect(final.invoice.paid_at!.getTime()).toBeGreaterThanOrEqual(start);
      console.info('Baseline settlement', {
        sent: [before.invoice.status, 0, '100.00', before.invoice.paid_at, before.events.length],
        partial: [partial.invoice.status, 1, '80.00', partial.invoice.paid_at, partial.events.length],
        rejected: [400, 'partial-to-partial', 'rollback with identical committed snapshot'],
        settled: [final.invoice.status, 2, '0.00', final.invoice.paid_at, final.events.length],
        paymentDate: first.payment_date, lastAttemptAt: first.last_attempt_at,
      });
    });
    return;
  }

  it('accepts second and third fresh partials, then settles exactly with existing timestamps', async () => {
    await pay(20);
    await expectState('partially_paid', ['20.00'], '0.00', '80.00');
    await pay(25);
    await expectState('partially_paid', ['20.00', '25.00'], '0.00', '55.00');
    await pay(15);
    await expectState('partially_paid', ['20.00', '25.00', '15.00'], '0.00', '40.00');
    const beforeSettlement = Date.now();
    await pay(40);
    const result = await expectState('paid', ['20.00', '25.00', '15.00', '40.00'], '0.00', '0.00');
    expect(result.invoice.paid_at!.getTime()).toBeGreaterThanOrEqual(beforeSettlement);
    expect(result.invoice.paid_at!.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('settles a sent invoice with a single payment and preserves matching replay', async () => {
    const key = randomUUID();
    const accepted = await pay(100, { key });
    const before = await expectState('paid', ['100.00'], '0.00', '0.00');
    await expect(pay(100, { key })).resolves.toMatchObject({ id: accepted.id });
    expect(await snapshot()).toEqual(before);
  });

  it('uses issued credits and preserves refund separation', async () => {
    await credit(10);
    await expectState('sent', [], '10.00', '90.00');
    const first = await pay(20);
    await scoped(own.org, () => refunds.create(first.id, { amount: 5, reason: 'Manual refund fixture' }));
    await pay(30);
    const partial = await expectState('partially_paid', ['20.00', '30.00'], '10.00', '40.00');
    expect(partial.adjustments).toEqual([expect.objectContaining({ amount: '5.00', payment_id: first.id })]);
    await pay(40);
    await expectState('paid', ['20.00', '30.00', '40.00'], '10.00', '0.00');
  });

  it.each([0, -1, 1.001])('rejects invalid amount %s through the production DTO contract', async amount => {
    const before = await snapshot();
    await expect(new ValidationPipe({ transform: true, whitelist: true }).transform(
      { amount, payment_method: 'cash' }, { type: 'body', metatype: CreatePaymentDto },
    )).rejects.toMatchObject({ status: 400 });
    expect(await snapshot()).toEqual(before);
  });

  it.each(['draft', 'paid', 'void', 'fully credited', 'overpayment', 'collected-money void'])(
    'denies %s without committed effects', async state => {
      let scope = own;
      if (state === 'draft') scope = await fixture(false);
      if (state === 'paid') await pay(100);
      if (state === 'void') await voidInvoice();
      if (state === 'fully credited') await credit(100);
      if (state === 'collected-money void') await pay(30);
      const before = await snapshot(scope);
      await expect(state === 'collected-money void' ? voidInvoice() : pay(state === 'overpayment' ? 101 : 1, { scope }))
        .rejects.toMatchObject({ status: 400 });
      expect(await snapshot(scope)).toEqual(before);
    },
  );

  it('denies foreign invoice and missing organization membership with distinct operation keys', async () => {
    const other = await fixture();
    await observer.getRepository(IdentityUserOrganization).delete({ user_id: actor, organization_id: other.org });
    const before = await snapshot();
    const foreign = await snapshot(other);
    await expect(pay(10, { scope: other, org: own.org })).rejects.toMatchObject({ status: 404 });
    await expect(pay(10, { scope: other })).rejects.toMatchObject({ status: 403 });
    expect(await snapshot()).toEqual(before);
    expect(await snapshot(other)).toEqual(foreign);
  });

  async function waitForInvoiceLock() {
    const until = Date.now() + 6000;
    do {
      const [active] = await observer.query(
        'SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND query LIKE $2 AND cardinality(pg_blocking_pids(pid)) > 0) AS waiting',
        [writerName, '%FINANCE_INVOICES%FOR UPDATE%'],
      );
      if (active.waiting) return;
      await delay(15);
    } while (Date.now() < until);
    expect('invoice lock was not observed').toBe('invoice lock was observed');
  }

  async function serialize<T, U>(
    first: () => Promise<T>, second: () => Promise<U>, hook: 'event' | 'credit' | 'void' = 'event', failFirst = false,
  ) {
    const entered = barrier();
    const release = barrier();
    const before = await snapshot();
    let paused = false;
    const park = async () => {
      if (paused) return;
      paused = true;
      entered.release();
      await release.reached;
      if (failFirst) throw new Error('fixture abort after event persistence');
    };
    if (hook === 'event' || hook === 'credit') {
      const original = outbox.saveEventEnvelope.bind(outbox);
      jest.spyOn(outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
        const result = await original(...args);
        if (args[0] === (hook === 'event' ? 'PaymentSucceeded' : 'CreditNoteIssued')) await park();
        return result;
      });
    } else {
      const original = invoices.paymentTotalsByInvoice.bind(invoices);
      jest.spyOn(invoices, 'paymentTotalsByInvoice').mockImplementation(async (...args) => {
        const result = await original(...args);
        if (args[2]) await park();
        return result;
      });
    }
    const ahead = first();
    void ahead.catch(() => {});
    let behind: Promise<U> | undefined;
    try {
      await Promise.race([entered.reached, ahead.then(() => { throw new Error('fixture never reached the write barrier'); })]);
      behind = second();
      void behind.catch(() => {});
      await waitForInvoiceLock();
      expect(await snapshot()).toEqual(before);
    } finally {
      release.release();
      await Promise.allSettled([ahead, behind]);
    }
    return { ahead, behind: behind! };
  }

  it.each([
    { first: 20, second: 30, opening: 0, amounts: ['20.00', '30.00'], status: 'partially_paid', left: '50.00', accept: true },
    { first: 40, second: 60, opening: 0, amounts: ['40.00', '60.00'], status: 'paid', left: '0.00', accept: true },
    { first: 60, second: 50, opening: 0, amounts: ['60.00'], status: 'partially_paid', left: '40.00', accept: false },
    { first: 50, second: 60, opening: 0, amounts: ['50.00'], status: 'partially_paid', left: '50.00', accept: false },
    { first: 100, second: 20, opening: 0, amounts: ['100.00'], status: 'paid', left: '0.00', accept: false },
    { first: 20, second: 100, opening: 0, amounts: ['20.00'], status: 'partially_paid', left: '80.00', accept: false },
    { first: 20, second: 15, opening: 10, amounts: ['10.00', '20.00', '15.00'], status: 'partially_paid', left: '55.00', accept: true },
  ])('serializes $first then $second against an opening payment of $opening', async scenario => {
    if (scenario.opening) await pay(scenario.opening);
    const { ahead, behind } = await serialize(() => pay(scenario.first), () => pay(scenario.second));
    await expect(ahead).resolves.toHaveProperty('id');
    if (scenario.accept) await expect(behind).resolves.toHaveProperty('id');
    else await expect(behind).rejects.toMatchObject({ status: 400 });
    await expectState(scenario.status, scenario.amounts, '0.00', scenario.left);
  });

  it('allows a waiting full settlement after a competing payment rolls back', async () => {
    const { ahead, behind } = await serialize(() => pay(20), () => pay(100), 'event', true);
    await expect(ahead).rejects.toThrow('fixture abort');
    await expect(behind).resolves.toHaveProperty('id');
    await expectState('paid', ['100.00'], '0.00', '0.00');
  });

  it('rechecks credits after the invoice lock', async () => {
    const { ahead, behind } = await serialize(() => credit(30), () => pay(80), 'credit');
    await expect(ahead).resolves.toHaveProperty('id');
    await expect(behind).rejects.toMatchObject({ status: 400 });
    await expectState('sent', [], '30.00', '70.00');
    await pay(70);
    await expectState('paid', ['70.00'], '30.00', '0.00');
  });

  it('keeps Model A credit issuance valid after final manual settlement', async () => {
    const { ahead, behind } = await serialize(() => pay(100), () => credit(30));
    await expect(ahead).resolves.toHaveProperty('id');
    await expect(behind).resolves.toHaveProperty('id');
    await expectState('paid', ['100.00'], '30.00', '0.00');
  });

  it('refuses void waiting behind a collected partial', async () => {
    const { ahead, behind } = await serialize(() => pay(20), () => voidInvoice());
    await expect(ahead).resolves.toHaveProperty('id');
    await expect(behind).rejects.toMatchObject({ status: 400 });
    await expectState('partially_paid', ['20.00'], '0.00', '80.00');
  });

  it('refuses a waiting payment after void commits', async () => {
    const { ahead, behind } = await serialize(() => voidInvoice(), () => pay(100), 'void');
    await expect(ahead).resolves.toMatchObject({ status: 'void' });
    await expect(behind).rejects.toMatchObject({ status: 400 });
    const committed = await snapshot();
    expect(committed.invoice.paid_at).toBeNull();
    expect(committed.records).toEqual([]);
    expect(committed.events).toEqual([]);
  });

  it.each([
    ['payment insert', 'TRIGGER', 'INSERT', 'public."FINANCE_PAYMENTS"', '', ''],
    ['invoice update', 'TRIGGER', 'UPDATE', 'public."FINANCE_INVOICES"', '', ''],
    ['outbox insert', 'TRIGGER', 'INSERT', 'shared.outbox', '', ' WHEN (NEW."eventType" = \'PaymentSucceeded\')'],
    ['deferred commit', 'CONSTRAINT TRIGGER', 'INSERT', 'shared.outbox', ' DEFERRABLE INITIALLY DEFERRED', ' WHEN (NEW."eventType" = \'PaymentSucceeded\')'],
  ])('rolls back %s and accepts a valid subsequent retry', async (_label, trigger, operation, table, timing, filter) => {
    await pay(20);
    const before = await snapshot();
    await observer.query(
      'CREATE FUNCTION wp04b_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION \'WP-04B fixture persistence failure\'; END $$; ' +
      'CREATE ' + trigger + ' wp04b_boundary AFTER ' + operation + ' ON ' + table + timing +
      ' FOR EACH ROW' + filter + ' EXECUTE FUNCTION wp04b_failure()',
    );
    const key = randomUUID();
    try {
      await expect(pay(80, { key })).rejects.toThrow('WP-04B fixture persistence failure');
      expect(await snapshot()).toEqual(before);
    } finally {
      await observer.query('DROP TRIGGER wp04b_boundary ON ' + table + '; DROP FUNCTION wp04b_failure()');
    }
    await pay(80, { key });
    await expectState('paid', ['20.00', '80.00'], '0.00', '0.00');
  });

  it('preserves the gateway validator for an unchanged partial outcome using a stored fixture', async () => {
    own = historical.scope;
    const pending = historical.payment;
    await pay(20);
    const [provenance] = await observer.query(
      'SELECT interaction_evidence_version FROM "FINANCE_PAYMENTS" WHERE id = $1 AND organization_id = $2',
      [pending.id, own.org],
    );
    expect(provenance).toEqual({ interaction_evidence_version: null });
    const before = await snapshot();
    await expect(payments.applyRetryOutcome(pending.id, { succeeded: true, transactionId: 'fixture-intent' }, { maxAttempts: 1, organizationId: own.org }))
      .rejects.toMatchObject({ status: 400, message: "Invalid invoice transition from 'partially_paid' to 'partially_paid'" });
    expect(await snapshot()).toEqual(before);
  });
});
