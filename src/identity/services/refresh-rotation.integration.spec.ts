import { randomUUID } from 'node:crypto';
import { CACHE_MANAGER, CacheModule } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Cache, KeyvAdapter } from 'cache-manager';
import { redisStore } from 'cache-manager-redis-yet';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { EncryptionService } from '../../shared/crypto/encryption.service';
import { IdentityMfaSecret } from '../entities/identity-mfa-secrets.entity';
import { IdentityPermission } from '../entities/identity-permissions.entity';
import { IdentityRolePermission } from '../entities/identity-role-permissions.entity';
import { IdentityRole } from '../entities/identity-roles.entity';
import { IdentityUserOrganization } from '../entities/identity-user-organizations.entity';
import { IdentityUserRole } from '../entities/identity-user-roles.entity';
import { IdentityUser } from '../entities/identity-users.entity';
import { AuthService } from './auth.service';
import { IdentityService } from './identity.service';
import { MfaService } from './mfa.service';

const integration = process.env.RUN_F25_INTEGRATION === '1' ? describe : describe.skip;

function signal() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

integration('F-25 refresh rotation on owned PostgreSQL and Redis', () => {
  const sourceA = new DataSource(AppDataSource.options);
  const sourceB = new DataSource(AppDataSource.options);
  const config = new ConfigService({
    NODE_ENV: 'test',
    JWT_SECRET: randomUUID(),
    JWT_REFRESH_SECRET: randomUUID(),
    MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
    CACHE_CALL_TIMEOUT_MS: 1000,
  });
  let a: Awaited<ReturnType<typeof instance>>;
  let b: Awaited<ReturnType<typeof instance>>;
  let user: IdentityUser;

  async function instance(source: DataSource, settings = config) {
    const adapter = await redisStore({
      url: `redis://127.0.0.1:${process.env.REDIS_PORT}`,
      database: 15,
      ttl: 0,
    });
    const module = await Test.createTestingModule({
      imports: [CacheModule.register({ stores: [new KeyvAdapter(adapter)], ttl: 0 })],
    }).compile();
    const users = source.getRepository(IdentityUser);
    const identity = new IdentityService(
      users,
      source.getRepository(IdentityRole),
      source.getRepository(IdentityPermission),
      source.getRepository(IdentityUserRole),
      source.getRepository(IdentityRolePermission),
      source.getRepository(IdentityUserOrganization),
    );
    const jwt = new JwtService();
    const cache = module.get<Cache>(CACHE_MANAGER);
    const mfa = new MfaService(users, source.getRepository(IdentityMfaSecret), new EncryptionService(settings));
    const auth = new AuthService(settings, jwt, identity, users, cache, mfa);
    return {
      auth, cache, jwt, client: adapter.client, identity,
      async close() {
        await module.close();
        if (adapter.client.isOpen) await adapter.client.disconnect();
      },
    };
  }

  function mint(lifetime = 300) {
    return a.jwt.sign(
      { sub: user.id, tokenType: 'refresh', authGeneration: user.auth_generation },
      { secret: config.getOrThrow('JWT_REFRESH_SECRET'), expiresIn: lifetime, jwtid: randomUUID() },
    );
  }

  beforeAll(async () => {
    const dbPort = Number(process.env.DB_PORT);
    const redisPort = Number(process.env.REDIS_PORT);
    if (
      process.env.DB_HOST !== '127.0.0.1' ||
      process.env.REDIS_HOST !== '127.0.0.1' ||
      !Number.isInteger(dbPort) || dbPort <= 5433 || dbPort > 65535 ||
      !Number.isInteger(redisPort) || redisPort <= 6379 || redisPort > 65535 ||
      !/^gym_test_f25_[a-f0-9]+$/.test(process.env.DB_DATABASE ?? '')
    ) {
      throw new Error('F-25 requires uniquely named disposable PostgreSQL and Redis on loopback');
    }
    await sourceA.initialize();
    await sourceB.initialize();
    a = await instance(sourceA);
    b = await instance(sourceB);
  }, 30_000);

  beforeEach(async () => {
    user = await sourceA.getRepository(IdentityUser).save({
      email: `${randomUUID()}@example.test`,
      password_hash: 'synthetic',
      first_name: 'Synthetic',
      last_name: 'Identity',
    });
  });

  afterAll(async () => {
    await a?.close();
    await b?.close();
    if (sourceA.isInitialized) await sourceA.destroy();
    if (sourceB.isInitialized) await sourceB.destroy();
  });

  it('allows one issuance across two independent instances and rejects later consumption', async () => {
    const presented = mint();
    const bothArrived = signal();
    let arrivals = 0;
    for (const { client } of [a, b]) {
      const set = client.set.bind(client);
      jest.spyOn(client, 'set').mockImplementationOnce(async (...args) => {
        if (++arrivals === 2) bothArrived.release();
        await bothArrived.promise;
        return set(...args);
      });
    }

    const outcomes = await Promise.allSettled([
      a.auth.refreshToken(presented),
      b.auth.refreshToken(presented),
    ]);
    expect(arrivals).toBe(2);
    expect(outcomes).toEqual(expect.arrayContaining([
      { status: 'fulfilled', value: { accessToken: expect.any(String), refreshToken: expect.any(String) } },
      { status: 'rejected', reason: expect.objectContaining({ status: 401, message: 'Refresh token has been revoked' }) },
    ]));
    await expect(b.cache.get(`blacklisted:${presented}`)).resolves.toBe('true');
    await expect(b.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });
  });

  it('issues distinct and usable refresh credentials within the same second', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Math.floor(Date.now() / 1000) * 1000);
    const before = await a.auth.login({ id: user.id, auth_generation: user.auth_generation });
    if (!('refreshToken' in before) || !before.refreshToken) throw new Error('Unexpected MFA challenge for synthetic account');
    const next = await b.auth.refreshToken(before.refreshToken);
    const following = await a.auth.refreshToken(next.refreshToken);
    expect(new Set([before.refreshToken, next.refreshToken, following.refreshToken]).size).toBe(3);
    expect(a.jwt.decode(following.refreshToken).iat).toBe(a.jwt.decode(before.refreshToken).iat);
  });

  it('accepts a credential just before its expiry and rejects one at the expiry boundary', async () => {
    const issuedAt = Math.floor(Date.now() / 1000) * 1000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(issuedAt);
    const valid = mint(2);
    const expired = mint(2);
    clock.mockReturnValue(issuedAt + 1999);
    await expect(a.auth.refreshToken(valid)).resolves.toHaveProperty('refreshToken');
    clock.mockReturnValue(issuedAt + 2000);
    await expect(b.auth.refreshToken(expired)).rejects.toMatchObject({ status: 401 });
    await expect(a.cache.get(`blacklisted:${expired}`)).resolves.toBeNull();
  });

  it('refuses issuance if the clock crosses expiry while consumption is in flight', async () => {
    const issuedAt = Math.floor(Date.now() / 1000) * 1000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(issuedAt);
    const presented = mint(2);
    const sign = jest.spyOn(a.jwt, 'sign');
    const set = a.client.set.bind(a.client);
    jest.spyOn(a.client, 'set').mockImplementationOnce(async (...args) => {
      const result = await set(...args);
      clock.mockReturnValue(issuedAt + 2000);
      return result;
    });

    await expect(a.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });
    expect(sign).not.toHaveBeenCalled();
  });

  it('refuses an in-flight refresh after deactivation and reactivation on a separate connection', async () => {
    const presented = mint();
    const sign = jest.spyOn(a.jwt, 'sign');
    const set = a.client.set.bind(a.client);
    jest.spyOn(a.client, 'set').mockImplementationOnce(async (...args) => {
      const reply = await set(...args);
      await b.identity.softDeleteUser(user.id);
      await b.identity.updateUser(user.id, { is_active: true });
      return reply;
    });

    await expect(a.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });
    expect(sign).not.toHaveBeenCalled();
    await expect(a.identity.findActiveAuthenticationIdentity(user.id))
      .resolves.toMatchObject({ auth_generation: user.auth_generation + 1 });
    await expect(b.auth.login({ id: user.id, auth_generation: user.auth_generation + 1 }))
      .resolves.toHaveProperty('refreshToken');
  });

  it('denies an in-flight refresh when another instance completes logout first', async () => {
    const presented = mint();
    const arrived = signal();
    const proceed = signal();
    const set = a.client.set.bind(a.client);
    jest.spyOn(a.client, 'set').mockImplementationOnce(async (...args) => {
      arrived.release();
      await proceed.promise;
      return set(...args);
    });
    const check = expect(a.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });

    try {
      await arrived.promise;
      await b.auth.logout(user.id, '', presented);
    } finally {
      proceed.release();
      await check;
    }
    await expect(a.cache.get(`blacklisted:${presented}`)).resolves.toBe('true');
  });

  it('keeps a completed refresh single-use when logout revokes the same credential', async () => {
    const presented = mint();
    const arrived = signal();
    const proceed = signal();
    const set = a.client.set.bind(a.client);
    jest.spyOn(a.client, 'set').mockImplementationOnce(async (...args) => {
      const result = await set(...args);
      arrived.release();
      await proceed.promise;
      return result;
    });
    const check = expect(a.auth.refreshToken(presented)).resolves.toHaveProperty('refreshToken');

    try {
      await arrived.promise;
      await b.auth.logout(user.id, '', presented);
    } finally {
      proceed.release();
      await check;
    }
    await expect(b.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });
  });

  it('withholds credentials when an applied claim loses its acknowledgment', async () => {
    const presented = mint();
    const acknowledge = signal();
    const sign = jest.spyOn(a.jwt, 'sign');
    const set = a.client.set.bind(a.client);
    jest.spyOn(a.client, 'set').mockImplementationOnce(async (...args) => {
      const reply = await set(...args);
      await acknowledge.promise;
      return reply;
    });
    try {
      await expect(a.auth.refreshToken(presented)).rejects.toMatchObject({ status: 503, retryAfterSeconds: 5 });
      expect(sign).not.toHaveBeenCalled();
      await expect(b.cache.get(`blacklisted:${presented}`)).resolves.toBe('true');
      await expect(b.auth.refreshToken(presented)).rejects.toMatchObject({ status: 401 });
    } finally {
      acknowledge.release();
    }
  });

  it('withholds credentials when the Redis write fails', async () => {
    const presented = mint();
    const sign = jest.spyOn(a.jwt, 'sign');
    jest.spyOn(a.client, 'set').mockRejectedValueOnce(new Error('Synthetic Redis write failure'));

    await expect(a.auth.refreshToken(presented)).rejects.toMatchObject({ status: 503, retryAfterSeconds: 5 });
    expect(sign).not.toHaveBeenCalled();
    await expect(b.cache.get(`blacklisted:${presented}`)).resolves.toBeNull();
  });

  it('withholds credentials when its Redis connection is unavailable', async () => {
    const unavailable = await instance(sourceA);
    const sign = jest.spyOn(unavailable.jwt, 'sign');
    try {
      await unavailable.client.disconnect();
      await expect(unavailable.auth.refreshToken(mint())).rejects.toMatchObject({ status: 503, retryAfterSeconds: 5 });
      expect(sign).not.toHaveBeenCalled();
    } finally {
      await unavailable.close();
    }
  });
});
