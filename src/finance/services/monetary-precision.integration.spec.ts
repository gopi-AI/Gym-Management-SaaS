import { randomUUID } from 'node:crypto';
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
import { InvoiceDiscount } from '../entities/invoice-discount.entity';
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
 * WP-04C2-P1 monetary precision acceptance on PostgreSQL.
 *
 * Gated on an owned scratch database. Every assertion encodes the APPROVED
 * CUR-12 policy, so this file is a defect-regression set on the
 * pre-implementation source and an acceptance set after it.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p1_precision$/.test(database) ? describe : describe.skip;

integration('WP-04C2-P1 monetary precision on PostgreSQL', () => {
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
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P1 fixtures require loopback PostgreSQL');
    reader = await new DataSource(AppDataSource.options).initialize();
    app = services(reader);
    actor = (await reader.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Precision', last_name: 'Fixture',
    })).id;
    owner = (await reader.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  });

  afterAll(async () => {
    if (reader?.isInitialized) await reader.destroy();
  });

  type Scope = { org: string; branch: string; member: string; plan: string };

  async function fixture(price = '30.00', memberPatch: Partial<Member> = {}): Promise<Scope> {
    const org = (await reader.getRepository(Organization).save({
      name: 'Precision fixture', timezone: 'UTC', currency: 'USD', locale: 'en-US',
    })).id;
    const branch = (await reader.getRepository(Branch).save({
      organization_id: org, name: 'Precision branch', address: 'Fixture street', phone: '5550100',
    })).id;
    const plan = (await reader.getRepository(MembershipPlan).save({
      organization_id: org, name: 'Precision plan', price, currency: 'USD',
      billing_period: 'monthly', duration_days: 30, is_active: true,
    })).id;
    await reader.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await reader.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'Precision', last_name: 'Fixture',
      is_active: true, ...memberPatch,
    })).id;
    return { org, branch, member, plan };
  }

  const createInvoice = (
    scope: Scope,
    items: Array<{ description: string; quantity: number; unit_price: number; tax_code?: string }>,
  ) => app.scoped(scope.org, () => app.invoice.create({
    member_id: scope.member, branch_id: scope.branch, line_items: items,
  }));

  const readItems = (invoiceId: string) =>
    reader.getRepository(InvoiceItem).find({ where: { invoice_id: invoiceId } });

  const header = async (invoiceId: string) =>
    reader.getRepository(Invoice).findOneByOrFail({ id: invoiceId });

  it('P-01 (C-06): two identical exact products persist the same rounded cent', async () => {
    const scope = await fixture();
    const detail = await createInvoice(scope, [
      { description: 'A', quantity: 1.15, unit_price: 3.5 },
      { description: 'B', quantity: 2.5, unit_price: 1.61 },
    ]);
    const byDescription = Object.fromEntries(
      (await readItems(detail.invoice.id)).map((i) => [i.description, i.line_total]),
    );
    expect({ a: byDescription.A, b: byDescription.B }).toEqual({ a: '4.03', b: '4.03' });
    const persisted = await header(detail.invoice.id);
    expect({ s: persisted.subtotal, t: persisted.tax_amount, g: persisted.total_amount })
      .toEqual({ s: '8.06', t: '0.00', g: '8.06' });
  });

  it('P-02 (C-15): discount rounded once, net derived from the rounded discount', async () => {
    const scope = await fixture('0.03');
    const membership = (await reader.getRepository(Membership).save({
      organization_id: scope.org, member_id: scope.member, branch_id: scope.branch, plan_id: scope.plan,
      status: 'active', start_date: '2020-01-01', end_date: '2020-02-01', renewal_date: '2020-02-01',
      price_at_signup: '0.03', currency_at_signup: 'USD',
    })).id;
    const result = await reader.transaction((manager) => app.scoped(scope.org, () =>
      app.invoice.createForMembershipSale({
        organizationId: scope.org, memberId: scope.member, membershipId: membership,
        branchId: scope.branch, description: 'Membership: Precision plan', amount: '0.03',
        discount: { id: randomUUID(), discount_type: 'percentage', amount: '50' },
        dueDate: new Date(), manager,
      })));
    const item = (await readItems(result.invoice.id))[0];
    const snapshot = (await reader.getRepository(InvoiceDiscount)
      .find({ where: { invoice_id: result.invoice.id } }))[0];
    expect({ unit: item.unit_price, line: item.line_total, applied: snapshot.applied_amount })
      .toEqual({ unit: '0.01', line: '0.01', applied: '0.02' });
    expect((await header(result.invoice.id)).total_amount).toBe('0.01');
  });

  it('P-03 (A-4): per-line exclusive tax is summed, never recomputed from the aggregate', async () => {
    const scope = await fixture();
    await app.scoped(scope.org, () => app.tax.create({ name: 'Ten', code: 'PT10', rate: '10.00' }));
    const detail = await createInvoice(scope, [
      { description: 'L1', quantity: 1, unit_price: 0.05, tax_code: 'PT10' },
      { description: 'L2', quantity: 1, unit_price: 0.05, tax_code: 'PT10' },
      { description: 'L3', quantity: 1, unit_price: 0.05, tax_code: 'PT10' },
    ]);
    const persisted = await header(detail.invoice.id);
    expect({ s: persisted.subtotal, t: persisted.tax_amount, g: persisted.total_amount })
      .toEqual({ s: '0.15', t: '0.03', g: '0.18' });
    const taxLines = await reader.getRepository(TaxLine).find({ where: { organization_id: scope.org } });
    expect(taxLines.map((t) => t.tax_amount).sort()).toEqual(['0.01', '0.01', '0.01']);
  });

  it('P-04 (A-5): inclusive tax keeps net + tax = gross', async () => {
    const scope = await fixture();
    await app.scoped(scope.org, () =>
      app.tax.create({ name: 'Inc18', code: 'PTINC18', rate: '18.00', is_inclusive: true }));
    const detail = await createInvoice(scope, [
      { description: 'Inc', quantity: 1, unit_price: 0.05, tax_code: 'PTINC18' },
    ]);
    const persisted = await header(detail.invoice.id);
    expect({ s: persisted.subtotal, t: persisted.tax_amount, g: persisted.total_amount })
      .toEqual({ s: '0.04', t: '0.01', g: '0.05' });
  });

  it('P-05: exempt member keeps a zero-rated audit row', async () => {
    const scope = await fixture('30.00', { tax_exempt: true } as Partial<Member>);
    await app.scoped(scope.org, () => app.tax.create({ name: 'Ex', code: 'PTEX', rate: '18.00' }));
    const detail = await createInvoice(scope, [
      { description: 'Exempt', quantity: 1, unit_price: 100, tax_code: 'PTEX' },
    ]);
    const taxLines = await reader.getRepository(TaxLine).find({ where: { organization_id: scope.org } });
    expect(taxLines).toHaveLength(1);
    expect({ name: taxLines[0].tax_name, amount: taxLines[0].tax_amount })
      .toEqual({ name: 'Tax exempt', amount: '0.00' });
    expect((await header(detail.invoice.id)).total_amount).toBe('100.00');
  });

  it('P-06 (PR-3): manual payment canonical amount, replay and Model A balance', async () => {
    const scope = await fixture();
    const detail = await createInvoice(scope, [{ description: 'Pay', quantity: 1, unit_price: 100 }]);
    // Unique per execution: `FINANCE_PAYMENTS.idempotency_key` is globally
    // unique, so a fixed key would replay a payment from a previous run.
    const key = `p1-replay-${randomUUID()}`;
    const first = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: 40, payment_method: 'cash', idempotency_key: key,
    }));
    const replay = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: 40, payment_method: 'cash', idempotency_key: key,
    }));
    expect(replay.id).toBe(first.id);
    expect(first.amount).toBe('40.00');
    expect((await reader.getRepository(Payment).find({ where: { invoice_id: detail.invoice.id } }))).toHaveLength(1);
    const after = await app.scoped(scope.org, () => app.invoice.findOne(detail.invoice.id));
    expect({ paid: after.amount_paid, outstanding: after.outstanding_amount, status: after.invoice.status })
      .toEqual({ paid: '40.00', outstanding: '60.00', status: 'partially_paid' });
  });

  it('P-07 (PR-5): a refund moves cash only and never the receivable', async () => {
    const scope = await fixture();
    const detail = await createInvoice(scope, [{ description: 'Ref', quantity: 1, unit_price: 100 }]);
    const payment = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: 50, payment_method: 'card',
    }));
    await app.scoped(scope.org, () => app.refunds.create(payment.id, { amount: 10, reason: 'p1 refund' }));
    const after = await app.scoped(scope.org, () => app.invoice.findOne(detail.invoice.id));
    expect({ paid: after.amount_paid, outstanding: after.outstanding_amount })
      .toEqual({ paid: '50.00', outstanding: '50.00' });
  });

  it('P-08 (PR-4, R-07): credit-note allocation and ceiling are unchanged', async () => {
    const scope = await fixture();
    const detail = await createInvoice(scope, [{ description: 'Cn', quantity: 1, unit_price: 118 }]);
    const note = await app.scoped(scope.org, () => app.credits.create(detail.invoice.id, {
      amount: 18, reason: 'p1 credit',
    }));
    expect({ net: note.net_amount, tax: note.tax_amount, gross: note.gross_amount })
      .toEqual({ net: '18.00', tax: '0.00', gross: '18.00' });
    const after = await app.scoped(scope.org, () => app.invoice.findOne(detail.invoice.id));
    expect(after.outstanding_amount).toBe('100.00');
    await expect(app.scoped(scope.org, () => app.credits.create(detail.invoice.id, {
      amount: 200, reason: 'over ceiling',
    }))).rejects.toThrow();
  });

  it('P-09 (R-04): an amount beyond the storage bound is rejected, not persisted', async () => {
    const scope = await fixture();
    await expect(app.scoped(scope.org, () => app.invoice.create({
      member_id: scope.member, branch_id: scope.branch,
      line_items: [{ description: 'Huge', quantity: 1, unit_price: 10000000000000 }],
    }))).rejects.toThrow();
    const persisted = await reader.getRepository(Invoice).find({ where: { organization_id: scope.org } });
    expect(persisted).toHaveLength(0);
  });
});


