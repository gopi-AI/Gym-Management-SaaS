import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppDataSource } from '../../data-source';
import { UnavailablePaymentGateway } from './payment-gateway.port';
import { ProviderDispatchService } from './provider-dispatch.service';
import { preparePre66History, receiveSyntheticWebhook, seedPre66History, SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
/**
 * DEF-05: the webhook-event lease and retry ceiling, against real Postgres.
 *
 * WHY THIS EXISTS ALONGSIDE THE MOCKED SPEC NEXT TO IT
 * `webhook-event.processor.spec.ts` drives `processOne` through a mocked manager,
 * so the claim in `processBatch` — raw SQL, `FOR UPDATE SKIP LOCKED`, the lease
 * predicate and the attempt ceiling — is invisible to it. A mock hands the
 * processor whatever the test wants; it cannot show that a crashed claimant's row
 * is recovered, nor that a row is left alone while its lease is live. This spec
 * drives the real `WebhookEventProcessor` against a migrated schema and reads the
 * outcome back with a SECOND SELECT, so what is asserted is the table's state
 * rather than a return value.
 *
 * NO DATABASE OBJECT IS MOCKED. This file contains no mocking helper of any kind
 * — not for the `DataSource`, not for an `EntityManager`, not for a repository.
 * The lease, the claim and the counter are
 * precisely the things a mock would replace with the answer the test is trying to
 * prove. `payments` is a plain object with switchable functions, not a mock: it
 * sits downstream of the behaviour under test.
 *
 * RUNNING IT
 *   RUN_DB_INTEGRATION=1 \
 *     DB_HOST=<host> DB_PORT=<port> DB_USERNAME=<user> DB_PASSWORD=<password> \
 *     DB_DATABASE=<scratch> \
 *     npx jest src/finance/services/webhook-event-lease.integration
 * Use an empty loopback database named gym_test_* or gym_scratch_*. The
 * fixture provisions the pre-66 schema, seeds the historical rows, and
 * replays the remaining migrations.
 * Jest does not load `.env` (jest.config.js declares no setupFiles), so pass all
 * five explicitly. Without `RUN_DB_INTEGRATION=1` the block reports as SKIPPED.
 * The historical finance CI runner sets that flag and provisions a dedicated
 * scratch database at migration 65 before launching Jest.
 *
 * Use a disposable database. This fixture advances its migration history.
 */
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { WebhookEventProcessor } from './webhook-event.processor';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { PaymentsService } from './payments.service';
import { InvoicesService } from './invoices.service';
import { InvoiceNumberService } from './invoice-number.service';
import { TaxRatesService } from './tax-rates.service';
import { Payment } from '../entities/payment.entity';
import { Invoice } from '../entities/invoice.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { CreditNote } from '../entities/credit-note.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Member } from '../../members/entities/member.entity';
import type { PaymentMethodsService } from './payment-methods.service';
import type { TenantContextService } from '../../shared/tenant/tenant-context.service';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

/**
 * Offsets that BRACKET the 60 s lease in `WEBHOOK_LOCK_DURATION_MS`.
 *
 * Deliberately literals rather than values derived from that constant: a test
 * that computed its offsets from the lease would move with it and could never
 * catch a change to it. Raised past `STALE_MS`, the lease stops considering a
 * backdated row stale and the recovery test fails; lowered past `LIVE_MS`, the
 * still-leased test fails.
 */
const STALE_MS = 120_000; // 2× the lease — must be reclaimable
const LIVE_MS = 20_000; // ⅓ of the lease — must NOT be reclaimable

interface Seeded {
  id: string;
  paymentId: string | null;
}

