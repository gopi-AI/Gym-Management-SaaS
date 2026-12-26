import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { OutboxEntity } from './outbox.entity';
import { OutboxService } from './outbox.service';

const database = process.env.OUTBOX_TEST_DATABASE;
const integration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;
const INDEX_NAME = 'IDX_shared_outbox_claim';

integration('Outbox organization attribution and claim index on PostgreSQL', () => {
  let db: DataSource;
  let events: Repository<OutboxEntity>;
  let service: OutboxService;
  const fixtures: string[] = [];

  beforeAll(async () => {
    const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD } = process.env;
    if (!database || !/^gym_test_outbox_[a-z0-9_]+$/.test(database) ||
        DB_HOST !== '127.0.0.1' || !DB_PORT || !DB_USERNAME || !DB_PASSWORD) {
      throw new Error('Outbox schema tests require an explicit local gym_test_outbox_* database');
    }
    db = new DataSource({
      type: 'postgres', host: DB_HOST, port: Number(DB_PORT), username: DB_USERNAME,
      password: DB_PASSWORD, database, entities: [OutboxEntity],
      synchronize: false, extra: { options: '-c statement_timeout=5000' },
    });
    await db.initialize();
    events = db.getRepository(OutboxEntity);
    service = new OutboxService(events);
  });

  afterEach(async () => {
    if (fixtures.length) await events.delete(fixtures.splice(0));
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  async function track<T extends OutboxEntity>(row: T): Promise<T> {
    fixtures.push(row.id);
    return row;
  }

  async function rawRow(id: string): Promise<{ organization_id: string | null; payload: string }> {
    const rows = await db.query(
      'SELECT "organization_id"::text AS organization_id, payload FROM "shared"."outbox" WHERE id = $1',
      [id],
    );
    return rows[0];
  }

  it('has a nullable uuid organization_id and a valid partial btree claim index', async () => {
    const columns = await db.query(
      `SELECT data_type, is_nullable, column_default
         FROM information_schema.columns
        WHERE table_schema = 'shared' AND table_name = 'outbox'
          AND column_name = 'organization_id'`,
    );
    expect(columns).toEqual([{ data_type: 'uuid', is_nullable: 'YES', column_default: null }]);

    const foreignKeys = await db.query(
      `SELECT count(*)::int AS n FROM pg_constraint
        WHERE conrelid = '"shared"."outbox"'::regclass AND contype = 'f'`,
    );
    expect(foreignKeys[0].n).toBe(0);

    const indexRows = await db.query(
      `SELECT i.indisvalid, i.indisready, i.indisunique,
              pg_get_indexdef(i.indexrelid) AS index_def,
              pg_get_expr(i.indpred, i.indrelid) AS predicate
         FROM pg_index i
         JOIN pg_class ix ON ix.oid = i.indexrelid
         JOIN pg_namespace n ON n.oid = ix.relnamespace
        WHERE n.nspname = 'shared' AND ix.relname = $1`,
      [INDEX_NAME],
    );
    expect(indexRows).toHaveLength(1);
    expect(indexRows[0]).toMatchObject({
      indisvalid: true,
      indisready: true,
      indisunique: false,
    });
    expect(indexRows[0].index_def).toMatch(/\("createdAt",\s+"?id"?\)/);
    expect(indexRows[0].predicate).toMatch(/processed.*false/i);
    expect(indexRows[0].predicate).toMatch(/"deadLettered".*false/i);
  });

  it('persists organization_id from the authorized envelope identity only', async () => {
    const organizationId = randomUUID();
    const innerOrganizationId = randomUUID();
    const correlationId = randomUUID();
    const created = await track(await service.saveEventEnvelope(
      'F17EnvelopeTest', 'v1', organizationId,
      { organizationId: innerOrganizationId }, correlationId,
    ));

    const row = await rawRow(created.id);
    const envelope = JSON.parse(row.payload) as {
      organizationId: string;
      payload: { organizationId: string };
    };
    expect(row.organization_id).toBe(organizationId);
    expect(envelope.organizationId).toBe(organizationId);
    expect(envelope.payload.organizationId).toBe(innerOrganizationId);
    expect((await events.findOneByOrFail({ id: created.id })).organizationId).toBe(organizationId);
  });

  it('leaves legacy saveEvent and pre-column rows with NULL organization_id', async () => {
    const correlationId = randomUUID();
    const legacy = await track(await service.saveEvent(
      'F17LegacyTest', '{"memberId":"legacy"}', correlationId,
    ));
    expect((await rawRow(legacy.id)).organization_id).toBeNull();
    expect((await events.findOneByOrFail({ id: legacy.id })).organizationId).toBeNull();

    const rawId = randomUUID();
    fixtures.push(rawId);
    await db.query(
      `INSERT INTO "shared"."outbox"
        (id, "eventType", payload, "correlationId")
       VALUES ($1, $2, $3, $4)`,
      [rawId, 'F17PreColumnTest', '{"legacy":true}', randomUUID()],
    );
    expect((await rawRow(rawId)).organization_id).toBeNull();
  });

  it('rolls back organization attribution with a rolled-back transactional envelope', async () => {
    const correlationId = randomUUID();
    await expect(db.transaction(async manager => {
      await service.saveEventEnvelope(
        'F17RollbackTest', 'v1', randomUUID(), {}, correlationId, undefined, manager,
      );
      throw new Error('test rollback');
    })).rejects.toThrow('test rollback');
    expect(await events.countBy({ correlationId })).toBe(0);
  });

  it('keeps the claim path compatible and returns the persisted organization attribution', async () => {
    const organizationId = randomUUID();
    const created = await track(await service.saveEventEnvelope(
      'F17ClaimTest', 'v1', organizationId, { value: 1 },
    ));
    const [claimed] = await service.claimNextBatch(100, 30_000, 'f17-reader');
    expect(claimed.id).toBe(created.id);
    expect(claimed.organizationId).toBe(organizationId);
    expect(JSON.parse(claimed.payload).organizationId).toBe(organizationId);
    expect(await service.hasActiveLease(claimed)).toBe(true);
  });
});
