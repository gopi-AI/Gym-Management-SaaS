'use strict';

/**
 * SEC-06 continuation baseline-vs-candidate probe comparison.
 * Expects probe outputs produced by verify-js-yaml-probe.js and verify-openapi-probe.js
 * for the baseline (js-yaml 4.1.0) and candidate (js-yaml 4.3.2) states.
 * Run from the repository root: node docs/evidence/sec06-serializer-override-20261216/raw/check-probe-comparison.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rawDir = __dirname;
const read = (name) => JSON.parse(fs.readFileSync(path.join(rawDir, 'runtime', name), 'utf8'));

const yamlBaseline = read('probe-js-yaml-baseline.json');
const yamlCandidate = read('probe-js-yaml-candidate.json');
const openapiBaseline = read('probe-openapi-baseline.json');
const openapiCandidate = read('probe-openapi-candidate.json');

console.log('SEC-06 continuation dependency behavior probe comparison (2026-12-16)');
console.log(`baseline_js_yaml=${yamlBaseline.js_yaml_version} candidate_js_yaml=${yamlCandidate.js_yaml_version}`);
assert.equal(yamlBaseline.js_yaml_version, '4.1.0');
assert.equal(yamlCandidate.js_yaml_version, '4.3.2');
assert.equal(yamlBaseline.js_yaml_path, '<APP_ROOT>/node_modules/@nestjs/swagger/node_modules/js-yaml');
assert.equal(yamlCandidate.js_yaml_path, '<APP_ROOT>/node_modules/js-yaml');
assert.equal(yamlBaseline.top_level_js_yaml_version, '4.3.2');
assert.equal(yamlCandidate.top_level_js_yaml_version, '4.3.2');
console.log(`baseline_path=${yamlBaseline.js_yaml_path} candidate_path=${yamlCandidate.js_yaml_path}`);

assert.deepStrictEqual(yamlBaseline.exports, yamlCandidate.exports);
console.log(`module_exports_count=${yamlCandidate.exports.length} module_exports_identical=true`);

assert.deepStrictEqual(yamlBaseline.load, yamlCandidate.load, 'load control corpus differs');
console.log(`load_control_cases=${Object.keys(yamlBaseline.load).length} load_control_results_identical=true`);

assert.deepStrictEqual(yamlBaseline.load_all, yamlCandidate.load_all, 'loadAll corpus differs');
console.log(`load_all_cases=${Object.keys(yamlBaseline.load_all).length} load_all_results_identical=true`);

const malformedBaseline = { ...yamlBaseline.malformed };
const malformedCandidate = { ...yamlCandidate.malformed };
const mergeSequenceBaseline = malformedBaseline.merge_seq_too_large;
const mergeSequenceCandidate = malformedCandidate.merge_seq_too_large;
delete malformedBaseline.merge_seq_too_large;
delete malformedCandidate.merge_seq_too_large;
assert.deepStrictEqual(malformedBaseline, malformedCandidate, 'malformed input handling differs');
console.log(`malformed_cases=${Object.keys(malformedBaseline).length} malformed_results_identical=true`);

assert.equal(mergeSequenceBaseline.threw, false, 'baseline should accept 101-item merge sequence');
assert.equal(mergeSequenceCandidate.threw, true, 'candidate should reject 101-item merge sequence');
assert.equal(mergeSequenceCandidate.reason, 'abnormal merge sequence size');
console.log(`merge_sequence_limit_baseline_threw=${mergeSequenceBaseline.threw} candidate_threw=${mergeSequenceCandidate.threw} candidate_reason="${mergeSequenceCandidate.reason}"`);

assert.deepStrictEqual(yamlBaseline.dump, yamlCandidate.dump, 'dump output differs');
const dumpCases = Object.keys(yamlBaseline.dump).length;
console.log(`dump_cases=${dumpCases} dump_outputs_identical=true`);

assert.deepStrictEqual(yamlBaseline.dump_invalid, yamlCandidate.dump_invalid, 'dump invalid handling differs');
assert.deepStrictEqual(yamlBaseline.dump_anchors, yamlCandidate.dump_anchors, 'anchored dump differs');
console.log('dump_invalid_and_anchors_identical=true');

// Hostile merge-budget cases: baseline ignores maxTotalMergeKeys; candidate enforces it.
const hostileBaseline = yamlBaseline.hostile_merge;
const hostileCandidate = yamlCandidate.hostile_merge;
for (const name of ['empty_merge_sources_max3', 'repeated_alias_merge_max4', 'merge_chain_max5']) {
  assert.equal(hostileBaseline[name].threw, false, `baseline ${name} should succeed`);
  assert.equal(hostileCandidate[name].threw, true, `candidate ${name} should throw`);
  assert.match(hostileCandidate[name].reason, /^merge keys exceeded maxTotalMergeKeys \(\d+\)$/);
  console.log(`hostile_${name}: baseline_threw=false candidate_threw=true reason="${hostileCandidate[name].reason}"`);
}
assert.deepStrictEqual(
  hostileBaseline.merge_control_within_budget,
  hostileCandidate.merge_control_within_budget,
  'merge control within budget differs',
);
console.log('hostile_merge_control_within_budget_identical=true');

// Hostile prototype pollution cases.
const protoBaseline = yamlBaseline.hostile_prototype;
const protoCandidate = yamlCandidate.hostile_prototype;
for (const name of ['merge_proto_key_into_b', 'merge_inline_proto_key_into_a']) {
  assert.equal(protoBaseline[name].threw, false);
  assert.equal(protoCandidate[name].threw, false);
  assert.equal(protoBaseline[name].object_prototype_polluted, false);
  assert.equal(protoCandidate[name].object_prototype_polluted, false);
  assert.equal(protoBaseline[name].result_proto, 'custom');
  assert.equal(protoBaseline[name].has_own_proto, false);
  assert.equal(protoBaseline[name].inherits_polluted, true);
  assert.equal(protoCandidate[name].result_proto, 'Object.prototype');
  assert.equal(protoCandidate[name].has_own_proto, true);
  assert.equal(protoCandidate[name].inherits_polluted, false);
  console.log(
    `hostile_${name}: baseline_proto=${protoBaseline[name].result_proto}/inherits_polluted=${protoBaseline[name].inherits_polluted} -> candidate_proto=${protoCandidate[name].result_proto}/own_proto=${protoCandidate[name].has_own_proto}/inherits_polluted=${protoCandidate[name].inherits_polluted}`,
  );
}
assert.deepStrictEqual(
  protoBaseline.direct_proto_key_control,
  protoCandidate.direct_proto_key_control,
  'direct __proto__ key control differs',
);
console.log('hostile_direct_proto_key_control_identical=true');

// OpenAPI/Swagger semantic equivalence and version-to-version stability.
console.log('--- OpenAPI/Swagger probe ---');
console.log(`baseline_swagger=${openapiBaseline.swagger_version} baseline_js_yaml=${openapiBaseline.js_yaml_version}`);
console.log(`candidate_swagger=${openapiCandidate.swagger_version} candidate_js_yaml=${openapiCandidate.js_yaml_version}`);
assert.equal(openapiBaseline.swagger_version, '8.1.0');
assert.equal(openapiCandidate.swagger_version, '8.1.0');
assert.equal(openapiBaseline.js_yaml_version, '4.1.0');
assert.equal(openapiCandidate.js_yaml_version, '4.3.2');

for (const [label, probe] of [['baseline', openapiBaseline], ['candidate', openapiCandidate]]) {
  assert.equal(probe.http_json_status, 200, `${label} JSON status`);
  assert.equal(probe.http_yaml_status, 200, `${label} YAML status`);
  assert.equal(probe.json_parse_equals_document, true, `${label} JSON response equals document`);
  assert.equal(probe.yaml_parse_equals_document, true, `${label} YAML response semantically equals document`);
  assert.equal(probe.yaml_parse_equals_http_json, true, `${label} YAML response semantically equals JSON response`);
  assert.equal(probe.direct_dump_equals_http_yaml, true, `${label} direct dump equals YAML route`);
  assert.equal(probe.refs_resolve, true, `${label} refs resolve`);
  assert.deepStrictEqual(probe.unresolved_refs, []);
  assert.equal(probe.endpoint_count, 4, `${label} endpoint count`);
  assert.equal(probe.schemas_count, 5, `${label} schema count`);
  console.log(
    `${label}: refs=${probe.unique_ref_count} unresolved=0 endpoints=${probe.endpoint_count} schemas=${probe.schemas_count} json_eq=${probe.json_parse_equals_document} yaml_eq=${probe.yaml_parse_equals_document} yaml_sha256=${probe.yaml_sha256.slice(0, 16)}…`,
  );
}

assert.deepStrictEqual(openapiBaseline.schemas_names, openapiCandidate.schemas_names);
assert.equal(openapiBaseline.document_canonical_sha256, openapiCandidate.document_canonical_sha256);
assert.equal(openapiBaseline.schemas_sha256, openapiCandidate.schemas_sha256);
assert.deepStrictEqual(openapiBaseline.refs, openapiCandidate.refs);
assert.equal(openapiBaseline.endpoint_inventory_sha256, openapiCandidate.endpoint_inventory_sha256);
assert.deepStrictEqual(openapiBaseline.endpoints, openapiCandidate.endpoints);
assert.equal(openapiBaseline.security_declarations_sha256, openapiCandidate.security_declarations_sha256);
assert.equal(openapiBaseline.security_schemes_sha256, openapiCandidate.security_schemes_sha256);
assert.deepStrictEqual(openapiBaseline.document_security, openapiCandidate.document_security);
assert.deepStrictEqual(openapiBaseline.operation_security, openapiCandidate.operation_security);
console.log(`openapi_baseline_vs_candidate_document_identical=true document_sha256=${openapiCandidate.document_canonical_sha256}`);
console.log(`openapi_yaml_text_identical=${openapiBaseline.yaml_sha256 === openapiCandidate.yaml_sha256}`);
console.log(`endpoint_inventory=${openapiCandidate.endpoints.map((e) => `${e.method} ${e.path}`).join('; ')}`);
console.log(`schemas=${openapiCandidate.schemas_names.join(',')}`);
console.log(`security_schemes=${Object.keys(openapiCandidate.security_schemes).join(',')} document_security=${JSON.stringify(openapiCandidate.document_security)}`);
console.log(`platform=${process.platform}`);
console.log('result=PASS');
