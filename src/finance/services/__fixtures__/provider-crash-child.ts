import type { ChildProcess } from 'node:child_process';
import { ConfigService } from '@nestjs/config';
import { createHash, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { link, mkdir, open, readdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, EntityManager, MigrationExecutor } from 'typeorm';
import Stripe from 'stripe';
import { WebhookEvent } from '../../entities/webhook-event.entity';
import { GatewayWebhookService } from '../gateway-webhook.service';
import { AppDataSource } from '../../../data-source';
import { Payment } from '../../entities/payment.entity';
import { PaymentMethod } from '../../entities/payment-method.entity';
import { UnavailablePaymentGateway } from '../payment-gateway.port';
import { ProviderDispatchService } from '../provider-dispatch.service';
import type { ProviderNamespace } from '../../provider-identity';
import {
  AdmissionReceipt, ProviderHealthSignal, ProviderIncidentIntake, ProviderRestoreAdmissionService, RecoveryAuthority, RecoveryObservation,
  RecoveryProof, RegisteredAttempt, SignedClaim,
} from '../provider-restore-admission.service';

const phase = process.argv[2];

class InterruptedDispatch extends ProviderDispatchService {
  protected runIntent<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    if (phase === 'before-commit') {
      return super.runIntent(async manager => {
        const capability = await work(manager);
        if (!capability) throw new Error('Child acquired no intent');
        await barrier();
        return capability;
      });
    }
    return super.runIntent(work).then(async capability => {
      if (!capability) throw new Error('Child acquired no intent');
      await barrier();
      return capability;
    });
  }
}

function barrier(): Promise<never> {
  process.send?.({ event: 'intent-boundary', phase });
  return new Promise(() => undefined);
}

async function main() {
  if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_DATABASE !== 'wp04c1b_b1' ||
      !['before-commit', 'after-commit'].includes(phase) || !process.send) {
    throw new Error('Crash fixture requires the owned B1 database and parent IPC');
  }
  const source = await new DataSource(AppDataSource.options).initialize();
  const payment = await source.getRepository(Payment).findOneByOrFail({ id: process.argv[3] });
  const paymentMethod = await source.getRepository(PaymentMethod).findOneByOrFail({
    organization_id: payment.organization_id, member_id: payment.member_id, is_default: true,
  });
  const gateway = {
    ...new UnavailablePaymentGateway(),
    isConfigured: true,
    charge: async () => {
      process.send?.({ event: 'unexpected-dispatch' });
      throw new Error('The child must die before the dispatch boundary');
    },
    attempt: async () => { throw new Error('Unexpected attempt'); },
    refund: async () => { throw new Error('Unexpected refund'); },
  };
  const config = new ConfigService({ STRIPE_ACCOUNT_ID: 'acct_child_fixture', STRIPE_ENVIRONMENT: 'test' });
  const authority = await childAuthority();
  const dispatcher = new InterruptedDispatch(source, config, gateway, ProviderRestoreAdmissionService.forAuthority(authority));
  await dispatcher.dispatch({ payment, paymentMethod, currency: 'USD' }, async () => undefined);
  await source.destroy();
  throw new Error('Crash fixture unexpectedly reached completion');
}

type AuthorityMessage = {
  event: 'authority-request'; id: string; command: 'obtain' | 'isCurrent' | 'bind' | 'register'; args: unknown[];
};

type ChildAuthorityBootstrap = Pick<RecoveryAuthority, 'issuer' | 'audience' | 'deployment' | 'writer'> & {
  admissionKey: string; recoveryKey: string;
};

async function childAuthority(): Promise<RecoveryAuthority> {
  const encoded = process.env.B1_CHILD_PUBLIC_AUTHORITY;
  if (!encoded || !process.send) throw new Error('Missing external authority on the owned child IPC channel');
  const bootstrap = JSON.parse(encoded) as ChildAuthorityBootstrap;
  function request<T>(command: AuthorityMessage['command'], ...args: unknown[]): Promise<T> {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      function answer(message: { event: string; id: string; answer: T; error?: boolean }) {
        if (message.event !== 'authority-response' || message.id !== id) return;
        process.off('message', answer);
        if (message.error) reject(new Error('Synthetic control-plane request rejected'));
        else resolve(message.answer);
      }
      process.on('message', answer);
      process.send?.({ event: 'authority-request', id, command, args });
    });
  }
  return {
    ...bootstrap, admissionKey: createPublicKey(bootstrap.admissionKey), recoveryKey: createPublicKey(bootstrap.recoveryKey),
    obtain: namespace => request('obtain', namespace),
    isCurrent: receipt => request('isCurrent', receipt),
    isBound: async (manager, deployment, database) => {
      if (!manager.queryRunner?.isTransactionActive) return false;
      const [witness]: BackendWitness[] = await manager.query(READ_BACKEND);
      return request('bind', deployment, database, witness);
    },
    register: attempt => request('register', attempt),
    proof: async () => undefined,
    confirms: async () => false,
  };
}

