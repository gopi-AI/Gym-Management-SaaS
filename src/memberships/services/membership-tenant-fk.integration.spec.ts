/**
 * Real-PostgreSQL coverage for WP-05 / F-19 membership composite tenant FKs.
 *
 * The scratch database must already have the current migrations applied:
 *   RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=5433 DB_USERNAME=... \
 *     DB_PASSWORD=... DB_DATABASE=<gym_test_wp05_f19_membership_fk_*> \
 *     npx jest src/memberships/services/membership-tenant-fk.integration
 * Jest does not load `.env`; pass all five DB variables explicitly. The spec
 * creates only its own organizations/branches/members/plans/memberships and
 * removes them in afterAll.
 *
 * NO DATABASE OBJECT IS MOCKED. Every constraint assertion is made against the
 * real migrated PostgreSQL catalog and verified through a second read.
 */
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Member } from '../../members/entities/member.entity';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { Membership } from '../entities/membership.entity';
import { MembershipHistory } from '../entities/membership-history.entity';
import { MembershipDiscount } from '../entities/membership-discount.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { InvoicesService } from '../../finance/services/invoices.service';
import { PaymentsService } from '../../finance/services/payments.service';
import { MembershipsService } from './memberships.service';
import { CreateMembershipDto } from '../dto/create-membership.dto';
import { UpdateMembershipDto } from '../dto/update-membership.dto';
import { MembershipLifecycleDto } from '../dto/membership-lifecycle.dto';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

const MEMBERSHIPS_TABLE = 'MEMBERSHIPS_MEMBERSHIPS';
const MEMBERS_TABLE = 'MEMBERS_MEMBERS';
const PLANS_TABLE = 'MEMBERSHIPS_MEMBERSHIP_PLANS';
const BRANCHES_TABLE = 'TENANCY_BRANCHES';
const MEMBER_UNIQUE = 'UQ_members_id_organization_id';
const PLAN_UNIQUE = 'UQ_membership_plans_id_organization_id';
const BRANCH_UNIQUE = 'UQ_tenancy_branches_id_organization_id';
const MEMBER_FK = 'FK_memberships_member_org';
const PLAN_FK = 'FK_memberships_plan_org';
const BRANCH_FK = 'FK_memberships_branch_org';
const EXISTING_FKS = {
  member: 'FK_memberships_member',
  plan: 'FK_memberships_plan',
  branch: 'FK_memberships_branch',
  organization: 'FK_memberships_organization',
} as const;

function dbCode(error: unknown): string | undefined {
  return (
    (error as { driverError?: { code?: string }; code?: string })?.driverError
      ?.code ?? (error as { code?: string })?.code
  );
}

function dbConstraint(error: unknown): string | undefined {
  return (
    (error as { driverError?: { constraint?: string }; constraint?: string })
      ?.driverError?.constraint ??
    (error as { constraint?: string })?.constraint
  );
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error) => error,
  );
}

interface ConstraintRow {
  contype: string;
  convalidated: boolean;
  condeferrable: boolean;
  condeferred: boolean;
  confupdtype: string;
  confdeltype: string;
  confmatchtype: string;
  columns: string[];
  referenced_table: string | null;
  referenced_columns: string[] | null;
}

interface MembershipRow {
  id: string;
  organization_id: string;
  member_id: string;
  plan_id: string | null;
  branch_id: string | null;
  status: string;
}

