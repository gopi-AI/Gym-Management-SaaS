'use strict';

/**
 * SEC-05 dependency behavior probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-dependency-usage.js
 * Prints deterministic JSON on stdout; exits non-zero on probe failure.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));

function pkgVersion(name) {
  return JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
}
function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}
function nodeRequire(name) {
  return require(path.join(APP_ROOT, 'node_modules', name));
}
function once(emitter, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    emitter.once(event, (...args) => {
      clearTimeout(timer);
      resolve(args);
    });
  });
}

function probeHandlebars() {
  const Handlebars = nodeRequire('handlebars');
  const hb = Handlebars.create();
  hb.registerHelper('upper', (v) => String(v).toUpperCase());
  hb.registerPartial('badge', '[{{label}}]');
  const cases = [
    ['escaped', 'Hello {{name}}!', { name: '<b>&"\'`' }],
    ['raw', '{{{raw}}}', { raw: '<b>&' }],
    ['each_index', '{{#each items}}{{@index}}:{{this}};{{/each}}', { items: ['a', 'b'] }],
    ['if_else', '{{#if flag}}yes{{else}}no{{/if}}', { flag: true }],
    ['helper', '{{upper name}}', { name: 'gym' }],
    ['partial', '{{> badge label="x"}}', {}],
    ['whitespace', '{{~#if flag~}} A {{~/if~}}', { flag: true }],
    ['missing', '[{{missing}}]', {}],
  ];
  const rendered = {};
  for (const [name, template, data] of cases) rendered[name] = hb.compile(template)(data);
  let invalidTemplate;
  try {
    hb.compile('{{#if}}');
    invalidTemplate = { threw: false };
  } catch (err) {
    invalidTemplate = { threw: true, name: err.name, message: err.message };
  }
  const precompiled = Handlebars.precompile('Hi {{name}}');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sec05-tsjest-'));
  let tsJestConfigInit;
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), '{}\n');
    const cli = path.join(APP_ROOT, 'node_modules', 'ts-jest', 'cli.js');
    const run = spawnSync(process.execPath, [cli, 'config:init'], {
      cwd: tmp,
      encoding: 'utf8',
      env: { ...process.env },
    });
    const cfgPath = path.join(tmp, 'jest.config.js');
    const exists = fs.existsSync(cfgPath);
    const content = exists ? fs.readFileSync(cfgPath, 'utf8') : null;
    tsJestConfigInit = {
      exit: run.status,
      file_created: exists,
      content_sha256: content === null ? null : sha256(content),
      content,
      stderr_has_written: /Jest configuration written/.test(run.stderr || ''),
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return {
    version: pkgVersion('handlebars'),
    rendered,
    invalid_template: invalidTemplate,
    precompile_sha256: sha256(precompiled),
    ts_jest_config_init: tsJestConfigInit,
  };
}

function probeCrossSpawn() {
  const spawnCross = nodeRequire('cross-spawn');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sec05-cross-spawn-'));
  const results = {};
  try {
    const nodeCode = 'process.stdout.write(JSON.stringify({argv:process.argv.slice(1),env:process.env.SEC05_PROBE||null}))';
    const args = ['hello world', 'quote"here', 'semi;colon', '$HOME', 'back\\slash', "single'quote"];
    const syncRun = spawnCross.sync(process.execPath, ['-e', nodeCode, ...args], {
      encoding: 'utf8',
      env: { ...process.env, SEC05_PROBE: 'probe-env' },
    });
    results.sync_args_env = { status: syncRun.status, stdout: syncRun.stdout, stderr: syncRun.stderr, error: syncRun.error ? syncRun.error.code : null };

    const exitRun = spawnCross.sync(process.execPath, ['-e', 'process.stdout.write("out");process.stderr.write("err");process.exit(7)'], { encoding: 'utf8' });
    results.exit_code = { status: exitRun.status, stdout: exitRun.stdout, stderr: exitRun.stderr };

    const missing = spawnCross.sync('nonexistent-sec05-command', [], { encoding: 'utf8' });
    results.missing_command = { status: missing.status, error: missing.error ? missing.error.code : null };

    const shellRun = spawnCross.sync('echo shell-ok', [], { shell: true, encoding: 'utf8' });
    results.shell_true = { status: shellRun.status, stdout: shellRun.stdout, stderr: shellRun.stderr };

    const script = path.join(tmp, 'shebang-probe');
    fs.writeFileSync(script, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify(process.argv.slice(2)));\n', { mode: 0o755 });
    const shebangRun = spawnCross.sync(script, ['from-shebang', 'two words'], { encoding: 'utf8' });
    results.shebang_executable = { status: shebangRun.status, stdout: shebangRun.stdout, stderr: shebangRun.stderr, error: shebangRun.error ? shebangRun.error.code : null };

    results.platform = process.platform;
    results.windows_batch_path_exercised = false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { version: pkgVersion('cross-spawn'), results };
}

function probeSourceMapJs() {
  const sm = nodeRequire('source-map-js');
  const postcss = nodeRequire('postcss');
  const version = pkgVersion('source-map-js');

  const gen = new sm.SourceMapGenerator({ file: 'out.js' });
  gen.addMapping({ generated: { line: 1, column: 0 }, original: { line: 1, column: 0 }, source: 'a.ts', name: 'alpha' });
  gen.addMapping({ generated: { line: 2, column: 4 }, original: { line: 1, column: 10 }, source: 'a.ts' });
  gen.setSourceContent('a.ts', 'const alpha = 1;\nconst beta = alpha + 1;\n');
  const flatMap = JSON.parse(gen.toString());
  const flatConsumer = new sm.SourceMapConsumer(flatMap);
  const flatQueries = [
    flatConsumer.originalPositionFor({ line: 1, column: 0 }),
    flatConsumer.originalPositionFor({ line: 2, column: 4 }),
    flatConsumer.originalPositionFor({ line: 9, column: 0 }),
  ];
  const flatContent = flatConsumer.sourceContentFor('a.ts');

  const nestedIndexed = {
    version: 3,
    file: 'indexed.js',
    sections: [
      {
        offset: { line: 0, column: 0 },
        map: {
          version: 3,
          file: 'nested.js',
          sections: [{ offset: { line: 0, column: 0 }, map: flatMap }],
        },
      },
      { offset: { line: 20, column: 0 }, map: flatMap },
    ],
  };
  const indexedConsumer = new sm.SourceMapConsumer(nestedIndexed);
  const indexedResult = {
    sources: indexedConsumer.sources,
    source_content: indexedConsumer.sourceContentFor('a.ts'),
    queries: [
      indexedConsumer.originalPositionFor({ line: 1, column: 0 }),
      indexedConsumer.originalPositionFor({ line: 2, column: 4 }),
    ],
  };

  const cssInput = ':root{--c:#123456}.btn{color:var(--c);margin:0 auto}@media (min-width:600px){.btn{padding:4px 8px}}\n';
  const postcssResult = postcss([]).process(cssInput, {
    from: 'src/app.css',
    to: 'dist/app.css',
    map: { inline: false, annotation: false, sourcesContent: true },
  });
  const postcssCss = postcssResult.css;
  const postcssMap = JSON.parse(postcssResult.map.toString());
  const postcssConsumer = new sm.SourceMapConsumer(postcssMap);
  const postcssQueries = [
    postcssConsumer.originalPositionFor({ line: 1, column: 0 }),
    postcssConsumer.originalPositionFor({ line: 2, column: 0 }),
  ];
  const postcssPipeline = {
    css: postcssCss,
    map_version: postcssMap.version,
    map_file: postcssMap.file,
    map_sources: postcssMap.sources,
    map_names: postcssMap.names,
    map_mappings_sha256: sha256(postcssMap.mappings || ''),
    map_sources_content: postcssMap.sourcesContent,
    consumer_queries: postcssQueries,
    consumer_source_content: postcssMap.sources.length > 0 ? postcssConsumer.sourceContentFor(postcssMap.sources[0]) : null,
  };

  const securityFix = {};
  if (version === '1.2.1') {
    securityFix.oversized_section_offset = { skipped: 'baseline 1.2.1 is vulnerable to CVE-2026-93749; oversized offset not evaluated' };
  } else {
    let oversized;
    try {
      const bad = {
        version: 3,
        file: 'bad.js',
        sections: [{ offset: { line: 10000001, column: 0 }, map: flatMap }],
      };
      new sm.SourceMapConsumer(bad);
      oversized = { threw: false };
    } catch (err) {
      oversized = { threw: true, message: err.message };
    }
    let invalidOffset;
    try {
      new sm.SourceMapConsumer({ version: 3, file: 'bad2.js', sections: [{ offset: { line: -1, column: 0 }, map: flatMap }] });
      invalidOffset = { threw: false };
    } catch (err) {
      invalidOffset = { threw: true, message: err.message };
    }
    securityFix.oversized_section_offset = oversized;
    securityFix.negative_section_offset = invalidOffset;
  }

  return {
    version,
    flat: { map: flatMap, queries: flatQueries, content: flatContent },
    indexed: indexedResult,
    postcss_pipeline: postcssPipeline,
    security_fix_probe: securityFix,
  };
}

async function probeWs() {
  const WebSocket = nodeRequire('ws');
  const { WebSocketServer } = WebSocket;
  const version = pkgVersion('ws');
  const result = { version, events: {}, error: null };
  let server;
  try {
    server = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 1024 });
    await once(server, 'listening');
    const port = server.address().port;
    const serverEvents = { messages: [], ping_payload: null, close: null };
    server.on('connection', (socket) => {
      socket.on('message', (data, isBinary) => {
        serverEvents.messages.push(isBinary ? { binary: Array.from(data) } : { text: data.toString() });
        socket.send(data, { binary: isBinary });
      });
      socket.on('ping', (data) => { serverEvents.ping_payload = data.toString(); });
      socket.on('close', (code, reason) => { serverEvents.close = { code, reason: reason.toString() }; });
      socket.on('error', (err) => { serverEvents.error = err.code || err.message; });
    });

    const client = new WebSocket(`ws://127.0.0.1:${port}/probe`);
    await once(client, 'open');
    const messages = [];
    client.on('message', (data, isBinary) => messages.push(isBinary ? { binary: Array.from(data) } : { text: data.toString() }));

    client.send('hello');
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('text echo timeout')), 5000);
      const onMsg = () => { clearTimeout(t); client.off('message', onMsg); resolve(); };
      client.on('message', onMsg);
    });
    client.send(Buffer.from([1, 2, 3]));
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('binary echo timeout')), 5000);
      const onMsg = () => { clearTimeout(t); client.off('message', onMsg); resolve(); };
      client.on('message', onMsg);
    });

    const pongPromise = once(client, 'pong');
    client.ping('ping-1');
    const [pongData] = await pongPromise;
    const closePromise = once(client, 'close');
    client.close(1000, 'bye');
    const [closeCode, closeReason] = await closePromise;

    result.events.primary = {
      messages,
      server_messages: serverEvents.messages,
      ping_payload: serverEvents.ping_payload,
      pong_payload: pongData.toString(),
      client_close: { code: closeCode, reason: closeReason.toString() },
      server_close: serverEvents.close,
    };

    const client2 = new WebSocket(`ws://127.0.0.1:${port}/max`);
    client2.on('error', () => {});
    await once(client2, 'open');
    const oversizeClose = once(client2, 'close');
    client2.send(Buffer.alloc(2048));
    const [overCode] = await oversizeClose;
    result.events.max_payload = { close_code: overCode, server_error: serverEvents.error || null };
  } catch (err) {
    result.error = err && err.stack ? err.stack : String(err);
  } finally {
    if (server) {
      await new Promise((resolve) => {
        try {
          server.close(() => resolve());
        } catch (_) {
          resolve();
        }
        setTimeout(resolve, 1000);
      });
    }
  }
  return result;
}

function probeZod() {
  const z = nodeRequire('zod');
  const version = pkgVersion('zod');
  const schema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    tags: z.array(z.string()).max(3),
    meta: z.record(z.string(), z.number()).optional(),
  });
  const valid = schema.safeParse({ name: 'Gym', email: 'a@example.test', tags: ['x'], meta: { a: 1 } });
  const invalid = schema.safeParse({ name: 'G', email: 'not-an-email', tags: ['a', 'b', 'c', 'd'], meta: { a: 'x' } });
  const normalise = (r) => ({
    success: r.success,
    data: r.success ? r.data : null,
    issues: r.success ? [] : JSON.parse(JSON.stringify(r.error.issues)),
  });

  let arrayCalls = 0;
  const arraySchema = z.array(z.number().transform((v) => { arrayCalls += 1; return v; })).max(1);
  const arrayResult = arraySchema.safeParse([1, 2, 3]);
  let setCalls = 0;
  const setSchema = z.set(z.number().transform((v) => { setCalls += 1; return v; })).max(1);
  const setResult = setSchema.safeParse(new Set([1, 2, 3]));
  let mapCalls = 0;
  const mapSchema = z.map(z.string(), z.number().transform((v) => { mapCalls += 1; return v; })).max(1);
  const mapResult = mapSchema.safeParse(new Map([['a', 1], ['b', 2], ['c', 3]]));

  const boundary = z.array(z.number()).max(1000).safeParse(Array.from({ length: 1001 }, (_, i) => i));
  const boundaryOk = z.array(z.number()).max(1000).safeParse(Array.from({ length: 1000 }, (_, i) => i));

  return {
    version,
    object_valid: normalise(valid),
    object_invalid: normalise(invalid),
    constrained_array: {
      success: arrayResult.success,
      issues: JSON.parse(JSON.stringify(arrayResult.error ? arrayResult.error.issues : [])),
      element_transform_calls: arrayCalls,
    },
    constrained_set: {
      success: setResult.success,
      issues: JSON.parse(JSON.stringify(setResult.error ? setResult.error.issues : [])),
      element_transform_calls: setCalls,
    },
    constrained_map: {
      success: mapResult.success,
      issues: JSON.parse(JSON.stringify(mapResult.error ? mapResult.error.issues : [])),
      element_transform_calls: mapCalls,
    },
    boundary_over: normalise(boundary),
    boundary_at_limit: { success: boundaryOk.success },
  };
}

(async () => {
  const out = {
    app_root: APP_ROOT,
    node: process.version,
    platform: process.platform,
    handlebars: probeHandlebars(),
    cross_spawn: probeCrossSpawn(),
    source_map_js: probeSourceMapJs(),
    ws: await probeWs(),
    zod: probeZod(),
  };
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  if (out.ws.error) process.exitCode = 1;
})().catch((err) => {
  process.stderr.write((err && err.stack) || String(err));
  process.exit(1);
});
