# P0-03B1 production permission provisioning assessment

4 December 2026. The owner accepted the P0-03A historical compatibility repair and authorized an inventory and design assessment. **F-38 is OPEN. Pilot and production remain NO-GO.**

## A. Preflight and authority

Measured campaign baseline on `integration/continuation-20261201` was clean at `d45ad2363cff5760578a3047329e554aabe5471f`, tree `42099c4ea963885efb0b08044951ecdb017fef3b`. The verified source ancestor was `42b31743c07425189169731421837cf909aad9cc`, tree `d60e6a470c6bc4196b17aad3ecdadcced88b4353`. The campaign was 31 commits ahead and zero behind local main. The tracked migration inventory counted 57 and the HTTP gate inventory listed 115. All five protected worktree snapshots matched P0-03A and were verified again after the assessment. [Preflight command results](preflight.txt) · [Preservation](preservation-after.json)

Governing rulings are P0-05-D1/D2/A-1/C-1, the accepted WP-09 scope, and the 5 October onboarding deferral recorded in the backlog. `security-plan.md` describes Admin, Manager, Trainer, FrontDesk and Member as intended personas. The retained migration-only evidence establishes only the `owner` role. The named personas and the independent architecture audit inform the review. The audit is an untracked finding source and confers no grant authority. The older onboarding note's statement that membership role IDs are never read predates P0-05-D1/D2. The current organization guard reads that exact membership role. [P0-05 decisions](../../p0-05-authorization-decisions.md) · [Onboarding ruling](../../task-backlog.md#deployment-preconditions--onboarding-deferred-owner-2026-10-05) · [Security plan](../../security-plan.md) · [WP-09 evidence](../wp09-tenant-ownership-20261203/README.md)

This assessment used committed source, AST symbol resolution and retained synthetic evidence. It did not boot the application, connect to a database, or run tests or builds. The candidate source diff from the prior route evidence introduces the P0-03A migration and loader only within the relevant routes, identity and bootstrap scope. The initial AST probe missed three AI controllers because the symbol resolver returned relative source paths. Resolving those paths against the repository root restored exact agreement with the retained runtime inventory. [AST method](census-method.cjs.txt) · [Reconciliation](preflight.txt)

## B. Route-permission census

| Classification | Declared routes | Context |
|---|---:|---|
| Organization RBAC | 112 | Valid route `:orgId` or `X-Organization-Id`, active membership before RBAC, then scoped service and database enforcement |
| System-wide RBAC | 4 | Access JWT and a global role supplying the exact required key, with no tenant membership prerequisite |
| Authentication-only | 13 | Five JWT self-service routes and eight member routes with service-level tenant enforcement |
| Public to JWT | 6 | Four public identity flows, health, and the signed Stripe webhook |

The 135 handlers span 40 controllers registered through the AppModule graph. The census walks modules, resolves decorator symbols and literal values, follows method and class inheritance and expands composed decorators. The candidate includes no inherited HTTP handler. Observer metadata from the current AST matches all 135 retained runtime identities by controller, method, path, scope and ordered required keys. The AST adds authentication and organization-context classifications. Direct metadata search found no additional application-level dynamic route definitions. Implicit HTTP adapter HEAD/OPTIONS behavior and any deployment proxy rewrites sit outside the declared controller inventory. [Full route census](route-permission-census.tsv) · [Source route and module inventory](source-inventory.json)

The workout tab requires `workout:assignment-read`, `workout:exercise-read` and `workout:session-read` together. The PT tab requires `pt:read` and `workout:assignment-read` together. The four C-1 routes are list/read, detail/read, create and update of the global organization catalog. Catalog paths have `:id`, while tenant branches, settings and AI use `:orgId` where declared. The census provides route-local source and domain evidence and labels missing route-specific evidence. Domain guard evidence is distinct from exhaustive resource-ownership proof. In particular, some member tabs rely on organization plus member predicates without a standalone parent lookup.

