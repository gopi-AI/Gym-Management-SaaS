'use strict';

const { AppDataSource } = require('../src/data-source.ts');
const { preparePre66History } = require('../src/finance/services/__fixtures__/provider-crash-child.ts');

async function main() {
  try {
    await preparePre66History(AppDataSource);
    const [{ count }] = await AppDataSource.query('SELECT count(*)::int AS count FROM typeorm_migrations');
    if (count !== 65) throw new Error('Historical finance provisioning requires exactly 65 migrations');
    console.log(`historical_finance_prepared=${AppDataSource.options.database} migrations=${count}`);
  } finally {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
