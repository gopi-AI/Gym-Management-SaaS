import { BadRequestException, ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/**
 * WP-04C2-P3 — organization billing-currency coordination and freeze.
 *
 * The approved policy (CUR-01/CUR-03 + owner decisions D-1..D-5, 2026-12-07)
 * makes `TENANCY_ORGANIZATIONS.currency` (S1) the single authoritative billing
 * currency and freezes it once any *applicable financial history* exists. This
 * module is the ONE place that predicate, its coordination lock and the currency
 * compatibility rule live, so every writer and the settings change agree.
 *
 * Coordination model (conditionally approved, section 10 of the ratification):
 *   - a currency change takes FOR UPDATE on the organization row, then counts
 *     applicable history and refuses if any exists;
 *   - every applicable first writer takes FOR SHARE on the organization row for
 *     the duration of its transaction, then resolves/validates currency under it.
 * Because the settings change touches ONLY the organization row, taking the
 * shared lock at the OUTERMOST point of each writer can never form a cycle with
 * it; among writers the organization row is always acquired first, so no new
 * deadlock is introduced (the existing slot -> membership -> invoice-counter
 * order is preserved AFTER the organization lock).
 *
 * This module performs no writes; it reads the organization row and asks
 * existence questions over existing tables only. No schema change.
 */

const ORGANIZATION_TABLE = 'TENANCY_ORGANIZATIONS';

/**
 * Tables whose persisted rows count as applicable financial history for the
 * freeze (CUR-03 + D-1..D-4), plus the row predicate that makes a row
 * financially meaningful (D-2):
 *
 *  - FINANCE_INVOICES          : any row (D-4 — draft/sent/paid/void/zero/unknown all count).
 *  - PT_PACKAGES               : any row (D-1 — currency-snapshot monetary root).
 *  - INVENTORY_PURCHASE_ORDERS : any row (D-2 purchase cost).
 *  - INVENTORY_LOTS            : any row (D-2 valuation; unit_cost NOT NULL).
 *  - INVENTORY_TRANSACTIONS    : only rows with a non-null unit_cost (D-2 cost of
 *                                goods); a quantity-only movement does NOT qualify.
 *
 * Catalog prices (INVENTORY_ITEMS.selling_price) and plan list prices are NOT
 * history (D-3) and are intentionally absent.
 */
const APPLICABLE_HISTORY_EXISTS_SQL = `
  SELECT (
       EXISTS (SELECT 1 FROM "FINANCE_INVOICES" WHERE organization_id = $1)
    OR EXISTS (SELECT 1 FROM "PT_PACKAGES" WHERE organization_id = $1)
    OR EXISTS (SELECT 1 FROM "INVENTORY_PURCHASE_ORDERS" WHERE organization_id = $1)
    OR EXISTS (SELECT 1 FROM "INVENTORY_LOTS" WHERE organization_id = $1)
    OR EXISTS (SELECT 1 FROM "INVENTORY_TRANSACTIONS" WHERE organization_id = $1 AND unit_cost IS NOT NULL)
  ) AS "exists"`;

export const ORGANIZATION_CURRENCY_FROZEN_MESSAGE =
  'The organization billing currency cannot change after financial history exists.';

export const ORGANIZATION_CURRENCY_MISMATCH_MESSAGE =
  'The currency is incompatible with the organization billing currency.';

/**
 * A unit-test transaction-manager mock may expose getRepository/createQueryBuilder
 * but not query. The organization lock and history predicate are only meaningful
 * on a real connection, so a manager without query (unit-mock context) is treated
 * as "no lock, unknown currency" rather than throwing. Production managers are
 * real EntityManagers and always have it.
 */
function supportsQuery(manager: EntityManager): boolean {
  return typeof (manager as unknown as { query?: unknown }).query === 'function';
}

/**
 * Acquire FOR SHARE on the organization row for a monetary first writer and
 * return the authoritative billing currency (S1). Concurrent writers share the
 * lock; a currency change (FOR UPDATE) serialises against every in-flight writer,
 * which is what makes the freeze atomic with the first write.
 *
 * Returns null when the organization row is absent, when currency is null, or in
 * a unit-mock context (no query).
 */
export async function lockOrganizationBillingCurrencyForWrite(
  manager: EntityManager,
  organizationId: string,
): Promise<string | null> {
  if (!supportsQuery(manager)) return null;
  const rows: Array<{ currency: string | null }> =
    (await manager.query(
      `SELECT "currency" FROM "${ORGANIZATION_TABLE}" WHERE "id" = $1 FOR SHARE`,
      [organizationId],
    )) ?? [];
  return rows.length > 0 ? rows[0].currency ?? null : null;
}

/**
 * Lock the organization row FOR UPDATE for a currency change and return the
 * current authoritative currency. The lock is acquired BEFORE the history count
 * in {@link assertOrganizationCurrencyChangeAllowed}, so under READ COMMITTED the
 * later count statement observes every first writer that committed while this
 * transaction waited for the lock.
 */
export async function lockOrganizationBillingCurrencyForChange(
  manager: EntityManager,
  organizationId: string,
): Promise<string | null> {
  const rows: Array<{ currency: string | null }> = await manager.query(
    `SELECT "currency" FROM "${ORGANIZATION_TABLE}" WHERE "id" = $1 FOR UPDATE`,
    [organizationId],
  );
  return rows.length > 0 ? rows[0].currency ?? null : null;
}

/** Whether the organization has any applicable financial history (CUR-03/D-1..D-4). */
export async function organizationHasApplicableFinancialHistory(
  manager: EntityManager,
  organizationId: string,
): Promise<boolean> {
  if (!supportsQuery(manager)) return false;
  const rows: Array<{ exists: boolean }> = await manager.query(
    APPLICABLE_HISTORY_EXISTS_SQL,
    [organizationId],
  );
  return rows.length > 0 && rows[0].exists === true;
}

/**
 * Guard a change of the authoritative billing currency. MUST be called on the
 * settings transaction AFTER {@link lockOrganizationBillingCurrencyForChange}.
 * A no-op (same currency, or no currency in the request) is always permitted.
 * A genuine change is refused once any applicable history exists.
 */
export async function assertOrganizationCurrencyChangeAllowed(
  manager: EntityManager,
  organizationId: string,
  currentCurrency: string | null,
  requestedCurrency: string | null | undefined,
): Promise<void> {
  if (requestedCurrency === undefined || requestedCurrency === null) return;
  if (requestedCurrency === currentCurrency) return;
  if (await organizationHasApplicableFinancialHistory(manager, organizationId)) {
    throw new ConflictException(ORGANIZATION_CURRENCY_FROZEN_MESSAGE);
  }
}

/**
 * Currency compatibility: two known (non-null) codes are incompatible when they
 * differ. An unknown (null) code is never an incompatibility on its own
 * (CUR-10 / D-3 — unknown history is preserved, not invented or blanket-refused).
 */
export function isKnownCurrencyIncompatible(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  return a != null && b != null && a !== b;
}

/**
 * Refuse new financial activity whose known currency conflicts with the
 * authoritative billing currency (D-3). No-op when either side is unknown.
 */
export function assertKnownCurrencyCompatible(
  activityCurrency: string | null | undefined,
  organizationCurrency: string | null | undefined,
): void {
  if (isKnownCurrencyIncompatible(activityCurrency, organizationCurrency)) {
    throw new BadRequestException(ORGANIZATION_CURRENCY_MISMATCH_MESSAGE);
  }
}

