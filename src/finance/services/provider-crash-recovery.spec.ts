import { ConfigService } from '@nestjs/config';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { SyntheticIncidentIntake, SyntheticProviderSupervisor, syntheticChildAuthority } from './__fixtures__/provider-crash-child';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { Member } from '../../members/entities/member.entity';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentDispatchAttempt } from '../entities/payment-dispatch-attempt.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { PaymentProviderObservation } from '../entities/payment-provider-observation.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { buildProviderRequestIdentity, providerNamespace } from '../provider-identity';
import { ProviderDispatchService } from './provider-dispatch.service';
import { ProviderRestoreAdmissionService } from './provider-restore-admission.service';

const crashTest = process.env.RUN_DB_INTEGRATION === '1' &&
  process.env.DB_DATABASE === 'wp04c1b_b1' ? describe : describe.skip;

crashTest('provider dispatch process crash using real PostgreSQL (K-11)', () => {
  let source: DataSource;
  let independent: DataSource;
  let supervisor: SyntheticProviderSupervisor;
  let authorityDirectory: string;
  const config = new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_child_fixture', STRIPE_ENVIRONMENT: 'test' });

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('Crash fixture requires the owned loopback PostgreSQL');
    source = await new DataSource(AppDataSource.options).initialize();
    independent = await new DataSource(AppDataSource.options).initialize();
    authorityDirectory = await mkdtemp(join(process.env.B1_OWNED_SCRATCH ?? tmpdir(), 'b1-crash-'));
    supervisor = await SyntheticProviderSupervisor.start(independent, authorityDirectory);
  }, 20_000);
  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
    if (independent?.isInitialized) await independent.destroy();
    if (authorityDirectory) await rm(authorityDirectory, { recursive: true });
  });

  async function exerciseCrash(phase: string, verifyRecovery = false) {
    const organization = await source.getRepository(Organization).save({
      name: 'K-11 crash fixture', currency: 'USD', locale: 'en-US', timezone: 'UTC',
    });
    const org = organization.id;
    const branch = await source.getRepository(Branch).save({
      organization_id: org, name: 'Crash fixture', address: 'Fixture street', phone: '5550100',
    });
    const member = await source.getRepository(Member).save({
      organization_id: org, branch_id: branch.id, local_id: 1, global_uuid: randomUUID(),
      first_name: 'Synthetic', last_name: 'Crash',
    });
    const invoice = await source.getRepository(Invoice).save({
      organization_id: org, branch_id: branch.id, member_id: member.id,
      invoice_number: `K11-${randomUUID()}`, status: 'sent', currency: 'USD',
      subtotal: '10.00', tax_amount: '0.00', total_amount: '10.00', invoice_date: new Date(), due_date: new Date(),
    });
    const paymentMethod = await source.getRepository(PaymentMethod).save({
      organization_id: org, member_id: member.id, stripe_customer_id: 'cus_child_fixture',
      stripe_payment_method_id: 'pm_child_fixture', is_default: true,
    });
    const charge = jest.fn().mockResolvedValue({ succeeded: false, classification: 'nonterminal' });
    const dispatcher = new ProviderDispatchService(source, config, {
      isConfigured: true, charge, attempt: charge, refund: charge,
    }, supervisor.service());
    const payment = await source.transaction(async manager => {
      const row = await manager.getRepository(Payment).save({
        organization_id: org, branch_id: branch.id, member_id: member.id, invoice_id: invoice.id,
        payment_method: 'card', amount: '10.00', payment_date: new Date(), idempotency_key: `k11-${randomUUID()}`,
        status: 'pending', operation_kind: 'renewal',
      });
      const request = buildProviderRequestIdentity(providerNamespace('acct_child_fixture', 'test')!, {
        payment: row, paymentMethod, currency: 'USD',
      })!;
      await dispatcher.prepare(manager, row, request);
      return row;
    });

    let incidentDirectory: string | undefined;
    let now = Date.now();
    let acceptStranded = false;
    const routes: Array<{ recipient: string; kind: string; paymentId?: string }> = [];
    if (verifyRecovery) {
      incidentDirectory = join(await mkdtemp(join(authorityDirectory, 'recovery-')), 'incidents');
      const unrelatedChild = spawn(process.execPath, ['-e', 'process.exit(0)']);
      const unrelatedExit = once(unrelatedChild, 'exit');
      supervisor.registerChild(randomUUID(), unrelatedChild);
      await unrelatedExit;
    }
    const intake = () => new SyntheticIncidentIntake(supervisor, incidentDirectory!, () => now, async (recipient, event) => {
      const kind = 'kind' in event ? event.kind : event.code;
      routes.push({ recipient, kind, paymentId: event.paymentId });
      return kind !== 'stranded_intent' || acceptStranded;
    });
    const committedSnapshot = async () => ({
      payment: await independent.getRepository(Payment).findOneByOrFail({ id: payment.id, organization_id: org }),
      invoice: await independent.getRepository(Invoice).findOneByOrFail({ id: invoice.id, organization_id: org }),
      operation: await independent.getRepository(PaymentProviderOperation).findOneByOrFail({
        payment_id: payment.id, organization_id: org,
      }),
      attempts: await independent.getRepository(PaymentDispatchAttempt).findBy({ organization_id: org }),
      evidence: await independent.getRepository(PaymentProviderObservation).findBy({ organization_id: org }),
      events: await independent.getRepository(OutboxEntity).findBy({ correlationId: invoice.id }),
    });

    const writer = randomUUID();
    const childAuthority = syntheticChildAuthority(supervisor, writer);
    const child = fork(join(__dirname, '__fixtures__/provider-crash-child.ts'), [phase, payment.id], {
      execArgv: ['-r', 'ts-node/register/transpile-only'], stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: { ...process.env, B1_CHILD_PUBLIC_AUTHORITY: childAuthority.environment },
    });
    supervisor.registerChild(writer, child);
    let childError = '';
    child.stderr?.on('data', data => { childError += String(data); });
    const events: string[] = [];
    const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      child.on('message', (message: { event: string; message?: string }) => {
        if (message.event === 'authority-request') {
          const request = message as Parameters<typeof childAuthority.respond>[0];
          void childAuthority.respond(request).then(answer => {
            if (child.connected) child.send(answer);
          }).catch(error => {
            childError += String(error);
            child.kill('SIGKILL');
          });
          return;
        }
        events.push(message.event);
        if (message.event === 'intent-boundary' || message.event === 'error') {
          if (message.message) childError += message.message;
          if (verifyRecovery && message.event === 'intent-boundary') {
            void (async () => {
              const live = await committedSnapshot();
              expect(live.operation.state).toBe('intent_recorded');
              expect(await dispatcher.recoverIntent(payment)).toBe(false);
              expect(await committedSnapshot()).toEqual(live);
            })().catch(error => { childError += String(error); }).finally(() => child.kill('SIGKILL'));
          } else {
            child.kill('SIGKILL');
          }
        }
      });
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    const timeout = setTimeout(() => child.kill('SIGKILL'), verifyRecovery ? 35_000 : 15_000);
    try {
      const result = await exit;
      if (childError) throw new Error(childError);
      expect(result).toEqual({ code: null, signal: 'SIGKILL' });
      expect(events).toEqual(['intent-boundary']);
    } finally {
      clearTimeout(timeout);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }

    const committed = await independent.getRepository(PaymentProviderOperation).findOneByOrFail({
      payment_id: payment.id, organization_id: org,
    });
    const acquired = phase === 'after-commit';
    expect(committed.state).toBe(acquired ? 'intent_recorded' : 'prepared');
    expect(await independent.getRepository(PaymentDispatchAttempt).countBy({
      provider_operation_id: committed.id, organization_id: org,
    })).toBe(acquired ? 1 : 0);
    const request = { payment, paymentMethod, currency: 'USD' };
    await dispatcher.dispatch(request, async () => undefined);
    await dispatcher.dispatch(request, async () => undefined);
    expect(charge).toHaveBeenCalledTimes(acquired ? 0 : 1);
    expect((await independent.getRepository(Payment).findOneByOrFail({ id: payment.id })).status).toBe('pending');

    if (!verifyRecovery) return;
    const before = await committedSnapshot();
    expect(before.attempts).toHaveLength(1);
    const invalidProof = new ProviderDispatchService(source, config, {
      isConfigured: true, charge, attempt: charge, refund: charge,
    }, supervisor.service(undefined, { recoveryLifetime: 300_001 }));
    expect(await invalidProof.recoverIntent(payment)).toBe(false);
    const signed = supervisor.authority();
    const wrongAttemptScope = new ProviderDispatchService(source, config, {
      isConfigured: true, charge, attempt: charge, refund: charge,
    }, ProviderRestoreAdmissionService.forAuthority({
      ...signed,
      proof: scope => signed.proof({ ...scope, attemptId: randomUUID() }),
    }));
    expect(await wrongAttemptScope.recoverIntent(payment)).toBe(false);
    expect(await dispatcher.recoverIntent(payment, {
      database: 'different-staged-incarnation',
      operationId: before.operation.id,
      generation: before.operation.ownership_generation,
    })).toBe(false);
    expect(await committedSnapshot()).toEqual(before);
    // A real file at the intended directory path makes durable staging fail.
    await writeFile(incidentDirectory!, 'synthetic storage outage', { flag: 'wx' });
    await dispatcher.observeRecovery(intake(), 100);
    expect(await committedSnapshot()).toEqual(before);
    expect(await readFile(incidentDirectory!, 'utf8')).toBe('synthetic storage outage');
    await unlink(incidentDirectory!);
    await dispatcher.observeRecovery(intake(), 100);
    const after = await committedSnapshot();
    expect(after).toEqual({
      ...before,
      operation: { ...before.operation, state: 'observed_ambiguous', lease_expires_at: null },
    });
    expect(await dispatcher.recoverIntent(payment)).toBe(false);
    await dispatcher.dispatch(request, async () => undefined);
    expect(charge).toHaveBeenCalledTimes(0);
    const paymentRoutes = () => routes.filter(route => route.paymentId === payment.id);
    expect(paymentRoutes()).toEqual([
      { recipient: 'B1-SYNTHETIC-FINANCE-OPS', kind: 'stranded_intent', paymentId: payment.id },
      { recipient: 'B1-SYNTHETIC-PLATFORM-ONCALL', kind: 'delivery_failed', paymentId: payment.id },
      { recipient: 'B1-SYNTHETIC-FINANCE-OPS', kind: 'committed_ambiguity', paymentId: payment.id },
    ]);

    now += 30_000;
    acceptStranded = true;
    await Promise.all([dispatcher.observeRecovery(intake(), 100), dispatcher.observeRecovery(intake(), 100)]);
    await dispatcher.observeRecovery(intake(), 100);
    expect(paymentRoutes().filter(route => route.kind === 'stranded_intent')).toHaveLength(2);
    const incidents = await readdir(incidentDirectory!);
    const folders = await Promise.all(incidents.map(async name => {
      const folder = join(incidentDirectory!, name);
      return { folder, identity: JSON.parse(await readFile(join(folder, 'incident'), 'utf8')) };
    }));
    const matching = folders.filter(folder => folder.identity.paymentId === payment.id);
    expect(matching).toHaveLength(1);
    for (const kind of ['stranded_intent', 'committed_ambiguity']) {
      expect(JSON.parse(await readFile(join(matching[0].folder, kind + '-ack'), 'utf8'))).toEqual({
        recipient: 'B1-SYNTHETIC-FINANCE-OPS', kind,
      });
    }
    expect(await committedSnapshot()).toEqual(after);
  }

  it.each(['before-commit', 'after-commit'])('kills a real child at the %s boundary', phase => exerciseCrash(phase), 30_000);

  it('B1 correction verifies the registered writer exit and retains both durable incident observations',
    () => exerciseCrash('after-commit', true), 75_000);
});
