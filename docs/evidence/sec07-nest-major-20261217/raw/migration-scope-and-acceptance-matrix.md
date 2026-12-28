# SEC-07 Nest 11 migration scope and acceptance matrix (pre-implementation, 2026-12-17)

Baseline: campaign branch `integration/continuation-20261201` at `4987e4fd1d2600bf8e024e1a9c5f8047a5249835` (tree `c7f34f6ea7459bc9e6ca319d5ffa4560a3422dba`), candidate branch `fix/sec07-nest-4987e4fd`, baseline-control detached worktree at the same commit. Protected five worktrees, prior SEC-06 manifest (100/100 OK) and 68 migration hashes verified in preflight. Fresh baseline audits: full 40 (33 moderate / 7 high / 0 critical), production 10 (9/1/0), web production 0 (0/0/0).

## Selected target and rationale

Smallest coherent supported Nest 11 target; no Nest 12. Fresh registry metadata: `raw/registry-targets.json`; fresh OSV queries: `raw/osv-targets.json`; official Express 5 migration guidance: `raw/official-migration-guidance.txt`.

| Package | Baseline | Target | Why |
|---|---|---|---|
| `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/testing` | 10.4.22 | 11.2.14 | Latest supported 11.x (`legacy` tag); above advisory fix floor `@nestjs/core 11.1.18` (GHSA-36xv-jgw5-4q75 fixed 11.1.18); Node engine `>=20` satisfied by repo Node 24. Avoids Nest 12. |
| `@nestjs/config` | 3.3.0 | 4.0.4 | Latest 4.x; peer `@nestjs/common ^10 || ^11`; 3.3.0 peer excludes 11. |
| `@nestjs/cache-manager` | 2.3.0 | 3.1.3 | 2.x peer excludes Nest 11; 3.1.3 peer includes 11 but requires `cache-manager >=6` and `keyv >=5`. |
| `@nestjs/jwt` | 10.2.0 | 11.0.2 | Latest 11.x; peer includes 11; 10.2.0 peer excludes 11. |
| `@nestjs/schedule` | 4.1.2 | 5.0.1 | Smallest 5.x line supporting Nest 11 (peer `^10 || ^11`); keeps `cron` on 3.x (3.5.0) instead of moving to `cron` 4.x via 6.x. |
| `@nestjs/swagger` | 8.1.0 | 11.4.8 | Latest 11.x (`legacy`); peer `@nestjs/core ^11.0.1`; published dependency `js-yaml 5.5.0` (five SEC-06 advisories not applicable to 5.5.0; fresh OSV clean). |
| `@nestjs/typeorm` | 10.0.2 | 11.0.3 | Latest 11.x; TypeORM `^0.3.0` unchanged; 10.0.2 peer excludes 11. |
| `@nestjs/throttler` | 6.7.1 | 6.7.1 unchanged | Peer already includes 11; no change needed. |
| `@sentry/nestjs` | 10.75.0 | 10.75.0 unchanged | Peer already includes 11. |
| `nestjs-pino` | 4.6.1 | 4.6.1 unchanged | Peer already includes 11. |
| `cache-manager` | 5.7.6 | 6.4.3 | Required peer of `@nestjs/cache-manager@3.1.3` (`>=6`); latest 6.x; native `Keyv` API; TTL milliseconds preserved. |
| `cache-manager-redis-yet` | 5.1.5 | 5.1.5 unchanged | Existing store adapter reused through `cache-manager` 6 `KeyvAdapter`; its runtime requires only `redis`/`@redis/*`, not `cache-manager`. Its declared `cache-manager ^5.7.6` installs a nested 5.7.6 copy; no other package resolves it. |
| `keyv` | (peer of cache-manager 6) | 5.6.0 resolved | Required peer of `@nestjs/cache-manager@3.1.3` (`>=5`), also dependency of `cache-manager@6.4.3` (`^5.3.3`). |
| `express` (transitive) | 4.22.1 | 5.2.1 | Exact dependency of `@nestjs/platform-express@11.2.14`; Express 5 migration implications reviewed below. |
| `body-parser` (transitive) | 1.20.9 | 2.4.0 | Express 5 requires `^2.2.1`; 2.4.0 is the OSV fixed version for GHSA-27r3-jxmh-p828 (see override disposition). |
| `multer` (transitive) | 2.5.0 | 2.5.0 | `@nestjs/platform-express@11.2.14` pins `2.5.0` exact. |
| `path-to-regexp` (transitive) | 3.3.0 | 8.4.2 | Pulled by Nest core/platform-express and Express 5 router; no application wildcard route syntax found in route decorator inventory. |
| `qs` | 6.16.1 | 6.16.1 | SEC-06 outcome preserved via existing override; accepted by express `^6.14.0` and body-parser `^6.16.1`. |
| `js-yaml` (Swagger) | 4.1.0 nested → overridden 4.3.2 | 5.5.0 published | Parent publishes fixed version; override retirement assessed below. |

