#!/usr/bin/env node
'use strict';

/**
 * API / integration gate (Phase 3 sign-off, deliverable D15).
 *
 * WHY THIS EXISTS
 * ---------------
 * The unit suite mocks every repository and the three `*.integration.spec.ts`
 * files drive services directly, so nothing in this repository boots the real
 * application and speaks HTTP to it. That gap has a real failure mode: a route
 * can be perfectly correct in a mocked spec and still be unreachable in the
 * assembled app (a mis-wired guard, a tenant-context field that is never set,
 * a missing permission row). The owner ruling of 2026-10-01 required an
 * API/integration gate for exactly this reason: "boot the app, apply
 * migrations, exercise the new endpoints including cross-org rejection;
 * browser E2E is not required."
 *
 * WHAT IT DOES
 * ------------
 * 1. Refuses to run unless it is wrapped by `scripts/dev-db-env.sh`, so the
 *    loopback + published-port guard always applies. It re-execs itself
 *    through the wrapper when the sentinel is absent.
 * 2. Creates a throwaway database (`gym_gate_<runid>`) and a scratch Redis
 *    index. The development database (`DB_DATABASE`) can never be opened by
 *    this process — `connect()` refuses it.
 * 3. Boots the REAL entrypoint (`src/main.ts`, ts-node) with
 *    `DB_MIGRATIONS_RUN=true`, applying all migrations from zero.
 * 4. Seeds one organization through the documented dev flow
 *    (register -> bootstrap:dev -> login) and a second, genuine tenant via a
 *    direct membership insert (no HTTP route links a user to an organization).
 * 5. Runs a table of HTTP checks across every Phase 3 module — including the
 *    negative paths (401/403/400/404/409) that prove tenant isolation.
 * 6. Prints a per-check report and exits non-zero when any check fails.
 * 7. Always tears the scratch database and Redis index down (`--keep` /
 *    `--keep-on-failure` opt out).
 *
 * The negative checks assert a *discriminating message fragment*, not just the
 * status code, so a 403 returned for the wrong reason cannot pass as a
 * tenant-isolation proof.
 *
 * USAGE
 * -----
 *   scripts/dev-db-env.sh node scripts/api-gate.js            # the normal run
 *   node scripts/api-gate.js                                  # self-wraps the guard
 *   node scripts/api-gate.js --list-checks                    # inventory, no DB
 *   node scripts/api-gate.js --only=inventory,webhook         # selected groups
 *   node scripts/api-gate.js --keep-on-failure                # forensics
 *
 * EXIT CODES
 * ----------
 *   0   every selected check passed
 *   1   the gate ran and at least one check failed
 *   2   refused to run (unsafe target, bad scratch name, database/Redis guard)
 *   3   could not run (Postgres/Redis unreachable, boot, seed or migrations failed)
 *   4   unexpected internal error
 *   64  usage error (unknown flag or group)
 */

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gzipSync } = require('zlib');
// Real TOTP codes for the mfa-enable re-authentication check (auth-07): the
// service verifies against this same library, so a code generated here is the
// real thing rather than a stub.
const speakeasy = require('speakeasy');
const { JwtService } = require('@nestjs/jwt');
const jwt = new JwtService();

const ROOT = path.resolve(__dirname, '..');
const GUARD = path.join(ROOT, 'scripts', 'dev-db-env.sh');
const TS_NODE = path.join(ROOT, 'node_modules', '.bin', 'ts-node');
const SENTINEL = 'GYM_API_GATE_GUARDED';
const SCRATCH_RE = /^gym_gate_[a-z0-9_]{1,40}$/;
const MIGRATIONS_DIR = path.join(ROOT, 'src', 'migrations');

/** Every worker is forced OFF: a polling worker racing the checks is not a check. */
const WORKER_NAMES = [
  'OUTBOX',
  'MEMBERSHIP_EXPIRY',
  'PAYMENT_RETRY',
  'DUNNING',
  'WEBHOOK',
  'EXPIRY',
  'CRM_FOLLOW_UPS',
  'CRM_SLA_MONITOR',
];

const GROUPS = ['seed', 'boot', 'auth', 'auth-lifecycle', 'tenancy', 'inventory', 'finance', 'crm', 'pt', 'pt-acceptance', 'loyalty', 'membership', 'webhook'];

const EXIT = { OK: 0, CHECK_FAILED: 1, REFUSED: 2, CANT_RUN: 3, INTERNAL: 4, USAGE: 64 };

// ─────────────────────────────────────────────────────────────────────────────
// CLI
// ─────────────────────────────────────────────────────────────────────────────

const USAGE = `api-gate — boot the API on a throwaway database and exercise it over HTTP.

Usage: scripts/dev-db-env.sh node scripts/api-gate.js [options]

Options:
  --only=a,b        run only these check groups: ${GROUPS.join(', ')}
  --skip=a,b        skip these check groups
  --keep            keep the scratch database and Redis index afterwards
  --keep-on-failure keep them only when the run fails
  --scratch-name=n  reuse an explicit gym_gate_* database name
  --redis-db=n      scratch Redis database index (default 15)
  --port=n          API port (default: an ephemeral free port)
  --env-path=path   environment file for the guard (default <repo>/.env)
  --built           boot dist/main.js instead of ts-node (run npm run build first)
  --boot-timeout-ms=n  readiness deadline (default 90000)
  --http-timeout-ms=n  per-request deadline (default 15000)
  --log=path        capture the app's stdout/stderr (default a temp file)
  --verbose         stream the app's output live
  --json            emit one JSON report document
  --list-checks     print the check inventory and exit (no database access)
  --help            this text

Exit codes: 0 ok | 1 check failed | 2 refused | 3 could not run | 4 internal | 64 usage`;

function parseArgs(argv) {
  const opts = {
    only: [],
    skip: [],
    keep: false,
    keepOnFailure: false,
    scratchName: null,
    redisDb: 15,
    port: null,
    envFile: path.join(ROOT, '.env'),
    built: false,
    bootTimeoutMs: 90_000,
    httpTimeoutMs: 15_000,
    log: null,
    verbose: false,
    json: false,
    listChecks: false,
    help: false,
  };
  // Value-taking flags accept both `--flag=value` and `--flag value`, because the
  // sibling guard (`scripts/dev-db-env.sh`) uses the space form and this script is
  // documented next to it.
  const VALUE_FLAGS = new Set([
    '--only',
    '--skip',
    '--scratch-name',
    '--redis-db',
    '--port',
    '--env-path',
    '--boot-timeout-ms',
    '--http-timeout-ms',
    '--log',
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    let flag;
    let value;
    if (arg.includes('=')) {
      flag = arg.slice(0, arg.indexOf('='));
      value = arg.slice(arg.indexOf('=') + 1);
    } else {
      flag = arg;
      if (VALUE_FLAGS.has(flag)) {
        value = argv[index + 1];
        if (value === undefined) {
          throw Object.assign(new Error(`${flag} needs a value`), { usage: true });
        }
        index += 1;
      }
    }
    const groups = (v) =>
      String(v || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    switch (flag) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--list-checks':
        opts.listChecks = true;
        break;
      case '--only':
        opts.only = groups(value);
        break;
      case '--skip':
        opts.skip = groups(value);
        break;
      case '--keep':
        opts.keep = true;
        break;
      case '--keep-on-failure':
        opts.keepOnFailure = true;
        break;
      case '--scratch-name':
        opts.scratchName = value;
        break;
      case '--redis-db':
        opts.redisDb = Number(value);
        break;
      case '--port':
        opts.port = Number(value);
        break;
      case '--env-path':
        // NOT `--env-file`: that is a Node.js built-in option. Node would load the
        // file itself (exiting 9 when it is missing, outside this script's exit
        // contract) and could inject DB_* into the process behind the guard's back.
        opts.envFile = path.resolve(value);
        break;
      case '--built':
        opts.built = true;
        break;
      case '--boot-timeout-ms':
        opts.bootTimeoutMs = Number(value);
        break;
      case '--http-timeout-ms':
        opts.httpTimeoutMs = Number(value);
        break;
      case '--log':
        opts.log = path.resolve(value);
        break;
      case '--verbose':
        opts.verbose = true;
        break;
      case '--json':
        opts.json = true;
        break;
      default:
        throw Object.assign(new Error(`unknown option: ${arg}`), { usage: true });
    }
  }
  for (const g of [...opts.only, ...opts.skip]) {
    if (!GROUPS.includes(g)) {
      throw Object.assign(new Error(`unknown group "${g}" (expected one of: ${GROUPS.join(', ')})`), {
        usage: true,
      });
    }
  }
  if (opts.scratchName && !SCRATCH_RE.test(opts.scratchName)) {
    throw Object.assign(
      new Error(
        `--scratch-name "${opts.scratchName}" must match ${SCRATCH_RE} — the gate only ever ` +
          'creates or drops databases in the gym_gate_* namespace',
      ),
      { refused: true },
    );
  }
  if (!Number.isInteger(opts.redisDb) || opts.redisDb < 0 || opts.redisDb > 15) {
    throw Object.assign(new Error('--redis-db must be an integer 0..15'), { usage: true });
  }
  return opts;
}

// ─────────────────────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────────────────────

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const rawLine of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const random = (n) => crypto.randomBytes(n).toString('hex');
const isLoopback = (host) => ['127.0.0.1', 'localhost', '::1'].includes(String(host || ''));

function migrationFileCount() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d{13}-.*\.ts$/.test(name)).length;
}

/**
 * The worker tick-interval floor, read from its source of truth —
 * `MIN_WORKER_INTERVAL_MS` in `src/shared/workers/worker-config.ts` — rather than
 * copied here, so the gate can never set an interval the app would clamp.
 */
function minWorkerIntervalMs() {
  const source = fs.readFileSync(
    path.join(ROOT, 'src', 'shared', 'workers', 'worker-config.ts'),
    'utf8',
  );
  const match = source.match(/export const MIN_WORKER_INTERVAL_MS = ([\d_]+);/);
  if (!match) {
    throw new Error('could not read MIN_WORKER_INTERVAL_MS from src/shared/workers/worker-config.ts');
  }
  return Number(match[1].replace(/_/g, ''));
}

// ─────────────────────────────────────────────────────────────────────────────
// The check table
// ─────────────────────────────────────────────────────────────────────────────

const checks = [];
const check = (def) => {
  checks.push(def);
  return def;
};

/**
 * Verdict helper: `ok` decides PASS/FAIL; `evidence` is printed and stored.
 * `values` are merged into the fixture context for later checks.
 */
const verdict = (ok, evidence, values) => ({
  status: ok ? 'PASS' : 'FAIL',
  evidence: String(evidence),
  values,
});
const fragment = (result) => {
  const body = result.body;
  if (body && typeof body === 'object') {
    const message = body.message;
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string') return message;
  }
  return (result.text || '').slice(0, 160);
};
const hasFragment = (result, needle) => fragment(result).includes(needle);
const bodyHas = (result, needle) => JSON.stringify(result.body ?? '').includes(needle);
/** `dateOnly` plus `days` calendar days, in YYYY-MM-DD form (extend assertions). */
const addDays = (dateOnly, days) => {
  const d = new Date(`${dateOnly}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function call(ctx, { method, path: urlPath, token, org, body, rawBody, form, headers = {} }) {
  const h = { ...headers };
  if (body !== undefined || rawBody !== undefined) h['Content-Type'] ??= 'application/json';
  if (token) h['Authorization'] = `Bearer ${token}`;
  if (org) h['X-Organization-Id'] = org;
  const response = await fetch(`${ctx.baseUrl}${urlPath}`, {
    method,
    headers: h,
    body: form ?? (rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined),
    signal: AbortSignal.timeout(ctx.httpTimeoutMs),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  // `headers` is additive: existing checks read status/body/text only. The
  // throttle checks need `Retry-After`, which only exists as a header.
  const responseHeaders = {};
  for (const [name, value] of response.headers) responseHeaders[name.toLowerCase()] = value;
  return { status: response.status, body: parsed, text, headers: responseHeaders };
}

// ── seed: the fixtures everything else depends on ────────────────────────────
// Order matters: register -> bootstrap:dev -> login -> branch, then tenant B.

check({
  id: 'seed-01',
  group: 'seed',
  title: 'register user A',
  fatal: true,
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: ctx.userAEmail,
        password: ctx.userAPassword,
        first_name: 'Gate',
        last_name: 'Owner',
      },
    });
    return verdict(r.status === 201, `POST /v1/auth/register -> ${r.status}`, undefined);
  },
});

check({
  id: 'seed-02',
  group: 'seed',
  title: 'bootstrap:dev seeds permissions, owner role, org, membership',
  fatal: true,
  provides: ['bootstrapped'],
  run: async (ctx) => {
    const result = await ctx.runBootstrap();
    return verdict(
      result.code === 0,
      result.code === 0
        ? 'bootstrap:dev exit 0'
        : `bootstrap:dev exit ${result.code}: ${result.tail}`,
      { bootstrapped: true },
    );
  },
});

check({
  id: 'seed-03',
  group: 'seed',
  title: 'login user A',
  fatal: true,
  provides: ['tokenA', 'refreshA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: ctx.userAEmail, password: ctx.userAPassword },
    });
    const token = r.body && r.body.accessToken;
    return verdict(
      r.status === 200 && Boolean(token),
      `POST /v1/auth/login -> ${r.status}`,
      token ? { tokenA: token, refreshA: r.body.refreshToken } : undefined,
    );
  },
});

check({
  id: 'seed-04',
  group: 'seed',
  title: 'organization A is reachable',
  fatal: true,
  requires: ['tokenA', 'bootstrapped'],
  provides: ['orgA'],
  run: async (ctx) => {
    const r = await call(ctx, { method: 'GET', path: '/v1/organizations', token: ctx.tokenA });
    const org = Array.isArray(r.body) ? r.body.find((o) => o.name === 'Development Gym') : undefined;
    return verdict(
      r.status === 200 && Boolean(org),
      `GET /v1/organizations -> ${r.status}, Development Gym ${org ? 'found' : 'MISSING'}`,
      org ? { orgA: org.id } : undefined,
    );
  },
});

check({
  id: 'seed-05',
  group: 'seed',
  title: 'create branch A',
  fatal: true,
  requires: ['tokenA', 'orgA'],
  provides: ['branchA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/branches',
      token: ctx.tokenA,
      org: ctx.orgA,
      // address/phone are NOT NULL columns on BRANCHES; the DTO marks them
      // optional, so omitting them is an unhandled 500 (filed as DEF-03). A real
      // client sends them, and so does this fixture.
      body: {
        organization_id: ctx.orgA,
        name: `Gate Branch ${ctx.runId}`,
        address: '1 Gate Street',
        phone: '+1-555-0100',
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/branches -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { branchA: id } : undefined,
    );
  },
});

check({
  id: 'seed-06',
  group: 'seed',
  title: 'register user B',
  fatal: true,
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: ctx.userBEmail,
        password: ctx.userBPassword,
        first_name: 'Gate',
        last_name: 'TenantB',
      },
    });
    return verdict(r.status === 201, `POST /v1/auth/register (B) -> ${r.status}`);
  },
});

check({
  id: 'seed-07',
  group: 'seed',
  title: 'create organization B (a real second tenant)',
  fatal: true,
  requires: ['tokenA', 'bootstrapped'],
  provides: ['orgB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/organizations',
      token: ctx.tokenA,
      body: {
        name: `Gate Tenant B ${ctx.runId}`,
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/organizations -> ${r.status}`,
      id ? { orgB: id } : undefined,
    );
  },
});

