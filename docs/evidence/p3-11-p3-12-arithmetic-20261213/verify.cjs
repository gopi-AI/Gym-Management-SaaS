'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { realpathSync } = require('node:fs');
const { resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('pg');

const root = resolve(__dirname, '../../..');
const socketDirectory = process.env.PT_VERIFY_SOCKET ?? '.verification-pg16';
assert.ok(['.verification-pg16', '.verification-p3pg'].includes(socketDirectory));
const socket = resolve(root, socketDirectory);
assert.equal(realpathSync(socket), socket);
const database = process.env.PT_VERIFY_DATABASE ?? 'pt_commission_synthetic';
assert.match(database, /^pt_commission_synthetic(_review)?$/);
const port = socketDirectory === '.verification-pg16' ? 5432 : 56131;
const connection = { host: socket, port, database, user: 'pt_verify', password: 'unused' };
Object.assign(process.env, {
  DB_HOST: connection.host, DB_PORT: String(connection.port), DB_DATABASE: connection.database,
  DB_USERNAME: connection.user, DB_PASSWORD: connection.password,
});
const load = path => require(resolve(root, 'src', path));
const { AppDataSource: app } = load('data-source');
const { Branch } = load('tenancy/entities/branch.entity');
const { TenantContextService } = load('shared/tenant/tenant-context.service');
const { OutboxEntity } = load('shared/outbox/outbox.entity');
const { OutboxService } = load('shared/outbox/outbox.service');
const { PtEnrollmentsService } = load('pt/services/pt-enrollments.service');
const { CommissionPayoutsService } = load('pt/services/commission-payouts.service');
const { PtEnrollmentsController } = load('pt/controllers/pt-enrollments.controller');
const { CommissionPayoutsController } = load('pt/controllers/commission-payouts.controller');
const { MembersService } = load('members/services/members.service');
const { Member } = load('members/entities/member.entity');
const { MemberProfile } = load('members/entities/member-profile.entity');
const { PTEnrollment } = load('pt/entities/pt-enrollment.entity');
const { PTPackage } = load('pt/entities/pt-package.entity');
const { PersonalTrainer } = load('pt/entities/personal-trainer.entity');
const { CommissionPayoutRun } = load('pt/entities/commission-payout-run.entity');
const { CommissionPayoutItem } = load('pt/entities/commission-payout-item.entity');

const client = name => new Client({ ...connection, application_name: name });
const reader = client('pt_verify_reader');
const control = client('pt_verify_control');
const query = async (sql, params) => (await reader.query(sql, params)).rows;
const report = (kind, detail) => console.log(JSON.stringify({kind, ...detail}));
const repo = entity => app.getRepository(entity);
const tenant = new TenantContextService(undefined, repo(Branch));
const outbox = new OutboxService(repo(OutboxEntity));
const members = new MembersService(repo(Member), repo(MemberProfile), app, undefined, tenant, outbox);
const enrollmentService = new PtEnrollmentsService(
  repo(PTEnrollment), repo(PTPackage), repo(PersonalTrainer), app, tenant, outbox, members,
);
const enrollments = new PtEnrollmentsController(enrollmentService);
const payouts = new CommissionPayoutsController(new CommissionPayoutsService(
  repo(CommissionPayoutRun), repo(CommissionPayoutItem), app, tenant, outbox,
));
const as = (fixture, callback) => tenant.runWithContext(
  { organizationId: fixture.org, userId: fixture.user }, callback,
);
const period = { period_start: '2026-12-01', period_end: '2026-12-13', currency: 'INR' };
const cancel = (f, line = f.lines[0]) => as(f, () => enrollments.cancel(line.enrollment, { reason: ' synthetic cancellation ' }));
const create = (f, dto = period) => as(f, () => payouts.create(dto));
const processRun = (f, id) => as(f, () => payouts.process(id));
const findRun = (f, id) => as(f, () => payouts.findOne(id));

async function insert(table, values) {
  const names = Object.keys(values).map(key => '"' + key + '"').join(',');
  const parameters = Object.keys(values).map((_, index) => '$' + (index + 1)).join(',');
  return (await query('INSERT INTO "' + table + '" (' + names + ') VALUES (' +
    parameters + ') RETURNING id', Object.values(values)))[0].id;
}

async function fixture(label, entries = [{amount: '12.34', used: 2}]) {
  const org = await insert('TENANCY_ORGANIZATIONS', { name: 'PT verify ' + label, timezone: 'UTC', locale: 'en-IN', currency: 'INR' });
  const user = await insert('IDENTITY_USERS', { email: randomUUID() + '@example.invalid', password_hash: 'synthetic-unusable', first_name: 'Fixture', last_name: 'Operator' });
  const branch = await insert('TENANCY_BRANCHES', { organization_id: org, name: 'Synthetic', address: 'Synthetic', phone: '000' });
  const member = await insert('MEMBERS_MEMBERS', { organization_id: org, branch_id: branch, global_uuid: randomUUID(), local_id: 1, first_name: 'Fixture', last_name: 'Member' });
  const trainer = await insert('PT_TRAINERS', { organization_id: org, branch_id: branch, first_name: 'Fixture', last_name: 'Trainer' });
  const lines = [];
  for (const [index, entry] of entries.entries()) {
    const { amount, used = 0, currency = 'INR', earned = '2026-12-' + String(2 + index).padStart(2, '0') + 'T12:00:00Z' } = entry;
    const pkg = await insert('PT_PACKAGES', { organization_id: org, name: 'Fixture ' + index, session_count: 5, price: '100.00', currency });
    const enrollment = await insert('PT_PT_ENROLLMENTS', { organization_id: org, member_id: member, package_id: pkg, trainer_id: trainer, start_date: '2026-12-01', session_count: 5, sessions_used: used });
    const commission = await insert('PT_TRAINER_COMMISSIONS', { organization_id: org, pt_enrollment_id: enrollment, trainer_id: trainer, amount, currency, earned_at: earned });
    lines.push({ enrollment, commission, amount, currency, used });
  }
  return { org, user, member, branch, trainer, lines };
}

async function state(f) {
  const output = {};
  const tables = {enrollments: 'PT_PT_ENROLLMENTS', commissions: 'PT_TRAINER_COMMISSIONS',
    runs: 'PT_COMMISSION_PAYOUT_RUNS', items: 'PT_COMMISSION_PAYOUT_ITEMS'};
  for (const [key, table] of Object.entries(tables)) {
    output[key] = (await query('SELECT to_jsonb(t) AS row FROM "' + table + '" t WHERE organization_id=$1 ORDER BY id', [f.org])).map(r => r.row);
  }
  output.events = await query(`SELECT id, "eventType" AS type, "correlationId" AS correlation, payload::jsonb AS envelope,
      processed, attempts FROM shared.outbox WHERE payload::jsonb->>'organizationId'=$1 ORDER BY id`, [f.org]);
  return output;
}

const byId = (rows, id) => rows.find(row => row.id === id);
const itemFor = (s, line) => s.items.find(row => row.trainer_commission_id === line.commission);
const eventFor = (s, line) => s.events.filter(row => row.envelope.payload.commissionId === line.commission);
function assertLine(s, f, line, status, itemStatus, runId) {
  const enrollment = byId(s.enrollments, line.enrollment);
  const commission = byId(s.commissions, line.commission);
  assert.equal(s.commissions.filter(r => r.pt_enrollment_id === line.enrollment).length, 1);
  assert.deepEqual([enrollment.organization_id, enrollment.sessions_used, enrollment.status],
    [f.org, line.used, status === 'clawed_back' ? 'cancelled' : 'active']);
  assert.deepEqual([commission.organization_id, commission.trainer_id, commission.currency, commission.amount, commission.status],
    [f.org, f.trainer, line.currency, Number(line.amount), status]);
  const matching = s.items.filter(row => row.trainer_commission_id === line.commission);
  assert.equal(matching.length, itemStatus ? 1 : 0);
  const item = itemFor(s, line);
  if (itemStatus) {
    assert.deepEqual([
      item.organization_id, item.payout_run_id, item.trainer_id, item.amount, item.currency, item.status, item.paid_amount,
    ], [f.org, runId, f.trainer, Number(line.amount), line.currency, itemStatus, itemStatus === 'paid' ? Number(line.amount) : null]);
    const run = byId(s.runs, runId);
    assert.equal(item.paid_at, itemStatus === 'paid' ? run.processed_at : null);
  }
  const events = eventFor(s, line);
  assert.equal(events.length, status === 'earned' ? 0 : 1);
  if (status === 'earned') return;
  const [event] = events;
  const expectedType = status === 'paid' ? 'TrainerCommissionPaid.v1' : 'TrainerCommissionClawedBack.v1';
  const correlation = status === 'paid' ? runId : line.enrollment;
  const envelope = event.envelope;
  assert.deepEqual([event.type, event.correlation, event.processed, event.attempts,
    envelope.eventType, envelope.eventVersion, envelope.organizationId, envelope.correlationId],
    [expectedType, correlation, false, 0, expectedType, 'v1', f.org, correlation]);
  assert.match(envelope.eventId, /^[0-9a-f-]{36}$/);
  assert.ok(Number.isFinite(Date.parse(envelope.occurredAt)));
  const commonPayload = { commissionId: line.commission, trainerId: f.trainer, organizationId: f.org, amount: line.amount, currency: line.currency };
  if (status === 'paid') {
    assert.deepEqual(envelope.payload, { ...commonPayload, payoutRunId: runId, paidAt: new Date(item.paid_at).toISOString() });
  } else {
    assert.ok(Number.isFinite(Date.parse(envelope.payload.clawedBackAt)));
    assert.deepEqual(envelope.payload, { ...commonPayload, enrollmentId: line.enrollment, reason: 'synthetic cancellation', clawedBackAt: envelope.payload.clawedBackAt });
  }
}

function assertRun(s, f, id, status, amount) {
  const run = byId(s.runs, id);
  assert.deepEqual([run.organization_id, run.created_by, run.status, run.total_amount, run.currency, run.period_start, run.period_end],
    [f.org, f.user, status, Number(amount), 'INR', period.period_start, period.period_end]);
  assert.equal(Boolean(run.processed_at), status === 'processed');
}
async function assertReconciled(f, run, expected) {
  const [row] = await query(`SELECT r.total_amount::text AS persisted_total,
      coalesce(sum(CASE WHEN r.status='pending' THEN i.amount ELSE i.paid_amount END), 0)::numeric(15,2)::text AS item_total,
      count(i.id)::int AS items FROM "PT_COMMISSION_PAYOUT_RUNS" r
      LEFT JOIN "PT_COMMISSION_PAYOUT_ITEMS" i ON i.payout_run_id=r.id AND i.organization_id=r.organization_id
      WHERE r.organization_id=$1 AND r.id=$2 GROUP BY r.id`, [f.org, run]);
  assert.deepEqual(row, { persisted_total: expected.amount, item_total: expected.amount, items: expected.items });
  return row;
}

const lockKey = 6121311;
async function installControls() {
  await reader.query(`
    CREATE SCHEMA pt_verify_fixture;
    CREATE TABLE pt_verify_fixture.control (hook text PRIMARY KEY, org text NOT NULL, mode text NOT NULL);
    CREATE FUNCTION pt_verify_fixture.on_write() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target_org text; control_hook text; operation text; in_tx jsonb;
    BEGIN
      control_hook := TG_ARGV[0];
      IF control_hook = 'outbox' THEN
        IF NEW."eventType" NOT IN ('TrainerCommissionClawedBack.v1', 'TrainerCommissionPaid.v1') THEN RETURN NEW; END IF;
        target_org := NEW.payload::jsonb->>'organizationId';
      ELSE
        target_org := NEW.organization_id::text;
      END IF;
      SELECT c.mode INTO operation FROM pt_verify_fixture.control c WHERE c.hook = control_hook AND c.org = target_org;
      IF operation = 'gate' THEN
        PERFORM pg_advisory_xact_lock(${lockKey});
      ELSIF operation = 'fault' THEN
        SELECT jsonb_build_object(
          'cancelled', (SELECT count(*) FROM "PT_PT_ENROLLMENTS" WHERE organization_id::text=target_org AND status='cancelled'),
          'clawed_back', (SELECT count(*) FROM "PT_TRAINER_COMMISSIONS" WHERE organization_id::text=target_org AND status='clawed_back'),
          'paid', (SELECT count(*) FROM "PT_TRAINER_COMMISSIONS" WHERE organization_id::text=target_org AND status='paid'),
          'runs', (SELECT count(*) FROM "PT_COMMISSION_PAYOUT_RUNS" WHERE organization_id::text=target_org),
          'processed_runs', (SELECT count(*) FROM "PT_COMMISSION_PAYOUT_RUNS" WHERE organization_id::text=target_org AND status='processed'),
          'items', (SELECT count(*) FROM "PT_COMMISSION_PAYOUT_ITEMS" WHERE organization_id::text=target_org),
          'paid_items', (SELECT count(*) FROM "PT_COMMISSION_PAYOUT_ITEMS" WHERE organization_id::text=target_org AND status='paid'),
          'events', (SELECT count(*) FROM shared.outbox WHERE payload::jsonb->>'organizationId'=target_org))
        INTO in_tx;
        RAISE EXCEPTION USING MESSAGE = 'PT verification fault at ' || control_hook, DETAIL = in_tx::text, ERRCODE = 'P0001';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER pt_verify_outbox AFTER INSERT ON shared.outbox FOR EACH ROW EXECUTE FUNCTION pt_verify_fixture.on_write('outbox');
    CREATE TRIGGER pt_verify_item AFTER INSERT ON "PT_COMMISSION_PAYOUT_ITEMS" FOR EACH ROW EXECUTE FUNCTION pt_verify_fixture.on_write('item');
    CREATE TRIGGER pt_verify_run AFTER UPDATE ON "PT_COMMISSION_PAYOUT_RUNS" FOR EACH ROW EXECUTE FUNCTION pt_verify_fixture.on_write('run');
  `);
}
const chooseHook = (hook, f, mode) => query('INSERT INTO pt_verify_fixture.control VALUES ($1, $2, $3)', [hook, f.org, mode]);
const clearHook = hook => query('DELETE FROM pt_verify_fixture.control WHERE hook=$1', [hook]);
const settle = promise => promise.then(value => ({value}), error => ({error}));
function success(outcome) {
  if (outcome.error) throw outcome.error;
  return outcome.value;
}
function rejected(outcome, status, pattern) {
  assert.equal(outcome.error?.getStatus?.(), status, outcome.error?.stack);
  if (pattern) assert.match(outcome.error.message, pattern);
}
async function waitForBlocker(blocker, sqlPattern) {
  const deadline = Date.now() + 8000;
  do {
    const rows = await query(`SELECT pid, backend_xid::text AS xid, xact_start, wait_event_type, wait_event, query,
        pg_blocking_pids(pid) AS blockers FROM pg_stat_activity
        WHERE datname=current_database() AND $1::int=ANY(pg_blocking_pids(pid)) ORDER BY pid`, [blocker]);
    const matching = rows.find(row => sqlPattern.test(row.query));
    if (matching) return matching;
    await delay(20);
  } while (Date.now() < deadline);
  throw new Error('Did not observe PostgreSQL blocker ' + blocker + ' for ' + sqlPattern);
}

async function race(f, hook, firstOperation, firstSql, secondOperation, secondSql, observe) {
  await chooseHook(hook, f, 'gate');
  await control.query('SELECT pg_advisory_lock($1)', [lockKey]);
  const first = settle(firstOperation());
  let second;
  try {
    const holder = await waitForBlocker(control.processID, firstSql);
    assert.equal(holder.wait_event_type, 'Lock');
    assert.equal(holder.wait_event, 'advisory');
    assert.ok(holder.xid);
    assert.ok(holder.xact_start);
    second = settle(secondOperation());
    const waiter = await waitForBlocker(holder.pid, secondSql);
    assert.equal(waiter.wait_event_type, 'Lock');
    assert.notEqual(waiter.pid, holder.pid);
    assert.notEqual(waiter.pid, reader.processID);
    assert.ok(waiter.xact_start);
    assert.notEqual(waiter.xid, holder.xid);
    report('lock-proof', {observer: reader.processID, gate: control.processID, holder, waiter});
    await observe?.();
  } finally {
    const released = await control.query('SELECT pg_advisory_unlock($1) AS unlocked', [lockKey]);
    assert.equal(released.rows[0].unlocked, true);
    await Promise.all([first, second]);
    await clearHook(hook);
  }
  return [await first, await second];
}

async function fault(f, hook, operation, expected) {
  const before = await state(f);
  await chooseHook(hook, f, 'fault');
  try {
    const {error} = await settle(operation());
    assert.equal(error?.driverError?.code, 'P0001', error?.stack);
    assert.equal(error.message, 'PT verification fault at ' + hook);
    const inTransaction = JSON.parse(error.driverError.detail);
    assert.deepEqual(inTransaction, expected);
    const after = await state(f);
    assert.deepEqual(after, before);
    report('rollback-proof', {hook, sqlstate: error.driverError.code, inTransaction, before, after});
  } finally {
    await clearHook(hook);
  }
}

const outboxInsert = /INSERT INTO "shared"\."outbox"/;
const runLock = /PT_COMMISSION_PAYOUT_RUNS.*FOR UPDATE/;
const enrollmentLock = /PT_PT_ENROLLMENTS.*FOR UPDATE/;
const commissionLock = /PT_TRAINER_COMMISSIONS.*FOR UPDATE/;
const cases = {};
cases['cancel-first'] = async () => {
  const f = await fixture('cancel-first', [{amount: '12.34', used: 2}, {amount: '0.67'}]);
  const run = await create(f);
  const before = await state(f);
  assertRun(before, f, run.id, 'pending', '13.01');
  assertLine(before, f, f.lines[0], 'earned', 'pending', run.id);
  assertLine(before, f, f.lines[1], 'earned', 'pending', run.id);
  await assertReconciled(f, run.id, {amount: '13.01', items: 2});
  const [cancelOutcome, processOutcome] = await race(f, 'outbox',
    () => cancel(f), outboxInsert, () => processRun(f, run.id), commissionLock,
    async () => assert.deepEqual(await state(f), before));
  success(cancelOutcome);
  success(processOutcome);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'clawed_back', 'skipped', run.id);
  assertLine(after, f, f.lines[1], 'paid', 'paid', run.id);
  assertRun(after, f, run.id, 'processed', '0.67');
  assert.equal(after.events.length, 2);
  return {after, reconciliation: await assertReconciled(f, run.id, {amount: '0.67', items: 2})};
};
cases['payout-first'] = async () => {
  const f = await fixture('payout-first');
  const run = await create(f);
  const before = await state(f);
  const [processOutcome, cancelOutcome] = await race(f, 'outbox',
    () => processRun(f, run.id), outboxInsert, () => cancel(f), commissionLock,
    async () => assert.deepEqual(await state(f), before));
  success(processOutcome);
  rejected(cancelOutcome, 409, /'paid'/);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'paid', 'paid', run.id);
  assertRun(after, f, run.id, 'processed', '12.34');
  assert.equal(after.events.length, 1);
  return {cancelResponse: 409, after, reconciliation: await assertReconciled(f, run.id, {amount: '12.34', items: 1})};
};
cases['cancel-rollback-retry'] = async () => {
  const f = await fixture('cancel-rollback');
  await fault(f, 'outbox', () => cancel(f), {cancelled: 1, clawed_back: 1, paid: 0, runs: 0, processed_runs: 0, items: 0, paid_items: 0, events: 1});
  await cancel(f);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'clawed_back');
  assert.equal(after.events.length, 1);
  assert.equal(after.runs.length, 0);
  return {after};
};
cases['payout-rollback-retry'] = async () => {
  const f = await fixture('payout-rollback', [{amount: '12.34'}, {amount: '0.67'}]);
  const run = await create(f);
  const before = await state(f);
  assertRun(before, f, run.id, 'pending', '13.01');
  await fault(f, 'run', () => processRun(f, run.id), {cancelled: 0, clawed_back: 0, paid: 2, runs: 1, processed_runs: 1, items: 2, paid_items: 2, events: 2});
  await processRun(f, run.id);
  const after = await state(f);
  assertRun(after, f, run.id, 'processed', '13.01');
  for (const line of f.lines) assertLine(after, f, line, 'paid', 'paid', run.id);
  assert.equal(after.events.length, 2);
  return {after, reconciliation: await assertReconciled(f, run.id, {amount: '13.01', items: 2})};
};
cases['create-rollback-retry'] = async () => {
  const f = await fixture('create-rollback');
  await fault(f, 'item', () => create(f), {cancelled: 0, clawed_back: 0, paid: 0, runs: 1, processed_runs: 0, items: 1, paid_items: 0, events: 0});
  const run = await create(f);
  const after = await state(f);
  assertRun(after, f, run.id, 'pending', '12.34');
  assertLine(after, f, f.lines[0], 'earned', 'pending', run.id);
  assert.equal(after.events.length, 0);
  assert.equal(after.runs.length, 1);
  return {after, reconciliation: await assertReconciled(f, run.id, {amount: '12.34', items: 1})};
};
cases['duplicate-cancel'] = async () => {
  const f = await fixture('duplicate-cancel');
  const [first, second] = await race(f, 'outbox', () => cancel(f), outboxInsert, () => cancel(f), enrollmentLock);
  success(first);
  rejected(second, 409, /already cancelled/);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'clawed_back');
  assert.equal(after.events.length, 1);
  rejected(await settle(cancel(f)), 409, /already cancelled/);
  assert.deepEqual(await state(f), after);
  return {duplicateResponses: [409, 409], after};
};
cases['duplicate-process'] = async () => {
  const f = await fixture('duplicate-process');
  const run = await create(f);
  const [first, second] = await race(f, 'outbox',
    () => processRun(f, run.id), outboxInsert, () => processRun(f, run.id), runLock);
  success(first);
  rejected(second, 409, /not pending/);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'paid', 'paid', run.id);
  assertRun(after, f, run.id, 'processed', '12.34');
  assert.equal(after.events.length, 1);
  rejected(await settle(processRun(f, run.id)), 409, /not pending/);
  assert.deepEqual(await state(f), after);
  return {duplicateResponses: [409, 409], after, reconciliation: await assertReconciled(f, run.id, {amount: '12.34', items: 1})};
};
cases['duplicate-create'] = async () => {
  const f = await fixture('duplicate-create');
  const [first, second] = await race(f, 'item',
    () => create(f), /INSERT INTO "PT_COMMISSION_PAYOUT_ITEMS"/, () => create(f), commissionLock);
  const run = success(first);
  rejected(second, 409, /already reserved by a concurrent payout run/);
  const afterRace = await state(f);
  assert.equal(afterRace.runs.length, 1);
  assert.equal(afterRace.items.length, 1);
  assertLine(afterRace, f, f.lines[0], 'earned', 'pending', run.id);
  assertRun(afterRace, f, run.id, 'pending', '12.34');
  const replay = await create(f);
  const after = await state(f);
  assert.notEqual(replay.id, run.id);
  assert.equal(after.runs.length, 2);
  assertRun(after, f, replay.id, 'pending', '0.00');
  assert.deepEqual(after.items, afterRace.items);
  assert.deepEqual(after.events, afterRace.events);
  return {raceLoserResponse: 409, afterRace, after,
    originalReconciliation: await assertReconciled(f, run.id, {amount: '12.34', items: 1}),
    replayReconciliation: await assertReconciled(f, replay.id, {amount: '0.00', items: 0})};
};
cases['cancel-during-snapshot'] = async () => {
  const f = await fixture('cancel-during-snapshot');
  const [first, second] = await race(f, 'outbox', () => cancel(f), outboxInsert, () => create(f), commissionLock);
  success(first);
  rejected(second, 409, /eligibility changed/);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'clawed_back');
  assert.equal(after.runs.length, 0);
  assert.equal(after.events.length, 1);
  return {createResponse: 409, after};
};
cases['tenant-currency-period'] = async () => {
  const f = await fixture('authorized', [{amount: '12.34', earned: '2026-12-13T23:59:59.999Z'},
    {amount: '9.99', currency: 'USD'}, {amount: '2.22', earned: '2026-12-14T00:00:00Z'}]);
  const other = await fixture('other', [{amount: '77.77'}]);
  const otherRun = await create(other);
  const before = await state(other);
  rejected(await settle(cancel(f, other.lines[0])), 404, /PTEnrollment not found/);
  rejected(await settle(findRun(f, otherRun.id)), 404, /payout run not found/);
  rejected(await settle(processRun(f, otherRun.id)), 404, /payout run not found/);
  rejected(await settle(create(f, {period_start: period.period_start, period_end: period.period_end})), 400, /multiple currencies/);
  const run = await create(f);
  const found = await findRun(f, run.id);
  assert.deepEqual(found.items.map(item => item.trainer_commission_id), [f.lines[0].commission]);
  rejected(await settle(processRun(other, run.id)), 404, /payout run not found/);
  await processRun(f, run.id);
  const after = await state(f);
  assertLine(after, f, f.lines[0], 'paid', 'paid', run.id);
  assertLine(after, f, f.lines[1], 'earned');
  assertLine(after, f, f.lines[2], 'earned');
  assert.equal(after.runs.length, 1);
  assert.equal(after.events.length, 1);
  assertRun(after, f, run.id, 'processed', '12.34');
  assert.deepEqual(await state(other), before);
  return {foreignResponses: [404, 404, 404, 404], mixedCurrencyResponse: 400,
    after, otherBefore: before, otherAfter: await state(other),
    reconciliation: await assertReconciled(f, run.id, {amount: '12.34', items: 1})};
};