export function syntheticChildAuthority(supervisor: SyntheticProviderSupervisor, writer: string) {
  const authority = supervisor.authority(writer);
  return {
    environment: JSON.stringify({
      writer, issuer: authority.issuer, audience: authority.audience, deployment: authority.deployment,
      admissionKey: authority.admissionKey.export({ type: 'spki', format: 'pem' }),
      recoveryKey: authority.recoveryKey.export({ type: 'spki', format: 'pem' }),
    }),
    async respond(message: AuthorityMessage) {
      const [first, second, third] = message.args;
      const answer = await (async () => {
        switch (message.command) {
          case 'obtain': return authority.obtain(first as ProviderNamespace);
          case 'isCurrent': return authority.isCurrent(first as AdmissionReceipt);
          case 'bind': return first === authority.deployment &&
            await supervisor.authenticateWitness(third as BackendWitness, second as string);
          case 'register': return authority.register(first as RegisteredAttempt);
        }
      })();
      return { event: 'authority-response', id: message.id, answer };
    },
  };
}

export async function receiveSyntheticWebhook(
  source: DataSource, payload: { id: string; type: string; data: object },
): Promise<WebhookEvent> {
  if (process.env.DB_HOST !== '127.0.0.1' || process.env.RUN_DB_INTEGRATION !== '1') {
    throw new Error('The synthetic webhook receipt requires the isolated B1 fixture');
  }
  const configuration = new ConfigService({
    STRIPE_SECRET_KEY: 'sk_test_synthetic', STRIPE_WEBHOOK_SECRET: 'whsec_b1_fixture',
  });
  const repository = source.getRepository(WebhookEvent);
  const webhook = new GatewayWebhookService(configuration, repository);
  const body = JSON.stringify(payload);
  const stripe = new Stripe('sk_test_synthetic');
  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_b1_fixture' });
  await webhook.receive(Buffer.from(body), signature);
  return repository.findOneByOrFail({ provider_event_id: payload.id });
}

const providerEvidenceMigration = 'AddProviderInteractionEvidence1798000000003';

function historicalFixtureOptions(source: DataSource) {
  const options = source.options;
  if (options.type !== 'postgres' || options.host !== '127.0.0.1' ||
      process.env.RUN_DB_INTEGRATION !== '1' ||
      !/^gym_(?:test|scratch)_[a-z0-9_]+$/.test(options.database ?? '')) {
    throw new Error('Historical fixture requires a named disposable loopback PostgreSQL database');
  }
  return options;
}

/** Initialize a scratch connection and provision the real pre-66 schema when empty. */
export async function preparePre66History(source: DataSource): Promise<void> {
  const options = historicalFixtureOptions(source);
  await source.initialize();
  const executor = new MigrationExecutor(source);
  const migrations = await executor.getAllMigrations();
  if (migrations[65]?.name !== providerEvidenceMigration) {
    throw new Error('Expected the sealed provider-evidence migration at position 66');
  }
  const seedMigrations = migrations.slice(0, 65);
  const executed = await executor.getExecutedMigrations();
  if (executed.length === 65 && seedMigrations.every(migration => executed.some(row => row.name === migration.name))) {
    return;
  }
  const [{ empty }] = await source.query(
    "SELECT NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')) AS empty",
  ) as { empty: boolean }[];
  if (!empty) {
    throw new Error('Historical fixture requires an empty scratch database or exactly the 65 pre-66 migrations');
  }
  const historicalSource = new DataSource({
    ...options,
    migrations: seedMigrations.map(migration => migration.instance!.constructor),
  });
  await historicalSource.initialize();
  try {
    const applied = await historicalSource.runMigrations();
    if (applied.length !== 65 || applied.some((row, index) => row.name !== seedMigrations[index].name)) {
      throw new Error('Historical fixture did not provision exactly the 65 pre-66 migrations');
    }
  } finally {
    await historicalSource.destroy();
  }
}

