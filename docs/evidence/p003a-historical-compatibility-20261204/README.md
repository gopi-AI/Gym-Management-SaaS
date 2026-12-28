# P0-03A historical branch-settings migration compatibility

4 December 2026. Scope covers the historical index repair and migration-loader contract. Pilot and production remain **NO-GO**.

## A. Preflight and preservation

The campaign started clean on `integration/continuation-20261201` at `120ff51aa7067ea03c40ff07e28999b844220438`, tree `4e7f86e0235759bf3ddcd3adb1cff39a54c1c20f`. Local main was an ancestor, zero behind and 29 ahead. The prior verified source was `3970155b3b9296d5da9ff9a946305c30e10ef042`, tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2`. The preservation method hashes HEAD, tree, porcelain status, staged and unstaged binary diffs and the path, mode and contents of non-ignored untracked files in all five protected worktrees. [Preflight and preservation captures](raw/)

The isolated install used Node 24.20.0, npm 11.19.0 and offline `npm ci --ignore-scripts` with the existing lockfile. The matching previously validated bcrypt 5.1.1 addon was copied into the scratch install and loaded. Locked TypeORM 0.3.31, body-parser 1.20.9, proxy-addr 2.0.8, Next.js 15.5.29 and sharp 0.35.6 were observed. The migration cluster reported PostgreSQL 16.15. Scratch PostgreSQL and Redis published only to loopback. The runner verified database name, role, cluster identifier and version before migration and fixture DDL. The gate preload verified the connected identity before releasing each PostgreSQL connection and restricted listener bindings before HTTP traffic. [Environment and isolation](raw/environment.txt)

## B. Confirmed historical incompatibility

The first published branch-settings merge, `3451ad8a86576ed1e8ac0822b12a8a6ab45872bc`, creates a non-unique index. Corrected source `a191922ac7bb4eb167719c8fdb295f0a21edc0eb` creates a unique index using the same `CreateBranchSettingsTable1792402551252` identity. The historical ledger entry satisfies TypeORM's name comparison, so the corrected creation does not run. The existing reconciliation then refuses the non-unique index. Both negative replay variants exercise this original guard. [Original investigation](../p003-migration-replay-20261204/README.md#g-historical-upgrades)

## C. Compatibility architecture and changed files

| File | Change |
|---|---|
| `src/migrations/1792402551257-RepairHistoricalBranchSettingsIndex.ts` | Validates the public table and canonical index by PostgreSQL catalogs. Replaces the recognized historical non-unique B-tree with a unique B-tree in the same transaction. A matching unique index keeps its original identity. |
| `src/migrations/__specs__/migration-loader.contract.spec.ts` | Integrates the preserved P0-03 loader proposal, the compatibility ordering check and negative controls. |
| `src/migrations/__specs__/published-migrations.sha256` | Records the original 56 hashes and the new migration hash. |
| `.github/workflows/ci.yml` | Runs the compiled discovery check after the backend build in the existing hermetic job. |
| `docs/EXECUTION-PLAN.md`, `docs/EXECUTION-STATE.md`, and this evidence directory | Records observed results, review and remaining release blockers. |

The migration checks table namespace, ordinary relation type and inheritance, indexed UUID columns and order, default UUID B-tree operator class and sort options, validity, readiness and liveness, unconditional and expression-free shape, uniqueness, constraint ownership and catalog dependencies. It rejects duplicate keys before any index DDL and verifies the replacement against the same catalog contract. The existing redundant uniqueness constraint protects rows until the original reconciliation checks the new canonical index. [Source and 57-entry manifest](../../../src/migrations/__specs__/published-migrations.sha256)

## D. TypeORM execution order

The approved migration timestamp `1792402551257` is a narrow exception to chronological authoring. The choice follows the three branch-settings creations and the member search migration, and precedes reconciliation at `1792939267116`. In the installed executor, pending identities are determined by effective name, candidates are timestamp-sorted, and the earlier-than-last-executed check is commented out. The run calls `up()` before appending the migration row. Ledger IDs represent execution order, so a fully applied prior ledger gains a final row with an earlier timestamp. The three exact legacy names remain the only grandfathered timestamp collision. The measured paths exercise one observed tie order, and those three legacy operations are independent of one another. [Captured ledger order](raw/ledger-order.tsv)

## E. Real PostgreSQL replay matrix

| Scenario | Measured outcome |
|---|---|
| 1. Empty source | 57 applied. Repeat recorded zero pending. Index and ledger verified. |
| 2. Independent empty source | 57 applied. Schema hash, ordered ledger and normalized seeded grants matched scenario 1. |
| 3. Genuine pre-branch source `5efdd519` | 51→57. The two synthetic organizations and branches retained their original values and IDs. Previous role and permission rows were preserved. |
| 4. Original `3451ad8a` | 54→57. Member search, compatibility repair and original reconciliation appended in that order. The valid non-unique index became a valid, ready unique B-tree with the expected keys. Repeat recorded zero pending. |
| 5. Corrected `a191922a` | 54→57. The canonical unique index retained its OID and definition. The repair recorded success without index replacement. |
| 6. Fully migrated previous campaign | Genuine 56→57. Only the repair appended and the canonical index retained its OID. Reconciliation and earlier ledger rows remained in their existing order. Repeat recorded zero pending. |
| 7. Historical duplicate keys | Rejected with a controlled duplicate diagnostic. The original index and ledger, schema, business rows, history and permissions compared exactly. |
| 8. Unexpected index shape | Separately rejected reversed columns, missing index, constraint-owned index, partial index and an invalid index produced by a bounded scratch unique-index build. All before/after states matched. |
| 9. Uniqueness after repair | An ordinary duplicate insert received PostgreSQL `23505` against the canonical index. Existing rows and ledger compared exactly. |
| 10. Transaction and write locking | The injected downstream failure rolled back index replacement and candidate ledger rows. An active writer forced a bounded lock timeout. A queued duplicate writer failed with `23505` after the real migration committed. |
| 11. Compiled backend | Empty, original published and fully migrated prior states all reached the same canonical schema and corresponding source ledger. Each compiled repeat recorded zero pending. |

The pending-reconciliation case with an extra redundant constraint converged on the same schema as clean replay. The advanced-ledger fixture with an extra redundant constraint retained it as residual drift. The repair leaves that drift visible for an inventory and separate disposition. [Matrix assertions](raw/matrix-summary.txt)

## F. Data, permissions and tenant ownership

The historical fixtures cover two distinct organizations and branch ownership pairs, settings including nullable overrides and original timestamps, and independent audit history. Exact before/after row comparison covered existing tenant records, settings, history, permissions, roles and role mappings, including IDs. The harness compares semantic grants across independently seeded databases, where generated IDs legitimately vary. Existing migration rows compare as an exact ledger prefix within each upgrade. [Data and schema snapshots](raw/captured-results.tar.gz)

## G. Fail-closed behavior

The duplicate-row case created two otherwise valid rows under the genuine non-unique historical index. Failure preserved both rows and their values, the audit and permission data, the non-unique index's OID, metadata and schema, and every existing ledger row. Each unexpected-index variant was a separate disposable database and failed before changing its baseline. Neither the repair nor its down path contains business-row DML.

## H. Source and compiled parity

Fresh, original and fully migrated compiled runs used `dist/data-source.js` and the installed TypeORM CLI. Their source counterparts used the TypeScript datasource. The canonical schema fingerprints and ordered migration ledgers matched the relevant source paths. The original and advanced compiled paths preserved existing rows and permission IDs within each database; fixture settings and history values also matched the corresponding source run. The separate actual TypeORM loader discovery test checks source and compiled identities and checks that fixtures and helpers never enter the discovery glob.

## I. Fitness function and negative controls

The loader exercises TypeORM's callable-export discovery, requires one callable migration class per file and checks filename, class and explicit name consistency. It pins all 57 manifest entries, keeps the exact three-name legacy group, enforces unique effective names and rejects all other timestamp collisions. CI builds the backend before running compiled parity.

| Negative control | Expected detection |
|---|---|
| Original non-unique state with compatibility migration removed | Current TypeORM run fails at the unchanged reconciliation guard and rolls back. |
| Compatibility migration placed after reconciliation | Valid TypeScript still fails at the same unchanged guard before reaching the repair. |
| Wrong indexed columns, duplicate rows and invalid canonical index | Real PostgreSQL upgrades fail with the designated guard messages and preserve baseline state. |
| Changed published file bytes | A disposable checkout compiles and the real loader suite detects a changed published file. |
| New collision at `1792402551256` | A disposable checkout compiles and the real loader suite rejects the collision. |
| Unintended callable, malformed identities, missing history and legacy collision expansion | Integrated validator assertions reject each condition. |

## J. Transaction, locking and rollback

The repair requires an active TypeORM transaction. It acquires `ACCESS EXCLUSIVE` before inspection and row uniqueness checks, with a five-second lock acquisition timeout for the repair statements. This prevents concurrent writes, locks out readers, and avoids a later lock-mode upgrade for the ordinary index drop. The transaction holds the table lock through commit or rollback, including on the already-unique path. The acquisition timeout does not cap index build duration or lock hold time. Normal transaction-local timeout configuration is restored on success. The synthetic failure verified that PostgreSQL observed the unique replacement and pending ledger append inside the transaction before rollback. PostgreSQL sequences can still advance after rejected transactions. The checks compare existing ledger rows, not a gapless sequence. [PostgreSQL 16 explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html)

The repair's `down()` refuses the revert. TypeORM 0.3.31 chooses the last recorded row by ledger ID. This means an advanced database can encounter the compatibility repair first on a revert even though its timestamp is earlier. The executed scratch revert in that state preserved the index and migration row. Forward remediation remains the supported route. Before rollout, verify the actual relation, search path, table size and duplicate count, schedule a maintenance window, and enforce a single migration runner across deployment jobs and application start. Backup, restore, zero-downtime deployment and generalized concurrent runner safety remain unverified.

### Adversarial review

Removal and misordering of the repair reach the original guard and fail on real historical data. A correct unique index keeps its OID, while same-name invalid, partial, reversed-key, absent and owned indexes fail the catalog checks. The exclusive lock covers the duplicate scan and both DDL operations, and an induced later failure rolled back the replacement and ledger append. The advanced-ledger and residual redundant-constraint cases check the safety of a backdated pending identity and preserve the scope of reconciliation. Source and compiled comparisons include prior ledger IDs within each upgrade and reject fixture differences. The remaining operational risks are the exclusive lock hold time, shared deployment serialization, database-specific catalog drift and the historical permission rollback defect.

## K. Build, regression and HTTP verification

| Check | Result |
|---|---|
| Root typecheck and lint | Passed. |
| Contracts and production backend build | Passed. |
| Existing migration suites and integrated contract | 17 suites, 83 passed. The two additional cases cover compatibility ordering and its removal/misordering negative controls. |
| Real PostgreSQL P0-05, WP-09 and outbox lease | Five authorization and ownership suites passed 80 tests. The dedicated outbox suite passed all four lease tests. |
| Compiled HTTP API gate | 115 passed, zero failures or skips. The 115-entry check inventory matches P0-03 after trimming empty trailing fields. The fresh gate reported 57 files and 57 migration rows. |

The first harness run stopped after successful migration of an empty database because its new read-only permission query used `p.key`. The final comparison uses `name`, `resource` and `action`. The comparison after the successful compiled original-history upgrade also needed consistent ISO timestamp serialization for rows loaded from saved source snapshots. The corrected comparison resumed on the same migrated database and checked its no-op repeat. Lint and Jest were rerun in the candidate root after moving historical archives outside test discovery. The initial PostgreSQL regression run passed five suites and stopped the outbox suite on its dedicated-database guard. The targeted rerun used a separately migrated `gym_test_outbox_*` database through `OUTBOX_TEST_DATABASE`. After the gate exited zero, its surrounding wrapper found Node caches in the scratch directory. A targeted postcheck confirmed the gate database and upload storage were gone and scratch Redis DB 15 was empty. [Command results and durations](raw/verification-commands.txt) · [Gate postcheck](raw/gate-postcheck.txt)

## L. Findings, requirements and gates

| Item | Disposition |
|---|---|
| P0-03A | Bounded acceptance met in scratch. |
| P0-03 historical replay | PASS for the measured historical, fresh and compiled matrix. Broader migration discipline remains PARTIAL. |
| F-20 | Controlled by the owner-approved exception for the exact three published names and enforced rejection of new collisions. |
| R04 | PARTIAL. Key and FK catalog gaps remain. |
| R05 | PARTIAL. Forward historical replay and immutability proven. Rollout and permission rollback remain unresolved. |
| R09 | PARTIAL. Scoped ownership and authorization regressions passed. Broader tenant FKs and provisioning remain open. |
| R39 | PARTIAL. Branch-settings uniqueness is proven. Outbox indexing and rollout risks remain. |
| Migration consistency fitness function | Loader, manifest and measured replays PASS. Broader schema conformance and operational checks remain PARTIAL. |
| Database integrity | BLOCKED by permissions and remaining relational and schema defects. |
| Deployment and rollback readiness | BLOCKED by runner serialization, permission rollback, backup/restore and rollout verification. |

## M. Source checkpoint and cleanup

Verified source commit `42b31743c07425189169731421837cf909aad9cc`, tree `d60e6a470c6bc4196b17aad3ecdadcced88b4353`. The isolated candidate was built from the byte-matched source files, then the build provenance was stamped with the resulting commit. The source fingerprint and compiled migration file hashes matched before and after stamping. [Checkpoint and cleanup](raw/checkpoint.txt) · [Preservation](raw/preservation-after.json)

## N. Remaining blockers and next package

- Migration-only production permission provisioning still lacks 20 required keys under the measured catalog. The API gate includes development bootstrap and therefore provides a separate kind of runtime evidence.
- The original branch-settings permission down operation can remove a permission and role grant that predate it. It remains OPEN.
- Broader entity/schema divergence, member FK columns, missing email and tenant-settings uniqueness, tenant FKs, outbox/inbox structure and missing indexes remain open. The 441 read-only TypeORM proposals from P0-03 remain unapplied.
- Single-runner enforcement, runtime volume and lock timings, zero-downtime deployment and tested backup and restore remain unresolved.

Recommend **P0-03B production permission provisioning** under separate owner authorization. Approve the missing key list, role grant matrix and system-versus-tenant scope before implementation. Require evidence from migration-only fresh and historical databases for idempotent grants, existing grant preservation and cross-tenant denials. Separately approve one deployment-owned migration job per database, an exclusive deployment-level lease across independent jobs, application auto-migration disabled during rollout, and fail-closed duplicate and lock-timeout handling. Keep all release gates open pending their own acceptance.