cases['precision-corrected'] = async () => {
  const f = await fixture('precision-comparison', []);
  const samples = [
    { price: '0.35', percent: '90.00' },
    { price: '0.36', percent: '87.50' },
  ];
  const amounts = [];
  for (const [index, sample] of samples.entries()) {
    const pkg = await insert('PT_PACKAGES', {organization_id: f.org, name: 'Exact product ' + index,
      session_count: 5, price: sample.price, currency: 'INR', commission_percent: sample.percent});
    const enrollment = await as(f, () => enrollmentService.create({
      member_id: f.member, package_id: pkg, trainer_id: f.trainer, start_date: period.period_start,
    }));
    const [row] = await query(`SELECT c.id AS commission, c.amount::text AS booked, c.currency,
      c.earned_at::date::text AS earned_date, (p.price * p.commission_percent / 100)::numeric(18,6)::text AS exact,
      round(p.price * p.commission_percent / 100, 2)::text AS exact_rounded
      FROM "PT_TRAINER_COMMISSIONS" c JOIN "PT_PT_ENROLLMENTS" e ON c.pt_enrollment_id=e.id
      JOIN "PT_PACKAGES" p ON e.package_id=p.id WHERE c.organization_id=$1 AND c.pt_enrollment_id=$2`, [f.org, enrollment.id]);
    amounts.push({ ...sample, ...row });
  }
  assert.deepEqual(amounts.map(row => [row.exact, row.exact_rounded, row.booked, row.currency]),
    [['0.315000', '0.32', '0.32', 'INR'], ['0.315000', '0.32', '0.32', 'INR']]);
  const dates = amounts.map(row => row.earned_date).sort();
  const run = await create(f, {...period, period_start: dates[0], period_end: dates[dates.length - 1]});
  const pending = await assertReconciled(f, run.id, {amount: '0.64', items: 2});
  await processRun(f, run.id);
  const after = await state(f);
  const [storedRun] = after.runs;
  assert.deepEqual([storedRun.status, storedRun.total_amount, storedRun.currency], ['processed', 0.64, 'INR']);
  assert.equal(after.runs.length, 1);
  assert.equal(after.items.length, 2);
  for (const row of amounts) {
    const item = after.items.find(candidate => candidate.trainer_commission_id === row.commission);
    assert.deepEqual([item.status, item.amount, item.paid_amount, item.currency], ['paid', Number(row.booked), Number(row.booked), row.currency]);
    const events = after.events.filter(event => event.envelope.payload.commissionId === row.commission);
    assert.deepEqual(events.map(event => [event.type, event.envelope.payload.amount]).sort(), [
      ['TrainerCommissionEarned.v1', row.booked], ['TrainerCommissionPaid.v1', row.booked],
    ]);
  }
  return {amounts, pending, after, exactRoundedTotal: '0.64',
    reconciliation: await assertReconciled(f, run.id, {amount: '0.64', items: 2})};
};

