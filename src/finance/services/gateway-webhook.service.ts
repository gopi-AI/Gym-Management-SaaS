import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { isDeepStrictEqual } from 'node:util';
import Stripe from 'stripe';
import { Repository } from 'typeorm';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { isUniqueViolation } from '../../shared/utils/unique-violation';

@Injectable()
export class GatewayWebhookService {
  private readonly logger = new Logger(GatewayWebhookService.name);
  // Stripe is constructed lazily, and only when a key is configured: an empty
  // key makes the SDK throw during DI, which would take down the whole app for
  // a missing *optional* credential. Same rule as `StripePaymentGatewayAdapter`.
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
    const where = { provider_event_id: event.id };
    const existing = await this.repository.findOne({ where });
    if (existing) {
      this.checkCommittedPayload(existing, payload);
      return { received: true };
    }
    try {
      await this.repository.save(this.repository.create({
        provider: 'stripe', provider_event_id: event.id, event_type: event.type,
        payload, status: 'received',
      }));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // The repository's standalone save has rolled back before it rejects.
      // Use a fresh read to see the row committed by the winning receipt.
      const winner = await this.repository.findOne({ where });
      if (winner) this.checkCommittedPayload(winner, payload);
    }
    return { received: true };
  }

  private checkCommittedPayload(stored: WebhookEvent, incoming: Record<string, unknown>): void {
    // Both sides are JSON content. JSONB does not preserve object member order
    // or the formatting used on the wire for signature verification.
    if (stored.payload && !isDeepStrictEqual(stored.payload, incoming)) {
      this.logger.error({ code: 'webhook_content_conflict', webhookEventId: stored.id });
    }
  }
}
