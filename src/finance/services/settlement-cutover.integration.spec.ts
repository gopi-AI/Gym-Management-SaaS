import { fork, ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import Stripe from 'stripe';
import { DataSource, MigrationExecutor, QueryRunner } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { Member } from '../../members/entities/member.entity';
import { Membership } from '../../memberships/entities/membership.entity';
import { MembershipHistory } from '../../memberships/entities/membership-history.entity';
import { MembershipPlan } from '../../memberships/entities/membership-plan.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { WEBHOOK_LOCK_DURATION_MS } from '../../shared/workers/worker-config';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Invoice } from '../entities/invoice.entity';
import { InvoiceNumberCounter } from '../entities/invoice-number-counter.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentDispatchAttempt } from '../entities/payment-dispatch-attempt.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { DISCREPANCIES, DISCREPANCY_JOURNAL } from '../settlement-discrepancy';
import { lockSettlement } from '../settlement-serialization';
import { cutoverAccount, cutoverKeys, startCutoverEgress, SyntheticIntent } from './__fixtures__/cutover-egress';
import { SyntheticProviderSupervisor } from './__fixtures__/provider-crash-child';
import { GatewayWebhookService } from './gateway-webhook.service';
import { InvoiceNumberService } from './invoice-number.service';

import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { cutoverProviderConfig, cutoverServices, cutoverWebhookSecret } from './__fixtures__/cutover-worker';
const integration = process.env.WP04C3_CUTOVER === '1' ? describe : describe.skip;
const price = '12.34';
const latest = 'AddSettlementDiscrepancies1798000000005';
const caseTable = DISCREPANCIES;
const journalTable = DISCREPANCY_JOURNAL;
type Cohort = keyof typeof cutoverKeys;
const databaseRoles = { old: 'cutover_old_writer', next: 'cutover_next_writer' } as const;
const password = 'cutover_fixture_password';
const writePrivileges = 'SELECT, INSERT, UPDATE, DELETE';
function postgres(source: DataSource) {
  if (source.options.type !== 'postgres') throw new Error('Expected PostgreSQL');
  return source.options;
}
const referenceTime = Date.now();
const shiftDate = (offset: number) => new Date(referenceTime + offset * 86_400_000).toISOString().slice(0, 10);

integration('WP-04C3 synthetic writer cutover and recovery', () => {
  let admin: DataSource;
  let database: DataSource;
  let egress: Awaited<ReturnType<typeof startCutoverEgress>>;
  let supervisor: SyntheticProviderSupervisor;
  let sequence = 0;
  let sources: DataSource[] = [];
  let runners: QueryRunner[] = [];
  const children: { child: ChildProcess; done: Promise<unknown> }[] = [];
  const evidence: { case: string; step: string; data: unknown }[] = [];
  const scratch = process.env.WP04C3_CUTOVER_SCRATCH ?? '';

  function record(step: string, data: unknown) {
    evidence.push({ case: expect.getState().currentTestName ?? '', step, data });
  }

  beforeAll(async () => {
    if (process.env.RUN_DB_INTEGRATION !== '1' || process.env.DB_HOST !== '127.0.0.1' ||
        !process.env.DB_PORT || Number(process.env.DB_PORT) <= 5433 || !scratch ||
        !/^wp04c3_cutover_[a-z]+$/.test(process.env.DB_DATABASE ?? '')) {
      throw new Error('Cutover gate requires an owned, named loopback PostgreSQL cluster');
    }
    admin = await new DataSource(AppDataSource.options).initialize();
    const [{ count }] = await admin.query('SELECT count(*)::int AS count FROM pg_class WHERE relname = $1', ['typeorm_migrations']);
    expect(count).toBe(0);
    await admin.query(`CREATE ROLE ${databaseRoles.old} LOGIN PASSWORD '${password}'`);
    await admin.query(`CREATE ROLE ${databaseRoles.next} NOLOGIN PASSWORD '${password}'`);
    const [identity] = await admin.query('SELECT version(), current_database() AS database');
    record('disposable cluster', identity);
  });

  beforeEach(async () => {
    const name = process.env.DB_DATABASE + '_' + ++sequence;
    await admin.query(`CREATE DATABASE ${name}`);
    await admin.query(`ALTER ROLE ${databaseRoles.old} LOGIN`);
    await admin.query(`ALTER ROLE ${databaseRoles.next} NOLOGIN`);
    // The historical fixture reverts the settlement migration as the latest entry.
    const historicalMigrations = admin.migrations
      .filter(migration => (migration.name ?? migration.constructor.name).slice(-13) <= latest.slice(-13))
      .map(migration => migration.constructor);
    database = await new DataSource({ ...postgres(AppDataSource), database: name,
      migrations: historicalMigrations,
      extra: { application_name: 'cutover_observer', statement_timeout: 14000 } }).initialize();
    const installed = await database.runMigrations();
    expect(installed).toHaveLength(68);
    expect(installed.at(-1)?.name).toBe(latest);
    await database.query(`REVOKE CONNECT ON DATABASE ${name} FROM PUBLIC`);
    for (const role of Object.values(databaseRoles)) {
      await database.query(`GRANT CONNECT ON DATABASE ${name} TO ${role}`);
      await database.query(`GRANT USAGE ON SCHEMA public, shared TO ${role}`);
      await database.query(`GRANT ${writePrivileges} ON ALL TABLES IN SCHEMA public, shared TO ${role}`);
      await database.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public, shared TO ${role}`);
      await database.query(`GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO ${role}`);
    }
    record('migration inventory', installed.map(migration => migration.name));
    egress = await startCutoverEgress();
    supervisor = await SyntheticProviderSupervisor.start(database, join(scratch, 'authority-' + sequence));
  }, 65000);

  afterEach(async () => {
    for (const { child, done } of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await done.catch(() => undefined);
    }
    if (egress) await egress.stop();
    for (const runner of runners.reverse()) {
      if (runner.isTransactionActive) await runner.rollbackTransaction().catch(() => undefined);
      if (!runner.isReleased) await runner.release();
    }
    runners = [];
    for (const source of sources.reverse()) if (source.isInitialized) await source.destroy();
    sources = [];
    if (database?.isInitialized) await database.destroy();
  });

  afterAll(async () => {
    if (scratch) await writeFile(join(scratch, 'cutover-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
    if (admin?.isInitialized) await admin.destroy();
  });

  function source(cohort: Cohort, label: string) {
    const instance = new DataSource({ ...postgres(database), username: databaseRoles[cohort], password,
      extra: { application_name: label, statement_timeout: 12000, connectionTimeoutMillis: 3000 } });
    sources.push(instance);
    return instance;
  }

  async function runner(ds: DataSource) {
    const unit = ds.createQueryRunner();
    runners.push(unit);
    await unit.startTransaction();
    return unit;
  }

  async function active(cohort: Cohort) {
    return database.query<{ pid: number }[]>(`SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND usename = $1 ORDER BY pid`, [databaseRoles[cohort]]);
  }

  async function denyLogin(cohort: Cohort) {
    await expect(source(cohort, 'cutover-refused-' + cohort).initialize())
      .rejects.toMatchObject({ code: '28000' });
  }

  async function noLogin(cohort: Cohort) {
    await database.query(`ALTER ROLE ${databaseRoles[cohort]} NOLOGIN`);
  }

  async function withdrawWrites(cohort: Cohort) {
    await database.query(`REVOKE ${writePrivileges} ON ALL TABLES IN SCHEMA public, shared FROM ${databaseRoles[cohort]}`);
  }

  async function removeSessions(cohort: Cohort) {
    const sessions = await active(cohort);
    for (const { pid } of sessions) {
      const [{ stopped }] = await database.query('SELECT pg_terminate_backend($1, 5000) AS stopped', [pid]);
      expect(stopped).toBe(true);
    }
    expect(await active(cohort)).toEqual([]);
    return sessions.length;
  }

  async function observeWait(blocking: QueryRunner, label: string) {
    const [{ pid }] = await blocking.query('SELECT pg_backend_pid() AS pid');
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      const [waiter] = await database.query(`SELECT pid, wait_event_type, wait_event FROM pg_stat_activity
        WHERE application_name = $2 AND $1 = ANY(pg_blocking_pids(pid))`, [pid, label]);
      if (waiter) return waiter;
      // Yield cooperatively while the forked worker completes its TypeScript
      // bootstrap; a tight spin starves the child and makes observation timing-dependent.
      await new Promise<void>(resolve => setTimeout(resolve, 200));
    }
    throw new Error('No observed PostgreSQL wait from ' + label);
  }

  async function seed() {
    const { id: org } = await database.getRepository(Organization).save({
      name: 'Cutover fixture', currency: 'EUR', timezone: 'UTC', locale: 'en-IN',
    });
    const { id: branch } = await database.getRepository(Branch).save({
      organization_id: org, name: 'Synthetic', address: 'Fixture', phone: '000',
    });
    const { id: member } = await database.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: 1,
      first_name: 'Synthetic', last_name: 'Member',
    });
    const { id: plan } = await database.getRepository(MembershipPlan).save({
      organization_id: org, name: 'Cutover', price, currency: 'EUR', billing_period: 'monthly', duration_days: 30,
    });
    const membership = await database.getRepository(Membership).save({
      organization_id: org, branch_id: branch, member_id: member, plan_id: plan,
      status: 'active', start_date: '2020-01-01', end_date: shiftDate(-1), renewal_date: shiftDate(-1),
      price_at_signup: price, currency_at_signup: 'EUR',
    });
    await database.getRepository(PaymentMethod).save({
      organization_id: org, member_id: member, stripe_customer_id: 'cus_cutover',
      stripe_payment_method_id: 'pm_cutover', is_default: true,
    });
    const { id: actor } = await database.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture', first_name: 'Synthetic', last_name: 'Actor',
    });
    return { org, actor, membership: await database.getRepository(Membership).findOneByOrFail({ id: membership.id }) };
  }

  type Subject = Awaited<ReturnType<typeof seed>>;

  function services(writer: DataSource, subject: Subject, cohort: Cohort) {
    const gateway = new StripePaymentGatewayAdapter(cutoverProviderConfig(cohort), egress.client);
    const service = cutoverServices(writer, subject.org, subject.actor, cohort, gateway, supervisor.service(cohort));
    return { ...service, renew: () => service.memberships.renew(subject.membership.id) };
  }

  function launchWorker(cohort: Cohort, subject: Subject) {
    const label = 'cutover_worker_' + cohort;
    const child = fork(join(__dirname, '__fixtures__/cutover-worker.ts'), [cohort, label, subject.org, subject.actor], {
      execArgv: ['-r', require.resolve('ts-node/register/transpile-only')],
      env: { ...process.env, DB_DATABASE: String(postgres(database).database),
        DB_USERNAME: databaseRoles[cohort], DB_PASSWORD: password },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    let diagnostics = '';
    let result: { processed: number } | undefined;
    child.stderr?.setEncoding('utf8').on('data', chunk => { diagnostics += chunk; });
    child.on('message', message => { result = message as typeof result; });
    const done = once(child, 'exit').then(([code, signal]) => ({ code, signal, result, diagnostics }));
    // Cleanup awaits any remaining child before closing the owned database.
    children.push({ child, done });
    void done.catch(() => undefined);
    return { pid: child.pid, label, done, stop: () => child.kill('SIGKILL') };
  }

  async function read(subject: Subject, includeDiscrepancies = true) {
    const scope = { organization_id: subject.org };
    const invoices = await database.query<Invoice[]>('SELECT * FROM "FINANCE_INVOICES" WHERE organization_id = $1 ORDER BY id',
      [subject.org]);
    const eventKeys = [subject.membership.id, ...invoices.map(invoice => invoice.id)];
    return {
      invoices,
      counter: await database.getRepository(InvoiceNumberCounter).findOneBy(scope),
      payments: await database.getRepository(Payment).findBy(scope),
      operations: await database.getRepository(PaymentProviderOperation).findBy(scope),
      attempts: await database.getRepository(PaymentDispatchAttempt).findBy(scope),
      membership: await database.getRepository(Membership).findOneByOrFail({ ...scope, id: subject.membership.id }),
      history: await database.getRepository(MembershipHistory).findBy(scope),
      events: (await database.getRepository(OutboxEntity).find({ order: { createdAt: 'ASC', id: 'ASC' } }))
        .filter(event => eventKeys.includes(event.correlationId)).map(event => ({
          id: event.id, type: event.eventType, envelope: JSON.parse(event.payload) as unknown,
        })),
      cases: includeDiscrepancies ? await database.query(`SELECT * FROM ${caseTable} WHERE organization_id = $1 ORDER BY id`, [subject.org]) : [],
      journal: includeDiscrepancies ? await database.query(`SELECT * FROM ${journalTable} WHERE organization_id = $1 ORDER BY id`, [subject.org]) : [],
    };
  }

  function signed(object: SyntheticIntent, id = 'evt_' + randomUUID(), captured = object.amount) {
    const event = { id, type: 'payment_intent.succeeded', account: cutoverAccount, livemode: false,
      data: { object: { ...object, status: 'succeeded', amount_received: captured } } };
    const payload = JSON.stringify(event);
    const signature = new Stripe(cutoverKeys.old).webhooks.generateTestHeaderString({ payload, secret: cutoverWebhookSecret });
    return { id, event, payload, signature, send: (ingress: GatewayWebhookService) => ingress.receive(Buffer.from(payload), signature),
      digest: createHash('sha256').update(payload).digest('hex') };
  }

  function receipt(id: string) {
    return database.getRepository(WebhookEvent).findOneBy({ provider_event_id: id });
  }

  function pending(state: Awaited<ReturnType<typeof read>>, subject: Subject) {
    expect(state.invoices).toEqual([expect.objectContaining({ invoice_number: 'INV-000001', currency: 'EUR',
      total_amount: price, paid_at: null })]);
    expect(state.counter?.last_invoice_number).toBe(1);
    expect(state.payments).toEqual([expect.objectContaining({ status: 'pending', amount: price })]);
    expect(state.history).toEqual([]);
    expect(state.membership).toEqual(subject.membership);
    expect(state.events.filter(event => /PaymentSucceeded|MembershipRenewed/.test(event.type))).toEqual([]);
    expect(state.journal).toEqual([]);
  }

  function settled(state: Awaited<ReturnType<typeof read>>, subject: Subject) {
    expect(state.counter?.last_invoice_number).toBe(1);
    expect(state.invoices).toEqual([expect.objectContaining({ invoice_number: 'INV-000001', currency: 'EUR',
      status: 'paid', total_amount: price, paid_at: expect.any(Date) })]);
    expect(state.payments).toEqual([expect.objectContaining({ status: 'succeeded', amount: price, retry_count: 1 })]);
    expect(state.attempts).toHaveLength(1);
    expect(state.operations[0].provider_key).toBe(state.payments[0].idempotency_key);
    expect(state.membership).toMatchObject({ status: 'active', end_date: shiftDate(29), renewal_date: shiftDate(29) });
    expect(state.history).toEqual([expect.objectContaining({ transition: 'renew' })]);
    const successes = state.events.filter(event => event.type === 'PaymentSucceeded');
    expect(successes).toEqual([expect.objectContaining({ envelope: expect.objectContaining({
      eventVersion: 'v1', payload: expect.objectContaining({ amount: price, paymentId: state.payments[0].id }),
    }) })]);
    expect(state.events.filter(event => event.type === 'MembershipRenewed')).toHaveLength(1);
    expect(state.membership.id).toBe(subject.membership.id);
  }

  async function migrations() {
    return (await database.query<{ name: string }[]>('SELECT name FROM typeorm_migrations ORDER BY id')).map(row => row.name);
  }

  async function excludedReversion() {
    await noLogin('old');
    await noLogin('next');
    await removeSessions('old');
    await removeSessions('next');
    const ddl = await runner(database);
    await ddl.query(`LOCK TABLE ${caseTable}, ${journalTable} IN ACCESS EXCLUSIVE MODE`);
    const executor = new MigrationExecutor(database, ddl);
    executor.transaction = 'all';
    return { ddl, executor };
  }

  it('drains a live writer, fences stale principals and restarts interrupted signed-receipt processing', async () => {
    const subject = await seed();
    const nextTenant = await seed();
    const discrepancyTenant = await seed();
    const old = await source('old', 'cutover_predecessor').initialize();
    const predecessor = services(old, subject, 'old');
    egress.setAdmission('old');
    const discrepancyWriter = services(old, discrepancyTenant, 'old');
    await discrepancyWriter.renew();
    const conflicting = signed(egress.forwarded[0].object, undefined, 1000);
    await conflicting.send(discrepancyWriter.intake);
    expect(await discrepancyWriter.worker.processBatch(1)).toBe(1);
    const committedDiscrepancy = await read(discrepancyTenant);
    expect(committedDiscrepancy.cases).toEqual([expect.objectContaining({ status: 'open', organization_id: discrepancyTenant.org })]);
    expect(committedDiscrepancy.journal.map((row: { kind: string }) => row.kind).sort()).toContain('confirmation');
    expect(committedDiscrepancy.payments[0].status).toBe('pending');
    const conflictReceipt = await receipt(conflicting.id);
    const response = egress.pauseNextResponse();
    const renewal = predecessor.renew();
    void renewal.catch(() => undefined);
    try {
      await Promise.race([response.entered, renewal.then(() => { throw new Error('Renewal missed transport barrier'); })]);
      const request = egress.forwarded[1];
      expect(request.key).toBe(`membership-renewal:${subject.membership.id}:${subject.membership.renewal_date}`);
      expect(request.body.get('amount')).toBe('1234');
      expect(request.body.get('currency')).toBe('eur');
      const prepared = await read(subject);
      pending(prepared, subject);
      expect(prepared.attempts).toHaveLength(1);
      record('committed preparation while provider response is in flight', prepared);

      egress.setAdmission();
      await denyLogin('next');
      expect(await egress.probe('old')).toBe(403);
      expect(await egress.probe('next')).toBe(403);
      expect(egress.forwarded).toHaveLength(2);
      response.release();
      expect((await renewal).payment?.status).toBe('pending');

      const original = signed(request.object);
      expect(await original.send(predecessor.intake)).toEqual({ received: true });
      const queued = signed(request.object);
      const bufferingPath = join(scratch, 'unacknowledged-receipt.json');
      await writeFile(bufferingPath, JSON.stringify({ payload: queued.payload, signature: queued.signature }), { mode: 0o600 });
      expect(await receipt(queued.id)).toBeNull();

      const gate = await runner(database);
      await lockSettlement(gate.manager, subject.org, prepared.payments[0].id);
      const previousWorker = launchWorker('old', subject);
      const wait = await observeWait(gate, previousWorker.label);
      const claimed = await receipt(original.id);
      expect(claimed).toMatchObject({ status: 'processing', attempts: 1, payload: original.event });

      const partial = await runner(old);
      const number = await new InvoiceNumberService(old.getRepository(InvoiceNumberCounter), old)
        .nextInvoiceNumber(subject.org, partial.manager);
      expect(number).toBe('INV-000002');
      const beforeFence = await read(subject);
      pending(beforeFence, subject);
      const stale = old.createQueryRunner();
      runners.push(stale);
      await stale.connect();
      await noLogin('old');
      await withdrawWrites('old');
      await denyLogin('old');
      const rejectedTargets = [
        ['"FINANCE_INVOICE_NUMBER_COUNTERS"', 'last_invoice_number'],
        ['"FINANCE_INVOICES"', 'status'], ['"FINANCE_PAYMENTS"', 'status'],
        ['"MEMBERSHIPS_MEMBERSHIPS"', 'status'], ['"shared"."outbox"', 'processed'],
        ['"FINANCE_WEBHOOK_EVENTS"', 'status'], ['"FINANCE_PAYMENT_PROVIDER_OPERATIONS"', 'state'],
        [caseTable, 'status'], [journalTable, 'facts'],
      ];
      for (const [table, column] of rejectedTargets) {
        await expect(stale.query(`UPDATE ${table} SET ${column} = ${column} WHERE false`))
          .rejects.toMatchObject({ driverError: { code: '42501' } });
      }
      expect(previousWorker.stop()).toBe(true);
      await expect(previousWorker.done).resolves.toMatchObject({ signal: 'SIGKILL' });
      const terminated = await removeSessions('old');
      expect(terminated).toBeGreaterThanOrEqual(2);
      await gate.rollbackTransaction();
      const interrupted = await read(subject);
      expect(interrupted).toEqual(beforeFence);
      expect(await read(discrepancyTenant)).toEqual(committedDiscrepancy);
      expect(await receipt(conflicting.id)).toEqual(conflictReceipt);
      expect(await receipt(original.id)).toEqual(claimed);
      expect(await receipt(queued.id)).toBeNull();
      expect(await egress.probe('old')).toBe(403);
      expect(egress.forwarded).toHaveLength(2);
      record('interrupted drain with stale sessions fenced', { wait, crashedWorkerPid: previousWorker.pid, crashSignal: 'SIGKILL', terminated, deniedDb: ['28000', '42501'], rejectedTargets,
        deniedEgress: [...egress.denied], interrupted, claimed, committedDiscrepancy, queuedDigest: queued.digest });

      // Age only the fixture lease. The actual restarted worker must reclaim the committed row.
      await database.query(`UPDATE "FINANCE_WEBHOOK_EVENTS" SET locked_at = now() - ($2::int * interval '1 millisecond')
        WHERE provider_event_id = $1`, [original.id, WEBHOOK_LOCK_DURATION_MS + 1000]);
      await database.query(`ALTER ROLE ${databaseRoles.next} LOGIN`);
      egress.setAdmission('next');
      const compatible = await source('next', 'cutover_compatible').initialize();
      const [principal] = await compatible.query('SELECT current_user AS name, rolsuper FROM pg_roles WHERE rolname = current_user');
      expect(principal).toEqual({ name: databaseRoles.next, rolsuper: false });
      await denyLogin('old');
      expect(await egress.probe('old')).toBe(403);
      const restarted = services(compatible, subject, 'next');
      const recoveredWorker = launchWorker('next', subject);
      expect(recoveredWorker.pid).not.toBe(previousWorker.pid);
      const workerResult = await recoveredWorker.done;
      expect(workerResult).toMatchObject({ code: 0, signal: null, result: { processed: 1 }, diagnostics: '' });
      const replayed = await receipt(original.id);
      expect(replayed).toMatchObject({ id: claimed?.id, status: 'processed', attempts: 2, payload: original.event });
      const paid = await read(subject);
      expect(paid.payments[0]).toMatchObject({ status: 'succeeded', amount: price });
      expect(paid.counter).toEqual(beforeFence.counter);
      expect(paid.membership).toEqual(beforeFence.membership);
      expect(paid.journal).toEqual([]);
      await restarted.renew();
      const recovered = await read(subject);
      settled(recovered, subject);

      const spool = JSON.parse(await readFile(bufferingPath, 'utf8')) as { payload: string; signature: string };
      expect(createHash('sha256').update(spool.payload).digest('hex')).toBe(queued.digest);
      const reply = () => restarted.intake.receive(Buffer.from(spool.payload), spool.signature);
      expect(await reply()).toEqual({ received: true });
      expect(await reply()).toEqual({ received: true });
      expect(await restarted.worker.processBatch(10)).toBe(1);
      expect(await restarted.worker.processBatch(10)).toBe(0);
      expect((await receipt(queued.id))?.payload).toEqual(queued.event);
      expect(await read(subject)).toEqual(recovered);

      await services(compatible, nextTenant, 'next').renew();
      const newSettlement = await read(nextTenant);
      settled(newSettlement, nextTenant);
      expect(egress.forwarded.map(row => row.cohort)).toEqual(['old', 'old', 'next']);
      expect(egress.forwarded[2].object.metadata.organizationId).toBe(nextTenant.org);
      expect(await read(discrepancyTenant)).toEqual(committedDiscrepancy);
      expect(await receipt(conflicting.id)).toEqual(conflictReceipt);
      record('restart and compatible activation', { principal, restartedWorkerPid: recoveredWorker.pid, workerResult, recovered, newSettlement, replayed, retainedDiscrepancy: await read(discrepancyTenant),
        queued: await receipt(queued.id), forwarded: egress.forwarded.map(row => ({ cohort: row.cohort, key: row.key,
          amount: row.body.get('amount'), currency: row.body.get('currency'), objectId: row.object.id })), deniedEgress: egress.denied });
    } finally {
      response.release();
    }
  }, 90000);

  it('reverts an empty journal with uninterrupted writer exclusion and preserves financial rows', async () => {
    const subject = await seed();
    const installed = await migrations();
    const old = await source('old', 'empty_legacy').initialize();
    const writer = services(old, subject, 'old');
    egress.setAdmission('old');
    await writer.renew();
    await signed(egress.forwarded[0].object).send(writer.intake);
    expect(await writer.worker.processBatch(1)).toBe(1);
    await writer.renew();
    const before = await read(subject);
    settled(before, subject);
    expect(before.cases).toEqual([]);
    expect(before.journal).toEqual([]);
    egress.setAdmission();
    const { ddl, executor } = await excludedReversion();
    const [empty] = await ddl.query(`SELECT (SELECT count(*)::int FROM ${caseTable}) AS cases,
      (SELECT count(*)::int FROM ${journalTable}) AS journal`);
    expect(empty).toEqual({ cases: 0, journal: 0 });
    const [lock] = await ddl.query(`SELECT count(*)::int AS n FROM pg_locks
      WHERE pid = pg_backend_pid() AND relation IN (to_regclass($1), to_regclass($2)) AND mode = 'AccessExclusiveLock' AND granted`,
    [caseTable, journalTable]);
    expect(lock.n).toBe(2);
    await denyLogin('old');
    await denyLogin('next');
    expect(await egress.probe('old')).toBe(403);
    expect(await egress.probe('next')).toBe(403);
    await executor.undoLastMigration();
    expect((await ddl.query('SELECT to_regclass($1) AS cases, to_regclass($2) AS journal', [caseTable, journalTable]))[0])
      .toEqual({ cases: null, journal: null });
    await denyLogin('old');
    await denyLogin('next');
    expect(await active('old')).toEqual([]);
    expect(await active('next')).toEqual([]);
    await ddl.commitTransaction();
    expect(await migrations()).toEqual(installed.slice(0, -1));
    expect(await read(subject, false)).toEqual(before);
    expect((await database.runMigrations()).map(migration => migration.name)).toEqual([latest]);
    expect(await migrations()).toEqual(installed);
    expect(await read(subject)).toEqual(before);
    expect(egress.forwarded).toHaveLength(1);
    record('empty journal reversion under two exclusive locks and writer fence', {
      empty, lock, excludedPrincipals: Object.values(databaseRoles), intermediateMigrationCount: 67,
      restoredMigrationCount: 68, before, after: await read(subject), deniedEgress: egress.denied,
    });
  }, 35000);

  it('refuses reversion of a committed evidence-bearing journal and preserves its payload and financial rows', async () => {
    const subject = await seed();
    const old = await source('old', 'evidence_original').initialize();
    egress.setAdmission('old');
    const writer = services(old, subject, 'old');
    await writer.renew();
    const observed = egress.forwarded[0]?.object;
    expect(observed?.status).toBe('processing');
    const contradictory = signed(observed, undefined, 1000);
    await contradictory.send(writer.intake);
    const before = await read(subject);
    expect(before.payments[0].status).toBe('pending');
    expect(before.invoices[0].paid_at).toBeNull();
    expect(before.membership).toEqual(subject.membership);
    expect(before.counter?.last_invoice_number).toBe(1);
    expect(before.cases).toEqual([expect.objectContaining({ organization_id: subject.org, status: 'open' })]);
    expect(before.journal.map((row: {kind: string}) => row.kind).sort()).toEqual(['confirmation', 'evidence']);
    const originalReceipt = await receipt(contradictory.id);
    const installed = await migrations();
    egress.setAdmission();
    const { ddl, executor } = await excludedReversion();
    await denyLogin('old');
    await denyLogin('next');
    await expect(executor.undoLastMigration()).rejects.toThrow('Preserve settlement reconciliation evidence');
    await ddl.rollbackTransaction();
    expect(await migrations()).toEqual(installed);
    expect(await read(subject)).toEqual(before);
    expect(await receipt(contradictory.id)).toEqual(originalReceipt);
    expect(await egress.probe('old')).toBe(403);
    expect(egress.forwarded).toHaveLength(1);
    record('guard refusal and complete committed state retained', { before, after: await read(subject), originalReceipt,
      migrationCount: installed.length, deniedEgress: egress.denied });
  }, 35000);
});
