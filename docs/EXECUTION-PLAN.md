# Authorized continuation campaign

Started 1 December 2026, resumed 2 December 2026. Authority is the attached continuation request. Delivery baseline is main 9c11f0d3cd4d8aca95f29964d90e413711512e31. Integration branch is integration/continuation-20261201.

## WP-05 / F-17–F-18 bounded outbox organization attribution and partial claim index disposition on 26 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring reviewer PASS (session `924815f4-4b4f-48ef-a7c6-98504efd9017`; eligibility confirmed; 8/8 criteria PASS; no material findings; non-blocking limitations accepted), bounded local synthetic scope only, was recorded on 26 December 2026. The accepted candidate `f19b4669c4c11da9174c0ca026c1ac99fc002076` (tree `035511c920e7f08837f3af9ef5a09f6d6732968e`, sole parent `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2`) was locally fast-forward integrated into `integration/continuation-20261201` from `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2` (tree `102d6700ff66a1f4552202118ab556cd906da7c6`), linear ancestry `81c79ffb → f19b4669`. The 102-entry candidate seal is `517b8159e93d57c16824baec0e080ba244e0f23b7313f50661a772916fabd045` and remains unchanged. The package adds nullable `shared.outbox."organization_id" uuid` without default, foreign key or backfill, populated only by `OutboxService.saveEventEnvelope` from the authorized envelope identity, and partial btree index `IDX_shared_outbox_claim` on `("createdAt","id") WHERE "processed" = false AND "deadLettered" = false`; migration `AddOutboxOrganizationAndClaimIndex1798000000011` (SHA-256 `324e5377eafc8825683c6df650fb754a4facd8e9cc703f7f824921057e95bcca`) takes the local baseline to 74 files while preserving 73/73 prior migration hashes (`7a1d9b6325c104b5ab999db67d6053372da26d4419e16f08a41623fb98d5567d`), working 74/74 (`3d27113f3f9cba7f384e6edfad34163e685f6679a676693a182cede30d3511f9`), 12/12 contract digests (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`) and the published manifest (`304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, 61 entries). Verification was reused, not repeated: typecheck/lint exit 0; fresh 74 and repeat `[]`; exact 73→74 upgrade/revert/reapply/repeat; legacy rows unchanged and NULL; EXPLAIN using `IDX_shared_outbox_claim`; affected hermetic 34 passed/2 skipped suites (204 passed/9 skipped, 0 failed); affected gated 32/32; API gate 151/151; F-12b preservation 12/12; mutants M1/M2 assertion-killed; cleanup verified. Reviewer provenance: fresh non-authoring read-only context that reviewed source and sealed logs/manifests but did not execute tests; no standalone reviewer-authored record exists. The seven approved rulings are preserved: retain camel-case columns, `text` payloads and `timestamp` semantics (deferred facets OPEN/DEFERRED); nullable `organization_id` from authorized envelope identity only, legacy/`saveEvent` NULL, not a tenant-authorization boundary; defer inbox uniqueness/consumer wiring (R24); one validated partial claim index non-concurrent inside the F-39 transaction; expand-only rollout and down only drops new objects under data-loss, worker-quiescence and owner-approval gates. [Integration record](evidence/wp05-f17-f18-outbox-20261226/integration.md) · [Integrity receipt](evidence/wp05-f17-f18-outbox-20261226/integrity.txt)

Accepted limitations remain owner/operational gates: production DDL lock timing and index-build strategy, mixed-writer NULL behavior and legacy attribution limits, nullable `organization_id` not a tenant-authorization boundary, rollback/data-loss sequencing (down drops the new index/column), production migration execution/data remediation/deployment and production evidence. **Updated bounded dispositions:** **F-17 bounded outbox organization-attribution facet CLOSED — BOUNDED LOCAL SCOPE**; **F-18 bounded partial claim-index facet CLOSED — BOUNDED LOCAL SCOPE**; overall **F-17/F-18 remain OPEN/PARTIAL**; column naming, payload `text`, `timestamp` and inbox uniqueness/multi-consumer facets remain OPEN/DEFERRED; **R24 and R39 remain unresolved**. **R04, R09 and R35 remain PARTIAL; F-46 OPEN; dependency-security release FAIL; F-25 publication HOLD; recovery PENDING; database-integrity release BLOCKED; pilot and production NO-GO.** No remote push, main merge, deployment, production access, migration execution, database change or test rerun occurred.

The next smallest eligible software-development package in the current execution register is **WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment** for `shared.outbox`/`shared.inbox` (legacy column naming, `text` payload representation and `timestamp` semantics), with the inbox uniqueness/multi-consumer model (R24) as a dependent follow-on. Dependencies: F-39 migration-runner guard, the 74-file migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers, and the bounded local attribution/claim-index facets closed here; shared inbox remains scaffolded/unwired (R24). Required owner decisions: schema/column-naming and compatibility strategy (rename/replace versus compatibility views/dual-write); `text` versus `jsonb` payload representation and envelope compatibility; legacy `timestamp` to `timestamptz` conversion semantics; inbox uniqueness key and multi-consumer model/wiring; rollout/backfill/legacy-row preflight/data remediation; and DDL lock timing, index-build strategy and rollback/data-restoration sequencing. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated. **Authorization request:** authorize a bounded clean-worktree local implementation of that remaining WP-05 package from this campaign HEAD with owner rulings on those decisions; preserve the 74-file migration baseline (73 preserved prior files), 12 contract digests, F-39/F-12b/F-17/F-18 bounded behavior, dependencies, candidate seal and protected worktrees; scratch-only verification; no production access, data remediation, production migration execution, push, main merge, deployment or rollback execution.

## WP-05 / F-12b identity-email uniqueness disposition on 26 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring reviewer PASS for the F-12b correction, bounded local synthetic scope only, including the documented rollback, migration concurrency, ICU compatibility and enumeration limitations, was recorded on 26 December 2026. The accepted candidate `1b65abb7f45ee33968b063310ac4e7296f56b4df` (tree `a0b463c5c8b806b371d5455c076faadcc7454e2b`, sole parent `3a8c77f1b46cea105aa721a4e022eab5b5cce6d7`) was locally fast-forward integrated into `integration/continuation-20261201` from `fc9fc1822d2fca2a2ca0d66c1e23680f7ff964e7` (tree `d7b5a02970a60cbf1722e79f9b1c44f4e39f4de5`), with linear ancestry `fc9fc182 → 3a8c77f1 → 1b65abb7`. The 106-entry correction seal is `507ddee9184fb05a3befae06bb9024b26d92f261dbdf16d1865d4bb217ff1954` and the original candidate seal `adcbe168937ff3288acba79dc478c13cb5afed3512536102cdd7b6dfd874cdb2` remains unchanged. The package makes PostgreSQL the sole identity-email normalizer (`public.identity_email_normalize`, 25 ECMAScript whitespace code points and deterministic `und-x-icu` lowercasing) shared by the expression index, write trigger and both sides of lookups, with DTO pre-validation trim only, global inactive-inclusive uniqueness and generic duplicate conflicts; migration `AddIdentityEmailUniqueness1798000000010` (SHA-256 `c3b4cfe7a8413c9b291b144c563c5fec11489f2c7fd94a9233acac0c688b11d9`) takes the local baseline to 73 files while preserving 72/72 prior migration hashes (`f1da1e1501e001b012e5558924b4f92d539ac79059c1985e18abd665bb4b2444`) and 12/12 contract digests (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`). Verification was reused, not repeated: typecheck/lint exit 0; affected hermetic 36 passed/6 skipped suites (349 passed/73 skipped, 0 failed); affected gated 15 passed/1 skipped suites (262 passed/10 skipped, 0 failed); real-PostgreSQL 12/12; API gate 151/151; mutation M1/M2 killed by assertions; fresh/upgrade/revert/reapply and legacy rejection fixtures passed. The reviewer was a fresh non-authoring read-only context that reviewed source and sealed logs/manifests but did not independently execute tests; no standalone reviewer-authored record exists. [Integration record](evidence/wp05-f12b-identity-email-20261226/integration.md) · [Integrity receipt](evidence/wp05-f12b-identity-email-20261226/integrity.txt)

Accepted limitations remain owner/operational gates: rollback drops schema objects only and does not restore trigger-canonicalized rows; non-concurrent validated index publication and the un-locked legacy guard require writer coordination, DDL lock timing, legacy-data inventory, ICU collation/version parity, staged validation and rollback/data-restoration sequencing; registration 201 versus generic 409 is an acknowledged bounded enumeration signal with throttling, uniform active/inactive conflicts and uniform login 401 preserved. This closure covers identity-email normalization and uniqueness only; R04 and R09 remain PARTIAL, broader F-12/F-19 and F-17/F-20 remain open, and release restrictions carry forward (F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING, pilot/production NO-GO).

The next eligible software-development package in the current execution register is **WP-05 / F-17 — outbox/inbox event schema, uniqueness and claim-index gaps** for `shared.outbox`/`shared.inbox`. Residual scope: camel-case columns, `text` payloads, timestamps without time zone, inbox uniqueness on `correlationId` alone, missing outbox `organization_id`, and only a PK index on outbox (related F-18/R39 claim-index gap). Dependencies: F-39 migration-runner guard, the 73-file migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers; shared inbox remains unwired (R24). Required owner decisions: schema/column-naming and compatibility strategy, `text` versus `jsonb` payload representation, legacy timestamp-to-`timestamptz` semantics, adding/backfilling `outbox.organization_id`, inbox uniqueness/multi-consumer model, claim-index shape/build mode/DDL lock timing, and rollout/rollback/writer-reader compatibility, legacy-row preflight and data remediation. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated. **Authorization request:** authorize a bounded clean-worktree local implementation of WP-05 / F-17 from this campaign HEAD with owner rulings on those decisions; preserve the 73-file migration baseline (72 preserved prior files), 12 contract digests, F-39/F-12b behavior, dependencies and protected worktrees; scratch-only verification; no production access, data remediation, production migration execution, push, main merge, deployment or rollback execution.

## WP-05 / F-19 branch-settings tenant foreign-key integrity disposition on 25 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring review's overall PASS for candidate `370a916c2bfc8e56c16f1b1297a5d49f6a956684` (tree `fd8846b9fa9688d660657ee464ea9c63bc0c152e`, sole parent `35aeca3871e96417405f374e2f1a1aa7d3cd5cfe`) was recorded on 25 December 2026, and the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `35aeca3871e96417405f374e2f1a1aa7d3cd5cfe` to `370a916c2bfc8e56c16f1b1297a5d49f6a956684`. The 63-entry evidence seal is `d296684ea930a5d0d11ab49de2de7542644f0f53a21fb8891e3e600d0c422607` and is unchanged; the exact candidate diff SHA-256 is `17cdd7f178ad3b61fbd23d7ac9df8977e61c8d29ff348ec350b112c4611d334f`. The package adds supporting unique key `UQ_tenancy_branches_id_organization_id` on `TENANCY_BRANCHES (id, organization_id)` and validated composite FKs `FK_tenancy_branch_settings_branch_org` and `FK_tenancy_branch_settings_history_branch_org` from `TENANCY_BRANCH_SETTINGS` and `TENANCY_BRANCH_SETTINGS_HISTORY` `(branch_id, organization_id)` with NO ACTION on delete/update and NOT DEFERRABLE, migration `AddBranchSettingsTenantForeignKeys1798000000009` (SHA-256 `971f96eb6ce856fb53ae2ba27cad52bd759def8994f87db231502ac28d10cda8`). The local migration baseline is 72 files: 71 prior files preserved 71/71 (manifest SHA-256 `4328e73889360051d7ea1862fb8b07a641e6b900e7de306430d7e5d28ff9eb55`) plus this additive migration; 12 contract digests verify 12/12 and no contract, dependency, existing migration or API contract changed. Verification was reused, not repeated. [Integration record](evidence/wp05-f19-branch-settings-fks-20261225/integration.md) · [Integrity receipt](evidence/wp05-f19-branch-settings-fks-20261225/integrity.txt)

The parent session authored the candidate and could not act as its own independent reviewer; the review was performed by a fresh non-authoring reviewer context under strict read-only constraints with author-session read-only corroboration, and no standalone reviewer-authored record exists. Recorded non-blocking owner dispositions: README rows 58–59 filename correction to `raw/wp05_f19_fk_35aeca_bad_settings-baseline-apply.log` and `raw/wp05_f19_fk_35aeca_bad_history-baseline-apply.log`; gated environment corroborated rather than directly captured in the test-log header; empty process-check output supported by sentinel verification; invalid-data capture differences limited to query-exit labels with persisted state/rows matching. This is a bounded F-19 closure for the two branch-settings child tables only; R04 and R09 remain PARTIAL, broader tenant-FK policy remains open, and production orphan inventory/remediation, DDL lock timing, staged validation, deployment and rollback remain separately gated. The next eligible software-development package is **WP-05 / F-12b — identity-email uniqueness** for `IDENTITY_USERS.email` (finding F-12 identity-email facet; requirement R04), awaiting separate owner authorization and policy decisions on uniqueness semantics/normalization, uniqueness scope including inactive accounts and duplicate handling, duplicate-registration conflict/API semantics, and validated versus staged rollout; it depends on the F-39 runner guard, the 72-file migration baseline and existing identity/auth registration and lookup paths. The read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory is not initiated by this record. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. No remote push, merge to main, deployment or production access occurred.

## WP-05 / F-23/R32 branch-settings history integrity disposition on 25 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring technical PASS for candidate `d5fb36c955ff54d081e8ecae7f0e20d1213f0301` (tree `187e78d9a9b2eee678f3e089d6214ce3d410204d`, sole parent `96a433cb69c4914b7502f4c166f2e3d984066fde`) and the recorded owner erratum resolving the independent reviewer's sole evidence HOLD were recorded on 25 December 2026; the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `96a433cb69c4914b7502f4c166f2e3d984066fde` to `d5fb36c955ff54d081e8ecae7f0e20d1213f0301`. The 35-entry evidence seal is `a6a0a1cef45b134ff1760946e80b66c3ccc2dd8a96520f727b3b3649bd58db8e` and is unchanged. Recorded erratum: the prompt and sealed README parent `96a433cb69c4914b7502f4f166f2e3d984066fde` is a documentation transcription error; the authoritative actual parent is `96a433cb69c4914b7502f4c166f2e3d984066fde`. The original reviewer HOLD is preserved unchanged and resolved separately; no historical evidence was rewritten. The four-file package fixes omitted/null/no-op/multi-field history deltas and commits settings and history atomically under an authorized branch-row lock; 71 migrations and 12 contract digests are preserved and no schema, dependency or API contract changed. Verification was reused, not repeated; no reviewer-authored file artifact exists and the provenance limitation is disclosed in the [integration record](evidence/wp05-f23-branch-settings-history-20261225/integration.md).

This is a bounded F-23/R32 closure covering the branch-settings history delta and atomicity defect; general tenant-change audit logging remains open. The next executable software-engineering package is **WP-05 / F-19 — branch-settings tenant foreign-key constraints**, awaiting separate owner authorization and policy decisions on tenant-FK shape (composite `(branch_id, organization_id)` versus single-column branch/organization FKs), `ON DELETE`/`ON UPDATE` actions, validated versus `NOT VALID` rollout, and production orphan evidence/remediation and rollback. Identity-email uniqueness remains a separate future package requiring authoritative policy decisions; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory is separately authorized and not initiated by this record. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. No remote push, merge to main, deployment or production access occurred.

## WP-05 / F-12 tenant-settings integrity disposition on 24 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent Claude Code review PASS for candidate `45bf2f535a0326dbc11313d727ac3e1584b23b9b` (tree `e929b07b542079cb8d1a30ba6e13da2622bf1dea`, sole parent `b195b498b46c405a860122b7410bb1a9ee58530d`) was recorded on 24 December 2026, and the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `b195b498b46c405a860122b7410bb1a9ee58530d` to `45bf2f535a0326dbc11313d727ac3e1584b23b9b`. The 39-entry evidence seal is `bc89f6a022bc75ba140fad6ea5510c23f6cafbb78eb5e5dcc1da8c02065a2e68`; the additive migration `1798000000008` (SHA-256 `b2ddb36006cfabc771d8deadcfed0b2b8b13c80a1ba6943d5e4fd966b903fb93`) takes the local baseline from 70 to 71 migration files with all 70 parent migrations and 12 contract digests preserved. The package adds validated unique organization ownership and parent FK constraints on `TENANCY_TENANT_SETTINGS`, deterministic 409 conflict handling, real-PostgreSQL concurrency and tenant-isolation verification, and a 149-check API gate. Verification was reused and not repeated. Production duplicate/orphan prevalence, data remediation, DDL lock timing, writer coordination, deployment sequencing and rollback remain owner/operational gates; identity-email uniqueness and other F-12 findings remain open. [Integration record](evidence/wp05-f12-tenant-settings-20261224/integration.md) · [Integrity receipt](evidence/wp05-f12-tenant-settings-20261224/integrity.txt)

The next executable software-engineering package is **F-23 / R32 — branch-settings history delta correctness and transactional atomicity**, awaiting separate owner implementation authorization; no source change for it is authorized by this record. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. No remote push, merge to main, deployment or production access occurred.

## WP-05 / F-12-IV-01 integrated verification and local artifact assurance on 24 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent Package 1 integrated-verification PASS and Package 2 local-artifact-assurance PASS was recorded on 24 December 2026 for frozen candidate `7f76bd1bdfc1291b84298e7466f9a8b8469c921b` (tree `d2da3c7cff2afafee0f25fef8c740020684a9f1e`). The Package 2 independent verdict is recorded in [package2-review.md](../../gym-saas-independent-review-7f76bd1b/coverage/independent-acceptance/package2-review.md) (SHA-256 `1035cd73bc44ced67f2aff6fcd59e56f2728830ab636da98e9f2be135bf8a37a`) and the sealed manifest is `1d6719a6642a27c24d96b220b5ddd18fe4f795c0b257c167d085b3bde7d6fbe1`. No application source, migration, dependency, Dockerfile or CI change was made; no push, merge, deployment, production access or hosted CI occurred. [Evidence record](evidence/wp05-f12-iv-20261224/README.md) · [Preflight capture](evidence/wp05-f12-iv-20261224/preflight.txt)

The verified campaign behavior covers tenant isolation, authentication and authorization, database and migration integrity, financial integrity, transactional consistency, concurrency and idempotency, API/event contracts, build and CI compatibility, regression protection and recoverability within the authorized synthetic and local-artifact scope. Production deployment/rollback, backup and restore, performance, hosted CI, off-device custody and production artifact assurance remain outside this scope. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver.

