import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Member } from '../../members/entities/member.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { LocalIdCounter } from '../../members/entities/local-id-counter.entity';
import { LocalIdService } from '../../members/services/local-id.service';
import { MembersService } from '../../members/services/members.service';
import { InventoryItem } from '../../inventory/entities/inventory-item.entity';
import { InventoryLot } from '../../inventory/entities/inventory-lot.entity';
import { InventoryPurchaseOrder } from '../../inventory/entities/inventory-purchase-order.entity';
import { InventoryPurchaseOrderItem } from '../../inventory/entities/inventory-purchase-order-item.entity';
import { InventorySupplier } from '../../inventory/entities/inventory-supplier.entity';
import { InventoryTransaction } from '../../inventory/entities/inventory-transaction.entity';
import { InventoryService } from '../../inventory/services/inventory.service';
import { INVENTORY_EVENT_TYPES } from '../../inventory/inventory.constants';
import { EventHandlerRegistry } from '../../shared/event-handler/event-handler.registry';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxPoller } from '../../shared/outbox/outbox.poller';
import { OutboxEventEnvelope, OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Lead } from '../entities/lead.entity';
import { LeadSource } from '../entities/lead-source.entity';
import { LeadStage } from '../entities/lead-stage.entity';
import { LeadActivity } from '../entities/lead-activity.entity';
import { Conversion } from '../entities/conversion.entity';
import { CRM_EVENT_TYPES } from '../crm.constants';
import { CrmService } from './crm.service';

const integration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;

type Operation = 'INSERT' | 'UPDATE';
type Scope = { org: string; branch: string; lead: string; source: string; stage: string };
type ConversionResult = { lead: Lead; member: Member; conversion: Conversion };
type Result = Lead | LeadActivity | InventoryItem | ConversionResult;
const paths = [
  { name: 'lead creation', event: CRM_EVENT_TYPES.LEAD_CREATED, table: 'CRM_LEADS', operation: 'INSERT' },
  { name: 'lead qualification', event: CRM_EVENT_TYPES.LEAD_QUALIFIED, table: 'CRM_LEADS', operation: 'UPDATE' },
  { name: 'activity creation', event: CRM_EVENT_TYPES.LEAD_CONTACTED, table: 'CRM_LEAD_ACTIVITIES', operation: 'INSERT' },
  { name: 'lead conversion', event: CRM_EVENT_TYPES.MEMBER_CONVERTED, table: 'CRM_LEADS', operation: 'UPDATE' },
  { name: 'inventory item creation', event: INVENTORY_EVENT_TYPES.ITEM_CREATED, table: 'INVENTORY_ITEMS', operation: 'INSERT' },
] as const;
type Path = typeof paths[number];

const businessTables = [
  'CRM_CONVERSIONS', 'CRM_LEAD_ACTIVITIES', 'CRM_LEADS',
  'CRM_LEAD_SOURCES', 'CRM_LEAD_STAGES', 'INVENTORY_ITEMS', 'MEMBERS_MEMBERS', 'MEMBERS_LOCAL_ID_COUNTERS',
];
const repositoryTypes = [
  Lead, LeadSource, LeadStage, LeadActivity, Conversion, OutboxEntity, Branch, Member,
  MemberProfile, LocalIdCounter, IdentityUser, IdentityRole, IdentityPermission, IdentityUserRole,
  IdentityRolePermission, IdentityUserOrganization, InventoryItem, InventoryLot, InventoryTransaction,
  InventorySupplier, InventoryPurchaseOrder, InventoryPurchaseOrderItem,
];

