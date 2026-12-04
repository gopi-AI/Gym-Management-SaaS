# SEC-03 F-47 authentication lifecycle enforcement

4 December 2026. **SEC-03 is PARTIAL.** Current account-status enforcement and the delayed refresh correction are verified within the scratch candidate. Original unrevoked credentials can become valid again after reactivation. **F-47 and F-38 remain OPEN. Pilot and production remain NO-GO.**

## A. Preflight and preservation

The campaign began clean on `integration/continuation-20261201` at `c3d246034a40fc4b9313560080b39410c1af7a1f`, tree `bbd1d89655cd4914383f04c17b68ce22025439fd`. Its verified source ancestor was `61761ec1192634d12b7091432d0fcd86eaafeed8`, tree `fe9b96a171b44084cc43764c91596408f12309d2`. Local main was an ancestor and the branch was 34 ahead. The baseline contained 58 published migrations and 115 HTTP checks. The five protected worktree snapshots matched P0-03B2. [Preflight and preservation](raw/preflight.txt)

The package used dedicated scratch PostgreSQL 16.15 and Redis 7.4.11, with loopback-only endpoint bindings, independently matched cluster identity, per-run databases and designated Redis indexes. The dev wrapper prints its customary container label. The bound endpoint, PostgreSQL system identifier and scratch role independently identify the disposable instance. The role and permission assignments used in HTTP checks were synthetic and confined to disposable databases. The production catalog invariant remained 58 migrations, 77 permission records, all 63 required keys and 57 existing links, prior to any dev bootstrap. [Listener evidence](raw/gate-listeners.txt)

## B. Confirmed vulnerability and root cause

The retained P0-03B2 probe originally observed that a committed deactivation stopped fresh login but allowed an existing access token to read invoices. The SEC-03 baseline reproduced this using the genuine compiled source. The synthetic account initially passed the invoice, system-wide organization and MFA status routes. After deactivation, each still returned 200 for the issued token, while fresh login and refresh returned 401. Member and branch creation both returned 201 and changed the business and outbox snapshot. The baseline confirms representative tenant RBAC, system-wide RBAC, authentication-only and write exposure. The shared guard indicates broader exposure across protected paths, subject to service-local controls. [Baseline HTTP result](raw/baseline-f47-http.txt)

The JWT guard already verified signature, expiry, purpose and Redis blacklisting. It trusted a signed subject as current identity without reading the account row. The tenant and system permission paths authorized memberships or role links that remained valid after user deactivation. An authentication-only route had no permission check at all. The refresh and fresh-login paths already checked account activity. Direct user status change did not perform token-wide revocation, and the behavior did not require a cache or guard-ordering failure. [Earlier F-47 record](../p003b2-permission-catalog-20261204/F-47-deactivated-user-access-token.md)

## C–D. Implementation and credential enforcement

- `IdentityService.findActiveAuthenticationIdentity` validates the UUID and queries the current active user row, projecting only ID and email. A missing or inactive row returns no principal. Database errors produce the existing generic retriable authentication error.
- The global JWT guard runs that lookup after cryptographic, token-purpose and blacklist checks, then sets the request principal from the current row. Public metadata still bypasses the access guard. The five authentication-only controller handlers now rely on its existing global registration so those requests avoid a duplicate guard pass.
- Login rechecks the account before issuing either a token pair or MFA challenge. MFA completion uses the same active-identity lookup. Refresh checks activity before consuming the presented credential and again after the awaited Redis rotation write, immediately before signing. Accounts that fail the first check keep their unconsumed refresh token. If the final read rejects after the write, issuance fails and the old refresh remains consumed.
- Structured HTTP logs redact the Authorization header. Authentication cache failure logs omit driver-provided detail. The runtime probe found zero matches for the 15 actual synthetic JWTs it exercised. Refresh, logout, and invalid, expired and revoked credentials retained their tested behavior.

The source/test checkpoint includes the guard, identity and auth services, removal of redundant controller guard annotations, logger configuration, existing focused specs and the HTTP gate additions. Token claims, TTLs, database schema, 58 migration hashes, storage architecture and role matrices retain their previous contracts. [Exact changed files](raw/source-changes.txt)

## E. Reactivation and session resurrection

