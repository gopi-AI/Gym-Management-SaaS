import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Enforce one TENANCY_TENANT_SETTINGS row per organization and require that
 * the organization exists. Both constraints validate existing rows; PostgreSQL
 * rejects pre-existing duplicates or orphans and the transaction rolls back,
 * leaving no schema or data rewrite behind.
 */
export class AddTenantSettingsOrganizationConstraints1798000000008 implements MigrationInterface {
  name = 'AddTenantSettingsOrganizationConstraints1798000000008';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_TENANT_SETTINGS"
      ADD CONSTRAINT "UQ_tenancy_tenant_settings_organization_id"
      UNIQUE ("organization_id")
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_TENANT_SETTINGS"
      ADD CONSTRAINT "FK_tenancy_tenant_settings_organization_id"
      FOREIGN KEY ("organization_id") REFERENCES public."TENANCY_ORGANIZATIONS" ("id")
      ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_TENANT_SETTINGS"
      DROP CONSTRAINT "FK_tenancy_tenant_settings_organization_id"
    `);
    await queryRunner.query(`
      ALTER TABLE public."TENANCY_TENANT_SETTINGS"
      DROP CONSTRAINT "UQ_tenancy_tenant_settings_organization_id"
    `);
  }
}
