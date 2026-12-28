import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-05 / F-19 — enforce membership tenant ownership at the database.
 *
 * MEMBERSHIPS_MEMBERSHIPS references a member, an optional plan and an optional
 * branch by id alone. Those parent rows are tenant-owned, so a membership could
 * reference another organization's row if application predicates missed it.
 * Add the minimum supporting unique keys on parent `(id, organization_id)`:
 * TENANCY_BRANCHES already has the compatible key from migration
 * 1798000000009, while MEMBERS_MEMBERS and MEMBERSHIPS_MEMBERSHIP_PLANS need
 * new ones. Then add validated composite foreign keys from
 * `(member_id, organization_id)`, `(plan_id, organization_id)` and
 * `(branch_id, organization_id)`.
 *
 * MATCH SIMPLE preserves the optional plan/branch behavior: a NULL optional
 * reference is not checked, while a non-NULL reference must match the same
 * tenant. Existing column nullability and single-column FKs are preserved.
 * Pre-existing cross-tenant or orphan rows fail the migration transaction;
 * no row is deleted, reassigned, repaired or backfilled. `down` drops only the
 * five constraints added here in dependency order.
 */
export class AddMembershipTenantForeignKeys1798000000012
  implements MigrationInterface
{
  name = 'AddMembershipTenantForeignKeys1798000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBERS"
      ADD CONSTRAINT "UQ_members_id_organization_id"
      UNIQUE ("id", "organization_id")
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIP_PLANS"
      ADD CONSTRAINT "UQ_membership_plans_id_organization_id"
      UNIQUE ("id", "organization_id")
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      ADD CONSTRAINT "FK_memberships_member_org"
      FOREIGN KEY ("member_id", "organization_id")
      REFERENCES public."MEMBERS_MEMBERS" ("id", "organization_id")
      MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      ADD CONSTRAINT "FK_memberships_plan_org"
      FOREIGN KEY ("plan_id", "organization_id")
      REFERENCES public."MEMBERSHIPS_MEMBERSHIP_PLANS" ("id", "organization_id")
      MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      ADD CONSTRAINT "FK_memberships_branch_org"
      FOREIGN KEY ("branch_id", "organization_id")
      REFERENCES public."TENANCY_BRANCHES" ("id", "organization_id")
      MATCH SIMPLE ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      DROP CONSTRAINT "FK_memberships_branch_org"
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      DROP CONSTRAINT "FK_memberships_plan_org"
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIPS"
      DROP CONSTRAINT "FK_memberships_member_org"
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERSHIPS_MEMBERSHIP_PLANS"
      DROP CONSTRAINT "UQ_membership_plans_id_organization_id"
    `);
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBERS"
      DROP CONSTRAINT "UQ_members_id_organization_id"
    `);
  }
}