## C. Exact missing permission inventory

Measured migration-only gaps cover 20 keys. `organization:{create,read,update}` are the three system-wide keys. The 17 tenant keys are `branch:{create,read,update}`, `tenant-settings:{create,read,update}`, `membership-plan:{create,read,update}` and `membership:{cancel,create,freeze,pause,read,resume,unfreeze,update}`. Each individual key has its own catalog and grant disposition. `membership:extend` and `membership:transfer` are already provisioned. `membership:update` protects general patch and the discount endpoint. [Exact keys, descriptions and routes](missing-permissions.md)

## D. Matrix A — Catalog

The 57 migration identities match the P0-03A clean ledger. The prior executed SQL trace attributes all 57 permission inserts to specific migration files. The fresh 57-migration snapshot contains 57 active permission rows, one active role named `owner`, and 57 role-permission mappings. No duplicate keys, names, grant pairs, inactive permission rows or orphan links occur in that snapshot. All 43 present route keys map to `owner`; 14 additional migrated keys are outside the registered route set. The previous full ledger and repaired original history corroborate the definitions. Exact permission, role and grant rows match before and after the original historical repair. [Complete 63-key catalog](permission-catalog.tsv) · [14 catalog-only keys](catalog-only-existing.tsv) · [All 57 migrations and catalog checks](migration-and-catalog-audit.txt)

Bootstrap declares 36 keys. Sixteen overlap the migrated catalog and 20 are the missing required keys. Several overlapping descriptions differ; the catalog records both descriptions and preserves migrated values in the recommended design. The reviewed snapshot confirms the actual row names and describes the historical result, rather than inferring production health. Live permission rows, custom role inventories, manual grants, inactive or duplicate records, and role provenance remain UNVERIFIED.

## E. Matrix B — Role grants and tenant scope

The observed `owner` row lacks an intrinsic organization ID or role scope marker. A membership role uses `IDENTITY_USER_ORGANIZATIONS.role_id`; a global role uses `IDENTITY_USER_ROLES.role_id`. Both point to the same role catalog and share its permission links. An organization-scoped role check consumes only the requested tenant's active membership role. A system-wide check consumes only active global role assignments. An unreviewed grant to the shared role row could affect multiple tenants and users connected through either assignment surface.

Each of the 60 organization keys has an individual **UNRESOLVED** owner grant disposition, with preservation recommended for the 43 existing links. The other 17 should stay ungranted pending per-key and exact-role approval. The three system-wide keys are **DENY** for authority derived solely from tenant ownership. C-1 supports **ALLOW** for a separately authorized platform principal class, while the role ID and grant for each of those keys are **UNRESOLVED**. The platform route permission as a global grant is **NOT APPLICABLE** for the 60 tenant-only keys. These classifications reflect approved scope, not a claim that a distinct platform role exists. [Complete role-grant matrix](role-grant-matrix.tsv) · [63 individual grant decisions](grant-decisions.tsv)

Custom role IDs and the five design personas require separate owner authority before any assignments change. The existing supported migration role is `owner`. An existing link demonstrates database behavior without establishing an approved production role definition.

## F. Security and least privilege