async function enroll(f, packageId, extra = {}) {
  return as(f, () => enrollmentService.create({
    member_id: f.member, package_id: packageId, trainer_id: f.trainer, start_date: period.period_start, ...extra,
  }));
}

async function createBoundaryPackage(f, currency) {
  return insert('PT_PACKAGES', {organization_id: f.org, name: 'Accrual precision ' + currency,
    session_count: 5, price: '0.01', currency, commission_percent: '50.00'});
}

cases['approved-currency-accrual'] = async () => {
  const f = await fixture('approved currencies', []);
  const currencies = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED'];
  for (const currency of currencies) await enroll(f, await createBoundaryPackage(f, currency));
  const after = await state(f);
  assert.equal(after.enrollments.length, currencies.length);
  assert.equal(after.commissions.length, currencies.length);
  for (const currency of currencies) {
    const commission = after.commissions.find(row => row.currency === currency);
    assert.deepEqual([commission.amount, commission.status], [0.01, 'earned']);
    const [event] = after.events.filter(row => row.envelope.payload.commissionId === commission.id);
    assert.equal(event.type, 'TrainerCommissionEarned.v1');
    assert.equal(event.envelope.payload.amount, '0.01');
  }
  assert.equal(after.events.length, 2 * currencies.length);
  assert.equal(after.runs.length + after.items.length, 0);
  return {currencies, after};
};

