'use strict';

/**
 * SEC-07 baseline-control vs candidate behavior comparison over the four
 * replayable probes in raw/runtime. Run from the candidate repository root.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, 'runtime');
const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));

// 1. Express surface (route matching, middleware, query/body parsing).
const eb = load('probe-express-surface-baseline.json');
const ec = load('probe-express-surface-candidate.json');
assert.equal(eb.express_version, '4.22.1');
assert.equal(ec.express_version, '5.2.1');
assert.equal(eb.body_parser_version, '1.20.9');
assert.equal(ec.body_parser_version, '2.4.0');
assert.equal(eb.query_parser, 'extended');
assert.equal(ec.query_parser, 'extended');
assert.deepStrictEqual(ec.query_results, eb.query_results);
assert.deepStrictEqual(ec.route_results, eb.route_results);
console.log('express_surface: query_cases=' + Object.keys(eb.query_results).length +
  ' route_cases=' + Object.keys(eb.route_results).length +
  ' all_identical=true express=' + eb.express_version + '->' + ec.express_version +
  ' body_parser=' + eb.body_parser_version + '->' + ec.body_parser_version +
  ' query_parser=extended');

// 2. OpenAPI / Swagger.
const ob = load('probe-openapi-baseline.json');
const oc = load('probe-openapi-candidate.json');
assert.equal(ob.swagger_version, '8.1.0');
assert.equal(oc.swagger_version, '11.4.8');
assert.equal(ob.js_yaml_version, '4.3.2');
assert.equal(oc.js_yaml_version, '5.5.0');
for (const key of [
  'document_canonical_sha256',
  'schemas_sha256',
  'schemas_count',
  'schemas_names',
  'refs',
  'unique_ref_count',
  'unresolved_refs',
  'refs_resolve',
  'endpoint_count',
  'endpoints',
  'endpoint_inventory_sha256',
  'document_security',
  'security_schemes',
  'security_schemes_sha256',
  'operation_security',
  'security_declarations_sha256',
  'yaml_sha256',
  'yaml_length',
  'http_json_status',
  'http_json_content_type',
  'http_yaml_status',
  'http_yaml_content_type',
]) {
  assert.deepStrictEqual(oc[key], ob[key], `openapi mismatch on ${key}`);
}
assert.equal(oc.http_json_status, 200);
assert.equal(oc.http_yaml_status, 200);
assert.equal(oc.yaml_parse_equals_document, true);
assert.equal(oc.json_parse_equals_document, true);
assert.equal(oc.yaml_parse_equals_http_json, true);
assert.equal(oc.direct_dump_equals_http_yaml, true);
console.log('openapi: document_sha256=' + oc.document_canonical_sha256 +
  ' yaml_sha256=' + oc.yaml_sha256 +
  ' swagger=' + ob.swagger_version + '->' + oc.swagger_version +
  ' js_yaml=' + ob.js_yaml_version + '->' + oc.js_yaml_version +
  ' schemas=' + oc.schemas_count + ' endpoints=' + oc.endpoint_count +
  ' refs_resolve=' + oc.refs_resolve + ' document_identical=true yaml_identical=true');

// 3. js-yaml controls and security.
const yb = load('probe-js-yaml-baseline.json');
const yc = load('probe-js-yaml-candidate.json');
assert.equal(yb.js_yaml_version, '4.3.2');
assert.equal(yc.js_yaml_version, '5.5.0');
const dumpOutput = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k,
  v.threw ? { threw: true, name: v.name, message: v.message } : { threw: false, length: v.length, sha256: v.sha256, output: v.output },
]));
assert.deepStrictEqual(dumpOutput(yc.dump), dumpOutput(yb.dump));
assert.deepStrictEqual(yc.dump_invalid, yb.dump_invalid);
assert.deepStrictEqual(yc.dump_anchors, yb.dump_anchors);
for (const [name, result] of Object.entries(yc.hostile_prototype)) {
  if (result.threw) continue;
  assert.equal(result.object_prototype_polluted, false, `prototype polluted: ${name}`);
  assert.equal(result.inherits_polluted, false, `inherits polluted: ${name}`);
}
const diffKeys = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])]
  .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
  .sort();
const loadDiffs = diffKeys(yb.load, yc.load);
const malformedDiffs = diffKeys(yb.malformed, yc.malformed);
const hostileMergeDiffs = diffKeys(yb.hostile_merge, yc.hostile_merge);
const hostileProtoDiffs = diffKeys(yb.hostile_prototype, yc.hostile_prototype);
const roundtripDiffs = diffKeys(yb.dump, yc.dump);
console.log('yaml: dump_cases=' + Object.keys(yb.dump).length + ' output_identical=' +
  (JSON.stringify(dumpOutput(yb.dump)) === JSON.stringify(dumpOutput(yc.dump))) +
  ' roundtrip_deltas=' + JSON.stringify(roundtripDiffs) +
  ' dump_invalid_identical=' + (JSON.stringify(yb.dump_invalid) === JSON.stringify(yc.dump_invalid)) +
  ' anchors_identical=' + (JSON.stringify(yb.dump_anchors) === JSON.stringify(yc.dump_anchors)));
console.log('yaml_hostile_prototype_candidate: object_prototype_polluted=false inherits_polluted=false cases=' +
  JSON.stringify(yc.hostile_prototype));
console.log('yaml_load_behavior_deltas: load=' + JSON.stringify(loadDiffs) +
  ' malformed=' + JSON.stringify(malformedDiffs) +
  ' hostile_merge=' + JSON.stringify(hostileMergeDiffs) +
  ' hostile_prototype=' + JSON.stringify(hostileProtoDiffs) +
  ' (application path is Swagger dump only; see README)');

// 4. qs controls (direct qs parse/stringify/security identical; Express wrapper delta expected).
const qb = load('probe-qs-baseline.json');
const qc = load('probe-qs-candidate.json');
assert.equal(qb.qs_version, '6.16.1');
assert.equal(qc.qs_version, '6.16.1');
assert.deepStrictEqual(qc.parse, qb.parse);
assert.deepStrictEqual(qc.stringify, qb.stringify);
assert.deepStrictEqual(qc.security, qb.security);
const expressStatusesEqual = Object.keys(qb.express).every((k) =>
  qb.express[k].status === qc.express[k].status);
assert.equal(expressStatusesEqual, true);
console.log('qs: version=' + qc.qs_version +
  ' parse_identical=true stringify_identical=true security_identical=true' +
  ' express_wrapper_statuses_identical=true express_wrapper_body_deltas=' +
  JSON.stringify(diffKeys(qb.express, qc.express)) +
  ' (raw Express 5 default query/body-parser shape; app sets query parser extended and uses Nest parsers)');

// 5. Compiled upload error contract.
const ub = load('probe-upload-errors-baseline.json');
const uc = load('probe-upload-errors-candidate.json');
for (const key of ['valid', 'unexpectedError', 'duplicateFileParts', 'oversizedFieldValue', 'missingDocumentType']) {
  assert.deepStrictEqual(uc.results[key], ub.results[key], `upload error contract mismatch on ${key}`);
}
assert.equal(ub.results.partsOver1000.status, 201);
assert.equal(uc.results.partsOver1000.status, 400);
assert.equal(uc.results.partsOver1000.body.message, 'Too many parts');
console.log('upload_errors: established_cases_identical=true cases=5 ' +
  'parts_over_1000_baseline=201 candidate=400/Too-many-parts (Nest 11.2.14 default parts limit 1000; new framework limit recorded as compatibility exception)');

console.log('result=PASS');
