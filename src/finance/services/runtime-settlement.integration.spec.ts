import { operatorHttp } from './__fixtures__/settlement-operator-http';
import { DISCREPANCIES, DISCREPANCY_JOURNAL } from '../settlement-discrepancy';
import { SettlementDiscrepanciesService } from './settlement-discrepancies.service';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource, EntityManager } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { Member } from '../../members/entities/member.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { MembersService } from '../../members/services/members.service';
import { Membership } from '../../memberships/entities/membership.entity';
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
import { receiveSyntheticWebhook, SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { recordingHttpClient } from './__fixtures__/recording-http-client';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentRetryService } from './payment-retry.service';
import { PaymentsService } from './payments.service';
import { PaymentGatewayPort } from './payment-gateway.port';
import { ProviderDispatchService } from './provider-dispatch.service';
import { providerContentHash } from '../provider-identity';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { TaxRatesService } from './tax-rates.service';
import { WebhookEventProcessor } from './webhook-event.processor';

import Stripe from 'stripe';
import { writeFile } from 'node:fs/promises';
import { GatewayWebhookService, WEBHOOK_CONTENT_CONFLICT } from './gateway-webhook.service';
import { MembershipHistory } from '../../memberships/entities/membership-history.entity';
import { MembershipDiscount } from '../../memberships/entities/membership-discount.entity';

const enabled = process.env.RUN_DB_INTEGRATION === '1' && /^wp04c3_runtime_[a-z]+$/.test(process.env.DB_DATABASE ?? '');
const reconciliation = process.env.C3_RECONCILIATION === '1';
const integration = enabled ? describe : describe.skip;
const account = 'acct_local_fixture';
const config = new ConfigService({ STRIPE_ACCOUNT_ID: account, STRIPE_ENVIRONMENT: 'test',
  STRIPE_SECRET_KEY: 'sk_test_synthetic', STRIPE_WEBHOOK_SECRET: 'whsec_b1_fixture' });
const price = '12.34';
const cycle = '2020-02-01';
type Reply = Parameters<typeof recordingHttpClient>[0][number];
type Fault = 'intent-ack' | 'rollback' | 'settlement-ack';

