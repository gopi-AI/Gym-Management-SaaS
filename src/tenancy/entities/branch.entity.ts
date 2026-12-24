import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * Branch row. The composite unique key on (id, organization_id) supports the
 * composite tenant foreign keys from TENANCY_BRANCH_SETTINGS and
 * TENANCY_BRANCH_SETTINGS_HISTORY added in migration 1798000000009.
 */
@Entity('TENANCY_BRANCHES')
@Index(['id', 'organization_id'], { unique: true })
export class Branch {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  organization_id!: string;

  @Column({ type: 'varchar', length: 255 })
  @Index()
  name!: string;

  @Column({ type: 'varchar', length: 500 })
  address!: string;

  @Column({ type: 'varchar', length: 50 })
  phone!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @Column({ type: 'boolean', default: true })
  @Index()
  is_active!: boolean;
}