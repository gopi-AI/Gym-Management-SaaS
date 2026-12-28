import { BadRequestException, Logger } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { GatewayWebhookService } from './gateway-webhook.service';
import { WebhookEventProcessor } from './webhook-event.processor';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { Payment } from '../entities/payment.entity';

describe('authenticated webhook receipt integrity (K-17)', () => {
  const original = {
    id: 'evt_duplicate',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_original', amount: 1500 } },
  };
  const committed = {
    id: 'winner',
    provider_event_id: original.id,
    organization_id: 'original-org',
    payload: original,
    status: 'processed',
  };

  function setup(concurrent: boolean) {
    const collision = new QueryFailedError('insert webhook', [], Object.assign(new Error('unique index'), {
      code: '23505', constraint: 'UQ_finance_webhook_events_provider_event',
    }));
    const repository = {
      findOne: jest.fn().mockResolvedValue(committed),
      create: jest.fn((row) => row),
      save: jest.fn().mockRejectedValue(collision),
    };
    if (concurrent) repository.findOne.mockResolvedValueOnce(null);
    const config = { get: jest.fn().mockReturnValue('test-local') };
    Object.assign(repository, { manager: {
      transaction: async (_level: string, work: (manager: object) => Promise<unknown>) =>
        work({ getRepository: () => repository }),
    } });
    const service = new GatewayWebhookService(config as unknown as ConfigService, repository as unknown as Repository<WebhookEvent>);
    const verify = jest.fn((bytes: Buffer) => JSON.parse(bytes.toString('utf8')));
    Object.assign(service, { stripe: { webhooks: { constructEvent: verify } } });
    const alarm = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    return { service, repository, verify, alarm };
  }

  afterEach(() => jest.restoreAllMocks());

  describe.each([
    { title: 'sequential receipt', concurrent: false },
    { title: 'uniqueness conflict', concurrent: true },
  ])('$title', ({ concurrent }) => {
    it.each([true, false])('preserves the winner and acknowledges with conflict=%s', async (conflict) => {
      const { service, repository, verify, alarm } = setup(concurrent);
      const before = JSON.stringify(committed);
      const raw = Buffer.from(JSON.stringify({
        data: { object: { amount: conflict ? 1600 : 1500, id: 'pi_original' } },
        type: original.type,
        id: original.id,
      }));
      await expect(service.receive(raw, 'signature')).resolves.toEqual({ received: true });
      expect(verify).toHaveBeenCalledWith(raw, 'signature', 'test-local');
      expect(repository.findOne).toHaveBeenCalledWith({ where: { provider_event_id: original.id } });
      expect(repository.findOne).toHaveBeenCalledTimes(concurrent ? 2 : 1);
      expect(repository.save).toHaveBeenCalledTimes(concurrent ? 1 : 0);
      if (concurrent) {
        expect(repository.findOne.mock.invocationCallOrder[1]).toBeGreaterThan(repository.save.mock.invocationCallOrder[0]);
        await expect(repository.save.mock.results[0].value).rejects.toBeInstanceOf(QueryFailedError);
      }
      expect(JSON.stringify(committed)).toBe(before);
      if (conflict) {
        expect(alarm).toHaveBeenCalledTimes(1);
        expect(alarm).toHaveBeenCalledWith({ code: 'webhook_content_conflict', webhookEventId: committed.id });
      } else {
        expect(alarm).not.toHaveBeenCalled();
      }
    });
  });

  it('rejects an invalid signature before consulting the original event', async () => {
    const { service, repository, verify, alarm } = setup(false);
    verify.mockImplementation(() => { throw new Error('verification refused'); });
    await expect(service.receive(Buffer.from(JSON.stringify(original)), 'invalid')).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.findOne).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
    expect(alarm).not.toHaveBeenCalled();
  });
});