Runtime/deployment compatibility: Node 24 (`.nvmrc`, CI, Docker) satisfies Nest 11 `>=20`; Express 5 requires Node `>=18`; no runtime/CI/Docker change expected.

## Override dispositions

| Override | Disposition | Reason / verification |
|---|---|---|
| `body-parser: 1.20.9` | Remove | A 1.x override must not replace Express 5's `body-parser ^2.2.1`. Replacement graph resolves `2.4.0`, which is fixed for GHSA-27r3-jxmh-p828 and is the native branch Express 5 targets. Verify parser raw body, `inflate: false`, malformed bodies and webhook signatures. |
| `multer: 2.5.0` | Retire if replacement graph resolves 2.5.0 solely via platform-express; otherwise retain | `@nestjs/platform-express@11.2.14` pins `multer 2.5.0`; fixed advisories GHSA-q7qp-rjg7-q26m / GHSA-3pph-fpjx-jg34 absent. Verify upload limits and error contract. |
| `qs: 6.16.1` | Preserve | Preserves SEC-06 outcome; compatible with express `^6.14.0` and body-parser `^6.16.1`; GHSA-6pq8-jhm2-2vcw absent. |
| `cross-spawn: 7.1.1` | Preserve | Preserves SEC-05A outcome; not a Nest dependency. |
| `@nestjs/swagger -> js-yaml: 4.3.2` | Retire under recorded criterion (b) if checks pass | SEC-07 lands and accepted parent `@nestjs/swagger@11.4.8` publishes `js-yaml 5.5.0`; fresh OSV finds zero advisories for 5.5.0 and all five SEC-06 advisories have fixed ranges below 5.5.0. Regenerate lock, re-run advisory/audit, YAML controls/hostile inputs and OpenAPI equivalence before removal. Not removed solely because Swagger upgraded. |
| `lodash 4.18.1`, `file-type 21.3.4`, `uuid 11.1.1`, `postcss 8.5.26`, `handlebars 4.7.10`, `source-map-js 1.2.2`, `ws 8.23.0`, `zod 4.6.6` | Unchanged | Not affected by Nest 11 graph; lock entries checked for preservation. |
| `allowScripts` key `@nestjs/core@10.4.22` | Update to `@nestjs/core@11.2.14` | Exact version key required by repo policy for the upgraded core package; `bcrypt@6.0.0` unchanged. |

## Expected source/test compatibility corrections

1. `src/app.module.ts`: cache-manager 6 `CacheModule` configuration: `redisStore` (unchanged adapter) awaited, wrapped with `cache-manager` `KeyvAdapter`, passed as `stores`; preserve Redis URL construction, database and TTL option (0 = no default expiry).
2. `src/shared/cache/bounded-cache-call.ts`: `redisClientOf` resolves the raw node-redis client from the cache-manager 6 `Cache.stores[].store` shape (KeyvAdapter wrapping the Redis store) instead of the removed v5 `Cache.store`. Reuse in `src/shared/throttling/redis-throttler.storage.ts` and `src/ai/services/ai-usage-limit.service.ts` where raw client access is required.
3. `src/main.ts`: Express 5 changes the default query parser from `extended` (Express 4/qs) to `simple`. Probe baseline vs candidate query parsing; if the accepted contract differs, set `query parser` to `extended` to preserve baseline parsing (qs 6.16.1 remains installed for body-parser extended urlencoded).
4. Test corrections preserving assertions: update cache-manager usage in test fixtures/specs (`caching`/`redisStore` → `createCache`/KeyvAdapter/Keyv; legacy `{ store: { client } }` mocks → cache-manager 6 `stores` shape), including `def-15-cache-hang.integration.spec.ts`, `settlement-operator-http.ts`, throttler/auth/cache specs. No behavioral assertion may be weakened.
5. Any typecheck/build-required Express 5/Nest 11 type adjustment that does not change behavior; STOP and report if a public API, permission, event, financial or tenancy contract must change.

## Acceptance matrix (all must pass on candidate unless marked reused baseline)

