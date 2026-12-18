// Opt-in PT acceptance checks. The existing gate owns the app, HTTP client,
// scratch connection and teardown. Fixtures use the migrated schema and real logins.
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');

const group = 'pt-acceptance';
const runPath = '/v1/pt/commission-payouts';
const period = { period_start: '2026-12-01', period_end: '2026-12-13', currency: 'INR' };
const permissions = ['delete', 'payout', 'read'];
const tables = {
  enrollment: 'PT_PT_ENROLLMENTS',
  commission: 'PT_TRAINER_COMMISSIONS',
  run: 'PT_COMMISSION_PAYOUT_RUNS',
  item: 'PT_COMMISSION_PAYOUT_ITEMS',
  outbox: 'shared.outbox',
};

async function insert(ctx, table, fields) {
  const columns = Object.keys(fields).map((column) => '"' + column + '"');
  const placeholders = columns.map((_, index) => '$' + (index + 1));
  const [row] = await ctx.queryScratch(
    'INSERT INTO "' + table + '" (' + columns.join(', ') + ') VALUES (' +
      placeholders.join(', ') + ') RETURNING id',
    Object.values(fields),
  );
  return row.id;
}

async function role(ctx, key, grants) {
  const id = await insert(ctx, 'IDENTITY_ROLES', {
    name: 'pt-acceptance-' + key, description: 'Disposable PT HTTP acceptance role',
  });
  for (const action of grants) {
    const rows = await ctx.queryScratch(
      'SELECT id FROM "IDENTITY_PERMISSIONS" WHERE resource = $1 AND action = $2 AND is_active',
      ['pt', action],
    );
    assert.equal(rows.length, 1, 'expected one active migrated PT permission for ' + action);
    await insert(ctx, 'IDENTITY_ROLE_PERMISSIONS', { role_id: id, permission_id: rows[0].id });
  }
  return id;
}

async function makeActor(ctx, call, key, org, tenantRole, globalRole) {
  const email = 'pt-' + key + '-' + ctx.runId + '@example.com';
  const password = 'Gate-' + randomUUID();
  const registered = await call(ctx, {
    method: 'POST', path: '/v1/auth/register',
    body: { email, password, first_name: 'PT', last_name: 'Acceptance' },
  });
  assert.equal(registered.status, 201, 'register fixture ' + key);
  const [user] = await ctx.queryScratch('SELECT id FROM "IDENTITY_USERS" WHERE email = $1 AND is_active', [email]);
  await insert(ctx, 'IDENTITY_USER_ORGANIZATIONS', {
    user_id: user.id, organization_id: org, role_id: tenantRole, is_active: true,
  });
  if (globalRole) await insert(ctx, 'IDENTITY_USER_ROLES', { user_id: user.id, role_id: globalRole });
  const login = await call(ctx, { method: 'POST', path: '/v1/auth/login', body: { email, password } });
  assert.equal(login.status, 200, 'login fixture ' + key);
  assert.equal(typeof login.body?.accessToken, 'string', 'access token for ' + key);
  return { id: user.id, token: login.body.accessToken };
}

async function makeTenant(ctx, label) {
  const org = await insert(ctx, 'TENANCY_ORGANIZATIONS', {
    name: 'PT HTTP acceptance ' + label, timezone: 'UTC', locale: 'en-IN', currency: 'INR',
  });
  const branch = await insert(ctx, 'TENANCY_BRANCHES', {
    organization_id: org, name: 'Synthetic', address: 'Synthetic', phone: '000',
  });
  const member = await insert(ctx, 'MEMBERS_MEMBERS', {
    organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: 1,
    first_name: 'Fixture', last_name: label,
  });
  const trainer = await insert(ctx, 'PT_TRAINERS', {
    organization_id: org, branch_id: branch, first_name: 'Fixture', last_name: label,
  });
  return { org, branch, member, trainer };
}

