/**
 * Real-PostgreSQL coverage for the tenant-settings constraints.
 *
 * The scratch database must already have the current migrations applied:
 *   DB_HOST=127.0.0.1 DB_PORT=5433 DB_USERNAME=... DB_PASSWORD=... \
 *     DB_DATABASE=<scratch> npm run migration:run
 * Then:
 *   RUN_DB_INTEGRATION=1 ... npx jest src/tenancy/services/tenant-settings.integration
 * Jest does not load `.env`; pass all five DB variables explicitly. The spec
 * creates only its own organizations/settings and deletes them in afterAll.
 */
import { randomUUID } from 'crypto';
import { ConflictException } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { AppDataSource } from '../../data-source';
import {
  TENANT_SETTINGS_ALREADY_EXISTS,
  TenantSettingsService,
} from './tenant-settings.service';
import { TenantSettings } from '../entities/tenant-settings.entity';
import { Organization } from '../entities/organization.entity';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

const DTO_A = { time_zone: 'UTC', locale: 'en-US', currency: 'USD' };
const DTO_B = { time_zone: 'Asia/Tokyo', locale: 'ja-JP', currency: 'JPY' };

function dbCode(error: unknown): string | undefined {
  return (error as { driverError?: { code?: string }; code?: string })?.driverError?.code
    ?? (error as { code?: string })?.code;
}

function dbConstraint(error: unknown): string | undefined {
  return (error as { driverError?: { constraint?: string }; constraint?: string })?.driverError?.constraint
    ?? (error as { constraint?: string })?.constraint;
}

describeIntegration('TenantSettingsService and constraints on real PostgreSQL', () => {
  let ds: DataSource;
  let service: TenantSettingsService;
  let orgA: string;
  let orgB: string;

  beforeAll(async () => {
    ds = await AppDataSource.initialize();
    service = new TenantSettingsService(ds.getRepository(TenantSettings));
    orgA = randomUUID();
    orgB = randomUUID();
    await ds.getRepository(Organization).save([
      { id: orgA, name: 'Tenant Settings Org A', timezone: 'UTC', locale: 'en-US', currency: 'USD', is_active: true },
      { id: orgB, name: 'Tenant Settings Org B', timezone: 'Asia/Tokyo', locale: 'ja-JP', currency: 'JPY', is_active: true },
    ]);
  });

  afterAll(async () => {
    if (!ds?.isInitialized) return;
    await ds.getRepository(TenantSettings).delete([{ organization_id: orgA }, { organization_id: orgB }]);
    await ds.getRepository(Organization).delete([{ id: orgA }, { id: orgB }]);
    await ds.destroy();
  });

  beforeEach(async () => {
    await ds.getRepository(TenantSettings).delete([{ organization_id: orgA }, { organization_id: orgB }]);
  });

  it('creates one row per organization and scopes reads and updates by organization_id', async () => {
    const created = await service.create(orgA, DTO_A);
    expect(created).toMatchObject({ organization_id: orgA, ...DTO_A, is_active: true });

    await expect(service.findOne(orgA)).resolves.toMatchObject({ organization_id: orgA, ...DTO_A });
    await expect(service.findOne(orgB)).resolves.toBeNull();

    await expect(service.update(orgA, { locale: 'de-DE' })).resolves.toMatchObject({ locale: 'de-DE' });
    await expect(service.findOne(orgA)).resolves.toMatchObject({ ...DTO_A, locale: 'de-DE' });
    await expect(service.findOne(orgB)).resolves.toBeNull();
    expect(await ds.getRepository(TenantSettings).count({ where: { organization_id: orgA } })).toBe(1);
  });

  it('rejects a sequential duplicate with a deterministic 409 and preserves the first row', async () => {
    const first = await service.create(orgA, DTO_A);

    const rejection = (await service.create(orgA, DTO_B).catch((error) => error)) as Error;

    expect(rejection).toBeInstanceOf(ConflictException);
    expect(rejection.message).toBe(TENANT_SETTINGS_ALREADY_EXISTS);
    const rows = await ds.getRepository(TenantSettings).find({ where: { organization_id: orgA } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.id, ...DTO_A });
  });

  it('allows exactly one concurrent create and returns a deterministic 409 to the loser', async () => {
    const results = await Promise.allSettled([
      service.create(orgA, DTO_A),
      service.create(orgA, DTO_B),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(rejected[0].reason.message).toBe(TENANT_SETTINGS_ALREADY_EXISTS);

    const rows = await ds.getRepository(TenantSettings).find({ where: { organization_id: orgA } });
    expect(rows).toHaveLength(1);
    const winner = (fulfilled[0] as PromiseFulfilledResult<TenantSettings>).value;
    expect(rows[0]).toMatchObject({
      organization_id: orgA,
      time_zone: winner.time_zone,
      locale: winner.locale,
      currency: winner.currency,
    });
  });

  it('isolates settings between tenants in both directions', async () => {
    await service.create(orgA, DTO_A);
    await service.create(orgB, DTO_B);

    await expect(service.findOne(orgA)).resolves.toMatchObject({ organization_id: orgA, ...DTO_A });
    await expect(service.findOne(orgB)).resolves.toMatchObject({ organization_id: orgB, ...DTO_B });

    await service.update(orgB, { currency: 'EUR' });
    await expect(service.findOne(orgB)).resolves.toMatchObject({ organization_id: orgB, ...DTO_B, currency: 'EUR' });
    await expect(service.findOne(orgA)).resolves.toMatchObject({ organization_id: orgA, ...DTO_A });

    await expect(service.create(orgA, DTO_B)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.findOne(orgA)).resolves.toMatchObject({ organization_id: orgA, ...DTO_A });
    await expect(service.findOne(orgB)).resolves.toMatchObject({ organization_id: orgB, ...DTO_B, currency: 'EUR' });
  });

  it('rejects an orphan settings row through the real foreign key without persisting it', async () => {
    const missingOrg = randomUUID();

    const rejection = await service.create(missingOrg, DTO_A).catch((error) => error);

    expect(rejection).toBeInstanceOf(QueryFailedError);
    expect(dbCode(rejection)).toBe('23503');
    expect(await ds.getRepository(TenantSettings).count({ where: { organization_id: missingOrg } })).toBe(0);
  });

  it('rejects a direct duplicate insert through the real unique constraint without altering the row', async () => {
    const original = await service.create(orgA, DTO_A);

    const rejection = await ds
      .getRepository(TenantSettings)
      .save({ organization_id: orgA, ...DTO_B, is_active: true })
      .catch((error) => error);

    expect(rejection).toBeInstanceOf(QueryFailedError);
    expect(dbCode(rejection)).toBe('23505');
    expect(dbConstraint(rejection)).toBe('UQ_tenancy_tenant_settings_organization_id');
    const rows = await ds.getRepository(TenantSettings).find({ where: { organization_id: orgA } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: original.id, ...DTO_A });
  });

  it('rolls back a failed settings transaction and creates nothing on update of a missing row', async () => {
    await expect(
      ds.transaction(async (manager) => {
        await manager.getRepository(TenantSettings).save({
          organization_id: orgA,
          ...DTO_A,
          is_active: true,
        });
        throw new Error('forced rollback');
      }),
    ).rejects.toThrow('forced rollback');
    await expect(service.findOne(orgA)).resolves.toBeNull();

    await expect(service.update(orgA, { locale: 'de-DE' })).resolves.toBeNull();
    expect(await ds.getRepository(TenantSettings).count({ where: { organization_id: orgA } })).toBe(0);
  });
});