/** Seed historical rows before migration 66, then replay the full published tail. */
export async function seedPre66History<T>(source: DataSource, seed: () => Promise<T>): Promise<T> {
  historicalFixtureOptions(source);
  const executor = new MigrationExecutor(source);
  const executed = await executor.getExecutedMigrations();
  if (executed.length !== 65) {
    throw new Error('Historical fixture requires an owned loopback database with exactly 65 migrations');
  }
  const pending = await executor.getPendingMigrations();
  if (pending[0]?.name !== providerEvidenceMigration) {
    throw new Error('Historical fixture requires sealed migration 66 as the first pending migration');
  }
  if (process.env.CI_HISTORICAL_FINANCE === '1') {
    console.info(`historical_finance_seed_database=${source.options.database} applied=${executed.length}`);
  }
  const rows = await seed();
  const applied = await executor.executePendingMigrations();
  if (applied.length !== pending.length || applied.some((row, index) => row.name !== pending[index].name)) {
    throw new Error('Historical fixture did not replay sealed migration 66 and the published tail in order');
  }
  if (process.env.CI_HISTORICAL_FINANCE === '1') {
    console.info(`historical_finance_tail=${applied.map(migration => migration.name).join(',')}`);
  }
  return rows;
}

interface BackendWitness {
  cluster: string;
  address: string;
  port: number;
  database: string;
  database_oid: number;
  pid: number;
  started: string;
}

const READ_BACKEND = `
  SELECT (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS cluster,
    pg_catalog.host(pg_catalog.inet_server_addr()) AS address, pg_catalog.inet_server_port() AS port,
    pg_catalog.current_database() AS database, activity.datid::int AS database_oid,
    activity.pid, activity.backend_start::text AS started
  FROM pg_catalog.pg_stat_activity activity WHERE activity.pid = pg_catalog.pg_backend_pid()
`;

function incarnation(witness: BackendWitness): string {
  return createHash('sha256').update(JSON.stringify([
    witness.cluster, witness.address, witness.port, witness.database_oid, witness.database,
  ])).digest('hex');
}

function signed<T>(claim: T, key: ReturnType<typeof generateKeyPairSync>['privateKey']): SignedClaim<T> {
  return { claim, signature: sign(null, Buffer.from(JSON.stringify(claim)), key).toString('base64url') };
}

type SyntheticTiming = { admissionLifetime?: number; admissionAge?: number; recoveryLifetime?: number };

export class SyntheticProviderSupervisor {
  private readonly admissionKeys = generateKeyPairSync('ed25519');
  private readonly recoveryKeys = generateKeyPairSync('ed25519');
  private epoch = 1;
  private enabled = true;
  private readonly deployment = randomUUID();
  private readonly children = new Map<string, ChildProcess>();
  private readonly fencedWriters = new Set<string>();

  private constructor(
    private readonly observer: DataSource, readonly database: string, private readonly stateDirectory: string,
  ) {}

  static async start(observer: DataSource, stateDirectory: string): Promise<SyntheticProviderSupervisor> {
    const [backend]: BackendWitness[] = await observer.query(READ_BACKEND);
    if (!backend || process.env.DB_HOST !== '127.0.0.1' || process.env.RUN_DB_INTEGRATION !== '1') {
      throw new Error('Synthetic authority requires an explicitly owned loopback PostgreSQL test');
    }
    await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
    return new SyntheticProviderSupervisor(observer, incarnation(backend), stateDirectory);
  }

  setAdmission(enabled: boolean) {
    this.epoch += 1;
    this.enabled = enabled;
  }

