import { MigrationInterface, QueryRunner } from "typeorm";
import {
  buildMemberOutstandingViewSql,
  buildOutstandingByStatusViewSql,
  buildRevenueByPeriodViewSql,
} from "../finance/ledger-views.constants";
import { FINANCE_LEDGER_VIEWS, sqlIdentifier } from "../finance/ledger.constants";

/**
 * WP-04C2-P5 (P5-D1) — give the Finance ledger read model a currency dimension
 * that comes from the AUTHORITATIVE transaction, not from a mutable setting.
 *
 * The defect this closes (reproduced on real PostgreSQL in
 * `docs/evidence/wp04c2p5-20261208/README.md` §C.2): all three views joined
 * `TENANCY_ORGANIZATIONS.currency` at read time and grouped only by the tenant
 * key, so an organization holding USD 100 + EUR 50 + one row of unknown (NULL)
 * currency reported a single `180.00` labelled `USD`. `V_FINANCE_OUTSTANDING_BY_STATUS`
 * did not even carry a currency column, so the combination was invisible.
 *
 * What changes, and nothing else:
 *   - `currency` renders `FINANCE_INVOICES.currency` — the column P2 established
 *     as the transaction's durable currency identity (CUR-02/CUR-04) — and every
 *     view groups by it, so one row per (…, currency) is produced. No SQL
 *     statement can therefore sum two denominations into one figure.
 *   - A pre-P2 row with `currency IS NULL` becomes its own unknown group instead
 *     of being folded into the setting's group. The value stays NULL: no
 *     denomination is invented and no row is updated (CUR-10).
 *   - Payments and refunds inherit their parent invoice's currency through the
 *     existing NOT NULL foreign keys (CUR-02 inheritance), so a refund carries no
 *     second currency column.
 *
 * What deliberately does NOT change: the SUMs, the `GREATEST(…, 0.00)` Model A
 * floor, the outstanding-status list, the succeeded-payment/issued-credit-note
 * filters, the ageing-bucket CASE and the day granularity of the revenue view.
 * Those are the properties the P3 migration specs pin, and they are re-pinned for
 * this era in `__specs__/1798000000000-AddCurrencyDimensionToFinanceLedgerViews.spec.ts`.
 *
 * The builders are append-only: this migration is the ONLY caller that passes
 * `includeTransactionCurrency: true`, so migrations 1788965263253 and
 * 1788965263259 keep rendering exactly the SQL they historically created (proven
 * byte-for-byte before this file was written).
 *
 * `down()` DROPS the three views rather than restoring their pre-P5 definitions,
 * for the same reason 1788965263259 does: the pre-P5 SQL is not recoverable from
 * the builders (they have correctly moved on), and duplicating the old statements
 * here would create a second definition of the same view that nothing keeps in
 * step. Views hold no data, so nothing is lost, and `migration:run` recreates all
 * three immediately. Recorded as a rollback limitation (CUR-16), not as a safe
 * production recovery procedure.
 */
export class AddCurrencyDimensionToFinanceLedgerViews1798000000000
  implements MigrationInterface
{
  name = 'AddCurrencyDimensionToFinanceLedgerViews1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const transactionCurrencyEra = { includeTransactionCurrency: true };
    await queryRunner.query(buildMemberOutstandingViewSql(transactionCurrencyEra));
    await queryRunner.query(buildRevenueByPeriodViewSql(transactionCurrencyEra));
    await queryRunner.query(buildOutstandingByStatusViewSql(transactionCurrencyEra));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP VIEW IF EXISTS ${sqlIdentifier(FINANCE_LEDGER_VIEWS.OUTSTANDING_BY_STATUS)}`,
    );
    await queryRunner.query(
      `DROP VIEW IF EXISTS ${sqlIdentifier(FINANCE_LEDGER_VIEWS.REVENUE_BY_PERIOD)}`,
    );
    await queryRunner.query(
      `DROP VIEW IF EXISTS ${sqlIdentifier(FINANCE_LEDGER_VIEWS.MEMBER_OUTSTANDING)}`,
    );
  }
}
