import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSettlementDiscrepancies1798000000005 implements MigrationInterface {
  name = 'AddSettlementDiscrepancies1798000000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "FINANCE_SETTLEMENT_DISCREPANCIES" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL,
        provider_operation_id uuid NOT NULL,
        status text NOT NULL DEFAULT 'provisional' CHECK (status IN ('provisional','open','resolved')),
        revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "UQ_settlement_discrepancy_scope" UNIQUE (organization_id, id),
        CONSTRAINT "UQ_settlement_discrepancy_operation" UNIQUE (organization_id, provider_operation_id),
        CONSTRAINT "FK_settlement_discrepancy_operation" FOREIGN KEY (organization_id, provider_operation_id)
          REFERENCES "FINANCE_PAYMENT_PROVIDER_OPERATIONS" (organization_id, id)
      );
      CREATE INDEX "IDX_settlement_discrepancy_list" ON "FINANCE_SETTLEMENT_DISCREPANCIES"
        (organization_id, created_at DESC, id DESC) WHERE status <> 'provisional';
      CREATE TABLE "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL,
        discrepancy_id uuid NOT NULL,
        kind text NOT NULL CHECK (kind IN ('evidence','confirmation','resolution')),
        entry_key text NOT NULL CHECK (entry_key ~ '^[0-9a-f]{64}$'),
        evidence_id uuid,
        facts jsonb NOT NULL CHECK (jsonb_typeof(facts) = 'object'),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "CHK_settlement_journal_reference" CHECK ((kind = 'confirmation') = (evidence_id IS NOT NULL)),
        CONSTRAINT "UQ_settlement_journal_entry" UNIQUE (organization_id, discrepancy_id, kind, entry_key),
        CONSTRAINT "UQ_settlement_journal_scope" UNIQUE (organization_id, discrepancy_id, id),
        CONSTRAINT "FK_settlement_journal_case" FOREIGN KEY (organization_id, discrepancy_id)
          REFERENCES "FINANCE_SETTLEMENT_DISCREPANCIES" (organization_id, id),
        CONSTRAINT "FK_settlement_journal_evidence" FOREIGN KEY (organization_id, discrepancy_id, evidence_id)
          REFERENCES "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL" (organization_id, discrepancy_id, id)
      );
      CREATE FUNCTION settlement_journal_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Settlement discrepancy journal entries are append-only';
      END
      $$;
      CREATE TRIGGER "TR_settlement_journal_append_only"
        BEFORE UPDATE OR DELETE ON "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
        FOR EACH ROW EXECUTE FUNCTION settlement_journal_append_only();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "FINANCE_SETTLEMENT_DISCREPANCIES") THEN
          RAISE EXCEPTION 'Preserve settlement reconciliation evidence before reverting this migration';
        END IF;
      END
      $$;
      DROP TABLE "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL";
      DROP FUNCTION settlement_journal_append_only();
      DROP TABLE "FINANCE_SETTLEMENT_DISCREPANCIES";
    `);
  }
}