  /** Register the live child on the parent-owned channel before handling any of its claims. */
  registerChild(writer: string, child: ChildProcess): void {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null ||
        this.children.has(writer) || [...this.children.values()].includes(child)) {
      throw new Error('Writer must be paired with its own live child exactly once');
    }
    this.children.set(writer, child);
    child.once('exit', () => {
      if (this.children.get(writer) === child) this.fencedWriters.add(writer);
    });
  }

  async bind(manager: EntityManager, database: string): Promise<boolean> {
    if (!manager.queryRunner?.isTransactionActive || database !== this.database) return false;
    const [connection]: BackendWitness[] = await manager.query(READ_BACKEND);
    return await this.authenticateWitness(connection, database);
  }

  async authenticateWitness(connection: BackendWitness, database: string): Promise<boolean> {
    if (!connection || database !== this.database || incarnation(connection) !== this.database) return false;
    const [{ observed }]: { observed: boolean }[] = await this.observer.query(`
      SELECT EXISTS (
        SELECT 1 FROM pg_catalog.pg_stat_activity
        WHERE pid = $1 AND datid = $2 AND datname = $3
          AND backend_start = $4::timestamptz
      ) AS observed
    `, [connection.pid, connection.database_oid, connection.database, connection.started]);
    return observed;
  }

  authority(writer: string = randomUUID(), timing: SyntheticTiming = {}): RecoveryAuthority {
    return {
      issuer: 'isolated-b1-supervisor', audience: 'wp04c1b-provider-dispatch', writer,
      deployment: this.deployment, admissionKey: this.admissionKeys.publicKey, recoveryKey: this.recoveryKeys.publicKey,
      obtain: async namespace => this.enabled && !this.fencedWriters.has(writer) ? this.admit(writer, namespace, timing) : undefined,
      isCurrent: async receipt => this.enabled && receipt.epoch === this.epoch && !this.fencedWriters.has(writer) &&
        receipt.database === this.database && receipt.writer === writer,
      isBound: async (manager, deployment, database) =>
        deployment === this.deployment && await this.bind(manager, database),
      register: async attempt => {
        if (!this.enabled || this.fencedWriters.has(writer) || attempt.writer !== writer ||
            attempt.database !== this.database || attempt.deployment !== this.deployment) return false;
        const path = join(this.stateDirectory, 'attempt-' + key(attempt.attemptId));
        await publish(path, attempt);
        const record = await readJson<RegisteredAttempt>(path);
        return JSON.stringify(record) === JSON.stringify(attempt);
      },
      proof: async attempt => {
        const registered = await readJson<RegisteredAttempt>(join(this.stateDirectory, 'attempt-' + key(attempt.attemptId)));
        if (!registered || !this.fencedWriters.has(registered.writer)) return undefined;
        const issuedAt = Date.now();
        const proof: RecoveryProof = {
          ...registered, version: 1, issuer: 'isolated-b1-supervisor', audience: 'wp04c1b-provider-dispatch',
          id: randomUUID(), purpose: 'provider-intent-recovery', method: 'fenced', issuedAt,
          expiresAt: issuedAt + (timing.recoveryLifetime ?? 300_000),
        };
        return signed(proof, this.recoveryKeys.privateKey);
      },
      confirms: async proof => {
        const registered = await readJson<RegisteredAttempt>(join(this.stateDirectory, 'attempt-' + key(proof.attemptId)));
        return !!registered && Object.entries(registered).every(([k, v]) => proof[k as keyof RegisteredAttempt] === v) &&
          proof.method === 'fenced' && this.fencedWriters.has(registered.writer);
      },
    };
  }

  service(writer?: string, timing?: SyntheticTiming) {
    return ProviderRestoreAdmissionService.forAuthority(this.authority(writer, timing));
  }

  private admit(writer: string, namespace: ProviderNamespace, timing: SyntheticTiming): SignedClaim<AdmissionReceipt> {
    const issuedAt = Date.now() - (timing.admissionAge ?? 0);
    return signed({
      ...namespace, version: 1, issuer: 'isolated-b1-supervisor', audience: 'wp04c1b-provider-dispatch',
      id: randomUUID(), purpose: 'provider-dispatch', deployment: this.deployment, database: this.database,
      writer, epoch: this.epoch, issuedAt, expiresAt: issuedAt + (timing.admissionLifetime ?? 60_000),
    }, this.admissionKeys.privateKey);
  }
}

