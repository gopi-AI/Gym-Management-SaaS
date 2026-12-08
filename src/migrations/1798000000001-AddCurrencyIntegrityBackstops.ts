import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-04C2-P5 (P5-D2 + P5-D3) — additive database backstops for currency identity.
 *
 * Everything here is additive: two `NOT VALID` CHECK constraints, four trigger
 * functions and five triggers. No column is added, no row is written, no
 * privilege or grant changes, and no historical value is touched.
 *
 * WHY `NOT VALID` ON BOTH CHECKS
 * ------------------------------
 * `NOT VALID` enforces every subsequent INSERT/UPDATE while validating nothing
 * that already exists, which is exactly what a package that must not refuse a
 * legacy row or invent a denomination needs. `VALIDATE CONSTRAINT` is
 * deliberately NOT run: validating would either fail on a legacy row or silently
 * bless one. `FINANCE_INVOICES.currency IS NULL` stays legal — unknown is a real
 * historical state (CUR-10), not a defect.
 *
 * WHY THE CHECKS ARE SAFE TO ACTIVATE (design document §D.3)
 * ---------------------------------------------------------
 * Every writer reachable through the API produces an upper-case 3-letter code:
 *  - the organization currency comes from `CreateOrganizationDto` /
 *    `UpdateOrganizationDto`, which validate `^[A-Z]{3}$` (added in this package);
 *  - a membership-linked invoice inherits `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup`,
 *    copied from `MembershipPlan.currency`, which the plan DTOs constrain with
 *    `@IsIn(['USD','EUR','GBP','CAD','AUD','INR','JPY','AED'])`;
 *  - PT packages upper-case their input before persisting.
 * So the constraints cannot turn an accepted flow into a 23514. The residual
 * exposure (a membership row inserted directly, bypassing the plan DTO) is
 * recorded as a limitation in the package report, not designed around here.
 *
 * WHY THE TRIGGERS
 * ----------------
 * Application-level immutability (`update: false` plus the P3 freeze
 * coordination) is not a database invariant: a direct
 * `UPDATE "FINANCE_INVOICES" SET currency` or
 * `UPDATE "TENANCY_ORGANIZATIONS" SET currency` bypassed both. These triggers
 * close that gap without inventing a second representation of the fact — see the
 * lock-order analysis in the design document §E.5.
 *
 * `down()` is lossless (drops only what `up()` created, no data change), but
 * reverting it re-opens the enforcement gap.
 */

const FINANCE_HISTORY_TABLE = 'FINANCE_INVOICES';

/** Tables whose rows are applicable history and take the shared org lock. */
const SHARE_LOCK_TABLES = [
  'FINANCE_INVOICES',
  'PT_PACKAGES',
  'INVENTORY_PURCHASE_ORDERS',
  'INVENTORY_LOTS',
] as const;

const INVENTORY_TRANSACTIONS_TABLE = 'INVENTORY_TRANSACTIONS';

const IMMUTABLE_FUNCTION = 'finance_invoice_currency_immutable';
const IMMUTABLE_TRIGGER = 'TRG_finance_invoices_currency_immutable';
const FROZEN_FUNCTION = 'tenancy_organization_currency_frozen';
const FROZEN_TRIGGER = 'TRG_tenancy_organizations_currency_frozen';
const SHARE_LOCK_FUNCTION = 'finance_organization_history_share_lock';
const INVENTORY_SHARE_LOCK_FUNCTION = 'inventory_transaction_org_share_lock';
const shareLockTrigger = (table: string) => `TRG_${table.toLowerCase()}_org_share`;

export class AddCurrencyIntegrityBackstops1798000000001 implements MigrationInterface {
  name = 'AddCurrencyIntegrityBackstops1798000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ---- B2: the authoritative billing currency is a 3-letter upper-case code.
    await queryRunner.query(`
      ALTER TABLE "TENANCY_ORGANIZATIONS"
        ADD CONSTRAINT "CHK_tenancy_organizations_currency_format"
        CHECK ("currency" ~ '^[A-Z]{3}$') NOT VALID
    `);

    // ---- B1: an invoice's currency is unknown (NULL) or a 3-letter code.
    await queryRunner.query(`
      ALTER TABLE "${FINANCE_HISTORY_TABLE}"
        ADD CONSTRAINT "CHK_finance_invoices_currency_format"
        CHECK ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$') NOT VALID
    `);