async function makeLine(ctx, tenant, label, amount, earnedAt, {
  currency = 'INR', enrollmentStatus = 'active', commissionStatus = 'earned',
} = {}) {
  const { org, member, trainer } = tenant;
  const packageId = await insert(ctx, 'PT_PACKAGES', {
    organization_id: org, name: label, session_count: 5, price: '100.00', currency,
  });
  const enrollment = await insert(ctx, tables.enrollment, {
    organization_id: org, member_id: member, package_id: packageId, trainer_id: trainer,
    start_date: '2026-11-01', session_count: 5, sessions_used: enrollmentStatus === 'completed' ? 5 : 2,
    status: enrollmentStatus,
  });
  const commission = await insert(ctx, tables.commission, {
    organization_id: org, pt_enrollment_id: enrollment, trainer_id: trainer, earned_at: earnedAt,
    amount, currency, status: commissionStatus,
  });
  return { org, trainer, enrollment, commission, amount, currency };
}

async function makeFixture(ctx, call) {
  const a = await makeTenant(ctx, 'A');
  const b = await makeTenant(ctx, 'B');
  const grantRoles = {};
  for (const permission of permissions) grantRoles[permission] = await role(ctx, permission, [permission]);
  const empty = await role(ctx, 'empty', []);
  const all = await role(ctx, 'global', permissions);
  const actors = {};
  for (const permission of permissions) {
    actors[permission] = await makeActor(ctx, call, permission, a.org, grantRoles[permission]);
  }
  actors.empty = await makeActor(ctx, call, 'empty', a.org, empty);
  actors.global = await makeActor(ctx, call, 'global', a.org, empty, all);
  actors.nonmember = await makeActor(ctx, call, 'foreign', b.org, all, all);
  const actorIds = Object.values(actors).map((actor) => actor.id);
  const membershipRows = await ctx.queryScratch(
    'SELECT user_id, organization_id, role_id FROM "IDENTITY_USER_ORGANIZATIONS" ' +
      'WHERE user_id = ANY($1::uuid[]) AND is_active', [actorIds],
  );
  assert.deepEqual(
    membershipRows.sort((left, right) => left.user_id.localeCompare(right.user_id)),
    Object.entries(actors).map(([key, actor]) => ({
      user_id: actor.id, organization_id: key === 'nonmember' ? b.org : a.org,
      role_id: key === 'nonmember' ? all : grantRoles[key] ?? empty,
    })).sort((left, right) => left.user_id.localeCompare(right.user_id)),
  );
  const globalRows = await ctx.queryScratch(
    'SELECT user_id, role_id FROM "IDENTITY_USER_ROLES" WHERE user_id = ANY($1::uuid[]) ORDER BY user_id', [actorIds],
  );
  assert.deepEqual(globalRows, [actors.global.id, actors.nonmember.id].sort().map((user_id) => ({ user_id, role_id: all })));
  const grantRows = await ctx.queryScratch(
    'SELECT rp.role_id, p.action FROM "IDENTITY_ROLE_PERMISSIONS" rp ' +
      'JOIN "IDENTITY_PERMISSIONS" p ON p.id = rp.permission_id ' +
      'WHERE rp.role_id = ANY($1::uuid[]) ORDER BY rp.role_id, p.action',
    [[...Object.values(grantRoles), empty, all]],
  );
  assert.deepEqual(grantRows, permissions.flatMap((action) => [
    { role_id: grantRoles[action], action }, { role_id: all, action },
  ]).sort((left, right) => left.role_id.localeCompare(right.role_id) || left.action.localeCompare(right.action)));

  const cancel = await makeLine(ctx, a, 'Cancel', '7.45', '2026-11-30T12:00:00Z');
  const completed = await makeLine(ctx, a, 'Completed', '9.88', '2026-11-30T12:00:00Z', { enrollmentStatus: 'completed' });
  const pay = [
    await makeLine(ctx, a, 'First instant', '0.11', '2026-12-01T00:00:00Z'),
    await makeLine(ctx, a, 'Last instant', '12.34', '2026-12-13T23:59:59.999Z'),
  ];
  await makeLine(ctx, a, 'Before period', '21.01', '2026-11-30T23:59:59.999Z');
  await makeLine(ctx, a, 'After period', '22.02', '2026-12-14T00:00:00Z');
  await makeLine(ctx, a, 'Other currency', '23.03', '2026-12-10T12:00:00Z', { currency: 'USD' });
  await makeLine(ctx, a, 'Prior clawback', '24.04', '2026-12-10T12:00:00Z', {
    enrollmentStatus: 'cancelled', commissionStatus: 'clawed_back',
  });
  const foreign = await makeLine(ctx, b, 'Foreign unreserved match', '31.01', '2026-12-10T12:00:00Z');
  const foreignReserved = await makeLine(ctx, b, 'Foreign pending item', '32.02', '2026-12-10T12:00:00Z');
  const foreignRun = await insert(ctx, tables.run, {
    organization_id: b.org, ...period, total_amount: foreignReserved.amount, created_by: actors.nonmember.id,
  });
  await insert(ctx, tables.item, {
    organization_id: b.org, payout_run_id: foreignRun, trainer_commission_id: foreignReserved.commission,
    trainer_id: b.trainer, amount: foreignReserved.amount, currency: foreignReserved.currency,
  });

  const relations = await ctx.queryScratch(
    "SELECT CASE WHEN n.nspname = 'shared' THEN 'shared.' || c.relname ELSE c.relname END AS name, " +
      'format(\'%I.%I\', n.nspname, c.relname) AS qualified ' +
      'FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace ' +
      "WHERE (n.nspname = 'public' AND c.relname ~ '^(PT_|FINANCE_|V_FINANCE_)' AND c.relkind IN ('r', 'p', 'v', 'm')) " +
      "OR (n.nspname = 'shared' AND c.relname = 'outbox') ORDER BY name",
  );
  for (const table of [...Object.values(tables), 'FINANCE_INVOICES', 'FINANCE_PAYMENTS', 'FINANCE_REFUNDS']) {
    assert.ok(relations.some((row) => row.name === table), 'snapshot relation ' + table);
  }
  const [database] = await ctx.queryScratch(
    "SELECT current_database() AS name, current_setting('server_version') AS postgres, " +
      '(SELECT count(*)::int FROM typeorm_migrations) AS migrations',
  );
  assert.match(database.name, /^gym_gate_/);
  assert.match(database.postgres, /^16\./);
  assert.equal(database.migrations, 67);
  return { a, b, actors, cancel, completed, pay, foreign, foreignRun, relations, database };
}

