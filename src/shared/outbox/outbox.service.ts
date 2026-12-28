import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Raw, Repository } from 'typeorm';
import { OutboxEntity } from './outbox.entity';

/**
 * Structural mirror of the `EventEnvelope` contract defined in
 * `packages/contracts/src/events/event-envelope.ts`.
 *
 * The backend is intentionally decoupled from the contracts package at build
 * time (rootDir = ./src, packages are excluded from the main tsconfig), so the
 * envelope shape is declared here and MUST stay in lockstep with the contract.
 */
export interface OutboxEventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  eventType: string;
  eventVersion: string;
  organizationId: string;
  occurredAt: string;
  correlationId: string;
  causationId?: string;
  payload: TPayload;
}

type OutboxLease = { id: string; lockedBy: string };
type ClaimedEvent = OutboxEntity & OutboxLease;

@Injectable()
export class OutboxService {
  constructor(
    @InjectRepository(OutboxEntity)
    private readonly outboxRepository: Repository<OutboxEntity>,
  ) {}

  async findUnprocessedEvents(): Promise<OutboxEntity[]> {
    return this.outboxRepository.find({
      where: { processed: false },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * Atomically claim a batch of unprocessed events for a worker.
   * Only events that are not already locked (or whose lock has expired)
   * are claimed, preventing duplicate processing across workers.
   * Events that have exceeded the max-attempts ceiling (dead-lettered) are
   * excluded so they never retry forever.
   */
  async claimNextBatch(
    limit: number,
    lockDurationMs: number,
    workerId: string,
    maxAttempts = 10,
  ): Promise<ClaimedEvent[]> {
    if (!Number.isSafeInteger(limit) || limit <= 0 ||
        !Number.isSafeInteger(lockDurationMs) || lockDurationMs <= 0 ||
        !Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) {
      throw new RangeError('Outbox batch size, lease duration and max attempts must be positive integers');
    }

    const claimToken = `${workerId.slice(0, 63)}:${randomUUID()}`;
    return this.outboxRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(OutboxEntity);
      const rows = await repository.createQueryBuilder('outbox')
        .where('outbox.processed = false')
        .andWhere('outbox.deadLettered = false')
        .andWhere('outbox.attempts < :maxAttempts', { maxAttempts })
        .andWhere("(outbox.lockedAt IS NULL OR outbox.lockedAt <= (clock_timestamp() AT TIME ZONE 'UTC'))")
        .orderBy('outbox.createdAt', 'ASC')
        .addOrderBy('outbox.id', 'ASC')
        .limit(limit)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();
      if (rows.length === 0) return [];

      // The UUID distinguishes repeated claims by the same worker, even when
      // a failure and immediate reclaim occur within the same millisecond.
      const result = await repository.createQueryBuilder()
        .update()
        .set({
          lockedBy: claimToken,
          lockedAt: () => "date_trunc('milliseconds', (statement_timestamp() AT TIME ZONE 'UTC')) + :duration * interval '1 millisecond'",
        })
        .setParameter('duration', lockDurationMs)
        .where({ id: In(rows.map(row => row.id)) })
        .returning(['id', 'lockedAt'])
        .execute();
      const expiries = new Map<string, Date>(result.raw.map((row: { id: string; lockedAt: Date }) => [row.id, row.lockedAt]));
      return rows.map(row => Object.assign(row, { lockedAt: expiries.get(row.id)!, lockedBy: claimToken }));
    });
  }

  private activeLease({ id, lockedBy }: OutboxLease) {
    return {
      id, lockedBy, processed: false, deadLettered: false,
      lockedAt: Raw(column => `${column} > (clock_timestamp() AT TIME ZONE 'UTC')`),
    };
  }

  hasActiveLease(lease: OutboxLease): Promise<boolean> {
    return this.outboxRepository.existsBy(this.activeLease(lease));
  }

  async markAsProcessed(lease: OutboxLease): Promise<boolean> {
    const result = await this.outboxRepository.update(this.activeLease(lease), {
      processed: true, lockedAt: null, lockedBy: null,
    });
    return result.affected === 1;
  }

  async markAsFailed(lease: OutboxLease, maxAttempts = 10): Promise<boolean> {
    const terminal = () => 'attempts + 1 >= :maxAttempts';
    const result = await this.outboxRepository.createQueryBuilder()
      .update()
      .set({
        attempts: () => 'attempts + 1',
        processed: terminal,
        deadLettered: terminal,
        lockedAt: null,
        lockedBy: null,
      })
      .setParameter('maxAttempts', maxAttempts)
      .where(this.activeLease(lease))
      .execute();
    return result.affected === 1;
  }

  /**
   * Persist a legacy inner-payload event.
   *
   * `manager` MUST be supplied by every caller that already holds an open
   * transaction (e.g. membership/member writes): the event row then travels on
   * the SAME transaction/connection as the domain write, so it commits and
   * rolls back with it. Writing through the ambient repository instead commits
   * the event independently, leaving an orphan event when the domain
   * transaction rolls back (proven by the atomicity verification harness).
   */
  async saveEvent(
    eventType: string,
    payload: string,
    correlationId: string,
    manager?: EntityManager,
  ): Promise<OutboxEntity> {
    const repository = manager ? manager.getRepository(OutboxEntity) : this.outboxRepository;
    const event = repository.create({
      eventType,
      payload,
      correlationId,
      processed: false,
    });
    return repository.save(event);
  }

  /**
   * Persist a full `EventEnvelope` (see `packages/contracts/src/events/event-envelope.ts`).
   *
   * The complete, serialized envelope — including the contract-required
   * `eventId`, `eventVersion`, `organizationId` and `occurredAt` — is stored in
   * the `payload` column so the persisted representation satisfies the current
   * `EventEnvelope` contract. `eventType` and `correlationId` columns are kept
   * in sync (denormalized) so existing poller/claim queries continue to work.
   *
   * `organizationId` MUST be derived from the authorized organization context by
   * the caller; it is never accepted from client input by this method. The same
   * value is persisted in the nullable `organization_id` column for new envelope
   * writes and must equal the serialized envelope's identity.
   *
   * `manager` MUST be supplied by callers inside an open transaction so the
   * envelope is written on the same transaction/connection as the domain write
   * (see `saveEvent`).
   */
  async saveEventEnvelope<TPayload extends Record<string, unknown>>(
    eventType: string,
    eventVersion: string,
    organizationId: string,
    payload: TPayload,
    correlationId?: string,
    causationId?: string,
    manager?: EntityManager,
  ): Promise<OutboxEntity> {
    const envelope: OutboxEventEnvelope<TPayload> = {
      eventId: crypto.randomUUID(),
      eventType,
      eventVersion,
      organizationId,
      occurredAt: new Date().toISOString(),
      correlationId: correlationId || crypto.randomUUID(),
      payload,
    };
    if (causationId) {
      envelope.causationId = causationId;
    }
    const repository = manager ? manager.getRepository(OutboxEntity) : this.outboxRepository;
    const event = repository.create({
      eventType,
      payload: JSON.stringify(envelope),
      correlationId: envelope.correlationId,
      organizationId: envelope.organizationId,
      processed: false,
    });
    return repository.save(event);
  }
}