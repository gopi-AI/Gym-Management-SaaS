import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxPoller } from '../../shared/outbox/outbox.poller';
import { EventHandlerRegistry } from '../../shared/event-handler/event-handler.registry';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Organization } from '../../tenancy/entities/organization.entity';
import { LoyaltyModule } from '../loyalty.module';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyRule } from '../entities/loyalty-rule.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';
import { CheckInEventInput, LoyaltyAccrualService } from './loyalty-accrual.service';
import { LoyaltyAdjustService } from './loyalty-adjust.service';
import { LoyaltyExpiryService } from './loyalty-expiry.service';
import * as ledger from './loyalty-ledger';

const enabled = process.env.RUN_DB_INTEGRATION === '1';
const integration = enabled ? describe : describe.skip;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

integration('WP-02A loyalty integrity on PostgreSQL', () => {
  let observer: DataSource;
  let outbox: OutboxService;
  let accrual: LoyaltyAccrualService;
  let adjust: LoyaltyAdjustService;
  let expiry: LoyaltyExpiryService;
  let poller: OutboxPoller;
  let tenant: { org: string; branch: string; member: string };
  const organizations: string[] = [];
  const when = '2026-11-10T10:00:00.000Z';
  const actor = '00000000-0000-4000-8000-000000000009';
  const cutoff = '2026-11-10T15:00:00.000000Z';

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' ||
        !/^gym_test_wp02a_loyalty(?:_[a-f0-9]{24})?$/.test(process.env.DB_DATABASE ?? '')) {
      throw new Error('WP-02A requires its dedicated loopback fixture database');
    }
    observer = new DataSource({ ...AppDataSource.options });
    await AppDataSource.initialize();
    await observer.initialize();
    const accounts = AppDataSource.getRepository(LoyaltyAccount);
    const transactions = AppDataSource.getRepository(LoyaltyTransaction);
    outbox = new OutboxService(AppDataSource.getRepository(OutboxEntity));
    accrual = new LoyaltyAccrualService(
      accounts, transactions, AppDataSource.getRepository(LoyaltyRule),
      AppDataSource.getRepository(Organization), AppDataSource, outbox,
    );
    const context = { getCurrentOrganizationId: async () => tenant.org } as TenantContextService;
    adjust = new LoyaltyAdjustService(accounts, transactions, AppDataSource, context, outbox);
    expiry = new LoyaltyExpiryService(transactions, outbox);
    const registry = new EventHandlerRegistry();
    new LoyaltyModule(accrual, registry).onModuleInit();
    poller = new OutboxPoller(outbox, registry);
  });

  afterAll(async () => {
    if (observer?.isInitialized) await observer.destroy();
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  });

  beforeEach(async () => { tenant = await createTenant(); });

  afterEach(async () => {
    if (!observer?.isInitialized || organizations.length === 0) return;
    const scope = [organizations.splice(0)];
    await observer.query(`DELETE FROM shared.outbox WHERE payload::jsonb->>'organizationId' = ANY($1)`, scope);
    await observer.query('DELETE FROM "LOYALTY_DELIVERY_IDENTITIES" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "LOYALTY_ACTIVITY_RECEIPTS" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "LOYALTY_ACCOUNTS" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "LOYALTY_RULES" WHERE organization_id = ANY($1)', scope);
    await observer.query(`
      DELETE FROM "ATTENDANCE_ACCESS_DECISIONS" WHERE attendance_event_id IN (
        SELECT id FROM "ATTENDANCE_ATTENDANCE_EVENTS" WHERE organization_id = ANY($1))
    `, scope);
    await observer.query('DELETE FROM "ATTENDANCE_ATTENDANCE_EVENTS" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "MEMBERS_MEMBERS" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "TENANCY_BRANCHES" WHERE organization_id = ANY($1)', scope);
    await observer.query('DELETE FROM "TENANCY_ORGANIZATIONS" WHERE id = ANY($1)', scope);
  });

  async function createTenant() {
    const org = randomUUID();
    const branch = randomUUID();
    const member = randomUUID();
    organizations.push(org);
    await observer.query(`
      INSERT INTO "TENANCY_ORGANIZATIONS" (id,name,timezone,locale,currency)
      VALUES ($1,'WP02A fixture','America/New_York','en-US','USD')
    `, [org]);
    await observer.query(`
      INSERT INTO "TENANCY_BRANCHES" (id,organization_id,name,address,phone)
      VALUES ($1,$2,'Fixture','Fixture street','5550100')
    `, [branch, org]);
    await observer.query(`
      INSERT INTO "MEMBERS_MEMBERS" (id,organization_id,branch_id,global_uuid,local_id,first_name,last_name)
      VALUES ($1,$2,$3,$1,1,'Loyalty','Fixture')
    `, [member, org, branch]);
    return { org, branch, member };
  }

  async function rule(points = 20, cap = 2, scope = tenant) {
    const [{ id }] = await observer.query(`
      INSERT INTO "LOYALTY_RULES" (organization_id,name,trigger_event,points_per_event,max_per_day)
      VALUES ($1,'Fixture rule','check_in',$2,$3) RETURNING id
    `, [scope.org, points, cap]);
    return id;
  }

  async function activity(spec: { at?: string; kind?: string; granted?: boolean; scope?: typeof tenant } = {}): Promise<CheckInEventInput> {
    const { at = when, kind = 'CHECK_IN', granted = true, scope = tenant } = spec;
    const eventId = randomUUID();
    await observer.query(`
      INSERT INTO "ATTENDANCE_ATTENDANCE_EVENTS" (id,organization_id,branch_id,member_id,event_time,event_type)
      VALUES ($1,$2,$3,$4,$5,$6)
    `, [eventId, scope.org, scope.branch, scope.member, at, kind]);
    await observer.query(`
      INSERT INTO "ATTENDANCE_ACCESS_DECISIONS" (attendance_event_id,is_granted) VALUES ($1,$2)
    `, [eventId, granted]);
    return { eventId, envelopeId: randomUUID(), organizationId: scope.org, memberId: scope.member, eventType: kind, eventTime: at };
  }

  async function enqueue(event: CheckInEventInput, correlationId = randomUUID()) {
    return outbox.saveEvent('AttendanceEventRecorded', JSON.stringify({
      eventId: event.envelopeId, eventType: 'AttendanceEventRecorded', eventVersion: 'v1',
      organizationId: event.organizationId, occurredAt: when, correlationId,
      payload: { eventId: event.eventId, eventType: event.eventType, eventTime: event.eventTime, memberId: event.memberId },
    }), correlationId);
  }

  async function account(balance: number) {
    const [{ id }] = await observer.query(`
      INSERT INTO "LOYALTY_ACCOUNTS" (organization_id,member_id,balance) VALUES ($1,$2,$3) RETURNING id
    `, [tenant.org, tenant.member, balance]);
    return id as string;
  }

  async function credit(accountId: string, points: number, options: {
    id?: string; expires?: string; created?: string; source?: string; positive?: boolean;
  } = {}) {
    const id = options.id ?? randomUUID();
    await observer.query(`
      INSERT INTO "LOYALTY_TRANSACTIONS" (id,account_id,transaction_type,points,remaining_points,
                                         expires_at,created_at,reference_type,reference_id)
      VALUES ($1,$2,$3,$4,$4,$5,$6,$7,$8)
    `, [id, accountId, options.positive ? 'adjust' : 'earn', points, options.expires ?? null,
      options.created ?? when, options.source !== undefined ? 'check_in' : null, options.source ?? null]);
    return id;
  }

  async function remaining(...ids: string[]): Promise<number[]> {
    return Promise.all(ids.map(async id => {
      const [{ remaining_points }] = await observer.query(
        'SELECT remaining_points FROM "LOYALTY_TRANSACTIONS" WHERE id = $1', [id],
      );
      return remaining_points;
    }));
  }

  async function snapshot(organizationId = tenant.org) {
    const [result] = await observer.query(`
      SELECT (SELECT count(*)::int FROM "LOYALTY_ACCOUNTS" WHERE organization_id = $1) AS accounts,
             (SELECT COALESCE(sum(balance),0)::int FROM "LOYALTY_ACCOUNTS" WHERE organization_id = $1) AS balance,
             (SELECT COALESCE(sum(lifetime_points_earned),0)::int FROM "LOYALTY_ACCOUNTS" WHERE organization_id = $1) AS lifetime,
             (SELECT count(*)::int FROM "LOYALTY_ACTIVITY_RECEIPTS" WHERE organization_id = $1) AS receipts,
             (SELECT count(*)::int FROM "LOYALTY_DELIVERY_IDENTITIES" WHERE organization_id = $1) AS deliveries,
             (SELECT COALESCE(sum(txn.remaining_points),0)::int FROM "LOYALTY_TRANSACTIONS" txn
                JOIN "LOYALTY_ACCOUNTS" acct ON acct.id = txn.account_id WHERE acct.organization_id = $1) AS remaining,
             (SELECT count(*)::int FROM shared.outbox WHERE payload::jsonb->>'organizationId' = $1::text
               AND "eventType" LIKE 'LoyaltyPoints%') AS outgoing
    `, [organizationId]);
    return result;
  }

  function debit(points: number, key = randomUUID() as string) {
    return adjust.adjust(tenant.member, { points, reason: 'WP02A fixture adjustment', idempotency_key: key }, actor);
  }

  function holdBeforeCommit(eventType: string) {
    const reached = deferred<number>();
    const release = deferred<void>();
    const actual = outbox.saveEventEnvelope.bind(outbox);
    jest.spyOn(outbox, 'saveEventEnvelope').mockImplementation(async (type, v, org, payload, correlation, causation, manager) => {
      const row = await actual(type, v, org, payload, correlation, causation, manager);
      if (type === eventType) {
        const [{ pid }] = await (manager as EntityManager).query('SELECT pg_backend_pid() AS pid');
        reached.resolve(pid);
        await release.promise;
      }
      return row;
    });
    return { reached: reached.promise, release: () => release.resolve() };
  }

  async function observeBlockedBy(pid: number) {
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      const [blocked] = await observer.query(`
        SELECT query FROM pg_stat_activity
        WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))
      `, [pid]);
      if (blocked) return blocked.query as string;
    }
    throw new Error('Expected competing transaction to block on the first writer');
  }

  it('awards through the registered poller and commits receipt, ledger and causal outbox', async () => {
    await rule();
    const event = await activity();
    const inbound = await enqueue(event);
    expect(await poller.processPendingEvents('wp02a')).toBe(1);
    expect(await snapshot()).toEqual({ accounts: 1, receipts: 1, deliveries: 1, balance: 20, remaining: 20, lifetime: 20, outgoing: 1 });
    const [{ processed, attempts }] = await observer.query('SELECT processed, attempts FROM shared.outbox WHERE id = $1', [inbound.id]);
    expect({ processed, attempts }).toEqual({ processed: true, attempts: 0 });
    const [earn] = await observer.query(`
      SELECT txn.balance_delta, txn.expires_at, txn.created_at, outbox.payload::jsonb->>'causationId' AS cause
      FROM "LOYALTY_TRANSACTIONS" txn JOIN shared.outbox outbox ON outbox."correlationId" = txn.id::text
      WHERE txn.reference_id = $1
    `, [event.eventId]);
    expect(earn.balance_delta).toBe(20);
    expect(earn.cause).toBe(event.envelopeId);
    expect(earn.expires_at.getTime() - earn.created_at.getTime()).toBeCloseTo(365 * 86400000, -3);
  });

  it('binds sequential redelivery and republishing, detecting conflicts even for the alias', async () => {
    await rule();
    const event = await activity();
    expect((await accrual.handleCheckIn(event)).awarded).toBe(true);
    expect((await accrual.handleCheckIn(event)).awarded).toBe(false);
    const alias = randomUUID();
    expect((await accrual.handleCheckIn({ ...event, envelopeId: alias })).awarded).toBe(false);
    const different = await activity();
    for (const envelopeId of [event.envelopeId, alias]) {
      await expect(accrual.handleCheckIn({ ...different, envelopeId })).rejects.toThrow('Conflicting loyalty delivery identity');
    }
    expect(await snapshot()).toMatchObject({ receipts: 1, deliveries: 2, remaining: 20, lifetime: 20, outgoing: 1 });
  });

  it('serializes simultaneous duplicate deliveries before either can commit independent effects', async () => {
    await rule();
    const event = await activity();
    const hold = holdBeforeCommit('LoyaltyPointsAwarded');
    const first = accrual.handleCheckIn(event);
    const pid = await hold.reached;
    const second = accrual.handleCheckIn({ ...event, envelopeId: randomUUID() });
    try {
      await observeBlockedBy(pid);
      expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
    } finally { hold.release(); }
    expect((await Promise.all([first, second])).filter(item => item.awarded)).toHaveLength(1);
    expect(await snapshot()).toMatchObject({ receipts: 1, deliveries: 2, balance: 20, outgoing: 1 });
  });

  it('processes checkout and two legitimate check-ins despite the same correlation', async () => {
    await rule();
    const correlation = randomUUID();
    const checkIn = await activity();
    const checkout = await activity({ kind: 'CHECK_OUT' });
    const later = await activity({ at: '2026-11-10T15:00:00Z' });
    for (const event of [checkIn, checkout, later]) await enqueue(event, correlation);
    expect(await poller.processPendingEvents('wp02a')).toBe(3);
    const outcomes = await observer.query(`
      SELECT event_kind, outcome FROM "LOYALTY_ACTIVITY_RECEIPTS" WHERE organization_id = $1 ORDER BY outcome
    `, [tenant.org]);
    expect(outcomes).toEqual([
      { event_kind: 'CHECK_IN', outcome: 'awarded' },
      { event_kind: 'CHECK_IN', outcome: 'awarded' },
      { event_kind: 'CHECK_OUT', outcome: 'ignored' },
    ]);
    expect(await snapshot()).toMatchObject({ receipts: 3, deliveries: 3, remaining: 40, outgoing: 2 });
  });

  it('scopes a shared transport ID across tenants but rejects forged tenant or member identities', async () => {
    const second = await createTenant();
    await rule();
    await rule(7, 2, second);
    const event = await activity();
    const other = await activity({ scope: second });
    await expect(accrual.handleCheckIn({ ...event, organizationId: second.org })).rejects.toThrow('granted tenant source');
    await expect(accrual.handleCheckIn({ ...event, memberId: second.member })).rejects.toThrow('granted tenant source');
    expect((await accrual.handleCheckIn(event)).awarded).toBe(true);
    expect((await accrual.handleCheckIn({ ...other, envelopeId: event.envelopeId })).awarded).toBe(true);
    expect(await snapshot(tenant.org)).toMatchObject({ receipts: 1, balance: 20 });
    expect(await snapshot(second.org)).toMatchObject({ receipts: 1, balance: 7 });
  });

  it.each([
    { label: 'denied source', spec: { granted: false }, change: {} },
    { label: 'changed kind', spec: {}, change: { eventType: 'CHECK_OUT' } },
    { label: 'changed occurrence', spec: {}, change: { eventTime: '2026-11-10T10:00:01Z' } },
  ])('rejects $label with zero committed effects', async ({ spec, change }) => {
    await rule();
    await expect(accrual.handleCheckIn({ ...await activity(spec), ...change })).rejects.toThrow('granted tenant source');
    expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
  });

  it('rejects an attendance source with contradictory access decisions', async () => {
    await rule();
    const event = await activity();
    await observer.query(`
      INSERT INTO "ATTENDANCE_ACCESS_DECISIONS" (attendance_event_id,is_granted) VALUES ($1,false)
    `, [event.eventId]);
    await expect(accrual.handleCheckIn(event)).rejects.toThrow('granted tenant source');
    expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
  });

  it('treats ambiguous rules as failed attempts and processes the event after the configuration is fixed', async () => {
    await rule();
    const second = await rule(21);
    const event = await enqueue(await activity());
    expect(await poller.processPendingEvents('wp02a')).toBe(0);
    expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
    const read = async () => (await observer.query('SELECT processed, attempts FROM shared.outbox WHERE id = $1', [event.id]))[0];
    expect(await read()).toEqual({ processed: false, attempts: 1 });
    await observer.query('UPDATE "LOYALTY_RULES" SET is_active = false WHERE id = $1', [second]);
    expect(await poller.processPendingEvents('wp02a')).toBe(1);
    expect(await read()).toEqual({ processed: true, attempts: 1 });
    expect(await snapshot()).toMatchObject({ receipts: 1, balance: 20, outgoing: 1 });
  });

  it('keeps a no-rule outcome across rule changes and gives new events the active rule and configured expiry', async () => {
    const event = await activity();
    expect((await accrual.handleCheckIn(event)).reason).toBe('no_rule');
    await observer.query('UPDATE "TENANCY_ORGANIZATIONS" SET points_expiry_days = 30 WHERE id = $1', [tenant.org]);
    await rule(15);
    expect((await accrual.handleCheckIn(event)).reason).toBe('no_rule');
    const result = await accrual.handleCheckIn(await activity());
    const [{ days }] = await observer.query(`
      SELECT round(EXTRACT(epoch FROM (expires_at - created_at))/86400)::int AS days
      FROM "LOYALTY_TRANSACTIONS" WHERE id = $1
    `, [result.transactionId]);
    expect(days).toBe(30);
    expect(await snapshot()).toMatchObject({ receipts: 2, balance: 15, outgoing: 1 });
  });

  it('caps competing first awards and creates only one account', async () => {
    await rule(20, 1);
    const [one, two] = await Promise.all([activity(), activity()]);
    const hold = holdBeforeCommit('LoyaltyPointsAwarded');
    const first = accrual.handleCheckIn(one);
    const pid = await hold.reached;
    const second = accrual.handleCheckIn(two);
    try { await observeBlockedBy(pid); } finally { hold.release(); }
    expect((await first).awarded).toBe(true);
    expect((await second).reason).toBe('cap');
    expect(await snapshot()).toMatchObject({ accounts: 1, receipts: 2, balance: 20, outgoing: 1 });
  });

  it('resolves a delayed first account rule after waiting for the opening member lock', async () => {
    const originalRule = await rule(20, 3);
    const [firstEvent, delayed] = await Promise.all([activity(), activity()]);
    const hold = holdBeforeCommit('LoyaltyPointsAwarded');
    const first = accrual.handleCheckIn(firstEvent);
    const pid = await hold.reached;
    const second = accrual.handleCheckIn(delayed);
    let waitingQuery: string;
    try {
      waitingQuery = await observeBlockedBy(pid);
      await observer.query('UPDATE "LOYALTY_RULES" SET points_per_event = 30 WHERE id = $1', [originalRule]);
    } finally {
      hold.release();
      await Promise.allSettled([first, second]);
    }
    expect((await first).points).toBe(20);
    expect((await second).points).toBe(30);
    expect(waitingQuery).toMatch(/MEMBERS_MEMBERS.*FOR UPDATE/s);
    expect(await snapshot()).toMatchObject({ accounts: 1, receipts: 2, balance: 50, outgoing: 2 });
  });

  it('reads daily allowance under an existing account lock after the competing award commits', async () => {
    await account(0);
    await rule(20, 1);
    const [firstEvent, secondEvent] = await Promise.all([activity(), activity()]);
    const hold = holdBeforeCommit('LoyaltyPointsAwarded');
    const first = accrual.handleCheckIn(firstEvent);
    const pid = await hold.reached;
    const second = accrual.handleCheckIn(secondEvent);
    try {
      expect(await observeBlockedBy(pid)).toMatch(/LOYALTY_ACCOUNTS.*FOR UPDATE/s);
      expect(await snapshot()).toMatchObject({ receipts: 0, balance: 0, outgoing: 0 });
    } finally {
      hold.release();
      await Promise.allSettled([first, second]);
    }
    expect((await first).awarded).toBe(true);
    expect((await second).reason).toBe('cap');
    expect(await snapshot()).toMatchObject({ receipts: 2, balance: 20, outgoing: 1 });
  });

  it('uses the half-open UTC source day for delayed out-of-order deliveries and preserves a committed cap', async () => {
    const firstRule = await rule(20, 1);
    const lateSameDay = await activity({ at: '2026-11-10T23:59:59.999Z' });
    const earlySameDay = await activity({ at: '2026-11-10T00:00:00.000Z' });
    const nextDay = await activity({ at: '2026-11-11T00:00:00.000Z' });
    expect((await accrual.handleCheckIn(lateSameDay)).awarded).toBe(true);
    expect((await accrual.handleCheckIn(earlySameDay)).reason).toBe('cap');
    expect((await accrual.handleCheckIn(nextDay)).awarded).toBe(true);
    await observer.query('UPDATE "LOYALTY_RULES" SET is_active = false WHERE id = $1', [firstRule]);
    await rule(90, 20);
    expect((await accrual.handleCheckIn(earlySameDay)).reason).toBe('cap');
    expect(await snapshot()).toMatchObject({ receipts: 3, balance: 40, lifetime: 40, outgoing: 2 });
  });

  it.each([
    ['"LOYALTY_ACTIVITY_RECEIPTS"', "NEW.outcome = 'awarded'", 'UPDATE', 'P0001'],
    ['"LOYALTY_TRANSACTIONS"', "NEW.transaction_type = 'earn'", 'INSERT', 'P0001'],
    ['shared.outbox', "NEW.\"eventType\" = 'LoyaltyPointsAwarded'", 'INSERT', 'P0001'],
    ['"LOYALTY_ACCOUNTS"', 'NEW.balance > OLD.balance', 'UPDATE', '40P01'],
  ])('rolls back receipts and business effects when PostgreSQL rejects %s', async (table, predicate, verb, code) => {
    await rule();
    const event = await enqueue(await activity());
    await observer.query(`
      CREATE FUNCTION wp02a_reject_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'WP02A injected database failure' USING ERRCODE = '${code}'; END $$;
      CREATE TRIGGER wp02a_fail BEFORE ${verb} ON ${table}
        FOR EACH ROW WHEN (${predicate}) EXECUTE FUNCTION wp02a_reject_write()
    `);
    try {
      expect(await poller.processPendingEvents('wp02a')).toBe(0);
      expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
      const [state] = await observer.query('SELECT processed,attempts FROM shared.outbox WHERE id = $1', [event.id]);
      expect(state).toEqual({ processed: false, attempts: 1 });
    } finally {
      await observer.query(`DROP TRIGGER wp02a_fail ON ${table}; DROP FUNCTION wp02a_reject_write()`);
    }
    expect(await poller.processPendingEvents('wp02a')).toBe(1);
    expect(await snapshot()).toMatchObject({ receipts: 1, balance: 20, outgoing: 1 });
  });

  it('dead-letters ambiguous rules at the existing retry ceiling with no loyalty effects', async () => {
    await rule();
    await rule(30);
    const row = await enqueue(await activity());
    await observer.query('UPDATE shared.outbox SET attempts = $2 WHERE id = $1', [row.id, OutboxPoller.MAX_ATTEMPTS - 1]);
    expect(await poller.processPendingEvents('wp02a')).toBe(0);
    expect(await poller.processPendingEvents('wp02a')).toBe(0);
    const [state] = await observer.query('SELECT processed, attempts, "deadLettered" FROM shared.outbox WHERE id = $1', [row.id]);
    expect(state).toEqual({ processed: true, attempts: OutboxPoller.MAX_ATTEMPTS, deadLettered: true });
    expect(await snapshot()).toMatchObject({ accounts: 0, receipts: 0, deliveries: 0, outgoing: 0 });
  });

  it('survives expiry of the original lease after business commit and before acknowledgement', async () => {
    await rule();
    const event = await activity();
    const row = await enqueue(event);
    const [oldLease] = await outbox.claimNextBatch(1, 60000, 'wp02a-old');
    await accrual.handleCheckIn(event);
    await observer.query('UPDATE shared.outbox SET "lockedAt" = now() - interval \'1 second\' WHERE id = $1', [row.id]);
    expect(await outbox.markAsProcessed(oldLease)).toBe(false);
    const restartedPoller = new OutboxPoller(outbox, (() => {
      const registry = new EventHandlerRegistry();
      new LoyaltyModule(accrual, registry).onModuleInit();
      return registry;
    })());
    expect(await restartedPoller.processPendingEvents('wp02a-new')).toBe(2);
    expect(await snapshot()).toMatchObject({ receipts: 1, deliveries: 1, balance: 20, outgoing: 1 });
  });

  it('recognizes an attributable historical earn and counts its occurrence day rather than ledger creation day', async () => {
    const original = await activity({ at: '2026-11-10T23:59:00Z' });
    const id = await account(17);
    await credit(id, 17, { source: original.eventId, created: '2026-11-11T01:00:00Z' });
    await rule(20, 1);
    expect((await accrual.handleCheckIn(original)).reason).toBe('historical_award');
    expect((await accrual.handleCheckIn(await activity())).reason).toBe('cap');
    expect((await accrual.handleCheckIn(await activity({ at: '2026-11-11T00:00:00Z' }))).awarded).toBe(true);
    expect(await snapshot()).toMatchObject({ receipts: 3, balance: 37, outgoing: 1 });
  });

  it('does not earn again for a verified historical award even with daily quota remaining', async () => {
    const event = await activity();
    await credit(await account(17), 17, { source: event.eventId });
    await rule(20, 3);
    expect((await accrual.handleCheckIn(event)).reason).toBe('historical_award');
    expect((await accrual.handleCheckIn({ ...event, envelopeId: randomUUID() })).awarded).toBe(false);
    expect(await snapshot()).toMatchObject({ receipts: 1, deliveries: 2, balance: 17, outgoing: 0 });
  });

  it.each(['duplicate', 'unmapped'])('holds %s historical earn references without altering balances', async issue => {
    await rule();
    const event = await activity();
    const duplicate = issue === 'duplicate';
    const id = await account(duplicate ? 40 : 20);
    const source = duplicate ? event.eventId : '';
    await credit(id, 20, { source });
    if (duplicate) await credit(id, 20, { source });
    const before = await snapshot();
    await expect(accrual.handleCheckIn(event)).rejects.toThrow('require reconciliation');
    expect(await snapshot()).toEqual(before);
  });

  it('holds an historical acknowledgement whose award outcome cannot be established', async () => {
    await rule();
    const event = await activity();
    await observer.query(`
      INSERT INTO "LOYALTY_ACTIVITY_RECEIPTS"
        (organization_id,source_event_id,member_id,event_kind,occurred_at,outcome)
      VALUES ($1,$2,$3,'CHECK_IN',$4,'historical_unknown')
    `, [tenant.org, event.eventId, tenant.member, event.eventTime]);
    const before = await snapshot();
    await expect(accrual.handleCheckIn(event)).rejects.toThrow('no attributable award');
    expect(await snapshot()).toEqual(before);
  });

  it('allocates eligible expiring and non-expiring credits FIFO, with ties broken by ID', async () => {
    const id = await account(24);
    const early = await credit(id, 5, { id: '00000000-0011-4000-8000-000000000001', positive: true });
    const tie = await credit(id, 6, { id: '00000000-0011-4000-8000-000000000002', expires: '2099-01-04T00:00:00Z' });
    const later = await credit(id, 13, { created: '2026-11-10T10:00:00.000001Z', expires: '2099-01-01T00:00:00Z' });
    const result = await debit(-8);
    expect(result.balance).toBe(16);
    expect(result.transaction.balance_delta).toBeUndefined();
    expect(await remaining(early, tie, later)).toEqual([0, 3, 13]);
    expect(await snapshot()).toMatchObject({ balance: 16, remaining: 16, outgoing: 1, lifetime: 0 });
  });

  it('keeps an exact expiry equality eligible and distinguishes microseconds before and after', async () => {
    const id = await account(15);
    const before = await credit(id, 5, { expires: '2026-11-10T14:59:59.999999Z' });
    const equal = await credit(id, 5, { expires: cutoff });
    const after = await credit(id, 5, { expires: '2026-11-10T15:00:00.000001Z' });
    jest.spyOn(ledger, 'loyaltyCutoff').mockResolvedValue(cutoff);
    await expect(debit(-11)).rejects.toThrow(ConflictException);
    expect(await snapshot()).toMatchObject({ balance: 15, remaining: 15, outgoing: 0 });
    expect(await expiry.sweepExpiredTransactions()).toBe(1);
    expect(await remaining(before, equal, after)).toEqual([0, 5, 5]);
    expect((await debit(-10)).balance).toBe(0);
    expect(await expiry.sweepExpiredTransactions()).toBe(0);
  });

  it('preserves positive credit, actor, lifetime totals, and returns current balance on replay', async () => {
    const id = await account(0);
    const positive = await debit(7, 'fixture-positive');
    expect(positive.transaction.expires_at).toBeNull();
    await debit(-2);
    const replay = await debit(99, 'fixture-positive');
    expect(replay).toMatchObject({ created: false, balance: 5, transaction: { id: positive.transaction.id, points: 7 } });
    const [row] = await observer.query('SELECT created_by, balance_delta FROM "LOYALTY_TRANSACTIONS" WHERE account_id = $1 AND id = $2', [id, positive.transaction.id]);
    expect(row).toEqual({ created_by: actor, balance_delta: 7 });
    expect(await snapshot()).toMatchObject({ balance: 5, remaining: 5, lifetime: 0, outgoing: 2 });
  });

  it('returns 404 for an account in a different tenant and commits no effects', async () => {
    const ownerTenant = tenant;
    const id = await account(4);
    const lot = await credit(id, 4);
    tenant = await createTenant();
    await observer.query(`
      INSERT INTO "LOYALTY_ACCOUNTS" (organization_id,member_id) VALUES ($1,$2)
    `, [tenant.org, ownerTenant.member]);
    await expect(adjust.adjust(ownerTenant.member, { points: -2, reason: 'fixture', idempotency_key: 'foreign' }, actor))
      .rejects.toThrow(NotFoundException);
    expect(await remaining(lot)).toEqual([4]);
    expect(await snapshot()).toMatchObject({ outgoing: 0 });
    expect(await snapshot(ownerTenant.org)).toMatchObject({ balance: 4, remaining: 4, outgoing: 0 });
  });

  it('holds historically inconsistent balances without clamping or awarding', async () => {
    const id = await account(11);
    const lot = await credit(id, 10, { expires: '2026-11-01T00:00:00Z' });
    await rule();
    const before = await snapshot();
    await expect(debit(-2)).rejects.toThrow('requires historical balance reconciliation');
    await expect(accrual.handleCheckIn(await activity())).rejects.toThrow('requires historical balance reconciliation');
    expect(await expiry.sweepExpiredTransactions()).toBe(0);
    expect(await remaining(lot)).toEqual([10]);
    expect(await snapshot()).toEqual(before);
  });

  it('serializes independent adjustments and rejects a joint overdraw', async () => {
    const id = await account(10);
    await credit(id, 10);
    const hold = holdBeforeCommit('LoyaltyPointsAdjusted');
    const first = debit(-7);
    const pid = await hold.reached;
    const failure = expect(debit(-7)).rejects.toThrow(ConflictException);
    let query: string;
    try {
      query = await observeBlockedBy(pid);
    } finally {
      hold.release();
      await Promise.allSettled([first, failure]);
    }
    expect(query).toMatch(/LOYALTY_ACCOUNTS.*FOR UPDATE/s);
    expect((await first).balance).toBe(3);
    await failure;
    expect(await snapshot()).toMatchObject({ balance: 3, remaining: 3, outgoing: 1 });
  });

  it('expiry uses the current credit remainder when adjustment holds the account first', async () => {
    const id = await account(10);
    const lot = await credit(id, 10, { expires: cutoff });
    jest.spyOn(ledger, 'loyaltyCutoff').mockResolvedValueOnce(cutoff).mockResolvedValue('2026-11-10T15:00:00.000001Z');
    const hold = holdBeforeCommit('LoyaltyPointsAdjusted');
    const first = debit(-4);
    const pid = await hold.reached;
    const second = expiry.sweepExpiredTransactions();
    try {
      expect(await observeBlockedBy(pid)).toMatch(/LOYALTY_ACCOUNTS.*FOR UPDATE/s);
      expect(await remaining(lot)).toEqual([10]);
    } finally { hold.release(); }
    expect((await first).balance).toBe(6);
    expect(await second).toBe(1);
    expect(await expiry.sweepExpiredTransactions()).toBe(0);
    const [row] = await observer.query('SELECT points, balance_delta FROM "LOYALTY_TRANSACTIONS" WHERE reference_id = $1', [lot]);
    expect(row).toEqual({ points: 6, balance_delta: -6 });
    expect(await snapshot()).toMatchObject({ balance: 0, remaining: 0, outgoing: 2 });
  });

  it('adjustment sees expiry first and cannot spend the swept credit', async () => {
    const id = await account(10);
    const lot = await credit(id, 10, { expires: cutoff });
    const hold = holdBeforeCommit('LoyaltyPointsExpired');
    const first = expiry.sweepExpiredTransactions();
    const pid = await hold.reached;
    const failure = expect(debit(-4)).rejects.toThrow(ConflictException);
    try {
      expect(await observeBlockedBy(pid)).toMatch(/LOYALTY_ACCOUNTS.*FOR UPDATE/s);
      expect(await remaining(lot)).toEqual([10]);
    } finally { hold.release(); }
    expect(await first).toBe(1);
    await failure;
    expect(await snapshot()).toMatchObject({ balance: 0, remaining: 0, outgoing: 1 });
  });

  it('serializes concurrent expiry for one credit and commits one deduction and one event', async () => {
    const id = await account(10);
    const lot = await credit(id, 10, { expires: cutoff });
    const hold = holdBeforeCommit('LoyaltyPointsExpired');
    const first = expiry.sweepExpiredTransactions();
    const pid = await hold.reached;
    const second = expiry.sweepExpiredTransactions();
    try {
      expect(await observeBlockedBy(pid)).toMatch(/LOYALTY_ACCOUNTS.*FOR UPDATE/s);
      expect(await snapshot()).toMatchObject({ balance: 10, remaining: 10, outgoing: 0 });
    } finally {
      hold.release();
      await Promise.allSettled([first, second]);
    }
    expect(await first).toBe(1);
    expect(await second).toBe(0);
    expect(await remaining(lot)).toEqual([0]);
    const [row] = await observer.query(`
      SELECT count(*)::int AS deductions FROM "LOYALTY_TRANSACTIONS"
      WHERE account_id = $1 AND reference_id = $2 AND transaction_type = 'expire' AND balance_delta = -10
    `, [id, lot]);
    expect(row.deductions).toBe(1);
    expect(await snapshot()).toMatchObject({ balance: 0, remaining: 0, outgoing: 1 });
  });

  it('rolls back expiry credit, ledger and account when its outgoing event fails', async () => {
    const id = await account(10);
    const lot = await credit(id, 10, { expires: cutoff });
    const before = await snapshot();
    await observer.query(`
      CREATE FUNCTION wp02a_reject_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'WP02A injected expiry event failure'; END $$;
      CREATE TRIGGER wp02a_fail_expiry BEFORE INSERT ON shared.outbox
        FOR EACH ROW WHEN (NEW."eventType" = 'LoyaltyPointsExpired') EXECUTE FUNCTION wp02a_reject_expiry()
    `);
    try {
      expect(await expiry.sweepExpiredTransactions()).toBe(0);
      expect(await snapshot()).toEqual(before);
      expect(await remaining(lot)).toEqual([10]);
      const [row] = await observer.query(
        'SELECT count(*)::int AS movements FROM "LOYALTY_TRANSACTIONS" WHERE account_id = $1', [id],
      );
      expect(row.movements).toBe(1);
    } finally {
      await observer.query('DROP TRIGGER wp02a_fail_expiry ON shared.outbox; DROP FUNCTION wp02a_reject_expiry()');
    }
    expect(await expiry.sweepExpiredTransactions()).toBe(1);
    expect(await snapshot()).toMatchObject({ balance: 0, remaining: 0, outgoing: 1 });
  });

  it('enforces database backstops for negative balance, excessive remainder and duplicate expiry', async () => {
    const id = await account(10);
    const lot = await credit(id, 10, { expires: cutoff });
    await expect(observer.query('UPDATE "LOYALTY_ACCOUNTS" SET balance = -1 WHERE id = $1', [id]))
      .rejects.toMatchObject({ code: '23514', constraint: 'loyalty_nonnegative_balance' });
    await expect(observer.query('UPDATE "LOYALTY_TRANSACTIONS" SET remaining_points = 11 WHERE id = $1', [lot]))
      .rejects.toMatchObject({ code: '23514', constraint: 'loyalty_bounded_remainder' });
    expect(await expiry.sweepExpiredTransactions()).toBe(1);
    await expect(observer.query(`
      INSERT INTO "LOYALTY_TRANSACTIONS" (account_id,transaction_type,points,remaining_points,reference_type,reference_id)
      VALUES ($1,'expire',10,0,'expiry_sweep',$2)
    `, [id, lot])).rejects.toMatchObject({ code: '23505', constraint: 'loyalty_expiry_once' });
    expect(await snapshot()).toMatchObject({ balance: 0, remaining: 0, outgoing: 1 });
  });
});
