import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { InvoicesService } from '../../finance/services/invoices.service';
import { PaymentsService } from '../../finance/services/payments.service';
import { Payment } from '../../finance/entities/payment.entity';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { Member } from '../../members/entities/member.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxEventEnvelope, OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { MembershipDiscount } from '../entities/membership-discount.entity';
import { MembershipHistory } from '../entities/membership-history.entity';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { Membership } from '../entities/membership.entity';
import { MembershipsService } from './memberships.service';

// The expiry scan and rollback fixtures need a database reserved for this suite.
const fixtureDatabase = /^gym_test_wp02c_(lifecycle|baseline|regress)$/.test(process.env.DB_DATABASE ?? '');
const integration = process.env.RUN_DB_INTEGRATION === '1' && fixtureDatabase ? describe : describe.skip;
const writerName = 'wp02c-lifecycle-writer';
const day = 24 * 60 * 60 * 1000;
const fixtureEpoch = Date.now();
const dayOffset = (days: number) => new Date(fixtureEpoch + days * day).toISOString().slice(0, 10);
const batchDay = dayOffset(0);

function barrier() {
  let release!: () => void;
  const reached = new Promise<void>(resolve => { release = resolve; });
  return { reached, release };
}

integration('WP-02C lifecycle using real PostgreSQL', () => {
  let writer: DataSource;
  let observer: DataSource;
  let outbox: OutboxService;
  let service: MembershipsService;
  let otherTenant: MembershipsService;
  let actor: string;
  let organization: Organization;
  let member: Member;
  let branch: Branch;
  let plan: MembershipPlan;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') {
      throw new Error('WP-02C requires a dedicated loopback lifecycle database');
    }
    writer = await new DataSource({
      ...AppDataSource.options,
      extra: { application_name: writerName, max: 5, statement_timeout: 10000 },
    }).initialize();
    observer = await new DataSource({ ...AppDataSource.options }).initialize();
    const foreign = await observer.getRepository(Organization).save({
      name: 'Foreign lifecycle fixtures', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    organization = await observer.getRepository(Organization).save({
      name: 'Lifecycle fixtures', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    branch = await observer.getRepository(Branch).save({
      organization_id: organization.id, name: 'Fixture branch', address: 'Fixture street', phone: '5550100',
    });
    member = await observer.getRepository(Member).save({
      organization_id: organization.id, branch_id: branch.id, local_id: 1,
      global_uuid: randomUUID(), first_name: 'Synthetic', last_name: 'Member',
    });
    plan = await observer.getRepository(MembershipPlan).save({
      organization_id: organization.id, name: 'Fixture plan', price: '100.00', currency: 'USD',
      billing_period: 'monthly', duration_days: 30,
    });
    actor = (await observer.getRepository(IdentityUser).save({
      email: `${randomUUID()}@example.test`, password_hash: 'fixture',
      first_name: 'Synthetic', last_name: 'Actor',
    })).id;
    outbox = new OutboxService(writer.getRepository(OutboxEntity));

    function forTenant(orgId: string): MembershipsService {
      const tenant = {
        getCurrentOrganizationId: async () => orgId,
        getCurrentUserId: async () => actor,
      } as TenantContextService;
      return new MembershipsService(
        writer.getRepository(Membership), writer.getRepository(MembershipPlan),
        writer.getRepository(MembershipHistory), writer.getRepository(MembershipDiscount),
        writer, tenant, outbox, {} as InvoicesService, {} as PaymentsService,
      );
    }

    service = forTenant(organization.id);
    otherTenant = forTenant(foreign.id);
  }, 20000);

  afterEach(async () => {
    jest.restoreAllMocks();
    if (!observer?.isInitialized || !organization) return;
    await observer.getRepository(MembershipHistory).delete({ organization_id: organization.id });
    await observer.query(
      'DELETE FROM shared.outbox WHERE payload::jsonb->>\'organizationId\' = $1', [organization.id],
    );
    await observer.getRepository(Membership).delete({ organization_id: organization.id });
  });

  afterAll(async () => {
    if (observer?.isInitialized) await observer.destroy();
    if (writer?.isInitialized) await writer.destroy();
  });

  async function seed(fields: Partial<Membership> = {}): Promise<Membership> {
    return observer.getRepository(Membership).save({
      organization_id: organization.id, branch_id: branch.id, plan_id: plan.id,
      member_id: member.id, status: 'active', start_date: dayOffset(-30), end_date: dayOffset(30),
      price_at_signup: '100.00', currency_at_signup: 'USD', ...fields,
    });
  }

  async function state(id: string) {
    const membership = await observer.getRepository(Membership).findOneByOrFail({
      id, organization_id: organization.id,
    });
    const history = await observer.getRepository(MembershipHistory).find({
      where: { membership_id: id, organization_id: organization.id }, order: { occurred_at: 'ASC', id: 'ASC' },
    });
    const rows = await observer.getRepository(OutboxEntity).find({
      where: { correlationId: id }, order: { createdAt: 'ASC', id: 'ASC' },
    });
    const events = rows.map(row => JSON.parse(row.payload) as OutboxEventEnvelope);
    return { membership, history, events };
  }

  async function expectTransition(
    id: string, operations: Array<[string, string, string, string]>,
  ) {
    const result = await state(id);
    expect(result.history.map(row => [row.transition, row.from_status, row.to_status]))
      .toEqual(operations.map(([action, from, to]) => [action, from, to]));
    expect(result.events.map(event => event.eventType))
      .toEqual(operations.map(([, , , event]) => event));
    for (const event of result.events) {
      expect(event).toMatchObject({
        eventVersion: 'v1', organizationId: organization.id, correlationId: id, payload: { membershipId: id },
      });
    }
    expect(new Set(result.events.map(event => event.eventId)).size).toBe(operations.length);
    return result;
  }

  async function waitForBlockedWriters(count = 1): Promise<void> {
    const deadline = Date.now() + 3500;
    do {
      const [row] = await observer.query(
        `SELECT count(*)::int AS blocked FROM pg_stat_activity
         WHERE application_name = $1 AND cardinality(pg_blocking_pids(pid)) > 0`, [writerName],
      );
      if (row.blocked === count) return;
      await delay(10);
    } while (Date.now() < deadline);
    throw new Error(`PostgreSQL did not report ${count} blocked membership writers`);
  }

  // Pause the first real transaction after its outbox INSERT. Observe a
  // PostgreSQL waiter before releasing it. The second call can be valid or
  // invalid once PostgreSQL gives it the current row.
  async function race<A, B>(id: string, first: () => Promise<A>, second: () => Promise<B>) {
    const before = await state(id);
    const inserted = barrier();
    const commit = barrier();
    const persist = outbox.saveEventEnvelope.bind(outbox);
    const probe = jest.spyOn(outbox, 'saveEventEnvelope').mockImplementationOnce(async (...args) => {
      const event = await persist(...args);
      inserted.release();
      await commit.reached;
      return event;
    });
    const leading = first();
    let waiting: Promise<B> | undefined;
    try {
      await Promise.race([
        inserted.reached,
        leading.then(() => { throw new Error('First operation completed before persisting an event'); }),
      ]);
      expect(await state(id)).toEqual(before);
      const worker = new OutboxService(observer.getRepository(OutboxEntity));
      expect((await worker.findUnprocessedEvents()).filter(row => row.correlationId === id)).toEqual([]);
      waiting = second();
      // Attach a handler before inspecting the database so rejecting waiters
      // cannot trigger an unhandled rejection.
      void waiting.catch(() => {});
      await waitForBlockedWriters();
    } finally {
      commit.release();
      await Promise.allSettled(waiting ? [leading, waiting] : [leading]);
      probe.mockRestore();
    }
    if (!waiting) throw new Error('Waiting operation was never started');
    return Promise.allSettled([leading, waiting]);
  }

  const permitted = [
    ['pause', 'active', 'paused', 'MembershipPaused'],
    ['freeze', 'active', 'frozen', 'MembershipFreezeStarted'],
    ['resume', 'paused', 'active', 'MembershipResumed'],
    ['unfreeze', 'frozen', 'active', 'MembershipFreezeEnded'],
    ['cancel', 'active', 'cancelled', 'MembershipCancelled'],
    ['cancel', 'paused', 'cancelled', 'MembershipCancelled'],
    ['cancel', 'frozen', 'cancelled', 'MembershipCancelled'],
    ['expire', 'active', 'expired', 'MembershipExpired'],
    ['expire', 'paused', 'expired', 'MembershipExpired'],
    ['expire', 'frozen', 'expired', 'MembershipExpired'],
  ] as const;

  it.each(permitted)('%s from %s commits coherent lifecycle evidence', async (action, from, to, event) => {
    const membership = await seed({ status: from });
    await expect(service[action](membership.id, { reason: 'Fixture transition' }))
      .resolves.toMatchObject({ status: to });
    const result = await expectTransition(membership.id, [[action, from, to, event]]);
    expect(result.membership.status).toBe(to);
    expect(result.history[0]).toMatchObject({
      member_id: member.id, organization_id: organization.id, changed_by: actor, reason: 'Fixture transition',
    });
    const eventDate = {
      pause: 'pauseStartDate', freeze: 'freezeStartDate', resume: 'resumeDate',
      unfreeze: 'freezeEndDate', cancel: 'cancellationDate', expire: 'expiredAt',
    }[action];
    expect(result.events[0].payload[eventDate]).toBe(result.history[0].occurred_at.toISOString());
    if (action === 'pause') {
      expect(result.events[0].payload.pauseStartDate).toBe(result.membership.paused_at?.toISOString());
    }
    if (action === 'freeze') {
      expect(result.events[0].payload.freezeStartDate).toBe(result.membership.frozen_at?.toISOString());
    }
    if (action === 'cancel') {
      expect(result.events[0].payload.cancellationDate).toBe(result.membership.cancelled_at?.toISOString());
      expect(result.membership.cancellation_reason).toBe('Fixture transition');
    }
  });

  it.each(['cancelled', 'expired'])('keeps %s terminal for every operation', async status => {
    const { id } = await seed({ status });
    for (const action of ['pause', 'freeze', 'resume', 'unfreeze', 'cancel', 'expire'] as const) {
      await expect(service[action](id)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await state(id)).toMatchObject({ membership: { status }, history: [], events: [] });
  });

  it('rejects cross-operation resume and unfreeze and keeps both rows intact', async () => {
    const frozen = await seed({ status: 'frozen' });
    const paused = await seed({ status: 'paused' });
    await expect(service.resume(frozen.id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.unfreeze(paused.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(await state(frozen.id)).toMatchObject({ membership: { status: 'frozen' }, history: [], events: [] });
    expect(await state(paused.id)).toMatchObject({ membership: { status: 'paused' }, history: [], events: [] });
  });

  it('rejects foreign-organization membership access without side effects', async () => {
    const { id } = await seed();
    await expect(otherTenant.pause(id)).rejects.toBeInstanceOf(NotFoundException);
    expect(await state(id)).toMatchObject({ membership: { status: 'active' }, history: [], events: [] });
  });

  const reversible = [
    ['pause', 'active', 'paused', 'MembershipPaused'],
    ['freeze', 'active', 'frozen', 'MembershipFreezeStarted'],
    ['resume', 'paused', 'active', 'MembershipResumed'],
    ['unfreeze', 'frozen', 'active', 'MembershipFreezeEnded'],
  ] as const;

  it.each(reversible)('allows %s then cancellation when both serialized transitions are legal', async (action, from, to, event) => {
    const { id } = await seed({ status: from });
    const [first, second] = await race(id, () => service[action](id), () => service.cancel(id));
    expect(first).toMatchObject({ status: 'fulfilled', value: { status: to } });
    expect(second).toMatchObject({ status: 'fulfilled', value: { status: 'cancelled' } });
    await expectTransition(id, [[action, from, to, event], ['cancel', to, 'cancelled', 'MembershipCancelled']]);
  });

  it.each(reversible)('cancellation first rejects waiting %s and preserves terminal state', async (action, from) => {
    const { id } = await seed({ status: from });
    const [first, second] = await race(id, () => service.cancel(id), () => service[action](id));
    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: expect.any(BadRequestException) });
    expect((await expectTransition(id, [['cancel', from, 'cancelled', 'MembershipCancelled']])).membership.status)
      .toBe('cancelled');
  });

  it.each([
    ['pause', 'freeze', 'paused', 'MembershipPaused'],
    ['freeze', 'pause', 'frozen', 'MembershipFreezeStarted'],
    ['pause', 'pause', 'paused', 'MembershipPaused'],
  ] as const)('only commits the leading %s when the waiting %s is invalid', async (first, second, status, event) => {
    const { id } = await seed();
    const [leading, waiting] = await race(id, () => service[first](id), () => service[second](id));
    expect(leading.status).toBe('fulfilled');
    expect(waiting).toMatchObject({ status: 'rejected', reason: expect.any(BadRequestException) });
    await expectTransition(id, [[first, 'active', status, event]]);
  });

  it('scheduled expiry first rejects waiting pause', async () => {
    const { id } = await seed({ end_date: dayOffset(-1) });
    const [expiry, pause] = await race(id, () => service.expireDueMemberships({ today: batchDay }), () => service.pause(id));
    expect(expiry).toMatchObject({ status: 'fulfilled', value: { membershipIds: [id] } });
    expect(pause).toMatchObject({ status: 'rejected', reason: expect.any(BadRequestException) });
    const result = await expectTransition(id, [['expire', 'active', 'expired', 'MembershipExpired']]);
    expect(result.events[0].payload).toMatchObject({
      memberId: member.id, endDate: dayOffset(-1), expiredAt: result.history[0].occurred_at.toISOString(),
    });
  });

  it('scheduled expiry revalidates the paused state after waiting for a pause', async () => {
    const { id } = await seed({ end_date: dayOffset(-1) });
    const [pause, expiry] = await race(id, () => service.pause(id), () => service.expireDueMemberships({ today: batchDay }));
    expect(pause.status).toBe('fulfilled');
    expect(expiry).toMatchObject({ status: 'fulfilled', value: { membershipIds: [id] } });
    await expectTransition(id, [
      ['pause', 'active', 'paused', 'MembershipPaused'], ['expire', 'paused', 'expired', 'MembershipExpired'],
    ]);
  });

  it('protects an unconsumed due cycle across bounded expiry and restart without extending access (OD-C1B-42)', async () => {
    const protectedCycle = await seed({ end_date: dayOffset(-5), renewal_date: dayOffset(-5) });
    const other = await observer.getRepository(Member).save({
      organization_id: organization.id, branch_id: branch.id, local_id: 40, global_uuid: randomUUID(),
      first_name: 'Other', last_name: 'Fixture',
    });
    const ineligible = await seed({ member_id: other.id, end_date: dayOffset(-4) });
    const before = await state(protectedCycle.id);
    await expect(service.expireDueMemberships({ today: batchDay, limit: 1 })).resolves.toMatchObject({
      scanned: 1, expired: 0,
    });
    await expect(service.expireDueMemberships({ today: batchDay, limit: 1 })).resolves.toMatchObject({
      scanned: 1, membershipIds: [ineligible.id],
    });
    const restarted = new MembershipsService(
      writer.getRepository(Membership), writer.getRepository(MembershipPlan),
      writer.getRepository(MembershipHistory), writer.getRepository(MembershipDiscount),
      writer, {} as TenantContextService, outbox, {} as InvoicesService, {} as PaymentsService,
    );
    await expect(restarted.expireDueMemberships({ today: batchDay, limit: 1 }))
      .resolves.toMatchObject({ scanned: 1, expired: 0 });
    expect(await state(protectedCycle.id)).toEqual(before);
    await expect(restarted.getCheckInEligibility(member.id, organization.id, new Date(`${batchDay}T12:00:00Z`)))
      .resolves.toMatchObject({ eligible: false });
    expect(await observer.getRepository(Payment).countBy({
      organization_id: organization.id,
      idempotency_key: `membership-renewal:${protectedCycle.id}:${protectedCycle.renewal_date}`,
    })).toBe(0);
  });

  it('scheduled expiry does not expire a membership ending on the batch UTC day', async () => {
    const today = dayOffset(0);
    const { id } = await seed({ end_date: today });
    await expect(service.expireDueMemberships({ today })).resolves.toMatchObject({ expired: 0, membershipIds: [] });
    expect(await state(id)).toMatchObject({ membership: { status: 'active' }, history: [], events: [] });
  });

  it('extension first makes the scanned expiry candidate ineligible', async () => {
    const { id } = await seed({ end_date: dayOffset(-1) });
    const [extension, expiry] = await race(id,
      () => service.extend(id, { days: 20, reason: 'Fixture extension', idempotency_key: 'extend-first' }),
      () => service.expireDueMemberships({ today: batchDay }),
    );
    expect(extension).toMatchObject({ status: 'fulfilled', value: { membership: { end_date: dayOffset(19) } } });
    expect(expiry).toMatchObject({ status: 'fulfilled', value: { scanned: 1, expired: 0 } });
    await expectTransition(id, [['extend', 'active', 'active', 'MembershipExtended']]);
  });

  it('expiry first rejects an extension still waiting on the same row', async () => {
    const { id } = await seed({ end_date: dayOffset(-1) });
    const [expiry, extension] = await race(id,
      () => service.expireDueMemberships({ today: batchDay }),
      () => service.extend(id, { days: 20, reason: 'Fixture extension', idempotency_key: 'expire-first' }),
    );
    expect(expiry).toMatchObject({ status: 'fulfilled', value: { membershipIds: [id] } });
    expect(extension).toMatchObject({ status: 'rejected', reason: expect.any(BadRequestException) });
    await expectTransition(id, [['expire', 'active', 'expired', 'MembershipExpired']]);
  });

  async function releaseFixtureLock(lock: QueryRunner) {
    await lock.rollbackTransaction();
    await lock.release();
  }

  it('unfreeze computes the extension from the end date committed by a waiting PATCH', async () => {
    const { id } = await seed({ status: 'frozen', frozen_at: new Date(Date.now() - 2.5 * day) });
    const lock = observer.createQueryRunner();
    await lock.connect();
    await lock.startTransaction();
    let patch: Promise<Membership> | undefined;
    let unfreeze: Promise<Membership> | undefined;
    try {
      await lock.manager.getRepository(Membership).findOneOrFail({
        where: { id }, lock: { mode: 'pessimistic_write' },
      });
      patch = service.update(id, { end_date: dayOffset(40) });
      void patch.catch(() => {});
      await waitForBlockedWriters();
      unfreeze = service.unfreeze(id);
      void unfreeze.catch(() => {});
      await waitForBlockedWriters(2);
    } finally {
      await releaseFixtureLock(lock);
      await Promise.allSettled([patch, unfreeze]);
    }
    await expect(patch).resolves.toBeDefined();
    await expect(unfreeze).resolves.toMatchObject({ status: 'active', end_date: dayOffset(42) });
    const result = await expectTransition(id, [['unfreeze', 'frozen', 'active', 'MembershipFreezeEnded']]);
    expect(result.membership).toMatchObject({ frozen_at: null, end_date: dayOffset(42) });
    expect(result.events[0].payload.actualEndDate).toBe(result.membership.end_date);
  });

  it('PATCH waiting behind unfreeze applies its explicit date without reverting the transition', async () => {
    const { id } = await seed({ status: 'frozen', frozen_at: new Date(Date.now() - 2.5 * day) });
    const [unfreeze, patch] = await race(id, () => service.unfreeze(id), () => service.update(id, { end_date: dayOffset(40) }));
    expect(unfreeze).toMatchObject({ status: 'fulfilled', value: { status: 'active', end_date: dayOffset(32) } });
    expect(patch).toMatchObject({ status: 'fulfilled', value: { status: 'active', end_date: dayOffset(40) } });
    const result = await expectTransition(id, [['unfreeze', 'frozen', 'active', 'MembershipFreezeEnded']]);
    expect(result.membership.end_date).toBe(dayOffset(40));
    expect(result.events[0].payload.actualEndDate).toBe(dayOffset(32));
  });

  it('resume clears pause dates and preserves the scheduled end date', async () => {
    const endDate = dayOffset(30);
    const { id } = await seed({ status: 'paused', end_date: endDate,
      paused_at: new Date(Date.now() - day), pause_end_at: new Date(Date.now() + day),
    });
    await service.resume(id);
    const result = await expectTransition(id, [['resume', 'paused', 'active', 'MembershipResumed']]);
    expect(result.membership).toMatchObject({ paused_at: null, pause_end_at: null, end_date: endDate });
    const payload = result.events[0].payload;
    const remaining = Math.floor((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(String(payload.resumeDate))) / day);
    expect(payload.remainingDays).toBe(remaining);
  });

  const constraints = [
    ['membership update', '"MEMBERSHIPS_MEMBERSHIPS"', 'id', " AND status = 'paused'"],
    ['history persistence', '"MEMBERSHIPS_MEMBERSHIP_HISTORY"', 'membership_id', ''],
    ['outbox persistence', 'shared.outbox', '"correlationId"', ''],
  ] as const;

  it.each(constraints)('rolls back on PostgreSQL rejection at %s and supports retry', async (_, table, column, condition) => {
    const { id } = await seed();
    // These scratch-only CHECK constraints fail the actual SQL statement for
    // this generated fixture. They are absent from the production schema.
    const constraint = 'wp02c_fixture_failure';
    await observer.query(
      `ALTER TABLE ${table} ADD CONSTRAINT ${constraint} CHECK (NOT (${column} = '${id}'${condition})) NOT VALID`,
    );
    try {
      await expect(service.pause(id)).rejects.toMatchObject({
        driverError: { code: '23514', constraint },
      });
      expect(await state(id)).toMatchObject({ membership: { status: 'active', paused_at: null }, history: [], events: [] });
    } finally {
      await observer.query(`ALTER TABLE ${table} DROP CONSTRAINT ${constraint}`);
    }
    await service.pause(id);
    await expectTransition(id, [['pause', 'active', 'paused', 'MembershipPaused']]);
  });

  it('rolls back after the real outbox insert and leaves no dispatchable event', async () => {
    const { id } = await seed();
    const persist = outbox.saveEventEnvelope.bind(outbox);
    jest.spyOn(outbox, 'saveEventEnvelope').mockImplementationOnce(async (...args) => {
      await persist(...args);
      throw new Error('fixture failure after outbox insertion');
    });
    await expect(service.pause(id)).rejects.toThrow('fixture failure after outbox insertion');
    expect(await state(id)).toMatchObject({ membership: { status: 'active', paused_at: null }, history: [], events: [] });
    const worker = new OutboxService(observer.getRepository(OutboxEntity));
    expect(await worker.claimNextBatch(10, 5000, 'wp02c-test')).toEqual([]);
    await service.pause(id);
    await expectTransition(id, [['pause', 'active', 'paused', 'MembershipPaused']]);
  });
});
