import { readFileSync } from 'fs';
import { join } from 'path';
import { QueryRunner } from 'typeorm';
import { ProvisionCorePermissionCatalog1796386698128 } from '../1796386698128-ProvisionCorePermissionCatalog';

type Definition = { name: string; resource: string; action: string; description: string };
const definitions: Definition[] = readFileSync(join(__dirname, '../../../docs/evidence/p003b1-permission-provisioning-20261204/permission-catalog.tsv'), 'utf8')
  .trimEnd().split('\n').slice(1).map(line => line.split('\t'))
  .filter(values => values[6] === 'Missing')
  .map(([, name, resource, action, description]) => ({ name, resource, action, description }));

const existing = { ...definitions[0], active: true, hasGrant: false, normalizedName: 'branch:create', normalizedKey: 'branch:create' };

function fixture(rows: object[], boundary = { hasPermissionForeignKey: true }) {
  const query = jest.fn(async (sql: string, args?: string[]) => {
    if (sql.includes('current_setting')) return [{ lockTimeout: '0' }];
    if (sql.includes('pg_constraint')) return [boundary];
    if (sql.includes('"normalizedName"')) return rows;
    if (sql.includes('INSERT INTO')) return JSON.parse(args![0]);
    return [];
  });
  const runner = { query, isTransactionActive: true } as unknown as QueryRunner;
  return { query, runner };
}

describe('ProvisionCorePermissionCatalog1796386698128', () => {
  const migration = new ProvisionCorePermissionCatalog1796386698128();

  it('inserts exactly the approved absent catalog definitions and only writes to the catalog', async () => {
    const { query, runner } = fixture([existing]);
    await migration.up(runner);
    const inserts = query.mock.calls.filter(([sql]) => /\b(INSERT INTO|UPDATE|DELETE FROM) "*/.test(sql));
    expect(inserts).toHaveLength(1);
    expect(inserts[0][0]).toContain('INSERT INTO public."IDENTITY_PERMISSIONS"');
    expect(definitions).toHaveLength(20);
    expect(JSON.parse(inserts[0][1]![0])).toEqual(definitions.slice(1));
    expect(query.mock.calls[2][0]).toContain('SHARE ROW EXCLUSIVE MODE');
  });

  it.each([
    { rows: [{ ...existing, active: false }], expected: 'inactive' },
    { rows: [existing, existing], expected: 'Duplicate permission definitions' },
    { rows: [{ ...existing, description: 'different' }], expected: 'Conflicting permission definition' },
    { rows: [{ ...existing, action: 'read' }], expected: 'Conflicting permission definition' },
    { rows: [{ ...existing, hasGrant: true }], expected: 'Unexpected existing authorization link' },
  ])('refuses $expected before writes', async ({ rows, expected }) => {
    const { query, runner } = fixture(rows);
    await expect(migration.up(runner)).rejects.toThrow(expected);
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO'))).toBe(false);
  });

  it('rejects a missing permission foreign key before writes', async () => {
    const { query, runner } = fixture([], { hasPermissionForeignKey: false });
    await expect(migration.up(runner)).rejects.toThrow('unexpected authorization relationship');
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO'))).toBe(false);
  });

  it('requires a transaction and refuses revert', async () => {
    await expect(migration.up({ isTransactionActive: false } as QueryRunner)).rejects.toThrow('requires an active migration transaction');
    await expect(migration.down()).rejects.toThrow('forward-only');
  });
});
