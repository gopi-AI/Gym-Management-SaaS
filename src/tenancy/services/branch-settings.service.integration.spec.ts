/**
 * Real-DB integration test for BranchSettingsService upsert semantics (Fix 2).
 *
 * WHY THIS EXISTS ALONGSIDE THE MOCKED SPEC
 * The mocked spec in branch-settings.controller.spec.ts uses an in-memory Map
 * to track rows, but it cannot verify that TypeORM's save() actually performs
 * an UPDATE (carrying the previous row's id) rather than an INSERT. Only a
 * real database round-trip can confirm the UNIQUE INDEX on (branch_id,
 * organization_id) is respected and the service correctly carries the id.
 *
 * RUNNING IT
 *   RUN_DB_INTEGRATION=1 \
 *     DB_HOST=<host> DB_PORT=<port> DB_USERNAME=<user> DB_PASSWORD=<password> \
 *     DB_DATABASE=<scratch> \
 *     npx jest src/tenancy/services/branch-settings.service.integration
 * The database MUST already be migrated with the same variables exported:
 *   DB_HOST=<host> DB_PORT=<port> DB_USERNAME=<user> DB_PASSWORD=<password> \
 *   DB_DATABASE=<scratch> npm run migration:run
 * Jest does not load `.env`, so pass all five explicitly. Without
 * `RUN_DB_INTEGRATION=1` the block reports as SKIPPED, so the hermetic
 * `npm test` never needs a database.
 *
 * Point it at a THROWAWAY database. Every row it writes belongs to one of two
 * freshly generated organizations and is deleted in `afterAll`, but the clean-up
 * is a courtesy, not a substitute for an isolated schema.
 */
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { NotFoundException, ValidationPipe } from '@nestjs/common';
import { BranchSettingsService } from './branch-settings.service';
import { BranchSettings } from '../entities/branch-settings.entity';
import { BranchSettingsHistory } from '../entities/branch-settings-history.entity';
import { Branch } from '../entities/branch.entity';
import { TenantSettings } from '../entities/tenant-settings.entity';
import { Organization } from '../entities/organization.entity';
import { UpdateBranchSettingsDto } from '../dto/update-branch-settings.dto';
import { AppDataSource } from '../../data-source';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

