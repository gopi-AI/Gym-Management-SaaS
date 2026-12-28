'use strict';

/**
 * SEC-06 audit comparison and advisory disposition check (qs scope only; js-yaml STOP recorded separately).
 * Baseline is the sealed SEC-05A audit set in this worktree at docs/evidence/sec05a-patches-20261216/raw.
 * Run from the repository root: node docs/evidence/sec06-serializer-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const baselineDir = path.resolve(__dirname, '../../sec05a-patches-20261216/raw');
const candidateDir = __dirname;
const files = ['audit-full.json', 'audit-production.json', 'audit-web-production.json'];

const fixedQsAdvisory = 'GHSA-6pq8-jhm2-2vcw';
const swaggerBlockedAdvisories = [
  'GHSA-2883-xcg3-v3hh',
  'GHSA-52cp-r559-cp3m',
  'GHSA-5p4m-2wfm-xmqj',
  'GHSA-h67p-54hq-rp68',
  'GHSA-mh29-5h37-fv8m',
];
const removedEntries = ['body-parser', 'express', 'qs', 'stripe'];

const load = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
const meta = (j) => j.metadata && j.metadata.vulnerabilities;

const baseline = Object.fromEntries(files.map((f) => [f, load(baselineDir, f)]));
const candidate = Object.fromEntries(files.map((f) => [f, load(candidateDir, f)]));

const expected = {
  'audit-full.json': {
    baseline: { info: 0, low: 0, moderate: 37, high: 8, critical: 0, total: 45 },
    candidate: { info: 0, low: 0, moderate: 33, high: 8, critical: 0, total: 41 },
    added: [],
    removed: removedEntries,
    changedSeverity: [],
  },
  'audit-production.json': {
    baseline: { info: 0, low: 0, moderate: 13, high: 2, critical: 0, total: 15 },
    candidate: { info: 0, low: 0, moderate: 9, high: 2, critical: 0, total: 11 },
    added: [],
    removed: removedEntries,
    changedSeverity: [],
  },
  'audit-web-production.json': {
    baseline: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    candidate: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    added: [],
    removed: [],
    changedSeverity: [],
  },
};

const allCandidateText = files.map((f) => fs.readFileSync(path.join(candidateDir, f), 'utf8')).join('\n');

for (const file of files) {
  const b = baseline[file];
  const c = candidate[file];
  const bKeys = Object.keys(b.vulnerabilities || {});
  const cKeys = Object.keys(c.vulnerabilities || {});
  const added = cKeys.filter((k) => !bKeys.includes(k)).sort();
  const removed = bKeys.filter((k) => !cKeys.includes(k)).sort();
  const changedSeverity = cKeys
    .filter((k) => bKeys.includes(k) && b.vulnerabilities[k].severity !== c.vulnerabilities[k].severity)
    .map((k) => `${k}:${b.vulnerabilities[k].severity}->${c.vulnerabilities[k].severity}`)
    .sort();
  const exp = expected[file];

  assert.deepStrictEqual(meta(b), exp.baseline, `${file} baseline metadata mismatch`);
  assert.deepStrictEqual(meta(c), exp.candidate, `${file} candidate metadata mismatch`);
  assert.deepStrictEqual(added, exp.added, `${file} added entries mismatch`);
  assert.deepStrictEqual(removed, exp.removed, `${file} removed entries mismatch`);
  assert.deepStrictEqual(changedSeverity, exp.changedSeverity, `${file} changed severity mismatch`);

  const fixedPresent = fs.readFileSync(path.join(candidateDir, file), 'utf8').includes(fixedQsAdvisory);
  assert.equal(fixedPresent, false, `${file} contains fixed qs advisory ID`);
  for (const name of removedEntries) assert.ok(!cKeys.includes(name), `${file} still reports ${name}`);
  assert.equal(c.metadata.vulnerabilities.critical, 0, `${file} critical count`);

  console.log(file);
  console.log(`  baseline_meta=${JSON.stringify(meta(b))} current_meta=${JSON.stringify(meta(c))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} changed_severity=${JSON.stringify(changedSeverity)}`);
  console.log(`  fixed_qs_advisory_absent=${!fixedPresent}`);
  console.log(`  critical_or_high_entries=${JSON.stringify(Object.values(c.vulnerabilities || {}).filter((v) => v.severity === 'critical' || v.severity === 'high').map((v) => `${v.name}:${v.severity}`).sort())}`);
}

// js-yaml / @nestjs/swagger remain at baseline: Swagger parent evaluation STOPPED for owner approval.
assert.ok(candidate['audit-full.json'].vulnerabilities['js-yaml'], 'js-yaml entry expected while Swagger scope stopped');
assert.ok(candidate['audit-full.json'].vulnerabilities['@nestjs/swagger'], '@nestjs/swagger entry expected while Swagger scope stopped');
assert.ok(candidate['audit-production.json'].vulnerabilities['js-yaml'], 'production js-yaml entry expected while Swagger scope stopped');
assert.ok(allCandidateText.includes('GHSA-2883-xcg3-v3hh'), 'js-yaml high advisory expected present while Swagger scope stopped');
assert.ok(allCandidateText.includes('GHSA-mh29-5h37-fv8m'), 'js-yaml moderate advisory expected present while Swagger scope stopped');

console.log(`fixed_qs_advisory_ids=${JSON.stringify([fixedQsAdvisory])}`);
console.log(`swagger_blocked_advisory_ids=${JSON.stringify(swaggerBlockedAdvisories)}`);
console.log('swagger_note=js-yaml 4.1.0 nested under @nestjs/swagger 8.1.0 remains; no compatible Nest 10 Swagger parent; STOP for owner approval');
console.log('result=PASS');
