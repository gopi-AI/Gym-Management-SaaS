'use strict';

/**
 * SEC-06 continuation registry metadata, parent-matrix and advisory disposition check.
 * Uses the fresh registry packument and OSV records sealed in this raw directory.
 * Run from the repository root: node docs/evidence/sec06-serializer-override-20261216/raw/check-registry-advisory.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../../../..');
const semver = require(path.join(root, 'node_modules', 'semver'));
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));

const registry = readJson('registry-js-yaml-4.3.2.json');
const packument = readJson('packument-js-yaml.json');
const swaggerPackument = readJson('packument-nestjs-swagger.json');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

console.log('SEC-06 continuation registry and advisory check (2026-12-16)');
assert.equal(registry.name, 'js-yaml');
assert.equal(registry.version, '4.3.2');
assert.equal(registry.dist.tarball, 'https://registry.npmjs.org/js-yaml/-/js-yaml-4.3.2.tgz');
assert.equal(
  registry.dist.integrity,
  'sha512-SFNOvSJ+Dgf/9An904Yx+CgSlIPCkIpao4qo51lpee25TIRejdH3rhR4EZMGoNx3/TP3O+wzWuiTFl4sqbltzA==',
);
assert.equal(registry.dist.shasum, '8e44fb14a2643c59726bb15787b5f1512cb3d3fb');
assert.deepStrictEqual(registry.dependencies, { argparse: '^2.0.1' });
assert.equal(registry.peerDependencies, undefined);
assert.equal(registry.engines, undefined, 'unexpected engines constraint');
assert.equal(registry.license, 'MIT');
assert.equal(registry.exports['.'].require, './index.js');
assert.deepStrictEqual(registry.dist.signatures.map((s) => s.keyid), [
  'SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U',
  'SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U',
]);
assert.equal(registry.dist.attestations, undefined);
const lifecycleNames = ['preinstall', 'install', 'postinstall', 'preprepare', 'prepare', 'postprepare', 'preuninstall', 'uninstall', 'postuninstall'];
const presentHooks = lifecycleNames.filter((k) => registry.scripts && k in registry.scripts);
assert.deepStrictEqual(presentHooks, [], 'install lifecycle hooks present');
assert.equal(packument.time['4.3.2'], '2026-08-26T20:42:48.747Z');
const lockEntry = lock.packages['node_modules/js-yaml'];
assert.equal(lockEntry.version, registry.version);
assert.equal(lockEntry.resolved, registry.dist.tarball);
assert.equal(lockEntry.integrity, registry.dist.integrity);
const argparse = lock.packages['node_modules/argparse'];
assert.ok(argparse && semver.satisfies(argparse.version, registry.dependencies.argparse));
console.log(`js_yaml_target=tarball=${registry.dist.tarball} integrity=${registry.dist.integrity} shasum=${registry.dist.shasum}`);
console.log(`js_yaml_engines=none dependencies=${JSON.stringify(registry.dependencies)} license=${registry.license} install_hooks=none signatures=${registry.dist.signatures.length} attestations=none`);
console.log(`js_yaml_publish_time=${packument.time['4.3.2']} registry_latest=${packument['dist-tags'].latest} explicit_authorized_target=${registry.version}`);
console.log(`argparse_resolved=${argparse.version} satisfies=${registry.dependencies.argparse}`);
console.log(`lock_matches_registry_integrity=${lockEntry.version === registry.version && lockEntry.resolved === registry.dist.tarball && lockEntry.integrity === registry.dist.integrity}`);

// Parent matrix remains as measured at the SEC-06 stop: every Nest 10-compatible
// @nestjs/swagger version pins js-yaml 4.1.0, so the scoped override is the only
// authorized path.
const nestCore = lock.packages['node_modules/@nestjs/core'].version;
const stable = Object.keys(swaggerPackument.versions).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
const nest10 = stable.filter((v) => {
  const peer = swaggerPackument.versions[v].peerDependencies || {};
  return peer['@nestjs/core'] && semver.satisfies(nestCore, peer['@nestjs/core']);
});
const pins = [...new Set(nest10.map((v) => (swaggerPackument.versions[v].dependencies || {})['js-yaml']))];
assert.equal(nestCore, '10.4.22');
assert.equal(nest10.length, 47);
assert.deepStrictEqual(pins, ['4.1.0']);
console.log(`swagger_parent_nest10_versions=${nest10.length} range=${nest10[0]}..${nest10[nest10.length - 1]} js_yaml_pins=${JSON.stringify(pins)} registry_latest=${swaggerPackument['dist-tags'].latest}`);

const advisoryIds = [
  'GHSA-2883-xcg3-v3hh',
  'GHSA-52cp-r559-cp3m',
  'GHSA-5p4m-2wfm-xmqj',
  'GHSA-h67p-54hq-rp68',
  'GHSA-mh29-5h37-fv8m',
];
for (const id of advisoryIds) {
  const osv = readJson(`osv-${id}.json`);
  assert.equal(osv.id, id);
  const affectedRecords = (osv.affected || []).filter((a) => a.package && a.package.name === 'js-yaml');
  assert.ok(affectedRecords.length > 0, `${id} js-yaml package missing`);
  let matched = null;
  for (const affected of affectedRecords) {
    for (const range of affected.ranges || []) {
      for (const ev of range.events || []) {
        if (ev.fixed) {
          const spec = `>=${ev.introduced || '0'} <${ev.fixed}`;
          if (semver.satisfies('4.1.0', spec)) {
            matched = { spec, fixed: ev.fixed };
          }
        }
      }
    }
  }
  assert.ok(matched, `${id} does not cover 4.1.0`);
  assert.equal(semver.satisfies('4.1.0', matched.spec), true);
  assert.equal(semver.satisfies('4.3.2', matched.spec), false);
  assert.ok(semver.lte(matched.fixed, '4.3.2'), `${id} fixed beyond 4.3.2`);
  const severity = (osv.severity && osv.severity[0] && osv.severity[0].score) || 'unknown';
  console.log(`${id}: affected="${matched.spec}" fixed=${matched.fixed} v4.1.0_affected=true v4.3.2_affected=false cvss=${severity}`);
}

// Fresh OSV records are semantically equal to the sealed SEC-06 stop-phase records
// (GHSA-5p4m/GHSA-h67p/GHSA-mh29 differ only in JSON object key ordering).
const canonicalJson = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
};
const priorDir = path.join(root, 'docs/evidence/sec06-serializer-20261216/raw');
let byteIdentical = 0;
for (const id of advisoryIds) {
  const freshText = fs.readFileSync(path.join(__dirname, `osv-${id}.json`), 'utf8');
  const priorText = fs.readFileSync(path.join(priorDir, `osv-${id}.json`), 'utf8');
  if (freshText === priorText) byteIdentical += 1;
  assert.equal(canonicalJson(JSON.parse(freshText)), canonicalJson(JSON.parse(priorText)), `${id} OSV record changed semantically from prior sealed record`);
}
console.log(`osv_records_semantically_equal_to_prior_sealed=${advisoryIds.length}/${advisoryIds.length} byte_identical=${byteIdentical}/${advisoryIds.length}`);
console.log('result=PASS');