check({
  id: 'seed-08',
  group: 'seed',
  title: 'create organization C (non-member org for the 403 path)',
  fatal: true,
  requires: ['tokenA', 'bootstrapped'],
  provides: ['orgC'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/organizations',
      token: ctx.tokenA,
      body: {
        name: `Gate Tenant C ${ctx.runId}`,
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/organizations -> ${r.status}`,
      id ? { orgC: id } : undefined,
    );
  },
});

check({
  id: 'seed-09',
  group: 'seed',
  title: "seed user B's owner role and org-B membership (no HTTP route exists)",
  fatal: true,
  requires: ['orgB'],
  run: async (ctx) => {
    const result = await ctx.grantOwnerMembership(ctx.userBEmail, ctx.orgB);
    return verdict(result.ok, result.evidence);
  },
});

check({
  id: 'seed-10',
  group: 'seed',
  title: 'login user B',
  fatal: true,
  provides: ['tokenB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: ctx.userBEmail, password: ctx.userBPassword },
    });
    const token = r.body && r.body.accessToken;
    return verdict(
      r.status === 200 && Boolean(token),
      `POST /v1/auth/login (B) -> ${r.status}`,
      token ? { tokenB: token } : undefined,
    );
  },
});

check({
  id: 'seed-11',
  group: 'seed',
  title: 'create branch B as user B (proves the membership is genuine)',
  fatal: true,
  requires: ['tokenB', 'orgB'],
  provides: ['branchB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/branches',
      token: ctx.tokenB,
      org: ctx.orgB,
      body: {
        organization_id: ctx.orgB,
        name: `Gate Branch B ${ctx.runId}`,
        address: '2 Gate Street',
        phone: '+1-555-0200',
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/branches (B) -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { branchB: id } : undefined,
    );
  },
});

// ── boot ─────────────────────────────────────────────────────────────────────
check({
  id: 'boot-01',
  group: 'boot',
  title: 'GET /v1/health is public and ok',
  run: async (ctx) => {
    const r = await call(ctx, { method: 'GET', path: '/v1/health' });
    return verdict(
      r.status === 200 && r.body && r.body.status === 'ok',
      `GET /v1/health -> ${r.status} status=${r.body && r.body.status}`,
    );
  },
});

check({
  id: 'boot-02',
  group: 'boot',
  title: 'every migration applied on the fresh database',
  run: async (ctx) => {
    const expected = migrationFileCount();
    const rows = await ctx.queryScratch('SELECT count(*)::int AS n FROM typeorm_migrations');
    const actual = rows[0] && rows[0].n;
    return verdict(actual === expected, `typeorm_migrations rows=${actual}, files=${expected}`);
  },
});

check({
  id: 'boot-03',
  group: 'boot',
  title: 'GET /v1/health is never throttled',
  run: async (ctx) => {
    // Self-contained: exhaust a login-pair counter (fresh email, so no fixture is
    // touched) and require the throttle to actually bite, then show health is
    // unaffected — the exemption is proved while the caller's IP is throttled,
    // not merely because nobody throttled the route yet.
    const email = `gate-health-${ctx.runId}@example.com`;
    const loginStatuses = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const r = await call(ctx, {
        method: 'POST',
        path: '/v1/auth/login',
        body: { email, password: 'definitely-wrong' },
      });
      loginStatuses.push(r.status);
    }
    const throttled = loginStatuses[3] === 429;
    const healthStatuses = [];
    for (let i = 0; i < 10; i += 1) {
      const r = await call(ctx, { method: 'GET', path: '/v1/health' });
      healthStatuses.push(r.status);
    }
    return verdict(
      throttled && healthStatuses.every((status) => status === 200),
      `login probe ${loginStatuses.join(',')}; GET /v1/health x10 -> ${healthStatuses.join(',')}`,
    );
  },
});

check({
  id: 'boot-04',
  group: 'boot',
  title: 'an identity-encoded URL form can register a user',
  run: async (ctx) => {
    const email = `gate-form-${ctx.runId}@example.com`;
    const response = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      form: new URLSearchParams({
        email,
        password: 'Gate-Form-Password-1!',
        first_name: 'Gate',
        last_name: 'Form',
      }),
      headers: { 'Content-Encoding': 'identity' },
    });
    return verdict(
      response.status === 201 && response.body?.email === email,
      `URL-encoded registration -> ${response.status}`,
    );
  },
});

check({
  id: 'boot-05',
  group: 'boot',
  title: 'reject compressed JSON and URL forms and unsupported request encodings',
  run: async (ctx) => {
    const credentials = { email: `gate-encoding-${ctx.runId}@example.com`, password: 'not-a-password' };
    const json = JSON.stringify(credentials);
    const urlForm = new URLSearchParams(credentials).toString();
    const cases = [
      { encoding: 'gzip', type: 'application/json', payload: gzipSync(json) },
      { encoding: 'gzip', type: 'application/x-www-form-urlencoded', payload: gzipSync(urlForm) },
      { encoding: 'unsupported', type: 'application/json', payload: json },
    ];
    const statuses = [];
    for (const { encoding, type, payload } of cases) {
      const response = await call(ctx, {
        method: 'POST',
        path: '/v1/auth/login',
        rawBody: payload,
        headers: { 'Content-Type': type, 'Content-Encoding': encoding },
      });
      statuses.push(response.status);
    }
    const health = await call(ctx, { method: 'GET', path: '/v1/health' });
    return verdict(
      statuses.every((status) => status === 415) && health.status === 200 && health.body?.status === 'ok',
      `gzip JSON, gzip form, unsupported encoding -> ${statuses.join(',')}; health -> ${health.status}`,
    );
  },
});

check({
  id: 'boot-06',
  group: 'boot',
  title: 'malformed and oversized JSON produce controlled errors',
  run: async (ctx) => {
    const malformed = await call(ctx, { method: 'POST', path: '/v1/auth/login', rawBody: '{' });
    const oversized = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { value: 'x'.repeat(100 * 1024) },
    });
    const health = await call(ctx, { method: 'GET', path: '/v1/health' });
    return verdict(
      malformed.status === 400 && oversized.status === 413 && health.status === 200 && health.body?.status === 'ok',
      `malformed -> ${malformed.status}; over 100 KiB -> ${oversized.status}; health -> ${health.status}`,
    );
  },
});

// ── auth ─────────────────────────────────────────────────────────────────────
check({
  id: 'auth-01',
  group: 'auth',
  title: 'wrong password is rejected',
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: ctx.userAEmail, password: 'definitely-wrong' },
    });
    return verdict(r.status === 401, `POST /v1/auth/login (wrong password) -> ${r.status}`);
  },
});

check({
  id: 'auth-02',
  group: 'auth',
  title: 'no token on a protected route is 401',
  run: async (ctx) => {
    const r = await call(ctx, { method: 'GET', path: '/v1/inventory/suppliers' });
    return verdict(r.status === 401, `GET /v1/inventory/suppliers (no token) -> ${r.status}`);
  },
});

check({
  id: 'auth-03',
  group: 'auth',
  title: 'malformed bearer token is 401',
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/inventory/suppliers',
      headers: { Authorization: 'Bearer not.a.jwt' },
    });
    return verdict(r.status === 401, `GET /v1/inventory/suppliers (bad token) -> ${r.status}`);
  },
});

/**
 * DEF-07 probes. The login pair counter is set to 3 by this harness's env, and
 * every probe uses a fresh email, so none of them can affect the fixture logins
 * above (`userAEmail` has two attempts of its own: seed-03 and auth-01).
 */
check({
  id: 'auth-04',
  group: 'auth',
  title: 'repeated logins for one email are throttled (429 + Retry-After)',
  provides: ['throttleProbeEmail'],
  run: async (ctx) => {
    const email = `gate-throttle-${ctx.runId}@example.com`;
    const statuses = [];
    let retryAfter;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const r = await call(ctx, {
        method: 'POST',
        path: '/v1/auth/login',
        body: { email, password: 'definitely-wrong' },
      });
      statuses.push(r.status);
      if (r.status === 429) retryAfter = r.headers['retry-after'];
    }
    const ok = statuses.slice(0, 3).every((s) => s === 401) && statuses[3] === 429 && Number(retryAfter) > 0;
    return verdict(
      ok,
      `POST /v1/auth/login x4 (same email) -> ${statuses.join(',')}; retry-after=${retryAfter}`,
      { throttleProbeEmail: email },
    );
  },
});

check({
  id: 'auth-05',
  group: 'auth',
  title: 'a different email from the same IP is not throttled',
  requires: ['throttleProbeEmail'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: `gate-throttle-b-${ctx.runId}@example.com`, password: 'definitely-wrong' },
    });
    return verdict(r.status === 401, `POST /v1/auth/login (other email, same IP) -> ${r.status}`);
  },
});

check({
  id: 'auth-06',
  group: 'auth',
  title: 'an X-Forwarded-For header does not reset the login counter (TRUST_PROXY unset)',
  requires: ['throttleProbeEmail'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      headers: { 'x-forwarded-for': '203.0.113.77' },
      body: { email: ctx.throttleProbeEmail, password: 'definitely-wrong' },
    });
    return verdict(
      r.status === 429,
      `POST /v1/auth/login (spoofed X-Forwarded-For, already-throttled email) -> ${r.status}`,
    );
  },
});

check({
  id: 'auth-07',
  group: 'auth',
  title: 'mfa-enable demands the CURRENT TOTP once MFA is enabled (owner ruling 2026-10-05)',
  run: async (ctx) => {
    // A dedicated account, so enabling MFA here cannot disturb any other check
    // (userA/userB must stay able to log in without a challenge).
    const email = `gate-mfa-${ctx.runId}@example.com`;
    const password = 'Gate-Mfa-Passw0rd!';
    const mfaEnable = (body, token) =>
      call(ctx, { method: 'POST', path: '/v1/auth/mfa-enable', token, body });
    const totp = (secret, offsetSeconds = 0) =>
      speakeasy.totp({
        secret,
        encoding: 'base32',
        time: Math.floor(Date.now() / 1000) + offsetSeconds,
      });

    const registered = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: { email, password, first_name: 'Gate', last_name: 'Mfa' },
    });
    const login = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email, password },
    });
    const token = login.body && login.body.accessToken;

    // 1) MFA off: enrollment needs no code at all (the ruled, accepted gap).
    const firstEnrollment = await mfaEnable({}, token);
    const firstSecret = firstEnrollment.body && firstEnrollment.body.secret;

    // 2) Enable MFA for real: the code is computed from the returned secret.
    const verified = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/mfa-verify',
      token,
      body: { otpCode: totp(firstSecret) },
    });

    // 3) ENABLED + no code -> refused.
    const withoutCode = await mfaEnable({}, token);

    // 4) ENABLED + a wrong code -> refused. The wrong code is chosen outside the
    //    ±1 step window `verifyTotp` accepts, so this cannot flake on the clock.
    const accepted = new Set([totp(firstSecret, -30), totp(firstSecret, 30)]);
    let wrongCode = '000000';
    for (let n = 0; n < 1000; n += 1) {
      const candidate = String(n).padStart(6, '0');
      if (candidate !== totp(firstSecret) && !accepted.has(candidate)) {
        wrongCode = candidate;
        break;
      }
    }
    const withWrongCode = await mfaEnable({ otpCode: wrongCode }, token);

    // 5) ENABLED + the current code -> allowed, and a NEW secret is issued.
    const withCode = await mfaEnable({ otpCode: totp(firstSecret) }, token);
    const newSecret = withCode.body && withCode.body.secret;

    const ok =
      registered.status === 201 &&
      login.status === 200 &&
      firstEnrollment.status === 200 &&
      Boolean(firstSecret) &&
      verified.status === 200 &&
      verified.body &&
      verified.body.success === true &&
      withoutCode.status === 401 &&
      withWrongCode.status === 401 &&
      withCode.status === 200 &&
      Boolean(newSecret) &&
      newSecret !== firstSecret;

    return verdict(
      ok,
      `mfa-enable: off/enroll -> ${firstEnrollment.status}; verify -> ${verified.status}; ` +
        `enabled/no code -> ${withoutCode.status}; enabled/wrong code -> ${withWrongCode.status}; ` +
        `enabled/current code -> ${withCode.status}${ok ? '' : ` (${fragment(withCode)})`}`,
    );
  },
});

check({
  id: 'auth-08',
  group: 'auth',
  title: 'the MFA write routes are throttled per authenticated user (DEF-22)',
  run: async (ctx) => {
    // Two dedicated accounts: this check EXHAUSTS a whole counter (20/min by
    // default), and the per-user keying under test is what keeps that
    // exhaustion away from every other check (auth-07 also calls mfa-enable,
    // as its own user).
    const password = 'Gate-Mfa-Passw0rd!';
    const emailA = `gate-mfa-throttle-a-${ctx.runId}@example.com`;
    const emailB = `gate-mfa-throttle-b-${ctx.runId}@example.com`;
    const register = (email) =>
      call(ctx, {
        method: 'POST',
        path: '/v1/auth/register',
        body: { email, password, first_name: 'Gate', last_name: 'MfaThrottle' },
      });
    const login = async (email) => {
      const r = await call(ctx, { method: 'POST', path: '/v1/auth/login', body: { email, password } });
      return r.body && r.body.accessToken;
    };

    const regA = await register(emailA);
    const regB = await register(emailB);
    const tokenA = await login(emailA);
    const tokenB = await login(emailB);

    // Spend user A's mfa-enable budget. MFA is off, so each call is a successful
    // enrollment until the counter blocks. The cap is one whole window MORE than
    // the limit: the window is a fixed 60 s one, so a rollover mid-loop (which
    // the ~2 s loop makes unlikely, not impossible) restarts the budget and the
    // first refusal lands at attempt k+limit+1 for a roll after call k ≤ limit.
    // A 429 is required within the cap and no earlier call may be refused — that
    // pair is the property; the exact (limit+1)-th is the no-rollover case.
    // The limit is read from the same variable the app reads, so an operator's
    // override cannot make this check expect a refusal the app will not send.
    const configuredLimit = Number(process.env.THROTTLE_MFA_ENABLE_USER_LIMIT || 20);
    const limit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 20;
    const cap = limit * 2 + 1;
    const statuses = [];
    let retryAfter;
    for (let attempt = 0; attempt < cap && !statuses.includes(429); attempt += 1) {
      const r = await call(ctx, { method: 'POST', path: '/v1/auth/mfa-enable', token: tokenA, body: {} });
      statuses.push(r.status);
      if (r.status === 429) retryAfter = r.headers['retry-after'];
    }
    const firstBlock = statuses.indexOf(429);
    const budgetBites =
      firstBlock > 0 &&
      statuses.slice(0, firstBlock).every((status) => status === 200) &&
      statuses.length <= cap &&
      Number(retryAfter) > 0;

    // The sibling route owns a DIFFERENT bucket: with user A's enable budget
    // spent, mfa-disable must still REACH THE HANDLER — it refuses with 401
    // ("Invalid TOTP code or MFA not enabled", the code being wrong by
    // construction) because MFA is off for this user. A shared counter would
    // have answered 429 without the handler ever running. The body is sent
    // well-formed on purpose: an empty one is refused by the validation pipe
    // with 400, which would prove less about where the request got to.
    const disableA = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/mfa-disable',
      token: tokenA,
      body: { otpCode: '000000' },
    });

    // And the counter is the USER's, not a shared bucket: if `req.user` were
    // unset at guard time every caller would key to the same empty tracker, so
    // user B's first call would be refused alongside user A's.
    const enableB = await call(ctx, { method: 'POST', path: '/v1/auth/mfa-enable', token: tokenB, body: {} });

    const ok =
      regA.status === 201 &&
      regB.status === 201 &&
      Boolean(tokenA) &&
      Boolean(tokenB) &&
      budgetBites &&
      disableA.status !== 429 &&
      enableB.status === 200;

    return verdict(
      ok,
      `mfa-enable x${statuses.length} (user A) -> ${statuses.join(',')}; ` +
        `Retry-After=${retryAfter}; mfa-disable (user A, own bucket) -> ${disableA.status}; ` +
        `mfa-enable (user B, own bucket) -> ${enableB.status}` +
        `${ok ? '' : ` (${fragment(disableA)} | ${fragment(enableB)})`}`,
    );
  },
});

// ── auth: identity email uniqueness (WP-05 / F-12b) ─────────────────────────
check({
  id: 'auth-09',
  group: 'auth',
  title: 'registration normalizes identity email and rejects a normalized duplicate',
  run: async (ctx) => {
    const normalized = `gate-email-${ctx.runId}@example.com`;
    const first = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: `  Gate-Email-${ctx.runId}@Example.COM  `,
        password: 'Gate-Email-Passw0rd!',
        first_name: 'Gate',
        last_name: 'Email',
      },
    });
    const exactDuplicate = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: normalized,
        password: 'Other-Passw0rd!',
        first_name: 'Gate',
        last_name: 'Duplicate',
      },
    });
    const mixedWhitespaceDuplicate = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: ` \tGATE-EMAIL-${ctx.runId.toUpperCase()}@EXAMPLE.COM \n`,
        password: 'Other-Passw0rd!',
        first_name: 'Gate',
        last_name: 'Duplicate',
      },
    });
    const rows = await ctx.queryScratch(
      `SELECT count(*)::int AS count FROM "IDENTITY_USERS" WHERE lower(btrim("email", E' \\t\\n\\r\\f\\013')) = $1`,
      [normalized],
    );
    const stored = first.body?.id
      ? await ctx.queryScratch('SELECT email FROM "IDENTITY_USERS" WHERE id = $1', [first.body.id])
      : [];
    const ok =
      first.status === 201 &&
      first.body?.email === normalized &&
      exactDuplicate.status === 409 &&
      hasFragment(exactDuplicate, 'Registration could not be completed') &&
      mixedWhitespaceDuplicate.status === 409 &&
      hasFragment(mixedWhitespaceDuplicate, 'Registration could not be completed') &&
      Number(rows[0]?.count) === 1 &&
      stored[0]?.email === normalized;
    return verdict(
      ok,
      `register=${first.status} email=${first.body?.email}; exact-duplicate=${exactDuplicate.status} "${fragment(exactDuplicate)}"; ` +
        `mixed/whitespace-duplicate=${mixedWhitespaceDuplicate.status} "${fragment(mixedWhitespaceDuplicate)}"; ` +
        `rows=${rows[0]?.count}; stored=${stored[0]?.email}`,
    );
  },
});

check({
  id: 'auth-10',
  group: 'auth',
  title: 'mixed-case and padded login resolves the normalized account while wrong-password stays 401',
  run: async (ctx) => {
    const normalized = `gate-email-login-${ctx.runId}@example.com`;
    const password = 'Gate-Email-Login-Passw0rd!';
    const registered = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/register',
      body: {
        email: normalized,
        password,
        first_name: 'Gate',
        last_name: 'EmailLogin',
      },
    });
    const mixedLogin = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: ` \tGATE-EMAIL-LOGIN-${ctx.runId.toUpperCase()}@EXAMPLE.COM \n`, password },
    });
    const wrongPassword = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: normalized, password: 'Definitely-Wrong-Passw0rd!' },
    });
    const unknownAccount = await call(ctx, {
      method: 'POST',
      path: '/v1/auth/login',
      body: { email: `gate-email-unknown-${ctx.runId}@example.com`, password: 'Definitely-Wrong-Passw0rd!' },
    });
    const rows = await ctx.queryScratch(
      `SELECT count(*)::int AS count FROM "IDENTITY_USERS" WHERE lower(btrim("email", E' \\t\\n\\r\\f\\013')) = $1`,
      [normalized],
    );
    const ok =
      registered.status === 201 &&
      mixedLogin.status === 200 &&
      Boolean(mixedLogin.body?.accessToken) &&
      wrongPassword.status === 401 &&
      fragment(wrongPassword) === 'Invalid credentials' &&
      unknownAccount.status === 401 &&
      fragment(unknownAccount) === 'Invalid credentials' &&
      Number(rows[0]?.count) === 1;
    return verdict(
      ok,
      `register=${registered.status}; mixed/login-case=${mixedLogin.status} token=${Boolean(mixedLogin.body?.accessToken)}; ` +
        `wrong-password=${wrongPassword.status} "${fragment(wrongPassword)}"; unknown=${unknownAccount.status} ` +
        `"${fragment(unknownAccount)}"; rows=${rows[0]?.count}`,
    );
  },
});

// ── tenancy ──────────────────────────────────────────────────────────────────
check({
  id: 'auth-f47-01',
  group: 'auth-lifecycle',
  title: 'an active synthetic identity can use tenant, system and auth-only operations before deactivation',
  requires: ['orgA', 'branchA'],
  provides: ['f47Identity'],
  run: async (ctx) => {
    const email = `gate-f47-${ctx.runId}@example.com`;
    const password = 'Gate-F47-Passw0rd!';
    const registration = await call(ctx, {
      method: 'POST', path: '/v1/auth/register',
      body: { email, password, first_name: 'Gate', last_name: 'Lifecycle' },
    });
    if (registration.status !== 201) return verdict(false, `fixture registration -> ${registration.status}`);
    const assigned = await ctx.grantOwnerMembership(email, ctx.orgA);
    if (!assigned.ok) return verdict(false, assigned.evidence);
    const login = await call(ctx, {
      method: 'POST', path: '/v1/auth/login', body: { email, password },
    });
    const { accessToken, refreshToken } = login.body || {};
    if (login.status !== 200 || !accessToken || !refreshToken) {
      return verdict(false, `active fixture login -> ${login.status}`);
    }
    const responses = await Promise.all([
      call(ctx, { method: 'GET', path: '/v1/invoices', token: accessToken, org: ctx.orgA }),
      call(ctx, { method: 'GET', path: '/v1/organizations', token: accessToken }),
      call(ctx, { method: 'POST', path: '/v1/auth/mfa-check', token: accessToken, body: {} }),
    ]);
    const statuses = responses.map(response => response.status);
    if (!statuses.every(status => status === 200)) return verdict(false, `active fixture paths -> ${statuses}`);
    const inactive = await ctx.queryScratch(
      'UPDATE "IDENTITY_USERS" SET is_active = false WHERE email = $1 AND is_active = true RETURNING id',
      [email],
    );
    return verdict(inactive.length === 1, `active paths -> ${statuses}; committed inactive users=${inactive.length}`, {
      f47Identity: { email, password, accessToken, refreshToken },
    });
  },
});

check({
  id: 'auth-f47-02',
  group: 'auth-lifecycle',
  title: 'committed account deactivation denies issued tokens and fresh login across authentication paths',
  requires: ['f47Identity', 'orgA'],
  run: async (ctx) => {
    const { email, password, accessToken, refreshToken } = ctx.f47Identity;
    const responses = await Promise.all([
      call(ctx, { method: 'GET', path: '/v1/invoices', token: accessToken, org: ctx.orgA }),
      call(ctx, { method: 'GET', path: '/v1/organizations', token: accessToken }),
      call(ctx, { method: 'POST', path: '/v1/auth/mfa-check', token: accessToken, body: {} }),
      call(ctx, { method: 'POST', path: '/v1/auth/refresh', body: { refreshToken } }),
      call(ctx, { method: 'POST', path: '/v1/auth/login', body: { email, password } }),
    ]);
    const [invoice, platform, mfa, refresh, login] = responses.map(response => response.status);
    return verdict(
      responses.every(response => response.status === 401 && !response.body?.accessToken && !response.body?.refreshToken),
      `inactive invoice=${invoice}, platform=${platform}, MFA check=${mfa}, refresh=${refresh}, login=${login}`,
    );
  },
});

check({
  id: 'auth-f47-03',
  group: 'auth-lifecycle',
  title: 'deactivated identity writes are rejected without new members, branches or outbox events',
  requires: ['f47Identity', 'orgA', 'branchA'],
  run: async (ctx) => {
    const snapshot = () => ctx.queryScratch(`
      SELECT (SELECT count(*) FROM "MEMBERS_MEMBERS") AS members,
             (SELECT count(*) FROM "TENANCY_BRANCHES") AS branches,
             (SELECT count(*) FROM shared.outbox) AS events
    `);
    const [before] = await snapshot();
    const token = ctx.f47Identity.accessToken;
    const member = await call(ctx, {
      method: 'POST', path: '/v1/members', token, org: ctx.orgA,
      body: { branch_id: ctx.branchA, first_name: 'Gate', last_name: 'DeniedLifecycle' },
    });
    const branch = await call(ctx, {
      method: 'POST', path: '/v1/branches', token, org: ctx.orgA,
      body: { organization_id: ctx.orgA, name: 'Denied lifecycle branch', address: '1 Gate Street', phone: '+1-555-0100' },
    });
    const [after] = await snapshot();
    const preserved = before.members === after.members && before.branches === after.branches && before.events === after.events;
    return verdict(member.status === 401 && branch.status === 401 && preserved,
      `inactive member write=${member.status}, branch write=${branch.status}; business and outbox counts preserved=${preserved}`);
  },
});

check({
  id: 'auth-f47-04',
  group: 'auth-lifecycle',
  title: 'reactivated accounts require fresh login and their old tokens remain invalid',
  requires: ['f47Identity', 'orgA'],
  run: async (ctx) => {
    const { email, password, accessToken, refreshToken } = ctx.f47Identity;
    const rows = await ctx.queryScratch(
      'UPDATE "IDENTITY_USERS" SET is_active = true WHERE email = $1 AND NOT is_active RETURNING id', [email],
    );
    const oldAccess = await call(ctx, { method: 'GET', path: '/v1/invoices', token: accessToken, org: ctx.orgA });
    const oldRefresh = await call(ctx, { method: 'POST', path: '/v1/auth/refresh', body: { refreshToken } });
    const fresh = await call(ctx, { method: 'POST', path: '/v1/auth/login', body: { email, password } });
    const freshAccess = await call(ctx, {
      method: 'GET', path: '/v1/invoices', token: fresh.body?.accessToken, org: ctx.orgA,
    });
    return verdict(rows.length === 1 && oldAccess.status === 401 && oldRefresh.status === 401 &&
      !oldRefresh.body?.accessToken && !oldRefresh.body?.refreshToken && fresh.status === 200 &&
      !!fresh.body?.refreshToken && freshAccess.status === 200,
    `reactivated=${rows.length}; old access/refresh=${oldAccess.status}/${oldRefresh.status}; ` +
      `fresh login/access=${fresh.status}/${freshAccess.status}`);
  },
});

check({
  id: 'auth-f47-05',
  group: 'auth-lifecycle',
  title: 'correctly signed legacy access and refresh tokens are rejected for an active account',
  requires: ['tokenA'],
  run: async (ctx) => {
    const { sub } = jwt.decode(ctx.tokenA);
    const legacyAccess = ctx.signLegacyCredential(sub, 'access');
    const legacyRefresh = ctx.signLegacyCredential(sub, 'refresh');
    const checkMfa = token => call(ctx, { method: 'POST', path: '/v1/auth/mfa-check', token, body: {} });
    const current = await checkMfa(ctx.tokenA);
    const legacy = await checkMfa(legacyAccess);
    const exchange = await call(ctx, {
      method: 'POST', path: '/v1/auth/refresh', body: { refreshToken: legacyRefresh },
    });
    return verdict(current.status === 200 && legacy.status === 401 && exchange.status === 401 &&
      !exchange.body?.accessToken && !exchange.body?.refreshToken,
    `current access=${current.status}; legacy access/refresh=${legacy.status}/${exchange.status}`);
  },
});

check({
  id: 'auth-f47-06',
  group: 'auth-lifecycle',
  title: 'one lifecycle transition invalidates both device sessions without affecting another account',
  requires: ['tokenB'],
  run: async (ctx) => {
    const email = `gate-f47-devices-${ctx.runId}@example.com`;
    const password = `Gate-${random(12)}!`;
    const registered = await call(ctx, {
      method: 'POST', path: '/v1/auth/register',
      body: { email, password, first_name: 'Gate', last_name: 'Devices' },
    });
    const login = () => call(ctx, { method: 'POST', path: '/v1/auth/login', body: { email, password } });
    const first = await login();
    if (registered.status !== 201 || first.status !== 200 || !first.body?.refreshToken) {
      return verdict(false, `device fixture registration/login=${registered.status}/${first.status}`);
    }
    // This issuer can mint identical inputs in the same JWT clock second.
    const nextIssue = (jwt.decode(first.body.refreshToken).iat + 1) * 1000;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, nextIssue - Date.now())));
    const second = await login();
    if (second.status !== 200 || !second.body?.refreshToken || second.body.refreshToken === first.body.refreshToken) {
      return verdict(false, `second login=${second.status}; distinct device token required`);
    }
    const checkMfa = token => call(ctx, { method: 'POST', path: '/v1/auth/mfa-check', token, body: {} });
    const before = await Promise.all([first, second].map(device => checkMfa(device.body.accessToken)));
    const deactivated = await ctx.queryScratch(
      'UPDATE "IDENTITY_USERS" SET is_active = false WHERE email = $1 AND is_active RETURNING id', [email],
    );
    const reactivated = await ctx.queryScratch(
      'UPDATE "IDENTITY_USERS" SET is_active = true WHERE email = $1 AND NOT is_active RETURNING id', [email],
    );
    const revoked = await Promise.all([first, second].flatMap(device => [
      checkMfa(device.body.accessToken),
      call(ctx, { method: 'POST', path: '/v1/auth/refresh', body: { refreshToken: device.body.refreshToken } }),
    ]));
    const other = await checkMfa(ctx.tokenB);
    return verdict(deactivated.length === 1 && reactivated.length === 1 && before.every(r => r.status === 200) &&
      revoked.every(r => r.status === 401 && !r.body?.accessToken && !r.body?.refreshToken) && other.status === 200,
    `device access before=${before.map(r => r.status)}; old access/refresh pairs=${revoked.map(r => r.status)}; ` +
      `independent account=${other.status}`);
  },
});

check({
  id: 'ten-01',
  group: 'tenancy',
  title: 'a tenant route without X-Organization-Id is refused',
  requires: ['tokenA'],
  run: async (ctx) => {
    const r = await call(ctx, { method: 'GET', path: '/v1/branches', token: ctx.tokenA });
    return verdict(
      r.status === 403 && hasFragment(r, 'Organization context required'),
      `GET /v1/branches (no org header) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'ten-02',
  group: 'tenancy',
  title: "a non-member organization is refused (X-Organization-Id is a request, not proof)",
  requires: ['tokenA', 'orgC'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/branches',
      token: ctx.tokenA,
      org: ctx.orgC,
    });
    return verdict(
      r.status === 403 && hasFragment(r, 'Access to this organization is not allowed'),
      `GET /v1/branches (non-member org) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'ten-03',
  group: 'tenancy',
  title: "another tenant's branch id is refused",
  requires: ['tokenA', 'orgA', 'branchB', 'tokenB'],
  run: async (ctx) => {
    // A is authorized for orgA; branchB belongs to orgB. The branch check must
    // fail with the branch-specific message, not a generic 403.
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/items?branch_id=${encodeURIComponent(ctx.branchB)}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 403 && hasFragment(r, 'Access to this branch is not allowed'),
      `GET /v1/inventory/items?branch_id=<org B branch> -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'ten-04',
  group: 'tenancy',
  title: 'creating a branch without address or phone is a 400, not a 500',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    // DEF-03: address/phone are NOT NULL on TENANCY_BRANCHES and are now required
    // by the DTO, so an omission must be refused by the ValidationPipe (400 naming
    // the field) instead of reaching the database and surfacing as a 500.
    const post = (body) =>
      call(ctx, { method: 'POST', path: '/v1/branches', token: ctx.tokenA, org: ctx.orgA, body });
    const base = { organization_id: ctx.orgA, name: `Gate Branch DEF-03 ${ctx.runId}` };
    // Each request omits exactly ONE field, so the 400 can only be explained by
    // that field being required.
    const missingAddress = await post({ ...base, phone: '+1-555-0100' });
    const missingPhone = await post({ ...base, address: '1 Gate Street' });
    const complete = await post({ ...base, address: '1 Gate Street', phone: '+1-555-0100' });
    return verdict(
      missingAddress.status === 400 &&
        hasFragment(missingAddress, 'address') &&
        missingPhone.status === 400 &&
        hasFragment(missingPhone, 'phone') &&
        complete.status === 201,
      `POST /v1/branches: no address -> ${missingAddress.status} "${fragment(missingAddress)}"; ` +
        `no phone -> ${missingPhone.status} "${fragment(missingPhone)}"; complete -> ${complete.status}`,
    );
  },
});

check({
  id: 'ten-05',
  group: 'tenancy',
  title: 'malformed route and header organization IDs are rejected as bad input',
  requires: ['tokenA'],
  run: async (ctx) => {
    const malformedRoute = await call(ctx, {
      method: 'GET', path: '/v1/organizations/invalid/branches', token: ctx.tokenA,
    });
    const malformedHeader = await call(ctx, {
      method: 'GET', path: '/v1/branches', token: ctx.tokenA, org: 'invalid',
    });
    return verdict(
      malformedRoute.status === 400 && malformedHeader.status === 400,
      `malformed route organization -> ${malformedRoute.status}; malformed header organization -> ${malformedHeader.status}`,
    );
  },
});

check({
  id: 'ten-06',
  group: 'tenancy',
  title: 'an active membership and role cannot authorize an inactive organization (P0-05-D2)',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const request = () => call(ctx, {
      method: 'GET', path: '/v1/branches', token: ctx.tokenA, org: ctx.orgA,
    });
    const before = await request();
    if (before.status !== 200) return verdict(false, `active organization -> ${before.status}`);
    let inactive;
    try {
      await ctx.queryScratch('UPDATE "TENANCY_ORGANIZATIONS" SET is_active = false WHERE id = $1', [ctx.orgA]);
      inactive = await request();
    } finally {
      await ctx.queryScratch('UPDATE "TENANCY_ORGANIZATIONS" SET is_active = true WHERE id = $1', [ctx.orgA]);
    }
    const restored = await request();
    return verdict(
      inactive.status === 403 && hasFragment(inactive, 'Missing permission branch:read') && restored.status === 200,
      `active organization -> ${before.status}; inactive -> ${inactive.status}; restored -> ${restored.status}`,
    );
  },
});

function ownershipRequest(ctx, memberId, suffix, options = {}) {
  return call(ctx, {
    method: 'GET', path: `/v1/members/${memberId}/${suffix}`, token: ctx.tokenA,
    org: ctx.orgA, ...options,
  });
}

function ownershipRefusal(result, status, message) {
  return result.status === status && fragment(result) === message &&
    Object.keys(result.body ?? {}).every((key) => ['statusCode', 'message', 'error'].includes(key));
}

function ownershipUpload(ctx, memberId, options = {}) {
  const form = new FormData();
  form.set('document_type', 'consent_form');
  form.set('file_name', 'fixture.txt');
  form.set('organization_id', ctx.orgB);
  form.set('file', new Blob(['synthetic consent form'], { type: 'text/plain' }), 'fixture.txt');
  return ownershipRequest(ctx, memberId, 'documents', { method: 'POST', form, ...options });
}

async function ownershipSnapshot(ctx) {
  const members = [ctx.wp09MemberA, ctx.wp09MemberB];
  const rows = await Promise.all([
    ...[
      'MEMBERS_MEMBER_DOCUMENTS', 'MEMBERS_MEMBER_CONSENTS', 'MEMBERS_MEMBER_MEASUREMENTS',
      'MEMBERS_MEMBER_PROFILES',
    ].map((table) => ctx.queryScratch(
      `SELECT * FROM "${table}" WHERE member_id = ANY($1::uuid[]) ORDER BY id`, [members],
    )),
    ctx.queryScratch(
      'SELECT * FROM shared.outbox WHERE "correlationId" = ANY($1::text[]) ORDER BY id', [members],
    ),
  ]);
  const objects = fs.readdirSync(ctx.storageRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      return [path.relative(ctx.storageRoot, file), crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')];
    })
    .sort();
  return JSON.stringify({ rows, objects });
}

check({
  id: 'ten-07',
  group: 'tenancy',
  title: 'authentication-only member routes safely validate tenant context and token purpose',
  requires: ['tokenA', 'refreshA', 'orgA'],
  run: async (ctx) => {
    const request = (options) => call(ctx, { method: 'GET', path: '/v1/members', ...options });
    const cases = [
      [await request({ token: ctx.tokenA, org: 'invalid' }), 400, 'uuid'],
      [await request({ token: ctx.tokenA }), 404, 'Organization context not found'],
      [await request({ org: ctx.orgA }), 401, 'Missing or malformed Authorization header'],
      [await request({ org: ctx.orgA, headers: { Authorization: 'Bearer invalid.jwt.value' } }), 401, 'Invalid or expired token'],
      [await request({ token: ctx.refreshA, org: ctx.orgA }), 401, ''],
      [await request({ org: ctx.orgA, headers: { Authorization: `bEaReR   ${ctx.tokenA}` } }), 200, ''],
    ];
    const ok = cases.every(([result, status, message]) =>
      result.status === status && hasFragment(result, message) &&
      !/invalid input syntax|QueryFailedError/i.test(result.text),
    );
    return verdict(ok, 'member context: ' + cases.map(([result]) => result.status).join(','));
  },
});

check({
  id: 'ten-08',
  group: 'tenancy',
  title: 'malformed route organization and conflicting route/header both fail before work',
  requires: ['tokenA', 'orgA', 'orgB'],
  run: async (ctx) => {
    const request = (orgId, org) => call(ctx, {
      method: 'GET', path: `/v1/organizations/${orgId}/branches`, token: ctx.tokenA, org,
    });
    const matching = await request(ctx.orgA, ctx.orgA);
    const mismatch = await request(ctx.orgA, ctx.orgB);
    const malformed = await request('invalid');
    return verdict(matching.status === 200 && mismatch.status === 403 &&
      hasFragment(mismatch, 'Organization header does not match route organization') &&
      malformed.status === 400 && hasFragment(malformed, 'uuid') &&
      !/invalid input syntax|QueryFailedError/i.test(malformed.text),
    `matching=${matching.status}, conflict=${mismatch.status}, invalid route=${malformed.status}`);
  },
});

