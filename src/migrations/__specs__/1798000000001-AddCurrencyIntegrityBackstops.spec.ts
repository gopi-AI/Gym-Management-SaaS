import { AddCurrencyIntegrityBackstops1798000000001 } from '../1798000000001-AddCurrencyIntegrityBackstops';

/**
 * WP-04C2-P5 (P5-D2 + P5-D3) verification of the database-backstop migration.
 *
 * The properties that must hold, each because its absence is a real defect:
 *
 *   1. **Both CHECKs are `NOT VALID`.** A validated CHECK would fail on (or
 *      silently bless) a legacy row, and no `VALIDATE CONSTRAINT` may appear.
 *   2. **Unknown stays legal.** The invoice CHECK must accept `NULL`, otherwise
 *      every pre-P2 row becomes un-updatable.
 *   3. **No `NOT NULL` on the invoice currency** and no column added anywhere —
 *      the package may not invent a denomination or a durable marker.
 *   4. **The freeze predicate matches the approved P3 predicate table-for-table**,
 *      including the `unit_cost IS NOT NULL` qualifier on inventory transactions.
 *   5. **`down()` reverses only what `up()` created.**
 */
class RecordingQueryRunner {
  readonly statements: string[] = [];

  async query(sql: string): Promise<Array<Record<string, unknown>>> {
    this.statements.push(sql.replace(/\s+/g, ' ').trim());
    return [];
  }

  matching(pattern: RegExp): string[] {
    return this.statements.filter((statement) => pattern.test(statement));
  }

  text(): string {
    return this.statements.join('\n');
  }
}