The same previously issued and unconsumed access and refresh tokens returned **401/401** while the account was inactive and **200/200** after reactivation. The separately delayed refresh consumed by rotation remained denied after reactivation. This distinguishes account status enforcement from explicit token revocation.

The account row has an active flag and an update timestamp shared with unrelated identity changes. The Redis blacklist is per credential, with no durable account invalidation marker or issued-token inventory. The declared auth-token entity is unused by current issuance and revocation. Neither a generic update timestamp nor a best-effort cache key establishes a durable lifecycle boundary for all deactivation writers. A persistent per-user session generation or revocation watermark, atomic lifecycle updates, old-token handling and compatibility policy require separate owner approval. F-47 stays open for this facet. [Lifecycle observations](raw/behavior-outcomes.json)

## F. Route coverage and authorization invariants

The candidate's method/path, public flag, system-wide flag and required permission lists match the retained 135-route census. One global JWT authentication boundary covers 112 organization-RBAC, four system-wide and 13 authentication-only routes. Six routes are public to the JWT access guard. They are login, registration, refresh, MFA challenge verification, health and the independently signature-authenticated Stripe webhook. No alternate Passport JWT strategy was found. Route-local throttling and existing tenant ownership rules are preserved. [Route reconciliation](raw/route-contract-check.txt)

Tenant membership refusal still precedes RBAC. Inactive organizations, memberships, roles and permission rows remain subject to P0-05. WP-09 resource checks and the auth-only exceptions reproduced. Global user deactivation is distinct from OD-02 organization and OD-03 branch policy.

## G–H. Concurrency, availability and side effects

The new guarantee starts at the request's current-identity read on committed PostgreSQL state. The real HTTP probe held an already authenticated member write at its business-table lock, committed user deactivation from a second connection, and released the write. It returned 201 and created one member and one outbox entry. A subsequent identical operation using the same token returned 401 with zero further member or outbox changes. The four affected baseline route classes and the two denied write handlers were also covered by the updated gate.

A test-only Redis barrier deferred refresh rotation after the initial identity check. Deactivation committed before the final check. Refresh returned 401 with zero new credentials, and the consumed credential remained rejected after reactivation. If deactivation commits after the final identity snapshot, an issuance already past that snapshot can complete. The access guard still enforces activity when those credentials are presented for a new request. The current design does not cancel work already authorized or make a distributed transaction across Redis and PostgreSQL.

A separate scratch connection temporarily refused new database connections and ended existing application connections. With Redis available, access and refresh returned generic 503 with `Retry-After: 5`. The tested classic Redis-outage semantics remain covered by DEF-15. A deleted identity produced 401 on both access and refresh. No credential was returned on a denied or unavailable identity read. [HTTP and concurrency observations](raw/behavior-outcomes.json)

## I. Negative control evidence

The genuine baseline failed the new access and write checks while passing the active controls. In the disposable source copy, removing the active-identity denial failed its valid-token inactive-account assertion. Removing the final refresh identity read failed the delayed deactivation assertion by issuing credentials. Both mutant source trees typechecked. The corrected source and its active positive controls passed. Active-status enforcement relies on the read rather than a test-only symbol or build prerequisite. [Control commands](raw/verification-commands.txt)

## J. Regression, PostgreSQL, browser and HTTP

| Check | Result |
|---|---|
| Root typecheck and lint, contracts build and production backend build | Passed |
| Focused application, identity, auth, JWT, tenant and cache contracts | 9 suites, 109 passed |
| Migration-loader source/compiled parity | 11 passed, 58 published hashes verified |
| P0-05, WP-09, MFA and DEF-15 integration | 7 suites, 96 passed |
| Outbox lease integration | 4 passed |
| P0-03B2 migration-only catalog | 77 active entries, 63 required keys, 57 pre-existing links, zero fresh users |
| Web typecheck and full existing Jest suite | Typecheck passed, 8 suites and 82 tests passed |
| WP-03A intercepted Chromium against production web output | 11 journeys passed |
| HTTP API gate | 118 passed, zero failures or skips |

