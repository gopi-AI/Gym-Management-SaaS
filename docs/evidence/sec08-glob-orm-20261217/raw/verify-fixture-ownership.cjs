const assert = require('node:assert/strict');
const { DataSource } = require('typeorm');
const { preparePre66History, seedPre66History } = require('../../../../src/finance/services/__fixtures__/provider-crash-child');

async function main() {
  process.env.RUN_DB_INTEGRATION = '1';
  for (const [host, database] of [
    ['127.0.0.1', 'gym_management'],
    ['127.0.0.1', 'gym_ci_shared'],
    ['localhost', 'gym_test_sec08_owned'],
  ]) {
    const source = new DataSource({ type: 'postgres', host, database });
    source.initialize = async () => assert.fail('connection attempted before ownership guard');
    const expected = /requires a named disposable loopback PostgreSQL database/;
    await assert.rejects(() => preparePre66History(source), expected);
    await assert.rejects(() => seedPre66History(source, () => assert.fail('fixture seed was called')), expected);
    assert.equal(source.isInitialized, false);
  }
  console.log('ownership_controls=6 connections_attempted=0');
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
