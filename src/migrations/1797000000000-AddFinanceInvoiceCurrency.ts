import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * WP-04C2-P2 — immutable currency representation for the Finance transaction root.
 *
 * Adds:
 *   FINANCE_INVOICES.currency  character varying(3), NULLABLE, no default
 *
 * **Why the invoice and not the children.** `FINANCE_INVOICES` is the only
 * independent financial root in Finance: payments, refunds, credit notes, invoice
 * items, tax lines, invoice discounts and dunning attempts all reach it through a
 * NOT NULL foreign key inside the same tenant. CUR-02 prefers inheritance through
 * an explicit parent relationship, and a second column on a child would be a second
 * source of truth, so exactly one column is added (see
 * `docs/evidence/wp04c2p2-20261207/README.md` §3).
 *
 * **Why nullable with no default.** `NULL` means *currency unknown*. Every row that
 * exists when this migration runs predates any per-transaction currency record, so
 * its currency is genuinely unknown (CUR-10). A default would stamp a denomination
 * — the current organization currency — onto history that was never recorded in
 * it, which is exactly the re-denomination CUR-04 and CUR-06 forbid. No backfill is
 * performed and no historical amount is recomputed.
 *
 * **What is deliberately NOT here.** No index (no query pattern needs one yet), no
 * CHECK / NOT NULL / foreign key, and no trigger. Constraint activation requires the
 * historical-compatibility and writer-conformity work that CUR-07 assigns to a
 * later package, so this migration is additive-only: creating and dropping it cannot
 * fail on existing data, and dropping it loses data only for rows written after it.
 *
 * `down()` removes the column, which is lossy once new financial activity exists;
 * that is recorded as a rollback limitation (CUR-16), not as a safe production
 * rollback.
 */
export class AddFinanceInvoiceCurrency1797000000000 implements MigrationInterface {
    name = 'AddFinanceInvoiceCurrency1797000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "FINANCE_INVOICES"
            ADD COLUMN "currency" character varying(3)
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "FINANCE_INVOICES" DROP COLUMN "currency"
        `);
    }
}
