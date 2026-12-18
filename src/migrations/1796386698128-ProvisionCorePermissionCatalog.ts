import { MigrationInterface, QueryRunner } from 'typeorm';

const catalog = 'public."IDENTITY_PERMISSIONS"';
const grants = 'public."IDENTITY_ROLE_PERMISSIONS"';

// P0-03B2 approved catalog definitions. Route scope and grants are evaluated
// independently through the existing authorization paths.
const approved = [
  ['branch', 'create', 'Create branches'],
  ['branch', 'read', 'Read branches'],
  ['branch', 'update', 'Update branches'],
  ['membership-plan', 'create', 'Create membership plans'],
  ['membership-plan', 'read', 'Read membership plans'],
  ['membership-plan', 'update', 'Update membership plans'],
  ['membership', 'cancel', 'Cancel memberships'],
  ['membership', 'create', 'Create memberships'],
  ['membership', 'freeze', 'Freeze memberships'],
  ['membership', 'pause', 'Pause memberships'],
  ['membership', 'read', 'Read memberships'],
  ['membership', 'resume', 'Resume memberships'],
  ['membership', 'unfreeze', 'Unfreeze memberships'],
  ['membership', 'update', 'Update memberships'],
  ['organization', 'create', 'Create organizations'],
  ['organization', 'read', 'Read organizations'],
  ['organization', 'update', 'Update organizations'],
  ['tenant-settings', 'create', 'Create tenant settings'],
  ['tenant-settings', 'read', 'Read tenant settings'],
  ['tenant-settings', 'update', 'Update tenant settings'],
].map(([resource, action, description]) => ({
  name: `${resource}:${action}`, resource, action, description,
}));

type Definition = typeof approved[number];

interface ExistingDefinition extends Definition {
  active: boolean;
  normalizedName: string;
  normalizedKey: string;
  hasGrant: boolean;
}

export class ProvisionCorePermissionCatalog1796386698128 implements MigrationInterface {
  name = 'ProvisionCorePermissionCatalog1796386698128';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!queryRunner.isTransactionActive) {
      throw new Error('Core permission catalog provisioning requires an active migration transaction.');
    }
    const [{ lockTimeout }] = await queryRunner.query(
      `SELECT current_setting('lock_timeout') AS "lockTimeout"`,
    );
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`);
    // Freeze catalog and link writers through preflight, inserts and commit.
    await queryRunner.query(`LOCK TABLE ONLY ${catalog}, ONLY ${grants} IN SHARE ROW EXCLUSIVE MODE`);
    await this.assertAuthorizationBoundary(queryRunner);

    const existing: ExistingDefinition[] = await queryRunner.query(`
      SELECT p.name, p.resource, p.action, p.description, p.is_active AS active,
        lower(btrim(p.name)) AS "normalizedName",
        lower(btrim(p.resource)) || ':' || lower(btrim(p.action)) AS "normalizedKey",
        EXISTS (SELECT 1 FROM ONLY ${grants} rp WHERE rp.permission_id = p.id) AS "hasGrant"
      FROM ONLY ${catalog} p
      WHERE lower(btrim(p.name)) = ANY($1::text[])
         OR (lower(btrim(p.resource)) || ':' || lower(btrim(p.action))) = ANY($1::text[])
    `, [approved.map(permission => permission.name)]);

    const missing = approved.filter(permission => {
      const matches = existing.filter(row => (
        row.normalizedName === permission.name || row.normalizedKey === permission.name
      ));
      if (matches.length > 1) {
        throw new Error(`Duplicate permission definitions for ${permission.name}.`);
      }
      const [match] = matches;
      if (!match) return true;
      if (match.name !== permission.name || match.resource !== permission.resource ||
          match.action !== permission.action || match.description !== permission.description) {
        throw new Error(`Conflicting permission definition for ${permission.name}.`);
      }
      if (!match.active) {
        throw new Error(`Existing permission ${permission.name} is inactive.`);
      }
      if (match.hasGrant) {
        throw new Error(`Unexpected existing authorization link for ${permission.name}.`);
      }
      return false;
    });

    if (missing.length > 0) {
      const inserted: Array<{ name: string }> = await queryRunner.query(`
        INSERT INTO ${catalog} (id, name, description, resource, action, is_active, created_at, updated_at)
        SELECT pg_catalog.gen_random_uuid(), name, description, resource, action, true,
          CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        FROM pg_catalog.jsonb_to_recordset($1::jsonb)
          AS p(name text, description text, resource text, action text)
        RETURNING name
      `, [JSON.stringify(missing)]);
      if (inserted.length !== missing.length) {
        throw new Error('Core permission catalog insert count did not match the validated plan.');
      }
    }
    await queryRunner.query(`SELECT set_config('lock_timeout', $1, true)`, [lockTimeout]);
  }

  public async down(): Promise<void> {
    throw new Error('Core permission catalog provisioning is forward-only. Use an authorized forward correction.');
  }

  private async assertAuthorizationBoundary(queryRunner: QueryRunner): Promise<void> {
    const [boundary] = await queryRunner.query(`
      SELECT EXISTS (
        SELECT 1 FROM pg_catalog.pg_constraint fk
        JOIN pg_catalog.pg_attribute link ON link.attrelid = fk.conrelid AND link.attnum = fk.conkey[1]
        JOIN pg_catalog.pg_attribute permission ON permission.attrelid = fk.confrelid AND permission.attnum = fk.confkey[1]
        WHERE fk.conrelid = '${grants}'::pg_catalog.regclass
          AND fk.confrelid = '${catalog}'::pg_catalog.regclass
          AND fk.contype = 'f' AND fk.convalidated
          AND cardinality(fk.conkey) = 1 AND cardinality(fk.confkey) = 1
          AND link.attname = 'permission_id' AND permission.attname = 'id'
      ) AS "hasPermissionForeignKey",
      EXISTS (
        SELECT 1 FROM ONLY ${grants} rp
        LEFT JOIN ONLY ${catalog} p ON rp.permission_id = p.id
        WHERE p.id IS NULL
      ) AS "hasOrphanGrant",
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_class c
        WHERE c.oid IN ('${catalog}'::pg_catalog.regclass, '${grants}'::pg_catalog.regclass)
          AND (c.relkind <> 'r' OR c.relrowsecurity OR EXISTS (
            SELECT 1 FROM pg_catalog.pg_inherits h WHERE h.inhrelid = c.oid OR h.inhparent = c.oid
          ))
      ) AS "hasUnsupportedTables",
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_trigger
        WHERE tgrelid = '${catalog}'::pg_catalog.regclass AND NOT tgisinternal AND tgenabled <> 'D'
        UNION ALL
        SELECT 1 FROM pg_catalog.pg_rewrite WHERE ev_class = '${catalog}'::pg_catalog.regclass
      ) AS "hasCatalogHooks"
    `);
    if (!boundary?.hasPermissionForeignKey || boundary.hasOrphanGrant ||
        boundary.hasUnsupportedTables || boundary.hasCatalogHooks) {
      throw new Error('Core permission catalog provisioning refused an unexpected authorization relationship or catalog schema.');
    }
  }
}
