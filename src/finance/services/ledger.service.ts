import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MembersService } from '../../members/services/members.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { sumMoney, toMoney } from '../finance.constants';
import { QueryFinancialReportDto } from '../dto/query-financial-report.dto';
import {
  AgeingBucket,
  FINANCE_LEDGER_VIEWS,
  ReportPeriod,
  ageingBucket,
  ageingBucketIndex,
  outstandingStatusIndex,
  sqlIdentifier,
} from '../ledger.constants';

/**
 * P3-01 Finance ledger read service (`docs/phase3-scoping-plan.md` §1).
 *
 * This service ONLY reads. It is the whole point of the task: the ledger is a
 * read model derived from `FINANCE_INVOICES` / `FINANCE_PAYMENTS`, never a
 * second source of truth. Consequently:
 *
 *   - no repository write method is called anywhere in this file, and no
 *     `EntityManager`/`transaction` is used (asserted by
 *     `ledger.service.spec.ts`);
 *   - every query is issued as an explicitly org-scoped raw `SELECT` against a
 *     view through the injected `DataSource`, with the authorized organization
 *     bound as a parameter (`WHERE organization_id = $1`) — §1's prescribed
 *     pattern, matching how the views expose `organization_id`;
 *   - the views carry no TypeORM entity, so nothing here can be mistaken for a
 *     writable table.
 *
 * The organization is never taken from the request: it is derived from the
 * authorized tenant context (same pattern as `InvoicesService` and
 * `MembershipsService`), so one tenant cannot read another's ledger.
 */

/**
 * WP-04C2-P5 (P5-D1) — money is reported in the currency the TRANSACTION was
 * recorded in, never in whatever the organization's setting happens to say now.
 *
 * The rule this file implements, in one place: a legacy scalar total is populated
 * ONLY when the relevant monetary population is exactly one known currency and
 * contains no unknown-currency row. Otherwise it is `null` — never `0.00`, and
 * never one currency picked out of several. `currency_totals` always carries the
 * full per-currency breakdown, and the unknown-currency row (if any) is disclosed
 * through `unknown_currency_excluded` plus a count.
 */

/** Shared shape of one currency-dimensioned monetary total. */
export interface CurrencyMonetaryTotal {
  /** The authoritative transaction currency, or `null` when it is unknown. */
  currency: string | null;
  /** `true` for the unknown-currency row: no denomination was ever recorded. */
  is_unknown: boolean;
}

/** One currency row of `GET /v1/members/{id}/outstanding-balance`. */
export interface MemberOutstandingCurrencyTotal extends CurrencyMonetaryTotal {
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  invoice_count: number;
}

/** One currency row of `GET /v1/financial-reports/revenue-summary`. */
export interface RevenueCurrencyTotal extends CurrencyMonetaryTotal {
  revenue_amount: string;
  payment_count: number;
}

/** One currency row of `GET /v1/financial-reports/outstanding-by-status`. */
export interface OutstandingCurrencyTotal extends CurrencyMonetaryTotal {
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  invoice_count: number;
}

/**
 * The single-known-currency rule, in one place (design §B.4).
 *
 * Returns the currency when the population is exactly one known currency and has
 * no unknown row; otherwise `null`. A caller with no rows at all must handle the
 * empty case itself — an empty population keeps the pre-P5 `"0.00"` answer.
 */
function singleKnownCurrency(currencies: Array<string | null>): string | null {
  const distinct = new Set<string | null>(currencies);
  if (distinct.size !== 1) return null;
  const [only] = [...distinct];
  return only ?? null;
}

/** Order currency rows deterministically: known codes A→Z, the unknown row last. */
function compareCurrencyRows(a: CurrencyMonetaryTotal, b: CurrencyMonetaryTotal): number {
  if (a.is_unknown !== b.is_unknown) return a.is_unknown ? 1 : -1;
  return String(a.currency ?? '').localeCompare(String(b.currency ?? ''));
}

/** The disclosure sentence for a withheld unknown-currency population. */
function unknownCurrencyNote(count: number, amount: string, scalar: string): string {
  const invoiceWord = count === 1 ? 'invoice has' : 'invoices have';
  return `${count} ${invoiceWord} no recorded currency; their ${amount} is excluded from ${scalar}`;
}