async function snapshot(ctx) {
  const state = {};
  for (const relation of ctx.ptHttp.relations) {
    const rows = await ctx.queryScratch(
      'SELECT to_jsonb(t)::text AS data FROM ' + relation.qualified + ' t ORDER BY data',
    );
    state[relation.name] = rows.map((row) => row.data);
  }
  return state;
}

function digest(state) {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

function changedRows(before, after, expected) {
  const actual = {};
  for (const [relation, older] of Object.entries(before)) {
    const newer = after[relation];
    if (JSON.stringify(older) === JSON.stringify(newer)) continue;
    assert.ok(Object.hasOwn(expected, relation), 'unexpected changed relation ' + relation);
    const oldValues = new Set(older);
    const newValues = new Set(newer);
    actual[relation] = [...new Set([
      ...older.filter((row) => !newValues.has(row)),
      ...newer.filter((row) => !oldValues.has(row)),
    ].map((row) => JSON.parse(row).id))].sort();
  }
  const sorted = Object.fromEntries(Object.entries(expected).map(([name, ids]) => [name, [...ids].sort()]));
  assert.deepEqual(actual, sorted);
}

function assertResponse(response, status, message) {
  assert.equal(response.status, status, 'observed ' + response.status + ' ' + (response.body?.message ?? ''));
  if (message !== undefined) assert.equal(response.body?.message, message);
  if (status >= 400) {
    assert.equal(response.body?.statusCode, status);
    for (const field of Object.keys(response.body)) {
      assert.ok(['statusCode', 'message', 'error'].includes(field), 'unexpected error field ' + field);
    }
  }
}

async function noEffects(ctx, call, request, status, message) {
  const before = await snapshot(ctx);
  const response = await call(ctx, request);
  const after = await snapshot(ctx);
  assertResponse(response, status, message);
  assert.deepEqual(after, before);
  return { body: response.body, snapshot: digest(after) };
}

function ptRequest(ctx, operation, actor, id) {
  const { a, actors, cancel } = ctx.ptHttp;
  const org = a.org;
  const token = actor === 'absent' ? undefined : actor === 'invalid' ? 'invalid-access-token' : actors[actor].token;
  const common = { org, token };
  switch (operation) {
    case 'cancel': return { ...common, method: 'POST', path: '/v1/pt/enrollments/' + (id ?? cancel.enrollment) + '/cancel', body: { reason: 'PT HTTP acceptance' } };
    case 'create': return { ...common, method: 'POST', path: runPath, body: period };
    case 'process': return { ...common, method: 'POST', path: runPath + '/' + (id ?? ctx.ptAcceptedRun) + '/process' };
    case 'detail': return { ...common, method: 'GET', path: runPath + '/' + (id ?? ctx.ptAcceptedRun) };
    default: throw new Error('Unknown PT operation ' + operation);
  }
}

async function storedRun(ctx, id) {
  const [run] = await ctx.queryScratch(
    'SELECT *, total_amount::text, period_start::text, period_end::text ' +
      'FROM "PT_COMMISSION_PAYOUT_RUNS" WHERE id = $1', [id],
  );
  const items = await ctx.queryScratch(
    'SELECT *, amount::text, paid_amount::text FROM "PT_COMMISSION_PAYOUT_ITEMS" WHERE payout_run_id = $1 ORDER BY trainer_commission_id',
    [id],
  );
  return { run, items };
}

function checkRun(ctx, persisted, status) {
  const { a, actors, pay } = ctx.ptHttp;
  const { run, items } = persisted;
  assert.deepEqual(
    [run.organization_id, run.created_by, run.period_start, run.period_end, run.currency, run.status, run.total_amount],
    [a.org, actors.payout.id, period.period_start, period.period_end, period.currency, status, '12.45'],
  );
  const paid = status === 'processed';
  assert.equal(Boolean(run.processed_at), paid);
  assert.deepEqual(items.map((item) => item.trainer_commission_id), pay.map((line) => line.commission).sort());
  for (const line of pay) {
    const item = items.find((row) => row.trainer_commission_id === line.commission);
    assert.deepEqual(
      [item.organization_id, item.payout_run_id, item.trainer_id, item.currency, item.amount, item.status, item.paid_amount],
      [a.org, run.id, line.trainer, line.currency, line.amount, paid ? 'paid' : 'pending', paid ? line.amount : null],
    );
    assert.equal(item.paid_at?.toISOString() ?? null, run.processed_at?.toISOString() ?? null);
  }
}

async function commission(ctx, id) {
  const [row] = await ctx.queryScratch(
    'SELECT *, amount::text FROM "PT_TRAINER_COMMISSIONS" WHERE id = $1', [id],
  );
  return row;
}

async function commissionEvent(ctx, line, type, correlation, lifecyclePayload) {
  const rows = await ctx.queryScratch(
    'SELECT id, "eventType" AS type, "correlationId" AS correlation, payload::jsonb AS envelope, ' +
      "processed, attempts FROM shared.outbox WHERE payload::jsonb #>> '{payload,commissionId}' = $1",
    [line.commission],
  );
  assert.equal(rows.length, 1);
  const [row] = rows;
  const { envelope } = row;
  assert.deepEqual(
    [row.type, row.correlation, row.processed, row.attempts,
      envelope.eventType, envelope.eventVersion, envelope.organizationId, envelope.correlationId],
    [type, correlation, false, 0, type, 'v1', line.org, correlation],
  );
  assert.match(envelope.eventId, /^[0-9a-f-]{36}$/);
  assert.ok(Number.isFinite(Date.parse(envelope.occurredAt)));
  assert.deepEqual(envelope.payload, {
    commissionId: line.commission, trainerId: line.trainer, organizationId: line.org,
    amount: line.amount, currency: line.currency, ...lifecyclePayload(envelope.payload),
  });
  return { row: row.id, envelope };
}

module.exports = function registerPtAcceptance({ check, call, verdict }) {
  function add(id, title, run, options = {}) {
    check({
      id: 'pt-http-' + id, group, title, requires: ['ptHttp', 'ptAcceptedRun'], ...options,
      run: async (ctx) => {
        const { evidence, values } = await run(ctx);
        return verdict(true, JSON.stringify(evidence), values);
      },
    });
  }

  add('fixture', 'migrated database, isolated tenants, single-action grants and real logins', async (ctx) => {
    const fixture = await makeFixture(ctx, call);
    return {
      evidence: { ...fixture.database, tenantA: fixture.a.org, tenantB: fixture.b.org,
        actors: Object.keys(fixture.actors), relations: fixture.relations.map((row) => row.name),
        inScope: fixture.pay, foreignUnreserved: fixture.foreign, foreignPendingRun: fixture.foreignRun },
      values: { ptHttp: fixture },
    };
  }, { requires: [], provides: ['ptHttp'], fatal: true });

  add('create', 'payout-only actor creates populated, correctly scoped run', async (ctx) => {
    const before = await snapshot(ctx);
    const response = await call(ctx, ptRequest(ctx, 'create', 'payout'));
    assertResponse(response, 201);
    const id = response.body?.id;
    assert.match(id, /^[0-9a-f-]{36}$/);
    const persisted = await storedRun(ctx, id);
    checkRun(ctx, persisted, 'pending');
    assert.equal(response.body.total_amount, persisted.run.total_amount);
    changedRows(before, await snapshot(ctx), {
      [tables.run]: [id], [tables.item]: persisted.items.map((item) => item.id),
    });
    return { evidence: { http: response.status, ...persisted }, values: { ptAcceptedRun: id } };
  }, { requires: ['ptHttp'], provides: ['ptAcceptedRun'] });

  const operations = { cancel: 'delete', create: 'payout', process: 'payout', detail: 'read' };
  for (const [operation, permission] of Object.entries(operations)) {
    const missing = 'Missing permission pt:' + permission;
    const scenarios = [
      ['absent', 401, 'Missing or malformed Authorization header'],
      ['invalid', 401, 'Invalid or expired token'],
      ['nonmember', 403, 'Access to this organization is not allowed'],
      ['empty', 403, missing], ['global', 403, missing],
      ...permissions.filter((grant) => grant !== permission).map((grant) => [grant, 403, missing]),
    ];
    for (const [actor, status, message] of scenarios) {
      add(operation + '-' + actor, operation + ' denies ' + actor + ' without data changes', async (ctx) => ({
        evidence: await noEffects(ctx, call, ptRequest(ctx, operation, actor), status, message),
      }));
    }
  }

  for (const operation of ['cancel', 'process', 'detail']) {
    add(operation + '-foreign', operation + ' foreign and missing IDs give identical scoped 404', async (ctx) => {
      const permission = operations[operation];
      const foreignId = operation === 'cancel' ? ctx.ptHttp.foreign.enrollment : ctx.ptHttp.foreignRun;
      const message = operation === 'cancel' ? 'PTEnrollment not found' : 'Commission payout run not found';
      const foreign = await noEffects(ctx, call, ptRequest(ctx, operation, permission, foreignId), 404, message);
      const missing = await noEffects(ctx, call, ptRequest(ctx, operation, permission, randomUUID()), 404, message);
      assert.deepEqual(foreign, missing);
      return { evidence: { foreign, missing } };
    });
  }

  add('cancel', 'delete-only actor cancels and commits one exact clawback', async (ctx) => {
    const line = ctx.ptHttp.cancel;
    const before = await snapshot(ctx);
    const original = await commission(ctx, line.commission);
    assert.deepEqual([original.status, original.amount], ['earned', line.amount]);
    const response = await call(ctx, ptRequest(ctx, 'cancel', 'delete'));
    assertResponse(response, 200);
    const [enrollment] = await ctx.queryScratch('SELECT * FROM "PT_PT_ENROLLMENTS" WHERE id = $1', [line.enrollment]);
    const retained = await commission(ctx, line.commission);
    assert.deepEqual([response.body?.id, response.body?.status, enrollment.organization_id, enrollment.status],
      [line.enrollment, 'cancelled', line.org, 'cancelled']);
    assert.deepEqual(
      [retained.organization_id, retained.pt_enrollment_id, retained.trainer_id, retained.status, retained.amount, retained.currency],
      [line.org, line.enrollment, line.trainer, 'clawed_back', line.amount, line.currency],
    );
    const event = await commissionEvent(ctx, line, 'TrainerCommissionClawedBack.v1', line.enrollment, (payload) => {
      assert.ok(Number.isFinite(Date.parse(payload.clawedBackAt)));
      return { enrollmentId: line.enrollment, reason: 'PT HTTP acceptance', clawedBackAt: payload.clawedBackAt };
    });
    changedRows(before, await snapshot(ctx), {
      [tables.enrollment]: [line.enrollment], [tables.commission]: [line.commission], [tables.outbox]: [event.row],
    });
    return { evidence: { http: response.status, enrollment, commission: retained, event } };
  });

  add('cancel-completed', 'completed enrollment refuses cancellation with zero changes', async (ctx) => ({
    evidence: await noEffects(ctx, call, ptRequest(ctx, 'cancel', 'delete', ctx.ptHttp.completed.enrollment),
      409, 'PTEnrollment is completed and cannot be cancelled'),
  }));

  add('cancel-repeat', 'duplicate cancellation commits no additional writes or events', async (ctx) => ({
    evidence: await noEffects(ctx, call, ptRequest(ctx, 'cancel', 'delete'), 409, 'PTEnrollment is already cancelled'),
  }));

  add('process', 'payout-only actor processes booked amounts and emits one paid event per item', async (ctx) => {
    const id = ctx.ptAcceptedRun;
    const before = await snapshot(ctx);
    const pending = await storedRun(ctx, id);
    checkRun(ctx, pending, 'pending');
    for (const line of ctx.ptHttp.pay) assert.equal((await commission(ctx, line.commission)).status, 'earned');
    const response = await call(ctx, ptRequest(ctx, 'process', 'payout'));
    assertResponse(response, 200);
    const processed = await storedRun(ctx, id);
    checkRun(ctx, processed, 'processed');
    assert.deepEqual([response.body?.id, response.body?.status, response.body?.total_amount],
      [id, 'processed', processed.run.total_amount]);
    const [totals] = await ctx.queryScratch(
      'SELECT sum(c.amount)::text AS booked, sum(i.amount)::text AS snapshot, sum(i.paid_amount)::text AS paid ' +
        'FROM "PT_COMMISSION_PAYOUT_ITEMS" i JOIN "PT_TRAINER_COMMISSIONS" c ' +
        'ON c.id = i.trainer_commission_id AND c.organization_id = i.organization_id WHERE i.payout_run_id = $1',
      [id],
    );
    assert.deepEqual(totals, { booked: '12.45', snapshot: '12.45', paid: '12.45' });
    const events = [];
    const commissions = [];
    for (const line of ctx.ptHttp.pay) {
      const stored = await commission(ctx, line.commission);
      assert.deepEqual([stored.status, stored.amount, stored.currency, stored.organization_id],
        ['paid', line.amount, line.currency, line.org]);
      commissions.push(stored);
      events.push(await commissionEvent(ctx, line, 'TrainerCommissionPaid.v1', id, () => ({
        payoutRunId: id, paidAt: processed.run.processed_at.toISOString(),
      })));
    }
    changedRows(before, await snapshot(ctx), {
      [tables.run]: [id], [tables.item]: processed.items.map((item) => item.id),
      [tables.commission]: commissions.map((row) => row.id), [tables.outbox]: events.map((event) => event.row),
    });
    return { evidence: { http: response.status, ...processed, totals, commissions, events } };
  });

  add('process-repeat', 'duplicate processing commits no additional writes or events', async (ctx) => ({
    evidence: await noEffects(ctx, call, ptRequest(ctx, 'process', 'payout'), 409, 'Commission payout run is not pending'),
  }));

  add('detail', 'read-only actor sees processed run and paid items without writes', async (ctx) => {
    const before = await snapshot(ctx);
    const response = await call(ctx, ptRequest(ctx, 'detail', 'read'));
    assertResponse(response, 200);
    const run = response.body;
    const items = run?.items;
    assert.ok(Array.isArray(items));
    const view = { run: { ...run, processed_at: new Date(run.processed_at) },
      items: items.map((item) => ({ ...item, paid_at: new Date(item.paid_at) }))
        .sort((left, right) => left.trainer_commission_id.localeCompare(right.trainer_commission_id)) };
    checkRun(ctx, view, 'processed');
    assert.equal(run.id, ctx.ptAcceptedRun);
    const after = await snapshot(ctx);
    assert.deepEqual(after, before);
    return { evidence: { http: response.status, detail: response.body, snapshot: digest(after) } };
  });
};
