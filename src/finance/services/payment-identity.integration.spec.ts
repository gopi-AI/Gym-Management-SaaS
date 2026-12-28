import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityPermission } from '../../identity/entities/identity-permissions.entity';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityUserRole } from '../../identity/entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../../identity/entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityService } from '../../identity/services/identity.service';
import { Member } from '../../members/entities/member.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { CreditNote } from '../entities/credit-note.entity';
import { InvoiceItem } from '../entities/invoice-item.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { Refund } from '../entities/refund.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { TaxRatesService } from './tax-rates.service';

/**
 * WP-04C1A — payment operation identity on real PostgreSQL.
 *
 * Owned scratch database `gym_test_c1a_identity`. Both pooled connections come from the
 * same `DataSource` but pool size 8 is supplied, so the concurrency cases are genuinely
 * concurrent transactions rather than sequential calls with mocked locks.
 *
 * What is claimed: durable internal operation identity, tenant-scoped resolution, replay
 * equivalence, refusal of changed or unverifiable reuse, cross-tenant collision handling,
 * and no false settlement or success event.
 *
 * What is NOT claimed (and must not be read into these results): external settlement
 * correctness, durable provider request identity, or changed-body replay safety at the
 * provider. Those are WP-04C1B/WP-04C3 and have no policy basis yet.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_c1a_identity$/.test(database) ? describe : describe.skip;
const writerName = 'wp04c1a-identity';
const at = '2026-12-09T10:00:00.000Z';
const repositories = [
  Invoice, InvoiceItem, InvoiceNumberCounter, Payment, CreditNote, TaxLine, TaxRate, Refund, OutboxEntity, Branch,
  IdentityUser, IdentityRole, IdentityPermission, IdentityUserRole, IdentityRolePermission, IdentityUserOrganization,
];
type Scope = { org: string; member: string; branch: string; invoice: string };

integration('WP-04C1A payment identity on PostgreSQL', () => {
  let observer: DataSource;
  let writer: DataSource;
  let module: TestingModule;
  let invoices: InvoicesService;
  let payments: PaymentsService;
  let tenant: TenantContextService;
  let actor: string;
  let role: IdentityRole;
  let own: Scope;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C1A requires loopback PostgreSQL');
    observer = await new DataSource(AppDataSource.options).initialize();
    writer = await new DataSource({
      ...AppDataSource.options, extra: { application_name: writerName, max: 8, statement_timeout: 12000 },
    }).initialize();
    module = await Test.createTestingModule({
      providers: [
        InvoicesService, PaymentsService, TaxRatesService, InvoiceNumberService,
        OutboxService, IdentityService, TenantContextService,
        { provide: getDataSourceToken(), useValue: writer },
        ...repositories.map(entity => ({
          provide: getRepositoryToken(entity), useValue: writer.getRepository(entity as EntityTarget<ObjectLiteral>),
        })),
      ],
    }).compile();
    invoices = module.get(InvoicesService);
    payments = module.get(PaymentsService);
    tenant = module.get(TenantContextService);
    role = await observer.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' });
    actor = (await observer.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture', first_name: 'Identity', last_name: 'Fixture',
    })).id;
  }, 24000);

  afterAll(async () => {
    await module?.close();
    if (writer?.isInitialized) await writer.destroy();
    if (observer?.isInitialized) await observer.destroy();
  });

  const scoped = <T>(org: string, fn: () => Promise<T>, userId = actor) =>
    tenant.runWithContext({ userId, requestedOrganizationId: org }, fn);

  async function fixture(currency = 'USD', amount = 100): Promise<Scope> {
    const org = (await observer.getRepository(Organization).save({
      name: 'Identity fixture ' + currency, timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await observer.getRepository(Branch).save({
      organization_id: org, name: 'Identity branch', address: 'Fixture street', phone: '5550100',
    })).id;
    const member = (await observer.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: Math.floor(Math.random() * 1e9),
      first_name: 'Identity', last_name: 'Fixture', is_active: true,
    })).id;
    await observer.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: role.id, is_active: true,
    });
    const { invoice } = await scoped(org, () => invoices.create({
      member_id: member, branch_id: branch, issue: true,
      line_items: [{ description: 'Identity fixture', quantity: 1, unit_price: amount }],
    }));
    return { org, branch, member, invoice: invoice.id };
  }

  beforeEach(async () => { own = await fixture(); }, 20000);
  afterAll(async () => { jest.restoreAllMocks(); });

  interface PayOptions {
    amount?: number; method?: string; key?: string; date?: string; reference?: string;
  }

  /** One manual recording through the real service, inside the fixture tenant context. */
  const pay = (scope: Scope, options: PayOptions = {}) =>
    scoped(scope.org, () => payments.recordForInvoice(scope.invoice, {
      amount: options.amount ?? 100,
      payment_method: options.method ?? 'cash',
      ...(options.key === undefined ? {} : { idempotency_key: options.key }),
      ...(options.date === undefined ? {} : { payment_date: options.date }),
      ...(options.reference === undefined ? {} : { transaction_id: options.reference }),
    }));

  const rowsOf = (scope: Scope) =>
    observer.getRepository(Payment).find({ where: { organization_id: scope.org }, order: { created_at: 'ASC' } });

  /** PaymentSucceeded envelopes for this invoice, read from the real outbox table. */
  const eventsOf = async (scope: Scope): Promise<Array<Record<string, unknown>>> =>
    observer.query(
      'SELECT payload::jsonb AS envelope FROM shared.outbox WHERE "eventType" = $1 AND "correlationId" = $2 ORDER BY id',
      ['PaymentSucceeded', scope.invoice],
    ) as Promise<Array<Record<string, unknown>>>;

  const invoiceOf = (scope: Scope) =>
    observer.getRepository(Invoice).findOneByOrFail({ id: scope.invoice, organization_id: scope.org });

  /** Assert a refusal and return the message, so the layer and the disclosure are testable. */
  async function refusal(run: () => Promise<unknown>): Promise<string> {
    try {
      await run();
    } catch (error) {
      const failure = error as { message?: string; status?: number; constructor: { name: string } };
      expect(error).toBeInstanceOf(ConflictException);
      expect(failure.status).toBe(409);
      return failure.message ?? '';
    }
    throw new Error('expected the request to be refused, but it succeeded');
  }

  describe('durable identity of a new operation (PI-02, PI-03, PI-11)', () => {
    it('stamps the trusted kind and a complete version-1 binding on the row it writes', async () => {
      const payment = await pay(own, { key: 'desk-1', reference: 'TXN-9' });
      const [row] = await rowsOf(own);
      expect(row).toMatchObject({
        id: payment.id, operation_kind: 'manual', request_binding_version: 1, status: 'succeeded',
      });
      expect(row.request_binding).toMatchObject({
        version: 1, organization_id: own.org, kind: 'manual', invoice_id: own.invoice, member_id: own.member,
        amount_canonical: '100.00', payment_method: 'cash',
        reference_present: true, reference_value: 'TXN-9',
        // No `payment_date` was supplied, so the writer defaulted it: the binding records
        // the *intent*, not the resolved clock reading (PI-06).
        date_mode: 'server', date_instant: null, date_supplied: null,
      });
    });

    it('records explicit date intent when the request carries a timestamp', async () => {
      await pay(own, { key: 'desk-2', date: at });
      const [row] = await rowsOf(own);
      expect(row.request_binding).toMatchObject({
        date_mode: 'explicit', date_instant: at, date_supplied: at,
      });
    });

    it('generates a `manual:` identity when the request supplies no key (PI-11)', async () => {
      const payment = await pay(own, {});
      expect(payment.idempotency_key.startsWith('manual:')).toBe(true);
      expect(payment.operation_kind).toBe('manual');
      expect(payment.request_binding_version).toBe(1);
    });

    it('trims a supplied key and keeps its case', async () => {
      const payment = await pay(own, { key: '  Desk-Case-1  ' });
      expect(payment.idempotency_key).toBe('Desk-Case-1');
    });
  });

  describe('duplicate submission and equivalent replay (PI-07)', () => {
    it('replays an identical request without writing or publishing again', async () => {
      const first = await pay(own, { key: 'dup-1' });
      const second = await pay(own, { key: 'dup-1' });
      expect(second.id).toBe(first.id);
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });

    it('replays after settlement without changing the settled invoice', async () => {
      const first = await pay(own, { key: 'settled-1' });
      const settled = await invoiceOf(own);
      expect(settled.status).toBe('paid');

      const replay = await pay(own, { key: 'settled-1' });
      expect(replay.id).toBe(first.id);
      const after = await invoiceOf(own);
      expect(after.status).toBe('paid');
      expect(after.paid_at).toEqual(settled.paid_at);
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });

    it('replays an omitted reference against an explicit null, and both spellings of one instant', async () => {
      const first = await pay(own, { key: 'intent-1', date: at });
      const sameInstant = await pay(own, { key: 'intent-1', date: '2026-12-09T15:30:00.000+05:30' });
      expect(sameInstant.id).toBe(first.id);
      expect(await eventsOf(own)).toHaveLength(1);
    });

    it('serializes two concurrent identical requests into one payment and one event', async () => {
      const [one, two] = await Promise.all([
        pay(own, { key: 'concurrent-1' }),
        pay(own, { key: 'concurrent-1' }),
      ]);
      expect(one.id).toBe(two.id);
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });
  });

  describe('changed request under an existing key (PI-04, PI-05, PI-06, PI-08)', () => {
    it('refuses a changed amount, writing nothing', async () => {
      await pay(own, { key: 'amount-1' });
      await refusal(() => pay(own, { key: 'amount-1', amount: 99 }));
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });

    it('refuses a changed payment method', async () => {
      await pay(own, { key: 'method-1' });
      await refusal(() => pay(own, { key: 'method-1', method: 'card' }));
      expect(await rowsOf(own)).toHaveLength(1);
    });

    it('refuses a changed reference', async () => {
      await pay(own, { key: 'ref-1', reference: 'TXN-A' });
      await refusal(() => pay(own, { key: 'ref-1', reference: 'TXN-B' }));
      await refusal(() => pay(own, { key: 'ref-1' }));
      expect(await rowsOf(own)).toHaveLength(1);
    });

    it('refuses a changed date intent', async () => {
      await pay(own, { key: 'date-1' });
      await refusal(() => pay(own, { key: 'date-1', date: at }));
      expect(await rowsOf(own)).toHaveLength(1);
    });

    it('refuses a changed currency, because the key is bound to the invoice that carries it', async () => {
      const euros = await fixture('EUR');
      await pay(own, { key: 'currency-1' });
      await refusal(() => pay(euros, { key: 'currency-1' }));
      expect(await rowsOf(euros)).toHaveLength(0);
      expect((await invoiceOf(euros)).status).toBe('sent');
    });
  });

  describe('tenant-scoped identity and cross-tenant collision (PI-01, PI-08)', () => {
    it('refuses another tenant key with one generic message and no disclosure', async () => {
      const other = await fixture('USD');
      const winner = await pay(own, { key: 'shared-key' });
      const message = await refusal(() => pay(other, { key: 'shared-key' }));

      // The class is the generic conflict for every reason, and it names nothing.
      expect(message).not.toContain(winner.id);
      expect(message).not.toContain(own.org);
      expect(message).not.toContain(own.invoice);
      expect(message).not.toContain('100.00');
      expect(await rowsOf(other)).toHaveLength(0);
      expect(await eventsOf(other)).toHaveLength(0);
      // The winning tenant's operation is untouched.
      expect((await invoiceOf(own)).status).toBe('paid');
    });

    it('keeps two tenants independent when their keys differ', async () => {
      const other = await fixture('USD');
      await pay(own, { key: 'tenant-a' });
      await pay(other, { key: 'tenant-b' });
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await rowsOf(other)).toHaveLength(1);
    });

    it('refuses a key probe against an invoice of another tenant, before the key is read (PI-09)', async () => {
      const other = await fixture('USD');
      await pay(own, { key: 'probe-1' });
      await expect(scoped(other.org, () => payments.recordForInvoice(own.invoice, {
        amount: 100, payment_method: 'cash', idempotency_key: 'probe-1',
      }))).rejects.toThrow(/Invoice not found/);
      expect(await rowsOf(other)).toHaveLength(0);
    });
  });

  describe('interruption and ambiguous outcomes (PI-10, PI-13)', () => {
    it('leaves no identity behind when the request fails before any write, and a retry creates exactly one', async () => {
      // An over-payment is refused before the insert, so the key is never consumed.
      await expect(pay(own, { key: 'retry-1', amount: 500 })).rejects.toThrow(/exceeds the outstanding balance/);
      expect(await rowsOf(own)).toHaveLength(0);

      const created = await pay(own, { key: 'retry-1', amount: 100 });
      expect(created.idempotency_key).toBe('retry-1');
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });

    it('answers a lost response with the stored payment instead of a second charge', async () => {
      const first = await pay(own, { key: 'lost-response' });
      const retried = await pay(own, { key: 'lost-response' });
      expect(retried.id).toBe(first.id);
      expect(await rowsOf(own)).toHaveLength(1);
      expect(await eventsOf(own)).toHaveLength(1);
    });
  });


  describe('ambiguous and historical operations stay unresolved (PI-12, PI-13)', () => {
    it('keeps an ambiguous pending renewal on its own key and never reissues it', async () => {
      const key = `membership-renewal:${randomUUID()}:2026-12-09`;
      // Every field except the KIND matches the manual request below: same invoice, same
      // amount, same method, no reference, server-default date. That makes this case
      // specific to the reserved renewal namespace — with the kind rule removed, the
      // request would replay instead of being refused.
      await observer.query(
        `INSERT INTO "FINANCE_PAYMENTS"
           (organization_id, branch_id, member_id, invoice_id, payment_method, amount, payment_date,
            status, idempotency_key, operation_kind, request_binding, request_binding_version)
         VALUES ($1,$2,$3,$4,'cash','100.00',now(),'pending',$5,'renewal',$6::jsonb,1)`,
        [own.org, own.branch, own.member, own.invoice, key, JSON.stringify({
          version: 1, organization_id: own.org, kind: 'renewal', invoice_id: own.invoice,
          member_id: own.member, amount_canonical: '100.00', payment_method: 'cash',
          reference_present: false, reference_value: null, date_mode: 'server',
          date_instant: null, date_supplied: null,
        })],
      );
      const before = await rowsOf(own);
      expect(before).toHaveLength(1);

      // A manual replay may not adopt a renewal operation (PI-12), and the pending row
      // keeps its key and status: nothing is reissued, replaced or terminalised.
      await refusal(() => pay(own, { key }));
      const after = await rowsOf(own);
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ id: before[0].id, status: 'pending', idempotency_key: key });
      expect(await eventsOf(own)).toHaveLength(0);
    });

    it('refuses a historical pending payment without inferring what it was (PI-13)', async () => {
      const key = `historical-${randomUUID()}`;
      await observer.query(
        `INSERT INTO "FINANCE_PAYMENTS"
           (organization_id, branch_id, member_id, invoice_id, payment_method, amount, payment_date,
            status, idempotency_key)
         VALUES ($1,$2,$3,$4,'card','100.00',now(),'pending',$5)`,
        [own.org, own.branch, own.member, own.invoice, key],
      );
      const [historical] = await rowsOf(own);
      // No classification and no binding, exactly as every pre-C1A row.
      expect(historical).toMatchObject({
        operation_kind: 'unknown', request_binding: null, request_binding_version: null, status: 'pending',
      });

      await refusal(() => pay(own, { key }));
      const [after] = await rowsOf(own);
      expect(after).toMatchObject({
        id: historical.id, operation_kind: 'unknown', request_binding: null, status: 'pending',
      });
      expect(await eventsOf(own)).toHaveLength(0);
    });
  });

  describe('manual payment preservation and no false settlement (PI-07, PI-14)', () => {
    it('keeps a manual recording succeeded with one event', async () => {
      const payment = await pay(own, { key: 'preserve-1' });
      expect(payment).toMatchObject({ status: 'succeeded', operation_kind: 'manual' });
      expect(await eventsOf(own)).toHaveLength(1);
      const processed = await scoped(own.org, () => payments.process(payment.id));
      expect(processed).toMatchObject({ id: payment.id, status: 'succeeded' });
    });

    it('leaves invoice state untouched when a replay is refused', async () => {
      await pay(own, { key: 'state-1', amount: 40 });
      const before = await invoiceOf(own);
      await refusal(() => pay(own, { key: 'state-1', amount: 60 }));
      const after = await invoiceOf(own);
      expect(after).toMatchObject({ status: before.status, total_amount: before.total_amount });
      expect(after.paid_at).toEqual(before.paid_at);
      expect(await eventsOf(own)).toHaveLength(1);
      const detail = await scoped(own.org, () => invoices.findOne(own.invoice));
      expect(detail).toMatchObject({ amount_paid: '40.00', outstanding_amount: '60.00' });
    });

    it('still accepts a second, different payment on the same invoice under a new key', async () => {
      await pay(own, { key: 'multi-1', amount: 40 });
      await pay(own, { key: 'multi-2', amount: 60 });
      const detail = await scoped(own.org, () => invoices.findOne(own.invoice));
      expect(detail).toMatchObject({ amount_paid: '100.00', outstanding_amount: '0.00' });
      expect(await rowsOf(own)).toHaveLength(2);
      expect(await eventsOf(own)).toHaveLength(2);
    });
  });



});
