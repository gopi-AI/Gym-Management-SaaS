import { getMetadataArgsStorage } from 'typeorm';
import { MembershipPlan } from './membership-plan.entity';

const storage = getMetadataArgsStorage();
const table = storage.tables.find((entry) => entry.target === MembershipPlan);
const columns = storage.columns.filter((entry) => entry.target === MembershipPlan);
const column = (propertyName: string) =>
  columns.find((entry) => entry.propertyName === propertyName);
const indices = storage.indices.filter((entry) => entry.target === MembershipPlan);

describe('MembershipPlan entity metadata', () => {
  it('maps to MEMBERSHIPS_MEMBERSHIP_PLANS', () => {
    expect(table).toBeDefined();
    expect(table!.name).toBe('MEMBERSHIPS_MEMBERSHIP_PLANS');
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
      .map((entry) => entry.columns);
    expect(uniqueKeyColumns).toEqual([['id', 'organization_id']]);
  });

  it('retains the existing non-unique plan indexes', () => {
    const singleColumn = indices
      .filter((entry) => !entry.unique)
      .map((entry) => entry.columns)
      .sort();
    expect(singleColumn).toEqual([['is_active'], ['organization_id']]);
  });
});
