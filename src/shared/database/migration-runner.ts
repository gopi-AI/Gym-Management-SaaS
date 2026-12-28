import { DataSource, Migration, MigrationExecutor, QueryRunner } from 'typeorm';

const lockKey = [0x47594d53, 39]; // Reserved Gym SaaS migration key in the two-int namespace.
const lockDeadline = '2000ms';
const ddlLockDeadline = '5000ms';
const ddlDeadline = '120000ms';

type Outcome = 'configuration' | 'busy' | 'connection' | 'lock-timeout'
  | 'ddl' | 'ledger' | 'uncertain-commit' | 'cleanup';

export class MigrationRunnerError extends Error {
  constructor(readonly outcome: Outcome, detail: string) {
    super(`[migration:${outcome}] ${detail}`);
  }
}

type Direction = 'apply' | 'revert';
type Options = Parameters<DataSource['runMigrations']>[0];
// TypeORM 0.3.31 calls the pg-pool release callback with the supplied error,
// removing that physical connection instead of making it available again.
type PostgresRunner = QueryRunner & { releasePostgresConnection(error: Error): Promise<void> };
type Settings = { statement: string; lock: string };

function detail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sqlState(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}

function ledgerKeys(migrations: Migration[]) {
  return migrations.map(({ name, timestamp }) => [name, timestamp]);
}

function reconcile(expected: Migration[], applied: Migration[]) {
  const expectedByName = new Map(expected.map(migration => [migration.name, migration.timestamp]));
  const seen = new Set<string>();
  for (const row of applied) {
    if (seen.has(row.name) || expectedByName.get(row.name) !== row.timestamp) {
      throw new MigrationRunnerError('ledger', `Unexpected or duplicate ledger identity ${row.name}`);
    }
    seen.add(row.name);
  }
  return expected.filter(migration => !seen.has(migration.name));
}

function verifyLedger(before: Migration[], added: Migration[], actual: Migration[]): void {
  if (JSON.stringify(ledgerKeys([...before, ...added])) !== JSON.stringify(ledgerKeys(actual))
      || before.some((row, index) => row.id !== actual[index]?.id)) {
    throw new MigrationRunnerError('ledger', 'Ledger differs from the expected migration result');
  }
}

async function setDeadlines(runner: QueryRunner, statement: string, lock: string): Promise<void> {
  await runner.query("SELECT set_config('statement_timeout', $1, false), set_config('lock_timeout', $2, false)", [statement, lock]);
}

async function assertOwner(runner: QueryRunner, pid: number): Promise<void> {
  const [row] = await runner.query(
    `SELECT pg_backend_pid() = $3::integer AND EXISTS (
       SELECT FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()
       AND classid = $1::oid AND objid = $2::oid AND objsubid = 2 AND granted
     ) AS owns_lock`, [...lockKey, pid]);
  if (!row.owns_lock) {
    throw new MigrationRunnerError('connection', 'Migration advisory lock is absent from its original backend');
  }
}

async function unlock(runner: QueryRunner, pid: number): Promise<void> {
  const [row] = await runner.query(
    `SELECT CASE WHEN pg_backend_pid() = $3::integer
       THEN pg_advisory_unlock($1::integer, $2::integer) ELSE false END AS released`, [...lockKey, pid]);
  if (!row.released) throw new Error('Migration advisory unlock was not confirmed');
  const [remaining] = await runner.query(
    `SELECT pg_backend_pid() = $3::integer AND NOT EXISTS (
       SELECT FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()
       AND classid = $1::oid AND objid = $2::oid AND objsubid = 2 AND granted
     ) AS cleared`, [...lockKey, pid]);
  if (!remaining.cleared) throw new Error('Migration advisory lock remains held or backend identity changed');
}

async function sealTransaction(
  runner: QueryRunner,
  executor: MigrationExecutor,
  direction: Direction,
  installUuidExtension: boolean,
  pid: number,
  expectedRevert?: string,
): Promise<Migration[]> {
  try {
    await runner.startTransaction();
    await assertOwner(runner, pid);
    const before = (await executor.getExecutedMigrations()).reverse();
    const pending = reconcile(await executor.getAllMigrations(), before);
    if (direction === 'revert' && before.at(-1)?.name !== expectedRevert) {
      throw new MigrationRunnerError('ledger', `Expected ${expectedRevert} to be the last applied migration`);
    }

    let applied: Migration[] = [];
    if (direction === 'apply') {
      if (installUuidExtension) await runner.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
      applied = await executor.executePendingMigrations();
      verifyLedger([], pending, applied);
    } else if (before.length) {
      await executor.undoLastMigration();
    }
    const retained = direction === 'revert' ? before.slice(0, -1) : before;
    const written = (await executor.getExecutedMigrations()).reverse();
    verifyLedger(retained, applied, written);
    await assertOwner(runner, pid);
    try {
      await runner.commitTransaction();
    } catch (error) {
      throw new MigrationRunnerError('uncertain-commit', `COMMIT acknowledgement failed. Reconcile the ledger and release identity before retrying. ${detail(error)}`);
    }
    try {
      await assertOwner(runner, pid);
      const committed = (await executor.getExecutedMigrations()).reverse();
      verifyLedger(written, [], committed);
    } catch (error) {
      if (error instanceof MigrationRunnerError && error.outcome === 'ledger') throw error;
      throw new MigrationRunnerError('uncertain-commit', `COMMIT was acknowledged but final ledger verification failed. Reconcile the ledger and release identity before retrying. ${detail(error)}`);
    }
    return applied;
  } catch (error) {
    if (error instanceof MigrationRunnerError) throw error;
    const state = String(sqlState(error) ?? '');
    if (runner.isReleased || /^08|^57P0[123]$|^E(CONN|PIPE)/.test(state)) {
      throw new MigrationRunnerError('connection', detail(error));
    }
    throw new MigrationRunnerError('ddl', detail(error));
  }
}

