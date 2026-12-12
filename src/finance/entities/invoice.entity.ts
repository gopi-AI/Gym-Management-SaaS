import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * Invoice.
 *
 * Columns follow `docs/database-plan.md` (ERD `FINANCE_INVOICES`):
 *   id, organization_id, branch_id, member_id, membership_id, invoice_number,
 *   invoice_date, due_date, subtotal, tax_amount, total_amount, status, paid_at,
 *   created_at, updated_at
 *
 * Monetary columns use NUMERIC(15,2) per the database plan's Conventions
 * section ("Monetary values: NUMERIC(15, 2) for currency amounts").
 *
 * `status` follows the Invoice state machine in `docs/domain-map.md`:
 *   draft -> sent -> partially_paid -> paid
 *   sent -> closed_no_charge (fulfilled, fully discounted renewal)
 *   draft | sent | partially_paid -> void
 *
 * The amount actually paid is NOT denormalised here: it is derived from the
 * succeeded payments linked to the invoice, so the payments table stays the
 * single source of truth and no schema column is invented.
 */
@Entity('FINANCE_INVOICES')
@Index(['organization_id', 'invoice_number'], { unique: true })
@Index(['organization_id', 'status'])
@Index(['member_id', 'invoice_date'])
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  @Index()
  organization_id!: string;

  @Column({ type: 'uuid', nullable: true })
  branch_id?: string | null;

  @Column({ type: 'uuid' })
  @Index()
  member_id!: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  membership_id?: string | null;

  /** Per-organization sequential number (e.g. INV-000001). */
  @Column({ type: 'varchar', length: 50 })
  invoice_number!: string;

  @Column({ type: 'timestamptz' })
  invoice_date!: Date;

  @Column({ type: 'timestamptz' })
  due_date!: Date;

  @Column({ type: 'decimal', precision: 15, scale: 2 })
  subtotal!: string;

  /**
   * Tax is explicitly OUT OF SCOPE for this Phase 1 pass. The column exists
   * because the database plan specifies it; it is always written as 0.00 and
   * has a follow-up ticket rather than a half-built tax engine.
   */
  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  tax_amount!: string;

  @Column({ type: 'decimal', precision: 15, scale: 2 })
  total_amount!: string;

  /**
   * WP-04C2-P2 — durable, immutable currency identity for this transaction.
   *
   * ISO-4217 code, the same `character varying(3)` representation the repository
   * already uses for `TENANCY_ORGANIZATIONS.currency`,
   * `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` and the PT snapshot columns.
   * The invoice is the only independent financial root in Finance: payments,
   * refunds, credit notes, items, tax lines and discounts reach it through a NOT
   * NULL foreign key, so they inherit this value instead of duplicating a column.
   *
   * `NULL` means **currency unknown** — every row that predates this column, and
   * any new invoice whose membership carries no currency snapshot. It is never
   * backfilled from, or resolved against, the organization's current setting: a
   * mutable setting must not re-denominate history (CUR-04, CUR-10).
   *
   * `update: false` makes the value write-once at the ORM level — no `save()` or
   * ordinary update path can change an established snapshot (CUR-02 immutability).
   * `select: false` keeps an internal representation column out of the default
   * projection, so it cannot leak into an HTTP response or an event payload by
   * serialization accident; readers must select it explicitly.
   *
   * NOT claimed: protection against arbitrary direct SQL, and no database backstop
   * (constraint/trigger/privilege) is activated — that is CUR-07/WP-04C2-P5 work.
   */
  @Column({ type: 'varchar', length: 3, nullable: true, select: false, update: false })
  currency?: string | null;

  @Column({ type: 'varchar', length: 50, default: 'draft' })
  status!: string;

  @Column({ type: 'timestamptz', nullable: true })
  paid_at?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
