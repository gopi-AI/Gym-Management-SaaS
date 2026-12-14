import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DataSource, EntityManager } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { Member } from '../../members/entities/member.entity';
import { Membership } from '../../memberships/entities/membership.entity';
import { MembershipDiscount } from '../../memberships/entities/membership-discount.entity';
import { MembershipHistory } from '../../memberships/entities/membership-history.entity';
import { MembershipPlan } from '../../memberships/entities/membership-plan.entity';
import { MembershipsService } from '../../memberships/services/memberships.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { CreditNote } from '../entities/credit-note.entity';
import { Invoice } from '../entities/invoice.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentDispatchAttempt } from '../entities/payment-dispatch-attempt.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentProviderObservation } from '../entities/payment-provider-observation.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { classifyProviderPayment, providerContentHash } from '../provider-identity';
import { receiveSyntheticWebhook, SyntheticIncidentIntake, SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { ProviderRestoreAdmissionService, RecoveryAuthority } from './provider-restore-admission.service';
import { completeSyntheticSuccess, recordingHttpClient } from './__fixtures__/recording-http-client';
import { CreditNotesService } from './credit-notes.service';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentChargeRequest, PaymentGatewayPort, UnavailablePaymentGateway } from './payment-gateway.port';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentRetryService } from './payment-retry.service';
import { PaymentsService } from './payments.service';
import { PROVIDER_DISPATCH_DEFAULTS, ProviderDispatchService } from './provider-dispatch.service';
import { ProviderInvariantDetectorService } from './provider-invariant-detector.service';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { TaxRatesService } from './tax-rates.service';
import { WebhookEventProcessor } from './webhook-event.processor';

const isolated = process.env.RUN_DB_INTEGRATION === '1' && process.env.DB_DATABASE === 'wp04c1b_b1';
const integration = isolated ? describe : describe.skip;
const config = new ConfigService({
  STRIPE_ACCOUNT_ID: 'acct_local_fixture', STRIPE_ENVIRONMENT: 'test', STRIPE_SECRET_KEY: 'sk_test_synthetic',
});

type Phase = 'intent' | 'settlement';
class FaultedDispatcher extends ProviderDispatchService {
  constructor(
    private readonly writer: DataSource, private readonly observer: DataSource,
    gateway: PaymentGatewayPort, private readonly fault: Phase | 'lost-intent-ack',
    admission: ProviderRestoreAdmissionService,
  ) {
    super(writer, config, gateway, admission);
  }

  protected runIntent<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    if (this.fault === 'intent') return this.loseConnection(work);
    if (this.fault === 'lost-intent-ack') {
      return super.runIntent(work).then(() => { throw new Error('Synthetic lost intent acknowledgement'); });
    }
    return super.runIntent(work);
  }

  protected runSettlement<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.fault === 'settlement' ? this.loseConnection(work) : super.runSettlement(work);
  }

  private async loseConnection<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    const runner = this.writer.createQueryRunner();
    await runner.connect();
    try {
      await runner.startTransaction();
      const [{ pid }]: { pid: number }[] = await runner.query('SELECT pg_backend_pid() AS pid');
      await work(runner.manager);
      const [{ terminated }]: { terminated: boolean }[] =
        await this.observer.query('SELECT pg_terminate_backend($1, 5000) AS terminated', [pid]);
      if (!terminated) throw new Error('Fixture could not terminate its own backend');
      // No COMMIT is submitted after a confirmed termination.
      throw new Error('Fixture terminated the owned transaction before COMMIT');
    } finally {
      await runner.release();
    }
  }
}

