'use strict';
const assert = require('node:assert/strict');
const { realpathSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '../../..');
const socket = resolve(root, '.verification-pg16');
assert.equal(realpathSync(socket), socket);
Object.assign(process.env, {
  DB_HOST: socket, DB_PORT: '5432', DB_DATABASE: 'pt_migration_seed',
  DB_USERNAME: 'pt_verify', DB_PASSWORD: 'unused',
});
const {AppDataSource: app} = require(resolve(root, 'src/data-source'));

async function main() {
  await app.initialize();
  const [connection] = await app.query(`SELECT current_database() AS database, current_user AS username,
    current_setting('server_version_num')::int AS version_number, version(), inet_server_addr() AS tcp_address`);
  assert.deepEqual([connection.database, connection.username, connection.tcp_address], ['pt_migration_seed', 'pt_verify', null]);
  assert.equal(Math.floor(connection.version_number / 10000), 16);
  assert.equal(app.migrations.length, 67);
  const applied = (await app.runMigrations()).map(migration => migration.name);
  assert.equal(applied.length, 67);
  const [ledger] = await app.query('SELECT count(*)::int AS count FROM typeorm_migrations');
  assert.equal(ledger.count, 67);
  assert.equal(await app.showMigrations(), false);
  console.log(JSON.stringify({connection, applied, ledger}, null, 2));
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (app.isInitialized) await app.destroy();
});
