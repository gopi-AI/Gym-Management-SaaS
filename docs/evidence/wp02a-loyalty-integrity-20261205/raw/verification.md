# WP-02A verification commands

Commands ran from isolated exports. The fixture environment supplied loopback-only PostgreSQL 16.15 and Redis addresses, an allowed database name per command, a verified scratch cluster and synthetic credentials. The preload also coerced numeric-string API ports to a loopback bind and rejected non-loopback TCP. Redis index 15 belonged to the full gate and 14 to the Redis regression. Dedicated PostgreSQL tests ran with `RUN_DB_INTEGRATION=1`. The Redis authentication fault test used its own synthetic signing secret by unsetting the general fixture secret.

## Build, HTTP, migration and catalog

| Verification | Command | Exit | Duration |
|---|---|---|---|
| Scratch dependency install | `npm ci --offline --ignore-scripts --no-audit --no-fund` | 0 | 46 s |
| Contracts build | `npm run build -w @gym-management/contracts` | 0 | 0m2.628s |
| Production-mode backend compilation | `GIT_REVISION=<HTTP tree> npm run build` | 0 | 0m9.253s |
| HTTP gate, 124 pass / 0 fail / 0 skip | `npm run api:gate -- --env-path=<fixture> --scratch-name=gym_gate_wp02a_final --redis-db=15 --built --boot-timeout-ms=120000 --log=<scratch log>` | 0 | 2m49.145s |
| Fresh source migration | `DB_DATABASE=wp02a_source node -r ts-node/register/transpile-only node_modules/typeorm/cli.js -d src/data-source.ts migration:run` | 0 | 1m26.346s |
| Fresh compiled migration | `DB_DATABASE=wp02a_compiled node node_modules/typeorm/cli.js -d dist/data-source.js migration:run` | 0 | 1m16.763s |
| Historical 59-migration source baseline | `DB_DATABASE=wp02a_upgrade node -r ts-node/register/transpile-only node_modules/typeorm/cli.js -d src/data-source.ts migration:run` | 0 | 1m18.692s |
| Historical tests and compiled upgrade | `DB_DATABASE=wp02a_upgrade node wp02a-history.cjs` | 0 | 0m12.879s |
| Fresh source reapply | `DB_DATABASE=wp02a_source node -r ts-node/register/transpile-only node_modules/typeorm/cli.js -d src/data-source.ts migration:run` | 0 | 0m3.028s |
| Fresh compiled reapply | `DB_DATABASE=wp02a_compiled node node_modules/typeorm/cli.js -d dist/data-source.js migration:run` | 0 | 0m0.893s |
| Catalog from the accepted 57-migration reference | `DB_DATABASE=p003b2_wp02a node scripts/catalog-wp02a-fixture.cjs verify <canonical reference> --fresh` | 0 | 0m0.599s |

The catalog fixture replaces only the candidate migration count of 58 with 60 in a scratch copy of the existing verifier. Its baseline is the retained P0-03B2 `baseline-capture.stdout`. The compiled migration tests capture each command, duration and expected refusal in [the historical transcript](history.log). The schema normalization removes pg_dump session restriction nonce markers; the full normalized schema and ledgers are retained in the supplement.

## Static and regression verification

- `env DB_DATABASE=gym_test_wp02a_loyalty npm test -- --runInBand --verbose src/loyalty scripts/api-gate.spec.ts`
  - EXIT=0 in 62 s, 10 suites, 98 tests, zero failures and zero skips.
- `env DB_DATABASE=gym_test_outbox_wp02a OUTBOX_TEST_DATABASE=gym_test_outbox_wp02a npm test -- --runInBand --runTestsByPath src/shared/outbox/outbox-lease.integration.spec.ts src/shared/outbox/outbox.service.spec.ts src/shared/outbox/outbox.poller.spec.ts src/shared/inbox/inbox.service.spec.ts`
  - EXIT=0 in 25 s, 4 suites, 32 tests, zero failures and zero skips.
- `env DB_DATABASE=gym_test_wp02a_regress REDIS_DATABASE=14 npm test -- --runInBand --runTestsByPath src/shared/auth/permissions.guard.integration.spec.ts src/identity/services/identity-authorization.integration.spec.ts src/members/services/member-resource-ownership.integration.spec.ts src/members/services/measurement-logs.integration.spec.ts src/members/services/members.service.integration.spec.ts src/identity/services/mfa-enable-reauth.integration.spec.ts src/shared/auth/def-15-cache-hang.integration.spec.ts src/shared/throttling/redis-throttler-storage.integration.spec.ts`
  - EXIT=0 in 70 s, 8 suites, 103 tests, zero failures and zero skips.
- `env VERIFY_COMPILED_MIGRATIONS=1 npm test -- --runInBand --transformIgnorePatterns=/node_modules/ --transformIgnorePatterns=/dist/ --runTestsByPath src/migrations/__specs__/migration-loader.contract.spec.ts`
  - EXIT=0 in 22 s, 1 suites, 11 tests, zero failures and zero skips.
- `npm run typecheck`
  - EXIT=0 in 23 s.
- `npm run lint`
  - EXIT=0 in 15 s.

The focused 98 include 31 WP-02A live-integrity PostgreSQL cases, five existing adjustment PostgreSQL cases and the loyalty and gate unit suites. They supersede six prior accrual unit checks and two mock accrual integration checks. The suite adds live receipt and ledger concurrency, ownership, lease-loss, fault-injection and historical cases. Authorization and ownership integration retain P0-05/WP-09 coverage. The existing auth-lifecycle gate cases ran in the accumulated HTTP gate; the closed SEC-03A package was left closed.

## Fault variants

[Eight typechecked variants](controls.jsonl) retain the exact selected test, expected behavioral assertion and both exit codes and durations. Jest selected exactly one behavioral test per control and excluded all other cases with the normal test-name option. Each targeted failure is expected. An initial test-selection harness run for the tenant control matched two source fragments. The fixture was corrected to match only the live attendance query and the intended behavioral failure was observed.

## Initial verification corrections

The first full gate attempt exposed a scratch worker that retained a no-longer-needed Redis handle. The bounded child now exits after closing its Nest application context. An early parallel run overlapped migrations and timed out several loyalty checks; the final serial run passed on a fresh database without increasing Jest timeouts. The initial outbox regression was refused by its existing fixture-name guard before opening PostgreSQL. The initial Redis fault test used the general fixture secret and returned 401. It passed with its intended fixture secret and unchanged assertions. The historical harness initially started before the 59-migration baseline committed and was rerun after the prerequisite completed.
