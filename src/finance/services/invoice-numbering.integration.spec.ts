import { ConfigService } from '@nestjs/config';
import { PaymentMethod } from '../entities/payment-method.entity';
import { ProviderDispatchService } from './provider-dispatch.service';
import { UnavailablePaymentGateway } from './payment-gateway.port';
import { PaymentMethodsService } from './payment-methods.service';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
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
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { TaxRatesService } from './tax-rates.service';

const database = process.env.DB_DATABASE ?? '';
const baseline = database === 'gym_test_wp04d_baseline';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_wp04d_(baseline|counter|controls)$/.test(database) ? describe : describe.skip;
const counterTable = 'FINANCE_INVOICE_NUMBER_COUNTERS';
const writers = ['wp04d-manual', 'wp04d-membership'];
const due = '2020-02-01';

function barrier() {
  let release!: () => void;
  const reached = new Promise<void>(resolve => { release = resolve; });
  return { reached, release };
}

type Scope = { org: string; branch: string; member: string; plan: string };
type Wait = { app: string; pid: number; blockers: number[]; query: string };

integration('WP-04D invoice numbering on PostgreSQL', () => {
  let reader: DataSource;
  let sources: DataSource[];
  let manual: ReturnType<typeof services>;
  let life: ReturnType<typeof services>;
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
    const gateway = new UnavailablePaymentGateway();
    const dispatcher = new ProviderDispatchService(source,
      new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_numbering_fixture', STRIPE_ENVIRONMENT: 'test' }), gateway);
    const payments = new PaymentsService(repo(Payment), repo(Invoice), source, tenant, outbox, invoice,
      new PaymentMethodsService(repo(PaymentMethod), tenant, undefined as never), gateway, dispatcher);
    const membership = new MembershipsService(repo(Membership), repo(MembershipPlan), repo(MembershipHistory),
      repo(MembershipDiscount), source, tenant, outbox, invoice, payments);
    return { allocator, invoice, membership,
      scoped: <T>(org: string, fn: () => Promise<T>) => tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, fn) };
  }

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04D fixtures require loopback PostgreSQL');
    reader = await new DataSource(AppDataSource.options).initialize();
    sources = [];
    for (const application_name of writers) {
      sources.push(await new DataSource({
        ...AppDataSource.options,
        extra: { application_name, max: 5, statement_timeout: 10000, options: '-c deadlock_timeout=2900ms' },
      }).initialize());
    }
    manual = services(sources[0]);
    life = services(sources[1]);
    actor = (await reader.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture', first_name: 'Number', last_name: 'Fixture',
    })).id;
    owner = (await reader.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    for (const source of sources ?? []) await source.destroy();
    if (reader?.isInitialized) await reader.destroy();
  });

  async function fixture(): Promise<Scope> {
    const org = (await reader.getRepository(Organization).save({
      name: 'Number fixture', timezone: 'UTC', currency: 'USD', locale: 'en-US',
    })).id;
    const branch = (await reader.getRepository(Branch).save({
      organization_id: org, name: 'Number fixture', address: 'Fixture street', phone: '5550100',
    })).id;
    const plan = (await reader.getRepository(MembershipPlan).save({
      organization_id: org, name: 'Number fixture', price: '30.00', currency: 'USD',
      billing_period: 'monthly', duration_days: 30, is_active: true,
    })).id;
    await reader.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    return { org, branch, plan, member: await addMember({ org, branch }, 1) };
  }

  async function addMember(scope: Pick<Scope, 'org' | 'branch'>, localId: number) {
    return (await reader.getRepository(Member).save({
      organization_id: scope.org, branch_id: scope.branch, global_uuid: randomUUID(), local_id: localId,
      first_name: 'Number', last_name: 'Fixture', is_active: true,
    })).id;
  }

  async function dueMembership(scope: Scope, memberId = scope.member) {
    if (!await reader.getRepository(PaymentMethod).existsBy({
      organization_id: scope.org, member_id: memberId, is_default: true,
    })) {
      await reader.getRepository(PaymentMethod).insert({
        organization_id: scope.org, member_id: memberId, is_default: true,
        stripe_customer_id: 'cus_numbering', stripe_payment_method_id: 'pm_numbering',
      });
    }
    return (await reader.getRepository(Membership).save({
      organization_id: scope.org, member_id: memberId, branch_id: scope.branch, plan_id: scope.plan,
      status: 'active', start_date: '2020-01-01', end_date: due, renewal_date: due,
      price_at_signup: '30.00', currency_at_signup: 'USD',
    })).id;
  }

  function create(scope: Scope, options: { membership?: string; draft?: boolean; tax?: string } = {}, svc = manual) {
    return svc.scoped(scope.org, () => svc.invoice.create({
      member_id: scope.member, branch_id: scope.branch, membership_id: options.membership, issue: !options.draft,
      line_items: [{ description: 'Fixture line', quantity: 1, unit_price: 30, tax_code: options.tax }],
    }));
  }

  const sale = (scope: Scope) => life.scoped(scope.org, () => life.membership.create({
    member_id: scope.member, branch_id: scope.branch, plan_id: scope.plan,
  }));

  const renew = (scope: Scope, membership: string, svc = life) =>
    svc.scoped(scope.org, () => svc.membership.renew(membership));

  async function snapshot(org: string) {
    const where = { organization_id: org };
    const invoices = await reader.getRepository(Invoice).find({ where, order: { invoice_number: 'ASC' } });
    const counter = await reader.getRepository(InvoiceNumberCounter).findOneBy(where);
    const items = await reader.getRepository(InvoiceItem).countBy(where);
    const payments = await reader.getRepository(Payment).countBy(where);
    const taxes = await reader.getRepository(TaxLine).countBy(where);
    const discounts = await reader.getRepository(InvoiceDiscount).countBy(where);
    const memberships = await reader.getRepository(Membership).find({ where, order: { id: 'ASC' } });
    const history = await reader.getRepository(MembershipHistory).countBy(where);
    const events = await reader.query(
      `SELECT "eventType" AS type, "correlationId" AS correlation, payload::jsonb AS envelope
       FROM shared.outbox WHERE payload::jsonb->>'organizationId' = $1 ORDER BY id`, [org],
    );
    return { invoices, counter: counter?.last_invoice_number ?? null, items, payments, taxes, discounts, memberships, history, events };
  }

  async function verifyInvoices(scope: Scope, numbers: string[], counter = numbers.length) {
    const state = await snapshot(scope.org);
    expect(state.counter).toBe(counter);
    expect(state.invoices.map(row => row.invoice_number)).toEqual([...numbers].sort());
    expect(state.items).toBe(numbers.length);
    const created = state.events.filter((event: { type: string }) => event.type === 'InvoiceCreated');
    expect(created).toHaveLength(numbers.length);
    for (const invoice of state.invoices) {
      expect(created).toContainEqual({
        type: 'InvoiceCreated', correlation: invoice.id,
        envelope: expect.objectContaining({
          organizationId: scope.org, eventVersion: 'v1',
          payload: expect.objectContaining({ invoiceId: invoice.id, invoiceNumber: invoice.invoice_number, memberId: invoice.member_id }),
        }),
      });
    }
    return state;
  }

  async function observe(predicate: (waits: Wait[]) => boolean): Promise<Wait[]> {
    const end = Date.now() + 6500;
    let waits: Wait[] = [];
    do {
      waits = await reader.query(
        `SELECT application_name AS app, pid, pg_blocking_pids(pid) AS blockers, query
         FROM pg_stat_activity WHERE application_name = ANY($1) AND wait_event_type = 'Lock'`, [writers],
      );
      if (predicate(waits)) return waits;
      await delay(15);
    } while (Date.now() < end);
    throw new Error('Missing expected PostgreSQL wait: ' + JSON.stringify(waits));
  }

  function settle<T>(promise: Promise<T>) {
    return promise.then(value => ({ value, error: undefined }), error => ({ error, value: undefined }));
  }

  async function coldRace(operations: [() => Promise<unknown>, () => Promise<unknown>]) {
    const gate = reader.createQueryRunner();
    await gate.connect();
    await gate.startTransaction();
    await gate.query(`LOCK TABLE "${counterTable}" IN SHARE MODE`);
    const [first, second] = operations;
    const one = settle(first());
    const two = settle(second());
    try {
      await observe(waits => waits.filter(row => row.query.startsWith('INSERT INTO "' + counterTable + '"')).length === 2);
    } finally {
      await gate.rollbackTransaction();
      await gate.release();
      await Promise.all([one, two]);
    }
    return Promise.all([one, two]);
  }

  it('cold manual allocations arbitrate the absent counter', async () => {
    const scope = await fixture();
    const results = await coldRace([() => create(scope), () => create(scope, {}, life)]);
    if (baseline) {
      expect(results.filter(result => result.value)).toHaveLength(1);
      expect(results.find(result => result.error)?.error).toMatchObject({
        code: '23505', constraint: 'UQ_finance_invoice_number_counters_org',
      });
      const state = await verifyInvoices(scope, ['INV-000001']);
      console.info('Baseline: two INSERT waits after absent locked lookup; 23505 UQ_finance_invoice_number_counters_org; committed',
        state.invoices.map(row => row.invoice_number), 'counter', state.counter, 'items', state.items, 'events', state.events.length);
    } else {
      expect(results.map(result => result.error?.message)).toEqual([undefined, undefined]);
      await verifyInvoices(scope, ['INV-000001', 'INV-000002']);
    }
  });

  it('keeps a linked manual invoice compatible with renewal holding the membership', async () => {
    const scope = await fixture();
    const membership = await dueMembership(scope);
    await create(scope);
    const allocated = barrier();
    const resume = barrier();
    const real = manual.allocator.nextInvoiceNumber.bind(manual.allocator);
    jest.spyOn(manual.allocator, 'nextInvoiceNumber').mockImplementationOnce(async (...args) => {
      const number = await real(...args);
      allocated.release();
      await resume.reached;
      return number;
    });
    const manualResult = settle(create(scope, { membership }));
    let renewalResult: ReturnType<typeof settle> | undefined;
    try {
      await Promise.race([allocated.reached, manualResult.then(() => { throw Error('Manual allocation did not reach barrier'); })]);
      renewalResult = settle(renew(scope, membership));
      await observe(waits => waits.some(wait => wait.app === writers[1] && wait.query.includes(counterTable)));
      resume.release();
      if (baseline) {
        const cycle = await observe(waits => {
          const invoice = waits.find(wait => wait.app === writers[0] && wait.query.includes('INSERT INTO "FINANCE_INVOICES"'));
          const renewal = waits.find(wait => wait.app === writers[1] && wait.query.includes(counterTable));
          return !!invoice && !!renewal && invoice.blockers.includes(renewal.pid) && renewal.blockers.includes(invoice.pid);
        });
        console.info('Baseline: linked invoice INSERT and renewal counter SELECT blocked each other',
          cycle.map(wait => wait.app).sort());
      }
    } finally {
      resume.release();
      await Promise.all([manualResult, renewalResult]);
    }
    const results = [await manualResult, await renewalResult!];
    if (baseline) {
      expect(results.filter(result => result.error?.code === '40P01')).toHaveLength(1);
      expect(results.filter(result => result.value)).toHaveLength(1);
      const state = await verifyInvoices(scope, ['INV-000001', 'INV-000002']);
      console.info('Baseline: PostgreSQL reported 40P01; winner committed; pending payments', state.payments);
    } else {
      expect(results.map(result => result.error?.message)).toEqual([undefined, undefined]);
      expect((await verifyInvoices(scope, ['INV-000001', 'INV-000002', 'INV-000003'])).payments).toBe(1);
    }
  });

  if (baseline) return;

  it('preserves draft and void numbers, independent starts and width beyond six digits', async () => {
    const first = await fixture();
    const other = await fixture();
    const { invoice } = await create(first, { draft: true });
    expect(invoice).toMatchObject({ invoice_number: 'INV-000001', status: 'draft' });
    expect(await manual.scoped(first.org, () => manual.invoice.voidInvoice(invoice.id)))
      .toMatchObject({ invoice_number: 'INV-000001', status: 'void' });
    expect((await create(other)).invoice.invoice_number).toBe('INV-000001');
    await reader.getRepository(InvoiceNumberCounter).update({ organization_id: first.org }, { last_invoice_number: 999999 });
    await create(first);
    await verifyInvoices(first, ['INV-000001', 'INV-1000000'], 1000000);
    await verifyInvoices(other, ['INV-000001']);
  });

  it('refuses missing counters with historical invoices and leaves records intact', async () => {
    const scope = await fixture();
    await reader.getRepository(InvoiceNumberCounter).insert({ organization_id: scope.org, last_invoice_number: 40 });
    const { invoice } = await create(scope, { draft: true });
    await manual.scoped(scope.org, () => manual.invoice.voidInvoice(invoice.id));
    await reader.getRepository(InvoiceNumberCounter).delete({ organization_id: scope.org });
    const before = await snapshot(scope.org);
    expect(before.invoices[0]).toMatchObject({ invoice_number: 'INV-000041', status: 'void' });
    const attempted = await settle(create(scope));
    expect(attempted.error).toMatchObject({ status: 409, message: 'Invoice numbering counter is missing for existing invoices' });
    expect(await snapshot(scope.org)).toEqual(before);
  });

  it('retains the invoice index backstop for an initialized but lagging counter', async () => {
    const scope = await fixture();
    await create(scope);
    await reader.getRepository(InvoiceNumberCounter).update({ organization_id: scope.org }, { last_invoice_number: 0 });
    const before = await snapshot(scope.org);
    await expect(create(scope)).rejects.toMatchObject({ code: '23505', constraint: 'UQ_finance_invoices_org_number' });
    expect(await snapshot(scope.org)).toEqual(before);
  });

  it.each(['manual', 'sale', 'renewal'] as const)('runs cold paid sale versus %s', async contender => {
    const scope = await fixture();
    const other = { ...scope, member: await addMember(scope, 2) };
    const dueId = contender === 'renewal' ? await dueMembership(other) : undefined;
    const results = await coldRace([
      () => sale(scope),
      () => contender === 'sale'
        ? life.scoped(other.org, () => life.membership.create({ member_id: other.member, plan_id: other.plan, branch_id: other.branch }))
        : dueId ? renew(other, dueId, manual) : create(other),
    ]);
    expect(results.map(result => result.error?.message)).toEqual([undefined, undefined]);
    const state = await verifyInvoices(scope, ['INV-000001', 'INV-000002']);
    expect(state.history).toBe(contender === 'sale' ? 2 : 1);
    expect(state.payments).toBe(contender === 'renewal' ? 1 : 0);
  });

  it('reuses a same-cycle renewal while independent renewals allocate distinct numbers', async () => {
    const scope = await fixture();
    const other = { ...scope, member: await addMember(scope, 2) };
    const ids = await Promise.all([dueMembership(scope), dueMembership(other)]);
    const results = await coldRace([() => renew(scope, ids[0]), () => renew(other, ids[1], manual)]);
    expect(results.map(result => result.error?.message)).toEqual([undefined, undefined]);
    const repeated = await Promise.all([renew(scope, ids[0]), renew(scope, ids[0], manual)]);
    expect(repeated[0].payment).toMatchObject({ id: expect.any(String) });
    expect(repeated[0].payment?.id).toBe(repeated[1].payment?.id);
    expect((await verifyInvoices(scope, ['INV-000001', 'INV-000002'])).payments).toBe(2);
  });

  it('preserves free sales without allocating an invoice', async () => {
    const scope = await fixture();
    await reader.getRepository(MembershipPlan).update(scope.plan, { price: '0.00' });
    await sale(scope);
    const state = await snapshot(scope.org);
    expect(state).toMatchObject({ counter: null, invoices: [], items: 0, history: 1 });
    expect(state.events.map((event: { type: string }) => event.type)).toEqual(['MembershipStarted']);
  });

  it('rejects a foreign member, branch or mismatched membership before numbering', async () => {
    const scope = await fixture();
    const other = await fixture();
    const membership = await dueMembership(scope);
    const second = await addMember(scope, 2);
    const before = await snapshot(scope.org);
    await expect(create({ ...scope, member: other.member })).rejects.toMatchObject({ status: 400 });
    await expect(create({ ...scope, branch: other.branch })).rejects.toMatchObject({ status: 400 });
    await expect(create({ ...scope, member: second }, { membership })).rejects.toMatchObject({ status: 400 });
    await expect(create(other, { membership })).rejects.toMatchObject({ status: 400 });
    expect(await snapshot(scope.org)).toEqual(before);
    expect((await snapshot(other.org)).counter).toBeNull();
  });

  async function withFault<T>(table: string, trigger: string, use: () => Promise<T>, condition = '', deferred = false) {
    const relation = table === 'outbox' ? 'shared.outbox' : `"${table}"`;
    const name = 'wp04d_fixture_fault';
    await reader.query(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'WP-04D synthetic write refused'; END; $$`);
    const timing = deferred ? 'CREATE CONSTRAINT TRIGGER' : 'CREATE TRIGGER';
    try {
      await reader.query(`${timing} ${name} AFTER ${trigger} ON ${relation}
        ${deferred ? 'DEFERRABLE INITIALLY DEFERRED' : ''} FOR EACH ROW ${condition} EXECUTE FUNCTION ${name}()`);
      try {
        return await use();
      } finally {
        await reader.query(`DROP TRIGGER ${name} ON ${relation}`);
      }
    } finally {
      await reader.query(`DROP FUNCTION ${name}()`);
    }
  }

  it.each([
    [counterTable, 'INSERT', false],
    [counterTable, 'UPDATE', false],
    ['FINANCE_INVOICES', 'INSERT', false],
    ['FINANCE_INVOICE_ITEMS', 'INSERT', false],
    ['FINANCE_TAX_LINES', 'INSERT', false],
    ['outbox', 'INSERT', false],
    ['FINANCE_INVOICES', 'INSERT', true],
  ] as const)('rolls back manual allocation on %s %s deferred=%s', async (table, op, deferred) => {
    const scope = await fixture();
    await reader.getRepository(TaxRate).save({
      organization_id: scope.org, name: 'Fixture VAT', code: 'VAT', effective_from: new Date('2020-01-01T00:00:00Z'), rate: '10.00', is_inclusive: false, is_active: true,
    });
    const before = await snapshot(scope.org);
    const attempt = await withFault(table, op, () => settle(create(scope, { tax: 'VAT' })), '', deferred);
    expect(attempt.error?.message).toContain('WP-04D synthetic write refused');
    expect(await snapshot(scope.org)).toEqual(before);
    const result = await create(scope, { tax: 'VAT' });
    expect(result.tax_lines).toHaveLength(1);
    expect((await verifyInvoices(scope, ['INV-000001'])).taxes).toBe(1);
  });

  it.each(['FINANCE_INVOICE_DISCOUNTS', 'FINANCE_PAYMENTS'])('rolls back renewal on %s', async table => {
    const scope = await fixture();
    const id = await dueMembership(scope);
    await reader.getRepository(MembershipDiscount).save({
      organization_id: scope.org, membership_id: id, discount_type: 'fixed', amount: '5.00', starts_at: new Date('2020-01-01T00:00:00Z'),
    });
    const before = await snapshot(scope.org);
    const attempt = await withFault(table, 'INSERT', () => settle(renew(scope, id)));
    expect(attempt.error?.message).toContain('WP-04D synthetic write refused');
    expect(await snapshot(scope.org)).toEqual(before);
    const result = await renew(scope, id);
    expect(result.payment?.amount).toBe('25.00');
    expect(await verifyInvoices(scope, ['INV-000001'])).toMatchObject({ payments: 1, discounts: 1 });
  });

  it('rolls back a paid sale after invoice and event writes', async () => {
    const scope = await fixture();
    const before = await snapshot(scope.org);
    const attempt = await withFault('outbox', 'INSERT', () => settle(sale(scope)), 'WHEN (NEW."eventType" = \'MembershipStarted\')');
    expect(attempt.error?.message).toContain('WP-04D synthetic write refused');
    expect(await snapshot(scope.org)).toEqual(before);
    await sale(scope);
    expect((await verifyInvoices(scope, ['INV-000001'])).history).toBe(1);
  });

  async function pauseAfterAllocation(svc: typeof manual) {
    const allocated = barrier();
    const resume = barrier();
    const allocate = svc.allocator.nextInvoiceNumber.bind(svc.allocator);
    jest.spyOn(svc.allocator, 'nextInvoiceNumber').mockImplementationOnce(async (...args) => {
      const number = await allocate(...args);
      allocated.release();
      await resume.reached;
      return number;
    });
    return { allocated: allocated.reached, resume: resume.release };
  }

  it('allows a linked manual invoice to wait behind renewal in the opposite order', async () => {
    const scope = await fixture();
    const membership = await dueMembership(scope);
    await create(scope);
    const paused = await pauseAfterAllocation(life);
    const renewal = settle(renew(scope, membership));
    let invoice: ReturnType<typeof settle> | undefined;
    try {
      await Promise.race([paused.allocated, renewal.then(() => { throw Error('Renewal never allocated'); })]);
      invoice = settle(create(scope, { membership }));
      await observe(waits => waits.some(wait => wait.app === writers[0] && wait.query.includes(counterTable)));
      expect((await verifyInvoices(scope, ['INV-000001'])).payments).toBe(0);
    } finally {
      paused.resume();
      await Promise.all([renewal, invoice]);
    }
    expect((await renewal).error).toBeUndefined();
    expect((await invoice!).error).toBeUndefined();
    expect((await verifyInvoices(scope, ['INV-000001', 'INV-000002', 'INV-000003'])).payments).toBe(1);
  });

  it('serializes competing first preparations for the same renewal cycle', async () => {
    const scope = await fixture();
    const membership = await dueMembership(scope);
    const pause = await pauseAfterAllocation(life);
    const first = settle(renew(scope, membership));
    let second: ReturnType<typeof settle> | undefined;
    try {
      await Promise.race([pause.allocated, first.then(() => { throw Error('First renewal never allocated'); })]);
      second = settle(renew(scope, membership, manual));
      await observe(waits => waits.some(wait => wait.app === writers[0] &&
        wait.query.startsWith('SELECT "Membership"."id"')));
      expect((await snapshot(scope.org)).counter).toBeNull();
    } finally {
      pause.resume();
      await Promise.all([first, second]);
    }
    const firstResult = await first;
    const secondResult = await second!;
    expect(firstResult.error).toBeUndefined();
    expect(secondResult.error).toBeUndefined();
    expect(secondResult.value).toMatchObject({ payment: { id: firstResult.value!.payment!.id } });
    expect((await verifyInvoices(scope, ['INV-000001'])).payments).toBe(1);
  });

  it.each(['cancel', 'pause', 'freeze', 'expiry', 'extend', 'update'] as const)(
    'serializes renewal preparation against %s and preserves its outcome', async operation => {
      const scope = await fixture();
      const membership = await dueMembership(scope);
      const pause = await pauseAfterAllocation(life);
      const renewal = settle(renew(scope, membership));
      let transition: ReturnType<typeof settle> | undefined;
      try {
        await Promise.race([pause.allocated, renewal.then(() => { throw Error('Renewal never allocated'); })]);
        transition = settle(manual.scoped(scope.org, async () => {
          const service = manual.membership;
          switch (operation) {
            case 'expiry':
              // Target the worker's actual locked write for this isolated membership.
              return service['expireOne'](membership, scope.org, '2020-02-02');
            case 'extend':
              return service.extend(membership, { days: 1, reason: 'Fixture', idempotency_key: randomUUID() });
            case 'update':
              return service.update(membership, { end_date: '2020-02-05' });
            default:
              return service[operation](membership);
          }
        }));
        await observe(waits => waits.some(wait => wait.app === writers[0] &&
          (wait.query.startsWith('SELECT "Membership"."id"') || wait.query.startsWith('UPDATE "MEMBERSHIPS_MEMBERSHIPS"'))));
        expect((await snapshot(scope.org)).counter).toBeNull();
      } finally {
        pause.resume();
        await Promise.all([renewal, transition]);
      }
      expect((await renewal).error).toBeUndefined();
      expect((await transition!).error).toBeUndefined();
      const state = await verifyInvoices(scope, ['INV-000001']);
      const status = { cancel: 'cancelled', pause: 'paused', freeze: 'frozen', expiry: 'active',
        extend: 'active', update: 'active' }[operation];
      expect(state.memberships[0]).toMatchObject({
        status, renewal_date: due,
        end_date: operation === 'update' ? '2020-02-05' : operation === 'extend' ? '2020-02-02' : due,
      });
      expect(state.history).toBe(['expiry', 'update'].includes(operation) ? 0 : 1);
      expect(state.payments).toBe(1);
      if (operation === 'expiry') expect((await transition!).value).toBe(false);
    },
  );

  it.each(['cancel', 'pause', 'freeze', 'expiry'] as const)(
    'rechecks eligibility when %s commits before renewal', async operation => {
      const scope = await fixture();
      const id = await dueMembership(scope);
      if (operation === 'expiry') {
        await reader.getRepository(Membership).update({ id, organization_id: scope.org }, { renewal_date: '2020-02-03' });
        await expect(manual.scoped(scope.org, () =>
          manual.membership['expireOne'](id, scope.org, '2020-02-02'))).resolves.toBe(true);
        expect(await reader.getRepository(Membership).findOneByOrFail({ id, organization_id: scope.org }))
          .toMatchObject({ status: 'expired', end_date: '2020-02-01', renewal_date: '2020-02-03' });
        expect(await reader.getRepository(MembershipHistory).countBy({
          membership_id: id, organization_id: scope.org, transition: 'expire',
        })).toBe(1);
      } else {
        await manual.scoped(scope.org, () => manual.membership[operation](id).then(() => undefined));
      }
      const before = await snapshot(scope.org);
      if (operation === 'expiry') {
        expect(before.events.filter((event: { type: string; correlation: string }) =>
          event.type === 'MembershipExpired' && event.correlation === id)).toHaveLength(1);
      }
      const refused = renew(scope, id);
      await expect(refused).rejects.toMatchObject({ status: 409 });
      if (operation === 'expiry') await expect(refused).rejects.toThrow('Membership is not due for renewal');
      expect(before.counter).toBeNull();
      expect(await snapshot(scope.org)).toEqual(before);
    },
  );

  it.each([false, true])('lets a waiting allocation proceed after rollback (warm=%s)', async warm => {
    const scope = await fixture();
    const prior = warm ? ['INV-000001'] : [];
    if (warm) await create(scope);
    const next = warm ? 'INV-000002' : 'INV-000001';
    const numbers = manual.allocator.nextInvoiceNumber.bind(manual.allocator);
    const allocated = barrier();
    const fail = barrier();
    jest.spyOn(manual.allocator, 'nextInvoiceNumber').mockImplementationOnce(async (...args) => {
      expect(await numbers(...args)).toBe(next);
      allocated.release();
      await fail.reached;
      throw new Error('Synthetic post-allocation rollback');
    });
    const failed = settle(create(scope));
    let waiter: ReturnType<typeof settle> | undefined;
    try {
      await Promise.race([allocated.reached, failed.then(() => { throw Error('Manual attempt never allocated'); })]);
      waiter = settle(create(scope, {}, life));
      await observe(waits => waits.some(wait => wait.app === writers[1] && wait.query.includes(counterTable)));
      if (warm) await verifyInvoices(scope, prior);
      else expect((await snapshot(scope.org)).counter).toBeNull();
    } finally {
      fail.release();
      await Promise.all([failed, waiter]);
    }
    expect((await failed).error?.message).toBe('Synthetic post-allocation rollback');
    expect((await waiter!).error).toBeUndefined();
    await verifyInvoices(scope, [...prior, next]);
  });

  it('retains a committed number when response assembly fails', async () => {
    const scope = await fixture();
    jest.spyOn(manual.invoice as unknown as { paymentTotalsByInvoice: () => Promise<unknown> }, 'paymentTotalsByInvoice')
      .mockRejectedValueOnce(new Error('Synthetic response failure'));
    await expect(create(scope)).rejects.toThrow('Synthetic response failure');
    await verifyInvoices(scope, ['INV-000001']);
    await create(scope);
    await verifyInvoices(scope, ['INV-000001', 'INV-000002']);
  });
});