/**
 * Collapse the per-currency view rows into one entry per currency.
 *
 * The view already groups by (`organization_id`, `member_id`, `currency`), so in
 * practice this is a 1:1 mapping; it folds anyway so that a future change to the
 * view's grouping key cannot silently produce two rows for the same currency and
 * two competing totals.
 */
function foldMemberRowsByCurrency(
  rows: MemberOutstandingRow[],
): MemberOutstandingCurrencyTotal[] {
  const grouped = new Map<string | null, MemberOutstandingRow[]>();
  for (const row of rows) {
    const key = row.currency ?? null;
    const existing = grouped.get(key);
    if (existing) existing.push(row);
    else grouped.set(key, [row]);
  }
  return [...grouped.entries()]
    .map(([currency, groupRows]) => ({
      currency,
      is_unknown: currency === null,
      total_invoiced: sumMoney(groupRows.map((row) => row.total_invoiced)),
      total_paid: sumMoney(groupRows.map((row) => row.total_paid)),
      outstanding_balance: sumMoney(groupRows.map((row) => row.outstanding_balance)),
      invoice_count: groupRows.reduce((total, row) => total + Number(row.invoice_count), 0),
    }))
    .sort(compareCurrencyRows);
}

/** Same fold for the by-status view, which reports the same four money figures. */
function foldStatusRowsByCurrency(
  rows: OutstandingByStatusRow[],
): OutstandingCurrencyTotal[] {
  const grouped = new Map<string | null, OutstandingByStatusRow[]>();
  for (const row of rows) {
    const key = row.currency ?? null;
    const existing = grouped.get(key);
    if (existing) existing.push(row);
    else grouped.set(key, [row]);
  }
  return [...grouped.entries()]
    .map(([currency, groupRows]) => ({
      currency,
      is_unknown: currency === null,
      total_invoiced: sumMoney(groupRows.map((row) => row.total_invoiced)),
      total_paid: sumMoney(groupRows.map((row) => row.total_paid)),
      outstanding_balance: sumMoney(groupRows.map((row) => row.outstanding_balance)),
      invoice_count: groupRows.reduce((total, row) => total + Number(row.invoice_count), 0),
    }))
    .sort(compareCurrencyRows);
}

/** Same fold for revenue: net amount and the payment count that produced it. */
function foldRevenueRowsByCurrency(rows: RevenueRow[]): RevenueCurrencyTotal[] {
  const grouped = new Map<string | null, RevenueRow[]>();
  for (const row of rows) {
    const key = row.currency ?? null;
    const existing = grouped.get(key);
    if (existing) existing.push(row);
    else grouped.set(key, [row]);
  }
  return [...grouped.entries()]
    .map(([currency, groupRows]) => ({
      currency,
      is_unknown: currency === null,
      revenue_amount: sumMoney(groupRows.map((row) => row.revenue_amount)),
      payment_count: groupRows.reduce((total, row) => total + Number(row.payment_count), 0),
    }))
    .sort(compareCurrencyRows);
}

/**
 * The oldest outstanding invoice of a member, across every currency row.
 *
 * Ageing is a member-level fact: a member with a USD invoice due in March and a
 * EUR invoice due in January is 90+ overdue regardless of denomination, so this
 * is the minimum due date over the whole population, not the first row's.
 */
function oldestDueDate(rows: MemberOutstandingRow[]): string | null {
  const dates = rows
    .filter((row) => row.oldest_due_date !== null && row.oldest_due_date !== undefined)
    .map((row) => toDateString(row.oldest_due_date as Date | string))
    .sort();
  return dates.length > 0 ? dates[0] : null;
}

/** The worst overdue count across every currency row (same reasoning as above). */
function worstDaysOverdue(rows: MemberOutstandingRow[]): number {
  return rows.reduce((worst, row) => Math.max(worst, Number(row.days_overdue ?? 0)), 0);
}

