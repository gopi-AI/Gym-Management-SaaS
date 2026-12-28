'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const base = '../..';
const accepted = ['manual-settlement', 'webhook-event-lease'].flatMap((spec) =>
  json(`${base}/sec08-glob-orm-20261217/raw/fixtures-candidate/${spec}.json`)
    .testResults[0].assertionResults.map((item) => item.fullName)).sort();
assert.equal(accepted.length, 54);
assert.equal(new Set(accepted).size, 54);

const readNames = (log, label) => [...log.matchAll(new RegExp('^' + label + '=(\\S+)', 'gm'))]
  .map((item) => item[1]);
const tail = [
  'AddProviderInteractionEvidence1798000000003',
  'AddRenewalReconciliationAndNoChargeClosure1798000000004',
  'AddSettlementDiscrepancies1798000000005',
].join(',');
const databases = [];
for (const label of ['a', 'b']) {
  const log = read(`historical-${label}.log`);
  const actual = [...log.matchAll(/^historical_finance_case=(.*)$/gm)].map((item) => item[1]).sort();
  assert.deepEqual(actual, accepted);
  assert.equal([...log.matchAll(/historical_finance_seed_database=\S+ applied=65/g)].length, 2);
  assert.deepEqual(readNames(log, '\\s*historical_finance_tail'), [tail, tail]);
  const created = readNames(log, 'historical_finance_created');
  assert.equal(created.length, 2);
  assert.deepEqual(readNames(log, 'historical_finance_prepared'), created);
  assert.equal([...log.matchAll(/^historical_finance_prepared=\S+ migrations=65$/gm)].length, 2);
  assert.deepEqual(readNames(log, 'historical_finance_dropped'), created);
  assert.deepEqual(readNames(log, 'historical_finance_final_database'), created);
  assert.equal([...log.matchAll(/^historical_finance_final_database=\S+ migrations=68$/gm)].length, 2);
  assert.match(log, /^historical_finance_passed=54$/m);
  databases.push(...created);
}
assert.equal(new Set(databases).size, 4);
assert.equal(read('shared-before.sha256'), read('shared-after.sha256'));
const raw = read('local-ci.log');
assert.match(raw, /^parallel_historical_exits=0,0$/m);
assert.match(raw, /failure_exit=1 interruption_exit=1 child_and_group_terminated=true shared_database_equal=true/);
for (const [file, marker] of [['failed-child.log', /Jest exited with 23/], ['interrupted.log', /interrupted by SIGTERM/]]) {
  const log = read(file);
  assert.deepEqual(readNames(log, 'historical_finance_created'), readNames(log, 'historical_finance_dropped'));
  assert.equal(readNames(log, 'historical_finance_created').length, 1);
  assert.match(log, marker);
  assert.doesNotMatch(log, /^historical_finance_passed=/m);
}
assert.match(read('interrupted.log'), /^owned_provider_scratch_created=true$/m);
assert.match(raw, /redis_after_historical=0\b/);
assert.match(raw, /redis_after_shared=0\b/);
const shared = json('shared-tests.json');
const sharedExit = Number(raw.match(/^shared_exit=(\d+)\b/m)[1]);
assert.equal(sharedExit === 0, shared.success);
const list = (when) => read(`shared-discovery-${when}.txt`).trim().split('\n').sort();
const before = list('before');
const after = list('after');
assert.deepEqual(after, before.filter((file) =>
  !/\/src\/finance\/services\/(manual-settlement|webhook-event-lease)\.integration\.spec\.ts$/.test(file)));
assert.equal(before.length - after.length, 2);
assert.equal(shared.numTotalTestSuites, after.length);
const audits = json('audit-comparison.json');
assert.equal(audits.production.total, 0);
assert.equal(audits['web-production'].total, 0);
const failures = (result) => result.testResults.flatMap((suite) => {
  const file = suite.name.slice(suite.name.lastIndexOf('/src/') + 1);
  return suite.assertionResults.filter((test) => test.status === 'failed')
    .map((test) => `${file} :: ${test.fullName}`);
}).sort();
const sharedFailures = failures(shared);
assert.equal(sharedFailures.length, shared.numFailedTests);
const baseline = json('shared-baseline-tests.json');
assert.equal(baseline.numTotalTestSuites, after.length);
const baselineFailures = new Set(failures(baseline));
const repeatedFailures = sharedFailures.filter((failure) => baselineFailures.has(failure));

console.log(JSON.stringify({
  historicalGate: 'PASS',
  historicalCasesPerRun: accepted.length,
  parallelRuns: 2,
  uniqueHistoricalDatabases: databases.length,
  sharedIntegrationFiles: after.length,
  sharedGate: shared.success ? 'PASS' : 'FAIL',
  sharedExit,
  sharedFailedSuites: shared.numFailedTestSuites,
  sharedFailedTests: shared.numFailedTests,
  sharedPassedTests: shared.numPassedTests,
  sharedSkippedTests: shared.numPendingTests,
  baselineFailedTests: baseline.numFailedTests,
  failedIdentitiesReproducedAtBaseline: repeatedFailures.length,
  candidateOnlyFailures: sharedFailures.filter((failure) => !baselineFailures.has(failure)),
  productionFindings: 0,
  webProductionFindings: 0,
}, null, 2));
if (!shared.success && !process.argv.includes('--historical-only')) process.exitCode = 1;
