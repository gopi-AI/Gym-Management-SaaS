import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { CreditNote } from '../../finance/entities/credit-note.entity';
import { InvoiceItem } from '../../finance/entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../../finance/entities/invoice-number-counter.entity';
import { Invoice } from '../../finance/entities/invoice.entity';
import { Payment } from '../../finance/entities/payment.entity';
import { TaxLine } from '../../finance/entities/tax-line.entity';
import { TaxRate } from '../../finance/entities/tax-rate.entity';
import { InvoiceNumberService } from '../../finance/services/invoice-number.service';
import { InvoicesService } from '../../finance/services/invoices.service';
import { PaymentsService } from '../../finance/services/payments.service';
import { TaxRatesService } from '../../finance/services/tax-rates.service';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { Member } from '../../members/entities/member.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { MembershipDiscount } from '../entities/membership-discount.entity';
import { MembershipHistory } from '../entities/membership-history.entity';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { Membership } from '../entities/membership.entity';
import { MembershipsService } from './memberships.service';

const database = process.env.DB_DATABASE ?? '';
const baseline = database === 'gym_test_wp02d_baseline';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_wp02d_(baseline|slots|controls)$/.test(database) ? describe : describe.skip;
const index = 'UQ_memberships_org_member_active';
const writerName = 'wp02d-slot-writer';
const blockedMessage = 'Member already has an active membership';
const day = 86400000;
const epoch = Date.now();
const isoDay = (offset: number) => new Date(epoch + offset * day).toISOString().slice(0, 10);

function barrier() {
  let release!: () => void;
  const reached = new Promise<void>(resolve => { release = resolve; });
  return { reached, release };
}

interface Fixture {
  organization: string;
  member: string;
  otherMember: string;
  branch: string;
  alternateBranch: string;
  free: string;
  paid: string;
}
interface Snapshot {
  memberships: Membership[];
  history: MembershipHistory[];
  invoices: Invoice[];
  items: InvoiceItem[];
  tax: TaxLine[];
  counter: number;
  outbox: Array<{
    eventType: string;
    organizationId: string;
    eventVersion: string;
    correlationId: string;
    causationId?: string;
    payload: Record<string, unknown>;
  }>;
}

