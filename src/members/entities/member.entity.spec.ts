import { getMetadataArgsStorage } from 'typeorm';
import { Member } from './member.entity';

const storage = getMetadataArgsStorage();
const table = storage.tables.find((entry) => entry.target === Member);
const columns = storage.columns.filter((entry) => entry.target === Member);
const column = (propertyName: string) =>
  columns.find((entry) => entry.propertyName === propertyName);
const indices = storage.indices.filter((entry) => entry.target === Member);

describe('Member entity metadata', () => {
  it('maps to MEMBERS_MEMBERS', () => {
    expect(table).toBeDefined();
    expect(table!.name).toBe('MEMBERS_MEMBERS');
    expect(table!.type).toBe('regular');
  });

  it('keys the row on a generated uuid and requires a uuid organization', () => {
    expect(column('id')!.options.primary).toBe(true);
    expect(column('id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.type).toBe('uuid');
    expect(column('organization_id')!.options.nullable).not.toBe(true);
  });

  it('declares the composite (id, organization_id) unique key supporting the membership FK', () => {
    const uniqueKeyColumns = indices
      .filter((entry) => entry.unique === true)
      .map((entry) => entry.columns)
      .sort();
    expect(uniqueKeyColumns).toEqual([
      ['id', 'organization_id'],
      ['organization_id', 'local_id'],
    ]);
  });

  it('retains the existing non-unique member indexes', () => {
    const singleColumn = indices
      .filter((entry) => !entry.unique)
      .map((entry) => entry.columns)
      .sort();
    expect(singleColumn).toEqual([
      ['global_uuid'],
      ['organization_id'],
      ['organization_id', 'email'],
      ['organization_id', 'phone'],
    ]);
  });
});
