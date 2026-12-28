'use strict';

// This executable is evidence only. The probe is absent from the shipped
// application's route map. The HTTP server uses the compiled application
// module, actual guards and interceptor, and the production validation pipe.
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { resolve } = require('node:path');
const { Client } = require('pg');

const root = resolve(__dirname, '../../..');
const database = process.env.DB_DATABASE;
assert.match(database ?? '', /^gym_test_cur11_pt_[a-z0-9_]+$/);
assert.equal(process.env.DB_HOST, '127.0.0.1');
assert.equal(process.env.REDIS_HOST, '127.0.0.1');
assert.equal(process.env.REDIS_DATABASE, '15');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.WORKERS_ENABLED, 'false');
assert.equal(process.env.DB_MIGRATIONS_RUN, 'true');
assert.equal(process.env.AI_ENABLED, 'false');
for (const [port, reserved] of [[process.env.DB_PORT, [5432, 5433]], [process.env.REDIS_PORT, [6379]]]) {
  assert.match(port ?? '', /^[0-9]+$/);
  assert.ok(!reserved.includes(Number(port)), 'Use a dedicated disposable service port');
}

const load = (path) => require(resolve(root, 'dist', path));
load('instrument');
const { Body, Controller, Inject, Module, Post, ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = load('app.module');
const { RequirePermissions } = load('shared/auth/permissions.guard');
const { TenantContextService } = load('shared/tenant/tenant-context.service');
const { PtModule } = load('pt/pt.module');
const { CreatePtPackageDto } = load('pt/dto/create-pt-package.dto');
const { PtPackagesService } = load('pt/services/pt-packages.service');

const probePath = '/__verify/cur11/pt-packages';
class PackageCurrencyProbe {
  constructor(packages) {
    this.packages = packages;
  }

  create(dto) {
    return this.packages.create(dto);
  }
}
Controller(probePath)(PackageCurrencyProbe);
Inject(PtPackagesService)(PackageCurrencyProbe, undefined, 0);
const handler = Object.getOwnPropertyDescriptor(PackageCurrencyProbe.prototype, 'create');
Reflect.defineMetadata('design:paramtypes', [CreatePtPackageDto], PackageCurrencyProbe.prototype, 'create');
Post()(PackageCurrencyProbe.prototype, 'create', handler);
RequirePermissions({ resource: 'pt', action: 'create' })(PackageCurrencyProbe.prototype, 'create', handler);
Body()(PackageCurrencyProbe.prototype, 'create', 0);

class ProbeModule {}
Module({ imports: [AppModule, PtModule], controllers: [PackageCurrencyProbe] })(ProbeModule);

const reader = new Client({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database,
  user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD,
  application_name: 'cur11_pt_independent_reader', statement_timeout: 20000,
});
const query = async (sql, parameters) => (await reader.query(sql, parameters)).rows;
const packageTable = 'PT_PACKAGES';
const runTable = 'PT_COMMISSION_PAYOUT_RUNS';
const itemTable = 'PT_COMMISSION_PAYOUT_ITEMS';
const commissionTable = 'PT_TRAINER_COMMISSIONS';
const enrollmentTable = 'PT_PT_ENROLLMENTS';
const outbox = 'shared.outbox';
const supported = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED'];
const unsupported = ['KWD', 'JPY', 'CHF'];
const malformed = [
  ['three-character', '1X?'], ['unicode-fold', 'UſD'], ['empty', ''],
  ['short', 'US'], ['number', 123], ['null', null], ['trailing-space', 'USD '],
];
const dto = { session_count: 5, price: 100, commission_percent: 20 };
const unsupportedMessage = 'The PT package currency is unsupported for package creation';
const malformedMessage = 'currency must be a 3-letter ISO code';
const results = [];
let server;
let baseUrl;
let token;
let actor;
let role;
let relations;

async function insert(table, fields) {
  const identifier = (name) => '"' + name + '"';
  const keys = Object.keys(fields);
  const [row] = await query(
    'INSERT INTO ' + table.split('.').map(identifier).join('.') +
      ' (' + keys.map(identifier).join(', ') + ') VALUES (' +
      keys.map((_, index) => '$' + (index + 1)).join(', ') + ') RETURNING id',
    Object.values(fields),
  );
  return row.id;
}

async function request(method, path, { org, body, authenticated = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (org) headers['X-Organization-Id'] = org;
  if (authenticated) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(baseUrl + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, body: await response.json() };
}

async function fixtureActor() {
  const email = 'currency-' + randomUUID() + '@example.com';
  const password = 'Gate-' + randomUUID();
  const registered = await request('POST', '/v1/auth/register', {
    authenticated: false, body: { email, password, first_name: 'Currency', last_name: 'Fixture' },
  });
  assert.equal(registered.status, 201);
  actor = registered.body.id;
  const loggedIn = await request('POST', '/v1/auth/login', { authenticated: false, body: { email, password } });
  assert.equal(loggedIn.status, 200);
  token = loggedIn.body.accessToken;
  assert.equal(typeof token, 'string');

  role = await insert('IDENTITY_ROLES', { name: 'cur11-pt-probe', description: 'Disposable PT probe role' });
  for (const action of ['create', 'payout', 'read', 'delete']) {
    const permissions = await query(
      'SELECT id FROM "IDENTITY_PERMISSIONS" WHERE resource = $1 AND action = $2 AND is_active', ['pt', action],
    );
    assert.equal(permissions.length, 1);
    await insert('IDENTITY_ROLE_PERMISSIONS', { role_id: role, permission_id: permissions[0].id });
  }
}

async function organization(currency) {
  const id = await insert('TENANCY_ORGANIZATIONS', {
    name: 'CUR-11 synthetic ' + currency, timezone: 'UTC', locale: 'en-IN', currency,
  });
  await insert('IDENTITY_USER_ORGANIZATIONS', {
    user_id: actor, organization_id: id, role_id: role, is_active: true,
  });
  return id;
}

async function historicalFixture(org, currency, amount) {
  const branch = await insert('TENANCY_BRANCHES', {
    organization_id: org, name: 'Fixture', address: 'Fixture', phone: '000',
  });
  const member = await insert('MEMBERS_MEMBERS', {
    organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: 1,
    first_name: 'Fixture', last_name: currency,
  });
  const trainer = await insert('PT_TRAINERS', {
    organization_id: org, branch_id: branch, first_name: 'Fixture', last_name: currency,
  });
  const pkg = await insert(packageTable, {
    organization_id: org, name: 'Historical ' + currency, session_count: 5, price: '100.00', currency,
  });
  const enrollment = await insert(enrollmentTable, {
    organization_id: org, member_id: member, package_id: pkg, trainer_id: trainer,
    start_date: '2026-11-30', session_count: 5, sessions_used: 2,
  });
  const commission = await insert(commissionTable, {
    organization_id: org, pt_enrollment_id: enrollment, trainer_id: trainer, amount, currency,
    earned_at: '2026-12-01T12:00:00Z',
  });
  const eventType = 'TrainerCommissionEarned.v1';
  const earnedEvent = await insert(outbox, {
    eventType, correlationId: enrollment,
    payload: JSON.stringify({
      eventId: randomUUID(), eventType, eventVersion: 'v1', occurredAt: '2026-12-01T12:00:00Z',
      organizationId: org, correlationId: enrollment, payload: { commissionId: commission, enrollmentId: enrollment, trainerId: trainer, amount },
    }),
  });
  return { org, currency, amount, pkg, enrollment, commission, trainer, earnedEvent };
}

async function discoverRelations() {
  const rows = await query(
    "SELECT CASE WHEN n.nspname = 'shared' THEN 'shared.' || c.relname ELSE c.relname END AS name, " +
      "format('%I.%I', n.nspname, c.relname) AS qualified FROM pg_class c " +
      'JOIN pg_namespace n ON n.oid = c.relnamespace ' +
      "WHERE (n.nspname = 'public' AND c.relname ~ '^(PT_|FINANCE_|V_FINANCE_|TENANCY_)' AND c.relkind IN ('r','p','v','m')) " +
      "OR (n.nspname = 'shared' AND c.relname = 'outbox') ORDER BY name",
  );
  for (const table of [packageTable, enrollmentTable, commissionTable, runTable, itemTable, outbox,
    'TENANCY_ORGANIZATIONS', 'FINANCE_INVOICES', 'FINANCE_PAYMENTS', 'FINANCE_REFUNDS']) {
    assert.ok(rows.some((relation) => relation.name === table), 'missing verification relation ' + table);
  }
  return rows;
}

async function snapshot() {
  const state = {};
  for (const relation of relations) {
    const rows = await query('SELECT to_jsonb(t)::text AS data FROM ' + relation.qualified + ' t ORDER BY data');
    state[relation.name] = rows.map((row) => row.data);
  }
  return state;
}

function digest(state) {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

function assertChanges(before, after, expected) {
  function changedIds(earlier, later) {
    const other = new Set(later);
    return earlier.filter((row) => !other.has(row)).map((row) => JSON.parse(row).id);
  }
  for (const name of Object.keys(before)) {
    const allowed = expected[name];
    if (!allowed) {
      assert.deepEqual(after[name], before[name], 'unexpected change in ' + name);
      continue;
    }
    const ids = [...new Set([
      ...changedIds(before[name], after[name]), ...changedIds(after[name], before[name]),
    ])].sort();
    assert.deepEqual(ids, [...allowed].sort(), 'changed rows in ' + name);
  }
}

async function accepted(id, org, currency, expectedCurrency) {
  const before = await snapshot();
  const response = await request('POST', probePath, { org, body: { ...dto, name: id, currency } });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const [row] = await query('SELECT *, price::text FROM "PT_PACKAGES" WHERE id = $1', [response.body.id]);
  assert.deepEqual([row.organization_id, row.name, row.currency, row.price],
    [org, id, expectedCurrency, '100.00']);
  assert.equal(response.body.currency, expectedCurrency);
  assertChanges(before, await snapshot(), { [packageTable]: [row.id] });
  return { http: response.status, requested: currency ?? '(inherited)', row };
}

async function refused(id, org, currency, messages) {
  const before = await snapshot();
  const response = await request('POST', probePath, { org, body: { ...dto, name: id, currency } });
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.equal(response.body.statusCode, 400);
  if (Array.isArray(response.body.message)) {
    assert.deepEqual(response.body.message, messages);
  } else {
    assert.equal(response.body.message, messages);
  }
  const after = await snapshot();
  assert.deepEqual(after, before);
  return { http: response.status, requested: currency === undefined ? '(inherited)' : currency,
    message: response.body.message, unchanged: digest(after) };
}

async function commissionTransition(line, status, previous) {
  const [row] = await query('SELECT *, amount::text FROM "PT_TRAINER_COMMISSIONS" WHERE id = $1', [line.commission]);
  assert.equal(row.status, status);
  assert.equal(row.amount, line.amount);
  assert.equal(row.currency, line.currency);
  assert.equal(row.pt_enrollment_id, line.enrollment);
  assert.deepEqual(
    { ...row, status: previous.status, updated_at: previous.updated_at },
    previous,
  );
  return row;
}

async function financialEvent(line, type, correlationId) {
  const rows = await query(
    'SELECT id, "eventType", "correlationId", payload::jsonb AS envelope FROM shared.outbox ' +
      "WHERE \"eventType\" = $1 AND payload::jsonb #>> '{payload,commissionId}' = $2", [type, line.commission],
  );
  assert.equal(rows.length, 1);
  const [event] = rows;
  const { envelope } = event;
  assert.deepEqual([event.eventType, event.correlationId, envelope.eventType, envelope.eventVersion,
    envelope.organizationId, envelope.correlationId, envelope.payload.organizationId, envelope.payload.trainerId,
    envelope.payload.amount, envelope.payload.currency],
  [type, correlationId, type, 'v1', line.org, correlationId, line.org, line.trainer, line.amount, line.currency]);
  return event;
}

async function bookedCommission(line) {
  return (await query('SELECT *, amount::text FROM "PT_TRAINER_COMMISSIONS" WHERE id = $1', [line.commission]))[0];
}

async function historicalPayout(line) {
  const before = await snapshot();
  const previous = await bookedCommission(line);
  assert.equal(previous.status, 'earned');
  const path = '/v1/pt/commission-payouts';
  const created = await request('POST', path, {
    org: line.org, body: { period_start: '2026-12-01', period_end: '2026-12-01', currency: line.currency },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.total_amount, line.amount);
  const id = created.body.id;
  const processed = await request('POST', path + '/' + id + '/process', { org: line.org });
  assert.equal(processed.status, 200, JSON.stringify(processed.body));
  const detail = await request('GET', path + '/' + id, { org: line.org });
  assert.equal(detail.status, 200, JSON.stringify(detail.body));

  const [run] = await query('SELECT *, total_amount::text FROM "PT_COMMISSION_PAYOUT_RUNS" WHERE id = $1', [id]);
  const items = await query(
    'SELECT *, amount::text, paid_amount::text FROM "PT_COMMISSION_PAYOUT_ITEMS" WHERE payout_run_id = $1', [id],
  );
  assert.equal(items.length, 1);
  const [item] = items;
  assert.deepEqual([run.organization_id, run.currency, run.status, run.total_amount],
    [line.org, line.currency, 'processed', line.amount]);
  assert.deepEqual([item.organization_id, item.currency, item.trainer_commission_id, item.status, item.amount, item.paid_amount],
    [line.org, line.currency, line.commission, 'paid', line.amount, line.amount]);
  assert.deepEqual([detail.body.id, detail.body.total_amount, detail.body.items[0].paid_amount], [id, line.amount, line.amount]);
  const commission = await commissionTransition(line, 'paid', previous);
  const event = await financialEvent(line, 'TrainerCommissionPaid.v1', id);
  assert.equal(event.envelope.payload.payoutRunId, id);
  assert.equal(event.envelope.payload.paidAt, item.paid_at.toISOString());
  assertChanges(before, await snapshot(), {
    [runTable]: [id], [itemTable]: [item.id], [commissionTable]: [line.commission], [outbox]: [event.id],
  });
  return { statuses: [created.status, processed.status, detail.status], run, item, commission, event };
}

async function historicalClawback(line) {
  const before = await snapshot();
  const previous = await bookedCommission(line);
  assert.equal(previous.status, 'earned');
  const response = await request('POST', '/v1/pt/enrollments/' + line.enrollment + '/cancel', {
    org: line.org, body: { reason: 'CUR-11 historical fixture' },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const [enrollment] = await query('SELECT * FROM "PT_PT_ENROLLMENTS" WHERE id = $1', [line.enrollment]);
  assert.deepEqual([enrollment.package_id, enrollment.status], [line.pkg, 'cancelled']);
  const commission = await commissionTransition(line, 'clawed_back', previous);
  const event = await financialEvent(line, 'TrainerCommissionClawedBack.v1', line.enrollment);
  assert.equal(event.envelope.payload.enrollmentId, line.enrollment);
  assertChanges(before, await snapshot(), {
    [enrollmentTable]: [line.enrollment], [commissionTable]: [line.commission], [outbox]: [event.id],
  });
  return { http: response.status, enrollment, commission, event };
}

async function check(id, operation) {
  try {
    results.push({ id, status: 'PASS', evidence: await operation() });
  } catch (error) {
    results.push({ id, status: 'FAIL', message: error.message });
    throw error;
  }
}

async function main() {
  await reader.connect();
  const [connection] = await query(
    "SELECT current_database() AS database, current_setting('server_version') AS version, inet_server_port() AS port",
  );
  assert.equal(connection.database, database);
  assert.match(connection.version, /^16\./);
  assert.equal(connection.port, 5432);
  server = await NestFactory.create(ProbeModule, { logger: false, abortOnError: false });
  server.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await server.listen(0, '127.0.0.1');
  baseUrl = await server.getUrl();
  const [ledger] = await query('SELECT count(*)::int AS count FROM typeorm_migrations');
  assert.equal(ledger.count, 67);
  relations = await discoverRelations();
  await fixtureActor();
  const org = {};
  for (const code of [...supported, ...unsupported]) org[code] = await organization(code);
  const legacyPayout = await historicalFixture(org.JPY, 'JPY', '0.31');
  const legacyClawback = await historicalFixture(org.CHF, 'CHF', '7.45');
  const historicalSnapshot = async () => ({
    packages: await query('SELECT *, price::text FROM "PT_PACKAGES" WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[legacyPayout.pkg, legacyClawback.pkg]]),
    earned: await query('SELECT * FROM shared.outbox WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[legacyPayout.earnedEvent, legacyClawback.earnedEvent]]),
  });
  const historicalBefore = await historicalSnapshot();

  for (const code of supported) {
    await check('explicit-' + code, () => accepted('explicit-' + code, org.USD, code, code));
    await check('inherited-' + code, () => accepted('inherited-' + code, org[code], undefined, code));
  }
  await check('explicit-ascii-normalization', () => accepted('normalized', org.EUR, 'gbp', 'GBP'));
  await check('explicit-overrides-unsupported-default', () => accepted('override', org.KWD, 'AUD', 'AUD'));
  for (const code of unsupported) {
    await check('explicit-refusal-' + code, () => refused('explicit-refusal-' + code, org.USD, code, unsupportedMessage));
    await check('inherited-refusal-' + code, () => refused('inherited-refusal-' + code, org[code], undefined, unsupportedMessage));
  }
  for (const [label, input] of malformed) {
    const lengthMessage = 'currency must be longer than or equal to 3 characters';
    const longMessage = 'currency must be shorter than or equal to 3 characters';
    const messages = label === 'empty' || label === 'short' ? [lengthMessage] :
      label === 'trailing-space' ? [longMessage] :
      label === 'number' ? ['currency must be longer than or equal to 3 and shorter than or equal to 3 characters', 'currency must be a string'] :
      malformedMessage;
    await check('malformed-' + label, () => refused('malformed-' + label, org.USD, input, messages));
  }
  await check('historical-package-read', async () => {
    const service = server.get(PtPackagesService);
    const tenant = server.get(TenantContextService);
    const read = (line) => tenant.runWithContext({ userId: actor, organizationId: line.org }, () => service.findOne(line.pkg));
    const records = await Promise.all([read(legacyPayout), read(legacyClawback)]);
    assert.deepEqual(records.map((pkg) => [pkg.id, pkg.currency]),
      [[legacyPayout.pkg, 'JPY'], [legacyClawback.pkg, 'CHF']]);
    assert.deepEqual(await historicalSnapshot(), historicalBefore);
    return { packages: historicalBefore.packages, ordinaryReadCurrencies: records.map((row) => row.currency) };
  });
  await check('historical-payout', () => historicalPayout(legacyPayout));
  await check('historical-clawback', () => historicalClawback(legacyClawback));
  await check('historical-preservation', async () => {
    const after = await historicalSnapshot();
    assert.deepEqual(after, historicalBefore);
    return { packages: after.packages, originalEarnedEvents: after.earned, unchanged: digest(after) };
  });
  assert.equal(results.length, 33);
  return { connection, ledger, relations: relations.map((row) => row.name) };
}

async function run() {
  let receipt;
  let exitCode = 0;
  try {
    const metadata = await main();
    receipt = { ...metadata, pass: results.length, fail: 0, skip: 0, cases: results };
  } catch (error) {
    console.error(error);
    receipt = { cases: results };
    exitCode = 1;
  } finally {
    if (server) await server.close();
    await reader.end();
  }

  // AppModule's Redis clients can keep an idle socket after Nest closes.
  // Finish writing the receipt before ending this disposable verifier process.
  await new Promise((resolve) => process.stdout.write(JSON.stringify(receipt, null, 2) + '\n', resolve));
  process.exit(exitCode);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
