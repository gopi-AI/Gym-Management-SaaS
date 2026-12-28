'use strict';

/**
 * SEC-03B audit comparison and advisory disposition check.
 * Run from the repository root: node docs/evidence/sec03b-bcrypt-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const baselineDir = path.resolve(__dirname, '../../sec02b-20261216/raw');
const candidateDir = __dirname;
const files = ['audit-full.json', 'audit-production.json', 'audit-web-production.json'];
const removedKeys = ['bcrypt', '@mapbox/node-pre-gyp', 'tar'];
const sec01Sec02Ids = [
  'GHSA-27r3-jxmh-p828',
  'GHSA-jqcg-44mw-7w3h',
  'GHSA-2464-fhr4-w9xw',
  'GHSA-4jqv-mc3x-m676',
  'GHSA-mcj8-r9mp-w47p',
  'GHSA-p3m5-59mp-jv5r',
  'GHSA-7qx7-33qx-rqx2',
  'GHSA-f3mh-rxg3-f5g2',
  'GHSA-pc58-hwjq-p385',
  'GHSA-wq5f-xc86-pv6w',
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

const tarTargetIds = new Set();
for (const file of ['audit-full.json', 'audit-production.json']) {
  const via = baseline[file].vulnerabilities?.tar?.via;
  if (Array.isArray(via)) {
    for (const entry of via) {
      if (entry && typeof entry === 'object' && entry.url) {
        const match = /GHSA-[a-z0-9-]+/.exec(entry.url);
        if (match) tarTargetIds.add(match[0]);
      }
    }
  }
}
const allTargetIds = [...new Set([...tarTargetIds, ...sec01Sec02Ids])].sort();
const candidateText = files.map((f) => fs.readFileSync(path.join(candidateDir, f), 'utf8')).join('\n');

for (const file of files) {
  const b = baseline[file];
  const c = candidate[file];
  const bKeys = Object.keys(b.vulnerabilities || {});
  const cKeys = Object.keys(c.vulnerabilities || {});
  const added = cKeys.filter((k) => !bKeys.includes(k)).sort();
  const removed = bKeys.filter((k) => !cKeys.includes(k)).sort();
  const removedPresent = removedKeys.filter((k) => cKeys.includes(k) || (c.vulnerabilities && k in c.vulnerabilities));
  const remainingTargetIds = allTargetIds.filter((id) => candidateText.includes(id));
  const nextOrSharp = cKeys.filter((k) => k === 'next' || k === 'sharp');

  console.log(file);
  console.log(`  baseline_meta=${JSON.stringify(meta(b))} current_meta=${JSON.stringify(meta(c))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)}`);
  console.log(`  removed_keys_present=${JSON.stringify(removedPresent)}`);
  console.log(`  targeted_ids_absent=${remainingTargetIds.length === 0} remaining=${JSON.stringify(remainingTargetIds)}`);
  console.log(`  next_or_sharp=${JSON.stringify(nextOrSharp)}`);
  console.log(`  critical_or_high_entries=${JSON.stringify(highCritical(c))}`);

  assert.equal(removedPresent.length, 0, `${file} still reports a removed bcrypt/tar path key`);
  assert.equal(nextOrSharp.length, 0, `${file} contains next/sharp`);
}

assert.ok(tarTargetIds.size >= 20, `expected baseline tar advisory set, found ${tarTargetIds.size}`);
assert.ok(!candidateText.includes('@mapbox/node-pre-gyp'), 'candidate audit mentions @mapbox/node-pre-gyp');
assert.ok(!candidateText.includes('GHSA-25mm-r35j-6hgm'), 'candidate audit mentions a removed tar advisory');
assert.equal(
  allTargetIds.filter((id) => candidateText.includes(id)).length,
  0,
  'candidate audit still contains a targeted SEC-01/SEC-02/SEC-03B advisory ID',
);

const fullKeys = Object.keys(candidate['audit-full.json'].vulnerabilities || {});
const prodKeys = Object.keys(candidate['audit-production.json'].vulnerabilities || {});
assert.ok(fullKeys.includes('cross-spawn'), 'full audit no longer reports outstanding cross-spawn release blocker');
assert.ok(fullKeys.includes('handlebars'), 'full audit no longer reports outstanding handlebars release blocker');
assert.ok(prodKeys.includes('cross-spawn'), 'production audit no longer reports cross-spawn release blocker');

console.log(`tar_target_advisory_ids=${JSON.stringify([...tarTargetIds].sort())}`);
console.log(`target_advisory_ids_checked=${allTargetIds.length}`);
console.log('result=PASS');
