import { lockSettlement } from '../settlement-serialization';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import Stripe from 'stripe';
import { DataSource, EntityManager } from 'typeorm';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { Payment } from '../entities/payment.entity';
import { PAYMENT_STATUS } from '../finance.constants';
import { WEBHOOK_LOCK_DURATION_MS } from '../../shared/workers/worker-config';
import { PaymentsService } from './payments.service';
import { PaymentAttemptOutcome } from './payment-gateway.port';
import { WEBHOOK_CONTENT_CONFLICT } from './gateway-webhook.service';

/**
 * DEF-06: the event types that change state, and the outcome each one applies.
 *
 * This replaces a `type.includes('succeeded')` substring test. That test was
 * broader than the processor's intent — it also matched `charge.succeeded` and
 * `invoice.payment_succeeded`, neither of which this processor should act on, and
 * it would have matched any future type with the word in it. Only these two
 * types change state today; everything else is recorded and left alone.
 *
 * DEF-14 (owner ruling, 2026-10-04): `charge.refunded` is NOT here. A
 * `charge.refunded` event carries a `Charge`, so the `refundId` the refund branch
 * read could never arrive on it, and nothing creates a refund at the provider for
 * a webhook to report — the branch had no caller. The event is now recorded as
 * processed with no state change. When the gateway-refund flow is built it keys on
 * `refund.created` / `refund.updated` (object = `Refund`, `metadata.refundId`), and
 * the entry plus the branch that reads the reference have to be added together.
 */
const HANDLED_EVENT_TYPES: Record<string, { succeeded: boolean }> = {
  'payment_intent.succeeded': { succeeded: true },
  'payment_intent.payment_failed': { succeeded: false },
};

