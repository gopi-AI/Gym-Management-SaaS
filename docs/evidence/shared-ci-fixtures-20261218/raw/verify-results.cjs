'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const json = (name) => JSON.parse(read(name));
const previous = '../../ci-finance-fixtures-20261218/raw';
const baseline = json(`${previous}/shared-tests.json`);
const candidate = json('shared-tests.json');
const rows = (suite) => suite.assertionResults.map((test) => [test.fullName, test.status]);
const suitePath = (suite) => suite.name.slice(suite.name.lastIndexOf('/src/') + 1);
const byPath = new Map(candidate.testResults.map((suite) => [suitePath(suite), rows(suite)]));
const workerReplay = json('workflow-shared-tests.json');
assert.equal(workerReplay.success, true);
assert.deepEqual(new Map(workerReplay.testResults.map((suite) => [suitePath(suite), rows(suite)])), byPath);
const dedicatedLog = read('dedicated.log');
const dedicated = {
  'loyalty-accrual': 'src/loyalty/services/loyalty-accrual.integration.spec.ts',
  'transactional-publication': 'src/crm/services/transactional-publication.integration.spec.ts',
  'outbox-lease': 'src/shared/outbox/outbox-lease.integration.spec.ts',
};
const recorded = new Map();
let current;
for (const line of dedicatedLog.split('\n')) {
  const suite = /^dedicated_integration_created=\S+ suite=(\S+)$/.exec(line);
  if (suite) {
    current = dedicated[suite[1]];
    assert.ok(current && !recorded.has(current));
    recorded.set(current, []);
  }
  const test = /^dedicated_integration_case=(.*)$/.exec(line);
  if (test) recorded.get(current).push([test[1], 'passed']);
}
assert.equal(recorded.size, 3);
for (const [file, cases] of recorded) {
  assert.ok(!byPath.has(file));
  byPath.set(file, cases);
}
assert.equal(baseline.numTotalTests, 629);
assert.equal(baseline.numFailedTests, 80);
assert.equal(byPath.size, baseline.testResults.length);
assert.equal(candidate.success, true);
assert.equal(candidate.numPassedTests, 186);
const sort = (a) => [...a].sort(([left], [right]) => left.localeCompare(right));
const skips = [];
for (const spec of baseline.testResults) {
  const file = suitePath(spec);
  const historicalRows = rows(spec);
  assert.deepEqual(sort(byPath.get(file)), sort(historicalRows.map(([name, status]) =>
    [name, status === 'failed' ? 'passed' : status])), file);
  const pending = historicalRows.filter(([, status]) => status === 'pending').map(([name]) => name);
  if (pending.length) skips.push({ file, count: pending.length, tests: pending });
}
assert.equal(skips.length, 17);
assert.equal(skips.reduce((total, spec) => total + spec.count, 0), 366);
for (const kind of ['dedicated_integration', 'historical_finance']) {
  const historical = kind === 'historical_finance';
  const log = historical ? read('historical.log') : dedicatedLog;
  const names = (marker) => [...log.matchAll(new RegExp(`^${kind}_${marker}=(\\S+)`, 'gm'))].map((part) => part[1]);
  const created = names('created');
  assert.equal(new Set(created).size, historical ? 2 : 3);
  assert.deepEqual(names('dropped'), created);
  assert.deepEqual(names('final_database'), created);
  assert.match(log, new RegExp(`^${kind}_passed=${historical ? 54 : 77}$`, 'm'));
  if (historical) {
    const caseNames = (raw) => [...raw.matchAll(/^historical_finance_case=(.*)$/gm)].map((part) => part[1]).sort();
    assert.deepEqual(caseNames(log), caseNames(read(`${previous}/historical-a.log`)));
    assert.equal([...log.matchAll(/historical_finance_seed_database=\S+ applied=65/g)].length, 2);
  } else {
    assert.deepEqual(names('prepared_database'), created);
  }
}
assert.equal(read('shared-before.sha256'), read('shared-after-fixtures.sha256'));
const api = read('api-gate.log');
const gateList = read('../../sec04-upload-limits-20261217/raw/gate/list-checks.txt');
const gateIds = gateList.trim().split('\n').map((line) => line.split('\t')[0]);
assert.equal(gateIds.length, 147);
assert.deepEqual([...api.matchAll(/^PASS\s+(\S+)/gm)].map((part) => part[1]), gateIds);
assert.match(api, /^RESULT: PASS \(0 failed\)$/m);
const local = read('local-ci.log');
assert.match(local, /^all_databases_removed=true redis_after=0$/m);
assert.match(local, /^negative_exit=1 child_exit=23 database_and_scratch_removed=true$/m);
assert.match(read('workflow-shared.log'), /^workflow_shared_exit=0$/m);
assert.equal(read('static-and-worker-status.txt'), 'workflow_default=0\nroot_typecheck=0\nroot_lint=0\n');
assert.equal(read('preservation-before.json'), read('preservation-after.json'));
const prod = json('audit-production.json');
const web = json('audit-web-production.json');
assert.equal(prod.metadata.vulnerabilities.total, 0);
assert.equal(web.metadata.vulnerabilities.total, 0);

const totals = {
  sharedSuites: candidate.numTotalTestSuites,
  sharedPassed: candidate.numPassedTests,
  sharedFailed: candidate.numFailedTests,
  workflowDefaultWorkerReplay: 'PASS',
  dedicatedPassed: 77,
  historicalFinancePassed: 54,
  priorFailuresNowPass: baseline.numFailedTests,
  unchangedOptInSkips: 366,
  httpGate: { passed: 147, failed: 0, skipped: 0 },
  productionAuditFindings: 0,
  webProductionAuditFindings: 0,
};
if (process.argv.includes('--write-skip-inventory')) {
  fs.writeFileSync(path.join(__dirname, 'skip-identities.json'), JSON.stringify(skips, null, 2) + '\n');
}
console.log(JSON.stringify(totals, null, 2));
