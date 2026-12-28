'use strict';

/**
 * SEC-06 continuation audit comparison and advisory disposition check.
 * Baseline files are the pre-change audits of accepted SEC-06 candidate 98fbf23f
 * captured in this raw directory (audit-before-*.json); candidate files are the
 * post-override audits (audit-*.json).
 * Run from the repository root: node docs/evidence/sec06-serializer-override-20261216/raw/check-audits.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = __dirname;
const files = [
  ['audit-full.json', 'audit-before-full.json', 'audit-full.json'],
  ['audit-production.json', 'audit-before-production.json', 'audit-production.json'],
  ['audit-web-production.json', 'audit-before-web-production.json', 'audit-web-production.json'],
];
const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const meta = (j) => j.metadata && j.metadata.vulnerabilities;

const targetAdvisories = [
  'GHSA-2883-xcg3-v3hh',
  'GHSA-52cp-r559-cp3m',
  'GHSA-5p4m-2wfm-xmqj',
  'GHSA-h67p-54hq-rp68',
  'GHSA-mh29-5h37-fv8m',
];

const expected = {
  'audit-full.json': {
    before: { info: 0, low: 0, moderate: 33, high: 8, critical: 0, total: 41 },
    after: { info: 0, low: 0, moderate: 33, high: 7, critical: 0, total: 40 },
    added: [],
    removed: ['js-yaml'],
    changedSeverity: [],
    remainingHighs: [
      '@typescript-eslint/eslint-plugin',
      '@typescript-eslint/parser',
      '@typescript-eslint/type-utils',
      '@typescript-eslint/typescript-estree',
      '@typescript-eslint/utils',
      'brace-expansion',
      'minimatch',
    ],
  },
  'audit-production.json': {
    before: { info: 0, low: 0, moderate: 9, high: 2, critical: 0, total: 11 },
    after: { info: 0, low: 0, moderate: 9, high: 1, critical: 0, total: 10 },
    added: [],
    removed: ['js-yaml'],
    changedSeverity: [],
    remainingHighs: ['brace-expansion'],
  },
  'audit-web-production.json': {
    before: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    after: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    added: [],
    removed: [],
    changedSeverity: [],
    remainingHighs: [],
  },
};

console.log('SEC-06 continuation audit comparison (2026-12-16)');
console.log('baseline=98fbf23f pre-override audits; candidate=js-yaml 4.3.2 scoped override');

for (const [label, beforeFile, afterFile] of files) {
  const before = load(beforeFile);
  const after = load(afterFile);
  const bKeys = Object.keys(before.vulnerabilities || {});
  const aKeys = Object.keys(after.vulnerabilities || {});
  const added = aKeys.filter((k) => !bKeys.includes(k)).sort();
  const removed = bKeys.filter((k) => !aKeys.includes(k)).sort();
  const changedSeverity = aKeys
    .filter((k) => bKeys.includes(k) && before.vulnerabilities[k].severity !== after.vulnerabilities[k].severity)
    .map((k) => `${k}:${before.vulnerabilities[k].severity}->${after.vulnerabilities[k].severity}`)
    .sort();
  const highs = Object.entries(after.vulnerabilities || {})
    .filter(([, v]) => v.severity === 'high')
    .map(([k]) => k)
    .sort();
  const exp = expected[label];

  assert.deepStrictEqual(meta(before), exp.before, `${label} baseline metadata mismatch`);
  assert.deepStrictEqual(meta(after), exp.after, `${label} candidate metadata mismatch`);
  assert.deepStrictEqual(added, exp.added, `${label} added entries mismatch`);
  assert.deepStrictEqual(removed, exp.removed, `${label} removed entries mismatch`);
  assert.deepStrictEqual(changedSeverity, exp.changedSeverity, `${label} severity change mismatch`);
  assert.deepStrictEqual(highs, exp.remainingHighs, `${label} remaining highs mismatch`);
  assert.equal(after.metadata.vulnerabilities.critical, 0, `${label} critical count`);

  const text = fs.readFileSync(path.join(dir, afterFile), 'utf8');
  for (const id of targetAdvisories) {
    assert.equal(text.includes(id), false, `${label} contains fixed advisory ${id}`);
  }
  assert.equal(aKeys.includes('js-yaml'), false, `${label} still reports js-yaml`);
  assert.equal(added.length, 0, `${label} has new entries`);

  console.log(label);
  console.log(`  baseline_meta=${JSON.stringify(meta(before))}`);
  console.log(`  candidate_meta=${JSON.stringify(meta(after))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} changed_severity=${JSON.stringify(changedSeverity)}`);
  console.log(`  target_advisories_absent=true js_yaml_absent=true critical_or_high_entries=${JSON.stringify(highs.map((h) => `${h}:high`))}`);
}

// @nestjs/swagger remains reported only via its @nestjs/core peer path, no js-yaml via.
const afterFull = load('audit-full.json');
const swaggerVia = (afterFull.vulnerabilities['@nestjs/swagger'].via || []).map((v) =>
  typeof v === 'string' ? v : v.title || v.name || 'object',
);
assert.ok(swaggerVia.includes('@nestjs/core'));
assert.ok(!swaggerVia.some((v) => String(v).toLowerCase().includes('js-yaml')));
console.log(`@nestjs/swagger remaining via=${JSON.stringify(swaggerVia)}`);
const afterProd = load('audit-production.json');
const swaggerProdVia = (afterProd.vulnerabilities['@nestjs/swagger'].via || []).map((v) =>
  typeof v === 'string' ? v : v.title || v.name || 'object',
);
assert.ok(swaggerProdVia.includes('@nestjs/core'));
assert.ok(!swaggerProdVia.some((v) => String(v).toLowerCase().includes('js-yaml')));
console.log(`@nestjs/swagger production remaining via=${JSON.stringify(swaggerProdVia)}`);
console.log(`target_advisory_ids=${JSON.stringify(targetAdvisories)}`);
console.log('result=PASS');