The next authorized roadmap package at this checkpoint is **WP-05 / F-12 — Tenant-settings database and tenant-integrity constraints**, authorized for bounded local implementation in a clean worktree from this campaign HEAD. **Superseded 24 December 2026:** the tenant-settings package was locally fast-forward integrated and closed — see the top section and [integration record](evidence/wp05-f12-tenant-settings-20261224/integration.md). Identity-email uniqueness remains a separate future package requiring authoritative policy decisions. Broader F-12 findings, integrated release readiness and production artifact assurance are not closed; production deployment and production access are not authorized. The read-only deployment ownership and legacy-runner inventory (D8 / PROV-10 / PROV-11) is not initiated by this package.

## WP-05 / F-39 migration runner disposition on 23 December 2026

D8's migration-runner mutual exclusion work is closed for the accepted local implementation and disposable PostgreSQL scope. The deployment execution and operational proof under PROV-10 and PROV-11 remain open. The smallest next package is a separately authorized read-only inventory of deployment job and database ownership, direct endpoint and runtime principal evidence, and legacy runner and replica entry points from retained records. Its output is the deployment sequencing and recovery evidence still required before any production authorization. [Integration and operational boundary](evidence/wp05-f39-20261223/integration.md)

## WP-05 / F-12 member identifier disposition on 22 December 2026

The owner assigned the identifier-only F-12 remediation to WP-05 and accepted its bounded local integration. This closes the missing parent reference on the active `member_id` column. The historical F-12 catalog findings below remain the record of the original measurement. Member profiles, tenant settings, identity email uniqueness and wider tenant integrity retain their open dispositions. P3-11, P3-12, R03 and the pending PT payout policies stay separate.

Production readiness requires evidence of existing orphan prevalence, validation and lock duration, coordination of application and database writers, F-39 migration-runner mutual exclusion, deployment sequencing and rollback readiness. The historical PT HTTP fixture's exact 67-migration requirement needs separate owner disposition. [WP-05 acceptance and rollout boundary](evidence/wp05-f12-20261222/integration.md)

## WP-04C1B webhook intake scope amendment on 11 December 2026