check({
  id: 'ten-09',
  group: 'tenancy',
  title: 'authorized member document operations use the route member and actual tenant',
  requires: ['tokenA', 'tokenB', 'orgA', 'orgB', 'branchA', 'branchB'],
  provides: ['wp09MemberA', 'wp09MemberB', 'wp09DocumentA', 'wp09DocumentB', 'wp09ActorA', 'wp09ActorB'],
  run: async (ctx) => {
    const create = (token, org, branch_id) => call(ctx, {
      method: 'POST', path: '/v1/members', token, org,
      body: { first_name: 'Ownership', last_name: 'Fixture', branch_id },
    });
    const [a, b] = await Promise.all([
      create(ctx.tokenA, ctx.orgA, ctx.branchA), create(ctx.tokenB, ctx.orgB, ctx.branchB),
    ]);
    if (a.status !== 201 || b.status !== 201 || !a.body?.id || !b.body?.id) {
      return verdict(false, `member fixtures A/B=${a.status}/${b.status}`);
    }
    const actor = async (email) => (await ctx.queryScratch('SELECT id FROM "IDENTITY_USERS" WHERE email = $1', [email]))[0]?.id;
    const [actorA, actorB] = await Promise.all([actor(ctx.userAEmail), actor(ctx.userBEmail)]);
    const [docA, docB] = await Promise.all([
      ownershipUpload(ctx, a.body.id), ownershipUpload(ctx, b.body.id, { token: ctx.tokenB, org: ctx.orgB }),
    ]);
    const spare = await ownershipUpload(ctx, a.body.id);
    if ([docA, docB, spare].some((document) => document.status !== 201 || !document.body?.id)) {
      return verdict(false, `uploads A/B/spare=${docA.status}/${docB.status}/${spare.status}`);
    }
    const metadata = await ownershipRequest(ctx, a.body.id, `documents/${docA.body.id}`);
    const deleted = await ownershipRequest(ctx, a.body.id, `documents/${spare.body.id}`, { method: 'DELETE' });
    const list = await ownershipRequest(ctx, a.body.id, 'documents');
    const state = await ctx.queryScratch('SELECT is_active FROM "MEMBERS_MEMBER_DOCUMENTS" WHERE id = $1', [spare.body.id]);
    const ok = Boolean(actorA && actorB) && docA.body.organization_id === ctx.orgA &&
      docB.body.organization_id === ctx.orgB && docA.body.member_id === a.body.id &&
      docA.body.uploaded_by === actorA && docB.body.uploaded_by === actorB &&
      metadata.status === 200 && metadata.body?.id === docA.body.id &&
      fs.existsSync(path.join(ctx.storageRoot, docA.body.s3_key)) &&
      deleted.status === 200 && state[0]?.is_active === false &&
      list.status === 200 && list.body?.length === 1 && list.body[0].id === docA.body.id;
    return verdict(ok, `uploads A/B/spare=201/201/201; metadata=${metadata.status}; delete=${deleted.status}; list=${list.status}`,
      ok ? { wp09MemberA: a.body.id, wp09MemberB: b.body.id, wp09DocumentA: docA.body.id, wp09DocumentB: docB.body.id,
        wp09ActorA: actorA, wp09ActorB: actorB } : undefined);
  },
});

check({
  id: 'ten-10',
  group: 'tenancy',
  title: 'foreign member and parent/child document swaps have no row or object effects',
  requires: ['tokenA', 'orgA', 'wp09MemberA', 'wp09MemberB', 'wp09DocumentA', 'wp09DocumentB'],
  run: async (ctx) => {
    const before = await ownershipSnapshot(ctx);
    const missing = crypto.randomUUID();
    const denied = [
      [await ownershipUpload(ctx, ctx.wp09MemberB), 'Member not found'],
      [await ownershipRequest(ctx, ctx.wp09MemberB, 'documents'), 'Member not found'],
      [await ownershipRequest(ctx, missing, 'documents'), 'Member not found'],
    ];
    for (const [parent, child] of [[ctx.wp09MemberA, ctx.wp09DocumentB], [ctx.wp09MemberB, ctx.wp09DocumentA]]) {
      for (const method of ['GET', 'DELETE']) {
        denied.push([await ownershipRequest(ctx, parent, `documents/${child}`, { method }), 'Document not found']);
      }
    }
    const unchanged = before === await ownershipSnapshot(ctx);
    return verdict(unchanged && denied.every(([r, message]) => ownershipRefusal(r, 404, message)),
      `document responses=${denied.map(([r]) => r.status).join(',')}; rows/events/objects unchanged=${unchanged}`);
  },
});

const ownershipConsent = { consent_type: 'gdpr', is_given: true, given_at: '2026-12-03T00:00:00Z' };
const ownershipRevocation = { consent_type: 'gdpr', revoked_at: '2026-12-03T00:01:00Z' };

check({
  id: 'ten-11',
  group: 'tenancy',
  title: 'owned consent grant, history, status and revoke preserve tenant-correct outbox',
  requires: ['tokenA', 'orgA', 'wp09MemberA', 'wp09DocumentA'],
  run: async (ctx) => {
    const grant = await ownershipRequest(ctx, ctx.wp09MemberA, 'consents', {
      method: 'POST', body: { ...ownershipConsent, document_id: ctx.wp09DocumentA, organization_id: ctx.orgB },
    });
    const current = await ownershipRequest(ctx, ctx.wp09MemberA, 'consents/current?consent_type=gdpr');
    const revoke = await ownershipRequest(ctx, ctx.wp09MemberA, 'consents/revoke', { method: 'POST', body: ownershipRevocation });
    const history = await ownershipRequest(ctx, ctx.wp09MemberA, 'consents');
    const rows = await ctx.queryScratch(
      'SELECT payload FROM shared.outbox WHERE "correlationId" = $1 AND "eventType" LIKE $2',
      [ctx.wp09MemberA, 'MemberConsent%'],
    );
    const events = rows.map(({ payload }) => JSON.parse(payload));
    const effects = events.length === 2 && events.every((event) =>
      event.organizationId === ctx.orgA && event.payload.memberId === ctx.wp09MemberA) &&
      events.some((event) => event.eventType === 'MemberConsentGiven.v1' && event.payload.consentId === grant.body?.id) &&
      events.some((event) => event.eventType === 'MemberConsentRevoked.v1' && event.payload.consentId === revoke.body?.id);
    return verdict(grant.status === 201 && grant.body?.document_id === ctx.wp09DocumentA &&
      grant.body?.organization_id === ctx.orgA && current.status === 200 && current.body?.is_given === true &&
      revoke.status === 201 && revoke.body?.is_given === false && history.status === 200 && history.body?.length === 2 && effects,
      `grant/current/revoke/history=${grant.status}/${current.status}/${revoke.status}/${history.status}; owned events=${effects}`);
  },
});

check({
  id: 'ten-12',
  group: 'tenancy',
  title: 'foreign consent targets and document links have no ledger or outbox effects',
  requires: ['tokenA', 'orgA', 'wp09MemberA', 'wp09MemberB', 'wp09DocumentA', 'wp09DocumentB'],
  run: async (ctx) => {
    const before = await ownershipSnapshot(ctx);
    const target = (memberId, path, options) => ownershipRequest(ctx, memberId, path, options);
    const denied = [
      [await target(ctx.wp09MemberB, 'consents', { method: 'POST', body: { ...ownershipConsent, document_id: ctx.wp09DocumentA } }), 'Member not found'],
      [await target(ctx.wp09MemberA, 'consents', { method: 'POST', body: { ...ownershipConsent, document_id: ctx.wp09DocumentB } }), 'Document not found'],
      [await target(ctx.wp09MemberB, 'consents/revoke', { method: 'POST', body: ownershipRevocation }), 'Member not found'],
      [await target(ctx.wp09MemberB, 'consents'), 'Member not found'],
      [await target(ctx.wp09MemberB, 'consents/current'), 'Member not found'],
      [await target(ctx.wp09MemberB, 'consents/current?consent_type=gdpr'), 'Member not found'],
    ];
    const unchanged = before === await ownershipSnapshot(ctx);
    return verdict(unchanged && denied.every(([r, message]) => ownershipRefusal(r, 404, message)),
      `consent responses=${denied.map(([r]) => r.status).join(',')}; rows/events/objects unchanged=${unchanged}`);
  },
});

check({
  id: 'ten-13',
  group: 'tenancy',
  title: 'measurement actor and URL bind the write; denied and inactive paths leave no changes',
  requires: ['tokenA', 'orgA', 'orgB', 'wp09MemberA', 'wp09MemberB', 'wp09ActorA', 'wp09ActorB'],
  run: async (ctx) => {
    // The measurement workflow updates an existing member profile.
    await ctx.queryScratch('INSERT INTO "MEMBERS_MEMBER_PROFILES" (member_id) VALUES ($1), ($2)',
      [ctx.wp09MemberA, ctx.wp09MemberB]);
    const payload = { measurement_type: 'weight', value: 81, unit: 'kg', measured_at: '2026-12-03T00:00:00Z' };
    const write = (memberId, body) => ownershipRequest(ctx, memberId, 'measurements', { method: 'POST', body });
    const positive = await write(ctx.wp09MemberA, { ...payload, member_id: ctx.wp09MemberB, organization_id: ctx.orgB });
    const before = await ownershipSnapshot(ctx);
    const foreignWrite = await write(ctx.wp09MemberB, payload);
    const foreignRead = await ownershipRequest(ctx, ctx.wp09MemberB, 'measurements');
    const missingRead = await ownershipRequest(ctx, crypto.randomUUID(), 'measurements');
    const spoof = await write(ctx.wp09MemberA, { ...payload, measured_by: ctx.wp09ActorB });
    let inactiveWrite, historicalRead;
    await ctx.queryScratch('UPDATE "MEMBERS_MEMBERS" SET is_active = false WHERE id = $1', [ctx.wp09MemberA]);
    try {
      inactiveWrite = await write(ctx.wp09MemberA, payload);
      historicalRead = await ownershipRequest(ctx, ctx.wp09MemberA, `measurements?member_id=${ctx.wp09MemberB}`);
    } finally {
      await ctx.queryScratch('UPDATE "MEMBERS_MEMBERS" SET is_active = true WHERE id = $1', [ctx.wp09MemberA]);
    }
    const unchanged = before === await ownershipSnapshot(ctx);
    const rows = historicalRead.body?.data;
    const ok = positive.status === 201 && positive.body?.measured_by === ctx.wp09ActorA &&
      positive.body?.organization_id === ctx.orgA && positive.body?.member_id === ctx.wp09MemberA &&
      [foreignWrite, foreignRead, missingRead].every((r) => ownershipRefusal(r, 404, 'Member not found')) &&
      ownershipRefusal(spoof, 403, 'Measurement actor must match the authenticated user') &&
      inactiveWrite.status === 403 && hasFragment(inactiveWrite, 'inactive members') &&
      historicalRead.status === 200 && rows?.length === 1 && rows[0].id === positive.body?.id && unchanged;
    return verdict(ok, `write/foreign write/read/missing/spoof/inactive/history=${
      [positive, foreignWrite, foreignRead, missingRead, spoof, inactiveWrite, historicalRead].map((r) => r.status).join('/')
    }; denied rows/events/objects unchanged=${unchanged}`);
  },
});

check({
  id: 'ten-14',
  group: 'tenancy',
  title: 'membership, role and permission checks precede member resource access',
  requires: ['tokenA', 'orgA', 'orgC', 'wp09MemberA', 'wp09ActorA'],
  run: async (ctx) => {
    const request = (org) => ownershipRequest(ctx, ctx.wp09MemberA, 'documents', { org });
    const membership = await ctx.queryScratch(
      'SELECT role_id FROM "IDENTITY_USER_ORGANIZATIONS" WHERE user_id = $1 AND organization_id = $2',
      [ctx.wp09ActorA, ctx.orgA],
    );
    const roleId = membership[0]?.role_id;
    if (!roleId) return verdict(false, 'Synthetic member role was not seeded');
    const probe = async (table, predicate, parameters) => {
      await ctx.queryScratch(`UPDATE "${table}" SET is_active = false WHERE ${predicate}`, parameters);
      try {
        return await request(ctx.orgA);
      } finally {
        await ctx.queryScratch(`UPDATE "${table}" SET is_active = true WHERE ${predicate}`, parameters);
      }
    };
    const active = await request(ctx.orgA);
    const nonmember = await request(ctx.orgC);
    const inactive = await probe('IDENTITY_USER_ORGANIZATIONS', 'user_id = $1 AND organization_id = $2', [ctx.wp09ActorA, ctx.orgA]);
    const role = await probe('IDENTITY_ROLES', 'id = $1', [roleId]);
    const permission = await probe('IDENTITY_PERMISSIONS', 'resource = $1 AND action = $2', ['member', 'document-read']);
    const restored = await request(ctx.orgA);
    const ok = active.status === 200 && restored.status === 200 &&
      [nonmember, inactive].every((r) => r.status === 403 && fragment(r) === 'Access to this organization is not allowed') &&
      [role, permission].every((r) => r.status === 403 && fragment(r) === 'Missing permission member:document-read');
    return verdict(ok, `active/non-member/inactive member/inactive role/inactive permission/restored=${
      [active, nonmember, inactive, role, permission, restored].map((r) => r.status).join('/')
    }`);
  },
});

check({
  id: 'ten-15',
  group: 'tenancy',
  title: 'tenant settings are unique per organization and duplicate creation is 409',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const payload = { organization_id: ctx.orgA, time_zone: 'UTC', locale: 'en-US', currency: 'USD' };
    const first = await call(ctx, {
      method: 'POST', path: `/v1/organizations/${ctx.orgA}/tenant-settings`,
      token: ctx.tokenA, org: ctx.orgA, body: payload,
    });
    const duplicate = await call(ctx, {
      method: 'POST', path: `/v1/organizations/${ctx.orgA}/tenant-settings`,
      token: ctx.tokenA, org: ctx.orgA, body: { ...payload, time_zone: 'Asia/Tokyo' },
    });
    const readback = await call(ctx, {
      method: 'GET', path: `/v1/organizations/${ctx.orgA}/tenant-settings`,
      token: ctx.tokenA, org: ctx.orgA,
    });
    const rows = await ctx.queryScratch(
      'SELECT count(*)::int AS count FROM "TENANCY_TENANT_SETTINGS" WHERE organization_id = $1', [ctx.orgA],
    );
    const ok = first.status === 201 && duplicate.status === 409 &&
      hasFragment(duplicate, 'Tenant settings already exist for this organization') &&
      readback.status === 200 && readback.body?.time_zone === 'UTC' &&
      readback.body?.locale === 'en-US' && readback.body?.currency === 'USD' &&
      Number(rows[0]?.count) === 1;
    return verdict(ok, `create=${first.status}, duplicate=${duplicate.status} "${fragment(duplicate)}", ` +
      `readback=${readback.status}/${readback.body?.time_zone}/${readback.body?.currency}, rows=${rows[0]?.count}`);
  },
});

check({
  id: 'ten-16',
  group: 'tenancy',
  title: 'tenant settings are isolated between authorized organizations',
  requires: ['tokenA', 'tokenB', 'orgA', 'orgB'],
  run: async (ctx) => {
    const createB = await call(ctx, {
      method: 'POST', path: `/v1/organizations/${ctx.orgB}/tenant-settings`,
      token: ctx.tokenB, org: ctx.orgB,
      body: { organization_id: ctx.orgB, time_zone: 'Asia/Tokyo', locale: 'ja-JP', currency: 'JPY' },
    });
    const readA = await call(ctx, {
      method: 'GET', path: `/v1/organizations/${ctx.orgA}/tenant-settings`, token: ctx.tokenA, org: ctx.orgA,
    });
    const readB = await call(ctx, {
      method: 'GET', path: `/v1/organizations/${ctx.orgB}/tenant-settings`, token: ctx.tokenB, org: ctx.orgB,
    });
    const foreign = await call(ctx, {
      method: 'GET', path: `/v1/organizations/${ctx.orgB}/tenant-settings`, token: ctx.tokenA, org: ctx.orgB,
    });
    const counts = await ctx.queryScratch(
      'SELECT organization_id, count(*)::int AS count FROM "TENANCY_TENANT_SETTINGS" ' +
        'WHERE organization_id = ANY($1::uuid[]) GROUP BY organization_id ORDER BY organization_id',
      [[ctx.orgA, ctx.orgB]],
    );
    const ok = createB.status === 201 && readA.status === 200 && readA.body?.currency === 'USD' &&
      readB.status === 200 && readB.body?.currency === 'JPY' &&
      foreign.status === 403 && hasFragment(foreign, 'Access to this organization is not allowed') &&
      counts.length === 2 && counts.every((row) => Number(row.count) === 1);
    return verdict(ok, `createB=${createB.status}, readA=${readA.status}/${readA.body?.currency}, ` +
      `readB=${readB.status}/${readB.body?.currency}, foreign=${foreign.status}, counts=${
        counts.map((row) => row.count).join('/')}`);
  },
});

// ── inventory (P3-05 / OI-1 / OI-2) ─────────────────────────────────────────
check({
  id: 'inv-01',
  group: 'inventory',
  title: 'create supplier',
  requires: ['tokenA', 'orgA'],
  provides: ['supplierA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/suppliers',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { name: `Gate Supplier ${ctx.runId}` },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/inventory/suppliers -> ${r.status}`,
      id ? { supplierA: id } : undefined,
    );
  },
});

check({
  id: 'inv-02',
  group: 'inventory',
  title: 'create item in branch A',
  requires: ['tokenA', 'orgA', 'branchA'],
  provides: ['itemA', 'skuA'],
  run: async (ctx) => {
    const sku = `GATE-${ctx.runId}-A`;
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/items',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { branch_id: ctx.branchA, name: 'Gate Item A', sku },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/inventory/items -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { itemA: id, skuA: sku } : undefined,
    );
  },
});

check({
  id: 'inv-03',
  group: 'inventory',
  title: 'duplicate SKU in the same branch is 409, not 500',
  requires: ['tokenA', 'orgA', 'branchA', 'skuA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/items',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { branch_id: ctx.branchA, name: 'Gate Item A duplicate', sku: ctx.skuA },
    });
    return verdict(
      r.status === 409 && hasFragment(r, 'already exists'),
      `POST /v1/inventory/items (same SKU) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'inv-04',
  group: 'inventory',
  title: 'listing items without branch_id is 400 (OI-1: branch is required)',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/inventory/items',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 400, `GET /v1/inventory/items (no branch) -> ${r.status}`);
  },
});

check({
  id: 'inv-05',
  group: 'inventory',
  title: 'branch-scoped item list contains the item',
  requires: ['tokenA', 'orgA', 'branchA', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/items?branch_id=${encodeURIComponent(ctx.branchA)}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 200 && bodyHas(r, ctx.itemA),
      `GET /v1/inventory/items?branch_id=<A> -> ${r.status}, contains item=${bodyHas(r, ctx.itemA)}`,
    );
  },
});

check({
  id: 'inv-06',
  group: 'inventory',
  title: 'item by id (control: same org, same branch)',
  requires: ['tokenA', 'orgA', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/items/${ctx.itemA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/inventory/items/:id -> ${r.status}`);
  },
});

check({
  id: 'inv-07',
  group: 'inventory',
  title: 'PATCH price applies money formatting',
  requires: ['tokenA', 'orgA', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'PATCH',
      path: `/v1/inventory/items/${ctx.itemA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { selling_price: 12.5 },
    });
    const value = r.body && r.body.selling_price;
    return verdict(r.status === 200 && value === '12.50', `PATCH -> ${r.status} selling_price=${value}`);
  },
});

check({
  id: 'inv-08',
  group: 'inventory',
  title: 'create an item in tenant B',
  requires: ['tokenB', 'orgB', 'branchB'],
  provides: ['itemB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/items',
      token: ctx.tokenB,
      org: ctx.orgB,
      body: { branch_id: ctx.branchB, name: 'Gate Item B', sku: `GATE-${ctx.runId}-B` },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/inventory/items (B) -> ${r.status}`,
      id ? { itemB: id } : undefined,
    );
  },
});

check({
  id: 'inv-09',
  group: 'inventory',
  title: "tenant A cannot read tenant B's item (cross-org 404)",
  requires: ['tokenA', 'orgA', 'itemB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/items/${ctx.itemB}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 404 && hasFragment(r, 'Inventory item not found'),
      `GET /v1/inventory/items/<B item> as A -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'inv-10',
  group: 'inventory',
  title: "tenant B cannot read tenant A's item (reverse direction)",
  requires: ['tokenB', 'orgB', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/items/${ctx.itemA}`,
      token: ctx.tokenB,
      org: ctx.orgB,
    });
    return verdict(
      r.status === 404 && hasFragment(r, 'Inventory item not found'),
      `GET /v1/inventory/items/<A item> as B -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'inv-11',
  group: 'inventory',
  title: 'create purchase order',
  requires: ['tokenA', 'orgA', 'branchA', 'supplierA', 'itemA'],
  provides: ['poA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/purchase-orders',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        branch_id: ctx.branchA,
        supplier_id: ctx.supplierA,
        items: [{ inventory_item_id: ctx.itemA, quantity_ordered: 10, unit_cost: 2.5 }],
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/inventory/purchase-orders -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { poA: id } : undefined,
    );
  },
});

check({
  id: 'inv-12',
  group: 'inventory',
  title: 'purchase order by id',
  requires: ['tokenA', 'orgA', 'poA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/purchase-orders/${ctx.poA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/inventory/purchase-orders/:id -> ${r.status}`);
  },
});

check({
  id: 'inv-13',
  group: 'inventory',
  title: 'receive the purchase order (creates a FIFO lot)',
  requires: ['tokenA', 'orgA', 'poA', 'itemA'],
  provides: ['lotNumber'],
  run: async (ctx) => {
    const lot = `LOT-${ctx.runId}`;
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/inventory/purchase-orders/${ctx.poA}/receive`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        items: [{ inventory_item_id: ctx.itemA, quantity: 10, unit_cost: 2.5, lot_number: lot }],
      },
    });
    return verdict(
      r.status === 201,
      `POST /v1/inventory/purchase-orders/:id/receive -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
      { lotNumber: lot },
    );
  },
});

check({
  id: 'inv-14',
  group: 'inventory',
  title: 'lots are listed for the branch',
  requires: ['tokenA', 'orgA', 'branchA', 'lotNumber'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/lots?branch_id=${encodeURIComponent(ctx.branchA)}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 200 && bodyHas(r, ctx.lotNumber),
      `GET /v1/inventory/lots?branch_id=<A> -> ${r.status}, contains ${ctx.lotNumber}=${bodyHas(r, ctx.lotNumber)}`,
    );
  },
});

check({
  id: 'inv-15',
  group: 'inventory',
  title: 'stock matview reflects the receipt',
  requires: ['tokenA', 'orgA', 'branchA', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/stock?branch_id=${encodeURIComponent(ctx.branchA)}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const row = Array.isArray(r.body) ? r.body.find((x) => x.inventory_item_id === ctx.itemA) : undefined;
    return verdict(
      r.status === 200 && Boolean(row) && Number(row.quantity_on_hand) === 10,
      `GET /v1/inventory/stock?branch_id=<A> -> ${r.status}, qty=${row && row.quantity_on_hand}`,
    );
  },
});

check({
  id: 'inv-16',
  group: 'inventory',
  title: 'FIFO consume writes a transaction',
  requires: ['tokenA', 'orgA', 'branchA', 'itemA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/inventory/transactions/consume',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { branch_id: ctx.branchA, inventory_item_id: ctx.itemA, quantity: 4 },
    });
    return verdict(
      r.status === 201,
      `POST /v1/inventory/transactions/consume -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'inv-17',
  group: 'inventory',
  title: 'listing purchase orders without branch_id is 400 (OI-2)',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/inventory/purchase-orders',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 400, `GET /v1/inventory/purchase-orders (no branch) -> ${r.status}`);
  },
});

check({
  id: 'inv-18',
  group: 'inventory',
  title: 'purchase-order list is branch-scoped (OI-2)',
  requires: ['tokenA', 'orgA', 'branchA', 'poA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/inventory/purchase-orders?branch_id=${encodeURIComponent(ctx.branchA)}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 200 && bodyHas(r, ctx.poA),
      `GET /v1/inventory/purchase-orders?branch_id=<A> -> ${r.status}, contains po=${bodyHas(r, ctx.poA)}`,
    );
  },
});

// ── finance (P3-01..P3-04b, P3-08/P3-10) ────────────────────────────────────
check({
  id: 'fin-01',
  group: 'finance',
  title: 'create member fixture',
  requires: ['tokenA', 'orgA', 'branchA'],
  provides: ['memberA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/members',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { first_name: 'Gate', last_name: 'Member', branch_id: ctx.branchA },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/members -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { memberA: id } : undefined,
    );
  },
});

check({
  id: 'fin-02',
  group: 'finance',
  title: 'create invoice',
  requires: ['tokenA', 'orgA', 'memberA', 'branchA'],
  provides: ['invoiceA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/invoices',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        member_id: ctx.memberA,
        branch_id: ctx.branchA,
        line_items: [{ description: 'Gate line', quantity: 1, unit_price: 100 }],
      },
    });
    const id = r.body && r.body.invoice && r.body.invoice.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/invoices -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { invoiceA: id } : undefined,
    );
  },
});

check({
  id: 'fin-03',
  group: 'finance',
  title: 'invoice by id returns its detail',
  requires: ['tokenA', 'orgA', 'invoiceA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/invoices/${ctx.invoiceA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const ok = r.status === 200 && r.body && r.body.invoice && Array.isArray(r.body.items);
    return verdict(ok, `GET /v1/invoices/:id -> ${r.status}, items=${r.body && r.body.items && r.body.items.length}`);
  },
});

check({
  id: 'fin-04',
  group: 'finance',
  title: 'record payment against the invoice',
  requires: ['tokenA', 'orgA', 'invoiceA'],
  provides: ['paymentA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/invoices/${ctx.invoiceA}/payments`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { amount: 100, payment_method: 'cash' },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/invoices/:id/payments -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { paymentA: id } : undefined,
    );
  },
});

