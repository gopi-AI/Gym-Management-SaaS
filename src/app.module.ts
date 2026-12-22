import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CacheModule } from '@nestjs/cache-manager';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import { SentryModule, SentryGlobalFilter } from '@sentry/nestjs/setup';
import { tenantAsyncLocal } from './shared/tenant/tenant-context.store';
import { IdentityModule } from './identity/identity.module';
import { MembersModule } from './members/members.module';
import { MembershipsModule } from './memberships/memberships.module';
import { TenancyModule } from './tenancy/tenancy.module';
import { AiModule } from './ai/ai.module';
import { isModelPriced } from './ai/config/ai-pricing';
import {
  AI_COST_LIMIT_MAX_MONTHLY_USD,
  DEFAULT_AI_COST_LIMIT_MONTHLY_USD,
  resolveAiLimit,
} from './ai/config/ai-usage-limits';
import { AuthModule } from './shared/auth/auth.module';
import { resolveJwtSecret } from './shared/auth/jwt-secret';
import { ThrottlingModule } from './shared/throttling/throttling.module';
import { validateThrottleEnv } from './shared/throttling/throttle.config';
import {
  CACHE_CALL_TIMEOUT_MS_ENV,
  readCacheCallTimeout,
} from './shared/cache/bounded-cache-call';
import { parseTrustProxy } from './shared/throttling/trust-proxy';
import { ServiceUnavailableRetryFilter } from './shared/cache/service-unavailable-retry.filter';
import { CryptoModule } from './shared/crypto/crypto.module';
import { HealthModule } from './shared/health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { CrmModule } from './crm/crm.module';
import { FinanceModule } from './finance/finance.module';
import { AttendanceModule } from './attendance/attendance.module';
import { WorkoutsModule } from './workouts/workouts.module';
import { PtModule } from './pt/pt.module';
import { DietModule } from './diet/diet.module';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { WorkersModule } from './shared/workers/workers.module';
import { EventHandlerModule } from './shared/event-handler/event-handler.module';
import { GuardedMigrationDataSource } from './shared/database/migration-runner';