- **Tenant membership before RBAC.** Preserve the exact non-member 403, missing-context behavior, header/route mismatch, UUID handling and the D2 organization, membership, role and permission activity predicates. A role in another organization or a global user role cannot supply a missing tenant grant. Preserve the AUTH-only exceptions and their service-side obligations.
- **Global administration.** C-1 protects the catalog separately. The frontend organization screen and dashboard currently call the global list. An ordinary tenant user can legitimately receive 403 there. A tenant organization-discovery or selection flow requires distinct approval. Giving ordinary tenant owners global read for frontend compatibility would expose the global catalog. `organization:update` can also change `is_active`; OD-02 governs the unresolved lifecycle policy.
- **Shared role expansion.** A link on a role with active global assignments and several tenant memberships has wide reach. Before any approved grant inspect all membership and global assignments, by IDs and across active and inactive rows. Existing global role assignments merit separate review. Avoid changing grants on deploy-specific roles matched by name or sharing a role between operator and ordinary tenant populations.
- **Inactive users.** Login and token-refresh paths filter active users. The request JWT guard verifies token purpose, signature and blacklist without rereading the user's current database activity. A previously issued token with remaining role/membership links is a planning risk. Verify the deactivation and revocation lifecycle, including an existing access token, before exposing newly granted privileged operations. Handle a failed control separately.
- **Resource ownership and confused deputy.** Permission is subordinate to authorized organization and resource predicates. Preserve WP-09 parent/child, actor, document tuple, storage and outbox contracts. Keep branch ownership separate from the OD-03 branch-assignment policy. Review body/URL/organization mismatch, transfer target, nested finance and inventory records and cross-tenant resource substitution. Preserve the distinction between scope and actual owner-role identity.
- **Authentication-only paths and provider traffic.** Preserve 13 A-1 routes, their subject and membership checks, and independent Stripe signature verification. Role provisioning cannot compensate for gaps in resource checks or permit public identities to use RBAC routes.

## G. Proposed production migration

Propose a first **catalog-only** migration using one unique chronological identity after the current 57. Confirm its timestamp against the committed inventory at implementation. Version an explicit manifest of the approved keys, exact names, descriptions, resource/action pairs and active expectation. The 20 requested entries are candidates. Their role links belong to a distinct approval and write set.

Use the existing TypeORM entrypoint and a transaction covering discovery, inserts, verification and normal migration-ledger append. Capture database identity, validate schema and existing records, and acquire a bounded lock on the affected permission tables to keep validation and insert decisions atomic against other writers. The current evidence does not establish a unique constraint on permission resource/action or role/grant pairs. An advisory lock shared by migration runners alone cannot exclude other permission writers. Serialize provisioning with the maintenance job and preflight protected table writes. Review lock mode, availability and operational limits with the owner.

For each approved key, require zero or one exact catalog row, verify resource/action, name, description and activity and check conflicting names, duplicate case/canonical forms and invalid references. Reuse one matching active row with its same ID; insert only a missing approved row. Fail closed on a duplicate, incompatible definition, inactivation or unexpected linked state. Preserve all other rows and custom roles. On an approved subset, report omitted keys, affected routes and the remaining release blocker.

A later, separately approved grant migration or controlled deployment-specific initialization can insert only explicitly approved role-permission pairs, if necessary. Validate the unique, active target role UUID against approved per-deployment evidence, its organization memberships and global assignments, existing privilege profile and duplicates, under the same transaction with appropriate assignment-table protection. The clean database role UUID varies by replay and the schema lacks a role semantic identity, so a portable hardcoded UUID or a query by name would be unsafe. When no reliable role can be resolved, stop the grant phase. Preserve existing custom role links and intentionally inactive state. Use platform role IDs only for the approved C-1 global grant set. A role linked to several organizations receives the key for every matching membership; changing only one tenant requires a distinct approved role binding mechanism. The planning package creates no default privileged user, individual user link, organization assignment or global fallback.

## H. Rollback ownership and recovery

