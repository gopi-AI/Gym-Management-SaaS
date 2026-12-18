'use strict';

/**
 * Reconcile SEC-07 fresh browser results with accepted SEC-05 browser evidence.
 * Run from the repository root:
 *   node docs/evidence/sec07-nest-major-20261217/raw/check-browser-reconciliation.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const candidate = fs.readFileSync(path.join(__dirname, 'runtime/browser/browser.log'), 'utf8');
const baseline = fs.readFileSync(
  path.resolve(__dirname, '../../sec05-patches-20261216/raw/runtime/browser/browser.log'),
  'utf8',
);

function parse(txt) {
  const out = { passed: [], failed: [], skipped: [] };
  for (const line of txt.split('\n')) {
    // Strip ANSI colour codes.
    const clean = line.replace(/\x1b\[[0-9;]*m/g, '');
    const m = clean.match(/^\s+(✓|✘|-)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const entry = m[3].replace(/\s*\(\d+(\.\d+)?m?s\)\s*$/, '').trim();
    if (m[1] === '✘') out.failed.push(entry);
    else if (m[1] === '-') out.skipped.push(entry);
    else out.passed.push(entry);
  }
  return out;
}
function totals(txt) {
  const clean = txt.replace(/\x1b\[[0-9;]*m/g, '');
  const failed = Number((clean.match(/^\s*(\d+) failed\s*$/m) || [])[1]);
  const skipped = Number((clean.match(/^\s*(\d+) skipped\s*$/m) || [])[1]);
  const passed = Number((clean.match(/^\s*(\d+) passed\b/m) || [])[1]);
  return { passed, failed, skipped };
}

const c = parse(candidate);
const b = parse(baseline);
const ct = totals(candidate);
const bt = totals(baseline);
const sort = (a) => [...a].sort();

assert.equal(ct.passed, 39);
assert.equal(ct.failed, 6);
assert.equal(ct.skipped, 3);
assert.deepStrictEqual(sort(c.failed), sort(b.failed));
assert.deepStrictEqual(sort(c.skipped), sort(b.skipped));
assert.deepStrictEqual(sort(c.passed), sort(b.passed));

const lines = [];
lines.push(`candidate_totals=${JSON.stringify(ct)}`);
lines.push(`baseline_totals=${JSON.stringify(bt)}`);
lines.push(`candidate_identity_counts=${JSON.stringify({ passed: c.passed.length, failed: c.failed.length, skipped: c.skipped.length })}`);
lines.push(`failed_sets_equal=${JSON.stringify(sort(c.failed)) === JSON.stringify(sort(b.failed))}`);
lines.push(`skipped_sets_equal=${JSON.stringify(sort(c.skipped)) === JSON.stringify(sort(b.skipped))}`);
lines.push(`passed_sets_equal=${JSON.stringify(sort(c.passed)) === JSON.stringify(sort(b.passed))}`);
lines.push(`candidate_429_occurrences=${(candidate.match(/ 429 /g) || []).length}`);
lines.push('failed_identities:');
for (const f of c.failed) lines.push(`  ${f}`);
lines.push('skipped_identities:');
for (const s of c.skipped) lines.push(`  ${s}`);
lines.push('result=PASS');
fs.writeFileSync(path.join(__dirname, 'browser-reconciliation.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
