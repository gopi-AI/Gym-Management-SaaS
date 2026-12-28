import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMemberIdentifierMemberForeignKey1798000000006 implements MigrationInterface {
  name = 'AddMemberIdentifierMemberForeignKey1798000000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBER_IDENTIFIERS"
      ADD CONSTRAINT "FK_members_member_identifiers_member_id"
      FOREIGN KEY ("member_id") REFERENCES public."MEMBERS_MEMBERS" ("id")
      ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."MEMBERS_MEMBER_IDENTIFIERS"
      DROP CONSTRAINT "FK_members_member_identifiers_member_id"
    `);
  }
}
