import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { isDeepStrictEqual } from 'node:util';
import Stripe from 'stripe';
import { EntityManager, Repository } from 'typeorm';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { isUniqueViolation } from '../../shared/utils/unique-violation';
import { lockSettlement, terminalReceipt } from '../settlement-serialization';
import { confirmDiscrepancyEvidence, contradictsFrozenAmounts, linkedResponseAttempts,
  recordDiscrepancyEvidence, scopedOperation, webhookEvidenceId } from '../settlement-discrepancy';

export const WEBHOOK_CONTENT_CONFLICT = 'provider_event_content_conflict';

@Injectable()
export class GatewayWebhookService {
  private readonly logger = new Logger(GatewayWebhookService.name);
  private readonly stripe?: Stripe;
  private readonly secret: string;

  constructor(
    config: ConfigService,
    @InjectRepository(WebhookEvent) private readonly repository: Repository<WebhookEvent>,
  ) {
    this.secret = config.get<string>('STRIPE_WEBHOOK_SECRET', '');
    const key = config.get<string>('STRIPE_SECRET_KEY');
    if (key) this.stripe = new Stripe(key);
  }

  async receive(rawBody: Buffer, signature: string | undefined): Promise<{ received: true }> {
    if (!signature || !this.secret || !this.stripe) throw new BadRequestException('Invalid webhook signature');
    let event: Stripe.Event;
    try { event = this.stripe.webhooks.constructEvent(rawBody, signature, this.secret); }
    catch { throw new BadRequestException('Invalid webhook signature'); }
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    try {
      await this.persist(event, payload, true);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // The uniqueness winner can belong to another scope. Resolve it on a fresh
      // transaction after releasing the original transaction's locks.
      await this.persist(event, payload, false);
    }
    return { received: true };
  }

  private async persist(event: Stripe.Event, payload: Record<string, unknown>, mayInsert: boolean): Promise<void> {
    const incoming = terminalReceipt(event);
    await this.repository.manager.transaction('READ COMMITTED', async manager => {
      if (incoming) await lockSettlement(manager, incoming.organizationId, incoming.paymentId);
      const repo = manager.getRepository(WebhookEvent);
      const existing = await repo.findOne({ where: { provider_event_id: event.id } });
      if (existing) {
        await this.checkCommittedPayload(manager, existing, payload, incoming);
        return;
      }
      if (!mayInsert) throw new Error('Webhook uniqueness winner is unavailable');
      await repo.save(repo.create({
        provider: 'stripe', provider_event_id: event.id, event_type: event.type, payload, status: 'received',
      }));
      if (!incoming) return;
      const operation = await scopedOperation(manager, incoming);
      if (!operation) return;
      const declined = operation.state === 'observed_terminal_decline';
      if (!declined && !contradictsFrozenAmounts(operation, incoming)) return;
      await recordDiscrepancyEvidence(manager, operation, incoming, webhookEvidenceId(event.id),
        declined ? 'terminal_outcome_conflict' : 'webhook_amount_conflict');
      if ((await linkedResponseAttempts(manager, operation, incoming.objectId)).length === 1) {
        await confirmDiscrepancyEvidence(manager, operation, incoming.objectId);
      }
    });
  }

  private async checkCommittedPayload(manager: EntityManager, stored: WebhookEvent, payload: Record<string, unknown>,
    incoming: ReturnType<typeof terminalReceipt>): Promise<void> {
    if (!stored.payload || isDeepStrictEqual(stored.payload, payload)) return;
    this.logger.error({ code: 'webhook_content_conflict', webhookEventId: stored.id });
    const first = terminalReceipt(stored.payload as unknown as Stripe.Event);
    if (!first || !incoming || first.organizationId !== incoming.organizationId || first.paymentId !== incoming.paymentId ||
        first.objectId !== incoming.objectId || first.accountId !== incoming.accountId ||
        first.environment !== incoming.environment || isDeepStrictEqual(first, incoming)) return;

    const repo = manager.getRepository(WebhookEvent);
    const locked = await repo.findOne({ where: { id: stored.id }, lock: { mode: 'pessimistic_write' } });
    if (!locked || !isDeepStrictEqual(locked.payload, stored.payload)) {
      throw new Error('Webhook uniqueness winner changed before conflict recording');
    }
    const operation = await scopedOperation(manager, incoming);
    if (!operation) return;
    const sourceId = webhookEvidenceId(stored.provider_event_id);
    await recordDiscrepancyEvidence(manager, operation, first, sourceId, 'webhook_content_conflict');
    await recordDiscrepancyEvidence(manager, operation, incoming, sourceId, 'webhook_content_conflict');
    if ((await linkedResponseAttempts(manager, operation, incoming.objectId)).length === 1) {
      await confirmDiscrepancyEvidence(manager, operation, incoming.objectId);
    }
    await repo.update(stored.id, { error_message: WEBHOOK_CONTENT_CONFLICT });
  }
}
