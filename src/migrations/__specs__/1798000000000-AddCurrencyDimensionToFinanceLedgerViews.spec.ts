import { AddCurrencyDimensionToFinanceLedgerViews1798000000000 } from '../1798000000000-AddCurrencyDimensionToFinanceLedgerViews';
import {
  buildMemberOutstandingViewSql,
  buildOutstandingByStatusViewSql,
  buildRevenueByPeriodViewSql,
} from '../../finance/ledger-views.constants';
import {
  AGEING_BUCKET_ORDER,
  FINANCE_LEDGER_VIEWS,
  SQL_DAYS_OVERDUE,
  SQL_ISSUED_CREDIT_NOTE,
  SQL_OUTSTANDING_STATUSES,
  SQL_SUCCEEDED_PAYMENT,
  SQL_SUCCEEDED_REFUND,
} from '../../finance/ledger.constants';

/**
 * WP-04C2-P5 (P5-D1) verification of the currency-dimension migration.
 *
 * What matters here, and why each assertion exists:
 *
 *   1. **The three views are replaced, not recreated.** `CREATE OR REPLACE VIEW`
 *      is the only mechanism that can upgrade an existing database, so a stray
 *      `DROP VIEW`/`CREATE VIEW` pair would be a production hazard.
 *   2. **Currency comes from the transaction.** Every view must render
 *      `i."currency"` and group by it — the defect being fixed is precisely that
 *      the currency was joined from `TENANCY_ORGANIZATIONS` at read time.
 *   3. **The mutation-free properties survive.** The status list, the succeeded
 *      payment / issued credit note / succeeded refund filters, the Model A floor
 *      and the ageing bucket CASE are unchanged; a currency fix must not quietly
 *      change any monetary arithmetic.
 *   4. **The append-only rule holds.** The two pre-P5 eras still render the
 *      setting-joined SQL — asserted here so nobody "tidies" a builder into
 *      rewriting the DDL a shipped migration historically emitted.
 */
const P301_ERA = { includeP302Terms: false } as const;
const P5_ERA = { includeTransactionCurrency: true } as const;

class RecordingQueryRunner {
  readonly statements: string[] = [];

  async query(sql: string): Promise<Array<Record<string, unknown>>> {
    this.statements.push(sql.replace(/\s+/g, ' ').trim());
    return [];
  }

  matching(pattern: RegExp): string[] {
    return this.statements.filter((statement) => pattern.test(statement));
  }
}

