import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IdentityUser } from '../entities/identity-users.entity';
import { Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { IdentityService } from './identity.service';
import { MfaService } from './mfa.service';
import { UnauthorizedException } from '@nestjs/common';
import { ServiceUnavailableWithRetryException } from '../../shared/cache/cache-unavailable.exception';

describe('AuthService — Session Security (H2)', () => {
  let authService: AuthService;
  let mockConfigService: jest.Mocked<Partial<ConfigService>>;
  let mockJwtService: jest.Mocked<Partial<JwtService>>;
  let mockUserRepository: jest.Mocked<Partial<Repository<IdentityUser>>>;
  let mockCache: { set: jest.Mock; get: jest.Mock; stores: [{ store: { _cache: { client: { set: jest.Mock } } }; serializeData: jest.Mock }] };
  let activeIdentity: jest.Mock;
  let verifyTotp: jest.MockedFunction<MfaService['verifyTotp']>;

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn((key: string, defaultValue?: any) => {
        if (key === 'JWT_EXPIRATION') return '3600';
        if (key === 'NODE_ENV') return 'test';
        if (key === 'JWT_REFRESH_SECRET') return 'refresh-secret';
        if (key === 'MFA_CHALLENGE_EXPIRATION') return '300';
        return defaultValue;
      }),
    } as jest.Mocked<Partial<ConfigService>>;

    const redisClient = { set: jest.fn().mockResolvedValue('OK') };
    mockCache = {
      set: jest.fn().mockResolvedValue(undefined),
      get: jest.fn().mockResolvedValue(undefined),
      stores: [{
        store: { _cache: { client: redisClient } },
        serializeData: jest.fn(async (value: object) => JSON.stringify(value)),
      }],
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verify: jest.fn(),
      verifyAsync: jest.fn(),
      decode: jest.fn(),
    } as unknown as jest.Mocked<Partial<JwtService>>;

    mockUserRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
    } as unknown as jest.Mocked<Partial<Repository<IdentityUser>>>;

    activeIdentity = jest.fn().mockResolvedValue({ id: 'user-1', email: 'a@b.com', auth_generation: 1 });
    const mockIdentityService = { findActiveAuthenticationIdentity: activeIdentity };

    verifyTotp = jest.fn();
    const mockMfaService = {
      isMfaEnabled: jest.fn().mockResolvedValue(false),
      verifyTotp,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: getRepositoryToken(IdentityUser), useValue: mockUserRepository },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: IdentityService, useValue: mockIdentityService },
        { provide: MfaService, useValue: mockMfaService },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  describe('MFA challenge replay protection', () => {
    beforeEach(() => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        email: 'a@b.com',
        tokenType: 'challenge',
        authGeneration: 1,
        exp: Math.floor(Date.now() / 1000) + 300,
      });
      mockUserRepository.findOne = jest
        .fn()
        .mockResolvedValue({ id: 'user-1', email: 'a@b.com', auth_generation: 1 });
      verifyTotp.mockResolvedValue(true);
    });

    it('rejects a non-challenge token in verifyMfaAndLogin', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'access',
        exp: Math.floor(Date.now() / 1000) + 300,
      });

      await expect(
        authService.verifyMfaAndLogin('some-access-token', '123456'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects an invalid/expired MFA challenge', async () => {
      mockJwtService.verify = jest.fn().mockImplementation(() => {
        throw new Error('jwt expired');
      });

      await expect(
        authService.verifyMfaAndLogin('expired-challenge', '123456'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a challenge when the OTP is invalid', async () => {
      mockCache.stores[0].store._cache.client.set.mockResolvedValue('OK');
      verifyTotp.mockResolvedValue(false);

      await expect(
        authService.verifyMfaAndLogin('challenge-token', 'wrong-otp'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  it('refuses to rebind an MFA challenge to the generation of a reactivated account', async () => {
    mockCache.stores[0].store._cache.client.set.mockResolvedValue('OK');
    verifyTotp.mockResolvedValue(true);
    mockJwtService.verify = jest.fn().mockReturnValue({
      sub: 'user-1', tokenType: 'challenge', authGeneration: 1, exp: 2_000_000_000,
    });
    activeIdentity.mockResolvedValue({ id: 'user-1', email: 'a@b.com', auth_generation: 2 });
    await expect(authService.verifyMfaAndLogin('old-challenge', '123456'))
      .rejects.toThrow('Invalid authentication credentials');
    expect(verifyTotp).toHaveBeenCalledWith('user-1', '123456');
    expect(mockJwtService.sign).not.toHaveBeenCalled();
  });

  it('refuses a proved password flow after the account deactivates and reactivates', async () => {
    activeIdentity.mockResolvedValue({ id: 'user-1', email: 'a@b.com', auth_generation: 2 });
    await expect(authService.login({ id: 'user-1', auth_generation: 1 }))
      .rejects.toThrow('Invalid authentication credentials');
    expect(mockJwtService.sign).not.toHaveBeenCalled();
    await expect(authService.login({ id: 'user-1', auth_generation: 2 })).resolves.toHaveProperty('refreshToken');
    expect(mockJwtService.sign).toHaveBeenCalledWith(expect.objectContaining({ authGeneration: 2, tokenType: 'access' }), expect.anything());
  });

  describe('refresh-token replay', () => {
    const claim = () => mockCache.stores[0].store._cache.client.set;

    function validRefresh() {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'refresh',
        authGeneration: 1,
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
    }

    it('rotates a refresh token while the identity remains active', async () => {
      validRefresh();
      mockCache.get.mockResolvedValue(null);
      await expect(authService.refreshToken('refresh-token')).resolves.toEqual({
        accessToken: 'signed-token', refreshToken: 'signed-token',
      });
      expect(activeIdentity).toHaveBeenCalledTimes(2);
      expect(claim()).toHaveBeenCalledWith('blacklisted:refresh-token', expect.any(String), {
        PX: expect.any(Number), NX: true,
      });
      expect(mockCache.stores[0].serializeData).toHaveBeenCalledWith({
        value: 'true', expires: expect.any(Number),
      });
    });

    it('rejects inactive identities before consuming the refresh token', async () => {
      validRefresh();
      activeIdentity.mockResolvedValue(null);
      await expect(authService.refreshToken('refresh-token')).rejects.toThrow('User not found or inactive');
      expect(claim()).not.toHaveBeenCalled();
      expect(mockCache.set).not.toHaveBeenCalled();
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('denies a delayed refresh when deactivation or deletion occurs during rotation', async () => {
      validRefresh();
      let writeStarted!: () => void;
      const started = new Promise<void>(resolve => { writeStarted = resolve; });
      let release!: (value: 'OK') => void;
      const held = new Promise<'OK'>(resolve => { release = resolve; });
      claim().mockImplementation(() => {
        writeStarted();
        return held;
      });
      const refreshing = authService.refreshToken('refresh-token');
      await started;
      activeIdentity.mockResolvedValue(null);
      release('OK');
      await expect(refreshing).rejects.toThrow('User not found or inactive');
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('refuses issuance when the final identity read fails', async () => {
      validRefresh();
      activeIdentity.mockResolvedValueOnce({ id: 'user-1', email: 'a@b.com', auth_generation: 1 })
        .mockRejectedValueOnce(new ServiceUnavailableWithRetryException('Authentication backend unavailable'));
      await expect(authService.refreshToken('refresh-token')).rejects.toBeInstanceOf(ServiceUnavailableWithRetryException);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('refuses a refresh that crosses deactivation and reactivation during rotation', async () => {
      validRefresh();
      activeIdentity.mockResolvedValueOnce({ id: 'user-1', email: 'a@b.com', auth_generation: 1 })
        .mockResolvedValueOnce({ id: 'user-1', email: 'a@b.com', auth_generation: 2 });
      await expect(authService.refreshToken('old-generation-refresh')).rejects.toThrow('Invalid authentication credentials');
      expect(claim()).toHaveBeenCalledTimes(1);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('rejects a legacy refresh token before reading or writing revocation state', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({ sub: 'user-1', tokenType: 'refresh', exp: 2_000_000_000 });
      await expect(authService.refreshToken('legacy-refresh')).rejects.toThrow('Invalid refresh credentials');
      expect(mockCache.get).not.toHaveBeenCalled();
      expect(claim()).not.toHaveBeenCalled();
      expect(mockCache.set).not.toHaveBeenCalled();
    });

    it('rejects a refresh token that has already been blacklisted (reuse detection)', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'refresh',
        authGeneration: 1,
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      mockCache.get.mockResolvedValue('true');

      await expect(
        authService.refreshToken('replayed-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('denies an already-consumed token when the shared claim returns null', async () => {
      validRefresh();
      claim().mockResolvedValue(null);

      await expect(authService.refreshToken('refresh-token')).rejects.toThrow('Refresh token has been revoked');
      expect(activeIdentity).toHaveBeenCalledTimes(1);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it.each([undefined, 'unexpected'])('refuses issuance for an unexpected claim result (%s)', async result => {
      validRefresh();
      claim().mockResolvedValue(result);

      await expect(authService.refreshToken('refresh-token')).rejects.toBeInstanceOf(ServiceUnavailableWithRetryException);
      expect(activeIdentity).toHaveBeenCalledTimes(1);
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('rejects a refresh endpoint when the refresh token is actually an access token', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'access',
        exp: Math.floor(Date.now() / 1000) + 3600,
      });

      await expect(
        authService.refreshToken('access-token-presented-as-refresh'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('after a successful logout, the access + refresh tokens are revoked', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'refresh',
        authGeneration: 1,
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      mockJwtService.decode = jest.fn().mockReturnValue({
        exp: Math.floor(Date.now() / 1000) + 3600,
      });

      await authService.logout('user-1', 'access-token', 'refresh-token');

      expect(mockCache.set).toHaveBeenCalledWith(
        'blacklisted:refresh-token',
        'true',
        expect.any(Number),
      );
      expect(mockCache.set).toHaveBeenCalledWith(
        'blacklisted:access-token',
        'true',
        expect.any(Number),
      );
    });
  });

  describe('logout blacklist fail-closed', () => {
    it('answers 503, not 401, when the blacklist check fails (Redis down)', async () => {
      mockJwtService.verify = jest.fn().mockReturnValue({
        sub: 'user-1',
        tokenType: 'refresh',
        authGeneration: 1,
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      mockCache.get.mockRejectedValue(new Error('Redis connection refused'));

      // O1 (owner ruling, 2026-10-04): the refresh path still REFUSES — the
      // rotation does not happen — but an unreachable Redis is reported as 503 +
      // Retry-After rather than 401. A 401 here reads as "your refresh token is
      // revoked", which makes the web client clear its tokens and sign the user
      // out (`apps/web/src/lib/api.ts:130-133`, reached via `:151`).
      const caught = await authService
        .refreshToken('some-refresh-token')
        .catch((error: unknown) => error);
      expect(caught).toBeInstanceOf(ServiceUnavailableWithRetryException);
      expect(caught).not.toBeInstanceOf(UnauthorizedException);
    });
  });
});