integration('WP-04C3 runtime evidence gate on owned PostgreSQL', () => {
  let writer: DataSource;
  let observer: DataSource;
  let supervisor: SyntheticProviderSupervisor;
  const scratch = process.env.C3_SCRATCH ?? '';
  const evidence: { name: string; fixtures: unknown[] }[] = [];
  let snapshots: (() => Promise<unknown>)[] = [];

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' || !process.env.DB_PORT ||
        ['5432', '5433'].includes(process.env.DB_PORT) || !scratch) {
      throw new Error('Enable only on owned loopback PostgreSQL with a scratch directory');
    }
    writer = await new DataSource(AppDataSource.options).initialize();
    observer = await new DataSource(AppDataSource.options).initialize();
    const [{ count }] = await observer.query('SELECT count(*)::int FROM typeorm_migrations');
    expect(count).toBe(68);
    supervisor = await SyntheticProviderSupervisor.start(observer, join(scratch, 'authority'));
  }, 25000);
  beforeEach(() => { snapshots = []; });
  afterEach(async () => {
    evidence.push({ name: expect.getState().currentTestName ?? '', fixtures: await Promise.all(snapshots.map(read => read())) });
  });
  afterAll(async () => {
    if (scratch) await writeFile(join(scratch, 'database-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
    if (writer?.isInitialized) await writer.destroy();
    if (observer?.isInitialized) await observer.destroy();
  });

  class FaultedDispatcher extends ProviderDispatchService {
    beforeCommit?: (manager: EntityManager) => Promise<void>;

    constructor(gateway: PaymentGatewayPort, private readonly fault?: Fault) {
      super(writer, config, gateway, supervisor.service());
    }

    protected async runIntent<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
      const result = await super.runIntent(work);
      if (this.fault === 'intent-ack') throw new Error('Synthetic lost intent acknowledgment');
      return result;
    }

    protected async runSettlement<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
      const result = await super.runSettlement(async manager => {
        const settled = await work(manager);
        await this.beforeCommit?.(manager);
        if (this.fault === 'rollback') throw new Error('Synthetic post-outcome rollback');
        return settled;
      });
      if (this.fault === 'settlement-ack') throw new Error('Synthetic lost settlement acknowledgment');
      return result;
    }
  }

  async function fixture(fault?: Fault, withMembership = false, legacy = false) {
    const { id: org } = await observer.getRepository(Organization).save({
      name: 'C3 fixture', currency: 'EUR', timezone: 'UTC', locale: 'en-IN',
    });
    const branch = await observer.getRepository(Branch).save({
      organization_id: org, name: 'Fixture', address: 'Fixture', phone: '000',
    });
    const member = await observer.getRepository(Member).save({
      organization_id: org, branch_id: branch.id, global_uuid: randomUUID(), local_id: 1,
      first_name: 'Synthetic', last_name: 'Member',
    });
    const plan = withMembership ? await observer.getRepository(MembershipPlan).save({
      organization_id: org, name: 'C3', price, currency: 'EUR', billing_period: 'monthly', duration_days: 30,
    }) : null;
    const membership = plan ? await observer.getRepository(Membership).save({
      organization_id: org, branch_id: branch.id, member_id: member.id, plan_id: plan.id,
      status: 'active', start_date: '2020-01-01', end_date: cycle, renewal_date: cycle,
      price_at_signup: price, currency_at_signup: 'EUR',
    }) : null;
    const [{ id: actor }] = await observer.query(
      'INSERT INTO "IDENTITY_USERS" (email,password_hash,first_name,last_name) VALUES ($1,$2,$3,$4) RETURNING id',
      [randomUUID() + '@example.test', 'fixture', 'Synthetic', 'Operator']);
    const invoice = await observer.getRepository(Invoice).save({
      organization_id: org, branch_id: branch.id, member_id: member.id, membership_id: membership?.id,
      invoice_number: randomUUID(), invoice_date: new Date(), due_date: new Date(),
      subtotal: price, tax_amount: '0.00', total_amount: price, currency: 'EUR', status: 'sent',
    });
    await observer.getRepository(PaymentMethod).save({
      organization_id: org, member_id: member.id, stripe_customer_id: 'cus_fixture',
      stripe_payment_method_id: 'pm_fixture', is_default: true,
    });
    const replies: Reply[] = [];
    const transport = recordingHttpClient(replies);
    const gateway = new StripePaymentGatewayAdapter(config, transport.client);
    const charge = jest.spyOn(gateway, 'charge');
    const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
    const tenant = { getCurrentOrganizationId: async () => org, getCurrentUserId: async () => actor } as TenantContextService;
    const outbox = new OutboxService(repo(OutboxEntity));
    const invoices = new InvoicesService(repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
      writer, tenant, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer), new TaxRatesService(repo(TaxRate), tenant));
    const members = new MembersService(repo(Member), repo(MemberProfile), writer, undefined as never, tenant, outbox);
    const make = (injected?: Fault) => {
      const dispatcher = new FaultedDispatcher(gateway, injected);
      const payments = new PaymentsService(repo(Payment), repo(Invoice), writer, tenant, outbox, invoices,
        new PaymentMethodsService(repo(PaymentMethod), tenant, members), gateway, dispatcher, config);
      return { payments, dispatcher, worker: new WebhookEventProcessor(writer, payments),
        retries: new PaymentRetryService(payments, gateway) };
    };
    const service = make(fault);
    const facts = {
      organization_id: org, branch_id: branch.id, member_id: member.id, invoice_id: invoice.id,
      payment_method: 'card', amount: price, status: 'pending', operation_kind: 'renewal',
      payment_date: new Date(), idempotency_key: membership ? 'membership-renewal:' + membership.id + ':' + cycle : randomUUID(),
    };
    const payment = legacy ? await writer.transaction(async manager => {
      // Reproduce a pre-66 row on this isolated DB. This fixture does not change
      // trigger definitions or relax enforcement in any subsequent transaction.
      await manager.query("SET LOCAL session_replication_role = 'replica'");
      const saved = await manager.getRepository(Payment).save({ ...facts, operation_kind: 'unknown' });
      await manager.query('UPDATE "FINANCE_PAYMENTS" SET interaction_evidence_version = NULL WHERE id = $1', [saved.id]);
      return saved;
    }) : await writer.transaction(manager =>
      service.payments.prepareRenewalPayment(manager, manager.getRepository(Payment).create(facts)));
    const obj = { id: 'pi_' + randomUUID().replace(/-/g, ''), status: 'succeeded', livemode: false, amount: 1234,
      currency: 'eur', amount_received: 1234, metadata: { organizationId: org, paymentId: payment.id } };
    const respond = (body: object = obj, namespace: string | null = account) =>
      replies.push({ status: 200, body, headers: { 'request-id': 'req_' + randomUUID().replace(/-/g, ''),
        ...(namespace ? { 'stripe-account': namespace } : {}) } });
    const event = (body: object = obj, namespace: string | null = account, livemode: unknown = false,
      type = 'payment_intent.succeeded', id = 'evt_' + randomUUID()) => ({
      id, type, ...(namespace ? { account: namespace } : {}), livemode, data: { object: body },
    });
    const receiptIds: string[] = [];
    const receive = async (input = event()) => {
      const stored = await receiveSyntheticWebhook(observer, input);
      receiptIds.push(stored.id);
      return stored;
    };
    const scope = { organization_id: org };
    const read = async () => ({
      payment: await observer.getRepository(Payment).findOneByOrFail({ ...scope, id: payment.id }),
      invoice: (await observer.query('SELECT * FROM "FINANCE_INVOICES" WHERE id = $1 AND organization_id = $2', [invoice.id, org]))[0],
      membership: membership && await observer.getRepository(Membership).findOneByOrFail({ ...scope, id: membership.id }),
      bindings: await observer.getRepository(PaymentProviderOperation).findBy(scope),
      attempts: await observer.getRepository(PaymentDispatchAttempt).findBy(scope),
      observations: await observer.getRepository(PaymentProviderObservation).findBy(scope),
      reconciliation: await observer.query('SELECT * FROM "FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS" WHERE organization_id = $1', [org]),
      events: await observer.getRepository(OutboxEntity).findBy({ correlationId: invoice.id }),
      paid: (await observer.query('SELECT coalesce(sum(amount),0)::text AS paid FROM "FINANCE_PAYMENTS" WHERE invoice_id = $1 AND status = $2',
        [invoice.id, 'succeeded']))[0].paid as string,
    });
    const discrepancies = async () => ({
      cases: await observer.query(`SELECT * FROM ${DISCREPANCIES} WHERE organization_id = $1 ORDER BY created_at, id`, [org]),
      journal: await observer.query<{ id: string; kind: string; facts: { observed: { capturedAmount?: number } } }[]>(`SELECT * FROM ${DISCREPANCY_JOURNAL}
        WHERE organization_id = $1 ORDER BY created_at, id`, [org]),
    });
    const operator = (scope = org, user = actor) => new SettlementDiscrepanciesService(observer, {
      assertAuthenticated: async () => user, getCurrentOrganizationId: async () => scope,
    } as TenantContextService);
    const before = await read();
    snapshots.push(async () => ({ before, after: await read(), discrepancies: await discrepancies(), gatewayCalls: charge.mock.calls.length,
      httpClientCalls: transport.invocations.length, idempotencyKeys: transport.invocations.map(row => row.key),
      receipts: await observer.query('SELECT id,status,error_message FROM "FINANCE_WEBHOOK_EVENTS" WHERE id = ANY($1::uuid[]) ORDER BY id', [receiptIds]) }));
    const dispatch = () => service.payments.process(payment.id);
    const nonterminal = async (namespace = account) => {
      respond({ ...obj, status: 'processing', amount_received: 0 }, namespace);
      await dispatch();
      expect((await read()).payment.status).toBe('pending');
    };
    const memberships = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
      repo(MembershipDiscount), writer, tenant, outbox, invoices, service.payments);
    return { org, invoice, membership, memberships, payment, obj, replies, transport, charge, before,
      dispatch, respond, nonterminal, event, receive, read, actor, operator, discrepancies, ...service, restart: () => make() };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;

  async function paid(f: Fixture, calls = 1) {
    const state = await f.read();
    expect(state.payment).toMatchObject({ status: 'succeeded', amount: price, retry_count: calls });
    expect(state.invoice).toMatchObject({ status: 'paid', total_amount: price });
    expect(state.invoice.paid_at).not.toBeNull();
    expect(state.paid).toBe(price);
    expect(state.events).toEqual([expect.objectContaining({ eventType: 'PaymentSucceeded' })]);
    expect(JSON.parse(state.events[0].payload)).toMatchObject({
      eventVersion: 'v1', payload: { amount: price, paymentId: f.payment.id },
    });
    expect(state.attempts).toHaveLength(calls);
    expect(f.charge).toHaveBeenCalledTimes(calls);
    expect(f.transport.invocations).toHaveLength(calls);
    expect(state.bindings[0]?.provider_key ?? f.payment.idempotency_key).toBe(f.payment.idempotency_key);
    return state;
  }

  async function refused(f: Fixture, calls = 1) {
    const state = await f.read();
    expect(state.payment.status).toBe('pending');
    expect(state.invoice).toEqual(f.before.invoice);
    expect(state.paid).toBe('0');
    expect(state.events).toEqual([]);
    expect(state.membership).toEqual(f.before.membership);
    expect(state.reconciliation).toEqual([]);
    expect(state.bindings).toHaveLength(1);
    expect(state.bindings[0].provider_key).toBe(f.payment.idempotency_key);
    expect(state.bindings[0].request_identity).toEqual(f.before.bindings[0].request_identity);
    expect(state.attempts).toHaveLength(calls);
    expect(f.charge).toHaveBeenCalledTimes(calls);
    expect(f.transport.invocations).toHaveLength(calls);
    expect(state.observations.some(row => row.outcome_class === 'terminal_success' && !row.evidence_conflict)).toBe(false);
    return state;
  }

  if (reconciliation) {
    registerReconciliationCases();
    return;
  }

  it('settles an immediate authenticated response', async () => {
    const f = await fixture();
    f.respond();
    await f.dispatch();
    expect((await paid(f)).observations[0].evidence).toMatchObject({
      amount: 1234, currency: 'eur', capturedAmount: 1234, accountId: account, environment: 'test', source: 'response',
    });
  });

  it('settles a response from an already authorized retry', async () => {
    const f = await fixture();
    f.respond();
    await expect(f.retries.retryDuePayments()).resolves.toMatchObject({ succeeded: 1 });
    await paid(f);
  });

  it('settles an attributable signed webhook without a new dispatch', async () => {
    const f = await fixture();
    await f.nonterminal();
    await f.receive();
    await f.worker.processBatch(10);
    await paid(f);
  });

  const responses: [string, (f: Fixture) => object, (string | null)?][] = [
    ['tenant', f => ({ ...f.obj, metadata: { ...f.obj.metadata, organizationId: randomUUID() } })],
    ['payment', f => ({ ...f.obj, metadata: { ...f.obj.metadata, paymentId: randomUUID() } })],
    ['missing metadata', f => ({ ...f.obj, metadata: undefined })],
    ['unusable object', f => ({ ...f.obj, id: 'not-a-provider-object' })],
    ['account', f => f.obj, 'acct_foreign'],
    ['missing account', f => f.obj, null],
    ['mode', f => ({ ...f.obj, livemode: true })],
    ['missing mode', f => ({ ...f.obj, livemode: undefined })],
    ['amount', f => ({ ...f.obj, amount: 1235 })],
    ['malformed amount', f => ({ ...f.obj, amount: '1234' })],
    ['currency', f => ({ ...f.obj, currency: 'usd' })],
    ['partial capture', f => ({ ...f.obj, amount_received: 1000 })],
    ['excess capture', f => ({ ...f.obj, amount_received: 2000 })],
    ['missing capture', f => ({ ...f.obj, amount_received: undefined })],
  ];
  it.each(responses)('refuses response %s independently', async (_name, change, namespace = account) => {
    const f = await fixture();
    f.respond(change(f), namespace);
    await f.dispatch();
    await refused(f);
    await f.restart().payments.attemptWithSavedMethod(f.payment);
    await refused(f);
  });

  const webhooks: [string, (f: Fixture) => ReturnType<Fixture['event']>][] = [
    ['tenant', f => f.event({ ...f.obj, metadata: { ...f.obj.metadata, organizationId: randomUUID() } })],
    ['payment', f => f.event({ ...f.obj, metadata: { ...f.obj.metadata, paymentId: randomUUID() } })],
    ['unlinked object', f => f.event({ ...f.obj, id: 'pi_unlinked' })],
    ['account', f => f.event(f.obj, 'acct_foreign')],
    ['missing account', f => f.event(f.obj, null)],
    ['mode', f => f.event(f.obj, account, true)],
    ['missing mode', f => f.event(f.obj, account, null)],
    ['amount', f => f.event({ ...f.obj, amount: 1235 })],
    ['currency', f => f.event({ ...f.obj, currency: 'usd' })],
    ['partial capture', f => f.event({ ...f.obj, amount_received: 1000 })],
    ['missing capture', f => f.event({ ...f.obj, amount_received: undefined })],
  ];
  it.each(webhooks)('refuses signed webhook %s independently', async (_name, change) => {
    const f = await fixture();
    await f.nonterminal();
    await f.receive(change(f));
    await f.worker.processBatch(10);
    await refused(f);
  });

  it('refuses invalid signatures before intake', async () => {
    const f = await fixture();
    const signed = f.event();
    const webhook = new GatewayWebhookService(config, observer.getRepository(WebhookEvent));
    await expect(webhook.receive(Buffer.from(JSON.stringify(signed)), 'invalid')).rejects.toThrow('Invalid webhook signature');
    expect(await observer.getRepository(WebhookEvent).countBy({ provider_event_id: signed.id })).toBe(0);
    await refused(f, 0);
  });

  it('refuses stale webhook generations', async () => {
    const f = await fixture();
    await f.nonterminal();
    await observer.query('UPDATE "FINANCE_PAYMENT_PROVIDER_OPERATIONS" SET ownership_generation = 2 WHERE payment_id = $1', [f.payment.id]);
    await f.receive();
    await f.worker.processBatch(10);
    await refused(f);
  });

  it('does not use a contradictory nonterminal response as an object link', async () => {
    const f = await fixture();
    await f.nonterminal('acct_foreign');
    await f.receive();
    await f.worker.processBatch(10);
    await refused(f);
  });

  it('refuses conflicting frozen and local financial facts', async () => {
    const f = await fixture();
    const send = f.transport.client.makeRequest.bind(f.transport.client);
    f.transport.client.makeRequest = async (...args) => {
      await observer.query('UPDATE "FINANCE_PAYMENTS" SET amount = $2 WHERE id = $1', [f.payment.id, '12.35']);
      return send(...args);
    };
    f.respond();
    await f.dispatch();
    expect((await refused(f)).payment.amount).toBe('12.35');
  });

  it('rechecks eligibility after transport and refuses an invoice no longer eligible', async () => {
    const f = await fixture();
    const send = f.transport.client.makeRequest.bind(f.transport.client);
    f.transport.client.makeRequest = async (...args) => {
      await observer.query('UPDATE "FINANCE_INVOICES" SET status = $2 WHERE id = $1', [f.invoice.id, 'void']);
      return send(...args);
    };
    f.respond();
    await f.dispatch();
    const state = await f.read();
    expect(state.payment.status).toBe('pending');
    expect(state.invoice.status).toBe('void');
    expect(state.events).toEqual([]);
    expect(state.attempts).toHaveLength(1);
    expect(f.transport.invocations).toHaveLength(1);
  });

  it('refuses fact-perfect evidence supplied as a webhook without signed inbox authority', async () => {
    const f = await fixture();
    await f.nonterminal();
    await writer.transaction(manager => f.payments.applyWebhookOutcome(manager, f.payment,
      { succeeded: true, classification: 'terminal_success' },
      { organizationId: f.org, paymentId: f.payment.id, objectId: f.obj.id, accountId: account,
        source: 'webhook', environment: 'test', amount: 1234, capturedAmount: 1234, currency: 'eur', status: 'succeeded' }));
    const callback = jest.fn();
    await writer.transaction(manager => f.dispatcher.observeWebhook(manager, f.payment, randomUUID(), callback));
    expect(callback).not.toHaveBeenCalled();
    await refused(f);
  });

  it('denies settlement bypass despite SQL-compatible terminal evidence', async () => {
    const f = await fixture();
    await f.nonterminal();
    const current = await f.read();
    await observer.getRepository(PaymentProviderOperation).update(current.bindings[0].id, { state: 'observed_terminal_success' });
    await observer.getRepository(PaymentProviderObservation).insert({
      organization_id: f.org, provider_operation_id: current.bindings[0].id, attempt_id: current.attempts[0].id,
      observation_kind: 'response', outcome_class: 'terminal_success', content_sha256: 'b'.repeat(64),
      evidence: { objectId: f.obj.id },
    });
    await writer.transaction(manager => f.payments.applyGatewayOutcome(manager, f.payment.id,
      { succeeded: true, classification: 'terminal_success' }, { organizationId: f.org, generation: 1 }));
    await f.payments.applyRetryOutcome(f.payment.id, { succeeded: true }, { organizationId: f.org, maxAttempts: 3 });
    const after = await f.read();
    expect(after.payment.status).toBe('pending');
    expect(after.invoice.status).toBe('sent');
    expect(after.events).toEqual([]);
    expect(f.charge).toHaveBeenCalledTimes(1);
  });

  it('blocks a committed attributable terminal conflict before response settlement across restart', async () => {
    const f = await fixture();
    f.respond();
    const send = f.transport.client.makeRequest.bind(f.transport.client);
    f.transport.client.makeRequest = async (...args) => {
      await f.receive(f.event({ ...f.obj, amount_received: 1000 }));
      return send(...args);
    };
    await f.dispatch();
    expect((await refused(f)).observations.some(row => row.evidence_conflict)).toBe(true);
    await f.receive();
    await f.restart().worker.processBatch(10);
    await refused(f);
  });

  it('retains the original same-ID content and conflict marker on rollback and restart', async () => {
    const f = await fixture();
    await f.nonterminal();
    const event = f.event();
    const first = await f.receive(event);
    await f.receive(f.event({ ...f.obj, amount_received: 1000 }, account, false, event.type, event.id));
    const stored = await observer.getRepository(WebhookEvent).findOneByOrFail({ id: first.id });
    expect(stored.payload).toEqual(first.payload);
    expect(stored.error_message).toBe(WEBHOOK_CONTENT_CONFLICT);
    const original = f.payments.applyWebhookOutcome.bind(f.payments);
    jest.spyOn(f.payments, 'applyWebhookOutcome').mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new Error('Synthetic marker rollback');
    });
    await f.worker.processBatch(10);
    expect((await observer.getRepository(WebhookEvent).findOneByOrFail({ id: first.id })).error_message)
      .toBe(WEBHOOK_CONTENT_CONFLICT);
    await f.restart().worker.processBatch(10);
    await refused(f);
  });

  it('records a terminal conflict after settlement and ignores a late nonterminal event', async () => {
    const f = await fixture();
    f.respond();
    await f.dispatch();
    const before = await paid(f);
    await f.receive(f.event({ ...f.obj, amount_received: 1000 }));
    await f.receive(f.event({ ...f.obj, status: 'requires_payment_method' }, account, false, 'payment_intent.payment_failed'));
    await f.restart().worker.processBatch(10);
    const after = await paid(f);
    expect([after.payment, after.invoice, after.events]).toEqual([before.payment, before.invoice, before.events]);
    expect(after.observations.some(row => row.evidence_conflict && row.outcome_class === 'ambiguous')).toBe(true);
  });

  it('deduplicates same-ID delivery and equivalent evidence from different events', async () => {
    const f = await fixture();
    await f.nonterminal();
    const event = f.event();
    await f.receive(event);
    await f.receive(event);
    await f.receive();
    await f.worker.processBatch(10);
    expect((await paid(f)).observations.filter(row => row.observation_kind === 'webhook')).toHaveLength(1);
  });

  it('serializes a response racing a linked webhook with exactly one committed success', async () => {
    const f = await fixture();
    f.respond();
    const send = f.transport.client.makeRequest.bind(f.transport.client);
    let worker: Promise<number> | undefined;
    f.transport.client.makeRequest = async (...args) => {
      const pending = await f.read();
      const link = { objectId: f.obj.id, status: 'processing' };
      // Owned fixture for an already-attributed observation on this committed attempt.
      await observer.getRepository(PaymentProviderObservation).insert({
        organization_id: f.org, provider_operation_id: pending.bindings[0].id, attempt_id: pending.attempts[0].id,
        observation_kind: 'response', outcome_class: 'nonterminal', content_sha256: providerContentHash(link), evidence: link,
      });
      await f.receive();
      worker = f.worker.processBatch(1);
      return send(...args);
    };
    await f.dispatch();
    await worker;
    const state = await f.read();
    expect(state.payment.status).toBe('succeeded');
    expect(state.invoice.status).toBe('paid');
    expect(state.events).toHaveLength(1);
    expect(state.paid).toBe(price);
    expect(state.attempts).toHaveLength(1);
    expect(f.charge).toHaveBeenCalledTimes(1);
    expect(f.transport.invocations).toHaveLength(1);
  });

  it('rolls back settlement and cannot redispatch after restarting the dispatcher', async () => {
    const f = await fixture('rollback');
    f.respond();
    await expect(f.dispatch()).rejects.toThrow('Synthetic post-outcome rollback');
    expect((await refused(f)).observations).toEqual([]);
    await f.restart().payments.attemptWithSavedMethod(f.payment);
    await refused(f);
  });

  it('replays an attributable signed observation after rollback and restart', async () => {
    const f = await fixture();
    await f.nonterminal();
    await f.receive();
    const original = f.payments.applyGatewayOutcome.bind(f.payments);
    jest.spyOn(f.payments, 'applyGatewayOutcome').mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new Error('Synthetic webhook rollback after financial writes');
    });
    await f.worker.processBatch(10);
    await refused(f);
    await f.restart().worker.processBatch(10);
    await paid(f);
  });

  it('keeps a lost response pending without another provider invocation', async () => {
    const f = await fixture();
    f.replies.push(Object.assign(new Error('Synthetic timeout'), { code: 'ETIMEDOUT' }));
    await f.dispatch();
    await refused(f);
    await f.restart().payments.attemptWithSavedMethod(f.payment);
    await refused(f);
  });

  it('does not charge after uncertain intent commit acknowledgment', async () => {
    const f = await fixture('intent-ack');
    await expect(f.dispatch()).rejects.toThrow();
    await f.restart().payments.attemptWithSavedMethod(f.payment);
    const state = await f.read();
    expect(state.payment.status).toBe('pending');
    expect(state.attempts).toHaveLength(1);
    expect(state.events).toEqual([]);
    expect(f.charge).not.toHaveBeenCalled();
    expect(f.transport.invocations).toEqual([]);
  });

  it('does not charge again after a lost settlement commit acknowledgment', async () => {
    const f = await fixture('settlement-ack');
    f.respond();
    await expect(f.dispatch()).rejects.toThrow('Synthetic lost settlement acknowledgment');
    await f.restart().payments.attemptWithSavedMethod(f.payment);
    await paid(f);
  });

  it('preserves cancellation and records one OD-E01 Finance Operations observation', async () => {
    const f = await fixture(undefined, true);
    const send = f.transport.client.makeRequest.bind(f.transport.client);
    f.transport.client.makeRequest = async (...args) => {
      await f.memberships.cancel(f.membership!.id, { reason: 'Synthetic cancelled before return' });
      return send(...args);
    };
    f.respond();
    await f.dispatch();
    const state = await paid(f);
    expect(state.membership).toMatchObject({ status: 'cancelled', end_date: cycle, renewal_date: cycle });
    expect(state.reconciliation).toEqual([expect.objectContaining({
      payment_id: f.payment.id, invoice_id: f.invoice.id, membership_id: f.membership!.id,
    })]);
    await f.receive();
    await f.worker.processBatch(10);
    expect((await f.read()).reconciliation).toEqual(state.reconciliation);
  });

  it('preserves definitive-decline behavior and surfaces a later contradictory success', async () => {
    const f = await fixture();
    f.replies.push({ status: 402, headers: { 'stripe-account': account }, body: { error: {
      type: 'card_error', code: 'card_declined', payment_intent: { ...f.obj, status: 'requires_payment_method' },
    } } });
    await f.dispatch();
    const before = await f.read();
    expect(before.payment).toMatchObject({ status: 'failed', retry_count: 1 });
    expect(before.events).toEqual([expect.objectContaining({ eventType: 'PaymentFailed' })]);
    await f.receive();
    await f.worker.processBatch(10);
    const after = await f.read();
    expect([after.payment, after.invoice, after.events]).toEqual([before.payment, before.invoice, before.events]);
    expect(after.observations.some(row => row.evidence_conflict)).toBe(true);
    expect(f.transport.invocations).toHaveLength(1);
  });

  it('does not apply C1B proof rules to accepted P2 legacy success', async () => {
    const f = await fixture(undefined, false, true);
    await f.receive(f.event({ id: f.obj.id, status: 'succeeded', metadata: { paymentId: f.payment.id } }, null, undefined));
    await f.worker.processBatch(10);
    expect((await paid(f, 0)).bindings).toEqual([]);
  });
  function registerReconciliationCases() {
    function barrier<T>() {
      let release!: (value: T) => void;
      const wait = new Promise<T>(resolve => { release = resolve; });
      return { wait, release };
    }

    async function pid(manager: EntityManager): Promise<number> {
      return (await manager.query('SELECT pg_backend_pid() AS pid'))[0].pid;
    }

    async function blocked(blocker: number, type = 'advisory') {
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const rows = await observer.query(`SELECT pid FROM pg_locks
          WHERE locktype = $2 AND NOT granted AND $1 = ANY(pg_blocking_pids(pid))`, [blocker, type]);
        if (rows.length) return;
        await new Promise<void>(resolve => setImmediate(resolve));
      }
      throw new Error('Expected a separate PostgreSQL session to wait on ' + type);
    }

    async function receiptUnit(event: ReturnType<Fixture['event']>) {
      const unit = observer.createQueryRunner();
      await unit.startTransaction('READ COMMITTED');
      try {
        const body = JSON.stringify(event);
        const signature = new Stripe('sk_test_synthetic').webhooks.generateTestHeaderString({
          payload: body, secret: 'whsec_b1_fixture',
        });
        await new GatewayWebhookService(config, unit.manager.getRepository(WebhookEvent)).receive(Buffer.from(body), signature);
        return unit;
      } catch (error) {
        await unit.rollbackTransaction();
        await unit.release();
        throw error;
      }
    }

    async function finishReceipt(unit: Awaited<ReturnType<typeof receiptUnit>>, commit: boolean) {
      try { await (commit ? unit.commitTransaction() : unit.rollbackTransaction()); }
      finally { await unit.release(); }
    }

    it.each(['immediate', 'retry'] as const)('%s waits for committed conflict and refuses settlement', async channel => {
      const f = await fixture(undefined, true);
      f.respond();
      const conflict = f.event({ ...f.obj, amount_received: 1000 });
      const unit = await receiptUnit(conflict);
      const outcome = channel === 'immediate' ? f.dispatch() : f.retries.retryDuePayments();
      try {
        await blocked(await pid(unit.manager));
        expect((await f.read()).events).toEqual([]);
        expect((await f.discrepancies()).cases).toEqual([]);
      } finally {
        await finishReceipt(unit, true);
        await outcome;
      }
      const state = await refused(f);
      expect(state.membership).toEqual(f.before.membership);
      const record = await f.discrepancies();
      expect(record.cases).toEqual([expect.objectContaining({ status: 'open' })]);
      expect(record.journal.filter(row => row.kind === 'evidence')).toEqual(expect.arrayContaining([
        expect.objectContaining({ facts: expect.objectContaining({ sourceId: conflict.id, expected: expect.objectContaining({ amount: 1234 }),
          observed: expect.objectContaining({ capturedAmount: 1000 }) }) }),
      ]));
    }, 45000);

    it.each(['immediate', 'retry', 'webhook'] as const)('%s settlement commits before intake and stays settled', async channel => {
      const f = await fixture();
      const arrived = barrier<number>();
      const release = barrier<void>();
      if (channel === 'webhook') {
        await f.nonterminal();
        await f.receive();
        const original = f.payments.applyWebhookOutcome.bind(f.payments);
        jest.spyOn(f.payments, 'applyWebhookOutcome').mockImplementationOnce(async (...args) => {
          const disposition = await original(...args);
          arrived.release(await pid(args[0]));
          await release.wait;
          return disposition;
        });
      } else {
        f.respond();
        f.dispatcher.beforeCommit = async manager => { arrived.release(await pid(manager)); await release.wait; };
      }
      const outcome = channel === 'webhook' ? f.worker.processBatch(10) :
        channel === 'retry' ? f.retries.retryDuePayments() : f.dispatch();
      const blocker = await Promise.race([arrived.wait, outcome.then(() => { throw new Error('Settlement missed the barrier'); })]);
      const event = f.event({ ...f.obj, amount: 1000, amount_received: 1000 });
      const inbound = f.receive(event);
      try {
        await blocked(blocker);
        expect((await f.read()).events).toEqual([]);
        expect((await f.discrepancies()).cases).toEqual([]);
      } finally {
        release.release();
        await Promise.all([outcome, inbound]);
      }
      const beforeReplay = await paid(f);
      const reopened = f.restart();
      await f.receive(event);
      await reopened.worker.processBatch(10);
      const afterReplay = await paid(f);
      expect([afterReplay.payment, afterReplay.invoice, afterReplay.events])
        .toEqual([beforeReplay.payment, beforeReplay.invoice, beforeReplay.events]);
      const { cases, journal } = await f.discrepancies();
      expect(cases).toEqual([expect.objectContaining({ status: 'open', revision: 1 })]);
      expect(journal.filter(row => row.kind === 'evidence')).toHaveLength(1);
    }, 45000);

    it('conflict-first webhook settlement refuses the same-ID variants across restart', async () => {
      const f = await fixture();
      await f.nonterminal();
      const original = f.event();
      const first = await f.receive(original);
      const variant = f.event({ ...f.obj, amount_received: 999 }, account, false, original.type, original.id);
      const processor = f.restart().worker as unknown as {
        processOne(id: string): Promise<void>; processBatch(limit: number): Promise<number>;
      };
      const claimed = barrier<void>();
      const processing = barrier<void>();
      const processOne = processor.processOne.bind(processor);
      jest.spyOn(processor, 'processOne').mockImplementation(async id => {
        if (id === first.id) { claimed.release(); await processing.wait; }
        return processOne(id);
      });
      const worker = processor.processBatch(100);
      await Promise.race([claimed.wait, worker.then(() => { throw new Error('Webhook missed the claim barrier'); })]);
      const unit = await receiptUnit(variant);
      processing.release();
      try {
        await blocked(await pid(unit.manager));
        expect((await f.discrepancies()).journal).toEqual([]);
      } finally {
        await finishReceipt(unit, true);
        await worker;
      }
      await refused(f);
      await Promise.all([f.receive(variant), f.receive(original), f.receive(variant)]);
      const stored = await observer.getRepository(WebhookEvent).findOneByOrFail({ id: first.id });
      expect(stored.payload).toEqual(first.payload);
      expect(stored.error_message).toBe(WEBHOOK_CONTENT_CONFLICT);
      const { cases, journal } = await f.discrepancies();
      expect(cases).toHaveLength(1);
      const variants = journal.filter(row => row.kind === 'evidence');
      expect(variants).toHaveLength(2);
      expect(variants.map(row => row.facts.observed.capturedAmount).sort()).toEqual([1234, 999]);
      expect(journal.filter(row => row.kind === 'confirmation')).toHaveLength(2);
    }, 45000);

    it('rolls back intake and settles once after the uncommitted conflict disappears', async () => {
      const f = await fixture();
      f.respond();
      const event = f.event({ ...f.obj, amount_received: 777 });
      const unit = await receiptUnit(event);
      const outcome = f.dispatch();
      try { await blocked(await pid(unit.manager)); }
      finally {
        await finishReceipt(unit, false);
        await outcome;
      }
      await paid(f);
      expect(await observer.getRepository(WebhookEvent).countBy({ provider_event_id: event.id })).toBe(0);
      expect((await f.discrepancies()).journal).toEqual([]);
      await f.receive(event);
      expect((await f.discrepancies()).cases).toEqual([expect.objectContaining({ status: 'open' })]);
      await paid(f);
    }, 45000);

    it('rolls back settlement and retains provisional evidence across a fresh worker', async () => {
      const f = await fixture('rollback');
      f.respond();
      const waiting = barrier<number>();
      const resume = barrier<void>();
      f.dispatcher.beforeCommit = async manager => { waiting.release(await pid(manager)); await resume.wait; };
      const outcome = expect(f.dispatch()).rejects.toThrow('Synthetic post-outcome rollback');
      const event = f.event({ ...f.obj, amount_received: 1000 });
      const blocker = await Promise.race([waiting.wait, outcome.then(() => { throw new Error('Settlement missed the barrier'); })]);
      const inbound = f.receive(event);
      try { await blocked(blocker); }
      finally {
        resume.release();
        await Promise.all([outcome, inbound]);
      }
      await f.restart().worker.processBatch(10);
      await refused(f);
      const record = await f.discrepancies();
      expect(record.cases).toEqual([expect.objectContaining({ status: 'provisional' })]);
      expect(record.journal.map(entry => entry.kind)).toEqual(['evidence']);
      await expect(f.operator().findAll({ page: 1, limit: 20 })).resolves.toEqual([]);
    }, 45000);

    it('confirms provisional signed evidence when a linked nonterminal response arrives later', async () => {
      const f = await fixture();
      const event = f.event({ ...f.obj, amount_received: 999 });
      await f.receive(event);
      await f.worker.processBatch(100);
      expect((await f.discrepancies()).cases).toEqual([expect.objectContaining({ status: 'provisional' })]);
      const row = await observer.getRepository(WebhookEvent).findOneByOrFail({ provider_event_id: event.id });
      expect(row).toMatchObject({ status: 'processed', error_message: 'unmatched' });
      await f.nonterminal();
      await f.receive(event);
      expect((await f.discrepancies()).cases).toEqual([expect.objectContaining({ status: 'open', revision: 1 })]);
      await refused(f);
    }, 45000);

    it('keeps unrelated tenants moving and preserves the cross-scope event ID winner', async () => {
      const f = await fixture();
      const other = await fixture();
      f.respond();
      other.respond();
      const event = f.event({ ...f.obj, amount_received: 1111 });
      const unit = await receiptUnit(event);
      const otherEvent = other.event({ ...other.obj, amount_received: 1100 }, account, false, event.type, event.id);
      try {
        await other.dispatch();
        await paid(other);
        const crossScope = other.receive(otherEvent);
        try { await blocked(await pid(unit.manager), 'transactionid'); }
        finally {
          await finishReceipt(unit, true);
          await crossScope;
        }
      } finally {
        if (unit.isTransactionActive) await finishReceipt(unit, false);
      }
      await f.dispatch();
      await refused(f);
      expect((await other.discrepancies()).cases).toEqual([]);
      const receipt = await observer.getRepository(WebhookEvent).findOneByOrFail({ provider_event_id: event.id });
      expect(receipt.payload).toEqual(event);
    }, 45000);

    it('uses real operator HTTP authentication, membership, permissions and scoped reads and resolution', async () => {
      const f = await fixture();
      const other = await fixture();
      f.respond();
      await f.dispatch();
      await f.receive(f.event({ ...f.obj, amount_received: 1000 }));
      const [item] = await f.operator().findAll({ page: 1, limit: 20 });
      const detail = await f.operator().findOne(item.id);
      const input = { reason: 'Reviewed evidence', expectedRevision: detail.revision,
        evidenceIds: detail.journal.map((row: { id: string }) => row.id) };
      const initial = await f.discrepancies();
      const otherInitial = await other.discrepancies();
      const financial = await f.read();
      const otherFinancial = await other.read();
      const auth = await operatorHttp(observer);
      try {
        const actor = async () => {
          return (await observer.query('INSERT INTO "IDENTITY_USERS" (email,password_hash,first_name,last_name) VALUES ($1,$2,$3,$4) RETURNING id',
            [randomUUID() + '@example.test', 'synthetic', 'Synthetic', 'Operator']))[0].id as string;
        };
        const [reader, resolver, global, nonmember, foreign, foreignResolver] = await Promise.all([
          auth.login(f.actor, f.org, 'read'), actor().then(user => auth.login(user, f.org, 'resolve')),
          actor().then(user => auth.login(user, f.org, 'global')),
          actor().then(user => auth.login(user, f.org, 'nonmember')),
          auth.login(other.actor, other.org, 'read'),
          actor().then(user => auth.login(user, other.org, 'resolve')),
        ]);
        const path = '/' + item.id;
        const action = path + '/resolution';
        for (const [route, body] of [['', undefined], [path, undefined], [action, input]] as const) {
          expect((await auth.request(f.org, undefined, route, body)).status).toBe(401);
          expect((await auth.request(f.org, 'synthetic-invalid', route, body)).status).toBe(401);
          expect(await auth.request(f.org, nonmember, route, body)).toMatchObject({
            status: 403, body: { message: 'Access to this organization is not allowed' },
          });
          expect((await auth.request(f.org, global, route, body)).status).toBe(403);
        }
        expect((await auth.request(f.org, resolver, path)).status).toBe(403);
        expect((await auth.request(f.org, reader, action, input)).status).toBe(403);
        expect(await auth.request(other.org, foreign, path)).toEqual(await auth.request(other.org, foreign, '/' + randomUUID()));
        expect((await auth.request(other.org, foreign, path)).status).toBe(404);
        const foreignWrite = await auth.request(other.org, foreignResolver, action, input);
        expect(foreignWrite.status).toBe(404);
        expect(foreignWrite).toEqual(await auth.request(other.org, foreignResolver, '/' + randomUUID() + '/resolution', input));
        expect(await auth.request(other.org, foreign)).toEqual({ status: 200, body: [] });
        expect(await auth.request(f.org, reader)).toMatchObject({ status: 200, body: [{ id: item.id }] });
        expect(await auth.request(f.org, reader, path)).toMatchObject({ status: 200, body: { id: item.id } });
        expect(await f.discrepancies()).toEqual(initial);
        expect(await other.discrepancies()).toEqual(otherInitial);
        expect(await f.read()).toEqual(financial);
        expect(await other.read()).toEqual(otherFinancial);
        const resolution = await auth.request(f.org, resolver, action, input);
        expect(resolution).toMatchObject({ status: 200, body: { status: 'resolved', revision: detail.revision + 1 } });
        expect(await auth.request(f.org, resolver, action, input)).toEqual(resolution);
        expect((await f.discrepancies()).journal.filter(row => row.kind === 'resolution')).toHaveLength(1);
        await paid(f);
      } finally { await auth.close(); }
    }, 45000);

    it('resolves concurrently exactly once and reopens only for distinct confirmed evidence', async () => {
      const f = await fixture();
      const other = await fixture();
      f.respond();
      await f.dispatch();
      const before = await paid(f);
      const event = f.event({ ...f.obj, amount_received: 1000 });
      await f.receive(event);
      const service = f.operator();
      const foreign = other.operator();
      const [item] = await service.findAll({ page: 1, limit: 20 });
      const detail = await service.findOne(item.id);
      const disposition = { reason: 'Reviewed provider evidence', expectedRevision: detail.revision,
        evidenceIds: detail.journal.map((row: { id: string }) => row.id) };
      await expect(foreign.findOne(item.id)).rejects.toMatchObject({ status: 404 });
      await expect(foreign.resolve(item.id, 'foreign', disposition)).rejects.toMatchObject({ status: 404 });
      const results = await Promise.allSettled(['same', 'other', 'same'].map(key => service.resolve(item.id, key, disposition)));
      expect(results.some(row => row.status === 'rejected' && row.reason.status === 409)).toBe(true);
      const record = await f.discrepancies();
      expect(record.journal.filter(row => row.kind === 'resolution')).toHaveLength(1);
      const resolutionId = record.journal.find(row => row.kind === 'resolution')!.id;
      await expect(observer.query(`DELETE FROM ${DISCREPANCY_JOURNAL}
        WHERE organization_id = $1 AND id = $2`, [f.org, resolutionId])).rejects.toThrow('append-only');
      const winningKey = results[0].status === 'fulfilled' ? 'same' : 'other';
      await expect(service.resolve(item.id, winningKey, disposition)).resolves.toMatchObject({
        revision: detail.revision + 1, actorId: f.actor, status: 'resolved',
      });
      await expect(service.resolve(item.id, winningKey, { ...disposition, reason: 'Different' })).rejects.toMatchObject({ status: 409 });
      await f.receive(event);
      expect((await service.findOne(item.id)).status).toBe('resolved');
      await f.receive(f.event({ ...f.obj, amount_received: 1000 }));
      expect((await service.findOne(item.id)).status).toBe('resolved');
      await f.receive(f.event({ ...f.obj, amount_received: 901 }));
      expect((await service.findOne(item.id)).status).toBe('open');
      const after = await paid(f);
      expect([after.payment, after.invoice, after.events]).toEqual([before.payment, before.invoice, before.events]);
    }, 45000);
  }

});