    // ---- B3: once established, an invoice's currency never changes.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ${IMMUTABLE_FUNCTION}()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
          IF OLD."currency" IS NOT NULL AND NEW."currency" IS DISTINCT FROM OLD."currency" THEN
              RAISE EXCEPTION
                  'FINANCE_INVOICES.currency is immutable once established (invoice %)', OLD."id"
                  USING ERRCODE = 'integrity_constraint_violation',
                        HINT = 'A recorded denomination is never re-labelled or erased. A NULL -> code transition remains possible for separately authorized provenance work.';
          END IF;
          RETURN NEW;
      END;
      $$;
    `);
    await queryRunner.query(`
      CREATE OR REPLACE TRIGGER "${IMMUTABLE_TRIGGER}"
        BEFORE UPDATE ON "${FINANCE_HISTORY_TABLE}"
        FOR EACH ROW
        EXECUTE FUNCTION ${IMMUTABLE_FUNCTION}()
    `);

    // ---- B8: the billing currency freezes once applicable history exists.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ${FROZEN_FUNCTION}()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
          IF NEW."currency" IS DISTINCT FROM OLD."currency" THEN
              IF EXISTS (SELECT 1 FROM "FINANCE_INVOICES" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "PT_PACKAGES" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "INVENTORY_PURCHASE_ORDERS" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "INVENTORY_LOTS" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "${INVENTORY_TRANSACTIONS_TABLE}" WHERE "organization_id" = NEW."id" AND "unit_cost" IS NOT NULL)
              THEN
                  RAISE EXCEPTION
                      'The organization billing currency cannot change after financial history exists (organization %)', NEW."id"
                      USING ERRCODE = 'integrity_constraint_violation';
              END IF;
          END IF;
          RETURN NEW;
      END;
      $$;
    `);
    await queryRunner.query(`
      CREATE OR REPLACE TRIGGER "${FROZEN_TRIGGER}"
        BEFORE UPDATE ON "TENANCY_ORGANIZATIONS"
        FOR EACH ROW
        EXECUTE FUNCTION ${FROZEN_FUNCTION}()
    `);

    // ---- Shared organization coordination for every qualifying first writer.
    //
    // This is the same lock the application has taken since P3
    // (`lockOrganizationBillingCurrencyForWrite`), so for a supported writer it is
    // a no-op re-acquisition — no upgrade, no new edge in the lock graph. For a
    // DIRECT SQL writer it is the coordination that makes the freeze trigger
    // concurrency-safe instead of "an existence query that hopes".
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ${SHARE_LOCK_FUNCTION}()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
          PERFORM 1 FROM "TENANCY_ORGANIZATIONS" WHERE "id" = NEW."organization_id" FOR SHARE;
          RETURN NEW;
      END;
      $$;
    `);
    for (const table of SHARE_LOCK_TABLES) {
      await queryRunner.query(`
        CREATE OR REPLACE TRIGGER "${shareLockTrigger(table)}"
          BEFORE INSERT ON "${table}"
          FOR EACH ROW
          EXECUTE FUNCTION ${SHARE_LOCK_FUNCTION}()
      `);
    }

    // Only a movement that carries a cost of goods is history (D-2), so this table
    // needs the qualifying predicate INSIDE the trigger. It is a separate function
    // on purpose: `NEW."unit_cost"` does not exist on the other four tables, and
    // PL/pgSQL resolves record fields when the whole expression is planned rather
    // than lazily, so a `TG_TABLE_NAME` shortcut would fail at runtime.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ${INVENTORY_SHARE_LOCK_FUNCTION}()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
          IF NEW."unit_cost" IS NULL THEN
              RETURN NEW;
          END IF;
          PERFORM 1 FROM "TENANCY_ORGANIZATIONS" WHERE "id" = NEW."organization_id" FOR SHARE;
          RETURN NEW;
      END;
      $$;
    `);
    await queryRunner.query(`
      CREATE OR REPLACE TRIGGER "${shareLockTrigger(INVENTORY_TRANSACTIONS_TABLE)}"
        BEFORE INSERT ON "${INVENTORY_TRANSACTIONS_TABLE}"
        FOR EACH ROW
        EXECUTE FUNCTION ${INVENTORY_SHARE_LOCK_FUNCTION}()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...SHARE_LOCK_TABLES, INVENTORY_TRANSACTIONS_TABLE]) {
      await queryRunner.query(
        `DROP TRIGGER IF EXISTS "${shareLockTrigger(table)}" ON "${table}"`,
      );
    }
    await queryRunner.query(`DROP FUNCTION IF EXISTS ${INVENTORY_SHARE_LOCK_FUNCTION}()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS ${SHARE_LOCK_FUNCTION}()`);

    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "${FROZEN_TRIGGER}" ON "TENANCY_ORGANIZATIONS"`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS ${FROZEN_FUNCTION}()`);

    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "${IMMUTABLE_TRIGGER}" ON "${FINANCE_HISTORY_TABLE}"`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS ${IMMUTABLE_FUNCTION}()`);

    await queryRunner.query(
      `ALTER TABLE "${FINANCE_HISTORY_TABLE}" DROP CONSTRAINT IF EXISTS "CHK_finance_invoices_currency_format"`,
    );
    await queryRunner.query(
      `ALTER TABLE "TENANCY_ORGANIZATIONS" DROP CONSTRAINT IF EXISTS "CHK_tenancy_organizations_currency_format"`,
    );
  }
}