/**
 * Production environment validation.
 *
 * Fails fast at startup when critical secrets are missing or set to known
 * development defaults. The development JWT-secret fallback is usable only when
 * `NODE_ENV` is `development` or `test` (owner ruling 2026-10-05; the rule lives
 * in `src/shared/auth/jwt-secret.ts` and is shared with the `JwtModule` factory
 * and `AuthService.getAccessSecret()`).
 *
 * Exported purely for unit testing (see `app.module.spec.ts`); the only
 * consumer at runtime is `ConfigModule.forRoot({ validate })`.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  // DEF-07: a malformed throttle setting or TRUST_PROXY value must fail the boot
  // rather than silently disable a limit or leave the app trusting the wrong
  // address. Both parsers are the same ones the runtime uses.
  validateThrottleEnv(config);
  parseTrustProxy(config.TRUST_PROXY);
  // DEF-15: same rule for the cache-call deadline — a typo must fail the boot
  // rather than silently leaving every request-path cache call unbounded.
  readCacheCallTimeout(config[CACHE_CALL_TIMEOUT_MS_ENV]);

  // JWT_SECRET: the development fallback is usable ONLY in development/test, and
  // this runs in every environment — not just production. Throws (naming the
  // rule and the accepted NODE_ENV values, never the secret) otherwise.
  resolveJwtSecret(config.JWT_SECRET, config.NODE_ENV);

  const isProduction = config.NODE_ENV === 'production';
  if (isProduction) {
    if (config.DB_MIGRATIONS_RUN === 'true' || config.DB_MIGRATIONS_RUN === true) {
      throw new Error('DB_MIGRATIONS_RUN must be disabled for production API replicas');
    }
    if (!config.JWT_REFRESH_SECRET) {
      throw new Error(
        'JWT_REFRESH_SECRET must be set in production. ' +
          'Generate one with: openssl rand -base64 32',
      );
    }
    if (!config.MFA_ENCRYPTION_KEY) {
      throw new Error(
        'MFA_ENCRYPTION_KEY must be set in production. ' +
          'Generate one with: openssl rand -base64 32',
      );
    }
    // AI is opt-in and fail-closed: enabling it in production requires a real
    // provider configured with a key. The deterministic mock provider (which
    // fabricates output) and a key-less OpenAI provider are both rejected here,
    // at boot, rather than on the first user request.
    if (config.AI_ENABLED === 'true') {
      const aiProvider = String(config.AI_PROVIDER ?? '').trim().toLowerCase();
      if (aiProvider === 'mock') {
        throw new Error('AI_PROVIDER=mock must not be used in production.');
      }
      if (aiProvider === 'openai' && !config.AI_API_KEY) {
        throw new Error(
          'AI_API_KEY must be set in production when AI_ENABLED=true and AI_PROVIDER=openai.',
        );
      }
      // Cost control must be enforceable for the model that is actually
      // configured: an unpriced model records a NULL cost and would silently
      // bypass the monthly budget. Fail at boot instead, unless the operator
      // explicitly disabled the cost limit (AI_COST_LIMIT_MONTHLY_USD=0).
      const monthlyCostLimit = resolveAiLimit(
        config.AI_COST_LIMIT_MONTHLY_USD === undefined
          ? undefined
          : String(config.AI_COST_LIMIT_MONTHLY_USD),
        DEFAULT_AI_COST_LIMIT_MONTHLY_USD,
        0,
        AI_COST_LIMIT_MAX_MONTHLY_USD,
      );
      const aiModel = String(config.AI_MODEL ?? '').trim() || 'gpt-4o';
      if (aiProvider === 'openai' && monthlyCostLimit > 0 && !isModelPriced(aiModel)) {
        throw new Error(
          `AI_MODEL "${aiModel}" has no server-side price, so AI_COST_LIMIT_MONTHLY_USD cannot be enforced. ` +
            'Add the model to src/ai/config/ai-pricing.ts or set AI_COST_LIMIT_MONTHLY_USD=0 to disable the limit explicitly.',
        );
      }
    }
  }
  return config;
}

@Module({
  imports: [
    // Structured (pino) logging for the whole app. This replaces Nest's default
    // console logger with JSON output, including per-request context (reqId via
    // pino-http middleware). Local/stdout only — no external service required.
    // For human-readable logs in development, pipe the output through pino-pretty
    // (`| npx pino-pretty`).
    LoggerModule.forRoot({
      pinoHttp: {
        redact: ['req.headers.authorization'],
        // In production, omit the transport entirely for raw JSON (consumed by log
        // shippers). In development, pass --transport or pipe through pino-pretty.
        // Custom per-request props (from headers / tenant context).
        // The tenant async-local-store may already be populated by the
        // TenantContextInterceptor; otherwise organisationId is absent (no crash).
        customProps: () => ({
          organizationId: tenantAsyncLocal?.getStore()?.organizationId ?? undefined,
        }),
      },
    }),
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST', 'localhost'),
        port: configService.get<number>('DB_PORT', 5432),
        username: configService.get<string>('DB_USERNAME', 'postgres'),
        password: configService.get<string>('DB_PASSWORD', 'postgres'),
        database: configService.get<string>('DB_DATABASE', 'gym_management'),
        autoLoadEntities: true,
        // Schema is managed exclusively through migrations. `synchronize` is
        // hard-disabled so a production database can never be auto-altered.
        synchronize: false,
        migrations: [__dirname + '/migrations/*{.ts,.js}'],
        migrationsTableName: 'typeorm_migrations',
        migrationsRun: configService.get<string>('DB_MIGRATIONS_RUN', 'false') === 'true',
        // A failed startup that included migrations requires reconciliation.
        // Keep Nest's normal connection retries for non-migrating replicas.
        toRetry: () => configService.get<string>('DB_MIGRATIONS_RUN', 'false') !== 'true',
      }),
      dataSourceFactory: async options => {
        if (!options) throw new Error('Missing PostgreSQL data source options');
        return new GuardedMigrationDataSource(options);
      },
      inject: [ConfigService],
    }),
    CacheModule.registerAsync({
      isGlobal: true,
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const host = configService.get<string>('REDIS_HOST', 'localhost');
        const port = configService.get<number>('REDIS_PORT', 6379);
        const username = configService.get<string>('REDIS_USERNAME', '');
        const password = configService.get<string>('REDIS_PASSWORD', '');
        const database = configService.get<number>('REDIS_DATABASE', 0);
        const ttl = configService.get<number>('REDIS_TTL', 0);

        // Build the Redis connection URL explicitly.
        // cache-manager-redis-yet@5 passes options directly to Node Redis
        // redis.createClient(), which in v4+ prefers a `url` property over
        // legacy top-level host/port.  We build: redis://[user:pass@]host:port
        let url = `redis://`;
        if (username && password) {
          url += `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`;
        } else if (password) {
          url += `:${encodeURIComponent(password)}@`;
        }
        url += `${host}:${port}`;

        // cache-manager v6 configures stores through Keyv. The existing
        // cache-manager-redis-yet store is bridged with cache-manager's
        // KeyvAdapter; the factory awaits the store connection as before.
        const store = await require('cache-manager-redis-yet').redisStore({
          url,
          database,
          ttl,
        });
        return {
          stores: [new (require('cache-manager').KeyvAdapter)(store)],
          ttl, // 0 means no default TTL, we will set TTL per item
        };
      },
      inject: [ConfigService],
    }),
    ThrottlingModule,
    AuthModule,
    IdentityModule,
    MembersModule,
    MembershipsModule,
    TenancyModule,
    // Finance (Phase 1): invoices, payments, payment retry use case.
    FinanceModule,
    // Attendance (Phase 1): front-desk check-in/out + access decision audit.
    AttendanceModule,
    // Workouts (Phase 2): exercises, templates, plan assignments, sessions.
    // PT module (built next) depends on WorkoutsService.assignPlan().
    WorkoutsModule,
    // Personal Training (Phase 2): trainers, packages, enrollments, sessions,
    // commissions. Depends on Workouts (one-directional: PT -> assignPlan) and
    // on Members for org-scoped member validation. Owns no exercise/plan tables.
    PtModule,
    // Diet/Nutrition (Phase 2): diet plans, meal templates, assignments, logs.
    DietModule,
    // Dynamic interval registration for the background workers.
    ScheduleModule.forRoot(),
    // Outbox drain, membership expiry, payment retry (all env-gated, off by default).
    WorkersModule,
    // Loyalty (Phase 2): points accrual, expiry, rules, rewards (schema-only).
    LoyaltyModule,
    // In-process event routing (transitional stand-in for the RabbitMQ target).
    EventHandlerModule,
    // AI foundation: provider abstraction, usage/audit telemetry, retention use case.
    AiModule,
    // Global crypto infrastructure (at-rest AES-256-GCM for MFA secrets).
    CryptoModule,
    // Unauthenticated liveness + build provenance (no tenant or config data).
    HealthModule,
    InventoryModule,
    CrmModule,
  ],
  providers: [
    // Sentry's catch-all exception filter. When SENTRY_DSN is unset (the
    // instrumentation in src/instrument.ts becomes a no-op), this filter simply
    // behaves like Nest's default and does NOT contact any service — it never crashes
    // and never logs anything about being absent. No existing exception filter exists
    // in src/shared/ to integrate with, so this is the single global filter.
    //
    // It stays FIRST here, deliberately: Nest REVERSES the filter list before
    // matching (`RouterExceptionFilters.create` → `setCustomFilters(filters.reverse())`
    // in `@nestjs/core/router/router-exception-filters.js`), so the LAST filter
    // registered is the FIRST one tried. `SentryGlobalFilter` is `@Catch()` and
    // matches every exception, so anything registered BEFORE it would never run.
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter,
    },
    // DEF-15 / owner ruling O1 (2026-10-04): turns a cache-infrastructure
    // failure into 503 + Retry-After. Registered AFTER SentryGlobalFilter so the
    // reversal above puts it first for its own exception type; every other
    // exception falls through to SentryGlobalFilter exactly as before.
    {
      provide: APP_FILTER,
      useClass: ServiceUnavailableRetryFilter,
    },
  ],
})
export class AppModule {}