check({
  id: 'fin-05',
  group: 'finance',
  title: 'refund the payment',
  requires: ['tokenA', 'orgA', 'paymentA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/payments/${ctx.paymentA}/refunds`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { amount: 20, reason: `gate ${ctx.runId}` },
    });
    return verdict(
      r.status === 201,
      `POST /v1/payments/:id/refunds -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'fin-06',
  group: 'finance',
  title: 'issue a credit note',
  requires: ['tokenA', 'orgA', 'invoiceA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/invoices/${ctx.invoiceA}/credit-notes`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { amount: 10, reason: `gate ${ctx.runId}` },
    });
    return verdict(
      r.status === 201,
      `POST /v1/invoices/:id/credit-notes -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'fin-07',
  group: 'finance',
  title: 'create a tax rate (finance:admin)',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/tax-rates',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { name: 'Gate VAT', code: `GATE${ctx.runId}`, rate: '18.00' },
    });
    return verdict(
      r.status === 201,
      `POST /v1/tax-rates -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'fin-08',
  group: 'finance',
  title: 'revenue summary (ledger view) is readable',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/financial-reports/revenue-summary',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/financial-reports/revenue-summary -> ${r.status}`);
  },
});

check({
  id: 'fin-09',
  group: 'finance',
  title: 'attach a gateway-referenced payment method',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/payment-methods`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        stripe_customer_id: `cus_gate_${ctx.runId}`,
        stripe_payment_method_id: `pm_gate_${ctx.runId}`,
        card_brand: 'visa',
        card_last4: '4242',
      },
    });
    return verdict(
      r.status === 201,
      `POST /v1/members/:id/payment-methods -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'fin-10',
  group: 'finance',
  title: 'raw card data is rejected (@IsEmpty)',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/payment-methods`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        card_number: '4242424242424242',
        stripe_customer_id: 'cus_x',
        stripe_payment_method_id: 'pm_x',
        card_brand: 'visa',
        card_last4: '4242',
      },
    });
    return verdict(
      r.status === 400 && hasFragment(r, 'Raw card data'),
      `POST payment-methods (card_number) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'fin-11',
  group: 'finance',
  title: "tenant B cannot read tenant A's invoice (cross-org 404)",
  requires: ['tokenB', 'orgB', 'invoiceA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/invoices/${ctx.invoiceA}`,
      token: ctx.tokenB,
      org: ctx.orgB,
    });
    return verdict(
      r.status === 404 && hasFragment(r, 'Invoice not found'),
      `GET /v1/invoices/<A invoice> as B -> ${r.status} "${fragment(r)}"`,
    );
  },
});

// ── CRM (P3-06 / P3-07) ─────────────────────────────────────────────────────
check({
  id: 'crm-01',
  group: 'crm',
  title: 'create lead',
  requires: ['tokenA', 'orgA', 'branchA'],
  provides: ['leadA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/leads',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { branch_id: ctx.branchA, first_name: 'Gate', last_name: 'Lead' },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/leads -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { leadA: id } : undefined,
    );
  },
});

check({
  id: 'crm-02',
  group: 'crm',
  title: 'lead by id',
  requires: ['tokenA', 'orgA', 'leadA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/leads/${ctx.leadA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/leads/:id -> ${r.status}`);
  },
});

check({
  id: 'crm-03',
  group: 'crm',
  title: 'log a lead activity',
  requires: ['tokenA', 'orgA', 'leadA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/leads/${ctx.leadA}/activities`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { activity_type: 'call', notes: `gate ${ctx.runId}` },
    });
    return verdict(
      r.status === 201,
      `POST /v1/leads/:id/activities -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'crm-04',
  group: 'crm',
  title: 'schedule a follow-up (in the past, so it is due)',
  requires: ['tokenA', 'orgA', 'leadA'],
  provides: ['followUpA'],
  run: async (ctx) => {
    const due = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/leads/${ctx.leadA}/follow-ups`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { follow_up_date: due },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/leads/:id/follow-ups -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { followUpA: id } : undefined,
    );
  },
});

check({
  id: 'crm-05',
  group: 'crm',
  title: 'the due queue contains the follow-up',
  requires: ['tokenA', 'orgA', 'followUpA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/follow-ups/due',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 200 && bodyHas(r, ctx.followUpA),
      `GET /v1/follow-ups/due -> ${r.status}, contains follow-up=${bodyHas(r, ctx.followUpA)}`,
    );
  },
});

check({
  id: 'crm-06',
  group: 'crm',
  title: 'complete the follow-up',
  requires: ['tokenA', 'orgA', 'followUpA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/follow-ups/${ctx.followUpA}/complete`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { outcome: 'Reached by phone' },
    });
    return verdict(
      r.status === 201,
      `POST /v1/follow-ups/:id/complete -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'crm-07',
  group: 'crm',
  title: 'convert the lead (creates a member)',
  requires: ['tokenA', 'orgA', 'leadA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/leads/${ctx.leadA}/convert`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 201,
      `POST /v1/leads/:id/convert -> ${r.status}${r.status === 201 ? '' : ` (${fragment(r)})`}`,
    );
  },
});

check({
  id: 'crm-08',
  group: 'crm',
  title: 'the converted status persisted',
  requires: ['tokenA', 'orgA', 'leadA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/leads/${ctx.leadA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const status = r.body && r.body.status;
    return verdict(r.status === 200 && status === 'converted', `lead status=${status}`);
  },
});

check({
  id: 'crm-09',
  group: 'crm',
  title: 'create a lead in tenant B',
  requires: ['tokenB', 'orgB', 'branchB'],
  provides: ['leadB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/leads',
      token: ctx.tokenB,
      org: ctx.orgB,
      body: { branch_id: ctx.branchB, first_name: 'Gate', last_name: 'LeadB' },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/leads (B) -> ${r.status}`,
      id ? { leadB: id } : undefined,
    );
  },
});

check({
  id: 'crm-10',
  group: 'crm',
  title: "tenant A cannot read tenant B's lead (cross-org 404)",
  requires: ['tokenA', 'orgA', 'leadB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/leads/${ctx.leadB}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 404 && hasFragment(r, 'Lead not found'),
      `GET /v1/leads/<B lead> as A -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'crm-11',
  group: 'crm',
  title: 'SLA report is readable',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/sla/reports',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/sla/reports -> ${r.status}`);
  },
});

check({
  id: 'crm-12',
  group: 'crm',
  title: 'create an SLA policy',
  requires: ['tokenA', 'orgA'],
  provides: ['policyA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/sla/policies',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        name: `Gate SLA ${ctx.runId}`,
        first_response_hours: 1,
        follow_up_interval_hours: 24,
        escalation_after_hours: 48,
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/sla/policies -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { policyA: id } : undefined,
    );
  },
});

check({
  id: 'crm-13',
  group: 'crm',
  title: 'the policy is listed',
  requires: ['tokenA', 'orgA', 'policyA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: '/v1/sla/policies',
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(
      r.status === 200 && bodyHas(r, ctx.policyA),
      `GET /v1/sla/policies -> ${r.status}, contains policy=${bodyHas(r, ctx.policyA)}`,
    );
  },
});

// ── PT (P3-11 / P3-12) ──────────────────────────────────────────────────────
check({
  id: 'pt-01',
  group: 'pt',
  title: 'create a commission payout run (pt:payout)',
  requires: ['tokenA', 'orgA'],
  provides: ['payoutA'],
  run: async (ctx) => {
    const today = new Date().toISOString().slice(0, 10);
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/pt/commission-payouts',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { period_start: today, period_end: today, currency: 'USD' },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/pt/commission-payouts -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { payoutA: id } : undefined,
    );
  },
});

check({
  id: 'pt-02',
  group: 'pt',
  title: 'payout run by id (pt:read)',
  requires: ['tokenA', 'orgA', 'payoutA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/pt/commission-payouts/${ctx.payoutA}`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    return verdict(r.status === 200, `GET /v1/pt/commission-payouts/:id -> ${r.status}`);
  },
});

check({
  id: 'pt-03',
  group: 'pt',
  title: 'cancelling an unknown enrollment is a scoped 404',
  requires: ['tokenA', 'orgA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/pt/enrollments/${crypto.randomUUID()}/cancel`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { reason: 'gate' },
    });
    return verdict(
      r.status === 404,
      `POST /v1/pt/enrollments/<random>/cancel -> ${r.status} (${fragment(r)})`,
    );
  },
});

require('./api-gate-pt-acceptance')({ check, call, verdict });

// ── loyalty (P2-08 route layer + its `loyalty:read` provisioning) ───────────
// The route is guarded by `@RequirePermissions({ resource: 'loyalty', action:
// 'read' })` and the guard fails closed, so before the provisioning migration
// EVERY caller got 403. loyalty-03 keeps that causal claim honest: it removes
// the row and re-requests with the same token, so a 200 here cannot be an
// unguarded route passing for a provisioned one.
check({
  id: 'loyalty-01',
  group: 'loyalty',
  title: 'seed a loyalty account and one ledger entry for the member fixture',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const accounts = await ctx.queryScratch(
      `INSERT INTO "LOYALTY_ACCOUNTS"
         (organization_id, member_id, balance, lifetime_points_earned, lifetime_points_redeemed)
       VALUES ($1, $2, 120, 120, 0)
       ON CONFLICT (organization_id, member_id)
       DO UPDATE SET balance = EXCLUDED.balance
       RETURNING id`,
      [ctx.orgA, ctx.memberA],
    );
    if (accounts.length !== 1) {
      return verdict(false, `LOYALTY_ACCOUNTS upsert returned ${accounts.length} rows`);
    }
    await ctx.queryScratch(
      `INSERT INTO "LOYALTY_TRANSACTIONS"
         (account_id, transaction_type, points, remaining_points, reference_type, description)
       VALUES ($1, 'earn', 120, 120, 'check_in', 'gate fixture')`,
      [accounts[0].id],
    );
    return verdict(true, `LOYALTY_ACCOUNTS id=${accounts[0].id} + 1 ledger row`);
  },
});

check({
  id: 'loyalty-02',
  group: 'loyalty',
  title: 'GET the loyalty tab with the provisioned permission -> 200, not 403',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const hasAccount = Boolean(r.body && r.body.account && r.body.account.id);
    const ledger = r.body && r.body.transactions;
    const hasLedger = Array.isArray(ledger) && ledger.length > 0;
    return verdict(
      r.status === 200 && hasAccount && hasLedger,
      `GET /v1/members/:id/loyalty -> ${r.status}, account=${hasAccount}, ledger=${hasLedger}` +
        (r.status === 403 ? ` (${fragment(r)})` : ''),
    );
  },
});

check({
  id: 'loyalty-03',
  group: 'loyalty',
  title: 'without the permission row the same token gets 403; restoring it returns 200',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const path = `/v1/members/${ctx.memberA}/loyalty`;
    const removed = await ctx.queryScratch(
      `DELETE FROM "IDENTITY_ROLE_PERMISSIONS" rp
       USING "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p
       WHERE rp.role_id = r."id"
         AND rp.permission_id = p."id"
         AND r."name" = 'owner'
         AND p."resource" = 'loyalty'
         AND p."action" = 'read'
       RETURNING rp."id"`,
    );

    let denied;
    try {
      denied = await call(ctx, { method: 'GET', path, token: ctx.tokenA, org: ctx.orgA });
    } finally {
      // Restore unconditionally: a mid-check throw must not leave the scratch
      // database without the row the rest of the run (and the fixture) expects.
      await ctx.queryScratch(
        `INSERT INTO "IDENTITY_ROLE_PERMISSIONS" ("role_id", "permission_id")
         SELECT r."id", p."id" FROM "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p
         WHERE r."name" = 'owner'
           AND p."resource" = 'loyalty'
           AND p."action" = 'read'
           AND NOT EXISTS (
             SELECT 1 FROM "IDENTITY_ROLE_PERMISSIONS" rp
             WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id"
           )
         RETURNING "id"`,
      );
    }

    const deniesProperly =
      denied.status === 403 && hasFragment(denied, 'Missing permission loyalty:read');
    if (!deniesProperly) {
      return verdict(
        false,
        `row removed=${removed.length}; without the row -> ${denied.status} "${fragment(denied)}" ` +
          `(expected 403 "Missing permission loyalty:read")`,
      );
    }

    const restored = await call(ctx, { method: 'GET', path, token: ctx.tokenA, org: ctx.orgA });
    return verdict(
      removed.length === 1 && restored.status === 200,
      `row removed=${removed.length}; without -> 403 "Missing permission loyalty:read"; ` +
        `restored -> ${restored.status}`,
    );
  },
});

// ── loyalty adjustment (P2-08) ─────────────────────────────────────────────
check({
  id: 'loyalty-04',
  group: 'loyalty',
  title: 'POST /points/adjust credits the balance and writes one adjust row',
  requires: ['tokenA', 'orgA', 'memberA'],
  provides: ['adjustTransactionA', 'adjustKeyA'],
  run: async (ctx) => {
    const before = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const beforeBalance = before.body && before.body.account && before.body.account.balance;
    const key = `gate-adjust-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/points/adjust`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { points: 50, reason: 'gate positive adjustment', idempotency_key: key },
    });
    const txn = r.body && r.body.transaction;
    const ok =
      r.status === 200 &&
      Boolean(txn) &&
      txn.transaction_type === 'adjust' &&
      txn.points === 50 &&
      r.body.created === true &&
      r.body.balance === beforeBalance + 50;
    return verdict(
      ok,
      `POST .../points/adjust -> ${r.status}, before=${beforeBalance}, after=${r.body && r.body.balance}, created=${r.body && r.body.created}` +
        (r.status !== 200 ? ` (${fragment(r)})` : ''),
      ok ? { adjustTransactionA: txn.id, adjustKeyA: key } : undefined,
    );
  },
});

check({
  id: 'loyalty-05',
  group: 'loyalty',
  title: 'replaying the same idempotency key returns the original transaction and writes no second row',
  requires: ['tokenA', 'orgA', 'memberA', 'adjustTransactionA', 'adjustKeyA'],
  run: async (ctx) => {
    const before = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const replay = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/points/adjust`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { points: 50, reason: 'gate positive adjustment', idempotency_key: ctx.adjustKeyA },
    });
    const rows = await ctx.queryScratch(
      `SELECT "id" FROM "LOYALTY_TRANSACTIONS"
       WHERE "reference_type" = 'admin_adjust' AND "reference_id" = $1`,
      [ctx.adjustKeyA],
    );
    const after = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const ok =
      replay.status === 200 &&
      replay.body.created === false &&
      replay.body.transaction &&
      replay.body.transaction.id === ctx.adjustTransactionA &&
      rows.length === 1 &&
      after.body.account.balance === before.body.account.balance;
    return verdict(
      ok,
      `replay -> ${replay.status}, created=${replay.body && replay.body.created}, ledger rows=${rows.length}, ` +
        `balance unchanged=${after.body.account.balance === before.body.account.balance}`,
    );
  },
});

check({
  id: 'loyalty-06',
  group: 'loyalty',
  title: 'a debit beyond the balance is rejected 409 and leaves the balance unchanged',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const before = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/points/adjust`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        points: -100000,
        reason: 'gate overdraw attempt',
        idempotency_key: `gate-overdraw-${Date.now()}`,
      },
    });
    const after = await call(ctx, {
      method: 'GET',
      path: `/v1/members/${ctx.memberA}/loyalty`,
      token: ctx.tokenA,
      org: ctx.orgA,
    });
    const unchanged = after.body.account.balance === before.body.account.balance;
    return verdict(
      r.status === 409 && unchanged,
      `debit -100000 -> ${r.status}${r.status !== 409 ? ` (${fragment(r)})` : ''}, ` +
        `balance ${before.body.account.balance} -> ${after.body.account.balance}`,
    );
  },
});

check({
  id: 'loyalty-07',
  group: 'loyalty',
  title: 'tenant B cannot adjust a tenant A member (cross-org 404)',
  requires: ['tokenB', 'orgB', 'memberA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/members/${ctx.memberA}/points/adjust`,
      token: ctx.tokenB,
      org: ctx.orgB,
      body: {
        points: 1,
        reason: 'cross-org probe',
        idempotency_key: `gate-xorg-${Date.now()}`,
      },
    });
    return verdict(
      r.status === 404,
      `POST as tenant B for tenant A member -> ${r.status}` +
        (r.status !== 404 ? ` (${fragment(r)})` : ''),
    );
  },
});

check({
  id: 'loyalty-08',
  group: 'loyalty',
  title: 'without loyalty:adjust the same token gets 403; restoring it returns 200',
  requires: ['tokenA', 'orgA', 'memberA'],
  run: async (ctx) => {
    const path = `/v1/members/${ctx.memberA}/points/adjust`;
    const removed = await ctx.queryScratch(
      `DELETE FROM "IDENTITY_ROLE_PERMISSIONS" rp
       USING "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p
       WHERE rp.role_id = r."id"
         AND rp.permission_id = p."id"
         AND r."name" = 'owner'
         AND p."resource" = 'loyalty'
         AND p."action" = 'adjust'
       RETURNING rp."id"`,
    );

    const key = `gate-perm-${Date.now()}`;
    let denied;
    try {
      denied = await call(ctx, {
        method: 'POST',
        path,
        token: ctx.tokenA,
        org: ctx.orgA,
        body: { points: 1, reason: 'permission probe', idempotency_key: key },
      });
    } finally {
      // Restore unconditionally: a mid-check throw must not leave the scratch
      // database without the row later checks expect.
      await ctx.queryScratch(
        `INSERT INTO "IDENTITY_ROLE_PERMISSIONS" ("role_id", "permission_id")
         SELECT r."id", p."id" FROM "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p
         WHERE r."name" = 'owner'
           AND p."resource" = 'loyalty'
           AND p."action" = 'adjust'
           AND NOT EXISTS (
             SELECT 1 FROM "IDENTITY_ROLE_PERMISSIONS" rp
             WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id"
           )
         RETURNING "id"`,
      );
    }

    const deniesProperly =
      denied.status === 403 && hasFragment(denied, 'Missing permission loyalty:adjust');
    if (!deniesProperly) {
      return verdict(
        false,
        `row removed=${removed.length}; without the row -> ${denied.status} "${fragment(denied)}" ` +
          `(expected 403 "Missing permission loyalty:adjust")`,
      );
    }

    const restored = await call(ctx, {
      method: 'POST',
      path,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { points: 1, reason: 'permission probe', idempotency_key: key },
    });
    return verdict(
      removed.length === 1 && restored.status === 200,
      `row removed=${removed.length}; without -> 403 "Missing permission loyalty:adjust"; ` +
        `restored -> ${restored.status}`,
    );
  },
});

// ── membership extend + transfer (P1-03) ───────────────────────────────────
// The two new routes are guarded by `membership:extend` / `membership:transfer`,
// provisioned by the `ProvisionMembershipExtendTransferPermission` migration —
// bootstrap-dev does not seed either, so a 200 here is also the proof that the
// migration ran. Extend is idempotent by key; transfer is idempotent by
// no-op'ing on the current branch.
check({
  id: 'membership-01',
  group: 'membership',
  title: 'create a membership plan fixture',
  requires: ['tokenA', 'orgA'],
  provides: ['planA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/membership-plans',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        name: `Gate Plan ${ctx.runId}`,
        price: '100.00',
        currency: 'USD',
        billing_period: 'monthly',
        duration_days: 30,
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/membership-plans -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { planA: id } : undefined,
    );
  },
});

check({
  id: 'membership-02',
  group: 'membership',
  title: 'create the membership fixture (active, branch A, 30 days)',
  requires: ['tokenA', 'orgA', 'memberA', 'planA', 'branchA'],
  provides: ['membershipA', 'membershipAEndDate'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/memberships',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { member_id: ctx.memberA, plan_id: ctx.planA, branch_id: ctx.branchA },
    });
    const id = r.body && r.body.id;
    const endDate = r.body && r.body.end_date;
    return verdict(
      r.status === 201 && Boolean(id) && Boolean(endDate),
      `POST /v1/memberships -> ${r.status}${id && endDate ? '' : ` (${fragment(r)})`}`,
      id && endDate ? { membershipA: id, membershipAEndDate: endDate } : undefined,
    );
  },
});

check({
  id: 'membership-03',
  group: 'membership',
  title: 'create a second active branch for the transfer target',
  requires: ['tokenA', 'orgA'],
  provides: ['branchA2'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/branches',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        organization_id: ctx.orgA,
        name: `Gate Branch A2 ${ctx.runId}`,
        address: '3 Gate Street',
        phone: '+1-555-0300',
      },
    });
    const id = r.body && r.body.id;
    return verdict(
      r.status === 201 && Boolean(id),
      `POST /v1/branches (A2) -> ${r.status}${id ? '' : ` (${fragment(r)})`}`,
      id ? { branchA2: id } : undefined,
    );
  },
});

check({
  id: 'membership-04',
  group: 'membership',
  title: 'seed a cancelled membership and an open-ended membership',
  requires: ['tokenA', 'orgA', 'memberA', 'planA', 'branchA'],
  provides: ['membershipCancelled', 'membershipOpenEnded'],
  run: async (ctx) => {
    const cancelled = await ctx.queryScratch(
      `INSERT INTO "MEMBERSHIPS_MEMBERSHIPS"
         (organization_id, member_id, plan_id, branch_id, status, start_date, end_date)
       VALUES ($1, $2, $3, $4, 'cancelled', CURRENT_DATE, CURRENT_DATE + 30)
       RETURNING id`,
      [ctx.orgA, ctx.memberA, ctx.planA, ctx.branchA],
    );
    const fixture = await createEnrollmentMember(ctx, 'OpenEnded');
    if (fixture.status !== 201 || !fixture.body?.id) {
      return verdict(false, `open-ended fixture member creation=${fixture.status}`);
    }
    const openEnded = await ctx.queryScratch(
      `INSERT INTO "MEMBERSHIPS_MEMBERSHIPS"
         (organization_id, member_id, plan_id, branch_id, status, start_date, end_date)
       VALUES ($1, $2, $3, $4, 'active', CURRENT_DATE, NULL)
       RETURNING id`,
      [ctx.orgA, fixture.body.id, ctx.planA, ctx.branchA],
    );
    const ok = cancelled.length === 1 && openEnded.length === 1;
    return verdict(
      ok,
      `cancelled=${cancelled.length} open-ended=${openEnded.length}`,
      ok
        ? { membershipCancelled: cancelled[0].id, membershipOpenEnded: openEnded[0].id }
        : undefined,
    );
  },
});

check({
  id: 'membership-05',
  group: 'membership',
  title: 'extend an active membership by +30 days (membership:extend)',
  requires: ['tokenA', 'orgA', 'membershipA', 'membershipAEndDate'],
  provides: ['membershipAEndDateExtended', 'extendKeyA'],
  run: async (ctx) => {
    const key = `gate-extend-${ctx.runId}`;
    const expectedEnd = addDays(ctx.membershipAEndDate, 30);
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/extend`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { days: 30, reason: 'Gate extension', idempotency_key: key },
    });
    const created = r.body && r.body.created;
    const end = r.body && r.body.membership && r.body.membership.end_date;
    return verdict(
      r.status === 200 && created === true && end === expectedEnd,
      `POST /extend -> ${r.status}, created=${created}, end=${end} (expected ${expectedEnd})` +
        (r.status === 403 ? ` (${fragment(r)})` : ''),
      created === true && end === expectedEnd
        ? { membershipAEndDateExtended: end, extendKeyA: key }
        : undefined,
    );
  },
});

check({
  id: 'membership-06',
  group: 'membership',
  title: 'replaying the same extend key writes no second history row or event',
  requires: ['tokenA', 'orgA', 'membershipA', 'membershipAEndDateExtended', 'extendKeyA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/extend`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { days: 30, reason: 'Gate extension', idempotency_key: ctx.extendKeyA },
    });
    const created = r.body && r.body.created;
    const end = r.body && r.body.membership && r.body.membership.end_date;
    const history = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY"
       WHERE membership_id = $1 AND transition = 'extend'`,
      [ctx.membershipA],
    );
    const outbox = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM shared.outbox
       WHERE "eventType" = 'MembershipExtended' AND "correlationId" = $1`,
      [ctx.membershipA],
    );
    const historyCount = history[0] && history[0].n;
    const outboxCount = outbox[0] && outbox[0].n;
    return verdict(
      r.status === 200 && created === false &&
        end === ctx.membershipAEndDateExtended &&
        historyCount === 1 && outboxCount === 1,
      `replay -> ${r.status}, created=${created}, end=${end}; history=${historyCount}, outbox=${outboxCount}`,
    );
  },
});

check({
  id: 'membership-07',
  group: 'membership',
  title: 'extend rejects a cancelled membership (400)',
  requires: ['tokenA', 'orgA', 'membershipCancelled'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipCancelled}/extend`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { days: 30, reason: 'Gate', idempotency_key: `gate-cancelled-${ctx.runId}` },
    });
    return verdict(
      r.status === 400,
      `POST /extend (cancelled) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'membership-08',
  group: 'membership',
  title: 'extend rejects a membership with no end date (400)',
  requires: ['tokenA', 'orgA', 'membershipOpenEnded'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipOpenEnded}/extend`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { days: 30, reason: 'Gate', idempotency_key: `gate-open-${ctx.runId}` },
    });
    return verdict(
      r.status === 400 && hasFragment(r, 'no end date'),
      `POST /extend (open-ended) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'membership-09',
  group: 'membership',
  title: 'extend rejects an end-before-start result (409)',
  requires: ['tokenA', 'orgA', 'membershipA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/extend`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { days: -365, reason: 'Gate', idempotency_key: `gate-before-start-${ctx.runId}` },
    });
    return verdict(
      r.status === 409,
      `POST /extend (end < start) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'membership-10',
  group: 'membership',
  title: 'transfer the membership to branch A2 (membership:transfer)',
  requires: ['tokenA', 'orgA', 'membershipA', 'branchA2'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/transfer`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { to_branch_id: ctx.branchA2, reason: 'Gate transfer' },
    });
    const branch = r.body && r.body.branch_id;
    const history = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY"
       WHERE membership_id = $1 AND transition = 'transfer'`,
      [ctx.membershipA],
    );
    const outbox = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM shared.outbox
       WHERE "eventType" = 'MembershipTransferred' AND "correlationId" = $1`,
      [ctx.membershipA],
    );
    const historyCount = history[0] && history[0].n;
    const outboxCount = outbox[0] && outbox[0].n;
    return verdict(
      r.status === 200 && branch === ctx.branchA2 && historyCount === 1 && outboxCount === 1,
      `POST /transfer -> ${r.status}, branch=${branch}; history=${historyCount}, outbox=${outboxCount}` +
        (r.status === 403 ? ` (${fragment(r)})` : ''),
    );
  },
});

check({
  id: 'membership-11',
  group: 'membership',
  title: 'transferring to the current branch is a no-op (no row, no event)',
  requires: ['tokenA', 'orgA', 'membershipA', 'branchA2'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/transfer`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { to_branch_id: ctx.branchA2 },
    });
    const branch = r.body && r.body.branch_id;
    const history = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY"
       WHERE membership_id = $1 AND transition = 'transfer'`,
      [ctx.membershipA],
    );
    const outbox = await ctx.queryScratch(
      `SELECT count(*)::int AS n FROM shared.outbox
       WHERE "eventType" = 'MembershipTransferred' AND "correlationId" = $1`,
      [ctx.membershipA],
    );
    const historyCount = history[0] && history[0].n;
    const outboxCount = outbox[0] && outbox[0].n;
    return verdict(
      r.status === 200 && branch === ctx.branchA2 && historyCount === 1 && outboxCount === 1,
      `no-op transfer -> ${r.status}, branch=${branch}; history=${historyCount}, outbox=${outboxCount}`,
    );
  },
});

