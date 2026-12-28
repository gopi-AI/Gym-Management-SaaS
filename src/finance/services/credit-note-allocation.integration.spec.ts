import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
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
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { Payment } from '../entities/payment.entity';
import { Refund } from '../entities/refund.entity';
import { TaxLine } from '../entities/tax-line.entity';
import { TaxRate } from '../entities/tax-rate.entity';
import { MoneyIntegrityError } from '../money';
import { SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { recordingHttpClient } from './__fixtures__/recording-http-client';
import { CreditNotesService } from './credit-notes.service';
import { InvoiceNumberService } from './invoice-number.service';
import { InvoicesService } from './invoices.service';
import { LedgerService } from './ledger.service';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentsService } from './payments.service';
import { ProviderDispatchService } from './provider-dispatch.service';
import { RefundsService } from './refunds.service';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { TaxRatesService } from './tax-rates.service';

const integration = process.env.RUN_DB_INTEGRATION === '1' && process.env.DB_DATABASE === 'gym_test_wp04f1'
  ? describe : describe.skip;
const writerNames = ['wp04f1-writer-a', 'wp04f1-writer-b'];
const source = (name: string) => new DataSource({ ...AppDataSource.options,
  extra: { application_name: name, statement_timeout: 12_000 } });
const parts = (credit: CreditNote) => [credit.net_amount, credit.tax_amount, credit.gross_amount];

