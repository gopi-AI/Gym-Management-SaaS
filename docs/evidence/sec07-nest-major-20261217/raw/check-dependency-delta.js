'use strict';

/**
 * SEC-07 dependency delta check: baseline campaign lock (detached control
 * worktree) vs candidate Nest 11 lock. Asserts manifest/lock invariants and
 * prints a concise delta summary. Run from the candidate repository root.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CAND = process.cwd();
const BASE = process.env.SEC07_BASELINE_ROOT ||
  '/home/cyberbeast/Projects/gym-saas-sec07-baseline-4987e4fd';
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const bpkg = readJson(path.join(BASE, 'package.json'));
const cpkg = readJson(path.join(CAND, 'package.json'));
const block = readJson(path.join(BASE, 'package-lock.json'));
const clock = readJson(path.join(CAND, 'package-lock.json'));

const expectedOverridesRemoved = ['body-parser', 'multer', '@nestjs/swagger'];
const expectedOverrides = Object.fromEntries(
  Object.entries(bpkg.overrides).filter(([key]) => !expectedOverridesRemoved.includes(key)),
);
assert.deepStrictEqual(cpkg.overrides, expectedOverrides, 'override set mismatch');
for (const key of ['qs', 'cross-spawn', 'lodash', 'file-type', 'uuid', 'postcss', 'handlebars', 'source-map-js', 'ws', 'zod']) {
  assert.ok(cpkg.overrides[key], `preserved override missing: ${key}`);
}
assert.equal(cpkg.overrides.qs, '6.16.1');
assert.equal(cpkg.overrides['cross-spawn'], '7.1.1');
assert.equal(cpkg.overrides['body-parser'], undefined);
assert.equal(cpkg.overrides.multer, undefined);
assert.equal(cpkg.overrides['@nestjs/swagger'], undefined);

const expectedDeps = {
  '@nestjs/cache-manager': '^3.1.3',
  '@nestjs/common': '^11.2.14',
  '@nestjs/config': '^4.0.4',
  '@nestjs/core': '^11.2.14',
  '@nestjs/jwt': '^11.0.2',
  '@nestjs/platform-express': '^11.2.14',
  '@nestjs/schedule': '^5.0.1',
  '@nestjs/swagger': '^11.4.8',
  '@nestjs/typeorm': '^11.0.3',
  'cache-manager': '^6.4.3',
  keyv: '^5.6.0',
};
for (const [name, version] of Object.entries(expectedDeps)) {
  assert.equal(cpkg.dependencies[name], version, `dependency ${name}`);
}
for (const [name, version] of Object.entries(bpkg.dependencies)) {
  if (name in expectedDeps) continue;
  assert.equal(cpkg.dependencies[name], version, `unchanged dependency ${name}`);
}
assert.equal(Object.keys(cpkg.dependencies).length, Object.keys(bpkg.dependencies).length + 1);
for (const [name, version] of Object.entries(bpkg.devDependencies)) {
  const expected = name === '@nestjs/testing' ? '^11.2.14' : version;
  assert.equal(cpkg.devDependencies[name], expected, `devDependency ${name}`);
}
assert.deepStrictEqual(cpkg.allowScripts, {
  '@nestjs/core@11.2.14': true,
  'bcrypt@6.0.0': true,
});

const resolved = (lock, pkg) => {
  const entry = lock.packages[pkg];
  return entry ? entry.version : null;
};
const expectedResolved = {
  'node_modules/@nestjs/common': '11.2.14',
  'node_modules/@nestjs/core': '11.2.14',
  'node_modules/@nestjs/platform-express': '11.2.14',
  'node_modules/@nestjs/testing': '11.2.14',
  'node_modules/@nestjs/config': '4.0.4',
  'node_modules/@nestjs/cache-manager': '3.1.3',
  'node_modules/@nestjs/jwt': '11.0.2',
  'node_modules/@nestjs/schedule': '5.0.1',
  'node_modules/@nestjs/swagger': '11.4.8',
  'node_modules/@nestjs/typeorm': '11.0.3',
  'node_modules/@nestjs/throttler': '6.7.1',
  'node_modules/@sentry/nestjs': '10.75.0',
  'node_modules/nestjs-pino': '4.6.1',
  'node_modules/cache-manager': '6.4.3',
  'node_modules/keyv': '5.6.0',
  'node_modules/cache-manager-redis-yet/node_modules/cache-manager': '5.7.6',
  'node_modules/express': '5.2.1',
  'node_modules/body-parser': '2.4.0',
  'node_modules/multer': '2.5.0',
  'node_modules/qs': '6.16.1',
  'node_modules/cross-spawn': '7.1.1',
  'node_modules/js-yaml': '4.3.2',
  'node_modules/@nestjs/swagger/node_modules/js-yaml': '5.5.0',
  'node_modules/path-to-regexp': '8.4.2',
};
for (const [pkg, version] of Object.entries(expectedResolved)) {
  assert.equal(resolved(clock, pkg), version, `resolved ${pkg}`);
}
for (const forbidden of [
  'node_modules/express/node_modules/path-to-regexp',
  'node_modules/@nestjs/swagger/node_modules/js-yaml/node_modules/js-yaml',
]) {
  assert.equal(clock.packages[forbidden], undefined, `stale lock entry ${forbidden}`);
}
const jsYamlVersions = Object.entries(clock.packages)
  .filter(([k]) => k.endsWith('/js-yaml') || k === 'node_modules/js-yaml')
  .map(([k, v]) => `${k}@${v.version}`);
assert.ok(jsYamlVersions.includes('node_modules/@nestjs/swagger/node_modules/js-yaml@5.5.0'));
assert.ok(!jsYamlVersions.some((s) => s.endsWith('@4.1.0')));
assert.ok(!jsYamlVersions.some((s) => s.includes('@nestjs/swagger/node_modules/js-yaml@4.')));

const bp = block.packages;
const cp = clock.packages;
const added = Object.keys(cp).filter((k) => !(k in bp)).sort();
const removed = Object.keys(bp).filter((k) => !(k in cp)).sort();
const changed = Object.keys(cp)
  .filter((k) => k in bp && (bp[k].version !== cp[k].version || bp[k].resolved !== cp[k].resolved || bp[k].integrity !== cp[k].integrity))
  .map((k) => `${k}@${bp[k].version}->${cp[k].version}`)
  .sort();

console.log('SEC-07 dependency delta check (2026-12-17)');
console.log(`baseline_root=${BASE}`);
console.log(`baseline_lock_name=${block.name} candidate_lock_name=${clock.name}`);
console.log(`overrides_removed=${JSON.stringify(expectedOverridesRemoved)} overrides_preserved=${JSON.stringify(Object.keys(cpkg.overrides).sort())}`);
console.log(`dependency_changes=${JSON.stringify(expectedDeps)} added_keyv=true`);
console.log(`lock_added=${added.length} lock_removed=${removed.length} lock_changed=${changed.length}`);
console.log(`added=${JSON.stringify(added)}`);
console.log(`removed=${JSON.stringify(removed)}`);
console.log(`changed=${JSON.stringify(changed)}`);
console.log(`qs=${resolved(clock, 'node_modules/qs')} cross-spawn=${resolved(clock, 'node_modules/cross-spawn')} express=${resolved(clock, 'node_modules/express')} body-parser=${resolved(clock, 'node_modules/body-parser')} multer=${resolved(clock, 'node_modules/multer')}`);
console.log(`js_yaml_versions=${JSON.stringify(jsYamlVersions)}`);
console.log('result=PASS');