/**
 * `date` columns come back from `pg` as `YYYY-MM-DD` strings, but a driver that
 * materialises them as `Date` would shift them by the local offset. Both shapes
 * are normalised to a plain calendar date.
 *
 * The `Date` branch deliberately reads LOCAL calendar parts rather than
 * `toISOString()`. `pg` builds a `date` as local midnight, so in any non-UTC
 * server timezone `toISOString().slice(0, 10)` would report the PREVIOUS day
 * (e.g. `2026-06-20` in IST serialises as `2026-06-19T18:30:00.000Z`) — every
 * reported period would be off by one. Local getters round-trip the calendar
 * date exactly.
 */
function toDateString(value: Date | string): string {
  if (!(value instanceof Date)) return String(value).slice(0, 10);
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/** Response of `GET /v1/members/{id}/outstanding-balance`. */
export interface MemberOutstandingBalance {
  member_id: string;
  organization_id: string;
  /**
   * The one known transaction currency of this member's outstanding invoices, or
   * `null` when the population is mixed or partly unknown. For a member with no
   * outstanding invoice at all it is the organization setting and every scalar is
   * `0.00` (an empty population is not a denomination claim).
   */
  currency: string | null;
  /** total_invoiced - total_paid - credited, floored at 0.00; `null` unless single-currency. */
  outstanding_balance: string | null;
  /** Sum of `total_amount` over invoices still in an outstanding status; `null` unless single-currency. */
  total_invoiced: string | null;
  /** Succeeded payments applied to those invoices; `null` unless single-currency. */
  total_paid: string | null;
  /** NON-monetary: the number of outstanding invoices across every currency row. */
  invoice_count: number;
  oldest_due_date: string | null;
  /** Whole days the oldest outstanding invoice is past its due date. */
  days_overdue: number;
  /** Ageing bucket of the oldest outstanding invoice. */
  ageing_bucket: AgeingBucket;
  /** One row per currency actually present, unknown-currency row last. */
  currency_totals: MemberOutstandingCurrencyTotal[];
  /** `true` when at least one invoice was withheld from the scalars for lack of provenance. */
  unknown_currency_excluded: boolean;
  /** Human-readable statement of the exclusion, or `null` when nothing was excluded. */
  unknown_currency_note: string | null;
}


/** One rolled-up period of `GET /v1/financial-reports/revenue-summary`. */
export interface RevenueSummaryBucket {
  period_start: string;
  branch_id: string | null;
  /** The TRANSACTION currency of the payments behind the bucket; `null` = unknown. */
  currency: string | null;
  payment_count: number;
  revenue_amount: string;
}

/** Response of `GET /v1/financial-reports/revenue-summary`. */
export interface RevenueSummary {
  organization_id: string;
  from: string | null;
  to: string | null;
  period: ReportPeriod;
  branch_id: string | null;
  /** Net revenue when the population is single-currency; otherwise `null`. */
  total_revenue: string | null;
  /** Code `total_revenue` is denominated in, else `null`. */
  total_revenue_currency: string | null;
  buckets: RevenueSummaryBucket[];
  currency_totals: RevenueCurrencyTotal[];
  unknown_currency_excluded: boolean;
}

/** One status/ageing/currency row of `GET /v1/financial-reports/outstanding-by-status`. */
export interface OutstandingByStatusBucket {
  status: string;
  ageing_bucket: string;
  invoice_count: number;
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  /**
   * APPENDED last in P5. Without it the bucket's money fields would themselves be
   * a cross-currency denominated total, which CUR-06 forbids — so the currency is
   * part of the bucket's identity, not decoration.
   */
  currency: string | null;
}

/** Response of `GET /v1/financial-reports/outstanding-by-status`. */
export interface OutstandingByStatus {
  organization_id: string;
  /** Outstanding total when the population is single-currency; otherwise `null`. */
  total_outstanding: string | null;
  /** Code `total_outstanding` is denominated in, else `null`. */
  total_outstanding_currency: string | null;
  buckets: OutstandingByStatusBucket[];
  currency_totals: OutstandingCurrencyTotal[];
  unknown_currency_excluded: boolean;
  unknown_currency_note: string | null;
}


/** Raw shape of a `V_FINANCE_MEMBER_OUTSTANDING` row. */
interface MemberOutstandingRow {
  organization_id: string;
  member_id: string;
  currency: string | null;
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  invoice_count: string | number;
  oldest_due_date: Date | string | null;
  days_overdue: string | number | null;
}

/** Raw shape of a rolled-up `V_FINANCE_REVENUE_BY_PERIOD` row. */
interface RevenueRow {
  branch_id: string | null;
  currency: string | null;
  period_start: Date | string;
  payment_count: string | number;
  revenue_amount: string;
}

/** Raw shape of a `V_FINANCE_OUTSTANDING_BY_STATUS` row (P5 adds `currency`). */
interface OutstandingByStatusRow {
  status: string;
  ageing_bucket: string;
  invoice_count: string | number;
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  currency: string | null;
}

@Injectable()
export class LedgerService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly membersService: MembersService,
    private readonly tenantContextService: TenantContextService,
  ) {}

  /**
   * Authorized organization, mirroring `InvoicesService.resolveAuthorizedOrg`.
   * Duplicated deliberately: it is the same three-line tenant rule used by the
   * other finance/membership services, and extracting it would put a shared
   * tenant helper between the services and the context they authorize against.
   */
  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  /** Read-only lookup of the organization's currency (an existing table). */
  private async resolveOrgCurrency(organizationId: string): Promise<string | null> {
    const rows: Array<{ currency: string | null }> = await this.dataSource.query(
      'SELECT currency FROM "TENANCY_ORGANIZATIONS" WHERE id = $1',
      [organizationId],
    );
    return rows.length > 0 ? rows[0].currency : null;
  }

  /**
   * Outstanding balance for one member (`GET /v1/members/{id}/outstanding-balance`).
   *
   * Reads `V_FINANCE_MEMBER_OUTSTANDING`, which §1 defines as: the sum of
   * `total_amount` over invoices in an outstanding status, minus the succeeded
   * payments applied to those invoices, floored at zero.
   *
   * Two properties worth knowing:
   *   - A fully paid or voided invoice contributes nothing: it is excluded from
   *     the view, and its net contribution to the balance was zero anyway.
   *   - `total_paid` counts only payments against *still-outstanding* invoices,
   *     so `total_invoiced - total_paid` is exactly `outstanding_balance` unless
   *     the floor applied (an over-payment).
   */
  async getMemberOutstandingBalance(memberId: string): Promise<MemberOutstandingBalance> {
    const organizationId = await this.resolveAuthorizedOrg();

    // Member validation through MembersService (provided by MembersModule):
    // `findOne` is org-scoped and throws NotFoundException for a member of
    // another organization, so the endpoint cannot be used to probe for
    // cross-tenant member ids.
    await this.membersService.findOne(memberId);

    const rows: MemberOutstandingRow[] = await this.dataSource.query(
      `SELECT organization_id, member_id, currency, total_invoiced, total_paid,
              outstanding_balance, invoice_count, oldest_due_date, days_overdue
         FROM ${sqlIdentifier(FINANCE_LEDGER_VIEWS.MEMBER_OUTSTANDING)}
        WHERE organization_id = $1 AND member_id = $2`,
      [organizationId, memberId],
    );

    if (rows.length === 0) {
      // A member with nothing owed has no view row: the view is derived from
      // invoices, so "nothing outstanding" is the absence of a row rather than a
      // 0.00 row. An EMPTY population is not a denomination claim, so the
      // organization setting is still reported here and every scalar is 0.00 —
      // distinguishable from an all-unknown population by `currency_totals`
      // (empty here, one `is_unknown` row there).
      return {
        member_id: memberId,
        organization_id: organizationId,
        currency: await this.resolveOrgCurrency(organizationId),
        outstanding_balance: '0.00',
        total_invoiced: '0.00',
        total_paid: '0.00',
        invoice_count: 0,
        oldest_due_date: null,
        days_overdue: 0,
        ageing_bucket: ageingBucket(0),
        currency_totals: [],
        unknown_currency_excluded: false,
        unknown_currency_note: null,
      };
    }

    const currencyTotals = foldMemberRowsByCurrency(rows);
    const currency = singleKnownCurrency(rows.map((row) => row.currency ?? null));
    const single = currency === null ? undefined : currencyTotals[0];
    const unknownTotal = currencyTotals.find((total) => total.is_unknown);

    return {
      member_id: rows[0].member_id,
      organization_id: rows[0].organization_id,
      currency,
      outstanding_balance: single ? single.outstanding_balance : null,
      total_invoiced: single ? single.total_invoiced : null,
      total_paid: single ? single.total_paid : null,
      // NON-monetary: the member still has this many outstanding invoices.
      invoice_count: currencyTotals.reduce((total, row) => total + row.invoice_count, 0),
      oldest_due_date: oldestDueDate(rows),
      days_overdue: worstDaysOverdue(rows),
      ageing_bucket: ageingBucket(worstDaysOverdue(rows)),
      currency_totals: currencyTotals,
      unknown_currency_excluded: unknownTotal !== undefined,
      unknown_currency_note: unknownTotal
        ? unknownCurrencyNote(
            unknownTotal.invoice_count,
            unknownTotal.outstanding_balance,
            'outstanding_balance',
          )
        : null,
    };
  }

  /**
   * Revenue by period (`GET /v1/financial-reports/revenue-summary`).
   *
   * `V_FINANCE_REVENUE_BY_PERIOD` stores one row per day; this rolls those rows
   * up to the requested `period` with `date_trunc`. Since P3-02 the view nets off
   * succeeded refunds, so the figure is NET revenue.
   *
   * WP-04C2-P5: each bucket's `currency` is the TRANSACTION currency of the
   * payment behind it (inherited from the parent invoice), not the organization
   * setting, and `total_revenue` is populated only when the whole window is one
   * known currency. A mixed or partly-unknown window returns `null` plus
   * `currency_totals`, so no caller is ever handed a cross-currency sum labelled
   * as if it were one denomination.
   */
  async getRevenueSummary(query: QueryFinancialReportDto): Promise<RevenueSummary> {
    const organizationId = await this.resolveAuthorizedOrg();
    const period: ReportPeriod = query.period ?? 'month';

    // $1 is always the authorized organization and $2 the roll-up granularity,
    // so every later parameter is appended in order and referenced by position.
    const params: unknown[] = [organizationId, period];
    const filters: string[] = ['organization_id = $1'];

    if (query.branch_id) {
      params.push(query.branch_id);
      filters.push(`branch_id = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      filters.push(`period_start >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      filters.push(`period_start <= $${params.length}::date`);
    }

    // The inner query rolls each day up to the requested granularity, because
    // the view stores the finest period; the outer one re-aggregates across
    // branches/currencies, matching the view's own grouping keys.
    const rows: RevenueRow[] = await this.dataSource.query(
      `SELECT organization_id, branch_id, currency, period_start,
              SUM(payment_count) AS payment_count,
              SUM(revenue_amount) AS revenue_amount
         FROM (
             SELECT organization_id, branch_id, currency,
                    date_trunc($2::text, period_start::timestamp)::date AS period_start,
                    payment_count, revenue_amount
               FROM ${sqlIdentifier(FINANCE_LEDGER_VIEWS.REVENUE_BY_PERIOD)}
              WHERE ${filters.join(' AND ')}
         ) periods
        GROUP BY organization_id, branch_id, currency, period_start
        ORDER BY period_start ASC, branch_id ASC NULLS FIRST, currency ASC`,
      params,
    );

    const buckets: RevenueSummaryBucket[] = rows.map((row) => ({
      period_start: toDateString(row.period_start),
      branch_id: row.branch_id,
      currency: row.currency ?? null,
      payment_count: Number(row.payment_count),
      revenue_amount: toMoney(row.revenue_amount),
    }));

    const currencyTotals = foldRevenueRowsByCurrency(rows);
    const currency = singleKnownCurrency(rows.map((row) => row.currency ?? null));
    const unknownExcluded = currencyTotals.some((total) => total.is_unknown);

    // Empty population: today's exact bytes are kept (`0.00`, denominated in the
    // organization's own setting) because there is no money to denominate. Mixed
    // or partly-unknown: `null`, never a cross-currency sum.
    const totalRevenue =
      currencyTotals.length === 0 ? '0.00' : (currency === null ? null : currencyTotals[0].revenue_amount);
    const totalRevenueCurrency =
      currencyTotals.length === 0 ? await this.resolveOrgCurrency(organizationId) : currency;

    return {
      organization_id: organizationId,
      from: query.from ?? null,
      to: query.to ?? null,
      period,
      branch_id: query.branch_id ?? null,
      total_revenue: totalRevenue,
      total_revenue_currency: totalRevenueCurrency,
      buckets,
      currency_totals: currencyTotals,
      unknown_currency_excluded: unknownExcluded,
    };
  }

  /**
   * Outstanding invoices grouped by status, ageing bucket and currency
   * (`GET /v1/financial-reports/outstanding-by-status`).
   *
   * WP-04C2-P5: a currency code IS reported now — as part of each bucket's
   * identity and as the `currency_totals` dimension — because the previous
   * currency-free shape summed different denominations into one unlabelled
   * figure. A bucket's money fields are same-currency by construction, and the
   * legacy `total_outstanding` scalar is `null` unless the whole population is
   * one known currency.
   *
   * Rows are ordered by status (the order money becomes owed: draft → sent →
   * partially_paid), then by ageing severity, then by currency (unknown last), so
   * the response reads as a conventional ageing report.
   */
  async getOutstandingByStatus(): Promise<OutstandingByStatus> {
    const organizationId = await this.resolveAuthorizedOrg();

    const rows: OutstandingByStatusRow[] = await this.dataSource.query(
      `SELECT status, ageing_bucket, invoice_count, total_invoiced, total_paid, outstanding_balance,
              currency
         FROM ${sqlIdentifier(FINANCE_LEDGER_VIEWS.OUTSTANDING_BY_STATUS)}
        WHERE organization_id = $1`,
      [organizationId],
    );

    const buckets: OutstandingByStatusBucket[] = rows
      .map((row) => ({
        status: row.status,
        ageing_bucket: row.ageing_bucket,
        invoice_count: Number(row.invoice_count),
        total_invoiced: toMoney(row.total_invoiced),
        total_paid: toMoney(row.total_paid),
        outstanding_balance: toMoney(row.outstanding_balance),
        currency: row.currency ?? null,
      }))
      .sort(
        (a, b) =>
          outstandingStatusIndex(a.status) - outstandingStatusIndex(b.status) ||
          ageingBucketIndex(a.ageing_bucket) - ageingBucketIndex(b.ageing_bucket) ||
          compareCurrencyRows(
            { currency: a.currency, is_unknown: a.currency === null },
            { currency: b.currency, is_unknown: b.currency === null },
          ),
      );

    const currencyTotals = foldStatusRowsByCurrency(rows);
    const currency = singleKnownCurrency(rows.map((row) => row.currency ?? null));
    const unknownTotal = currencyTotals.find((total) => total.is_unknown);

    // Empty population keeps today's exact bytes; mixed or partly unknown is
    // `null` rather than one denomination picked out of several.
    const totalOutstanding =
      currencyTotals.length === 0
        ? '0.00'
        : currency === null
          ? null
          : currencyTotals[0].outstanding_balance;
    const totalOutstandingCurrency =
      currencyTotals.length === 0 ? await this.resolveOrgCurrency(organizationId) : currency;

    return {
      organization_id: organizationId,
      total_outstanding: totalOutstanding,
      total_outstanding_currency: totalOutstandingCurrency,
      buckets,
      currency_totals: currencyTotals,
      unknown_currency_excluded: unknownTotal !== undefined,
      unknown_currency_note: unknownTotal
        ? unknownCurrencyNote(
            unknownTotal.invoice_count,
            unknownTotal.outstanding_balance,
            'total_outstanding',
          )
        : null,
    };
  }

  /**
   * `date` columns come back from `pg` as `YYYY-MM-DD` strings, but a driver
   * that materialises them as `Date` would shift them by the local offset.
   * `toDateString` (above) normalises both shapes to a plain calendar date.
   */
}