check({
  id: 'membership-12',
  group: 'membership',
  title: 'transfer rejects an unknown branch (404)',
  requires: ['tokenA', 'orgA', 'membershipA'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/transfer`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { to_branch_id: crypto.randomUUID() },
    });
    return verdict(r.status === 404, `POST /transfer (unknown) -> ${r.status}`);
  },
});

check({
  id: 'membership-13',
  group: 'membership',
  title: 'transfer rejects a cancelled membership (400)',
  requires: ['tokenA', 'orgA', 'membershipCancelled', 'branchA2'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipCancelled}/transfer`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { to_branch_id: ctx.branchA2 },
    });
    return verdict(
      r.status === 400,
      `POST /transfer (cancelled) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'membership-14',
  group: 'membership',
  title: 'transfer rejects a cross-org branch as a scoped 404',
  requires: ['tokenA', 'orgA', 'membershipA', 'branchB'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: `/v1/memberships/${ctx.membershipA}/transfer`,
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { to_branch_id: ctx.branchB },
    });
    return verdict(
      r.status === 404 && hasFragment(r, 'Branch not found'),
      `POST /transfer (cross-org) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

// ── webhook (P3-03) ─────────────────────────────────────────────────────────
check({
  id: 'wh-01',
  group: 'webhook',
  title: 'an unsigned webhook is rejected (fail closed)',
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/webhooks/payment-gateway',
      rawBody: JSON.stringify({ id: `evt_gate_unsigned_${ctx.runId}`, type: 'payment_intent.succeeded' }),
    });
    return verdict(
      r.status === 400 && hasFragment(r, 'Invalid webhook signature'),
      `POST /v1/webhooks/payment-gateway (no signature) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'wh-02',
  group: 'webhook',
  title: 'a signature from the wrong secret is rejected',
  run: async (ctx) => {
    const payload = JSON.stringify({
      id: `evt_gate_badsig_${ctx.runId}`,
      type: 'payment_intent.succeeded',
    });
    const signature = ctx.signWebhook(payload, `whsec_wrong_${ctx.runId}`);
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/webhooks/payment-gateway',
      rawBody: payload,
      headers: { 'stripe-signature': signature },
    });
    return verdict(
      r.status === 400 && hasFragment(r, 'Invalid webhook signature'),
      `POST /v1/webhooks/payment-gateway (wrong secret) -> ${r.status} "${fragment(r)}"`,
    );
  },
});

check({
  id: 'wh-03',
  group: 'webhook',
  title: 'a correctly signed webhook is accepted',
  provides: ['webhookEventId', 'webhookPayloadRaw'],
  run: async (ctx) => {
    const eventId = `evt_gate_${ctx.runId}`;
    const paymentId = ctx.paymentA || crypto.randomUUID();
    const payload = ctx.webhookPayload(eventId, paymentId);
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/webhooks/payment-gateway',
      rawBody: payload,
      headers: { 'stripe-signature': ctx.signWebhook(payload, ctx.webhookSecret) },
    });
    return verdict(
      r.status === 201 && r.body && r.body.received === true,
      `POST /v1/webhooks/payment-gateway (signed) -> ${r.status} received=${r.body && r.body.received}`,
      { webhookEventId: eventId, webhookPayloadRaw: payload },
    );
  },
});

check({
  id: 'wh-04',
  group: 'webhook',
  title: 'the event is persisted in FINANCE_WEBHOOK_EVENTS',
  requires: ['webhookEventId'],
  run: async (ctx) => {
    const rows = await ctx.queryScratch(
      'SELECT status, event_type FROM "FINANCE_WEBHOOK_EVENTS" WHERE provider_event_id = $1',
      [ctx.webhookEventId],
    );
    return verdict(
      rows.length === 1 && rows[0].status === 'received',
      `FINANCE_WEBHOOK_EVENTS rows=${rows.length} status=${rows[0] && rows[0].status}`,
    );
  },
});

check({
  id: 'wh-05',
  group: 'webhook',
  title: 'a replayed delivery is idempotent (one row, no 500)',
  requires: ['webhookEventId', 'webhookPayloadRaw'],
  run: async (ctx) => {
    const payload = ctx.webhookPayloadRaw;
    const r = await call(ctx, {
      method: 'POST',
      path: '/v1/webhooks/payment-gateway',
      rawBody: payload,
      headers: { 'stripe-signature': ctx.signWebhook(payload, ctx.webhookSecret) },
    });
    const rows = await ctx.queryScratch(
      'SELECT count(*)::int AS n FROM "FINANCE_WEBHOOK_EVENTS" WHERE provider_event_id = $1',
      [ctx.webhookEventId],
    );
    const count = rows[0] && rows[0].n;
    return verdict(
      r.status === 201 && count === 1,
      `replay -> ${r.status}, rows=${count}`,
    );
  },
});

/**
 * Deadline for the worker checks (wh-06/07). The worker ticks every
 * `MIN_WORKER_INTERVAL_MS`, so processing is quick; 30 s is generous headroom
 * and the poll reports the row's own state on timeout rather than a bare
 * "timed out".
 */
const WORKER_CHECK_TIMEOUT_MS = 30_000;

// ── webhook, with the real worker running (DEF-11 coverage) ──────────────────
// These run last, against the second, worker-enabled app (`worker: true`).

check({
  id: 'wh-06',
  group: 'webhook',
  title: 'the webhook worker drives a signed payment_intent.succeeded end to end',
  worker: true,
  requires: ['orgA', 'memberA', 'invoiceA'],
  run: async (ctx) => {
    if (!ctx.workerBaseUrl) {
      return verdict(false, `worker app unavailable: ${ctx.workerBootFailure || 'not booted'}`);
    }
    const seeded = await ctx.seedPendingPayment({
      organizationId: ctx.orgA,
      memberId: ctx.memberA,
      branchId: ctx.branchA,
    });
    const paymentId = seeded.paymentId;
    const eventId = `evt_gate_worker_a_${ctx.runId}`;
    const payload = ctx.webhookPayload(eventId, paymentId, { gateway: seeded.gateway });
    const r = await call(
      { ...ctx, baseUrl: ctx.workerBaseUrl },
      {
        method: 'POST',
        path: '/v1/webhooks/payment-gateway',
        rawBody: payload,
        headers: { 'stripe-signature': ctx.signWebhook(payload, ctx.webhookSecret) },
      },
    );
    if (r.status !== 201) {
      return verdict(false, `POST /v1/webhooks/payment-gateway (worker app) -> ${r.status} "${fragment(r)}"`);
    }
    const polled = await pollWebhookEvent(ctx, eventId, WORKER_CHECK_TIMEOUT_MS);
    const payments = await ctx.queryScratch(
      'SELECT status, organization_id FROM "FINANCE_PAYMENTS" WHERE id = $1',
      [paymentId],
    );
    const payment = payments[0];
    const ok =
      Boolean(polled.row) &&
      polled.row.status === 'processed' &&
      Boolean(payment) &&
      payment.status === 'succeeded' &&
      polled.row.organization_id === payment.organization_id;
    return verdict(
      ok,
      ok
        ? `event processed in ${polled.elapsedMs}ms; payment succeeded, event org == payment org`
        : `event row status=${polled.row && polled.row.status} attempts=${polled.row && polled.row.attempts} ` +
            `error=${polled.row && polled.row.error_message}; payment status=${payment && payment.status}`,
    );
  },
});

check({
  id: 'wh-07',
  group: 'webhook',
  title: 'an unhandled event type is recorded with no state change',
  worker: true,
  requires: ['orgA', 'memberA', 'invoiceA'],
  run: async (ctx) => {
    if (!ctx.workerBaseUrl) {
      return verdict(false, `worker app unavailable: ${ctx.workerBootFailure || 'not booted'}`);
    }
    const seeded = await ctx.seedPendingPayment({
      organizationId: ctx.orgA,
      memberId: ctx.memberA,
      branchId: ctx.branchA,
    });
    const paymentId = seeded.paymentId;
    const eventId = `evt_gate_worker_b_${ctx.runId}`;
    const payload = ctx.webhookPayload(eventId, paymentId, { type: 'customer.created' });
    const r = await call(
      { ...ctx, baseUrl: ctx.workerBaseUrl },
      {
        method: 'POST',
        path: '/v1/webhooks/payment-gateway',
        rawBody: payload,
        headers: { 'stripe-signature': ctx.signWebhook(payload, ctx.webhookSecret) },
      },
    );
    if (r.status !== 201) {
      return verdict(false, `POST /v1/webhooks/payment-gateway (worker app) -> ${r.status} "${fragment(r)}"`);
    }
    const polled = await pollWebhookEvent(ctx, eventId, WORKER_CHECK_TIMEOUT_MS);
    const payments = await ctx.queryScratch('SELECT status FROM "FINANCE_PAYMENTS" WHERE id = $1', [
      paymentId,
    ]);
    const payment = payments[0];
    const ok =
      Boolean(polled.row) &&
      polled.row.status === 'processed' &&
      Boolean(payment) &&
      payment.status === 'pending' &&
      polled.row.organization_id === null;
    return verdict(
      ok,
      ok
        ? `event processed in ${polled.elapsedMs}ms; payment still pending, organization_id NULL`
        : `event row status=${polled.row && polled.row.status} attempts=${polled.row && polled.row.attempts} ` +
            `error=${polled.row && polled.row.error_message}; payment status=${payment && payment.status}, ` +
            `event org=${polled.row && JSON.stringify(polled.row.organization_id)}`,
    );
  },
});

check({
  id: 'wh-08',
  group: 'webhook',
  title: 'signed webhooks are still accepted under the per-IP ceiling',
  run: async (ctx) => {
    // DEF-07 Q6: the webhook has a high ceiling and nothing else — no failure
    // counting — so a validly signed event must still be accepted under normal
    // load. Three fresh events, each with its own id.
    const statuses = [];
    for (let i = 0; i < 3; i += 1) {
      const eventId = `evt_gate_load_${ctx.runId}_${i}`;
      const payload = ctx.webhookPayload(eventId, crypto.randomUUID());
      const r = await call(ctx, {
        method: 'POST',
        path: '/v1/webhooks/payment-gateway',
        rawBody: payload,
        headers: { 'stripe-signature': ctx.signWebhook(payload, ctx.webhookSecret) },
      });
      statuses.push(r.status);
    }
    return verdict(
      statuses.every((status) => status === 201),
      `POST /v1/webhooks/payment-gateway x3 (signed) -> ${statuses.join(',')}`,
    );
  },
});

check({
  id: 'wh-sec01-01',
  group: 'webhook',
  title: 'Stripe verifies the exact JSON bytes, including whitespace',
  run: async (ctx) => {
    const event = { id: `evt_gate_raw_${ctx.runId}`, object: 'event', type: 'sec01.fixture' };
    const formatted = JSON.stringify(event, null, 2);
    const signature = ctx.signWebhook(formatted, ctx.webhookSecret);
    const request = {
      method: 'POST',
      path: '/v1/webhooks/payment-gateway',
      headers: { 'stripe-signature': signature },
    };
    const changed = await call(ctx, { ...request, rawBody: JSON.stringify(event) });
    const original = await call(ctx, { ...request, rawBody: formatted });
    return verdict(
      changed.status === 400 && hasFragment(changed, 'Invalid webhook signature') &&
        original.status === 201 && original.body?.received === true,
      `identical JSON values with changed bytes -> ${changed.status}; original signed bytes -> ${original.status}`,
    );
  },
});

check({
  id: 'loyalty-09',
  group: 'loyalty',
  title: 'live attendance records one durable loyalty award and acknowledges the delivery',
  requires: ['tokenA', 'orgA', 'branchA', 'planA'],
  provides: ['loyaltyGateFixture'],
  run: async (ctx) => {
    const request = (path, body) => call(ctx, { method: 'POST', path, body, token: ctx.tokenA, org: ctx.orgA });
    const member = await request('/v1/members', { branch_id: ctx.branchA, first_name: 'Gate', last_name: 'Loyalty' });
    if (member.status !== 201) return verdict(false, `loyalty member creation -> ${member.status} (${fragment(member)})`);
    const memberId = member.body.id;
    const missingAccount = await request(`/v1/members/${memberId}/points/adjust`, {
      points: 1, reason: 'gate missing loyalty account', idempotency_key: `gate-missing-${ctx.runId}`,
    });
    if (missingAccount.status !== 404) {
      return verdict(false, `adjustment without an account -> ${missingAccount.status} (${fragment(missingAccount)})`);
    }
    const membership = await request('/v1/memberships', { member_id: memberId, plan_id: ctx.planA, branch_id: ctx.branchA });
    if (membership.status !== 201) return verdict(false, `loyalty membership -> ${membership.status} (${fragment(membership)})`);
    await ctx.queryScratch(
      `INSERT INTO "LOYALTY_RULES" (organization_id, name, trigger_event, points_per_event, max_per_day)
       VALUES ($1, 'Gate check-in points', 'check_in', 20, 1)`, [ctx.orgA],
    );
    const attendance = await request('/v1/attendance/events', { member_id: memberId, branch_id: ctx.branchA });
    if (attendance.status !== 201) return verdict(false, `check-in -> ${attendance.status} (${fragment(attendance)})`);
    const sourceId = attendance.body.event.id;
    await ctx.runLoyaltyTick('outbox');
    const rows = await ctx.queryScratch(
      `SELECT acct.id AS account, txn.id AS credit, outbox.id AS delivery, acct.balance,
              txn.balance_delta, receipt.outcome, outbox.processed, outbox.attempts
       FROM "LOYALTY_ACTIVITY_RECEIPTS" receipt
       JOIN "LOYALTY_TRANSACTIONS" txn ON txn.id = receipt.transaction_id
       JOIN "LOYALTY_ACCOUNTS" acct ON acct.id = txn.account_id
       JOIN "LOYALTY_DELIVERY_IDENTITIES" delivery ON delivery.organization_id = receipt.organization_id
         AND delivery.source_event_id = receipt.source_event_id
       JOIN shared.outbox outbox ON outbox."eventType" = 'AttendanceEventRecorded'
         AND outbox.payload::jsonb->>'eventId' = delivery.envelope_id::text
       WHERE receipt.organization_id = $1 AND receipt.source_event_id = $2 AND acct.member_id = $3`,
      [ctx.orgA, sourceId, memberId],
    );
    const row = rows[0];
    const ledger = await call(ctx, { method: 'GET', path: `/v1/members/${memberId}/loyalty`, token: ctx.tokenA, org: ctx.orgA });
    const ok = rows.length === 1 && row.outcome === 'awarded' && row.processed && row.attempts === 0 &&
      row.balance === 20 && row.balance_delta === 20 && ledger.status === 200 && ledger.body.account.balance === 20 &&
      ledger.body.transactions.length === 1 && !Object.hasOwn(ledger.body.transactions[0], 'balance_delta');
    return verdict(ok, `missing-account adjustment=${missingAccount.status}; check-in=${attendance.status}; loyalty GET=${ledger.status}; awards=${rows.length}; outcome=${row?.outcome}; acknowledged=${row?.processed}`,
      ok ? { loyaltyGateFixture: { ...row, memberId, sourceId } } : undefined);
  },
});

check({
  id: 'loyalty-10',
  group: 'loyalty',
  title: 'original and republished attendance deliveries leave one committed award',
  requires: ['orgA', 'loyaltyGateFixture'],
  run: async (ctx) => {
    const fixture = ctx.loyaltyGateFixture;
    const alias = crypto.randomUUID();
    await ctx.queryScratch(
      `INSERT INTO shared.outbox ("eventType", payload, "correlationId")
       SELECT "eventType", jsonb_set(payload::jsonb, '{eventId}', to_jsonb($2::text))::text, "correlationId"
       FROM shared.outbox WHERE id = $1`, [fixture.delivery, alias],
    );
    await ctx.queryScratch('UPDATE shared.outbox SET processed = false WHERE id = $1', [fixture.delivery]);
    await ctx.runLoyaltyTick('outbox');
    const [row] = await ctx.queryScratch(
      `SELECT acct.balance, acct.lifetime_points_earned,
              (SELECT count(*)::int FROM "LOYALTY_TRANSACTIONS" txn WHERE txn.account_id = acct.id) AS ledger,
              (SELECT count(*)::int FROM "LOYALTY_DELIVERY_IDENTITIES"
               WHERE organization_id = $2 AND source_event_id = $3) AS deliveries,
              (SELECT count(*)::int FROM shared.outbox WHERE "eventType" = 'LoyaltyPointsAwarded'
               AND "correlationId" = $4) AS awards,
              (SELECT count(*)::int FROM shared.outbox WHERE processed AND attempts = 0 AND
               (id = $5 OR ("eventType" = 'AttendanceEventRecorded' AND payload::jsonb->>'eventId' = $6))) AS acknowledged
       FROM "LOYALTY_ACCOUNTS" acct WHERE acct.id = $1`,
      [fixture.account, ctx.orgA, fixture.sourceId, fixture.credit, fixture.delivery, alias],
    );
    return verdict(row?.balance === 20 && row.lifetime_points_earned === 20 && row.ledger === 1 &&
      row.deliveries === 2 && row.awards === 1 && row.acknowledged === 2,
    `ledger=${row?.ledger}; outgoing awards=${row?.awards}; durable deliveries=${row?.deliveries}; acknowledged=${row?.acknowledged}`);
  },
});

check({
  id: 'loyalty-11',
  group: 'loyalty',
  title: 'partial negative adjustment consumes a credit; expiry debits only its remainder',
  requires: ['tokenA', 'orgA', 'loyaltyGateFixture'],
  run: async (ctx) => {
    const fixture = ctx.loyaltyGateFixture;
    const result = await call(ctx, {
      method: 'POST', path: `/v1/members/${fixture.memberId}/points/adjust`, token: ctx.tokenA, org: ctx.orgA,
      body: { points: -7, reason: 'gate partial debit', idempotency_key: `gate-partial-${ctx.runId}` },
    });
    const [partial] = await ctx.queryScratch('SELECT remaining_points FROM "LOYALTY_TRANSACTIONS" WHERE id = $1', [fixture.credit]);
    if (result.status !== 200 || result.body.balance !== 13 || partial.remaining_points !== 13 ||
        Object.hasOwn(result.body.transaction, 'balance_delta')) {
      return verdict(false, `adjustment -> ${result.status}, balance=${result.body?.balance}, remainder=${partial?.remaining_points}`);
    }
    // Move only this scratch credit into the past so the test needs no wall-clock sleep.
    await ctx.queryScratch(`UPDATE "LOYALTY_TRANSACTIONS" SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1`, [fixture.credit]);
    await ctx.runLoyaltyTick('expiry');
    await ctx.runLoyaltyTick('expiry');
    const rows = await ctx.queryScratch(
      `SELECT acct.balance, acct.lifetime_points_earned, credit.remaining_points, expiry.balance_delta, expiry.points,
              (SELECT count(*)::int FROM shared.outbox WHERE "eventType" = 'LoyaltyPointsExpired'
               AND "correlationId" = expiry.id::text) AS expiry_events
       FROM "LOYALTY_ACCOUNTS" acct
       JOIN "LOYALTY_TRANSACTIONS" credit ON credit.account_id = acct.id AND credit.id = $1
       JOIN "LOYALTY_TRANSACTIONS" expiry ON expiry.account_id = acct.id AND expiry.reference_id = credit.id::text
           AND expiry.transaction_type = 'expire'
       WHERE acct.id = $2`, [fixture.credit, fixture.account],
    );
    const row = rows[0];
    return verdict(rows.length === 1 && row.balance === 0 && row.lifetime_points_earned === 20 &&
      row.remaining_points === 0 && row.balance_delta === -13 && row.points === 13 && row.expiry_events === 1,
    `partial remainder=${partial.remaining_points}; expiry rows=${rows.length}; expiry events=${row?.expiry_events}; balance=${row?.balance}`);
  },
});

// ── WP-02B business rows and event envelopes ───────────────────────────────
async function publicationEvents(ctx, eventType, aggregateKey, aggregateId) {
  return ctx.queryScratch(
    `SELECT "correlationId", payload::jsonb AS envelope
     FROM shared.outbox WHERE "eventType" = $1 AND payload::jsonb->>'organizationId' = $2
       AND payload::jsonb->'payload'->>$3::text = $4`,
    [eventType, ctx.orgA, aggregateKey, aggregateId],
  );
}

check({
  id: 'crm-pub-01',
  group: 'crm',
  title: 'lead creation commits its organization-scoped event',
  requires: ['tokenA', 'orgA', 'branchA'],
  provides: ['publicationLead'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST', path: '/v1/leads', token: ctx.tokenA, org: ctx.orgA,
      body: { branch_id: ctx.branchA, first_name: 'Publication', last_name: 'Fixture' },
    });
    if (r.status !== 201 || !r.body?.id) return verdict(false, `lead creation -> ${r.status}`);
    const [lead] = await ctx.queryScratch('SELECT id, organization_id, branch_id, status FROM "CRM_LEADS" WHERE id = $1', [r.body.id]);
    const events = await publicationEvents(ctx, 'LeadCreated', 'leadId', r.body.id);
    const event = events[0]?.envelope;
    const ok = lead?.organization_id === ctx.orgA && lead.branch_id === ctx.branchA && lead.status === 'new' &&
      events.length === 1 && event.eventVersion === 'v1' && event.payload.organizationId === ctx.orgA &&
      event.payload.branchId === ctx.branchA && event.payload.status === 'new';
    return verdict(ok, `lead=${r.status}; business row and matching LeadCreated=${ok}; events=${events.length}`,
      ok ? { publicationLead: lead.id } : undefined);
  },
});

check({
  id: 'crm-pub-02',
  group: 'crm',
  title: 'qualification publishes once and a repeated qualified update keeps the event count',
  requires: ['tokenA', 'orgA', 'publicationLead'],
  run: async (ctx) => {
    const request = { method: 'PATCH', path: `/v1/leads/${ctx.publicationLead}`, token: ctx.tokenA, org: ctx.orgA };
    const first = await call(ctx, { ...request, body: { status: 'qualified' } });
    const repeat = await call(ctx, { ...request, body: { status: 'qualified', first_name: 'Qualified fixture' } });
    const [lead] = await ctx.queryScratch('SELECT status, first_name FROM "CRM_LEADS" WHERE organization_id = $1 AND id = $2',
      [ctx.orgA, ctx.publicationLead]);
    const events = await publicationEvents(ctx, 'LeadQualified', 'leadId', ctx.publicationLead);
    const event = events[0]?.envelope;
    const ok = first.status === 200 && repeat.status === 200 && lead?.status === 'qualified' &&
      lead.first_name === 'Qualified fixture' && events.length === 1 && event.eventVersion === 'v1' &&
      event.payload.organizationId === ctx.orgA && event.payload.stage === 'qualified';
    return verdict(ok, `qualification=${first.status}; ordinary repeat=${repeat.status}; qualified events=${events.length}`);
  },
});

check({
  id: 'crm-pub-03',
  group: 'crm',
  title: 'activity commits its actor and scoped contact event',
  requires: ['tokenA', 'orgA', 'publicationLead'],
  run: async (ctx) => {
    const r = await call(ctx, {
      method: 'POST', path: `/v1/leads/${ctx.publicationLead}/activities`, token: ctx.tokenA, org: ctx.orgA,
      body: { activity_type: 'call', notes: 'Publication fixture' },
    });
    if (r.status !== 201 || !r.body?.id) return verdict(false, `activity -> ${r.status}`);
    const [activity] = await ctx.queryScratch(
      'SELECT id, lead_id, created_by FROM "CRM_LEAD_ACTIVITIES" WHERE organization_id = $1 AND id = $2', [ctx.orgA, r.body.id]);
    const [actor] = await ctx.queryScratch('SELECT id FROM "IDENTITY_USERS" WHERE email = $1', [ctx.userAEmail]);
    const events = await publicationEvents(ctx, 'LeadContacted', 'activityId', r.body.id);
    const event = events[0]?.envelope;
    const ok = activity?.lead_id === ctx.publicationLead && activity.created_by === actor?.id &&
      events.length === 1 && event.eventVersion === 'v1' && event.payload.leadId === ctx.publicationLead &&
      event.payload.organizationId === ctx.orgA && event.payload.activityType === 'call';
    return verdict(ok, `activity=${r.status}; stored actor and matching event=${ok}; events=${events.length}`);
  },
});

check({
  id: 'crm-pub-04',
  group: 'crm',
  title: 'lead conversion commits member, conversion and both matching events',
  requires: ['tokenA', 'orgA', 'tokenB', 'orgB', 'publicationLead'],
  run: async (ctx) => {
    const path = `/v1/leads/${ctx.publicationLead}/convert`;
    const denied = await call(ctx, { method: 'POST', path, token: ctx.tokenB, org: ctx.orgB });
    const r = await call(ctx, { method: 'POST', path, token: ctx.tokenA, org: ctx.orgA });
    if (r.status !== 201 || !r.body?.member?.id) return verdict(false, `conversion -> ${r.status}`);
    const memberId = r.body.member.id;
    const rows = await ctx.queryScratch(
      `SELECT c.id, c.membership_id, m.global_uuid, m.branch_id, l.status FROM "CRM_CONVERSIONS" c
       JOIN "MEMBERS_MEMBERS" m ON m.id = c.member_id AND m.organization_id = c.organization_id
       JOIN "CRM_LEADS" l ON l.id = c.lead_id AND l.organization_id = c.organization_id AND l.member_id = m.id
       WHERE c.organization_id = $1 AND c.lead_id = $2 AND c.member_id = $3`,
      [ctx.orgA, ctx.publicationLead, memberId],
    );
    const converted = await publicationEvents(ctx, 'MemberConverted', 'lead_id', ctx.publicationLead);
    const created = await publicationEvents(ctx, 'MEMBER_CREATED', 'memberId', memberId);
    const row = rows[0];
    const ok = denied.status === 404 && rows.length === 1 && row.status === 'converted' && row.membership_id === null &&
      row.branch_id === ctx.branchA && converted.length === 1 && created.length === 1 &&
      converted[0].envelope.payload.member_id === memberId && converted[0].envelope.payload.organization_id === ctx.orgA &&
      converted[0].envelope.eventVersion === 'v1' && created[0].envelope.eventVersion === 'v1' &&
      converted[0].correlationId === row.id && created[0].correlationId === row.global_uuid;
    return verdict(ok, `foreign=${denied.status}; conversion=${r.status}; business rows=${rows.length}; events=${converted.length}+${created.length}`);
  },
});

check({
  id: 'inv-pub-01',
  group: 'inventory',
  title: 'inventory creation commits the branch item and matching event once',
  requires: ['tokenA', 'orgA', 'branchA', 'branchB'],
  run: async (ctx) => {
    const request = { method: 'POST', path: '/v1/inventory/items', token: ctx.tokenA, org: ctx.orgA };
    const sku = `WP02B-${ctx.runId}`;
    const body = { branch_id: ctx.branchA, name: 'Publication fixture', sku, selling_price: 1.25 };
    const foreign = await call(ctx, { ...request, body: { ...body, branch_id: ctx.branchB } });
    const r = await call(ctx, { ...request, body });
    if (r.status !== 201 || !r.body?.id) return verdict(false, `inventory item -> ${r.status}`);
    const duplicate = await call(ctx, { ...request, body });
    const items = await ctx.queryScratch(
      'SELECT id, branch_id, selling_price FROM "INVENTORY_ITEMS" WHERE organization_id = $1 AND sku = $2',
      [ctx.orgA, sku],
    );
    const events = await publicationEvents(ctx, 'InventoryItemCreated', 'inventoryItemId', r.body.id);
    const event = events[0]?.envelope;
    const ok = foreign.status === 403 && duplicate.status === 409 && items.length === 1 &&
      items[0].id === r.body.id && items[0].branch_id === ctx.branchA && items[0].selling_price === '1.25' &&
      events.length === 1 && event.eventVersion === 'v1' && event.payload.organizationId === ctx.orgA &&
      event.payload.branchId === ctx.branchA && event.payload.sku === sku;
    return verdict(ok, `foreign=${foreign.status}; item=${r.status}; duplicate=${duplicate.status}; events=${events.length}`);
  },
});

async function membershipLifecycleEffects(ctx, id) {
  const [membership] = await ctx.queryScratch(
    'SELECT status, paused_at, frozen_at, cancelled_at FROM "MEMBERSHIPS_MEMBERSHIPS" WHERE id = $1 AND organization_id = $2',
    [id, ctx.orgA],
  );
  const history = await ctx.queryScratch(
    `SELECT from_status, to_status, transition FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY"
     WHERE membership_id = $1 AND organization_id = $2
       AND transition IN ('pause', 'resume', 'freeze', 'unfreeze', 'cancel')
     ORDER BY occurred_at, id`,
    [id, ctx.orgA],
  );
  const events = await ctx.queryScratch(
    `SELECT "eventType", payload::jsonb AS envelope FROM shared.outbox
     WHERE "correlationId" = $1 AND payload::jsonb->>'organizationId' = $2
       AND "eventType" IN ('MembershipPaused', 'MembershipResumed', 'MembershipFreezeStarted',
                           'MembershipFreezeEnded', 'MembershipCancelled')
     ORDER BY "createdAt", id`,
    [id, ctx.orgA],
  );
  return { membership, history, events };
}

const membershipAction = (ctx, action, token = ctx.tokenA, org = ctx.orgA) =>
  call(ctx, { method: 'POST', path: `/v1/memberships/${ctx.membershipA}/${action}`, token, org, body: {} });

check({
  id: 'membership-life-01',
  group: 'membership',
  title: 'pause and resume commit one matching history and event per transition',
  requires: ['tokenA', 'orgA', 'membershipA'],
  provides: ['lifecycleResumed'],
  run: async (ctx) => {
    const pause = await membershipAction(ctx, 'pause');
    const denied = await membershipAction(ctx, 'unfreeze');
    const resume = await membershipAction(ctx, 'resume');
    const { membership, history, events } = await membershipLifecycleEffects(ctx, ctx.membershipA);
    const ok = pause.status === 200 && pause.body?.status === 'paused' &&
      denied.status === 400 && resume.status === 200 && resume.body?.status === 'active' &&
      membership?.status === 'active' && membership.paused_at === null &&
      history.map(row => `${row.from_status}:${row.transition}:${row.to_status}`).join() ===
        'active:pause:paused,paused:resume:active' &&
      events.map(row => row.eventType).join() === 'MembershipPaused,MembershipResumed' &&
      events.every(row => row.envelope.eventVersion === 'v1' && row.envelope.payload.membershipId === ctx.membershipA);
    return verdict(ok, `pause/wrong unfreeze/resume=${pause.status}/${denied.status}/${resume.status}; history=${history.length}; events=${events.length}`, ok ? { lifecycleResumed: true } : undefined);
  },
});

check({
  id: 'membership-life-02',
  group: 'membership',
  title: 'freeze and unfreeze commit their own transitions and reject resume from frozen',
  requires: ['tokenA', 'orgA', 'membershipA', 'lifecycleResumed'],
  provides: ['lifecycleUnfrozen'],
  run: async (ctx) => {
    const freeze = await membershipAction(ctx, 'freeze');
    const denied = await membershipAction(ctx, 'resume');
    const unfreeze = await membershipAction(ctx, 'unfreeze');
    const { membership, history, events } = await membershipLifecycleEffects(ctx, ctx.membershipA);
    const ok = freeze.status === 200 && freeze.body?.status === 'frozen' &&
      denied.status === 400 && unfreeze.status === 200 && unfreeze.body?.status === 'active' &&
      membership?.status === 'active' && membership.frozen_at === null &&
      history.slice(2).map(row => `${row.from_status}:${row.transition}:${row.to_status}`).join() ===
        'active:freeze:frozen,frozen:unfreeze:active' &&
      events.slice(2).map(row => row.eventType).join() === 'MembershipFreezeStarted,MembershipFreezeEnded' &&
      events.slice(2).every(row => row.envelope.eventVersion === 'v1' && row.envelope.payload.membershipId === ctx.membershipA);
    return verdict(ok, `freeze/wrong resume/unfreeze=${freeze.status}/${denied.status}/${unfreeze.status}; history=${history.length}; events=${events.length}`, ok ? { lifecycleUnfrozen: true } : undefined);
  },
});

check({
  id: 'membership-life-03',
  group: 'membership',
  title: 'resume and unfreeze require their distinct permissions',
  requires: ['tokenA', 'orgA', 'membershipA', 'lifecycleUnfrozen'],
  provides: ['lifecyclePermissionsVerified'],
  run: async (ctx) => {
    const outcomes = [];
    for (const [setup, operation, expected] of [['pause', 'resume', 'paused'], ['freeze', 'unfreeze', 'frozen']]) {
      const setupResponse = await membershipAction(ctx, setup);
      const before = await membershipLifecycleEffects(ctx, ctx.membershipA);
      const removed = await ctx.queryScratch(
        `DELETE FROM "IDENTITY_ROLE_PERMISSIONS" rp
           USING "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p
         WHERE rp.role_id = r.id AND rp.permission_id = p.id
           AND r.name = 'owner' AND p.resource = 'membership' AND p.action = $1
         RETURNING rp.id, rp.role_id, rp.permission_id`, [operation],
      );
      let denied, after;
      try {
        denied = await membershipAction(ctx, operation);
        after = await membershipLifecycleEffects(ctx, ctx.membershipA);
      } finally {
        for (const row of removed) {
          await ctx.queryScratch(
            'INSERT INTO "IDENTITY_ROLE_PERMISSIONS" (id, role_id, permission_id) VALUES ($1, $2, $3)',
            [row.id, row.role_id, row.permission_id],
          );
        }
      }
      const restored = await membershipAction(ctx, operation);
      outcomes.push({
        ok: setupResponse.status === 200 && before.membership?.status === expected && removed.length === 1 &&
          denied.status === 403 && hasFragment(denied, `Missing permission membership:${operation}`) &&
          JSON.stringify(before) === JSON.stringify(after) && restored.status === 200,
        detail: `${operation} without/restored=${denied.status}/${restored.status}`,
      });
    }
    const ok = outcomes.every(outcome => outcome.ok);
    return verdict(ok, outcomes.map(outcome => outcome.detail).join('; '), ok ? { lifecyclePermissionsVerified: true } : undefined);
  },
});

check({
  id: 'membership-life-04',
  group: 'membership',
  title: 'foreign and invalidated callers leave lifecycle state intact and cancellation remains terminal',
  requires: ['tokenA', 'orgA', 'tokenB', 'orgB', 'membershipA', 'f47Identity', 'lifecyclePermissionsVerified'],
  run: async (ctx) => {
    const before = await membershipLifecycleEffects(ctx, ctx.membershipA);
    const foreign = await membershipAction(ctx, 'cancel', ctx.tokenB, ctx.orgB);
    const invalidated = await membershipAction(ctx, 'cancel', ctx.f47Identity.accessToken);
    const afterDenied = await membershipLifecycleEffects(ctx, ctx.membershipA);
    const cancel = await membershipAction(ctx, 'cancel');
    const repeat = await membershipAction(ctx, 'cancel');
    const pause = await membershipAction(ctx, 'pause');
    const after = await membershipLifecycleEffects(ctx, ctx.membershipA);
    const history = after.history.slice(before.history.length);
    const events = after.events.slice(before.events.length);
    const ok = foreign.status === 404 && invalidated.status === 401 &&
      JSON.stringify(before) === JSON.stringify(afterDenied) &&
      cancel.status === 200 && repeat.status === 400 && pause.status === 400 &&
      after.membership?.status === 'cancelled' && history.length === 1 &&
      history[0].transition === 'cancel' && history[0].from_status === 'active' && history[0].to_status === 'cancelled' &&
      events.length === 1 && events[0].eventType === 'MembershipCancelled' &&
      events[0].envelope.eventVersion === 'v1' && events[0].envelope.payload.membershipId === ctx.membershipA &&
      events[0].envelope.payload.cancellationDate === after.membership.cancelled_at?.toISOString();
    return verdict(ok, `foreign/invalidated/cancel/repeat/pause=${foreign.status}/${invalidated.status}/${cancel.status}/${repeat.status}/${pause.status}; history=${history.length}; events=${events.length}`);
  },
});

function createEnrollmentMember(ctx, label, org = ctx.orgA, token = ctx.tokenA, branch = ctx.branchA) {
  return call(ctx, {
    method: 'POST', path: '/v1/members', org, token,
    body: { branch_id: branch, first_name: 'Enrollment', last_name: label },
  });
}

function enroll(ctx, memberId, fields = {}) {
  return call(ctx, {
    method: 'POST', path: '/v1/memberships', org: ctx.orgA, token: ctx.tokenA,
    body: { member_id: memberId, plan_id: ctx.planA, branch_id: ctx.branchA, ...fields },
  });
}

function actionOnEnrollment(ctx, id, action) {
  return call(ctx, { method: 'POST', path: `/v1/memberships/${id}/${action}`, org: ctx.orgA, token: ctx.tokenA, body: {} });
}

async function saleEffects(ctx, memberId) {
  const [snapshot] = await ctx.queryScratch(
    `SELECT
       (SELECT count(*)::int FROM "MEMBERSHIPS_MEMBERSHIPS" WHERE organization_id = $1 AND member_id = $2) AS memberships,
       (SELECT count(*)::int FROM "MEMBERSHIPS_MEMBERSHIP_HISTORY" WHERE organization_id = $1 AND member_id = $2 AND transition = 'create') AS history,
       (SELECT count(*)::int FROM "FINANCE_INVOICES" WHERE organization_id = $1 AND member_id = $2) AS invoices,
       (SELECT count(*)::int FROM "FINANCE_INVOICE_ITEMS" i JOIN "FINANCE_INVOICES" f ON f.id = i.invoice_id
          WHERE f.organization_id = $1 AND f.member_id = $2) AS items,
       (SELECT last_invoice_number FROM "FINANCE_INVOICE_NUMBER_COUNTERS" WHERE organization_id = $1) AS counter,
       (SELECT count(*)::int FROM shared.outbox
          WHERE "eventType" IN ('MembershipStarted', 'InvoiceCreated') AND payload::jsonb->>'organizationId' = $1::text
            AND payload::jsonb#>>'{payload,memberId}' = $2::text) AS events`,
    [ctx.orgA, memberId],
  );
  return snapshot;
}

check({
  id: 'membership-enroll-01',
  group: 'membership',
  title: 'first paid sale commits one set of effects and duplicate sale preserves it',
  requires: ['tokenA', 'orgA', 'planA', 'branchA'],
  provides: ['slotMember'],
  run: async (ctx) => {
    const member = await createEnrollmentMember(ctx, 'Paid');
    if (member.status !== 201 || !member.body?.id) return verdict(false, `fixture member=${member.status}`);
    const id = member.body.id;
    const before = await saleEffects(ctx, id);
    const first = await enroll(ctx, id);
    const committed = await saleEffects(ctx, id);
    const duplicate = await enroll(ctx, id);
    const after = await saleEffects(ctx, id);
    const ok = first.status === 201 && first.body?.status === 'active' &&
      duplicate.status === 409 && hasFragment(duplicate, 'Member already has an active membership') &&
      committed.memberships === 1 && committed.history === 1 && committed.invoices === 1 &&
      committed.items === 1 && committed.counter === (before.counter ?? 0) + 1 && committed.events === 2 &&
      JSON.stringify(committed) === JSON.stringify(after);
    return verdict(ok, `first/duplicate=${first.status}/${duplicate.status}; committed=${JSON.stringify(committed)}`, ok ? { slotMember: id } : undefined);
  },
});

check({
  id: 'membership-enroll-02',
  group: 'membership',
  title: 'branches and plans share one active slot and foreign members are refused',
  requires: ['tokenA', 'tokenB', 'orgA', 'orgB', 'branchA', 'branchA2', 'branchB', 'planA', 'slotMember'],
  run: async (ctx) => {
    const plan = await call(ctx, {
      method: 'POST', path: '/v1/membership-plans', token: ctx.tokenA, org: ctx.orgA,
      body: { name: 'Alternate slot plan', price: '0.00', currency: 'USD', billing_period: 'monthly', duration_days: 30 },
    });
    const member = await createEnrollmentMember(ctx, 'ForeignSlot', ctx.orgB, ctx.tokenB, ctx.branchB);
    if (plan.status !== 201 || !plan.body?.id || member.status !== 201 || !member.body?.id) {
      return verdict(false, `plan/member fixtures=${plan.status}/${member.status}`);
    }
    const before = await saleEffects(ctx, ctx.slotMember);
    const otherPlan = await enroll(ctx, ctx.slotMember, { plan_id: plan.body.id });
    const otherBranch = await enroll(ctx, ctx.slotMember, { branch_id: ctx.branchA2 });
    const foreignBranch = await enroll(ctx, ctx.slotMember, { branch_id: ctx.branchB });
    const foreignMember = await enroll(ctx, member.body.id);
    const after = await saleEffects(ctx, ctx.slotMember);
    const foreignEffects = await saleEffects(ctx, member.body.id);
    const ok = otherPlan.status === 409 && otherBranch.status === 409 &&
      foreignBranch.status === 400 && foreignMember.status === 400 &&
      JSON.stringify(before) === JSON.stringify(after) && foreignEffects.memberships === 0 && foreignEffects.events === 0;
    return verdict(ok, `plan/branch/foreign branch/foreign member=${otherPlan.status}/${otherBranch.status}/${foreignBranch.status}/${foreignMember.status}`);
  },
});

check({
  id: 'membership-enroll-03',
  group: 'membership',
  title: 'occupied slots block resume and unfreeze with their state, dates and effects preserved',
  requires: ['tokenA', 'orgA', 'branchA', 'planA'],
  run: async (ctx) => {
    const member = await createEnrollmentMember(ctx, 'PausedFrozen');
    if (member.status !== 201 || !member.body?.id) return verdict(false, `fixture member=${member.status}`);
    const first = await enroll(ctx, member.body.id);
    if (first.status !== 201) return verdict(false, `first fixture sale=${first.status}`);
    const paused = await actionOnEnrollment(ctx, first.body.id, 'pause');
    const second = await enroll(ctx, member.body.id);
    if (second.status !== 201) return verdict(false, `second fixture sale=${second.status}`);
    const frozen = await actionOnEnrollment(ctx, second.body.id, 'freeze');
    const occupying = await enroll(ctx, member.body.id);
    if (occupying.status !== 201) return verdict(false, `occupying sale=${occupying.status}`);
    const snapshot = async () => [
      await ctx.queryScratch('SELECT * FROM "MEMBERSHIPS_MEMBERSHIPS" WHERE id IN ($1, $2) ORDER BY id', [first.body.id, second.body.id]),
      await membershipLifecycleEffects(ctx, first.body.id),
      await membershipLifecycleEffects(ctx, second.body.id),
      await saleEffects(ctx, member.body.id),
    ];
    const before = await snapshot();
    const resume = await actionOnEnrollment(ctx, first.body.id, 'resume');
    const unfreeze = await actionOnEnrollment(ctx, second.body.id, 'unfreeze');
    const after = await snapshot();
    return verdict(paused.status === 200 && frozen.status === 200 && resume.status === 409 && unfreeze.status === 409 &&
      JSON.stringify(before) === JSON.stringify(after), `pause/freeze/resume/unfreeze=${paused.status}/${frozen.status}/${resume.status}/${unfreeze.status}`);
  },
});

check({
  id: 'membership-enroll-04',
  group: 'membership',
  title: 'terminal release permits a future sale which reserves the active slot immediately',
  requires: ['tokenA', 'orgA', 'branchA', 'planA'],
  run: async (ctx) => {
    const member = await createEnrollmentMember(ctx, 'TerminalReuse');
    if (member.status !== 201 || !member.body?.id) return verdict(false, `fixture member=${member.status}`);
    const first = await enroll(ctx, member.body.id);
    if (first.status !== 201) return verdict(false, `fixture sale=${first.status}`);
    const cancelled = await actionOnEnrollment(ctx, first.body.id, 'cancel');
    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const newSale = await enroll(ctx, member.body.id, { start_date: future });
    const denied = await enroll(ctx, member.body.id);
    const rows = await ctx.queryScratch(
      'SELECT status, start_date FROM "MEMBERSHIPS_MEMBERSHIPS" WHERE organization_id = $1 AND member_id = $2 ORDER BY status',
      [ctx.orgA, member.body.id],
    );
    return verdict(cancelled.status === 200 && newSale.status === 201 && newSale.body?.status === 'active' &&
      newSale.body?.start_date === future && denied.status === 409 && rows.length === 2 &&
      rows[0].status === 'active' && rows[1].status === 'cancelled',
    `cancel/future/duplicate=${cancelled.status}/${newSale.status}/${denied.status}; rows=${rows.length}`);
  },
});

function conversionRequest(ctx, leadId, method = 'POST') {
  return {
    method, token: ctx.tokenA, org: ctx.orgA,
    path: '/v1/leads/' + leadId + (method === 'POST' ? '/convert' : ''),
  };
}

async function createConversionLead(ctx, label) {
  return call(ctx, {
    method: 'POST', path: '/v1/leads', token: ctx.tokenA, org: ctx.orgA,
    body: { branch_id: ctx.branchA, first_name: label, last_name: 'Conversion gate' },
  });
}

async function conversionEffects(ctx, leadId) {
  const [effects] = await ctx.queryScratch(
    'SELECT (SELECT row_to_json(l) FROM "CRM_LEADS" l WHERE l.organization_id = $1 AND l.id = $2) AS lead, ' +
    '(SELECT count(*)::int FROM "CRM_CONVERSIONS" WHERE organization_id = $1 AND lead_id = $2) AS links, ' +
    '(SELECT count(*)::int FROM "MEMBERS_MEMBERS" WHERE organization_id = $1) AS members, ' +
    '(SELECT last_local_id FROM "MEMBERS_LOCAL_ID_COUNTERS" WHERE organization_id = $1) AS counter',
    [ctx.orgA, leadId],
  );
  const converted = await publicationEvents(ctx, 'MemberConverted', 'lead_id', leadId);
  const created = effects.lead?.member_id
    ? await publicationEvents(ctx, 'MEMBER_CREATED', 'memberId', effects.lead.member_id) : [];
  return { ...effects, converted: converted.length, created: created.length };
}

function oneConversion(before, after) {
  return after.lead?.status === 'converted' && Boolean(after.lead.member_id) &&
    after.links === 1 && after.members === before.members + 1 &&
    after.counter === (before.counter ?? 0) + 1 && after.converted === 1 && after.created === 1;
}

function alreadyConverted(response) {
  return response.status === 409 && hasFragment(response, 'Lead has already been converted') &&
    !response.body?.member && !response.body?.conversion;
}

check({
  id: 'crm-conversion-01',
  group: 'crm',
  title: 'repeat conflicts and lost-response reconciliation uses existing authorized reads',
  requires: ['tokenA', 'orgA', 'branchA'],
  provides: ['reconciledConversionLead', 'reconciledConversionMember'],
  run: async (ctx) => {
    const fixture = await createConversionLead(ctx, 'Repeat');
    if (fixture.status !== 201 || !fixture.body?.id) return verdict(false, 'fixture lead=' + fixture.status);
    const id = fixture.body.id;
    const before = await conversionEffects(ctx, id);
    const request = conversionRequest(ctx, id);
    // Retain the status only. Reconcile the committed identifiers through the existing reads.
    const firstStatus = (await call(ctx, request)).status;
    const committed = await conversionEffects(ctx, id);
    const repeat = await call(ctx, request);
    const lead = await call(ctx, conversionRequest(ctx, id, 'GET'));
    const memberId = lead.body?.member_id;
    const member = memberId && await call(ctx, {
      ...conversionRequest(ctx, id, 'GET'), path: '/v1/members/' + memberId,
    });
    const after = await conversionEffects(ctx, id);
    const ok = firstStatus === 201 && alreadyConverted(repeat) && lead.status === 200 &&
      lead.body.status === 'converted' && memberId === committed.lead?.member_id &&
      member?.status === 200 && member.body?.id === memberId && oneConversion(before, committed) &&
      JSON.stringify(after) === JSON.stringify(committed);
    return verdict(ok, ['first', firstStatus, 'repeat', repeat.status, 'readback', lead.status, member?.status,
      'unchanged effects', JSON.stringify(after) === JSON.stringify(committed)].join(' '),
    ok ? { reconciledConversionLead: id, reconciledConversionMember: memberId } : undefined);
  },
});

check({
  id: 'crm-conversion-02',
  group: 'crm',
  title: 'concurrent conversions yield one 201 and one domain conflict with one set of effects',
  requires: ['tokenA', 'orgA', 'branchA'],
  run: async (ctx) => {
    const fixture = await createConversionLead(ctx, 'Concurrent');
    if (fixture.status !== 201 || !fixture.body?.id) return verdict(false, 'fixture lead=' + fixture.status);
    const id = fixture.body.id;
    const before = await conversionEffects(ctx, id);
    const request = conversionRequest(ctx, id);
    const responses = await Promise.all([call(ctx, request), call(ctx, request)]);
    const success = responses.find((response) => response.status === 201);
    const after = await conversionEffects(ctx, id);
    const ok = Boolean(success) && responses.some(alreadyConverted) && oneConversion(before, after) &&
      success.body?.member?.id === after.lead?.member_id && success.body?.conversion?.membership_id === null;
    return verdict(ok, 'responses=' + responses.map((response) => response.status).join('/') +
      '; links=' + after.links + '; events=' + (after.converted + after.created));
  },
});

async function withoutCrmGrant(ctx, action, operation) {
  const rows = await ctx.queryScratch(
    'DELETE FROM "IDENTITY_ROLE_PERMISSIONS" rp USING "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p ' +
    'WHERE rp.role_id = r.id AND rp.permission_id = p.id AND r.name = $1 AND p.resource = $2 AND p.action = $3 ' +
    'RETURNING rp.id, rp.role_id, rp.permission_id', ['owner', 'crm', action],
  );
  try {
    return { count: rows.length, result: await operation() };
  } finally {
    for (const row of rows) {
      await ctx.queryScratch(
        'INSERT INTO "IDENTITY_ROLE_PERMISSIONS" (id, role_id, permission_id) VALUES ($1, $2, $3)',
        [row.id, row.role_id, row.permission_id],
      );
    }
  }
}

check({
  id: 'crm-conversion-03',
  group: 'crm',
  title: 'converted leads retain independent authorization for repeat and readback',
  requires: ['tokenA', 'orgA', 'tokenB', 'orgB', 'f47Identity', 'reconciledConversionLead', 'reconciledConversionMember'],
  run: async (ctx) => {
    const id = ctx.reconciledConversionLead;
    const request = conversionRequest(ctx, id);
    const read = conversionRequest(ctx, id, 'GET');
    const memberRead = { ...read, path: '/v1/members/' + ctx.reconciledConversionMember };
    const before = await conversionEffects(ctx, id);
    const foreign = { token: ctx.tokenB, org: ctx.orgB };
    const invalidated = { token: ctx.f47Identity.accessToken };
    const foreignResponses = await Promise.all([request, read, memberRead].map((r) => call(ctx, { ...r, ...foreign })));
    const invalidResponses = await Promise.all([request, read, memberRead].map((r) => call(ctx, { ...r, ...invalidated })));
    const convert = await withoutCrmGrant(ctx, 'convert', () => call(ctx, request));
    const lookup = await withoutCrmGrant(ctx, 'read', () => Promise.all([call(ctx, request), call(ctx, read)]));
    const after = await conversionEffects(ctx, id);
    const denied = [...foreignResponses, ...invalidResponses, convert.result, lookup.result[1]];
    const ok = foreignResponses.every((r) => r.status === 404) && invalidResponses.every((r) => r.status === 401) &&
      convert.count === 1 && convert.result.status === 403 && lookup.count === 1 && lookup.result[1].status === 403 &&
      alreadyConverted(lookup.result[0]) && denied.every((r) => !JSON.stringify(r.body).includes(ctx.reconciledConversionMember)) &&
      JSON.stringify(after) === JSON.stringify(before);
    return verdict(ok, 'foreign=' + foreignResponses.map((r) => r.status).join('/') +
      '; invalidated=' + invalidResponses.map((r) => r.status).join('/') +
      '; missing convert/read=' + convert.result.status + '/' + lookup.result[1].status);
  },
});

check({
  id: 'crm-conversion-04',
  group: 'crm',
  title: 'ordinary PATCH enforces converted-state ownership while preserving legitimate edits',
  requires: ['tokenA', 'orgA', 'branchA'],
  run: async (ctx) => {
    const fixture = await createConversionLead(ctx, 'Status boundary');
    if (fixture.status !== 201 || !fixture.body?.id) return verdict(false, 'fixture lead=' + fixture.status);
    const id = fixture.body.id;
    const patch = conversionRequest(ctx, id, 'PATCH');
    const before = await conversionEffects(ctx, id);
    const forged = await call(ctx, { ...patch, body: { status: 'converted', first_name: 'Rejected' } });
    const unforged = await conversionEffects(ctx, id);
    const first = await call(ctx, conversionRequest(ctx, id));
    const committed = await conversionEffects(ctx, id);
    const demoted = await call(ctx, { ...patch, body: { status: 'new', first_name: 'Rejected' } });
    const afterDenial = await conversionEffects(ctx, id);
    const edited = await call(ctx, { ...patch, body: { status: 'converted', first_name: 'Edited CRM contact' } });
    const afterEdit = await conversionEffects(ctx, id);
    const member = await call(ctx, {
      ...conversionRequest(ctx, id, 'GET'), path: '/v1/members/' + committed.lead?.member_id,
    });
    const ok = forged.status === 409 && demoted.status === 409 && first.status === 201 &&
      JSON.stringify(before) === JSON.stringify(unforged) && JSON.stringify(committed) === JSON.stringify(afterDenial) &&
      oneConversion(before, afterEdit) && edited.status === 200 && afterEdit.lead?.first_name === 'Edited CRM contact' &&
      member.status === 200 && member.body?.first_name === before.lead?.first_name;
    return verdict(ok, 'forged/convert/demoted/legitimate edit=' +
      [forged.status, first.status, demoted.status, edited.status].join('/'));
  },
});

// WP-04B manual settlement checks use the existing invoice and payment routes.
function manualPaymentRequest(ctx, invoiceId, amount) {
  return {
    method: 'POST', path: '/v1/invoices/' + invoiceId + '/payments', token: ctx.tokenA, org: ctx.orgA,
    body: { amount, payment_method: 'cash', idempotency_key: 'wp04b:' + crypto.randomUUID() },
  };
}

function manualPaymentInvoice(ctx, issue = true) {
  return call(ctx, {
    method: 'POST', path: '/v1/invoices', token: ctx.tokenA, org: ctx.orgA,
    body: {
      member_id: ctx.memberA, branch_id: ctx.branchA, issue,
      line_items: [{ description: 'Manual settlement fixture', quantity: 1, unit_price: 100 }],
    },
  });
}

async function manualPaymentEffects(ctx, invoiceId) {
  const [row] = await ctx.queryScratch(
    'SELECT (SELECT to_jsonb(i) FROM "FINANCE_INVOICES" i WHERE organization_id = $1 AND id = $2) AS invoice, ' +
    '(SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.id), \'[]\') FROM "FINANCE_PAYMENTS" p ' +
    'WHERE organization_id = $1 AND invoice_id = $2) AS payments, ' +
    '(SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.id), \'[]\') FROM "FINANCE_CREDIT_NOTES" c ' +
    'WHERE organization_id = $1 AND invoice_id = $2) AS credits, ' +
    '(SELECT COALESCE(jsonb_agg(payload::jsonb ORDER BY id), \'[]\') FROM shared.outbox WHERE "eventType" = $3 ' +
    'AND "correlationId" = $2::text AND payload::jsonb->>\'organizationId\' = $1::text) AS events',
    [ctx.orgA, invoiceId, 'PaymentSucceeded'],
  );
  return row;
}

check({
  id: 'fin-manual-01',
  group: 'finance',
  title: 'successive fresh partial payments retain partial status and settle the exact balance',
  requires: ['tokenA', 'orgA', 'branchA', 'memberA'],
  run: async (ctx) => {
    const fixture = await manualPaymentInvoice(ctx);
    const id = fixture.body?.invoice?.id;
    if (fixture.status !== 201 || !id) return verdict(false, 'fixture invoice=' + fixture.status);
    const stages = [
      { amount: 20, paid: '20.00', balance: '80.00', status: 'partially_paid' },
      { amount: 25, paid: '45.00', balance: '55.00', status: 'partially_paid' },
      { amount: 15, paid: '60.00', balance: '40.00', status: 'partially_paid' },
      { amount: 40, paid: '100.00', balance: '0.00', status: 'paid' },
    ];
    const recorded = [];
    for (const stage of stages) {
      const response = await call(ctx, manualPaymentRequest(ctx, id, stage.amount));
      if (response.status !== 201 || !response.body?.id) return verdict(false, 'payment=' + response.status);
      recorded.push(response.body.id);
      const detail = await call(ctx, { method: 'GET', path: '/v1/invoices/' + id, token: ctx.tokenA, org: ctx.orgA });
      const effects = await manualPaymentEffects(ctx, id);
      const stateMatches = detail.status === 200 && detail.body?.invoice?.status === stage.status &&
        detail.body.amount_paid === stage.paid && detail.body.outstanding_amount === stage.balance &&
        effects.invoice?.status === stage.status && Boolean(effects.invoice.paid_at) === (stage.status === 'paid');
      const paymentsMatch = effects.payments.length === recorded.length && effects.events.length === recorded.length &&
        effects.payments.every((p) => p.status === 'succeeded' && p.member_id === ctx.memberA && p.branch_id === ctx.branchA &&
          recorded.includes(p.id) && effects.events.filter((e) => e.eventVersion === 'v1' &&
            e.payload?.paymentId === p.id && e.payload?.invoiceId === id && Number(e.payload?.amount) === Number(p.amount)).length === 1);
      if (!stateMatches || !paymentsMatch) {
        return verdict(false, 'stage ' + recorded.length + ': state=' + stateMatches + '; payments/events=' + paymentsMatch);
      }
    }
    return verdict(true, '201 x4; partially_paid x3 then paid; remaining 80.00/55.00/40.00/0.00; 4 payments and 4 events');
  },
});

check({
  id: 'fin-manual-02',
  group: 'finance',
  title: 'excess, invalid amounts and ineligible manual payments retain financial and outbox state',
  requires: ['tokenA', 'orgA', 'branchA', 'memberA', 'tokenB', 'orgB', 'f47Identity'],
  run: async (ctx) => {
    const fixture = await manualPaymentInvoice(ctx);
    const draft = await manualPaymentInvoice(ctx, false);
    const id = fixture.body?.invoice?.id;
    const draftId = draft.body?.invoice?.id;
    if (fixture.status !== 201 || draft.status !== 201 || !id || !draftId) return verdict(false, 'invoice fixtures failed');
    const first = await call(ctx, manualPaymentRequest(ctx, id, 20));
    if (first.status !== 201) return verdict(false, 'initial partial=' + first.status);
    const before = await manualPaymentEffects(ctx, id);
    const draftBefore = await manualPaymentEffects(ctx, draftId);
    const rejected = [];
    for (const amount of [81, 0, -1, 1.001]) {
      rejected.push(await call(ctx, manualPaymentRequest(ctx, id, amount)));
    }
    rejected.push(await call(ctx, manualPaymentRequest(ctx, draftId, 1)));
    const foreign = await call(ctx, { ...manualPaymentRequest(ctx, id, 1), token: ctx.tokenB, org: ctx.orgB });
    const invalidated = await call(ctx, { ...manualPaymentRequest(ctx, id, 1), token: ctx.f47Identity.accessToken });
    const grants = await ctx.queryScratch(
      'DELETE FROM "IDENTITY_ROLE_PERMISSIONS" rp USING "IDENTITY_ROLES" r, "IDENTITY_PERMISSIONS" p ' +
      'WHERE rp.role_id = r.id AND rp.permission_id = p.id AND r.name = $1 AND p.resource = $2 AND p.action = $3 ' +
      'RETURNING rp.id, rp.role_id, rp.permission_id', ['owner', 'finance', 'record-payment'],
    );
    let forbidden;
    try {
      forbidden = await call(ctx, manualPaymentRequest(ctx, id, 1));
    } finally {
      for (const row of grants) {
        await ctx.queryScratch('INSERT INTO "IDENTITY_ROLE_PERMISSIONS" (id, role_id, permission_id) VALUES ($1, $2, $3)',
          [row.id, row.role_id, row.permission_id]);
      }
    }
    const denied = [...rejected, foreign, invalidated, forbidden];
    const unchanged = JSON.stringify(before) === JSON.stringify(await manualPaymentEffects(ctx, id)) &&
      JSON.stringify(draftBefore) === JSON.stringify(await manualPaymentEffects(ctx, draftId));
    const ok = rejected.every((r) => r.status === 400) && foreign.status === 404 && invalidated.status === 401 &&
      grants.length === 1 && forbidden.status === 403 && unchanged &&
      denied.every((r) => !JSON.stringify(r.body ?? {}).includes(first.body.id));
    return verdict(ok, 'denials=' + denied.map((r) => r.status).join('/') + '; unchanged=' + unchanged);
  },
});

async function numberedInvoiceFixture(ctx, label) {
  const organization = await call(ctx, {
    method: 'POST', path: '/v1/organizations', token: ctx.tokenA,
    body: { name: `Numbering fixture ${label} ${ctx.runId}`, timezone: 'UTC', locale: 'en-US', currency: 'USD' },
  });
  const org = organization.body?.id;
  if (organization.status !== 201 || !org) throw new Error(`numbering fixture org=${organization.status}`);
  const grant = await ctx.grantOwnerMembership(ctx.userBEmail, org);
  if (!grant.ok) throw new Error('numbering fixture authorization failed');
  const token = ctx.tokenB;
  const branch = await call(ctx, {
    method: 'POST', path: '/v1/branches', token, org,
    body: { organization_id: org, name: 'Numbering fixture', address: '1 Gate Street', phone: '+1-555-0100' },
  });
  if (branch.status !== 201 || !branch.body?.id) throw new Error(`numbering fixture branch=${branch.status}`);
  const member = await call(ctx, {
    method: 'POST', path: '/v1/members', token, org,
    body: { first_name: 'Numbering', last_name: 'Fixture', branch_id: branch.body.id },
  });
  if (member.status !== 201 || !member.body?.id) throw new Error(`numbering fixture member=${member.status}`);
  return { org, token, member: member.body.id };
}

function createNumberedInvoice(ctx, { org, token, member }, extra = {}) {
  return call(ctx, {
    method: 'POST', path: '/v1/invoices', token, org,
    body: { member_id: member, line_items: [{ description: 'Numbered fixture', quantity: 1, unit_price: 10 }], ...extra },
  });
}

async function numberedInvoiceEffects(ctx, org) {
  const [state] = await ctx.queryScratch(
    "SELECT (SELECT last_invoice_number FROM \"FINANCE_INVOICE_NUMBER_COUNTERS\" WHERE organization_id = $1) AS counter, " +
    "(SELECT COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.invoice_number), '[]') FROM \"FINANCE_INVOICES\" i WHERE organization_id = $1) AS invoices, " +
    "(SELECT COALESCE(jsonb_agg(payload::jsonb ORDER BY id), '[]') FROM shared.outbox " +
    "WHERE \"eventType\" = 'InvoiceCreated' AND payload::jsonb->>'organizationId' = $1::text) AS events",
    [org],
  );
  return state;
}

function numberedInvoiceEventsMatch(state, org) {
  return state.invoices.length === state.events.length && state.invoices.every((invoice) =>
    state.events.filter((event) => event.eventVersion === 'v1' && event.organizationId === org &&
      event.correlationId === invoice.id && event.payload?.invoiceId === invoice.id &&
      event.payload.invoiceNumber === invoice.invoice_number && event.payload.memberId === invoice.member_id).length === 1);
}

check({
  id: 'fin-number-01',
  group: 'finance',
  title: 'fresh organizations allocate invoice numbers independently and publish one event per invoice',
  requires: ['tokenA', 'tokenB', 'bootstrapped'],
  run: async (ctx) => {
    const first = await numberedInvoiceFixture(ctx, 'first');
    const other = await numberedInvoiceFixture(ctx, 'other');
    const a = await createNumberedInvoice(ctx, first);
    const b = await createNumberedInvoice(ctx, first);
    const c = await createNumberedInvoice(ctx, other);
    const firstState = await numberedInvoiceEffects(ctx, first.org);
    const otherState = await numberedInvoiceEffects(ctx, other.org);
    const aNumbers = firstState.invoices.map(invoice => invoice.invoice_number);
    const bNumbers = otherState.invoices.map(invoice => invoice.invoice_number);
    const ok = [a, b, c].every(response => response.status === 201) &&
      a.body.invoice.invoice_number === 'INV-000001' && b.body.invoice.invoice_number === 'INV-000002' &&
      c.body.invoice.invoice_number === 'INV-000001' && aNumbers.join(',') === 'INV-000001,INV-000002' &&
      bNumbers.join(',') === 'INV-000001' && firstState.counter === 2 && otherState.counter === 1 &&
      numberedInvoiceEventsMatch(firstState, first.org) && numberedInvoiceEventsMatch(otherState, other.org);
    return verdict(ok, `create=${a.status}/${b.status}/${c.status}; numbers=${aNumbers.join(',')}/${bNumbers.join(',')}; events=${firstState.events.length}/${otherState.events.length}`);
  },
});

check({
  id: 'fin-number-02',
  group: 'finance',
  title: 'linked draft retains its number on void and denied links leave numbering and outbox unchanged',
  requires: ['tokenA', 'tokenB', 'orgA', 'orgB', 'membershipA', 'slotMember'],
  run: async (ctx) => {
    const [membership] = await ctx.queryScratch(
      'SELECT member_id FROM "MEMBERSHIPS_MEMBERSHIPS" WHERE id = $1 AND organization_id = $2',
      [ctx.membershipA, ctx.orgA],
    );
    if (!membership) return verdict(false, 'linked membership fixture missing');
    const scope = { org: ctx.orgA, token: ctx.tokenA, member: membership.member_id };
    const draft = await createNumberedInvoice(ctx, scope, { issue: false, membership_id: ctx.membershipA });
    const invoice = draft.body?.invoice;
    if (draft.status !== 201 || !invoice?.id) return verdict(false, 'linked draft=' + draft.status);
    const voided = await call(ctx, { method: 'POST', path: `/v1/invoices/${invoice.id}/void`, token: ctx.tokenA, org: ctx.orgA });
    const aBefore = await numberedInvoiceEffects(ctx, ctx.orgA);
    const bBefore = await numberedInvoiceEffects(ctx, ctx.orgB);
    const mismatched = await createNumberedInvoice(ctx, { ...scope, member: ctx.slotMember }, { membership_id: ctx.membershipA });
    const foreign = await numberedInvoiceFixture(ctx, 'foreign');
    const foreignBefore = await numberedInvoiceEffects(ctx, foreign.org);
    const denied = await createNumberedInvoice(ctx, foreign, { membership_id: ctx.membershipA });
    const unchanged = JSON.stringify(aBefore) === JSON.stringify(await numberedInvoiceEffects(ctx, ctx.orgA)) &&
      JSON.stringify(bBefore) === JSON.stringify(await numberedInvoiceEffects(ctx, ctx.orgB)) &&
      JSON.stringify(foreignBefore) === JSON.stringify(await numberedInvoiceEffects(ctx, foreign.org));
    const durable = aBefore.invoices.find(row => row.id === invoice.id);
    const event = aBefore.events.filter(row => row.payload?.invoiceId === invoice.id);
    return verdict(invoice.status === 'draft' && /^INV-\d{6,}$/.test(invoice.invoice_number) &&
      voided.status >= 200 && voided.status < 300 && durable?.status === 'void' &&
      durable.invoice_number === invoice.invoice_number && durable.membership_id === ctx.membershipA &&
      event.length === 1 && event[0].payload.invoiceNumber === invoice.invoice_number &&
      mismatched.status === 400 && denied.status === 400 && unchanged,
    `draft/void=${draft.status}/${voided.status}; number=${invoice.invoice_number}; denied=${mismatched.status}/${denied.status}; unchanged=${unchanged}`);
  },
});

check({
  id: 'fin-precision-01',
  group: 'finance',
  title: 'exact line arithmetic: two identical exact products persist the same rounded cent',
  requires: ['tokenA', 'orgA', 'memberA', 'branchA'],
  run: async (ctx) => {
    // 1.15 x 3.50 and 2.50 x 1.61 are the SAME exact decimal product (4.025).
    // Before WP-04C2-P1 they persisted as 4.02 and 4.03.
    const created = await call(ctx, {
      method: 'POST',
      path: '/v1/invoices',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        member_id: ctx.memberA,
        branch_id: ctx.branchA,
        line_items: [
          { description: 'Precision A', quantity: 1.15, unit_price: 3.5 },
          { description: 'Precision B', quantity: 2.5, unit_price: 1.61 },
        ],
      },
    });
    const id = created.body && created.body.invoice && created.body.invoice.id;
    if (created.status !== 201 || !id) return verdict(false, `POST /v1/invoices -> ${created.status} (${fragment(created)})`);
    const detail = await call(ctx, { method: 'GET', path: `/v1/invoices/${id}`, token: ctx.tokenA, org: ctx.orgA });
    const items = (detail.body && detail.body.items) || [];
    const byDescription = Object.fromEntries(items.map((item) => [item.description, item.line_total]));
    const invoice = (detail.body && detail.body.invoice) || {};
    const lines = [byDescription['Precision A'], byDescription['Precision B']];
    const ok = detail.status === 200 && lines[0] === '4.03' && lines[1] === '4.03' &&
      invoice.subtotal === '8.06' && invoice.tax_amount === '0.00' && invoice.total_amount === '8.06';
    return verdict(ok, `detail=${detail.status}; lines=${lines.join('/')}; subtotal=${invoice.subtotal}; tax=${invoice.tax_amount}; total=${invoice.total_amount}`);
  },
});

check({
  id: 'fin-precision-02',
  group: 'finance',
  title: 'per-line exclusive tax is summed into the header, never recomputed from the aggregate',
  requires: ['tokenA', 'orgA', 'memberA', 'branchA'],
  run: async (ctx) => {
    // Three 0.05 lines at 10%: per-line tax is round(0.005) = 0.01 each, so the
    // header must read 0.03. Recomputing from the 0.15 subtotal would give 0.02.
    const code = `PREC${String(ctx.runId).replace(/[^A-Za-z0-9]/g, '')}`.slice(0, 40).toUpperCase();
    const rate = await call(ctx, {
      method: 'POST',
      path: '/v1/tax-rates',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: { name: `Precision ${code}`, code, rate: '10.00' },
    });
    if (rate.status !== 201) return verdict(false, `POST /v1/tax-rates -> ${rate.status} (${fragment(rate)})`);
    const created = await call(ctx, {
      method: 'POST',
      path: '/v1/invoices',
      token: ctx.tokenA,
      org: ctx.orgA,
      body: {
        member_id: ctx.memberA,
        branch_id: ctx.branchA,
        line_items: [
          { description: 'Tax P1', quantity: 1, unit_price: 0.05, tax_code: code },
          { description: 'Tax P2', quantity: 1, unit_price: 0.05, tax_code: code },
          { description: 'Tax P3', quantity: 1, unit_price: 0.05, tax_code: code },
        ],
      },
    });
    const invoice = created.body && created.body.invoice;
    if (created.status !== 201 || !invoice) return verdict(false, `POST /v1/invoices -> ${created.status} (${fragment(created)})`);
    const taxLines = (created.body && created.body.tax_lines) || [];
    const amounts = taxLines.map((line) => line.tax_amount).sort().join(',');
    const ok = invoice.subtotal === '0.15' && invoice.tax_amount === '0.03' && invoice.total_amount === '0.18' &&
      amounts === '0.01,0.01,0.01';
    return verdict(ok, `subtotal=${invoice.subtotal}; tax=${invoice.tax_amount}; total=${invoice.total_amount}; lines=${amounts}`);
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Selection
// ─────────────────────────────────────────────────────────────────────────────

function selectChecks(all, opts) {
  let wanted = new Set(
    all
      // The new PT acceptance corpus is opt-in, preserving the historical default gate.
      .filter((c) => (opts.only.length ? opts.only.includes(c.group) : c.group !== 'pt-acceptance'))
      .filter((c) => !opts.skip.includes(c.group))
      .map((c) => c.id),
  );
  // Pull in any check that provides a fixture the selection requires.
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of all) {
      if (!wanted.has(c.id)) continue;
      for (const key of c.requires || []) {
        const provider = all.find((p) => (p.provides || []).includes(key));
        if (provider && !wanted.has(provider.id)) {
          wanted.add(provider.id);
          changed = true;
        }
      }
    }
  }
  return all.filter((c) => wanted.has(c.id));
}

// ─────────────────────────────────────────────────────────────────────────────
// Database / Redis / app plumbing
// ─────────────────────────────────────────────────────────────────────────────

function dbConfig() {
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  };
}

/** Refuse to ever connect to the development database. */
async function connect(database, { allowDev = false } = {}) {
  if (!allowDev && database === process.env.DB_DATABASE) {
    throw Object.assign(
      new Error(
        `refusing to connect to DB_DATABASE="${database}" — the gate only touches its scratch database`,
      ),
      { refused: true },
    );
  }
  const { Client } = require('pg');
  const cfg = dbConfig();
  const client = new Client({ ...cfg, database });
  await client.connect();
  return client;
}

function redisUrl(index) {
  const env = readEnvFile(guardEnvFile());
  const host = process.env.REDIS_HOST || env.REDIS_HOST || '127.0.0.1';
  const port = process.env.REDIS_PORT || env.REDIS_PORT || '6379';
  const password = process.env.REDIS_PASSWORD || env.REDIS_PASSWORD || '';
  const username = process.env.REDIS_USERNAME || env.REDIS_USERNAME || '';
  const auth = password ? `${username ? `${encodeURIComponent(username)}:` : ''}${encodeURIComponent(password)}@` : '';
  return { url: `redis://${auth}${host}:${port}/${index}`, host, port };
}

let ENV_FILE_PATH = path.join(ROOT, '.env');
const guardEnvFile = () => ENV_FILE_PATH;

/**
 * Boot a SECOND application instance on the same scratch database with ONLY the
 * webhook-event worker enabled (`WORKERS_ENABLED=true`; every other worker's
 * per-worker switch explicitly `false`), ticking at `MIN_WORKER_INTERVAL_MS`.
 *
 * Why a second instance rather than enabling the worker on the first: `wh-04`
 * asserts the stored row is still `'received'` — the pre-processing state — so a
 * ticking worker in the same process could claim `wh-03`'s row before that check
 * reads it. The worker checks (wh-06/07) run last, after every pre-existing check
 * has already been decided against the worker-less app.
 */
async function bootWorkerApp({ childEnv, opts, logPath, tail, log }) {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...childEnv,
    PORT: String(port),
    DB_MIGRATIONS_RUN: 'false', // the first boot already migrated this scratch database
    WORKERS_ENABLED: 'true',
    WORKERS_WEBHOOK_INTERVAL_MS: String(minWorkerIntervalMs()),
  };
  for (const name of WORKER_NAMES) {
    env[`WORKERS_${name}_ENABLED`] = name === 'WEBHOOK' ? 'true' : 'false';
  }
  const command = opts.built
    ? { cmd: process.execPath, args: ['dist/main.js'] }
    : { cmd: TS_NODE, args: ['--transpile-only', 'src/main.ts'] };
  const child = spawn(command.cmd, command.args, {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const onData = (chunk) => {
    try {
      fs.appendFileSync(logPath, chunk);
    } catch {
      /* the log is a convenience; never fail the run over it */
    }
    for (const line of chunk.toString('utf8').split('\n')) {
      if (!line.trim()) continue;
      tail.push(line);
      if (tail.length > 400) tail.shift();
      if (opts.verbose) process.stderr.write(`  worker| ${line}\n`);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', (code) => {
    if (code !== null && code !== 0) log(`[api-gate] worker app exited early with code ${code}`);
  });
  log(
    `[api-gate] worker app ${command.cmd} ${command.args.join(' ')} (pid ${child.pid}) ` +
      `WEBHOOK worker every ${env.WORKERS_WEBHOOK_INTERVAL_MS}ms`,
  );
  const ready = await waitForHealth(baseUrl, opts.bootTimeoutMs, child);
  if (!ready.ok) return { ok: false, child, reason: ready.reason };
  return { ok: true, child, baseUrl };
}

/**
 * Bounded poll of one webhook row until the worker has processed it. The
 * deadline is explicit; on timeout the caller reports the row's
 * status/attempts/error_message rather than a bare "timed out".
 */
async function pollWebhookEvent(ctx, eventId, timeoutMs) {
  const started = Date.now();
  for (;;) {
    const rows = await ctx.queryScratch(
      'SELECT status, attempts, error_message, organization_id FROM "FINANCE_WEBHOOK_EVENTS" WHERE provider_event_id = $1',
      [eventId],
    );
    const row = rows[0];
    if (row && row.status === 'processed') return { row, elapsedMs: Date.now() - started };
    if (Date.now() - started >= timeoutMs) {
      return { row, elapsedMs: Date.now() - started, timedOut: true };
    }
    await sleep(250);
  }
}

/**
 * Resources this run owns. Module scope so `cleanupGate` can release them even
 * when an unexpected error unwinds out of `runGuarded`.
 */
const gateState = {
  child: null,
  workerChild: null,
  redisClient: null,
  scratch: null,
  scratchApp: null,
  scratchName: null,
  redisDb: null,
  storageRoot: null,
};
let activeLog = (line) => process.stdout.write(`${line}\n`);

/** Stop one booted app instance: SIGTERM, then SIGKILL after a short grace. */
async function stopAppChild(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  child.kill('SIGTERM');
  const deadline = Date.now() + 5_000;
  while (child.exitCode === null && Date.now() < deadline) await sleep(100);
  if (child.exitCode === null) child.kill('SIGKILL');
}

/** Idempotent teardown: stop the apps, close clients, drop the scratch database. */
async function cleanupGate({ keep }) {
  if (gateState.scratchApp) {
    try {
      await gateState.scratchApp.end();
    } catch {
      /* best effort */
    }
    gateState.scratchApp = null;
  }
  await stopAppChild(gateState.child);
  await stopAppChild(gateState.workerChild);
  if (gateState.storageRoot && !keep) {
    try {
      fs.rmSync(gateState.storageRoot, { recursive: true, force: true });
      activeLog(`[api-gate] cleanup: removed local storage ${gateState.storageRoot}`);
      gateState.storageRoot = null;
    } catch (error) {
      activeLog(`[api-gate] cleanup: could not remove local storage: ${error.message}`);
    }
  }
  if (gateState.redisClient) {
    try {
      if (!keep) await gateState.redisClient.flushDb();
    } catch {
      /* best effort */
    }
    try {
      await gateState.redisClient.quit();
    } catch {
      /* best effort */
    }
    gateState.redisClient = null;
  }
  if (gateState.scratch) {
    try {
      if (!keep) {
        await gateState.scratch.query(`DROP DATABASE IF EXISTS "${gateState.scratchName}" WITH (FORCE)`);
        activeLog(`[api-gate] cleanup: dropped ${gateState.scratchName}`);
      } else {
        activeLog(`[api-gate] cleanup: kept ${gateState.scratchName} and Redis db${gateState.redisDb}`);
      }
    } catch (error) {
      activeLog(`[api-gate] cleanup: could not drop ${gateState.scratchName}: ${error.message}`);
    }
    try {
      await gateState.scratch.end();
    } catch {
      /* best effort */
    }
    gateState.scratch = null;
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`[api-gate] ${error.message}\n`);
    if (error.usage) process.stderr.write(`\n${USAGE}\n`);
    process.exit(error.refused ? EXIT.REFUSED : EXIT.USAGE);
  }

  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    process.exit(EXIT.OK);
  }
  if (opts.listChecks) {
    for (const c of selectChecks(checks, opts)) {
      process.stdout.write(
        `${c.id}\t${c.group}\t${c.title}\t${(c.requires || []).join(',')}\t${(c.provides || []).join(',')}\n`,
      );
    }
    process.exit(EXIT.OK);
  }

  // ── re-exec through the guard so the loopback/published-port rules apply ──
  if (!process.env[SENTINEL]) {
    const args = [
      GUARD,
      '--env-file',
      opts.envFile,
      '--',
      process.execPath,
      __filename,
      ...process.argv.slice(2),
    ];
    if (opts.verbose) {
      process.stderr.write(`[api-gate] re-exec: bash ${args.map((a) => JSON.stringify(a)).join(' ')}\n`);
    }
    const child = spawn('bash', args, {
      stdio: 'inherit',
      env: { ...process.env, [SENTINEL]: '1' },
    });
    child.on('exit', (code, signal) => {
      process.exit(signal ? EXIT.CANT_RUN : code == null ? EXIT.CANT_RUN : code);
    });
    return;
  }

  ENV_FILE_PATH = opts.envFile;
  runGuarded(opts).catch(async (error) => {
    process.stderr.write(`[api-gate] internal error: ${error && error.stack ? error.stack : error}\n`);
    // Never leave a booted app or a scratch database behind on the way out.
    await cleanupGate({ keep: opts.keep || opts.keepOnFailure }).catch(() => {});
    process.exit(EXIT.INTERNAL);
  });
}

