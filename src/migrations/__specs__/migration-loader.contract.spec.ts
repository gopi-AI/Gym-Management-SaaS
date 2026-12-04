import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { join, parse } from 'path';
import { AdvancedConsoleLogger, MigrationInterface } from 'typeorm';
import { importClassesFromDirectories } from 'typeorm/util/DirectoryExportedClassesLoader';
import { AppDataSource } from '../../data-source';

const sourceDir = join(__dirname, '..');
const compiledDir = join(sourceDir, '..', '..', 'dist', 'migrations');
const logger = new AdvancedConsoleLogger([]);
const legacyTimestamp = '1792402551252';
// Already published together. None of these three migrations depends on another in this group.
const legacyNames = [
  'CreateBranchSettingsHistoryTable1792402551252',
  'CreateBranchSettingsTable1792402551252',
  'ProvisionBranchSettingsPermissions1792402551252',
];
const compatibilityName = 'RepairHistoricalBranchSettingsIndex1792402551257';
const reconciliationName = 'DropRedundantBranchSettingsUniqueConstraint1792939267116';

interface MigrationRecord {
  file: string;
  timestamp: string;
  name: string;
  sha256: string;
}

function validateFile(file: string, exports: unknown[], contents: Buffer, extension: 'ts' | 'js'): MigrationRecord {
  const match = /^(\d{13})-([A-Za-z][A-Za-z0-9]*)\.(ts|js)$/.exec(file);
  if (!match || match[3] !== extension) throw new Error(`Unexpected migration filename: ${file}`);
  if (exports.length !== 1) throw new Error(`${file} must load exactly one migration export`);

  const candidate = exports[0];
  if (typeof candidate !== 'function' ||
      typeof candidate.prototype?.up !== 'function' || typeof candidate.prototype?.down !== 'function') {
    throw new Error(`${file} must export a migration class with up and down methods`);
  }
  const Migration = candidate as new () => MigrationInterface;
  const [, timestamp, stem] = match;
  const expectedName = stem + timestamp;
  const migration = new Migration();
  if (Migration.name !== expectedName || !Object.prototype.hasOwnProperty.call(migration, 'name') ||
      migration.name !== expectedName) {
    throw new Error(`${file} must use ${expectedName} as its class and explicit migration name`);
  }
  return { file, timestamp, name: expectedName, sha256: createHash('sha256').update(contents).digest('hex') };
}

function validateIdentities(records: MigrationRecord[]): void {
  if (records.length === 0) throw new Error('The migration inventory is empty');
  const names = new Set<string>();
  const byTimestamp = new Map<string, string[]>();
  for (const record of records) {
    if (names.has(record.name)) throw new Error(`Duplicate migration identity: ${record.name}`);
    names.add(record.name);
    byTimestamp.set(record.timestamp, [...(byTimestamp.get(record.timestamp) ?? []), record.name]);
  }
  for (const [timestamp, members] of byTimestamp) {
    if (members.length === 1) continue;
    if (timestamp === legacyTimestamp && members.slice().sort().join(',') === legacyNames.join(',')) continue;
    throw new Error(`Duplicate migration timestamp ${timestamp}: ${members.join(', ')}`);
  }
}

function validatePublished(records: MigrationRecord[], manifest: string): void {
  const byFile = new Map(records.map(record => [record.file, record.sha256]));
  const seen = new Set<string>();
  for (const entry of manifest.trim().split('\n')) {
    const match = /^([a-f0-9]{64}) {2}(\d{13}-[A-Za-z0-9]+\.ts)$/.exec(entry);
    if (!match) throw new Error(`Invalid published migration manifest entry: ${entry}`);
    const [, sha256, file] = match;
    if (seen.has(file)) throw new Error(`Duplicate published migration manifest entry: ${file}`);
    seen.add(file);
    if (byFile.get(file) !== sha256) throw new Error(`Published migration changed or missing: ${file}`);
  }
}

function validateCompatibilityOrder(records: MigrationRecord[]): void {
  const ordered = [...records].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
  const compatibility = ordered.findIndex(record => record.name === compatibilityName);
  const reconciliation = ordered.findIndex(record => record.name === reconciliationName);
  const lastBranchSettingsCreation = ordered.map(record => record.timestamp).lastIndexOf(legacyTimestamp);
  if (lastBranchSettingsCreation < 0 || compatibility <= lastBranchSettingsCreation || reconciliation <= compatibility) {
    throw new Error('The historical compatibility migration must run after branch-settings creation and before reconciliation');
  }
}

async function discover(dir: string, extension: 'ts' | 'js'): Promise<MigrationRecord[]> {
  // TypeORM considers both extensions at the top level, including mistakenly placed specs.
  // Its directory loader explicitly ignores .d.ts output.
  const files = readdirSync(dir).filter(file => /\.(ts|js)$/.test(file) && !file.endsWith('.d.ts'));
  const records = await Promise.all(files.map(async file => {
    const path = join(dir, file);
    const exports: unknown[] = await importClassesFromDirectories(logger, [path]);
    return validateFile(file, exports, readFileSync(path), extension);
  }));
  validateIdentities(records);
  const discovered = await importClassesFromDirectories(logger, [join(dir, '*{.ts,.js}')]);
  expect(discovered.map(migration => migration.name).sort()).toEqual(records.map(record => record.name).sort());
  return records;
}