describe('AddCurrencyDimensionToFinanceLedgerViews1798000000000', () => {
  let migration: AddCurrencyDimensionToFinanceLedgerViews1798000000000;
  let runner: RecordingQueryRunner;

  beforeEach(() => {
    migration = new AddCurrencyDimensionToFinanceLedgerViews1798000000000();
    runner = new RecordingQueryRunner();
  });

  describe('up', () => {
    beforeEach(async () => {
      await migration.up(runner as never);
    });

    it('replaces all three views and nothing else', () => {
      expect(runner.matching(/^CREATE OR REPLACE VIEW/)).toHaveLength(3);
      expect(runner.statements).toHaveLength(3);
      for (const view of Object.values(FINANCE_LEDGER_VIEWS)) {
        expect(runner.matching(new RegExp(`^CREATE OR REPLACE VIEW "${view}"`))).toHaveLength(1);
      }
    });

    it('never drops or materializes a view', () => {
      for (const statement of runner.statements) {
        expect(statement).not.toMatch(/DROP VIEW/i);
        expect(statement).not.toMatch(/MATERIALIZED/i);
        expect(statement).not.toMatch(/CREATE TABLE/i);
      }
    });

    it('renders the currency dimension from the transaction, per view', () => {
      const [member, revenue, status] = runner.statements;

      // Member balance and by-status read FROM FINANCE_INVOICES i, so the
      // transaction's own currency is available without a join.
      expect(member).toContain('i."currency" AS currency');
      expect(member).toContain('GROUP BY i."organization_id", i."member_id", i."currency"');
      expect(status).toContain('i."currency" AS currency');
      expect(status).toContain('b.currency AS currency');
      expect(status).toContain('GROUP BY b.organization_id, b."status", b.ageing_bucket, b.currency');

      // Revenue inherits the currency from each payment's parent invoice, and a
      // refund from its payment's parent invoice.
      expect(revenue).toContain('i."currency" AS currency');
      expect(revenue).toContain('JOIN "FINANCE_INVOICES" i');
      expect(revenue).toContain('ON i."id" = p."invoice_id"');
      expect(revenue).toContain('ON i."id" = pay."invoice_id"');
    });

    it('no longer reads the mutable organization setting in any view', () => {
      for (const statement of runner.statements) {
        expect(statement).not.toContain('TENANCY_ORGANIZATIONS');
        expect(statement).not.toContain('o."currency"');
      }
    });

    it('appends the by-status currency column LAST, as CREATE OR REPLACE VIEW requires', () => {
      const status = runner.statements[2];
      const selectList = status.slice(status.indexOf('SELECT'), status.indexOf(' FROM '));

      // total_credited is the last pre-P5 column; currency must follow it.
      expect(selectList.lastIndexOf('AS total_credited')).toBeLessThan(
        selectList.lastIndexOf('AS currency'),
      );
    });

    it('preserves every status filter, floor and ageing bucket', () => {
      const [member, revenue, status] = runner.statements;

      // Member balance and by-status carry the invoice status filter and the
      // Model A floor; revenue carries the payment/refund status filters instead.
      for (const statement of [member, status]) {
        expect(statement).toContain(`IN (${SQL_OUTSTANDING_STATUSES})`);
        expect(statement).toContain('GREATEST(');
      }
      for (const statement of runner.statements) {
        expect(statement).not.toContain("'paid'");
        expect(statement).not.toContain("'void'");
      }
      expect(member).toContain(SQL_SUCCEEDED_PAYMENT);
      expect(member).toContain(SQL_ISSUED_CREDIT_NOTE);
      expect(revenue).toContain(SQL_SUCCEEDED_PAYMENT);
      expect(revenue).toContain(SQL_SUCCEEDED_REFUND);

      for (const bucket of AGEING_BUCKET_ORDER) {
        expect(status).toContain(`'${bucket}'`);
      }
      expect(status).toContain(SQL_DAYS_OVERDUE);
    });

    it('writes no data: no INSERT/UPDATE/DELETE/ALTER anywhere', () => {
      for (const statement of runner.statements) {
        for (const verb of ['INSERT', 'UPDATE', 'DELETE', 'ALTER', 'TRUNCATE']) {
          expect(statement.toUpperCase()).not.toContain(verb);
        }
      }
    });

    it('leaves the two pre-P5 eras rendering the setting-joined SQL', () => {
      // The append-only rule, pinned in executable form. If a new term is ever
      // added to a builder WITHOUT a new option, these fail.
      const p301 = {
        member: buildMemberOutstandingViewSql(P301_ERA),
        revenue: buildRevenueByPeriodViewSql(P301_ERA),
        status: buildOutstandingByStatusViewSql(P301_ERA),
      };
      const p302 = {
        member: buildMemberOutstandingViewSql(),
        revenue: buildRevenueByPeriodViewSql(),
        status: buildOutstandingByStatusViewSql(),
      };
      for (const era of [p301, p302]) {
        // The member-balance and revenue views render the setting currency; the
        // by-status view has NO currency column at all before P5, which is the
        // second half of the defect (the combination was invisible).
        for (const sql of [era.member, era.revenue]) {
          // The expression is followed by alignment whitespace, so match the
          // expression and the alias apart.
          expect(sql).toMatch(/o\."currency"\s+AS currency/);
          expect(sql).toContain('JOIN "TENANCY_ORGANIZATIONS" o');
          expect(sql).not.toContain('i."currency"');
        }
        // The by-status view has NO currency column and never joined the
        // organization at all before P5 — the second half of the defect (the
        // combination of denominations was invisible rather than merely wrong).
        expect(era.status).not.toContain('currency');
        expect(era.status).not.toContain('TENANCY_ORGANIZATIONS');
      }
      // The by-status view only gains its currency column in the P5 era.
      expect(p301.status).not.toContain('b.currency');
      expect(p302.status).not.toContain('b.currency');
      expect(buildOutstandingByStatusViewSql(P5_ERA)).toMatch(/b\.currency\s+AS currency/);
    });
  });

  describe('down', () => {
    it('drops exactly the three views', async () => {
      await migration.down(runner as never);

      expect(runner.matching(/^DROP VIEW IF EXISTS/)).toHaveLength(3);
      for (const view of Object.values(FINANCE_LEDGER_VIEWS)) {
        expect(runner.matching(new RegExp(`^DROP VIEW IF EXISTS "${view}"`))).toHaveLength(1);
      }
      expect(runner.matching(/DROP TABLE/i)).toHaveLength(0);
      expect(runner.matching(/DELETE FROM/i)).toHaveLength(0);
    });

    it('is safe to run twice', async () => {
      await migration.down(runner as never);
      await migration.down(runner as never);

      expect(runner.matching(/^DROP VIEW IF EXISTS/)).toHaveLength(6);
    });
  });
});