describeIntegration('Membership composite tenant foreign keys (real DB)', () => {
  let writer: DataSource;
  let observer: DataSource;
  const orgA = randomUUID();
  const orgB = randomUUID();
  const branchA1 = randomUUID();
  const branchA2 = randomUUID();
  const branchB = randomUUID();
  const memberA1 = randomUUID();
  const memberA2 = randomUUID();
  const memberB = randomUUID();
  const planA1 = randomUUID();
  const planA2 = randomUUID();
  const planB = randomUUID();
  const orgs = [orgA, orgB];

  async function readConstraint(
    tableName: string,
    constraintName: string,
  ): Promise<ConstraintRow | undefined> {
    const rows: ConstraintRow[] = await observer.query(
      `SELECT c.contype::text AS contype,
              c.convalidated,
              c.condeferrable,
              c.condeferred,
              c.confupdtype::text AS confupdtype,
              c.confdeltype::text AS confdeltype,
              c.confmatchtype::text AS confmatchtype,
              (SELECT array_agg(a.attname::text ORDER BY k.ord)
                 FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                 JOIN pg_attribute a
                   ON a.attrelid = c.conrelid AND a.attnum = k.attnum
              ) AS columns,
              (SELECT rt.relname::text
                 FROM pg_class rt
                WHERE rt.oid = c.confrelid
              ) AS referenced_table,
              (SELECT array_agg(a.attname::text ORDER BY k.ord)
                 FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
                 JOIN pg_attribute a
                   ON a.attrelid = c.confrelid AND a.attnum = k.attnum
              ) AS referenced_columns
         FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = $1
          AND c.conname = $2`,
      [tableName, constraintName],
    );
    return rows[0];
  }

  async function readNotNullColumns(
    tableName: string,
    columnNames: string[],
  ): Promise<Array<{ attname: string; attnotnull: boolean; atttypid: number }>> {
    return observer.query(
      `SELECT a.attname::text AS attname,
              a.attnotnull,
              a.atttypid::int AS atttypid
         FROM pg_attribute a
         JOIN pg_class t ON t.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = $1
          AND a.attnum > 0
          AND NOT a.attisdropped
          AND a.attname = ANY($2::text[])
        ORDER BY a.attname`,
      [tableName, columnNames],
    );
  }

  async function insertMembership(
    orgId: string,
    memberId: string,
    planId: string | null,
    branchId: string | null,
  ): Promise<string> {
    const rows: Array<{ id: string }> = await writer.query(
      `INSERT INTO "MEMBERSHIPS_MEMBERSHIPS"
         ("organization_id", "member_id", "plan_id", "branch_id")
       VALUES ($1, $2, $3, $4)
       RETURNING id::text AS id`,
      [orgId, memberId, planId, branchId],
    );
    return rows[0].id;
  }

  async function readMembership(id: string): Promise<MembershipRow | undefined> {
    const rows: MembershipRow[] = await observer.query(
      `SELECT id::text AS id,
              organization_id::text AS organization_id,
              member_id::text AS member_id,
              plan_id::text AS plan_id,
              branch_id::text AS branch_id,
              status
         FROM "MEMBERSHIPS_MEMBERSHIPS"
        WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  async function countMemberships(orgId: string): Promise<number> {
    const rows: Array<{ n: number }> = await observer.query(
      `SELECT count(*)::int AS n
         FROM "MEMBERSHIPS_MEMBERSHIPS"
        WHERE organization_id = $1`,
      [orgId],
    );
    return rows[0].n;
  }

  async function cleanChildren(): Promise<void> {
    await observer.query(
      `DELETE FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY"
        WHERE organization_id = ANY($1::uuid[])`,
      [orgs],
    );
    await observer.query(
      `DELETE FROM shared.outbox
        WHERE payload::jsonb->>'organizationId' = ANY($1::text[])`,
      [orgs],
    );
    await observer.query(
      `DELETE FROM "MEMBERSHIP_MEMBERSHIP_DISCOUNTS"
        WHERE organization_id = ANY($1::uuid[])`,
      [orgs],
    );
    await observer.query(
      `DELETE FROM "MEMBERSHIPS_MEMBERSHIPS"
        WHERE organization_id = ANY($1::uuid[])`,
      [orgs],
    );
  }

  beforeAll(async () => {
    const database = process.env.DB_DATABASE ?? '';
    if (process.env.DB_HOST !== '127.0.0.1' ||
        !/^gym_test_wp05_f19_membership_fk_[a-z0-9_]+$/.test(database)) {
      throw new Error('Membership FK tests require a local gym_test_wp05_f19_membership_fk_* database');
    }
    writer = await AppDataSource.initialize();
    observer = await new DataSource({
      ...AppDataSource.options,
      extra: { ...(AppDataSource.options.extra ?? {}), options: '-c statement_timeout=5000' },
    }).initialize();
    await observer.getRepository(Organization).save([
      {
        id: orgA,
        name: 'F-19 Membership Org A',
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
        is_active: true,
      },
      {
        id: orgB,
        name: 'F-19 Membership Org B',
        timezone: 'Asia/Tokyo',
        locale: 'ja-JP',
        currency: 'USD',
        is_active: true,
      },
    ]);
    await observer.getRepository(Branch).save([
      {
        id: branchA1,
        organization_id: orgA,
        name: 'F-19 Membership Branch A1',
        address: '1 Test Way',
        phone: '555-0101',
        is_active: true,
      },
      {
        id: branchA2,
        organization_id: orgA,
        name: 'F-19 Membership Branch A2',
        address: '2 Test Way',
        phone: '555-0102',
        is_active: true,
      },
      {
        id: branchB,
        organization_id: orgB,
        name: 'F-19 Membership Branch B',
        address: '3 Test Way',
        phone: '555-0103',
        is_active: true,
      },
    ]);
    await observer.getRepository(Member).save([
      {
        id: memberA1,
        organization_id: orgA,
        branch_id: branchA1,
        local_id: 1,
        global_uuid: randomUUID(),
        first_name: 'Membership',
        last_name: 'Member A1',
        is_active: true,
      },
      {
        id: memberA2,
        organization_id: orgA,
        branch_id: branchA2,
        local_id: 2,
        global_uuid: randomUUID(),
        first_name: 'Membership',
        last_name: 'Member A2',
        is_active: true,
      },
      {
        id: memberB,
        organization_id: orgB,
        branch_id: branchB,
        local_id: 2,
        global_uuid: randomUUID(),
        first_name: 'Membership',
        last_name: 'Member B',
        is_active: true,
      },
    ]);
    const plan = (id: string, organization_id: string, name: string) => ({
      id,
      organization_id,
      name,
      price: '0.00',
      currency: 'USD',
      billing_period: 'monthly',
      duration_days: 30,
      is_active: true,
    });
    await observer.getRepository(MembershipPlan).save([
      plan(planA1, orgA, 'F-19 No-charge Plan A1'),
      plan(planA2, orgA, 'F-19 No-charge Plan A2'),
      plan(planB, orgB, 'F-19 No-charge Plan B'),
    ]);
  }, 120_000);

  beforeEach(async () => {
    if (observer?.isInitialized) await cleanChildren();
  });

  afterEach(async () => {
    if (observer?.isInitialized) await cleanChildren();
  });

  afterAll(async () => {
    if (observer?.isInitialized) {
      await cleanChildren();
      await observer.query(
        `DELETE FROM "MEMBERSHIPS_MEMBERSHIP_PLANS"
          WHERE organization_id = ANY($1::uuid[])`,
        [orgs],
      );
      await observer.query(
        `DELETE FROM "MEMBERS_MEMBERS"
          WHERE organization_id = ANY($1::uuid[])`,
        [orgs],
      );
      await observer.query(
        `DELETE FROM "TENANCY_BRANCHES"
          WHERE organization_id = ANY($1::uuid[])`,
        [orgs],
      );
      await observer.getRepository(Organization).delete([{ id: orgA }, { id: orgB }]);
      await observer.destroy();
    }
    if (writer?.isInitialized) await writer.destroy();
  }, 120_000);

  it('verifies the supporting unique keys, all three validated composite FKs, retained single-column FKs and nullability', async () => {
    for (const [table, name] of [
      [MEMBERS_TABLE, MEMBER_UNIQUE],
      [PLANS_TABLE, PLAN_UNIQUE],
      [BRANCHES_TABLE, BRANCH_UNIQUE],
    ] as const) {
      const unique = await readConstraint(table, name);
      expect(unique).toMatchObject({
        contype: 'u',
        convalidated: true,
        condeferrable: false,
        condeferred: false,
        columns: ['id', 'organization_id'],
        referenced_table: null,
      });
    }

    for (const [name, childColumns, parentTable] of [
      [MEMBER_FK, ['member_id', 'organization_id'], MEMBERS_TABLE],
      [PLAN_FK, ['plan_id', 'organization_id'], PLANS_TABLE],
      [BRANCH_FK, ['branch_id', 'organization_id'], BRANCHES_TABLE],
    ] as const) {
      const fk = await readConstraint(MEMBERSHIPS_TABLE, name);
      expect(fk).toMatchObject({
        contype: 'f',
        convalidated: true,
        condeferrable: false,
        condeferred: false,
        confupdtype: 'a',
        confdeltype: 'a',
        confmatchtype: 's',
        columns: childColumns,
        referenced_table: parentTable,
        referenced_columns: ['id', 'organization_id'],
      });
    }

    for (const [name, column, parentTable] of [
      [EXISTING_FKS.member, 'member_id', MEMBERS_TABLE],
      [EXISTING_FKS.plan, 'plan_id', PLANS_TABLE],
      [EXISTING_FKS.branch, 'branch_id', BRANCHES_TABLE],
      [EXISTING_FKS.organization, 'organization_id', 'TENANCY_ORGANIZATIONS'],
    ] as const) {
      const existing = await readConstraint(MEMBERSHIPS_TABLE, name);
      expect(existing).toMatchObject({
        contype: 'f',
        columns: [column],
        referenced_table: parentTable,
        referenced_columns: ['id'],
      });
    }

    const columns = await readNotNullColumns(MEMBERSHIPS_TABLE, [
      'organization_id',
      'member_id',
      'plan_id',
      'branch_id',
    ]);
    const byName = Object.fromEntries(columns.map((entry) => [entry.attname, entry]));
    expect(byName.organization_id).toMatchObject({ attnotnull: true, atttypid: 2950 });
    expect(byName.member_id).toMatchObject({ attnotnull: true, atttypid: 2950 });
    expect(byName.plan_id).toMatchObject({ attnotnull: false, atttypid: 2950 });
    expect(byName.branch_id).toMatchObject({ attnotnull: false, atttypid: 2950 });
  });

  it('accepts same-tenant memberships and reads them back independently', async () => {
    const id = await insertMembership(orgA, memberA1, planA1, branchA1);

    expect(await readMembership(id)).toEqual({
      id,
      organization_id: orgA,
      member_id: memberA1,
      plan_id: planA1,
      branch_id: branchA1,
      status: 'active',
    });
    const entity = await observer.getRepository(Membership).findOneByOrFail({ id });
    expect(entity.organization_id).toBe(orgA);
    expect(entity.member_id).toBe(memberA1);
    expect(entity.plan_id).toBe(planA1);
    expect(entity.branch_id).toBe(branchA1);
  });

  it('rejects cross-tenant inserts for all three composite FKs', async () => {
    const cases: Array<[string, string, string, string, string]> = [
      ['member', orgA, memberB, planA1, branchA1],
      ['plan', orgA, memberA1, planB, branchA1],
      ['branch', orgA, memberA1, planA1, branchB],
    ];
    const constraints = {
      member: MEMBER_FK,
      plan: PLAN_FK,
      branch: BRANCH_FK,
    } as const;

    for (const [label, orgId, memberId, planId, branchId] of cases) {
      const error = await rejectionOf(insertMembership(orgId, memberId, planId, branchId));
      expect({
        label,
        code: dbCode(error),
        constraint: dbConstraint(error),
      }).toEqual({ label, code: '23503', constraint: constraints[label as keyof typeof constraints] });
    }
    expect(await countMemberships(orgA)).toBe(0);
  });

  it('rejects orphan inserts for all three composite FKs', async () => {
    const cases: Array<[string, string, string, string, string, string[]]> = [
      ['member', orgA, randomUUID(), planA1, branchA1, [EXISTING_FKS.member, MEMBER_FK]],
      ['plan', orgA, memberA1, randomUUID(), branchA1, [EXISTING_FKS.plan, PLAN_FK]],
      ['branch', orgA, memberA1, planA1, randomUUID(), [EXISTING_FKS.branch, BRANCH_FK]],
    ];

    for (const [label, orgId, memberId, planId, branchId, allowedConstraints] of cases) {
      const error = await rejectionOf(insertMembership(orgId, memberId, planId, branchId));
      expect({ label, code: dbCode(error) }).toEqual({ label, code: '23503' });
      expect(allowedConstraints).toContain(dbConstraint(error));
    }
    expect(await countMemberships(orgA)).toBe(0);
  });

  it('rejects cross-tenant/orphan updates and child organization changes without changing the row', async () => {
    const id = await insertMembership(orgA, memberA1, planA1, branchA1);

    const crossTenantUpdates: Array<[string, string, string, string]> = [
      ['member_id', memberB, MEMBER_FK, memberA1],
      ['plan_id', planB, PLAN_FK, planA1],
      ['branch_id', branchB, BRANCH_FK, branchA1],
    ];
    for (const [column, value, constraint, previous] of crossTenantUpdates) {
      const error = await rejectionOf(
        writer.query(`UPDATE "MEMBERSHIPS_MEMBERSHIPS" SET "${column}" = $2 WHERE id = $1`, [id, value]),
      );
      expect({ column, code: dbCode(error), constraint: dbConstraint(error) }).toEqual({
        column,
        code: '23503',
        constraint,
      });
      expect((await readMembership(id))?.[column as keyof MembershipRow]).toBe(previous);
    }

    const orphanUpdates: Array<[string, string[]]> = [
      ['member_id', [EXISTING_FKS.member, MEMBER_FK]],
      ['plan_id', [EXISTING_FKS.plan, PLAN_FK]],
      ['branch_id', [EXISTING_FKS.branch, BRANCH_FK]],
    ];
    for (const [column, allowedConstraints] of orphanUpdates) {
      const error = await rejectionOf(
        writer.query(`UPDATE "MEMBERSHIPS_MEMBERSHIPS" SET "${column}" = $2 WHERE id = $1`, [id, randomUUID()]),
      );
      expect({ column, code: dbCode(error) }).toEqual({ column, code: '23503' });
      expect(allowedConstraints).toContain(dbConstraint(error));
    }
    expect((await readMembership(id))?.member_id).toBe(memberA1);
    expect((await readMembership(id))?.plan_id).toBe(planA1);
    expect((await readMembership(id))?.branch_id).toBe(branchA1);

    const move = await rejectionOf(
      writer.query(
        `UPDATE "MEMBERSHIPS_MEMBERSHIPS" SET "organization_id" = $2 WHERE id = $1`,
        [id, orgB],
      ),
    );
    expect(dbCode(move)).toBe('23503');
    expect([MEMBER_FK, PLAN_FK, BRANCH_FK]).toContain(dbConstraint(move));
    expect((await readMembership(id))?.organization_id).toBe(orgA);
  });

  it('rejects parent-key changes while a membership references the parent', async () => {
    const id = await insertMembership(orgA, memberA1, planA1, branchA1);

    for (const [table, column, value, constraint] of [
      [MEMBERS_TABLE, 'organization_id', orgB, MEMBER_FK],
      [PLANS_TABLE, 'organization_id', orgB, PLAN_FK],
      [BRANCHES_TABLE, 'organization_id', orgB, BRANCH_FK],
    ] as const) {
      const error = await rejectionOf(
        writer.query(`UPDATE public."${table}" SET "${column}" = $2 WHERE id = $1`, [
          table === MEMBERS_TABLE ? memberA1 : table === PLANS_TABLE ? planA1 : branchA1,
          value,
        ]),
      );
      expect({ table, code: dbCode(error), constraint: dbConstraint(error) }).toEqual({
        table,
        code: '23503',
        constraint,
      });
    }

    for (const [table, idColumn, constraint] of [
      [MEMBERS_TABLE, memberA1, [EXISTING_FKS.member, MEMBER_FK]],
      [PLANS_TABLE, planA1, [EXISTING_FKS.plan, PLAN_FK]],
      [BRANCHES_TABLE, branchA1, [EXISTING_FKS.branch, BRANCH_FK]],
    ] as const) {
      const newId = randomUUID();
      const error = await rejectionOf(
        writer.query(`UPDATE public."${table}" SET "id" = $2 WHERE id = $1`, [idColumn, newId]),
      );
      expect({ table, code: dbCode(error) }).toEqual({ table, code: '23503' });
      expect(constraint).toContain(dbConstraint(error));
    }

    expect((await observer.getRepository(Member).findOneByOrFail({ id: memberA1 })).organization_id).toBe(orgA);
    expect((await observer.getRepository(MembershipPlan).findOneByOrFail({ id: planA1 })).organization_id).toBe(orgA);
    expect((await observer.getRepository(Branch).findOneByOrFail({ id: branchA1 })).organization_id).toBe(orgA);
    expect((await readMembership(id))?.member_id).toBe(memberA1);
    expect((await readMembership(id))?.plan_id).toBe(planA1);
    expect((await readMembership(id))?.branch_id).toBe(branchA1);
  });

  it('preserves optional-reference NULL behavior while enforcing non-NULL references and NOT NULL columns', async () => {
    const nullId = await insertMembership(orgA, memberA1, null, null);
    expect((await readMembership(nullId))?.plan_id).toBeNull();
    expect((await readMembership(nullId))?.branch_id).toBeNull();

    const planError = await rejectionOf(insertMembership(orgA, memberA2, planB, null));
    expect({ code: dbCode(planError), constraint: dbConstraint(planError) }).toEqual({
      code: '23503',
      constraint: PLAN_FK,
    });
    const branchError = await rejectionOf(insertMembership(orgA, memberA2, null, branchB));
    expect({ code: dbCode(branchError), constraint: dbConstraint(branchError) }).toEqual({
      code: '23503',
      constraint: BRANCH_FK,
    });

    const populatedId = await insertMembership(orgA, memberA2, planA1, branchA1);
    await writer.query(
      `UPDATE "MEMBERSHIPS_MEMBERSHIPS"
          SET "plan_id" = NULL, "branch_id" = NULL
        WHERE id = $1`,
      [populatedId],
    );
    expect((await readMembership(populatedId))?.plan_id).toBeNull();
    expect((await readMembership(populatedId))?.branch_id).toBeNull();

    const moveWithNullOptional = await rejectionOf(
      writer.query(
        `UPDATE "MEMBERSHIPS_MEMBERSHIPS" SET "organization_id" = $2 WHERE id = $1`,
        [populatedId, orgB],
      ),
    );
    expect({ code: dbCode(moveWithNullOptional), constraint: dbConstraint(moveWithNullOptional) }).toEqual({
      code: '23503',
      constraint: MEMBER_FK,
    });

    for (const [column, value] of [
      ['member_id', null],
      ['organization_id', null],
    ] as const) {
      const error = await rejectionOf(
        writer.query(`UPDATE "MEMBERSHIPS_MEMBERSHIPS" SET "${column}" = $2 WHERE id = $1`, [populatedId, value]),
      );
      expect({ column, code: dbCode(error) }).toEqual({ column, code: '23502' });
    }
  });

  it('keeps membership lifecycle operations compatible with the composite tenant FKs', async () => {
    const tenantContext = {
      getCurrentOrganizationId: async () => orgA,
      getRequestedOrganizationId: async () => undefined,
      getCurrentUserId: async () => undefined,
      requireOrganizationAccess: async () => orgA,
      validateBranchAccess: async () => true,
    } as unknown as TenantContextService;
    const service = new MembershipsService(
      writer.getRepository(Membership),
      writer.getRepository(MembershipPlan),
      writer.getRepository(MembershipHistory),
      writer.getRepository(MembershipDiscount),
      writer,
      tenantContext,
      new OutboxService(writer.getRepository(OutboxEntity)),
      {} as InvoicesService,
      {} as PaymentsService,
    );

    const created = await service.create({
      member_id: memberA1,
      plan_id: planA1,
      branch_id: branchA1,
      start_date: '2026-12-01',
      end_date: '2027-01-01',
    } as CreateMembershipDto);
    expect(await readMembership(created.id)).toMatchObject({
      organization_id: orgA,
      member_id: memberA1,
      plan_id: planA1,
      branch_id: branchA1,
      status: 'active',
    });

    await service.update(created.id, {
      plan_id: planA2,
      branch_id: branchA2,
    } as UpdateMembershipDto);
    expect(await readMembership(created.id)).toMatchObject({
      plan_id: planA2,
      branch_id: branchA2,
    });

    await service.pause(created.id);
    expect((await readMembership(created.id))?.status).toBe('paused');
    await service.resume(created.id);
    expect((await readMembership(created.id))?.status).toBe('active');
    await service.freeze(created.id);
    expect((await readMembership(created.id))?.status).toBe('frozen');
    await service.unfreeze(created.id);
    expect((await readMembership(created.id))?.status).toBe('active');
    await service.cancel(created.id, { reason: 'F-19 lifecycle compatibility' } as MembershipLifecycleDto);
    expect(await readMembership(created.id)).toMatchObject({
      member_id: memberA1,
      plan_id: planA2,
      branch_id: branchA2,
      status: 'cancelled',
    });

    const history = await observer.getRepository(MembershipHistory).find({
      where: { membership_id: created.id, organization_id: orgA },
    });
    expect(history).toHaveLength(6);
    const outbox = await observer.query(
      `SELECT count(*)::int AS n FROM shared.outbox
        WHERE payload::jsonb->>'organizationId' = $1
          AND payload::jsonb->>'correlationId' = $2`,
      [orgA, created.id],
    );
    expect(outbox[0].n).toBeGreaterThan(0);
  });
});
