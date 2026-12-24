/**
 * WP-05 / F-12b correction — database-authoritative global identity-email
 * normalization and uniqueness (real Postgres).
 *
 * WHAT THIS COVERS
 * The canonical database function `public.identity_email_normalize(value)`
 * (`lower(btrim(value, <25 ECMAScript whitespace code points>)
 * COLLATE pg_catalog."und-x-icu")`), the write trigger that applies it to
 * every INSERT/UPDATE of `email`, the unique expression index
 * `UQ_identity_users_email_normalized` over the same expression, and the
 * application paths that delegate to them: creation, direct repository writes,
 * updates, lookups, authentication, exact/mixed/Unicode-whitespace/U+0130/
 * Greek-sigma collisions, inactive identity collisions without automatic
 * reactivation, cross-organization global uniqueness, concurrent registration
 * and concurrent email updates, legacy Unicode resolution without rewriting,
 * and narrow conflict mapping with unrelated database errors rethrown
 * unchanged.
 *
 * NO DATABASE OBJECT IS MOCKED. Every assertion is made against the real
 * migrated PostgreSQL schema and is verified through a second read. The
 * `AuthService` is constructed with a real `IdentityService` and real
 * `ConfigService`/`JwtService`; the cache-manager and MFA collaborators are
 * unused placeholders because `validateUser`/`registerUser` never touch them.
 *
 * RUNNING IT
 *   RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=5433 DB_USERNAME=postgres \
 *     DB_PASSWORD=… DB_DATABASE=gym_wp05_f12b_corr_scratch_tests \
 *     npx jest src/identity/services/identity-email-uniqueness.integration
 * The database must already be migrated with migration 1798000000010 and every
 * row this spec creates is deleted in `afterAll`. Without
 * `RUN_DB_INTEGRATION=1` the whole block reports as SKIPPED.
 */
import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Cache } from 'cache-manager';
import { IdentityService } from './identity.service';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { RegisterDto } from '../dto/register.dto';
import { IdentityUser } from '../entities/identity-users.entity';
import { IdentityRole } from '../entities/identity-roles.entity';
import { IdentityPermission } from '../entities/identity-permissions.entity';
import { IdentityUserRole } from '../entities/identity-user-roles.entity';
import { IdentityRolePermission } from '../entities/identity-role-permissions.entity';
import { IdentityUserOrganization } from '../entities/identity-user-organizations.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import {
  IDENTITY_EMAIL_CONFLICT_MESSAGE,
  IDENTITY_EMAIL_TRIM_CHARACTERS,
  IDENTITY_EMAIL_UNIQUE_INDEX,
  IDENTITY_EMAIL_UPDATE_CONFLICT_MESSAGE,
} from '../identity-email';

const RUN = process.env.RUN_DB_INTEGRATION === '1';
const describeIntegration = RUN ? describe : describe.skip;

const REQUIRED_DB_ENV = [
  'DB_HOST',
  'DB_PORT',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_DATABASE',
] as const;

const FORBIDDEN_DATABASES = new Set(['gym_management']);
const ALLOWED_DATABASE_PATTERN =
  /^gym_(?:[a-z0-9]+_)*(?:scratch|gate|test|verify|ci)(?:_[a-z0-9]+)*$/i;

const FIXTURE_PASSWORD = 'Fixture-Passw0rd-1!';
const SQL_NORMALIZED_EMAIL = 'public.identity_email_normalize("email")';
const TRIGGER_NAME = 'identity_email_normalization_on_write';

interface RawIdentityRow {
  id: string;
  email: string;
  is_active: boolean;
  auth_generation: number;
  password_hash: string;
}

function requireDbConfig(): void {
  const missing = REQUIRED_DB_ENV.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(
      `[identity-email-uniqueness.integration.spec] RUN_DB_INTEGRATION=1 but required DB env vars are missing: ${missing.join(
        ', ',
      )}. Set DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and DB_DATABASE explicitly (no defaults).`,
    );
  }
}