async function runGuarded(opts) {
  const state = gateState;
  const started = Date.now();
  const runId = crypto.randomBytes(4).toString('hex');
  const missing = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_DATABASE'].filter(
    (key) => !process.env[key],
  );
  if (missing.length) {
    process.stderr.write(
      `[api-gate] refused: ${missing.join(', ')} are not exported. Run the gate through the guard:\n` +
        '  scripts/dev-db-env.sh node scripts/api-gate.js\n',
    );
    process.exit(EXIT.REFUSED);
  }

  const envFileValues = readEnvFile(opts.envFile);
  const redisDevIndex = String(envFileValues.REDIS_DATABASE || '0');
  if (String(opts.redisDb) === redisDevIndex) {
    process.stderr.write(
      `[api-gate] refused: --redis-db=${opts.redisDb} is the development Redis database ` +
        '(REDIS_DATABASE in the env file). Pick another index.\n',
    );
    process.exit(EXIT.REFUSED);
  }
  const redis = redisUrl(opts.redisDb);
  if (!isLoopback(redis.host)) {
    process.stderr.write(`[api-gate] refused: REDIS host "${redis.host}" is not loopback.\n`);
    process.exit(EXIT.REFUSED);
  }

  const scratchName = opts.scratchName || `gym_gate_${runId}`;
  if (!SCRATCH_RE.test(scratchName)) {
    process.stderr.write(`[api-gate] refused: scratch name "${scratchName}" is outside gym_gate_*.\n`);
    process.exit(EXIT.REFUSED);
  }

  const logPath = opts.log || path.join(os.tmpdir(), `gym-api-gate-${runId}.log`);
  const out = opts.json ? [] : null;
  const log = (line) => {
    if (opts.json) out.push(line);
    else process.stdout.write(`${line}\n`);
  };
  // Teardown must also run when the unexpected happens, so the state it needs and
  // the logger it writes to live at module scope (`cleanupGate` / `gateState`).
  activeLog = log;
  gateState.scratchName = scratchName;
  gateState.redisDb = opts.redisDb;

  log(`[api-gate] run ${runId}  ${new Date().toISOString()}`);
  log(`[api-gate] guard      ${process.env.DB_HOST}:${process.env.DB_PORT} -> scratch ${scratchName}`);
  log(`[api-gate] dev db     ${process.env.DB_DATABASE} (never opened by this run)`);
  log(`[api-gate] redis      ${redis.host}:${redis.port} db${opts.redisDb}`);
  log(`[api-gate] app log    ${logPath}`);

  const cleanup = cleanupGate;

  process.on('SIGINT', () => {
    Promise.resolve(cleanup({ keep: false })).then(() => process.exit(EXIT.CANT_RUN));
  });
  process.on('SIGTERM', () => {
    Promise.resolve(cleanup({ keep: false })).then(() => process.exit(EXIT.CANT_RUN));
  });

  // ── reachability preflight ────────────────────────────────────────────────
  const maintenanceDb = process.env.DB_DATABASE === 'postgres' ? 'template1' : 'postgres';
  try {
    state.scratch = await connect(maintenanceDb, { allowDev: true });
    await state.scratch.query('SELECT 1');
  } catch (error) {
    process.stderr.write(
      `[api-gate] cannot reach Postgres at ${process.env.DB_HOST}:${process.env.DB_PORT} (${error.message}).\n` +
        '  start it with: docker compose up -d postgres\n',
    );
    process.exit(EXIT.CANT_RUN);
  }

  try {
    const { createClient } = require('redis');
    state.redisClient = createClient({ url: redis.url });
    state.redisClient.on('error', () => {});
    await state.redisClient.connect();
    const pong = await state.redisClient.ping();
    if (pong !== 'PONG') throw new Error(`unexpected PING reply ${pong}`);
    await state.redisClient.flushDb();
  } catch (error) {
    process.stderr.write(
      `[api-gate] cannot reach Redis at ${redis.host}:${redis.port} (${error.message}).\n` +
        '  start it with: docker compose up -d redis\n',
    );
    await cleanup({ keep: true });
    process.exit(EXIT.CANT_RUN);
  }

  // ── scratch database ──────────────────────────────────────────────────────
  try {
    const rows = await state.scratch.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      scratchName,
    ]);
    if (rows.rowCount === 0) {
      await state.scratch.query(`CREATE DATABASE "${scratchName}"`);
      log(`[api-gate] created    ${scratchName}`);
    } else {
      log(`[api-gate] reusing    ${scratchName}`);
    }
  } catch (error) {
    process.stderr.write(`[api-gate] could not create ${scratchName}: ${error.message}\n`);
    await cleanup({ keep: true });
    process.exit(EXIT.CANT_RUN);
  }

  // ── boot the real entrypoint ──────────────────────────────────────────────
  const port = opts.port || (await freePort());
  const baseUrl = `http://127.0.0.1:${port}`;
  state.storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-api-gate-storage-'));
  const childEnv = {
    ...process.env,
    S3_LOCAL_ROOT: state.storageRoot,
    NODE_ENV: 'test',
    DB_DATABASE: scratchName,
    DB_MIGRATIONS_RUN: 'true',
    PORT: String(port),
    REDIS_HOST: redis.host,
    REDIS_PORT: String(redis.port),
    REDIS_DATABASE: String(opts.redisDb),
    WORKERS_ENABLED: 'false',
    JWT_SECRET: random(24),
    JWT_REFRESH_SECRET: random(24),
    MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
    STRIPE_SECRET_KEY: `sk_test_gate_${runId}`,
    STRIPE_WEBHOOK_SECRET: `whsec_gate_${runId}`,
    SENTRY_DSN: '',
    AI_ENABLED: 'false',
    // DEF-07: the app under test throttles its own unauthenticated routes, and
    // this harness makes ~70 requests from one IP, so the per-IP ceilings are
    // raised far above that (~15x headroom). The login PAIR counter is set LOW
    // (3) instead: the pair key includes the email, so only the probe check that
    // deliberately reuses one address can reach it, and four requests are enough
    // to prove the 429. No code bypass is involved — these are the documented
    // environment variables the app reads (Q9).
    THROTTLE_LOGIN_IP_LIMIT: '1000',
    THROTTLE_REGISTER_IP_LIMIT: '1000',
    THROTTLE_REFRESH_IP_LIMIT: '1000',
    THROTTLE_VERIFY_MFA_IP_LIMIT: '1000',
    THROTTLE_WEBHOOK_IP_LIMIT: '1000',
    THROTTLE_LOGIN_PAIR_LIMIT: '3',
    // Explicitly empty so the spoofed-X-Forwarded-For check is deterministic even
    // when the developer's shell has TRUST_PROXY set: unset means "trust nothing".
    TRUST_PROXY: '',
  };
  for (const name of WORKER_NAMES) childEnv[`WORKERS_${name}_ENABLED`] = 'false';

  const tail = [];
  const command = opts.built
    ? { cmd: process.execPath, args: ['dist/main.js'] }
    : { cmd: TS_NODE, args: ['--transpile-only', 'src/main.ts'] };
  if (opts.built && !fs.existsSync(path.join(ROOT, 'dist', 'main.js'))) {
    process.stderr.write('[api-gate] --built requires dist/main.js; run npm run build first.\n');
    await cleanup({ keep: true });
    process.exit(EXIT.CANT_RUN);
  }

  state.child = spawn(command.cmd, command.args, {
    cwd: ROOT,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const onData = (chunk) => {
    // Append synchronously: the app is killed at cleanup, and an async stream
    // would lose its last buffered writes exactly when they matter most.
    try {
      fs.appendFileSync(logPath, chunk);
    } catch {
      /* the log is a convenience; never fail the run over it */
    }
    const lines = chunk.toString('utf8').split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      tail.push(line);
      if (tail.length > 400) tail.shift();
      if (opts.verbose) process.stderr.write(`  app| ${line}\n`);
    }
  };
  state.child.stdout.on('data', onData);
  state.child.stderr.on('data', onData);
  state.child.on('exit', (code) => {
    if (code !== null && code !== 0) log(`[api-gate] app exited early with code ${code}`);
  });
  log(`[api-gate] app        ${command.cmd} ${command.args.join(' ')} (pid ${state.child.pid})`);

  const ready = await waitForHealth(baseUrl, opts.bootTimeoutMs, state.child);
  if (!ready.ok) {
    process.stderr.write(
      `[api-gate] the app did not become healthy within ${opts.bootTimeoutMs}ms (${ready.reason}).\n` +
        `  last log lines (${logPath}):\n${tail.slice(-25).map((l) => `    ${l}`).join('\n')}\n`,
    );
    await cleanup({ keep: true });
    process.exit(EXIT.CANT_RUN);
  }
  log(`[api-gate] boot       healthy after ${((Date.now() - started) / 1000).toFixed(1)}s`);

  // ── the context the checks share ──────────────────────────────────────────
  const { Client } = require('pg');
  const scratchClient = new Client({ ...dbConfig(), database: scratchName });

  const ctx = {
    runId,
    storageRoot: state.storageRoot,
    baseUrl,
    httpTimeoutMs: opts.httpTimeoutMs,
    userAEmail: 'test2@example.com',
    userAPassword: `Gate-${random(8)}`,
    userBEmail: `gate-b-${runId}@example.com`,
    userBPassword: `Gate-${random(8)}`,
    webhookSecret: childEnv.STRIPE_WEBHOOK_SECRET,
    signLegacyCredential: (sub, tokenType) => jwt.sign(
      { sub, tokenType },
      { secret: tokenType === 'access' ? childEnv.JWT_SECRET : childEnv.JWT_REFRESH_SECRET, expiresIn: '5m' },
    ),
    signWebhook: (payload, secret) => {
      const Stripe = require('stripe');
      return new Stripe(childEnv.STRIPE_SECRET_KEY).webhooks.generateTestHeaderString({
        payload,
        secret,
      });
    },
    webhookPayload: (eventId, paymentId, options = {}) => {
      const type = options.type || 'payment_intent.succeeded';
      const gateway = options.gateway;
      // The default path stays byte-identical: wh-03 uses it unchanged.
      const object = type.startsWith('payment_intent.')
        ? {
            id: gateway ? gateway.objectId : `pi_${runId}`,
            object: 'payment_intent',
            status: 'succeeded',
            ...(gateway ? { amount: gateway.amount, amount_received: gateway.amount, currency: gateway.currency } : {}),
            metadata: gateway ? { organizationId: gateway.organizationId, paymentId } : { paymentId },
          }
        : { id: `obj_gate_${runId}`, object: type.split('.')[0], metadata: { paymentId } };
      return JSON.stringify({
        id: eventId,
        object: 'event',
        type,
        ...(gateway ? { account: gateway.accountId, livemode: gateway.livemode } : {}),
        data: { object },
      });
    },
    queryScratch: async (sql, params) => {
      const result = await scratchClient.query(sql, params);
      return result.rows;
    },
    runLoyaltyTick: async (tick) => {
      const root = opts.built ? './dist' : './src';
      const sourceArgs = opts.built ? [] : ['-r', 'ts-node/register/transpile-only'];
      const program = `
        const { NestFactory } = require('@nestjs/core');
        const { AppModule } = require('${root}/app.module');
        const { OutboxPoller } = require('${root}/shared/outbox/outbox.poller');
        const { LoyaltyExpiryService } = require('${root}/loyalty/services/loyalty-expiry.service');
        (async () => {
          const app = await NestFactory.createApplicationContext(AppModule);
          try {
            if (process.argv[1] === 'outbox') {
              await app.get(OutboxPoller).processPendingEvents('gate-loyalty', 500, 60000);
            } else {
              await app.get(LoyaltyExpiryService).sweepExpiredTransactions();
            }
          } finally { await app.close(); }
        })().then(
          () => process.exit(0),
          error => { console.error(error.message); process.exit(1); },
        );
      `;
      const result = await runProcess(process.execPath, [...sourceArgs, '-e', program, tick], {
        env: { ...childEnv, DB_MIGRATIONS_RUN: 'false' },
        timeoutMs: opts.bootTimeoutMs,
      });
      if (result.code !== 0) throw new Error(`Loyalty ${tick} tick failed: ${result.tail}`);
    },
    runBootstrap: async () => {
      const result = await runProcess(TS_NODE, ['--transpile-only', 'src/scripts/bootstrap-dev.ts'], {
        env: { ...childEnv, DB_DATABASE: scratchName },
      });
      return { code: result.code, tail: result.tail };
    },
    grantOwnerMembership: async (email, organizationId) => {
      try {
        const users = await scratchClient.query('SELECT id FROM "IDENTITY_USERS" WHERE email = $1', [email]);
        if (users.rowCount !== 1) return { ok: false, evidence: `user ${email} rows=${users.rowCount}` };
        const roles = await scratchClient.query(
          'SELECT id FROM "IDENTITY_ROLES" WHERE name = $1 ORDER BY created_at ASC LIMIT 1',
          ['owner'],
        );
        if (roles.rowCount !== 1) return { ok: false, evidence: 'owner role not found' };
        const userId = users.rows[0].id;
        const roleId = roles.rows[0].id;
        const existing = await scratchClient.query(
          'SELECT id FROM "IDENTITY_USER_ROLES" WHERE user_id = $1 AND role_id = $2 LIMIT 1',
          [userId, roleId],
        );
        if (existing.rowCount === 0) {
          await scratchClient.query('INSERT INTO "IDENTITY_USER_ROLES" (user_id, role_id) VALUES ($1, $2)', [
            userId,
            roleId,
          ]);
        }
        await scratchClient.query(
          `INSERT INTO "IDENTITY_USER_ORGANIZATIONS" (user_id, organization_id, role_id, is_active)
           VALUES ($1, $2, $3, true)
           ON CONFLICT (user_id, organization_id) DO UPDATE SET role_id = EXCLUDED.role_id, is_active = true`,
          [userId, organizationId, roleId],
        );
        return { ok: true, evidence: `granted owner role + membership to ${email}` };
      } catch (error) {
        return { ok: false, evidence: `membership seed failed: ${error.message}` };
      }
    },
    /**
     * Fixture for the webhook-worker checks: a fresh sent invoice plus a pending
     * payment in the approved P3 participating-provider population (one matching
     * provider operation binding, a dispatch attempt and a nonterminal response
     * observation). A direct-insert payment without provider evidence is P4
     * missing_evidence and is intentionally non-settleable under WP-04C1B §Q, so
     * it cannot represent a payment the gateway webhook is allowed to settle.
     * The earlier finance fixtures leave invoiceA funded/credited; minting a
     * fresh invoice preserves wh-06's end-to-end settlement objective.
     */
    seedPendingPayment: async ({ organizationId, memberId, branchId }) => {
      const invoiceResponse = await call(ctx, {
        method: 'POST',
        path: '/v1/invoices',
        token: ctx.tokenA,
        org: organizationId,
        body: {
          member_id: memberId,
          branch_id: branchId,
          line_items: [{ description: 'Gate webhook fixture', quantity: 1, unit_price: 100 }],
        },
      });
      const invoiceId = invoiceResponse.body && invoiceResponse.body.invoice && invoiceResponse.body.invoice.id;
      if (invoiceResponse.status !== 201 || !invoiceId) {
        throw new Error(`gate fixture invoice creation failed: ${invoiceResponse.status} ${fragment(invoiceResponse)}`);
      }
      const invoiceResult = await scratchClient.query(
        'SELECT currency, total_amount FROM "FINANCE_INVOICES" WHERE id = $1 AND organization_id = $2',
        [invoiceId, organizationId],
      );
      const invoice = invoiceResult.rows[0];
      if (!invoice || invoice.currency !== 'USD') {
        throw new Error(`gate fixture invoice must be USD, got ${invoice && invoice.currency}`);
      }
      const amount = invoice.total_amount;
      const amountMinor = Math.round(Number(amount) * 100);
      const currency = invoice.currency.toLowerCase();
      const id = crypto.randomUUID();
      const operationId = crypto.randomUUID();
      const attemptId = crypto.randomUUID();
      const accountId = `acct_gate_${runId}`;
      const environment = 'test';
      const providerKey = `gate-worker:${id}`;
      const objectId = `pi_gate_${runId}_${crypto.randomBytes(4).toString('hex')}`;
      const requestIdentity = {
        accountId,
        environment,
        apiVersion: '2025-08-27.basil',
        operation: 'payment_intents.create',
        amount: amountMinor,
        currency,
        customer: `cus_gate_${runId}`,
        paymentMethod: `pm_gate_${runId}`,
        confirm: true,
        offSession: true,
        paymentId: id,
        organizationId,
      };
      const equivalenceSha256 = crypto.createHash('sha256')
        .update(JSON.stringify(requestIdentity, Object.keys(requestIdentity).sort()))
        .digest('hex');
      const responseEvidence = {
        objectId,
        status: 'processing',
        source: 'response',
        organizationId,
        paymentId: id,
        accountId,
        environment,
        amount: amountMinor,
        currency,
      };
      const responseSha256 = crypto.createHash('sha256').update(JSON.stringify(responseEvidence)).digest('hex');
      await scratchClient.query('BEGIN');
      try {
        await scratchClient.query(
          `INSERT INTO "FINANCE_PAYMENTS"
             (id, organization_id, member_id, invoice_id, payment_method, amount, payment_date,
              status, idempotency_key, retry_count, created_at)
           VALUES ($1, $2, $3, $4, 'card', $5, now(), 'pending', $6, 0, now())`,
          [id, organizationId, memberId, invoiceId, amount, providerKey],
        );
        await scratchClient.query(
          `INSERT INTO "FINANCE_PAYMENT_PROVIDER_OPERATIONS"
             (id, organization_id, payment_id, provider_account_id, provider_environment, provider_key,
              request_identity, equivalence_sha256, state, ownership_generation)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 'observed_nonterminal', 1)`,
          [operationId, organizationId, id, accountId, environment, providerKey,
            JSON.stringify(requestIdentity), equivalenceSha256],
        );
        await scratchClient.query(
          `INSERT INTO "FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
             (id, organization_id, provider_operation_id, ownership_generation)
           VALUES ($1, $2, $3, 1)`,
          [attemptId, organizationId, operationId],
        );
        await scratchClient.query(
          `INSERT INTO "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
             (id, organization_id, provider_operation_id, attempt_id, observation_kind, outcome_class,
              transmission_no, provider_request_id, content_sha256, evidence_conflict, evidence)
           VALUES ($1, $2, $3, $4, 'response', 'nonterminal', NULL, NULL, $5, false, $6::jsonb)`,
          [crypto.randomUUID(), organizationId, operationId, attemptId, responseSha256,
            JSON.stringify(responseEvidence)],
        );
        await scratchClient.query('COMMIT');
      } catch (error) {
        await scratchClient.query('ROLLBACK');
        throw error;
      }
      return {
        paymentId: id,
        gateway: { organizationId, accountId, livemode: false, objectId, amount: amountMinor, currency },
      };
    },
  };
  await scratchClient.connect();
  state.scratchApp = scratchClient;

  // ── run the table ─────────────────────────────────────────────────────────
  const selected = selectChecks(checks, opts);
  const results = [];
  let fatal = null;
  for (const c of selected) {
    const missingFixtures = (c.requires || []).filter((key) => ctx[key] === undefined);
    if (missingFixtures.length) {
      const entry = { id: c.id, group: c.group, title: c.title, status: 'SKIP', evidence: `missing fixture(s): ${missingFixtures.join(', ')}` };
      results.push(entry);
      log(`SKIP  ${pad(c.id, 9)} ${pad(c.title, 62)} ${entry.evidence}`);
      continue;
    }
    if (c.worker && !state.workerChild && !ctx.workerBootFailure) {
      // Lazy boot at the FIRST worker check, which registration order puts after
      // every pre-existing check — wh-04's 'received' assertion included. A
      // selection without worker checks never pays for the second instance.
      try {
        const booted = await bootWorkerApp({ childEnv, opts, logPath, tail, log });
        state.workerChild = booted.child;
        if (booted.ok) {
          ctx.workerBaseUrl = booted.baseUrl;
          log('[api-gate] worker app healthy');
        } else {
          ctx.workerBootFailure = booted.reason;
          log(`[api-gate] worker app did NOT become healthy: ${booted.reason}`);
        }
      } catch (error) {
        ctx.workerBootFailure = error && error.message ? error.message : String(error);
        log(`[api-gate] worker app could not be started: ${ctx.workerBootFailure}`);
      }
    }
    let outcome;
    try {
      outcome = await c.run(ctx);
    } catch (error) {
      outcome = { status: 'FAIL', evidence: `threw: ${error && error.message ? error.message : error}` };
    }
    if (outcome.values) Object.assign(ctx, outcome.values);
    const entry = { id: c.id, group: c.group, title: c.title, status: outcome.status, evidence: outcome.evidence };
    results.push(entry);
    log(
      `${entry.status === 'PASS' ? 'PASS' : 'FAIL'}  ${pad(c.id, 9)} ${pad(c.title, 62)} ${entry.evidence}`,
    );
    if (entry.status === 'FAIL' && c.fatal) {
      fatal = entry;
      break;
    }
  }

  const byGroup = {};
  for (const r of results) {
    byGroup[r.group] = byGroup[r.group] || { pass: 0, fail: 0, skip: 0 };
    byGroup[r.group][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'skip'] += 1;
  }
  const failed = results.filter((r) => r.status === 'FAIL');
  const skipped = results.filter((r) => r.status === 'SKIP');

  log('');
  log('--- SUMMARY ---');
  for (const group of GROUPS) {
    const g = byGroup[group];
    if (!g) continue;
    log(`group      ${pad(group, 12)} pass ${String(g.pass).padStart(3)}  fail ${String(g.fail).padStart(3)}  skip ${String(g.skip).padStart(3)}`);
  }
  log(
    `TOTAL      pass ${results.filter((r) => r.status === 'PASS').length}  fail ${failed.length}  skip ${skipped.length}`,
  );
  if (failed.length) {
    log('');
    log('FAILURES');
    for (const r of failed) log(`  ${r.id}: ${r.evidence}`);
    // The app's own log is where a 500 explains itself; surface the tail so a
    // failure is diagnosable from the report alone.
    const interesting = tail
      .filter((line) => /"level":(4|5|6)0|Error|error|exception/i.test(line))
      .slice(-12);
    if (interesting.length) {
      log('');
      log('APP LOG (error lines)');
      for (const line of interesting) log(`  ${line.slice(0, 400)}`);
    }
  }
  log(`log: ${logPath}`);

  const exitCode = fatal ? EXIT.CANT_RUN : failed.length ? EXIT.CHECK_FAILED : EXIT.OK;
  log(`RESULT: ${fatal ? 'COULD NOT RUN' : failed.length ? 'FAIL' : 'PASS'} (${failed.length} failed)`);

  const keep = opts.keep || (opts.keepOnFailure && (failed.length > 0 || fatal));
  if (keep) {
    log(`[api-gate] scratch database ${scratchName} kept; redis db${opts.redisDb} kept`);
    log(
      `[api-gate]   psql -h ${process.env.DB_HOST} -p ${process.env.DB_PORT} -U ${process.env.DB_USERNAME} -d ${scratchName}`,
    );
  }
  await cleanup({ keep });

  if (opts.json) {
    process.stdout.write(
      JSON.stringify({ runId, checks: results, failed: failed.length, exit: exitCode, log: logPath }, null, 2) + '\n',
    );
  }
  process.exit(exitCode);
}