OD-C1B-43 appends row 33 solely for the existing §G.2 integrity alarm when a signed repeat
delivery conflicts with the authoritative committed event. The intake service owns the sequential
and concurrent uniqueness-conflict comparisons. Existing row 25 verifies both orderings and
exact-duplicate acknowledgement under K-17. Rows 1–32 retain their prior scope.
[Scope and acceptance traceability](evidence/wp04c1b-20261209/README.md#aa7-webhook-intake-authorization-and-bounded-source-ownership-check)

Confirm the one-path allowlist expansion, the four-path documentation diff and preservation under
the targeted independent gate. Historical B0 remains attributed to
`5696dcb162ba10948c2fde4e76389005163298a8`. The owner must separately renew B1 authority
after independent confirmation.

## Historical WP-04C1B Stage A.9 deferred renewal recovery and expiry on 10 December 2026

OD-C1B-42 preserves an otherwise eligible unconsumed automatic renewal cycle when
expiry runs before ordinary preparation, including when prerequisites recover between
bounded passes or after restart. Derive the guard from committed membership and cycle
state under the existing locks. A rolled-back preparation leaves the cycle eligible.
Successful preparation follows the existing financial lifecycle.
[Renewal and expiry matrix](evidence/wp04c1b-20261209/README.md#f4-deferred-cycle-recovery-and-expiry-under-od-c1b-42)

K-2 covers expiry before recovered selection, batch boundaries, restart, concurrent
rollback, later preparation, and normal expiry/access controls. Retaining the active
row does not change the end-date access check. A fixed oldest-first prefix can starve
both bounded selections. Verify progress within the existing worker cadence and the
32-row allowlist. Zero-value fulfilment remains an unresolved production obligation.
[Bounded inspection](evidence/wp04c1b-20261209/README.md#aa5-stage-a9-bounded-renewal-expiry-and-access-inspection)

Use one combined independent A.7/A.8/A.9 review of OD-C1B-39 through 42 and B0
continuity. The B0 execution remains at `5696dcb162ba10948c2fde4e76389005163298a8`.
Ratification and separate renewed authority precede resumed B1.
[Combined review gate](evidence/wp04c1b-20261209/README.md#aa6-stage-a9-combined-independent-review-and-b0-continuity)

## Historical WP-04C1B Stage A.8 consolidated renewal preparation on 10 December 2026

OD-C1B-40 defers a new automatic renewal without an eligible saved default method.
OD-C1B-41 defers when the authoritative renewal invoice amount or currency fails the
existing provider validator. OD-C1B-39 retains the namespace boundary. All three
deferrals preserve existing invoices, financial and membership state, and the due
cycle. They commit no preparation or outcome and make zero invocations or attempt
increments. Existing methods frozen in a binding and pre-dispatch client
unavailability retain their approved handling.
[Consolidated preparation and deferral](evidence/wp04c1b-20261209/README.md#f3-new-renewal-preparation-under-od-c1b-39)

K-2 and K-4 cover failed prerequisites, recovery, exact rollback, frozen request
identity and existing-payment controls. The 32-row allowlist supports the approved
changes. Zero-value commercial fulfilment is a separate production obligation.
Owner disposition is needed for a recovered due cycle the bounded renewal pass
omits before automatic expiry can consume it.
[Bounded readiness assessment](evidence/wp04c1b-20261209/README.md#aa3-stage-a8-bounded-implementation-readiness-inspection)

Use one combined independent A.7/A.8 review for OD-C1B-39 through 41 and B0
continuity. B0 was executed at `5696dcb162ba10948c2fde4e76389005163298a8`.
Ratification, expiry disposition and separate renewed authority precede resumed B1.
[Combined independent gate](evidence/wp04c1b-20261209/README.md#aa4-stage-a8-combined-independent-review-and-b0-continuity)

## Historical WP-04C1B Stage A.7 provider namespace and renewal creation on 10 December 2026

OD-C1B-39 defers an ordinary new renewal if the required account or environment is missing
or invalid. Preserve any existing invoice and commit no new invoice, payment or provider
evidence. Preserve the due cycle through renewal and expiry selection, with no dispatch,
attempt increment or financial conclusion. A valid namespace with temporary gateway
unavailability and existing historical or validly bound payments follow their approved rules.

K-2 covers four invalid/missing config inputs against both invoice conditions, the separately
observed committed-state and invocation assertions, recovery without duplicates and the
existing-behavior controls. K-20, K-26 and K-28 retain their existing lanes. The 32-row
allowlist supports this work. The bounded inspection records separate dispositions still
needed for an absent saved method and a provider-refused invoice amount or currency.
[Renewal matrix and acceptance cases](evidence/wp04c1b-20261209/README.md#f3-new-renewal-preparation-under-od-c1b-39)

The next gate is focused independent confirmation and owner ratification at the amended
checkpoint, including baseline continuity. B0 remains historical at `5696dcb162ba10948c2fde4e76389005163298a8`.
Disposition of the remaining preparation cases and separate renewed authority precede B1.
[Inspection and independent gate](evidence/wp04c1b-20261209/README.md#aa1-stage-a7-bounded-creation-path-inspection-and-allowlist)

## Historical WP-04C1B Stage A.6 K-12 acceptance correction on 10 December 2026

OD-C1B-38 and W-19 resolve the Stage B1 HOLD by distinguishing two fault injection
points. Verify zero application dispatches and HTTP-client invocations by the failed holder
at the pre-dispatch intent commit. Verify one recorded HTTP-client invocation before the
post-response settlement fault in the controlled fixture and zero additional invocations
after fault or restart. Use independent committed reads to verify a pending payment,
existing ambiguity semantics, unchanged invoice paid and ledger totals, and no terminal
outbox event from the failed settlement. K-3 and K-24 A–F retain the confirmed-commit model.
[Corrected K-12 assertions](evidence/wp04c1b-20261209/README.md#k-12-sub-cases--database-failure-phases)

Targeted independent confirmation must verify the correction, its static feasibility and
baseline applicability using the exact amended identity, the four-path diff, unchanged
executable inputs and preserved B0 and B1 evidence. B0 and B0-R remain historical at
`5696dcb162ba10948c2fde4e76389005163298a8`. B1 remains suspended and requires separate
owner authorization to resume at a confirmed checkpoint.
[Independent confirmation evidence](evidence/wp04c1b-20261209/README.md#aa-stage-a3-semantic-walkthrough-and-independent-review-gate)

## Historical WP-04C1B Stage A.4 initial payment-state amendment on 10 December 2026

The owner accepted the Stage A.3 author's self-review HOLD on initial terminal status. OD-C1B-36
adds pending-only creation for every ordinary new non-manual payment at the application and
database insert boundaries. The database rejects succeeded, failed, NULL and any other
non-pending initial status independently of binding presence and alongside the existing
version-1 check. Preserve manual succeeded-at-creation, historical compatibility and the approved
subsequent settlement protocol.

K-28 covers valid pending creation and both rejection boundaries, including committed financial
state and paid-total comparisons after rejection. K-20 connects valid pending creation to the
later guarded success or decline. Verification fits the existing migration, application and
integration paths. The baseline and other design requirements retain their scope.
[Insertion and transition specification](evidence/wp04c1b-20261209/README.md#q1-evaluation-order-and-insertion-boundary)

Stage A.4-R identified one remaining SQLSTATE wording issue. Stage A.5 records OD-C1B-37 and
separates guard rejection (`23514`) from pre-guard native validation, including the expected
overlength status error (`22001`). The next gate is targeted independent confirmation of this
erratum and checkpoint integrity. B0/B1/B2 execution requires separate authority. All standing restrictions and deployment blockers remain in force.

## Historical WP-04C1B Stage A.3 semantic amendment on 10 December 2026

The owner accepted the Stage A.2-R HOLD. OD-C1B-32…35 govern the focused documentation correction.

| Decision | Required behaviour and directed acceptance |
| --- | --- |
| OD-C1B-32 / H1 | Null-safe six-class partition, atomic installation of the strict version-1 ordinary non-manual insert rule, historical NULL preservation, all-row classification immutability and separate defensive fixtures. Verify K-27, K-28 and K-34. |
| OD-C1B-33 / H2 | One frozen binding predicate across classification, guard and detector. K-33 verifies rejection and the explicitly ordered synthetic parent-first transaction with named deferred C1B foreign keys, no orphans and unchanged refund NO ACTION. P4 writer attribution stays unresolved under O-2. |
| OD-C1B-34 / H3 | Require the committed `missing_operation_link` finding, distinguish unmatched webhooks, and verify ordinary FK rejection and defensive committed-state detection in K-8(c), K-18 and K-35. |
| OD-C1B-35 / H4 | B0 authority supplies the exact independently accepted documentation HEAD and tree, validated with the unchanged source and exact loader-aligned 65-file hash inventory. Preserve both preservation controls, the accepted serial baseline and the separate pre-change and post-change R3-A executions. |

The [normative design and test trace](evidence/wp04c1b-20261209/README.md#aa-stage-a3-semantic-walkthrough-and-independent-review-gate)
specify allowed writes, rejected writes, evidence meanings, the unchanged 32-row scope and remaining
candidate verification. [Migration reconciliation and B0 latch](evidence/wp04c1b-20261209/README.md#u2-campaign-integrity-manifest-od-c1b-26-and-od-c1b-35)
are authoritative over historical checkpoint references. The old 61-entry manifest stays intact.
The four additional hashes reconcile with historical blobs, and two have no located contemporaneous
per-file digest artifact. W-15 and W-16 correct the Stage A.2 line-count and B0 identity/inventory
record.

The historical next gate was a focused Stage A.3-R. Independently accepted
design and separate owner authority are needed for B0. B1/B2 and WP-04C3 also remain unauthorized.
B-1/L-11 and O-2 remain deployment-blocking. B-2 remains local-acceptance blocking. REQ-1 still needs
candidate execution with migration 66, and REQ-3 still requires both fresh 34-case runs. REQ-4 is
optional and unauthorized. All standing R-1, L-4/L-5/L-9, PI-14, C1B-RR-02, F-11, F-22 and P0-03B3
obligations remain. WP-04C1B and WP-04 remain open. Gateway expansion is blocked. Pilot and
production remain NO-GO.

## Historical WP-04C1B Stage A owner dispositions on 9 December 2026

The independent acceptance review of the frozen C1B checkpoint returned **HOLD — MATERIAL DESIGN OR
VERIFICATION GAP** with six narrow findings (F-1…F-6) and accepted the architecture in principle. The
owner then ratified **OD-C1B-12…OD-C1B-17**, authorizing a documentation-only amendment (Stage A) and
**conditional bounded local implementation** (Stage B) thereafter.

* **OD-C1B-12** — dispatch capability commit validity: a CAS alone never authorizes dispatch; the
  single-use capability exists only after a positively confirmed commit and is voided on rollback,
  failed commit or unknown outcome. New mandatory acceptance case **K-24 (A–F)**.
* **OD-C1B-13** — **Option B**: an evidence-supported definitive decline concludes immediately and
  terminally, inside the existing authorized failure path, with one dispatch and truthful counters.
  Accepted consequence: failure-event and dunning timing change; the three-attempt exhaustion model
  is not reproduced. No decline-delay scheduler, no fabricated attempts.
* **OD-C1B-14** — configuration identity `STRIPE_ACCOUNT_ID` + `STRIPE_ENVIRONMENT`, `.env.example`
  authorized with non-secret placeholders; SDK/API version/timeout/zero-retry/idempotency preserved;
  missing identity prevents dispatch; deployed identity remains a release gate.
* **OD-C1B-15** — lease **200 000 ms** provisional liveness default; correctness independent of its
  magnitude; K-7 proves safety under a shortened lease.
* **OD-C1B-16** — transition enforcement at **both** application and database level, with exact
  preconditions (right-class observation, operation/attempt relationship), bounded scope and the
  privileged-role caveat; external-dispatch prevention remains a deployment obligation.
* **OD-C1B-17** — authoritative creation provenance (no `B` row is **not** proof of "historical"),
  `integrity_anomaly` class, transmission count removed as an authorization criterion, and the
  `docs/evidence/wp04c1b-20261209/` package authorized for new artifacts only.

The amendment closes conditions **C-1…C-6**, reclassifies **L-1/L-3** as resolved implementation-entry
decisions, records **L-10** provisionally, freezes the allowlist at the 31 rows then in force (14 new
files, 16 modified
files, 1 authorized evidence package — the earlier "30-path allowlist (plus …)" wording implied 32 and is
**withdrawn**, erratum W-3) and freezes **K-1…K-24**. Only documentation
changed: `wp04c1b-20261209/README.md`, `owner-decisions.md`, this file and `EXECUTION-STATE.md`.
Deferred obligations and deployment blockers are unchanged: L-2/L-4/L-5/L-6/L-7/L-8/L-9, PI-14 raw-key
reservation, `C1B-RR-02`, F-11 PARTIAL, F-22 OPEN, R-1 open, O-2 OPEN, gateway expansion BLOCKED,
pilot NO-GO, production NO-GO.
## Historical WP-04C1B Stage A.2 amendment on 10 December 2026

The **Stage A.1-R** independent review returned **HOLD** with three confirmed blockers — **H1** guard
population contradiction, **H2** missing-evidence attribution and the OD-17/OD-23 alarm conflict, **H3** a
frozen local acceptance case requiring a control with no authorized path. The HOLD is accepted without
dispute.

Owner decisions **OD-C1B-28…31** authorise and record a targeted documentation-only correction.

* **OD-C1B-28 — guard population.** The normative population is **`P0 ∪ P3 ∪ P4 ∪ P5`** = every
  non-manual payment whose `interaction_evidence_version` is **NOT NULL** = non-manual minus `P2`. `P0`
  must not escape enforcement because its version is not 1. §H.1's `P3 ∪ P4 ∪ P5` wording is **withdrawn**.
  **Classification fields are immutable after insert** (`operation_kind`, `interaction_evidence_version`,
  `idempotency_key`, `organization_id`) so enforcement cannot be escaped by reclassification — verified
  read-only that nothing in the current source mutates them. **§Q.7** dispositions nine inconsistent
  combinations without asserting any is impossible absent a named invariant. **K-27** now enumerates
  exactly `P0`…`P5`, counting P0 once.
* **OD-C1B-29 — missing evidence.** A `version = 1` payment without its binding is an **ambiguous
  missing-evidence condition**: non-dispatchable, transition-refusing, **detectable**, never verified
  historical, never attributed to a writer. **P4 detection is mandatory**, with **three distinct signal
  classes** — `missing_evidence`, `inconsistent_provenance`, `invalid_version` — never merged.
  **Evidence-lifecycle protection** (§Q.8) rejects deletion/mutation of binding evidence while the parent
  payment exists, reconciled with **L-4** as a *lifecycle invariant, not a retention policy*; L-4 stays
  open. The **non-attribution limitation** is recorded and carried into O-2. **REQ-2 closed** as an
  attribution solution.
* **OD-C1B-30 — mandatory detective control.** **K-8(c) is retained, not descoped.** Allowlist becomes
  **exactly 32 rows** by adding `src/finance/services/provider-invariant-detector.service.ts`; module
  registration reuses row 29; **no detector code in this stage**. **§Y** specifies entry point, input
  population, detection conditions, tenant boundary, truthful output and verification. Detection is a
  **read-only committed-state scan**, because a rejected transition leaves no durable trace. **B-2
  remains local-acceptance blocking until implemented and verified** — correcting the Stage A.1 claim
  that it did not block local acceptance.
* **OD-C1B-31 — reconstructed OD-C1B-14 ratified.** Fidelity checked against §I, §J row 30, §K-9 and §P;
  the one restated element is OD-10's transport profile (cited, not new). Reconstruction label and W-9
  disclosure preserved; **not** presented as a recovered original.

**Additional dispositions recorded in the owner ledger:** B-1/L-11 interim condition **accepted for
bounded local acceptance only** (operational recovery unresolved; B-1/L-11/O-2 stay deployment-blocking);
**REQ-1** corrected — B0 at migration 65 **cannot** enumerate migration-66 test impact, which requires
separately authorized candidate execution; **REQ-2 closed**; **REQ-3 method R3-A selected** (temporary
hash-verified restoration, **both** fresh 34-case executions still required, nothing authorized here).

**Minor corrections:** K-27 double count fixed; REQ-1 evidence source fixed; **§V.5** adds the pre-change
and post-change P3 harness procedures; **W-14** corrects the unsupported reproducibility statement;
allowlist references reconciled to **32 rows**; checkpoint identity references updated without embedding
the commit's own hash.

**Status after Stage A.2: WP-04C1B DESIGN AMENDED THREE TIMES — NOT INDEPENDENTLY ACCEPTED — STAGE
B0/B1/B2 NOT AUTHORIZED.** A **focused Stage A.2-R** independent acceptance limited to H1/H2/H3 and their
directly affected requirements is required. Open blockers unchanged: **B-1/L-11** and **O-2**
(deployment-blocking), **B-2** (local-acceptance blocking), **P4 non-attribution** (accepted limitation,
via O-2), **REQ-3** (B0 completion), **REQ-1** (Stage-B planning).

Only documentation changed: `wp04c1b-20261209/README.md`, `owner-decisions.md`, this file and
`EXECUTION-STATE.md`. Source remains `06071922…`; all 65 migrations unchanged; the two untracked raw
ledgers byte-identical. Standing obligations preserved: R-1, O-2, L-4, L-5, L-9, L-11, PI-14,
`C1B-RR-02`, F-11, F-22, P0-03B3; WP-04 OPEN; WP-04C3 NOT AUTHORIZED; gateway expansion BLOCKED; pilot
NO-GO; production NO-GO.

## WP-04C1B Stage A.1 corrective amendment on 10 December 2026

The **Stage A-R independent architecture acceptance review** reviewed Stage A and returned **HOLD —
Stage A not accepted as complete**. It confirmed **4 of 6** conditions closed (C-1, C-2, C-3, C-6) and
**4 of 6** findings closed (F-1, F-2, F-3, F-5), leaving **C-4, C-5, F-4 and F-6 open**, plus five
independent findings (IR-01…IR-05) and twelve specific defects (A-1…A-12). **The HOLD is accepted without
dispute**; the previous Stage A self-assessment is withdrawn.

The owner then ratified **OD-C1B-18…OD-C1B-27**, authorizing a documentation-only corrective amendment
(Stage A.1):

* **OD-C1B-18** — one **exhaustive, mutually exclusive population matrix** (§Q) replaces the
  contradictory §H.1/§H.2 scope. Population = `P0 ∪ P3 ∪ P4 ∪ P5` — *(Stage A.1 wrote `P3 ∪ P4 ∪ P5`;
  corrected by Stage A.2, OD-C1B-28)* — **regardless of whether the `B` row exists**,
  so a participating payment cannot escape enforcement because its binding is missing. `P1` manual and
  `P2` historical are outside the guard and are never locked out.
* **OD-C1B-19** — manual payments excluded using the **existing** `isChargeableOperationKind` predicate
  (`payment-identity.ts:286–288`); "gateway-capable" is **defined** as that predicate. WP-04B behaviour
  preserved.
* **OD-C1B-20** — the previously unlisted **interrupted-renewal reversal** (`memberships.service.ts:584–595`
  → `:638–642`) is documented with its complete consequence list and **no fabricated outcome**. **No safe
  escalation path exists inside the authorized boundary** → reported as **blocker B-1**, not invented.
* **OD-C1B-21** — K-21 split into **K-21.A** (B0 equality, pre-change) and **K-21.B** (delta
  reconciliation, post-change). Unchanged aggregates are no longer demanded after authorized additions.
* **OD-C1B-22** — the **34-case P3 harness** remains a fresh-acceptance requirement. Its recorded hash
  `4567a699…8070` matches the archived text byte-for-byte, so restoration is verifiable. Reported as
  **REQ-3** (two mutually exclusive options); **not activated**.
* **OD-C1B-23** — **`DEFAULT 1` is not writer provenance.** Participation provenance is the **`B` row**;
  `interaction_evidence_version` is re-scoped to a schema-era marker; `evidence_created_by_version` is
  **erased**; only `P0`/`P5` alarm.
* **OD-C1B-24** — **mixed-fleet safety is not assumed.** Migration 66 is not deployable where a
  non-participating writer can still settle payments; deployment ordering is a gate-4 obligation;
  L-5/O-2 retained.
* **OD-C1B-25** — the database trust boundary is corrected to **five distinct levels**; a
  transaction-local GUC is **protocol conformance, not ownership proof**; the reported default
  `DB_USERNAME=postgres` application role and its implications are disclosed.
* **OD-C1B-26** — the original recorder, its scope and `460725ca…` are **retained and not executed**; a
  separate **campaign integrity manifest** is specified.
* **OD-C1B-27** — execution governance: the "~2.7 files/minute ⇒ ≈60 minutes" claim is **withdrawn as a
  unit inversion plus a denominator error**. Corrected: **155** hermetic files, **7** completed,
  **≈19 min**, **0.368 files/min**, **2.71 min/file**, **≈7 h** extrapolation — a **planning estimate
  only**.

**Result:** A-1…A-12 closed; IR-01…IR-05 disposed; **F-4 and F-6 closed**; **C-4 and C-5 closed**.
Thirteen errata (W-1…W-13) are recorded in the checkpoint §W with the original raw evidence preserved
**byte-for-byte**. One pre-existing ledger defect was found and disclosed: **OD-C1B-14 had no row** in
`owner-decisions.md` despite four checkpoint citations and allowlist row 30 depending on it (W-9,
reconstructed and labelled).

**Status after Stage A.1: WP-04C1B DESIGN AMENDED TWICE — NOT INDEPENDENTLY ACCEPTED — STAGE B0/B1/B2
NOT AUTHORIZED.** **Stage A.1 completion is not acceptance**; a **Stage A.1-R independent review** is
required before any further authorization. Two blockers remain open by design: **B-1** (interrupted-renewal
escalation) and **B-2** (at that time the detective control had no allowlisted path — **path authorized by
Stage A.2, OD-C1B-30**). Open owner decisions: **REQ-1**,
**REQ-2**, **REQ-3**, B-1/L-11, B-2.

Only documentation changed: `wp04c1b-20261209/README.md`, `owner-decisions.md`, this file and
`EXECUTION-STATE.md`. Source remains `06071922…`; all 65 migrations are unchanged; the two untracked raw
ledgers are byte-identical. Deferred obligations and deployment blockers are unchanged: L-2/L-4/L-5/L-6/L-7/L-8/L-9/L-11,
PI-14 raw-key reservation, `C1B-RR-02`, F-11 PARTIAL, F-22 OPEN, R-1 open, O-2 OPEN, gateway expansion
BLOCKED, pilot NO-GO, production NO-GO.



## WP-04C1B frozen policy and design checkpoint on 9 December 2026

The owner accepted the C1B v2.1 architecture direction after independent review
(**CONDITIONAL DESIGN ACCEPTANCE — TARGETED CORRECTIONS REQUIRED**), ratified eleven policy
principles OD-C1B-01…11, and froze one design checkpoint for independent acceptance. The eight
final review corrections (C1B-FR-01…08) are resolved; the incorrect v2.1 expectation that an
ordinary HTTP 500 produces two transport attempts is **withdrawn** (with `maxNetworkRetries = 0`
the locked SDK stops at the retry-limit check before its status-code branches, so an ordinary
500/409/503 yields one HTTP-client invocation and only a qualifying connection-closure failure can
yield two). **This is policy and design only — no implementation is authorized, and no source,
test, migration, dependency or configuration file was changed.** Ten remaining decisions are
classified by blocking stage (none blocks local implementation design): L-1 decline timeline,
L-2 non-terminal lifetime, L-3 provider configuration identity, L-4 evidence retention/roles,
L-5 incompatible-writer exclusion, L-6 operator visibility, L-7 legacy sensitive-evidence
remediation, L-8 local preparation-age policy, L-9 O-2 dependency on C3, L-10 transport values.
**WP-04C1B remains POLICY BLOCKED pending formal approval and independent acceptance** of
[the frozen checkpoint](evidence/wp04c1b-20261209/README.md); owner policy is recorded in the
[owner decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md).
The four separate closure gates are retained: R-1 technical remediation, O-2 operational exposure
closure, C1B bounded local acceptance, deployment authorization.

F-11 remains PARTIAL with gateway settlement OPEN. F-22 remains OPEN. O-2/R-1 remain OPEN and
deployment-blocking. WP-04C1A remains ACCEPTED / BOUNDED LOCAL CLOSURE and is not reopened.
WP-04C3 is NOT AUTHORIZED. WP-04 remains OPEN. All other standing findings are unchanged. Gateway
expansion remains BLOCKED. Pilot and production remain **NO-GO**.


## WP-04C1A payment identity bounded local closure on 9 December 2026

The owner accepted the independent WP-04C1A closure review (**CONDITIONAL ACCEPTANCE — OWNER
DISPOSITION REQUIRED**) and ratified the package as **ACCEPTED / BOUNDED LOCAL CLOSURE** for the
Stage 1 internal identity scope of PI-01…PI-16 against source identity
`06071922f3acbb8566357b78ca82addba6221b66` (HEAD `a2a0fa73c62759d2ee1bc6748f6b12582d8a855c`,
tree `1dfccf79c5f9ad61b2164f687cab59dd4a0ac058`). Six decisions are recorded in the
[owner decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md):
OD-C1A-01 bounded retrospective allowlist exception for one test file (no precedent);
OD-C1A-02 four evidence corrections plus five evidence qualifications; OD-C1A-03 historical
replay refusal accepted and a 409 declared non-diagnostic; OD-C1A-04 nine mandatory
pre-deployment obligations, with migration 65 `down()`/reapply recorded as able to discard
recorded operation identity; OD-C1A-05 **WP-04C1B POLICY BLOCKED**; OD-C1A-06 all standing
findings retained and review residuals namespaced `WP04C1A-RR-01…10`. The Stage A activity was
documentation-only; no source, test, migration, dependency or configuration change was made and
nothing was executed, deployed, pushed or merged. PI-14 provider-stage obligations remain
deferred, not accepted as complete.

F-11 remains PARTIAL with gateway settlement OPEN. F-22 remains OPEN. O-2/R-1 remain OPEN and
deployment-blocking. R-04 residual. ML-08, D-1/D-2/D-3, F-21d, F-32, F-38, F-46 and R-07 are
unchanged. Permission-catalog baseline equality remains OPEN under P0-03B3. Gateway expansion
remains BLOCKED. WP-04 remains OPEN. WP-04C1B is POLICY BLOCKED. WP-04C3 is NOT AUTHORIZED.
Pilot and production remain **NO-GO**. [Evidence](evidence/wp04c1a-20261209/README.md)



## WP-04C2-P1 exact monetary arithmetic on 7 December 2026

Exact decimal arithmetic replaces binary floating point in the Finance money path. C-06 is remediated and measured through real persistence (`1.15 x 3.50` and `2.50 x 1.61` now both persist `4.03`), C-15 is remediated (a `0.03` line at 50%% records discount `0.02` and net `0.01`), R-01 aggregates exactly (`99999999999999.90`), and invalid or out-of-range amounts are refused instead of becoming `0.00` or `1e+24`. V-01 was corrected as a test-only prerequisite (`0b5de90c`) and `decimal.js@10.6.0` was promoted with an exact pin (`5f81a1a4`). Verification: finance unit suite 250 passed / 0 failed, monetary precision on PostgreSQL 9/9, invoice numbering 36/36 on both baseline and candidate, five behavioural controls detected their intended defects with source hashes restored. The **compiled HTTP gate was not run** -- it exited after the environment wrapper emitted no result -- so its 147-definition inventory is recorded but no gate result is claimed. [Evidence](evidence/wp04c2p1-monetary-arithmetic-20261207/README.md)

F-22 remains OPEN, F-11 PARTIAL, ML-08 unresolved, WP-04C1A deferred, F-21d/F-32/F-38/F-46 OPEN, R-07 unresolved. Currency representation and enforcement, provider conversion, historical backfill and database constraints remain separately authorized and unstarted. Pilot and production remain **NO-GO**.

## WP-04C2-P1 baseline verification and precision preflight on 7 December 2026

Baseline verification ran against the accepted source at policy commit `3c7a07a2…`, tree `ef5c7f56…`, before any candidate work. The prospective five-worktree fingerprint captured with the repository's own committed recorder, and the final capture after cleanup, are byte-identical with SHA-256 `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — the same digest WP-04D recorded for the artifact that could not be recovered. That reproduces the content of the historical claim without recovering the artifact and without upgrading the historical disposition. Monetary sub-packages are renamed **WP-04C2-P1** through **WP-04C2-P5**; roadmap identifiers WP-04C3, WP-04E and WP-04F1 through WP-04F3 are not repurposed, and historical documents are left as written. [Alias of record](evidence/wp04c2p1-baseline-20261207/raw/package-renaming.md)

Measured, not inferred: `1.15 × 3.50` and `2.50 × 1.61` are the same exact product yet persist as `4.02` and `4.03`; a `0.03` line at 50 % yields an applied discount of `0.02` against a billed net of `0.02`, exceeding the pre-discount price by one cent (C-15, new); ten maximum `numeric(15,2)` amounts sum to `99999999999999.91` rather than `99999999999999.90`; non-finite and malformed input becomes `0.00`; out-of-range amounts are accepted and the helper can emit `1e+24`. The three-line 10 % exclusive case and the inclusive 18 % case already match CUR-12 and are preservation regressions. The WP-04C2-D cumulative credit-allocation proposal is rejected: its counterexample is reproducible from the application's own output (cumulative `0.04`/`0.04`, target `0.03`, delta `-0.01`), R-07 stays unresolved, and the redesign defers to WP-04F1. `decimal.js` 10.6.0 was assessed (MIT, zero runtime dependencies, zero advisories returned on 7 December 2026, already resolved transitively through `jest-environment-jsdom`); selection and installation remain unauthorized. The accepted checkpoint is not test-green for the memberships suite: `memberships.service.spec.ts:288` still asserts the pre-WP-04D lock mode (V-01). No candidate code, dependency, database, container or provider operation occurred. [WP-04C2-P1 evidence](evidence/wp04c2p1-baseline-20261207/README.md)

F-22 remains OPEN. F-11 remains PARTIAL, ML-08 remains unresolved, WP-04C1A remains deferred, and F-21d, F-32, F-38 and F-46 remain OPEN. R-07 remains unresolved; inventory and PT-wide monetary remediation remain deferred; gateway expansion remains BLOCKED. All 61 published migration hashes and all 145 gate definitions are preserved. Campaign transactional integrity and API integration remain PARTIAL, and database integrity and deployment readiness remain BLOCKED at release scope. Pilot and production remain **NO-GO**.

## WP-04C2-D currency and monetary precision decisions on 7 December 2026

The owner accepted the read-only WP-04C2 assessment and the WP-04C2-R1 corrections as the engineering baseline and ratified CUR-01 through CUR-16 as policy, with CUR-07 staged, CUR-09 deferred, CUR-11 a target product policy, CUR-13 compatibility-bound, CUR-14 storage undecided and CUR-15 direction only. This checkpoint records decisions only: no implementation, test, build, migration, dependency, database, provider, historical-repair or deployment authority is granted. The nine assessment corrections are recorded in the policy register. The assessed money path persists `numeric(15,2)` values but computes in binary floating point behind a single rounding helper, records no transaction currency, attributes currency from a mutable organization row at read time, and charges the gateway with a hard-coded `'usd'` literal under a fixed 100x minor-unit conversion; the JPY conversion error is latent rather than current. [Owner decisions](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c2-d-currency-and-monetary-precision-decisions-on-7-december-2026)

The WP-04D five-worktree fingerprint artifact (SHA-256 `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`) was not recovered; its status remains **UNVERIFIED**, and progression is permitted by an explicit owner exception that certifies no preservation. F-22 overall remains OPEN. F-11 remains PARTIAL, ML-08 remains unresolved, WP-04C1A remains deferred, F-21d, F-32, F-38 and F-46 remain OPEN. Campaign transactional integrity and API integration remain PARTIAL; database integrity and deployment readiness remain BLOCKED at release scope. All 61 published migration identities and hashes, all 145 gate definitions and the dependency manifests are preserved unchanged at this checkpoint. Recommend a read-only WP-04E-P bounded arithmetic plan; implementation and verification require separate authorization. Pilot and production remain **NO-GO**.

## WP-04D invoice numbering and financial lock compatibility on 6 December 2026

IN-01 through IN-09 are verified within the local WP-04D scope. IN-10 governs later rollout and recovery. Organization-scoped allocation serializes cold and initialized counters in the invoice transaction. Genuine historical missing counters are refused without record changes. Renewal preparation holds a membership lock compatible with linked invoice foreign-key reads while retaining the demonstrated lifecycle serialization. The invoice-counter first-use and reproduced manual-linked-invoice versus renewal-preparation facets of F-22 are remediated in the verified candidate. The 61 published migrations and dependency resolutions carry forward. The compiled HTTP gate passed 145 checks with zero failures and zero skips. [WP-04D evidence](evidence/wp04d-invoice-numbering-20261206/README.md)

F-22 overall remains OPEN. F-11 remains PARTIAL, ML-08 remains unresolved, and WP-04C1A remains deferred. Campaign transactional integrity and API integration remain PARTIAL. Database integrity and deployment readiness remain BLOCKED at release scope. Recommend WP-04C2 currency and monetary precision assessment under separate authority. Pilot and production remain **NO-GO**.

## WP-04B manual payment and invoice state integrity on 6 December 2026

F-11 successive manual payments and the exercised manual invoice concurrency facets are remediated in the verified local candidate under MP-01 through MP-10. A new authorized payment may keep an invoice partially paid after the protected credit-adjusted calculation. The existing invoice lock, Model A, payment and outbox atomicity, paid timestamp, void protection and matching replay carry forward. The compiled gate passed 143 checks with zero failures or skips. All 141 preceding checks and 61 published migrations are preserved. [Implementation and verification](evidence/wp04b-manual-payment-integrity-20261206/README.md)

F-11 overall remains PARTIAL with gateway settlement OPEN. F-22 stays OPEN and ML-08 remains unresolved. The scoped financial transaction and API checks passed. Campaign integration and transactional integrity remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. Pilot and production remain **NO-GO**. Recommend separately authorized WP-04C1 for local payment identity and request binding after exact migration assessment. Currency compatibility remains a prerequisite for expanded gateway acceptance.

## WP-02E CRM conversion concurrency and domain idempotency on 6 December 2026

F-08 is remediated within the verified local conversion scope under CC-01 through CC-15. Conversion locks the authorized lead before reading its inputs and preserves the published organization/lead index and WP-02B transaction. Repeated conversion returns the approved conflict. Existing independently authorized reads support lost-response reconciliation. CRM PATCH preserves converted-state ownership, and a measured concurrent first-use race led to a bounded local-ID allocator correction. The compiled API gate passed 141 checks with zero failures or skips. All 137 preceding checks and all 61 migration identities and hashes carry forward. [WP-02E verification](evidence/wp02e-crm-conversion-20261206/README.md)

R23 passes for this producer slice. Broader R23/R24, transactional integrity and API integration remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. F-09 remediation carries forward. F-21d and broader F-17/F-21 remain open, as do F-32, F-38 and F-46. Historical conversion reconciliation and coordination of older active conversion and PATCH writers remain separate release prerequisites. Pilot and production remain **NO-GO**. Recommend a separately authorized financial-integrity assessment for F-11, F-22 and renewal/cancellation reconciliation.

## WP-02D membership creation and active-slot integrity on 6 December 2026

F-07 is remediated within the verified local Model A candidate under MC-01 through MC-12. Create, resume and unfreeze serialize on the scoped member row, and one forward PostgreSQL partial unique index enforces the active slot across plans and branches. The local gate passed 137 checks and retained all 133 preceding checks. All 60 published migrations are preserved in the 61-entry history. [Implementation and verification](evidence/wp02d-membership-creation-20261206/README.md)

The membership writer facet of R03 and the bounded sale atomicity facet of R23 pass locally. The broader transactional and API integration release gates remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. Production duplicate inventory, F-22 finance follow-up, in-flight renewal reconciliation and existing owner decisions remain separately gated. Pilot and production remain **NO-GO**. Recommend WP-02E for remaining F-08 CRM conversion concurrency and request idempotency, subject to separate assessment and authorization.

## WP-02C membership lifecycle concurrency on 6 December 2026

F-06 is remediated in the verified local candidate. Under ML-01 through ML-10, each lifecycle action validates the current organization-scoped membership under a row lock and commits the change, history and required outbox event together. Resume requires a paused membership and unfreeze requires a frozen membership. Distinct route permissions and existing effective-date rules carry forward. The original OD-04 approval provenance remains unresolved. [Implementation and verification](evidence/wp02c-membership-lifecycle-20261205/README.md)

The local membership lifecycle and transactional-publication checks pass for this slice. R23/R24 and the overall transactional-integrity and API integration release gates remain PARTIAL. The gate baseline is 133 passed checks with zero failures and zero skips, including all 129 previous check bodies. All 60 migrations are preserved. Administrative PATCH date concurrency was verified in both orders against unfreeze. Cancellation during in-flight renewal remains a separate financial reconciliation assessment. F-07 and the remaining F-08, F-17, F-21, F-32, F-38 and F-46 facets retain their existing dispositions. Pilot and production remain **NO-GO**. Recommend WP-02D for F-07 creation concurrency under separate authorization.

## WP-02B CRM and inventory transactional publication on 5 December 2026

The owner authorized the five F-09 producer paths and retained all architectural, tenant and role decisions. WP-02B couples CRM lead creation, qualification, activity and conversion, and inventory item creation to their required outbox records. Conversion includes the existing member and local-ID writes. The five original runtime failures are reproduced on the baseline and remediated in the scoped PostgreSQL verification. [Implementation and verification](evidence/wp02b-transactional-publication-20261205/README.md)

F-08's partial database-state facet is verified. Request idempotency, concurrent replay responses and deployed conversion payload drift remain separate. R23 transactional publication passes for the five paths and remains PARTIAL at campaign scope. R24 live loyalty receipt evidence carries forward and broader consumer idempotency remains PARTIAL. The scope preserves all 60 migrations, the protected worktrees, dependency resolutions and production permission decisions. The 129-check HTTP baseline includes the 124 original checks and five publication checks. The recommended next bounded authorization is F-06 membership lifecycle concurrency. Pilot and production remain **NO-GO**.

## WP-02A bounded loyalty integrity on 5 December 2026

The owner approved LD-01 through LD-12 and authorized the one forward migration, the attendance-to-loyalty consumer and existing adjustment and expiry work. Implementation uses a tenant-scoped activity receipt and separate delivery aliases, one transaction for effects and the outgoing event, FIFO adjustment debits and expiry under the shared account lock. Historical ambiguities are held for review. The candidate passed **60 migrations and all 124 HTTP checks**. [Verified implementation, cutover and recovery](evidence/wp02a-loyalty-integrity-20261205/IMPLEMENTATION.md)

**Disposition.** F-04 is remediated for the live loyalty consumer. F-05 is remediated for the existing loyalty writers. F-17 and F-21 remain open outside their narrow verified loyalty facets. D4/D5 pass in this slice and R23/R24 remain PARTIAL at campaign scope. The local HTTP and migration checks pass. Event reliability remains PARTIAL. F-32, F-38 and F-46 remain OPEN and the dependency-security condition remains FAIL. Preserve the 63 grant decisions, OD-02/OD-03 and the nine unresolved original OD entries. Pilot and production remain **NO-GO**. The recommended next authorization is a bounded WP-02B for F-09 transactional publication in the five identified CRM and inventory paths. [Final LD decisions](evidence/wp02a-loyalty-integrity-20261205/owner-decisions.md#owner-execution-amendment-of-5-december-2026)

### Consolidated authorization follow-up

The additional acceptance review covers first-account rule ordering, existing-account cap lock placement, process-turnover replay, concurrent expiry, expiry rollback, the dead-letter ceiling and preserved unsigned historical adjustments. The supplementary source and evidence checkpoint retains one WP-02A migration and the 124-check gate. [Consolidated verification](evidence/wp02a-loyalty-integrity-20261205/CONSOLIDATED.md)

## WP-02A loyalty integrity preparation on 5 December 2026

The owner authorized a read-only assessment after SEC-03A closure. The clean starting checkpoint is `d11adbe1ddcab6fcbbde6354864b63bb5e0967d0`, with **59 migrations and 121 previously verified HTTP checks**. The assessment confirmed the missing award receipt, swallowed transaction errors, stale expiry reads and unmatched credit consumption on negative adjustments. Attendance source UUID and envelope UUID carry separate identities, and both check-in and checkout share the session correlation. WP-01 lease verification remains in scope and does not settle consumer idempotency. [Implementation assessment and event inventory](evidence/wp02a-loyalty-integrity-20261205/README.md)

**Proposed execution scope.** Add a scoped, transactional loyalty receipt for live check-in awards. Serialize account/credit mutations for accrual, expiry and existing adjustments. Preserve the existing API and grants. One forward migration and three additive gate checks are proposed, with planned inventories of 60 and 124. Rewards redemption, workout activation, production rule provisioning, historical reconciliation writes and shared event-schema changes remain separately gated. Record the outstanding choices for rule selection, mixed-lot consumption, exact time semantics, historical conflicts and rule changes before authorizing the bounded slice. D4 and D5 stay approved. Pilot and production remain **NO-GO**. [LD matrix](evidence/wp02a-loyalty-integrity-20261205/owner-decisions.md) · [Migration and acceptance plan](evidence/wp02a-loyalty-integrity-20261205/verification-plan.md)

## SEC-03A durable authentication invalidation on 5 December 2026

The owner accepted the D1–D13 documentation update and authorized AD-01–AD-10 for SEC-03A only. The separate policy checkpoint is `3ef363868ddafc120cc1b1a69a501e12a6b4bb23`, tree `86fe78a71a0186cc63adec8b3120722f61689404`. A single forward-only migration adds durable account authentication generation and preserves all 58 previous migration hashes. The shared guard, refresh, password and MFA flows bind credentials to the verified generation. Legacy credentials require fresh login. [SEC-03A report](evidence/sec03a-durable-session-invalidation-20261204/README.md)

**F-47 is REMEDIATED and verified within the isolated candidate.** Deactivation and generation advancement are atomic. Original credentials stayed invalid through completed reactivation cycles, concurrent issuance, restart and Redis state loss. The HTTP baseline is **121**, retaining all 118 checks and adding three. Actual deployment requires a cutover that excludes older issuers and validators. Rollback must retain generation enforcement and history. F-38 remains OPEN, and all 63 individual grants, OD-02, OD-03 and the nine unresolved original OD entries remain gated. Pilot and production remain **NO-GO**. Recommend separate WP-02A authorization using existing loyalty authority and isolated fixtures. [Owner-decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md)

## Owner policy approvals on 4 December 2026

The owner explicitly approved D1–D13 under **OWNER DECISION RECORD — 2026-12-04**. The existing register records each policy's approval, implementation, verification, remaining acceptance criteria and dependencies. It reconciles the original OD entries supported by available records and flags the entries whose original wording still needs recovery. Prior scoped decisions retain their original provenance. [Owner-decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#owner-decision-record-of-4-december-2026)

| Policies | Execution and acceptance dependencies |
|---|---|
| D1, D2, D11 · Account lifecycle and fail-closed verification | **Immediate priority is F-47.** SEC-03 verified D1 and scoped outage behavior. D2 is binding and the current candidate fails reactivation acceptance. Separately authorize the durable invalidation follow-up, proposed as SEC-03A, and verify access, refresh, fresh login, legacy credentials, concurrency and failure behavior. |
| D3, D10 · Tenant authorization and least privilege | Preserve P0-05 membership-before-RBAC, resource ownership, no global fallback and separate system-wide authority. Review applicability of D3 to the eight historical A-1 tenant member routes. P0-03B3 needs exact approval of all selected role/key/scope pairs and their assignment populations. OD-02 and OD-03 remain open. |
| D4 · At-least-once event delivery and durable consumer idempotency | P0-06 lease evidence carries forward. WP-02 must verify replay and concurrency without duplicate committed effects. |
| D5, D6 · Loyalty and payment integrity | WP-02A/P2-08 must verify nonnegative balances, unique awards and safe concurrent balance changes. Payment work must verify organization-scoped keys and financial effects. Detailed loyalty semantics, membership lifecycle, billing and failed-payment retries stay separately gated. |
| D7, D8, D9 · Migration discipline, runner and provisioning | Preserve published migrations, the exact historical exception and automated uniqueness and consistency checks. P0-03/F-39 needs separately authorized runner implementation and mutual-exclusion evidence. P0-03B3 and onboarding need production-equivalent evidence independent of development bootstrap and credentials. |
| D12 · Dependency exceptions | SEC-01/02 candidate evidence carries forward. F-46 and the dependency release gate require remaining remediation and release-artifact assessment. Any exception needs individual evidence, compensating controls, expiry, reassessment and owner approval. |
| D13 · Integrated release verification | Satisfy the integrated regression, security, database, recovery, deployment, rollback, performance and operational gates before separate pilot or production approval. Both remain **NO-GO**. |

**Separate execution approval required.** Authorize a bounded durable account-invalidation design and verification package for SEC-03A, including any required forward migration and the legacy-credential cutover and rollback policy. It must invalidate prior sessions across devices atomically with deactivation and keep them invalid after reactivation. Prove fresh login succeeds and uncertain state fails closed with isolated integration and HTTP tests. This sequence takes priority over WP-02A and precedes P0-03B3 privileged activation. Address the remaining decision-register provenance before the following package. [SEC-03 evidence](evidence/sec03-f47-auth-lifecycle-20261204/README.md)

## SEC-03 authentication lifecycle on 4 December 2026

The owner accepted P0-03B2 and authorized F-47 enforcement. SEC-03 is **PARTIAL**. The candidate verifies current active identity in the shared access guard and at credential issuance. Isolated PostgreSQL and HTTP probes reproduced the original bypass and verified rejection after deactivation, safe failure during identity-store loss, and the delayed refresh check. Every previous gate check was retained. Three new checks set the HTTP baseline to **118**. [SEC-03 evidence](evidence/sec03-f47-auth-lifecycle-20261204/README.md)

**F-47 remains OPEN.** Original unrevoked access and refresh credentials can regain validity after reactivation. D2 now requires fresh authentication. The durable mechanism, any required schema change and rollout require separate execution approval. P0-03B3 privileged activation remains pending F-47 acceptance and individual role grants. F-38 remains OPEN. Pilot and production remain NO-GO. [P0-03B3 matrix](evidence/p003b1-permission-provisioning-20261204/grant-decisions.tsv)

## P0-03B2 production permission catalog on 4 December 2026

The owner approved the 20 catalog entries identified by P0-03B1. The census has 135 registered routes, 116 permission-requiring routes and 63 distinct required keys. The scratch migration-only catalog now covers all 63 keys, with 77 active definitions and the 57 existing role links. The new migration preserves prior catalog metadata and assignments, rejects unexpected states and refuses down migration. The production permission catalog fitness function passes within the measured candidate. [P0-03B2 evidence](evidence/p003b2-permission-catalog-20261204/README.md)

**F-38 remains OPEN.** The owner has yet to approve role grants and onboarding. **F-47 is OPEN.** A synthetic deactivated user's already-issued access token kept its existing tenant read until explicit logout. Address that lifecycle defect before new privileged grants. Retain the proposed single deployment-owned migration runner with database-specific mutual exclusion as a separate decision. Database integrity and deployment/rollback readiness remain BLOCKED. Tenant security remains PARTIAL. Pilot and production remain NO-GO. [F-47](evidence/p003b2-permission-catalog-20261204/F-47-deactivated-user-access-token.md) · [P0-03B3 authorization request](evidence/p003b2-permission-catalog-20261204/P0-03B3-authorization-request.md)

## P0-03B1 production permission provisioning assessment on 4 December 2026

The owner accepted P0-03A and authorized a read-only provisioning assessment. The AST census reconciled 135 registered routes and 63 distinct permission keys against the retained runtime evidence. The 57-entry migration ledger seeds 57 active keys and links them to the observed `owner` role. Of the 63 route keys, 43 are present and 20 are missing. The 20 contain 17 organization-scoped and three system-wide keys. [Census, matrices and provisioning plan](evidence/p003b1-permission-provisioning-20261204/README.md)

**Next proposed authorization.** Rule on each catalog entry separately from its grant. Recommend a transactional, forward-only catalog-only P0-03B2 slice first. Each new grant requires an approved permission, exact role identity, and deployment-specific assignment scope. Production onboarding remains deferred under the existing owner ruling. The 115-check development-bootstrap gate remains the baseline; production provisioning requires its own verification without bootstrap. A single deployment-owned migration runner per database requires separate operational approval. **F-38 is OPEN.** Database integrity and deployment/rollback readiness are **BLOCKED**. Pilot and production remain **NO-GO**.

## P0-03A historical branch-settings compatibility on 4 December 2026

The owner approved a forward-only repair and the exact three-name timestamp exception. The migration at `1792402551257` is the one approved exception to chronological authoring. It runs after branch-settings creation and before reconciliation when both are pending. TypeORM can also append it to an already complete ledger. The loader now checks effective identities, rejects new collisions, protects the 57 recorded hashes and compares compiled discovery in CI.

**P0-03A bounded acceptance.** The original published historical upgrade passes on source and compiled TypeORM. The repair preserves data, ownership, permissions and previous migration entries. P0-03 historical replay is accepted in the measured matrix. Broader P0-03 and R04/R05/R09/R39 remain PARTIAL. F-20 is controlled under the exact legacy exception. F-12, F-17, F-19 and F-39 remain open. A migration-only database still lacks 20 permission keys. The historical permission down operation can remove pre-existing grants. [Verification and disposition](evidence/p003a-historical-compatibility-20261204/README.md)

**Next proposed bounded package.** Authorize P0-03B production permission provisioning with an owner-approved list of keys, role grants and tenant scope. Prove clean and historical production-style provisioning without dev bootstrap, idempotency, retention of existing grant IDs and controlled cross-tenant denials. Separately approve a single migration runner per database, with a deployment-level exclusive lease or equivalent and verified exclusion of application auto-migration during rollout. Both release gates remain BLOCKED. Pilot and production remain NO-GO.

## P0-03 migration replay and schema discipline on 4 December 2026

This section records the investigation checkpoint before P0-03A.

The owner accepted SEC-02 and ratified sharp 0.35.6 for the verified candidate. Its eight targeted advisory dispositions and the prior SEC-01 dispositions carry forward. F-46 remains OPEN, R35 remains PARTIAL, and SEC-02B and the remaining security packages remain required work. **Superseded 16 December 2026:** SEC-02B is CLOSED — BOUNDED LOCAL SCOPE; see §SEC-02B framework lifecycle below.

**P0-03 is PARTIAL.** Two clean source runs and one compiled run applied all 56 migrations. The source repeats were no-ops, and schema, ordered ledgers and permission invariants matched. The 115-check API gate passed. The first published branch-settings merge creates the canonical index as non-unique under the same effective migration identity later used for a unique index. Its historical upgrade fails at the reconciliation guard and rolls back. The pre-merge and corrected post-merge paths passed. [P0-03 evidence](evidence/p003-migration-replay-20261204/README.md)

**Finding dispositions.** F-20 preserves the exact three-name legacy group. Its internal operations are independent. The validated loader and immutable-manifest proposal is held out of the source checkpoint because historical upgrade acceptance failed. F-12, F-17 and F-19 remain open with catalog evidence. F-39 remains open with locking, concurrency and rollback evidence. Branch-settings permission reversion deletes a permission and mapping that predate the migration. The production permission census found 20 absent required keys on a migration-only database. [Schema, permission and rollback assessment](evidence/p003-migration-replay-20261204/README.md#h-revert-reapply-and-permission-rollback)

**Current release decision.** Database integrity and deployment/rollback readiness are **BLOCKED**. Pilot and production remain **NO-GO**. Authorize historical branch-settings upgrade remediation and an explicit rollback policy first. WP-02A loyalty idempotency and balance integrity remains the preferred next schema-dependent package after those decisions and separate authorization.

## SEC-02 frontend framework and native image dependency remediation on 4 December 2026

The owner accepted SEC-01 and authorized SEC-02 before P0-03. The candidate pins Next 15.5.29 and optional sharp 0.35.6, with the traced Linux x64 artifact verified against the signed libvips bundle. Eight targeted advisory IDs are absent from full and production audits. The SEC-01 parser and proxy dispositions remain remediated in the verified candidate. The API gate baseline remains **115**, with all checks passed.

The six historical browser detail failures remain open and separately classified. **F-46 remains OPEN**, **R35 remains PARTIAL**, the dependency-security fitness function remains **PARTIAL**, and dependency release remains **FAIL**. Pilot and production remain **NO-GO**. Recommend **P0-03 migration replay and schema discipline** next under separate authority. The remaining critical npm production issue is a Windows-specific cross-spawn path, which remains a release blocker if that hosting platform is selected. Confirm production deployment and artifact controls before release. [SEC-02 report](evidence/sec02-web-security-20261203/README.md) · [Browser follow-up](evidence/sec02-web-security-20261203/browser-disposition.md)

### SEC-02B framework lifecycle — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement: move to a supported Next.js release before release authorization or the end of maintenance on **31 January 2027**, whichever comes first; reconfirm the supported target at kickoff; verify React and Node compatibility, App Router rendering, cache and tenant boundaries, native tracing and platform compatibility, browser regression and the full HTTP API gate. [Next.js support policy](https://nextjs.org/support-policy)

**Disposition (16 December 2026).** Closed for bounded local scope on owner acceptance of independent PASS at `89ef93d234e93da86edbbddb8da0c8d2fb49d18c` (review at sealed candidate `40cdc337b0143da655753f286b632f8d97d85dcc`). Accepted target: Next 16.5.2, React/React-DOM 19.3.1, `@types/react` 19.3.4, `@types/react-dom` 19.3.0, `eslint-config-next` 16.5.2; sharp 0.35.6 unchanged. Accepted local commits: `0e6824e2` (B-01), `9195e887` (B-02), `5b1aa63f` (web upgrade), `18e855ad` (baseline remediation evidence), `40cdc337` (combined verification and sealed manifest), `89ef93d2` (independent review record). Evidence: [SEC-02B evidence](evidence/sec02b-20261216/README.md) · [Independent review](evidence/sec02b-20261216/independent-review.md) · manifest SHA-256 `00252d164550a1332ebedc808292d0f0a3a259a53e0d48454b86b17b5a5eaed0` (130/130 OK). Verification: root/web typecheck/lint, contracts/backend builds, web unit (nine suites, 83/83), production build, standalone smoke, gate spec 15/15, compiled HTTP gate 147/147 with unchanged inventory hash, real-PG integration 48/48 + reconciliation 12/12, browser 39/6/3 reconciled, audits/provenance, 68 unchanged migration hashes and preserved worktrees. Full backend hermetic Jest suite was not executed under SEC-02B; `scripts/api-gate.spec.ts` was the only hermetic backend spec run. This is an unexecuted verification limit, not a waiver; the full suite remains required for ordinary CI/PR/merge verification. Campaign ancestry is continuous from `integration/continuation-20261201` at `47dbd88f` (candidate branch clean, with six accepted implementation/evidence commits before this closure documentation commit); local integration is not performed and requires owner authorization. Outstanding obligations remain: six historical browser failures, three explicit fault-injection skips, regression/release gates incomplete, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, platform/artifact UNVERIFIED, custody/restoration PENDING; pilot and production **NO-GO**. Next eligible package: WP-10-proposed **SEC-03 bcrypt native-installation isolation** (distinct from completed SEC-03/SEC-03A authentication-lifecycle series), subject to separate owner authorization. **Post-closure integration (16 December 2026):** after root typecheck, root lint, web typecheck and the outstanding full backend hermetic Jest suite passed (EXIT 0; suites 160/40/200, tests 2072/675/2747 (pass/skip/total)), accepted closure `b6579f0a` was fast-forwarded locally onto `integration/continuation-20261201` from `47dbd88f`; no rebase, cherry-pick, conflict resolution, source change, remote push, main merge or deployment occurred. Sealed manifest 130/130 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-02B remains CLOSED — BOUNDED LOCAL SCOPE; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, platform/artifact UNVERIFIED, custody/restoration PENDING and pilot/production NO-GO carry forward unchanged. [Integration record](evidence/sec02b-integration-20261216/README.md) **Superseded 16 December 2026:** WP-10-proposed SEC-03 bcrypt native-installation isolation was assigned SEC-03B, completed and closed bounded local scope; see the SEC-03B section below.

### SEC-03B bcrypt native-installation isolation — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement (WP-10 SEC-03): prefer `bcrypt 5.1.1 → 6.0.0` to remove the bcrypt-associated `@mapbox/node-pre-gyp`/`tar` path; verify registry provenance, compatibility and installation behaviour; preserve password-hash compatibility, hashing rounds, authentication contracts, permissions and tenant isolation; run affected builds/tests, compiled HTTP gate, dependency-tree inspection and security audits; retain rollback and withholding. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (16 December 2026).** Closed for bounded local scope under owner authorization assigning SEC-03B (distinct from completed SEC-03/SEC-03A authentication lifecycle). Implementation `30a55c03eb5c1d949e22211b2412fb1cd0835e09` and evidence `f39c4a7083293281f884d4d377b3dd07497f3f13` on baseline `a6d8e39f` upgrade bcrypt to `6.0.0` with `node-gyp-build 4.8.4` and `node-addon-api 8.9.2`; remove `@mapbox/node-pre-gyp 1.0.11`, `tar 7.5.22`, the obsolete root tar override and 20 subtree lock entries; update the exact `allowScripts` entry; keep `@types/bcrypt ^5.0.2` and every other package version unchanged. Independent non-authoring review PASS recorded at `ae7677ea5b1ec808691c66274e1d03ab6f4241f3` on sealed manifest `docs/evidence/sec03b-bcrypt-20261216/reviewed-inputs.sha256` SHA-256 `7943a35ed3efad174e08489065d98503eff862422f8c98f8cb8b974e08a82a70` (82/82 OK). Verification: clean `npm ci` exit 0; root/web typecheck/lint exit 0; contracts/backend builds exit 0; affected hermetic Jest suites 17/6/23 (pass/skip/total), tests 268/63/331; real-PG/Redis integration suites 6/6 and tests 63/63 with 68 migrations each; compiled HTTP gate 147/147 with unchanged inventory hash; runtime historical `$2b$`/`$2a$` verification, cost 10 hashing, 72-byte boundary parity, glibc native load and bounded Alpine musl prebuild load; full audit 51 (37/12/2), production 18 (13/4/1), web production 2 (0/1/1), exit 1 each with `cross-spawn` and dev `handlebars` criticals remaining; 33 targeted tar/SEC-01/SEC-02 advisory IDs absent; 68/68 migration hashes unchanged; protected worktrees preserved. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-04 member upload parser** (`multer 2.3.0 → 2.5.0`), subject to separate owner authorization. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `73181fc0` was fast-forwarded locally onto `integration/continuation-20261201` from `a6d8e39f` (four SEC-03B commits; manifest 82/82 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec03b-integration-20261216/README.md) · [SEC-03B evidence](evidence/sec03b-bcrypt-20261216/README.md) · [Independent review](evidence/sec03b-bcrypt-20261216/independent-review.md) **Superseded 16 December 2026:** WP-10-proposed SEC-04 member upload parser completed and closed bounded local scope; see SEC-04 section below.

### SEC-04 member upload parser — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement (WP-10 SEC-04): update the existing `multer` override `2.3.0 → 2.5.0`; verify registry provenance, Nest interceptor/root-resolved memory storage, stream/error semantics, installed `@types/multer` alignment and limits; preserve upload contracts, authorization, tenant isolation, file validation, size/count limits and storage behavior; run affected builds/tests, compiled HTTP gate, dependency/security audits and bounded synthetic upload-security tests. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (16 December 2026).** Closed for bounded local scope under owner authorization. Implementation `b37efb876933be93ddb10efaed1c5ce9103e0f79` updates only the `multer` override `2.3.0 → 2.5.0` and lock delta (removes `concat-stream` subtree; `@types/multer 2.2.0` and all other versions unchanged). The baseline-vs-candidate probe found a compatibility regression (`LIMIT_UNEXPECTED_FILE` message changed in multer 2.5.0, causing Nest 10.4.22 to return 500 instead of 400); per the stop rule work halted and the failed probe was preserved. Owner decision approved a narrowly scoped application-owned correction: commit `a1c2e9674ff51ae071792805c5006b4f8cc6f794` adds a route-scoped `MulterUploadErrorFilter` using stable codes for established parser mappings, leaving unknown/new and non-Multer errors as server errors, plus a 20-test regression spec; no node_modules patch, Nest upgrade, fallback or unrelated refactor. Evidence `de05cd1d46bded917637851ecb153b8a64cc436a` records verification on sealed manifest `docs/evidence/sec04-multer-20261216/reviewed-inputs.sha256` SHA-256 `984f735a196d467fcb513f6f4e996a58116a54251b0d2abd9d6077aae2317385` (122/122 OK). Independent non-authoring review PASS recorded at `0e9e1b711bc811829af4ff21ee306388dcbb8781`. Verification: clean `npm ci` exit 0 (989 packages); root/web typecheck/lint exit 0; contracts/backend builds exit 0; affected hermetic Jest suites 10/3/13, tests 135/45/180; three real-PG member integration specs suites 3/3 and tests 45/45 with 68 migrations each; compiled HTTP gate 147/147 with unchanged inventory hash; upload security probe 11/11 after correction (baseline control 11/11, pre-correction candidate 10/11 preserved); full audit 50 (37/12/2), production 17 (13/3/1), web production 2 (0/1/1), exit 1 each, only `multer` removed, targeted IDs `GHSA-q7qp-rjg7-q26m` and `GHSA-3pph-fpjx-jg34` absent; 68/68 migration hashes unchanged; protected worktrees preserved. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, residual upload limits unchanged, platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-05 build and test patches** (`handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0`, `zod 4.6.5 → 4.6.6`), subject to separate owner authorization. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `7c01d6ce` was fast-forwarded locally onto `integration/continuation-20261201` from `feeb80a1` (five SEC-04 commits; manifest 122/122 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec04-integration-20261216/README.md) · [SEC-04 evidence](evidence/sec04-multer-20261216/README.md) · [Independent review](evidence/sec04-multer-20261216/independent-review.md) **Superseded 16 December 2026:** WP-10-proposed SEC-05 build and test patches completed and closed bounded local scope; see SEC-05 section below.

### SEC-05 build and test patches — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement (WP-10 SEC-05): under existing compatible parents, target `handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0` and `zod 4.6.5 → 4.6.6`; verify exact registry versions, provenance, advisory applicability, dependency reachability and compatibility before implementation; verify affected template generation, subprocess execution, source maps, WebSocket behavior and schema validation according to actual dependency usage; preserve runtime contracts, authentication and tenant isolation; run mandatory package gates, affected builds/tests, compiled HTTP gate and audits. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (16 December 2026).** Closed for bounded local scope under owner authorization against campaign baseline `2e9c9164`. Implementation `7a54a9af1223f8dc211be0d1cb30db974e39c963` (tree `526259ae9a6ecf092b58a35daef027245b46e6a5`) adds exact root overrides for the five approved targets and updates only those five lock entries; no other package version, source, schema or migration changed. Evidence `602f4ec557e26dbd990bd873bfe67065b51c9890` records verification on sealed manifest `docs/evidence/sec05-patches-20261216/reviewed-inputs.sha256` SHA-256 `0e934abab45301bb13d8ac33d30694a9283c1b52a97e427d8bae2fdb2a87449d` (111/111 OK). Independent non-authoring review PASS recorded at `7543a728df77c02675e9289d31c30bbb38c7e0ce`. Verification: clean `npm ci` exit 0 (989 packages; single hoisted copies; `npm audit signatures` exit 0, 987 verified signatures and 132 attestations); root/web typecheck/lint exit 0; contracts/backend builds exit 0 (build-info source fingerprint `sha256:4a617ce3…`, 445 source files, revision `7a54a9af1223`); full backend hermetic Jest exit 0 (suites 161/40/201, tests 2095/675/2770); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; dependency behavior probes baseline-vs-candidate pass; compiled HTTP gate 147/147 with unchanged inventory hash `aea98abf…`; browser 39/6/3 reconciled to accepted SEC-02B identities; full audit 46 (37 moderate/9 high/0 critical) vs baseline 50, production 17 (13/4/0, `foreground-child` propagation via residual cross-spawn) vs baseline 17, web production 1 (0/1/0) vs baseline 2, exit 1 each, targeted critical IDs `GHSA-ghv9-86vm-4v8m`, `GHSA-8r5x-fm3f-whwj`, `GHSA-p8wg-vrv2-v86f` and fixed target IDs absent; residual `GHSA-w3gc-668g-rf8f` (high, fixed upstream 7.1.1) remains on approved `cross-spawn 7.1.0`, no substitution authorized; 68/68 migration hashes unchanged; protected worktrees preserved. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, residual high advisory, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation (not implemented under SEC-05), platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, subject to separate owner authorization. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `2df6bdcd` was fast-forwarded locally onto `integration/continuation-20261201` from `2e9c9164` (four SEC-05 commits; manifest 111/111 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec05-integration-20261216/README.md) · [SEC-05 evidence](evidence/sec05-patches-20261216/README.md) · [Independent review](evidence/sec05-patches-20261216/independent-review.md) **Superseded 16 December 2026:** SEC-06 completed and closed bounded local scope; see SEC-06 section above.

### SEC-05A residual cross-spawn advisory — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement (WP-10 SEC-05A): preserve SEC-05 closure; upgrade `cross-spawn 7.1.0 → 7.1.1` after verifying registry provenance, compatibility and `GHSA-w3gc-668g-rf8f` disposition; verify affected subprocess behavior, dependency tree and audits; Windows paths remain UNVERIFIED unless exercised; no unrelated upgrades, schema/migration changes, remote push, main merge, production access or deployment. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (16 December 2026).** Closed for bounded local scope under owner authorization against campaign baseline `ef3bcd10`. Implementation `b51564027004ea8e069c5f8979245d4fbad0a86f` (tree `32ade5a7997c3ddb30cc5f8748dcedce84a240eb`) changes only the existing root override `cross-spawn 7.1.0 → 7.1.1` and its single lock entry; no other package version, source, schema or migration changed. Evidence `882b35d11a4f0b4af218c93d5562ced5c755addb` records verification on sealed manifest `docs/evidence/sec05a-patches-20261216/reviewed-inputs.sha256` SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189` (76/76 OK). Independent non-authoring review PASS recorded at `0945106ae391a328f1e060e300b7c93647a5f3aa`. Verification: clean `npm ci` exit 0 (989 packages; single hoisted `cross-spawn@7.1.1`; `npm audit signatures` exit 0, 987 signatures/132 attestations); root/web typecheck/lint exit 0; contracts/backend builds exit 0 (build-info source fingerprint `sha256:ffebfb3f…`, 445 source files, revision `b51564027004`); full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201, tests 675 skipped/2095 passed/2770; first canonical run hit two 5 s timeout suites under host load, preserved with 2/29 individual replay pass and no test changed); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; baseline-vs-candidate dependency probe identical (POSIX subprocess behavior; Windows paths UNVERIFIED); compiled HTTP gate 147/147 with unchanged inventory hash `aea98abf…`; browser evidence reused from accepted SEC-05 (39/6/3 reconciled; no new run); full audit 45 (37/8/0) vs baseline 46, production 15 (13/2/0) vs baseline 17, web production 0 (0/0/0) vs baseline 1, exit full 1/production 1/web production 0, `GHSA-w3gc-668g-rf8f` absent from all three and `cross-spawn`/`foreground-child` removed; 68/68 migration hashes unchanged; protected worktrees preserved. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation, Windows cross-spawn paths UNVERIFIED, platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, authorized 16 December 2026. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `4b40f7ce` was fast-forwarded locally onto `integration/continuation-20261201` from `ef3bcd10` (four SEC-05A commits; manifest 76/76 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec05a-integration-20261216/README.md) · [SEC-05A evidence](evidence/sec05a-patches-20261216/README.md) · [Independent review](evidence/sec05a-patches-20261216/independent-review.md) **Superseded 16 December 2026:** SEC-06 completed and closed bounded local scope; see SEC-06 section above.

### SEC-06 backend serializer and Swagger changes — CLOSED — BOUNDED LOCAL SCOPE (16 December 2026)

Requirement (WP-10 SEC-06 continuation under owner Option A): authorize a narrowly scoped override of `@nestjs/swagger`'s nested `js-yaml` dependency from `4.1.0` to `4.3.2`, preserving the verified `qs@6.16.1` remediation; verify registry metadata, advisory remediation, lock resolution, YAML/OpenAPI behavior and compatibility, Swagger initialization/application startup, builds/checks, compiled HTTP gate, migration integrity, preservation and cleanup; stop on any mandatory stop condition; no Nest major upgrade, global `js-yaml` override, unrelated dependency upgrade or forced audit fix. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (16 December 2026).** Closed for bounded local scope under owner Option A authorization against accepted campaign baseline `60f8f5082dac7536d6560b67e50b2550b5cc62aa` (candidate baseline `98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0`). Owner decision recorded before implementation at `38ade2328f54bbdcc58253cf51de5309e7c9d044`. Implementation `ef8cbc07edb510b0d914d9b53958daeb766f7050` (tree `697c9ca7dead2d3b519e8c7b90bd7e422dd8d08f`) adds only the nested root override `@nestjs/swagger: { js-yaml: "4.3.2" }` and removes the stale nested `js-yaml@4.1.0` lock entry (top-level `js-yaml@4.3.2` `dev` flag removed); `qs@6.16.1`, Nest `10.4.22` packages and every other package version are unchanged. Evidence `369437403e105c469c8ae70a50dc686f3f01482c` records verification on sealed manifest `docs/evidence/sec06-serializer-override-20261216/reviewed-inputs.sha256` SHA-256 `a5ca72b8ce32f8931fbf2bd13c4f9ef6def06303b2b634f843bb4a9c64cfd01f` (100/100 OK). Independent non-authoring review PASS recorded at `4824bff99e407b18176102fec039c9e00e4aeaa3`. Verification: clean `npm ci` exit 0 (988 packages; single top-level `js-yaml@4.3.2`; nested 4.1.0 removed; `npm audit signatures` exit 0, 986 signatures/132 attestations); registry/OSV/parent checks pass (47 Nest 10-compatible Swagger versions pin 4.1.0; all five js-yaml advisories fixed by 4.3.2); root/web typecheck/lint exit 0; contracts/backend builds exit 0 (build-info source fingerprint `sha256:7d189bb1…`, 445 source files, revision `ef8cbc07edb5`); full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201, tests 675 skipped/2095 passed/2770); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; js-yaml and OpenAPI probes pass (identical controls/malformed/dump behavior, hostile prototype-pollution and merge-budget inputs neutralized, JSON/YAML semantic equivalence with 5 schemas/5 refs/4 endpoints/identical security declarations); compiled HTTP gate 147/147 with unchanged inventory hash `aea98abf…`; browser evidence reused from accepted SEC-05 (39/6/3 reconciled; no new run); full audit 40 (33/7/0) vs baseline 41 (removed `js-yaml`; all five target IDs absent; `@nestjs/swagger` remains only via `@nestjs/core`), production 10 (9/1/0) vs baseline 11, web production 0, exit full 1/production 1/web production 0; 68/68 migration hashes unchanged; protected worktrees preserved. Dependency override exception and removal criteria are recorded in the package README §6. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation, platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-07 Nest major migration**, subject to separate owner authorization; SEC-05A is not reopened. [SEC-06 evidence](evidence/sec06-serializer-override-20261216/README.md) · [Independent review](evidence/sec06-serializer-override-20261216/independent-review.md) **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `ea8ac3bc` was fast-forwarded locally onto `integration/continuation-20261201` from `60f8f508` (seven SEC-06 commits; manifest 100/100 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec06-serializer-integration-20261216/README.md) **Superseded 17 December 2026:** SEC-07 Nest major migration completed and closed bounded local scope, retiring the scoped Swagger/js-yaml override under removal criterion (b); see SEC-07 section below.

### SEC-07 Nest major migration — CLOSED — BOUNDED LOCAL SCOPE (17 December 2026)

Requirement (WP-10 SEC-07): migrate Nest 10.4.22 to the smallest coherent supported Nest 11 target; verify registry metadata, official guidance, advisory applicability, peers, runtime and repository usage; upgrade necessary Nest companions/platform dependencies; apply only directly attributable application compatibility corrections and test corrections preserving assertions; remove overrides only where the replacement graph demonstrably resolves the original advisory and preserves behavior; preserve SEC-05A cross-spawn and SEC-06 qs/js-yaml outcomes; verify clean install/provenance/graph, audits, typecheck/lint/builds, lifecycle, full hermetic and web tests/smoke, compiled HTTP gate 147/147, contracts/security/tenant/financial/DI/upload/OpenAPI/YAML/qs/browser/integration coverage; stop on any mandatory stop condition. [Approved plan](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

**Disposition (17 December 2026).** Closed for bounded local scope under owner authorization of 17 December 2026 against accepted campaign baseline `4987e4fd1d2600bf8e024e1a9c5f8047a5249835` (tree `c7f34f6ea7459bc9e6ca319d5ffa4560a3422dba`). Implementation `32021477b2edc446abd7aac6be61102b2d34c31e` (tree `bb267671761a1ddd0d4d4369f50e9bfd9c5ffd10`) targets Nest 11.2.14 with companions `@nestjs/config 4.0.4`, `@nestjs/cache-manager 3.1.3`, `cache-manager 6.4.3`, `keyv 5.6.0`, `@nestjs/jwt 11.0.2`, `@nestjs/schedule 5.0.1`, `@nestjs/swagger 11.4.8` (nested `js-yaml 5.5.0`), `@nestjs/typeorm 11.0.3`, platform `express 5.2.1`, `body-parser 2.4.0`, `multer 2.5.0`, `path-to-regexp 8.4.2`; `qs 6.16.1` and `cross-spawn 7.1.1` preserved. Retired overrides `body-parser`, `multer` and scoped `@nestjs/swagger → js-yaml` under SEC-06 removal criterion (b) (parent resolves fixed 5.5.0, OSV clean, dump and OpenAPI YAML byte-identical); source compatibility corrections cover cache-manager 6 `KeyvAdapter` construction/client access, Express `query parser=extended`, JWT `expiresIn` type narrowing and the route-scoped multer transformed-exception reverse mapping table. Evidence `071c014245f55dc2ad87a66593198a06c0fd8ece` records verification on sealed manifest `docs/evidence/sec07-nest-major-20261217/reviewed-inputs.sha256` SHA-256 `a8a9c18ead37dda936182e3124c1f5d10048222002a3b9b725eef6564e2c89ac` (256/256 OK). Independent non-authoring review PASS recorded at `8475e0758fa9c5f8964145dae7ddc7c65debb236`. Verification: clean `npm ci` exit 0 (961 packages; `npm audit signatures` exit 0, 959 signatures/136 attestations; `npm ls` exit 0); root/web typecheck/lint exit 0; contracts/backend builds exit 0 (build-info revision `32021477b2ed`, source fingerprint `sha256:b835c8cf…`, 445 files); full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2112 passed/2787); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; express/OpenAPI/js-yaml/qs baseline-vs-candidate probes identical (OpenAPI document/YAML SHA-256 unchanged, 5 schemas/5 refs/4 endpoints/security identical; js-yaml hostile inputs neutralized); upload error contract 5 established cases identical, upload security 11/11 both pins; compiled HTTP gate 147/147 (0 failed, 0 skipped) with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, webhook checks `wh-01`..`wh-08`/`wh-sec01-01` pass; browser fresh 39 passed/6 failed/3 skipped equal accepted SEC-05/SEC-02B identities with 0 occurrences of 429; real-PG/Redis integration 10/13 cases 130 tests passing, outbox corrected replay 4/4, runtime settlement/reconciliation 12/12, two pre-existing stale 65-migration fixture specs (`manual_settlement` 30, `webhook_event_lease` 21) fail identically on baseline control and are reported, not suppressed; audits exit full 1/production 1/web production 0 with full 33 (26 moderate/7 high/0 critical) vs baseline 40, production 4 (3/1/0) vs baseline 10, web production 0 vs baseline 0, removed 7 `@nestjs/*` entries full/6 production, all 12 target advisory IDs absent; 68/68 migration hashes unchanged (digest `a159e1da…`); protected worktrees preserved. Recorded compatibility exceptions: framework multipart `DEFAULT_PARTS_LIMIT=1000` (>1000 parts returns 400 `Too many parts` where baseline returned 201; no application limit policy added), Express 5 query parser corrected to `extended`, cache-manager 6/KeyvAdapter bridge with deprecated `cache-manager-redis-yet` and nested unused 5.7.6 copy, and multer message-prefix reverse mapping pinned to platform-express 11.2.14/multer 2.5.0; removal criteria in package README §6. **F-46 remains OPEN**, **R35 remains PARTIAL**, dependency-security release remains **FAIL**; six browser failures, three explicit fault-injection skips, SEC-04 residual upload `fileSize`/`fields`/`parts` limits, platform/artifact UNVERIFIED and custody/restoration PENDING carry forward; pilot and production remain **NO-GO**. Next eligible package: WP-10-proposed **SEC-08 glob-family tooling and ORM release compatibility**, subject to separate owner authorization. [SEC-07 evidence](evidence/sec07-nest-major-20261217/README.md) · [Independent review](evidence/sec07-nest-major-20261217/independent-review.md) **Post-closure integration (17 December 2026):** after mandatory package gates and independent PASS, closure commit `7447dd2a` was fast-forwarded locally onto `integration/continuation-20261201` from `4987e4fd` (four SEC-07 commits; manifest 256/256 OK, migrations 68/68 unchanged, protected worktrees preserved); no source change, remote push, main merge or deployment occurred. [Integration record](evidence/sec07-nest-integration-20261217/README.md)

## SEC-01 API ingress dependency remediation on 3 December 2026

The owner accepted WP-10 and authorized SEC-01 before P0-03. SEC-01 resolves `body-parser@1.20.9` along the Nest and Express paths and `proxy-addr@2.0.8` under the existing Express range. Both targeted advisory IDs are absent from the candidate audits. JSON and URL-encoded request bodies use the existing Nest parser settings with inbound inflation disabled. Stripe verification uses exact request bytes. The API defaults to no proxy trust, and deployment topology requires owner approval.

All 111 previous HTTP gate checks passed with four additions, setting the campaign baseline to **115**. The combined dependency-security fitness function remains **PARTIAL** and the release gate remains **FAIL**. **F-46 is OPEN**, **R35 is PARTIAL**, and pilot and production remain **NO-GO**. Recommend **SEC-02 before P0-03** given the critical/high frontend production dependency paths. SEC-02 and P0-03 require separate authorization. [SEC-01 evidence](evidence/sec01-api-ingress-20261203/README.md)

### SEC-08 glob-family tooling and ORM release compatibility on 17 December 2026

**Disposition.** Closed for bounded local scope following independent non-authoring PASS. The package removed the remaining high npm audit findings and all production audit entries. TypeORM stays on 0.3.31 with a verified, scoped child override. The real PostgreSQL comparison showed physical schema equality and preserved all 68 published migrations. The separate historical finance fixture correction passed all 51 original cases and three existing optional cases on both pins. The current 147 HTTP check identities are preserved. [Closure and evidence](EXECUTION-STATE.md#sec-08-glob-family-and-orm-compatibility-closure-on-17-december-2026)

**Next proposed security scope.** Seek separate authorization for the outstanding application upload `fileSize`, `fields` and `parts` policy. Shared CI historical-fixture provisioning, platform and actual artifact evidence, custody and independent restoration remain open. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO.

### SEC-04 residual route-specific upload limits on 17 December 2026

**Disposition.** Closed for bounded local scope following independent PASS. The member document route enforces the owner-approved 10 MiB file, 10 non-file field, and 20 multipart part limits, retaining the single file and error contract. The 20-part route policy supersedes SEC-07's framework fallback on this route. The compiled gate inventory, all 68 migration hashes, protected worktrees and the zero-production-audit result were preserved. [Closure](EXECUTION-STATE.md#sec-04-member-document-upload-limit-closure-on-17-december-2026)

## WP-10 production dependency security assessment on 3 December 2026

The owner accepted WP-09 as a completed bounded package and set the expected HTTP API gate baseline to 111 checks. The security assessment and planning authority for WP-10 is fulfilled. The existing tenant-security, measurement, authentication and organization-lifecycle decisions remain in their recorded scopes.

**F-46 remains OPEN.** On the shared npm lock, full and omit-dev audits report 33 and 21 affected package entries, with 55 and 47 deduplicated advisory IDs on the respective dependency graphs. The affected API ingress parser is statically confirmed reachable before authentication. Critical Next.js image-processing and proxy-trust exposures are conditional on deployment. Actual release artifacts, base-image scan and SBOM remain unverified. [WP-10 assessment](evidence/wp10-dependency-security-20261203/README.md) · [Advisory register](evidence/wp10-dependency-security-20261203/register.md)

**Proposed next sequence.** SEC-01 targeted API ingress dependency remediation takes priority over P0-03 migration replay because of the shared-service availability exposure. SEC-02 tracks Next and sharp remediation before pilot. SEC-03 through SEC-08 track native, upload, toolchain and framework work. Each implementation package requires separate owner authority, scoped regression and all 111 existing HTTP API checks. P0-03 stays queued. Pilot and production remain **NO-GO**. [Remediation packages and CI proposals](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md) **Post-SEC-03B status (16 December 2026):** SEC-03B is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-04 member upload parser, subject to separate owner authorization. **Post-SEC-04 status (16 December 2026):** SEC-04 is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-05 build and test patches, subject to separate owner authorization. **Post-SEC-05 status (16 December 2026):** SEC-05 is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-06 targeted backend serializer and Swagger changes, subject to separate owner authorization. **Post-SEC-05A status (16 December 2026):** SEC-05A is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-06 targeted backend serializer and Swagger changes, authorized for bounded local execution on 16 December 2026. **Post-SEC-06 status (16 December 2026):** SEC-06 is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-07 Nest major migration, subject to separate owner authorization. **Post-SEC-07 status (17 December 2026):** SEC-07 is CLOSED — BOUNDED LOCAL SCOPE; remaining dependency work starts with SEC-08 glob-family tooling and ORM release compatibility, subject to separate owner authorization.

## WP-09 tenant resource ownership and authorization

The owner accepted the bounded WP-03A frontend package and authorized WP-09. It is the campaign label for F-10, the F-35 member-context residual and settled P2-07 ownership and attribution changes, with P0-05 authorization regression verification. It covers the member document and consent surfaces within the existing member and storage work. The endpoint inventory, per-facet decisions and evidence are kept together in the package checkpoint. [WP-09 evidence](evidence/wp09-tenant-ownership-20261203/README.md).

The 103 baseline HTTP gate IDs are retained. Eight additions exercise malformed auth-only context, route/header precedence, owned document and consent operations, foreign parent/child IDs, measurement recorder attribution and inactive membership/role/permission behavior. The tenant-security and API/frontend integration gates remain PARTIAL. OD-02, OD-03, P2-07 D-03/E-8, and the deferred production controls remain outside the package.

## WP-03A closure addendum on 3 December 2026

The owner accepted the implementation checkpoint provisionally and authorized verification and remediation of mutation side effects, concurrent logout/login, ABA request binding, and browser transitions. The closure evidence records the scope, regressions and release limitations. The recommended next major package is foreign-member ownership and tenant authorization, then production dependency security assessment and P0-03 migration replay. Those packages require separate execution authority. [WP-03A closure report](evidence/wp03a-closure-20261203/README.md)

## Architecture conformance and implementation maturity program (added 2 December 2026)

This campaign also executes the owner's Architecture Conformance and Implementation Maturity Program. The program extends this campaign; it does not replace it and does not redesign the architecture. The approved stack (NestJS modular monolith, Next.js, PostgreSQL/TypeORM, Redis, domain modules, REST contracts, transactional outbox/inbox, application-layer tenant isolation, planned RabbitMQ, planned C#/SQLite offline edge) and every campaign boundary remain unchanged. Current-release requirements are distinguished from planned and approved-deferred capabilities; a deferred capability is not an implementation defect.

### Maturity scale

| Level | Meaning | Evidence required |
|---|---|---|
| L0 | DESIGNED — requirements and architecture documented | approved design document |
| L1 | IMPLEMENTED — source code and required interfaces exist | source paths and module wiring |
| L2 | COMPONENT VERIFIED — unit tests, builds and static checks pass | executed typecheck/lint and the relevant hermetic suites |
| L3 | INTEGRATION VERIFIED — real database, API, infrastructure and cross-module behavior verified | executed real-PostgreSQL suites and/or the HTTP gate, with command and result |
| L4 | PRODUCTION READY — security, reliability, concurrency, monitoring, performance and recovery verified | L3 plus production-readiness evidence for every criterion |
| L5 | PRODUCTION PROVEN — supported by actual monitored production operation | production telemetry; unavailable to this campaign |

Rules: no level is assigned without supporting evidence. A passing compilation or a mocked unit test is not production-readiness evidence. An approved deferred requirement (RLS, the RabbitMQ broker, the C#/SQLite edge, Phases 4-7) is not a defect. L4 and L5 cannot be claimed from disposable local infrastructure.

### Conformance matrix

The matrix is maintained in this plan. Each row records: identifier; original document and section; approval status; applicable phase and task IDs; source and migration references; existing automated tests; verification evidence tagged MEASURED (this checkpoint), REPORTED (named prior document), INFERRED or UNKNOWN; implementation gap; security and operational risk; required remediation; and current maturity. Checkpoint status and release-gate results are recorded in `EXECUTION-STATE.md`. The baseline matrix is recorded from the 2 December 2026 checkpoint evidence below.

Evidence is anchored to the verified WP-01 source commit `e0d2ea88` on `integration/continuation-20261201` (code tree `6c234152`); earlier checkpoint evidence was captured at `9963bf4a`, and the documentation chain begins at `3cac00d3`. WP-01 raw evidence is in `docs/evidence/wp01-20261203/`. Verification executed after the inventory pass (P0-06 real-DB lease, DEF-15 real-Redis, members 30/30) is tagged [M] in the rows it changes.

Evidence tags in the matrix: **[M]** measured this checkpoint, **[R]** reported in a named prior document and not re-executed, **[I]** inferred, **[U]** unknown. Level is the highest level supported by the cited evidence, not a target.

#### Current-release requirements

| ID | Requirement and source | Approval | Phase / task | Implementation | Tests and verification | Gap and risk | Remediation | Level |
|---|---|---|---|---|---|---|---|---|
| R01 | One NestJS modular monolith with bounded-context modules and one-directional cross-module dependencies (architecture.md §Module Structure, ADR; domain-map.md §Context Map) | Design intent; no owner decision | cross-cutting | `src/app.module.ts` wires 13 domain modules plus shared; 40 controllers, 55 services, 78 entities [M] | `app.boot.spec.ts`, 7 module specs; full suite 145/146 executed suites green with one load-induced timeout that re-ran 10/10; HTTP gate boots the real app 103/103 [M] | No dependency-direction or circular-import check; `ai` and `loyalty` ship but are absent from the architecture/domain-map context lists [M] | Add a jest/eslint import fitness check; reconcile the context lists | L2, L3 wiring |
| R02 | Each bounded context owns its tables and publishes only its declared events (architecture.md ADR; domain-map.md §Module Ownership Matrix) | Design intent | cross-cutting | 13 module directories, explicit Nest imports, 78 entities [M] | `app.boot` wiring assertions and module specs; no cross-ownership assertion [M] | No automated forbidden-cross-domain-write or table-ownership check; Finance and Attendance export TypeOrmModule; AI reads five foreign entities directly [M] | Add a fitness function reusing jest; route AI reads through owning services or a documented read model | L1 convention |
| R03 | Domain state machines for Membership, Payment, Invoice, Lead, PT Session and Attendance (domain-map.md §State Machines) | Design intent | cross-cutting | Status enums, constants and guarded transitions in memberships, finance, crm and pt [M] | Unit specs; live gate membership-05..14, finance-01..11, crm-01..13, pt-01..03 [M] | PT clawback and payout money paths are mock-only; no PT real-DB spec [R] | Add a PT real-DB integration spec | L2, L3 membership/finance/CRM |
| R04 | UUID v4 primary keys, per-organization bigint `local_id`, explicit foreign keys and timestamps (database-plan.md §Conventions) | Design intent | 0 | Entities plus 72 local migrations (71-file pre-F-19 baseline plus 1798000000009). Schema synchronization disabled [M] | Clean and historical source and compiled replay; member identifier/profile FKs, tenant-settings unique/FK and F-19 branch-settings composite tenant FKs verified locally in bounded scope (WP-05 integrations 22–25 December 2026) [M] | Identity email uniqueness (F-12b) remains [M]; broader constraint remediation remains separate [M] | Separate scoped identity-email uniqueness package requiring authoritative policy decisions | L3 exercised, PARTIAL |
| R05 | Schema changes are migration-only and backward compatible (database-plan.md §Database Migration Strategy) | Design intent | 0, P0-03, P0-03A/B2 | `synchronize` false in `app.module.ts` and `data-source.ts`. 58 migration identities and a published-content manifest [M] | Clean and historical paths including `3451ad8a` and the complete previous ledger passed. CI checks compiled discovery [M] | Forward-only repair, permission down defect and zero-downtime rollout uncertainty | Approve operational serialization, rollout and rollback design | L3 historical replay verified, PARTIAL overall |
| R06 | Redis caching and coordination; a Redis outage degrades to cache-aside PostgreSQL reads with backoff and cache warming (architecture.md §Failure Mode Matrix; task-backlog P0-07) | Design intent; P0-07 has no ruling or completion status | 0, P0-07 | Bounded cache calls, `CacheUnavailableError` and the 503 filter exist for the DEF-15/O1 paths [M]; no cache-aside PostgreSQL fallback, exponential backoff or cache warming found [M] | Cache filter 10/10 [M]; DEF-15 real-Redis 9/9 with db15 clean [M] | P0-07 degradation is absent, and the bounded-call infrastructure must not be mistaken for it; auth reads fail closed and throttling fails open by ruling [M/R] | Owner decision on P0-07 scope or an approved deferral; no change authorized | L1 for P0-07; L3 for the bounded-call subset |
| R07 | Authenticated identity, authorized organization, permission and scoped service/data operations | P0-05-D1 and WP-09 | Cross-cutting | Verified guard identity enters request tenant context. Document, consent and measurement services establish parent ownership [M] | P0-05 real PostgreSQL, WP-09 side-effect checks and SEC-03 active identity and P0-03B2 authorization invariance [M] | Auth-only exceptions, F-47, OD-02, OD-03 and general cross-module coverage remain | Scope future checks by resource and preserve the exact membership and permission refusals | L3 for exercised paths |
| R09 | Tenant-scoped tables and ownership predicates bind resources to the authorized organization | Architecture and database plan | Cross-cutting | Selected member child rows and document associations are scoped by organization and parent; F-19 branch-settings and history composite tenant foreign keys added locally [M] | P0-03A retained settings and history tenant ownership; F-19 catalog, same-tenant inserts, cross-tenant/missing-parent rejection, NULL and delete/update restrictions and invalid-data rollback passed for both child tables (WP-05, 25 December 2026) [M]; WP-09 and P0-05 PostgreSQL regressions and HTTP 115/115 passed [M] | Broader tenant-FK policy and gaps beyond branch-settings/history remain; broader ownership and legacy data coverage remain partial | Retain scoped checks and settle broader tenant constraint policy | L3 exercised, PARTIAL |
| R10 | Membership validation runs before permission evaluation on tenant routes with the exact 403 tenant-access message (P0-05-D1, 2026-11-04) | Owner decision | 0 | `permissions.guard.ts` membership gate then `hasOrganizationPermission` [M] | Real PostgreSQL, gate ten-02 and P0-03B2 before/after non-member refusal [M] | None found | Keep ten-02 pinned | L3 |
| R11 | `hasOrganizationPermission` requires active organization, active membership, active role and active permission (P0-05-D2, 2026-11-04) | Owner decision | 0 | `identity.service.ts` organization-activity gate and active-only membership, role and permission [M] | Real PostgreSQL, gate ten-06 and P0-03B2 before/after active membership, role and permission denial [M] | None found | Keep the real-DB spec | L3 |
| R12 | Thirteen JWT-protected routes remain authentication-only: five self-service auth routes and eight member routes (P0-05-A-1, 2026-11-04) | Owner decision | 0 | Routes carry no `@RequirePermissions` [M] | Guard spec, gate auth and MFA checks, documented residual risk [M/R] | Accepted residual risk M2: eight member routes have no permission-level authorization [R] | Deferred by decision; no action unless the owner revisits | L3 contract, risk accepted |
| R13 | The four `v1/organizations` catalog routes stay system-wide under `organization:*` permissions (P0-05-C-1) | Owner decision | 0 | `organizations.controller.ts` four decorated routes [M] | Controller spec and gate. Tenant owner and globally assigned owner remain denied without an approved catalog grant [M] | Platform role identities and grants pending | Preserve C-1; review each global grant | L3 for measured paths |
| R14 | JWT access tokens 15 minutes, refresh 7 days rotating, with revocation (security-plan.md §Authentication and Session Management) | Design intent | 0 | `auth.service.ts` and `jwt-secret.ts` TTL normalization [M] | Auth specs; gate auth-01..08 [M] | Shipped defaults are 3600 s in code and `.env.example`, not 15 minutes; RegisterDto enforces 8 characters where the security plan states 12; no password reset/change route exists; sliding-window rotation not proven [M/U] | Owner decisions on TTL and password policy; verify rotation | L2, L3 flow |
| R15 | Blacklist reads fail closed and are bounded; a Redis outage answers 503, not 401 (O1; DEF-15) | Owner ruling | 0 | `jwt-auth.guard.ts` bounded read; `ServiceUnavailableRetryFilter` [M] | Cache filter 10/10 [M]; DEF-15 real-Redis spec 9/9, guard answers 503 in 513 ms, Redis db15 0 before and after [M] | Local `JWT_SECRET` export still reproduces a false 401 (DEF-24) [R] | Keep DEF-15 in the final gate without `JWT_SECRET` | L3 |
| R16 | TOTP MFA; authenticated MFA routes throttled per user; mfa-enable requires re-authentication (DEF-07, DEF-20, DEF-22, DEF-23) | Owner rulings | 0 | `mfa.service.ts`, throttle decorators, re-auth on enable [M] | Gate auth-07 and auth-08; MFA specs [M] | DEF-23 (unthrottled authenticated mfa-verify oracle) remains open per the backlog [R] | Owner decision on the DEF-23 follow-up | L3 shipped flows, DEF-23 risk |
| R17 | RBAC uses resource/action permissions and active organization, membership, role and permission where required | P0-05-D1/D2 | 0 | Existing guards and P0-03B2 migration-only catalog [M] | P0-03B2 before/after role preservation and SEC-03 active identity, unchanged scope and real PostgreSQL [M] | F-38 grants, F-47 stale access, OD-02 and OD-03 remain open | Preserve exact refusal and scope contracts | L3 for exercised paths; PARTIAL overall |
| R18 | Rate-limit the unauthenticated endpoints per IP at the documented ceilings (owner ruling Q9; DEF-07) | Owner ruling; fail-open ruling Q11 | cross-cutting | `ThrottlingModule` with Redis-backed `RedisThrottlerStorage` and a single `EVAL` counter; environment-configured limits [M] | Gate auth-04..06, auth-08 and wh-08; throttle coverage specs in the full suite [M] | Throttling fails open while Redis is unreachable (owner ruling Q11); the exposure window is accepted but not quantified [R] | Record the fail-open limitation; no change authorized | L3 |
| R19 | URL versioning `/v1`; breaking changes require a major version (api-plan.md §REST Versioning Policy) | Design intent | cross-cutting | Controllers carry `v1` prefixes [M] | Gate exercises the v1 surface, 103 checks [M] | No automated API-contract compatibility check; the documented Problem Details, cursor pagination, Zod validation and Idempotency-Key conventions are not the shipped behavior [M] | Rule whether `api-plan.md` is target or contract; add a compatibility check | L2, L3 exercised |
| R20 | Every route authenticated unless `@Public`; PII and financial data redacted in logs and responses (api-plan.md §Security; security-plan.md) | Design intent | cross-cutting | Global `JwtAuthGuard` and `PermissionsGuard`; three `@Public` groups [M] | Gate auth-02 and auth-03 unauthenticated 401; full suite [M] | No general PII or log redaction found by grep; response DTO exposure not audited [M/U] | Logging-redaction review; owner decision on scope | L2, redaction UNKNOWN |
| R21 | Common event envelope with eventId, type, version, organizationId, occurredAt, correlationId and payload (event-contracts.md §Envelope Schema) | Design intent | 0 | `packages/contracts` envelope, `outbox.service` mirror, domain constants [M] | `contracts.spec.ts`; outbox specs; gate asserts outbox rows on membership and loyalty paths [M] | Three-way lockstep is manual; no schema-compatibility check [M] | Add a contract-compatibility fitness check | L2 |
| R22 | Backward-compatible event evolution; breaking changes require a new version (event-contracts.md §Event Versioning and Evolution) | Design intent | cross-cutting | Version carried on every event; `pt` bakes the version into names [M] | No automated compatibility check; `contracts.spec` checks the entry point only [M] | Only membership has a three-way lockstep test; Workouts emits eventType `WorkoutPlanAssigned.v1` with version `1`, matching neither the constant map nor the naming convention [M] | Add per-domain lockstep tests; fix the Workouts emission | L1 |
| R23 | Events are written to `shared.outbox` in the same transaction as the domain write; a poller claims, dispatches and marks processed (event-contracts.md §Outbox Pattern; P0-06) | Design intent | 0, P0-06 | `outbox.service.saveEventEnvelope(manager)` and `OutboxPoller` [M]; atomic claim and lease-scoped finalization integrated at `e0d2ea88` [M] | Outbox specs; gate membership-06/10 assert outbox rows; members real-DB rollback 30/30 [M]; WP-01 focused hermetic 3 suites / 24 tests, real-DB lease 1 suite / 4 tests, API gate 103/103, all EXIT=0 [M] | Claim/finalization and five F-09 producer transactions are verified. A source census found all 44 envelope calls supply a transaction manager. Shared inbox remains unwired and broader guarantees need distinct evidence [M] | Retain the five-path rollback and lease checks; verify remaining producer and consumer scope | L3 claim/finalization; L2 transactional producers |
| R24 | Consumers skip duplicate effects durably (event-contracts.md §Inbox Pattern; P0-06; D4) | Design intent, D4 approved | 0, P0-06, WP-02A | Loyalty-specific receipt and delivery aliases commit with ledger and outbox. The shared inbox is still scaffolded. | Real PostgreSQL replay, concurrent duplicate, alias conflict, failed transaction and lease-expiry checks passed. | Verify adoption beyond loyalty. Shared inbox arbitration and broader contract drift remain open. | PARTIAL overall, verified for live loyalty |
| R27 | Workers share a base that prevents overlapping ticks, default to off and take cadence from configuration (architecture; CLAUDE.md) | Design intent | cross-cutting | `BackgroundWorker`, `SchedulerRegistry` registration, `worker-config` [M] | Worker specs; gate wh-06 and wh-07 drive the real webhook worker end to end [M] | No crash, restart or concurrency end-to-end proof; payment retry can duplicate an external charge when two instances select the same pending payment; DEF-12 residual race [M/R] | Atomically claim retry rows before charging; add recovery tests; DEF-12 ruling | L2, L3 partial |
| R29 | Financially accurate read model for outstanding balances and revenue (architecture; finance module) | Design intent | 3 | `LedgerService` over three plain `V_FINANCE_*` views; status lists from `finance.constants` [M] | Finance specs; gate fin-08 revenue summary [M] | Views are plain, not materialized (accepted); no reconciliation against ledger detail [U] | Consider a reconciliation test | L3 |
| R30 | Concurrency: advisory locks for renewal, idempotency keys for payments, ON CONFLICT for final batches (architecture; P2-08) | Design intent | cross-cutting, P2-08 | Advisory locks, idempotency keys and ON CONFLICT in services [M] | Gate membership-06 and membership-10 idempotent replay; loyalty-05 replay; wh-05 replay [M] | P2-08 account creation select/insert race and unserialized accrual caps [R] | P2-08 concurrency fix and real-DB proof | L2, L3 partial |
| R31 | Discounts are applied before tax in a fixed ordering and the applied tax rate is recorded (CLAUDE.md; phase3-scoping) | Owner ruling, fixed ordering | 3 | Membership discounts and invoice discount snapshot [M] | Unit specs; real-DB discount specs exist but were not run this checkpoint [R] | Current-tree real-DB discount evidence not rerun [M] | Run the discount integration specs at the final gate | L2, L3 reported |
| R32 | Log all tenant data changes with who, what, when and a diff; audit logs are tamper-evident and append-only (security-plan.md §Compliance and Auditing) | Design intent | 0 | Only branch-settings history and AI audit events found; no general audit log [M] | Branch-settings history and AI audit specs [M] | General tenant-change audit trail absent; branch-settings history can record a false change when a field is omitted and is written non-atomically [M] | Owner decision on a general audit log; fix the branch-settings diff | L1 |
| R33 | Access tokens in memory or HttpOnly cookies, refresh tokens in encrypted storage, and tenant cache cleared on session end (security-plan.md and DEF-17) | Design intent, DEF-17 partial | cross-cutting | WP-03A binds cache, query and mutation effects, HTTP work and logout completion to the owning browser context [M]. Tokens remain in localStorage [M] | Focused lifecycle and mutation checks, five behavioral controls, and 11 intercepted Chromium journeys [M] | F-13 and broader F-43 remain open. CSP/SRI and full-stack browser integration remain unverified | Separate owner-gated WP-03B and integration closeout | L2 cache isolation, L1 token storage |
| R35 | CI/CD: lint/typecheck, unit, integration, contract, security scan, Docker build, migration validation, deploy and smoke (architecture.md §CI/CD Pipeline; security-plan.md §Application Security; owner decision D15) | Design intent; D15 approved 2026-10-01 | 0, P0-09, WP-10 | Root, web and integration jobs plus main-only Docker build [M] | WP-09 gate 111/111. WP-10 full and production advisory audits and static dependency/artifact review [M] | No enforced dependency review, security gate, image scan, SBOM or staging/production release evidence. F-46 open | Pilot API and web fixes, artifact verification and proposed dependency CI under separate authority | PARTIAL, L3 existing API gate |
| R37 | Distributed tracing, structured request logs with user and organization, alerting (api-plan.md §Monitoring; security-plan.md) | Design intent | 0 | pino logger, Sentry and health endpoint [M] | Health specs; full suite; gate health checks [M] | No OpenTelemetry, metrics, alerting or dependency-checking readiness probe; health can return ok while PostgreSQL and Redis are down [M] | Owner decision on observability scope | L1, L2 logging |
| R39 | Tenant-aware and composite indexes plus PostgreSQL search (database-plan.md §Indexing and Search Plan) | Design intent | 0 | Migrations create tenant and composite indexes. Member search uses scoped ILIKE [M] | P0-03A verified branch-settings branch/organization uniqueness. P0-03 verified the member search indexes [M] | Outbox claim index absent. Nonconcurrent index and rollout risks stay open [M] | Separate indexing and single-runner deployment review | L3 exercised, PARTIAL |
| R55 | Failure-mode matrix: provider outages degrade rather than crash (architecture.md §Failure Mode Matrix) | Design intent | cross-cutting | Stripe `isConfigured` fallback, Sentry no-op, S3 guard, AI 429/503 [M] | Provider specs; gate runs with Stripe test keys and empty Sentry [M] | AI Redis-outage behavior is mock-only; no real-Redis test [R] | Add an AI real-Redis check if in scope | L2 |

#### Planned and approved-deferred register

These are not implementation defects. They are recorded so the matrix distinguishes target architecture from the current release.

| ID | Capability and source | Approval / phase | Current state | Classification |
|---|---|---|---|---|
| R08 | PostgreSQL row-level security withdrawn; no opportunistic policies (database-plan.md §Tenant Isolation; task-backlog P0-03) | Owner ruling 2026-09-26; Phase 0 | No RLS DDL [M] | Approved deferred; revisit triggers recorded |
| R25 | RabbitMQ topic exchange and queues (event-contracts.md §Broker Topology) | Planned; target | In-process `EventHandlerRegistry`; no broker [M] | L0 planned |
| R26 | Per-organization payload encryption (event-contracts.md §Security) | Planned; target | Not implemented | L0 planned |
| R28 | Append-only journal ledger (architecture.md ADR) | Design intent marked target | Shipped ledger is three plain views [M] | L0 target; documentation drift risk only |
| R34 | Multi-AZ PostgreSQL, PITR, Redis Cluster, mirrored RabbitMQ (architecture.md §High Availability / Disaster Recovery) | Planned; target | Not present | L0 planned |
| R36 | Blue-green or rolling deployment with rollback (architecture.md §CI/CD) | Planned; target | CI only | L0 planned |
| R38 | 10,000 organizations and the documented throughput targets (architecture.md §Scaling Model) | Planned; target | Not measured; no load tests | L0 planned; performance gate blocked |
| R40 | Attendance monthly partitioning and archival (database-plan.md §Partitioning and Archival) | Planned; Phase 7 | Not present | L0 planned |
| R41 | Read replicas and reporting schema (database-plan.md §Read-Replica) | Planned; Phase 6 | Not present | L0 planned |
| R42 | PgBouncer transaction pooling (database-plan.md §Connection Pooling) | Planned; target | Not present | L0 planned |
| R43 | C#/.NET edge agent (offline-sync-plan.md) | Planned; Phase 4 | No edge code | L0 planned |
| R44 | Edge-initiated sync batching (offline-sync-plan.md §Synchronization Protocol) | Planned; Phase 4 | Not present | L0 planned |
| R45 | Edge dedup and conflict resolution (offline-sync-plan.md §Conflict Detection) | Planned; Phase 4 | Not present | L0 planned |
| R46 | Edge mutual TLS and signing (offline-sync-plan.md §Security) | Planned; Phase 4 | Not present | L0 planned |
| R47 | Edge bandwidth and metrics (offline-sync-plan.md §Performance) | Planned; Phase 4 | Not present | L0 planned |
| R48 | Encryption at rest and encrypted backups (security-plan.md §Data Protection) | Planned; target | Not present; backups not executed | L0 planned; backup gate blocked |
| R49 | Network segmentation, WAF and default-deny (security-plan.md §Network) | Planned; target | Not present | L0 planned |
| R50 | Data retention and anonymization (security-plan.md §Data Protection) | Planned; target | Not present | L0 planned |
| R51 | Security-event logging and retention (security-plan.md §Monitoring) | Planned; target | Partial application logging only [M] | L0 planned |
| R52 | Five Phase 3 frontend deliverables descoped (phase3-scoping-plan §15.2 D12) | Owner decision D12 2026-10-01; Phase 3 | No Phase 3 frontend surface [M] | Approved deferred; not a defect |
| R53 | Inventory, reorder and CRM_NURTURING workers deferred (D13) | Owner decision D13; Phase 3 | Absent | Approved deferred; not a defect |
| R54 | CRM lead deduplication deferred (Phase 3) | Approved deferred; Phase 3 | Absent | Approved deferred; not a defect |

#### Module maturity snapshot

| Module | Level | Basis | Gap |
|---|---|---|---|
| tenancy | L3 | P0-05 real-DB 3/3, gate ten-01..06, focused suites | Branch-settings gated spec not run this checkpoint; branch authorization is ownership-only |
| identity | L3 | 22/22 real-DB, 13/13 guard, gate auth-01..08 | DEF-23 open; no password reset or change route; password policy deviation |
| members | L3 | 30/30 real-DB including indexes and outbox rollback; gate | Eight routes are authentication-only by decision |
| memberships | L3 | Gate membership-01..14; unit specs; mutation proofs reported | Extend and transfer gated spec not run this checkpoint |
| finance | L3 | Gate fin-01..11; unit specs; webhook lease reported | Payment-retry duplicate charge; no ledger reconciliation |
| attendance | L2 | Unit and module specs; full suite | No real-DB or HTTP verification |
| crm | L3 | Gate crm-01..13 over real HTTP and Postgres | No integration spec; non-atomic outbox writers |
| inventory | L3 | Gate inv-01..18; integration spec reported | Inventory tenancy spec not run this checkpoint |
| pt | L2 | Unit specs; gate pt-01..03 | Clawback and payout money paths are mock-only |
| loyalty | L2, L3 partial | Gate loyalty-01..08; adjust replay | Accrual chain has no DB-backed end-to-end test; adjust real-DB spec not run this checkpoint |
| workouts | L2 | Full suite at HEAD; unit specs | No real-DB or HTTP verification; event-name drift |
| diet | L3 | Diet-tab 5/5 real-DB this checkpoint; unit specs | Meal-templates real-DB spec not run this checkpoint |
| ai | L2 | Unit specs; full suite | No real-Redis or provider verification |
| shared | L3 partial | DEF-15 9/9 real-Redis; guard real-DB; outbox specs | Inbox unwired; outbox claim race |
| packages/contracts | L2 | Package build EXIT=0; consumer spec; typecheck | No package specs; only membership has a three-way lockstep test |
| migrations | L3 | 56 applied from zero in the gate, on `gym_test` and on the P0-06 scratch database; loader contract | Duplicate timestamp; no entity-versus-migration drift check |

### Review areas

Domain ownership and module boundaries; database schema and migration consistency; organization and branch isolation; authentication and authorization; resource ownership; API contracts and error behavior; event contracts; transactional outbox; inbox and idempotency; worker concurrency and recovery; financial consistency; audit logging; frontend tenant-cache isolation; authentication token storage; backup and disaster recovery; observability; deployment and rollback; scalability and performance.

### Fitness functions

Automated checks are evaluated for: forbidden cross-module dependencies, circular dependencies, unauthorized cross-domain writes, tenant-scoped repository behavior, organization and branch ownership, API contract compatibility, event schema compatibility, database migration consistency, transactional event persistence, idempotency, security policy enforcement, and frontend cache isolation. Existing dependencies and test infrastructure (jest, eslint, the migration contract spec, `scripts/api-gate.js`) are reused; no new tooling or enforcement framework is introduced without approval.

| Area | Existing check | Gap | Opportunity (reusing existing infrastructure) |
|---|---|---|---|
| Forbidden cross-module dependencies | PARTIAL: PT boundary spec, member-360 structural spec, PT module spec | No repository-wide rule; AI registers six foreign entities; eslint has no import boundary | Generalize the existing source scan into one architecture spec with an explicit allowed-edges map |
| Circular dependencies | NONE; `app.boot.spec` catches only DI failures | No module-graph or cycle assertion | Reuse the AppModule metadata walk in `public-route-coverage.spec.ts` to assert an acyclic module graph |
| Unauthorized cross-domain writes | PARTIAL: PT repository-token checks, member-360 no-repository guard | Identity, attendance, finance and loyalty export TypeOrmModule; no read-versus-write distinction | Extend `registeredRepositoryTokens()` across modules with a pinned read-only allowlist |
| Tenant-scoped repository behavior | PARTIAL: tenant-context specs, organization-predicate assertions, real-DB integration specs | No generic enforcement that every tenant-entity operation carries `organization_id` | Add a hermetic source-scan spec over tenant-entity operations with an explicit cross-org allowlist |
| Tenant resource and branch ownership | PARTIAL overall. WP-09 adds direct member-service checks, PostgreSQL side-effect assertions and HTTP ten-07..14 [M] | Cross-module completeness, DEF-26 lifecycle and branch-level policy remain open | Keep the 111-check local gate and extend coverage under separate authority |
| API contract compatibility | PARTIAL: 111 api-gate checks, api-gate.spec route literals, hand-maintained web types | No schema-level compatibility check; no SwaggerModule or generated OpenAPI document (three member DTOs carry `@ApiProperty` metadata) | Compare web type field sets with a declared expected map; assert exact response key sets in the gate |
| Event schema compatibility | PARTIAL: membership three-way lockstep, contracts.spec, CRM name pins | Other domains lack lockstep; Workouts already drifts | Lift the membership helper into a shared jest helper and add per-domain lockstep specs |
| Database migration consistency | PARTIAL overall. The 59-entry loader, all 58 prior hashes, fresh source and compiled parity and upgraded schema pass in SEC-03A. | Entity/schema drift, role-grant provisioning and operational serialization/rollback remain open. | Preserve the integrated loader and obtain separate grant and rollout authority. |
| Production permission catalog | PASS in the measured P0-03B2 candidate. The migration-only verifier found all 63 required keys and preserved existing role mappings and assignments. | F-38 remains open for real role grants, onboarding and production verification. | Preserve the separate production catalog and development-bootstrap checks. |
| Transactional event persistence | PARTIAL: outbox atomicity spec, members rollback trigger, membership rollback, gate outbox counts | 44 production call sites, five pass no manager | Source-scan every call for a manager argument or an allowlist; replicate the rollback test per producer |
| Idempotency | PARTIAL: inbox spec (unwired), memberships extend/transfer concurrency, loyalty adjust, payments and refunds, webhook lease, gate replays | Inbox unwired; coverage is per route | Add an api-gate meta-check requiring a same-key replay in every idempotent group; extend the two-connection pattern |
| Security policy enforcement | PARTIAL: guard, public-route, MFA and HTTP checks. SEC-03 reconciled the full 135-route authorization inventory | Wider runtime evidence and role approvals remain open | Retain the metadata inventory and P0-05-A-1 allowlist |
| Authentication lifecycle | PASS for the D1, D2 and D11 SEC-03A candidate scope. Temporary scratch outage, concurrent lifecycle, stale issuance, restart and Redis loss were exercised. | Production cutover, restart topology, recovery, pool and latency evidence remain unverified. | Preserve the lifecycle controls and verify enforcing replicas and recovery under separate operational authority. |
| Dependency security | PARTIAL: reproducible root lock and one-time full and omit-dev coverage of the API, web and contracts [M] | F-46 remains open. Reachable API parser, conditional critical application exposures and missing artifact controls | Proposed PR dependency review, scheduled advisory audits, signed artifact/SBOM evidence and expiring owner exceptions. [WP-10 fitness function](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md) |
| Frontend cache isolation | IMPLEMENTED AND VERIFIED (WP-03A) across 45 focused Jest cases, five behavioral negative controls and 11 intercepted Chromium journeys | Full-stack browser and authentication architecture coverage remains partial | Retain the lifecycle, mutation, logout and multi-tab checks. Full-stack browser gate and WP-03B remain separate |

The implemented WP-03A check is evidenced in [the closure checkpoint](evidence/wp03a-closure-20261203/README.md). The remaining proposals use the existing test infrastructure.

### Verification requirements

Use unit, real-PostgreSQL, Redis, concurrent-transaction, HTTP-gate, event-contract, cross-module, browser-E2E, security-regression, production-build and static-analysis evidence as applicable. Use isolated disposable environments and synthetic data. Record the exact command, Git revision, observed result and limitation. Never manufacture evidence or weaken an assertion to obtain a pass. Where production-readiness verification needs load testing, new infrastructure, external services, recovery execution or additional authorization, record the prerequisites and mark the requirement unverified.

### Definition of done

A task is VERIFIED COMPLETE only when the approved requirements are satisfied; architecture constraints are preserved; mandatory acceptance criteria pass; the required tests actually executed successfully; security and tenant isolation are verified; transaction and concurrency requirements are verified where applicable; regression risk is assessed; changes are traceable; evidence is recorded; and remaining limitations are disclosed. Missing mandatory security, integration, operational or recovery evidence prevents a production-ready classification.

### Release-readiness gates

The thirteen gates are: baseline reconciliation; architecture conformance; tenant security; financial correctness; database integrity; event reliability; API and frontend integration; regression testing; auditability; observability; backup and disaster recovery; performance and load testing; deployment and rollback readiness. Each is classified PASS, FAIL, PARTIAL, BLOCKED, NOT APPLICABLE or APPROVED DEFERRED with named evidence and any approval record. Gate status is recorded in `EXECUTION-STATE.md`. Nothing in this program approves production deployment, Phase 3 closure or Phase 4 entry.

### Final deliverable

At program completion, produce `docs/ARCHITECTURE-CONFORMANCE-AND-MATURITY-REPORT.md` containing the fourteen required sections (design assessment; per-module maturity; traceability matrix; deviations; corrected defects; remaining gaps; security and data-integrity findings; verification evidence; production-readiness gate results; blocked and deferred requirements; required owner decisions; prioritized remediation backlog; recommended release scope; recommended next campaign) and an evidence-supported conclusion from NOT READY FOR PILOT, READY FOR CONTROLLED PILOT WITH CONDITIONS, or READY FOR PRODUCTION RELEASE REVIEW. The report is not authorization to deploy.

## Stage 2 decision

READY WITH CONDITIONS. Original HEAD ccc5bccb and main have identical tree 3445cd051100b40a1033709d21555861ffef27ed. Main retains #61 ancestry. Original dirty work remains in Gym-Management-SaaS. Candidate aa6792f6 is based on afc6bf7b and its 18 changed paths are disjoint from the six #61 paths. Independent read-only review found the four approved authorization decisions implemented. Runtime verification remained required at that decision point; it has since been performed and is recorded in `EXECUTION-STATE.md` (checkpoint of 2 December 2026).

## Dependencies and milestones

```mermaid
flowchart TD
  S[Stage 2 baseline and isolated worktree] --> A[P0-05 authorization]
  S --> C[P0-01/02 contracts]
  S --> D[P2-06 Diet SQL]
  S --> F[Frontend tenant cache]
  S --> DB[P0-03 isolated migration verification]
  A --> M[P2-07 settled Measurement decisions]
  A --> O[P0-06 outbox]
  DB --> O
  DB --> L[P2-08 loyalty concurrency]
  A --> R[DEF-26 reconciliation]
  O --> V[Final integrated verification]
  M --> V
  L --> V
  C --> V
  D --> V
  F --> V
  R --> V
```

| Task | Requirements and acceptance | Focused verification |
|---|---|---|
| P0-05 | docs/p0-05-authorization-decisions.md D1 membership before permissions, D2 active org/member/role/permission, A-1 authentication-only exceptions, C-1 system catalog. Preserve #61 and exact ten-02 refusal | identity, permissions guard and tenancy suites, real PostgreSQL integration, live tenancy gate |
| P0-06 | docs/task-backlog.md P0-06 and event-contracts.md. Atomic claims, ownership-sensitive completion/failure, stale worker rejection, transactional publication and inbox idempotency | outbox/inbox worker suites and real concurrent PostgreSQL transactions |
| Frontend cache (WP-03A, WP-03B) | WP-03A closure covers lifecycle isolation of tenant visits, sessions, late query and mutation work, and concurrent logout/login. WP-03B token storage remains owner-gated | Component and HTTP-binding tests, behavioral negative controls, and intercepted Chromium tests for displayed data, request binding, cross-tab transitions and reload |
| P2-06 | phase2-scoping-plan.md Diet reads. Correct actual nutrition-log table and preserve scoped aggregation | candidate 5639f0f8 unit and real PostgreSQL cases |
| WP-09 (F-10, F-35 and settled P2-07 scope) | Scoped documents, consents and measurements. D-01 URL authority and optional query ID, D-02 identical foreign/missing 404, D-04 inactive write refusal with readable history, D-05 authenticated recorder. D-03/E-8 remain blocked | Direct service and real-DB checks, HTTP ten-07..14, typed controls and no-side-effect checks |
| WP-10 (F-46 and R35) | Assessment complete and owner accepted | Shared npm lock, validated audits, source exposure and artifact census. |
| SEC-01 (F-46 and R35) | Scoped API ingress patch verification complete. Deployment proxy evidence and other dependency packages remain open | Clean full and production-only lockfile installs, validated audits, HTTP 115/115, PostgreSQL and web regression. |
| SEC-02 (F-46 and R35) | Bounded framework and native image dependency patch verified. Actual production artifact and six historical browser failures remain open | Full and production-only installs and audits, native standalone runtime, WP-03A, HTTP 115/115 and PostgreSQL. |
| SEC-02B (CLOSED — BOUNDED LOCAL SCOPE, 16 December 2026) | Next 16.5.2 / React 19.3.1 lifecycle migration verified locally; independent PASS at `89ef93d2`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026 after full backend hermetic suite EXIT 0; F-46/R35/release obligations carried forward. | Supported framework line, auth/cache compatibility, standalone native build, compiled HTTP gate 147/147, real-PG integration 48/48 + 12/12, browser 39/6/3 reconciled, audits and provenance, full backend hermetic Jest suite exit 0. [Evidence](evidence/sec02b-20261216/README.md) · [Integration](evidence/sec02b-integration-20261216/README.md) |
| SEC-03B (CLOSED — BOUNDED LOCAL SCOPE, locally fast-forward integrated 16 December 2026) | WP-10 bcrypt 5.1.1 → 6.0.0; removes `@mapbox/node-pre-gyp`/`tar` path and tar override; independent PASS at `ae7677ea`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026; F-46/R35/release obligations carried forward. | Clean npm ci, root/web typecheck/lint, contracts/backend builds, affected hermetic and real-PG/Redis integration, compiled HTTP gate 147/147, audits, runtime/historical-hash/musl prebuild checks, preserved worktrees/migrations. [Evidence](evidence/sec03b-bcrypt-20261216/README.md) · [Integration](evidence/sec03b-integration-20261216/README.md) |
| SEC-04 (CLOSED — BOUNDED LOCAL SCOPE, locally fast-forward integrated 16 December 2026) | WP-10 multer 2.3.0 → 2.5.0; application-owned code-based error-contract correction restores `LIMIT_UNEXPECTED_FILE` 400; independent PASS at `0e9e1b71`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026; F-46/R35/release obligations carried forward. | Clean npm ci, root/web typecheck/lint, builds, 20-test regression spec and affected hermetic, real-PG member integration 45/45, compiled HTTP gate 147/147, upload security probe 11/11, dependency tree and audits. [Evidence](evidence/sec04-multer-20261216/README.md) · [Integration](evidence/sec04-integration-20261216/README.md) |
| SEC-05 (CLOSED — BOUNDED LOCAL SCOPE, locally fast-forward integrated 16 December 2026) | WP-10 build and test patches: handlebars 4.7.10, cross-spawn 7.1.0, source-map-js 1.2.2, ws 8.23.0, zod 4.6.6 via root overrides; independent PASS at `7543a728`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026; residual cross-spawn `GHSA-w3gc-668g-rf8f` high reconciled at approved 7.1.0; F-46/R35/release obligations carried forward; SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation. | Clean npm ci, root/web typecheck/lint, builds, dependency behavior probes, full backend hermetic Jest, web unit/build/standalone smoke, compiled HTTP gate 147/147, browser 39/6/3 reconciled, audits and provenance, preserved worktrees/migrations. [Evidence](evidence/sec05-patches-20261216/README.md) · [Integration](evidence/sec05-integration-20261216/README.md) |
| SEC-05A (CLOSED — BOUNDED LOCAL SCOPE, locally fast-forward integrated 16 December 2026) | WP-10 residual cross-spawn advisory: cross-spawn 7.1.0 → 7.1.1 via existing root override; independent PASS at `0945106a`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026; `GHSA-w3gc-668g-rf8f` absent from all audits; F-46/R35/release obligations carried forward. | Clean npm ci, root/web typecheck/lint, builds, dependency behavior probe, full backend hermetic Jest, web unit/build/standalone smoke, compiled HTTP gate 147/147, audits and provenance, preserved worktrees/migrations. [Evidence](evidence/sec05a-patches-20261216/README.md) · [Integration](evidence/sec05a-integration-20261216/README.md) |
| SEC-06 (CLOSED — BOUNDED LOCAL SCOPE, locally fast-forward integrated 16 December 2026) | WP-10 backend serializer and Swagger changes under owner Option A: preserve qs 6.16.1; scoped nested override of `@nestjs/swagger` js-yaml 4.1.0 → 4.3.2 (single top-level js-yaml 4.3.2); dependency override exception and removal criteria recorded; independent PASS at `4824bff9`; locally fast-forward integrated on `integration/continuation-20261201` on 16 December 2026; all five js-yaml advisories absent; F-46/R35/release obligations carried forward. | Registry/OSV/parent checks, clean npm ci and signatures, scoped lock delta check, js-yaml and OpenAPI semantic equivalence probes, before/after audits, root/web typecheck/lint, contracts/backend builds, full backend hermetic Jest, web unit/build/standalone smoke, compiled HTTP gate 147/147, preserved worktrees/migrations. [Evidence](evidence/sec06-serializer-override-20261216/README.md) · [Independent review](evidence/sec06-serializer-override-20261216/independent-review.md) · [Integration](evidence/sec06-serializer-integration-20261216/README.md) |
| P2-08 | phase2-scoping-plan.md section 5 and Q17–22. Unique org/member account, approved per-trigger caps and atomic balances/ledger/outbox under concurrency | concurrent initial/existing accounts, caps, independent tenants and rollback in PostgreSQL |
| WP-02A | Bounded candidate verified under D4/D5 and existing P2-08 authority. Live attendance, adjustment and expiry scope. | 60 migrations, 124 HTTP checks, real PostgreSQL receipt/ledger concurrency and rollback, and eight negative controls. |
| P0-01/02 | task-backlog.md workspace/contracts requirements. Built package entry point resolves and consumers compile | package build, runtime import, consumer typecheck, backend/web builds |
| P0-03 | PARTIAL overall. Historical replay acceptance established by P0-03A. | Historical ledgers, catalog, rollback, permission census and PostgreSQL regression. |
| P0-03A | Bounded historical compatibility and loader integration verified with 57 migrations. | Original, corrected, fully migrated, fresh, fail-closed, concurrent-write and compiled paths. API gate 115/115. |
| P0-03B1 | Read-only route, catalog and grant assessment complete. F-38 OPEN. | 135 routes, 63 keys, 20 missing, complete matrices and individual decision register. |
| P0-03B2 | Bounded catalog-only verification passed. Role grants and F-38 remain open. | 58 migrations; 77 active permissions; existing links preserved; separate migration-only and 115-check bootstrap gate evidence. |
| P0-03B3 | Proposed exact role grants and related onboarding decisions. Owner approval pending. | Review the 63 grant dispositions and address F-47 before privileged activation. |
| SEC-03 / SEC-03A | D1/D2/D11 candidate lifecycle coverage is verified and F-47 is remediated in scope. Production cutover and recovery remain gated. | 59 migrations, 121 HTTP checks, PostgreSQL/Redis lifecycle and rollback proofs, targeted negative controls, and frontend session cleanup. |
| DEF-26 | reconcile corrected evidence register and lifecycle proposal with P0-05 decisions | record conflicting approvals and applicable gate contracts. Implement only explicitly approved behavior |

Read relevant original requirements before each change. Reproduce defects where feasible, reuse candidates, write meaningful regressions, run focused tests, review security and scope, commit each task and checkpoint state. Milestones require affected suites, typecheck/lint and isolation checks. Final verification requires full backend/web suites, production builds, typechecks/lint, real PostgreSQL/Redis, applicable HTTP gates and Playwright journeys. Record exact commands, revision and limits. A passing mock cannot replace database or HTTP evidence.

Use new bounded localhost-only PostgreSQL/Redis instances after verifying ports and volumes. Existing services occupy 5432, 5433 and 6379. API gate requires a synthetic environment and --keep to preserve its database. Its Redis initialization flushes an index, so inspect and address that operation before running under the prohibition on destructive operations.
