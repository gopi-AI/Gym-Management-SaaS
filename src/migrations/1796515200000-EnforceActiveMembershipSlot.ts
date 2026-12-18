import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnforceActiveMembershipSlot1796515200000 implements MigrationInterface {
  name = 'EnforceActiveMembershipSlot1796515200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Hold the same table lock as the transactional index build. Diagnostics
    // and index creation must observe the same set of committed memberships.
    await queryRunner.query('LOCK TABLE public."MEMBERSHIPS_MEMBERSHIPS" IN SHARE MODE');
    const duplicates = await queryRunner.query(`
      SELECT 1 FROM public."MEMBERSHIPS_MEMBERSHIPS"
      WHERE "status" = 'active'
      GROUP BY "organization_id", "member_id"
      HAVING count(*) > 1
      LIMIT 1
    `);
    if (duplicates.length > 0) {
      throw new Error('Duplicate active memberships require reconciliation before installing the active-slot index');
    }
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_memberships_org_member_active"
      ON public."MEMBERSHIPS_MEMBERSHIPS" ("organization_id", "member_id")
      WHERE "status" = 'active'
    `);
  }

  async down(): Promise<void> {
    throw new Error('The active membership slot index must be preserved. Use an approved forward correction.');
  }
}