integration('WP-02B transactional publication on PostgreSQL', () => {
  let observer: DataSource;
  let module: TestingModule;
  let crm: CrmService;
  let inventory: InventoryService;
  let tenant: TenantContextService;
  let outbox: OutboxService;
  let actor: string;
  let own: Scope;
  let foreign: Scope;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' ||
        !/^gym_test_wp02b_atomic(?:_[a-f0-9]{24})?$/.test(process.env.DB_DATABASE ?? '')) {
      throw new Error('WP-02B requires the dedicated loopback database gym_test_wp02b_atomic');
    }
    // A single writer connection exposes accidental ambient queries in an
    // outer transaction. Worker and observer use a separate connection pool.
    if (process.env.WP02B_ONE_CONNECTION === '1') {
      AppDataSource.setOptions({ extra: { max: 1, connectionTimeoutMillis: 2000 } });
    }
    await AppDataSource.initialize();
    observer = await new DataSource({ ...AppDataSource.options, extra: { max: 5 } }).initialize();
    module = await Test.createTestingModule({
      providers: [
        CrmService, InventoryService, MembersService, LocalIdService, OutboxService,
        IdentityService, TenantContextService,
        { provide: getDataSourceToken(), useValue: AppDataSource },
        ...repositoryTypes.map(entity => ({
          provide: getRepositoryToken(entity),
          useValue: AppDataSource.getRepository(entity as EntityTarget<ObjectLiteral>),
        })),
      ],
    }).compile();
    crm = module.get(CrmService);
    inventory = module.get(InventoryService);
    tenant = module.get(TenantContextService);
    outbox = new OutboxService(observer.getRepository(OutboxEntity));
  }, 15000);

  afterAll(async () => {
    await module?.close();
    if (observer?.isInitialized) await observer.destroy();
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  });

  async function seedScope(manager: EntityManager): Promise<Scope> {
    const org = await manager.getRepository(Organization).save({
      name: 'WP-02B fixture', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    const branch = await manager.getRepository(Branch).save({
      organization_id: org.id, name: 'Fixture', address: 'Fixture street', phone: '5550100',
    });
    const lead = await manager.getRepository(Lead).save({
      organization_id: org.id, branch_id: branch.id, first_name: 'Existing', last_name: 'Fixture', status: 'new',
    });
    const source = await manager.getRepository(LeadSource).save({ organization_id: org.id, name: 'Fixture source' });
    const stage = await manager.getRepository(LeadStage).save({
      organization_id: org.id, name: 'Fixture stage', key: 'fixture', sort_order: 1,
    });
    await manager.getRepository(LocalIdCounter).insert({ organization_id: org.id, last_local_id: 7 });
    return { org: org.id, branch: branch.id, lead: lead.id, source: source.id, stage: stage.id };
  }

  beforeEach(async () => {
    await observer.transaction(async manager => {
      own = await seedScope(manager);
      foreign = await seedScope(manager);
      const user = await manager.getRepository(IdentityUser).save({
        email: `${randomUUID()}@example.test`, password_hash: 'fixture', first_name: 'Synthetic', last_name: 'Actor',
      });
      actor = user.id;
      const role = await manager.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' });
      await manager.getRepository(IdentityUserOrganization).insert({
        user_id: actor, organization_id: own.org, role_id: role.id, is_active: true,
      });
    });
  }, 15000);

  afterEach(async () => {
    if (!own || !foreign) return;
    const args = [[own.org, foreign.org]];
    await observer.transaction(async manager => {
      await manager.query('DELETE FROM shared.outbox WHERE payload::jsonb->>\'organizationId\' = ANY($1)', args);
      for (const table of businessTables) {
        await manager.query(`DELETE FROM "${table}" WHERE organization_id = ANY($1)`, args);
      }
      await manager.query('DELETE FROM "IDENTITY_USER_ORGANIZATIONS" WHERE user_id = $1', [actor]);
      await manager.query('DELETE FROM "IDENTITY_USERS" WHERE id = $1', [actor]);
      await manager.query('DELETE FROM "TENANCY_BRANCHES" WHERE organization_id = ANY($1)', args);
      await manager.query('DELETE FROM "TENANCY_ORGANIZATIONS" WHERE id = ANY($1)', args);
    });
  }, 15000);

  function run(path: Path, subject: Scope = own, requested = own.org): Promise<Result> {
    return tenant.runWithContext({ userId: actor, requestedOrganizationId: requested }, () => {
      switch (path.name) {
        case 'lead creation':
          return crm.create({ branch_id: subject.branch, first_name: 'Created', last_name: 'Fixture' });
        case 'lead qualification':
          return crm.update(subject.lead, { status: 'qualified', first_name: 'Qualified', source_id: subject.source, stage_id: subject.stage });
        case 'activity creation':
          return crm.addActivity(subject.lead, { activity_type: 'call', notes: 'Fixture contact' });
        case 'lead conversion':
          return crm.convert(subject.lead);
        case 'inventory item creation':
          return inventory.createItem({ branch_id: subject.branch, name: 'Fixture item', sku: 'WP02B-SKU', selling_price: 1.25 });
      }
    });
  }

  async function snapshot() {
    const subselects = businessTables.map(table => `(SELECT to_jsonb(array_agg(to_jsonb(t) ORDER BY id)) FROM "${table}" t WHERE organization_id = ANY($1::uuid[])) AS "${table}"`);
    const [row] = await observer.query(`SELECT ${subselects.join(',')},
      (SELECT to_jsonb(array_agg(to_jsonb(o) ORDER BY id)) FROM shared.outbox o
       WHERE payload::jsonb->>'organizationId' = ANY($1::uuid[]::text[])) AS events
    `, [[own.org, foreign.org]]);
    return row;
  }

  async function events(scope = own) {
    const rows: { id: string; eventType: string; correlationId: string; envelope: OutboxEventEnvelope }[] =
      await observer.query(`SELECT id, "eventType", "correlationId", payload::jsonb AS envelope FROM shared.outbox
                            WHERE payload::jsonb->>'organizationId' = $1 ORDER BY "eventType"`, [scope.org]);
    return rows;
  }

  async function installTrigger(table: string, definition: string, body: string, predicate = '', deferred = false) {
    await observer.query(`
      CREATE FUNCTION wp02b_fixture_gate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        ${body}
        RETURN NEW;
      END $$;
      CREATE ${definition} ON ${table} ${deferred ? 'DEFERRABLE INITIALLY DEFERRED' : ''} FOR EACH ROW ${predicate} EXECUTE FUNCTION wp02b_fixture_gate()
    `);
    return () => observer.query(`DROP TRIGGER wp02b_fixture ON ${table}; DROP FUNCTION wp02b_fixture_gate()`);
  }

  const injected = "RAISE EXCEPTION 'WP02B intentional persistence failure';";
  const matchEvent = (event: string) => `WHEN (NEW."eventType" = '${event}')`;

  async function assertFailed(path: Path, table: string, trigger: string, predicate = '', deferred = false, body = injected) {
    const before = await snapshot();
    const cleanup = await installTrigger(table, trigger, body, predicate, deferred);
    try {
      await expect(run(path)).rejects.toThrow('WP02B intentional persistence failure');
      expect(await snapshot()).toEqual(before);
      expect(await outbox.claimNextBatch(10, 60000, 'wp02b-rollback-observer')).toEqual([]);
    } finally { await cleanup(); }
  }

  describe.each(paths)('$name', path => {
    it('commits the expected business row and exact event identity once', async () => {
      const result = await run(path);
      const rows = await events();
      expect(rows).toHaveLength(path.name === 'lead conversion' ? 2 : 1);
      const row = rows.find(item => item.eventType === path.event)!;
      expect(row.envelope).toMatchObject({
        eventType: path.event, eventVersion: 'v1', organizationId: own.org, correlationId: row.correlationId,
        eventId: expect.stringMatching(/^[0-9a-f-]{36}$/), occurredAt: expect.any(String),
      });
      expect(row.envelope.causationId).toBeUndefined();
      switch (path.name) {
        case 'lead creation': {
          const lead = await observer.getRepository(Lead).findOneByOrFail({ id: (result as Lead).id, organization_id: own.org });
          expect(row.envelope.payload).toMatchObject({ leadId: lead.id, organizationId: own.org, branchId: own.branch, status: 'new' });
          break;
        }
        case 'lead qualification': {
          const lead = await observer.getRepository(Lead).findOneByOrFail({ id: own.lead, organization_id: own.org });
          expect(lead).toMatchObject({ status: 'qualified', source_id: own.source, stage_id: own.stage });
          expect(row.envelope.payload).toEqual({ leadId: lead.id, organizationId: own.org, stage: 'qualified', qualifiedAt: expect.any(String) });
          break;
        }
        case 'activity creation': {
          const activity = await observer.getRepository(LeadActivity).findOneByOrFail({ id: (result as LeadActivity).id, organization_id: own.org });
          expect(activity).toMatchObject({ created_by: actor, lead_id: own.lead, notes: 'Fixture contact' });
          expect(row.envelope.payload).toEqual({
            leadId: own.lead, organizationId: own.org, activityId: activity.id, activityType: 'call', occurredAt: activity.occurred_at.toISOString(),
          });
          expect((await observer.getRepository(Lead).findOneByOrFail({ id: own.lead })).status).toBe('new');
          break;
        }
        case 'lead conversion': {
          const { member, conversion } = result as ConversionResult;
          expect(await observer.getRepository(Member).findOneByOrFail({ id: member.id, organization_id: own.org })).toMatchObject({ local_id: 8, branch_id: own.branch });
          expect(await observer.getRepository(Lead).findOneByOrFail({ id: own.lead })).toMatchObject({ member_id: member.id, status: 'converted' });
          expect(await observer.getRepository(Conversion).findOneByOrFail({ id: conversion.id })).toMatchObject({ lead_id: own.lead, member_id: member.id, membership_id: null });
          expect(await observer.getRepository(LocalIdCounter).findOneByOrFail({ organization_id: own.org })).toMatchObject({ last_local_id: 8 });
          expect(row.envelope.payload).toEqual({ lead_id: own.lead, member_id: member.id, organization_id: own.org });
          expect(row.envelope.correlationId).toBe(conversion.id);
          const created = rows.find(item => item.eventType === 'MEMBER_CREATED')!;
          expect(created.envelope).toMatchObject({ eventVersion: 'v1', organizationId: own.org, correlationId: member.global_uuid,
            payload: { memberId: member.id, organizationId: own.org, localId: 8 } });
          break;
        }
        case 'inventory item creation': {
          const item = await observer.getRepository(InventoryItem).findOneByOrFail({ id: (result as InventoryItem).id, organization_id: own.org });
          expect(item).toMatchObject({ branch_id: own.branch, selling_price: '1.25' });
          expect(row.envelope.payload).toEqual({
            inventoryItemId: item.id, organizationId: own.org, branchId: own.branch, name: item.name, sku: item.sku,
          });
          break;
        }
      }
    }, 15000);

    it('rolls back after business persistence failure', async () => {
      await assertFailed(path, `"${path.table}"`, `TRIGGER wp02b_fixture AFTER ${path.operation}`);
    }, 15000);

    it('rolls back after outbox persistence failure', async () => {
      await assertFailed(path, 'shared.outbox', 'TRIGGER wp02b_fixture BEFORE INSERT', matchEvent(path.event));
    }, 15000);

    it('rolls back after the event was inserted but before commit', async () => {
      // At commit, the trigger can see its own transaction's new envelope.
      // A variant using an ambient outbox writer leaves that envelope committed.
      const afterEvent = `
        IF NOT EXISTS (SELECT 1 FROM shared.outbox
          WHERE "eventType" = '${path.event}' AND payload::jsonb->>'organizationId' = NEW.organization_id::text)
        THEN RAISE EXCEPTION 'WP02B fixture did not reach the outgoing event'; END IF;
        ${injected}
      `;
      await assertFailed(path, `"${path.table}"`, `CONSTRAINT TRIGGER wp02b_fixture AFTER ${path.operation}`,
        '', true, afterEvent);
    }, 15000);

    it('keeps business and worker visibility together across commit', async () => {
      const gate = observer.createQueryRunner();
      await gate.connect();
      const key = 2026120582;
      await gate.query('SELECT pg_advisory_lock($1)', [key]);
      const [{ pid }] = await gate.query('SELECT pg_backend_pid() AS pid');
      const before = await snapshot();
      const cleanup = await installTrigger('shared.outbox', 'TRIGGER wp02b_fixture AFTER INSERT',
        `PERFORM pg_advisory_xact_lock(${key});`, matchEvent(path.event));
      const registry = new EventHandlerRegistry();
      const delivered: string[] = [];
      registry.register(path.event, 'v1', async envelope => { delivered.push(envelope.eventId); });
      const worker = new OutboxPoller(outbox, registry);
      const action = run(path);
      // Keep the rollback or commit result observed while independent sessions read.
      void action.catch(() => undefined);
      try {
        const deadline = Date.now() + 5000;
        let blocked = false;
        while (!blocked && Date.now() < deadline) {
          const [row] = await observer.query(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))) AS blocked`, [pid]);
          blocked = row.blocked;
        }
        expect(blocked).toBe(true);
        expect(await snapshot()).toEqual(before);
        expect(await worker.processPendingEvents('wp02b-visibility-before')).toBe(0);
        expect(delivered).toEqual([]);
      } finally {
        await gate.query('SELECT pg_advisory_unlock($1)', [key]);
        await gate.release();
        try { await action; } finally { await cleanup(); }
      }
      expect(await snapshot()).not.toEqual(before);
      const outgoing = (await events()).find(row => row.eventType === path.event)!;
      expect(await worker.processPendingEvents('wp02b-visibility-after')).toBe(path.name === 'lead conversion' ? 2 : 1);
      expect(delivered).toEqual([outgoing.envelope.eventId]);
    }, 15000);

    it('denies foreign resources and unauthorized tenant requests with zero effects', async () => {
      const before = await snapshot();
      const resourceStatus = path.name === 'lead creation' || path.name === 'inventory item creation' ? 403 : 404;
      await expect(run(path, foreign)).rejects.toMatchObject({ status: resourceStatus });
      await expect(run(path, foreign, foreign.org)).rejects.toMatchObject({ status: 403 });
      expect(await snapshot()).toEqual(before);
    }, 15000);
  });

  it.each([
    { boundary: 'local-ID counter update', table: '"MEMBERS_LOCAL_ID_COUNTERS"', op: 'UPDATE' },
    { boundary: 'member insertion', table: '"MEMBERS_MEMBERS"', op: 'INSERT' },
    { boundary: 'conversion record insertion', table: '"CRM_CONVERSIONS"', op: 'INSERT' },
    { boundary: 'dependent member event insertion', table: 'shared.outbox', op: 'INSERT', predicate: matchEvent('MEMBER_CREATED') },
  ])('conversion rolls back after $boundary fails', async ({ table, op, predicate }) => {
    await assertFailed(paths[3], table, `TRIGGER wp02b_fixture AFTER ${op}`, predicate);
  }, 15000);

  it('conversion rolls back its first local-ID counter insertion', async () => {
    await observer.getRepository(LocalIdCounter).delete({ organization_id: own.org });
    await assertFailed(paths[3], '"MEMBERS_LOCAL_ID_COUNTERS"', 'TRIGGER wp02b_fixture AFTER INSERT');
  }, 15000);

  it('preserves the qualification transition rule on ordinary updates and repeated qualification', async () => {
    const update = (dto: { first_name?: string; status?: string; source_id?: string; stage_id?: string }) =>
      tenant.runWithContext({ userId: actor, requestedOrganizationId: own.org }, () => crm.update(own.lead, dto));
    const before = await snapshot();
    await expect(update({ status: 'qualified', source_id: foreign.source })).rejects.toMatchObject({ status: 403 });
    await expect(update({ status: 'qualified', stage_id: foreign.stage })).rejects.toMatchObject({ status: 403 });
    expect(await snapshot()).toEqual(before);
    await update({ first_name: 'First' });
    expect(await events()).toEqual([]);
    await update({ status: 'qualified' });
    await update({ status: 'qualified', first_name: 'Second' });
    expect(await events()).toHaveLength(1);
    expect(await observer.getRepository(Lead).findOneByOrFail({ id: own.lead })).toMatchObject({ first_name: 'Second' });
  }, 15000);
});
