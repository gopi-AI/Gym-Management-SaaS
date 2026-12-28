import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { LocalIdCounter } from '../../members/entities/local-id-counter.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { Member } from '../../members/entities/member.entity';
import { LocalIdService } from '../../members/services/local-id.service';
import { MembersService } from '../../members/services/members.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Conversion } from '../entities/conversion.entity';
import { LeadActivity } from '../entities/lead-activity.entity';
import { LeadSource } from '../entities/lead-source.entity';
import { LeadStage } from '../entities/lead-stage.entity';
import { Lead } from '../entities/lead.entity';
import { FollowUp } from '../entities/follow-up.entity';
import { SlaBreach } from '../entities/sla-breach.entity';
import { SlaPolicy } from '../entities/sla-policy.entity';
import { CrmService } from './crm.service';

const database = process.env.DB_DATABASE ?? '';
const baseline = database === 'gym_test_wp02e_baseline';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_wp02e_(baseline|convert|controls)$/.test(database) ? describe : describe.skip;
const index = 'UQ_crm_conversions_org_lead';
const counterIndex = 'IDX_df4350fcf4ad78e1a23d9e386e';
const conflict = { status: 409, message: 'Lead has already been converted' };
const writerName = 'wp02e-writer';
const repositoryTypes = [
  Lead, LeadSource, LeadStage, LeadActivity, Conversion, OutboxEntity, Branch, Member,
  MemberProfile, LocalIdCounter, IdentityUser, IdentityRole, IdentityPermission, IdentityUserRole,
  IdentityRolePermission, IdentityUserOrganization,
];
type Scope = { org: string; branch: string; lead: string };
type Result = Awaited<ReturnType<CrmService['convert']>>;

function barrier() {
  let release!: () => void;
  const reached = new Promise<void>(resolve => { release = resolve; });
  return { reached, release };
}

