import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { DunningAttempt } from '../../finance/entities/dunning-attempt.entity';
import { CreditNote } from '../../finance/entities/credit-note.entity';
import { InvoiceDiscount } from '../../finance/entities/invoice-discount.entity';
import { InvoiceItem } from '../../finance/entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../../finance/entities/invoice-number-counter.entity';
import { Invoice } from '../../finance/entities/invoice.entity';
import { PaymentDispatchAttempt } from '../../finance/entities/payment-dispatch-attempt.entity';
import { PaymentMethod } from '../../finance/entities/payment-method.entity';
import { PaymentProviderObservation } from '../../finance/entities/payment-provider-observation.entity';
import { PaymentProviderOperation } from '../../finance/entities/payment-provider-operation.entity';
import { Payment } from '../../finance/entities/payment.entity';
import { RenewalReconciliationObservation } from '../../finance/entities/renewal-reconciliation-observation.entity';
import { WebhookEvent } from '../../finance/entities/webhook-event.entity';
import { Refund } from '../../finance/entities/refund.entity';
import { TaxLine } from '../../finance/entities/tax-line.entity';
import { TaxRate } from '../../finance/entities/tax-rate.entity';
import { receiveSyntheticWebhook, SyntheticProviderSupervisor } from '../../finance/services/__fixtures__/provider-crash-child';
import { completeSyntheticSuccess, recordingHttpClient } from '../../finance/services/__fixtures__/recording-http-client';
import { CreditNotesService } from '../../finance/services/credit-notes.service';
import { DunningService } from '../../finance/services/dunning.service';
import { InvoicesController } from '../../finance/controllers/invoices.controller';
import { InvoiceNumberService } from '../../finance/services/invoice-number.service';
import { InvoicesService } from '../../finance/services/invoices.service';
import { LedgerService } from '../../finance/services/ledger.service';
import { PaymentMethodsService } from '../../finance/services/payment-methods.service';
import { PaymentsService } from '../../finance/services/payments.service';
import { ProviderDispatchService } from '../../finance/services/provider-dispatch.service';
import { StripePaymentGatewayAdapter } from '../../finance/services/stripe-payment-gateway.adapter';
import { WebhookEventProcessor } from '../../finance/services/webhook-event.processor';
import { TaxRatesService } from '../../finance/services/tax-rates.service';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { Member } from '../../members/entities/member.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { MembersService } from '../../members/services/members.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { MembershipDiscount } from '../entities/membership-discount.entity';
import { MembershipHistory } from '../entities/membership-history.entity';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { Membership } from '../entities/membership.entity';
import { MembershipsService } from './memberships.service';

const integration = process.env.RUN_DB_INTEGRATION === '1' && process.env.DB_DATABASE === 'gym_test_wp04e'
  ? describe : describe.skip;
const syntheticRecipient = 'wp04e-synthetic-finance-operations';
const config = new ConfigService({
  STRIPE_ACCOUNT_ID: 'acct_wp04e_synthetic', STRIPE_ENVIRONMENT: 'test', STRIPE_SECRET_KEY: 'sk_test_synthetic',
  WP04E_FINANCE_OPERATIONS_RECIPIENT: syntheticRecipient,
});
const today = new Date().toISOString().slice(0, 10);
const cycleDate = '2020-02-01';

function heldResponse(outcome: 'success' | 'timeout') {
  const recording = recordingHttpClient([outcome === 'success'
    ? { status: 200, body: { id: `pi_${randomUUID().replace(/-/g, '')}`, status: 'succeeded' } }
    : Object.assign(new Error('Synthetic timeout'), { code: 'ETIMEDOUT' })]);
  const request = recording.client.makeRequest.bind(recording.client);
  let announce!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => { announce = resolve; });
  const hold = new Promise<void>((resolve) => { release = resolve; });
  recording.client.makeRequest = async (...args) => {
    announce();
    await hold;
    return request(...args);
  };
  return { recording, entered, release };
}

