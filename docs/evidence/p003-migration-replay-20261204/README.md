# P0-03 migration replay and schema discipline

**Disposition: PARTIAL.** Clean and compiled replay passed. The historical upgrade from the first published branch-settings merge is blocked by an incompatible index under an already applied migration identity. A separate destructive rollback was confirmed. Pilot and production remain **NO-GO**.

## A. Preflight and preservation

The campaign began clean at `325a95b25ad7a9901917b192f72b90413ce13d07`, tree `fb7f572fa07dd287f41079c2e7570b65a4869e03`, 28 commits ahead of and zero behind main. The previous verified source `3970155b3b9296d5da9ff9a946305c30e10ef042` and tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2` matched and were ancestors. The five protected worktrees were compared against SEC-02 and again after P0-03, using tracked status and binary staged and unstaged diff digests and untracked path, mode and content digests. The installed dependency graph used TypeORM 0.3.31 on Node 24.20.0. [Governing evidence and final cross-check](raw/final-crosscheck.txt) The test instance ran PostgreSQL 16.15. Both existing parser/proxy and frontend security resolutions were retained. [Preflight](raw/preflight.txt) · [Database identity](raw/database-isolation.txt) · [Protected snapshots before](raw/preservation-before.json) · [After](raw/preservation-after.json)

The execution plan, state, database and architecture plans, both backlog P0-03 entries, independent audit and recovery reconciliation were used as governing evidence. The checked-in CLI and Nest runtime use the same directory glob and ledger, with synchronization disabled. The CI PostgreSQL job runs the source CLI on an isolated scratch database. The backup and zero-downtime policies were reviewed. Schema-only catalog output here is comparison evidence; backup and disaster recovery execution remain owner-gated.

## B. Complete migration inventory

The actual inventory is **56** migrations. The source manifest records path, filename timestamp, exported class, explicit name, effective TypeORM identity and SHA256. It includes the traced up/down SQL and parameter shapes for fresh and reuse branches, earlier relation dependencies inferred from SQL, transaction settings, backfills, permission provisioning, index work, estimated lock modes and rollback classification. The TypeORM executor supplies order. Each module was inspected as actually loaded. A bounded query-runner double captured source SQL paths; the real PostgreSQL replay logs independently record the complete successful forward path. The traced permissions include known prerequisites such as provisioning owner before PT payout. Source traces remain bounded to the recorded branches. [Source inventory](raw/source-inventory-final.stdout.json.gz) · [Compiled inventory](raw/compiled-inventory.stdout.json.gz) · [Summary](raw/inventory-summary-final.txt)

## C. Duplicate timestamp and history

The published `1792402551252` group executed as **ProvisionBranchSettingsPermissions**, **CreateBranchSettingsTable**, then **CreateBranchSettingsHistoryTable** in current source, compiled replay and earlier scratch evidence. Every identity retains its timestamp suffix. The permission operation uses identity catalogs; each table operation builds its own table and index. Their internal order is not a dependency. TypeORM sorts by timestamp and matches applied migrations by their effective names. This run measured the same tie order but does not establish cross-platform glob ordering. Changing the effective class or explicit name would make TypeORM see a pending migration on databases with the old ledger entry.

The timestamp tie is distinct from the upgrade blocker. The first published merge `3451ad8a` stored the name `CreateBranchSettingsTable1792402551252` while creating a non-unique `IDX_branch_settings_branch_org`. A subsequent source revision kept the effective name but made the index unique. TypeORM therefore skips rebuilding the index when it encounters the earlier ledger, and `1792939267116` rejects the non-unique index. This package preserves all historical files. [Historical source change](raw/historical-index.diff) · [Previously recorded names](raw/previous-recorded-identities.txt) · [Current ordered ledger](raw/source-a.ledger.tsv)

## D. Loader fitness function and negative controls

A validated proposal extends the existing Jest loader contract. It uses the actual TypeORM export loader and enforces a nonempty inventory, exactly one callable migration class, matching filename/class/explicit identities, safe top-level discovery, unique effective names, and unique timestamps. Its only timestamp exception names the three published `1792402551252` identities exactly. The SHA256 manifest pins all 56 current files. Changes to the manifest itself require code review and owner authorization for historical changes. An explicit compiled verification run also compares both identity lists.

Negative controls detected a misplaced helper/spec, wrong timestamps and explicit identity, a fourth collision, a duplicate effective name, an extra callable export, and a changed or missing published migration. The owner conditioned a source checkpoint on bounded acceptance. With the historical upgrade blocked, the proposal is retained as a checked, **unintegrated** patch. [Loader proposal](raw/loader-validation-proposal.patch.gz) · [Validation log](raw/migration-specs-final.stderr)

## E. Clean bootstrap and repeat runs

The actual `npm run migration:run` command applied 56 migrations on each of two independently created empty databases. `migration:show` showed all 56 executed and zero pending. Each repeat returned “No migrations are pending.” Canonical schema, ordered ledger and permission invariants matched between the repeats and between A and B. Schema comparison omitted owners and grants and stripped randomized psql restriction tokens. Permission comparison used resource, action, name, role and active status in place of generated IDs and timestamps. Public schema inventory contains 77 ordinary tables including the migration ledger, three views and one materialized view. Catalogs confirmed the shared event tables and PostgreSQL UUID extension. [Comparison](raw/source-replay-comparison.txt) · [Catalog](raw/catalog-targeted.tsv)

## F. Source and compiled parity

The backend production build passed. The actual compiled TypeORM CLI, `node node_modules/typeorm/cli.js migration:run -d dist/data-source.js`, applied all 56 against an independent empty database. Its schema, permission invariants and ordered ledger match the source runs. Its pending list was empty. The built Nest API and its worker also started against the isolated gate database under the existing runtime migration configuration. The measurement covers the local built candidate. [Compiled comparison](raw/compiled-comparison.txt) · [Compiled command](raw/compiled-bootstrap.run)

## G. Historical upgrades

| Historical source used to create synthetic state | Actual applied before upgrade | Outcome |
|---|---:|---|
| Before the branch-settings merge, `5efdd519` | 51 | Five genuinely pending migrations applied. The existing organization/branch link and pre-seeded permission and mapping IDs were preserved. |
| First published branch-settings merge, `3451ad8a` | 54 | Upgrade failed at `1792939267116` on the non-unique canonical index. PostgreSQL rolled back the earlier pending index migration in that same transaction. Schema, ordered ledger, rows and permissions all matched their pre-upgrade snapshots. |
| Corrected post-merge source, `a191922a` | 54 | Only the two genuinely pending migrations applied. Settings rows, history, permission mappings and tenant ownership were preserved. |

Earlier states were built by replaying the actual Git-source migrations with the campaign's pinned TypeORM toolchain and synthetic seed rows. No database ledger was fabricated. Production and other historical starting points remain unverified. [Historical source refs, outcomes and SQL](raw) · [Failure](raw/historical-after-upgrade.stderr) · [Comparison](raw/historical-comparison.txt)

## H. Revert, reapply and permission rollback

Eight compiled CLI reversions exercised the complete three-migration branch-settings group, both nearby index migrations, the membership extension changes and the loyalty adjustment index/actor change. The original `branch-settings:read` permission and owner mapping were seeded before applying the permission migration. The up operation reused both IDs. The down operation deleted both. Reapply created a new permission and restored the schema and ledger count, while the original permission IDs, any settings rows and branch audit history lost in the revert remained absent. The synthetic branch-to-organization relation survived.

The per-migration inventory classifies table/column drops, permission deletions and backfills with data-loss limitations. The reconciliation migration `1792939267116` explicitly has an empty down and is forward-only for uniqueness reconciliation. Most individual down paths beyond the eight exercised steps have static evidence only. The branch-settings permission rollback defect stays open in the execution finding dispositions. [Rollback order](raw/rollback-execution-order.txt) · [Before permission IDs](raw/rollback-before-permission.tsv) · [After down](raw/rollback-after-down.txt) · [After reapply](raw/rollback-after-reapply.txt)

## I. Schema conformance

The entity metadata inventory records names, types, defaults, nullability, key columns, precision and scale, indexes, checks and relationships. PostgreSQL catalog and canonical schema evidence also covers views, extensions and timezone semantics. TypeORM `schema:log` proposed **441 statements**. It was read-only in this test, and schema, ordered ledger and seeded permissions matched after it ran. Its output includes destructive proposals and mapping/name differences. The total is an ORM diff, not a count of confirmed defects.

| Finding | Measured result and classification |
|---|---|
| F-12 member identifiers/profiles | The FK points to nullable camel-case `memberId`. Required snake-case `member_id` lacks the corresponding FK. Confirmed defect. |
| F-12 identity and settings | `IDENTITY_USERS.email` has no unique index. `TENANCY_TENANT_SETTINGS.organization_id` has neither a unique constraint nor an FK. Confirmed defects. The current branch-settings pair does have the canonical unique index. |
| F-19 tenant constraints | Zero composite foreign keys were found in the public schema. Branch settings and history lack branch and organization FKs. Application-level tenant checks remain the approved isolation model and RLS remains deferred. The broader tenant-FK policy and gaps stay open. |
| F-17 event schema | Outbox/inbox carry camel-case columns, text payloads and timestamps without time zone. Inbox uniqueness is on `correlationId` alone. Outbox has only its PK index. Confirmed contract/index gaps. |
| Membership and loyalty | Membership extension-history idempotency and the loyalty admin-adjust partial unique index exist. No active-membership uniqueness index was found in the membership table. Further enforcement depends on the owner-confirmed invariant. |
| Finance | Payments have a globally unique idempotency key, refunds have an organization/key unique index and webhooks have provider-event uniqueness. Scope and financial correctness beyond this catalog observation remain separately governed. |

[Entity metadata](raw/entity-metadata.json.gz) · [Targeted integrity census](raw/integrity-findings.tsv) · [Read-only schema log](raw/schema-log.stdout)

## J. Production permissions

Read-only Nest reflection found **135 registered routes**, including **116 permission-enforced routes** requiring **63 distinct keys**. A migration-only database has **57 distinct catalog keys**, of which **43** match the required set. **20 required keys are absent**. The missed groups are organization, branch, tenant settings, membership plans and base membership actions. All 20 appear in `bootstrap-dev`. Present required keys have active role mappings, no duplicate permission or role-mapping rows were found in the clean database, and no tenant memberships were seeded by default. Organization reads, create and update have system-wide metadata and are included in the census. The HTTP gate exercises dev bootstrap, so its success cannot establish production provisioning. Owner approval is required for any change to permission seeding or role semantics. [Census and missing keys](raw/permissions-summary.txt) · [Route and grant inventory](raw/permissions-runtime-final.stdout.json.gz)

## K. Migration operational safety

Observed TypeORM runs use the default all-migrations transaction. The historical failure and a synthetic two-migration test proved rollback of earlier DDL and ledger changes after a later operation fails. A separate bounded two-runner test let both see the same pending migration. One committed and the other failed with PostgreSQL `23505`. The resulting ledger had one row and the subsequent repeat applied zero. This confirms the need to serialize deployment migration runners.

The forward SQL trace contains 147 CREATE INDEX occurrences and zero CONCURRENTLY occurrences. A payment backfill combines locking DDL, a NOT NULL transition and uniqueness. F-39 remains open. Use an owner-approved single runner and expand/contract sequencing, preflight duplicate and nullable data, and time-bound locks on staging-scale data. PostgreSQL's nonconcurrent index creation can block writers, and many ALTER TABLE paths take stronger locks. Small scratch fixtures do not establish zero-downtime readiness. [Concurrency and transaction proof](raw/transaction-and-concurrency.stdout) · [PostgreSQL 16 locking](https://www.postgresql.org/docs/16/explicit-locking.html)

## L. Regression and HTTP gate

Root typecheck, root lint, contracts build and backend production build passed. The migration specifications passed **17 suites / 81 tests**, including the production artifact identity test and loader negative controls. The real PostgreSQL P0-05, WP-09 and outbox lease scope passed **6 suites / 84 tests**. The compiled HTTP gate passed **115/115**, zero failures and zero skips with all identities retained. The API and worker bound to loopback; the gate dropped its own database and used private Redis storage. The installed SEC-01 and SEC-02 resolutions matched the lock, and browser dispositions carry forward. [Gate](raw/api-gate.stdout) · [Gate listener proof](raw/gate-listeners.txt) · [Regression](raw/pg-regression.stderr)

## M. Requirements and release gates

- **P0-03 PARTIAL**. The first published post-merge upgrade is blocked.
- **F-20 OPEN operationally**. Exact legacy group replay and historical identity are confirmed. The validated collision-control proposal is held out of the source checkpoint because the historical upgrade failed.
- **F-12, F-17, F-19 and F-39 OPEN**. The catalog, rollback and lock evidence are linked above.
- **R04 PARTIAL** with catalog and replay evidence. **R05 PARTIAL** with migration-only behavior verified and backward compatibility failed for the first merge. **R09 PARTIAL** with focused regression and missing composite integrity constraints. **R39 PARTIAL** with member search/index evidence and the missing outbox claim index.
- **Migration consistency fitness function PARTIAL**. Proposed loader controls passed in the scratch candidate. History compatibility remains blocked.
- **Database integrity and deployment/rollback readiness BLOCKED** for release. No production migration approval is implied. **F-46 OPEN**, **R35 PARTIAL**, and SEC-02B and remaining security packages carry forward.

## N. Local checkpoints and cleanup

The last verified application source identity remains `3970155b3b9296d5da9ff9a946305c30e10ef042`, tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2`. The P0-03 validation was executed in an isolated archive of its documentation checkpoint. The source proposal is preserved as a patch validated with `git apply --check`; its commit is conditional on successful acceptance. The checkpoint contains documentation and evidence only. The private database and Redis containers, their volumes and gate storage were removed after verification. [Scratch closeout](raw/scratch-closeout.txt) [Proposed validation patch](raw/loader-validation-proposal.patch.gz)

## O. Remaining blockers and owner decisions

Choose a separately authorized compatibility remediation for databases with the original non-unique branch-settings index. Preserve all existing migration identities and bytes. The remediation should detect the original index shape, measure duplicate branch/organization keys, obtain approval for any data resolution, and ensure a valid canonical unique index before the existing reconciliation runs. Prove the fix on the original merge, corrected merge and fresh database. Retain production indexing, locking and rollout choices as separate owner decisions.

Choose a forward-fix/rollback policy for the branch-settings permission and audit data, and a production-only path to provision the 20 missing authorities under approved role semantics. Production histories and data remain outside this package. Resolve the open identity and tenant constraints and keep backups and disaster recovery separately gated.

## P. Next bounded package

Resolve the branch-settings historical upgrade blocker first. **WP-02A loyalty idempotency and balance integrity** remains the preferred next schema-dependent package once the compatibility and rollout decisions are made. Neither package is part of this checkpoint.
