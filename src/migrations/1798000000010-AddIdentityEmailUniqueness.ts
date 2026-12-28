import { MigrationInterface, QueryRunner } from 'typeorm';
import { IDENTITY_EMAIL_TRIM_SQL_LITERAL } from '../identity/identity-email';

/**
 * WP-05 / F-12b correction — database-authoritative identity-email
 * normalization and global case-insensitive uniqueness.
 *
 * `IDENTITY_USERS.email` is varchar(255) NOT NULL. This migration creates the
 * single canonical normalization used by the unique expression index, the
 * write trigger and every lookup:
 *
 *   public.identity_email_normalize(value text) =
 *     lower(btrim(value, <25 ECMAScript whitespace code points>)
 *           COLLATE pg_catalog."und-x-icu")
 *
 * The explicit whitespace set comes from `IDENTITY_EMAIL_TRIM_SQL_LITERAL`
 * (shared with the application's pre-validation trim); the deterministic ICU
 * root collation supplies the Unicode case mapping. PostgreSQL's default
 * libc collation does not agree with that mapping (for example U+0130 and
 * Greek final sigma), so the collation is pinned in the function.
 *
 * The index is global (not tenant-scoped) and covers inactive identities too,
 * because `IDENTITY_USERS` is a global table. The trigger canonicalizes every
 * INSERT and every UPDATE that writes `email`, so all writers converge on the
 * same stored key. Existing rows are never updated, merged, deleted,
 * reassigned or reactivated: before any trigger or index exists, the legacy
 * preflight rejects incompatible values (empty canonical value, non-idempotent
 * normalization, canonical length above the column's 255 bound) and canonical
 * collisions (two or more rows with the same canonical key). PostgreSQL then
 * rejects any remaining collision while building the unique index. Any
 * failure rolls back the whole migration transaction: no function, trigger,
 * index, ledger row or data change is left behind. `down` drops exactly the
 * objects this migration created, in dependency order.
 */
export class AddIdentityEmailUniqueness1798000000010 implements MigrationInterface {
  name = 'AddIdentityEmailUniqueness1798000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $collation$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
            FROM pg_catalog.pg_collation
           WHERE collname = 'und-x-icu'
             AND collnamespace = 'pg_catalog'::regnamespace
             AND collprovider = 'i'
             AND collisdeterministic
        ) THEN
          RAISE EXCEPTION 'Identity email normalization requires deterministic ICU collation pg_catalog."und-x-icu"';
        END IF;
      END
      $collation$
    `);

    await queryRunner.query(`
      CREATE FUNCTION public.identity_email_normalize(value text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
      AS $function$
        SELECT pg_catalog.lower(
          pg_catalog.btrim(value, ${IDENTITY_EMAIL_TRIM_SQL_LITERAL})
          COLLATE pg_catalog."und-x-icu"
        )
      $function$
    `);

    await queryRunner.query(`
      DO $legacy$
      DECLARE
        collision_groups integer;
        incompatible_rows integer;
      BEGIN
        SELECT count(*) INTO collision_groups FROM (
          SELECT public.identity_email_normalize("email") AS canonical
            FROM public."IDENTITY_USERS"
           GROUP BY 1
          HAVING count(*) > 1
        ) collisions;

        SELECT count(*) INTO incompatible_rows
          FROM public."IDENTITY_USERS"
         WHERE public.identity_email_normalize("email") = ''
            OR public.identity_email_normalize(public.identity_email_normalize("email"))
               IS DISTINCT FROM public.identity_email_normalize("email")
            OR char_length(public.identity_email_normalize("email")) > 255;

        IF incompatible_rows > 0 THEN
          RAISE EXCEPTION 'Identity email migration refused: % incompatible legacy email value(s)', incompatible_rows
            USING ERRCODE = '23514';
        END IF;

        IF collision_groups > 0 THEN
          RAISE EXCEPTION 'Identity email migration refused: % canonical email collision group(s) among legacy rows', collision_groups
            USING ERRCODE = '23505';
        END IF;
      END
      $legacy$
    `);

    await queryRunner.query(`
      CREATE FUNCTION public.enforce_identity_email_normalization() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $$
      BEGIN
        NEW.email := public.identity_email_normalize(NEW.email);
        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER identity_email_normalization_on_write
        BEFORE INSERT OR UPDATE OF email ON public."IDENTITY_USERS"
        FOR EACH ROW EXECUTE FUNCTION public.enforce_identity_email_normalization()
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_identity_users_email_normalized"
      ON public."IDENTITY_USERS" (public.identity_email_normalize("email"))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER identity_email_normalization_on_write ON public."IDENTITY_USERS"
    `);

    await queryRunner.query(`
      DROP FUNCTION public.enforce_identity_email_normalization()
    `);

    await queryRunner.query(`
      DROP INDEX public."UQ_identity_users_email_normalized"
    `);

    await queryRunner.query(`
      DROP FUNCTION public.identity_email_normalize(text)
    `);
  }
}
