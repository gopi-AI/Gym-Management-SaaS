'use strict';

/**
 * SEC-06 continuation js-yaml dependency behavior probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-js-yaml-probe.js
 * Resolves js-yaml exactly as @nestjs/swagger resolves it, exercises load/dump
 * compatibility, malformed-input handling and hostile-input behavior.
 * Prints deterministic JSON on stdout; exits non-zero on probe failure.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { execFileSync } = require('child_process');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));
const SWAGGER_ROOT = path.join(APP_ROOT, 'node_modules', '@nestjs', 'swagger');
const swaggerRequire = createRequire(path.join(SWAGGER_ROOT, 'package.json'));
const jsyamlEntry = swaggerRequire.resolve('js-yaml');
const jsyaml = require(jsyamlEntry);
function packageJsonOf(entry) {
  let dir = path.dirname(entry);
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('package.json not found for ' + entry);
    dir = parent;
  }
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
}
const jsyamlPkg = packageJsonOf(jsyamlEntry);
const jsyamlPkgDir = path.dirname(jsyamlEntry);
const topJsYamlPkg = JSON.parse(
  fs.readFileSync(path.join(APP_ROOT, 'node_modules', 'js-yaml', 'package.json'), 'utf8'),
);

function normalizePath(p) {
  return p.split(APP_ROOT).join('<APP_ROOT>');
}

function tag(v, seen) {
  const active = seen || new WeakSet();
  if (v === undefined) return { t: 'undefined' };
  if (v === null) return { t: 'null' };
  const ty = typeof v;
  if (ty === 'string' || ty === 'boolean') return { t: ty, v };
  if (ty === 'number') {
    const n = Number.isNaN(v)
      ? 'NaN'
      : !Number.isFinite(v)
        ? v > 0
          ? 'Infinity'
          : '-Infinity'
        : Object.is(v, -0)
          ? '-0'
          : String(v);
    return { t: 'number', v: n };
  }
  if (ty === 'bigint') return { t: 'bigint', v: String(v) };
  if (v instanceof Date) return { t: 'date', v: v.toISOString() };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
    return { t: 'bytes', hex: Buffer.from(v).toString('hex') };
  }
  if (Array.isArray(v)) return { t: 'array', v: v.map((x) => tag(x, active)) };
  if (v instanceof Set) return { t: 'set', v: [...v].map((x) => tag(x, active)) };
  if (v instanceof Map) {
    return { t: 'map', v: [...v.entries()].map(([k, val]) => [tag(k, active), tag(val, active)]) };
  }
  if (ty === 'object') {
    if (active.has(v)) return { t: 'ref' };
    active.add(v);
    const proto = Object.getPrototypeOf(v);
    const out = {
      t: 'object',
      proto: proto === null ? 'null' : proto === Object.prototype ? 'Object.prototype' : 'custom',
      keys: Object.keys(v)
        .sort()
        .map((k) => [k, tag(v[k], active)]),
    };
    active.delete(v);
    return out;
  }
  return { t: ty };
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function attempt(fn) {
  try {
    return { threw: false, value: tag(fn()) };
  } catch (err) {
    return {
      threw: true,
      name: err && err.name,
      reason: err && err.reason,
      line: err && err.mark ? err.mark.line : null,
      column: err && err.mark ? err.mark.column : null,
      message: String((err && err.message) || err)
        .split('\n')[0]
        .split(APP_ROOT)
        .join('<APP_ROOT>'),
    };
  }
}

function schemaByName(name) {
  if (!name) return undefined;
  return jsyaml[name];
}

const loadCases = {};

loadCases.plain = 'a: 1\nb: [x, y, {z: true}]\n';
loadCases.scalars =
  'ints: [0, 42, -7, 0x10, 0o17]\nfloats: [1.5, .inf, -.inf, .nan, 1e3]\n' +
  'bools: [true, false, yes, no, on, off]\nnulls: [null, ~, Null, NULL]\n' +
  'strings: ["hello", \'single\', plain, "line\\nbreak", "tab\\there"]\n';
loadCases.unicode = 'u: "üñîçødé 😀 ✓"\nescaped: "\\u2713\\uFE0F"\n';
loadCases.anchors_aliases =
  'base: &base {a: 1, b: [2, 3]}\nleft: *base\nright: {<<: *base, c: 4}\n';
loadCases.merge_sequence =
  'a: &a {x: 1}\nb: &b {y: 2}\nc:\n  <<: [*a, *b]\n  z: 3\n';
loadCases.tagged_types =
  'str: !!str 123\nint: !!int "7"\nbin: !!binary SGVsbG8=\n' +
  'ts: 2020-01-02T03:04:05Z\nset: !!set {a: null, b: null}\n' +
  'omap: !!omap\n  - a: 1\n  - b: 2\npairs: !!pairs\n  - x: 1\n  - y: 2\n';
loadCases.json_schema = { src: 'date: 2020-01-02\nnum: 1\n', schema: 'JSON_SCHEMA' };
loadCases.core_schema = { src: 'date: 2020-01-02\nnum: 1\n', schema: 'CORE_SCHEMA' };
loadCases.failsafe_schema = { src: 'a: 1\nb: true\n', schema: 'FAILSAFE_SCHEMA' };
loadCases.json_option = { src: 'a: 1\nb: null\nc: "x"\n', options: { json: true } };
loadCases.circular_alias = 'a: &x\n  self: *x\n';
loadCases.unicode_surrogate = 's: "\\ud83d\\ude00"\n';
loadCases.empty_document = '';
loadCases.comment_only = '# comment only\n';
loadCases.omap_1000 = '!!omap\n' + Array.from({ length: 1000 }, (_, i) => `- k${i}: ${i}`).join('\n') + '\n';

const loadResults = {};
for (const [name, def] of Object.entries(loadCases)) {
  const cfg = typeof def === 'string' ? { src: def } : def;
  const opts = Object.assign({}, cfg.options);
  const schema = schemaByName(cfg.schema);
  if (schema) opts.schema = schema;
  loadResults[name] = attempt(() => jsyaml.load(cfg.src, opts));
}

const loadAllCases = {
  multi_doc: 'a: 1\n---\nb: 2\n---\n- x\n- y\n',
  multi_with_empty: 'a: 1\n---\n---\nb: 2\n',
};
const loadAllResults = {};
for (const [name, src] of Object.entries(loadAllCases)) {
  loadAllResults[name] = attempt(() => jsyaml.loadAll(src));
}

const malformedCases = {
  unterminated_flow_seq: 'a: [1, 2\n',
  unterminated_flow_map: 'a: {b: 1\n',
  tab_indentation: '\ta: 1\n',
  unknown_alias: 'a: *missing\n',
  duplicate_key: 'a: 1\na: 2\n',
  unknown_tag: 'a: !!unknown 1\n',
  unterminated_quote: 'a: "unterminated\n',
  invalid_int_tag: 'a: !!int notanint\n',
  extra_flow_bracket: 'a: [1, 2, 3]]\n',
  omap_duplicate_key: '!!omap\n- a: 1\n- a: 2\n',
  nested_array_key: '? [a, [b]]\n: 1\n',
  merge_non_object: 'a: &a 1\nb: {<<: *a}\n',
  merge_seq_too_large:
    'a: &a {k: 1}\nb: {<<: [' + Array.from({ length: 101 }, () => '*a').join(', ') + ']}\n',
};
const malformedResults = {};
for (const [name, src] of Object.entries(malformedCases)) {
  malformedResults[name] = attempt(() => jsyaml.load(src));
}

function mergeLimitCase(src, options) {
  try {
    return { threw: false, value: tag(jsyaml.load(src, options)) };
  } catch (err) {
    return {
      threw: true,
      name: err && err.name,
      reason: err && err.reason,
      message: String((err && err.message) || err).split('\n')[0],
    };
  }
}

const hostileMergeCases = {
  // GHSA-2883-xcg3-v3hh: repeated empty merge sources must charge the merge budget.
  empty_merge_sources_max3: mergeLimitCase(
    'arr: &arr [{}, {}, {}, {}]\ntargets:\n  - <<: *arr\n  - <<: *arr\n',
    { maxTotalMergeKeys: 3 },
  ),
  // GHSA-h67p-54hq-rp68: repeated aliases in a merge sequence must charge the merge budget.
  repeated_alias_merge_max4: mergeLimitCase(
    'a: &a {k0: 0, k1: 0, k2: 0}\nb:\n  - <<: *a\n  - <<: *a\n',
    { maxTotalMergeKeys: 4 },
  ),
  // GHSA-52cp-r559-cp3m: chained merges must be bounded by the total merge budget.
  merge_chain_max5: mergeLimitCase(
    'a0: &a0 { k0: 0 }\na1: &a1 { <<: *a0, k1: 1 }\na2: &a2 { <<: *a1, k2: 2 }\n' +
      'a3: &a3 { <<: *a2, k3: 3 }\nb: *a3\n',
    { maxTotalMergeKeys: 5 },
  ),
  // control: small merge within budget is unchanged.
  merge_control_within_budget: mergeLimitCase(
    'a: &a {k0: 0, k1: 0}\nb: {<<: *a, k2: 2}\n',
    { maxTotalMergeKeys: 100 },
  ),
};

const hostileChildCode = `
'use strict';
const y = require(process.env.JSYAML_PATH);
const result = y.load(process.env.CASE_SRC);
const target = process.env.CASE_TARGET === 'b' ? result.b : result.a;
const proto = Object.getPrototypeOf(target);
const output = {
  threw: false,
  object_prototype_polluted: Object.prototype.polluted !== undefined,
  result_proto:
    proto === Object.prototype ? 'Object.prototype' : proto === null ? 'null' : 'custom',
  has_own_proto: Object.prototype.hasOwnProperty.call(target, '__proto__'),
  inherits_polluted: target.polluted === true,
  own_keys: Object.keys(target).sort(),
};
process.stdout.write(JSON.stringify(output));
`;

function runHostileChild(src, target) {
  try {
    const stdout = execFileSync(process.execPath, ['-e', hostileChildCode], {
      encoding: 'utf8',
      env: { ...process.env, JSYAML_PATH: jsyamlEntry, CASE_SRC: src, CASE_TARGET: target },
      timeout: 10000,
    });
    return JSON.parse(stdout);
  } catch (err) {
    return {
      threw: true,
      name: err && err.name,
      message: String((err && err.message) || err).split('\n')[0],
    };
  }
}

const hostilePrototypeCases = {
  // GHSA-mh29-5h37-fv8m: merge of a mapping carrying __proto__ must not replace the
  // result object's prototype.
  merge_proto_key_into_b: runHostileChild(
    'a: &a\n  __proto__: {polluted: true}\nb:\n  <<: *a\n',
    'b',
  ),
  merge_inline_proto_key_into_a: runHostileChild(
    'a:\n  <<:\n    __proto__:\n      polluted: true\n  k: 1\n',
    'a',
  ),
  direct_proto_key_control: runHostileChild(
    'a:\n  __proto__:\n    polluted: true\n  b: 1\n',
    'a',
  ),
};

const dumpObjectCases = {
  plain: { a: 1, b: 'x', c: true, d: null, e: [1, 2, 3], nested: { k: 'v' } },
  strings: {
    s1: 'hello: world',
    s2: 'line1\nline2',
    s3: 'üñîçødé 😀',
    s4: '[bracket] {brace}',
    s5: 'yes',
    s6: "quote ' and \"",
  },
  dates: { d: new Date('2020-01-02T03:04:05Z') },
  special: { empty: {}, arr: [], num: 1.5, neg: -0, nan: NaN, inf: Infinity },
  openapi_like: {
    openapi: '3.0.0',
    info: { title: 'Probe', version: '1.0.0' },
    paths: {
      '/members/{memberId}/consents': {
        post: {
          summary: 'Grant consent',
          parameters: [{ name: 'memberId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '201': { description: 'Created' } },
        },
      },
    },
    components: { schemas: { GrantConsentDto: { type: 'object', properties: { consent_type: { type: 'string' } } } } },
    security: [{ bearer: [] }],
  },
};

const dumpOptionSets = {
  default: undefined,
  swagger_yaml_route: { skipInvalid: true, noRefs: true },
  sorted: { lineWidth: 40, noRefs: true, sortKeys: true, quotingType: "'", forceQuotes: false, indent: 2 },
};

const dumpResults = {};
for (const [objName, makeObj] of Object.entries(dumpObjectCases)) {
  for (const [optName, options] of Object.entries(dumpOptionSets)) {
    const key = `${objName}__${optName}`;
    try {
      const obj = typeof makeObj === 'function' ? makeObj() : makeObj;
      const output = jsyaml.dump(obj, options);
      const roundtrip = jsyaml.load(output);
      dumpResults[key] = {
        threw: false,
        length: output.length,
        sha256: sha256(output),
        output,
        roundtrip: tag(roundtrip),
      };
    } catch (err) {
      dumpResults[key] = {
        threw: true,
        name: err && err.name,
        reason: err && err.reason,
        message: String((err && err.message) || err).split('\n')[0],
      };
    }
  }
}

const dumpInvalidCases = {
  undefined_value_skipInvalid: attempt(() =>
    jsyaml.dump({ a: undefined, b: 1 }, { skipInvalid: true, noRefs: true }),
  ),
  function_value_skipInvalid: attempt(() =>
    jsyaml.dump({ a: () => 1, b: 1 }, { skipInvalid: true, noRefs: true }),
  ),
  undefined_without_skipInvalid: attempt(() => jsyaml.dump({ a: undefined })),
};

const anchored = { shared: true };
const anchoredDump = (() => {
  try {
    const output = jsyaml.dump({ x: anchored, y: anchored }, { noRefs: false });
    return { output, sha256: sha256(output), roundtrip: tag(jsyaml.load(output)) };
  } catch (err) {
    return { threw: true, name: err && err.name, message: String((err && err.message) || err) };
  }
})();

const output = {
  node_version: process.version,
  js_yaml_version: jsyamlPkg.version,
  js_yaml_path: normalizePath(jsyamlPkgDir),
  top_level_js_yaml_version: topJsYamlPkg.version,
  exports: Object.keys(jsyaml).sort(),
  load: loadResults,
  load_all: loadAllResults,
  malformed: malformedResults,
  hostile_merge: hostileMergeCases,
  hostile_prototype: hostilePrototypeCases,
  dump: dumpResults,
  dump_invalid: dumpInvalidCases,
  dump_anchors: anchoredDump,
};
process.stdout.write(JSON.stringify(output, null, 2) + '\n');
