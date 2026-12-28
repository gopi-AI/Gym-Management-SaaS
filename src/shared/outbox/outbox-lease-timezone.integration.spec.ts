import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { OutboxEntity } from './outbox.entity';
import { OutboxService } from './outbox.service';

const database = process.env.OUTBOX_TEST_DATABASE;
const integration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;

type Session = { name: string; db: DataSource; service: OutboxService };

integration('Outbox lease timezone invariance on PostgreSQL', () => {
  let sessions: Session[];
  let utcDb: DataSource;
  let utcService: OutboxService;
  let events: Repository<OutboxEntity>;
  const fixtures: string[] = [];

  beforeAll(async () => {
    const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD } = process.env;
    if (!database || !/^gym_test_outbox_[a-z0-9_]+$/.test(database) ||
        DB_HOST !== '127.0.0.1' || !DB_PORT || !DB_USERNAME || !DB_PASSWORD) {
      throw new Error('Outbox timezone tests require an explicit local gym_test_outbox_* database');
    }
    const make = async (name: string): Promise<Session> => {
      const db = new DataSource({
        type: 'postgres', host: DB_HOST, port: Number(DB_PORT), username: DB_USERNAME,
        password: DB_PASSWORD, database, entities: [OutboxEntity], synchronize: false,
        extra: { options: `-c statement_timeout=5000 -c TimeZone=${name}` },
      });
      await db.initialize();
      const [current]: { time_zone: string }[] =
        await db.query(`SELECT current_setting('TimeZone') AS time_zone`);
      expect(current.time_zone).toBe(name);
      return { name, db, service: new OutboxService(db.getRepository(OutboxEntity)) };
    };
    sessions = [
      await make('UTC'),
      await make('America/New_York'),
      await make('Asia/Tokyo'),
    ];
    utcDb = sessions[0].db;
    utcService = sessions[0].service;
    events = utcDb.getRepository(OutboxEntity);
    expect(await events.countBy({ processed: false })).toBe(0);
  });

  afterEach(async () => {
    if (fixtures.length) await events.delete(fixtures.splice(0));
  });

  afterAll(async () => {
    for (const session of sessions ?? []) {
      if (session.db.isInitialized) await session.db.destroy();
    }
  });

  async function insertLease(offsetSeconds: number, attempts = 0): Promise<{ id: string; token: string }> {
    const token = `tz-lease-${randomUUID()}`;
    const rows: { id: string }[] = await utcDb.query(
      `INSERT INTO "shared"."outbox"
         ("eventType", payload, "correlationId", "attempts", "lockedAt", "lockedBy")
       VALUES ($1, $2, $3, $4,
               (clock_timestamp() AT TIME ZONE 'UTC') + ($5::int * interval '1 second'),
               $6)
       RETURNING id`,
      ['LeaseTimezoneTest', '{}', randomUUID(), attempts, offsetSeconds, token],
    );
    fixtures.push(rows[0].id);
    return { id: rows[0].id, token };
  }

  async function rawLease(id: string): Promise<Record<string, unknown>> {
    const [row] = await utcDb.query(
      `SELECT processed, attempts, "deadLettered", "lockedBy",
              "lockedAt" IS NOT NULL AS locked_present,
              "lockedAt" > (clock_timestamp() AT TIME ZONE 'UTC') AS active_utc,
              "lockedAt" <= (clock_timestamp() AT TIME ZONE 'UTC') + interval '31 seconds' AS within_duration
         FROM "shared"."outbox"
        WHERE id = $1`,
      [id],
    );
    return row;
  }

  it('treats an expired UTC lease as expired in every session timezone and rejects fencing writes', async () => {
    const { id, token } = await insertLease(-60);
    const lease = { id, lockedBy: token };

    for (const session of sessions) {
      expect(await session.service.hasActiveLease(lease)).toBe(false);
      expect(await session.service.markAsFailed(lease, 10)).toBe(false);
      expect(await session.service.markAsProcessed(lease)).toBe(false);
    }
    expect(await rawLease(id)).toMatchObject({
      processed: false, attempts: 0, deadLettered: false,
      lockedBy: token, locked_present: true,
    });
  });

  it('treats a valid UTC lease as active in every session timezone and finalizes it from a non-UTC session', async () => {
    const { id, token } = await insertLease(60);
    const lease = { id, lockedBy: token };

    for (const session of sessions) {
      expect(await session.service.hasActiveLease(lease)).toBe(true);
    }
    const tokyo = sessions.find(session => session.name === 'Asia/Tokyo')!;
    expect(await tokyo.service.markAsProcessed(lease)).toBe(true);
    expect(await rawLease(id)).toMatchObject({
      processed: true, attempts: 0, deadLettered: false,
      lockedBy: null, locked_present: false,
    });
  });

  it('records a failed attempt through a non-UTC session while the UTC lease is active', async () => {
    const { id, token } = await insertLease(60);
    const lease = { id, lockedBy: token };
    const newYork = sessions.find(session => session.name === 'America/New_York')!;

    expect(await newYork.service.markAsFailed(lease, 5)).toBe(true);
    expect(await rawLease(id)).toMatchObject({
      processed: false, attempts: 1, deadLettered: false,
      lockedBy: null, locked_present: false,
    });
  });

  for (const name of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
    it(`writes a UTC-consistent lease from a ${name} session`, async () => {
      const session = sessions.find(candidate => candidate.name === name)!;
      const created = await utcService.saveEventEnvelope(
        'LeaseTimezoneClaim', 'v1', randomUUID(), {}, randomUUID(),
      );
      fixtures.push(created.id);
      const [claimed] = await session.service.claimNextBatch(1, 30_000, `tz-claim-${name}`);

      expect(claimed.id).toBe(created.id);
      for (const observer of sessions) {
        expect(await observer.service.hasActiveLease(claimed)).toBe(true);
      }
      expect(await rawLease(created.id)).toMatchObject({
        active_utc: true, within_duration: true,
      });
    });
  }

  // 300 s is far from the lease boundary during execution while remaining
  // smaller than the New York (UTC-5) and Tokyo (UTC+9) offset shifts, so the
  // pre-fix session-local comparison flips these fixtures.
  const claimMarginSeconds = 300;

  for (const name of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
    it(`does not let a ${name} session claim an active UTC lease`, async () => {
      const session = sessions.find(candidate => candidate.name === name)!;
      const { id, token } = await insertLease(claimMarginSeconds, 2);

      const claimed = await session.service.claimNextBatch(1, 30_000, `tz-active-claim-${name}`);

      expect(claimed).toEqual([]);
      expect(await rawLease(id)).toMatchObject({
        processed: false, attempts: 2, deadLettered: false,
        lockedBy: token, locked_present: true, active_utc: true,
      });
    });

    it(`lets a ${name} session reclaim an expired UTC lease`, async () => {
      const session = sessions.find(candidate => candidate.name === name)!;
      const { id, token } = await insertLease(-claimMarginSeconds, 2);
      const worker = `tz-expired-claim-${name}`;

      const claimed = await session.service.claimNextBatch(1, 30_000, worker);

      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(id);
      expect(claimed[0].attempts).toBe(2);
      expect(claimed[0].lockedBy).not.toBe(token);
      expect(claimed[0].lockedBy.startsWith(`${worker}:`)).toBe(true);
      expect(await rawLease(id)).toMatchObject({
        processed: false, attempts: 2, deadLettered: false,
        lockedBy: claimed[0].lockedBy, locked_present: true,
        active_utc: true, within_duration: true,
      });
    });

    it(`does not let a ${name} session claim an expired UTC lease at the attempt ceiling`, async () => {
      const session = sessions.find(candidate => candidate.name === name)!;
      const { id, token } = await insertLease(-claimMarginSeconds, 10);

      const claimed = await session.service.claimNextBatch(1, 30_000, `tz-exhausted-claim-${name}`, 10);

      expect(claimed).toEqual([]);
      expect(await rawLease(id)).toMatchObject({
        processed: false, attempts: 10, deadLettered: false,
        lockedBy: token, locked_present: true,
      });
    });
  }

  it('keeps 30-second lease arithmetic across the New York fall-back transition', async () => {
    const newYork = sessions.find(session => session.name === 'America/New_York')!;
    const [row] = await newYork.db.query(`
      SELECT current_setting('TimeZone') AS time_zone,
             (date_trunc('milliseconds', timestamptz '2026-11-01 05:59:50+00'::timestamp)
              + interval '30 seconds')::text AS old_naive,
             EXTRACT(EPOCH FROM (
               (date_trunc('milliseconds', timestamptz '2026-11-01 05:59:50+00'::timestamp)
                + interval '30 seconds')::timestamptz
               - timestamptz '2026-11-01 05:59:50+00'
             ))::int AS old_elapsed_seconds,
             (date_trunc('milliseconds', timestamptz '2026-11-01 05:59:50+00' AT TIME ZONE 'UTC')
              + interval '30 seconds')::text AS utc_naive,
             EXTRACT(EPOCH FROM (
               (date_trunc('milliseconds', timestamptz '2026-11-01 05:59:50+00' AT TIME ZONE 'UTC')
                + interval '30 seconds') AT TIME ZONE 'UTC'
               - timestamptz '2026-11-01 05:59:50+00'
             ))::int AS utc_elapsed_seconds
    `);

    expect(row).toEqual({
      time_zone: 'America/New_York',
      old_naive: '2026-11-01 02:00:20',
      old_elapsed_seconds: 3630,
      utc_naive: '2026-11-01 06:00:20',
      utc_elapsed_seconds: 30,
    });
  });

  it('keeps 30-second lease arithmetic across the New York spring-forward transition', async () => {
    const newYork = sessions.find(session => session.name === 'America/New_York')!;
    const [row] = await newYork.db.query(`
      SELECT current_setting('TimeZone') AS time_zone,
             (date_trunc('milliseconds', timestamptz '2026-03-08 06:59:50+00'::timestamp)
              + interval '30 seconds')::text AS old_naive,
             EXTRACT(EPOCH FROM (
               (date_trunc('milliseconds', timestamptz '2026-03-08 06:59:50+00'::timestamp)
                + interval '30 seconds')::timestamptz
               - timestamptz '2026-03-08 06:59:50+00'
             ))::int AS old_elapsed_seconds,
             (date_trunc('milliseconds', timestamptz '2026-03-08 06:59:50+00' AT TIME ZONE 'UTC')
              + interval '30 seconds')::text AS utc_naive,
             EXTRACT(EPOCH FROM (
               (date_trunc('milliseconds', timestamptz '2026-03-08 06:59:50+00' AT TIME ZONE 'UTC')
                + interval '30 seconds') AT TIME ZONE 'UTC'
               - timestamptz '2026-03-08 06:59:50+00'
             ))::int AS utc_elapsed_seconds
    `);

    expect(row).toEqual({
      time_zone: 'America/New_York',
      old_naive: '2026-03-08 02:00:20',
      old_elapsed_seconds: 30,
      utc_naive: '2026-03-08 07:00:20',
      utc_elapsed_seconds: 30,
    });
  });
});
