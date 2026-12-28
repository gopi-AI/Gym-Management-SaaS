import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { IdentityService } from '../../identity/services/identity.service';
import { OutboxEntity } from '../../shared/outbox/outbox.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { S3Service } from '../../shared/storage/s3.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { Branch } from '../../tenancy/entities/branch.entity';
import { MemberConsent } from '../entities/consent-log.entity';
import { ConsentType } from '../entities/consent-type.enum';
import { DocumentType } from '../entities/document-type.enum';
import { MemberDocument } from '../entities/member-document.entity';
import { Member } from '../entities/member.entity';
import { ConsentsService } from './consents.service';
import { DocumentsService } from './documents.service';

const describeIntegration = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;

describeIntegration('member document and consent ownership (real PostgreSQL)', () => {
  const orgA = randomUUID();
  const orgB = randomUUID();
  const memberA = randomUUID();
  const sibling = randomUUID();
  const memberB = randomUUID();
  const memberIds = [memberA, sibling, memberB];
  const actorA = randomUUID();
  const actorB = randomUUID();
  const file = Buffer.from('synthetic consent form');
  const upload = { document_type: DocumentType.CONSENT_FORM, file_name: 'consent.pdf' };
  const grant = {
    consent_type: ConsentType.GDPR, is_given: true, given_at: '2026-12-03T00:00:00Z',
  };
  const revoke = { consent_type: ConsentType.GDPR, revoked_at: '2026-12-03T00:01:00Z' };

  let dataSource: DataSource;
  let members: Repository<Member>;
  let documentRows: Repository<MemberDocument>;
  let consentRows: Repository<MemberConsent>;
  let outboxRows: Repository<OutboxEntity>;
  let docs: DocumentsService;
  let consents: ConsentsService;
  let tenant: TenantContextService;
  let outbox: OutboxService;

  const storage = new Map<string, Buffer>();
  const writeObject = jest.fn<ReturnType<S3Service['upload']>, Parameters<S3Service['upload']>>();
  const deleteObject = jest.fn<ReturnType<S3Service['delete']>, Parameters<S3Service['delete']>>();
  const s3: S3Service = {
    buildKey: new S3Service().buildKey,
    upload: writeObject,
    delete: deleteObject,
  };

  function asA<T>(operation: () => T): T {
    return tenant.runWithContext({ userId: actorA, requestedOrganizationId: orgA }, operation);
  }

  function asB<T>(operation: () => T): T {
    return tenant.runWithContext({ userId: actorB, requestedOrganizationId: orgB }, operation);
  }

  async function snapshot() {
    return {
      documents: await documentRows.find({ where: { member_id: In(memberIds) }, order: { id: 'ASC' } }),
      consents: await consentRows.find({ where: { member_id: In(memberIds) }, order: { id: 'ASC' } }),
      events: await outboxRows.find({ where: { correlationId: In(memberIds) }, order: { id: 'ASC' } }),
      objects: [...storage.entries()],
    };
  }

  async function clearFixtures() {
    await outboxRows.delete({ correlationId: In(memberIds) });
    await consentRows.delete({ member_id: In(memberIds) });
    await documentRows.delete({ member_id: In(memberIds) });
    await members.delete({ id: In(memberIds) });
  }

  beforeAll(async () => {
    const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_DATABASE } = process.env;
    if (!DB_HOST || !DB_PORT || !DB_USERNAME || DB_PASSWORD === undefined ||
        !DB_DATABASE || !/^gym_(?:[a-z0-9]+_)*(?:scratch|gate|test|verify|ci)(?:_[a-z0-9]+)*$/i.test(DB_DATABASE)) {
      throw new Error('WP-09 requires explicit DB connection variables and a designated scratch database');
    }
    dataSource = new DataSource({
      type: 'postgres',
      host: DB_HOST,
      port: Number(DB_PORT),
      username: DB_USERNAME,
      password: DB_PASSWORD,
      database: DB_DATABASE,
      entities: [__dirname + '/../../**/*.entity{.ts,.js}'],
      synchronize: false,
    });
    await dataSource.initialize();
    members = dataSource.getRepository(Member);
    documentRows = dataSource.getRepository(MemberDocument);
    consentRows = dataSource.getRepository(MemberConsent);
    outboxRows = dataSource.getRepository(OutboxEntity);
    const identity = {
      isUserInOrganization: async (userId: string, orgId: string) =>
        (userId === actorA && orgId === orgA) || (userId === actorB && orgId === orgB),
    };
    tenant = new TenantContextService(identity as IdentityService, dataSource.getRepository(Branch));
    outbox = new OutboxService(outboxRows);
    docs = new DocumentsService(documentRows, tenant, s3, members);
    consents = new ConsentsService(consentRows, dataSource, tenant, outbox, members, documentRows);
  });

  beforeEach(async () => {
    storage.clear();
    writeObject.mockImplementation(async (key, data) => {
      storage.set(key, data);
      return { key, etag: 'synthetic' };
    });
    deleteObject.mockImplementation(async (key) => {
      storage.delete(key);
    });
    await members.insert([
      { id: memberA, organization_id: orgA, local_id: 1 },
      { id: sibling, organization_id: orgA, local_id: 2 },
      { id: memberB, organization_id: orgB, local_id: 1 },
    ].map((row) => ({
      ...row, branch_id: randomUUID(), global_uuid: randomUUID(), first_name: 'Synthetic', last_name: 'Member',
    })));
  });

  afterEach(async () => {
    if (dataSource?.isInitialized) await clearFixtures();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it('uploads and reads an owned document, then soft-deletes metadata without touching the object', async () => {
    const document = await asA(() => docs.upload(memberA, upload, file));
    expect(await asA(() => docs.findOne(memberA, document.id))).toMatchObject({
      ...upload, member_id: memberA, organization_id: orgA, uploaded_by: actorA,
    });
    expect((await asA(() => docs.findAll(memberA))).map((row) => row.id)).toEqual([document.id]);
    expect(storage.get(document.s3_key)).toEqual(file);
    await asA(() => docs.softDelete(memberA, document.id));
    expect(await documentRows.findOneByOrFail({ id: document.id })).toMatchObject({ is_active: false });
    expect(await asA(() => docs.findAll(memberA))).toEqual([]);
    expect(storage.get(document.s3_key)).toEqual(file);
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('denies foreign and mismatched document operations without changing database or storage', async () => {
    const local = await asA(() => docs.upload(memberA, upload, file));
    const foreign = await asB(() => docs.upload(memberB, upload, file));
    const before = await snapshot();
    writeObject.mockClear();
    await expect(asA(() => docs.upload(memberB, upload, file))).rejects.toThrow('Member not found');
    await expect(asA(() => docs.findAll(memberB))).rejects.toThrow('Member not found');
    for (const [parent, child] of [[memberA, foreign.id], [memberB, local.id], [sibling, local.id]]) {
      await expect(asA(() => docs.findOne(parent, child))).rejects.toThrow('Document not found');
      await expect(asA(() => docs.softDelete(parent, child))).rejects.toThrow('Document not found');
    }
    expect(await snapshot()).toEqual(before);
    expect(writeObject).not.toHaveBeenCalled();
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('hides legacy documents whose row matches the caller but whose parent belongs to another organization', async () => {
    const foreign = await asB(() => docs.upload(memberB, upload, file));
    await documentRows.update({ id: foreign.id }, { organization_id: orgA });
    const before = await snapshot();
    await expect(asA(() => docs.findAll(memberB))).rejects.toThrow('Member not found');
    await expect(asA(() => docs.findOne(memberB, foreign.id))).rejects.toThrow('Document not found');
    await expect(asA(() => docs.softDelete(memberB, foreign.id))).rejects.toThrow('Document not found');
    expect(await snapshot()).toEqual(before);
  });

  it('persists an owned grant and revocation with tenant-consistent outbox events', async () => {
    const document = await asA(() => docs.upload(memberA, upload, file));
    const given = await asA(() => consents.grant(memberA, { ...grant, document_id: document.id }));
    expect(await asA(() => consents.getCurrentStatus(memberA, ConsentType.GDPR)))
      .toMatchObject({ id: given.id, document_id: document.id, is_given: true });
    const revoked = await asA(() => consents.revoke(memberA, revoke));
    expect(await asA(() => consents.getAllCurrentStatuses(memberA))).toMatchObject({
      [ConsentType.GDPR]: { id: revoked.id, is_given: false },
    });
    expect(await consentRows.countBy({ organization_id: orgA, member_id: memberA })).toBe(2);
    const events = await outboxRows.findBy({ correlationId: memberA });
    expect(events).toHaveLength(2);
    expect(events.map((event) => JSON.parse(event.payload))).toEqual(expect.arrayContaining([
      expect.objectContaining({ eventType: 'MemberConsentGiven.v1', organizationId: orgA,
        payload: expect.objectContaining({ memberId: memberA, consentId: given.id }) }),
      expect.objectContaining({ eventType: 'MemberConsentRevoked.v1', organizationId: orgA,
        payload: expect.objectContaining({ memberId: memberA, consentId: revoked.id }) }),
    ]));
  });

  it('denies foreign consent operations and mismatched document references without changing rows, events or objects', async () => {
    const local = await asA(() => docs.upload(memberA, upload, file));
    const foreign = await asB(() => docs.upload(memberB, upload, file));
    // A legacy ledger row would otherwise let revoke's active-grant lookup succeed.
    await consentRows.save({ ...grant, given_at: new Date(grant.given_at), organization_id: orgA, member_id: memberB });
    const before = await snapshot();
    await expect(asA(() => consents.grant(memberB, grant))).rejects.toThrow('Member not found');
    await expect(asA(() => consents.grant(memberB, { ...grant, document_id: local.id }))).rejects.toThrow('Member not found');
    await expect(asA(() => consents.revoke(memberB, revoke))).rejects.toThrow('Member not found');
    await expect(asA(() => consents.findAll(memberB))).rejects.toThrow('Member not found');
    await expect(asA(() => consents.getCurrentStatus(memberB, ConsentType.GDPR))).rejects.toThrow('Member not found');
    await expect(asA(() => consents.getAllCurrentStatuses(memberB))).rejects.toThrow('Member not found');
    for (const [parent, child] of [[memberA, foreign.id], [sibling, local.id], [memberA, randomUUID()]]) {
      await expect(asA(() => consents.grant(parent, { ...grant, document_id: child }))).rejects.toThrow('Document not found');
    }
    expect(await snapshot()).toEqual(before);
  });

  it('redacts an unowned legacy document link without modifying the historical consent', async () => {
    const foreign = await asB(() => docs.upload(memberB, upload, file));
    const given = await asA(() => consents.grant(memberA, grant));
    await consentRows.update({ id: given.id }, { document_id: foreign.id });
    const before = await snapshot();
    expect(await asA(() => consents.findAll(memberA))).toMatchObject([{ id: given.id, document_id: null }]);
    expect(await asA(() => consents.getCurrentStatus(memberA, ConsentType.GDPR))).toMatchObject({ document_id: null });
    expect(await asA(() => consents.getAllCurrentStatuses(memberA))).toMatchObject({
      [ConsentType.GDPR]: { document_id: null },
    });
    expect(await snapshot()).toEqual(before);
  });

  it('rolls back a valid consent grant if its outbox envelope cannot be saved', async () => {
    const before = await snapshot();
    const fail = jest.spyOn(outbox, 'saveEventEnvelope').mockRejectedValueOnce(new Error('synthetic outbox failure'));
    try {
      await expect(asA(() => consents.grant(memberA, grant))).rejects.toThrow('synthetic outbox failure');
      expect(await snapshot()).toEqual(before);
    } finally {
      fail.mockRestore();
    }
  });
});