function key(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function readJson<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

async function syncDirectory(path: string): Promise<void> {
  const directory = await open(path, 'r');
  try { await directory.sync(); } finally { await directory.close(); }
}

async function publish<T>(path: string, value: T): Promise<boolean> {
  const scratch = path + '.' + randomUUID() + '.pending';
  const file = await open(scratch, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify(value));
    await file.sync();
  } finally {
    await file.close();
  }
  try {
    let created = true;
    try {
      await link(scratch, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      created = false;
    }
    await syncDirectory(join(path, '..'));
    return created;
  } finally {
    await unlink(scratch);
  }
}

const FINANCE_RECIPIENT = 'B1-SYNTHETIC-FINANCE-OPS';
const PLATFORM_RECIPIENT = 'B1-SYNTHETIC-PLATFORM-ONCALL';

const OBSERVATION_KINDS = ['stranded_intent', 'committed_ambiguity', 'blocked_prepared'] as const;

export class SyntheticIncidentIntake implements ProviderIncidentIntake {
  private retryCursor?: string;

  constructor(
    private readonly supervisor: SyntheticProviderSupervisor, private readonly directory: string,
    private readonly now: () => number,
    private readonly accept: (recipient: string, observation: RecoveryObservation | ProviderHealthSignal) => Promise<boolean>,
  ) {}

  async identify(manager: EntityManager): Promise<string | undefined> {
    return await this.supervisor.bind(manager, this.supervisor.database) ? this.supervisor.database : undefined;
  }

  async observe(observation: RecoveryObservation): Promise<'acknowledged' | 'deferred' | 'failed'> {
    const { database, organizationId, paymentId, operationId, generation, kind } = observation;
    const incident = { database, organizationId, paymentId, operationId, generation };
    const directory = join(this.directory, key(incident));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const ackPath = join(directory, kind + '-ack');
    const acknowledged = () => readJson<{ recipient: string; kind: string }>(ackPath);
    const prior = await acknowledged();
    if (prior) return prior.recipient === FINANCE_RECIPIENT && prior.kind === kind ? 'acknowledged' : 'failed';
    const attempts = (await readdir(directory)).filter(name => new RegExp('^' + kind + '-attempt-[0-9]+$').test(name));
    const previous = attempts.reduce((last, name) => Math.max(last, Number(name.split('-').at(-1))), 0);
    const attempt = (number: number) => join(directory, kind + '-attempt-' + number);
    const before = previous > 0 ? await readJson<{ retryAt: number }>(attempt(previous)) : undefined;
    // Any prior attempt was published only after the observation and its parent were synced.
    if (!before) {
      await Promise.all([
        publish(join(directory, 'incident'), incident),
        publish(join(directory, kind + '-observation'), { ...incident, kind }),
      ]);
      await syncDirectory(this.directory);
    }
    const now = this.now();
    if (before && before.retryAt > now) return 'deferred';
    const retryAt = now + 1000 * Math.pow(2, Math.min(previous, 10));
    if (!await publish(attempt(previous + 1), { recipient: FINANCE_RECIPIENT, kind, retryAt })) return 'deferred';
    try {
      if (!await this.accept(FINANCE_RECIPIENT, observation)) return 'failed';
    } catch {
      return 'failed';
    }
    await publish(ackPath, { recipient: FINANCE_RECIPIENT, kind });
    const durable = await acknowledged();
    return durable?.recipient === FINANCE_RECIPIENT && durable.kind === kind ? 'acknowledged' : 'failed';
  }

  async retryPending(database: string, limit: number): Promise<RecoveryObservation[]> {
    if (limit <= 0) return [];
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const entries = (await readdir(this.directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && /^[a-f0-9]{64}$/.test(entry.name))
      .map(entry => entry.name)
      .sort();
    const after = entries.filter(name => !this.retryCursor || name > this.retryCursor);
    const batch = (after.length ? after : entries).slice(0, limit);
    this.retryCursor = batch.at(-1);
    const failures: RecoveryObservation[] = [];
    for (const name of batch) {
      const folder = join(this.directory, name);
      for (const kind of OBSERVATION_KINDS) {
        const pending = await readJson<RecoveryObservation>(join(folder, kind + '-observation'));
        if (pending?.database !== database || await readJson(join(folder, kind + '-ack'))) continue;
        if (await this.observe(pending) === 'failed') failures.push(pending);
      }
    }
    return failures;
  }

  async health(signal: ProviderHealthSignal): Promise<void> {
    const { code, database, organizationId, paymentId, operationId, generation } = signal;
    const identity = { database, organizationId, paymentId, operationId, generation };
    const directory = join(this.directory, key(identity));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const type = code === 'delivery_failed' ? 'delivery-health' : code + '-health';
    const health = join(directory, type);
    const acknowledgement = health + '-ack';
    if (await readJson(acknowledgement)) return;
    const previous = (await readdir(directory)).filter(name => new RegExp('^' + type + '-attempt-[0-9]+$').test(name))
      .reduce((last, name) => Math.max(last, Number(name.split('-').at(-1))), 0);
    const attempt = (number: number) => health + '-attempt-' + number;
    const priorAttempt = previous > 0 ? await readJson<{ retryAt: number }>(attempt(previous)) : undefined;
    const now = this.now();
    if (priorAttempt && priorAttempt.retryAt > now) return;
    if (!priorAttempt) {
      await publish(health, { recipient: PLATFORM_RECIPIENT, ...signal });
      await syncDirectory(this.directory);
    }
    if (!await publish(attempt(previous + 1), { retryAt: now + 1000 * Math.pow(2, Math.min(previous, 10)) })) return;
    if (await this.accept(PLATFORM_RECIPIENT, signal)) {
      await publish(acknowledgement, { recipient: PLATFORM_RECIPIENT });
    }
  }
}

if (require.main === module) {
  void main().catch(error => {
    process.send?.({ event: 'error', message: String(error) });
    process.exitCode = 1;
    process.disconnect?.();
  });
}

