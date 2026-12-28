# P0-03B2 production permission catalog provisioning

4 December 2026. The owner accepted P0-03B1 and authorized the 20 catalog definitions. The individual role-grant dispositions remain pending. **Pilot and production remain NO-GO.**

## A. Preflight and preservation

The campaign started clean on `integration/continuation-20261201` at `fd93d7aec957fc796a383f7e19fa7b67e24e72ac`, tree `7d83382b0930ec63f572dbfee374d638615c58bf`. Prior verified source `42b31743c07425189169731421837cf909aad9cc`, tree `d60e6a470c6bc4196b17aad3ecdadcced88b4353`, was an ancestor. The branch was zero behind and 32 ahead of local main. Preflight confirmed 57 migration identities and 115 declared API gate checks. All five protected worktree snapshots matched. Worktree hashes include tracked modifications and non-ignored untracked path, mode and content. [Preflight](raw/preflight.txt) · [Preservation](raw/preservation-after.json)

The source census contains **135 registered routes**. **116 are permission-requiring**, including four system-wide and 112 organization-scoped routes. Their union is 63 distinct permission keys. The approved 20 definitions exactly match the previously measured gap. Route scope is determined by current guards and metadata. The catalog stores resource/action definitions. [P0-03B1 route census](../p003b1-permission-provisioning-20261204/route-permission-census.tsv)

The isolated candidate used the existing lockfile with an offline installation, Node 24.20.0 and TypeORM 0.3.31. PostgreSQL 16.15, Redis and the HTTP processes bound to loopback. The scratch target checks verify a dedicated cluster identifier, user and database before migration or test commands. [Environment and commands](raw/verification-commands.txt)

## B. Exact definitions and implementation

| Resource | Approved actions |
|---|---|
| `organization` | `create`, `read`, `update` |
| `branch` | `create`, `read`, `update` |
| `tenant-settings` | `create`, `read`, `update` |
| `membership-plan` | `create`, `read`, `update` |
| `membership` | `cancel`, `create`, `freeze`, `pause`, `read`, `resume`, `unfreeze`, `update` |

Names are the exact `resource:action` pairs. Descriptions match the proposed definitions in the accepted catalog assessment. Newly inserted definitions are active. The migration validates all matching rows before writing and preserves exact active unlinked matches. It rejects aliases, duplicates, inactive records, name/pair/description conflicts and links to any of these 20 keys. Existing links to those keys require review because their grant decisions remain pending. [Approved definitions](raw/approved-definitions.tsv)

