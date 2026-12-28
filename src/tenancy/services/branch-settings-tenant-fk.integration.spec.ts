/**
 * Real-PostgreSQL coverage for WP-05 / F-19 branch-settings tenant FKs.
 *
 * The scratch database must already have the current migrations applied:
 *   DB_HOST=127.0.0.1 DB_PORT=5433 DB_USERNAME=... DB_PASSWORD=... \
 *     DB_DATABASE=<scratch> npm run migration:run
 * Then:
 *   RUN_DB_INTEGRATION=1 ... npx jest src/tenancy/services/branch-settings-tenant-fk.integration
 * Jest does not load `.env`; pass all five DB variables explicitly. The spec
 * creates only its own organizations/branches/rows and removes them.
 */
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { Organization } from '../entities/organization.entity';
import { Branch } from '../entities/branch.entity';
import { BranchSettings } from '../entities/branch-settings.entity';
import { BranchSettingsHistory } from '../entities/branch-settings-history.entity';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

const BRANCHES_TABLE = 'TENANCY_BRANCHES';
const SETTINGS_TABLE = 'TENANCY_BRANCH_SETTINGS';
const HISTORY_TABLE = 'TENANCY_BRANCH_SETTINGS_HISTORY';
const BRANCH_UNIQUE = 'UQ_tenancy_branches_id_organization_id';
const SETTINGS_FK = 'FK_tenancy_branch_settings_branch_org';
const HISTORY_FK = 'FK_tenancy_branch_settings_history_branch_org';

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

