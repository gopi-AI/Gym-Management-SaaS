const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
const json = (file) => JSON.parse(read(file));

const policy = json('upload-policy/result.json');
assert.equal(policy.failed, 0);
assert.equal(policy.passed, 18);
assert.equal(policy.tests.length, 18);
for (const expected of [
  'one_below_all_caps', 'exactly_at_all_caps', 'file_one_byte_over_cap', 'one_field_over_cap',
  'one_part_over_cap', 'multiple_caps_exceeded', 'historical_excessive_fields',
  'unauthorized_and_cross_tenant', 'service_recovery_after_rejections',
]) assert.equal(policy.tests.find(({ name }) => name === expected)?.ok, true, expected);
assert.match(read('upload-policy-run.log'), /upload_probe_migration_count=68\b/);
assert.match(read('upload-policy-run.log'), /upload_probe_redis_db15_after=0\b/);

const results = json('upload-contract.json');
assert.equal(results.success, true);
assert.equal(results.numPassedTests, 41);
assert.equal(results.numFailedTests, 0);
const affected = json('affected-hermetic.json');
assert.equal(affected.success, true);
assert.equal(affected.numFailedTests, 0);

const postgres = Object.entries({ member_resource_ownership: 7, members_service: 30, measurement_logs: 8 });
for (const [label, count] of postgres) {
  const result = json(`member-integration/jest-${label}.json`);
  assert.equal(result.success, true);
  assert.equal(result.numPassedTests, count);
  assert.equal(result.numPendingTests, 0);
  assert.equal(read(`member-integration/migration-count-${label}.txt`).trim(), '68');
}

const inventory = read('gate/list-checks.txt');
assert.equal(inventory.trimEnd().split('\n').length, 147);
assert.equal(createHash('sha256').update(inventory).digest('hex'),
  'aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255');
const gateLog = read('gate/gate.txt');
const observed = [...gateLog.matchAll(/^PASS\s+(\S+)/gm)].map((entry) => entry[1]);
assert.deepEqual(observed, inventory.trimEnd().split('\n').map((line) => line.split('\t')[0]));
assert.match(gateLog, /TOTAL\s+pass 147\s+fail 0\s+skip 0/);
for (const scope of ['production', 'web-production']) {
  assert.equal(json(`dependencies/audit-${scope}.json`).metadata.vulnerabilities.total, 0);
}
assert.match(read('build-status.txt'), /contracts_build=0\s+backend_build=0/);
assert.match(read('static-results.txt'), /root-typecheck=0\s+root-lint=0\s+web-typecheck=0\s+web-lint=0/);

console.log(JSON.stringify({
  isolatedHttpPolicyCases: policy.passed,
  hermeticTests: results.numPassedTests + affected.numPassedTests,
  hermeticSkipped: affected.numPendingTests,
  postgresqlMemberTests: postgres.reduce((sum, [, n]) => sum + n, 0),
  compiledHttpGate: 147,
  productionFindings: 0,
  webProductionFindings: 0,
}, null, 2));