integration('WP-04F1 cumulative credit allocation on owned PostgreSQL', () => {
  let observer: DataSource;
  let writerA: DataSource;
  let writerB: DataSource;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1' || !process.env.DB_PORT || !process.env.DB_PASSWORD || !process.env.WP04F1_SCRATCH) {
      throw new Error('WP-04F1 requires its owned loopback PostgreSQL and scratch path');
    }
    observer = await source('wp04f1-observer').initialize();
    writerA = await source(writerNames[0]).initialize();
    writerB = await source(writerNames[1]).initialize();
    const [{ count }] = await observer.query('SELECT count(*)::int FROM typeorm_migrations');
    expect(count).toBe(66);
  }, 30_000);

  afterAll(async () => {
    for (const connection of [observer, writerA, writerB]) if (connection?.isInitialized) await connection.destroy();
  });

  async function fixture(net = '0.50', tax = '0.50', gross = '1.00') {
    const org = await observer.getRepository(Organization).save({
      name: 'Synthetic WP-04F1', timezone: 'UTC', locale: 'en-US', currency: 'USD',
    });
    const branch = await observer.getRepository(Branch).save({ organization_id: org.id,
      name: 'Synthetic branch', phone: '5550100', address: 'Synthetic street' });
    const member = await observer.getRepository(Member).save({ organization_id: org.id, branch_id: branch.id,
      first_name: 'Synthetic', last_name: 'Member', local_id: 1, global_uuid: randomUUID() });
    const scope = { organization_id: org.id, member_id: member.id, branch_id: branch.id };
    const invoice = await observer.getRepository(Invoice).save({ ...scope, invoice_number: 'WP04F1-1',
      invoice_date: new Date(), due_date: new Date(), status: 'sent', currency: 'USD',
      subtotal: net, tax_amount: tax, total_amount: gross });
    const filter = { organization_id: org.id, invoice_id: invoice.id };
    const addHistorical = (net_amount: string, tax_amount: string, gross_amount: string, status = 'issued') =>
      observer.getRepository(CreditNote).save({ ...filter, net_amount, tax_amount, gross_amount,
        issued_date: new Date('2020-01-01T00:00:00Z'), status, reason: 'Synthetic legacy credit' });
    const state = async () => ({
      invoice: await observer.getRepository(Invoice).findOneByOrFail({ id: invoice.id, organization_id: org.id }),
      notes: await observer.getRepository(CreditNote).find({ where: filter, order: { id: 'ASC' } }),
      payments: await observer.getRepository(Payment).findBy(filter),
      events: await observer.getRepository(OutboxEntity).find({ where: { correlationId: invoice.id }, order: { id: 'ASC' } }),
    });
    const totals = async () => (await observer.query(`SELECT COALESCE(SUM(net_amount),0)::text AS net,
        COALESCE(SUM(tax_amount),0)::text AS tax, COALESCE(SUM(gross_amount),0)::text AS gross
        FROM "FINANCE_CREDIT_NOTES" WHERE organization_id = $1 AND invoice_id = $2 AND status = 'issued'`, [org.id, invoice.id]))[0];
    const makePayment = () => observer.getRepository(Payment).save({ ...scope, invoice_id: invoice.id,
      operation_kind: 'manual', payment_method: 'cash', amount: '0.50', status: 'succeeded',
      payment_date: new Date(), idempotency_key: randomUUID() });
    const refundRows = () => observer.getRepository(Refund).findBy({ organization_id: org.id });
    return { org, scope, invoice, addHistorical, state, totals, makePayment, refundRows,
      first: services(writerA, org.id), second: services(writerB, org.id) };
  }

  function services(writer: DataSource, organizationId: string) {
    const repo = writer.getRepository.bind(writer) as DataSource['getRepository'];
    const tenant = { getCurrentOrganizationId: async () => organizationId } as TenantContextService;
    const outbox = new OutboxService(repo(OutboxEntity));
    const invoices = new InvoicesService(repo(Invoice), repo(InvoiceItem), repo(Payment), repo(TaxLine), repo(CreditNote),
      writer, tenant, outbox, new InvoiceNumberService(repo(InvoiceNumberCounter), writer), new TaxRatesService(repo(TaxRate), tenant));
    const credits = new CreditNotesService(repo(CreditNote), writer, tenant, outbox, invoices);
    const refunds = new RefundsService(repo(Refund), writer, tenant, outbox);
    const ledger = new LedgerService(observer, undefined as never, tenant);
    const issue = (invoiceId: string, amount: number) => credits.create(invoiceId, { amount, reason: 'Synthetic adjustment' });
    return { credits, refunds, invoices, ledger, issue, repo, tenant, outbox };
  }

  async function waitForWriters() {
    for (let attempt = 0; attempt < 150; attempt++) {
      const [{ count }] = await observer.query(`SELECT count(*)::int FROM pg_stat_activity
        WHERE application_name = ANY($1::text[]) AND cardinality(pg_blocking_pids(pid)) > 0`, [writerNames]);
      if (count === 2) return;
      await delay(20);
    }
    throw new Error('Both writers must wait on the real invoice lock');
  }

  it('absorbs the R-07 negative delta without rewriting historical notes and consumes the exact residual', async () => {
    const f = await fixture();
    for (let i = 0; i < 4; i++) await f.addHistorical('0.00', '0.01', '0.01');
    const before = await f.state();
    const fifth = await f.first.issue(f.invoice.id, 0.01);
    expect(parts(fifth)).toEqual(['0.01', '0.00', '0.01']);
    expect(await f.totals()).toEqual({ net: '0.01', tax: '0.04', gross: '0.05' });
    const final = await f.second.issue(f.invoice.id, 0.95);
    expect(parts(final)).toEqual(['0.49', '0.46', '0.95']);
    const after = await f.state();
    expect(await f.totals()).toEqual({ net: '0.50', tax: '0.50', gross: '1.00' });
    expect(after.notes.filter(note => before.notes.some(row => row.id === note.id))).toEqual(before.notes);
    expect(after.invoice).toEqual(before.invoice);
    expect(after.payments).toEqual(before.payments);
    expect(after.events.map(row => JSON.parse(row.payload))).toEqual(expect.arrayContaining([fifth, final].map(note =>
      expect.objectContaining({ eventType: 'CreditNoteIssued', eventVersion: 'v1', organizationId: f.org.id,
        payload: expect.objectContaining({ creditNoteId: note.id, invoiceId: f.invoice.id, netAmount: note.net_amount,
          taxAmount: note.tax_amount, grossAmount: note.gross_amount }) }))));
    expect(after.events).toHaveLength(2);
    await expect(f.first.issue(f.invoice.id, 0.01)).rejects.toThrow('fully credited');
    expect(await f.state()).toEqual(after);
  });

  it('rounds cumulative half-cent ties while keeping each fractional note exact', async () => {
    const f = await fixture('0.03', '0.03', '0.06');
    const expectedTaxes = ['0.01', '0.00', '0.01', '0.00', '0.01', '0.00'];
    for (const [index, tax] of expectedTaxes.entries()) {
      const note = await f.first.issue(f.invoice.id, 0.01);
      expect(parts(note)).toEqual([tax === '0.01' ? '0.00' : '0.01', tax, '0.01']);
      const gross = ((index + 1) / 100).toFixed(2);
      const net = (Math.floor((index + 1) / 2) / 100).toFixed(2);
      const accumulatedTax = (Math.ceil((index + 1) / 2) / 100).toFixed(2);
      expect(await f.totals()).toEqual({ gross, net, tax: accumulatedTax });
    }
  });

  it('uses the remaining component when the other is exhausted and ignores voided notes', async () => {
    const f = await fixture('0.05', '0.05', '0.10');
    await f.addHistorical('0.05', '0.00', '0.05');
    await f.addHistorical('0.00', '0.05', '0.05', 'voided');
    expect(parts(await f.first.issue(f.invoice.id, 0.01))).toEqual(['0.00', '0.01', '0.01']);
    expect(parts(await f.first.issue(f.invoice.id, 0.04))).toEqual(['0.00', '0.04', '0.04']);
    expect(await f.totals()).toEqual({ net: '0.05', tax: '0.05', gross: '0.10' });
    const full = await fixture('100.00', '18.00', '118.00');
    expect(parts(await full.first.issue(full.invoice.id, 118))).toEqual(['100.00', '18.00', '118.00']);
  });

  it.each([0.01, 0.03])('serializes competing issuance of %s against the same balances', async amount => {
    const f = await fixture('0.02', '0.02', '0.04');
    const lock = observer.createQueryRunner();
    await lock.connect();
    let runs: Promise<PromiseSettledResult<CreditNote>[]> | undefined;
    try {
      await lock.startTransaction();
      await lock.manager.getRepository(Invoice).findOneOrFail({ where: { id: f.invoice.id, organization_id: f.org.id },
        lock: { mode: 'pessimistic_write' } });
      runs = Promise.allSettled([f.first.issue(f.invoice.id, amount), f.second.issue(f.invoice.id, amount)]);
      await waitForWriters();
      expect((await f.state()).notes).toEqual([]);
    } finally {
      if (lock.isTransactionActive) await lock.rollbackTransaction();
      await lock.release();
      await runs;
    }
    const results = await runs;
    const committed = await f.state();
    if (amount === 0.01) {
      expect(results?.map(result => result.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(committed.notes.map(note => parts(note).join('/')).sort()).toEqual(['0.00/0.01/0.01', '0.01/0.00/0.01']);
    } else {
      expect(results).toEqual(expect.arrayContaining([
        { status: 'fulfilled', value: expect.objectContaining({ gross_amount: '0.03' }) },
        { status: 'rejected', reason: expect.objectContaining({ message: expect.stringContaining('un-credited balance 0.01') }) },
      ]));
      expect(await f.totals()).toEqual({ net: '0.01', tax: '0.02', gross: '0.03' });
    }
    expect(committed.events).toHaveLength(committed.notes.length);
  });

  it('rolls back both the note and an inserted outbox event, preserving the prior residual', async () => {
    const f = await fixture();
    await f.first.issue(f.invoice.id, 0.01);
    const before = await f.state();
    const save = f.first.outbox.saveEventEnvelope.bind(f.first.outbox);
    const fault = jest.spyOn(f.first.outbox, 'saveEventEnvelope').mockImplementationOnce(async (...args) => {
      const row = await save(...args);
      expect(args[6]?.queryRunner?.isTransactionActive).toBe(true);
      await args[6]!.query('SELECT 1 / 0');
      return row;
    });
    try {
      await expect(f.first.issue(f.invoice.id, 0.01)).rejects.toMatchObject({ driverError: { code: '22012' } });
      expect(await f.state()).toEqual(before);
    } finally {
      fault.mockRestore();
    }
    expect(parts(await f.second.issue(f.invoice.id, 0.01))).toEqual(['0.01', '0.00', '0.01']);
  });

  it.each([['0.51', '0.00'], ['0.00', '0.51'], ['0.51', '0.51']])(
    'refuses historical over-credit and escalates with identifiers only (%s net, %s tax)', async (net, tax) => {
      const f = await fixture();
      const gross = net === '0.51' && tax === '0.51' ? '1.02' : '0.51';
      await f.addHistorical(net, tax, gross);
      const before = await f.state();
      const escalation = jest.spyOn(f.first.credits['logger'], 'error').mockImplementation(() => undefined);
      try {
        await expect(f.first.issue(f.invoice.id, 0.01)).rejects.toThrow(MoneyIntegrityError);
        expect(escalation).toHaveBeenCalledTimes(1);
        expect(escalation).toHaveBeenCalledWith({ code: 'credit_note_reconciliation_required',
          invoiceId: f.invoice.id, organizationId: f.org.id });
        expect(await f.state()).toEqual(before);
      } finally {
        escalation.mockRestore();
      }
    },
  );

  it('isolates tenants and retains the committed unresolved-payment fence', async () => {
    const f = await fixture();
    const other = await fixture();
    const before = await other.state();
    await expect(f.first.issue(other.invoice.id, 0.01)).rejects.toThrow('Invoice not found');
    expect(await other.state()).toEqual(before);
    const config = new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_wp04f1', STRIPE_ENVIRONMENT: 'test', STRIPE_SECRET_KEY: 'sk_test_synthetic' });
    const transport = recordingHttpClient([Object.assign(new Error('Synthetic timeout'), { code: 'ETIMEDOUT' })]);
    const gateway = new StripePaymentGatewayAdapter(config, transport.client);
    await observer.getRepository(PaymentMethod).save({ organization_id: f.org.id, member_id: f.scope.member_id,
      stripe_customer_id: 'cus_wp04f1', stripe_payment_method_id: 'pm_wp04f1', is_default: true });
    const directory = await mkdtemp(join(process.env.WP04F1_SCRATCH!, 'supervisor-'));
    try {
      const supervisor = await SyntheticProviderSupervisor.start(observer, directory);
      const dispatcher = new ProviderDispatchService(writerA, config, gateway, supervisor.service());
      const { repo, tenant, invoices, outbox } = f.first;
      const methods = new PaymentMethodsService(repo(PaymentMethod), tenant, undefined as never);
      const payments = new PaymentsService(repo(Payment), repo(Invoice), writerA, tenant, outbox, invoices, methods, gateway, dispatcher);
      const payment = await writerA.transaction(manager => payments.prepareRenewalPayment(manager,
        manager.getRepository(Payment).create({ ...f.scope, invoice_id: f.invoice.id, operation_kind: 'renewal',
          payment_method: 'card', amount: '1.00', status: 'pending', payment_date: new Date(), idempotency_key: randomUUID() })));
      await payments.attemptWithSavedMethod(payment);
      const fence = { payment_id: payment.id, organization_id: f.org.id };
      const binding = await observer.getRepository(PaymentProviderOperation).findOneByOrFail(fence);
      expect(binding.state).toBe('observed_ambiguous');
      const atFence = await f.state();
      await expect(f.second.issue(f.invoice.id, 0.01)).rejects.toThrow('Invoice has an unresolved provider payment');
      expect(await f.state()).toEqual(atFence);
      expect(await observer.getRepository(PaymentProviderOperation).findOneByOrFail(fence)).toEqual(binding);
      expect(transport.invocations).toHaveLength(1);
    } finally {
      await rm(directory, { recursive: true });
    }
  });

  it('does not return one payment’s refund as a successful replay for another payment', async () => {
    const f = await fixture();
    const [firstPayment, secondPayment] = [await f.makePayment(), await f.makePayment()];
    const input = { amount: 0.25, reason: 'Synthetic refund', idempotency_key: randomUUID() };
    const actual = f.first.outbox.saveEventEnvelope.bind(f.first.outbox);
    let announce!: () => void;
    let release!: () => void;
    const atOutbox = new Promise<void>(resolve => { announce = resolve; });
    const hold = new Promise<void>(resolve => { release = resolve; });
    const park = jest.spyOn(f.first.outbox, 'saveEventEnvelope').mockImplementationOnce(async (...args) => {
      announce();
      await hold;
      return actual(...args);
    });
    const winner = f.first.refunds.create(firstPayment.id, input);
    let loser: Promise<Refund> | undefined;
    try {
      await Promise.race([atOutbox, winner.then(() => { throw new Error('Expected a held refund insert'); })]);
      loser = f.second.refunds.create(secondPayment.id, input);
      void loser.catch(() => undefined);
      for (let attempt = 0; attempt < 150; attempt++) {
        const [{ blocked }] = await observer.query(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
          WHERE application_name = $1 AND cardinality(pg_blocking_pids(pid)) > 0) AS blocked`, [writerNames[1]]);
        if (blocked) break;
        if (attempt === 149) throw new Error('Expected a blocked insert on the refund key');
        await delay(20);
      }
    } finally {
      release();
      await Promise.allSettled([winner, loser]);
      park.mockRestore();
    }
    const [first, concurrent, replay] = await Promise.allSettled([
      winner, loser!, f.second.refunds.create(secondPayment.id, input),
    ]);
    expect(first).toEqual({ status: 'fulfilled', value: expect.objectContaining({ payment_id: firstPayment.id }) });
    const rows = await observer.getRepository(Refund).findBy({ organization_id: f.org.id });
    expect(rows).toEqual([expect.objectContaining({ payment_id: firstPayment.id, amount: '0.25' })]);
    expect((await f.state()).events.map(event => event.eventType)).toEqual(['RefundIssued']);
    const observation = (outcome: PromiseSettledResult<Refund>) => outcome.status === 'fulfilled'
      ? { outcome: 'fulfilled', matchesRequestedPayment: outcome.value.payment_id === secondPayment.id }
      : { outcome: 'rejected', sqlstate: outcome.reason?.driverError?.code ?? null };
    expect({ concurrent: observation(concurrent), replay: observation(replay) }).toEqual({
      concurrent: { outcome: 'rejected', sqlstate: null },
      replay: { outcome: 'rejected', sqlstate: null },
    });
    for (const outcome of [concurrent, replay]) {
      expect(outcome).toMatchObject({ status: 'rejected', reason: expect.any(ConflictException) });
    }
  }, 15_000);

  it('refund replay preserves the first date and result after the ceiling is exhausted', async () => {
    const f = await fixture();
    const payment = await f.makePayment();
    const dto = { amount: 0.50, reason: 'Synthetic refund', idempotency_key: randomUUID(),
      refund_date: '2026-06-01T10:00:00+05:30' };
    const first = await f.first.refunds.create(payment.id, dto);
    const state = await f.state();
    expect(await f.second.refunds.create(payment.id, { ...dto, refund_date: '2026-06-01T04:30:00Z' })).toEqual(first);
    expect(await f.refundRows()).toEqual([first]);
    expect((await f.state()).events).toEqual(state.events);
    expect(state.events).toEqual([expect.objectContaining({ eventType: 'RefundIssued' })]);
    expect(JSON.parse(state.events[0].payload)).toMatchObject({ organizationId: f.org.id,
      payload: { refundId: first.id, paymentId: payment.id, amount: '0.50', refundDate: '2026-06-01T04:30:00.000Z' } });
  });

  it('refund replay rejects different amount, reason or explicit date against the same payment', async () => {
    const f = await fixture();
    const payment = await f.makePayment();
    const dto = { amount: 0.25, reason: 'Synthetic refund', idempotency_key: randomUUID(),
      refund_date: '2026-06-01T04:30:00Z' };
    const first = await f.first.refunds.create(payment.id, dto);
    const committed = await f.state();
    for (const change of [{ amount: 0.26 }, { reason: 'Different reason' }, { refund_date: '2026-06-02T04:30:00Z' }]) {
      await expect(f.second.refunds.create(payment.id, { ...dto, ...change })).rejects.toBeInstanceOf(ConflictException);
    }
    expect(await f.refundRows()).toEqual([first]);
    expect(await f.state()).toEqual(committed);
  });

  it('refund keys are isolated by tenant and cannot bypass payment authorization', async () => {
    const a = await fixture();
    const b = await fixture();
    const [paymentA, paymentB] = [await a.makePayment(), await b.makePayment()];
    const dto = { amount: 0.25, reason: 'Synthetic refund', idempotency_key: randomUUID() };
    const refundA = await a.first.refunds.create(paymentA.id, dto);
    await expect(a.first.refunds.create(paymentB.id, dto)).rejects.toThrow('Payment not found');
    const refundB = await b.second.refunds.create(paymentB.id, dto);
    expect(refundB.id).not.toBe(refundA.id);
    expect(await a.second.refunds.create(paymentA.id, dto)).toEqual(refundA);
    expect(await b.first.refunds.create(paymentB.id, dto)).toEqual(refundB);
    expect(await a.refundRows()).toEqual([refundA]);
    expect(await b.refundRows()).toEqual([refundB]);
    expect((await a.state()).events.map(event => event.eventType)).toEqual(['RefundIssued']);
    expect((await b.state()).events.map(event => event.eventType)).toEqual(['RefundIssued']);
  });

  it('refund contenders authorized for the same payment replay one committed result and event', async () => {
    const f = await fixture();
    const payment = await f.makePayment();
    const dto = { amount: 0.25, reason: 'Concurrent synthetic refund', idempotency_key: randomUUID() };
    const lock = observer.createQueryRunner();
    await lock.connect();
    let runs: Promise<PromiseSettledResult<Refund>[]> | undefined;
    try {
      await lock.startTransaction();
      await lock.manager.getRepository(Payment).findOneOrFail({ where: { id: payment.id, organization_id: f.org.id },
        lock: { mode: 'pessimistic_write' } });
      runs = Promise.allSettled([f.first.refunds.create(payment.id, dto), f.second.refunds.create(payment.id, dto)]);
      await waitForWriters();
      expect(await f.refundRows()).toEqual([]);
      expect((await f.state()).events).toEqual([]);
    } finally {
      if (lock.isTransactionActive) await lock.rollbackTransaction();
      await lock.release();
      await runs;
    }
    const [refund] = await f.refundRows();
    expect(await runs).toEqual([{ status: 'fulfilled', value: refund }, { status: 'fulfilled', value: refund }]);
    expect(await f.refundRows()).toEqual([refund]);
    expect((await f.state()).events.map(event => event.eventType)).toEqual(['RefundIssued']);
  }, 15_000);

  it('refund rollback removes an inserted row and event and allows the same key to retry', async () => {
    const f = await fixture();
    const payment = await f.makePayment();
    const dto = { amount: 0.25, reason: 'Synthetic retry', idempotency_key: randomUUID() };
    const before = await f.state();
    const actual = f.first.outbox.saveEventEnvelope.bind(f.first.outbox);
    const fault = jest.spyOn(f.first.outbox, 'saveEventEnvelope').mockImplementationOnce(async (...args) => {
      const row = await actual(...args);
      expect(args[6]?.queryRunner?.isTransactionActive).toBe(true);
      await args[6]!.query('SELECT 1 / 0');
      return row;
    });
    try {
      await expect(f.first.refunds.create(payment.id, dto)).rejects.toMatchObject({ driverError: { code: '22012' } });
      expect(await f.refundRows()).toEqual([]);
      expect(await f.state()).toEqual(before);
    } finally {
      fault.mockRestore();
    }
    const refund = await f.second.refunds.create(payment.id, dto);
    expect(await f.first.refunds.create(payment.id, dto)).toEqual(refund);
    expect(await f.refundRows()).toEqual([refund]);
    expect((await f.state()).events.map(event => event.eventType)).toEqual(['RefundIssued']);
  });

  it('refund ceiling and ledger use the exact amount once across original and replayed requests', async () => {
    const f = await fixture();
    const payment = await f.makePayment();
    const ledger = f.first.ledger;
    expect((await ledger.getRevenueSummary({})).total_revenue).toBe('0.50');
    const first = { amount: 0.17, reason: 'Partial synthetic refund', idempotency_key: randomUUID() };
    const refund = await f.first.refunds.create(payment.id, first);
    expect(await f.second.refunds.create(payment.id, first)).toEqual(refund);
    expect((await ledger.getRevenueSummary({})).total_revenue).toBe('0.33');
    const final = { amount: 0.33, reason: 'Residual synthetic refund', idempotency_key: randomUUID() };
    await expect(f.second.refunds.create(payment.id, { ...final, amount: 0.34 })).rejects.toThrow('un-refunded balance 0.33');
    await f.second.refunds.create(payment.id, final);
    await expect(f.first.refunds.create(payment.id, { ...final, idempotency_key: randomUUID(), amount: 0.01 }))
      .rejects.toThrow('fully refunded');
    expect((await f.refundRows()).map(row => row.amount).sort()).toEqual(['0.17', '0.33']);
    expect((await ledger.getRevenueSummary({})).total_revenue).toBe('0.00');
    expect(await f.second.invoices.findOne(f.invoice.id)).toMatchObject({ amount_paid: '0.50', outstanding_amount: '0.50' });
    expect((await f.state()).events.map(event => event.eventType)).toEqual(['RefundIssued', 'RefundIssued']);
  });
});