describe('migration loader contract', () => {
  let records: MigrationRecord[];

  beforeAll(async () => {
    records = await discover(sourceDir, 'ts');
  });

  it('loads the published migration history without source changes', () => {
    const manifest = readFileSync(join(__dirname, 'published-migrations.sha256'), 'utf8');
    expect(manifest.trim().split('\n').length).toBeGreaterThanOrEqual(58);
    validatePublished(records, manifest);
  });

  it('preserves the exact published duplicate timestamp group', () => {
    expect(records.filter(item => item.timestamp === legacyTimestamp).map(item => item.name).sort()).toEqual(legacyNames);
  });

  it('keeps the approved backdated repair between branch-settings creation and reconciliation', () => {
    validateCompatibilityOrder(records);
  });

  it('uses the same discovery and ledger settings for the CLI and runtime', () => {
    const { options } = AppDataSource;
    expect(options.migrations).toEqual([join(sourceDir, '*{.ts,.js}')]);
    expect(options.migrationsTableName).toBe('typeorm_migrations');
    expect(options.synchronize).toBe(false);
    const runtime = readFileSync(join(sourceDir, '..', 'app.module.ts'), 'utf8');
    expect(runtime).toMatch(/migrations:\s*\[__dirname\s*\+\s*['"]\/migrations\/\*\{\.ts,\.js\}['"]\]/);
    expect(runtime).toMatch(/migrationsTableName:\s*['"]typeorm_migrations['"]/);
    expect(runtime).toMatch(/synchronize:\s*false/);
  });

  it('keeps the finance view builders outside the discovery glob', () => {
    const constants = readFileSync(join(sourceDir, '..', 'finance', 'ledger-views.constants.ts'), 'utf8');
    expect(constants).toMatch(/export\s+function\s+buildMemberOutstandingViewSql/);
    expect(constants).toMatch(/export\s+function\s+buildRevenueByPeriodViewSql/);
    expect(constants).toMatch(/export\s+function\s+buildOutstandingByStatusViewSql/);
  });

  if (process.env.VERIFY_COMPILED_MIGRATIONS === '1') {
    it('loads the same published migration identities from a production build', async () => {
      const compiled = await discover(compiledDir, 'js');
      const identity = (record: MigrationRecord) => [parse(record.file).name, record.timestamp, record.name].join(' ');
      expect(compiled.map(identity).sort()).toEqual(records.map(identity).sort());
      validateCompatibilityOrder(compiled);
    });
  }
});

describe('migration loader negative controls', () => {
  class Fixture1792402551252 {
    name = 'Fixture1792402551252';
    async up(): Promise<void> {}
    async down(): Promise<void> {}
  }

  const fixture = validateFile('1792402551252-Fixture.ts', [Fixture1792402551252], Buffer.from('original'), 'ts');

  it('rejects wrong filename, class, and explicit migration identities', () => {
    expect(() => validateFile('helper.spec.ts', [], Buffer.alloc(0), 'ts')).toThrow('Unexpected migration filename');
    expect(() => validateFile('1792402551253-Fixture.ts', [Fixture1792402551252], Buffer.alloc(0), 'ts'))
      .toThrow('class and explicit migration name');
    class Invalid1792402551252 extends Fixture1792402551252 {}
    expect(() => validateFile('1792402551252-Invalid.ts', [Invalid1792402551252], Buffer.alloc(0), 'ts'))
      .toThrow('class and explicit migration name');
  });

  it('rejects a newly introduced collision and duplicate effective identities', () => {
    expect(() => validateIdentities([fixture, { ...fixture, name: legacyNames[0] }])).toThrow('Duplicate migration timestamp');
    expect(() => validateIdentities([fixture, fixture])).toThrow('Duplicate migration identity');
    expect(() => validateIdentities([])).toThrow('inventory is empty');
  });

  it('rejects removal and misordering of the historical repair', () => {
    const records = [
      { ...fixture, name: legacyNames[0] },
      { ...fixture, name: reconciliationName, timestamp: '1792939267116' },
    ];
    expect(() => validateCompatibilityOrder(records)).toThrow('before reconciliation');
    expect(() => validateCompatibilityOrder([
      ...records,
      { ...fixture, name: compatibilityName, timestamp: '1792939267117' },
    ])).toThrow('before reconciliation');
  });

  it('rejects callable exports alongside the intended migration', () => {
    expect(() => validateFile(fixture.file, [Fixture1792402551252, () => 1], Buffer.alloc(0), 'ts'))
      .toThrow('exactly one migration export');
  });

  it('rejects a changed or missing published migration', () => {
    const manifest = `${fixture.sha256}  ${fixture.file}`;
    const changed = validateFile(fixture.file, [Fixture1792402551252], Buffer.from('changed'), 'ts');
    expect(() => validatePublished([changed], manifest)).toThrow('Published migration changed or missing');
    expect(() => validatePublished([], manifest)).toThrow('Published migration changed or missing');
  });
});
