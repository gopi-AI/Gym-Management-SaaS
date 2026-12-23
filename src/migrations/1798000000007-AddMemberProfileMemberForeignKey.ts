import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMemberProfileMemberForeignKey1798000000007 implements MigrationInterface {
  name = 'AddMemberProfileMemberForeignKey1798000000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBER_PROFILES"
      ADD CONSTRAINT "FK_members_member_profiles_member_id"
      FOREIGN KEY ("member_id") REFERENCES public."MEMBERS_MEMBERS" ("id")
      ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBER_PROFILES"
      DROP CONSTRAINT "FK_members_member_profiles_member_id"
    `);
  }
}
