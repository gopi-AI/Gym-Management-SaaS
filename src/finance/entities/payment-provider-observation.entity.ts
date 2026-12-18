import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { ProviderEvidence, ProviderOutcomeClass } from '../provider-identity';

@Entity('FINANCE_PAYMENT_PROVIDER_OBSERVATIONS')
export class PaymentProviderObservation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  organization_id!: string;

  @Column({ type: 'uuid' })
  provider_operation_id!: string;

  @Column({ type: 'uuid', nullable: true })
  attempt_id!: string | null;

  @Column({ type: 'varchar', length: 32 })
  observation_kind!: 'transport' | 'response' | 'webhook';

  @Column({ type: 'varchar', length: 32 })
  outcome_class!: ProviderOutcomeClass;

  @Column({ type: 'integer', nullable: true })
  transmission_no!: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  provider_request_id!: string | null;

  @Column({ type: 'char', length: 64 })
  content_sha256!: string;

  @Column({ type: 'boolean', default: false })
  evidence_conflict!: boolean;

  @Column({ type: 'jsonb' })
  evidence!: ProviderEvidence;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