P0-03 observed the historical branch-settings permission down delete a permission and grant that predated the migration. Keep that finding open. A tracked ownership registry could prove which rows were inserted but adds a durable ledger and still needs dependency, later adoption and ID checks before deletion. A no-op down preserves records but can remove the TypeORM ledger row while privileges persist. A forward-only down refusal keeps both records and ledger visible. Recommend forward-only refusal for the catalog and any separately approved grant migration. Handle an incorrect grant through an authorized forward correction scoped to exact IDs with dependency and provenance proof. Require transactional rollback on a failed up. Verify backup, restore and recovery separately. [Historical rollback evidence](../p003-migration-replay-20261204/README.md#h-revert-reapply-and-permission-rollback)

## I. Development bootstrap separation

| Existing operation | Classification | Proposed production counterpart |
|---|---|---|
| Load local env with local fallback connection defaults | Development-only; unsafe for production | Explicit deployment database identity and controlled credential source |
| Reuse/insert 36 permission definitions by resource/action | Required production catalog subset; unsafe script for production | Approved catalog manifest, validation and transactional insertion |
| Find/create `owner` by name | Development fixture; production role identity unresolved | Identify an existing approved exact role per environment; defer any new role lifecycle |
| Attach every bootstrap permission to that role | Development fixture; unsafe for production | Approve exact role-permission pairs individually; keep system and organization authority apart |
| Create/reuse a synthetic organization by name | Development fixture | Audited tenant onboarding outside the catalog migration |
| Look up a pre-existing fixed synthetic account | Development fixture; unsafe as privileged account selection | Separately approved first-operator onboarding with verified identity |
| Attach fixed user to the global owner role | Development fixture; unsafe for production | Separate platform onboarding path with explicit authorization and audit |
| Assign or force-reactivate the synthetic membership as owner | Development fixture; unsafe for production | Approved life-cycle onboarding that respects existing inactivity and scope |
| Gate creates second user's membership and global link, and toggles links for negative tests | Test-only fixture | Keep the existing dev gate; use isolated split-role fixtures for production-provisioning verification |

The script makes several independent writes and uses a fixed development identity; a missing user can surface after earlier catalog or role writes. No runtime production guard was found in the script. The owner deferred production onboarding. The recommended production workflow separates deployment-owned catalog provisioning, approved grant initialization, and separately authorized operator/tenant onboarding. Organization creation alone does not create membership. Synthetic users, business data and credentials stay in disposable verification systems.

## J. P0-03B2 verification plan

1. **Fresh migration-only.** Start from a verified scratch PostgreSQL identity. Replay the complete chain with no development bootstrap. Compare actual keys, metadata, IDs and exact approved grants with the manifest. Check duplicates, links, roles, users and default privilege assignments. For catalog-only acceptance require an exact approved row delta and zero new grants or users. Start the candidate with runtime migrations disabled and verify health.
2. **Genuine historical upgrade.** Replay the P0-03A source to create a real 57-entry ledger. Add pre-existing matching permission, custom roles, tenant memberships and expected legitimate links with known IDs in scratch. Snapshot before and after and assert exact grants and preserved IDs. Run the chain a second time and require zero pending migrations. Exercise missing/inactive role cases in a separate fixture.
3. **Fail closed.** Introduce duplicate resource/action, same-name different key, conflicting description, inactive permission, duplicate link, wrong role ID, mixed-scope role or unexpected tenant assignments in separate databases. Assert controlled rejection and unchanged schema, permission/role rows, links and ledger. Trigger a later controlled failure to prove transaction rollback after writes. If forward-only is approved, verify reverting refuses before removing any rows.
4. **Authorization matrix.** For each approved key verify an entitled actor, an authenticated user with no role, permission held only in another organization, and inactive membership, role or permission. Exercise active/inactive org, a deactivated user with a previously issued token, foreign IDs and resource substitution, body/route/header conflict and the exact D1 refusal. Exercise approved platform positive controls and organization-only negative controls. Preserve WP-09 denied side-effect assertions and all 13 A-1 exceptions. Include multi-key conjunction, discount coupling and distinct platform versus tenant workflows.
5. **HTTP verification.** Run the existing development-bootstrap gate with all 115 checks plus the focused PostgreSQL and service regressions. Run a separate migration-only provisioning gate that validates and snapshots the catalog and role matrix before fixture setup. Its synthetic users may receive fixture-scoped assignments only to approved, already provisioned roles and through the correct global or membership assignment surface. Fixtures cannot add a missing permission or role-permission mapping. Use separate isolated databases for intentional negative data changes. Before running the positive HTTP requests, assert that fixture setup preserved the provisioned catalog and mappings. Verify every approved grant's route coverage and explicitly record skipped or blocked cases. Use loopback-only PostgreSQL, Redis and application processes and verify listener and cluster identities.
6. **Operational acceptance.** Capture versions, migration hashes, exact commands/exit codes and source/tree identity. Verify single-runner exclusion, bounded waits and recoverable interruption before rollout. A catalog-only result cannot establish that positive production operations are available without approved role links and onboarding evidence.

## K. Migration-runner serialization recommendation

| Control | What it provides | Limits and recovery |
|---|---|---|
| Deployment-owned job with database-target lease | A single privileged migration entrypoint per environment/database across application replicas | Lease must cover independent pipelines and manual actions. Do not cancel and immediately launch another runner until the previous database session and ledger are reconciled |
| PostgreSQL advisory lock | Second exclusion layer keyed to the same database purpose, across cooperating jobs | A dedicated connection must own and hold the session lock from before reading pending migrations through commit and verification. Release in a finally path; session loss releases it. Transaction-level locks release at transaction end, so they do not cover phases outside that transaction. Uncoordinated writers can ignore advisory locks |
| Existing CI concurrency | Groups runs by workflow/ref in the current repository; integration runs use scratch databases | It does not serialize deployments from differing refs or control application boot and manual CLI |
| Runtime auto-migration restriction | Multiple API/worker replicas can start with `DB_MIGRATIONS_RUN=false`; use a separate migration principal | Runtime principals should lack schema-change privileges. Gate startup on the expected ledger/version before enabling traffic |

Recommend the deployment-owned, per-database lease and a session-level advisory lock as defense in depth. Pin the lock connection directly or to a compatible session pool, record the target ID, migration revision, lock holder, timeout and expected ledger, and stop rollout on lock failure. A lost lease should stop the migration job and trigger ledger and catalog checks before retry. Preserve existing transaction semantics and serialize any manual recovery with the same contract. P0-03 proved a two-runner collision on a pending migration; P0-03A proved table-level atomicity in scratch. Neither establishes production failover, zero downtime or recovery readiness. [P0-03 operational evidence](../p003-migration-replay-20261204/README.md#k-migration-operational-safety) · [PostgreSQL advisory locks](https://www.postgresql.org/docs/16/explicit-locking.html#ADVISORY-LOCKS) · [TypeORM migration options](https://typeorm.io/docs/migrations/extra/)

## L. Owner-decision register

[20 key-specific catalog decisions](catalog-decisions.tsv) and [63 independent scope/grant decisions](grant-decisions.tsv) define the exact role/key effect, alternatives, consequences and blocking disposition for each applicable key. Each can be ruled separately. The [operational and governance register](owner-decisions.md) lists scope prerequisites for role identity, onboarding, production rollout and deferred security policy.

## M. Finding and release-gate impact

| Item | Disposition |
|---|---|
| P0-03B1 | Assessment complete; owner decisions pending |
| F-38 production provisioning | OPEN; 20 required keys absent from measured migration-only state |
| P0-03A historical blocker | Remediated in the verified P0-03A candidate |
| P0-03, R05, migration consistency | PARTIAL overall; provisioning design adds assessment evidence |
| R07/R09/R17 and Tenant Security | Existing verification applies to exercised paths; production-wide provisioning and role authorization remain PARTIAL |
| Database integrity and deployment/rollback readiness | BLOCKED |
| Pilot and production | NO-GO |

## N. Recommended next execution authorization

After approval of the individual CAT decisions, authorize a **catalog-only P0-03B2 slice** with the migration-only startup, historical replay and fail-closed verification. Keep F-38 open until production grants and positive workflows are authorized and verified. Authorize the grant slice only after ruling on the relevant OG/SG entries, the exact deployment role identities and their permissible assignment scope. Approve migration-runner controls separately. Defer production onboarding implementation under the existing owner ruling until separately authorized.
