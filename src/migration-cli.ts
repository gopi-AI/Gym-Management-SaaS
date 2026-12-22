import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppDataSource } from './data-source';
import { MigrationRunnerError } from './shared/database/migration-runner';

const exitCodes = {
  configuration: 2,
  busy: 3,
  connection: 4,
  'lock-timeout': 5,
  ddl: 6,
  ledger: 7,
  'uncertain-commit': 8,
  cleanup: 9,
};

async function main(): Promise<void> {
  const [operation, expected] = process.argv.slice(2);
  if (!['apply', 'revert', 'status'].includes(operation)
    || process.argv.length > 4 || (expected && operation !== 'revert')) {
    throw new MigrationRunnerError('configuration', 'Usage: migration-cli apply | revert <expected-last-migration> | status');
  }
  if (expected) process.env.MIGRATION_EXPECT_REVERT = expected;
  let failure: unknown;
  try {
    await AppDataSource.initialize();
    if (operation === 'apply') {
      const applied = await AppDataSource.runMigrations();
      console.log(JSON.stringify({ outcome: 'applied', migrations: applied.map(migration => migration.name) }));
    } else if (operation === 'revert') {
      await AppDataSource.undoLastMigration();
      console.log(JSON.stringify({ outcome: 'reverted' }));
    } else {
      const state = await AppDataSource.migrationReadiness();
      const stamp = await readFile(join(__dirname, 'build-info.json'), 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '{}';
        throw error;
      });
      const { git_revision, source_fingerprint } = JSON.parse(stamp);
      console.log(JSON.stringify({ ...state, release: git_revision ?? null, fingerprint: source_fingerprint ?? null }));
      if (!state.ready) process.exitCode = 10;
    }
  } catch (error) {
    failure = error;
  }
  try {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  } catch (error) {
    const cleanup = new MigrationRunnerError('cleanup', error instanceof Error ? error.message : String(error));
    if (failure) console.error(cleanup.message);
    else failure = cleanup;
  }
  if (failure) throw failure;
}

main().catch(error => {
  if (error instanceof MigrationRunnerError) {
    console.error(error.message);
    process.exitCode = exitCodes[error.outcome];
  } else {
    console.error('[migration:connection]', error instanceof Error ? error.message : String(error));
    process.exitCode = exitCodes.connection;
  }
});
