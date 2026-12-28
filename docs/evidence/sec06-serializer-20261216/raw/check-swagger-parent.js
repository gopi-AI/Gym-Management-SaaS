'use strict';

/**
 * SEC-06 Swagger parent evaluation.
 * Evaluates the published @nestjs/swagger registry metadata for a smallest supported
 * Nest 10-compatible parent that resolves js-yaml 4.1.0 -> 4.3.2 without changing
 * @nestjs/core 10.4.22 or @nestjs/platform-express 10.4.22.
 * Run from the package raw directory: node check-swagger-parent.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const semver = require('/home/cyberbeast/Projects/gym-saas-sec05a-patches-ef3bcd10/node_modules/semver');

const p = JSON.parse(fs.readFileSync(path.join(__dirname, 'packument-nestjs-swagger.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../package-lock.json'), 'utf8'));
const nestCore = lock.packages['node_modules/@nestjs/core'].version;
const nestCommon = lock.packages['node_modules/@nestjs/common'].version;
const nestPlatform = lock.packages['node_modules/@nestjs/platform-express'].version;
const installedSwagger = lock.packages['node_modules/@nestjs/swagger'].version;
const installedJsYaml = lock.packages['node_modules/@nestjs/swagger/node_modules/js-yaml'].version;
const topJsYaml = lock.packages['node_modules/js-yaml'].version;
const targetJsYaml = '4.3.2';

assert.equal(nestCore, '10.4.22');
assert.equal(nestCommon, '10.4.22');
assert.equal(nestPlatform, '10.4.22');
assert.equal(installedSwagger, '8.1.0');
assert.equal(installedJsYaml, '4.1.0');
assert.equal(topJsYaml, targetJsYaml);

const stable = Object.keys(p.versions).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
const nest10 = [];
const nest11plus = [];
const older = [];

for (const v of stable) {
  const meta = p.versions[v];
  const coreRange = meta.peerDependencies && meta.peerDependencies['@nestjs/core'];
  const jy = meta.dependencies && meta.dependencies['js-yaml'];
  const row = { v, coreRange, jsYaml: jy };
  if (coreRange && semver.satisfies(nestCore, coreRange)) nest10.push(row);
  else if (coreRange && (semver.satisfies('11.0.1', coreRange) || semver.satisfies('12.0.0', coreRange))) nest11plus.push(row);
  else older.push(row);
}

const nest10JsYamlPins = [...new Set(nest10.map((r) => r.jsYaml))];
const fixingNest10 = nest10.filter((r) => r.jsYaml !== '4.1.0' || (r.jsYaml && semver.satisfies(targetJsYaml, r.jsYaml)));
const firstNest11 = nest11plus[0];
const latestNest10 = nest10[nest10.length - 1];
const latestPublished = p['dist-tags'].latest;

console.log('SEC-06 Swagger parent evaluation (2026-12-16)');
console.log(`installed_nest_core=${nestCore}`);
console.log(`installed_nest_common=${nestCommon}`);
console.log(`installed_nest_platform_express=${nestPlatform}`);
console.log(`installed_nest_swagger=${installedSwagger}`);
console.log(`installed_nest_swagger_js_yaml_dependency=${lock.packages['node_modules/@nestjs/swagger'].dependencies['js-yaml']}`);
console.log(`installed_nested_js_yaml=${installedJsYaml}`);
console.log(`installed_top_level_js_yaml=${topJsYaml}`);
console.log(`target_js_yaml=${targetJsYaml}`);
console.log(`stable_swagger_versions=${stable.length}`);
console.log(`nest10_compatible_versions=${nest10.length}`);
console.log(`nest10_compatible_range=${nest10[0].v}..${latestNest10.v}`);
console.log(`nest10_latest=${latestNest10.v} peer_core="${latestNest10.coreRange}" js_yaml="${latestNest10.jsYaml}"`);
console.log(`nest10_distinct_js_yaml_pins=${JSON.stringify(nest10JsYamlPins)}`);
console.log(`nest10_parents_resolving_js_yaml_to_4.3.2=${fixingNest10.length}`);
console.log(`nest10_parents_with_js_yaml_pin_not_4.1.0=${nest10.filter((r) => r.jsYaml !== '4.1.0').length}`);
console.log(`first_nest11_requiring_version=${firstNest11 ? firstNest11.v : 'none'} peer_core="${firstNest11 ? firstNest11.coreRange : 'none'}" js_yaml="${firstNest11 ? firstNest11.jsYaml : 'none'}"`);
console.log(`nest11_or_newer_requiring_versions=${nest11plus.length}`);
console.log(`registry_latest=${latestPublished}`);
console.log('supported_parent_resolving_js_yaml=NO_COMPATIBLE_NEST10_PARENT');
console.log('verdict=STOP_FOR_OWNER_APPROVAL_NO_FORCED_OVERRIDE_OR_FRAMEWORK_UPGRADE');

assert.deepStrictEqual(nest10JsYamlPins, ['4.1.0']);
assert.equal(fixingNest10.length, 0);
assert.ok(nest11plus.length > 0);
assert.ok(firstNest11 && /11|12/.test(firstNest11.coreRange));
console.log('result=PASS');
