import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-05 / F-19 — enforce branch-settings tenant ownership at the database.
 *
 * `TENANCY_BRANCH_SETTINGS` and `TENANCY_BRANCH_SETTINGS_HISTORY` share the
 * `(branch_id, organization_id)` tenant identity. Both columns are NOT NULL, so
 * these composite foreign keys cannot be bypassed by a NULL component. The
 * referenced `TENANCY_BRANCHES (id, organization_id)` columns need a unique
 * key: the table's primary key covers `id` alone, so this migration adds the
 * minimum supporting unique constraint `UQ_tenancy_branches_id_organization_id`.
 *
 * Both foreign keys are fully validated, NO ACTION on delete and update, and
 * NOT DEFERRABLE. PostgreSQL rejects pre-existing cross-tenant or missing-parent
 * rows and rolls the migration transaction back; no row is deleted, reassigned
 * or repaired. `down` drops only the three constraints added here and retains
 * every pre-existing constraint and index.
 */
export class AddBranchSettingsTenantForeignKeys1798000000009 implements MigrationInterface {
  name = 'AddBranchSettingsTenantForeignKeys1798000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCHES"
      ADD CONSTRAINT "UQ_tenancy_branches_id_organization_id"
      UNIQUE ("id", "organization_id")
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCH_SETTINGS"
      ADD CONSTRAINT "FK_tenancy_branch_settings_branch_org"
      FOREIGN KEY ("branch_id", "organization_id")
      REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id")
      ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCH_SETTINGS_HISTORY"
      ADD CONSTRAINT "FK_tenancy_branch_settings_history_branch_org"
      FOREIGN KEY ("branch_id", "organization_id")
      REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id")
      ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCH_SETTINGS_HISTORY"
      DROP CONSTRAINT "FK_tenancy_branch_settings_history_branch_org"
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCH_SETTINGS"
      DROP CONSTRAINT "FK_tenancy_branch_settings_branch_org"
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_BRANCHES"
      DROP CONSTRAINT "UQ_tenancy_branches_id_organization_id"
    `);
  }
}
