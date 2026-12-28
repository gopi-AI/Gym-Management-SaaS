'use strict';

/**
 * SEC-04 audit comparison and advisory disposition check.
 * Run from the repository root: node docs/evidence/sec04-multer-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const baselineDir = path.resolve(__dirname, '../../sec03b-bcrypt-20261216/raw');
const candidateDir = __dirname;
const files = ['audit-full.json', 'audit-production.json', 'audit-web-production.json'];
const targetIds = ['GHSA-q7qp-rjg7-q26m', 'GHSA-3pph-fpjx-jg34'];
const priorTargetIds = [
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
const candidateText = files.map((f) => fs.readFileSync(path.join(candidateDir, f), 'utf8')).join('\n');

for (const file of files) {
  const b = baseline[file];
  const c = candidate[file];
  const bKeys = Object.keys(b.vulnerabilities || {});
  const cKeys = Object.keys(c.vulnerabilities || {});
  const added = cKeys.filter((k) => !bKeys.includes(k)).sort();
  const removed = bKeys.filter((k) => !cKeys.includes(k)).sort();
  const multerPresent = cKeys.includes('multer');
  const targetedPresent = targetIds.filter((id) => candidateText.includes(id));
  const nextOrSharp = cKeys.filter((k) => k === 'next' || k === 'sharp');
  console.log(file);
  console.log(`  baseline_meta=${JSON.stringify(meta(b))} current_meta=${JSON.stringify(meta(c))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)}`);
  console.log(`  multer_present=${multerPresent} target_ids_absent=${targetedPresent.length === 0} remaining=${JSON.stringify(targetedPresent)}`);
  console.log(`  next_or_sharp=${JSON.stringify(nextOrSharp)}`);
  console.log(`  critical_or_high_entries=${JSON.stringify(highCritical(c))}`);
  assert.equal(multerPresent, false, `${file} still reports multer`);
  assert.equal(targetedPresent.length, 0, `${file} contains a targeted SEC-04 advisory ID`);
  assert.equal(nextOrSharp.length, 0, `${file} contains next/sharp`);
}

for (const marker of priorTargetIds) {
  assert.ok(!candidateText.includes(marker), `candidate audit mentions prior targeted marker ${marker}`);
}

const fullKeys = Object.keys(candidate['audit-full.json'].vulnerabilities || {});
const prodKeys = Object.keys(candidate['audit-production.json'].vulnerabilities || {});
assert.ok(fullKeys.includes('cross-spawn'), 'full audit no longer reports outstanding cross-spawn release blocker');
assert.ok(fullKeys.includes('handlebars'), 'full audit no longer reports outstanding handlebars release blocker');
assert.ok(prodKeys.includes('cross-spawn'), 'production audit no longer reports cross-spawn release blocker');

console.log(`target_advisory_ids=${JSON.stringify(targetIds)}`);
console.log('result=PASS');
