import { getMetadataArgsStorage } from 'typeorm';
import { TenantSettings } from './tenant-settings.entity';

const storage = getMetadataArgsStorage();
const table = storage.tables.find((entry) => entry.target === TenantSettings);
const columns = storage.columns.filter((entry) => entry.target === TenantSettings);
const column = (propertyName: string) =>
  columns.find((entry) => entry.propertyName === propertyName);
const indices = storage.indices.filter((entry) => entry.target === TenantSettings);

describe('TenantSettings entity metadata', () => {
  it('maps to TENANCY_TENANT_SETTINGS', () => {
    expect(table).toBeDefined();
    expect(table!.name).toBe('TENANCY_TENANT_SETTINGS');
    expect(table!.type).toBe('regular');
  });

  it('declares the tenant settings columns', () => {
    expect(columns.map((entry) => entry.propertyName).sort()).toEqual([
      'created_at',
      'currency',
      'id',
      'is_active',
      'locale',
      'organization_id',
      'time_zone',
      'updated_at',
    ]);
  });

  it('keys the row on a generated uuid and requires a uuid organization', () => {
    expect(column('id')!.options.primary).toBe(true);
    expect(column('id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.nullable).not.toBe(true);
  });

  it('enforces exactly one settings row per organization through a unique index', () => {
    expect(indices).toHaveLength(1);
    expect(indices[0].columns).toEqual(['organization_id']);
    expect(indices[0].unique).toBe(true);
  });
});