describe('WebhookEventProcessor', () => {
  const eventId = 'event-row-1';
  // Real UUIDs: DEF-06 rejects a reference the `uuid` column could not address,
  // so a `payment-1` placeholder is no longer a usable fixture id.
  const paymentId = '11111111-1111-4111-8111-111111111111';
  const claimVersion = '1';
  const ORG = 'org-1';
  let event: WebhookEvent;
  let manager: Record<string, any>;
  let dataSource: Record<string, jest.Mock>;
  let paymentOutbox: jest.Mock;
  let payments: { applyGatewayOutcome: jest.Mock; applyWebhookOutcome: jest.Mock };
  let eventRepo: Record<string, jest.Mock>;
  let paymentRepo: Record<string, jest.Mock>;
  let leaseLive: boolean;

  beforeEach(() => {
    leaseLive = true;
    event = {
      id: eventId,
      provider: 'stripe',
      provider_event_id: 'evt_duplicate',
      event_type: 'payment_intent.succeeded',
      status: 'processing',
      claim_version: claimVersion,
      locked_at: new Date(),
      attempts: 1,
      payload: {
        id: 'evt_duplicate',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_1', status: 'succeeded', metadata: { paymentId } } },
      },
    } as unknown as WebhookEvent;
    paymentOutbox = jest.fn();
    const applyGatewayOutcome = jest.fn().mockImplementation(async () => paymentOutbox());
    payments = {
      applyGatewayOutcome,
      applyWebhookOutcome: jest.fn(async (unit, row, outcome) => {
        await applyGatewayOutcome(unit, row.id, outcome);
        return 'matched';
      }),
    };
    eventRepo = {
      findOne: jest.fn().mockResolvedValue(event),
      findOneBy: jest.fn().mockResolvedValue(event),
      save: jest.fn().mockImplementation(async (value: WebhookEvent) => {
        event = value;
        return value;
      }),
      update: jest.fn().mockImplementation(
        async (criteria: Record<string, unknown>, patch: Record<string, unknown>) => {
          if (criteria.id !== event.id || criteria.status !== event.status ||
              criteria.claim_version !== (event as any).claim_version) {
            return { affected: 0 };
          }
          Object.assign(event, patch);
          return { affected: 1 };
        },
      ),
    };
    // Entity-aware, because DEF-04 makes the processor read the PAYMENT row to
    // attribute the event. A blanket `mockReturnValue(eventRepo)` would hand it
    // the webhook row instead and the attribution assertion below would pass
    // against the wrong object.
    paymentRepo = {
      findOneBy: jest.fn().mockResolvedValue({ id: paymentId, organization_id: ORG }),
      existsBy: jest.fn().mockResolvedValue(true),
    };
    manager = {
      queryRunner: { isTransactionActive: true },
      query: jest.fn().mockImplementation(async (sql: string) =>
        /AS live/.test(sql) ? [{ live: leaseLive }] : []),
      getRepository: jest.fn((entity: unknown) => (entity === Payment ? paymentRepo : eventRepo)),
    };
    dataSource = {
      getRepository: manager.getRepository,
      transaction: jest.fn().mockImplementation(async (_level: string, callback: Function) => callback(manager)),
    };
  });

  it('processes duplicate delivery once and emits one payment outbox event', async () => {
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);
    eventRepo.findOne.mockResolvedValue(event);
    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).toHaveBeenCalledTimes(1);
    expect(paymentOutbox).toHaveBeenCalledTimes(1);
    expect(eventRepo.update).toHaveBeenCalledTimes(1);
    expect(eventRepo.update).toHaveBeenCalledWith(
      { id: eventId, status: 'processing', claim_version: claimVersion },
      expect.objectContaining({
        status: 'processed',
        locked_at: null,
        processed_at: expect.any(Date),
        organization_id: ORG,
      }),
    );
    expect(event.status).toBe('processed');
  });

  it('routes payment confirmation through the shared transition that settles the invoice', async () => {
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).toHaveBeenCalledWith(
      manager,
      paymentId,
      expect.objectContaining({ succeeded: true, transactionId: 'pi_1' }),
    );
    expect(paymentOutbox).toHaveBeenCalledTimes(1);
  });

  it('records a charge.refunded event as processed with no state change (DEF-14)', async () => {
    // The shape Stripe actually sends: `data.object` is a Charge, and its metadata
    // is the `{ paymentId }` the adapter set when the PaymentIntent was created —
    // never the Refund's `{ refundId }`. Re-adding `charge.refunded` to the
    // allowlist would therefore route this event down the PAYMENT path and settle
    // the payment the Charge names; this test asserts that does not happen.
    event.event_type = 'charge.refunded';
    (event.payload as any).type = 'charge.refunded';
    (event.payload.data as any).object.metadata = { paymentId };
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).not.toHaveBeenCalled();
    expect(paymentOutbox).not.toHaveBeenCalled();
    expect(paymentRepo.findOneBy).not.toHaveBeenCalled();
    expect(event.status).toBe('processed');
    expect(event.organization_id).toBeUndefined();
  });

  it('attributes the event to the organization of the payment it names (DEF-04)', async () => {
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);

    expect(paymentRepo.findOneBy).toHaveBeenCalled();
    expect(event.organization_id).toBe(ORG);
  });

  it('applies an event whose metadata organization matches the payment row (DEF-13)', async () => {
    (event.payload.data as any).object.metadata = { paymentId, organizationId: ORG };
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).toHaveBeenCalledTimes(1);
    expect(event.status).toBe('processed');
    expect(event.organization_id).toBe(ORG);
    expect(warn).not.toHaveBeenCalled();
  });

  it('applies an event whose metadata organization is absent, with a warning (DEF-13)', async () => {
    // Payments created before DEF-13 carry no `organizationId`; absent metadata is
    // tolerated permanently, so they keep applying against the payment row alone.
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).toHaveBeenCalledTimes(1);
    expect(event.status).toBe('processed');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('parks an event whose metadata organization differs from the payment row (DEF-13)', async () => {
    (event.payload.data as any).object.metadata = { paymentId, organizationId: 'a-different-org' };
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const error = jest.spyOn((processor as any).logger, 'error').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).not.toHaveBeenCalled();
    expect(paymentOutbox).not.toHaveBeenCalled();
    expect(event.status).toBe('dead_lettered');
    expect(event.error_message).toContain('a-different-org');
    expect(event.error_message).toContain(ORG);
    expect(event.organization_id).toBeUndefined();
    expect(event.locked_at).toBeNull();
    expect(error).toHaveBeenCalledTimes(1);
    expect(eventRepo.update).toHaveBeenCalledWith(
      { id: eventId, status: 'processing', claim_version: claimVersion },
      expect.objectContaining({
        status: 'dead_lettered',
        locked_at: null,
        error_message: expect.stringContaining('a-different-org'),
      }),
    );
  });

  it('applies nothing for an event type outside the allowlist (DEF-06)', async () => {
    event.event_type = 'customer.created';
    (event.payload as any).type = 'customer.created';
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).not.toHaveBeenCalled();
    expect(event.status).toBe('processed');
    expect(event.organization_id).toBeUndefined();
  });

  it('treats a reference that is not a UUID as unreferenced (DEF-06)', async () => {
    (event.payload.data as any).object.metadata = { paymentId: 'not-a-uuid' };
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyGatewayOutcome).not.toHaveBeenCalled();
    expect(paymentRepo.findOneBy).not.toHaveBeenCalled();
    expect(event.status).toBe('processed');
  });

  it('refuses a stale claim version without business or state mutation (DEF-18)', async () => {
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, '0');

    expect(payments.applyWebhookOutcome).not.toHaveBeenCalled();
    expect(payments.applyGatewayOutcome).not.toHaveBeenCalled();
    expect(paymentOutbox).not.toHaveBeenCalled();
    expect(eventRepo.update).not.toHaveBeenCalled();
    expect(event.status).toBe('processing');
    expect((event as any).claim_version).toBe(claimVersion);
    expect(warn).toHaveBeenCalledWith({
      code: 'webhook_claim_stale',
      reason: 'claim_version',
      webhookEventId: eventId,
      claimedClaimVersion: '0',
      observedStatus: 'processing',
      observedClaimVersion: claimVersion,
    });
  });

  it('refuses a row that is not in processing status (DEF-18)', async () => {
    event.status = 'failed';
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyWebhookOutcome).not.toHaveBeenCalled();
    expect(eventRepo.update).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale',
      reason: 'status',
      webhookEventId: eventId,
      claimedClaimVersion: claimVersion,
      observedStatus: 'failed',
      observedClaimVersion: claimVersion,
    }));
  });

  it('refuses an expired claim before any business effect (DEF-18)', async () => {
    leaseLive = false;
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await (processor as any).processOne(eventId, claimVersion);

    expect(payments.applyWebhookOutcome).not.toHaveBeenCalled();
    expect(eventRepo.update).not.toHaveBeenCalled();
    expect(event.status).toBe('processing');
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale',
      reason: 'lease_expired',
      webhookEventId: eventId,
      claimedClaimVersion: claimVersion,
    }));
  });

  it('rejects a failed terminal ownership assertion so the transaction rolls back (DEF-18)', async () => {
    eventRepo.update.mockResolvedValueOnce({ affected: 0 });
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await expect((processor as any).processOne(eventId, claimVersion))
      .rejects.toThrow('Webhook claim ownership lost before terminal acknowledgement');

    expect(payments.applyWebhookOutcome).toHaveBeenCalledTimes(1);
    expect(eventRepo.update).toHaveBeenCalledWith(
      { id: eventId, status: 'processing', claim_version: claimVersion },
      expect.objectContaining({ status: 'processed', locked_at: null }),
    );
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale',
      reason: 'terminal_fence',
    }));
  });

  it('fences org-mismatch parking against a lost ownership assertion (DEF-18)', async () => {
    (event.payload.data as any).object.metadata = { paymentId, organizationId: 'a-different-org' };
    eventRepo.update.mockResolvedValueOnce({ affected: 0 });
    const processor = new WebhookEventProcessor(dataSource as any, payments as any);
    jest.spyOn((processor as any).logger, 'error').mockImplementation(() => undefined);
    const warn = jest.spyOn((processor as any).logger, 'warn').mockImplementation(() => undefined);

    await expect((processor as any).processOne(eventId, claimVersion))
      .rejects.toThrow('Webhook claim ownership lost before parking');

    expect(payments.applyWebhookOutcome).not.toHaveBeenCalled();
    expect(eventRepo.update).toHaveBeenCalledWith(
      { id: eventId, status: 'processing', claim_version: claimVersion },
      expect.objectContaining({ status: 'dead_lettered', locked_at: null }),
    );
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({
      code: 'webhook_claim_stale',
      reason: 'park_fence',
    }));
  });
});