cases['unsupported-currency-atomic-rejection'] = async () => {
  const f = await fixture('unsupported currencies', []);
  const currencies = ['KWD', 'JPY', 'CHF', '1X?'];
  const attempts = [];
  for (const currency of currencies) {
    const packageId = await createBoundaryPackage(f, currency);
    const before = await state(f);
    const beforePackage = await query('SELECT * FROM "PT_PACKAGES" WHERE id=$1', [packageId]);
    const outcome = await settle(enroll(f, packageId, {commission_percent: 0}));
    rejected(outcome, 400, /currency is unsupported for commission accrual/);
    const after = await state(f);
    assert.deepEqual(after, before);
    assert.deepEqual(await query('SELECT * FROM "PT_PACKAGES" WHERE id=$1', [packageId]), beforePackage);
    attempts.push({currency, status: 400, before, after});
  }
  return {attempts};
};

cases['historical-booked-amounts'] = async () => {
  const f = await fixture('historical booked commissions', [
    {amount: '0.31', currency: 'JPY'},
    {amount: '99999999.99', currency: 'JPY'},
    {amount: '0.02', currency: 'JPY'},
    {amount: '7.45', currency: 'CHF', used: 2},
  ]);
  for (const line of f.lines) {
    await outbox.saveEventEnvelope('TrainerCommissionEarned.v1', 'v1', f.org, {
      commissionId: line.commission, enrollmentId: line.enrollment, trainerId: f.trainer, amount: line.amount,
    }, line.enrollment);
  }
  const before = await state(f);
  const packages = await query('SELECT * FROM "PT_PACKAGES" WHERE organization_id=$1 ORDER BY id', [f.org]);
  const run = await create(f, {...period, currency: 'JPY'});
  const pending = await assertReconciled(f, run.id, {amount: '100000000.32', items: 3});
  await processRun(f, run.id);
  await cancel(f, f.lines[3]);
  const after = await state(f);
  const sourceFields = rows => rows.map(({id, pt_enrollment_id, trainer_id, amount, currency, earned_at, created_at}) =>
    ({id, pt_enrollment_id, trainer_id, amount, currency, earned_at, created_at}));
  assert.deepEqual(sourceFields(after.commissions), sourceFields(before.commissions));
  const historicalEvents = after.events.filter(event => event.type === 'TrainerCommissionEarned.v1');
  assert.deepEqual(historicalEvents, before.events);
  const lifecycle = {...after, events: after.events.filter(event => event.type !== 'TrainerCommissionEarned.v1')};
  for (const line of f.lines.slice(0, 3)) assertLine(lifecycle, f, line, 'paid', 'paid', run.id);
  assertLine(lifecycle, f, f.lines[3], 'clawed_back');
  assert.equal(lifecycle.events.length, 4);
  assert.deepEqual(await query('SELECT * FROM "PT_PACKAGES" WHERE organization_id=$1 ORDER BY id', [f.org]), packages);
  return {before, pending, after, reconciliation: await assertReconciled(f, run.id, {amount: '100000000.32', items: 3})};
};

