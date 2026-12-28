import { seedPre66History } from './__fixtures__/provider-crash-child';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { LocalIdCounter } from '../../members/entities/local-id-counter.entity';
import { Member } from '../../members/entities/member.entity';
import { MemberProfile } from '../../members/entities/member-profile.entity';
import { LocalIdService } from '../../members/services/local-id.service';
import { MembersService } from '../../members/services/members.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { FinancialReportsController } from '../controllers/financial-reports.controller';
import { MemberOutstandingBalanceController } from '../controllers/member-outstanding-balance.controller';
import { LedgerService } from './ledger.service';

/**
 * WP-04C2-P5 (P5-D1) — the reporting acceptance corpus on real PostgreSQL.
 *
 * Gated on an owned scratch database (`gym_test_p5_reporting`), like the other
 * Finance integration specs. Everything below runs against the REAL P5 views, the
 * REAL `LedgerService` and the REAL controllers (which are pass-throughs, so their
 * return value IS the response body Nest serialises).
 *
 * What is asserted is the contract the owner ratified, case by case:
 *   - money is grouped by the AUTHORITATIVE transaction currency;
 *   - different known currencies are never combined into one denominated total;
 *   - unknown-currency rows never enter a known-currency aggregate, are disclosed,
 *     and are countable;
 *   - an empty population and an all-unknown population are distinguishable;
 *   - exact arithmetic survives (no cent loss, no float drift);
 *   - the one-to-many joins (payments, credit notes) do not multiply money;
 *   - tenant isolation, filtering and status semantics are preserved.
 *
 * The fixtures are written as SQL on purpose: a report is verified against the
 * rows that exist, not against the write path that could have produced them.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p5_reporting$/.test(database) ? describe : describe.skip;

integration('WP-04C2-P5 currency-aware reporting on PostgreSQL', () => {
  let ds: DataSource;
  let app: ReturnType<typeof services>;
  let actor: string;
  let owner: string;
  let historical: Awaited<ReturnType<typeof seedHistoricalReports>>;

  function services(source: DataSource) {
    const repo = source.getRepository.bind(source) as DataSource['getRepository'];
    const identity = new IdentityService(repo(IdentityUser), repo(IdentityRole), repo(IdentityPermission),
      repo(IdentityUserRole), repo(IdentityRolePermission), repo(IdentityUserOrganization));
    const tenant = new TenantContextService(identity, repo(Branch));
    const outbox = new OutboxService(repo(OutboxEntity));
    const members = new MembersService(repo(Member), repo(MemberProfile), source,
      new LocalIdService(repo(LocalIdCounter), source), tenant, outbox);
    const ledger = new LedgerService(source, members, tenant);
    return {
      ledger,
      members,
      reports: new FinancialReportsController(ledger),
      balance: new MemberOutstandingBalanceController(ledger),
      scoped: <T>(org: string, fn: () => Promise<T>) =>
        tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, fn),
    };
  }

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P5 fixtures require loopback PostgreSQL');
    ds = await new DataSource(AppDataSource.options).initialize();
    app = services(ds);
    actor = (await ds.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Reporting', last_name: 'Fixture',
    })).id;
    owner = (await ds.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
    historical = await seedPre66History(ds, seedHistoricalReports);
  }, 18000);

  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });

  type Scope = { org: string; branch: string; member: string; currency: string };

  async function fixture(currency = 'USD'): Promise<Scope> {
    const org = (await ds.getRepository(Organization).save({
      name: 'P5 reporting', timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await ds.getRepository(Branch).save({
      organization_id: org, name: 'P5 reporting branch', address: 'Fixture street', phone: '5550100',
    })).id;
    await ds.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await ds.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'P5', last_name: 'Reporting',
      is_active: true,
    })).id;
    return { org, branch, member, currency };
  }

  /** One outstanding invoice, in its own currency (`null` = unknown). */
  async function invoice(
    scope: Scope,
    total: string,
    currency: string | null,
    options: { status?: string; dueInDays?: number; branchId?: string } = {},
  ): Promise<string> {
    const rows: Array<{ id: string }> = await ds.query(
      `INSERT INTO "FINANCE_INVOICES"
         (organization_id, branch_id, member_id, invoice_number, invoice_date, due_date,
          subtotal, tax_amount, total_amount, currency, status)
       VALUES ($1, $2, $3, $4, now(), now() + ($5 || ' days')::interval,
               $6, '0.00', $6, $7, $8)
       RETURNING id`,
      [
        scope.org, options.branchId ?? scope.branch, scope.member,
        'INV-' + randomUUID().slice(0, 12), String(options.dueInDays ?? 10),
        total, currency, options.status ?? 'sent',
      ],
    );
    return rows[0].id;
  }

  async function payment(
    scope: Scope,
    invoiceId: string,
    amount: string,
    status = 'succeeded',
    branchId = scope.branch,
  ) {
    const rows: Array<{ id: string }> = await ds.query(
      `INSERT INTO "FINANCE_PAYMENTS"
         (organization_id, branch_id, member_id, invoice_id, payment_method, amount,
          payment_date, status, idempotency_key)
       VALUES ($1, $2, $3, $4, 'cash', $5, now(), $6, $7)
       RETURNING id`,
      [scope.org, branchId, scope.member, invoiceId, amount, status, `p5:${randomUUID()}`],
    );
    return rows[0].id;
  }

  async function refund(scope: Scope, paymentId: string, amount: string, status = 'succeeded') {
    await ds.query(
      `INSERT INTO "FINANCE_REFUNDS"
         (organization_id, payment_id, reason, amount, refund_date, status, idempotency_key)
       VALUES ($1, $2, 'P5 reporting fixture', $3, now(), $4, $5)`,
      [scope.org, paymentId, amount, status, `r5:${randomUUID()}`],
    );
  }

  async function creditNote(scope: Scope, invoiceId: string, gross: string, status = 'issued') {
    await ds.query(
      `INSERT INTO "FINANCE_CREDIT_NOTES"
         (organization_id, invoice_id, reason, net_amount, tax_amount, gross_amount, status)
       VALUES ($1, $2, 'P5 reporting fixture', $3, '0.00', $3, $4)`,
      [scope.org, invoiceId, gross, status],
    );
  }

  const viewRows = (view: string, scope: Scope, member?: string) =>
    ds.query(
      member
        ? `SELECT * FROM "${view}" WHERE organization_id = $1 AND member_id = $2`
        : `SELECT * FROM "${view}" WHERE organization_id = $1`,
      member ? [scope.org, member] : [scope.org],
    ) as Promise<Array<Record<string, unknown>>>;

  const balance = (scope: Scope) =>
    app.scoped(scope.org, () => app.balance.findOne(scope.member));

  const revenue = (scope: Scope, query: Record<string, unknown> = {}) =>
    app.scoped(scope.org, () => app.reports.revenueSummary(query as never));

  const byStatus = (scope: Scope) =>
    app.scoped(scope.org, () => app.reports.outstandingByStatus());

  async function seedHistoricalReports() {
    const mixed = await (async () => {
      const scope = await fixture('USD');
      const usd = await invoice(scope, '100.00', 'USD');
      const eur = await invoice(scope, '50.00', 'EUR');
      await invoice(scope, '30.00', null); // historical unknown
      await payment(scope, usd, '40.00');
      await payment(scope, eur, '10.00');
      return { scope };
    })();
    const oneCurrency = await (async () => {
      const scope = await fixture('USD');
      const first = await invoice(scope, '100.00', 'USD');
      await invoice(scope, '80.00', 'USD');
      await payment(scope, first, '40.00');
      return { scope };
    })();
    const refunds = await (async () => {
      const scope = await fixture('USD');
      const target = await invoice(scope, '100.00', 'USD');
      const other = await invoice(scope, '60.00', 'EUR');
      const usdPayment = await payment(scope, target, '40.00');
      const eurPayment = await payment(scope, other, '20.00');
      await creditNote(scope, target, '10.00');   // USD balance effect
      await creditNote(scope, other, '5.00');     // EUR balance effect
      await refund(scope, usdPayment, '5.00');    // USD revenue effect
      await refund(scope, eurPayment, '2.50');    // EUR revenue effect
      return { scope };
    })();
    const overpayment = await (async () => {
      const scope = await fixture('USD');
      const usd = await invoice(scope, '100.00', 'USD');
      await payment(scope, usd, '120.00'); // over-payment: floors at 0.00
      await invoice(scope, '40.00', 'EUR'); // untouched
      return { scope };
    })();
    const joinFanout = await (async () => {
      const scope = await fixture('USD');
      const target = await invoice(scope, '100.00', 'USD');
      await payment(scope, target, '10.00');
      await payment(scope, target, '10.00');
      await creditNote(scope, target, '5.00');
      await creditNote(scope, target, '5.00');
      return { scope };
    })();
    const branchDates = await (async () => {
      const scope = await fixture('USD');
      const secondBranch = (await ds.getRepository(Branch).save({
        organization_id: scope.org, name: 'P5 second branch', address: 'Elsewhere', phone: '5550101',
      })).id;

      const main = await invoice(scope, '100.00', 'USD');
      const other = await invoice(scope, '70.00', 'USD', { branchId: secondBranch });
      await payment(scope, main, '40.00');
      const otherPayment = await payment(scope, other, '7.00', 'succeeded', secondBranch);
      // Move one payment into the past so the date filter is exercised.
      await ds.query(
        `UPDATE "FINANCE_PAYMENTS" SET payment_date = '2020-01-15T00:00:00Z' WHERE id = $1`,
        [otherPayment],
      );
      return { scope, secondBranch };
    })();
    const status = await (async () => {
      const scope = await fixture('USD');
      const live = await invoice(scope, '100.00', 'USD');
      await creditNote(scope, live, '10.00', 'voided'); // must NOT reduce the balance
      const failedPayment = await payment(scope, live, '20.00', 'failed');
      await refund(scope, failedPayment, '5.00', 'failed'); // must NOT net off revenue
      await invoice(scope, '30.00', 'USD', { status: 'paid' });
      await invoice(scope, '15.00', 'USD', { status: 'void' });
      return { scope };
    })();
    const unknownRevenue = await (async () => {
      const scope = await fixture('USD');
      const known = await invoice(scope, '40.00', 'USD');
      const unknown = await invoice(scope, '9.00', null);
      await payment(scope, known, '40.00');
      await payment(scope, unknown, '9.00');
      return { scope };
    })();
    return { mixed, oneCurrency, refunds, overpayment, joinFanout, branchDates, status, unknownRevenue };
  }

  // ─── Case 1: the exact P5 census fixture, reproduced ────────────────────────
  it('splits the reproduced USD 100 + EUR 50 + unknown 30 population by currency', async () => {
    const { scope } = historical.mixed;

    // The VIEW no longer folds three denominations into one labelled row.
    const rows = await viewRows('V_FINANCE_MEMBER_OUTSTANDING', scope, scope.member);
    expect(rows.map((row) => row.currency).sort()).toEqual(['EUR', 'USD', null].sort());

    const result = await balance(scope);

    // No scalar is fabricated for a mixed, partly-unknown population.
    expect(result.currency).toBeNull();
    expect(result.outstanding_balance).toBeNull();
    expect(result.total_invoiced).toBeNull();
    expect(result.total_paid).toBeNull();
    expect(result.invoice_count).toBe(3);
    expect(result.unknown_currency_excluded).toBe(true);
    expect(result.currency_totals).toEqual([
      { currency: 'EUR', is_unknown: false, total_invoiced: '50.00', total_paid: '10.00', outstanding_balance: '40.00', invoice_count: 1 },
      { currency: 'USD', is_unknown: false, total_invoiced: '100.00', total_paid: '40.00', outstanding_balance: '60.00', invoice_count: 1 },
      { currency: null, is_unknown: true, total_invoiced: '30.00', total_paid: '0.00', outstanding_balance: '30.00', invoice_count: 1 },
    ]);
    expect(result.unknown_currency_note).toBe(
      '1 invoice has no recorded currency; their 30.00 is excluded from outstanding_balance',
    );

    // Revenue: the EUR payment is no longer reported as USD revenue.
    const summary = await revenue(scope);
    expect(summary.total_revenue).toBeNull();
    expect(summary.total_revenue_currency).toBeNull();
    expect(summary.currency_totals).toEqual([
      { currency: 'EUR', is_unknown: false, revenue_amount: '10.00', payment_count: 1 },
      { currency: 'USD', is_unknown: false, revenue_amount: '40.00', payment_count: 1 },
    ]);
    expect(summary.unknown_currency_excluded).toBe(false);
    expect(summary.buckets.map((bucket) => bucket.currency).sort()).toEqual(['EUR', 'USD']);

    // Outstanding by status: one bucket per currency, no currency-free total.
    const report = await byStatus(scope);
    expect(report.total_outstanding).toBeNull();
    expect(report.total_outstanding_currency).toBeNull();
    expect(report.unknown_currency_excluded).toBe(true);
    expect(report.buckets.map((bucket) => [bucket.currency, bucket.outstanding_balance])).toEqual([
      ['EUR', '40.00'],
      ['USD', '60.00'],
      [null, '30.00'],
    ]);
  });

  // ─── Case 2/12: a single-currency population keeps today's bytes ────────────
  it('keeps the legacy scalars when the population is one known currency', async () => {
    const { scope } = historical.oneCurrency;

    const result = await balance(scope);

    expect(result).toMatchObject({
      currency: 'USD',
      total_invoiced: '180.00',
      total_paid: '40.00',
      outstanding_balance: '140.00',
      invoice_count: 2,
      unknown_currency_excluded: false,
      unknown_currency_note: null,
    });

    const report = await byStatus(scope);
    expect(report.total_outstanding).toBe('140.00');
    expect(report.total_outstanding_currency).toBe('USD');
  });

  // ─── Case 4: an all-unknown population ─────────────────────────────────────
  it('reports an all-unknown population as unknown, never as the setting', async () => {
    const scope = await fixture('USD');
    await invoice(scope, '30.00', null);

    const result = await balance(scope);

    expect(result.currency).toBeNull();
    expect(result.outstanding_balance).toBeNull();
    // Nothing is presented as a known code...
    expect(result.currency_totals).toHaveLength(1);
    expect(result.currency_totals[0].is_unknown).toBe(true);
    // ... and it is distinguishable from an EMPTY population.
    expect(result.currency_totals).not.toHaveLength(0);
    expect(result.unknown_currency_excluded).toBe(true);
  });

  // ─── Case 5: an empty population ───────────────────────────────────────────
  it('answers an empty financial population with 0.00 in the organization setting', async () => {
    const scope = await fixture('EUR');

    const result = await balance(scope);

    expect(result).toMatchObject({
      currency: 'EUR',
      outstanding_balance: '0.00',
      total_invoiced: '0.00',
      total_paid: '0.00',
      invoice_count: 0,
      currency_totals: [],
      unknown_currency_excluded: false,
      unknown_currency_note: null,
    });

    const summary = await revenue(scope);
    expect(summary.total_revenue).toBe('0.00');
    expect(summary.total_revenue_currency).toBe('EUR');
    expect(summary.currency_totals).toEqual([]);

    const report = await byStatus(scope);
    expect(report.total_outstanding).toBe('0.00');
    expect(report.total_outstanding_currency).toBe('EUR');
    expect(report.buckets).toEqual([]);
  });

  // ─── Case 6: a known zero-value record ────────────────────────────────────
  it('keeps a zero-value invoice inside its known currency group', async () => {
    const scope = await fixture('USD');
    await invoice(scope, '0.00', 'USD');

    const result = await balance(scope);

    expect(result.currency).toBe('USD');
    expect(result.outstanding_balance).toBe('0.00');
    expect(result.currency_totals[0]).toMatchObject({
      currency: 'USD', is_unknown: false, outstanding_balance: '0.00', invoice_count: 1,
    });
    expect(result.unknown_currency_excluded).toBe(false);
  });

  // ─── Case 7: exact large aggregates ───────────────────────────────────────
  it('keeps a ten-invoice maximum aggregate exact to the cent', async () => {
    const scope = await fixture('USD');
    const max = '9999999999999.99';
    for (let index = 0; index < 10; index += 1) await invoice(scope, max, 'USD');

    const result = await balance(scope);

    // 10 x 9,999,999,999,999.99 — well beyond numeric(15,2), and exact.
    expect(result.outstanding_balance).toBe('99999999999999.90');
    expect(result.total_invoiced).toBe('99999999999999.90');
    expect(result.currency).toBe('USD');
  });

  // ─── Case 8: refunds and credit notes, per currency ───────────────────────
  it('nets refunds off revenue and credit notes off the balance, per currency', async () => {
    const { scope } = historical.refunds;

    const result = await balance(scope);

    expect(result.currency).toBeNull(); // two currencies
    expect(result.currency_totals).toEqual([
      { currency: 'EUR', is_unknown: false, total_invoiced: '60.00', total_paid: '20.00', outstanding_balance: '35.00', invoice_count: 1 },
      { currency: 'USD', is_unknown: false, total_invoiced: '100.00', total_paid: '40.00', outstanding_balance: '50.00', invoice_count: 1 },
    ]);

    const summary = await revenue(scope);
    expect(summary.currency_totals).toEqual([
      { currency: 'EUR', is_unknown: false, revenue_amount: '17.50', payment_count: 1 },
      { currency: 'USD', is_unknown: false, revenue_amount: '35.00', payment_count: 1 },
    ]);
  });

  // ─── Case 9: Model A floor, applied per currency ──────────────────────────
  it('applies the Model A floor per currency, not to a cross-currency sum', async () => {
    const { scope } = historical.overpayment;

    const result = await balance(scope);

    expect(result.currency_totals).toEqual([
      { currency: 'EUR', is_unknown: false, total_invoiced: '40.00', total_paid: '0.00', outstanding_balance: '40.00', invoice_count: 1 },
      { currency: 'USD', is_unknown: false, total_invoiced: '100.00', total_paid: '120.00', outstanding_balance: '0.00', invoice_count: 1 },
    ]);
  });

  // ─── Case 10: no fan-out through the one-to-many joins ────────────────────
  it('does not multiply money through the payments and credit-note joins', async () => {
    const { scope } = historical.joinFanout;

    const result = await balance(scope);

    // Two payments x two credit notes would fan out to four rows per invoice and
    // report 400.00 invoiced / 40.00 paid / 20.00 credited. It must not.
    expect(result).toMatchObject({
      currency: 'USD',
      total_invoiced: '100.00',
      total_paid: '20.00',
      outstanding_balance: '70.00',
      invoice_count: 1,
    });
    expect(result.currency_totals).toHaveLength(1);
  });

  // ─── Case 11: no relabelling of history ──────────────────────────────────
  it('never relabels history when the organization currency is changed', async () => {
    const scope = await fixture('USD');
    await invoice(scope, '50.00', 'EUR');

    // The change is refused outright by the P5 freeze backstop...
    await expect(ds.query(
      'UPDATE "TENANCY_ORGANIZATIONS" SET currency = $2 WHERE id = $1',
      [scope.org, 'GBP'],
    )).rejects.toThrow(/cannot change after financial history/i);

    // ... and the history keeps the denomination it was recorded in.
    const rows = await viewRows('V_FINANCE_MEMBER_OUTSTANDING', scope, scope.member);
    expect(rows.map((row) => row.currency)).toEqual(['EUR']);
    const settings = await ds.query(
      'SELECT currency FROM "TENANCY_ORGANIZATIONS" WHERE id = $1', [scope.org],
    );
    expect(settings[0].currency).toBe('USD');
  });

  // ─── Case 11 (continued): tenant isolation ────────────────────────────────
  it('keeps one tenant out of another tenant reporting population', async () => {
    const a = await fixture('USD');
    const b = await fixture('USD');
    await invoice(a, '100.00', 'USD');
    await invoice(b, '25.00', 'EUR');

    const reportA = await balance(a);
    const reportB = await balance(b);

    expect(reportA.total_invoiced).toBe('100.00');
    expect(reportA.currency).toBe('USD');
    expect(reportB.total_invoiced).toBe('25.00');
    expect(reportB.currency).toBe('EUR');

    const statusA = await byStatus(a);
    expect(statusA.currency_totals).toHaveLength(1);
    expect(statusA.currency_totals[0].total_invoiced).toBe('100.00');
  });

  // ─── Case 12/14: filtering and status semantics are preserved ─────────────
  it('preserves branch and date filtering on the revenue path', async () => {
    const { scope, secondBranch } = historical.branchDates;

    const all = await revenue(scope);
    expect(all.currency_totals).toEqual([
      { currency: 'USD', is_unknown: false, revenue_amount: '47.00', payment_count: 2 },
    ]);

    const byBranch = await revenue(scope, { branch_id: secondBranch });
    expect(byBranch.currency_totals).toEqual([
      { currency: 'USD', is_unknown: false, revenue_amount: '7.00', payment_count: 1 },
    ]);

    const windowed = await revenue(scope, { from: '2019-12-01', to: '2020-12-31' });
    expect(windowed.currency_totals).toEqual([
      { currency: 'USD', is_unknown: false, revenue_amount: '7.00', payment_count: 1 },
    ]);
    expect(windowed.total_revenue).toBe('7.00');
  });

  it('preserves status semantics: voided credits, failed refunds, settled invoices', async () => {
    const { scope } = historical.status;

    const result = await balance(scope);

    expect(result).toMatchObject({
      currency: 'USD',
      total_invoiced: '100.00',
      total_paid: '0.00',
      outstanding_balance: '100.00',
      invoice_count: 1,
    });

    const summary = await revenue(scope);
    expect(summary.total_revenue).toBe('0.00');
    expect(summary.currency_totals).toEqual([]);
  });

  // ─── Unknown-currency revenue is disclosed, not denominated ───────────────
  it('discloses unknown-currency revenue instead of folding it into the total', async () => {
    const { scope } = historical.unknownRevenue;

    const summary = await revenue(scope);

    expect(summary.total_revenue).toBeNull();
    expect(summary.total_revenue_currency).toBeNull();
    expect(summary.unknown_currency_excluded).toBe(true);
    expect(summary.currency_totals).toEqual([
      { currency: 'USD', is_unknown: false, revenue_amount: '40.00', payment_count: 1 },
      { currency: null, is_unknown: true, revenue_amount: '9.00', payment_count: 1 },
    ]);
  });
});
