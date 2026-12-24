/**
 * WP-05 / F-12b — global case-insensitive identity-email uniqueness (real Postgres).
 *
 * WHAT THIS COVERS
 * The unique expression index `UQ_identity_users_email_normalized`
 * (`lower(btrim(email, E' \t\n\r\f\013'))`) and the application paths that rely
 * on it: normalized creation, exact/mixed/whitespace collisions, inactive
 * identity collisions without automatic reactivation, cross-organization
 * global uniqueness, concurrent registration and concurrent email updates,
 * resolution of legacy mixed-case/padded stored emails through login and
 * identity lookup, and narrow conflict mapping with unrelated database errors
 * rethrown unchanged.
 *
 * NO DATABASE OBJECT IS MOCKED. Every assertion is made against the real
 * migrated PostgreSQL schema and is verified through a second read. The
 * `AuthService` is constructed with a real `IdentityService` and real
 * `ConfigService`/`JwtService`; the cache-manager and MFA collaborators are
 * unused placeholders because `validateUser`/`registerUser` never touch them.
 *
 * RUNNING IT
 *   RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=5433 DB_USERNAME=postgres \
 *     DB_PASSWORD=… DB_DATABASE=gym_wp05_f12b_scratch_tests \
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
  IDENTITY_EMAIL_UNIQUE_INDEX,
  IDENTITY_EMAIL_UPDATE_CONFLICT_MESSAGE,
  normalizeIdentityEmail,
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
const SQL_NORMALIZED_EMAIL = `lower(btrim("email", E' \\t\\n\\r\\f\\013'))`;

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

  async function rowsForNormalized(email: string): Promise<Array<{ id: string; email: string; is_active: boolean }>> {
    return dataSource.query(
      `SELECT id, email, is_active FROM "IDENTITY_USERS"
        WHERE ${SQL_NORMALIZED_EMAIL} = $1 ORDER BY id`,
      [normalizeIdentityEmail(email)],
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

  /** Simulate a pre-migration stored value by writing the raw column value. */
  async function seedLegacyUser(rawEmail: string): Promise<IdentityUser> {
    const entity = users.create({
      email: rawEmail,
      password_hash: fixtureHash,
      first_name: 'Legacy',
      last_name: 'Identity',
      is_active: true,
      email_verified: false,
    });
    return trackCreated(await users.save(entity));
  }

  it('installs one valid unique expression index over normalized identity email', async () => {
    const rows = await dataSource.query(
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

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      index_name: IDENTITY_EMAIL_UNIQUE_INDEX,
      indisunique: true,
      indisvalid: true,
      indisready: true,
    });
    expect(rows[0].index_def).toMatch(/CREATE UNIQUE INDEX "UQ_identity_users_email_normalized"/);
    expect(rows[0].index_def).toContain(
      "lower(btrim((email)::text, ' \t\n\r\f\v'::text))",
    );
  });

  it('normalizes the stored email on create, including surrounding whitespace', async () => {
    const local = `f12b-normalize-${randomUUID()}`;
    const user = await createFixtureUser(`\t\n Alice.${local}@Example.COM \r\f\v`);

    expect(user.email).toBe(`alice.${local}@example.com`);
    const stored = await readRawUser(user.id);
    expect(stored?.email).toBe(`alice.${local}@example.com`);
    const matching = await rowsForNormalized(`  ALICE.${local}@EXAMPLE.COM  `);
    expect(matching).toHaveLength(1);
    expect(matching[0].id).toBe(user.id);
  });

  it('rejects an exact-case duplicate normalized email', async () => {
    const local = `f12b-exact-${randomUUID()}`;
    const first = await createFixtureUser(`${local}@example.test`);

    await expect(
      identity.createUser({
        email: `${local}@example.test`,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Exact',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const matching = await rowsForNormalized(`${local}@example.test`);
    expect(matching).toHaveLength(1);
    expect(matching[0].id).toBe(first.id);
  });

  it('rejects a mixed-case duplicate normalized email', async () => {
    const local = `f12b-mixed-${randomUUID()}`;
    const first = await createFixtureUser(`Mixed.${local}@Example.COM`);

    const failure = await identity
      .createUser({
        email: `MIXED.${local.toUpperCase()}@EXAMPLE.COM`,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Mixed',
      })
      .catch((error) => error);

    expect(failure).toBeInstanceOf(ConflictException);
    expect((failure as Error).message).toBe(IDENTITY_EMAIL_CONFLICT_MESSAGE);
    expect(await rowsForNormalized(`mixed.${local}@example.com`)).toHaveLength(1);
    expect((await readRawUser(first.id))?.email).toBe(`mixed.${local}@example.com`);
  });

  it('rejects a duplicate normalized email with surrounding whitespace', async () => {
    const local = `f12b-space-${randomUUID()}`;
    await createFixtureUser(`space.${local}@example.com`);

    await expect(
      identity.createUser({
        email: ` \t Space.${local.toUpperCase()}@Example.COM \n `,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Whitespace',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(await rowsForNormalized(`space.${local}@example.com`)).toHaveLength(1);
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
        email: ` INACTIVE.${local.toUpperCase()}@EXAMPLE.COM `,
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
    const userA = await createFixtureUser(`Cross.${local}@Example.COM`);
    const userB = await createFixtureUser(`cross-b.${local}@example.com`);
    await identity.assignUserToOrganization(userA.id, orgA.id);
    await identity.assignUserToOrganization(userB.id, orgB.id);
    await expect(identity.isUserInOrganization(userA.id, orgA.id)).resolves.toBe(true);
    await expect(identity.isUserInOrganization(userB.id, orgB.id)).resolves.toBe(true);

    await expect(
      identity.createUser({
        email: ` CROSS.${local.toUpperCase()}@EXAMPLE.COM `,
        passwordHash: fixtureHash,
        firstName: 'Second',
        lastName: 'Organization',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      identity.updateUser(userB.id, { email: ` CROSS.${local}@Example.COM ` }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect((await readRawUser(userA.id))?.email).toBe(`cross.${local}@example.com`);
    expect((await readRawUser(userB.id))?.email).toBe(`cross-b.${local}@example.com`);
    expect(await rowsForNormalized(`cross.${local}@example.com`)).toHaveLength(1);
  });

  it('allows exactly one winner among concurrent registrations for one normalized email', async () => {
    const local = `f12b-race-${randomUUID()}`;
    const base = `${local}@example.test`;
    const variants = [
      base,
      base.toUpperCase(),
      `  ${base}  `,
      `\t${base.toUpperCase()}\t`,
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
      identity.updateUser(userA.id, { email: `  ${target.toUpperCase()}  ` }),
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

  it('resolves existing mixed-case and whitespace-padded legacy emails through login and lookup', async () => {
    const local = `f12b-legacy-${randomUUID()}`;
    const legacyMixedRaw = `Legacy.Mixed.${local}@Example.COM`;
    const legacyPaddedRaw = `  Legacy.Padded.${local}@Example.COM  `;
    const legacyMixed = await seedLegacyUser(legacyMixedRaw);
    const legacyPadded = await seedLegacyUser(legacyPaddedRaw);

    expect((await readRawUser(legacyMixed.id))?.email).toBe(legacyMixedRaw);
    expect((await readRawUser(legacyPadded.id))?.email).toBe(legacyPaddedRaw);

    await expect(
      auth.validateUser(`  legacy.mixed.${local}@example.com  `, FIXTURE_PASSWORD),
    ).resolves.toEqual({ id: legacyMixed.id, auth_generation: 1 });
    await expect(
      auth.validateUser(`LEGACY.PADDED.${local}@EXAMPLE.COM`, FIXTURE_PASSWORD),
    ).resolves.toEqual({ id: legacyPadded.id, auth_generation: 1 });
    await expect(
      identity.findUserByEmail(`LEGACY.MIXED.${local}@example.com`),
    ).resolves.toMatchObject({ id: legacyMixed.id });
    await expect(
      auth.validateUser(`legacy.mixed.${local}@example.com`, 'wrong-password'),
    ).resolves.toBeNull();

    await expect(
      identity.createUser({
        email: `legacy.mixed.${local}@example.com`,
        passwordHash: fixtureHash,
        firstName: 'Duplicate',
        lastName: 'Legacy',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // No rewrite of existing stored values.
    expect((await readRawUser(legacyMixed.id))?.email).toBe(legacyMixedRaw);
    expect((await readRawUser(legacyPadded.id))?.email).toBe(legacyPaddedRaw);
  });

  it('normalizes registration through AuthService and refuses a duplicate without a second row', async () => {
    const local = `f12b-register-${randomUUID()}`;
    const first = trackCreated(
      await auth.registerUser({
        email: `  Register.${local}@Example.COM `,
        password: FIXTURE_PASSWORD,
        first_name: 'Register',
        last_name: 'Fixture',
      } as RegisterDto),
    );
    expect(first.email).toBe(`register.${local}@example.com`);

    const failure = await auth
      .registerUser({
        email: `REGISTER.${local}@EXAMPLE.COM`,
        password: 'Other-Passw0rd-2!',
        first_name: 'Register',
        last_name: 'Duplicate',
      } as RegisterDto)
      .catch((error) => error);
    expect(failure).toBeInstanceOf(ConflictException);
    expect((failure as Error).message).toBe(IDENTITY_EMAIL_CONFLICT_MESSAGE);

    expect(await rowsForNormalized(`register.${local}@example.com`)).toHaveLength(1);
    await expect(
      auth.validateUser(`register.${local}@example.com`, FIXTURE_PASSWORD),
    ).resolves.toMatchObject({ id: first.id });
  });

  it('persists a normalized email update', async () => {
    const local = `f12b-update-${randomUUID()}`;
    const user = await createFixtureUser(`before.${local}@example.test`);

    await expect(
      identity.updateUser(user.id, { email: `  Updated.${local}@Example.COM  ` }),
    ).resolves.toMatchObject({ email: `updated.${local}@example.com` });
    expect((await readRawUser(user.id))?.email).toBe(`updated.${local}@example.com`);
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