integration('provider capability and evidence on owned PostgreSQL', () => {
  let writer: DataSource;
  let observer: DataSource;
  let supervisor: SyntheticProviderSupervisor;
  let stateDirectory: string;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('B1 candidate PostgreSQL must be a dedicated local fixture');
    writer = await new DataSource(AppDataSource.options).initialize();
    observer = await new DataSource(AppDataSource.options).initialize();
    // Keep the 66-migration baseline check when the named WP-04E migration is present.
    const [{ count }] = await observer.query(
      'SELECT count(*)::int FROM typeorm_migrations WHERE name <> $1',
      ['AddRenewalReconciliationAndNoChargeClosure1798000000004'],
    );
    expect(count).toBe(66);
    stateDirectory = await mkdtemp(join(process.env.B1_OWNED_SCRATCH ?? tmpdir(), 'b1-supervisor-'));
    supervisor = await SyntheticProviderSupervisor.start(observer, stateDirectory);
  }, 30_000);

  afterAll(async () => {
    if (observer?.isInitialized) await observer.destroy();
    if (writer?.isInitialized) await writer.destroy();
    if (stateDirectory) await rm(stateDirectory, { recursive: true });
  });

  async function fixture(dispatcher: ProviderDispatchService, amount = '12.34') {
    const organization = await observer.getRepository(Organization).save({
      name: 'B1 fixture', currency: 'USD', timezone: 'UTC', locale: 'en-US',
    });
    const org = organization.id;
    const branch = await observer.getRepository(Branch).save({
      organization_id: org, name: 'Fixture branch', address: 'Fixture street', phone: '5550100',
    });
    const member = await observer.getRepository(Member).save({
      organization_id: org, branch_id: branch.id, global_uuid: randomUUID(), local_id: 1,
      first_name: 'Synthetic', last_name: 'Fixture',
    });
    const invoice = await observer.getRepository(Invoice).save({
      organization_id: org, branch_id: branch.id, member_id: member.id,
      invoice_number: `B1-${randomUUID()}`, invoice_date: new Date(), due_date: new Date(),
      subtotal: amount, tax_amount: '0.00', total_amount: amount, currency: 'USD', status: 'sent',
    });
    const method = await observer.getRepository(PaymentMethod).save({
      organization_id: org, member_id: member.id, stripe_customer_id: 'cus_fixture',
      stripe_payment_method_id: 'pm_fixture', is_default: true,
    });
    const facts = {
      organization_id: org, branch_id: branch.id, member_id: member.id, invoice_id: invoice.id,
      payment_method: 'card', amount, status: 'pending', operation_kind: 'renewal',
      payment_date: new Date(), idempotency_key: `cycle-${randomUUID()}`,
    };
    const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
    const tenant = { getCurrentOrganizationId: async () => org } as TenantContextService;
    const outbox = new OutboxService(repo(OutboxEntity));
    const invoices = new InvoicesService(
      repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
      writer, tenant, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer),
      new TaxRatesService(repo(TaxRate), tenant),
    );
    const payments = new PaymentsService(repo(Payment), repo(Invoice), writer, tenant, outbox, invoices,
      new PaymentMethodsService(repo(PaymentMethod), tenant, undefined as never), undefined, dispatcher);
    const prepare = () => writer.transaction(manager =>
      payments.prepareRenewalPayment(manager, manager.getRepository(Payment).create(facts)));
    const credits = new CreditNotesService(repo(CreditNote), writer, tenant, outbox, invoices);
    return { org, invoice, method, facts, payments, invoices, credits, prepare };
  }

  function gateway() {
    const transport = recordingHttpClient([{
      status: 200, headers: { 'request-id': 'req_local' }, body: { id: 'pi_local', status: 'succeeded' },
    }]);
    completeSyntheticSuccess(transport, 'acct_local_fixture');
    const adapter = new StripePaymentGatewayAdapter(config, transport.client);
    const invocations: PaymentChargeRequest[] = [];
    const port = {
      isConfigured: true,
      attempt: adapter.attempt.bind(adapter),
      charge: (request: PaymentChargeRequest) => { invocations.push(request); return adapter.charge(request); },
      refund: adapter.refund.bind(adapter),
    };
    return { port, invocations, transmissions: transport.invocations };
  }

  async function read(id: string, org: string) {
    const payment = await observer.getRepository(Payment).findOneByOrFail({ id, organization_id: org });
    const operation = await observer.getRepository(PaymentProviderOperation).findOneByOrFail({
      payment_id: id, organization_id: org,
    });
    const scope = { organization_id: org, provider_operation_id: operation.id };
    const attempts = await observer.getRepository(PaymentDispatchAttempt).countBy(scope);
    const observations = await observer.getRepository(PaymentProviderObservation).findBy(scope);
    const invoice = await observer.getRepository(Invoice).findOneByOrFail({ id: payment.invoice_id, organization_id: org });
    const totals = await observer.query(`
      SELECT coalesce(sum(amount) FILTER (WHERE status = 'succeeded'), 0)::text AS paid
      FROM "FINANCE_PAYMENTS" WHERE organization_id = $1 AND invoice_id = $2
    `, [org, invoice.id]);
    const outbox = await observer.query('SELECT "eventType" FROM shared.outbox WHERE "correlationId" = $1', [invoice.id]);
    return { payment, operation, attempts, observations, invoice, totals, outbox };
  }

  it('commits atomic preparation, then concurrent workers spend one confirmed intent and settle once', async () => {
    const g = gateway();
    const d = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(d);
    const payment = await ctx.prepare();
    const ready = await read(payment.id, ctx.org);
    expect(ready.payment.status).toBe('pending');
    expect(ready.operation).toMatchObject({ state: 'prepared', provider_key: payment.idempotency_key });
    expect(ready.attempts).toBe(0);
    expect(PROVIDER_DISPATCH_DEFAULTS.leaseMs).toBe(200_000);
    await Promise.all([ctx.payments.attemptWithSavedMethod(payment), ctx.payments.attemptWithSavedMethod(payment)]);
    const complete = await read(payment.id, ctx.org);
    expect(g.invocations).toHaveLength(1);
    expect(g.transmissions).toEqual([expect.objectContaining({ key: payment.idempotency_key })]);
    expect(complete.operation.state).toBe('observed_terminal_success');
    expect(complete.payment).toMatchObject({ status: 'succeeded', retry_count: 1 });
    expect(complete.attempts).toBe(1);
    expect(complete.observations).toHaveLength(1);
    expect(complete.invoice.status).toBe('paid');
    expect(complete.totals).toEqual([{ paid: '12.34' }]);
    expect(complete.outbox).toEqual([{ eventType: 'PaymentSucceeded' }]);
  });

  it('defers invalid provider money and rolls back an interrupted atomic preparation', async () => {
    const g = gateway();
    const d = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const invalid = await fixture(d, '0.00');
    await expect(invalid.prepare()).rejects.toThrow('invoice amount or currency is not provider eligible');
    expect(await observer.getRepository(Payment).countBy({ organization_id: invalid.org })).toBe(0);
    expect(await observer.getRepository(PaymentProviderOperation).countBy({ organization_id: invalid.org })).toBe(0);
    const valid = await fixture(d);
    await expect(writer.transaction(async (manager) => {
      await valid.payments.prepareRenewalPayment(manager, manager.getRepository(Payment).create(valid.facts));
      throw new Error('synthetic preparation rollback');
    })).rejects.toThrow('synthetic preparation rollback');
    expect(await observer.getRepository(Payment).countBy({ organization_id: valid.org })).toBe(0);
    expect(await observer.getRepository(PaymentProviderOperation).countBy({ organization_id: valid.org })).toBe(0);
    expect(g.invocations).toHaveLength(0);
  });

  it('retains a deferred cycle and atomically prepares it after namespace and default-method recovery (K-2)', async () => {
    const g = new UnavailablePaymentGateway();
    const namespace = new ConfigService({ STRIPE_ACCOUNT_ID: '', STRIPE_ENVIRONMENT: 'test' });
    const dispatcher = new ProviderDispatchService(writer, namespace, g);
    const ctx = await fixture(dispatcher);
    await observer.getRepository(InvoiceNumberCounter).insert({ organization_id: ctx.org, last_invoice_number: 1 });
    await observer.getRepository(PaymentMethod).update(ctx.method.id, { is_default: false });
    const plan = await observer.getRepository(MembershipPlan).save({
      organization_id: ctx.org, name: 'Renewal fixture', billing_period: 'monthly',
      price: '12.34', currency: 'USD', duration_days: 30,
    });
    const membership = await observer.getRepository(Membership).save({
      organization_id: ctx.org, branch_id: ctx.facts.branch_id, member_id: ctx.facts.member_id,
      plan_id: plan.id, status: 'active', start_date: '2020-01-01', end_date: '2020-02-01',
      renewal_date: '2020-02-01', price_at_signup: '12.34', currency_at_signup: 'USD',
    });
    const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
    const tenant = { getCurrentOrganizationId: async () => ctx.org } as TenantContextService;
    const outbox = new OutboxService(repo(OutboxEntity));
    const invoices = new InvoicesService(
      repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote), writer, tenant,
      outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer), new TaxRatesService(repo(TaxRate), tenant),
    );
    const memberships = new MembershipsService(
      repo(Membership), repo(MembershipPlan), repo(MembershipHistory), repo(MembershipDiscount),
      writer, tenant, outbox, invoices, ctx.payments,
    );
    const committed = async () => ({
      invoices: await observer.getRepository(Invoice).countBy({ organization_id: ctx.org }),
      payments: await observer.getRepository(Payment).countBy({ organization_id: ctx.org }),
      bindings: await observer.getRepository(PaymentProviderOperation).countBy({ organization_id: ctx.org }),
      counter: await observer.getRepository(InvoiceNumberCounter).findOneBy({ organization_id: ctx.org }),
      member: await observer.getRepository(Membership).findOneByOrFail({ id: membership.id }),
      history: await observer.getRepository(MembershipHistory).countBy({ membership_id: membership.id }),
    });
    const baseline = await committed();
    await expect(memberships.renew(membership.id)).rejects.toThrow('provider namespace unavailable');
    expect(await committed()).toEqual(baseline);
    namespace.set('STRIPE_ACCOUNT_ID', 'acct_local_fixture');
    await expect(memberships.renew(membership.id)).rejects.toThrow('no eligible default payment method');
    expect(await committed()).toEqual(baseline);
    await observer.getRepository(PaymentMethod).update(ctx.method.id, { is_default: true });
    await memberships.expireDueMemberships({ today: '2020-02-02' });
    expect(await committed()).toEqual(baseline);
    const result = await memberships.renew(membership.id);
    const state = await read(result.payment!.id, ctx.org);
    expect(state.payment).toMatchObject({ status: 'pending', retry_count: 0, amount: '12.34' });
    expect(state.operation).toMatchObject({ state: 'prepared', request_identity: {
      customer: ctx.method.stripe_customer_id, paymentMethod: ctx.method.stripe_payment_method_id, amount: 1234,
    } });
    expect(state.attempts).toBe(0);
    expect((await committed()).member).toEqual(baseline.member);
    expect((await memberships.renew(membership.id)).payment?.id).toBe(result.payment!.id);
    expect(await observer.getRepository(PaymentProviderOperation).countBy({ organization_id: ctx.org })).toBe(1);
  });

  it.each(['intent', 'lost-intent-ack', 'settlement'] as const)(
    'K-12/K-24 fault in %s retains independent committed state and invocation truth', async (phase) => {
      const g = gateway();
      const faulted = new FaultedDispatcher(writer, observer, g.port, phase, supervisor.service());
      const ctx = await fixture(faulted);
      const payment = await ctx.prepare();
      const before = await read(payment.id, ctx.org);
      await expect(ctx.payments.attemptWithSavedMethod(payment)).rejects.toThrow();
      const after = await read(payment.id, ctx.org);
      expect(g.invocations).toHaveLength(phase === 'settlement' ? 1 : 0);
      expect(g.transmissions).toHaveLength(phase === 'settlement' ? 1 : 0);
      expect(after.payment).toEqual(before.payment);
      expect(after.invoice).toEqual(before.invoice);
      expect(after.totals).toEqual(before.totals);
      expect(after.outbox).toEqual(before.outbox);
      expect(after.observations).toEqual([]);
      expect(after.operation.state).toBe(phase === 'intent' ? 'prepared' : 'intent_recorded');
      expect(after.attempts).toBe(phase === 'intent' ? 0 : 1);

      const restartedSource = await new DataSource(AppDataSource.options).initialize();
      try {
        const restarted = new ProviderDispatchService(restartedSource, config, g.port, supervisor.service());
        await restarted.dispatch({ payment, currency: 'USD', paymentMethod: ctx.method }, async () => undefined);
      } finally {
        await restartedSource.destroy();
      }
      expect(g.invocations).toHaveLength(phase === 'lost-intent-ack' ? 0 : 1);
      expect(g.transmissions).toHaveLength(phase === 'lost-intent-ack' ? 0 : 1);
    },
  );

  it('refuses P4 settlement and changed frozen requests with no invocation (K-4, K-8, K-28)', async () => {
    const g = gateway();
    const d = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(d);
    for (const status of ['failed', 'succeeded', null, 'impossible']) {
      await expect(observer.getRepository(Payment).insert({ ...ctx.facts, status: status as string }))
        .rejects.toMatchObject({ driverError: { code: '23514' } });
    }
    const p4 = await observer.getRepository(Payment).save(ctx.facts);
    await expect(observer.getRepository(Payment).update(p4.id, { status: 'succeeded' }))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    expect(await new ProviderInvariantDetectorService(observer).scan({ organizationId: ctx.org })).toEqual([
      { payment_id: p4.id, organization_id: ctx.org, finding_code: 'missing_evidence' },
    ]);
    const ready = await fixture(d);
    const payment = await ready.prepare();
    const before = await read(payment.id, ready.org);
    const changed = { ...ready.method, stripe_payment_method_id: 'pm_different' };
    expect(await d.dispatch({ payment, currency: 'USD', paymentMethod: changed }, async () => undefined)).toBeUndefined();
    expect(g.invocations).toHaveLength(0);
    expect((await read(payment.id, ready.org)).operation).toEqual(before.operation);
  });

  it('excludes spent operations from retry selection and refuses stale completion after a short lease (K-7/K-8)', async () => {
    class ShortLease extends ProviderDispatchService {
      protected leaseMs(): number { return 1; }
    }
    const transport = gateway();
    let markReached!: () => void;
    const entered = new Promise<void>(resolve => { markReached = resolve; });
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    const port = { ...transport.port, charge: async (request: PaymentChargeRequest) => {
      markReached();
      await hold;
      return transport.port.charge(request);
    } };
    const dispatcher = new ShortLease(writer, config, port, supervisor.service());
    const context = await fixture(dispatcher);
    const payment = await context.prepare();
    const start = context.payments.attemptWithSavedMethod(payment);
    try {
      await Promise.race([entered, start.then(() => { throw new Error('No dispatch invocation'); })]);
      const intent = await read(payment.id, context.org);
      await observer.getRepository(PaymentProviderOperation).update({
        id: intent.operation.id, organization_id: context.org,
      }, { ownership_generation: 2, lease_expires_at: new Date(0) });
      expect((await context.payments.findDueRetries(new Date(), 100)).some(row => row.id === payment.id)).toBe(false);
      await expect(context.payments.attemptWithSavedMethod(payment)).resolves.toMatchObject({ status: 'pending' });
    } finally {
      release();
      await start;
    }
    const committed = await read(payment.id, context.org);
    expect(transport.invocations).toHaveLength(1);
    expect(transport.transmissions).toHaveLength(1);
    expect(committed.payment).toMatchObject({ status: 'pending', retry_count: 0 });
    expect(committed.operation).toMatchObject({ ownership_generation: 2, state: 'intent_recorded' });
    expect(committed.observations).toHaveLength(1);
    expect(committed.outbox).toEqual([]);
  });

  it.each([
    ['timeout', 0, 'pending', 'observed_ambiguous'],
    ['processing', 200, 'pending', 'observed_nonterminal'],
    ['decline', 402, 'failed', 'observed_terminal_decline'],
  ])('preserves financial effects for %s and never repeats a spent invocation (K-13/K-14)', async (scenario, http, status, state) => {
    const response = http === 0 ? Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) :
      { status: http, headers: { 'request-id': 'req_fixture' }, body: http === 402 ?
        { error: { type: 'card_error', code: 'card_declined', message: 'unsafe-provider-description',
          payment_intent: { id: 'pi_local', status: 'requires_payment_method' } } } :
        { id: 'pi_local', status: 'processing' } };
    const transport = recordingHttpClient([response]);
    const gateway = new StripePaymentGatewayAdapter(config, transport.client);
    const dispatcher = new ProviderDispatchService(writer, config, gateway, supervisor.service());
    const context = await fixture(dispatcher);
    const payment = await context.prepare();
    await context.payments.attemptWithSavedMethod(payment);
    await context.payments.attemptWithSavedMethod(payment);
    const committed = await read(payment.id, context.org);
    expect(transport.invocations).toHaveLength(1);
    expect(committed.payment).toMatchObject({ status, retry_count: 1 });
    expect(committed.operation.state).toBe(state);
    expect(committed.attempts).toBe(1);
    expect(committed.observations).toHaveLength(1);
    expect(committed.outbox).toEqual(status === 'failed' ? [{ eventType: 'PaymentFailed' }] : []);
    expect(committed.invoice.status).toBe('sent');
    expect(JSON.stringify(committed)).not.toContain('unsafe-provider-description');
  });

  it.each([
    'unavailable', 'unbound', 'expired', 'overlong', 'before-commit', 'after-commit', 'before-invocation',
  ] as const)(
    'RP-01 denies %s admission at the intended boundary', async failure => {
      const g = gateway();
      const live = supervisor.authority(undefined, failure === 'expired' ? { admissionAge: 60_001 } :
        failure === 'overlong' ? { admissionLifetime: 60_001 } : undefined);
      let checks = 0;
      const authority: RecoveryAuthority = {
        ...live,
        obtain: async namespace => failure === 'unavailable' ? undefined : live.obtain(namespace),
        isBound: async (...args) => failure !== 'unbound' && await live.isBound(...args),
        isCurrent: async receipt => {
          checks += 1;
          const refusedAt = {
            unavailable: 0, unbound: 0, expired: 0, overlong: 0, 'before-commit': 3,
            'after-commit': 4, 'before-invocation': 5,
          };
          return (refusedAt[failure] === 0 || checks < refusedAt[failure]) && await live.isCurrent(receipt);
        },
      };
      const directory = await mkdtemp(join(stateDirectory, 'admission-faults-'));
      const routes: { recipient: string; signal: object }[] = [];
      const intake = new SyntheticIncidentIntake(supervisor, directory, Date.now, async (recipient, signal) => {
        routes.push({ recipient, signal });
        return true;
      });
      const dispatcher = new ProviderDispatchService(
        writer, config, g.port, ProviderRestoreAdmissionService.forAuthority(authority), intake,
      );
      const ctx = await fixture(dispatcher);
      const payment = await ctx.prepare();
      const before = await read(payment.id, ctx.org);
      await ctx.payments.attemptWithSavedMethod(payment);
      const expectedCode = ['unavailable', 'expired', 'overlong'].includes(failure) ?
        'authority_unavailable' : 'admission_refused';
      expect(routes).toEqual([{
        recipient: 'B1-SYNTHETIC-PLATFORM-ONCALL',
        signal: expect.objectContaining({ code: expectedCode, organizationId: ctx.org, paymentId: payment.id }),
      }]);
      const folders = await readdir(directory);
      expect(folders).toHaveLength(1);
      expect(JSON.parse(await readFile(join(directory, folders[0], expectedCode + '-health-ack'), 'utf8'))).toEqual({
        recipient: 'B1-SYNTHETIC-PLATFORM-ONCALL',
      });
      await ctx.payments.attemptWithSavedMethod(payment);
      const after = await read(payment.id, ctx.org);
      const spent = ['after-commit', 'before-invocation'].includes(failure);
      expect(after.operation.state).toBe(spent ? 'intent_recorded' : 'prepared');
      expect(after.operation.provider_key).toBe(before.operation.provider_key);
      expect(after.attempts).toBe(spent ? 1 : 0);
      expect(after.observations).toEqual([]);
      expect(after.payment).toEqual(before.payment);
      expect(after.invoice).toEqual(before.invoice);
      expect(after.totals).toEqual(before.totals);
      expect(after.outbox).toEqual(before.outbox);
      expect(g.invocations).toHaveLength(0);
      expect(g.transmissions).toHaveLength(0);
    },
  );

  async function copyPaymentToRestore(
    restored: DataSource, payment: Payment, operationId: string, methodId: string, attemptId?: string,
  ) {
    await restored.transaction(async manager => {
      const snapshots = [
        ['TENANCY_ORGANIZATIONS', payment.organization_id],
        ['TENANCY_BRANCHES', payment.branch_id],
        ['MEMBERS_MEMBERS', payment.member_id],
        ['FINANCE_INVOICES', payment.invoice_id],
        ['FINANCE_PAYMENT_METHODS', methodId],
        ['FINANCE_PAYMENTS', payment.id],
        ['FINANCE_PAYMENT_PROVIDER_OPERATIONS', operationId],
        ...(attemptId ? [['FINANCE_PAYMENT_DISPATCH_ATTEMPTS', attemptId]] : []),
      ];
      for (const [table, id] of snapshots) {
        const [{ value }] = await observer.query(`SELECT to_jsonb(t) AS value FROM "${table}" t WHERE t.id = $1`, [id]);
        await manager.query(`INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}", $1::jsonb)`, [
          JSON.stringify(value),
        ]);
      }
    });
  }

  it('RP-01 binds a sandbox restore veto to the actual active connection', async () => {
    if (process.env.B1_RESTORED_DATABASE !== 'wp04c1b_b1_restored') {
      throw new Error('The owned B1 restored database was not provided');
    }
    const g = gateway();
    const authority = supervisor.service();
    const admitted = new ProviderDispatchService(writer, config, g.port, authority);
    const ctx = await fixture(admitted);
    const payment = await ctx.prepare();
    const initial = await read(payment.id, ctx.org);
    const options = AppDataSource.options;
    if (options.type !== 'postgres') throw new Error('The restore control requires the owned PostgreSQL resource');
    const restored = await new DataSource({ ...options, database: 'wp04c1b_b1_restored' }).initialize();
    const independentRestore = await new DataSource(restored.options).initialize();
    try {
      await copyPaymentToRestore(restored, payment, initial.operation.id, ctx.method.id);
      const copy = async () => ({
        operation: await independentRestore.getRepository(PaymentProviderOperation).findOneByOrFail({ id: initial.operation.id }),
        attempts: await independentRestore.getRepository(PaymentDispatchAttempt).countBy({ organization_id: ctx.org }),
        observations: await independentRestore.getRepository(PaymentProviderObservation).countBy({ organization_id: ctx.org }),
      });
      const before = await copy();
      expect(before.operation).toEqual(initial.operation);
      const refused = new ProviderDispatchService(restored, config, g.port, authority);
      const request = { payment, currency: 'USD', paymentMethod: ctx.method };
      await expect(refused.dispatch(request, async () => undefined)).resolves.toBeUndefined();
      expect(await copy()).toEqual(before);
      expect(g.invocations).toHaveLength(0);
      expect(g.transmissions).toHaveLength(0);
      await expect(ctx.payments.attemptWithSavedMethod(payment)).resolves.toMatchObject({ status: 'succeeded' });
      expect(g.invocations).toHaveLength(1);
      expect(g.transmissions).toHaveLength(1);
      expect(await copy()).toEqual(before);
    } finally {
      await independentRestore.destroy();
      await restored.destroy();
    }
  });

  it('B1 correction refuses evidence writes on a restored post-intent settlement connection', async () => {
    const options = AppDataSource.options;
    if (options.type !== 'postgres' || process.env.B1_RESTORED_DATABASE !== 'wp04c1b_b1_restored') {
      throw new Error('The owned B1 restored database was not provided');
    }
    const restored = await new DataSource({ ...options, database: 'wp04c1b_b1_restored' }).initialize();
    const restoreObserver = await new DataSource(restored.options).initialize();
    try {
      const g = gateway();
      let originalIntent: Awaited<ReturnType<typeof read>>;
      const snapshot = async (payment: Payment) => ({
        operation: await restoreObserver.getRepository(PaymentProviderOperation).findOneByOrFail({ payment_id: payment.id }),
        attempts: await restoreObserver.getRepository(PaymentDispatchAttempt).findBy({ organization_id: payment.organization_id }),
        observations: await restoreObserver.getRepository(PaymentProviderObservation).findBy({ organization_id: payment.organization_id }),
        payment: await restoreObserver.getRepository(Payment).findOneByOrFail({ id: payment.id }),
        invoice: await restoreObserver.getRepository(Invoice).findOneByOrFail({ id: payment.invoice_id }),
        events: await restoreObserver.getRepository(OutboxEntity).findBy({ correlationId: payment.invoice_id }),
      });
      let beforeReturn: Awaited<ReturnType<typeof snapshot>>;
      const port = { ...g.port, charge: async (request: PaymentChargeRequest) => {
        originalIntent = await read(request.payment.id, request.payment.organization_id);
        expect(originalIntent.operation.state).toBe('intent_recorded');
        expect(originalIntent.attempts).toBe(1);
        const attempt = await observer.getRepository(PaymentDispatchAttempt).findOneByOrFail({
          provider_operation_id: originalIntent.operation.id, organization_id: request.payment.organization_id,
        });
        await copyPaymentToRestore(restored, request.payment, originalIntent.operation.id, context.method.id, attempt.id);
        beforeReturn = await snapshot(request.payment);
        expect(beforeReturn.operation).toEqual(originalIntent.operation);
        expect(beforeReturn.attempts).toEqual([attempt]);
        return g.port.charge(request);
      } };
      class RestoredSettlement extends ProviderDispatchService {
        protected runSettlement<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
          return restored.transaction(work);
        }
      }
      let rejectedBindings = 0;
      const trusted = supervisor.authority();
      const authority = ProviderRestoreAdmissionService.forAuthority({
        ...trusted,
        isBound: async (...args) => {
          const bound = await trusted.isBound(...args);
          if (!bound) rejectedBindings += 1;
          return bound;
        },
      });
      const dispatcher = new RestoredSettlement(writer, config, port, authority);
      const context = await fixture(dispatcher);
      const payment = await context.prepare();
      const settle = jest.fn();
      await expect(dispatcher.dispatch({ payment, currency: 'USD', paymentMethod: context.method }, settle))
        .resolves.toBeUndefined();
      expect(rejectedBindings).toBe(1);
      expect(g.invocations).toHaveLength(1);
      expect(g.transmissions).toHaveLength(1);
      expect(settle).not.toHaveBeenCalled();
      expect(await snapshot(payment)).toEqual(beforeReturn!);
      expect(await read(payment.id, context.org)).toEqual(originalIntent!);
    } finally {
      await restoreObserver.destroy();
      await restored.destroy();
    }
  }, 30_000);

  it('RP-03 fences fresh monetary writers while a committed intent is live', async () => {
    const g = gateway();
    let inFlight!: () => void;
    const invoked = new Promise<void>(resolve => { inFlight = resolve; });
    let resume!: () => void;
    const held = new Promise<void>(resolve => { resume = resolve; });
    const port = { ...g.port, charge: async (request: PaymentChargeRequest) => {
      inFlight();
      await held;
      return g.port.charge(request);
    } };
    const dispatcher = new ProviderDispatchService(writer, config, port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    const operation = ctx.payments.attemptWithSavedMethod(payment);
    try {
      await Promise.race([invoked, operation.then(() => { throw new Error('Fixture never acquired intent'); })]);
      const before = await read(payment.id, ctx.org);
      expect(before.operation.state).toBe('intent_recorded');
      await expect(ctx.payments.recordForInvoice(ctx.invoice.id, { amount: '1.00', payment_method: 'cash' } as never))
        .rejects.toMatchObject({ status: 409 });
      await expect(ctx.credits.create(ctx.invoice.id, { amount: '1.00', reason: 'synthetic refusal' } as never))
        .rejects.toMatchObject({ status: 409 });
      await expect(ctx.invoices.voidInvoice(ctx.invoice.id)).rejects.toMatchObject({ status: 409 });
      expect(await read(payment.id, ctx.org)).toEqual(before);
      expect(await observer.getRepository(CreditNote).countBy({ organization_id: ctx.org })).toBe(0);
    } finally {
      resume();
      await operation;
    }
    expect((await read(payment.id, ctx.org)).invoice.status).toBe('paid');
    expect(g.invocations).toHaveLength(1);
  });

  it.each(['credit', 'void'] as const)('RP-03 preserves the prepared operation when %s wins before intent', async kind => {
    const g = gateway();
    const dispatcher = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    if (kind === 'credit') {
      await ctx.credits.create(ctx.invoice.id, { amount: '1.00', reason: 'synthetic credit first' } as never);
    } else {
      await ctx.invoices.voidInvoice(ctx.invoice.id);
    }
    const before = await read(payment.id, ctx.org);
    expect(before.operation.state).toBe('prepared');
    await expect(ctx.payments.attemptWithSavedMethod(payment)).resolves.toMatchObject({ status: 'pending', retryCount: 0 });
    expect(await read(payment.id, ctx.org)).toEqual(before);
    expect(g.invocations).toHaveLength(0);
    expect(g.transmissions).toHaveLength(0);
  });

  it('B1R-05 confines ambiguous linked success to the existing webhook receipt', async () => {
    const charge = jest.fn().mockResolvedValue({
      succeeded: false, classification: 'ambiguous', evidence: { objectId: 'pi_uncertain' },
    });
    const port = { isConfigured: true, charge, attempt: charge, refund: charge };
    const dispatcher = new ProviderDispatchService(writer, config, port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    await ctx.payments.attemptWithSavedMethod(payment);
    const before = await read(payment.id, ctx.org);
    expect(before.operation.state).toBe('observed_ambiguous');
    expect(before.observations).toHaveLength(1);
    const payload = {
      id: `evt_${randomUUID()}`, type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_uncertain', status: 'succeeded',
        metadata: { paymentId: payment.id, organizationId: ctx.org } } },
    };
    const receipt = await receiveSyntheticWebhook(observer, payload);
    await new WebhookEventProcessor(writer, ctx.payments).processBatch(100);
    expect(await observer.getRepository(WebhookEvent).findOneByOrFail({ id: receipt.id })).toMatchObject({
      payload, provider_event_id: payload.id, status: 'processed', error_message: 'ambiguous', organization_id: ctx.org,
    });
    expect(await read(payment.id, ctx.org)).toEqual(before);
    expect(charge).toHaveBeenCalledTimes(1);
  });

  it('RP-07 holds a funded prepared identity and recovers durable incident acknowledgement after restart', async () => {
    const g = gateway();
    const dispatcher = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    await ctx.payments.recordForInvoice(ctx.invoice.id, { amount: '1.00', payment_method: 'cash' } as never);
    const before = await read(payment.id, ctx.org);
    const due = await ctx.payments.findDueRetries(new Date(), 100);
    expect(due.some(candidate => candidate.id === payment.id)).toBe(false);
    await expect(ctx.payments.attemptWithSavedMethod(payment)).resolves.toMatchObject({ status: 'pending', retryCount: 0 });
    expect(await read(payment.id, ctx.org)).toEqual(before);
    const directory = await mkdtemp(join(stateDirectory, 'incidents-'));
    let now = Date.now();
    let financeEnabled = false;
    const routes: { recipient: string; signal: object }[] = [];
    const accept = async (recipient: string, signal: object) => {
      routes.push({ recipient, signal });
      return recipient === 'B1-SYNTHETIC-PLATFORM-ONCALL' || financeEnabled;
    };
    const createIntake = () => new SyntheticIncidentIntake(supervisor, directory, () => now, accept);
    const matches = () => routes.filter(route => 'operationId' in route.signal &&
      route.signal.operationId === before.operation.id);
    await Promise.all([dispatcher.observeRecovery(createIntake(), 100), dispatcher.observeRecovery(createIntake(), 100)]);
    expect(matches().map(route => route.recipient)).toEqual(['B1-SYNTHETIC-FINANCE-OPS', 'B1-SYNTHETIC-PLATFORM-ONCALL']);
    expect(Object.keys(matches()[1].signal).sort()).toEqual([
      'code', 'database', 'generation', 'operationId', 'organizationId', 'paymentId',
    ]);
    await dispatcher.observeRecovery(createIntake(), 100);
    expect(matches()).toHaveLength(2);
    now += 30_000;
    financeEnabled = true;
    const restarted = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    await restarted.observeRecovery(createIntake(), 100);
    await restarted.observeRecovery(createIntake(), 100);
    expect(matches().map(route => route.recipient)).toEqual([
      'B1-SYNTHETIC-FINANCE-OPS', 'B1-SYNTHETIC-PLATFORM-ONCALL', 'B1-SYNTHETIC-FINANCE-OPS',
    ]);
    const records = await readdir(directory);
    const observations = await Promise.all(records.map(async record => {
      const base = join(directory, record);
      return { base, incident: JSON.parse(await readFile(join(base, 'incident'), 'utf8')) };
    }));
    const matching = observations.filter(record => record.incident.operationId === before.operation.id);
    expect(matching).toHaveLength(1);
    expect(JSON.parse(await readFile(join(matching[0].base, 'blocked_prepared-ack'), 'utf8'))).toEqual({
      recipient: 'B1-SYNTHETIC-FINANCE-OPS', kind: 'blocked_prepared',
    });
    expect(JSON.parse(await readFile(join(matching[0].base, 'delivery-health-ack'), 'utf8'))).toEqual({
      recipient: 'B1-SYNTHETIC-PLATFORM-ONCALL',
    });
    expect(await read(payment.id, ctx.org)).toEqual(before);
    expect(g.invocations).toHaveLength(0);
    expect(g.transmissions).toHaveLength(0);
  }, 20_000);

  it.each(['changed', 'missing'] as const)(
    'B1 correction excludes a %s saved default and records no reschedule when eligibility changes after selection', async change => {
      const g = gateway();
      const dispatcher = new ProviderDispatchService(writer, config, g.port, supervisor.service());
      const ctx = await fixture(dispatcher);
      const payment = await ctx.prepare();
      expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(true);
      await observer.getRepository(PaymentMethod).update({ id: ctx.method.id, organization_id: ctx.org },
        change === 'changed' ? { stripe_payment_method_id: 'pm_changed' } : { is_default: false });
      const before = await read(payment.id, ctx.org);
      expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(false);
      const race = jest.spyOn(ctx.payments, 'findDueRetries').mockResolvedValueOnce([payment]);
      try {
        await expect(new PaymentRetryService(ctx.payments, g.port).retryDuePayments())
          .resolves.toEqual({ attempted: 1, succeeded: 0, failed: 0, rescheduled: 0 });
      } finally {
        race.mockRestore();
      }
      expect(await read(payment.id, ctx.org)).toEqual(before);
      expect(g.invocations).toHaveLength(0);
      expect(g.transmissions).toHaveLength(0);
      await observer.getRepository(PaymentMethod).update({ id: ctx.method.id, organization_id: ctx.org },
        { is_default: true, stripe_payment_method_id: ctx.method.stripe_payment_method_id });
      expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(true);
    }, 15_000,
  );

  it('B1 correction holds and observes a preparation after a namespace change', async () => {
    const g = gateway();
    const runtime = new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_local_fixture', STRIPE_ENVIRONMENT: 'test' });
    const dispatcher = new ProviderDispatchService(writer, runtime, g.port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    const before = await read(payment.id, ctx.org);
    expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(true);
    runtime.set('STRIPE_ACCOUNT_ID', 'acct_different_namespace');
    expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(false);
    const directory = await mkdtemp(join(stateDirectory, 'namespace-incidents-'));
    const intake = new SyntheticIncidentIntake(supervisor, directory, Date.now, async (_recipient, observation) => {
      return 'kind' in observation;
    });
    await dispatcher.observeRecovery(intake, 500);
    const entries = await readdir(directory);
    const matched = (await Promise.all(entries.map(async entry => {
      const folder = join(directory, entry);
      const identity = JSON.parse(await readFile(join(folder, 'incident'), 'utf8'));
      return identity.paymentId === payment.id ? folder : undefined;
    }))).filter(Boolean);
    expect(matched).toHaveLength(1);
    expect(JSON.parse(await readFile(join(matched[0]!, 'blocked_prepared-ack'), 'utf8'))).toEqual({
      kind: 'blocked_prepared', recipient: 'B1-SYNTHETIC-FINANCE-OPS',
    });
    expect(await read(payment.id, ctx.org)).toEqual(before);
    expect(g.invocations).toHaveLength(0);
    runtime.set('STRIPE_ACCOUNT_ID', 'acct_local_fixture');
    expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(true);
  }, 30_000);

  it('B1 correction does not count another worker’s committed settlement', async () => {
    const g = gateway();
    const dispatcher = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(dispatcher);
    const payment = await ctx.prepare();
    expect((await ctx.payments.findDueRetries(new Date(), 500)).some(row => row.id === payment.id)).toBe(true);
    await expect(ctx.payments.attemptWithSavedMethod(payment)).resolves.toMatchObject({ status: 'succeeded', applied: true });
    const before = await read(payment.id, ctx.org);
    const staleSelection = jest.spyOn(ctx.payments, 'findDueRetries').mockResolvedValueOnce([payment]);
    try {
      await expect(new PaymentRetryService(ctx.payments, g.port).retryDuePayments())
        .resolves.toEqual({ attempted: 1, succeeded: 0, failed: 0, rescheduled: 0 });
    } finally {
      staleSelection.mockRestore();
    }
    expect(g.invocations).toHaveLength(1);
    expect(await read(payment.id, ctx.org)).toEqual(before);
  });

  it('B1R-04 agrees with the sealed PostgreSQL operand predicate for malformed bindings', async () => {
    const g = gateway();
    const ctx = await fixture(new ProviderDispatchService(writer, config, g.port, supervisor.service()));
    const payment = await ctx.prepare();
    const { operation } = await read(payment.id, ctx.org);
    const [{ value: stored }] = await observer.query(
      'SELECT to_jsonb(b) AS value FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b WHERE id = $1', [operation.id],
    );
    const clauses = [
      stored,
      { ...stored, payment_id: randomUUID() },
      { ...stored, organization_id: randomUUID() },
      { ...stored, provider_key: null },
      { ...stored, provider_environment: 'dev' },
      { ...stored, request_identity: null },
      { ...stored, request_identity: {} },
      { ...stored, request_identity: { accountId: 7, environment: 'test' } },
      { ...stored, request_identity: { accountId: stored.provider_account_id, environment: null } },
      ...['acct_', 'acct_\n', 'bad_account', 'acct_' + 'x'.repeat(250)].map(account => ({
        ...stored, provider_account_id: account, request_identity: { accountId: account, environment: 'test' },
      })),
    ];
    for (const operand of clauses) {
      const [{ matching }] = await observer.query(`
        SELECT c1b_binding_matches(jsonb_populate_record(NULL::"FINANCE_PAYMENT_PROVIDER_OPERATIONS", $1::jsonb), p) AS matching
        FROM "FINANCE_PAYMENTS" p WHERE p.id = $2 AND p.organization_id = $3
      `, [JSON.stringify(operand), payment.id, ctx.org]);
      expect(classifyProviderPayment(payment, 1, [operand])).toBe(matching ? 'P3' : 'P5');
      expect(classifyProviderPayment(payment, 1, [stored, operand])).toBe('P5');
      expect(classifyProviderPayment(payment, null, [operand])).toBe('P2');
      expect(classifyProviderPayment({ ...payment, operation_kind: 'manual' }, 1, [operand])).toBe('P1');
    }
  });

  it('B1 correction matches SQL for paired NULL and missing payment and binding operands', async () => {
    const g = gateway();
    const ctx = await fixture(new ProviderDispatchService(writer, config, g.port, supervisor.service()));
    const payment = await ctx.prepare();
    const { operation } = await read(payment.id, ctx.org);
    for (const [paymentField, bindingField] of [
      ['id', 'payment_id'], ['organization_id', 'organization_id'], ['idempotency_key', 'provider_key'],
    ] as const) {
      for (const absent of [null, undefined]) {
        const paymentOperand = { ...payment, [paymentField]: absent };
        const bindingOperand = { ...operation, [bindingField]: absent };
        const [{ matching }] = await observer.query(`
          SELECT c1b_binding_matches(
            jsonb_populate_record(NULL::"FINANCE_PAYMENT_PROVIDER_OPERATIONS", $1::jsonb),
            jsonb_populate_record(NULL::"FINANCE_PAYMENTS", $2::jsonb)
          ) AS matching
        `, [JSON.stringify(bindingOperand), JSON.stringify(paymentOperand)]);
        expect(matching).toBe(false);
        expect(classifyProviderPayment(paymentOperand as Payment, 1, [bindingOperand as PaymentProviderOperation])).toBe('P5');
      }
    }
  });

  const defensiveCase = process.env.B1_DEFENSIVE_DATABASE === 'wp04c1b_b1_defensive' ? it : it.skip;
  defensiveCase('reports separate committed damaged-data findings without exposing another tenant (K-35)', async () => {
    const baseOptions = AppDataSource.options;
    if (baseOptions.type !== 'postgres') throw new Error('Defensive fixture requires PostgreSQL');
    const options = { ...baseOptions, database: 'wp04c1b_b1_defensive' };
    const seed = await new DataSource(options).initialize();
    const readOnly = await new DataSource(options).initialize();
    try {
      const organizations = seed.getRepository(Organization);
      const home = await organizations.save({ name: 'Defensive fixture A', currency: 'USD', timezone: 'UTC', locale: 'en-US' });
      const foreign = await organizations.save({ name: 'Defensive fixture B', currency: 'USD', timezone: 'UTC', locale: 'en-US' });
      const branch = await seed.getRepository(Branch).save({
        organization_id: home.id, name: 'Defensive fixture', address: 'Fixture street', phone: '5550100',
      });
      const member = await seed.getRepository(Member).save({
        organization_id: home.id, branch_id: branch.id, global_uuid: randomUUID(), local_id: 1,
        first_name: 'Synthetic', last_name: 'Defensive',
      });
      const invoice = await seed.getRepository(Invoice).save({
        organization_id: home.id, branch_id: branch.id, member_id: member.id,
        invoice_number: `K35-${randomUUID()}`, invoice_date: new Date(), due_date: new Date(),
        subtotal: '12.34', tax_amount: '0.00', total_amount: '12.34', currency: 'USD', status: 'sent',
      });

      const ids = Object.fromEntries(['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'terminal', 'foreign', 'missing', 'null', 'valid']
        .map(label => [label, randomUUID()]));
      const bindingId = randomUUID();
      await seed.transaction(async manager => {
        // This database is a disposable defensive fixture. Ordinary constraint
        // rejection is exercised on the separate, unmodified candidate database.
        await manager.query('SET LOCAL session_replication_role = replica');
        await manager.query('ALTER TABLE "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" ALTER COLUMN provider_operation_id DROP NOT NULL');
        for (const [kind, version, status, label] of [
          ['renewal', 7, 'pending', 'p0'], ['manual', 1, 'succeeded', 'p1'],
          ['renewal', null, 'pending', 'p2'], ['renewal', 1, 'pending', 'p3'],
          ['renewal', 1, 'pending', 'p4'], ['renewal', 1, 'pending', 'p5'], ['renewal', 1, 'succeeded', 'terminal'],
        ] as const) {
          await manager.query(`
            INSERT INTO "FINANCE_PAYMENTS" (id, organization_id, branch_id, member_id, invoice_id,
              payment_method, amount, payment_date, idempotency_key, status, operation_kind, interaction_evidence_version)
            VALUES ($1,$2,$3,$4,$5,'card','12.34',now(),$6,$7,$8,$9)
          `, [ids[label], home.id, branch.id, member.id, invoice.id, ids[label], status, kind, version]);
        }
        for (const label of ['p1', 'p2', 'p3', 'p5']) {
          const key = label === 'p5' ? 'wrong-defensive-key' : ids[label];
          await manager.getRepository(PaymentProviderOperation).insert({
            id: label === 'p3' ? bindingId : randomUUID(), organization_id: home.id, payment_id: ids[label],
            provider_account_id: 'acct_defensive', provider_environment: 'test', provider_key: key,
            request_identity: { accountId: 'acct_defensive', environment: 'test' } as never,
            equivalence_sha256: '0'.repeat(64),
          });
        }
        await manager.getRepository(WebhookEvent).insert({
          provider: 'stripe', provider_event_id: `evt_${randomUUID()}`, event_type: 'payment_intent.succeeded',
          payload: { id: 'unmatched-fixture' }, status: 'processed', error_message: 'unmatched',
        });
        for (const [org, operation, label] of [
          [home.id, randomUUID(), 'missing'],
          [home.id, null, 'null'],
          [home.id, bindingId, 'valid'],
          [foreign.id, bindingId, 'foreign'],
        ] as const) {
          await manager.query(`
            INSERT INTO "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (id, organization_id, provider_operation_id,
              observation_kind, outcome_class, content_sha256, evidence)
            VALUES ($1,$2,$3,'webhook','ambiguous',$4,'{}')
          `, [ids[label], org, operation, '0'.repeat(64)]);
        }
      });

      const p = (label: string, finding_code: string) => ({ payment_id: ids[label], organization_id: home.id, finding_code });
      const d = (label: string, organization_id = home.id) =>
        ({ observation_id: ids[label], organization_id, finding_code: 'missing_operation_link' });
      const expected = [
        p('p0', 'invalid_version'), p('p1', 'inconsistent_provenance'), p('p2', 'inconsistent_provenance'),
        p('p4', 'missing_evidence'), p('p5', 'inconsistent_provenance'), p('terminal', 'missing_evidence'),
        p('terminal', 'terminal_without_definitive_observation'), d('missing'), d('null'),
      ];
      const detector = new ProviderInvariantDetectorService(readOnly);
      const scoped = await detector.scan({ organizationId: home.id });
      const fleet = await detector.scan({ fleetMaintenance: true });
      expect(scoped).toHaveLength(expected.length);
      expect(scoped).toEqual(expect.arrayContaining(expected));
      expect(await detector.scan({ organizationId: foreign.id })).toEqual([d('foreign', foreign.id)]);
      expect(fleet).toHaveLength(expected.length + 1);
      expect(fleet).toEqual(expect.arrayContaining([...expected, d('foreign', foreign.id)]));
    } finally {
      await readOnly.destroy();
      await seed.destroy();
    }
  });

  it('retains linked append-only evidence and supports the named parent-first lifecycle (K-18/K-33)', async () => {
    const g = gateway();
    const d = new ProviderDispatchService(writer, config, g.port, supervisor.service());
    const ctx = await fixture(d);
    const payment = await ctx.prepare();
    const ready = await read(payment.id, ctx.org);
    const binding = ready.operation;
    const now = new Date();
    const attempt = await observer.getRepository(PaymentDispatchAttempt).save({
      organization_id: ctx.org, provider_operation_id: binding.id, ownership_generation: 1, created_at: now,
    });
    const evidence = { httpStatus: 200, status: 'succeeded', objectId: 'pi_local' };
    const observation = {
      organization_id: ctx.org, provider_operation_id: binding.id, observation_kind: 'response' as const,
      outcome_class: 'terminal_success' as const, evidence, content_sha256: providerContentHash(evidence),
    };
    await expect(observer.getRepository(PaymentProviderObservation).insert({
      ...observation, provider_operation_id: randomUUID(),
    })).rejects.toMatchObject({ driverError: { code: '23503' } });
    await observer.getRepository(PaymentProviderObservation).insert([{ ...observation, attempt_id: attempt.id },
      { ...observation, attempt_id: null }]);
    await expect(observer.getRepository(PaymentDispatchAttempt).delete(attempt.id))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(observer.getRepository(PaymentProviderOperation).update(binding.id, { provider_key: 'tampered' }))
      .rejects.toMatchObject({ driverError: { code: '23514' } });
    const constraints = ['FK_c1b_operation_payment', 'FK_c1b_attempt_operation',
      'FK_c1b_observation_operation', 'FK_c1b_observation_attempt'].map(name => `"${name}"`).join(', ');
    await writer.transaction(async manager => {
      await manager.getRepository(Payment).findOneOrFail({
        where: { organization_id: ctx.org, id: payment.id }, lock: { mode: 'pessimistic_write' },
      });
      await manager.query(`SET CONSTRAINTS ${constraints} DEFERRED`);
      await manager.getRepository(Payment).delete({ id: payment.id, organization_id: ctx.org });
      await manager.getRepository(PaymentProviderObservation).delete({ provider_operation_id: binding.id, organization_id: ctx.org });
      await manager.getRepository(PaymentDispatchAttempt).delete({ id: attempt.id, organization_id: ctx.org });
      await manager.getRepository(PaymentProviderOperation).delete({ id: binding.id, organization_id: ctx.org });
      await manager.query(`SET CONSTRAINTS ${constraints} IMMEDIATE`);
    });
    expect(await observer.getRepository(Payment).countBy({ id: payment.id })).toBe(0);
    expect(await observer.getRepository(PaymentProviderObservation).countBy({ provider_operation_id: binding.id })).toBe(0);
    expect(await observer.getRepository(PaymentDispatchAttempt).countBy({ id: attempt.id })).toBe(0);
    expect(await observer.getRepository(PaymentProviderOperation).countBy({ id: binding.id })).toBe(0);
    expect(await observer.getRepository(Invoice).countBy({ id: ctx.invoice.id, organization_id: ctx.org })).toBe(1);
  });
});