integration('WP-02E conversion on real PostgreSQL', () => {
  let observer: DataSource;
  let writer: DataSource;
  let module: TestingModule;
  let crm: CrmService;
  let members: MembersService;
  let tenant: TenantContextService;
  let outbox: OutboxService;
  let actor: string;
  let role: IdentityRole;
  let own: Scope;
  let foreign: Scope;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-02E requires a loopback scratch database');
    observer = await new DataSource(AppDataSource.options).initialize();
    writer = await new DataSource({
      ...AppDataSource.options,
      extra: { application_name: writerName, max: 6, statement_timeout: 12000 },
    }).initialize();
    module = await Test.createTestingModule({
      providers: [
        CrmService, MembersService, LocalIdService, OutboxService, IdentityService, TenantContextService,
        { provide: getDataSourceToken(), useValue: writer },
        ...repositoryTypes.map(entity => ({
          provide: getRepositoryToken(entity),
          useValue: writer.getRepository(entity as EntityTarget<ObjectLiteral>),
        })),
      ],
    }).compile();
    crm = module.get(CrmService);
    members = module.get(MembersService);
    tenant = module.get(TenantContextService);
    outbox = module.get(OutboxService);
    role = await observer.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' });
    actor = (await observer.getRepository(IdentityUser).save({
      email: `${randomUUID()}@example.test`, password_hash: 'fixture', first_name: 'CRM', last_name: 'Actor',
    })).id;
  }, 20000);

  async function seedLead(scope: Pick<Scope, 'org' | 'branch'>, fields: Partial<Lead> = {}) {
    return observer.getRepository(Lead).save({
      organization_id: scope.org, branch_id: scope.branch, first_name: 'Original', last_name: 'Fixture',
      status: 'new', email: `${randomUUID()}@example.test`, ...fields,
    });
  }

  async function fixture(): Promise<Scope> {
    const org = (await observer.getRepository(Organization).save({
      name: 'Conversion fixture', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    })).id;
    const branch = (await observer.getRepository(Branch).save({
      organization_id: org, name: 'Fixture branch', address: 'Fixture street', phone: '5550100', is_active: true,
    })).id;
    const lead = (await seedLead({ org, branch })).id;
    await observer.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: role.id, is_active: true,
    });
    return { org, branch, lead };
  }

  beforeEach(async () => {
    own = await fixture();
    foreign = await fixture();
  }, 15000);

  afterEach(() => { jest.restoreAllMocks(); });
  afterAll(async () => {
    await module?.close();
    if (writer?.isInitialized) await writer.destroy();
    if (observer?.isInitialized) await observer.destroy();
  });

  const context = <T>(run: () => Promise<T>, org = own.org) =>
    tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, run);
  const convert = (id = own.lead, org = own.org) => context(() => crm.convert(id), org);
  const patch = (dto: { first_name?: string; status?: string }, id = own.lead) =>
    context(() => crm.update(id, dto));
  const counter = (org = own.org) =>
    observer.getRepository(LocalIdCounter).insert({ organization_id: org, last_local_id: 7 });

  async function state(org = own.org) {
    const where = { organization_id: org };
    const [leads, links, records, counters, events] = await Promise.all([
      observer.getRepository(Lead).find({ where, order: { id: 'ASC' } }),
      observer.getRepository(Conversion).find({ where, order: { id: 'ASC' } }),
      observer.getRepository(Member).find({ where, order: { id: 'ASC' } }),
      observer.getRepository(LocalIdCounter).findBy(where),
      observer.query('SELECT "eventType", "correlationId", payload::jsonb AS envelope FROM shared.outbox WHERE payload::jsonb->>\'organizationId\' = $1 ORDER BY id', [org]),
    ]);
    return {
      leads, links, records, localId: counters[0]?.last_local_id,
      events: events as { eventType: string; correlationId: string; envelope: unknown }[],
    };
  }

  async function assertCommitted(count: number, localId: number, org = own.org) {
    const result = await state(org);
    expect(result.links).toHaveLength(count);
    expect(result.records).toHaveLength(count);
    expect(result.localId).toBe(localId);
    expect(result.events.filter(event => event.eventType === 'MEMBER_CREATED')).toHaveLength(count);
    expect(result.events.filter(event => event.eventType === 'MemberConverted')).toHaveLength(count);
    for (const link of result.links) {
      const record = result.records.find(item => item.id === link.member_id)!;
      expect(link.membership_id).toBeNull();
      expect(result.leads.find(lead => lead.id === link.lead_id)).toMatchObject({
        organization_id: org, status: 'converted', member_id: record.id,
      });
      expect(result.events).toContainEqual(expect.objectContaining({
        eventType: 'MEMBER_CREATED', correlationId: record.global_uuid,
        envelope: expect.objectContaining({
          eventVersion: 'v1', organizationId: org, payload: { memberId: record.id, localId: record.local_id, organizationId: org },
        }),
      }));
      expect(result.events).toContainEqual(expect.objectContaining({
        eventType: 'MemberConverted', correlationId: link.id,
        envelope: expect.objectContaining({
          eventVersion: 'v1', organizationId: org, payload: { lead_id: link.lead_id, member_id: record.id, organization_id: org },
        }),
      }));
    }
    return result;
  }

  async function waitForBlocked(query: string, count = 1) {
    const deadline = Date.now() + 6500;
    do {
      const [row] = await observer.query(
        'SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = $1 AND query LIKE $2 AND cardinality(pg_blocking_pids(pid)) > 0',
        [writerName, `%${query}%`],
      );
      if (row.n >= count) return;
      await delay(12);
    } while (Date.now() < deadline);
    throw new Error(`Expected ${count} PostgreSQL waiters for ${query}`);
  }

  async function holdCounter(mode: 'row' | 'table') {
    const lock = observer.createQueryRunner();
    await lock.connect();
    await lock.startTransaction();
    if (mode === 'table') {
      await lock.query('LOCK TABLE "MEMBERS_LOCAL_ID_COUNTERS" IN SHARE MODE');
    } else {
      await lock.manager.getRepository(LocalIdCounter).findOneOrFail({
        where: { organization_id: own.org }, lock: { mode: 'pessimistic_write' },
      });
    }
    return async () => {
      await lock.rollbackTransaction();
      await lock.release();
    };
  }

  function pauseEvent(eventType: string, fail?: boolean) {
    const entered = barrier();
    const resume = barrier();
    const original = outbox.saveEventEnvelope.bind(outbox);
    let parked = false;
    const hook = jest.spyOn(outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      const saved = await original(...args);
      if (!parked && args[0] === eventType) {
        parked = true;
        entered.release();
        await resume.reached;
        if (fail) throw new Error('Fixture failure after outbox insert');
      }
      return saved;
    });
    return { entered, resume, hook };
  }

  if (baseline) {
    it('same lead, warm counter: both eligibility checks pass and the loser gets the raw index error', async () => {
      await counter();
      const before = await state();
      const release = await holdCounter('row');
      const first = convert();
      const second = convert();
      const settled = Promise.allSettled([first, second]);
      try {
        await waitForBlocked('MEMBERS_LOCAL_ID_COUNTERS', 2);
        expect(await state()).toEqual(before);
      } finally {
        await release();
      }
      const outcomes = await settled;
      expect(outcomes.filter(item => item.status === 'fulfilled')).toHaveLength(1);
      expect(outcomes.find(item => item.status === 'rejected')).toMatchObject({
        reason: { driverError: { code: '23505', constraint: index } },
      });
      await assertCommitted(1, 8);
      console.info('Warm baseline: two blocked counter readers; one success; raw conversion 23505; counter 7 to 8; one member, one link, two events');
    });

    it('baseline conversion consumes stale lead details after a committed qualification edit', async () => {
      await counter();
      const release = await holdCounter('row');
      const pending = convert();
      void pending.catch(() => {});
      try {
        await waitForBlocked('MEMBERS_LOCAL_ID_COUNTERS');
        await expect(patch({ first_name: 'Authoritative', status: 'qualified' })).resolves.toMatchObject({
          first_name: 'Authoritative', status: 'qualified',
        });
        expect((await state()).leads[0].first_name).toBe('Authoritative');
      } finally {
        await release();
      }
      const converted = await pending;
      expect(converted.member.first_name).toBe('Original');
      const committed = await assertCommitted(1, 8);
      expect(committed.events.filter(event => event.eventType === 'LeadQualified')).toHaveLength(1);
      console.info('Baseline stale input', { member: converted.member.first_name, lead: committed.leads[0].first_name,
        finalStatus: committed.leads[0].status, eventTypes: committed.events.map(event => event.eventType).sort() });
    });

    it('baseline PATCH can manufacture converted status and subsequently demote a real conversion', async () => {
      const forged = await seedLead(own);
      await expect(patch({ status: 'converted' }, forged.id)).resolves.toMatchObject({ status: 'converted', member_id: null });
      const genuine = await convert();
      await expect(patch({ status: 'qualified' })).resolves.toMatchObject({ status: 'qualified', member_id: genuine.member.id });
      const result = await state();
      expect(result.links).toHaveLength(1);
      expect(result.links[0].lead_id).toBe(own.lead);
      expect(result.records).toHaveLength(1);
      console.info('Baseline PATCH: converted without link, and qualified with original conversion link and member retained');
    });

    it('distinct leads, cold counter: both first inserts wait and one gets the counter index error', async () => {
      const other = await seedLead(own);
      const release = await holdCounter('table');
      const results = Promise.allSettled([convert(), convert(other.id)]);
      try {
        await waitForBlocked('INSERT INTO "MEMBERS_LOCAL_ID_COUNTERS"', 2);
      } finally {
        await release();
      }
      const outcomes = await results;
      expect(outcomes.filter(item => item.status === 'fulfilled')).toHaveLength(1);
      expect(outcomes.find(item => item.status === 'rejected')).toMatchObject({
        reason: { driverError: { code: '23505', constraint: counterIndex } },
      });
      await assertCommitted(1, 1);
      console.info('Cold baseline: two first counter inserts; one success; raw counter 23505; counter 1; one member, one link, two events');
    });
    return;
  }

  it.each(['new', 'contacted', 'qualified', 'lost'])('converts a legitimate %s lead and preserves repeat semantics', async status => {
    await observer.getRepository(Lead).update({ id: own.lead }, { status });
    const result = await convert();
    expect(result.lead).toMatchObject({ status: 'converted', member_id: result.member.id });
    const committed = await assertCommitted(1, 1);
    await expect(convert()).rejects.toMatchObject(conflict);
    await expect(context(() => crm.findOne(own.lead))).resolves.toMatchObject({ member_id: result.member.id });
    await expect(context(() => members.findOne(result.member.id))).resolves.toMatchObject({ local_id: 1 });
    expect(await state()).toEqual(committed);
  });

  it.each([true, false])('serializes same-lead conversion and commit/rollback handoff (commit=%s)', async commit => {
    await counter();
    const before = await state();
    const { entered, resume } = pauseEvent('MemberConverted', !commit);
    const first = convert();
    void first.catch(() => {});
    let second: Promise<Result> | undefined;
    try {
      await Promise.race([entered.reached, first.then(() => { throw new Error('Missing conversion event'); })]);
      expect(await state()).toEqual(before);
      second = convert();
      void second.catch(() => {});
      await waitForBlocked('FOR NO KEY UPDATE');
    } finally {
      resume.release();
      await Promise.allSettled([first, second]);
    }
    if (commit) {
      await expect(first).resolves.toHaveProperty('member.id');
      await expect(second).rejects.toMatchObject(conflict);
    } else {
      await expect(first).rejects.toThrow('Fixture failure after outbox insert');
      await expect(second).resolves.toHaveProperty('member.id');
    }
    await assertCommitted(1, 8);
  });

  it.each([false, true])('uses the edit that commits first (qualify=%s)', async qualify => {
    const blocker = observer.createQueryRunner();
    await blocker.connect();
    await blocker.startTransaction();
    await blocker.manager.getRepository(Lead).findOneOrFail({
      where: { id: own.lead }, lock: { mode: 'pessimistic_write' },
    });
    const editing = patch({ first_name: 'Authoritative', ...(qualify ? { status: 'qualified' } : {}) });
    void editing.catch(() => {});
    let converting: Promise<Result> | undefined;
    try {
      await waitForBlocked('FOR UPDATE');
      converting = convert();
      void converting.catch(() => {});
      await waitForBlocked('FOR NO KEY UPDATE');
    } finally {
      await blocker.rollbackTransaction();
      await blocker.release();
      await Promise.allSettled([editing, converting]);
    }
    await expect(editing).resolves.toMatchObject({ first_name: 'Authoritative' });
    await expect(converting).resolves.toMatchObject({ member: { first_name: 'Authoritative' } });
    const result = await assertCommitted(1, 1);
    expect(result.events.filter(event => event.eventType === 'LeadQualified')).toHaveLength(qualify ? 1 : 0);
  });

  it.each([false, true])('validates a PATCH waiting behind conversion (status edit=%s)', async statusEdit => {
    const { entered, resume } = pauseEvent('MemberConverted');
    const first = convert();
    void first.catch(() => {});
    let editing: Promise<Lead> | undefined;
    try {
      await Promise.race([entered.reached, first.then(() => { throw new Error('Missing conversion event'); })]);
      editing = patch(statusEdit ? { status: 'qualified', first_name: 'Forbidden' } : { first_name: 'Later' });
      void editing.catch(() => {});
      await waitForBlocked('FOR UPDATE');
    } finally {
      resume.release();
      await Promise.allSettled([first, editing]);
    }
    await expect(first).resolves.toHaveProperty('member.id');
    if (statusEdit) await expect(editing).rejects.toMatchObject({ status: 409 });
    else await expect(editing).resolves.toMatchObject({ status: 'converted', first_name: 'Later' });
    const result = await assertCommitted(1, 1);
    expect(result.records[0].first_name).toBe('Original');
    expect(result.leads[0].first_name).toBe(statusEdit ? 'Original' : 'Later');
    expect(result.events).toHaveLength(2);
  });

  it('refuses manufacturing and clearing converted status and allows an unchanged converted status', async () => {
    const before = await state();
    await expect(patch({ status: 'converted', first_name: 'Forbidden' })).rejects.toMatchObject({ status: 409 });
    expect(await state()).toEqual(before);
    await convert();
    const committed = await state();
    await expect(patch({ status: 'lost', first_name: 'Forbidden' })).rejects.toMatchObject({ status: 409 });
    expect(await state()).toEqual(committed);
    await expect(patch({ status: 'converted', first_name: 'Permitted' }))
      .resolves.toMatchObject({ status: 'converted', first_name: 'Permitted' });
    expect((await state()).records).toEqual(committed.records);
    expect((await state()).events).toEqual(committed.events);
  });

  it.each(['status-only', 'reference-only', 'link-only', 'missing-member', 'inactive-member'])(
    'protects the historical %s fixture without repair or member disclosure', async kind => {
      const memberId = randomUUID();
      if (kind === 'status-only' || kind === 'missing-member') {
        await observer.getRepository(Lead).update({ id: own.lead }, { status: 'converted', ...(kind === 'missing-member' ? { member_id: memberId } : {}) });
      }
      if (kind === 'reference-only') await observer.getRepository(Lead).update({ id: own.lead }, { member_id: memberId });
      if (kind === 'link-only' || kind === 'missing-member') {
        await observer.getRepository(Conversion).insert({ organization_id: own.org, lead_id: own.lead, member_id: memberId });
      }
      if (kind === 'inactive-member') {
        const row = await convert();
        await observer.getRepository(Member).update({ id: row.member.id }, { is_active: false });
      }
      const before = await state();
      await expect(convert()).rejects.toMatchObject(conflict);
      const target = before.leads[0].status === 'converted' ? 'qualified' : 'lost';
      await expect(patch({ status: target })).rejects.toMatchObject({ status: 409 });
      expect(await state()).toEqual(before);
      await expect(patch({ first_name: 'Allowed', status: before.leads[0].status }))
        .resolves.toMatchObject({ first_name: 'Allowed', status: before.leads[0].status });
      const after = await state();
      expect({ ...after, leads: before.leads }).toEqual(before);
    },
  );

  it('uses independent organization counters and rejects foreign conversion and replay', async () => {
    const otherBefore = await state(foreign.org);
    await expect(convert(foreign.lead)).rejects.toMatchObject({ status: 404 });
    expect(await state(foreign.org)).toEqual(otherBefore);
    await Promise.all([convert(), convert(foreign.lead, foreign.org)]);
    const committed = await assertCommitted(1, 1);
    await assertCommitted(1, 1, foreign.org);
    await expect(convert(own.lead, foreign.org)).rejects.toMatchObject({ status: 404 });
    expect(await state()).toEqual(committed);
  });

  it.each([false, true])('converts independent leads concurrently (warm counter=%s)', async warm => {
    if (warm) await counter();
    const other = await seedLead(own);
    const release = await holdCounter(warm ? 'row' : 'table');
    const pair = Promise.allSettled([convert(), convert(other.id)]);
    try {
      await waitForBlocked('MEMBERS_LOCAL_ID_COUNTERS', 2);
    } finally {
      await release();
    }
    const outcomes = await pair;
    expect(outcomes.map(item => item.status)).toEqual(['fulfilled', 'fulfilled']);
    const result = await assertCommitted(2, warm ? 9 : 2);
    expect(result.records.map(row => row.local_id).sort()).toEqual(warm ? [8, 9] : [1, 2]);
  });

  it('serializes cold initialization against standalone member creation', async () => {
    const release = await holdCounter('table');
    const pair = Promise.allSettled([
      convert(),
      context(() => members.create({ first_name: 'Standalone', last_name: 'Fixture', branch_id: own.branch })),
    ]);
    try {
      await waitForBlocked('MEMBERS_LOCAL_ID_COUNTERS', 2);
    } finally {
      await release();
    }
    expect((await pair).map(item => item.status)).toEqual(['fulfilled', 'fulfilled']);
    const result = await state();
    expect(result.localId).toBe(2);
    expect(result.records.map(item => item.local_id).sort()).toEqual([1, 2]);
    expect(result.links).toHaveLength(1);
    expect(result.events.filter(row => row.eventType === 'MEMBER_CREATED')).toHaveLength(2);
  });

  it.each(['inactive', 'foreign'])('refuses the %s lead branch', async kind => {
    if (kind === 'inactive') await observer.getRepository(Branch).update({ id: own.branch }, { is_active: false });
    else await observer.getRepository(Lead).update({ id: own.lead }, { branch_id: foreign.branch });
    const before = await state();
    await expect(convert()).rejects.toMatchObject({ status: 400, message: 'Branch does not belong to the authorized organization' });
    expect(await state()).toEqual(before);
  });

  it('preserves the active contact refusal without associating the existing member', async () => {
    const lead = await observer.getRepository(Lead).findOneByOrFail({ id: own.lead });
    await context(() => members.create({ branch_id: own.branch, first_name: 'Existing', last_name: 'Fixture', email: lead.email! }));
    const before = await state();
    await expect(convert()).rejects.toMatchObject({ status: 400, message: 'A member with this email or phone already exists in the organization' });
    expect(await state()).toEqual(before);
  });

  it('permits activity, follow-up and SLA FK writes while conversion holds the lead lock', async () => {
    const { entered, resume } = pauseEvent('MemberConverted');
    const pending = convert();
    void pending.catch(() => {});
    try {
      await Promise.race([entered.reached, pending.then(() => { throw new Error('Missing conversion event'); })]);
      await context(() => crm.addActivity(own.lead, { activity_type: 'call' }));
      await observer.getRepository(FollowUp).insert({
        organization_id: own.org, lead_id: own.lead, follow_up_date: new Date(),
      });
      const policy = await observer.getRepository(SlaPolicy).save({
        organization_id: own.org, name: 'Fixture policy',
        first_response_hours: 1, follow_up_interval_hours: 2, escalation_after_hours: 3,
      });
      await observer.getRepository(SlaBreach).insert({
        organization_id: own.org, lead_id: own.lead, sla_policy_id: policy.id, breach_type: 'first_response', breached_at: new Date(),
      });
    } finally {
      resume.release();
      await pending;
    }
    await assertCommitted(1, 1);
  }, 16000);

  it('the published unique index refuses an independent duplicate link', async () => {
    const { conversion } = await convert();
    await expect(observer.getRepository(Conversion).insert({
      organization_id: own.org, lead_id: own.lead, member_id: conversion.member_id,
    })).rejects.toMatchObject({ driverError: { code: '23505', constraint: index } });
    const [metadata] = await observer.query(
      'SELECT indexdef FROM pg_indexes WHERE schemaname = \'public\' AND indexname = $1', [index],
    );
    expect(metadata.indexdef).toMatch(/CREATE UNIQUE INDEX.*\(organization_id, lead_id\)$/);
    await assertCommitted(1, 1);
  });

  it.each([index, counterIndex, 'unrelated_check'])('maps constraint %s only when approved', async constraint => {
    const before = await state();
    const code = constraint === 'unrelated_check' ? '23514' : '23505';
    // The fixture-local trigger forces a real driver error at link persistence.
    await observer.query(`CREATE FUNCTION wp02e_conflict() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'WP-02E fixture conflict' USING ERRCODE = '${code}', CONSTRAINT = '${constraint}'; END $$;
      CREATE TRIGGER wp02e_conflict BEFORE INSERT ON "CRM_CONVERSIONS" FOR EACH ROW EXECUTE FUNCTION wp02e_conflict()`);
    try {
      const rejected = expect(convert()).rejects;
      await rejected.toMatchObject(constraint === index ? conflict : { driverError: { code, constraint } });
      expect(await state()).toEqual(before);
    } finally {
      await observer.query('DROP TRIGGER wp02e_conflict ON "CRM_CONVERSIONS"; DROP FUNCTION wp02e_conflict()');
    }
    await convert();
    await assertCommitted(1, 1);
  });

  it('rolls back dependent writes if the conditional lead update affects no rows', async () => {
    const before = await state();
    await observer.query(`CREATE FUNCTION wp02e_no_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$;
      CREATE TRIGGER wp02e_no_update BEFORE UPDATE ON "CRM_LEADS" FOR EACH ROW EXECUTE FUNCTION wp02e_no_update()`);
    try {
      await expect(convert()).rejects.toMatchObject(conflict);
      expect(await state()).toEqual(before);
    } finally {
      await observer.query('DROP TRIGGER wp02e_no_update ON "CRM_LEADS"; DROP FUNCTION wp02e_no_update()');
    }
    await convert();
    await assertCommitted(1, 1);
  });
});