integration('WP-04E ML-08 renewal and cancellation on owned PostgreSQL', () => {
  let a: DataSource;
  let b: DataSource;
  let observer: DataSource;
  let supervisor: SyntheticProviderSupervisor;
  let scratch: string;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' || !process.env.DB_PORT || !process.env.DB_PASSWORD || !process.env.WP04E_SCRATCH) {
      throw new Error('WP-04E requires its owned loopback database and synthetic scratch');
    }
    const connect = (application_name: string) => new DataSource({ ...AppDataSource.options,
      extra: { application_name, statement_timeout: 8_000 } }).initialize();
    a = await connect('wp04e-renewal');
    b = await connect('wp04e-cancellation');
    observer = await connect('wp04e-observer');
    // Renewal settlement uses the current schema, including discrepancy evidence.
    const [{ count }] = await observer.query('SELECT count(*)::int FROM typeorm_migrations');
    expect(count).toBe(68);
    expect(await observer.showMigrations()).toBe(false);
    scratch = await mkdtemp(join(process.env.WP04E_SCRATCH, 'authority-'));
    supervisor = await SyntheticProviderSupervisor.start(observer, scratch);
  }, 30_000);

  afterAll(async () => {
    for (const source of [observer, b, a]) if (source?.isInitialized) await source.destroy();
    if (scratch) await rm(scratch, { recursive: true });
  });

  async function fixture(
    recording: ReturnType<typeof recordingHttpClient>,
    { due = cycleDate, savedMethod = true, price = '12.34' } = {},
  ) {
    const { id: organization_id } = await observer.getRepository(Organization).save({
      name: 'WP-04E synthetic', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    const { id: branch_id } = await observer.getRepository(Branch).save({
      organization_id, name: 'Synthetic branch', address: 'Fixture street', phone: '5550100',
    });
    const { id: member_id } = await observer.getRepository(Member).save({
      organization_id, branch_id, first_name: 'Synthetic', last_name: 'Member', local_id: 1, global_uuid: randomUUID(),
    });
    const { id: plan_id } = await observer.getRepository(MembershipPlan).save({
      organization_id, name: 'Synthetic renewal', price, currency: 'USD', billing_period: 'monthly', duration_days: 30,
    });
    const membership = await observer.getRepository(Membership).save({
      organization_id, branch_id, member_id, plan_id, status: 'active', start_date: '2020-01-01',
      end_date: due, renewal_date: due, price_at_signup: price, currency_at_signup: 'USD',
    });
    if (savedMethod) await observer.getRepository(PaymentMethod).save({
      organization_id, member_id, stripe_customer_id: 'cus_wp04e', stripe_payment_method_id: 'pm_wp04e', is_default: true,
    });
    const actor = await observer.getRepository(IdentityUser).save({
      email: `${randomUUID()}@example.test`, password_hash: 'fixture', first_name: 'Synthetic', last_name: 'Actor',
    });
    const tenant = (org: string) => ({ getCurrentOrganizationId: async () => org,
      getCurrentUserId: async () => actor.id }) as TenantContextService;
    completeSyntheticSuccess(recording, 'acct_wp04e_synthetic');
    const gateway = new StripePaymentGatewayAdapter(config, recording.client);
    const charge = jest.spyOn(gateway, 'charge');
    const services = (writer: DataSource, org = organization_id) => {
      const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
      const context = tenant(org);
      const outbox = new OutboxService(repo(OutboxEntity));
      const invoices = new InvoicesService(repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
        writer, context, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer), new TaxRatesService(repo(TaxRate), context));
      const dispatch = new ProviderDispatchService(writer, config, gateway, supervisor.service());
      const payments = new PaymentsService(repo(Payment), repo(Invoice), writer, context, outbox, invoices,
        new PaymentMethodsService(repo(PaymentMethod), context, undefined as never), gateway, dispatch, config);
      const memberships = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
        repo(MembershipDiscount), writer, context, outbox, invoices, payments);
      return { memberships, invoices, payments, outbox, api: new InvoicesController(invoices),
        credits: new CreditNotesService(repo(CreditNote), writer, context, outbox, invoices),
        dunning: new DunningService(writer, outbox) };
    };
    const main = services(a);
    const renewal = main.memberships;
    const cancellation = services(b).memberships;
    const foreign = services(b, randomUUID()).memberships;
    const members = new MembersService(observer.getRepository(Member), observer.getRepository(MemberProfile),
      observer, undefined as never, tenant(organization_id), main.outbox);
    const ledger = new LedgerService(observer, members, tenant(organization_id));
    const state = async () => {
      const scope = { organization_id };
      const invoices = await observer.getRepository(Invoice).findBy({ ...scope, membership_id: membership.id });
      return {
        membership: await observer.getRepository(Membership).findOneByOrFail({ ...scope, id: membership.id }),
        history: await observer.getRepository(MembershipHistory).findBy({ ...scope, membership_id: membership.id }),
        invoices,
        discounts: await observer.getRepository(InvoiceDiscount).findBy(scope),
        counters: await observer.getRepository(InvoiceNumberCounter).findBy(scope),
        payments: await observer.getRepository(Payment).findBy(scope),
        reconciliations: await observer.getRepository(RenewalReconciliationObservation).findBy(scope),
        bindings: await observer.getRepository(PaymentProviderOperation).findBy(scope),
        attempts: await observer.getRepository(PaymentDispatchAttempt).findBy(scope),
        observations: await observer.getRepository(PaymentProviderObservation).findBy(scope),
        refunds: await observer.getRepository(Refund).findBy(scope), credits: await observer.getRepository(CreditNote).findBy(scope),
        membershipEvents: await observer.getRepository(OutboxEntity).findBy({ correlationId: membership.id }),
        invoiceEvents: invoices[0] ? await observer.getRepository(OutboxEntity).findBy({ correlationId: invoices[0].id }) : [],
      };
    };
    const addDiscount = (discount_type: 'fixed' | 'percentage', amount: number, ends_at?: string) =>
      renewal.addDiscount(membership.id, { discount_type, amount, starts_at: '2019-01-01T00:00:00.000Z', ends_at });
    return { membership, actor, charge, renewal, cancellation, foreign, ledger, state, services, main, addDiscount };
  }

  async function observeHeld<T>(flight: ReturnType<typeof heldResponse>, action: Promise<T>, wait: () => Promise<void>) {
    try {
      await Promise.race([flight.entered, action.then(() => { throw new Error('Expected one held provider response'); })]);
      await wait();
    } finally {
      flight.release();
      await action;
    }
    return action;
  }

  it.each(['manual', 'worker'])('keeps a cancellation terminal after a successful in-flight %s renewal', async entry => {
    const flight = heldResponse('success');
    const f = await fixture(flight.recording);
    const action: Promise<Awaited<ReturnType<MembershipsService['renewDueMemberships']>> |
      Awaited<ReturnType<MembershipsService['renew']>>> = entry === 'worker'
      ? f.renewal.renewDueMemberships({ limit: 1 }) : f.renewal.renew(f.membership.id);
    const result = await observeHeld(flight, action, async () => {
      const before = await f.state();
      expect(before.payments).toEqual([expect.objectContaining({ status: 'pending' })]);
      expect(before.bindings).toEqual([expect.objectContaining({ state: 'intent_recorded' })]);
      expect(before.attempts).toHaveLength(1);
      await expect(f.foreign.cancel(f.membership.id)).rejects.toThrow('Membership not found');
      await expect(f.cancellation.cancel(f.membership.id, { reason: 'Synthetic cancellation' })).resolves.toMatchObject({
        status: 'cancelled', end_date: cycleDate, renewal_date: cycleDate,
      });
    });
    const after = await f.state();
    expect(after.invoices).toEqual([expect.objectContaining({ status: 'paid', total_amount: '12.34' })]);
    expect(after.payments).toEqual([expect.objectContaining({ status: 'succeeded', amount: '12.34', retry_count: 1 })]);
    expect(after.bindings).toEqual([expect.objectContaining({ state: 'observed_terminal_success' })]);
    expect(after.attempts).toHaveLength(1);
    expect(after.observations).toHaveLength(1);
    expect(after.reconciliations).toEqual([expect.objectContaining({
      organization_id: f.membership.organization_id, membership_id: f.membership.id,
      payment_id: after.payments[0].id, invoice_id: after.invoices[0].id,
      cancellation_history_id: after.history[0].id, recipient: syntheticRecipient,
    })]);
    expect(after.invoiceEvents.map(event => event.eventType).sort()).toEqual(['InvoiceCreated', 'PaymentSucceeded']);
    expect((await f.ledger.getRevenueSummary({})).total_revenue).toBe('12.34');
    expect(after.refunds).toEqual([]);
    expect(after.credits).toEqual([]);
    expect(after.membership).toMatchObject({ status: 'cancelled', end_date: cycleDate, renewal_date: cycleDate,
      cancellation_reason: 'Synthetic cancellation' });
    expect(after.history).toEqual([expect.objectContaining({ transition: 'cancel', changed_by: f.actor.id })]);
    expect(after.membershipEvents.map(row => row.eventType)).toEqual(['MembershipCancelled']);
    if (entry === 'worker') expect(result).toEqual({ scanned: 1, renewed: 0, membershipIds: [] });
    else expect(result).toMatchObject({ membership: after.membership, payment: after.payments[0] });
    expect(f.charge).toHaveBeenCalledTimes(1);
    expect(flight.recording.invocations).toHaveLength(1);
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');
    expect(await f.state()).toEqual(after);
  }, 15_000);

  it('allows ordinary renewal to complete when it wins before cancellation', async () => {
    const flight = heldResponse('success');
    flight.release();
    const f = await fixture(flight.recording);
    const result = await f.renewal.renewDueMemberships({ limit: 1 });
    expect(result).toEqual({ scanned: 1, renewed: 1, membershipIds: [f.membership.id] });
    const paid = await f.state();
    expect(paid.membership).toMatchObject({ status: 'active', end_date: '2020-03-02', renewal_date: '2020-03-02' });
    expect(paid.payments).toEqual([expect.objectContaining({ status: 'succeeded' })]);
    await f.cancellation.cancel(f.membership.id);
    const cancelled = await f.state();
    expect(cancelled.membership).toMatchObject({ status: 'cancelled', end_date: '2020-03-02', renewal_date: '2020-03-02' });
    expect(cancelled.payments).toEqual(paid.payments);
    expect(cancelled.invoices).toEqual(paid.invoices);
    expect(cancelled.reconciliations).toEqual([]);
    expect(cancelled.history.map(row => row.transition).sort()).toEqual(['cancel', 'renew']);
    expect(cancelled.membershipEvents.map(row => row.eventType).sort()).toEqual(['MembershipCancelled', 'MembershipRenewed']);
    expect(flight.recording.invocations).toHaveLength(1);
  });

  it('refuses renewal after cancellation before preparation without financial or provider writes', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording);
    await f.cancellation.cancel(f.membership.id);
    const before = await f.state();
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');
    const after = await f.state();
    expect(after).toEqual(before);
    expect(after.invoices).toEqual([]);
    expect(after.payments).toEqual([]);
    expect(after.bindings).toEqual([]);
    expect(recording.invocations).toEqual([]);
  });

  it('preserves cancellation and financial uncertainty when the in-flight renewal times out', async () => {
    const flight = heldResponse('timeout');
    const f = await fixture(flight.recording);
    await observeHeld(flight, f.renewal.renew(f.membership.id), async () => {
      await f.cancellation.cancel(f.membership.id);
    });
    const after = await f.state();
    expect(after.membership).toMatchObject({ status: 'cancelled', end_date: cycleDate, renewal_date: cycleDate });
    expect(after.invoices).toEqual([expect.objectContaining({ status: 'sent' })]);
    expect(after.payments).toEqual([expect.objectContaining({ status: 'pending', retry_count: 1 })]);
    expect(after.bindings).toEqual([expect.objectContaining({ state: 'observed_ambiguous' })]);
    expect(after.invoiceEvents.map(row => row.eventType)).toEqual(['InvoiceCreated']);
    expect(after.membershipEvents.map(row => row.eventType)).toEqual(['MembershipCancelled']);
    expect((await f.ledger.getRevenueSummary({})).total_revenue).toBe('0.00');
    expect(after.refunds).toEqual([]);
    expect(after.reconciliations).toEqual([]);
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');
    expect(await f.state()).toEqual(after);
    expect(flight.recording.invocations).toHaveLength(1);
  });

  function checkpoint() {
    let arrived!: () => void;
    let release!: () => void;
    const entered = new Promise<void>(resolve => { arrived = resolve; });
    const hold = new Promise<void>(resolve => { release = resolve; });
    return { arrived, release, entered, hold };
  }

  async function expectWaitingWriter(applicationName: string) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const locks = await observer.query(`
        SELECT pid FROM pg_stat_activity
        WHERE application_name = $1 AND wait_event_type = 'Lock' AND cardinality(pg_blocking_pids(pid)) > 0
      `, [applicationName]);
      if (locks.length) return;
      await delay(20);
    }
    throw new Error('The second writer failed to reach a blocked PostgreSQL row lock');
  }

  it('keeps a committed settlement when cancellation wins before membership finalization', async () => {
    const recording = recordingHttpClient([{ status: 200, body: { id: 'pi_wp04e_paid_first', status: 'succeeded' } }]);
    const f = await fixture(recording);
    const gate = checkpoint();
    const attempt = f.main.payments.attemptWithSavedMethod.bind(f.main.payments);
    jest.spyOn(f.main.payments, 'attemptWithSavedMethod').mockImplementation(async (...args) => {
      const settled = await attempt(...args);
      gate.arrived();
      await gate.hold;
      return settled;
    });
    const renewing = f.renewal.renew(f.membership.id);
    try {
      await Promise.race([gate.entered, renewing.then(() => { throw new Error('Missing settlement checkpoint'); })]);
      expect((await f.state()).invoices[0].status).toBe('paid');
      await f.cancellation.cancel(f.membership.id);
    } finally {
      gate.release();
      await renewing;
    }
    const final = await f.state();
    expect(final.membership).toMatchObject({ status: 'cancelled', end_date: cycleDate, renewal_date: cycleDate });
    expect(final.reconciliations).toEqual([]);
    expect(final.payments[0].status).toBe('succeeded');
    expect(final.history.map(entry => entry.transition)).toEqual(['cancel']);
    expect(final.membershipEvents.map(entry => entry.eventType)).toEqual(['MembershipCancelled']);
  }, 15_000);

  it('rolls back and retries a late settlement webhook after restart, without duplicate reconciliation', async () => {
    const objectId = 'pi_WP04ELateWebhook';
    const recording = recordingHttpClient([{ status: 200, body: { id: objectId, status: 'processing' } }]);
    const f = await fixture(recording);
    expect(await f.renewal.renew(f.membership.id)).toMatchObject({ payment: { status: 'pending' } });
    await f.cancellation.cancel(f.membership.id);
    const cancelled = await f.state();
    expect(cancelled.reconciliations).toEqual([]);

    function receive(organizationId: string) {
      const event = {
        id: `evt_${randomUUID()}`, type: 'payment_intent.succeeded',
        account: 'acct_wp04e_synthetic', livemode: false,
        data: { object: { id: objectId, status: 'succeeded', amount: 1234, currency: 'usd', amount_received: 1234,
          metadata: { paymentId: cancelled.payments[0].id, organizationId } } },
      };
      return receiveSyntheticWebhook(observer, event);
    }
    const webhooks = observer.getRepository(WebhookEvent);
    const processor = new WebhookEventProcessor(a, f.main.payments);
    const foreign = await receive(randomUUID());
    await processor.processBatch(1);
    expect(await webhooks.findOneByOrFail({ id: foreign.id })).toMatchObject({ status: 'dead_lettered' });
    expect(await f.state()).toEqual(cancelled);

    const receipt = await receive(f.membership.organization_id);
    jest.spyOn(f.main.outbox, 'saveEventEnvelope').mockRejectedValueOnce(new Error('Synthetic payment event failure'));
    await processor.processBatch(1);
    expect(await webhooks.findOneByOrFail({ id: receipt.id })).toMatchObject({ status: 'failed', attempts: 1 });
    expect(await f.state()).toEqual(cancelled);

    const restarted = await new DataSource(a.options).initialize();
    try {
      const retry = new WebhookEventProcessor(restarted, f.services(restarted).payments);
      expect(await retry.processBatch(1)).toBe(1);
      expect(await webhooks.findOneByOrFail({ id: receipt.id })).toMatchObject({
        status: 'processed', attempts: 2, error_message: null,
      });
      const first = await f.state();
      expect(first.payments[0]).toMatchObject({ status: 'succeeded', transaction_id: objectId });
      expect(first.invoices[0]).toMatchObject({ status: 'paid', total_amount: '12.34' });
      expect(first.membership).toEqual(cancelled.membership);
      expect(first.history).toEqual(cancelled.history);
      expect(first.membershipEvents).toEqual(cancelled.membershipEvents);
      expect(first.reconciliations).toEqual([expect.objectContaining({
        payment_id: first.payments[0].id, invoice_id: first.invoices[0].id,
        cancellation_history_id: cancelled.history[0].id, recipient: syntheticRecipient,
      })]);
      expect(first.observations).toEqual(expect.arrayContaining(cancelled.observations));
      await Promise.all([receive(f.membership.organization_id), receive(f.membership.organization_id)]);
      expect(await Promise.all([retry.processBatch(1), processor.processBatch(1)])).toEqual([1, 1]);
      expect(await f.state()).toEqual(first);
      expect(recording.invocations).toHaveLength(1);
    } finally {
      await restarted.destroy();
    }
  }, 15_000);

  it('fulfills a fixed-discount manual renewal and shows the closed invoice only in history', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: today, savedMethod: false });
    const discount = await f.addDiscount('fixed', 20);
    const result = await f.renewal.renew(f.membership.id);
    expect(result.payment).toBeNull();
    expect(result.membership.renewal_date! > today).toBe(true);

    const final = await f.state();
    const [invoice] = final.invoices;
    expect(final.invoices).toEqual([expect.objectContaining({
      status: 'closed_no_charge', total_amount: '0.00', paid_at: null,
    })]);
    expect(final.discounts).toEqual([expect.objectContaining({
      invoice_id: invoice.id, membership_discount_id: discount.id,
      amount: '20.00', applied_amount: '12.34',
    })]);
    expect(final.history).toEqual([expect.objectContaining({
      transition: 'renew', reference_id: today, metadata: { invoice_id: invoice.id, end_date: final.membership.end_date },
    })]);
    expect(final.membershipEvents.map(event => event.eventType)).toEqual(['MembershipRenewed']);
    expect(JSON.parse(final.membershipEvents[0].payload).payload).toEqual({
      membershipId: f.membership.id, renewalDate: today, nextPaymentDate: final.membership.renewal_date, renewalFee: '0.00',
    });
    expect(final.invoiceEvents.map(row => row.eventType)).toEqual(['InvoiceCreated']);
    expect([final.payments, final.bindings, final.attempts, final.observations, final.reconciliations,
      final.credits, final.refunds]).toEqual([[], [], [], [], [], [], []]);
    expect(recording.invocations).toEqual([]);
    expect(f.charge).not.toHaveBeenCalled();

    expect(await f.main.api.findAll({ membership_id: f.membership.id })).toMatchObject({ total: 1 });
    expect(await f.main.api.findAll({ status: 'closed_no_charge' })).toMatchObject({ total: 1 });
    expect(await f.main.api.findAll({ outstanding_only: true })).toMatchObject({ total: 0 });
    expect(await f.main.api.findOne(invoice.id)).toMatchObject({
      invoice: { id: invoice.id, status: 'closed_no_charge', paid_at: null },
      amount_paid: '0.00', outstanding_amount: '0.00',
    });
    await expect(f.services(b, randomUUID()).api.findOne(invoice.id)).rejects.toThrow('Invoice not found');
    expect(await f.ledger.getMemberOutstandingBalance(f.membership.member_id)).toMatchObject({
      invoice_count: 0, oldest_due_date: null, days_overdue: 0, outstanding_balance: '0.00',
    });
    expect(await f.ledger.getOutstandingByStatus()).toMatchObject({ buckets: [], total_outstanding: '0.00' });
    expect(await f.ledger.getRevenueSummary({})).toMatchObject({ buckets: [], total_revenue: '0.00' });

    await f.main.dunning.processOverdueInvoices({ now: new Date('2099-01-01'), limit: 200 });
    expect(await observer.getRepository(DunningAttempt).findBy({ organization_id: invoice.organization_id })).toEqual([]);
    await expect(f.main.payments.recordForInvoice(invoice.id, { amount: 1, payment_method: 'cash' }))
      .rejects.toThrow('Invoice was closed without a charge');
    await expect(f.main.api.voidInvoice(invoice.id)).rejects.toThrow('A closed no-charge invoice cannot be voided');
    await expect(f.main.credits.create(invoice.id, { amount: 1, reason: 'Synthetic credit' }))
      .rejects.toThrow('A closed no-charge invoice cannot be credited');
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');
    expect(await f.state()).toEqual(final);
  });

  it('counts one concurrent worker fulfillment even when the next billing cycle is already due', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: cycleDate, savedMethod: false, price: '0.03' });
    await f.addDiscount('percentage', 99);
    const gate = checkpoint();
    const save = f.main.outbox.saveEventEnvelope.bind(f.main.outbox);
    jest.spyOn(f.main.outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      if (args[0] === 'MembershipRenewed') {
        gate.arrived();
        await gate.hold;
      }
      return save(...args);
    });
    const running = f.renewal.renewDueMemberships({ limit: 1, today });
    let waiting: ReturnType<MembershipsService['renewDueMemberships']> | undefined;
    try {
      await Promise.race([gate.entered, running.then(() => { throw new Error('Missing fulfillment checkpoint'); })]);
      waiting = f.cancellation.renewDueMemberships({ limit: 1, today });
      await expectWaitingWriter('wp04e-cancellation');
      expect((await f.state()).invoices).toEqual([]);
    } finally {
      gate.release();
      await Promise.all([running, waiting]);
    }
    expect(await running).toEqual({ scanned: 1, renewed: 1, membershipIds: [f.membership.id] });
    expect(await waiting).toEqual({ scanned: 1, renewed: 0, membershipIds: [] });
    const final = await f.state();
    expect(final.invoices).toEqual([expect.objectContaining({ status: 'closed_no_charge', total_amount: '0.00' })]);
    expect(final.discounts).toEqual([expect.objectContaining({ amount: '99.00', applied_amount: '0.03' })]);
    expect(final.history).toHaveLength(1);
    expect(final.membershipEvents).toHaveLength(1);
    expect(final.payments).toEqual([]);
    expect(recording.invocations).toEqual([]);

    // The next cycle is distinct even when both invoices share an issue date.
    expect(await f.renewal.renewDueMemberships({ limit: 1, today: final.membership.renewal_date })).toMatchObject({ renewed: 1 });
    const next = await f.state();
    expect(next.invoices).toHaveLength(2);
    expect(next.history.map(row => row.reference_id).sort()).toEqual([cycleDate, '2020-03-02']);
    expect(next.payments).toEqual([]);
    await f.cancellation.cancel(f.membership.id);
  }, 15_000);

  it('keeps a closed zero-charge invoice when a waiting cancellation follows fulfillment', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: today, savedMethod: false });
    await f.addDiscount('fixed', 12.34);
    const gate = checkpoint();
    const save = f.main.outbox.saveEventEnvelope.bind(f.main.outbox);
    jest.spyOn(f.main.outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      if (args[0] === 'MembershipRenewed') {
        gate.arrived();
        await gate.hold;
      }
      return save(...args);
    });
    const renewing = f.renewal.renew(f.membership.id);
    let cancelling: ReturnType<MembershipsService['cancel']> | undefined;
    try {
      await Promise.race([gate.entered, renewing.then(() => { throw new Error('Missing fulfillment checkpoint'); })]);
      cancelling = f.cancellation.cancel(f.membership.id);
      await expectWaitingWriter('wp04e-cancellation');
      expect((await f.state()).invoices).toEqual([]);
    } finally {
      gate.release();
      await Promise.all([renewing, cancelling]);
    }
    const renewed = await renewing;
    const final = await f.state();
    expect(final.membership).toMatchObject({
      status: 'cancelled', end_date: renewed.membership.end_date, renewal_date: renewed.membership.renewal_date,
    });
    expect(final.invoices).toEqual([expect.objectContaining({ status: 'closed_no_charge', paid_at: null })]);
    expect(final.history.map(row => row.transition).sort()).toEqual(['cancel', 'renew']);
    expect(final.membershipEvents.map(row => row.eventType).sort()).toEqual(['MembershipCancelled', 'MembershipRenewed']);
    expect(final.payments).toEqual([]);
    expect(final.reconciliations).toEqual([]);
    expect(recording.invocations).toEqual([]);
  }, 15_000);

  it('rolls back all no-charge writes and uses committed cycle state after restart', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: today, savedMethod: false });
    await f.addDiscount('percentage', 100);
    const before = await f.state();
    const save = f.main.outbox.saveEventEnvelope.bind(f.main.outbox);
    jest.spyOn(f.main.outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      if (args[0] === 'MembershipRenewed') throw new Error('Synthetic outbox failure');
      return save(...args);
    });
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Synthetic outbox failure');
    expect(await f.state()).toEqual(before);

    const restarted = await new DataSource(b.options).initialize();
    try {
      const renewal = f.services(restarted).memberships;
      await expect(renewal.renew(f.membership.id)).resolves.toMatchObject({ payment: null });
      const committed = await f.state();
      expect(committed.invoices).toHaveLength(1);
      await expect(renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');

      // An administrative date correction can revisit a previously closed cycle.
      // Its committed history identity prevents a second fulfillment or charge.
      await restarted.getRepository(Membership).update({ id: f.membership.id, organization_id: f.membership.organization_id },
        { end_date: today, renewal_date: today });
      const revisited = await f.state();
      await expect(renewal.renew(f.membership.id)).rejects.toThrow('Membership renewal cycle is already fulfilled');
      expect(await f.state()).toEqual(revisited);
      await f.cancellation.cancel(f.membership.id);
    } finally {
      await restarted.destroy();
    }
    expect(recording.invocations).toEqual([]);
  }, 15_000);

  it.each(['cancelled', 'paused', 'expired'])('refuses a fully discounted %s membership', async status => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: today, savedMethod: false });
    await f.addDiscount('percentage', 100);
    if (status === 'cancelled') await f.cancellation.cancel(f.membership.id);
    else if (status === 'paused') await f.cancellation.pause(f.membership.id);
    else await f.cancellation.expire(f.membership.id);
    const before = await f.state();
    await expect(f.foreign.renew(f.membership.id)).rejects.toThrow('Membership not found');
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Membership is not due');
    expect(await f.state()).toEqual(before);
    expect(before.invoices).toEqual([]);
    expect(recording.invocations).toEqual([]);
  });

  it('fulfills a subsequent fully discounted cycle after a late-issued paid invoice', async () => {
    const recording = recordingHttpClient([{ status: 200, body: { id: 'pi_WP04EPaidCycle', status: 'succeeded' } }]);
    const f = await fixture(recording);
    expect(await f.renewal.renew(f.membership.id)).toMatchObject({ payment: { status: 'succeeded' } });
    const paid = await f.state();
    expect(paid.membership.renewal_date).toBe('2020-03-02');
    await f.addDiscount('percentage', 100);
    expect(await f.renewal.renew(f.membership.id)).toMatchObject({ payment: null });
    const renewed = await f.state();
    expect(renewed.membership.renewal_date).toBe('2020-04-01');
    expect(renewed.invoices).toEqual(expect.arrayContaining([
      paid.invoices[0], expect.objectContaining({ status: 'closed_no_charge', total_amount: '0.00', paid_at: null }),
    ]));
    expect(renewed.payments).toEqual(paid.payments);
    expect(renewed.history).toHaveLength(2);
    expect(recording.invocations).toHaveLength(1);
    await f.cancellation.cancel(f.membership.id);
    expect((await f.state()).reconciliations).toEqual([]);
  });

  it('refuses a zero-value invoice without an authoritative discount snapshot', async () => {
    const recording = recordingHttpClient([]);
    const f = await fixture(recording, { due: today, savedMethod: false });
    await f.main.invoices.create({
      member_id: f.membership.member_id, membership_id: f.membership.id,
      line_items: [{ description: 'Membership renewal: synthetic unrelated invoice', quantity: 1, unit_price: 0 }],
    });
    const before = await f.state();
    await expect(f.renewal.renew(f.membership.id)).rejects.toThrow('Invoice is ineligible for no-charge renewal');
    expect(await f.state()).toEqual(before);
    expect(recording.invocations).toEqual([]);
    await f.cancellation.cancel(f.membership.id);
  });

  it('does not fulfill an invoice with a positive total under an expired discount', async () => {
    const recording = recordingHttpClient([{ status: 200, body: { id: 'pi_wp04e_pending_positive', status: 'processing' } }]);
    const f = await fixture(recording, { due: today });
    await f.addDiscount('percentage', 100, '2019-02-01T00:00:00.000Z');
    expect(await f.renewal.renew(f.membership.id)).toMatchObject({ payment: { status: 'pending', amount: '12.34' } });
    const final = await f.state();
    expect(final.invoices).toEqual([expect.objectContaining({ status: 'sent', total_amount: '12.34' })]);
    expect(final.discounts).toEqual([]);
    expect(final.membership.renewal_date).toBe(today);
    expect(final.history).toEqual([]);
    expect(final.reconciliations).toEqual([]);
    expect(final.membershipEvents).toEqual([]);
    expect(final.invoiceEvents.map(row => row.eventType)).toEqual(['InvoiceCreated']);
    expect(recording.invocations).toHaveLength(1);
  });
});
