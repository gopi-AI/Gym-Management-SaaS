'use strict';

/**
 * SEC-05A audit comparison and advisory disposition check.
 * Baseline is the sealed SEC-05 audit set in this worktree at docs/evidence/sec05-patches-20261216/raw.
 * Run from the repository root: node docs/evidence/sec05a-patches-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const baselineDir = path.resolve(__dirname, '../../sec05-patches-20261216/raw');
const candidateDir = __dirname;
const files = ['audit-full.json', 'audit-production.json', 'audit-web-production.json'];

// Advisory fixed at the approved SEC-05A target: absent from all candidate audits.
const fixedTargetIds = ['GHSA-w3gc-668g-rf8f'];
// Residual advisories still expected at candidate (SEC-06 targets qs/js-yaml; unchanged here).
const residualQ = 'GHSA-6pq8-jhm2-2vcw';

const priorTargetMarkers = [
  'GHSA-q7qp-rjg7-q26m',
  'GHSA-3pph-fpjx-jg34',
  '@mapbox/node-pre-gyp',
  'GHSA-25mm-r35j-6hgm',
  'GHSA-2464-fhr4-w9xw',
  'GHSA-27r3-jxmh-p828',
  'GHSA-jqcg-44mw-7w3h',
  'GHSA-ghv9-86vm-4v8m',
  'GHSA-m6qr-m48x-3xhh',
  'GHSA-8r5x-fm3f-whwj',
  'GHSA-p8wg-vrv2-v86f',
  'GHSA-xw65-4hp5-5hc7',
  'GHSA-68fv-2mgg-jv7q',
  'GHSA-37g9-w4hg-h9qr',
  'GHSA-mrhx-c7xc-m3w5',
];

const load = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
const meta = (j) => j.metadata && j.metadata.vulnerabilities;
const highCritical = (j) =>
  Object.values(j.vulnerabilities || {})
    .filter((v) => v.severity === 'critical' || v.severity === 'high')
    .map((v) => `${v.name}:${v.severity}`)
    .sort();

const baseline = Object.fromEntries(files.map((f) => [f, load(baselineDir, f)]));
const candidate = Object.fromEntries(files.map((f) => [f, load(candidateDir, f)]));

const expected = {
  'audit-full.json': {
    baseline: { info: 0, low: 0, moderate: 37, high: 9, critical: 0, total: 46 },
    candidate: { info: 0, low: 0, moderate: 37, high: 8, critical: 0, total: 45 },
    added: [],
    removed: ['cross-spawn'],
    changedSeverity: [],
  },
  'audit-production.json': {
    baseline: { info: 0, low: 0, moderate: 13, high: 4, critical: 0, total: 17 },
    candidate: { info: 0, low: 0, moderate: 13, high: 2, critical: 0, total: 15 },
    added: [],
    removed: ['cross-spawn', 'foreground-child'],
    changedSeverity: [],
  },
  'audit-web-production.json': {
    baseline: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
    candidate: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    added: [],
    removed: ['cross-spawn'],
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

  const fixedPresent = fixedTargetIds.filter((id) => fs.readFileSync(path.join(candidateDir, file), 'utf8').includes(id));
  assert.deepStrictEqual(fixedPresent, [], `${file} contains fixed-target advisory IDs`);
  assert.ok(!cKeys.includes('cross-spawn'), `${file} still reports cross-spawn`);
  assert.ok(!cKeys.includes('foreground-child'), `${file} still reports foreground-child`);

  console.log(file);
  console.log(`  baseline_meta=${JSON.stringify(meta(b))} current_meta=${JSON.stringify(meta(c))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} changed_severity=${JSON.stringify(changedSeverity)}`);
  console.log(`  fixed_target_ids_absent=${fixedPresent.length === 0}`);
  console.log(`  critical_or_high_entries=${JSON.stringify(highCritical(c))}`);
}

// qs/js-yaml remain at baseline in SEC-05A (SEC-06 scope).
assert.ok(candidate['audit-full.json'].vulnerabilities['qs'], 'qs entry expected until SEC-06');
assert.ok(candidate['audit-full.json'].vulnerabilities['js-yaml'], 'js-yaml entry expected until SEC-06');
assert.ok(candidate['audit-production.json'].vulnerabilities['qs'], 'production qs entry expected until SEC-06');
assert.ok(candidate['audit-production.json'].vulnerabilities['js-yaml'], 'production js-yaml entry expected until SEC-06');

for (const marker of priorTargetMarkers) {
  assert.ok(!allCandidateText.includes(marker), `candidate audit mentions prior targeted marker ${marker}`);
}

for (const file of files) {
  const c = candidate[file];
  assert.equal(c.metadata.vulnerabilities.critical, 0, `${file} critical count`);
}
assert.ok(!allCandidateText.includes(fixedTargetIds[0]), 'candidate audits still mention fixed GHSA-w3gc-668g-rf8f');
assert.ok(allCandidateText.includes(residualQ), 'qs advisory GHSA-6pq8-jhm2-2vcw should remain at SEC-05A');

console.log(`fixed_target_advisory_ids=${JSON.stringify(fixedTargetIds)}`);
console.log('residual_note=cross-spawn GHSA-w3gc-668g-rf8f fixed in 7.1.1; qs/js-yaml remain for SEC-06');
console.log('result=PASS');
