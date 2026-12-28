import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-04C1A — durable payment operation identity (PI-02, PI-03, PI-15).
 *
 * ## What this adds
 *
 * `FINANCE_PAYMENTS` gains three columns and two indexes. Nothing is dropped, renamed
 * or backfilled, and every one of the 64 accepted migrations is untouched.
 *
 * ## Why each piece
 *
 * - `operation_kind` (PI-02) records **which trusted writer** created the operation.
 *   The column default is `unknown`, so every pre-existing row is classified `unknown`
 *   without a data migration. That is deliberate, not a placeholder: the writer that
 *   created those rows never recorded what they were, and PI-13 forbids inferring it.
 *   A replay against such a row is refused (`payment-identity.ts`), never guessed.
 * - `request_binding` + `request_binding_version` (PI-03) record **what the key was
 *   created for**, so a same-key replay can be compared instead of assumed. The
 *   version is a separate column so an unknown version is rejected without parsing the
 *   document.
 * - `IDX_finance_payments_org_idempotency` (PI-01) is the tenant-scoped lookup the
 *   writer resolves: (authorized organization, normalized key).
 * - `IDX_finance_payments_kind_invoice` (PI-12) supports verifying trusted
 *   classification and the authoritative invoice relationship before renewal reuse.
 *
 * ## The global unique index is retained
 *
 * `UQ_finance_payments_idempotency_key` (from `CreateFinanceSchema`) is **not** touched:
 * PI-01 retains "the stronger global index through Stage 1", PI-15 requires the
 * existing global index to be kept, and PI-16 makes its retirement a separate
 * authorized operation. The new composite index is a lookup accelerator beside it, not
 * a replacement.
 *
 * ## Why these CHECK constraints are NOT `NOT VALID`
 *
 * P5's currency CHECKs are `NOT VALID` because historical rows may violate them. These
 * three cannot: `operation_kind` is added with a default that satisfies its own
 * predicate for every existing row, and both binding columns are `NULL` on every
 * existing row, which satisfies the pairing and version predicates by construction.
 * The constraints are therefore installed **validated**, and no historical row is
 * rewritten to achieve it.
 *
 * ## Locking and downtime
 *
 * `ADD COLUMN` with a non-volatile default plus nullable columns is metadata-only on
 * PostgreSQL 11+; the two `CREATE INDEX` statements take a share lock for the duration
 * of the build. No table rewrite, no data update, no lock held across any provider call.
 * On a table large enough to matter, `CONCURRENTLY` would be the operational choice —
 * recorded here as a deployment note, not silently assumed.
 */
export class AddPaymentOperationIdentity1798000000002 implements MigrationInterface {
  name = 'AddPaymentOperationIdentity1798000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // PI-02 — trusted writer classification; historical rows stay 'unknown'.
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" ADD "operation_kind" character varying(16) NOT NULL DEFAULT 'unknown'`,
    );
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" ADD CONSTRAINT "CHK_finance_payments_operation_kind" ` +
        `CHECK ("operation_kind" IN ('unknown', 'manual', 'renewal'))`,
    );

    // PI-03 — versioned request binding.
    await queryRunner.query(`ALTER TABLE "FINANCE_PAYMENTS" ADD "request_binding" jsonb`);
    await queryRunner.query(`ALTER TABLE "FINANCE_PAYMENTS" ADD "request_binding_version" smallint`);
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" ADD CONSTRAINT "CHK_finance_payments_binding_version" ` +
        `CHECK ("request_binding_version" IS NULL OR "request_binding_version" = 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" ADD CONSTRAINT "CHK_finance_payments_binding_pairing" ` +
        `CHECK (("request_binding" IS NULL) = ("request_binding_version" IS NULL))`,
    );

    // PI-15 — the two additive indexes. PI-01/PI-16: the global unique index stays.
    await queryRunner.query(
      `CREATE INDEX "IDX_finance_payments_org_idempotency" ` +
        `ON "FINANCE_PAYMENTS" ("organization_id", "idempotency_key")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_finance_payments_kind_invoice" ` +
        `ON "FINANCE_PAYMENTS" ("operation_kind", "invoice_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_finance_payments_kind_invoice"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_finance_payments_org_idempotency"`);
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" DROP CONSTRAINT IF EXISTS "CHK_finance_payments_binding_pairing"`,
    );
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" DROP CONSTRAINT IF EXISTS "CHK_finance_payments_binding_version"`,
    );
    await queryRunner.query(
      `ALTER TABLE "FINANCE_PAYMENTS" DROP CONSTRAINT IF EXISTS "CHK_finance_payments_operation_kind"`,
    );
    await queryRunner.query(`ALTER TABLE "FINANCE_PAYMENTS" DROP COLUMN IF EXISTS "request_binding_version"`);
    await queryRunner.query(`ALTER TABLE "FINANCE_PAYMENTS" DROP COLUMN IF EXISTS "request_binding"`);
    await queryRunner.query(`ALTER TABLE "FINANCE_PAYMENTS" DROP COLUMN IF EXISTS "operation_kind"`);
  }
}
