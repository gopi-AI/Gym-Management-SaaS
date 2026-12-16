'use strict';

/**
 * SEC-05 audit comparison and advisory disposition check.
 * Run from the repository root: node docs/evidence/sec05-patches-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const baselineDir = path.resolve(__dirname, '../../sec04-multer-20261216/raw');
const candidateDir = __dirname;
const files = ['audit-full.json', 'audit-production.json', 'audit-web-production.json'];

// Advisories fixed at approved SEC-05 targets; all must be absent from all candidate audits.
const fixedTargetIds = [
  'GHSA-ghv9-86vm-4v8m', // cross-spawn critical, fixed 7.1.0
  'GHSA-m6qr-m48x-3xhh', // cross-spawn high, fixed 7.1.0
  'GHSA-8r5x-fm3f-whwj', // handlebars critical, fixed 4.7.10
  'GHSA-p8wg-vrv2-v86f', // handlebars critical, fixed 4.7.10
  'GHSA-xw65-4hp5-5hc7', // handlebars moderate, fixed 4.7.10
  'GHSA-68fv-2mgg-jv7q', // source-map-js high, fixed 1.2.2
  'GHSA-37g9-w4hg-h9qr', // ws high, fixed 8.23.0
  'GHSA-mrhx-c7xc-m3w5', // zod high, fixed 4.6.6
];
// Residual high advisory at the approved cross-spawn 7.1.0 target (fixed upstream in 7.1.1; no substitution authorized).
const residualIds = ['GHSA-w3gc-668g-rf8f'];

const priorTargetMarkers = [
  'GHSA-q7qp-rjg7-q26m',
  'GHSA-3pph-fpjx-jg34',
  '@mapbox/node-pre-gyp',
  'GHSA-25mm-r35j-6hgm',
  'GHSA-2464-fhr4-w9xw',
  'GHSA-27r3-jxmh-p828',
  'GHSA-jqcg-44mw-7w3h',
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
    baseline: { info: 0, low: 0, moderate: 37, high: 11, critical: 2, total: 50 },
    candidate: { info: 0, low: 0, moderate: 37, high: 9, critical: 0, total: 46 },
    added: [],
    removed: ['handlebars', 'source-map-js', 'ws', 'zod'],
    changedSeverity: ['cross-spawn:critical->high'],
  },
  'audit-production.json': {
    baseline: { info: 0, low: 0, moderate: 13, high: 3, critical: 1, total: 17 },
    candidate: { info: 0, low: 0, moderate: 13, high: 4, critical: 0, total: 17 },
    added: ['foreground-child'],
    removed: ['source-map-js'],
    changedSeverity: ['cross-spawn:critical->high'],
  },
  'audit-web-production.json': {
    baseline: { info: 0, low: 0, moderate: 0, high: 1, critical: 1, total: 2 },
    candidate: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
    added: [],
    removed: ['source-map-js'],
    changedSeverity: ['cross-spawn:critical->high'],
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
  const residualPresent = residualIds.filter((id) => fs.readFileSync(path.join(candidateDir, file), 'utf8').includes(id));
  assert.deepStrictEqual(residualPresent, residualIds, `${file} missing residual cross-spawn advisory`);
  assert.equal(c.vulnerabilities['cross-spawn'].severity, 'high', `${file} cross-spawn severity`);
  assert.deepStrictEqual(c.vulnerabilities['cross-spawn'].via.map((v) => v.url), ['https://github.com/advisories/GHSA-w3gc-668g-rf8f'], `${file} cross-spawn via`);
  assert.ok(!cKeys.includes('handlebars'), `${file} still reports handlebars`);
  assert.ok(!cKeys.includes('source-map-js'), `${file} still reports source-map-js`);
  assert.ok(!cKeys.includes('ws'), `${file} still reports ws`);
  assert.ok(!cKeys.includes('zod'), `${file} still reports zod`);
  assert.ok(!cKeys.includes('next') && !cKeys.includes('sharp'), `${file} contains next/sharp`);

  console.log(file);
  console.log(`  baseline_meta=${JSON.stringify(meta(b))} current_meta=${JSON.stringify(meta(c))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} changed_severity=${JSON.stringify(changedSeverity)}`);
  console.log(`  fixed_target_ids_absent=${fixedPresent.length === 0} residual_ids_present=${JSON.stringify(residualPresent)}`);
  console.log(`  critical_or_high_entries=${JSON.stringify(highCritical(c))}`);
}

// Production-only propagation note: foreground-child is reported because its dependency cross-spawn still resolves the residual GHSA-w3gc advisory.
assert.deepStrictEqual(candidate['audit-production.json'].vulnerabilities['foreground-child'].via, ['cross-spawn']);
assert.equal(candidate['audit-production.json'].vulnerabilities['foreground-child'].severity, 'high');
assert.ok(!candidate['audit-full.json'].vulnerabilities['foreground-child']);

for (const marker of priorTargetMarkers) {
  assert.ok(!allCandidateText.includes(marker), `candidate audit mentions prior targeted marker ${marker}`);
}

const fullKeys = Object.keys(candidate['audit-full.json'].vulnerabilities || {});
const prodKeys = Object.keys(candidate['audit-production.json'].vulnerabilities || {});
assert.ok(fullKeys.includes('cross-spawn') && fullKeys.includes('foreground-child') === false);
assert.ok(prodKeys.includes('cross-spawn') && prodKeys.includes('foreground-child'));
assert.equal(candidate['audit-full.json'].metadata.vulnerabilities.critical, 0);
assert.equal(candidate['audit-production.json'].metadata.vulnerabilities.critical, 0);
assert.equal(candidate['audit-web-production.json'].metadata.vulnerabilities.critical, 0);
assert.equal(Object.values(candidate).every((j) => !Object.values(j.vulnerabilities || {}).some((v) => v.severity === 'critical')), true);

console.log(`fixed_target_advisory_ids=${JSON.stringify(fixedTargetIds)}`);
console.log(`residual_advisory_ids=${JSON.stringify(residualIds)}`);
console.log('residual_note=cross-spawn 7.1.0 fixes GHSA-ghv9 and GHSA-m6qr; GHSA-w3gc is fixed in 7.1.1 and remains at the approved 7.1.0 target; no substitution authorized');
console.log('production_propagation=foreground-child high via cross-spawn due to residual GHSA-w3gc (not a new underlying advisory)');
console.log('result=PASS');
