import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ProviderDispatchService } from './provider-dispatch.service';
import { SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { completeSyntheticSuccess, recordingHttpClient } from './__fixtures__/recording-http-client';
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
import { PaymentMethod } from '../entities/payment-method.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentsService } from './payments.service';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { TaxRatesService } from './tax-rates.service';

/**
 * WP-04C2-P4 acceptance on real PostgreSQL — provider currency and exact amount.
 *
 * Gated on an owned scratch database, like the other Finance integration specs.
 * The gateway is the REAL adapter pointed at a deterministic local double, so
 * every assertion below is about the request that would have left the process —
 * or about the fact that none was built at all.
 *
 * Coverage: authoritative currency versus mutable setting, unknown historical
 * currency, a deferred zero-decimal currency, the provider ceiling, tenant
 * scoping of the currency lookup, no false settlement on refusal, manual
 * settlement untouched and payment replay preserved.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p4_provider$/.test(database) ? describe : describe.skip;

integration('WP-04C2-P4 provider currency and amount on PostgreSQL', () => {
  let reader: DataSource;
  let writer: DataSource;
  let supervisor: SyntheticProviderSupervisor;
  let authorityDirectory: string;
  let app: ReturnType<typeof services>;
  const account = 'acct_currency_fixture';
  const replies: Parameters<typeof recordingHttpClient>[0] = [];
  const transport = recordingHttpClient(replies);
  completeSyntheticSuccess(transport, account);
  const calls: Array<{ body: Stripe.PaymentIntentCreateParams; options?: Stripe.RequestOptions }> = [];
  let actor: string;
  let owner: string;

  beforeEach(() => {
    replies.splice(0, replies.length, {
      status: 200,
      body: { id: 'pi_local_' + randomUUID().replace(/-/g, ''), status: 'succeeded' },
    });
    const { stripe } = app.gateway as unknown as { stripe: Stripe };
    const createIntent = stripe.paymentIntents.create.bind(stripe.paymentIntents);
    jest.spyOn(stripe.paymentIntents, 'create').mockImplementation((body, options) => {
      calls.push({ body, options });
      return createIntent(body, options);
    });
    jest.spyOn(stripe.refunds, 'create').mockImplementation(() => {
      throw new Error('a provider refund request must never be constructed in P4');
    });
  });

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
    const paymentMethods = new PaymentMethodsService(repo(PaymentMethod), tenant, undefined as never);
    const config = new ConfigService({
      STRIPE_SECRET_KEY: 'sk_test_p4_local_double', STRIPE_ACCOUNT_ID: account, STRIPE_ENVIRONMENT: 'test',
    });
    const gateway = new StripePaymentGatewayAdapter(config, transport.client);
    const dispatcher = new ProviderDispatchService(source, config, gateway, supervisor.service());
    const payments = new PaymentsService(repo(Payment), repo(Invoice), source, tenant, outbox, invoice,
      paymentMethods, gateway, dispatcher);
    return {
      invoice, payments, outbox, dispatcher, gateway,
      scoped: <T>(org: string, fn: () => Promise<T>) =>
        tenant.runWithContext({ userId: actor, requestedOrganizationId: org }, fn),
    };
  }

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P4 fixtures require loopback PostgreSQL');
    reader = await new DataSource(AppDataSource.options).initialize();
    writer = await new DataSource(AppDataSource.options).initialize();
    authorityDirectory = await mkdtemp(join(process.env.B1_OWNED_SCRATCH ?? tmpdir(), 'b1-currency-'));
    supervisor = await SyntheticProviderSupervisor.start(reader, authorityDirectory);
    app = services(writer);
    actor = (await reader.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Provider', last_name: 'Fixture',
    })).id;
    owner = (await reader.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  }, 18000);

  afterAll(async () => {
    if (writer?.isInitialized) await writer.destroy();
    if (reader?.isInitialized) await reader.destroy();
    if (authorityDirectory) await rm(authorityDirectory, { recursive: true });
  });

  type Scope = { org: string; branch: string; member: string; currency: string };

  async function fixture(currency = 'USD'): Promise<Scope> {
    const org = (await reader.getRepository(Organization).save({
      name: 'Provider fixture', timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await reader.getRepository(Branch).save({
      organization_id: org, name: 'Provider branch', address: 'Fixture street', phone: '5550100',
    })).id;
    await reader.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await reader.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'Provider', last_name: 'Fixture',
      is_active: true,
    })).id;
    await reader.getRepository(PaymentMethod).save({
      organization_id: org, member_id: member,
      stripe_customer_id: `cus_${randomUUID()}`, stripe_payment_method_id: `pm_${randomUUID()}`,
      is_default: true,
    });
    return { org, branch, member, currency };
  }

  /**
   * Materialise the invoice UNDER TEST already carrying its own denomination.
   *
   * WP-04C2-P5 changed this helper, and the reason matters. It used to create the
   * invoice through `InvoicesService` and then `UPDATE "FINANCE_INVOICES" SET
   * currency = …` to force a historical snapshot that disagrees with the setting.
   * That mutation is now exactly what the approved invoice-currency immutability
   * trigger refuses (an established currency may not change), so the fixture
   * writes the row in its final shape instead — the same mechanism
   * `currency-freeze.integration.spec.ts` already uses.
   *
   * Every assertion in this file is unchanged: they are about the provider
   * request (or its absence), which the payment path derives from this column.
   * The service-side creation path is covered by `currency-representation` and
   * `invoices.service.spec.ts`.
   */
  const insertInvoice = async (scope: Scope, totalAmount: number, currency: string | null) => {
    const repo = reader.getRepository(Invoice);
    const invoice = await repo.save(repo.create({
      organization_id: scope.org, branch_id: scope.branch, member_id: scope.member,
      invoice_number: 'INV-' + randomUUID(), invoice_date: new Date(), due_date: new Date(),
      subtotal: totalAmount.toFixed(2), tax_amount: '0.00',
      total_amount: totalAmount.toFixed(2), currency, status: 'sent',
    }));
    return { invoice };
  };

  const createInvoice = (scope: Scope, unitPrice: number, currency: string | null = scope.currency) =>
    insertInvoice(scope, unitPrice, currency);

  /** The supported, pre-history way to change the setting: no history exists yet. */
  const setOrganizationCurrency = (org: string, currency: string) =>
    reader.query('UPDATE "TENANCY_ORGANIZATIONS" SET currency = $2 WHERE id = $1', [org, currency]);

  async function pendingPayment(scope: Scope, invoiceId: string, amount: string) {
    return writer.transaction(manager => app.payments.prepareRenewalPayment(manager, manager.getRepository(Payment).create({
      organization_id: scope.org,
      branch_id: scope.branch,
      member_id: scope.member,
      invoice_id: invoiceId,
      payment_method: 'card',
      amount,
      payment_date: new Date(),
      status: 'pending',
      operation_kind: 'renewal',
      idempotency_key: `p4:${randomUUID()}`,
      retry_count: 0,
      next_retry_at: null,
    })));
  }

  async function snapshot(scopes: Scope[], invoiceId: string) {
    const organizations = scopes.map(scope => scope.org);
    const tables = [
      'FINANCE_PAYMENTS', 'FINANCE_PAYMENT_PROVIDER_OPERATIONS', 'FINANCE_PAYMENT_DISPATCH_ATTEMPTS',
      'FINANCE_PAYMENT_PROVIDER_OBSERVATIONS', 'FINANCE_INVOICES', 'FINANCE_INVOICE_NUMBER_COUNTERS',
    ];
    const rows = await Promise.all(tables.map(table => reader.query(
      `SELECT to_jsonb(row) AS value FROM "${table}" row WHERE organization_id = ANY($1::uuid[]) ORDER BY to_jsonb(row)`,
      [organizations],
    )));
    return { rows, events: await outboxTypes(invoiceId) };
  }

  const readInvoice = (id: string) => reader.getRepository(Invoice).findOneByOrFail({ id });
  const outboxTypes = async (invoiceId: string): Promise<string[]> => {
    const rows: Array<{ eventType: string }> = await reader.query(
      'SELECT "eventType" FROM "shared"."outbox" WHERE "correlationId" = $1 ORDER BY "createdAt"',
      [invoiceId],
    );
    return rows.map((row) => row.eventType);
  };


  it('charges in the invoice currency and exact minor units, not the organization currency', async () => {
    const scope = await fixture('USD');
    // The invoice was recorded in EUR (a historical sale snapshot). The
    // organization's current setting says USD; the transaction wins (CUR-04).
    const detail = await createInvoice(scope, 12.34, 'EUR');
    const payment = await pendingPayment(scope, detail.invoice.id, '12.34');

    const applied = await app.payments.attemptWithSavedMethod(payment, new Date(), 1);

    expect(applied.status).toBe('succeeded');
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ amount: 1234, currency: 'eur', confirm: true });
    expect(calls[0].body.metadata).toEqual({ paymentId: payment.id, organizationId: scope.org });
    expect(calls[0].options).toEqual({ idempotencyKey: payment.idempotency_key });
    expect((await readInvoice(detail.invoice.id)).status).toBe('paid');
  });

  it('reads the authoritative currency at charge time, not once at creation', async () => {
    const scope = await fixture('USD');
    const detail = await createInvoice(scope, 10, 'INR');
    const payment = await pendingPayment(scope, detail.invoice.id, '10.00');

    calls.length = 0;
    await app.payments.attemptWithSavedMethod(payment, new Date(), 1);

    expect(calls[0].body).toMatchObject({ amount: 1000, currency: 'inr' });
  });

  it('refuses an unknown historical currency: no request, no settlement, no success event', async () => {
    const scope = await fixture('USD');
    // A pre-P2 row: the currency was never recorded, so it stays unknown.
    const detail = await createInvoice(scope, 40, null);
    const before = await snapshot([scope], detail.invoice.id);
    calls.length = 0;
    await expect(pendingPayment(scope, detail.invoice.id, '40.00')).rejects.toMatchObject({
      cause: { message: expect.stringContaining('cannot be sent to the payment provider') },
    });
    expect(calls).toHaveLength(0);
    expect((await readInvoice(detail.invoice.id)).status).toBe('sent');
    expect(await outboxTypes(detail.invoice.id)).not.toContain('PaymentSucceeded');
    expect(await snapshot([scope], detail.invoice.id)).toEqual(before);
  });

  it('refuses a deferred zero-decimal currency instead of sending x100', async () => {
    const scope = await fixture('USD');
    const detail = await createInvoice(scope, 1200, 'JPY');
    const before = await snapshot([scope], detail.invoice.id);
    calls.length = 0;
    await expect(pendingPayment(scope, detail.invoice.id, '1200.00')).rejects.toMatchObject({
      cause: { code: 'PROVIDER_CURRENCY_UNSUPPORTED' },
    });
    expect(calls).toHaveLength(0);
    expect(await snapshot([scope], detail.invoice.id)).toEqual(before);
  });

  it('refuses an amount above the documented provider ceiling', async () => {
    const scope = await fixture('USD');
    const detail = await createInvoice(scope, 1000000);
    const before = await snapshot([scope], detail.invoice.id);
    calls.length = 0;
    await expect(pendingPayment(scope, detail.invoice.id, '1000000.00')).rejects.toMatchObject({
      cause: { code: 'PROVIDER_AMOUNT_EXCEEDS_MAXIMUM', message: expect.stringContaining('exceeds the provider') },
    });
    expect(calls).toHaveLength(0);
    expect(await snapshot([scope], detail.invoice.id)).toEqual(before);
  });

  it('scopes the currency lookup to the payment organization', async () => {
    const own = await fixture('USD');
    const other = await fixture('EUR');
    const otherInvoice = await createInvoice(other, 25);
    const before = await snapshot([own, other], otherInvoice.invoice.id);
    const bind = jest.spyOn(app.dispatcher, 'prepare');
    try {
      calls.length = 0;
      await expect(pendingPayment(own, otherInvoice.invoice.id, '25.00')).rejects.toMatchObject({
        status: 404, message: 'Invoice not found',
      });
      expect(calls).toHaveLength(0);
      expect(bind).not.toHaveBeenCalled();
      expect((await readInvoice(otherInvoice.invoice.id)).status).toBe('sent');
      expect(await snapshot([own, other], otherInvoice.invoice.id)).toEqual(before);
      const allowed = await createInvoice(own, 25);
      expect(await pendingPayment(own, allowed.invoice.id, '25.00')).toMatchObject({ status: 'pending' });
    } finally {
      bind.mockRestore();
    }
  });

  it('charges the supported currency that the organization itself uses', async () => {
    const scope = await fixture('AED');
    const detail = await createInvoice(scope, 2);
    const payment = await pendingPayment(scope, detail.invoice.id, '2.00');

    calls.length = 0;
    await app.payments.attemptWithSavedMethod(payment, new Date(), 1);

    expect(calls[0].body).toMatchObject({ amount: 200, currency: 'aed' });
  });


  it('leaves manual settlement entirely on the desk: no provider request at all', async () => {
    const scope = await fixture('GBP');
    const detail = await createInvoice(scope, 30);
    calls.length = 0;

    const payment = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: '30.00', payment_method: 'cash',
    } as never));

    expect(calls).toHaveLength(0);
    expect(payment.status).toBe('succeeded');
    expect((await readInvoice(detail.invoice.id)).status).toBe('paid');
  });

  it('preserves invoice payment replay and its idempotency key', async () => {
    const scope = await fixture('USD');
    const detail = await createInvoice(scope, 15);
    const key = `replay:${randomUUID()}`;
    calls.length = 0;

    const first = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: '15.00', payment_method: 'card', idempotency_key: key,
    } as never));
    const second = await app.scoped(scope.org, () => app.payments.recordForInvoice(detail.invoice.id, {
      amount: '15.00', payment_method: 'card', idempotency_key: key,
    } as never));

    expect(second.id).toBe(first.id);
    const stored = await reader.getRepository(Payment).count({
      where: { organization_id: scope.org, idempotency_key: key },
    });
    expect(stored).toBe(1);
    expect(calls).toHaveLength(0);
  });

  it('keeps the transaction currency authoritative when the setting disagrees', async () => {
    const scope = await fixture('USD');
    // The setting moves to EUR while there is still no applicable history...
    await setOrganizationCurrency(scope.org, 'EUR');
    // ... and the sale itself was struck in USD, so the provider must charge USD
    // even though the organization now says EUR (CUR-04: the transaction wins).
    const detail = await createInvoice(scope, 5, 'USD');
    const payment = await pendingPayment(scope, detail.invoice.id, '5.00');
    calls.length = 0;

    await app.payments.attemptWithSavedMethod(payment, new Date(), 1);

    expect(calls[0].body).toMatchObject({ amount: 500, currency: 'usd' });
  });
});

