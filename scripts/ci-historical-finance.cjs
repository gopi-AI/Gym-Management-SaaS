'use strict';

const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
const suites = [
  { spec: 'manual-settlement', prefix: 'gym_test_wp04b_manual', expected: 30 },
  { spec: 'webhook-event-lease', prefix: 'gym_test_webhook_pre66', expected: 24 },
];
const suiteTimeoutMs = 5 * 60_000;

function connectionOptions() {
  const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD } = process.env;
  const port = Number(DB_PORT);
  if (DB_HOST !== '127.0.0.1' || !/^\d+$/.test(DB_PORT ?? '') ||
      !Number.isInteger(port) || port < 1 || port > 65535 || !DB_USERNAME || !DB_PASSWORD) {
    throw new Error('Historical finance CI requires an explicit loopback PostgreSQL service');
  }
  return { host: DB_HOST, port, user: DB_USERNAME, password: DB_PASSWORD, connectionTimeoutMillis: 5_000 };
}

function signalGroup(child, signal) {
  if (!child.pid) return false;
  try {
    process.kill(-child.pid, signal);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

function runChild(label, args, database, work, lifecycle) {
  const env = { ...process.env };
  delete env.JWT_SECRET;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      detached: true,
      stdio: 'inherit',
      env: { ...env, NODE_ENV: 'test', RUN_DB_INTEGRATION: '1', CI_HISTORICAL_FINANCE: '1',
        B1_TARGETED_P2: '1', B1_OWNED_SCRATCH: work, DB_DATABASE: database },
    });
    console.log(`historical_finance_child_pid=${child.pid} stage=${label}`);

    let failure;
    let escalation;
    lifecycle.stop = (reason) => {
      if (failure) return;
      failure = new Error(reason);
      if (signalGroup(child, 'SIGTERM')) {
        escalation = setTimeout(() => signalGroup(child, 'SIGKILL'), 5_000);
      }
    };
    const deadline = setTimeout(() => lifecycle.stop(`${label} exceeded the process deadline`), suiteTimeoutMs);

    child.once('error', (error) => { failure ??= error; });
    child.once('close', (code, signal) => {
      clearTimeout(deadline);
      clearTimeout(escalation);
      lifecycle.stop = undefined;
      if (signalGroup(child, 'SIGKILL')) {
        failure ??= new Error(`${label} left a running descendant`);
      }
      if (failure || code !== 0) {
        reject(failure ?? new Error(`${label} exited with ${signal ?? code}`));
      } else {
        resolve();
      }
    });
  });
}

async function verifySuite(resultFile, expected) {
  const result = JSON.parse(await readFile(resultFile, 'utf8'));
  if (!result.success || result.numPassedTestSuites !== 1 || result.numTotalTests !== expected ||
      result.numPassedTests !== expected || result.numFailedTests || result.numPendingTests ||
      result.numTodoTests) {
    throw new Error(`Expected exactly ${expected} passing finance cases in ${resultFile}`);
  }
  for (const test of result.testResults[0].assertionResults) {
    console.log(`historical_finance_case=${test.fullName}`);
  }
}

async function verifyTail(options, database, published) {
  const fixture = new Client({ ...options, database });
  await fixture.connect();
  try {
    const { rows: ledger } = await fixture.query('SELECT timestamp, name FROM typeorm_migrations ORDER BY id');
    if (ledger.length !== published ||
        ledger[65]?.name !== 'AddProviderInteractionEvidence1798000000003' ||
        ledger.some((migration, index) => index && Number(migration.timestamp) < Number(ledger[index - 1].timestamp))) {
      throw new Error(`Unexpected final ordered migration ledger in ${database}`);
    }
    console.log(`historical_finance_final_database=${database} migrations=${ledger.length}`);
  } finally {
    await fixture.end();
  }
}

async function runSuite(admin, options, published, work, suite, lifecycle) {
  const database = `${suite.prefix}_${randomBytes(12).toString('hex')}`;
  const results = path.join(work, suite.spec + '.json');
  // Names contain only fixed prefixes and random hex. A collision aborts CREATE
  // and never transfers cleanup ownership to this invocation.
  await admin.query(`CREATE DATABASE "${database}" TEMPLATE template0`);
  try {
    console.log(`historical_finance_created=${database} suite=${suite.spec}`);
    lifecycle.check();
    await runChild(`${suite.spec} provision`, [
      '--require', require.resolve('ts-node/register/transpile-only'),
      path.join(__dirname, 'ci-historical-finance-prepare.cjs'),
    ], database, work, lifecycle);
    lifecycle.check();
    await runChild(`${suite.spec} Jest`, [
      require.resolve('jest/bin/jest'),
      '--roots', path.join(root, 'src'),
      '--cacheDirectory', path.join(work, 'jest-cache'),
      '--runInBand', '--runTestsByPath', `src/finance/services/${suite.spec}.integration.spec.ts`,
      '--json', '--outputFile', results,
    ], database, work, lifecycle);
    lifecycle.check();
    await verifySuite(results, suite.expected);
    await verifyTail(options, database, published);
  } finally {
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (rowCount !== 0) throw new Error(`Historical finance database survived cleanup: ${database}`);
    console.log(`historical_finance_dropped=${database}`);
  }
}

async function main() {
  const options = connectionOptions();
  const published = (await readdir(path.join(root, 'src', 'migrations')))
    .filter((file) => /^\d{13}-.+\.ts$/.test(file)).length;
  const work = await mkdtemp(path.join(root, 'node_modules', '.historical-finance-'));
  const admin = new Client({ ...options, database: 'postgres' });
  let interrupted;
  const lifecycle = {
    stop: undefined,
    check() { if (interrupted) throw new Error(interrupted); },
  };
  const interrupt = (signal) => {
    interrupted ??= `Historical finance CI interrupted by ${signal}`;
    lifecycle.stop?.(interrupted);
  };
  const interruptInt = () => interrupt('SIGINT');
  const interruptTerm = () => interrupt('SIGTERM');
  process.on('SIGINT', interruptInt);
  process.on('SIGTERM', interruptTerm);

  try {
    await admin.connect();
    for (const suite of suites) {
      lifecycle.check();
      await runSuite(admin, options, published, work, suite, lifecycle);
    }
    lifecycle.check();
  } finally {
    try {
      await admin.end();
    } finally {
      try {
        await rm(work, { recursive: true });
      } finally {
        process.off('SIGINT', interruptInt);
        process.off('SIGTERM', interruptTerm);
      }
    }
  }
  lifecycle.check();
  console.log('historical_finance_passed=54');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
