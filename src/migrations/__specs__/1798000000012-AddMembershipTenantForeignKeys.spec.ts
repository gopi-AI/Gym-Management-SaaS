import { AddMembershipTenantForeignKeys1798000000012 } from '../1798000000012-AddMembershipTenantForeignKeys';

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

describe('AddMembershipTenantForeignKeys1798000000012', () => {
  const migrationName = 'AddMembershipTenantForeignKeys1798000000012';

  it('adds the two supporting parent unique keys and all three validated composite tenant FKs', async () => {
    const migration = new AddMembershipTenantForeignKeys1798000000012();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE public."MEMBERS_MEMBERS" ADD CONSTRAINT "UQ_members_id_organization_id" UNIQUE ("id", "organization_id")',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIP_PLANS" ADD CONSTRAINT "UQ_membership_plans_id_organization_id" UNIQUE ("id", "organization_id")',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" ADD CONSTRAINT "FK_memberships_member_org" FOREIGN KEY ("member_id", "organization_id") REFERENCES public."MEMBERS_MEMBERS" ("id", "organization_id") MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" ADD CONSTRAINT "FK_memberships_plan_org" FOREIGN KEY ("plan_id", "organization_id") REFERENCES public."MEMBERSHIPS_MEMBERSHIP_PLANS" ("id", "organization_id") MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" ADD CONSTRAINT "FK_memberships_branch_org" FOREIGN KEY ("branch_id", "organization_id") REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id") MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE',
    ]);
    expect(runner.text()).not.toMatch(/NOT VALID/i);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|INSERT\s+INTO|DROP\s+TABLE|DROP\s+INDEX|DROP\s+CONSTRAINT)\b/i,
    );
  });

  it('reverses only the five added constraints in dependency order and preserves existing objects', async () => {
    const migration = new AddMembershipTenantForeignKeys1798000000012();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" DROP CONSTRAINT "FK_memberships_branch_org"',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" DROP CONSTRAINT "FK_memberships_plan_org"',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS" DROP CONSTRAINT "FK_memberships_member_org"',
      'ALTER TABLE public."MEMBERSHIPS_MEMBERSHIP_PLANS" DROP CONSTRAINT "UQ_membership_plans_id_organization_id"',
      'ALTER TABLE public."MEMBERS_MEMBERS" DROP CONSTRAINT "UQ_members_id_organization_id"',
    ]);
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddMembershipTenantForeignKeys1798000000012();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
