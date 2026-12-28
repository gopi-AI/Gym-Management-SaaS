import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIdentityAuthenticationGeneration1796428800000 implements MigrationInterface {
  name = 'AddIdentityAuthenticationGeneration1796428800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."IDENTITY_USERS"
        ADD COLUMN auth_generation integer NOT NULL DEFAULT 1,
        ADD CONSTRAINT "CHK_IDENTITY_USERS_auth_generation" CHECK (auth_generation > 0)
    `);

    // IdentityService supports both generic updates and soft deactivation. The
    // database owns the transition so every writer uses the locked current row.
    await queryRunner.query(`
      CREATE FUNCTION public.enforce_identity_auth_generation() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog AS $$
      BEGIN
        IF NEW.auth_generation IS DISTINCT FROM OLD.auth_generation THEN
          RAISE EXCEPTION 'Authentication generation is managed by account deactivation'
            USING ERRCODE = '23514';
        END IF;

        IF OLD.is_active AND NOT NEW.is_active THEN
          NEW.auth_generation := OLD.auth_generation + 1;
        END IF;

        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER identity_auth_generation_on_update
        BEFORE UPDATE OF is_active, auth_generation ON public."IDENTITY_USERS"
        FOR EACH ROW EXECUTE FUNCTION public.enforce_identity_auth_generation()
    `);
  }

  public async down(): Promise<void> {
    throw new Error('Authentication generation history must be preserved. Use an approved forward correction.');
  }
}