describeIntegration('BranchSettingsService upsert semantics (real DB)', () => {
  let ds: DataSource;
  let service: BranchSettingsService;
  let orgId: string;
  let branchId: string;
  let otherOrgId: string;
  let otherBranchId: string;

  beforeAll(async () => {
    ds = await AppDataSource.initialize();
    service = new BranchSettingsService(
      ds.getRepository(Branch),
      ds.getRepository(BranchSettings),
      ds.getRepository(TenantSettings),
      ds,
    );

    // Create two organizations and branches for isolation testing
    orgId = randomUUID();
    otherOrgId = randomUUID();
    branchId = randomUUID();
    otherBranchId = randomUUID();

    await ds.getRepository(Organization).save([
      { id: orgId, name: 'Test Org A', timezone: 'UTC', locale: 'en-US', currency: 'USD', is_active: true },
      { id: otherOrgId, name: 'Test Org B', timezone: 'UTC', locale: 'en-US', currency: 'USD', is_active: true },
    ]);

    await ds.getRepository(Branch).save([
      { id: branchId, organization_id: orgId, name: 'Branch A', address: '123 Test St', phone: '555-0001', is_active: true },
      { id: otherBranchId, organization_id: otherOrgId, name: 'Branch B', address: '456 Test Ave', phone: '555-0002', is_active: true },
    ]);

    // Set org-level tenant settings for fallback
    await ds.getRepository(TenantSettings).save({
      organization_id: orgId,
      time_zone: 'UTC',
      locale: 'en-US',
      currency: 'USD',
    });
    await ds.getRepository(TenantSettings).save({
      organization_id: otherOrgId,
      time_zone: 'America/New_York',
      locale: 'en-GB',
      currency: 'GBP',
    });
  }, 120_000);

  afterAll(async () => {
    if (ds?.isInitialized) {
      // Clean up in reverse FK order
      await ds.getRepository(BranchSettings).delete({ organization_id: orgId });
      await ds.getRepository(BranchSettings).delete({ organization_id: otherOrgId });
      await ds.getRepository(BranchSettingsHistory).delete({ organization_id: orgId });
      await ds.getRepository(BranchSettingsHistory).delete({ organization_id: otherOrgId });
      await ds.getRepository(Branch).delete({ organization_id: orgId });
      await ds.getRepository(Branch).delete({ organization_id: otherOrgId });
      await ds.getRepository(TenantSettings).delete({ organization_id: orgId });
      await ds.getRepository(TenantSettings).delete({ organization_id: otherOrgId });
      await ds.getRepository(Organization).delete({ id: orgId });
      await ds.getRepository(Organization).delete({ id: otherOrgId });
      await ds.destroy();
    }
  }, 120_000);

  beforeEach(async () => {
    // Clean branch settings between tests to ensure isolation
    await ds.getRepository(BranchSettings).delete({ organization_id: orgId });
    await ds.getRepository(BranchSettings).delete({ organization_id: otherOrgId });
    await ds.getRepository(BranchSettingsHistory).delete({ organization_id: orgId });
    await ds.getRepository(BranchSettingsHistory).delete({ organization_id: otherOrgId });
  });

  /** Independent read of the persisted settings row (fresh query after the service call). */
  async function readSettings(branch = branchId, org = orgId) {
    return ds.getRepository(BranchSettings).findOne({
      where: { branch_id: branch, organization_id: org },
    });
  }

  /** Independent read of persisted history rows for a branch. */
  async function readHistory(branch = branchId, org = orgId) {
    return ds.getRepository(BranchSettingsHistory).find({
      where: { branch_id: branch, organization_id: org },
      order: { occurred_at: 'ASC' },
    });
  }

  /**
   * Wait until at least `count` sessions in this scratch database are actively
   * waiting on a lock while touching TENANCY_BRANCH* tables. This synchronises
   * the concurrent tests on the real lock queues; it is a barrier, not a
   * timing assertion.
   */
  async function waitForLockWaiters(count: number, timeoutMs = 10_000): Promise<void> {
    const reader = ds.createQueryRunner();
    await reader.connect();
    try {
      const deadline = Date.now() + timeoutMs;
      let last = 0;
      for (;;) {
        const rows: Array<{ n: number }> = await reader.query(
          `SELECT count(*)::int AS n
             FROM pg_stat_activity
            WHERE datname = current_database()
              AND state = 'active'
              AND wait_event_type = 'Lock'
              AND query ILIKE '%TENANCY_BRANCH%'`,
        );
        last = Number(rows[0]?.n ?? 0);
        if (last >= count) return;
        if (Date.now() >= deadline) {
          throw new Error(
            `expected ${count} lock waiter(s) on TENANCY_BRANCH* statements, observed ${last}`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    } finally {
      await reader.release();
    }
  }

  it('two sequential PATCH calls to the same branch produce exactly one row (update, not insert)', async () => {
    // First PATCH - creates the row
    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, randomUUID());
    // Second PATCH - should update the same row, not insert a new one
    await service.update(orgId, branchId, { locale: 'ja-JP' }, randomUUID());

    const rows = await ds.getRepository(BranchSettings).find({
      where: { branch_id: branchId, organization_id: orgId },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].time_zone).toBe('Asia/Tokyo');
    expect(rows[0].locale).toBe('ja-JP');
    expect(rows[0].currency).toBeNull();
  });

  it('PATCH to different branches in same org produce separate rows', async () => {
    const anotherBranchId = randomUUID();
    await ds.getRepository(Branch).save({
      id: anotherBranchId,
      organization_id: orgId,
      name: 'Branch A2',
      address: '789 Test Blvd',
      phone: '555-0003',
      is_active: true,
    });

    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, randomUUID());
    await service.update(orgId, anotherBranchId, { time_zone: 'Europe/London' }, randomUUID());

    const rows = await ds.getRepository(BranchSettings).find({
      where: { organization_id: orgId },
    });
    expect(rows).toHaveLength(2);
    const timeZones = rows.map((r) => r.time_zone).sort();
    expect(timeZones).toEqual(['Asia/Tokyo', 'Europe/London']);
  });

  it('PATCH to branch in different org produces separate row', async () => {
    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, randomUUID());
    await service.update(otherOrgId, otherBranchId, { time_zone: 'Europe/Paris' }, randomUUID());

    const orgARows = await ds.getRepository(BranchSettings).find({
      where: { organization_id: orgId },
    });
    const orgBRows = await ds.getRepository(BranchSettings).find({
      where: { organization_id: otherOrgId },
    });
    expect(orgARows).toHaveLength(1);
    expect(orgBRows).toHaveLength(1);
    expect(orgARows[0].time_zone).toBe('Asia/Tokyo');
    expect(orgBRows[0].time_zone).toBe('Europe/Paris');
  });

  it('explicit null clears override back to inherited value', async () => {
    // First set an override
    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, randomUUID());
    let effective = await service.getEffective(orgId, branchId);
    expect(effective.effective.time_zone).toBe('Asia/Tokyo');
    expect(effective.overrides.time_zone).toBe(true);

    // Then clear it with explicit null
    await service.update(orgId, branchId, { time_zone: null }, randomUUID());
    effective = await service.getEffective(orgId, branchId);
    expect(effective.effective.time_zone).toBe('UTC'); // falls back to org setting
    expect(effective.overrides.time_zone).toBe(false);

    // Row should still exist but with null time_zone
    const rows = await ds.getRepository(BranchSettings).find({
      where: { branch_id: branchId, organization_id: orgId },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].time_zone).toBeNull();
  });

  // Tenant isolation, both directions. These run against the real UNIQUE index
  // and the real `where` clause, which is the only place a dropped
  // `organization_id` predicate actually shows up.
  it('refuses a branch owned by another organization in both directions', async () => {
    // Org B's own override, written through the service, not a fixture.
    await service.update(
      otherOrgId,
      otherBranchId,
      { time_zone: 'Europe/Paris' },
      randomUUID(),
    );

    // Org A reads org B's branch.
    const read = service.getEffective(orgId, otherBranchId);
    await expect(read).rejects.toBeInstanceOf(NotFoundException);
    await expect(read).rejects.toThrow(
      'Branch not found or not owned by organization',
    );

    // Org B's row is untouched and still carries its own value.
    const otherOrgRows = await ds.getRepository(BranchSettings).find({
      where: { organization_id: otherOrgId },
    });
    expect(otherOrgRows).toHaveLength(1);
    expect(otherOrgRows[0].time_zone).toBe('Europe/Paris');

    // Org B writes org A's branch: refused, and nothing is written.
    await expect(
      service.update(
        otherOrgId,
        branchId,
        { time_zone: 'Asia/Tokyo' },
        randomUUID(),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    const orgARows = await ds.getRepository(BranchSettings).find({
      where: { organization_id: orgId },
    });
    expect(orgARows).toHaveLength(0);
    expect(await ds.getRepository(BranchSettingsHistory).count({
      where: { organization_id: orgId },
    })).toBe(0);
    // Org B's settings and audit row are byte-for-byte untouched by the denied write.
    const otherOrgHistory = await ds.getRepository(BranchSettingsHistory).find({
      where: { organization_id: otherOrgId },
    });
    expect(otherOrgHistory).toHaveLength(1);
    expect(otherOrgHistory[0].changes).toEqual({
      time_zone: { from: null, to: 'Europe/Paris' },
    });
    expect(await ds.getRepository(BranchSettings).count({
      where: { organization_id: otherOrgId },
    })).toBe(1);
  });

  it('refuses an inactive or unknown branch instead of answering from the org defaults', async () => {
    const inactiveBranchId = randomUUID();
    await ds.getRepository(Branch).save({
      id: inactiveBranchId,
      organization_id: orgId,
      name: 'Branch A (closed)',
      address: '999 Test Rd',
      phone: '555-0009',
      is_active: false,
    });

    await expect(
      service.getEffective(orgId, inactiveBranchId),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getEffective(orgId, randomUUID()),
    ).rejects.toBeInstanceOf(NotFoundException);

    const rows = await ds.getRepository(BranchSettings).find({
      where: { branch_id: inactiveBranchId },
    });
    expect(rows).toHaveLength(0);
  });

  it('records accurate per-PATCH history deltas for omitted, explicit null and no-op updates', async () => {
    const actor1 = randomUUID();
    const actor2 = randomUUID();
    const actor3 = randomUUID();
    const actor4 = randomUUID();
    const actorNoop = randomUUID();

    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, actor1);
    expect(await readSettings()).toMatchObject({
      time_zone: 'Asia/Tokyo',
      locale: null,
      currency: null,
    });
    let history = await readHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      organization_id: orgId,
      branch_id: branchId,
      changed_by: actor1,
      changes: { time_zone: { from: null, to: 'Asia/Tokyo' } },
    });

    // Omitted fields stay untouched and produce no history entry for them.
    await service.update(orgId, branchId, { locale: 'ja-JP' }, actor2);
    expect(await readSettings()).toMatchObject({
      time_zone: 'Asia/Tokyo',
      locale: 'ja-JP',
      currency: null,
    });
    history = await readHistory();
    expect(history).toHaveLength(2);
    expect(history.find((row) => row.changed_by === actor2)?.changes).toEqual({
      locale: { from: null, to: 'ja-JP' },
    });
    expect(
      Object.keys(
        history.find((row) => row.changed_by === actor2)?.changes ?? {},
      ),
    ).toEqual(['locale']);

    // Multi-field PATCH records one row with both changed fields.
    await service.update(
      orgId,
      branchId,
      { time_zone: 'Europe/London', currency: 'GBP' },
      actor3,
    );
    expect(await readSettings()).toMatchObject({
      time_zone: 'Europe/London',
      locale: 'ja-JP',
      currency: 'GBP',
    });
    history = await readHistory();
    expect(history).toHaveLength(3);
    expect(history.find((row) => row.changed_by === actor3)?.changes).toEqual({
      time_zone: { from: 'Asia/Tokyo', to: 'Europe/London' },
      currency: { from: null, to: 'GBP' },
    });

    // Explicit null clears the override and records from:value, to:null.
    await service.update(orgId, branchId, { locale: null }, actor4);
    expect(await readSettings()).toMatchObject({
      time_zone: 'Europe/London',
      locale: null,
      currency: 'GBP',
    });
    history = await readHistory();
    expect(history).toHaveLength(4);
    expect(history.find((row) => row.changed_by === actor4)?.changes).toEqual({
      locale: { from: 'ja-JP', to: null },
    });

    // Same-value and empty PATCHes are no-ops: no history row is written.
    await service.update(orgId, branchId, { time_zone: 'Europe/London' }, actorNoop);
    await service.update(orgId, branchId, {}, actorNoop);
    history = await readHistory();
    expect(history).toHaveLength(4);
    expect(history.some((row) => row.changed_by === actorNoop)).toBe(false);
    expect(await readSettings()).toMatchObject({
      time_zone: 'Europe/London',
      locale: null,
      currency: 'GBP',
    });
  });

  it('rolls back the settings write when the history write fails', async () => {
    const seedActor = randomUUID();
    const failActor = randomUUID();
    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, seedActor);

    const constraint = `CK_f23_rollback_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    await ds.query(
      `ALTER TABLE "TENANCY_BRANCH_SETTINGS_HISTORY"
       ADD CONSTRAINT "${constraint}"
       CHECK ("changed_by" IS DISTINCT FROM '${failActor}'::uuid)`,
    );
    try {
      await expect(
        service.update(orgId, branchId, { time_zone: 'Europe/Paris' }, failActor),
      ).rejects.toThrow();
    } finally {
      await ds.query(
        `ALTER TABLE "TENANCY_BRANCH_SETTINGS_HISTORY"
         DROP CONSTRAINT IF EXISTS "${constraint}"`,
      );
    }

    // Independent reads: settings unchanged and no partial history row.
    expect(await readSettings()).toMatchObject({
      time_zone: 'Asia/Tokyo',
      locale: null,
      currency: null,
    });
    const history = await readHistory();
    expect(history).toHaveLength(1);
    expect(history[0].changed_by).toBe(seedActor);
  });

  it('serializes concurrent disjoint PATCHes without lost updates or stale deltas', async () => {
    const seedActor = randomUUID();
    const actorA = randomUUID();
    const actorB = randomUUID();
    await service.update(orgId, branchId, { currency: 'USD' }, seedActor);

    const observer = ds.createQueryRunner();
    await observer.connect();
    await observer.startTransaction();
    let a: ReturnType<BranchSettingsService['update']> | undefined;
    let b: ReturnType<BranchSettingsService['update']> | undefined;
    try {
      await observer.manager.findOneOrFail(BranchSettings, {
        where: { branch_id: branchId, organization_id: orgId },
        lock: { mode: 'pessimistic_write' },
      });
      a = service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, actorA);
      await waitForLockWaiters(1);
      b = service.update(orgId, branchId, { locale: 'ja-JP' }, actorB);
      await waitForLockWaiters(2);
      await observer.rollbackTransaction();
      const results = await Promise.allSettled([a, b]);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'fulfilled',
      ]);
    } finally {
      if (observer.isTransactionActive) await observer.rollbackTransaction();
      await observer.release();
      if (a && b) await Promise.allSettled([a, b]);
    }

    expect(await readSettings()).toMatchObject({
      time_zone: 'Asia/Tokyo',
      locale: 'ja-JP',
      currency: 'USD',
    });
    const history = await readHistory();
    expect(history.find((row) => row.changed_by === actorA)?.changes).toEqual({
      time_zone: { from: null, to: 'Asia/Tokyo' },
    });
    expect(history.find((row) => row.changed_by === actorB)?.changes).toEqual({
      locale: { from: null, to: 'ja-JP' },
    });
  });

  it('serializes concurrent same-field PATCHes so each delta follows the committed prior value', async () => {
    const seedActor = randomUUID();
    const actorA = randomUUID();
    const actorB = randomUUID();
    await service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, seedActor);

    const observer = ds.createQueryRunner();
    await observer.connect();
    await observer.startTransaction();
    let a: ReturnType<BranchSettingsService['update']> | undefined;
    let b: ReturnType<BranchSettingsService['update']> | undefined;
    try {
      await observer.manager.findOneOrFail(BranchSettings, {
        where: { branch_id: branchId, organization_id: orgId },
        lock: { mode: 'pessimistic_write' },
      });
      a = service.update(orgId, branchId, { time_zone: 'Europe/London' }, actorA);
      await waitForLockWaiters(1);
      b = service.update(
        orgId,
        branchId,
        { time_zone: 'America/New_York' },
        actorB,
      );
      await waitForLockWaiters(2);
      await observer.rollbackTransaction();
      const results = await Promise.allSettled([a, b]);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'fulfilled',
      ]);
    } finally {
      if (observer.isTransactionActive) await observer.rollbackTransaction();
      await observer.release();
      if (a && b) await Promise.allSettled([a, b]);
    }

    expect(await readSettings()).toMatchObject({
      time_zone: 'America/New_York',
      locale: null,
      currency: null,
    });
    const history = await readHistory();
    expect(history.find((row) => row.changed_by === actorA)?.changes).toEqual({
      time_zone: { from: 'Asia/Tokyo', to: 'Europe/London' },
    });
    expect(history.find((row) => row.changed_by === actorB)?.changes).toEqual({
      time_zone: { from: 'Europe/London', to: 'America/New_York' },
    });
  });

  it('serializes concurrent first-time creation into one row with both history deltas', async () => {
    const actorA = randomUUID();
    const actorB = randomUUID();
    const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
    const triggerFn = `f23_block_insert_${suffix}`;
    const triggerName = `trg_f23_block_insert_${suffix}`;
    const advisoryKey = 23002401;
    const holder = ds.createQueryRunner();
    await holder.connect();
    await ds.query(
      `CREATE FUNCTION "${triggerFn}"() RETURNS trigger AS $$
       BEGIN
         IF NEW.branch_id = '${branchId}'::uuid THEN
           PERFORM pg_advisory_xact_lock(${advisoryKey}::bigint);
         END IF;
         RETURN NEW;
       END;
       $$ LANGUAGE plpgsql`,
    );
    await ds.query(
      `CREATE TRIGGER "${triggerName}"
       BEFORE INSERT ON "TENANCY_BRANCH_SETTINGS"
       FOR EACH ROW EXECUTE FUNCTION "${triggerFn}"()`,
    );
    let a: ReturnType<BranchSettingsService['update']> | undefined;
    let b: ReturnType<BranchSettingsService['update']> | undefined;
    try {
      await holder.query('SELECT pg_advisory_lock($1::bigint)', [advisoryKey]);
      a = service.update(orgId, branchId, { time_zone: 'Asia/Tokyo' }, actorA);
      b = service.update(orgId, branchId, { locale: 'ja-JP' }, actorB);
      await waitForLockWaiters(2);
      await holder.query('SELECT pg_advisory_unlock($1::bigint)', [advisoryKey]);
      const results = await Promise.allSettled([a, b]);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'fulfilled',
      ]);
    } finally {
      await holder.query('SELECT pg_advisory_unlock_all()').catch(() => undefined);
      await holder.release();
      await ds.query(
        `DROP TRIGGER IF EXISTS "${triggerName}" ON "TENANCY_BRANCH_SETTINGS"`,
      );
      await ds.query(`DROP FUNCTION IF EXISTS "${triggerFn}"()`);
      if (a && b) await Promise.allSettled([a, b]);
    }

    const rows = await ds.getRepository(BranchSettings).find({
      where: { branch_id: branchId, organization_id: orgId },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      time_zone: 'Asia/Tokyo',
      locale: 'ja-JP',
      currency: null,
    });
    const history = await readHistory();
    expect(history).toHaveLength(2);
    expect(history.find((row) => row.changed_by === actorA)?.changes).toEqual({
      time_zone: { from: null, to: 'Asia/Tokyo' },
    });
    expect(history.find((row) => row.changed_by === actorB)?.changes).toEqual({
      locale: { from: null, to: 'ja-JP' },
    });
  });
});

describeIntegration('ValidationPipe integration for UpdateBranchSettingsDto (Fix 1)', () => {
  it('preserves decorated DTO properties through ValidationPipe with whitelist: true', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const result = await pipe.transform(
      { time_zone: 'Asia/Tokyo' },
      { type: 'body', metatype: UpdateBranchSettingsDto },
    );
    expect(result.time_zone).toBe('Asia/Tokyo');
    expect(result.locale).toBeUndefined();
    expect(result.currency).toBeUndefined();
  });

  it('allows explicit null to clear an override', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const result = await pipe.transform(
      { time_zone: null, locale: 'en-US' },
      { type: 'body', metatype: UpdateBranchSettingsDto },
    );
    expect(result.time_zone).toBeNull();
    expect(result.locale).toBe('en-US');
  });

  it('strips unknown properties', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const result = await pipe.transform(
      { time_zone: 'Asia/Tokyo', unknown_field: 'should be stripped' },
      { type: 'body', metatype: UpdateBranchSettingsDto },
    );
    expect(result.time_zone).toBe('Asia/Tokyo');
    expect((result as Record<string, unknown>).unknown_field).toBeUndefined();
  });
});