describeIntegration('WebhookEventProcessor lease and retry ceiling (real Postgres)', () => {
  let dataSource: DataSource;
  let applyCalls: string[];
  let failNext: boolean;
  let payments: Pick<PaymentsService, 'applyWebhookOutcome'>;
  let historical: {
    pending: Awaited<ReturnType<typeof seedPaymentGraph>>;
    terminal: Awaited<ReturnType<typeof seedTerminalReplay>>;
    settlement: Awaited<ReturnType<typeof seedPaymentGraph>>;
    conflicting?: Awaited<ReturnType<typeof seedPaymentGraph>>;
    decline?: Awaited<ReturnType<typeof seedPaymentGraph>>;
    inert?: Awaited<ReturnType<typeof seedPaymentGraph>>;
  };
  const targetedP2 = process.env.B1_TARGETED_P2 === '1';
  const seededIds: string[] = [];

  beforeAll(async () => {
    dataSource = new DataSource(AppDataSource.options);
    await preparePre66History(dataSource);
    historical = await seedPre66History(dataSource, async () => ({
      pending: await seedPaymentGraph('sent'), terminal: await seedTerminalReplay(),
      settlement: await seedPaymentGraph('sent'),
      ...(targetedP2 ? {
        conflicting: await seedPaymentGraph('sent'), decline: await seedPaymentGraph('sent'), inert: await seedPaymentGraph('sent'),
      } : {}),
    }));
  }, 60000);

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    if (seededIds.length) {
      await dataSource.getRepository(WebhookEvent).delete(seededIds);
    }
    await dataSource.destroy();
  });

  beforeEach(() => {
    applyCalls = [];
    failNext = false;
    payments = {
      applyWebhookOutcome: async (_manager: unknown, { id: paymentId }: Payment) => {
        if (failNext) throw new Error('gateway outcome failed');
        applyCalls.push(paymentId);
        return 'matched';
      },
    } as unknown as Pick<PaymentsService, 'applyWebhookOutcome'>;
  });

  function makeProcessor(): WebhookEventProcessor {
    return new WebhookEventProcessor(
      dataSource,
      payments as unknown as PaymentsService,
    );
  }

  /**
   * Seed one webhook row. `lockedAgoMs` backdates `locked_at` directly — an
   * absolute timestamp against the database's own `now()`, never a sleep, so the
   * suite costs no wall-clock time and cannot flake on a slow machine.
   */
  async function seed(
    options: {
      status?: WebhookEvent['status'];
      attempts?: number;
      lockedAgoMs?: number;
      paymentId?: string | null;
      metadataOrganizationId?: string | null;
      eventType?: string;
      objectId?: string;
      claimVersion?: string;
    } = {},
  ): Promise<Seeded> {
    const id = randomUUID();
    const eventType = options.eventType ?? 'payment_intent.succeeded';
    // A real UUID, because the processors look the referenced row up by id and the
    // column is `uuid`: a `pay_<uuid>` placeholder fails Postgres's cast. The
    // adapter writes `payment.id` here (`stripe-payment-gateway.adapter.ts`), so a
    // UUID is also what Stripe actually delivers.
    const paymentId = options.paymentId === undefined ? (await seedPaymentGraph()).paymentId : options.paymentId;
    const metadata: Record<string, string> = {};
    if (paymentId !== null) metadata.paymentId = paymentId;
    // DEF-13: the adapter writes `payment.organization_id` into the metadata, so a
    // fixture that omits it is the pre-DEF-13 shape rather than an impossible one.
    if (options.metadataOrganizationId) metadata.organizationId = options.metadataOrganizationId;
    const repository = dataSource.getRepository(WebhookEvent);

    await repository.save({
      id,
      provider: 'stripe',
      provider_event_id: `evt_${id}`,
      event_type: eventType,
      payload: {
        id: `evt_${id}`,
        type: eventType,
        data: { object: { id: options.objectId ?? 'pi_1', status: 'succeeded', metadata } },
      },
      status: options.status ?? 'received',
      attempts: options.attempts ?? 0,
    });

    if (options.lockedAgoMs !== undefined) {
      await repository.update(id, { locked_at: new Date(Date.now() - options.lockedAgoMs) });
    }
    if (options.claimVersion !== undefined) {
      await setClaimVersion(id, options.claimVersion);
    }

    seededIds.push(id);
    return { id, paymentId };
  }

  /** Read the row back — the assertion target, not a return value. */
  async function read(id: string): Promise<WebhookEvent> {
    return dataSource.getRepository(WebhookEvent).findOneOrFail({ where: { id } });
  }

  /** Read the DEF-18 fencing token as its lossless decimal string representation. */
  async function claimVersion(id: string): Promise<string> {
    const [row] = (await dataSource.query(
      'SELECT claim_version::text AS claim_version FROM "FINANCE_WEBHOOK_EVENTS" WHERE id = $1',
      [id],
    )) as { claim_version: string }[];
    return row.claim_version;
  }

  async function setClaimVersion(id: string, version: string): Promise<void> {
    await dataSource.query(
      'UPDATE "FINANCE_WEBHOOK_EVENTS" SET claim_version = $2::bigint WHERE id = $1',
      [id, version],
    );
  }

  /**
   * Bounded poll used to synchronize with a claimant that is deliberately held
   * open. It is a synchronization device, never an assertion about timing: the
   * outcome is always asserted on the database state after both claimants finish.
   */
  async function waitFor(predicate: () => boolean, timeoutMs = 1500): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return predicate();
  }

  /** Wait until another backend is blocked on a lock, used only for synchronization. */
  async function waitForDbLockWait(timeoutMs = 3000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const [row] = (await dataSource.query(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock'`,
      )) as { waiting: number }[];
      if (row.waiting > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return false;
  }

  /**
   * The REAL `PaymentsService`, wired to the real `DataSource`. Used where the
   * property under test is one of its own guards — the `PENDING` early return in
   * `applyGatewayOutcome` — rather than the processor's, so a stub would assert
   * the stub instead of the guard.
   */
  function makeRealPayments(orgId: string): PaymentsService {
    const tenant = {
      getCurrentOrganizationId: async () => orgId,
      getRequestedOrganizationId: async () => orgId,
      requireOrganizationAccess: async () => orgId,
    } as unknown as TenantContextService;
    const outboxService = new OutboxService(dataSource.getRepository(OutboxEntity));
    const gateway = new UnavailablePaymentGateway();
    const dispatcher = new ProviderDispatchService(dataSource, new ConfigService(), gateway);
    return new PaymentsService(
      dataSource.getRepository(Payment),
      dataSource.getRepository(Invoice),
      dataSource,
      tenant,
      outboxService,
      new InvoicesService(
        dataSource.getRepository(Invoice),
        dataSource.getRepository(InvoiceItem),
        dataSource.getRepository(Payment),
        dataSource.getRepository(TaxLine),
        dataSource.getRepository(CreditNote),
        dataSource,
        tenant,
        outboxService,
        new InvoiceNumberService(dataSource.getRepository(InvoiceNumberCounter), dataSource),
        new TaxRatesService(dataSource.getRepository(TaxRate), tenant),
      ),
      undefined as unknown as PaymentMethodsService,
      gateway,
      dispatcher,
    );
  }

  it('recovers a row whose claimant died: an expired lease is reclaimed and the event is processed', async () => {
    const { id } = await seed({ status: 'processing', attempts: 0, lockedAgoMs: STALE_MS });

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      lockedAt: row.locked_at,
      processed: row.processed_at !== null,
      claimVersion: await claimVersion(id),
    }).toEqual({ status: 'processed', lockedAt: null, processed: true, claimVersion: '1' });
  });

  it('leaves a row alone while its lease is live', async () => {
    const { id } = await seed({ status: 'processing', attempts: 0, lockedAgoMs: LIVE_MS });

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      processed: row.processed_at,
      claimVersion: await claimVersion(id),
    }).toEqual({ status: 'processing', attempts: 0, processed: null, claimVersion: '0' });
  });

  it('increments attempts, releases the lease and leaves the row retryable', async () => {
    const { id } = await seed({ status: 'failed', attempts: 1 });
    failNext = true;

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      lockedAt: row.locked_at,
      error: row.error_message,
      claimVersion: await claimVersion(id),
    }).toEqual({
      status: 'failed',
      attempts: 2,
      lockedAt: null,
      error: 'gateway outcome failed',
      claimVersion: '1',
    });
  });

  it('parks the row as dead_lettered once the attempt ceiling is reached', async () => {
    const { id } = await seed({
      status: 'failed',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS - 1,
    });
    failNext = true;

    // The claim takes it to the ceiling and the attempt fails; the row is left
    // retryable-but-exhausted, NOT parked — parking is the next poll's sweep.
    await makeProcessor().processBatch(50);
    const failed = await read(id);
    expect({ status: failed.status, attempts: failed.attempts, claimVersion: await claimVersion(id) }).toEqual({
      status: 'failed',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      claimVersion: '1',
    });

    failNext = false;
    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({ status: row.status, attempts: row.attempts, claimVersion: await claimVersion(id) }).toEqual({
      status: 'dead_lettered',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      claimVersion: '1',
    });
  });

  it('reclaims a repeatedly-abandoned row until it parks at the ceiling', async () => {
    // Models the claimant that dies between the claim and the completion — a
    // crash no test can produce by killing a process. After each poll the row is
    // put back into exactly the state a dead claimant leaves behind
    // ('processing', lease expired, `attempts` as the claim set it), and the poll
    // is repeated.
    //
    // `processOne` is given no payment to apply, so it completes without throwing
    // and `markFailed` never runs — asserted below. Every increment observed here
    // must therefore come from the CLAIM. Move the increment back into
    // `markFailed` and `seen` stays all-zeroes, so this test fails.
    const { id } = await seed({ paymentId: null });
    const repository = dataSource.getRepository(WebhookEvent);
    const processor = makeProcessor();
    const seen: number[] = [];
    const seenVersions: string[] = [];

    for (let poll = 0; poll < WebhookEventProcessor.MAX_ATTEMPTS; poll++) {
      await processor.processBatch(50);
      const row = await read(id);
      seen.push(row.attempts);
      seenVersions.push(await claimVersion(id));
      await repository.update(id, {
        status: 'processing',
        locked_at: new Date(Date.now() - STALE_MS),
      });
    }

    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(seenVersions).toEqual(['1', '2', '3', '4', '5']);
    expect(applyCalls).toHaveLength(0); // processOne never threw ⇒ markFailed never ran

    await processor.processBatch(50); // the sweep parks the exhausted row

    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      lockedAt: row.locked_at,
      claimVersion: await claimVersion(id),
    }).toEqual({
      status: 'dead_lettered',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      lockedAt: null,
      claimVersion: '5',
    });
  });

  it('records why a row was parked when its claimant died without reporting anything', async () => {
    // A claimant that dies never reaches `markFailed`, so nothing has written an
    // error. The park still has to say why the row was set aside, otherwise a
    // dead-lettered row with an empty `error_message` is indistinguishable from a
    // bug in the parking itself.
    const { id } = await seed({
      status: 'processing',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      lockedAgoMs: STALE_MS,
    });

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      error: row.error_message,
      lockedAt: row.locked_at,
      claimVersion: await claimVersion(id),
    }).toEqual({
      status: 'dead_lettered',
      error: 'abandoned by claimant',
      lockedAt: null,
      claimVersion: '0',
    });
  });

  it('keeps the last real error when parking a row that failed before it was abandoned', async () => {
    // The park reason is a fallback, not an overwrite: a row that failed on an
    // earlier attempt must keep that message, because it is the only record of
    // what actually went wrong.
    const { id } = await seed({
      status: 'processing',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      lockedAgoMs: STALE_MS,
    });
    await dataSource.getRepository(WebhookEvent).update(id, {
      error_message: 'gateway outcome failed',
    });

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({ status: row.status, error: row.error_message }).toEqual({
      status: 'dead_lettered',
      error: 'gateway outcome failed',
    });
  });

  it('never re-claims a parked row', async () => {
    const { id } = await seed({
      status: 'dead_lettered',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      paymentId: null,
    });

    await makeProcessor().processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      processed: row.processed_at,
      claimVersion: await claimVersion(id),
    }).toEqual({
      status: 'dead_lettered',
      attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      processed: null,
      claimVersion: '0',
    });
  });

  /**
   * org -> branch -> member -> invoice -> payment, the minimum chain the FKs
   * demand before a payment row can exist. Returns the ids so a test can assert
   * the webhook row was attributed to `orgId` specifically, rather than merely to
   * something non-null.
   */
  async function seedPaymentGraph(invoiceStatus = 'pending'): Promise<{ orgId: string; paymentId: string; invoiceId: string }> {
    const orgId = randomUUID();
    const branchId = randomUUID();
    const memberId = randomUUID();
    const invoiceId = randomUUID();
    const paymentId = randomUUID();

    await dataSource.getRepository(Organization).save({
      id: orgId, name: 'Attribution Org', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    await dataSource.getRepository(Branch).save({
      id: branchId, organization_id: orgId, name: 'Attribution Branch',
      address: '2 Attribution Street', phone: '+10000000888',
    });
    await dataSource.getRepository(Member).save({
      id: memberId, organization_id: orgId, branch_id: branchId,
      global_uuid: randomUUID(), local_id: Math.floor(Math.random() * 1_000_000_000),
      first_name: 'Attribution', last_name: 'Member',
    });
    await dataSource.getRepository(Invoice).save({
      id: invoiceId, organization_id: orgId, member_id: memberId,
      invoice_number: `INV-ATTR-${invoiceId.slice(0, 8)}`,
      invoice_date: new Date(), due_date: new Date(),
      subtotal: '10.00', total_amount: '10.00', status: invoiceStatus,
    });
    await dataSource.getRepository(Payment).save({
      id: paymentId, organization_id: orgId, member_id: memberId, invoice_id: invoiceId,
      payment_method: 'card', amount: '10.00', payment_date: new Date(),
      status: 'pending', idempotency_key: `idem-${paymentId}`,
    });

    return { orgId, paymentId, invoiceId };
  }

  it('attributes a payment event to the organization of the payment it names (DEF-04)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id: eventId } = await seed({ paymentId });

    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, org: row.organization_id, claimVersion: await claimVersion(eventId) }).toEqual({
      status: 'processed',
      org: orgId,
      claimVersion: '1',
    });
  });

  it('records a charge.refunded event with no state change (DEF-14)', async () => {
    // The shape Stripe actually sends: a Charge whose metadata is the
    // `{ paymentId }` the adapter set on the PaymentIntent-created charge — never a
    // `refundId`. With the refund branch and its allowlist entry deleted (owner
    // ruling, 2026-10-04) this event changes nothing; re-adding the entry would
    // route it down the PAYMENT path and settle the payment below.
    const { paymentId, invoiceId } = await seedPaymentGraph();
    const { id: eventId } = await seed({ paymentId, eventType: 'charge.refunded' });

    // Scoped to this event's own aggregate — its invoice is the `correlationId`
    // its payment outcome would carry. A global outbox count races the other
    // integration suites.
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({
      where: { correlationId: invoiceId },
    });
    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, org: row.organization_id, attempts: row.attempts }).toEqual({
      status: 'processed',
      org: null,
      attempts: 1,
    });
    // Scoped to the seeded payment: a batch claim may also pick up a row an
    // earlier test left claimable, and only THIS payment may not be touched.
    expect(applyCalls.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(0);
    expect(
      await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }),
    ).toBe(outboxBefore);
    const payment = await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } });
    expect(payment.status).toBe('pending');
  });

  it('parks an event whose metadata organization disagrees with the payment row (DEF-13)', async () => {
    const { orgId, paymentId, invoiceId } = await seedPaymentGraph();
    const mismatchOrgId = randomUUID();
    const { id: eventId } = await seed({ paymentId, metadataOrganizationId: mismatchOrgId });

    // Scoped to this event's own aggregate — its invoice is the `correlationId`
    // its payment outcome would carry.
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({
      where: { correlationId: invoiceId },
    });
    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, attempts: row.attempts, org: row.organization_id, claimVersion: await claimVersion(eventId) }).toEqual({
      status: 'dead_lettered',
      attempts: 1,
      org: null,
      claimVersion: '1',
    });
    expect(row.error_message).toContain(mismatchOrgId);
    expect(row.error_message).toContain(orgId);
    expect(applyCalls.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(0);
    expect(
      await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }),
    ).toBe(outboxBefore);
    const payment = await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } });
    expect(payment.status).toBe('pending');

    // Parked is terminal: neither the next claim nor the parked sweep touches it.
    await makeProcessor().processBatch(50);
    const after = await read(eventId);
    expect({ status: after.status, attempts: after.attempts }).toEqual({
      status: 'dead_lettered',
      attempts: 1,
    });
  });

  it('leaves organization_id null for an event naming no payment or refund (DEF-04)', async () => {
    const { id: eventId } = await seed({ paymentId: null });

    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, org: row.organization_id }).toEqual({
      status: 'processed',
      org: null,
    });
  });

  it('records an unhandled event type with no state change (DEF-06)', async () => {
    const { paymentId, invoiceId } = await seedPaymentGraph();
    const { id: eventId } = await seed({ paymentId, eventType: 'customer.created' });

    // Scoped to this event's own aggregate — the invoice is the `correlationId`
    // its payment outcomes would carry. A global outbox count races the other
    // integration suites, which write `shared.outbox` in parallel.
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({
      where: { correlationId: invoiceId },
    });
    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, org: row.organization_id, attempts: row.attempts }).toEqual({
      status: 'processed',
      org: null,
      attempts: 1,
    });

    // Nothing downstream ran: no gateway call, no outbox row for this aggregate,
    // payment untouched.
    expect(applyCalls).toHaveLength(0);
    expect(
      await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }),
    ).toBe(outboxBefore);
    const payment = await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } });
    expect({ status: payment.status, retryCount: payment.retry_count }).toEqual({
      status: 'pending',
      retryCount: 0,
    });
  });

  it('does not treat charge.succeeded as a successful payment (DEF-06)', async () => {
    // The substring test matched this type; the allowlist does not, because this
    // processor only applies the `payment_intent.*` pair.
    const { paymentId, invoiceId } = await seedPaymentGraph();
    const { id: eventId } = await seed({ paymentId, eventType: 'charge.succeeded' });

    // Scoped to this event's own aggregate, as above.
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({
      where: { correlationId: invoiceId },
    });
    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({ status: row.status, org: row.organization_id }).toEqual({
      status: 'processed',
      org: null,
    });
    expect(applyCalls).toHaveLength(0);
    expect(
      await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }),
    ).toBe(outboxBefore);
    const payment = await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } });
    expect(payment.status).toBe('pending');
  });

  it('treats a non-UUID reference as unreferenced: processed, no retry (DEF-06)', async () => {
    // Without the UUID guard this value reaches a `uuid` column lookup, the event
    // fails, and DEF-05 retries it to the ceiling and parks it.
    const { id: eventId } = await seed({ paymentId: 'not-a-uuid' });

    await makeProcessor().processBatch(50);

    const row = await read(eventId);
    expect({
      status: row.status,
      attempts: row.attempts,
      org: row.organization_id,
      processed: row.processed_at !== null,
    }).toEqual({ status: 'processed', attempts: 1, org: null, processed: true });
    expect(applyCalls).toHaveLength(0);
  });

  async function seedTerminalReplay() {
    const orgId = randomUUID();
    const memberId = randomUUID();
    const invoiceId = randomUUID();
    const gatewayPaymentId = randomUUID();

    const branchId = randomUUID();
    await dataSource.getRepository(Organization).save({
      id: orgId, name: 'Replay Org', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    await dataSource.getRepository(Branch).save({
      id: branchId, organization_id: orgId, name: 'Replay Branch',
      address: '1 Replay Street', phone: '+10000000999',
    });
    await dataSource.getRepository(Member).save({
      id: memberId, organization_id: orgId, branch_id: branchId,
      global_uuid: randomUUID(), local_id: 9001,
      first_name: 'Replay', last_name: 'Member',
    });
    await dataSource.getRepository(Invoice).save({
      id: invoiceId, organization_id: orgId, member_id: memberId,
      invoice_number: `INV-REPLAY-${invoiceId.slice(0, 8)}`,
      invoice_date: new Date(), due_date: new Date(),
      subtotal: '10.00', total_amount: '10.00', status: 'paid',
    });
    await dataSource.getRepository(Payment).save({
      id: gatewayPaymentId, organization_id: orgId, member_id: memberId, invoice_id: invoiceId,
      payment_method: 'card', amount: '10.00', payment_date: new Date(),
      status: 'succeeded', retry_count: 1, idempotency_key: `idem-${gatewayPaymentId}`,
    });
    return { orgId, invoiceId, gatewayPaymentId };
  }

  it('does not double-apply a payment that is already succeeded', async () => {
    // Drives the REAL PaymentsService, not the counting stub above: the property
    // under test is `applyGatewayOutcome`'s own idempotency guard — it returns
    // early when the payment is no longer PENDING — so a stub would assert the
    // stub instead of the guard.
    const { orgId, invoiceId, gatewayPaymentId } = historical.terminal;

    const { id: eventId } = await seed({ paymentId: gatewayPaymentId });

    const realPayments = makeRealPayments(orgId);

    const paymentRepository = dataSource.getRepository(Payment);
    const outboxRepository = dataSource.getRepository(OutboxEntity);

    const before = await paymentRepository.findOneOrFail({ where: { id: gatewayPaymentId } });
    // Scoped to this payment's own aggregate — its invoice is the `correlationId`
    // its outcomes carry. A global count races the other integration suites.
    const outboxBefore = await outboxRepository.count({ where: { correlationId: invoiceId } });

    const replay = new WebhookEventProcessor(dataSource, realPayments);
    await replay.processBatch(50);

    const after = await paymentRepository.findOneOrFail({ where: { id: gatewayPaymentId } });
    expect({
      status: after.status,
      retryCount: after.retry_count,
      transactionId: after.transaction_id,
      gatewayStatus: after.gateway_status,
      gatewayResponse: after.gateway_response,
    }).toEqual({
      status: before.status,
      retryCount: before.retry_count,
      transactionId: before.transaction_id,
      gatewayStatus: before.gateway_status,
      gatewayResponse: before.gateway_response,
    });

    // Nothing downstream ran: no PaymentSucceeded re-emitted for this invoice,
    // and the event row still completed normally.
    expect(await outboxRepository.count({ where: { correlationId: invoiceId } })).toBe(outboxBefore);
    expect((await read(eventId)).status).toBe('processed');
  });

  it('processes every row exactly once under two concurrent processBatch calls', async () => {
    const seeded = await Promise.all([seed(), seed(), seed(), seed(), seed(), seed()]);

    const processor = makeProcessor();
    await Promise.all([processor.processBatch(50), processor.processBatch(50)]);

    const rows = await Promise.all(seeded.map(({ id }) => read(id)));
    expect(rows.map((row) => row.status)).toEqual([
      'processed',
      'processed',
      'processed',
      'processed',
      'processed',
      'processed',
    ]);
    expect(await Promise.all(seeded.map(({ id }) => claimVersion(id)))).toEqual(Array(6).fill('1'));

    // The proof that no row was processed twice: each row's payment was applied
    // exactly once, however the two claimers happened to split the batch.
    for (const { paymentId } of seeded) {
      expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(1);
    }
  });

  /**
   * DEF-12: the guards behind the lease, driven through the REAL processor.
   *
   * The lease is a timeout, not a fencing token, so a row whose work outlives
   * `WEBHOOK_LOCK_DURATION_MS` can in principle be reclaimed by a later poll while
   * the first claimant is still running. These tests assert the property that
   * protects the money path — the outcome is applied exactly once — rather than
   * reading the guards; the backlog entry records which guard carries it, measured
   * by mutation.
   */
  it('applies a payment exactly once when two claimants run processOne concurrently (DEF-12)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: LIVE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '1',
    });

    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const applied: string[] = [];
    payments = {
      applyWebhookOutcome: async (_manager: unknown, { id: appliedTo }: Payment) => {
        applied.push(appliedTo);
        if (appliedTo === paymentId) await gate; // the first claimant stays inside its transaction
        return 'matched';
      },
    } as unknown as Pick<PaymentsService, 'applyWebhookOutcome'>;

    const processor = makeProcessor();
    const first = (processor as any).processOne(id, '1') as Promise<void>;
    expect(await waitFor(() => applied.includes(paymentId))).toBe(true);

    const second = (processor as any).processOne(id, '1') as Promise<void>;
    const waiting = await waitForDbLockWait();
    release();
    await Promise.all([first, second]);

    expect(waiting).toBe(true);
    expect(applied.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(1);
    const row = await read(id);
    expect({ status: row.status, claimVersion: await claimVersion(id) })
      .toEqual({ status: 'processed', claimVersion: '1' });
  });

  it('does not reclaim a row an active claimant still holds, even with the lease lapsed (DEF-12)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: STALE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '1',
    });

    const holder = dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.manager.findOneOrFail(WebhookEvent, {
        where: { id }, lock: { mode: 'pessimistic_write' },
      });
      await makeProcessor().processBatch(50);

      const during = await read(id);
      expect({
        status: during.status, attempts: during.attempts, claimVersion: await claimVersion(id),
      }).toEqual({ status: 'processing', attempts: 1, claimVersion: '1' });
    } finally {
      await holder.rollbackTransaction();
      await holder.release();
    }

    await makeProcessor().processBatch(50);
    const after = await read(id);
    expect({
      status: after.status, attempts: after.attempts, claimVersion: await claimVersion(id),
    }).toEqual({ status: 'processed', attempts: 2, claimVersion: '2' });
    expect(applyCalls.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(1);
  });

  it('leaves an already-processed event alone on the next poll (DEF-12)', async () => {
    const { paymentId } = await seedPaymentGraph();
    const { id } = await seed({ paymentId });

    const processor = makeProcessor();
    await processor.processBatch(50);
    const first = await read(id);

    await processor.processBatch(50);

    const second = await read(id);
    expect({
      status: second.status,
      attempts: second.attempts,
      processedAt: second.processed_at?.toISOString(),
      claimVersion: await claimVersion(id),
    }).toEqual({
      status: 'processed',
      attempts: first.attempts,
      processedAt: first.processed_at?.toISOString(),
      claimVersion: '1',
    });
    expect(applyCalls.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(1);
  });

  it('leaves a payment untouched when the same gateway outcome is applied a second time (DEF-12)', async () => {
    // The property under test is `applyGatewayOutcome`'s own guard — the early
    // return once the payment is no longer `pending` — so this drives the REAL
    // service, in two separate transactions, rather than the counting stub.
    const { orgId, paymentId, invoiceId } = historical.pending;
    const realPayments = makeRealPayments(orgId);
    const paymentRepository = dataSource.getRepository(Payment);
    const outboxRepository = dataSource.getRepository(OutboxEntity);
    const outcome = {
      succeeded: true,
      transactionId: `pi_${paymentId}`,
      gatewayReference: `pi_${paymentId}`,
      gatewayStatus: 'succeeded',
      gatewayResponse: '{}',
    };

    await dataSource.transaction((manager) => realPayments.applyGatewayOutcome(manager, paymentId, outcome, { organizationId: orgId }));
    const afterFirst = await paymentRepository.findOneOrFail({ where: { id: paymentId } });
    // Scoped to this payment's own aggregate — its invoice is the `correlationId`
    // its outcome carries. A global count races the other integration suites.
    const outboxAfterFirst = await outboxRepository.count({ where: { correlationId: invoiceId } });
    expect(afterFirst.status).toBe('succeeded');

    await dataSource.transaction((manager) => realPayments.applyGatewayOutcome(manager, paymentId, outcome, { organizationId: orgId }));
    const afterSecond = await paymentRepository.findOneOrFail({ where: { id: paymentId } });

    expect({
      status: afterSecond.status,
      retryCount: afterSecond.retry_count,
      transactionId: afterSecond.transaction_id,
      gatewayStatus: afterSecond.gateway_status,
      gatewayResponse: afterSecond.gateway_response,
    }).toEqual({
      status: afterFirst.status,
      retryCount: afterFirst.retry_count,
      transactionId: afterFirst.transaction_id,
      gatewayStatus: afterFirst.gateway_status,
      gatewayResponse: afterFirst.gateway_response,
    });
    expect(await outboxRepository.count({ where: { correlationId: invoiceId } })).toBe(outboxAfterFirst);
  });

  it('refuses a stale claimant whose claim version was superseded (DEF-18)', async () => {
    const { orgId, paymentId, invoiceId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: LIVE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '2',
    });
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } });
    const processor = makeProcessor();
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await expect((processor as any).processOne(id, '1')).resolves.toBeUndefined();

    const stale = await read(id);
    expect({
      status: stale.status,
      attempts: stale.attempts,
      claimVersion: await claimVersion(id),
      error: stale.error_message,
      org: stale.organization_id,
      processed: stale.processed_at,
    }).toEqual({
      status: 'processing', attempts: 1, claimVersion: '2', error: null, org: null, processed: null,
    });
    expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(0);
    expect(await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } }))
      .toMatchObject({ status: 'pending' });
    expect(await dataSource.getRepository(Invoice).findOneOrFail({ where: { id: invoiceId } }))
      .toMatchObject({ status: 'pending' });
    expect(await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }))
      .toBe(outboxBefore);
    expect(warn).toHaveBeenCalledWith({
      code: 'webhook_claim_stale', reason: 'claim_version', webhookEventId: id,
      claimedClaimVersion: '1', observedStatus: 'processing', observedClaimVersion: '2',
    });

    await (processor as any).processOne(id, '2');

    const processed = await read(id);
    expect({
      status: processed.status,
      attempts: processed.attempts,
      claimVersion: await claimVersion(id),
      lockedAt: processed.locked_at,
      processed: processed.processed_at !== null,
    }).toEqual({
      status: 'processed', attempts: 1, claimVersion: '2', lockedAt: null, processed: true,
    });
    expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(1);
  });

  it('rejects an expired claim before processing starts and leaves state untouched (DEF-18)', async () => {
    const { orgId, paymentId, invoiceId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: STALE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '1',
    });
    const before = await read(id);
    const outboxBefore = await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } });
    const processor = makeProcessor();
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await expect((processor as any).processOne(id, '1')).resolves.toBeUndefined();

    const stale = await read(id);
    expect({
      status: stale.status,
      attempts: stale.attempts,
      claimVersion: await claimVersion(id),
      error: stale.error_message,
      org: stale.organization_id,
      processed: stale.processed_at,
      lockedAt: stale.locked_at?.toISOString(),
    }).toEqual({
      status: 'processing', attempts: 1, claimVersion: '1', error: null, org: null, processed: null,
      lockedAt: before.locked_at?.toISOString(),
    });
    expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(0);
    expect(await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } }))
      .toMatchObject({ status: 'pending' });
    expect(await dataSource.getRepository(Invoice).findOneOrFail({ where: { id: invoiceId } }))
      .toMatchObject({ status: 'pending' });
    expect(await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } }))
      .toBe(outboxBefore);
    expect(warn).toHaveBeenCalledWith({
      code: 'webhook_claim_stale', reason: 'lease_expired', webhookEventId: id,
      claimedClaimVersion: '1', observedStatus: 'processing', observedClaimVersion: '1',
    });

    await processor.processBatch(50);

    const reclaimed = await read(id);
    expect({
      status: reclaimed.status, attempts: reclaimed.attempts, claimVersion: await claimVersion(id),
    }).toEqual({ status: 'processed', attempts: 2, claimVersion: '2' });
    expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(1);
  });

  it('increments claim_version atomically on reclaim and preserves bigint precision (DEF-18)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: STALE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '9007199254740993',
    });
    const processor = makeProcessor();

    await processor.processBatch(50);

    expect(await claimVersion(id)).toBe('9007199254740994');
    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      lockedAt: row.locked_at,
      processed: row.processed_at !== null,
      entityClaimVersion: (row as any).claim_version,
    }).toEqual({
      status: 'processed', attempts: 2, lockedAt: null,
      processed: true, entityClaimVersion: '9007199254740994',
    });
    expect(applyCalls.filter((applied) => applied === paymentId)).toHaveLength(1);
  });

  it('fences failure recording against stale claims and terminal states (DEF-18)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 2, lockedAgoMs: LIVE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '5',
    });
    const before = await read(id);
    const processor = makeProcessor();
    const errorLog = jest.spyOn((processor as any).logger, 'error').mockImplementation(() => undefined);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).markFailed(id, before.provider_event_id, '4', new Error('stale failure'));

    const stale = await read(id);
    expect({
      status: stale.status,
      attempts: stale.attempts,
      claimVersion: await claimVersion(id),
      error: stale.error_message,
      lockedAt: stale.locked_at?.toISOString(),
    }).toEqual({
      status: 'processing', attempts: 2, claimVersion: '5', error: null,
      lockedAt: before.locked_at?.toISOString(),
    });
    expect(warn).toHaveBeenCalledWith({
      code: 'webhook_claim_stale', reason: 'failure_fence', webhookEventId: id, claimedClaimVersion: '4',
    });

    await (processor as any).markFailed(id, before.provider_event_id, '5', new Error('current failure'));

    const failed = await read(id);
    expect({
      status: failed.status,
      attempts: failed.attempts,
      claimVersion: await claimVersion(id),
      error: failed.error_message,
      lockedAt: failed.locked_at,
    }).toEqual({
      status: 'failed', attempts: 2, claimVersion: '5', error: 'current failure', lockedAt: null,
    });
    expect(errorLog).toHaveBeenCalledTimes(2);

    await dataSource.query(
      'UPDATE "FINANCE_WEBHOOK_EVENTS" SET status = $2, error_message = $3, locked_at = NULL WHERE id = $1',
      [id, 'dead_lettered', 'already parked'],
    );
    await (processor as any).markFailed(id, before.provider_event_id, '5', new Error('late failure'));
    const parked = await read(id);
    expect({
      status: parked.status,
      attempts: parked.attempts,
      claimVersion: await claimVersion(id),
      error: parked.error_message,
      lockedAt: parked.locked_at,
    }).toEqual({
      status: 'dead_lettered', attempts: 2, claimVersion: '5', error: 'already parked', lockedAt: null,
    });
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale', reason: 'failure_fence', webhookEventId: id, claimedClaimVersion: '5',
    }));
  });

  it('protects parking against concurrent row locks and terminal-state overwrites (DEF-18)', async () => {
    const { id: deadId } = await seed({
      status: 'dead_lettered', attempts: WebhookEventProcessor.MAX_ATTEMPTS, paymentId: null, claimVersion: '7',
    });
    await dataSource.query('UPDATE "FINANCE_WEBHOOK_EVENTS" SET error_message = $2 WHERE id = $1', [deadId, 'already parked']);
    const { id: processedId } = await seed({ paymentId: null, claimVersion: '3' });
    await dataSource.query(
      `UPDATE "FINANCE_WEBHOOK_EVENTS"
          SET status = 'processed', processed_at = now(), locked_at = NULL, error_message = 'done'
        WHERE id = $1`,
      [processedId],
    );
    const { id: parkedId } = await seed({
      status: 'processing', attempts: WebhookEventProcessor.MAX_ATTEMPTS, lockedAgoMs: STALE_MS,
      paymentId: null, claimVersion: '9',
    });
    const { id: heldId } = await seed({
      status: 'processing', attempts: WebhookEventProcessor.MAX_ATTEMPTS, lockedAgoMs: STALE_MS,
      paymentId: null, claimVersion: '11',
    });

    const holder = dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    let parker: Promise<number> | undefined;
    try {
      await holder.manager.findOneOrFail(WebhookEvent, {
        where: { id: heldId }, lock: { mode: 'pessimistic_write' },
      });
      parker = makeProcessor().processBatch(50);
      const outcome = await Promise.race([
        parker.then(() => 'resolved' as const),
        new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 3000)),
      ]);
      expect(outcome).toBe('resolved');
      const during = await read(heldId);
      expect({
        status: during.status,
        attempts: during.attempts,
        claimVersion: await claimVersion(heldId),
        locked: during.locked_at !== null,
      }).toEqual({
        status: 'processing', attempts: WebhookEventProcessor.MAX_ATTEMPTS,
        claimVersion: '11', locked: true,
      });
    } finally {
      await holder.rollbackTransaction();
      await holder.release();
      await parker;
    }

    await makeProcessor().processBatch(50);

    const dead = await read(deadId);
    expect({
      status: dead.status, attempts: dead.attempts, claimVersion: await claimVersion(deadId),
      error: dead.error_message, locked: dead.locked_at,
    }).toEqual({
      status: 'dead_lettered', attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      claimVersion: '7', error: 'already parked', locked: null,
    });
    const processed = await read(processedId);
    expect({
      status: processed.status, attempts: processed.attempts, claimVersion: await claimVersion(processedId),
      error: processed.error_message, processed: processed.processed_at !== null,
    }).toEqual({
      status: 'processed', attempts: 0, claimVersion: '3', error: 'done', processed: true,
    });
    const parked = await read(parkedId);
    expect({
      status: parked.status, attempts: parked.attempts, claimVersion: await claimVersion(parkedId),
      error: parked.error_message, locked: parked.locked_at,
    }).toEqual({
      status: 'dead_lettered', attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      claimVersion: '9', error: 'abandoned by claimant', locked: null,
    });
    const held = await read(heldId);
    expect({
      status: held.status, attempts: held.attempts, claimVersion: await claimVersion(heldId),
      error: held.error_message, locked: held.locked_at,
    }).toEqual({
      status: 'dead_lettered', attempts: WebhookEventProcessor.MAX_ATTEMPTS,
      claimVersion: '11', error: 'abandoned by claimant', locked: null,
    });
  });

  it('commits terminal acknowledgement atomically with real payment, invoice and outbox effects (DEF-18)', async () => {
    const { orgId, paymentId, invoiceId } = historical.settlement;
    const { id } = await seed({ paymentId, metadataOrganizationId: orgId, objectId: 'pi_12345' });
    const processor = new WebhookEventProcessor(dataSource, makeRealPayments(orgId));

    await processor.processBatch(50);

    const row = await read(id);
    expect({
      status: row.status,
      org: row.organization_id,
      error: row.error_message,
      attempts: row.attempts,
      claimVersion: await claimVersion(id),
      processed: row.processed_at !== null,
      lockedAt: row.locked_at,
    }).toEqual({
      status: 'processed', org: orgId, error: null, attempts: 1, claimVersion: '1', processed: true, lockedAt: null,
    });
    const payment = await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } });
    expect({ status: payment.status, transactionId: payment.transaction_id })
      .toEqual({ status: 'succeeded', transactionId: 'pi_12345' });
    const invoice = await dataSource.getRepository(Invoice).findOneOrFail({ where: { id: invoiceId } });
    expect(invoice.status).toBe('paid');
    const outbox = await dataSource.getRepository(OutboxEntity).find({ where: { correlationId: invoiceId } });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ eventType: 'PaymentSucceeded', organizationId: orgId });
    expect(JSON.parse(outbox[0].payload)).toMatchObject({
      organizationId: orgId,
      payload: expect.objectContaining({ paymentId, invoiceId }),
    });
  });

  it('rolls back business effects when terminal ownership acknowledgement fails (DEF-18)', async () => {
    const { orgId, paymentId, invoiceId } = await seedPaymentGraph('sent');
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: LIVE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '1',
    });
    let injected = false;
    payments = {
      applyWebhookOutcome: async (manager: unknown, _payment: Payment) => {
        const unit = manager as EntityManager;
        await unit.query(
          'INSERT INTO shared.outbox ("eventType", "payload", "correlationId") VALUES ($1, $2, $3)',
          ['SyntheticRollback', '{}', invoiceId],
        );
        await unit.query(
          'UPDATE "FINANCE_WEBHOOK_EVENTS" SET claim_version = claim_version + 1 WHERE id = $1',
          [id],
        );
        injected = true;
        return 'matched';
      },
    } as unknown as Pick<PaymentsService, 'applyWebhookOutcome'>;
    const processor = makeProcessor();
    jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await expect((processor as any).processOne(id, '1'))
      .rejects.toThrow('Webhook claim ownership lost before terminal acknowledgement');

    expect(injected).toBe(true);
    const row = await read(id);
    expect({
      status: row.status,
      attempts: row.attempts,
      claimVersion: await claimVersion(id),
      org: row.organization_id,
      error: row.error_message,
      processed: row.processed_at,
      locked: row.locked_at !== null,
    }).toEqual({
      status: 'processing', attempts: 1, claimVersion: '1', org: null, error: null,
      processed: null, locked: true,
    });
    expect(await dataSource.getRepository(OutboxEntity).count({ where: { correlationId: invoiceId } })).toBe(0);
    expect(await dataSource.getRepository(Payment).findOneOrFail({ where: { id: paymentId } }))
      .toMatchObject({ status: 'pending' });
    expect(await dataSource.getRepository(Invoice).findOneOrFail({ where: { id: invoiceId } }))
      .toMatchObject({ status: 'sent' });
  });

  it('prevents a concurrent stale claimant from applying after the current owner commits (DEF-18)', async () => {
    const { orgId, paymentId } = await seedPaymentGraph();
    const { id } = await seed({
      status: 'processing', attempts: 1, lockedAgoMs: LIVE_MS, paymentId,
      metadataOrganizationId: orgId, claimVersion: '1',
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const applied: string[] = [];
    payments = {
      applyWebhookOutcome: async (_manager: unknown, { id: appliedTo }: Payment) => {
        applied.push(appliedTo);
        if (appliedTo === paymentId) await gate;
        return 'matched';
      },
    } as unknown as Pick<PaymentsService, 'applyWebhookOutcome'>;
    const processor = makeProcessor();
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    const owner = (processor as any).processOne(id, '1') as Promise<void>;
    expect(await waitFor(() => applied.includes(paymentId))).toBe(true);
    const stale = (processor as any).processOne(id, '0') as Promise<void>;
    const waiting = await waitForDbLockWait();
    release();
    await Promise.all([owner, stale]);

    expect(waiting).toBe(true);
    expect(applied.filter((appliedTo) => appliedTo === paymentId)).toHaveLength(1);
    const row = await read(id);
    expect({ status: row.status, claimVersion: await claimVersion(id) })
      .toEqual({ status: 'processed', claimVersion: '1' });
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale', webhookEventId: id,
    }));
  });

  if (targetedP2) {
    it('B1R-01 applies a genuine pre-66 failure once with historical accounting', async () => {
      const { orgId, invoiceId, paymentId } = historical.decline!;
      const { id } = await receiveSyntheticWebhook(dataSource, {
        id: `evt_${randomUUID()}`, type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_1', status: 'requires_payment_method',
          metadata: { paymentId, organizationId: orgId } } },
      });
      const reader = await new DataSource(dataSource.options).initialize();
      try {
        const processor = new WebhookEventProcessor(dataSource, makeRealPayments(orgId));
        await processor.processBatch(50);
        const payment = await reader.getRepository(Payment).findOneByOrFail({ id: paymentId, organization_id: orgId });
        expect(payment).toMatchObject({ status: 'failed', retry_count: 1, next_retry_at: null, gateway_status: 'requires_payment_method' });
        expect(payment.last_attempt_at).toBeInstanceOf(Date);
        expect(await reader.getRepository(Invoice).findOneByOrFail({ id: invoiceId, organization_id: orgId }))
          .toMatchObject({ status: 'sent' });
        const [marker] = await reader.query('SELECT interaction_evidence_version FROM "FINANCE_PAYMENTS" WHERE id = $1', [paymentId]);
        expect(marker.interaction_evidence_version).toBeNull();
        const [events] = await reader.query(
          'SELECT count(*)::int AS count FROM shared.outbox WHERE "correlationId" = $1 AND "eventType" = $2',
          [invoiceId, 'PaymentFailed'],
        );
        expect(events.count).toBe(1);
        await processor.processBatch(50);
        expect(await reader.getRepository(Payment).findOneByOrFail({ id: paymentId, organization_id: orgId })).toEqual(payment);
        expect(await read(id)).toMatchObject({ status: 'processed', attempts: 1 });
      } finally {
        await reader.destroy();
      }
    });

    it('B1R-01 preserves a genuine pending P2 row with unknown currency without first-intent authority', async () => {
      const { orgId, invoiceId, paymentId } = historical.inert!;
      const independent = await new DataSource(dataSource.options).initialize();
      const directory = await mkdtemp(join(process.env.B1_OWNED_SCRATCH ?? tmpdir(), 'b1-p2-'));
      try {
        const config = new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_p2_fixture', STRIPE_ENVIRONMENT: 'test' });
        const charge = jest.fn();
        const supervisor = await SyntheticProviderSupervisor.start(independent, directory);
        const dispatcher = new ProviderDispatchService(dataSource, config, {
          isConfigured: true, charge, attempt: charge, refund: charge,
        }, supervisor.service());
        const request = await independent.getRepository(Payment).findOneByOrFail({ id: paymentId, organization_id: orgId });
        const committed = () => independent.query(`
          SELECT to_jsonb(p) AS payment, to_jsonb(i) AS invoice,
            (SELECT count(*)::int FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b WHERE b.payment_id = p.id) AS operations,
            (SELECT count(*)::int FROM shared.outbox e WHERE e."correlationId" = i.id::text) AS events
          FROM "FINANCE_PAYMENTS" p JOIN "FINANCE_INVOICES" i ON i.id = p.invoice_id
          WHERE p.id = $1 AND p.invoice_id = $2 AND p.organization_id = $3
        `, [paymentId, invoiceId, orgId]);
        const before = await committed();
        expect(before).toEqual([expect.objectContaining({
          payment: expect.objectContaining({ status: 'pending', interaction_evidence_version: null }),
          invoice: expect.objectContaining({ status: 'sent', currency: null }), operations: 0, events: 0,
        })]);
        await expect(dataSource.transaction(manager => dispatcher.participation(manager, request)))
          .resolves.toEqual({ population: 'P2' });
        await expect(dispatcher.dispatch({ payment: request, currency: null }, async () => undefined)).resolves.toBeUndefined();
        expect(charge).not.toHaveBeenCalled();
        expect(await committed()).toEqual(before);
      } finally {
        await independent.destroy();
        await rm(directory, { recursive: true });
      }
    });

    it('B1R-06 preserves conflicting P2 success on its receipt without changing financial state', async () => {
      const { orgId, invoiceId, paymentId } = historical.conflicting!;
      const payments = makeRealPayments(orgId);
      await payments.recordForInvoice(invoiceId, { amount: '5.00', payment_method: 'cash' } as never);
      const { id } = await receiveSyntheticWebhook(dataSource, {
        id: `evt_${randomUUID()}`, type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_1', status: 'succeeded', metadata: { paymentId, organizationId: orgId } } },
      });
      const reader = await new DataSource(dataSource.options).initialize();
      try {
        const committed = async () => ({
          invoice: await reader.getRepository(Invoice).findOneByOrFail({ id: invoiceId, organization_id: orgId }),
          payments: await reader.getRepository(Payment).find({
            where: { invoice_id: invoiceId, organization_id: orgId }, order: { id: 'ASC' },
          }),
          events: await reader.getRepository(OutboxEntity).findBy({ correlationId: invoiceId }),
          evidence: await Promise.all([
            'FINANCE_PAYMENT_PROVIDER_OPERATIONS', 'FINANCE_PAYMENT_DISPATCH_ATTEMPTS', 'FINANCE_PAYMENT_PROVIDER_OBSERVATIONS',
          ].map(table => reader.query(`SELECT count(*)::int AS count FROM "${table}" WHERE organization_id = $1`, [orgId]))),
        });
        const before = await committed();
        const receipt = await reader.getRepository(WebhookEvent).findOneByOrFail({ id });
        const processor = new WebhookEventProcessor(dataSource, payments);
        await processor.processBatch(50);
        expect(await reader.getRepository(WebhookEvent).findOneByOrFail({ id })).toMatchObject({
          status: 'processed', error_message: 'p2_success_financial_conflict', organization_id: orgId,
          payload: receipt.payload, provider_event_id: receipt.provider_event_id, locked_at: null,
        });
        expect(await committed()).toEqual(before);
        await expect(dataSource.transaction(manager => payments.applyGatewayOutcome(manager, paymentId, {
          succeeded: true, transactionId: 'pi_1', gatewayStatus: 'succeeded',
        }, { organizationId: orgId }))).rejects.toMatchObject({ status: 409 });
        expect(await committed()).toEqual(before);
        expect(await processor.processBatch(50)).toBe(0);
      } finally {
        await reader.destroy();
      }
    });
  }

});
