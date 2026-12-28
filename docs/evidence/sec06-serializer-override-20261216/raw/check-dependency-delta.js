'use strict';

/**
 * SEC-06 continuation scoped dependency delta check.
 * Compares package.json and package-lock.json against the accepted SEC-06 candidate
 * 98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0.
 * Run from the repository root: node docs/evidence/sec06-serializer-override-20261216/raw/check-dependency-delta.js
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../../..');
const baselineCommit = '98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0';

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function show(file) {
  return execFileSync('git', ['-C', root, 'show', `${baselineCommit}:${file}`], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

const baselinePkgText = show('package.json');
const baselineLockText = show('package-lock.json');
assert.equal(
  sha256(baselinePkgText),
  '8bbd71d1cd46406493a22dd8ab48b26bf7f0fbe33c804d0e2ee0774a6c32ec8c',
  'baseline package.json hash mismatch',
);
assert.equal(
  sha256(baselineLockText),
  '2f1dd7a2b7e1db156986eb2d21638e7a1997bcb846e0c7372dad962f61da84a7',
  'baseline package-lock.json hash mismatch',
);

const currentPkgText = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
const currentLockText = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
const baselinePkg = JSON.parse(baselinePkgText);
const currentPkg = JSON.parse(currentPkgText);
const baselineLock = JSON.parse(baselineLockText);
const currentLock = JSON.parse(currentLockText);

console.log('SEC-06 continuation scoped dependency delta (2026-12-16)');
console.log(`baseline_commit=${baselineCommit}`);
console.log(`baseline_package_json_sha256=${sha256(baselinePkgText)}`);
console.log(`candidate_package_json_sha256=${sha256(currentPkgText)}`);
console.log(`baseline_package_lock_sha256=${sha256(baselineLockText)}`);
console.log(`candidate_package_lock_sha256=${sha256(currentLockText)}`);

// package.json: only the nested override added; everything else byte-semantics identical.
const pkgRestBaseline = { ...baselinePkg };
const pkgRestCandidate = { ...currentPkg };
delete pkgRestBaseline.overrides;
delete pkgRestCandidate.overrides;
assert.deepStrictEqual(pkgRestCandidate, pkgRestBaseline, 'non-override package.json content changed');
console.log('package_json_non_override_content_identical=true');

const baselineOverrides = baselinePkg.overrides;
const currentOverrides = currentPkg.overrides;
const newOverrideKeys = Object.keys(currentOverrides).filter((k) => !(k in baselineOverrides));
const removedOverrideKeys = Object.keys(baselineOverrides).filter((k) => !(k in currentOverrides));
assert.deepStrictEqual(newOverrideKeys, ['@nestjs/swagger']);
assert.deepStrictEqual(removedOverrideKeys, []);
assert.deepStrictEqual(currentOverrides['@nestjs/swagger'], { 'js-yaml': '4.3.2' });
assert.equal('js-yaml' in currentOverrides, false, 'global js-yaml override must not be added');
for (const key of Object.keys(baselineOverrides)) {
  assert.deepStrictEqual(currentOverrides[key], baselineOverrides[key], `override ${key} changed`);
}
assert.equal(currentOverrides.qs, '6.16.1', 'existing qs override must be preserved');
console.log(`overrides_added=${JSON.stringify(newOverrideKeys)}`);
console.log(`overrides_removed=${JSON.stringify(removedOverrideKeys)}`);
console.log(`overrides_added_value=${JSON.stringify(currentOverrides['@nestjs/swagger'])}`);
console.log(`global_js_yaml_override_present=${'js-yaml' in currentOverrides}`);
console.log(`existing_overrides_unchanged=${Object.keys(baselineOverrides).length}/${Object.keys(baselineOverrides).length}`);
console.log(`qs_override=${currentOverrides.qs}`);

// package-lock.json: exact scoped delta only.
assert.equal(currentLock.name, baselineLock.name, 'lock root name changed');
assert.equal(currentLock.lockfileVersion, baselineLock.lockfileVersion, 'lockfileVersion changed');
assert.equal(currentLock.requires, baselineLock.requires, 'lock requires changed');
const baselinePackages = baselineLock.packages;
const currentPackages = currentLock.packages;
const added = Object.keys(currentPackages).filter((k) => !(k in baselinePackages));
const removed = Object.keys(baselinePackages).filter((k) => !(k in currentPackages));
const changed = Object.keys(currentPackages).filter(
  (k) => k in baselinePackages && JSON.stringify(currentPackages[k]) !== JSON.stringify(baselinePackages[k]),
);
assert.deepStrictEqual(added, [], 'lock entries added unexpectedly');
assert.deepStrictEqual(removed, ['node_modules/@nestjs/swagger/node_modules/js-yaml']);
assert.deepStrictEqual(changed, ['node_modules/js-yaml']);
console.log(`lock_added=${JSON.stringify(added)}`);
console.log(`lock_removed=${JSON.stringify(removed)}`);
console.log(`lock_changed=${JSON.stringify(changed)}`);
console.log(`lock_root_name=${currentLock.name} lockfileVersion=${currentLock.lockfileVersion}`);

const removedEntry = baselinePackages['node_modules/@nestjs/swagger/node_modules/js-yaml'];
assert.equal(removedEntry.version, '4.1.0');
console.log(`removed_nested_entry=js-yaml@${removedEntry.version}`);

const topBefore = baselinePackages['node_modules/js-yaml'];
const topAfter = currentPackages['node_modules/js-yaml'];
assert.equal(topBefore.version, '4.3.2');
assert.equal(topAfter.version, '4.3.2');
assert.equal(topAfter.resolved, topBefore.resolved);
assert.equal(topAfter.integrity, topBefore.integrity);
const topBeforeRest = { ...topBefore };
const topAfterRest = { ...topAfter };
delete topBeforeRest.dev;
assert.deepStrictEqual(topAfterRest, topBeforeRest, 'top-level js-yaml entry changed beyond dev flag');
assert.equal(topBefore.dev, true);
assert.equal('dev' in topAfter, false);
console.log(`top_level_js_yaml_version=${topAfter.version} dev_flag=${topBefore.dev}->removed resolved=${topAfter.resolved} integrity=${topAfter.integrity}`);
console.log(`top_level_js_yaml_entry_changes=only_dev_flag_removed`);

// Key consumer entry unaffected; preserves pinned parent Spec and Nest core/platform.
for (const key of [
  'node_modules/@nestjs/swagger',
  'node_modules/@nestjs/core',
  'node_modules/@nestjs/common',
  'node_modules/@nestjs/platform-express',
  'node_modules/qs',
  'node_modules/express',
  'node_modules/body-parser',
  'node_modules/multer',
  'node_modules/cross-spawn',
]) {
  assert.deepStrictEqual(currentPackages[key], baselinePackages[key], `lock entry ${key} changed`);
}
assert.equal(currentPackages['node_modules/@nestjs/swagger'].dependencies['js-yaml'], '4.1.0');
assert.equal(currentPackages['node_modules/@nestjs/swagger'].version, '8.1.0');
assert.equal(currentPackages['node_modules/qs'].version, '6.16.1');
console.log(`swagger_parent=@nestjs/swagger@${currentPackages['node_modules/@nestjs/swagger'].version} unchanged_declared_js_yaml=${currentPackages['node_modules/@nestjs/swagger'].dependencies['js-yaml']}`);
console.log(`preserved_qs=${currentPackages['node_modules/qs'].version}`);
console.log(`preserved_nest_core=${currentPackages['node_modules/@nestjs/core'].version} nest_common=${currentPackages['node_modules/@nestjs/common'].version} nest_platform_express=${currentPackages['node_modules/@nestjs/platform-express'].version}`);
console.log(`nested_js_yaml_entry_present=${'node_modules/@nestjs/swagger/node_modules/js-yaml' in currentPackages}`);
console.log(`changed_other_lock_entries=0`);
console.log('result=PASS');
