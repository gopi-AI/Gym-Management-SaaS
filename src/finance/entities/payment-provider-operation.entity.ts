import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { ProviderOperationState, ProviderRequestIdentity } from '../provider-identity';

@Entity('FINANCE_PAYMENT_PROVIDER_OPERATIONS')
export class PaymentProviderOperation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  organization_id!: string;

  @Column({ type: 'uuid' })
  payment_id!: string;

  @Column({ type: 'varchar', length: 255 })
  provider_account_id!: string;

  @Column({ type: 'varchar', length: 4 })
  provider_environment!: string;

  @Column({ type: 'varchar', length: 255 })
  provider_key!: string;

  @Column({ type: 'jsonb' })
  request_identity!: ProviderRequestIdentity;

  @Column({ type: 'char', length: 64 })
  equivalence_sha256!: string;

  @Column({ type: 'varchar', length: 40, default: 'prepared' })
  state!: ProviderOperationState;

  @Column({ type: 'integer', default: 0 })
  ownership_generation!: number;

  @Column({ type: 'timestamptz', nullable: true })
  lease_expires_at!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
