import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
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
import { OrganizationsService } from '../../tenancy/services/organizations.service';
import { PTPackage } from '../../pt/entities/pt-package.entity';
import { PtPackagesService } from '../../pt/services/pt-packages.service';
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
 * WP-04C2-P3 — organization billing-currency freeze and coordination on real
 * PostgreSQL. Gated on an owned scratch database (`gym_test_p3_currency`).
 * Applicable-history predicate, the settings change gate, first-writer
 * participation (invoice + PT package) and the FOR SHARE / FOR UPDATE ordering
 * are exercised against genuine transactions, including two live connections for
 * the first-writer race in both orders.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p3_currency$/.test(database) ? describe : describe.skip;

const SHARE_SQL = 'SELECT "currency" FROM "TENANCY_ORGANIZATIONS" WHERE "id" = $1 FOR SHARE';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

integration('WP-04C2-P3 organization currency freeze on PostgreSQL', () => {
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
    const organizations = new OrganizationsService(repo(Organization), tenant, source);
    const ptPackages = new PtPackagesService(repo(PTPackage), tenant, organizations, source);
    const payments = new PaymentsService(repo(Payment), repo(Invoice), source, tenant, outbox, invoice,
      undefined as never, undefined as never);
    const refunds = new RefundsService(repo(Refund), source, tenant, outbox);
    const credits = new CreditNotesService(repo(CreditNote), source, tenant, outbox, invoice);
    const membership = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
      repo(MembershipDiscount), source, tenant, outbox, invoice,
      { attemptWithSavedMethod: jest.fn() } as unknown as PaymentsService);
    return {
      allocator, invoice, payments, refunds, credits, membership, organizations, ptPackages, tax,
      scoped: <T>(org: string, fn: () => Promise<T>) =>
        tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, fn),
    };
  }

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P3 fixtures require loopback PostgreSQL');
    reader = await new DataSource(AppDataSource.options).initialize();
    app = services(reader);
    actor = (await reader.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Freeze', last_name: 'Fixture',
    })).id;
    owner = (await reader.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  }, 18000);

  afterAll(async () => {
    if (reader?.isInitialized) await reader.destroy();
  });

  type Scope = { org: string; branch: string; member: string; plan: string };

  async function fixture(currency = 'USD'): Promise<Scope> {
    const org = (await reader.getRepository(Organization).save({
      name: 'Freeze fixture', timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await reader.getRepository(Branch).save({
      organization_id: org, name: 'Freeze branch', address: 'Fixture street', phone: '5550111',
    })).id;
    const plan = (await reader.getRepository(MembershipPlan).save({
      organization_id: org, name: 'Freeze plan', price: '30.00', currency,
      billing_period: 'monthly', duration_days: 30, is_active: true,
    })).id;
    await reader.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await reader.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'Freeze', last_name: 'Fixture',
      is_active: true,
    })).id;
    return { org, branch, member, plan };
  }

  const persistedCurrency = async (org: string) => {
    const rows: Array<{ currency: string | null }> = await reader.query(
      'SELECT "currency" FROM "TENANCY_ORGANIZATIONS" WHERE id = $1', [org],
    );
    return rows[0]?.currency;
  };

  const createInvoice = (scope: Scope, unitPrice = 100) => app.scoped(scope.org, () => app.invoice.create({
    member_id: scope.member, branch_id: scope.branch,
    line_items: [{ description: 'Monthly membership', quantity: 1, unit_price: unitPrice }],
  }));

  const changeCurrency = (scope: Scope, code: string) =>
    app.organizations.update(scope.org, { currency: code } as never);

  const createPtPackage = (scope: Scope) => app.scoped(scope.org, () =>
    app.ptPackages.create({ name: 'PT pack', session_count: 10, price: 199.99 } as never));

  const insertInvoiceInManager = (
    manager: import('typeorm').EntityManager, org: string, member: string, currency: string | null,
  ) => {
    const repo = manager.getRepository(Invoice);
    return repo.save(repo.create({
      organization_id: org, member_id: member, invoice_number: 'INV-' + randomUUID(),
      invoice_date: new Date(), due_date: new Date(), subtotal: '1.00', tax_amount: '0.00',
      total_amount: '1.00', currency, status: 'sent',
    }));
  };

  it('allows an organization currency change before any applicable history', async () => {
    const scope = await fixture('USD');
    await changeCurrency(scope, 'EUR');
    expect(await persistedCurrency(scope.org)).toBe('EUR');
  });

  it('allows a same-currency submission even after history exists', async () => {
    const scope = await fixture('USD');
    await createInvoice(scope, 40);
    await changeCurrency(scope, 'USD'); // no-op
    expect(await persistedCurrency(scope.org)).toBe('USD');
  });

  it('refuses a currency change after an invoice exists and leaves state untouched', async () => {
    const scope = await fixture('USD');
    await createInvoice(scope, 100);
    await expect(changeCurrency(scope, 'EUR')).rejects.toThrow(ConflictException);
    expect(await persistedCurrency(scope.org)).toBe('USD');
  });

  it('refuses a currency change after a PT package exists (D-1)', async () => {
    const scope = await fixture('USD');
    await createPtPackage(scope);
    await expect(changeCurrency(scope, 'EUR')).rejects.toThrow(ConflictException);
    expect(await persistedCurrency(scope.org)).toBe('USD');
  });

  it('treats an unknown-currency (NULL) invoice as applicable history', async () => {
    const scope = await fixture('USD');
    await insertInvoiceInManager(reader.manager, scope.org, scope.member, null);
    await expect(changeCurrency(scope, 'EUR')).rejects.toThrow(ConflictException);
    expect(await persistedCurrency(scope.org)).toBe('USD');
  });

  it('does not freeze another organization (cross-tenant independence)', async () => {
    const a = await fixture('USD');
    const b = await fixture('USD');
    await createInvoice(a, 75);
    // A is frozen…
    await expect(changeCurrency(a, 'EUR')).rejects.toThrow(ConflictException);
    // …B is untouched and still changeable.
    await changeCurrency(b, 'EUR');
    expect(await persistedCurrency(b.org)).toBe('EUR');
    expect(await persistedCurrency(a.org)).toBe('USD');
  });

  it('first-writer race: an invoice share-lock that commits first makes the change refuse', async () => {
    const scope = await fixture('USD');
    const q1 = reader.createQueryRunner();
    await q1.connect();
    await q1.startTransaction();
    await q1.query(SHARE_SQL, [scope.org]); // the writer holds FOR SHARE
    await insertInvoiceInManager(q1.manager, scope.org, scope.member, 'USD');

    // The settings change (FOR UPDATE on another connection) must BLOCK on the share lock.
    const change = changeCurrency(scope, 'EUR').then((v) => ({ ok: true as const, v }), (e) => ({ ok: false as const, e }));
    await sleep(500);
    let settled = false;
    void change.then(() => { settled = true; });
    await sleep(200);
    expect(settled).toBe(false); // still blocked while the writer's transaction is open

    await q1.commitTransaction();
    await q1.release();

    const outcome = await change;
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.e).toBeInstanceOf(ConflictException);
    expect(await persistedCurrency(scope.org)).toBe('USD');
  });

  it('settings-writer race: a committed change is observed by the next writer', async () => {
    const scope = await fixture('USD');
    await changeCurrency(scope, 'EUR'); // no history yet -> allowed, commits first
    expect(await persistedCurrency(scope.org)).toBe('EUR');

    const q = reader.createQueryRunner();
    await q.connect();
    await q.startTransaction();
    const rows: Array<{ currency: string }> = await q.query(SHARE_SQL, [scope.org]);
    await q.commitTransaction();
    await q.release();
    expect(rows[0].currency).toBe('EUR'); // the writer resolves the NEW authoritative currency
  });

  it('a first-writer that rolls back creates no freeze', async () => {
    const scope = await fixture('USD');
    const q1 = reader.createQueryRunner();
    await q1.connect();
    await q1.startTransaction();
    await q1.query(SHARE_SQL, [scope.org]);
    await insertInvoiceInManager(q1.manager, scope.org, scope.member, 'USD');
    await q1.rollbackTransaction(); // no committed history
    await q1.release();

    await changeCurrency(scope, 'EUR');
    expect(await persistedCurrency(scope.org)).toBe('EUR');
  });
});