integration('WP-02D active slot on PostgreSQL', () => {
  let observer: DataSource;
  let writer: DataSource;
  let service: MembershipsService;
  let invoices: InvoicesService;
  let outbox: OutboxService;
  let actor: string;
  let own: Fixture;
  let foreign: Fixture;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-02D requires a loopback scratch database');
    observer = await new DataSource(AppDataSource.options).initialize();
    writer = await new DataSource({
      ...AppDataSource.options,
      extra: { application_name: writerName, statement_timeout: 8000, max: 6 },
    }).initialize();
    actor = (await observer.getRepository(IdentityUser).save({
      email: `${randomUUID()}@example.test`, password_hash: 'fixture', first_name: 'Test', last_name: 'Actor',
    })).id;
  }, 20000);

  async function fixture(): Promise<Fixture> {
    return observer.transaction(async manager => {
      const organization = (await manager.getRepository(Organization).save({
        name: 'Slot test', timezone: 'UTC', locale: 'en-US', currency: 'USD',
      })).id;
      const branches = await manager.getRepository(Branch).save(['Main', 'Alternate'].map(name => ({
        name, organization_id: organization, address: 'Fixture street', phone: '5550100', is_active: true,
      })));
      const [member, otherMember] = await manager.getRepository(Member).save([1, 2].map(local_id => ({
        organization_id: organization, branch_id: branches[0].id, local_id, global_uuid: randomUUID(),
        first_name: 'Slot', last_name: 'Fixture', is_active: true,
      })));
      const [free, paid] = await manager.getRepository(MembershipPlan).save(['0.00', '100.00'].map(price => ({
        organization_id: organization, name: `Fixture ${price}`, price, currency: 'USD',
        billing_period: 'monthly', duration_days: 30,
      })));
      await manager.getRepository(InvoiceNumberCounter).insert({ organization_id: organization, last_invoice_number: 40 });
      return { organization, member: member.id, otherMember: otherMember.id, branch: branches[0].id,
        alternateBranch: branches[1].id, free: free.id, paid: paid.id };
    });
  }

  function services(scope: Fixture): { memberships: MembershipsService; invoices: InvoicesService } {
    const tenant = {
      getCurrentOrganizationId: async () => scope.organization,
      getCurrentUserId: async () => actor,
      validateBranchAccess: async (organization_id: string, id: string, manager = writer.manager) =>
        manager.getRepository(Branch).existsBy({ id, organization_id, is_active: true }),
    } as TenantContextService;
    const numbers = new InvoiceNumberService(writer.getRepository(InvoiceNumberCounter), writer);
    const tax = new TaxRatesService(writer.getRepository(TaxRate), tenant);
    const finance = new InvoicesService(
      writer.getRepository(Invoice), writer.getRepository(InvoiceItem), writer.getRepository(Payment),
      writer.getRepository(TaxLine), writer.getRepository(CreditNote), writer, tenant, outbox, numbers, tax,
    );
    return {
      invoices: finance,
      memberships: new MembershipsService(
        writer.getRepository(Membership), writer.getRepository(MembershipPlan), writer.getRepository(MembershipHistory),
        writer.getRepository(MembershipDiscount), writer, tenant, outbox, finance, {} as PaymentsService,
      ),
    };
  }

  beforeEach(async () => {
    own = await fixture();
    foreign = await fixture();
    outbox = new OutboxService(writer.getRepository(OutboxEntity));
    ({ memberships: service, invoices } = services(own));
  }, 15000);

  afterEach(() => { jest.restoreAllMocks(); });
  afterAll(async () => {
    if (writer?.isInitialized) await writer.destroy();
    if (observer?.isInitialized) await observer.destroy();
  });

  const sale = (fields: Partial<{ member_id: string; branch_id: string; plan_id: string; start_date: string }> = {}) =>
    service.create({ member_id: own.member, branch_id: own.branch, plan_id: own.free, ...fields });

  const seed = (fields: Partial<Membership> = {}) => observer.getRepository(Membership).save({
    organization_id: own.organization, member_id: own.member, plan_id: own.free, branch_id: own.branch,
    status: 'active', start_date: isoDay(-20), end_date: isoDay(20), ...fields,
  });

  async function state(scope = own): Promise<Snapshot> {
    const organization_id = scope.organization;
    const [memberships, history, sold, items, tax, counter, events] = await Promise.all([
      observer.getRepository(Membership).findBy({ organization_id }),
      observer.getRepository(MembershipHistory).findBy({ organization_id }),
      observer.getRepository(Invoice).findBy({ organization_id }),
      observer.getRepository(InvoiceItem).findBy({ organization_id }),
      observer.getRepository(TaxLine).findBy({ organization_id }),
      observer.getRepository(InvoiceNumberCounter).findOneByOrFail({ organization_id }),
      observer.query('SELECT payload FROM shared.outbox WHERE payload::jsonb->>\'organizationId\' = $1 ORDER BY id', [organization_id]),
    ]);
    const ordered = <T extends { id: string }>(rows: T[]) => rows.sort((left, right) => left.id.localeCompare(right.id));
    return { memberships: ordered(memberships), history: ordered(history), invoices: ordered(sold),
      items: ordered(items), tax: ordered(tax), counter: counter.last_invoice_number,
      outbox: events.map((event: OutboxEntity) => JSON.parse(event.payload)) };
  }

  function assertSaleEffects(result: Snapshot, number: number, paid: boolean) {
    expect(result.memberships.filter(row => row.status === 'active')).toHaveLength(number);
    expect(result.history.filter(row => row.transition === 'create')).toHaveLength(number);
    expect(result.invoices).toHaveLength(paid ? number : 0);
    expect(result.items).toHaveLength(paid ? number : 0);
    expect(result.tax).toHaveLength(0);
    expect(result.counter).toBe(40 + (paid ? number : 0));
    const started = result.outbox.filter(event => event.eventType === 'MembershipStarted');
    const billed = result.outbox.filter(event => event.eventType === 'InvoiceCreated');
    expect(started).toHaveLength(number);
    expect(billed).toHaveLength(paid ? number : 0);
    for (const membership of result.memberships.filter(row => row.status === 'active')) {
      expect(started).toContainEqual(expect.objectContaining({
        organizationId: own.organization, eventVersion: 'v1', correlationId: membership.id,
        payload: expect.objectContaining({ membershipId: membership.id, memberId: membership.member_id }),
      }));
      if (paid) {
        const invoice = result.invoices.find(row => row.membership_id === membership.id);
        expect(invoice).toMatchObject({ status: 'sent', member_id: membership.member_id, total_amount: '100.00' });
        expect(billed).toContainEqual(expect.objectContaining({
          organizationId: own.organization, eventVersion: 'v1', causationId: membership.id,
          correlationId: invoice?.id, payload: expect.objectContaining({ memberId: membership.member_id }),
        }));
      }
    }
  }

  async function awaitWaiters(count: number, query: string) {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const [result] = await observer.query(
        'SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name = $1 AND query LIKE $2 AND cardinality(pg_blocking_pids(pid)) > 0',
        [writerName, `%${query}%`],
      );
      if (result.count >= count) return;
      await delay(12);
    }
    throw new Error(`Expected ${count} PostgreSQL waiters on ${query}`);
  }

  function pauseAtEvent(type: string) {
    const inserted = barrier();
    const commit = barrier();
    const persist = outbox.saveEventEnvelope.bind(outbox);
    jest.spyOn(outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      const event = await persist(...args);
      if (args[0] === type) {
        inserted.release();
        await commit.reached;
      }
      return event;
    });
    return { inserted, commit };
  }

  async function acquireInOrder(
    event: string,
    first: () => Promise<Membership>,
    second: () => Promise<Membership>,
  ) {
    const { inserted, commit } = pauseAtEvent(event);
    const winner = first();
    let loser: Promise<Membership> | undefined;
    try {
      await Promise.race([inserted.reached, winner.then(() => { throw new Error('Missing first outbox write'); })]);
      expect((await state()).memberships.filter(row => row.status === 'active')).toHaveLength(0);
      loser = second();
      void loser.catch(() => {});
      await awaitWaiters(1, 'FOR NO KEY UPDATE');
    } finally {
      commit.release();
      await Promise.allSettled([winner, loser]);
    }
    await expect(winner).resolves.toMatchObject({ status: 'active' });
    expect(loser).toBeDefined();
    await expect(loser).rejects.toThrow(blockedMessage);
    expect((await state()).memberships.filter(row => row.status === 'active')).toHaveLength(1);
  }

  if (baseline) {
    it.each([false, true])('reproduces two baseline enrollments with paid=%s', async paid => {
      const lock = observer.createQueryRunner();
      await lock.connect();
      await lock.startTransaction();
      const sales: Promise<Membership>[] = [];
      try {
        // The SHARE lock lets both baseline prechecks read, and gates both real
        // INSERT statements until PostgreSQL reports the two waiting writers.
        await lock.query('LOCK TABLE public."MEMBERSHIPS_MEMBERSHIPS" IN SHARE MODE');
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const pending = sale({ plan_id: paid ? own.paid : own.free });
          void pending.catch(() => {});
          sales.push(pending);
        }
        await awaitWaiters(2, 'INSERT INTO "MEMBERSHIPS_MEMBERSHIPS"');
        expect((await state()).memberships).toHaveLength(0);
      } finally {
        await lock.rollbackTransaction();
        await lock.release();
        await Promise.allSettled(sales);
      }
      await expect(Promise.all(sales)).resolves.toHaveLength(2);
      const committed = await state();
      assertSaleEffects(committed, 2, paid);
      expect(new Set(committed.invoices.map(invoice => invoice.invoice_number)).size).toBe(paid ? 2 : 0);
      console.info('F-07 baseline committed counts', {
        paid, memberships: committed.memberships.length, history: committed.history.length,
        invoices: committed.invoices.length, items: committed.items.length,
        counter: committed.counter, outbox: committed.outbox.length,
      });
    });
    return;
  }

  it.each([false, true])('first and sequential duplicate keep one set of effects with paid=%s', async paid => {
    const plan_id = paid ? own.paid : own.free;
    await expect(sale({ plan_id })).resolves.toMatchObject({ status: 'active' });
    const committed = await state();
    assertSaleEffects(committed, 1, paid);
    await expect(sale({ plan_id })).rejects.toThrow(blockedMessage);
    expect(await state()).toEqual(committed);
  });

  it.each(['identical', 'plan', 'branch'])('serializes conflicting %s sales on the member row', async variation => {
    const second = variation === 'plan' ? { plan_id: own.free } :
      variation === 'branch' ? { branch_id: own.alternateBranch, plan_id: own.paid } : { plan_id: own.paid };
    await acquireInOrder('MembershipStarted', () => sale({ plan_id: own.paid }), () => sale(second));
    assertSaleEffects(await state(), 1, true);
  });

  it('permits independent sales for different members and organizations', async () => {
    await expect(Promise.all([
      sale({ plan_id: own.paid }), sale({ member_id: own.otherMember, plan_id: own.paid }),
      services(foreign).memberships.create({ member_id: foreign.member, plan_id: foreign.paid }),
    ])).resolves.toHaveLength(3);
    assertSaleEffects(await state(), 2, true);
    expect((await state(foreign)).memberships).toHaveLength(1);
  });

  it.each(['member_id', 'plan_id', 'branch_id'] as const)('rejects foreign %s without effects', async field => {
    const value = { member_id: foreign.member, plan_id: foreign.free, branch_id: foreign.branch }[field];
    const before = await state();
    const beforeForeign = await state(foreign);
    await expect(sale({ [field]: value })).rejects.toBeInstanceOf(BadRequestException);
    expect(await state()).toEqual(before);
    expect(await state(foreign)).toEqual(beforeForeign);
  });

  it('checks authorized scope and eligibility before reporting an occupied slot', async () => {
    await seed();
    const before = await state();
    await expect(sale({ plan_id: foreign.free })).rejects.toBeInstanceOf(BadRequestException);
    await expect(sale({ branch_id: foreign.branch })).rejects.toBeInstanceOf(BadRequestException);
    await observer.getRepository(Member).update({ id: own.member }, { is_active: false });
    await expect(sale()).rejects.toBeInstanceOf(BadRequestException);
    expect(await state()).toEqual(before);
  });

  it.each(['cancelled', 'expired', 'paused', 'frozen'])('allows sale with an unchanged earlier %s membership', async status => {
    const old = await seed({ status });
    const before = await observer.getRepository(Membership).findOneByOrFail({ id: old.id });
    await expect(sale()).resolves.toMatchObject({ status: 'active' });
    expect(await observer.getRepository(Membership).findOneByOrFail({ id: old.id })).toEqual(before);
  });

  it('reserves the slot for a future start and an active row past its end date', async () => {
    const future = await sale({ start_date: isoDay(10) });
    await expect(sale()).rejects.toThrow(blockedMessage);
    await service.cancel(future.id);
    const past = await seed({ start_date: isoDay(-10), end_date: isoDay(-1) });
    await expect(sale()).rejects.toThrow(blockedMessage);
    await service.expire(past.id);
    await expect(sale()).resolves.toMatchObject({ status: 'active' });
  });

  const returnPaths = [
    { action: 'resume', status: 'paused', event: 'MembershipResumed' },
    { action: 'unfreeze', status: 'frozen', event: 'MembershipFreezeEnded' },
  ] as const;

  describe.each(returnPaths)('$action', ({ action, status, event }) => {
    const inactive = () => seed({ status, paused_at: new Date(epoch - day), frozen_at: new Date(epoch - 2.5 * day) });
    it('loses to enrollment and preserves the earlier dates, history and outbox', async () => {
      const row = await inactive();
      const before = await observer.getRepository(Membership).findOneByOrFail({ id: row.id });
      await acquireInOrder('MembershipStarted', () => sale(), () => service[action](row.id));
      expect(await observer.getRepository(Membership).findOneByOrFail({ id: row.id })).toEqual(before);
      const committed = await state();
      expect(committed.history.map(change => change.transition)).toEqual(['create']);
      expect(committed.outbox.map(item => item.eventType)).toEqual(['MembershipStarted']);
    });

    it('wins against waiting enrollment and preserves its existing effective-date rules', async () => {
      const row = await inactive();
      await acquireInOrder(event, () => service[action](row.id), () => sale());
      expect((await state()).history.map(change => change.transition)).toEqual([action]);
      const updated = await observer.getRepository(Membership).findOneByOrFail({ id: row.id });
      expect(updated.end_date).toBe(isoDay(action === 'unfreeze' ? 22 : 20));
      if (action === 'resume') expect(updated.paused_at).toBeNull();
      else expect(updated.frozen_at).toBeNull();
    });

    it.each([false, true])('serializes competing return operations (reverse=%s)', async reverse => {
      const firstRow = await inactive();
      const secondRow = await inactive();
      const [first, second] = reverse ? [secondRow, firstRow] : [firstRow, secondRow];
      await acquireInOrder(event, () => service[action](first.id), () => service[action](second.id));
      expect((await state()).history.map(row => row.membership_id)).toEqual([first.id]);
    });

    it('preserves member eligibility for lifecycle return and source-state validation precedence', async () => {
      const row = await inactive();
      const wrong = await seed({ status: status === 'paused' ? 'frozen' : 'paused' });
      await observer.getRepository(Member).update({ id: own.member }, { is_active: false });
      await expect(service[action](wrong.id)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service[action](row.id)).resolves.toMatchObject({ status: 'active' });
      await expect(service[action](wrong.id)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it.each([false, true])('serializes resume versus unfreeze (unfreeze first=%s)', async reverse => {
    const paused = await seed({ status: 'paused' });
    const frozen = await seed({ status: 'frozen' });
    const resume = () => service.resume(paused.id);
    const unfreeze = () => service.unfreeze(frozen.id);
    await acquireInOrder(reverse ? 'MembershipFreezeEnded' : 'MembershipResumed',
      reverse ? unfreeze : resume, reverse ? resume : unfreeze);
  });

  it.each([
    ['cancel', 'MembershipCancelled'],
    ['expire', 'MembershipExpired'],
    ['pause', 'MembershipPaused'],
    ['freeze', 'MembershipFreezeStarted'],
  ] as const)('allows 409 during an uncommitted %s release and a sale afterward', async (operation, event) => {
    const row = await seed(operation === 'expire' ? { end_date: isoDay(-1) } : {});
    const { inserted, commit } = pauseAtEvent(event);
    const release = operation === 'expire'
      ? service.expireDueMemberships({ today: isoDay(0) }) : service[operation](row.id);
    try {
      await Promise.race([inserted.reached, release.then(() => { throw new Error('Missing release history effect'); })]);
      await expect(sale()).rejects.toBeInstanceOf(ConflictException);
    } finally {
      commit.release();
      await release;
    }
    await expect(sale()).resolves.toMatchObject({ status: 'active' });
    expect((await state()).memberships.filter(item => item.status === 'active')).toHaveLength(1);
  });

  it('allows membership-first history and manual invoice FK writes while holding the parent serialization lock', async () => {
    const row = await seed();
    const holder = observer.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.manager.getRepository(Member).findOneOrFail({
        where: { id: own.member, organization_id: own.organization }, lock: { mode: 'for_no_key_update' },
      });
      await expect(service.pause(row.id)).resolves.toMatchObject({ status: 'paused' });
      await expect(invoices.create({ member_id: own.member, membership_id: row.id,
        line_items: [{ description: 'Fixture manual invoice', quantity: 1, unit_price: 20 }] })).resolves.toBeDefined();
    } finally {
      await holder.rollbackTransaction();
      await holder.release();
    }
  }, 12000);

  it('the named index rejects direct conflicting inserts and status updates across plan and branch', async () => {
    await seed();
    const paused = await seed({ status: 'paused', plan_id: own.paid, branch_id: own.alternateBranch });
    await seed({ status: 'frozen' });
    const violation = { driverError: { code: '23505', constraint: index } };
    await expect(seed({ plan_id: own.paid, branch_id: own.alternateBranch })).rejects.toMatchObject(violation);
    await expect(observer.getRepository(Membership).update({ id: paused.id }, { status: 'active' }))
      .rejects.toMatchObject(violation);
    await expect(seed({ member_id: own.otherMember })).resolves.toMatchObject({ status: 'active' });
    expect((await state()).memberships.map(row => row.status).sort()).toEqual(['active', 'active', 'frozen', 'paused']);
  });

  it('maps the named PostgreSQL conflict after rollback if a non-cooperating insert claims the slot', async () => {
    let outside: Membership | undefined;
    const subscriber = {
      listenTo: () => Membership,
      beforeInsert: async () => { outside = await seed(); },
    };
    writer.subscribers.push(subscriber);
    try {
      await expect(sale({ plan_id: own.paid })).rejects.toThrow(blockedMessage);
    } finally {
      writer.subscribers.splice(writer.subscribers.indexOf(subscriber), 1);
    }
    const committed = await state();
    expect(committed.memberships.map(row => row.id)).toEqual([outside?.id]);
    expect(committed).toMatchObject({ history: [], invoices: [], items: [], outbox: [], counter: 40 });
  });

  it('preserves an unrelated PostgreSQL unique error and rolls back the sale', async () => {
    await invoices.create({ member_id: own.member, line_items: [{ description: 'Existing invoice', quantity: 1, unit_price: 20 }] });
    await observer.getRepository(InvoiceNumberCounter).update({ organization_id: own.organization }, { last_invoice_number: 40 });
    const before = await state();
    await expect(sale({ plan_id: own.paid })).rejects.toMatchObject({
      driverError: { code: '23505', constraint: 'UQ_finance_invoices_org_number' },
    });
    expect(await state()).toEqual(before);
  });

  const failureCases = [
    ['membership', '"MEMBERSHIPS_MEMBERSHIPS"', 'organization_id', ''],
    ['history', '"MEMBERSHIPS_MEMBERSHIP_HISTORY"', 'organization_id', ''],
    ['counter', '"FINANCE_INVOICE_NUMBER_COUNTERS"', 'organization_id', ' AND last_invoice_number > 40'],
    ['invoice', '"FINANCE_INVOICES"', 'organization_id', ''],
    ['line', '"FINANCE_INVOICE_ITEMS"', 'organization_id', ''],
    ['invoice outbox', 'shared.outbox', "(payload::jsonb->>'organizationId')", ' AND "eventType" = \'InvoiceCreated\''],
    ['membership outbox', 'shared.outbox', "(payload::jsonb->>'organizationId')", ' AND "eventType" = \'MembershipStarted\''],
  ] as const;

  it.each(failureCases)('paid sale rolls back fully after failure at %s', async (_, table, column, suffix) => {
    const before = await state();
    const condition = `NOT (${column} = '${own.organization}'${suffix})`;
    await observer.query(`ALTER TABLE ${table} ADD CONSTRAINT wp02d_fixture_failure CHECK (${condition}) NOT VALID`);
    try {
      await expect(sale({ plan_id: own.paid })).rejects.toMatchObject({
        driverError: { code: '23514', constraint: 'wp02d_fixture_failure' },
      });
      expect(await state()).toEqual(before);
    } finally {
      await observer.query(`ALTER TABLE ${table} DROP CONSTRAINT wp02d_fixture_failure`);
    }
    await sale({ plan_id: own.paid });
    assertSaleEffects(await state(), 1, true);
  });

  it.each([false, true])('an eligible waiter can succeed after paid=%s sale rolls back after its final event', async paid => {
    const before = await state();
    const entered = barrier();
    const finish = barrier();
    const persist = outbox.saveEventEnvelope.bind(outbox);
    let paused = false;
    jest.spyOn(outbox, 'saveEventEnvelope').mockImplementation(async (...args) => {
      const event = await persist(...args);
      if (args[0] === 'MembershipStarted' && !paused) {
        paused = true;
        entered.release();
        await finish.reached;
        throw new Error('Controlled failure after final sale event');
      }
      return event;
    });
    const first = sale({ plan_id: paid ? own.paid : own.free });
    void first.catch(() => {});
    let next: Promise<Membership> | undefined;
    try {
      await Promise.race([entered.reached, first.then(() => { throw new Error('Missing final sale event'); })]);
      expect(await state()).toEqual(before);
      next = sale({ plan_id: paid ? own.paid : own.free });
      void next.catch(() => {});
      await awaitWaiters(1, 'FOR NO KEY UPDATE');
    } finally {
      finish.release();
      await Promise.allSettled([first, next]);
    }
    await expect(first).rejects.toThrow('Controlled failure after final sale event');
    await expect(next).resolves.toMatchObject({ status: 'active' });
    assertSaleEffects(await state(), 1, paid);
  });
});
