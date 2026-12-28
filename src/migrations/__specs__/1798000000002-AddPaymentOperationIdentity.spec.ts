import { AddPaymentOperationIdentity1798000000002 } from '../1798000000002-AddPaymentOperationIdentity';

/**
 * WP-04C1A verification of the payment-operation-identity migration.
 *
 * The properties that must hold, each because its absence is a real defect:
 *
 *   1. **Three columns, additive only.** No drop, rename or type change of anything the
 *      64 accepted migrations created.
 *   2. **`operation_kind` defaults to `unknown` and is `NOT NULL`.** That default is what
 *      classifies every historical row without a data migration; a nullable column would
 *      let a row exist with no classification at all.
 *   3. **No backfill and no data update.** PI-13 forbids reconstructing provenance, and
 *      PI-02 keeps historical rows `unknown`.
 *   4. **Exactly two indexes, additive**, and the global unique index is neither dropped
 *      nor recreated (PI-01/PI-15/PI-16).
 *   5. **The three CHECKs are validated, not `NOT VALID`.** Every existing row satisfies
 *      them by construction (column default + NULLs), so no `NOT VALID` escape and no
 *      deferred `VALIDATE CONSTRAINT` is warranted. This is the opposite of the P5
 *      currency CHECKs and the difference is deliberate.
 *   6. **`down()` reverses only what `up()` created.**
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

describe('AddPaymentOperationIdentity1798000000002', () => {
  let migration: AddPaymentOperationIdentity1798000000002;
  let runner: RecordingQueryRunner;

  beforeEach(async () => {
    migration = new AddPaymentOperationIdentity1798000000002();
    runner = new RecordingQueryRunner();
    await migration.up(runner as never);
  });

  describe('up — columns', () => {
    it('adds exactly three columns, all to FINANCE_PAYMENTS', () => {
      const additions = runner.matching(/ALTER TABLE "FINANCE_PAYMENTS" ADD "/);
      expect(additions).toHaveLength(3);
      expect(runner.text()).toContain(
        'ADD "operation_kind" character varying(16) NOT NULL DEFAULT \'unknown\'',
      );
      expect(runner.text()).toContain('ADD "request_binding" jsonb');
      expect(runner.text()).toContain('ADD "request_binding_version" smallint');
    });

    it('touches no other table', () => {
      for (const statement of runner.statements) {
        if (statement.startsWith('ALTER TABLE')) {
          expect(statement).toContain('"FINANCE_PAYMENTS"');
        }
      }
    });

    it('never drops or renames anything on the way up', () => {
      expect(runner.matching(/DROP |RENAME |ALTER COLUMN .* TYPE /)).toHaveLength(0);
    });
  });

  describe('up — no backfill', () => {
    it('issues no INSERT and no UPDATE', () => {
      expect(runner.matching(/^\s*(INSERT|UPDATE)\s/i)).toHaveLength(0);
    });

    it('leaves the historical classification to the column default', () => {
      expect(runner.matching(/UPDATE "FINANCE_PAYMENTS" SET "operation_kind"/)).toHaveLength(0);
    });
  });

  describe('up — constraints', () => {
    it('adds exactly three CHECK constraints, and none of them is NOT VALID', () => {
      const checks = runner.matching(/ADD CONSTRAINT "CHK_finance_payments_/);
      expect(checks).toHaveLength(3);
      for (const statement of checks) {
        expect(statement).not.toContain('NOT VALID');
      }
      expect(runner.matching(/VALIDATE CONSTRAINT/)).toHaveLength(0);
    });

    it('pins the exact predicates', () => {
      expect(runner.text()).toContain(
        '"CHK_finance_payments_operation_kind" CHECK ("operation_kind" IN (\'unknown\', \'manual\', \'renewal\'))',
      );
      expect(runner.text()).toContain(
        '"CHK_finance_payments_binding_version" CHECK ("request_binding_version" IS NULL OR "request_binding_version" = 1)',
      );
      expect(runner.text()).toContain(
        '"CHK_finance_payments_binding_pairing" CHECK (("request_binding" IS NULL) = ("request_binding_version" IS NULL))',
      );
    });
  });

  describe('up — indexes', () => {
    it('creates exactly two indexes, both additive', () => {
      const created = runner.matching(/^CREATE (UNIQUE )?INDEX/);
      expect(created).toHaveLength(2);
      expect(runner.text()).toContain(
        'CREATE INDEX "IDX_finance_payments_org_idempotency" ON "FINANCE_PAYMENTS" ("organization_id", "idempotency_key")',
      );
      expect(runner.text()).toContain(
        'CREATE INDEX "IDX_finance_payments_kind_invoice" ON "FINANCE_PAYMENTS" ("operation_kind", "invoice_id")',
      );
    });

    it('retains the global unique idempotency index (PI-01/PI-15/PI-16)', () => {
      // It is neither dropped nor recreated: it simply does not appear in this migration.
      expect(runner.text()).not.toContain('UQ_finance_payments_idempotency_key');
      expect(runner.matching(/DROP INDEX/)).toHaveLength(0);
      expect(runner.matching(/CREATE UNIQUE INDEX/)).toHaveLength(0);
    });
  });

  describe('down', () => {
    it('drops exactly what up created, and nothing else', async () => {
      const down = new RecordingQueryRunner();
      await migration.down(down as never);
      expect(down.matching(/DROP INDEX IF EXISTS "IDX_finance_payments_kind_invoice"/)).toHaveLength(1);
      expect(down.matching(/DROP INDEX IF EXISTS "IDX_finance_payments_org_idempotency"/)).toHaveLength(1);
      expect(down.matching(/DROP CONSTRAINT IF EXISTS "CHK_finance_payments_binding_pairing"/)).toHaveLength(1);
      expect(down.matching(/DROP CONSTRAINT IF EXISTS "CHK_finance_payments_binding_version"/)).toHaveLength(1);
      expect(down.matching(/DROP CONSTRAINT IF EXISTS "CHK_finance_payments_operation_kind"/)).toHaveLength(1);
      expect(down.matching(/DROP COLUMN IF EXISTS "request_binding_version"/)).toHaveLength(1);
      expect(down.matching(/DROP COLUMN IF EXISTS "request_binding"/)).toHaveLength(1);
      expect(down.matching(/DROP COLUMN IF EXISTS "operation_kind"/)).toHaveLength(1);
      expect(down.matching(/UQ_finance_payments_idempotency_key/)).toHaveLength(0);
      expect(down.matching(/DROP TABLE|TRUNCATE|DELETE/)).toHaveLength(0);
    });
  });

});
