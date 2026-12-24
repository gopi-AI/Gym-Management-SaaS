import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-05 / F-12b — enforce global case-insensitive identity-email uniqueness.
 *
 * `IDENTITY_USERS.email` is a varchar(255) NOT NULL column with no uniqueness
 * enforcement at the baseline. This migration adds one validated unique
 * expression index over `lower(btrim(email, E' \t\n\r\f\013'))`: surrounding
 * ASCII whitespace (space, tab, newline, carriage return, form feed, vertical
 * tab) is trimmed and the value is lowercased, matching the application's
 * `normalizeIdentityEmail`. The whitespace set is spelled with `\013` because
 * PostgreSQL does not recognise `\v` in escape strings (it would trim the
 * letter `v`).
 *
 * The index is global (not tenant-scoped) and covers inactive identities too,
 * because `IDENTITY_USERS` is a global table. Existing rows are never updated,
 * merged, deleted, reassigned or reactivated: if two rows already collide under
 * the normalized expression, PostgreSQL rejects index creation, the migration
 * transaction rolls back, and no schema or data rewrite is left behind. `down`
 * drops only this index.
 */
export class AddIdentityEmailUniqueness1798000000010 implements MigrationInterface {
  name = 'AddIdentityEmailUniqueness1798000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_identity_users_email_normalized"
      ON public."IDENTITY_USERS" (lower(btrim("email", E' \\t\\n\\r\\f\\013')))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX public."UQ_identity_users_email_normalized"
    `);
  }
}
