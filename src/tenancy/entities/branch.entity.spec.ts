import { getMetadataArgsStorage } from 'typeorm';
import { Branch } from './branch.entity';

const storage = getMetadataArgsStorage();
const table = storage.tables.find((entry) => entry.target === Branch);
const columns = storage.columns.filter((entry) => entry.target === Branch);
const column = (propertyName: string) =>
  columns.find((entry) => entry.propertyName === propertyName);
const indices = storage.indices.filter((entry) => entry.target === Branch);

describe('Branch entity metadata', () => {
  it('maps to TENANCY_BRANCHES', () => {
    expect(table).toBeDefined();
    expect(table!.name).toBe('TENANCY_BRANCHES');
    expect(table!.type).toBe('regular');
  });

  it('declares the branch columns', () => {
    expect(columns.map((entry) => entry.propertyName).sort()).toEqual([
      'address',
      'created_at',
      'id',
      'is_active',
      'name',
      'organization_id',
      'phone',
      'updated_at',
    ]);
  });

  it('keys the row on a generated uuid and requires a uuid organization', () => {
    expect(column('id')!.options.primary).toBe(true);
    expect(column('id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.nullable).not.toBe(true);
  });

  it('declares the composite (id, organization_id) unique key supporting the branch-settings FKs', () => {
    const unique = indices.filter((entry) => entry.unique === true);
    expect(unique).toHaveLength(1);
    expect(unique[0].columns).toEqual(['id', 'organization_id']);
  });

  it('retains the existing non-unique name and is_active indexes', () => {
    const singleColumn = indices
      .filter((entry) => !entry.unique)
      .map((entry) => entry.columns)
      .sort();
    expect(singleColumn).toEqual([['is_active'], ['name']]);
  });
});
