import { AddTenantSettingsOrganizationConstraints1798000000008 } from '../1798000000008-AddTenantSettingsOrganizationConstraints';

class RecordingQueryRunner {
  readonly statements: string[] = [];

  async query(sql: string): Promise<Array<Record<string, unknown>>> {
    this.statements.push(sql.replace(/\s+/g, ' ').trim());
    return [];
  }

  text(): string {
    return this.statements.join('\n');
  }
}

describe('AddTenantSettingsOrganizationConstraints1798000000008', () => {
  const migrationName =
    'AddTenantSettingsOrganizationConstraints1798000000008';

  it('adds validated unique organization ownership and the organization parent FK', async () => {
    const migration = new AddTenantSettingsOrganizationConstraints1798000000008();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toHaveLength(2);
    expect(runner.text()).toContain(
      'ALTER TABLE public."TENANCY_TENANT_SETTINGS" ADD CONSTRAINT "UQ_tenancy_tenant_settings_organization_id" UNIQUE ("organization_id")',
    );
    expect(runner.text()).toContain(
      'ALTER TABLE public."TENANCY_TENANT_SETTINGS" ADD CONSTRAINT "FK_tenancy_tenant_settings_organization_id" FOREIGN KEY ("organization_id") REFERENCES public."TENANCY_ORGANIZATIONS" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
    );
    expect(runner.text()).not.toMatch(/NOT VALID/i);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|DROP\s+TABLE)\b/i,
    );
  });

  it('reverses only the two added constraints', async () => {
    const migration = new AddTenantSettingsOrganizationConstraints1798000000008();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE public."TENANCY_TENANT_SETTINGS" DROP CONSTRAINT "FK_tenancy_tenant_settings_organization_id"',
      'ALTER TABLE public."TENANCY_TENANT_SETTINGS" DROP CONSTRAINT "UQ_tenancy_tenant_settings_organization_id"',
    ]);
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddTenantSettingsOrganizationConstraints1798000000008();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