describe('AddCurrencyIntegrityBackstops1798000000001', () => {
  let migration: AddCurrencyIntegrityBackstops1798000000001;
  let runner: RecordingQueryRunner;

  beforeEach(async () => {
    migration = new AddCurrencyIntegrityBackstops1798000000001();
    runner = new RecordingQueryRunner();
    await migration.up(runner as never);
  });

  describe('up — constraints', () => {
    it('adds exactly two CHECK constraints, both NOT VALID', () => {
      const checks = runner.matching(/ADD CONSTRAINT "CHK_/);
      expect(checks).toHaveLength(2);
      for (const statement of checks) {
        expect(statement).toContain('NOT VALID');
        expect(statement).not.toContain('VALIDATE');
      }
    });

    it('pins the exact lexical expressions', () => {
      expect(runner.text()).toContain(
        '"CHK_tenancy_organizations_currency_format" CHECK ("currency" ~ \'^[A-Z]{3}$\') NOT VALID',
      );
      expect(runner.text()).toContain(
        '"CHK_finance_invoices_currency_format" CHECK ("currency" IS NULL OR "currency" ~ \'^[A-Z]{3}$\') NOT VALID',
      );
    });

    it('never validates an existing row and never makes the currency NOT NULL', () => {
      expect(runner.matching(/VALIDATE CONSTRAINT/i)).toHaveLength(0);
      expect(runner.text()).not.toMatch(/ALTER COLUMN .*currency.* SET NOT NULL/i);
      expect(runner.text()).not.toMatch(/SET DEFAULT/i);
    });

    it('adds no column at all — no durable freeze marker is introduced', () => {
      expect(runner.matching(/ADD COLUMN/i)).toHaveLength(0);
      // `currency_frozen` as a COLUMN would be the marker; the trigger FUNCTION is
      // allowed to carry the word, so the assertion targets the column name.
      expect(runner.text()).not.toContain('currency_frozen_at');
      expect(runner.text()).not.toMatch(/SET "?currency_frozen/i);
    });
  });

  describe('up — triggers', () => {
    it('creates the invoice-currency immutability trigger on the transaction root', () => {
      expect(runner.text()).toContain(
        'CREATE OR REPLACE TRIGGER "TRG_finance_invoices_currency_immutable" BEFORE UPDATE ON "FINANCE_INVOICES"',
      );
      // Established→other and established→NULL are refused; NULL→code stays legal.
      expect(runner.text()).toContain(
        'IF OLD."currency" IS NOT NULL AND NEW."currency" IS DISTINCT FROM OLD."currency" THEN',
      );
    });

    it('creates the freeze trigger on the organization row', () => {
      expect(runner.text()).toContain(
        'CREATE OR REPLACE TRIGGER "TRG_tenancy_organizations_currency_frozen" BEFORE UPDATE ON "TENANCY_ORGANIZATIONS"',
      );
      expect(runner.text()).toContain('IF NEW."currency" IS DISTINCT FROM OLD."currency" THEN');
    });

    it('freezes on exactly the five history boundaries the P3 predicate uses', () => {
      const predicate = runner.matching(
        /CREATE OR REPLACE FUNCTION tenancy_organization_currency_frozen/,
      )[0];
      for (const table of [
        'FINANCE_INVOICES',
        'PT_PACKAGES',
        'INVENTORY_PURCHASE_ORDERS',
        'INVENTORY_LOTS',
        'INVENTORY_TRANSACTIONS',
      ]) {
        expect(predicate).toContain(`FROM "${table}"`);
      }
      // D-2: a quantity-only movement is not history.
      expect(predicate).toContain('"unit_cost" IS NOT NULL');
      // D-3: catalog prices and unused plan prices are NOT history.
      expect(predicate).not.toContain('INVENTORY_ITEMS');
      expect(predicate).not.toContain('MEMBERSHIPS_MEMBERSHIP_PLANS');
    });

    it('takes the shared organization lock on every qualifying writer boundary', () => {
      for (const table of [
        'FINANCE_INVOICES',
        'PT_PACKAGES',
        'INVENTORY_PURCHASE_ORDERS',
        'INVENTORY_LOTS',
      ]) {
        expect(runner.text()).toContain(
          `BEFORE INSERT ON "${table}" FOR EACH ROW EXECUTE FUNCTION finance_organization_history_share_lock()`,
        );
      }
      expect(runner.text()).toContain(
        'BEFORE INSERT ON "INVENTORY_TRANSACTIONS" FOR EACH ROW EXECUTE FUNCTION inventory_transaction_org_share_lock()',
      );
      expect(runner.text()).toContain('FOR SHARE');
    });

    it('guards the inventory-transactions share lock on unit_cost only', () => {
      const fn = runner.matching(
        /CREATE OR REPLACE FUNCTION inventory_transaction_org_share_lock/,
      )[0];
      expect(fn).toContain('IF NEW."unit_cost" IS NULL THEN RETURN NEW; END IF;');
      expect(fn).toContain('FOR SHARE');
    });

    it('never reuses one function across tables that lack the unit_cost column', () => {
      // A shared function testing TG_TABLE_NAME would reference NEW."unit_cost" on
      // tables without it, which PL/pgSQL resolves eagerly and would fail at runtime.
      expect(runner.matching(/TG_TABLE_NAME/)).toHaveLength(0);
      expect(runner.matching(/CREATE OR REPLACE FUNCTION/)).toHaveLength(4);
    });

    it('creates no privilege or grant change and no data write', () => {
      for (const statement of runner.statements) {
        expect(statement).not.toMatch(/^\s*(GRANT|REVOKE)/i);
        for (const verb of ['INSERT INTO', 'DELETE FROM', 'TRUNCATE']) {
          expect(statement.toUpperCase()).not.toContain(verb);
        }
      }
    });
  });

  describe('down', () => {
    beforeEach(async () => {
      runner.statements.length = 0;
      await migration.down(runner as never);
    });

    it('drops every trigger and function it created', () => {
      // five share-lock triggers + the freeze trigger + the immutability trigger
      expect(runner.matching(/^DROP TRIGGER IF EXISTS/)).toHaveLength(7);
      expect(runner.matching(/^DROP FUNCTION IF EXISTS/)).toHaveLength(4);
    });

    it('drops both constraints', () => {
      expect(
        runner.matching(/DROP CONSTRAINT IF EXISTS "CHK_finance_invoices_currency_format"/),
      ).toHaveLength(1);
      expect(
        runner.matching(/DROP CONSTRAINT IF EXISTS "CHK_tenancy_organizations_currency_format"/),
      ).toHaveLength(1);
    });

    it('touches no row and no column', () => {
      for (const statement of runner.statements) {
        expect(statement).not.toMatch(/^\s*(DELETE|UPDATE|INSERT)/i);
        expect(statement).not.toMatch(/DROP COLUMN/i);
      }
    });
  });
});