| Requirement | Verification | Evidence target |
|---|---|---|
| Clean install, signatures, dependency graph | `npm ci --no-audit --no-fund`; `npm audit signatures`; `npm ls --all`; lock delta check; resolved version inventory | raw/npm-ci.log, audit-signatures.log, dependency-tree-after.txt, lock-diff-summary.txt |
| Peer/runtime compatibility | npm peer resolution exit 0 (no `--force`/`--legacy-peer-deps`); Node/npm versions; engine check | raw/pre-implementation-verification.txt, checks |
| Advisory deltas full/prod/web-prod | Fresh npm audits; baseline vs candidate metadata/entries/advisories; target advisories absent; override removal checks | raw/audit-*-before/after, audit-comparison.txt, advisory-disposition-check.txt |
| Typecheck/lint/builds | root typecheck, root lint, contracts build, backend build + build-info; web typecheck, lint, unit tests, build | raw/* logs |
| App startup/shutdown/lifecycle | Compiled HTTP gate boot/readiness/cleanup; lifecycle probe (SIGTERM/close) and boot spec | raw/gate-run.txt, runtime probes |
| Full hermetic backend suite | `npx jest --passWithNoTests` with JWT_SECRET/RUN_DB_INTEGRATION unset; quote suite/test totals, 0 failures; Redis db15 0 before/after | raw/backend-hermetic-jest.log |
| Web unit + standalone smoke | web jest 9 suites/83 tests; standalone server login/asset/image/version smoke | raw/web-unit.log, runtime/standalone-smoke/ |
| Compiled HTTP gate | 147/147 checks, 0 failed/skipped, inventory hash unchanged, compiled `dist/main.js`, Redis db15 0 | raw/runtime/gate/ |
| Route matching/wildcards/middleware/query parsing | Route inventory baseline vs candidate; HTTP probe for param/unknown/trailing routes, middleware headers, query parsing controls; no wildcard routes in repo (verified) | raw/runtime/contracts/*, probe comparison |
| Auth/authz/guards/cookies/session | Full suite + gate + real-DB auth/session/guard integration specs + guard probes (401/403/503 blacklist); cookies/session/CORS headers | raw/integration logs, probes |
| Tenant context/isolation/RLS/pool | Tenant integration specs + gate tenant checks; connection-pool behavior via integration specs; TypeORM 0.3 unchanged | raw/integration logs, gate |
| DTO validation/transformation/serialization | Full suite DTO specs + HTTP gate validation checks + probe for whitelist/transform/boolean query params | raw/probes, gate |
| Raw-body preservation/webhook signature | Stripe webhook synthetic signed payload valid/invalid cases via gate/probe; `rawBody` boot config verified | raw/runtime/probes, gate |
| Financial invariants/idempotency/reconciliation | Finance integration specs (invoices/payments/refunds/credit notes/webhooks/provider dispatch/reconciliation) on real PostgreSQL/Redis + gate | raw/integration logs |
| DI, scheduled jobs, queues, event processing | app.boot.spec, worker/schedule/event handler specs; full suite + gate; SchedulerRegistry probe | raw/backend-hermetic-jest.log, probes |
| Upload limits/security controls | Multer error filter specs + gate upload checks (10-07..10-14) + probe unexpected/duplicate/oversize parts, inflate rejection | raw/probes, gate |
| OpenAPI endpoint/schema/ref/security equivalence | Baseline-control vs candidate OpenAPI probe (same cases, normalized paths); Swagger 8.1.0/js-yaml 4.3.2 vs 11.4.8/js-yaml 5.5.0; semantic JSON/YAML checks | raw/runtime/probe-openapi-*, probe-comparison.txt |
| YAML and qs controls | js-yaml baseline vs candidate control/hostile probe; qs SEC-06 probe reuse verified unchanged qs 6.16.1 or fresh probe | raw/runtime/probes |
| Browser regression | Fresh Playwright run against real API/DB if feasible; reconcile identities/failures/skips; else reuse with justification | raw/runtime/browser/, reconciliation |
| Migration integrity | 68/68 hashes unchanged pre/post (cmp, sha256sum -c, git diff 0) | raw/migrations-*.sha256, migration-integrity.txt |
| Preservation/cleanup | Protected five worktree fingerprints match pre/post; other worktrees unchanged; candidate baseline-control accounted; scratch DB/containers/tmp/Redis cleaned | raw/post-worktree-snapshot.json, preservation-check.txt, cleanup.txt |
| Independent acceptance | Fresh non-authoring read-only reviewer on sealed manifest/candidate | independent-review.md |
| Evidence manifest | Sealed `reviewed-inputs.sha256`; all relative links resolve; secret scan; README status pending review before closure | reviewed-inputs.sha256, secret-scan.txt |

## Explicitly out of scope

No Nest 12, TypeORM major, redis client major, unrelated frontend/dependency upgrades, schema/migration changes, feature work, broad refactoring, forced audit fixes, `--force`/`--legacy-peer-deps`, remote push, main merge, production access, live provider contact or deployment.
