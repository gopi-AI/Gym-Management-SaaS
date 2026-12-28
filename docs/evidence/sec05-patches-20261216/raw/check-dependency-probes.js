'use strict';

/**
 * Compare SEC-05 baseline and candidate dependency behavior probe results.
 * Usage: node docs/evidence/sec05-patches-20261216/raw/check-dependency-probes.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.resolve(__dirname, 'runtime');
const baseline = JSON.parse(fs.readFileSync(path.join(dir, 'dependency-usage-baseline.json'), 'utf8'));
const candidate = JSON.parse(fs.readFileSync(path.join(dir, 'dependency-usage-candidate.json'), 'utf8'));

const assertSame = (label, a, b) => assert.deepStrictEqual(a, b, `${label} differs between baseline and candidate`);

// Handlebars template generation and ts-jest config:init consumer path.
assert.equal(baseline.handlebars.version, '4.7.9');
assert.equal(candidate.handlebars.version, '4.7.10');
assertSame('handlebars rendered output', candidate.handlebars.rendered, baseline.handlebars.rendered);
assertSame('handlebars invalid template', candidate.handlebars.invalid_template, baseline.handlebars.invalid_template);
assertSame('handlebars precompile', candidate.handlebars.precompile_sha256, baseline.handlebars.precompile_sha256);
assertSame('ts-jest config:init shape', {
  exit: candidate.handlebars.ts_jest_config_init.exit,
  file_created: candidate.handlebars.ts_jest_config_init.file_created,
  content_sha256: candidate.handlebars.ts_jest_config_init.content_sha256,
  stderr_has_written: candidate.handlebars.ts_jest_config_init.stderr_has_written,
}, {
  exit: baseline.handlebars.ts_jest_config_init.exit,
  file_created: baseline.handlebars.ts_jest_config_init.file_created,
  content_sha256: baseline.handlebars.ts_jest_config_init.content_sha256,
  stderr_has_written: baseline.handlebars.ts_jest_config_init.stderr_has_written,
});

// Cross-spawn POSIX subprocess behavior.
assert.equal(baseline.cross_spawn.version, '7.0.6');
assert.equal(candidate.cross_spawn.version, '7.1.0');
assertSame('cross-spawn POSIX behavior', candidate.cross_spawn.results, baseline.cross_spawn.results);
assert.equal(candidate.cross_spawn.results.windows_batch_path_exercised, false);
assert.equal(baseline.cross_spawn.results.windows_batch_path_exercised, false);
assert.equal(candidate.cross_spawn.results.shebang_executable.status, 0);

// source-map-js source maps and PostCSS production pipeline.
assert.equal(baseline.source_map_js.version, '1.2.1');
assert.equal(candidate.source_map_js.version, '1.2.2');
assertSame('source-map-js flat map', candidate.source_map_js.flat, baseline.source_map_js.flat);
assertSame('source-map-js indexed map', candidate.source_map_js.indexed, baseline.source_map_js.indexed);
assertSame('postcss pipeline', candidate.source_map_js.postcss_pipeline, baseline.source_map_js.postcss_pipeline);
assert.equal(candidate.source_map_js.security_fix_probe.oversized_section_offset.threw, true);
assert.match(candidate.source_map_js.security_fix_probe.oversized_section_offset.message, /must not exceed 10000000/);
assert.equal(candidate.source_map_js.security_fix_probe.negative_section_offset.threw, true);
assert.equal(baseline.source_map_js.security_fix_probe.oversized_section_offset.skipped !== undefined, true);

// ws WebSocket behavior.
assert.equal(baseline.ws.version, '8.22.0');
assert.equal(candidate.ws.version, '8.23.0');
assert.equal(candidate.ws.error, null);
assert.equal(baseline.ws.error, null);
assertSame('ws events', candidate.ws.events, baseline.ws.events);
assert.equal(candidate.ws.events.primary.pong_payload, 'ping-1');
assert.equal(candidate.ws.events.primary.client_close.code, 1000);
assert.equal(candidate.ws.events.max_payload.close_code, 1009);

// zod schema validation and constrained-collection size gate.
assert.equal(baseline.zod.version, '4.6.5');
assert.equal(candidate.zod.version, '4.6.6');
for (const key of ['object_valid', 'object_invalid', 'boundary_over', 'boundary_at_limit']) {
  assertSame(`zod ${key}`, candidate.zod[key], baseline.zod[key]);
}
for (const key of ['constrained_array', 'constrained_set', 'constrained_map']) {
  assertSame(`zod ${key} issues`, candidate.zod[key].issues, baseline.zod[key].issues);
  assert.deepStrictEqual(candidate.zod[key].issues.map((i) => i.code), ['too_big']);
  assert.equal(candidate.zod[key].element_transform_calls, 0, `${key} candidate should gate size before elements`);
  assert.equal(baseline.zod[key].element_transform_calls, 3, `${key} baseline iterated all elements`);
}

console.log('baseline_versions=' + JSON.stringify({
  handlebars: baseline.handlebars.version,
  'cross-spawn': baseline.cross_spawn.version,
  'source-map-js': baseline.source_map_js.version,
  ws: baseline.ws.version,
  zod: baseline.zod.version,
}));
console.log('candidate_versions=' + JSON.stringify({
  handlebars: candidate.handlebars.version,
  'cross-spawn': candidate.cross_spawn.version,
  'source-map-js': candidate.source_map_js.version,
  ws: candidate.ws.version,
  zod: candidate.zod.version,
}));
console.log('ts_jest_config_init_sha256=' + candidate.handlebars.ts_jest_config_init.content_sha256);
console.log('postcss_css_sha256=' + require('node:crypto').createHash('sha256').update(candidate.source_map_js.postcss_pipeline.css).digest('hex'));
console.log('source_map_offset_guard=' + JSON.stringify(candidate.source_map_js.security_fix_probe));
console.log('ws_events=' + JSON.stringify(candidate.ws.events));
console.log('zod_element_transform_calls=' + JSON.stringify({
  baseline: {
    array: baseline.zod.constrained_array.element_transform_calls,
    set: baseline.zod.constrained_set.element_transform_calls,
    map: baseline.zod.constrained_map.element_transform_calls,
  },
  candidate: {
    array: candidate.zod.constrained_array.element_transform_calls,
    set: candidate.zod.constrained_set.element_transform_calls,
    map: candidate.zod.constrained_map.element_transform_calls,
  },
}));
console.log('result=PASS');
