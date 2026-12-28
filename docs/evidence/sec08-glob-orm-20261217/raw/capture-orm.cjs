const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [root, output] = process.argv.slice(2);
const { AppDataSource: db } = require(path.resolve(root, 'dist/data-source.js'));
const { MigrationExecutor } = require(path.resolve(root, 'node_modules/typeorm'));

async function main() {
  await db.initialize();
  try {
    assert.equal(db.options.synchronize, false);
    assert.equal(db.migrations.length, 68);
    assert.equal((await db.runMigrations()).length, 68);
    assert.equal((await db.runMigrations()).length, 0);
    assert.equal((await new MigrationExecutor(db).getPendingMigrations()).length, 0);

    const applied = await db.query('SELECT name, timestamp::text FROM typeorm_migrations ORDER BY timestamp');
    const security = await db.query(`
      SELECT n.nspname AS schema, c.relname AS relation, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'shared') AND c.relkind IN ('r', 'p')
      ORDER BY schema, relation
    `);
    const policies = await db.query(`
      SELECT * FROM pg_policies WHERE schemaname IN ('public', 'shared')
      ORDER BY schemaname, tablename, policyname
    `);
    const schemaDrift = await db.driver.createSchemaBuilder().log();
    const normalize = ({ query, parameters }) => ({ query, parameters: parameters ?? [] });
    const entities = db.entityMetadatas.map(entity => [entity.targetName, entity.tablePath]).sort();
    assert.ok(entities.length > 0);
    const up = schemaDrift.upQueries.map(normalize);
    const down = schemaDrift.downQueries.map(normalize);
    const recorded = { applied, entities, security, policies, schemaDrift: { up, down } };
    fs.writeFileSync(output, JSON.stringify(recorded, null, 2) + '\n');
    console.log(JSON.stringify({
      migrations: applied.length, entities: entities.length, rlsTables: security.filter(table => table.rls).length,
      policies: policies.length, driftUp: up.length, driftDown: down.length,
    }));
  } finally {
    await db.destroy();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
