import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRenewalReconciliationAndNoChargeClosure1798000000004 implements MigrationInterface {
  name = 'AddRenewalReconciliationAndNoChargeClosure1798000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "FINANCE_INVOICES"
        ADD CONSTRAINT "CHK_finance_invoices_closed_no_charge"
        CHECK (status <> 'closed_no_charge' OR (total_amount = 0 AND paid_at IS NULL));
      CREATE UNIQUE INDEX "UQ_membership_history_no_charge_cycle"
        ON "MEMBERSHIPS_MEMBERSHIP_HISTORY" (organization_id, membership_id, reference_id)
        WHERE reference_type = 'renew_no_charge';
      CREATE TABLE "FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS" (
        organization_id uuid NOT NULL,
        payment_id uuid NOT NULL,
        invoice_id uuid NOT NULL REFERENCES "FINANCE_INVOICES" (id),
        membership_id uuid NOT NULL,
        cancellation_history_id uuid REFERENCES "MEMBERSHIPS_MEMBERSHIP_HISTORY" (id),
        recipient text NOT NULL,
        observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY (organization_id, payment_id),
        CONSTRAINT "FK_renewal_reconciliation_payment"
          FOREIGN KEY (organization_id, payment_id) REFERENCES "FINANCE_PAYMENTS" (organization_id, id)
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS";
      DROP INDEX "UQ_membership_history_no_charge_cycle";
      ALTER TABLE "FINANCE_INVOICES" DROP CONSTRAINT "CHK_finance_invoices_closed_no_charge";
    `);
  }
}
