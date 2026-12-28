import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('FINANCE_PAYMENT_DISPATCH_ATTEMPTS')
export class PaymentDispatchAttempt {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  organization_id!: string;

  @Column({ type: 'uuid' })
  provider_operation_id!: string;

  @Column({ type: 'integer' })
  ownership_generation!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