function assertTestDatabase(database: string): void {
  if (FORBIDDEN_DATABASES.has(database)) {
    throw new Error(
      `[identity-email-uniqueness.integration.spec] Refusing to run integration tests against the production database '${database}'.`,
    );
  }
  if (!ALLOWED_DATABASE_PATTERN.test(database)) {
    throw new Error(
      `[identity-email-uniqueness.integration.spec] Refusing to run integration tests against database '${database}': ` +
        `it does not match the scratch/test allowlist ${ALLOWED_DATABASE_PATTERN}. Point DB_DATABASE at a dedicated scratch database.`,
    );
  }
}

describeIntegration('identity email uniqueness (real Postgres)', () => {
  let dataSource: DataSource;
  let users: Repository<IdentityUser>;
  let identity: IdentityService;
  let auth: AuthService;
  let fixtureHash: string;
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    requireDbConfig();
    assertTestDatabase(process.env.DB_DATABASE!);
    dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST!,
      port: parseInt(process.env.DB_PORT!, 10),
      username: process.env.DB_USERNAME!,
      password: process.env.DB_PASSWORD!,
      database: process.env.DB_DATABASE!,
      entities: [__dirname + '/../../**/*.entity{.ts,.js}'],
      synchronize: false,
    });
    await dataSource.initialize();
    users = dataSource.getRepository(IdentityUser);
    identity = new IdentityService(
      users,
      dataSource.getRepository(IdentityRole),
      dataSource.getRepository(IdentityPermission),
      dataSource.getRepository(IdentityUserRole),
      dataSource.getRepository(IdentityRolePermission),
      dataSource.getRepository(IdentityUserOrganization),
    );
    auth = new AuthService(
      new ConfigService({
        NODE_ENV: 'test',
        JWT_SECRET: 'f12b-integration-secret',
        JWT_REFRESH_SECRET: 'f12b-integration-refresh',
      }),
      new JwtService(),
      identity,
      users,
      {} as Cache,
      {} as MfaService,
    );
    fixtureHash = await bcrypt.hash(FIXTURE_PASSWORD, 4);
  }, 30_000);

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    const memberships = dataSource.getRepository(IdentityUserOrganization);
    if (createdUserIds.length) {
      await memberships.delete({ user_id: In(createdUserIds) });
    }
    if (createdOrgIds.length) {
      await memberships.delete({ organization_id: In(createdOrgIds) });
    }
    if (createdUserIds.length) {
      await users.delete({ id: In(createdUserIds) });
    }
    if (createdOrgIds.length) {
      await dataSource.getRepository(Organization).delete({ id: In(createdOrgIds) });
    }
    await dataSource.destroy();
  });

  function trackCreated(user: IdentityUser): IdentityUser {
    createdUserIds.push(user.id);
    return user;
  }

  async function readRawUser(id: string): Promise<RawIdentityRow | null> {
    const rows = await dataSource.query(
      `SELECT id, email, is_active, auth_generation, password_hash
         FROM "IDENTITY_USERS" WHERE id = $1`,
      [id],
    );
    return rows.length ? (rows[0] as RawIdentityRow) : null;
  }

  async function canonicalOf(email: string): Promise<string> {
    const rows = await dataSource.query(
      'SELECT public.identity_email_normalize($1) AS canonical',
      [email],
    );
    return rows[0].canonical as string;
  }

  async function rowsForNormalized(email: string): Promise<Array<{ id: string; email: string; is_active: boolean }>> {
    return dataSource.query(
      `SELECT id, email, is_active FROM "IDENTITY_USERS"
        WHERE ${SQL_NORMALIZED_EMAIL} = public.identity_email_normalize($1) ORDER BY id`,
      [email],
    );
  }

  async function createFixtureUser(rawEmail: string): Promise<IdentityUser> {
    const user = await identity.createUser({
      email: rawEmail,
      passwordHash: fixtureHash,
      firstName: 'Fixture',
      lastName: 'Identity',
    });
    return trackCreated(user);
  }

  /** Simulate a pre-migration stored value by disabling the write trigger for this INSERT. */
  async function seedLegacyUser(rawEmail: string): Promise<IdentityUser> {
    const entity = users.create({
      email: rawEmail,
      password_hash: fixtureHash,
      first_name: 'Legacy',
      last_name: 'Identity',
      is_active: true,
      email_verified: false,
    });
    await dataSource.query(
      `ALTER TABLE "IDENTITY_USERS" DISABLE TRIGGER ${TRIGGER_NAME}`,
    );
    try {
      return trackCreated(await users.save(entity));
    } finally {
      await dataSource.query(
        `ALTER TABLE "IDENTITY_USERS" ENABLE TRIGGER ${TRIGGER_NAME}`,
      );
    }
  }

  it('installs the normalization function, write trigger and valid unique expression index', async () => {
    const indexRows = await dataSource.query(
      `SELECT c.relname AS index_name,
              i.indisunique,
              i.indisvalid,
              i.indisready,
              pg_get_indexdef(i.indexrelid) AS index_def
         FROM pg_index i
         JOIN pg_class c ON c.oid = i.indexrelid
         JOIN pg_class t ON t.oid = i.indrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'IDENTITY_USERS'
          AND c.relname = $1`,
      [IDENTITY_EMAIL_UNIQUE_INDEX],
    );

    expect(indexRows).toHaveLength(1);
    expect(indexRows[0]).toMatchObject({
      index_name: IDENTITY_EMAIL_UNIQUE_INDEX,
      indisunique: true,
      indisvalid: true,
      indisready: true,
    });
    expect(indexRows[0].index_def).toMatch(
      /CREATE UNIQUE INDEX "UQ_identity_users_email_normalized"/,
    );
    expect(indexRows[0].index_def).toMatch(/identity_email_normalize\(\(email\)::text\)/);

    const functionRows = await dataSource.query(
      `SELECT p.provolatile, p.proisstrict, pg_get_functiondef(p.oid) AS def
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'identity_email_normalize'`,
    );
    expect(functionRows).toHaveLength(1);
    expect(functionRows[0].provolatile).toBe('i');
    expect(functionRows[0].proisstrict).toBe(true);
    expect(functionRows[0].def).toContain('COLLATE pg_catalog."und-x-icu"');
    expect(functionRows[0].def).toContain("pg_catalog.btrim(value, E'");
    expect(functionRows[0].def).toContain('IMMUTABLE');

    const triggerRows = await dataSource.query(
      `SELECT t.tgname, pg_get_triggerdef(t.oid) AS def
         FROM pg_trigger t
        WHERE t.tgrelid = 'public."IDENTITY_USERS"'::regclass
          AND t.tgname = $1
          AND NOT t.tgisinternal`,
      [TRIGGER_NAME],
    );
    expect(triggerRows).toHaveLength(1);
    expect(triggerRows[0].def).toMatch(
      /BEFORE INSERT OR UPDATE OF email ON public\."IDENTITY_USERS" FOR EACH ROW EXECUTE FUNCTION (?:public\.)?enforce_identity_email_normalization\(\)/,
    );

    const collationRows = await dataSource.query(
      `SELECT collprovider, collisdeterministic
         FROM pg_collation
        WHERE collname = 'und-x-icu'
          AND collnamespace = 'pg_catalog'::regnamespace`,
    );
    expect(collationRows).toHaveLength(1);
    expect(collationRows[0]).toMatchObject({
      collprovider: 'i',
      collisdeterministic: true,
    });
  });

  it('matches the ECMAScript whitespace set and documented Unicode case mapping', async () => {
    for (const cp of IDENTITY_EMAIL_TRIM_CHARACTERS) {
      const ch = String.fromCodePoint(cp);
      expect(await canonicalOf(`${ch}Mixed.Case@Example.COM${ch}`)).toBe(
        'mixed.case@example.com',
      );
    }
    expect(await canonicalOf('\u0085A@B.com\u0085')).toBe('\u0085a@b.com\u0085');
    expect(await canonicalOf('\u180EA@B.com\u180E')).toBe('\u180ea@b.com\u180e');
    expect(await canonicalOf('\u200BA@B.com\u200B')).toBe('\u200ba@b.com\u200b');
    expect(await canonicalOf('A\tB@Example.com')).toBe('a\tb@example.com');

    expect(await canonicalOf('\u0130@Example.COM')).toBe('i\u0307@example.com');
    expect(await canonicalOf('\u039F\u03A3@Example.COM')).toBe('\u03BF\u03C2@example.com');
    expect(await canonicalOf('\u03A3\u03A3@Example.COM')).toBe('\u03C3\u03C2@example.com');
    expect(await canonicalOf('\u039F\u03A3\u0391@Example.COM')).toBe('\u03BF\u03C3\u03B1@example.com');
    expect(await canonicalOf('\u1E9E@Example.COM')).toBe('\u00DF@example.com');
    expect(await canonicalOf('\uFF21@Example.COM')).toBe('\uFF41@example.com');
    expect(await canonicalOf('E\u0301@Example.COM')).toBe('e\u0301@example.com');
  });

  it('canonicalizes writes through create, direct repository writes and update', async () => {
    const local = `f12b-canon-${randomUUID()}`;
    const created = await createFixtureUser(`\u00A0\u3000Alice.\u0130.${local}@Example.COM\uFEFF`);

    expect(created.email).toBe(`alice.i\u0307.${local}@example.com`);
    const storedCreated = await readRawUser(created.id);
    expect(storedCreated?.email).toBe(`alice.i\u0307.${local}@example.com`);
    const createdMatches = await rowsForNormalized(
      `\u00A0\u3000ALICE.\u0130.${local}@EXAMPLE.COM\uFEFF`,
    );
    expect(createdMatches).toHaveLength(1);
    expect(createdMatches[0].id).toBe(created.id);

    const directLocal = `f12b-canon-direct-${randomUUID()}`;
    const direct = trackCreated(
      await users.save(
        users.create({
          email: `\u00A0\u039F\u03A3.${directLocal}@Example.COM\u3000`,
          password_hash: fixtureHash,
          first_name: 'Direct',
          last_name: 'Writer',
          is_active: true,
          email_verified: false,
        }),
      ),
    );
    expect((await readRawUser(direct.id))?.email).toBe(`\u03BF\u03C3.${directLocal}@example.com`);

    const updated = await identity.updateUser(created.id, {
      email: `  \u039F\u03A3.${local}@Example.COM  `,
    });
    expect(updated?.email).toBe(`\u03BF\u03C3.${local}@example.com`);
    expect((await readRawUser(created.id))?.email).toBe(`\u03BF\u03C3.${local}@example.com`);
  });

  it('resolves mixed-case and Unicode legacy stored values through lookup and authentication without rewriting', async () => {
    const local = `f12b-legacy-${randomUUID()}`;
    const legacyMixedRaw = `Legacy.Mixed.\u0130.${local}@Example.COM`;
    const legacyPaddedRaw = `\u00A0 \u3000Legacy.Padded.\u039F\u03A3.${local}@Example.COM \uFEFF`;
    const legacyMixed = await seedLegacyUser(legacyMixedRaw);
    const legacyPadded = await seedLegacyUser(legacyPaddedRaw);

    expect((await readRawUser(legacyMixed.id))?.email).toBe(legacyMixedRaw);
    expect((await readRawUser(legacyPadded.id))?.email).toBe(legacyPaddedRaw);

    await expect(
      auth.validateUser(`  LEGACY.MIXED.\u0130.${local}@example.com  `, FIXTURE_PASSWORD),
    ).resolves.toEqual({ id: legacyMixed.id, auth_generation: 1 });
    await expect(
      auth.validateUser(
        `\u00A0LEGACY.PADDED.\u039F\u03A3.${local}@EXAMPLE.COM\u3000`,
        FIXTURE_PASSWORD,
      ),
    ).resolves.toEqual({ id: legacyPadded.id, auth_generation: 1 });
    await expect(
      auth.validateUser(`legacy.padded.\u03BF\u03C3.${local}@example.com`, FIXTURE_PASSWORD),
    ).resolves.toEqual({ id: legacyPadded.id, auth_generation: 1 });
    await expect(
      identity.findUserByEmail(`LEGACY.MIXED.i\u0307.${local}@example.com`),
    ).resolves.toMatchObject({ id: legacyMixed.id });
    await expect(
      auth.validateUser(`legacy.mixed.\u0130.${local}@example.com`, 'wrong-password'),
    ).resolves.toBeNull();

    await expect(
      identity.createUser({
        email: `legacy.mixed.i\u0307.${local}@example.com`,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Legacy',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // No rewrite of existing stored values.
    expect((await readRawUser(legacyMixed.id))?.email).toBe(legacyMixedRaw);
    expect((await readRawUser(legacyPadded.id))?.email).toBe(legacyPaddedRaw);
  });

  it('rejects exact, mixed-case, ASCII and Unicode whitespace, U+0130 and Greek-sigma duplicates', async () => {
    const local = `f12b-dupe-${randomUUID()}`;
    const first = await createFixtureUser(`Mixed.\u0130.${local}@Example.COM`);
    const expectedFirst = `mixed.i\u0307.${local}@example.com`;
    expect(first.email).toBe(expectedFirst);

    for (const variant of [
      expectedFirst,
      `MIXED.\u0130.${local.toUpperCase()}@EXAMPLE.COM`,
      `  ${expectedFirst}  `,
      `\u00A0\u3000MIXED.I\u0307.${local}@EXAMPLE.COM\uFEFF`,
    ]) {
      await expect(
        identity.createUser({
          email: variant,
          passwordHash: fixtureHash,
          firstName: 'Duplicate',
          lastName: 'Mixed',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    }
    expect(await rowsForNormalized(expectedFirst)).toHaveLength(1);
    expect((await readRawUser(first.id))?.email).toBe(expectedFirst);

    const greek = await createFixtureUser(`${local}.\u039F\u03A3@Example.COM`);
    const expectedGreek = `${local}.\u03BF\u03C2@example.com`;
    expect(greek.email).toBe(expectedGreek);
    for (const variant of [
      expectedGreek,
      `${local.toUpperCase()}.\u039F\u03A3@EXAMPLE.COM`,
      `\u00A0${local}.\u03BF\u03C2@example.com\u3000`,
    ]) {
      await expect(
        identity.createUser({
          email: variant,
          passwordHash: fixtureHash,
          firstName: 'Duplicate',
          lastName: 'Greek',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    }
    expect(await rowsForNormalized(expectedGreek)).toHaveLength(1);
    expect((await readRawUser(greek.id))?.email).toBe(expectedGreek);
  });

  it('rejects a collision with an inactive identity without reactivating or rewriting it', async () => {
    const local = `f12b-inactive-${randomUUID()}`;
    const user = await createFixtureUser(`Inactive.${local}@Example.COM`);
    await identity.softDeleteUser(user.id);

    const inactive = await readRawUser(user.id);
    expect(inactive).toMatchObject({
      email: `inactive.${local}@example.com`,
      is_active: false,
      auth_generation: 2,
    });

    await expect(
      identity.createUser({
        email: `\u00A0INACTIVE.${local.toUpperCase()}@EXAMPLE.COM\u3000`,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Inactive',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(await readRawUser(user.id)).toEqual(inactive);
    expect(await rowsForNormalized(`inactive.${local}@example.com`)).toHaveLength(1);
    await expect(
      auth.validateUser(`  ${local.toUpperCase()}@EXAMPLE.COM  `, FIXTURE_PASSWORD),
    ).resolves.toBeNull();
    await expect(identity.findUserByEmail(`inactive.${local}@example.com`)).resolves.toBeNull();

    // Reactivation remains an explicit manual operation, not a side effect.
    await identity.updateUser(user.id, { is_active: true });
    await expect(
      auth.validateUser(`inactive.${local}@example.com`, FIXTURE_PASSWORD),
    ).resolves.toEqual({ id: user.id, auth_generation: 2 });
  });

  it('rejects duplicate emails across distinct organizations under global uniqueness', async () => {
    const organizations = dataSource.getRepository(Organization);
    const orgA = await organizations.save(
      organizations.create({
        name: `f12b-org-a-${randomUUID()}`,
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      }),
    );
    const orgB = await organizations.save(
      organizations.create({
        name: `f12b-org-b-${randomUUID()}`,
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      }),
    );
    createdOrgIds.push(orgA.id, orgB.id);

    const local = `f12b-cross-${randomUUID()}`;
    const userA = await createFixtureUser(`Cross.\u0130.${local}@Example.COM`);
    const userB = await createFixtureUser(`cross-b.${local}@example.com`);
    await identity.assignUserToOrganization(userA.id, orgA.id);
    await identity.assignUserToOrganization(userB.id, orgB.id);
    await expect(identity.isUserInOrganization(userA.id, orgA.id)).resolves.toBe(true);
    await expect(identity.isUserInOrganization(userB.id, orgB.id)).resolves.toBe(true);

    await expect(
      identity.createUser({
        email: `\u00A0CROSS.I\u0307.${local.toUpperCase()}@EXAMPLE.COM\u3000`,
        passwordHash: fixtureHash,
        firstName: 'Second',
        lastName: 'Organization',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      identity.updateUser(userB.id, { email: `  CROSS.\u0130.${local}@Example.COM  ` }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect((await readRawUser(userA.id))?.email).toBe(`cross.i\u0307.${local}@example.com`);
    expect((await readRawUser(userB.id))?.email).toBe(`cross-b.${local}@example.com`);
    expect(await rowsForNormalized(`cross.\u0130.${local}@example.com`)).toHaveLength(1);
  });

  it('allows exactly one winner among concurrent registrations for one normalized email', async () => {
    const local = `f12b-race-${randomUUID()}`;
    const base = `${local}@example.test`;
    const variants = [
      base,
      base.toUpperCase(),
      `  ${base}  `,
      `\u00A0\u3000${base.toUpperCase()}\uFEFF`,
    ];

    const outcomes = await Promise.allSettled(
      variants.map((email) =>
        identity.createUser({
          email,
          passwordHash: fixtureHash,
          firstName: 'Race',
          lastName: 'Registration',
        }),
      ),
    );
    const fulfilled = outcomes.filter(
      (outcome): outcome is PromiseFulfilledResult<IdentityUser> => outcome.status === 'fulfilled',
    );
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(variants.length - 1);
    for (const failure of rejected) {
      expect(failure.reason).toBeInstanceOf(ConflictException);
      expect((failure.reason as Error).message).toBe(IDENTITY_EMAIL_CONFLICT_MESSAGE);
    }
    const winner = trackCreated(fulfilled[0].value);
    expect(winner.email).toBe(base);

    const matching = await rowsForNormalized(base);
    expect(matching).toHaveLength(1);
    expect(matching[0].id).toBe(winner.id);
    expect((await readRawUser(winner.id))?.email).toBe(base);
  });

  it('allows exactly one winner among concurrent email updates to one normalized address', async () => {
    const local = `f12b-update-race-${randomUUID()}`;
    const originalA = `race-a.${local}@example.test`;
    const originalB = `race-b.${local}@example.test`;
    const userA = await createFixtureUser(` ${originalA} `);
    const userB = await createFixtureUser(originalB);
    const target = `race-target.${local}@example.test`;

    const outcomes = await Promise.allSettled([
      identity.updateUser(userA.id, { email: `  ${target.toUpperCase()}\u00A0` }),
      identity.updateUser(userB.id, { email: target }),
    ]);
    const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect((rejected[0].reason as Error).message).toBe(
      IDENTITY_EMAIL_UPDATE_CONFLICT_MESSAGE,
    );

    const targetRows = await rowsForNormalized(target);
    expect(targetRows).toHaveLength(1);
    const rowA = await readRawUser(userA.id);
    const rowB = await readRawUser(userB.id);
    if (targetRows[0].id === userA.id) {
      expect(rowA?.email).toBe(target);
      expect(rowB?.email).toBe(originalB);
    } else {
      expect(targetRows[0].id).toBe(userB.id);
      expect(rowB?.email).toBe(target);
      expect(rowA?.email).toBe(originalA);
    }
  });

  it('normalizes registration through AuthService and refuses a duplicate without a second row', async () => {
    const local = `f12b-register-${randomUUID()}`;
    const first = trackCreated(
      await auth.registerUser({
        email: `  Register.\u0130.${local}@Example.COM `,
        password: FIXTURE_PASSWORD,
        first_name: 'Register',
        last_name: 'Fixture',
      } as RegisterDto),
    );
    const expected = `register.i\u0307.${local}@example.com`;
    expect(first.email).toBe(expected);

    const failure = await auth
      .registerUser({
        email: `REGISTER.I\u0307.${local.toUpperCase()}@EXAMPLE.COM`,
        password: 'Other-Passw0rd-2!',
        first_name: 'Register',
        last_name: 'Duplicate',
      } as RegisterDto)
      .catch((error) => error);
    expect(failure).toBeInstanceOf(ConflictException);
    expect((failure as Error).message).toBe(IDENTITY_EMAIL_CONFLICT_MESSAGE);

    expect(await rowsForNormalized(expected)).toHaveLength(1);
    await expect(
      auth.validateUser(expected, FIXTURE_PASSWORD),
    ).resolves.toMatchObject({ id: first.id });
  });

  it('canonicalizes direct repository writes and lets the index reject a raw duplicate', async () => {
    const local = `f12b-direct-${randomUUID()}`;
    const rawEmail = `\u00A0Direct.\u0130.${local}@Example.COM\uFEFF`;
    const direct = trackCreated(
      await users.save(
        users.create({
          email: rawEmail,
          password_hash: fixtureHash,
          first_name: 'Direct',
          last_name: 'Repository',
          is_active: true,
          email_verified: false,
        }),
      ),
    );
    const expected = `direct.i\u0307.${local}@example.com`;
    expect((await readRawUser(direct.id))?.email).toBe(expected);

    const duplicateError = await users
      .save(
        users.create({
          email: `DIRECT.I\u0307.${local.toUpperCase()}@EXAMPLE.COM`,
          password_hash: fixtureHash,
          first_name: 'Raw',
          last_name: 'Duplicate',
          is_active: true,
          email_verified: false,
        }),
      )
      .catch((error) => error);
    expect(duplicateError).toMatchObject({
      driverError: { code: '23505', constraint: IDENTITY_EMAIL_UNIQUE_INDEX },
    });
    expect(await rowsForNormalized(expected)).toHaveLength(1);
  });

  it('rethrows unrelated database failures unchanged on create and update', async () => {
    const longEmail = `${'a'.repeat(250)}@example.test`;

    const createError = await identity
      .createUser({
        email: longEmail,
        passwordHash: fixtureHash,
        firstName: 'Long',
        lastName: 'Create',
      })
      .catch((error) => error);
    expect(createError).not.toBeInstanceOf(ConflictException);
    expect(
      String((createError as { driverError?: { code?: string }; code?: string })?.driverError?.code ??
        (createError as { code?: string })?.code),
    ).toBe('22001');

    const user = await createFixtureUser(`short.${randomUUID()}@example.test`);
    const updateError = await identity
      .updateUser(user.id, { email: longEmail })
      .catch((error) => error);
    expect(updateError).not.toBeInstanceOf(ConflictException);
    expect(
      String((updateError as { driverError?: { code?: string }; code?: string })?.driverError?.code ??
        (updateError as { code?: string })?.code),
    ).toBe('22001');
    expect((await readRawUser(user.id))?.email).toBe(user.email);
  });
});
