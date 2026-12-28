import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { InboxEntity } from '../inbox/inbox.entity';
import { InboxService } from '../inbox/inbox.service';
import { OutboxEntity } from './outbox.entity';
import { OutboxService } from './outbox.service';

// Claims scan the whole pending queue. Give the suite its own migrated DB,
// even when Jest runs other integration specs concurrently on DB_DATABASE.
const database = process.env.OUTBOX_TEST_DATABASE;
const integration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;

integration('Outbox leases on PostgreSQL', () => {
  let db: DataSource;
  let events: Repository<OutboxEntity>;
  let service: OutboxService;
  const fixtures: string[] = [];

  beforeAll(async () => {
    const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD } = process.env;
    if (!database || !/^gym_test_outbox_[a-z0-9_]+$/.test(database) ||
        DB_HOST !== '127.0.0.1' || !DB_PORT || !DB_USERNAME || !DB_PASSWORD) {
      throw new Error('Outbox tests require an explicit local gym_test_outbox_* database');
    }
    db = new DataSource({
      type: 'postgres', host: DB_HOST, port: Number(DB_PORT), username: DB_USERNAME,
      password: DB_PASSWORD, database, entities: [OutboxEntity, InboxEntity],
      synchronize: false, extra: { options: '-c statement_timeout=3000' },
    });
    await db.initialize();
    events = db.getRepository(OutboxEntity);
    service = new OutboxService(events);
    expect(await events.countBy({ processed: false })).toBe(0);
  });

  async function seed() {
    const row = await service.saveEventEnvelope('LeaseTest', 'v1', randomUUID(), {});
    fixtures.push(row.id);
    return row;
  }

  afterEach(async () => {
    if (fixtures.length) await events.delete(fixtures.splice(0));
  });

  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('skips a held row lock and splits pending rows across concurrent claimants', async () => {
    const held = await seed();
    const next = await seed();
    const last = await seed();
    const locker = db.createQueryRunner();
    await locker.connect();
    await locker.startTransaction();
    try {
      await locker.manager.findOneOrFail(OutboxEntity, {
        where: { id: held.id }, lock: { mode: 'pessimistic_write' },
      });
      const results = await Promise.all([
        service.claimNextBatch(1, 30_000, 'a'), service.claimNextBatch(1, 30_000, 'b'),
      ]);
      expect(results.map(batch => batch.length)).toEqual([1, 1]);
      expect(results.flat().map(row => row.id).sort()).toEqual([next.id, last.id].sort());
      for (const row of results.flat()) {
        expect(await events.findOneByOrFail({ id: row.id })).toMatchObject({
          lockedBy: row.lockedBy, lockedAt: row.lockedAt, processed: false,
        });
      }
    } finally {
      await locker.rollbackTransaction();
      await locker.release();
    }
    const [available] = await service.claimNextBatch(10, 30_000, 'c');
    expect(available.id).toBe(held.id);
  });

  it('rejects expired, foreign, and older same-worker grants before mutating state', async () => {
    const row = await seed();
    const [first] = await service.claimNextBatch(1, 30_000, 'a');
    const expired = new Date(0);
    await events.update(row.id, { lockedAt: expired });
    const elapsed = { ...first, lockedAt: expired };
    expect(await service.hasActiveLease(elapsed)).toBe(false);
    expect(await service.markAsProcessed(elapsed)).toBe(false);
    expect(await service.markAsFailed(elapsed, 1)).toBe(false);

    const [current] = await service.claimNextBatch(1, 60_000, 'a');
    expect(current.lockedBy).not.toBe(first.lockedBy);
    // Matching timestamps cannot turn an old generation into the current lease.
    await events.update(row.id, { lockedAt: first.lockedAt });
    for (const stale of [first, { ...current, lockedBy: 'b' }]) {
      expect(await service.hasActiveLease(stale)).toBe(false);
      expect(await service.markAsFailed(stale, 1)).toBe(false);
      expect(await service.markAsProcessed(stale)).toBe(false);
    }
    expect(await events.findOneByOrFail({ id: row.id })).toMatchObject({
      processed: false, attempts: 0, deadLettered: false, lockedBy: current.lockedBy, lockedAt: first.lockedAt,
    });
    expect(await service.markAsProcessed(current)).toBe(true);
    expect(await service.markAsFailed(current)).toBe(false);
    expect(await events.findOneByOrFail({ id: row.id })).toMatchObject({
      processed: true, attempts: 0, lockedAt: null, lockedBy: null,
    });
  });

  it('increments once per lease and atomically dead-letters the last failure', async () => {
    const row = await seed();
    const [first] = await service.claimNextBatch(1, 30_000, 'a', 2);
    expect((await Promise.all([service.markAsFailed(first, 2), service.markAsFailed(first, 2)])).sort())
      .toEqual([false, true]);
    expect(await events.findOneByOrFail({ id: row.id })).toMatchObject({
      processed: false, attempts: 1, deadLettered: false, lockedAt: null, lockedBy: null,
    });
    expect(await service.claimNextBatch(1, 30_000, 'b', 1)).toEqual([]);
    const [second] = await service.claimNextBatch(1, 30_000, 'a', 2);
    expect(second.lockedBy).not.toBe(first.lockedBy);
    expect(await service.markAsProcessed(first)).toBe(false);
    expect(await service.markAsFailed(second, 2)).toBe(true);
    expect(await events.findOneByOrFail({ id: row.id })).toMatchObject({
      processed: true, attempts: 2, deadLettered: true, lockedAt: null, lockedBy: null,
    });
    expect(await service.claimNextBatch(1, 30_000, 'a', 10)).toEqual([]);
  });

  it('rolls back transactional envelope writes and permits one inbox acknowledgement', async () => {
    const correlationId = randomUUID();
    await expect(db.transaction(async manager => {
      await service.saveEventEnvelope('LeaseTest', 'v1', randomUUID(), {}, correlationId, undefined, manager);
      throw new Error('test rollback');
    })).rejects.toThrow('test rollback');
    expect(await events.countBy({ correlationId })).toBe(0);

    const inboxRepository = db.getRepository(InboxEntity);
    const inbox = new InboxService(inboxRepository);
    const message = await inbox.saveEvent(correlationId, 'LeaseTest', '{}');
    try {
      expect((await Promise.all([inbox.markAsHandled(correlationId), inbox.markAsHandled(correlationId)])).sort())
        .toEqual([false, true]);
      expect(await inbox.findProcessedEvent(correlationId)).toMatchObject({ id: message.id, handled: true });
    } finally {
      await inboxRepository.delete(message.id);
    }
  });
});
