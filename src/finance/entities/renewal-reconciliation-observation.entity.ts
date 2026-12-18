import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** Finance Operations work item for a provider settlement after cancellation. */
@Entity('FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS')
export class RenewalReconciliationObservation {
  @PrimaryColumn({ type: 'uuid' })
  organization_id!: string;

  @PrimaryColumn({ type: 'uuid' })
  payment_id!: string;

  @Column({ type: 'uuid' })
  invoice_id!: string;

  @Column({ type: 'uuid' })
  membership_id!: string;

  @Column({ type: 'uuid', nullable: true })
  cancellation_history_id!: string | null;

  @Column({ type: 'text' })
  recipient!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  observed_at!: Date;
}
