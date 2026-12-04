import { MigrationInterface, QueryRunner } from 'typeorm';

const table = 'public."TENANCY_BRANCH_SETTINGS"';
const index = '"IDX_branch_settings_branch_org"';

/**
 * Narrow chronological exception. The first published branch-settings migration
 * recorded the same identity as the corrected source but created a non-unique
 * index. Repair that history before 1792939267116 checks the canonical index.
 */
export class RepairHistoricalBranchSettingsIndex1792402551257 implements MigrationInterface {
  name = 'RepairHistoricalBranchSettingsIndex1792402551257';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!queryRunner.isTransactionActive) {
      throw new Error('Branch-settings index repair requires an active migration transaction.');
    }

    const [{ lockTimeout }] = await queryRunner.query(
      `SELECT current_setting('lock_timeout') AS "lockTimeout"`,
    );
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`);
    // An ordinary DROP INDEX needs this table lock. Acquire it up front so no
    // writer or schema change can interleave with the catalog and data checks.
    await queryRunner.query(`LOCK TABLE ONLY ${table} IN ACCESS EXCLUSIVE MODE`);

    if (!(await this.readCanonicalIndex(queryRunner)).isUnique) {
      const [{ hasDuplicates }] = await queryRunner.query(`
        SELECT EXISTS (
          SELECT 1 FROM ${table}
          GROUP BY branch_id, organization_id
          HAVING count(*) > 1
        ) AS "hasDuplicates"
      `);
      if (hasDuplicates) {
        throw new Error('Branch-settings index repair found duplicate (branch_id, organization_id) rows. Resolve them under an approved data policy before retrying.');
      }

      await queryRunner.query(`DROP INDEX public.${index} RESTRICT`);
      await queryRunner.query(`CREATE UNIQUE INDEX ${index} ON ${table} (branch_id, organization_id)`);
      if (!(await this.readCanonicalIndex(queryRunner)).isUnique) {
        throw new Error('Branch-settings index repair did not establish canonical uniqueness.');
      }
    }

    await queryRunner.query(`SELECT set_config('lock_timeout', $1, true)`, [lockTimeout]);
  }

  public async down(): Promise<void> {
    throw new Error('Branch-settings index repair is forward-only. Keep the canonical unique index and migration history.');
  }

  private async readCanonicalIndex(queryRunner: QueryRunner): Promise<{ isUnique: boolean }> {
    const [catalog] = await queryRunner.query(`
      SELECT i.indisunique AS "isUnique"
      FROM pg_catalog.pg_index i
      JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
      JOIN pg_catalog.pg_class ix ON ix.oid = i.indexrelid
      JOIN pg_catalog.pg_am am ON am.oid = ix.relam
      JOIN pg_catalog.pg_attribute branch ON branch.attrelid = t.oid AND branch.attnum = i.indkey[0]
      JOIN pg_catalog.pg_attribute org ON org.attrelid = t.oid AND org.attnum = i.indkey[1]
      JOIN pg_catalog.pg_opclass uuid_ops ON uuid_ops.opcmethod = am.oid
        AND uuid_ops.opcnamespace = 'pg_catalog'::pg_catalog.regnamespace AND uuid_ops.opcname = 'uuid_ops'
      WHERE t.oid = '${table}'::pg_catalog.regclass
        AND t.relkind = 'r' AND NOT t.relrowsecurity
        AND ix.relnamespace = t.relnamespace AND ix.relname = 'IDX_branch_settings_branch_org'
        AND ix.relkind = 'i' AND am.amname = 'btree'
        AND i.indisvalid AND i.indisready AND i.indislive AND i.indimmediate
        AND NOT i.indisprimary AND NOT i.indisexclusion AND NOT i.indnullsnotdistinct
        AND NOT i.indisclustered AND NOT i.indisreplident
        AND i.indnkeyatts = 2 AND i.indnatts = 2
        AND i.indpred IS NULL AND i.indexprs IS NULL
        AND i.indclass[0] = uuid_ops.oid AND i.indclass[1] = uuid_ops.oid
        AND i.indoption[0] = 0 AND i.indoption[1] = 0
        AND branch.attname = 'branch_id' AND branch.attnotnull AND branch.atttypid = 'pg_catalog.uuid'::pg_catalog.regtype
        AND org.attname = 'organization_id' AND org.attnotnull AND org.atttypid = 'pg_catalog.uuid'::pg_catalog.regtype
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_inherits h WHERE h.inhrelid = t.oid OR h.inhparent = t.oid
        )
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.conindid = ix.oid
        )
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_depend d
          WHERE (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass AND d.refobjid = ix.oid)
             OR (d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass AND d.objid = ix.oid AND d.deptype IN ('e', 'x'))
        )
    `);
    if (!catalog) {
      throw new Error('Branch-settings index repair refused a missing or unexpected canonical index definition.');
    }
    return catalog;
  }
}
