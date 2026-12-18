'use strict';

/**
 * SEC-07 Nest 11 / Express 5 surface probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-express-surface-probe.js
 * Probes the Express layer that @nestjs/platform-express uses: route matching,
 * middleware, default query parsing and JSON body parsing/error shapes.
 * Normalizes APP_ROOT out of any captured output so baseline and candidate are
 * directly comparable. Prints deterministic JSON.
 */
const path = require('path');
const fs = require('fs');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));
const expressPkg = JSON.parse(
  fs.readFileSync(path.join(APP_ROOT, 'node_modules', 'express', 'package.json'), 'utf8'),
);
const express = require(path.join(APP_ROOT, 'node_modules', 'express'));
const bodyParserPkg = JSON.parse(
  fs.readFileSync(path.join(APP_ROOT, 'node_modules', 'body-parser', 'package.json'), 'utf8'),
);
const bodyParser = require(path.join(APP_ROOT, 'node_modules', 'body-parser'));

function normalize(value) {
  if (typeof value === 'string') return value.split(APP_ROOT).join('<APP_ROOT>');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = normalize(value[key]);
    return out;
  }
  return value;
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
    return out;
  }
  return value;
}

async function main() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.QUERY_PARSER) app.set('query parser', process.env.QUERY_PARSER);
  app.use((req, res, next) => {
    res.setHeader('x-probe-middleware', '1');
    next();
  });
  app.use(bodyParser.json({ inflate: false }));
  app.use(bodyParser.urlencoded({ extended: true, inflate: false }));

  app.get('/probe/items/:id', (req, res) => {
    res.json({ params: sortValue(req.params), query: sortValue(req.query), path: req.path, method: req.method });
  });
  app.get('/probe/items/:id/child/:childId', (req, res) => {
    res.json({ params: sortValue(req.params), query: sortValue(req.query), path: req.path });
  });
  app.post('/probe/body', (req, res) => {
    res.json({ body: sortValue(req.body), contentType: req.headers['content-type'] || null });
  });
  app.use((err, req, res, _next) => {
    res.status(err.status || err.statusCode || 500).json({
      type: err.type || err.name || 'Error',
      status: err.status || err.statusCode || 500,
      message: normalize(String(err.message || '')),
      expose: Boolean(err.expose),
    });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  async function request(method, url, options = {}) {
    const res = await fetch(base + url, { method, ...options });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = normalize(text);
    }
    return {
      status: res.status,
      contentType: (res.headers.get('content-type') || '').split(';')[0],
      headers: {
        'x-probe-middleware': res.headers.get('x-probe-middleware'),
        'x-powered-by': res.headers.get('x-powered-by'),
      },
      body: normalize(body),
    };
  }

  const queries = [
    'flag=false',
    'num=10',
    'repeat=a&repeat=b',
    'nested[a]=1',
    'array[]=1&array[]=2',
    'arrayIndex[0]=1&arrayIndex[1]=2',
    'deep[a][b][c]=1',
    'plus=a+b',
    'encoded=a%2Fb',
    'empty=',
    'proto[__proto__][polluted]=yes',
    '__proto__[polluted]=yes',
    'constructor[prototype][polluted]=yes',
    'a=1&a[b]=2',
    'bracket%5Bkey%5D=v',
  ];
  const queryResults = {};
  for (const q of queries) {
    queryResults[q] = await request('GET', `/probe/items/abc?${q}`);
  }

  const routes = {};
  for (const [name, method, url, options] of [
    ['param', 'GET', '/probe/items/abc'],
    ['nested-param', 'GET', '/probe/items/abc/child/def'],
    ['encoded-param', 'GET', '/probe/items/a%2Fb'],
    ['case-sensitive', 'GET', '/PROBE/items/abc'],
    ['trailing-slash', 'GET', '/probe/items/abc/'],
    ['unknown', 'GET', '/probe/nope'],
    ['method-not-allowed', 'DELETE', '/probe/items/abc'],
    ['json-valid', 'POST', '/probe/body', {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 1, b: [true, null, 'x'] }),
    }],
    ['json-invalid', 'POST', '/probe/body', {
      headers: { 'content-type': 'application/json' },
      body: '{"a":',
    }],
    ['json-compressed-rejected', 'POST', '/probe/body', {
      headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
      body: JSON.stringify({ a: 1 }),
    }],
    ['urlencoded-extended', 'POST', '/probe/body', {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'a[b]=1&a[c]=2&d=false',
    }],
  ]) {
    routes[name] = await request(method, url, options);
  }

  server.close();

  console.log(
    JSON.stringify(
      normalize({
        express_version: expressPkg.version,
        body_parser_version: bodyParserPkg.version,
        query_parser: app.get('query parser'),
        query_results: queryResults,
        route_results: routes,
      }),
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