const pad = (value, width) => String(value).padEnd(width, ' ');

async function freePort() {
  const net = require('net');
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs, child) {
  const deadline = Date.now() + timeoutMs;
  let lastReason = 'no response';
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return { ok: false, reason: `app exited with code ${child.exitCode}` };
    try {
      const response = await fetch(`${baseUrl}/v1/health`, { signal: AbortSignal.timeout(2_000) });
      if (response.status === 200) {
        const body = await response.json().catch(() => null);
        if (body && body.status === 'ok') return { ok: true };
        lastReason = `health body ${JSON.stringify(body)}`;
      } else {
        lastReason = `health status ${response.status}`;
      }
    } catch (error) {
      lastReason = error.message;
    }
    await sleep(250);
  }
  return { ok: false, reason: lastReason };
}

function runProcess(cmd, args, { env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const timeout = timeoutMs ? setTimeout(() => {
      tail.push(`child reached its ${timeoutMs}ms deadline`);
      child.kill('SIGKILL');
    }, timeoutMs) : undefined;
    const tail = [];
    const collect = (chunk) => {
      for (const line of chunk.toString('utf8').split('\n')) {
        if (line.trim()) tail.push(line);
        if (tail.length > 20) tail.shift();
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', error => {
      clearTimeout(timeout);
      resolve({ code: 1, tail: error.message });
    });
    child.on('close', code => {
      clearTimeout(timeout);
      resolve({ code: code == null ? 1 : code, tail: tail.slice(-6).join(' | ') });
    });
  });
}

main();
