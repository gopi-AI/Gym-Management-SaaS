'use strict';

/**
 * SEC-07 audit comparison and advisory disposition check.
 * Baseline files are fresh baseline-control audits (audit-before-*.json);
 * candidate files are fresh candidate audits (audit-*.json).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const meta = (j) => j.metadata && j.metadata.vulnerabilities;

const files = [
  ['audit-full.json', 'audit-before-full.json', 'audit-full.json'],
  ['audit-production.json', 'audit-before-production.json', 'audit-production.json'],
  ['audit-web-production.json', 'audit-before-web-production.json', 'audit-web-production.json'],
];
const expected = {
  'audit-full.json': {
    before: { info: 0, low: 0, moderate: 33, high: 7, critical: 0, total: 40 },
    after: { info: 0, low: 0, moderate: 26, high: 7, critical: 0, total: 33 },
    removed: [
      '@nestjs/cache-manager',
      '@nestjs/core',
      '@nestjs/platform-express',
      '@nestjs/schedule',
      '@nestjs/swagger',
      '@nestjs/testing',
      '@nestjs/typeorm',
    ],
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
    before: { info: 0, low: 0, moderate: 9, high: 1, critical: 0, total: 10 },
    after: { info: 0, low: 0, moderate: 3, high: 1, critical: 0, total: 4 },
    removed: [
      '@nestjs/cache-manager',
      '@nestjs/core',
      '@nestjs/platform-express',
      '@nestjs/schedule',
      '@nestjs/swagger',
      '@nestjs/typeorm',
    ],
    remainingHighs: ['brace-expansion'],
  },
  'audit-web-production.json': {
    before: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    after: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    removed: [],
    remainingHighs: [],
  },
};
const targetAdvisories = [
  'GHSA-36xv-jgw5-4q75',
  'GHSA-2883-xcg3-v3hh',
  'GHSA-52cp-r559-cp3m',
  'GHSA-5p4m-2wfm-xmqj',
  'GHSA-h67p-54hq-rp68',
  'GHSA-mh29-5h37-fv8m',
  'GHSA-27r3-jxmh-p828',
  'GHSA-6pq8-jhm2-2vcw',
  'GHSA-q7qp-rjg7-q26m',
  'GHSA-3pph-fpjx-jg34',
  'GHSA-ghv9-86vm-4v8m',
  'GHSA-w3gc-668g-rf8f',
];

console.log('SEC-07 audit comparison (2026-12-17)');
console.log('baseline=4987e4fd control worktree; candidate=Nest 11.2.14 migration');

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
  assert.deepStrictEqual(added, [], `${label} added entries mismatch`);
  assert.deepStrictEqual(removed, exp.removed, `${label} removed entries mismatch`);
  assert.deepStrictEqual(changedSeverity, [], `${label} severity change mismatch`);
  assert.deepStrictEqual(highs, exp.remainingHighs, `${label} remaining highs mismatch`);
  assert.equal(after.metadata.vulnerabilities.critical, 0, `${label} critical count`);
  const text = fs.readFileSync(path.join(dir, afterFile), 'utf8');
  for (const id of targetAdvisories) {
    assert.equal(text.includes(id), false, `${label} contains targeted advisory ${id}`);
  }
  console.log(label);
  console.log(`  baseline_meta=${JSON.stringify(meta(before))}`);
  console.log(`  candidate_meta=${JSON.stringify(meta(after))}`);
  console.log(`  added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} changed_severity=${JSON.stringify(changedSeverity)}`);
  console.log(`  remaining_highs=${JSON.stringify(highs)} critical=0`);
}
console.log(`target_advisory_ids=${JSON.stringify(targetAdvisories)}`);
console.log('result=PASS');
