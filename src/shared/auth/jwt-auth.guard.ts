import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { boundedCacheCall, cacheCallTimeoutFrom, CacheUnavailableError } from '../cache/bounded-cache-call';
import { ServiceUnavailableWithRetryException } from '../cache/cache-unavailable.exception';
import { IS_PUBLIC_KEY } from './public.decorator';
import { IdentityService } from '../../identity/services/identity.service';
import { AuthenticationClaims, hasCredentialClaims } from './authentication-claims';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);
  /** DEF-15: the blacklist read is a request-path cache call, so it runs bounded. */
  private readonly cacheTimeoutMs: number;

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly identityService: IdentityService,
  ) {
    this.cacheTimeoutMs = cacheCallTimeoutFrom(this.configService);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const authHeader: unknown = req.headers?.['authorization'];
    if (typeof authHeader !== 'string' || !authHeader.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedException('Missing or malformed Authorization header');
    }
    const token = authHeader.slice(7).trim();
    if (!token) throw new UnauthorizedException('Empty bearer token');

    let payload: AuthenticationClaims;
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // Enforce token purpose: only access-type tokens may authenticate
    // protected API routes.  Refresh and challenge tokens are rejected even
    // when their signature and expiry are valid.
    if (payload.tokenType !== 'access') {
      throw new UnauthorizedException('Invalid token type for this endpoint');
    }
    if (!hasCredentialClaims(payload)) {
      throw new UnauthorizedException('Invalid authentication credentials');
    }

    // Blacklist check (fail closed: an unreachable Redis must not accept a token
    // it may have revoked).
    // DEF-15: bounded, so an unreachable Redis reaches the catch below within the
    // deadline instead of holding the request open for the whole outage.
    // O1 (2026-10-04): an INFRASTRUCTURE failure answers 503 + Retry-After, not
    // 401 — the session is not known to be invalid, and a 401 makes the web
    // client run a refresh that fails and drops the user's tokens
    // (`apps/web/src/lib/api.ts:151`, `:130-133`). A token that IS blacklisted
    // still answers 401 below, and that answer cannot reach the 503 branch.
    try {
      const blacklisted = await boundedCacheCall(
        this.cacheManager,
        this.cacheTimeoutMs,
        'blacklist check',
        () => this.cacheManager.get<boolean>('blacklisted:' + token),
      );
      if (blacklisted) throw new UnauthorizedException('Token has been revoked');
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      // Anything that is not a `CacheUnavailableError` is not an outage and is
      // not ours to relabel: rethrow it rather than claim the session is invalid.
      if (!(err instanceof CacheUnavailableError)) throw err;
      this.logger.error('Blacklist check failed (failing closed)');
      throw new ServiceUnavailableWithRetryException('Authentication backend unavailable');
    }

    const identity = await this.identityService.findActiveAuthenticationIdentity(payload.sub);
    if (!identity || identity.auth_generation !== payload.authGeneration) {
      throw new UnauthorizedException('Invalid authentication credentials');
    }

    req.user = {
      userId: identity.id,
      email: identity.email,
      jti: payload.jti,
      exp: payload.exp,
    };
    req.accessToken = token;
    return true;
  }
}
