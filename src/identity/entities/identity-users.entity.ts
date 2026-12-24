import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * Global identity account. `email` is unique across every row (active and
 * inactive) under the expression unique index `UQ_identity_users_email_normalized`
 * added by migration 1798000000010. The database function
 * `public.identity_email_normalize(email)` is the single normalization
 * authority: the index, the BEFORE INSERT/UPDATE trigger that canonicalizes
 * every written email, and every lookup predicate use it. Legacy rows are not
 * rewritten; lookups normalize the stored column on read. The expression index
 * cannot be represented by a column-level `@Index`, and `synchronize` is
 * disabled.
 */
@Entity('IDENTITY_USERS')
export class IdentityUser {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  password_hash!: string;

  @Column({ type: 'varchar', length: 255 })
  first_name!: string;

  @Column({ type: 'varchar', length: 255 })
  last_name!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  phone?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @Column({ type: 'integer', default: 1, select: false, insert: false, update: false })
  auth_generation!: number;

  @Column({ type: 'boolean', default: false })
  email_verified!: boolean;

  @Column({ type: 'boolean', default: false })
  is_mfa_enabled!: boolean;
}