/**
 * DEF-06: a reference is usable only if it can address a `uuid` column. Anything
 * else is treated as NO reference rather than handed to the database, where it
 * would raise `invalid input syntax for type uuid` — failing the event, retrying
 * it to the ceiling and parking it over what is really a malformed payload.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function referenceId(value: unknown): string | undefined {
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value : undefined;
}

type StaleClaimReason =
  | 'status'
  | 'claim_version'
  | 'lease_expired'
  | 'failure_fence'
  | 'park_fence'
  | 'terminal_fence';

@Injectable()
export class WebhookEventProcessor {
  private readonly logger = new Logger(WebhookEventProcessor.name);
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Attempt ceiling before a row is parked as `'dead_lettered'` (DEF-05).
   * Owner ruling #9 (2026-10-02): 5, not the outbox's 10.
   */
  static readonly MAX_ATTEMPTS = 5;

  /**
   * Claim a batch and process it (DEF-05), with DEF-18 lease fencing.
   *
   * Two statements sit in one CTE. `parked` moves exhausted rows aside; `claimed`
   * takes rows that are new (`'received'`), retryable (`'failed'`), or stranded in
   * `'processing'` by a claimant that died — under the attempt ceiling, and whose
   * lease is absent or expired. That last case is the DEF-05 recovery: a row is
   * reclaimed once its lease lapses instead of sitting in `'processing'` forever.
   * `FOR UPDATE SKIP LOCKED` keeps two concurrent callers off the same rows;
   * parking also skips rows locked by an active transaction and re-checks the
   * chosen row's status, claim version, attempts and lease before updating, so it
   * cannot overwrite a terminal state or a concurrent claim.
   *
   * `attempts` is incremented HERE, on the claim, not when a failure is recorded:
   * a claimant that dies never reaches `markFailed`, so an increment there would
   * be lost and a crash-looping row would never reach the ceiling. The two sets
   * are disjoint — `parked` needs `attempts >= $2`, `claimed` needs
   * `attempts < $2` — so the two CTEs never contend for a row.
   *
   * DEF-18: `claim_version` is incremented atomically in the same claim UPDATE,
   * never reset or reused, and is carried into `processOne` and `markFailed` as
   * the fencing token for that claim.
   */
  async processBatch(limit: number): Promise<number> {
    // `manager.query` returns [rows, affectedCount] for an UPDATE … RETURNING, not
    // the rows alone — iterating the tuple directly yields the rows array and the
    // count, whose `.id` is undefined. Destructure the rows out.
    //
    // The lease window is computed in SQL ($3 is the lease in milliseconds, not a
    // pre-computed cutoff): an app-side `Date.now()` is the application's clock,
    // while `locked_at` is written by the database's `now()`. Mixing the two makes
    // the lease depend on clock skew between the app host and the DB — a fast app
    // clock would consider live leases expired.
    const [events] = await this.dataSource.transaction(async (manager) => manager.query(
      `WITH parked AS (
         UPDATE "FINANCE_WEBHOOK_EVENTS" e
            SET status = 'dead_lettered',
                locked_at = NULL,
                error_message = COALESCE(e.error_message, 'abandoned by claimant')
           FROM (
             SELECT id, claim_version
               FROM "FINANCE_WEBHOOK_EVENTS"
              WHERE status IN ('processing','failed') AND attempts >= $2
                AND (locked_at IS NULL OR locked_at < now() - ($3::int * interval '1 millisecond'))
              ORDER BY created_at ASC
              FOR UPDATE SKIP LOCKED
           ) exhausted
          WHERE e.id = exhausted.id
            AND e.claim_version = exhausted.claim_version
            AND e.status IN ('processing','failed')
            AND e.attempts >= $2
            AND (e.locked_at IS NULL OR e.locked_at < now() - ($3::int * interval '1 millisecond'))
          RETURNING e.id
       ), claimed AS (
         SELECT id FROM "FINANCE_WEBHOOK_EVENTS"
          WHERE status IN ('received','failed','processing') AND attempts < $2
            AND (locked_at IS NULL OR locked_at < now() - ($3::int * interval '1 millisecond'))
          ORDER BY created_at ASC FOR UPDATE SKIP LOCKED LIMIT $1
       )
       UPDATE "FINANCE_WEBHOOK_EVENTS" e
          SET status = 'processing',
              locked_at = now(),
              attempts = e.attempts + 1,
              claim_version = e.claim_version + 1
         FROM claimed WHERE e.id = claimed.id RETURNING e.*`,
      [limit, WebhookEventProcessor.MAX_ATTEMPTS, WEBHOOK_LOCK_DURATION_MS]));
    for (const event of events as WebhookEvent[]) {
      try { await this.processOne(event.id, event.claim_version); }
      catch (error) { await this.markFailed(event.id, event.provider_event_id, event.claim_version, error); }
    }
    return events.length;
  }

  /**
   * Record a failure and release the lease so a later poll can retry.
   *
   * Deliberately not part of the attempt's transaction — that one has already
   * rolled back, and the record has to survive the rollback. `attempts` is NOT
   * touched here: the claim owns it (see `processBatch`). A row that has reached
   * the ceiling is parked by the next claim's `parked` sweep.
   *
   * DEF-18: the update is fenced to the still-processing row carrying the exact
   * claim version, so a stale claimant's failure can neither overwrite a newer
   * claim nor a terminal state.
   */
  private async markFailed(
    id: string,
    providerEventId: string,
    claimVersion: string,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(`Webhook event ${providerEventId} failed: ${message}`);
    const [updated] = (await this.dataSource.query(`
      UPDATE "FINANCE_WEBHOOK_EVENTS"
      SET status = 'failed', locked_at = NULL,
          error_message = CASE WHEN error_message = $2 THEN error_message ELSE $3 END
      WHERE id = $1 AND status = 'processing' AND claim_version = $4
      RETURNING id
    `, [id, WEBHOOK_CONTENT_CONFLICT, message, claimVersion])) as [Array<{ id: string }>, number?];
    if (!Array.isArray(updated) || updated.length !== 1) {
      this.logStaleClaim(id, claimVersion, 'failure_fence');
    }
  }

  /** Sanitized structured log: fixed fields only, never payload or error text. */
  private logStaleClaim(
    id: string,
    claimedClaimVersion: string,
    reason: StaleClaimReason,
    event?: WebhookEvent,
  ): void {
    this.logger.warn({
      code: 'webhook_claim_stale',
      reason,
      webhookEventId: id,
      claimedClaimVersion,
      ...(event ? { observedStatus: event.status, observedClaimVersion: event.claim_version } : {}),
    });
  }

  private async acknowledgeProcessed(
    manager: EntityManager,
    event: WebhookEvent,
    claimVersion: string,
    fields: { organization_id?: string; error_message?: string | null },
  ): Promise<void> {
    const result = await manager.getRepository(WebhookEvent).update(
      { id: event.id, status: 'processing', claim_version: claimVersion },
      {
        status: 'processed',
        processed_at: new Date(),
        locked_at: null,
        ...(fields.organization_id !== undefined ? { organization_id: fields.organization_id } : {}),
        ...(fields.error_message !== undefined ? { error_message: fields.error_message } : {}),
      },
    );
    if (result.affected !== 1) {
      this.logStaleClaim(event.id, claimVersion, 'terminal_fence', event);
      throw new Error('Webhook claim ownership lost before terminal acknowledgement');
    }
  }

  private async parkOwned(
    manager: EntityManager,
    event: WebhookEvent,
    claimVersion: string,
    reason: string,
  ): Promise<void> {
    const result = await manager.getRepository(WebhookEvent).update(
      { id: event.id, status: 'processing', claim_version: claimVersion },
      { status: 'dead_lettered', error_message: reason, locked_at: null },
    );
    if (result.affected !== 1) {
      this.logStaleClaim(event.id, claimVersion, 'park_fence', event);
      throw new Error('Webhook claim ownership lost before parking');
    }
  }

  private async processOne(id: string, claimVersion: string): Promise<void> {
    const hint = await this.dataSource.getRepository(WebhookEvent).findOneBy({ id });
    if (!hint || hint.status === 'processed') return;
    const hintedEvent = hint.payload as unknown as Stripe.Event;
    const body = hintedEvent.data?.object as { metadata?: Record<string, unknown> } | undefined;
    const hintedId = referenceId(body?.metadata?.paymentId);
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // The receipt payload is immutable through intake. Resolve the payee from
      // local data so historical webhooks without tenant metadata use the same order.
      const payment = HANDLED_EVENT_TYPES[hintedEvent.type] && hintedId
        ? await manager.getRepository(Payment).findOneBy({ id: hintedId }) : null;
      if (payment) await lockSettlement(manager, payment.organization_id, payment.id);
      const repository = manager.getRepository(WebhookEvent);
      const event = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!event) {
        this.logStaleClaim(id, claimVersion, 'status');
        return;
      }
      // DEF-18: ownership is asserted under the row lock before any business effect.
      if (event.status !== 'processing') {
        this.logStaleClaim(id, claimVersion, 'status', event);
        return;
      }
      if (event.claim_version !== claimVersion) {
        this.logStaleClaim(id, claimVersion, 'claim_version', event);
        return;
      }
      const [lease] = (await manager.query(
        `SELECT (locked_at IS NOT NULL AND locked_at >= now() - ($2::int * interval '1 millisecond')) AS live
           FROM "FINANCE_WEBHOOK_EVENTS" WHERE id = $1`,
        [id, WEBHOOK_LOCK_DURATION_MS],
      )) as { live: boolean }[];
      if (!lease?.live) {
        this.logStaleClaim(id, claimVersion, 'lease_expired', event);
        return;
      }
      if (event.provider_event_id !== hint.provider_event_id || event.event_type !== hint.event_type) {
        throw new Error('Webhook receipt identity changed before processing');
      }
      const stripeEvent = event.payload as unknown as Stripe.Event;
      const object = stripeEvent.data?.object as unknown as { id?: string; status?: string; metadata?: Record<string, unknown> };
      const paymentId = referenceId(object?.metadata?.paymentId);
      const handler = HANDLED_EVENT_TYPES[stripeEvent.type];
      const who = `Webhook event ${event.provider_event_id} (${stripeEvent.type})`;
      let organizationId: string | undefined;
      let errorMessage: string | null | undefined;

      if (!handler) {
        this.logger.log(`${who} is not a handled event type — recorded with no state change`);
      } else if (paymentId && object) {
        const outcome: PaymentAttemptOutcome = {
          succeeded: handler.succeeded,
          transactionId: object.id,
          gatewayReference: object.id,
          gatewayStatus: object.status,
          gatewayResponse: JSON.stringify(object),
          failureReason: object.status,
        };
        // DEF-04: attribute the row to a tenant. The receive path has no
        // authorized tenant context by design (it is `@Public()`, authenticated by
        // signature alone), so the org has to come from the row this event refers
        // to, read here where the transaction already holds it.
        //
        // DEF-13: that same read is the independent source the PaymentIntent's
        // `metadata.organizationId` is cross-checked against before anything is
        // applied. A mismatch means our own create path wrote one of the two wrong
        // — the event names a payment that belongs to another organization — so the
        // event is PARKED (the existing `dead_lettered` state and `error_message`
        // column) instead of applied, and the payment is left untouched. Absent
        // metadata is tolerated permanently: payments created before DEF-13 carry
        // none. A non-string or empty value reads as absent, because Stripe's
        // metadata is a string map and the adapter only ever writes a UUID.
        if (paymentId !== hintedId) throw new Error('Webhook payment identity changed before processing');
        if (payment && !await manager.getRepository(Payment).existsBy({
          id: payment.id, organization_id: payment.organization_id,
        })) throw new Error('Webhook payment scope changed before processing');
        const metadataOrganizationId = object.metadata?.organizationId;
        const hasMetadataOrganizationId =
          typeof metadataOrganizationId === 'string' && metadataOrganizationId.length > 0;
        if (hasMetadataOrganizationId && payment && metadataOrganizationId !== payment.organization_id) {
          const reason =
            `organization mismatch: event metadata ${metadataOrganizationId}, payment row ${payment.organization_id}`;
          this.logger.error(`${who} PARKED: ${reason} (event ${event.id}, payment ${paymentId})`);
          await this.parkOwned(manager, event, claimVersion, reason);
          return;
        }
        if (!hasMetadataOrganizationId) {
          this.logger.warn(
            `${who} carries no metadata.organizationId — applied against the payment row alone (payment ${paymentId})`,
          );
        }
        if (payment) {
          const trustworthyObjectId = typeof object.id === 'string' && /^pi_[A-Za-z0-9]+$/.test(object.id);
          const definitive = handler.succeeded && object.status === 'succeeded';
          const contentConflict = event.error_message === WEBHOOK_CONTENT_CONFLICT;
          const disposition = await this.payments.applyWebhookOutcome(manager, payment, {
            ...outcome,
            classification: definitive ? 'terminal_success' : 'nonterminal',
          }, {
            ...(trustworthyObjectId ? { objectId: object.id } : {}),
            ...(definitive ? { status: 'succeeded' } : {}),
          }, event.id);
          organizationId = payment.organization_id;
          errorMessage = contentConflict ? WEBHOOK_CONTENT_CONFLICT : disposition === 'matched' ? null : disposition;
        } else {
          errorMessage = 'unmatched';
        }
      } else {
        // A handled type that cannot be applied: no reference at all, or a
        // reference that is not a UUID (see `referenceId`). Neither is a failure —
        // the event is recorded, consumes no retry, and stays unattributed.
        this.logger.log(`${who} names no usable payment reference (absent or not a UUID) — recorded with no state change`);
        errorMessage = 'unmatched';
      }

      await this.acknowledgeProcessed(manager, event, claimVersion, {
        ...(organizationId !== undefined ? { organization_id: organizationId } : {}),
        ...(errorMessage !== undefined ? { error_message: errorMessage } : {}),
      });
    });
  }
}