async function runGuarded(source: DataSource, direction: Direction, installUuidExtension: boolean, expectedRevert?: string) {
  const runner = source.createQueryRunner('master') as PostgresRunner;
  if (typeof runner.releasePostgresConnection !== 'function') {
    throw new MigrationRunnerError('configuration', 'The PostgreSQL QueryRunner does not support physical session discard');
  }
  let settings: Settings | undefined;
  let pid: number | undefined;
  let discard = false;
  let failure: MigrationRunnerError | undefined;
  let applied: Migration[] = [];
  try {
    try {
      await runner.connect();
      const [previous] = await runner.query("SELECT current_setting('statement_timeout') AS statement, current_setting('lock_timeout') AS lock");
      settings = previous;
      await setDeadlines(runner, lockDeadline, lockDeadline);
      const [result]: [{ pid: number; acquired: boolean }] = await runner.query(
        'SELECT pg_backend_pid() AS pid, pg_try_advisory_lock($1::integer, $2::integer) AS acquired', lockKey);
      if (!result.acquired) throw new MigrationRunnerError('busy', 'Another migration runner owns this database');
      pid = result.pid;
      await assertOwner(runner, result.pid);
    } catch (error) {
      if (error instanceof MigrationRunnerError && error.outcome === 'busy') throw error;
      discard = true;
      const timedOut = sqlState(error) === '57014' || sqlState(error) === '55P03';
      throw new MigrationRunnerError(timedOut ? 'lock-timeout' : 'connection', detail(error));
    }
    await setDeadlines(runner, ddlDeadline, ddlLockDeadline);
    applied = await sealTransaction(runner, new MigrationExecutor(source, runner), direction, installUuidExtension, pid, expectedRevert);
  } catch (error) {
    failure = error instanceof MigrationRunnerError ? error : new MigrationRunnerError('connection', detail(error));
  }
  let cleanupFailure: unknown;
  try {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    if (pid !== undefined) await unlock(runner, pid);
    if (settings && !discard) await setDeadlines(runner, settings.statement, settings.lock);
  } catch (error) {
    discard = true;
    cleanupFailure = error;
  }
  try {
    if (discard) await runner.releasePostgresConnection(new Error('Unsafe migration session'));
    else await runner.release();
  } catch (error) {
    cleanupFailure ??= error;
  }
  if (failure) {
    if (cleanupFailure) {
      console.error(`[migration:cleanup] Session cleanup failed. ${detail(cleanupFailure)}`);
    }
    throw failure;
  }
  if (cleanupFailure) throw new MigrationRunnerError('cleanup', detail(cleanupFailure));
  return applied;
}

export class GuardedMigrationDataSource extends DataSource {
  private installUuidExtension = true;

  async initialize(): Promise<this> {
    if (this.options.type !== 'postgres' || this.options.synchronize || this.options.dropSchema) {
      throw new MigrationRunnerError('configuration', 'The migration data source requires PostgreSQL with schema synchronization and drop disabled');
    }
    // The driver can create extensions from initialize(), outside the migration QueryRunner.
    // Preserve the caller's options for historical fixtures that copy them onto their own data sources.
    const installExtensions = this.options.installExtensions;
    this.installUuidExtension = installExtensions !== false;
    this.setOptions({ installExtensions: false });
    try {
      await super.initialize();
      return this;
    } finally {
      this.setOptions({ installExtensions });
    }
  }

  async runMigrations(options?: Options): Promise<Migration[]> {
    return this.migrate('apply', options);
  }

  async undoLastMigration(options?: Options): Promise<void> {
    await this.migrate('revert', options);
  }

  private async migrate(direction: Direction, options?: Options): Promise<Migration[]> {
    if (!this.isInitialized || options?.fake
      || (options?.transaction ?? this.options.migrationsTransactionMode ?? 'all') !== 'all') {
      throw new MigrationRunnerError('configuration', 'Use an initialized data source in transaction-all mode without faking migrations');
    }
    if (process.env.NODE_ENV === 'production' && process.env.MIGRATION_SESSION_MODE !== 'direct') {
      throw new MigrationRunnerError('configuration', 'Set MIGRATION_SESSION_MODE=direct only for a verified direct PostgreSQL migration endpoint');
    }
    const expectedRevert = process.env.MIGRATION_EXPECT_REVERT;
    if (direction === 'revert' && !expectedRevert) {
      throw new MigrationRunnerError('configuration', 'Reconcile status against the intended release and supply the expected last migration to revert');
    }
    return runGuarded(this, direction, this.installUuidExtension, expectedRevert);
  }

  async migrationReadiness() {
    const runner = this.createQueryRunner('master');
    try {
      const executor = new MigrationExecutor(this, runner);
      const [{ database }] = await runner.query('SELECT current_database() AS database');
      const expected = await executor.getAllMigrations();
      const applied = (await executor.getExecutedMigrations()).reverse();
      const pending = reconcile(expected, applied);
      return {
        database, ready: pending.length === 0,
        applied: applied.map(({ id, name, timestamp }) => ({ id, name, timestamp })),
        pending: pending.map(({ name, timestamp }) => ({ name, timestamp })),
      };
    } finally {
      await runner.release();
    }
  }

  async showMigrations(): Promise<boolean> {
    const state = await this.migrationReadiness();
    for (const migration of state.applied) this.logger.logSchemaBuild(`[X] ${migration.id} ${migration.name}`);
    for (const migration of state.pending) this.logger.logSchemaBuild(`[ ] ${migration.name}`);
    return !state.ready;
  }
}
