// Run before development bootstrap. Capture the genuine previous ledger with
// "capture", then use "verify <baseline.json> [--fresh]" against the candidate.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

const inventory = join(__dirname, '../docs/evidence/p003b1-permission-provisioning-20261204/permission-catalog.tsv');
const required = readFileSync(inventory, 'utf8').trimEnd().split('\n').slice(1).map(line => {
  const [key, name, resource, action, description, , status] = line.split('\t');
  return { key, name, resource, action, description, approvedForInsertion: status === 'Missing' };
});
const additions = required.filter(row => row.approvedForInsertion);
const keyOf = row => `${row.resource}:${row.action}`;
const definition = row => [row.name, row.resource, row.action, row.description, row.is_active];
const newDefinition = row => [row.name, row.resource, row.action, row.description, true];
const digest = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');

async function snapshot() {
  const { DB_HOST: host, DB_PORT: port, DB_USERNAME: user, DB_PASSWORD: password,
    DB_DATABASE: database, EXPECTED_PG_SYSTEM_IDENTIFIER: system } = process.env;
  assert.equal(host, '127.0.0.1', 'use an explicit loopback address');
  assert.match(port ?? '', /^\d{1,5}$/);
  assert.match(database ?? '', /^p003b2_[a-z0-9_]+$/);
  assert.match(system ?? '', /^\d+$/, 'require the independent scratch cluster identifier');
  assert.ok(user && password, 'supply the dedicated scratch credentials');
  const client = new Client({ host, port: Number(port), user, password, database, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    await client.query("SET LOCAL statement_timeout = '5s'");
    const { rows: [target] } = await client.query(
      'SELECT current_database() AS database, current_user AS username, system_identifier::text AS system FROM pg_control_system()',
    );
    assert.deepEqual(target, { database, username: user, system });
    // PostgreSQL serializes timestamp fields before pg can truncate microseconds.
    const readRows = async sql => (await client.query(`SELECT to_jsonb(record) AS row FROM (${sql}) record`))
      .rows.map(row => row.row);
    const permissions = await readRows('SELECT * FROM public."IDENTITY_PERMISSIONS" ORDER BY resource, action, id');
    const grants = await readRows('SELECT * FROM public."IDENTITY_ROLE_PERMISSIONS" ORDER BY id');
    const roles = await readRows('SELECT * FROM public."IDENTITY_ROLES" ORDER BY id');
    const userRoles = await readRows('SELECT * FROM public."IDENTITY_USER_ROLES" ORDER BY id');
    const memberships = await readRows('SELECT * FROM public."IDENTITY_USER_ORGANIZATIONS" ORDER BY id');
    const users = await readRows('SELECT id, is_active FROM public."IDENTITY_USERS" ORDER BY id');
    const ledger = await readRows('SELECT id, timestamp, name FROM public.typeorm_migrations ORDER BY id');
    const pById = new Map(permissions.map(row => [row.id, row]));
    const rById = new Map(roles.map(row => [row.id, row]));
    const grantKeys = grants.map(link => {
      const role = rById.get(link.role_id);
      const permission = pById.get(link.permission_id);
      assert.ok(role && permission, 'unexpected orphan authorization link');
      return `${role.name}:${keyOf(permission)}`;
    }).sort();
    assert.equal(new Set(grants.map(g => `${g.role_id}:${g.permission_id}`)).size, grants.length, 'duplicate grant pairs');
    return {
      target, permissions, ledger, grantKeys,
      roleDefinitions: roles.map(row => [row.name, row.description, row.is_active]).sort(),
      authorization: Object.fromEntries(Object.entries({ grants, roles, userRoles, memberships, users })
        .map(([name, rows]) => [name, { count: rows.length, sha256: digest(rows) }])),
      grantedPermissionIds: [...new Set(grants.map(g => g.permission_id))].sort(),
    };
  } finally {
    await client.end();
  }
}

function verify(current, baseline, fresh) {
  assert.equal(required.length, 63);
  assert.equal(new Set(required.map(row => row.key)).size, required.length);
  assert.equal(additions.length, 20);
  const byKey = new Map();
  const names = new Set();
  for (const row of current.permissions) {
    const normalizedName = row.name.trim().toLowerCase();
    const normalizedKey = `${row.resource.trim().toLowerCase()}:${row.action.trim().toLowerCase()}`;
    assert.ok(!names.has(normalizedName) && !byKey.has(normalizedKey), `duplicate catalog definition for ${normalizedKey}`);
    names.add(normalizedName);
    byKey.set(normalizedKey, row);
  }
  for (const row of required) {
    const actual = byKey.get(row.key);
    assert.ok(actual, `missing required key ${row.key}`);
    assert.equal(keyOf(actual), row.key, `noncanonical required key ${row.key}`);
    assert.equal(actual.is_active, true, `inactive required key ${row.key}`);
  }
  for (const row of additions) {
    const actual = byKey.get(row.key);
    assert.deepEqual(definition(actual), newDefinition(row), `conflicting approved definition for ${row.key}`);
    assert.ok(!current.grantedPermissionIds.includes(actual.id), `unexpected grant for ${row.key}`);
  }
  const priorKeys = new Set(baseline.permissions.map(keyOf));
  for (const row of baseline.permissions) {
    const actual = byKey.get(keyOf(row));
    assert.ok(actual, `previous catalog row missing for ${keyOf(row)}`);
    assert.deepEqual(fresh ? definition(actual) : actual, fresh ? definition(row) : row,
      `previous catalog row changed for ${keyOf(row)}`);
  }
  assert.deepEqual(current.permissions.filter(row => !priorKeys.has(keyOf(row))).map(keyOf).sort(),
    additions.filter(row => !priorKeys.has(row.key)).map(row => row.key).sort(), 'unexpected catalog change');
  assert.equal(baseline.ledger.length, 57);
  assert.equal(current.ledger.length, 58);
  assert.deepEqual(current.ledger.slice(0, 57), baseline.ledger, 'previous migration ledger changed');
  assert.equal(current.ledger[57].name, 'ProvisionCorePermissionCatalog1796386698128');
  assert.deepEqual(current.grantKeys, baseline.grantKeys, 'effective permission mappings changed');
  assert.deepEqual(current.roleDefinitions, baseline.roleDefinitions, 'role definitions changed');
  if (fresh) {
    assert.equal(current.authorization.grants.count, baseline.authorization.grants.count);
    for (const table of ['users', 'userRoles', 'memberships']) {
      assert.equal(current.authorization[table].count, 0, `unexpected fresh ${table}`);
    }
  } else {
    assert.deepEqual(current.target, baseline.target, 'baseline belongs to a different database');
    assert.deepEqual(current.authorization, baseline.authorization, 'previous roles, grants or user assignments changed');
  }
}

async function main() {
  const [mode, baselinePath, flag, ...rest] = process.argv.slice(2);
  assert.ok(rest.length === 0 && ((mode === 'capture' && !baselinePath) ||
    (mode === 'verify' && baselinePath && (!flag || flag === '--fresh'))),
  'usage: verify-production-permission-catalog.cjs capture | verify <baseline.json> [--fresh]');
  const current = await snapshot();
  if (mode === 'verify') verify(current, JSON.parse(readFileSync(baselinePath, 'utf8')), flag === '--fresh');
  process.stdout.write(JSON.stringify(current, null, 2) + '\n');
}

main().catch(error => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