`ProvisionCorePermissionCatalog1796386698128` requires an active TypeORM transaction. It takes `SHARE ROW EXCLUSIVE` locks on the public permission and role-permission tables with a five-second lock acquisition timeout. Catalog checks verify the permission foreign key and reject orphan links, conflicting table shape or active catalog hooks. It inserts only missing catalog rows with explicit IDs and timestamps. The lock prevents concurrent writes between preflight and commit. The timeout covers lock acquisition; elapsed lock hold time depends on the transaction. [PostgreSQL table locks](https://www.postgresql.org/docs/16/explicit-locking.html#LOCKING-TABLES) · [Migration source](../../../src/migrations/1796386698128-ProvisionCorePermissionCatalog.ts)

| Source file | Purpose |
|---|---|
| `src/migrations/1796386698128-ProvisionCorePermissionCatalog.ts` | One new forward-only catalog migration |
| `src/migrations/__specs__/1796386698128-ProvisionCorePermissionCatalog.spec.ts` | Exact approved definitions plus matching, refusal and write-scope checks |
| `src/migrations/__specs__/published-migrations.sha256` | Append the new hash; preserve the 57 published hashes |
| `src/migrations/__specs__/migration-loader.contract.spec.ts` | Require at least 58 published records; retain all loader and parity checks |
| `scripts/verify-production-permission-catalog.cjs` | Read-only scratch verifier for catalog and authorization invariants |

## C. Before-and-after catalog

| Migration-only inventory | Genuine previous chain | Current chain |
|---|---:|---:|
| Ledger entries | 57 | 58 |
| Active catalog records | 57 | 77 |
| Required keys present | 43 | 63 |
| Required keys missing | 20 | 0 |
| Existing additional catalog keys | 14 | 14 |
| Roles | 1 | 1 |
| Role-permission mappings | 57 | 57 |
| Users / global assignments / organization memberships | 0 / 0 / 0 | 0 / 0 / 0 |

The genuine prior baseline ran without development bootstrap. A separate compatible-record fixture pre-created two of the definitions. The migration preserved both rows, including IDs, descriptions, active status and timestamp metadata, and added the remaining 18. A repeat applied zero migrations. [Matrix summary](raw/matrix-summary.txt) · [Catalog snapshots](raw/captured-results.tar.gz)

## D–E. Assignments and effective authorization

The synthetic HTTP comparison used one genuine 57-migration database with pre-existing role links only, and reused the same four accounts, five membership rows, single global user-role assignment and issued access tokens after the upgrade. Exact catalog snapshots and authorization fingerprints confirmed that all 57 prior grants, the role, the user-role assignment and the memberships were preserved. A separate scratch upgrade preserved an unprivileged custom role with the same display name as the seeded role, a shared role across two organizations and all three membership bindings. The snapshot tool serializes timestamp fields in PostgreSQL to preserve microseconds.

All 12 before/after request outcomes matched. An organization owner and a globally assigned owner both remained denied on the platform catalog. A tenant lacking authority remained denied on the newly cataloged branch permission. The owner’s existing tenant finance read and auth-only member list still passed. A no-role member, a user with global-only authority in the target role, an owner authorized only in another tenant, a non-member, and inactive membership, role and permission cases retained their prior outcomes. Existing P0-05 refusal order was preserved. [Sanitized HTTP comparison](raw/authorization-outcomes.json)

The separate bounded deactivation probe found a new login returned 401 while the already-issued token retained its existing finance read. Explicit logout revoked the token. **F-47 is OPEN** and should be remediated before new privileged grants. [F-47 evidence](F-47-deactivated-user-access-token.md)

## F. Migration-only verification and negative controls

The verifier opens a repeatable-read, read-only transaction on the independently attested scratch PostgreSQL cluster. It reads the 63-key census, catalog metadata, grants, role definitions, assignment snapshots and ordered ledger. In-place upgrades compare all prior rows and IDs. Independent clean databases compare normalized catalog definitions, roles and grant semantics, and require zero users or assignments. The verifier rejected missing categories on the prior 57-entry ledger, duplicate and inactive required entries, changes to existing membership assignments, unexpected fresh assignments and grants attached by the isolated development-bootstrap control.

The fresh source and compiled migrations were verified before creating application users or business fixtures. A compiled application startup with synthetic production settings and runtime migration disabled returned a healthy response on the verified fresh catalog. Before and after startup snapshots matched with zero users or memberships. The separate local HTTP authorization probe only assigned the existing migrated role to synthetic actors. The deliberate bootstrap control used a different 57-migration scratch database and demonstrated why complete catalog coverage alone cannot establish catalog-only provisioning. The existing 115-check API gate separately uses development bootstrap.

## G–H. Replays, failure behavior and rollback

| Scenario | Evidence |
|---|---|
| Fresh source | 58 migrations, all 63 route keys and 77 active definitions, 57 original links |
| Genuine previous candidate with synthetic assignments | 57→58, exact prior ledger and assignment snapshots preserved, identical before/after HTTP results |
| Valid partial catalog | Two valid matches retained, 18 inserted |
| Inactive and conflicting catalog | Inactive, duplicate, case/space alias, mismatched name/pair and description cases failed before writes |
| Unexpected authorization state | Active linked approved row, missing permission foreign key and catalog hook rejected |
| Transaction atomicity | Synthetic error on the ledger append after all 20 inserts restored exact previous schema, catalog, grants, assignments and ledger |
| Lock contention | A separate scratch writer lock triggered the bounded timeout and left the same catalog, schema and ledger |
| Repeat and down | Zero pending on repeat. Forward-only refusal preserved catalog, schema and ledger |
| First published history | Genuine `3451ad8a` replayed 54→58. Compatibility repair ran before reconciliation and catalog provisioning. Branch settings, history, tenant rows, permission IDs and prior ledger identities were preserved |
| Compiled parity | Independent empty and previous-ledger starts matched source catalog, role mappings, ledger and canonical schema |

Use a separately reviewed forward correction for a catalog definition: identify the exact row and its dependency graph, preserve established grants and history, and apply only the approved change under migration serialization. The historical branch-settings permission rollback ownership defect remains OPEN. Backup and disaster recovery require separate verification. [Executed command results and elapsed times](raw/verification-commands.txt)

## I. Regression and HTTP verification

| Check | Result |
|---|---|
| Root typecheck, root lint, contracts build and production backend build | Passed |
| Migration tests and source/compiled loader contract | 18 suites, 91 passed |
| P0-05 and WP-09 real PostgreSQL regressions | 5 suites, 80 passed |
| Real PostgreSQL outbox lease regressions | 1 suite, 4 passed |
| Compiled development-bootstrap API gate | 115 passed, zero failures and skips |

The gate retains all 115 baseline check identities. Its fresh boot check compares 58 ledger rows with 58 migration files. It exercises bootstrap behavior as established in the prior campaign. [HTTP result](raw/http-api-gate.txt)

## J. Adversarial review

Catalog insertion cannot activate the checked latent relationship because existing matching linked keys are rejected, the verified foreign key and orphan check protect permission reference integrity, and the catalog and grant tables are locked against writes throughout. Assessed unexpected rule or trigger paths fail closed. Role name is absent from migration selection logic. The migration does not change role records or either assignment surface. Exact source definitions are cross-checked against the independently retained 63-key inventory. Both real replay and verifier controls exercised duplicates and inactivity. Remaining risks are operator-approved grant scope for shared roles, F-47, unverified production schema/role drift, serialized deployment and the older destructive permission revert.

The first harness attempt exposed mixed timestamp representations in exact snapshot assertions. The final database serializer uses PostgreSQL JSON for consistent microsecond precision, and verification was repeated with independent fresh and synthetic authorization databases. The candidate migration remained the same across those attempts.

## K. Findings, requirements and release gates

| Item | Disposition |
|---|---|
| P0-03B2 catalog provisioning | Bounded acceptance in the verified scratch candidate |
| F-38 overall provisioning | OPEN pending role grants, identities, onboarding and authorized production verification |
| P0-03 | Historical repair still verified. Broader discipline remains PARTIAL |
| R07 | Scoped authorizations and selected ownership regressions verified; broader tenant conformance remains PARTIAL |
| R10 | Exact membership-first refusal retained |
| R11 | Active organization, membership, role and permission controls retained. Current account activity is tracked as F-47 |
| R13 | Four system-wide catalog routes retain global scope. Platform role grants remain pending |
| R17 | Catalog presence and unchanged effective permissions verified. Production role fulfillment remains PARTIAL |
| Migration consistency fitness function | 58 identities and immutable hashes checked; broader database consistency remains PARTIAL |
| Production permission catalog fitness function | PASS for the migration-only catalog and unchanged authorization checks in scope |
| Tenant security release gate | PARTIAL; F-47, approved grants and remaining tenant issues open |
| Database integrity / deployment and rollback readiness | BLOCKED |

## L. Local checkpoint

Verified source `61761ec1192634d12b7091432d0fcd86eaafeed8`, tree `fe9b96a171b44084cc43764c91596408f12309d2`. The production backend build used byte-matched source. Build provenance was then stamped with the verified commit. The source fingerprint and hashes of the compiled data source and all 58 migration files matched before and after stamping. [Source provenance, preservation and cleanup](raw/checkpoint.txt)

## M–N. Owner decisions and next bounded package

Keep the 63 grant decisions pending. Consider a separately authorized F-47 remediation before enabling new privileged grants. The proposed P0-03B3 authorization request identifies the exact role, scope, onboarding, shared-role and rollback decisions and retains the deployment-owned migration-runner recommendation. [P0-03B3 authorization request](P0-03B3-authorization-request.md)