async function financeSnapshot() {
  const result = {};
  const relations = await query(`SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace
      AND (relname LIKE 'FINANCE\\_%' OR relname LIKE 'V\\_FINANCE\\_%') AND relkind IN ('r','v','m') ORDER BY relname`);
  for (const {relname} of relations) {
    assert.match(relname, /^[A-Z0-9_]+$/);
    result[relname] = (await query('SELECT to_jsonb(t) AS row FROM "' + relname + '" t ORDER BY to_jsonb(t)')).map(r => r.row);
  }
  return result;
}

async function main() {
  await reader.connect();
  await control.connect();
  const [identity] = await query(`SELECT current_database() AS database, current_user AS username, version(),
    inet_server_addr() AS tcp_address, current_setting('transaction_isolation') AS isolation,
    (SELECT count(*)::int FROM typeorm_migrations) AS migrations`);
  assert.deepEqual([identity.database, identity.username, identity.tcp_address, identity.isolation, identity.migrations],
    [database, 'pt_verify', null, 'read committed', 67]);
  report('database', identity);
  await app.initialize();
  await installControls();
  const f = await fixture('finance-sentinel', []);
  await insert('FINANCE_INVOICES', {organization_id:f.org, branch_id:f.branch, member_id:f.member, invoice_number:'SYNTHETIC-PT-001',
    invoice_date:'2026-12-01T12:00:00Z', due_date:'2026-12-13T12:00:00Z', subtotal:'100.00', total_amount:'100.00', currency:'INR'});
  const financeBefore = await financeSnapshot();
  for (const name of ['FINANCE_INVOICES', 'FINANCE_PAYMENTS', 'FINANCE_REFUNDS', 'FINANCE_CREDIT_NOTES',
    'V_FINANCE_MEMBER_OUTSTANDING', 'V_FINANCE_OUTSTANDING_BY_STATUS', 'V_FINANCE_REVENUE_BY_PERIOD']) {
    assert.ok(name in financeBefore, name);
  }
  const selected = process.argv.slice(2);
  assert.ok(selected.every(name => name in cases), 'Unknown test case');
  let failed = 0;
  for (const [name, run] of Object.entries(cases)) {
    if (selected.length && !selected.includes(name)) continue;
    report('start', {name});
    try {
      report('pass', {name, ...await run()});
    } catch (error) {
      failed++;
      report('fail', {name, error: error.stack, code: error.driverError?.code, detail: error.driverError?.detail});
    }
  }
  const financeAfter = await financeSnapshot();
  assert.deepEqual(financeAfter, financeBefore);
  report('finance-unchanged', {before: financeBefore, after: financeAfter});
  assert.equal(failed, 0);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (app.isInitialized) await app.destroy();
  await control.end();
  await reader.end();
});