All 115 baseline checks remain. The three additions are `auth-f47-01` active tenant/system/auth-only controls and committed deactivation, `auth-f47-02` post-deactivation credential denial, and `auth-f47-03` denied writes with unchanged member, branch and outbox counts. The development-bootstrap gate and the independent catalog verifier are separate evidence streams. Browser journeys intercept synthetic API responses and exercise frontend logout, session transitions and same-session rotation without claiming full-stack browser coverage. [HTTP result](raw/http-api-gate.txt)

An initial baseline subset omitted its existing registration prerequisites. The complete seed subset and valid branch fixture restored deterministic behavioral comparison. The initial compiled parity run inherited incremental compiler state from the moved baseline output, so the final build was regenerated from a clean compiler state. The development-mode browser run produced duplicate requests in some fixtures. The production web build passed with the existing tests. [Production browser output](raw/wp03a-browser-production.txt) · [Sanitized captured results](raw/captured-results.tar.gz) · [Archive index](raw/archive-index.txt)

## K. Performance and availability

A normal authenticated request adds one PostgreSQL read by the existing `IDENTITY_USERS` primary key with an `is_active=true` predicate. It returns two columns and no password or role details. Equivalent local EXPLAIN output shows an indexed lookup with two shared buffer hits and 0.101 ms execution for the single synthetic sample. The five auth-only routes avoid a second invocation of the global guard. Existing service-specific reads remain. Login adds one final active-identity read, refresh adds one final read after rotation, and MFA completion reuses its existing status read with the narrower projection.

This puts a database round trip on every protected request, including permission-free paths, and may increase pool occupancy and tail latency. The isolated test demonstrates fail-closed behavior on connection refusal. A production pool under exhaustion and prolonged stalls requires measured acquisition/query budgets, saturation behavior and high-percentile latency under representative concurrency. No production-scale load or latency conclusion is established. [Local primary-key query plan](raw/identity-query-plan.txt)

## L–M. Adversarial review and gate dispositions

| Item | Disposition |
|---|---|
| SEC-03 | PARTIAL overall. Bounded active-status and refresh-issuance enforcement verified |
| F-47 while account remains inactive | Remediated in the verified candidate on tested access and refresh paths |
| F-47 after reactivation | OPEN for original unrevoked credentials and durable invalidation policy |
| F-47 concurrency | Application boundary and in-flight residual measured |
| R07 and R17 | Existing scoped controls preserved and measured; broader conformance and authentication lifecycle remain partial |
| Authentication lifecycle fitness function | PARTIAL. Negative controls are effective for activity checks; reactivation criterion is open |
| Tenant security and API/frontend integration | PARTIAL. Intercepted journeys and API verification add scoped evidence |
| F-38 and P0-03B3 readiness | F-38 OPEN. Privileged grant activation awaits F-47 reactivation policy and exact role approvals |
| Pilot and production | NO-GO |

Review covered guard bypasses, stale account state, delayed refresh, request-state lifetime, fail-closed errors, log redaction, inactive-account outcomes and side effects. Reverting the guard correction would restore post-deactivation access on the baseline routes. Identity status stays uncached. F-13, unrelated token storage and overall session hardening retain their own scope.

## N. Local checkpoint

The bounded source and test checkpoint is `143e170909ebc2ead1ab9531793c38fb59429214`, tree `a2afec4c20b77b8fdfa0d8433af56d6b87ed7ead`. All changed source and test files matched the isolated candidate byte for byte before this checkpoint. Restamping the build metadata preserved the tested program hashes and source fingerprint. The documentation and evidence are kept in the separate commit immediately after this source checkpoint. [Verified candidate, source identities and cleanup](raw/checkpoint.txt)

## O–P. Owner decisions and next bounded package

Authorize a durable account-scoped invalidation design and its rollout policy before new privileged activation. Decide which deactivation writers must atomically advance the marker, how to handle tokens issued before rollout and how to recover accounts after reactivation. The P0-03B3 matrix remains available for individual role and scope rulings. While those decisions remain outstanding, WP-02A can be separately authorized if it stays independent of production grants and uses isolated fixtures for existing loyalty authority. [P0-03B3 role-grant matrix](../p003b1-permission-provisioning-20261204/role-grant-matrix.tsv) · [63 individual decisions](../p003b1-permission-provisioning-20261204/grant-decisions.tsv) · [P0-03B3 authorization proposal](../p003b2-permission-catalog-20261204/P0-03B3-authorization-request.md)
