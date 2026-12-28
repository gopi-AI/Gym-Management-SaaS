import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { Member } from '../../members/entities/member.entity';
import { Membership } from '../../memberships/entities/membership.entity';
import { MembershipDiscount } from '../../memberships/entities/membership-discount.entity';
import { MembershipHistory } from '../../memberships/entities/membership-history.entity';
import { MembershipPlan } from '../../memberships/entities/membership-plan.entity';
import { MembershipsService } from '../../memberships/services/memberships.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { CreditNote } from '../entities/credit-note.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { Refund } from '../entities/refund.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { CreditNotesService } from './credit-notes.service';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { TaxRatesService } from './tax-rates.service';

/**
 * WP-04C2-P2 acceptance on real PostgreSQL — immutable currency representation.
 *
 * Gated on an owned scratch database, like the other Finance integration specs.
 * Every case asserts what PERSISTED, read back on a second connection where the
 * assertion is about durability, and never through the entity projection (the
 * column is `select: false` on purpose).
 *
 * Coverage: new financial root, historical stability across an organization
 * currency change, linked-record inheritance, historical unknown currency,
 * application-level immutability, transaction rollback, tenant isolation, public
 * contract preservation and P1 arithmetic preservation.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p2_currency$/.test(database) ? describe : describe.skip;

integration('WP-04C2-P2 immutable currency representation on PostgreSQL', () => {
  let reader: DataSource;
  let app: ReturnType<typeof services>;
  let actor: string;
  let owner: string;

  function services(source: DataSource) {
    const repo = source.getRepository.bind(source) as DataSource['getRepository'];
    const identity = new IdentityService(repo(IdentityUser), repo(IdentityRole), repo(IdentityPermission),
      repo(IdentityUserRole), repo(IdentityRolePermission), repo(IdentityUserOrganization));
    const tenant = new TenantContextService(identity, repo(Branch));
    const outbox = new OutboxService(repo(OutboxEntity));
    const allocator = new InvoiceNumberService(repo(InvoiceNumberCounter), source);
    const tax = new TaxRatesService(repo(TaxRate), tenant);
    const invoice = new InvoicesService(repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine),
      repo(CreditNote), source, tenant, outbox, allocator, tax);
    const payments = new PaymentsService(repo(Payment), repo(Invoice), source, tenant, outbox, invoice,
      undefined as never, undefined as never);
    const refunds = new RefundsService(repo(Refund), source, tenant, outbox);
    const credits = new CreditNotesService(repo(CreditNote), source, tenant, outbox, invoice);
    const membership = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
      repo(MembershipDiscount), source, tenant, outbox, invoice,
      { attemptWithSavedMethod: jest.fn() } as unknown as PaymentsService);
    return {
      allocator, invoice, payments, refunds, credits, membership, tax,
      scoped: <T>(org: string, fn: () => Promise<T>) =>
        tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, fn),
    };
  }

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P2 fixtures require loopback PostgreSQL');
    reader = await new DataSource(AppDataSource.options).initialize();
    app = services(reader);
    actor = (await reader.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Currency', last_name: 'Fixture',
    })).id;
    owner = (await reader.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  }, 18000);

  afterAll(async () => {
    if (reader?.isInitialized) await reader.destroy();
  });

  type Scope = { org: string; branch: string; member: string; plan: string };

  async function fixture(currency = 'USD', options: { withMembership?: boolean } = {}): Promise<Scope> {
    const org = (await reader.getRepository(Organization).save({
      name: 'Currency fixture', timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await reader.getRepository(Branch).save({
      organization_id: org, name: 'Currency branch', address: 'Fixture street', phone: '5550100',
    })).id;
    const plan = (await reader.getRepository(MembershipPlan).save({
      organization_id: org, name: 'Currency plan', price: '30.00', currency,
      billing_period: 'monthly', duration_days: 30, is_active: true,
    })).id;
    await reader.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await reader.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'Currency', last_name: 'Fixture',
      is_active: true,
    })).id;
    return { org, branch, member, plan };
  }

  /** Persisted currency, read through SQL so `select: false` cannot hide it. */
  const persistedCurrency = async (invoiceId: string, org?: string) => {
    const rows: Array<{ currency: string | null }> = await reader.query(
      'SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1' + (org ? ' AND organization_id = $2' : ''),
      org ? [invoiceId, org] : [invoiceId],
    );
    return rows.length === 0 ? undefined : rows[0].currency;
  };

  /** The controlled mechanism for changing the organization's billing currency. */
  const setOrganizationCurrency = (org: string, code: string) =>
    reader.query('UPDATE "TENANCY_ORGANIZATIONS" SET currency = $2 WHERE id = $1', [org, code]);

  const columnExists = async (table: string, column: string) => {
    const rows: Array<{ n: string }> = await reader.query(
      `SELECT count(*)::text AS n FROM information_schema.columns
        WHERE table_name = $1 AND column_name = $2`, [table, column],
    );
    return rows[0].n !== '0';
  };

  const createInvoice = (scope: Scope, unitPrice = 100) => app.scoped(scope.org, () => app.invoice.create({
    member_id: scope.member, branch_id: scope.branch,
    line_items: [{ description: 'Monthly membership', quantity: 1, unit_price: unitPrice }],
  }));

  /**
   * Materialise a historical financial root directly, already carrying the
   * denomination the sale was struck in.
   *
   * WP-04C2-P5: this is how a "historical snapshot that disagrees with the
   * setting" is now reproduced. It used to be produced by creating the invoice and
   * then `UPDATE "FINANCE_INVOICES" SET currency`, which the approved
   * invoice-currency immutability trigger refuses — correctly, because changing an
   * established currency is the defect the backstop exists to prevent.
   */
  const insertInvoice = async (scope: Scope, amount: number, currency: string | null): Promise<string> => {
    const id = randomUUID();
    await reader.query(
      `INSERT INTO "FINANCE_INVOICES"
         (id, organization_id, branch_id, member_id, invoice_number, invoice_date, due_date,
          subtotal, tax_amount, total_amount, currency, status, paid_at)
       VALUES ($1, $2, $3, $4, $5, now(), now(), $6, '0.00', $6, $7, 'sent', NULL)`,
      [id, scope.org, scope.branch, scope.member, 'INV-' + id.slice(0, 8), amount.toFixed(2), currency],
    );
    return id;
  };

  /** Currency reached through a NOT NULL parent join (child → invoice). */
  const joinedCurrency = async (sql: string, params: unknown[]) => {
    const rows: Array<{ currency: string | null }> = await reader.query(sql, params);
    return rows.length === 0 ? undefined : rows[0].currency;
  };

  it('persists the organization billing currency on a new financial root', async () => {
    const scope = await fixture('USD');
    const detail = await createInvoice(scope, 100);

    expect(await persistedCurrency(detail.invoice.id, scope.org)).toBe('USD');
    expect(detail.invoice).toMatchObject({
      subtotal: '100.00', tax_amount: '0.00', total_amount: '100.00',
    });
    // Public contract preserved: the internal column is not serialized.
    expect(Object.keys(JSON.parse(JSON.stringify(detail.invoice)))).not.toContain('currency');
  });

  it('does not re-denominate a historical invoice when the organization currency changes', async () => {
    const scope = await fixture('USD');

    // The setting may only change BEFORE applicable history exists (CUR-03 and
    // the P3 freeze) — that is the window asserted here...
    await setOrganizationCurrency(scope.org, 'EUR');
    const after = await createInvoice(scope, 50);
    expect(await persistedCurrency(after.invoice.id, scope.org)).toBe('EUR');

    // ... and an invoice recorded in its own currency keeps it. From this point on
    // the organization is frozen, so history can never be re-labelled at all.
    const before = await insertInvoice(scope, 50, 'USD');
    expect(await persistedCurrency(before, scope.org)).toBe('USD');
    await expect(setOrganizationCurrency(scope.org, 'INR')).rejects.toThrow(
      /cannot change after financial history/i,
    );
    expect(await persistedCurrency(before, scope.org)).toBe('USD');
    expect(await persistedCurrency(after.invoice.id, scope.org)).toBe('EUR');
  });

  it('resolves linked records through the invoice, never through the setting', async () => {
    const scope = await fixture('USD');
    // The sale was struck in INR while the organization's setting says USD: every
    // linked record must inherit INR through the parent key.
    const invoiceId = await insertInvoice(scope, 200, 'INR');

    const payment = await app.scoped(scope.org, () => app.payments.recordForInvoice(invoiceId, {
      amount: 100,
      payment_method: 'cash',
      payment_date: new Date().toISOString().slice(0, 10),
      idempotency_key: randomUUID(),
    }));
    const credit = await app.scoped(scope.org, () =>
      app.credits.create(invoiceId, { amount: 10, reason: 'Representation fixture' }));
    const refund = await app.scoped(scope.org, () =>
      app.refunds.create(payment.id, { amount: 5, reason: 'Representation fixture' }));

    const paymentCurrency = await joinedCurrency(
      'SELECT i.currency FROM "FINANCE_PAYMENTS" p JOIN "FINANCE_INVOICES" i '
      + 'ON i.id = p.invoice_id AND i.organization_id = p.organization_id WHERE p.id = $1',
      [payment.id],
    );
    const creditCurrency = await joinedCurrency(
      'SELECT i.currency FROM "FINANCE_CREDIT_NOTES" c JOIN "FINANCE_INVOICES" i '
      + 'ON i.id = c.invoice_id AND i.organization_id = c.organization_id WHERE c.id = $1',
      [credit.id],
    );
    const refundCurrency = await joinedCurrency(
      'SELECT i.currency FROM "FINANCE_REFUNDS" r '
      + 'JOIN "FINANCE_PAYMENTS" p ON p.id = r.payment_id AND p.organization_id = r.organization_id '
      + 'JOIN "FINANCE_INVOICES" i ON i.id = p.invoice_id AND i.organization_id = p.organization_id '
      + 'WHERE r.id = $1',
      [refund.id],
    );

    expect({ paymentCurrency, creditCurrency, refundCurrency })
      .toEqual({ paymentCurrency: 'INR', creditCurrency: 'INR', refundCurrency: 'INR' });

    // No duplicated currency column exists on any linked record: the parent key is
    // the single representation (CUR-02).
    for (const table of ['FINANCE_PAYMENTS', 'FINANCE_REFUNDS', 'FINANCE_CREDIT_NOTES',
      'FINANCE_INVOICE_ITEMS', 'FINANCE_TAX_LINES', 'FINANCE_INVOICE_DISCOUNTS']) {
      expect({ table, hasCurrency: await columnExists(table, 'currency') })
        .toEqual({ table, hasCurrency: false });
    }
  });

  it('leaves historical rows explicitly unknown and never invents a denomination', async () => {
    const scope = await fixture('USD');

    // A pre-P2 row: inserted exactly as the pre-P2 writer did, i.e. with no
    // currency value at all.
    const legacyId = randomUUID();
    await reader.query(
      `INSERT INTO "FINANCE_INVOICES"
         (id, organization_id, member_id, invoice_number, invoice_date, due_date,
          subtotal, tax_amount, total_amount, status, paid_at)
       VALUES ($1, $2, $3, $4, now(), now(), '100.00', '0.00', '100.00', 'sent', NULL)`,
      [legacyId, scope.org, scope.member, 'INV-LEGACY-' + legacyId.slice(0, 8)],
    );

    const currency = await persistedCurrency(legacyId, scope.org);
    expect(currency).toBeNull();
    expect(currency).not.toBe('USD');
  });

  it('keeps a membership-linked invoice unknown when the membership has no snapshot', async () => {
    const scope = await fixture('USD');
    const membership = await reader.getRepository(Membership).save({
      organization_id: scope.org, member_id: scope.member, branch_id: scope.branch,
      plan_id: scope.plan, status: 'active', start_date: '2020-01-01',
      end_date: '2020-02-01', renewal_date: '2020-02-01',
      price_at_signup: '30.00', currency_at_signup: null, // legacy: no snapshot
    } as unknown as Membership);

    // The supported legacy workflow still works; only the currency is unknown.
    const detail = await app.scoped(scope.org, () => app.invoice.create({
      member_id: scope.member, branch_id: scope.branch, membership_id: membership.id,
      line_items: [{ description: 'Legacy renewal', quantity: 1, unit_price: 30 }],
    }));

    expect(detail.invoice.total_amount).toBe('30.00');
    expect(await persistedCurrency(detail.invoice.id, scope.org)).toBeNull();
  });

  it('takes a currency snapshot from a membership that has one', async () => {
    const scope = await fixture('USD');
    const membership = await reader.getRepository(Membership).save({
      organization_id: scope.org, member_id: scope.member, branch_id: scope.branch,
      plan_id: scope.plan, status: 'active', start_date: '2020-01-01',
      end_date: '2020-02-01', renewal_date: '2020-02-01',
      price_at_signup: '30.00', currency_at_signup: 'INR',
    });
    await setOrganizationCurrency(scope.org, 'EUR');

    const detail = await app.scoped(scope.org, () => app.invoice.create({
      member_id: scope.member, branch_id: scope.branch, membership_id: membership.id,
      line_items: [{ description: 'Renewal', quantity: 1, unit_price: 30 }],
    }));

    // The membership's own snapshot governs, not the changed setting.
    expect(await persistedCurrency(detail.invoice.id, scope.org)).toBe('INR');
  });

  it('cannot have its currency changed by an ordinary update path', async () => {
    const scope = await fixture('GBP');
    const detail = await createInvoice(scope, 40);
    const invoiceId = detail.invoice.id;

    await app.scoped(scope.org, () => app.invoice.voidInvoice(invoiceId));
    expect(await persistedCurrency(invoiceId, scope.org)).toBe('GBP');

    // Even an entity save that carries a different value cannot rewrite it: the
    // column is write-once at the ORM level (`update: false`).
    const loaded = await reader.getRepository(Invoice)
      .findOneByOrFail({ id: invoiceId, organization_id: scope.org });
    await reader.getRepository(Invoice).save({ ...loaded, currency: 'USD' } as Invoice);
    expect(await persistedCurrency(invoiceId, scope.org)).toBe('GBP');
  });

  it('writes the currency atomically and rolls it back with the invoice', async () => {
    const scope = await fixture('USD');
    const countRows = async () => (await reader.query(
      'SELECT count(*)::int AS n FROM "FINANCE_INVOICES" WHERE organization_id = $1', [scope.org]))[0].n as number;
    const before = await countRows();

    await expect(app.scoped(scope.org, () => app.invoice.create({
      member_id: scope.member, branch_id: scope.branch,
      line_items: [{ description: 'Rollback', quantity: 1, unit_price: 10, tax_code: 'NO_SUCH_CODE' }],
    }))).rejects.toBeTruthy();

    expect(await countRows()).toBe(before);
  });

  it('keeps currency inside the tenant and rejects a foreign membership link', async () => {
    const a = await fixture('USD');
    const b = await fixture('INR');

    const invoiceA = await createInvoice(a, 10);
    const invoiceB = await createInvoice(b, 10);
    expect(await persistedCurrency(invoiceA.invoice.id, a.org)).toBe('USD');
    expect(await persistedCurrency(invoiceB.invoice.id, b.org)).toBe('INR');

    const membershipB = await reader.getRepository(Membership).save({
      organization_id: b.org, member_id: b.member, branch_id: b.branch, plan_id: b.plan,
      status: 'active', start_date: '2020-01-01', end_date: '2020-02-01',
      renewal_date: '2020-02-01', price_at_signup: '30.00', currency_at_signup: 'INR',
    });

    // Another tenant's financial record can never supply the currency context.
    await expect(app.scoped(a.org, () => app.invoice.create({
      member_id: a.member, branch_id: a.branch, membership_id: membershipB.id,
      line_items: [{ description: 'Cross tenant', quantity: 1, unit_price: 10 }],
    }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports the transaction currency, never the organization setting (WP-04C2-P5)', async () => {
    const scope = await fixture('EUR');
    // A historical sale struck in USD while the organization now says EUR.
    const invoiceId = await insertInvoice(scope, 25, 'USD');

    const rows: Array<{ currency: string }> = await reader.query(
      'SELECT currency FROM "V_FINANCE_MEMBER_OUTSTANDING" WHERE organization_id = $1 AND member_id = $2',
      [scope.org, scope.member],
    );

    // BEFORE P5 this row reported 'EUR' — the current setting — and the whole
    // point of P5 is that it now reports the denomination the sale was recorded
    // in. The assertion is inverted on purpose; it is the one P2 case the owner
    // authorized P5 to change, and leaving the old expectation in place would pin
    // the defect.
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].currency).toBe('USD');
    expect(await persistedCurrency(invoiceId, scope.org)).toBe('USD');

    // The setting itself is now frozen: the organization holds applicable history,
    // so the change that used to re-label this history is refused at both layers.
    await expect(setOrganizationCurrency(scope.org, 'GBP')).rejects.toThrow(
      /cannot change after financial history/i,
    );
  });

  it('preserves P1 exact arithmetic alongside the currency snapshot', async () => {
    const scope = await fixture('USD');

    const detail = await app.scoped(scope.org, () => app.invoice.create({
      member_id: scope.member, branch_id: scope.branch,
      line_items: [
        { description: 'A', quantity: 1.15, unit_price: 3.5 },
        { description: 'B', quantity: 2.5, unit_price: 1.61 },
      ],
    }));

    expect(detail.invoice).toMatchObject({ subtotal: '8.06', tax_amount: '0.00', total_amount: '8.06' });
    expect(await persistedCurrency(detail.invoice.id, scope.org)).toBe('USD');
  });
});
