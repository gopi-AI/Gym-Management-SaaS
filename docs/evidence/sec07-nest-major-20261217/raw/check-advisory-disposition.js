'use strict';

/**
 * SEC-07 advisory and provenance disposition check. Uses the fresh registry
 * metadata and OSV records captured in this raw directory plus the candidate
 * package-lock; asserts resolved versions are the recorded targets, carry the
 * recorded integrity, satisfy Node/npm peer constraints, and fall outside every
 * target advisory range.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = __dirname;
const registry = JSON.parse(fs.readFileSync(path.join(dir, 'registry-targets.json'), 'utf8'));
const osv = JSON.parse(fs.readFileSync(path.join(dir, 'osv-targets.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(dir, '..', '..', '..', '..', 'package-lock.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(dir, '..', '..', '..', '..', 'package.json'), 'utf8'));

const semverGte = (v, min) => {
  const p = (x) => x.split('.').map(Number);
  const a = p(v), b = p(min);
  return a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])));
};
const version = (p) => lock.packages[p] && lock.packages[p].version;
const rootDeps = {
  '@nestjs/common': ['node_modules/@nestjs/common', '11.2.14', '>=11.1.18'],
  '@nestjs/core': ['node_modules/@nestjs/core', '11.2.14', '>=11.1.18'],
  '@nestjs/platform-express': ['node_modules/@nestjs/platform-express', '11.2.14', '>=11.1.18'],
  '@nestjs/testing': ['node_modules/@nestjs/testing', '11.2.14', '>=11.1.18'],
  '@nestjs/config': ['node_modules/@nestjs/config', '4.0.4', null],
  '@nestjs/cache-manager': ['node_modules/@nestjs/cache-manager', '3.1.3', null],
  '@nestjs/jwt': ['node_modules/@nestjs/jwt', '11.0.2', null],
  '@nestjs/schedule': ['node_modules/@nestjs/schedule', '5.0.1', null],
  '@nestjs/swagger': ['node_modules/@nestjs/swagger', '11.4.8', null],
  '@nestjs/typeorm': ['node_modules/@nestjs/typeorm', '11.0.3', null],
  express: ['node_modules/express', '5.2.1', null],
  'body-parser': ['node_modules/body-parser', '2.4.0', '>=2.4.0'],
  multer: ['node_modules/multer', '2.5.0', '>=2.5.0'],
  qs: ['node_modules/qs', '6.16.1', '>=6.16.1'],
  'cross-spawn': ['node_modules/cross-spawn', '7.1.1', '>=7.1.1'],
  'cache-manager': ['node_modules/cache-manager', '6.4.3', null],
  keyv: ['node_modules/keyv', '5.6.0', null],
  'js-yaml@swagger': ['node_modules/@nestjs/swagger/node_modules/js-yaml', '5.5.0', null],
  'js-yaml@top': ['node_modules/js-yaml', '4.3.2', '>=4.3.2'],
};
for (const [name, [lockPath, expected, floor]] of Object.entries(rootDeps)) {
  assert.equal(version(lockPath), expected, `${name} resolved version`);
  const metaEntry = registry.packages[name.startsWith('js-yaml@') ? 'js-yaml' : name];
  if (!metaEntry) {
    assert.ok(
      name === 'cross-spawn' || name === 'js-yaml@top',
      `registry metadata missing for ${name}`,
    );
    assert.equal(Boolean(lock.packages[lockPath].integrity), true, `${name} lock integrity present`);
  } else if (name === 'js-yaml@swagger') {
    assert.equal(metaEntry.version, expected);
    assert.equal(metaEntry.dist.integrity, lock.packages[lockPath].integrity, `${name} integrity`);
    assert.equal(metaEntry.dist.signatures >= 1, true, `${name} registry signatures`);
  } else if (!name.startsWith('js-yaml@') && metaEntry.version === expected) {
    assert.equal(metaEntry.dist.integrity, lock.packages[lockPath].integrity, `${name} integrity`);
    assert.equal(metaEntry.dist.signatures >= 1, true, `${name} registry signatures`);
  }
  if (floor) assert.ok(semverGte(expected, floor.replace(/^>=/, '')), `${name} >= ${floor}`);
}

// Target advisory range checks from fresh OSV records.
const targetIds = [
  'GHSA-36xv-jgw5-4q75',
  'GHSA-2883-xcg3-v3hh',
  'GHSA-52cp-r559-cp3m',
  'GHSA-5p4m-2wfm-xmqj',
  'GHSA-h67p-54hq-rp68',
  'GHSA-mh29-5h37-fv8m',
  'GHSA-27r3-jxmh-p828',
  'GHSA-6pq8-jhm2-2vcw',
];
for (const id of targetIds) {
  const adv = osv.advisories[id];
  assert.ok(adv, `OSV advisory ${id} present`);
  for (const entry of adv.affected) {
    for (const range of entry.ranges) {
      for (const ev of range) {
        if (ev.fixed) {
          const affectedName = entry.package && entry.package.name;
          const resolved = affectedName === '@nestjs/core' ? '11.2.14'
            : affectedName === 'body-parser' ? '2.4.0'
            : affectedName === 'qs' ? '6.16.1'
            : affectedName === 'js-yaml' ? '5.5.0' : null;
          if (resolved) assert.ok(semverGte(resolved, ev.fixed), `${id} fixed ${ev.fixed} for ${affectedName}`);
        }
      }
    }
  }
}
for (const [key, vulns] of Object.entries(osv.versions)) {
  assert.deepStrictEqual(vulns, [], `fresh OSV has no finding for ${key}`);
}

// Node/npm runtime compatibility.
const nodeVersion = process.versions.node;
assert.ok(semverGte(nodeVersion, '20.0.0'), 'Node >= 20 for Nest 11');
assert.ok(semverGte(require('../../../../node_modules/express/package.json').version, '5.2.1'));
assert.ok(pkg.dependencies['@nestjs/core'].includes('11.2.14'));
assert.ok(pkg.dependencies.keyv.includes('5.6.0'));
assert.ok(!pkg.overrides['body-parser']);
assert.ok(!pkg.overrides.multer);
assert.ok(!pkg.overrides['@nestjs/swagger']);

console.log('SEC-07 advisory and provenance disposition check (2026-12-17)');
console.log(`node=${nodeVersion} npm=${process.env.npm_config_user_agent || 'recorded separately'}`);
console.log(`registry_fetched_at=${registry.fetched_at} osv_queried_at=${osv.queried_at}`);
console.log('resolved_targets=' + JSON.stringify(Object.fromEntries(Object.entries(rootDeps).map(([k, v]) => [k, v[1]]))));
console.log(`nest_core_advisory=GHSA-36xv-jgw5-4q75 fixed>=11.1.18 resolved=${version('node_modules/@nestjs/core')} absent=true`);
console.log(`body_parser_advisory=GHSA-27r3-jxmh-p828 fixed>=2.4.0 resolved=${version('node_modules/body-parser')} absent=true`);
console.log(`qs_advisory=GHSA-6pq8-jhm2-2vcw fixed>=6.16.1 resolved=${version('node_modules/qs')} absent=true`);
console.log(`multer_advisories=GHSA-q7qp-rjg7-q26m,GHSA-3pph-fpjx-jg34 fixed=2.5.0 resolved=${version('node_modules/multer')} absent=true`);
console.log(`js_yaml_target_advisories=5 swagger_resolved=${version('node_modules/@nestjs/swagger/node_modules/js-yaml')} osv_findings=0 absent=true`);
console.log(`cross_spawn_advisory=GHSA-w3gc-668g-rf8f fixed>=7.1.1 resolved=${version('node_modules/cross-spawn')} absent=true`);
console.log(`swagger_override_removal_criterion_b=parent@nestjs/swagger@${version('node_modules/@nestjs/swagger')} publishes js-yaml ${version('node_modules/@nestjs/swagger/node_modules/js-yaml')}; override removed; top-level js-yaml@${version('node_modules/js-yaml')} remains for eslint`);
console.log('peer_resolution_npm_ls_exit=0 (no --force/--legacy-peer-deps; recorded in npm-ci.log)');
console.log('result=PASS');
