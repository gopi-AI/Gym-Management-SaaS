const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function read(name) {
  return fs.readFileSync(path.join(__dirname, name), 'utf8');
}

function json(name) {
  return JSON.parse(read(name));
}

function tests(name, expected) {
  const report = json(name);
  assert.equal(report.numPassedTests, expected, name);
  assert.equal(report.numFailedTests, 0, name);
  assert.equal(report.numPendingTests, 0, name);
  assert.equal(report.success, true, name);
  return report.testResults.flatMap(suite => suite.assertionResults.map(test => test.fullName)).sort();
}

const audits = json('advisory-delta.json');
assert.equal(audits.full.after.total, 30);
assert.equal(audits.full.after.high, 0);
assert.equal(audits.full.after.critical, 0);
assert.equal(audits.production.after.total, 0);
assert.equal(audits['web-production'].after.total, 0);
for (const audit of Object.values(audits)) {
  assert.deepEqual(audit.addedEntries, []);
  assert.deepEqual(audit.addedAdvisories, []);
}
assert.match(read('dependencies-run.log'), /940 packages have verified registry signatures/);
assert.match(read('dependencies-run.log'), /144 packages have verified attestations/);

const gate = read('compiled-gate/list-checks.txt');
assert.equal(gate.trim().split('\n').length, 147);
assert.equal(createHash('sha256').update(gate).digest('hex'),
  'aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255');
assert.match(read('compiled-gate-run.log'), /TOTAL\s+pass 147\s+fail 0\s+skip 0/);

for (const [spec, expected] of [['manual-settlement', 30], ['webhook-event-lease', 24]]) {
  const control = tests('fixtures-control-final/' + spec + '.json', expected);
  const candidate = tests('fixtures-candidate/' + spec + '.json', expected);
  assert.deepEqual(candidate, control);
  assert.match(read('fixtures-control-final-run.log'), new RegExp(spec + ' exit=0 passed=' + expected + ' migrations_after=68'));
  assert.match(read('fixtures-candidate-run.log'), new RegExp(spec + ' exit=0 passed=' + expected + ' migrations_after=68'));
}

const orm = [
  ['permissions', 13], ['identity', 22], ['mfa', 7], ['branches', 3], ['members', 30],
  ['member_resources', 7], ['payment_identity', 23], ['outbox', 4],
];
for (const [spec, expected] of orm) tests('orm-final/' + spec + '.json', expected);
const rerun = [['settings', 9], ['cache', 9], ['throttle', 7]];
for (const [spec, expected] of rerun) tests('orm-settings-redis/' + spec + '.json', expected);
assert.match(read('orm-settings-redis-run.log'), /redis_after=0/);
tests('reconciliation/jest-runtime-settlement.json', 12);

const schema = json('orm-comparison.json');
assert.equal(schema.entitiesMigrationsRlsEqual, true);
for (const drift of Object.values(schema.drift)) assert.equal(drift.multisetEqual, true);
assert.equal(read('orm/baseline.schema.sql'), read('orm/candidate.schema.sql'));

const openapi = json('openapi-candidate/control.summary.json');
assert.deepEqual(json('openapi-candidate/sec07.summary.json'), openapi);
assert.deepEqual(json('openapi-candidate/sec08.summary.json'), openapi);
assert.equal(openapi.operations, 138);
assert.deepEqual(openapi.unresolved, []);

const lint = json('tooling-equivalence.json');
assert.equal(lint.root.ruleSettingsEqual, true);
assert.equal(lint.web.ruleSettingsEqual, true);
assert.match(read('web-unit.log'), /Tests:\s+83 passed, 83 total/);
assert.match(read('standalone/standalone-smoke.txt'), /(?:HTTP\/1\.1 200 OK[\s\S]*){3}/);
const backend = json('backend-hermetic.json');
assert.equal(backend.success, true);
assert.equal(backend.numFailedTests, 0);
assert.equal(backend.numFailedTestSuites, 0);
assert.match(read('backend-hermetic-redis.txt'), /redis_db15_before=0\s+redis_db15_after=0/);
const browser = json('browser-reconciliation-run.log');
assert.equal(browser.outcomesMatchAcceptedControl, true);
assert.equal(browser.passed, 39);
assert.equal(browser.failed.length, 6);
assert.equal(browser.skipped.length, 3);

const sum = rows => rows.reduce((total, [, count]) => total + count, 0);
console.log(JSON.stringify({
  gate: { passed: 147, failed: 0, skipped: 0 },
  backendHermetic: { suites: backend.numPassedTestSuites, passed: backend.numPassedTests, skipped: backend.numPendingTests },
  webUnit: 83,
  postgresAndRedis: sum(orm) + sum(rerun),
  correctedFixtures: { control: 54, candidate: 54 },
  reconciliation: 12,
  browser: { passed: browser.passed, failed: browser.failed.length, skipped: browser.skipped.length },
}, null, 2));
