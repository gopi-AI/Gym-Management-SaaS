'use strict';

/**
 * SEC-06 qs dependency behavior probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-qs-probe.js
 * Prints deterministic JSON on stdout; exits non-zero on probe failure.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));

function pkgVersion(name) {
  return JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
}
function nodeRequire(name) {
  return require(path.join(APP_ROOT, 'node_modules', name));
}

function attempt(fn) {
  try {
    return { threw: false, value: fn() };
  } catch (err) {
    return { threw: true, name: err && err.name, message: err && err.message };
  }
}

function expressRequest(express, method, urlPath, body, contentType) {
  return new Promise((resolve, reject) => {
    const app = express();
    app.use(express.urlencoded({ extended: true }));
    app.all('/probe', (req, res) => {
      res.json({ query: req.query, body: req.body });
    });
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const payload = body === undefined ? null : Buffer.from(body, 'utf8');
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: urlPath,
          method,
          headers: payload
            ? { 'Content-Type': contentType || 'application/x-www-form-urlencoded', 'Content-Length': payload.length }
            : {},
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => { data += chunk; });
          res.on('end', () => {
            server.close(() => {
              let parsed;
              try { parsed = JSON.parse(data); } catch { parsed = data.split(APP_ROOT).join("<APP_ROOT>"); }
              resolve({ status: res.statusCode, body: parsed });
            });
          });
        },
      );
      req.on('error', (err) => server.close(() => reject(err)));
      if (payload) req.write(payload);
      req.end();
    });
  });
}

async function main() {
  const qs = nodeRequire('qs');
  const express = nodeRequire('express');
  const parseCases = {
    simple: 'a=1&b=two',
    duplicate_key: 'a=1&a=2',
    brackets_nested: 'a[b][c]=1&a[b][d]=2',
    array_indices: 'arr[0]=x&arr[1]=y',
    array_brackets: 'arr[]=x&arr[]=y',
    comma_format: 'arr=a,b,c',
    plus_and_percent: 'q=hello+world%20again&p=%E2%9C%93',
    malformed_percent: 'bad=%E0%A4%A&ok=1',
    percent_encoded_brackets: 'a%5Bb%5D=1',
    depth_limit: 'a[b][c][d][e][f][g]=deep',
    prototype_guard: 'toString=x&__proto__[polluted]=1&constructor[prototype][p]=1',
    null_value: 'a&b=',
    unicode: 'u=%F0%9F%98%80',
    semicolon_not_separator: 'a=1;b=2',
  };
  const parsed = {};
  for (const [name, input] of Object.entries(parseCases)) {
    parsed[name] = {
      default: qs.parse(input),
      allowPrototypes: qs.parse(input, { allowPrototypes: true }),
    };
  }
  parsed.depth_control = {
    depth1: qs.parse('a[b][c]=1', { depth: 1 }),
    depth2: qs.parse('a[b][c]=1', { depth: 2 }),
    depth3: qs.parse('a[b][c]=1', { depth: 3 }),
  };
  parsed.array_limit_control = {
    arrayLimit20: qs.parse('a[20]=x'),
    arrayLimit21: qs.parse('a[21]=x'),
    arrayLimit_explicit0: qs.parse('a[0]=x&a[2]=y', { arrayLimit: 0 }),
  };
  parsed.parameter_limit_oversized = (() => {
    const oversized = Array.from({ length: 1200 }, (_, i) => `k${i}=v${i}`).join('&');
    const result = qs.parse(oversized);
    return { total_params: 1200, parsed_keys: Object.keys(result).length, has_k999: Object.prototype.hasOwnProperty.call(result, 'k999'), has_k1000: Object.prototype.hasOwnProperty.call(result, 'k1000') };
  })();
  parsed.charset_and_decoder = {
    latin1: qs.parse('a=%E9', { charset: 'iso-8859-1' }),
    defaultCharset: qs.parse('a=%E9'),
  };

  const stringifyCases = {
    simple: { a: '1', b: 'two' },
    nested: { a: { b: { c: 1 } } },
    arrays_default: { a: ['x', 'y'] },
    arrays_comma_normal: { a: ['x', 'y'] },
    arrays_brackets: { a: ['x', 'y'] },
    money_and_dates: { amount: '1234.56', currency: 'USD', date: '2026-12-16T00:00:00.000Z' },
    special_chars: { q: 'a b&c=d+e/f?g#h', u: '✓' },
    empty_and_null: { a: '', b: null, c: undefined },
  };
  const stringified = {};
  for (const [name, value] of Object.entries(stringifyCases)) {
    const opts = name === 'arrays_comma_normal' ? { arrayFormat: 'comma' } : name === 'arrays_brackets' ? { arrayFormat: 'brackets' } : {};
    stringified[name] = qs.stringify(value, opts);
  }
  stringified.nested_sort = qs.stringify({ b: 1, a: { d: 2, c: 3 } }, { sort: (a, b) => a.localeCompare(b) });
  stringified.comma_char_encoding = qs.stringify({ a: ['x', 'y'] }, { arrayFormat: 'comma', encode: false });
  stringified.repeat_comma_like = qs.stringify({ filter: 'a,b,c', page: '2' });

  const hostile = JSON.parse('{"a":[{"toString":"x"}]}');
  const hostileParsed = qs.parse('a[0][toString]=x', { allowPrototypes: true });
  const plainObjectsHostile = qs.parse('a[][b]=c', { plainObjects: true });
  const callable = { a: [{ toString() { return 'z'; } }] };
  const plainObjectElement = { a: [{ b: 1 }] };
  const security = {
    default_comma_json_hostile: attempt(() => qs.stringify(hostile, { arrayFormat: 'comma' })),
    encode_values_only_json_hostile: attempt(() => qs.stringify(hostile, { arrayFormat: 'comma', encodeValuesOnly: true })),
    allow_prototypes_parse_then_comma: attempt(() => qs.stringify(hostileParsed, { arrayFormat: 'comma' })),
    plain_objects_parse_then_comma: attempt(() => qs.stringify(plainObjectsHostile, { arrayFormat: 'comma' })),
    callable_to_string_control: attempt(() => qs.stringify(callable, { arrayFormat: 'comma' })),
    plain_object_element_control: attempt(() => qs.stringify(plainObjectElement, { arrayFormat: 'comma' })),
    non_comma_format_control: attempt(() => qs.stringify(hostile, { arrayFormat: 'indices' })),
  };

  const expressProbe = {
    get_query: await expressRequest(express, 'GET', '/probe?a[b]=1&a[c]=2&list=x,y&malformed=%E0%A4%A', undefined),
    post_urlencoded: await expressRequest(express, 'POST', '/probe', 'a[b]=1&a[c]=2&empty=&dup=1&dup=2'),
    post_malformed_urlencoded: await expressRequest(express, 'POST', '/probe', 'bad=%E0%A4%A&ok=2'),
    post_oversized_urlencoded: await expressRequest(express, 'POST', '/probe', Array.from({ length: 1100 }, (_, i) => `k${i}=v${i}`).join('&')),
  };

  const output = {
    qs_version: pkgVersion('qs'),
    express_version: pkgVersion('express'),
    body_parser_version: pkgVersion('body-parser'),
    stripe_version: pkgVersion('stripe'),
    parse: parsed,
    stringify: stringified,
    security,
    express: expressProbe,
    platform: process.platform,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
}

main().catch((err) => {
  process.stderr.write((err && err.stack) || String(err));
  process.exit(1);
});