describeIntegration('Branch-settings composite tenant foreign keys (real DB)', () => {
  let ds: DataSource;
  const orgA = randomUUID();
  const orgB = randomUUID();
  const branchA = randomUUID();
  const branchB = randomUUID();

  async function readConstraint(
    tableName: string,
    constraintName: string,
  ): Promise<ConstraintRow | undefined> {
    const rows: ConstraintRow[] = await ds.query(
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

  async function readIndex(
    tableName: string,
    indexName: string,
  ): Promise<
    { indisunique: boolean; indisvalid: boolean; indexdef: string } | undefined
  > {
    const rows: Array<{
      indisunique: boolean;
      indisvalid: boolean;
      indexdef: string;
    }> = await ds.query(
      `SELECT i.indisunique,
              i.indisvalid,
              pg_get_indexdef(i.indexrelid)::text AS indexdef
         FROM pg_index i
         JOIN pg_class t ON t.oid = i.indrelid
         JOIN pg_class ix ON ix.oid = i.indexrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = $1
          AND ix.relname = $2`,
      [tableName, indexName],
    );
    return rows[0];
  }

  async function readNotNullColumns(
    tableName: string,
  ): Promise<
    Array<{ attname: string; attnotnull: boolean; atttypid: number }>
  > {
    return ds.query(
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
      [tableName, ['branch_id', 'organization_id']],
    );
  }

  async function insertSettings(
    branchId: string | null,
    orgId: string | null,
  ): Promise<void> {
    await ds.query(
      `INSERT INTO "TENANCY_BRANCH_SETTINGS" ("branch_id", "organization_id")
       VALUES ($1, $2)`,
      [branchId, orgId],
    );
  }

  async function insertHistory(
    branchId: string | null,
    orgId: string | null,
  ): Promise<void> {
    await ds.query(
      `INSERT INTO "TENANCY_BRANCH_SETTINGS_HISTORY" ("branch_id", "organization_id")
       VALUES ($1, $2)`,
      [branchId, orgId],
    );
  }

  async function createTemporaryBranch(orgId = orgA): Promise<string> {
    const id = randomUUID();
    await ds.query(
      `INSERT INTO "TENANCY_BRANCHES"
         ("id", "organization_id", "name", "address", "phone", "is_active")
       VALUES ($1, $2, 'F-19 temporary branch', '1 Test Way', '555-0199', true)`,
      [id, orgId],
    );
    return id;
  }

  beforeAll(async () => {
    ds = await AppDataSource.initialize();
    await ds.getRepository(Organization).save([
      {
        id: orgA,
        name: 'F-19 Org A',
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
        is_active: true,
      },
      {
        id: orgB,
        name: 'F-19 Org B',
        timezone: 'Asia/Tokyo',
        locale: 'ja-JP',
        currency: 'JPY',
        is_active: true,
      },
    ]);
    await ds.getRepository(Branch).save([
      {
        id: branchA,
        organization_id: orgA,
        name: 'F-19 Branch A',
        address: '1 Test Way',
        phone: '555-0101',
        is_active: true,
      },
      {
        id: branchB,
        organization_id: orgB,
        name: 'F-19 Branch B',
        address: '2 Test Way',
        phone: '555-0102',
        is_active: true,
      },
    ]);
  }, 120_000);

  afterAll(async () => {
    if (!ds?.isInitialized) return;
    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS_HISTORY"
        WHERE organization_id = ANY($1::uuid[]) OR branch_id = ANY($2::uuid[])`,
      [
        [orgA, orgB],
        [branchA, branchB],
      ],
    );
    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS"
        WHERE organization_id = ANY($1::uuid[]) OR branch_id = ANY($2::uuid[])`,
      [
        [orgA, orgB],
        [branchA, branchB],
      ],
    );
    await ds.query(
      `DELETE FROM "TENANCY_BRANCHES" WHERE organization_id = ANY($1::uuid[])`,
      [[orgA, orgB]],
    );
    await ds.getRepository(Organization).delete([{ id: orgA }, { id: orgB }]);
    await ds.destroy();
  }, 120_000);

  beforeEach(async () => {
    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS_HISTORY"
        WHERE organization_id = ANY($1::uuid[]) OR branch_id = ANY($2::uuid[])`,
      [
        [orgA, orgB],
        [branchA, branchB],
      ],
    );
    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS"
        WHERE organization_id = ANY($1::uuid[]) OR branch_id = ANY($2::uuid[])`,
      [
        [orgA, orgB],
        [branchA, branchB],
      ],
    );
    await ds.query(
      `DELETE FROM "TENANCY_BRANCHES"
        WHERE organization_id = ANY($1::uuid[]) AND id <> ALL($2::uuid[])`,
      [
        [orgA, orgB],
        [branchA, branchB],
      ],
    );
  });

  it('verifies the supporting unique key, both validated composite FKs and NOT NULL columns in the catalog', async () => {
    const unique = await readConstraint(BRANCHES_TABLE, BRANCH_UNIQUE);
    expect(unique).toMatchObject({
      contype: 'u',
      convalidated: true,
      condeferrable: false,
      condeferred: false,
      columns: ['id', 'organization_id'],
      referenced_table: null,
    });

    for (const [table, name] of [
      [SETTINGS_TABLE, SETTINGS_FK],
      [HISTORY_TABLE, HISTORY_FK],
    ] as const) {
      const foreignKey = await readConstraint(table, name);
      expect(foreignKey).toMatchObject({
        contype: 'f',
        convalidated: true,
        condeferrable: false,
        condeferred: false,
        confupdtype: 'a',
        confdeltype: 'a',
        confmatchtype: 's',
        columns: ['branch_id', 'organization_id'],
        referenced_table: 'TENANCY_BRANCHES',
        referenced_columns: ['id', 'organization_id'],
      });

      const notNull = await readNotNullColumns(table);
      expect(notNull.map((entry) => entry.attname)).toEqual([
        'branch_id',
        'organization_id',
      ]);
      expect(notNull.every((entry) => entry.attnotnull)).toBe(true);
      expect(notNull.every((entry) => entry.atttypid === 2950)).toBe(true);
    }

    const settingsIndex = await readIndex(
      SETTINGS_TABLE,
      'IDX_branch_settings_branch_org',
    );
    expect(settingsIndex).toMatchObject({ indisunique: true, indisvalid: true });
    expect(settingsIndex?.indexdef).toContain('(branch_id, organization_id)');

    const historyIndex = await readIndex(
      HISTORY_TABLE,
      'IDX_branch_settings_history_branch_org',
    );
    expect(historyIndex).toMatchObject({
      indisunique: false,
      indisvalid: true,
    });
    expect(historyIndex?.indexdef).toContain('(branch_id, organization_id)');
  });

  it('accepts valid same-tenant settings and history rows and reads them back independently', async () => {
    await insertSettings(branchA, orgA);
    await insertHistory(branchA, orgA);

    const settingsRows = await ds.query(
      `SELECT branch_id, organization_id FROM "TENANCY_BRANCH_SETTINGS"
        WHERE branch_id = $1 AND organization_id = $2`,
      [branchA, orgA],
    );
    const historyRows = await ds.query(
      `SELECT branch_id, organization_id FROM "TENANCY_BRANCH_SETTINGS_HISTORY"
        WHERE branch_id = $1 AND organization_id = $2`,
      [branchA, orgA],
    );
    expect(settingsRows).toEqual([
      { branch_id: branchA, organization_id: orgA },
    ]);
    expect(historyRows).toEqual([{ branch_id: branchA, organization_id: orgA }]);
  });

  it('rejects cross-tenant combinations and missing parents for both tables', async () => {
    const invalidPairs: Array<[string, string, string]> = [
      [branchA, orgB, 'branch A with foreign organization B'],
      [branchB, orgA, 'branch B with foreign organization A'],
      [randomUUID(), orgA, 'missing branch'],
      [branchA, randomUUID(), 'missing organization'],
    ];

    for (const [branchId, orgId, label] of invalidPairs) {
      const settingsError = await rejectionOf(insertSettings(branchId, orgId));
      expect({
        label: `${label} / settings`,
        code: dbCode(settingsError),
        constraint: dbConstraint(settingsError),
      }).toEqual({
        label: `${label} / settings`,
        code: '23503',
        constraint: SETTINGS_FK,
      });

      const historyError = await rejectionOf(insertHistory(branchId, orgId));
      expect({
        label: `${label} / history`,
        code: dbCode(historyError),
        constraint: dbConstraint(historyError),
      }).toEqual({
        label: `${label} / history`,
        code: '23503',
        constraint: HISTORY_FK,
      });
    }

    expect(
      await ds.getRepository(BranchSettings).count({
        where: [{ organization_id: orgA }, { organization_id: orgB }],
      }),
    ).toBe(0);
    expect(
      await ds.getRepository(BranchSettingsHistory).count({
        where: [{ organization_id: orgA }, { organization_id: orgB }],
      }),
    ).toBe(0);
  });

  it('rejects NULL branch_id or organization_id instead of bypassing the composite FK', async () => {
    const cases: Array<[string | null, string | null, string]> = [
      [null, orgA, 'null branch_id'],
      [branchA, null, 'null organization_id'],
    ];

    for (const [branchId, orgId, label] of cases) {
      const settingsError = await rejectionOf(insertSettings(branchId, orgId));
      expect({
        label: `${label} / settings`,
        code: dbCode(settingsError),
      }).toEqual({ label: `${label} / settings`, code: '23502' });

      const historyError = await rejectionOf(insertHistory(branchId, orgId));
      expect({
        label: `${label} / history`,
        code: dbCode(historyError),
      }).toEqual({ label: `${label} / history`, code: '23502' });
    }

    expect(
      await ds.getRepository(BranchSettings).count({
        where: { branch_id: branchA },
      }),
    ).toBe(0);
    expect(
      await ds.getRepository(BranchSettingsHistory).count({
        where: { branch_id: branchA },
      }),
    ).toBe(0);
  });

  it('restricts deleting a branch while settings or history rows reference it', async () => {
    const temporary = await createTemporaryBranch(orgA);
    await insertSettings(temporary, orgA);

    const settingsDelete = await rejectionOf(
      ds.query(`DELETE FROM "TENANCY_BRANCHES" WHERE id = $1`, [temporary]),
    );
    expect(dbCode(settingsDelete)).toBe('23503');
    expect(dbConstraint(settingsDelete)).toBe(SETTINGS_FK);
    expect(
      await ds.getRepository(BranchSettings).count({
        where: { branch_id: temporary, organization_id: orgA },
      }),
    ).toBe(1);

    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS" WHERE branch_id = $1`,
      [temporary],
    );
    await insertHistory(temporary, orgA);

    const historyDelete = await rejectionOf(
      ds.query(`DELETE FROM "TENANCY_BRANCHES" WHERE id = $1`, [temporary]),
    );
    expect(dbCode(historyDelete)).toBe('23503');
    expect(dbConstraint(historyDelete)).toBe(HISTORY_FK);
    expect(
      await ds.getRepository(Branch).count({ where: { id: temporary } }),
    ).toBe(1);

    await ds.query(
      `DELETE FROM "TENANCY_BRANCH_SETTINGS_HISTORY" WHERE branch_id = $1`,
      [temporary],
    );
    await ds.query(`DELETE FROM "TENANCY_BRANCHES" WHERE id = $1`, [
      temporary,
    ]);
    expect(
      await ds.getRepository(Branch).count({ where: { id: temporary } }),
    ).toBe(0);
  });

  it('restricts updating branch ownership or child tenant identities across the composite FK', async () => {
    const temporary = await createTemporaryBranch(orgA);
    await insertSettings(temporary, orgA);
    await insertHistory(temporary, orgA);

    const branchMove = await rejectionOf(
      ds.query(
        `UPDATE "TENANCY_BRANCHES" SET "organization_id" = $2 WHERE "id" = $1`,
        [temporary, orgB],
      ),
    );
    expect(dbCode(branchMove)).toBe('23503');
    expect([SETTINGS_FK, HISTORY_FK]).toContain(dbConstraint(branchMove));
    expect(
      (await ds.getRepository(Branch).findOneBy({ id: temporary }))
        ?.organization_id,
    ).toBe(orgA);

    const settingsMove = await rejectionOf(
      ds.query(
        `UPDATE "TENANCY_BRANCH_SETTINGS" SET "organization_id" = $2 WHERE "branch_id" = $1`,
        [temporary, orgB],
      ),
    );
    expect(dbCode(settingsMove)).toBe('23503');
    expect(dbConstraint(settingsMove)).toBe(SETTINGS_FK);

    const historyMove = await rejectionOf(
      ds.query(
        `UPDATE "TENANCY_BRANCH_SETTINGS_HISTORY" SET "branch_id" = $2 WHERE "branch_id" = $1`,
        [temporary, randomUUID()],
      ),
    );
    expect(dbCode(historyMove)).toBe('23503');
    expect(dbConstraint(historyMove)).toBe(HISTORY_FK);

    expect(
      await ds.getRepository(BranchSettings).count({
        where: { branch_id: temporary, organization_id: orgA },
      }),
    ).toBe(1);
    expect(
      await ds.getRepository(BranchSettingsHistory).count({
        where: { branch_id: temporary, organization_id: orgA },
      }),
    ).toBe(1);
  });
});
