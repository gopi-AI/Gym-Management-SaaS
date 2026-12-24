import { AddBranchSettingsTenantForeignKeys1798000000009 } from '../1798000000009-AddBranchSettingsTenantForeignKeys';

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

describe('AddBranchSettingsTenantForeignKeys1798000000009', () => {
  const migrationName = 'AddBranchSettingsTenantForeignKeys1798000000009';

  it('adds the supporting parent unique constraint and both validated composite tenant FKs', async () => {
    const migration = new AddBranchSettingsTenantForeignKeys1798000000009();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toHaveLength(3);
    expect(runner.statements[0]).toContain(
      'ALTER TABLE public."TENANCY_BRANCHES" ADD CONSTRAINT "UQ_tenancy_branches_id_organization_id" UNIQUE ("id", "organization_id")',
    );
    expect(runner.statements[1]).toContain(
      'ALTER TABLE public."TENANCY_BRANCH_SETTINGS" ADD CONSTRAINT "FK_tenancy_branch_settings_branch_org" FOREIGN KEY ("branch_id", "organization_id") REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
    );
    expect(runner.statements[2]).toContain(
      'ALTER TABLE public."TENANCY_BRANCH_SETTINGS_HISTORY" ADD CONSTRAINT "FK_tenancy_branch_settings_history_branch_org" FOREIGN KEY ("branch_id", "organization_id") REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
    );
    expect(runner.text()).not.toMatch(/NOT VALID/i);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|INSERT\s+INTO|DROP\s+TABLE|DROP\s+INDEX)\b/i,
    );
  });

  it('reverses only the three added constraints and preserves existing objects', async () => {
    const migration = new AddBranchSettingsTenantForeignKeys1798000000009();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE public."TENANCY_BRANCH_SETTINGS_HISTORY" DROP CONSTRAINT "FK_tenancy_branch_settings_history_branch_org"',
      'ALTER TABLE public."TENANCY_BRANCH_SETTINGS" DROP CONSTRAINT "FK_tenancy_branch_settings_branch_org"',
      'ALTER TABLE public."TENANCY_BRANCHES" DROP CONSTRAINT "UQ_tenancy_branches_id_organization_id"',
    ]);
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddBranchSettingsTenantForeignKeys1798000000009();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
