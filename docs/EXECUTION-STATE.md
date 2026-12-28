# Execution state

## DEF-18 webhook lease fencing token local integration on 29 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Independent non-authoring reviewer PASS (session `local_4fe36626-492f-4f3b-a313-1560627e7b9d`; eligibility confirmed as `CONFIRMED_NON_AUTHORING` on measured timestamps and worktree separation; 8/8 criteria PASS; no blocking findings; five non-blocking notes N1–N5 recorded; 195-entry seal verified 195/195 before, during and after review), bounded local synthetic scope only, was accepted on 29 December 2026. The accepted candidate `709ea431361ded7ffbbed73e4a1e135544fa61ec` (tree `aaf19c14fc2c1350f99a78bf0690684325cdc767`, sole parent `ebe245438f2abc379b30c8ea0935bbc5411b7b90`) was locally fast-forward integrated into `integration/continuation-20261201` from `ebe245438f2abc379b30c8ea0935bbc5411b7b90` (tree `b88cee62781aaf744513713692b0003b70cbf5b2`); ancestry is linear (`ebe245438f2abc379b30c8ea0935bbc5411b7b90` → `709ea431361ded7ffbbed73e4a1e135544fa61ec`, one commit, no merge). The 195-entry candidate seal SHA-256 is `57814b4c6fa4c3d660faf146017cbdb553d4ad90449305037e00687cee32a710` and remained unchanged before and after integration. The candidate worktree remained clean and unchanged. [Integration record](evidence/def-18-webhook-lease-fencing-20261229/integration.md) · [Integrity receipt](evidence/def-18-webhook-lease-fencing-20261229/integrity.txt)

The six-path package adds DEF-18 webhook lease fencing: additive migration 76 `claim_version bigint NOT NULL DEFAULT 0` with lossless string entity, atomic claim increment, row-lock ownership/lease checks before business effects, atomic fenced terminal acknowledgement with rollback, fenced failure/org-mismatch/parking guards, sanitized stale structured logging, and focused/hermetic/real-PostgreSQL tests; attempts, 60-second lease, five-attempt ceiling and settlement semantics are preserved, with no worker activation, historical remediation, response change or non-scope edit. Verification was reused from the sealed evidence, not repeated: baseline control 17 failed / 12 passed / 29 EXIT=1 (0 timeouts); final gated webhook lease 29/29 EXIT=0; focused hermetic 4 suites / 40 tests; affected hermetic 57 passed / 16 skipped suites, 587 passed / 300 skipped tests; typecheck/lint EXIT=0; migration fresh 76, 75→76 upgrade/revert/reapply with legacy row hash unchanged; loader contract PASS; 7/7 mutants typecheck EXIT=0, assertion-killed and restored to `7b4186f6d2bb339febbd13b10d2bdb0400e50df55940adec9fed55d32e828544`; API gate 151/0/0 EXIT=0 including `wh-06`/`wh-07`; settlement-cutover 3/3 and runtime-settlement 12/12 failures identical on baseline and candidate (pre-existing 68-migration fixture missing outbox `organization_id`, out of DEF-18 scope). Integration cleared the previously unexecuted full backend hermetic limit locally on the accepted commit tree: `Test Suites: 47 skipped, 174 passed, 174 of 221 total`; `Tests: 753 skipped, 2198 passed, 2951 total`; `FULL_HERMETIC_EXIT=0` (255.9 s), secrets and `RUN_DB_INTEGRATION`/`DB_*` unset, Redis db15 0 before/after, process checks clean. Working 76 migrations verify 76/76 (`fc1cdcdd71625709eb1fa1cc5f1f164a86c9ae965b84ff9160b3442788798a51`), published manifest 61/61 (`304c8287…`, diff zero), contracts 12/12 (`f6735da6…`), accepted F-17A seal 54/54 (`39f0ff10…`) and F-17A-V1 seal 69/69 (`3dc67b6a…`) preserved. All 83 non-campaign existing worktrees retained identical preflight/post-integration fingerprints; campaign advanced only by the authorized fast-forward. Reviewer provenance: fresh non-authoring session in separate worktree `claude/def-18-acceptance-review-727349`, first command `2026-12-28T18:41:14Z` after candidate commit and seal, no candidate/campaign/sealed writes, reviewer executed replay gates and recorded its independent record outside the sealed directory at `/home/cyberbeast/Projects/Gym-Management-SaaS/.claude/worktrees/def-18-acceptance-review-727349/acceptance/def-18-independent-review/REVIEW.md` (SHA-256 `ac4a3241f24c6784437c6c623564ae9a014d2477e27539a54046a057d1e22177`); shared OS/git account disclosed. Non-blocking notes N1–N5 preserved and accepted without sealed evidence amendment.

**Updated bounded dispositions:** **DEF-18 webhook lease fencing token — CLOSED — BOUNDED LOCAL SCOPE.** **F-17, F-19, R04, R09 and R35 remain PARTIAL**; **R24 and F-46 remain OPEN**; **dependency-security release FAIL**; **F-25 publication HOLD**; **full recovery assurance PENDING**; **database-integrity release BLOCKED**; **pilot and production NO-GO.** Release-readiness gate classifications are carried forward without change. No remote push, main merge, production access, deployment, worker activation, migration execution, database change, evidence regeneration or new worktree occurred.

**Next candidate:** No new candidate is scheduled. Remaining WP-05 / F-17–F-18 outbox/inbox physical-schema alignment, release gates and deployment/rollback decisions remain owner-decision-gated; the webhook worker remains off and activation remains subject to stopping old workers before migration/deployment and prohibiting mixed-version execution.

## WP-05 / F-17A-V1 claim eligibility verification-debt closure local integration on 28 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Independent non-authoring reviewer PASS (session `d109505a-7f66-4547-8e7e-1150fda3b90d`; eligibility confirmed as `CONFIRMED_NON_AUTHORING` on measured timestamps and worktree separation; 5/5 acceptance criteria PASS; no blockers; seal 69/69 verified before, during and after review), bounded local synthetic scope only, was accepted on 28 December 2026. The accepted candidate `b03e48ed6b29c5858d195f50d6148bcdbc732c1f` (tree `6338fe6c62e246fc1cfec73020befa67373ce703`, sole parent `df7e462d91f9cb5048e63253394c8c3ac1e43b80`) was locally fast-forward integrated into `integration/continuation-20261201` from `df7e462d91f9cb5048e63253394c8c3ac1e43b80` (tree `e26a5bb1b88886546ca626a54d49f5060a5fd9a2`); ancestry is linear (`df7e462d91f9cb5048e63253394c8c3ac1e43b80` → `b03e48ed6b29c5858d195f50d6148bcdbc732c1f`, one commit, no merge). The 69-entry candidate seal SHA-256 is `3dc67b6ae99542fbf63f15149e17e0b8c4b5ef59cf1ce69c0c7e83ecbf34ede5` and remained unchanged before and after integration. The candidate worktree remained clean and unchanged. [Integration record](evidence/wp05-f17a-v1-claim-eligibility-20261228/integration.md) · [Integrity receipt](evidence/wp05-f17a-v1-claim-eligibility-20261228/integrity.txt)

The test-only package changes one path, `src/shared/outbox/outbox-lease-timezone.integration.spec.ts` (+58/−6), adding nine real-PostgreSQL `OutboxService.claimNextBatch` cases (three sessions — UTC, America/New_York and Asia/Tokyo — across active non-null UTC lease not claimable, expired non-null UTC lease reclaimed with attempts preserved, and expired lease at the attempt ceiling not claimable). Verification was reused, not re-run: focused timezone spec 17/17 passed; affected gated suites 6/6 suites and 55/55 tests passed; affected hermetic suites 3 passed / 3 skipped suites, 29 passed / 26 skipped tests (55 total), reconciling 4 WP-01 lease + 5 organization/claim-index + 17 timezone cases; typecheck and lint exit 0; line-69 UTC-reversion mutant typechecked exit 0 and was assertion-killed (2 failed / 15 passed / 17 total; failures at spec lines 172 and 158 with no timeout or setup error), then restored by copy with SHA-256 `c8815944f06848ad8e7cfe11150f2a791dd9595d83103ceca699501991077d0a` (mutant `33b955043c5a1827fa82e1ebaf9ef999370876829f1780facf5d0fb1a3b79f8c`) and a restored 17/17 rerun; production `src/shared/outbox/outbox.service.ts` remains byte-identical (`c8815944f06848ad8e7cfe11150f2a791dd9595d83103ceca699501991077d0a`) to accepted F-17A candidate `2bb01646c6562ac47a0f7a5ea2c896a7fe168d6e`, so API gate 151/151 is reused from the accepted F-17A evidence (`API_GATE_EXIT=0`). Working 75 migrations verify 75/75 (`dddf6d44dc603c8d3353a93f6faa731b8d8142c04870db3bf6bab65e74c0c63b`), published manifest 61/61 (`304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, diff zero), contracts 12/12 (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`); accepted F-17A seal `39f0ff10ad9495389e99268c0491af40770b75026aa6b2f890e37d6d6f97ece1` remains 54/54 OK. Reviewer provenance: fresh non-authoring read-only session whose first command ran after the candidate commit and seal, with no authoring, editing, sealing, committing or candidate-write action; shared OS/git account, so independence rests on transcript and worktree separation; no standalone reviewer-authored record exists and the owner directive is the acceptance source; the reviewer executed no jest, typecheck, lint, migrations, PostgreSQL, Redis or API gate. **Evidence limitations recorded:** the exact jest invocation and `OUTBOX_TEST_DATABASE` environment export are not captured in the sealed logs; DB/Redis/process cleanup is author-captured only (live state not independently measured); the full backend suite was not rerun (affected suites cover the changed surface; CI runs the full suite on PR). **F-17A-V1 disposition:** verification debt **F-17A-V1 is CLOSED — BOUNDED LOCAL SCOPE** — the required real-PostgreSQL active/expired non-null lease claim tests across UTC, America/New_York and Asia/Tokyo and the assertion-killed line-69 mutation are implemented and independently accepted.

**Updated bounded dispositions:** **F-17A-V1 claim-eligibility verification debt — CLOSED — BOUNDED LOCAL SCOPE.** **F-17, F-19, R04, R09 and R35 remain PARTIAL**; **R24 and F-46 remain OPEN**; **dependency-security release FAIL**; **F-25 publication HOLD**; **full recovery assurance PENDING**; **database-integrity release BLOCKED**; **pilot and production NO-GO.** Release-readiness gate classifications are carried forward without change. No remote push, main merge, production access, deployment, migration execution, database/Redis access, test/build rerun, evidence regeneration, production-code change, new worktree or DEF-18 implementation occurred.

**Next candidate:** **DEF-18 — webhook lease fencing token** is identified as the recommended next candidate, subject to its existing trigger — the next time the `WEBHOOK` worker is scheduled to be enabled (`WORKERS_WEBHOOK_ENABLED` / `WORKERS_ENABLED`; the worker is off in every shipped configuration) — and separate owner authorization. It remains OPEN — filed, not scheduled; its bounded scope requires an additive migration for a monotonic claim column, claim/check wiring in `WebhookEventProcessor.processBatch` and `processOne`, the entity and a real-PostgreSQL read-back spec. The owner-decision-gated WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment remains separately gated and not initiated. *(MEASURED, historical — superseded 29 December 2026: DEF-18 is now CLOSED — BOUNDED LOCAL SCOPE; see the DEF-18 closure section above.)*

## WP-05 / F-17A outbox lease UTC stabilization local integration on 27 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Independent non-authoring reviewer PASS (session `d53aa017-4f35-4f1f-9ade-74bc865209d4`; eligibility confirmed; 8/8 criteria PASS; seal 54/54 verified before, during and after review; non-blocking findings F1–F4 recorded), bounded local synthetic scope only, was accepted on 27 December 2026. The accepted candidate `2bb01646c6562ac47a0f7a5ea2c896a7fe168d6e` (tree `5e5556c8fd5f71f32e7eb9c30dac81642064e149`, sole parent `010d9162aa795b858b7b7285ef53b9571635e1b4`) was locally fast-forward integrated into `integration/continuation-20261201` from `010d9162aa795b858b7b7285ef53b9571635e1b4` (tree `74791bf53b4bd86c59aebb73da3e476fa5c6b51a`); ancestry is linear (`010d9162 → 2bb01646`, one commit, no merge). The 54-entry candidate seal SHA-256 is `39f0ff10ad9495389e99268c0491af40770b75026aa6b2f890e37d6d6f97ece1` and remained unchanged before and after integration. The candidate worktree remained clean and unchanged. [Integration record](evidence/wp05-f17a-outbox-lease-utc-20261227/integration.md) · [Integrity receipt](evidence/wp05-f17a-outbox-lease-utc-20261227/integrity.txt)

The two-path package adds `src/shared/outbox/outbox-lease-timezone.integration.spec.ts` (8 gated real-PostgreSQL tests across UTC, America/New_York and Asia/Tokyo sessions) and changes the outbox claim-eligibility (`outbox.service.ts:69`), lease-write (`:84`) and active-lease fencing (`:98`) expressions to explicit UTC (`AT TIME ZONE 'UTC'`), preserving clock sources (`clock_timestamp()` versus `statement_timestamp()`), millisecond truncation, `<=` claim / `>` active boundaries, token fencing, attempt accounting, row locking and transaction semantics; no migration, entity/schema, global timezone, contract, dependency or frontend change. Verification was reused, not re-run: baseline reproduction 5 failed / 3 passed (`BASELINE_TIMEZONE_SPEC_EXIT=1`); corrected timezone spec 8/8 (`TIMEZONE_SPEC_EXIT=0`); affected hermetic suites 3 passed / 3 skipped, tests 29 passed / 17 skipped (46 total), exit 0; affected gated suites 6/6 and tests 46/46, exit 0, with the unchanged WP-01 lease suite (`c7b429a26e22a02e6b76a5362bcbfe9aa9a02dba295a4cf8c71962933366199d`) passing; API gate 151/151; typecheck after contracts build exit 0; lint exit 0; working 75 migrations verify 75/75 (`dddf6d44dc603c8d3353a93f6faa731b8d8142c04870db3bf6bab65e74c0c63b`), published manifest 61/61 (`304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, diff zero), contracts 12/12 (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`), dependency/web/contract diff zero and 11/11 protected-worktree fingerprints matched before integration with 10 non-target worktrees preserved after. Reviewer provenance: fresh non-authoring read-only session that reviewed source and reconciled sealed logs/manifests but did not execute jest, typecheck, lint, migrations, PostgreSQL, Redis or the API gate; no standalone reviewer-authored record exists. **F1–F4:** F1 claim-eligibility test-discrimination gap (line-69 non-null branch not exercised cross-timezone; only fresh-row claims in the new spec and default-session epoch expiry in WP-01) is non-blocking for local integration and registered as mandatory outstanding verification debt **F-17A-V1** — required follow-up: real-PostgreSQL active/expired non-null lease claim tests across UTC, America/New_York and Asia/Tokyo and an assertion-killed mutation reverting only the line-69 UTC correction; resolve before release acceptance and not implemented here. F2 initial TS2307 typecheck log overwritten/not retained is accepted as disclosed (UNVERIFIED, not reconstructed; contracts build exit 0 and final typecheck exit 0); F3 wrapper contamination in `raw/process-check-after-hermetic.log` accepted as disclosed, other standalone process checks clean; F4 DST boundary tests are standalone SQL expression tests, not production-path `OutboxService` tests, with direct production-path claim/fence coverage from the five passing tests. Baseline code-version attribution is **INFERRED** from failure signatures, spec lines and mtime order (not embedded in the log). Live PostgreSQL/Redis cleanup is independently unverified and rests on sealed author-captured cleanup/Redis logs; MEASURED here are identities, seal, manifests, protected-worktree fingerprints and documentation paths, while runtime tests, typecheck/lint, API gate and cleanup logs are author-captured sealed evidence.

**Updated bounded dispositions:** **F-17A outbox lease UTC facet — CLOSED — BOUNDED LOCAL SCOPE.** **F-17, F-19, R04, R09 and R35 remain PARTIAL**; **R24 and F-46 remain OPEN**; **F-17A-V1 remains mandatory outstanding verification debt to resolve before release acceptance.** Production rollout, historical `lockedAt` interpretation/remediation, `createdAt` normalization, mixed-version compatibility, schema conversion and rollback remain owner/operational obligations. Architecture conformance baseline rows and release-readiness gate classifications are carried forward without a level or gate upgrade: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 75-entry baseline and F-12/F-19/F-12b/F-17A constraints verified locally); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED; hosted CI UNVERIFIED. **R04, R09 and R35 remain PARTIAL; F-46 OPEN; dependency-security release FAIL; F-25 publication HOLD; recovery PENDING; database-integrity release BLOCKED; pilot and production NO-GO.** No remote push, main merge, deployment, production access, migration execution, database connection/change, evidence regeneration or test rerun occurred.

The next eligible WP-05 remediation item in the existing execution register remains **WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment** for `shared.outbox`/`shared.inbox` (legacy camel-case column naming, `text` payload representation and `timestamp` semantics), with the inbox uniqueness/multi-consumer model (R24) as a dependent follow-on; it is not authorized or implemented here. Dependencies: the integrated F-39 migration-runner guard, the 75-migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers, and the bounded local attribution/claim-index and F-17A lease-UTC facets; shared inbox remains scaffolded/unwired (R24). Required owner decisions remain column naming/compatibility strategy, `text` versus `jsonb` payload representation, legacy `timestamp` to `timestamptz` conversion semantics, inbox uniqueness/multi-consumer model, rollout/backfill/legacy-row preflight/data remediation, and DDL lock timing/index-build/rollback sequencing. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated. F-17A-V1 must be scheduled and resolved before release acceptance.

## WP-05 / F-19 membership composite tenant foreign keys local integration on 26 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring reviewer PASS (session `58986003-7b22-4127-9dca-8517e2e1dbe4`; eligibility confirmed; 9/9 criteria PASS; seal 144/144; F-01 non-blocking documentation finding and 99-guard-excluded-test residual accepted), bounded local synthetic scope only, was recorded on 26 December 2026. The accepted candidate `698038e8bf569c46ca89886bc86dfc9d025551b4` (tree `1b999915aa22d34eaca86d88edcafc634d8b7e47`, sole parent `1e1676097730ba136dcf40a2df89edad22876df1`) was locally fast-forward integrated into `integration/continuation-20261201` from `1e1676097730ba136dcf40a2df89edad22876df1` (tree `f5c367eee4edbecb22dc291ee263c249e16cd311`); ancestry is linear (`1e167609 → 698038e8`, one commit, no merge). The 144-entry candidate seal SHA-256 is `31be6a6cbe9ebd0c014c4ec9afff7bc45c16ad0a3dd876feb987f0c584c4dfd7` and remained unchanged before and after integration. The candidate worktree remained clean and unchanged. [Integration record](evidence/wp05-f19-membership-fks-20261226/integration.md) · [Integrity receipt](evidence/wp05-f19-membership-fks-20261226/integrity.txt)

The package adds supporting unique keys `UQ_members_id_organization_id` on `MEMBERS_MEMBERS (id, organization_id)` and `UQ_membership_plans_id_organization_id` on `MEMBERSHIPS_MEMBERSHIP_PLANS (id, organization_id)`, reuses existing branch key `UQ_tenancy_branches_id_organization_id`, and adds validated composite tenant FKs `FK_memberships_member_org`, `FK_memberships_plan_org` and `FK_memberships_branch_org` from `MEMBERSHIPS_MEMBERSHIPS` `(member_id, organization_id)`, `(plan_id, organization_id)` and `(branch_id, organization_id)` to parent `(id, organization_id)` keys with MATCH SIMPLE, ON DELETE/UPDATE NO ACTION and NOT DEFERRABLE. Migration `AddMembershipTenantForeignKeys1798000000012` (SHA-256 `2e986550228eca4d67be7c18877cae8c666e610b6cc72c373a3d1c36507089bd`) takes the local baseline to 75 migration files: all 74 prior files preserved 74/74 (manifest SHA-256 `3d27113f3f9cba7f384e6edfad34163e685f6679a676693a182cede30d3511f9`) plus this additive migration; working 75 files verify 75/75 (`dddf6d44dc603c8d3353a93f6faa731b8d8142c04870db3bf6bab65e74c0c63b`), 12 contract digests verify 12/12 (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`), the published migration manifest is unchanged (61 entries, `304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, diff zero), and dependency/web/contract diffs are zero. Verification was reused, not re-run: typecheck/lint exit 0; affected hermetic tests 461/167 (pass/skip), suites 47/10; affected gated tests 529/99 (pass/skip), suites 54/3; new real-PostgreSQL 8/8; API gate 151/151; F-12b preservation 12/12; F-17/F-18 preservation 9/9; fresh 75 and repeat `[]`; exact 74→75 upgrade/revert/reapply/repeat with legacy rows unchanged; three invalid-legacy fixtures exit 6 with transactional rollback; mutants M1/M2 assertion-killed and restored. Reviewer provenance: fresh non-authoring read-only session that reviewed source and reconciled sealed logs/manifests but did not execute jest, typecheck, lint, migrations, PostgreSQL, Redis or the API gate; no standalone reviewer-authored record exists. **F-01:** sealed `raw/new-spec-realdb-attempt1.log` records 2/8 failed (exit 1) from fixture collisions with pre-existing unique keys; corrected `raw/new-spec-realdb.log` is 8/8 exit 0; README non-disclosure was accepted as a non-blocking documentation finding. **Guard-excluded residual:** the 99-test guard-excluded set in `renewal-cancellation` (17 cases; `gym_test_wp04e`, ledger 68), `memberships-active-slot` (44 cases; `gym_test_wp02d_*`) and `memberships-lifecycle` (38 cases; `gym_test_wp02c_*`) remains unexecuted on the 75-migration DB; accepted residual disposition is not material to this additive FK closure, with remaining evidence covering FK-touching lifecycle paths. Live PostgreSQL/Redis cleanup is independently unverified and rests on sealed author-captured cleanup/Redis logs; MEASURED here are identities, seal, manifests and protected-worktree fingerprints, while runtime tests, migrations, API gate, mutation and cleanup logs are author-captured sealed evidence.

**Updated bounded dispositions:** **F-19 membership composite tenant FK facet — CLOSED — BOUNDED LOCAL SCOPE** for `MEMBERSHIPS_MEMBERSHIPS` references to `MEMBERS_MEMBERS`, `MEMBERSHIPS_MEMBERSHIP_PLANS` and `TENANCY_BRANCHES` only. **F-19, R04 and R09 remain PARTIAL**; broader tenant-FK policy, other tenant relationships and production orphan/duplicate inventory remain open. Production rollout, DDL lock timing, writer coordination, legacy-row inventory/data remediation, staged validation, deployment sequencing and rollback remain owner/operational obligations. Architecture conformance baseline rows and release-readiness gate classifications are carried forward without a level or gate upgrade: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 75-entry replay/upgrade and F-12/F-19/F-12b constraints verified locally); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED; hosted CI UNVERIFIED. **R04, R09 and R35 remain PARTIAL; F-46 OPEN; dependency-security release FAIL; F-25 publication HOLD; recovery PENDING; database-integrity release BLOCKED; pilot and production NO-GO.** No remote push, main merge, deployment, production access, migration execution, database connection/change, evidence regeneration or test rerun occurred.

The next eligible WP-05 remediation item in the existing execution register remains **WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment** for `shared.outbox`/`shared.inbox` (legacy camel-case column naming, `text` payload representation and `timestamp` semantics), with the inbox uniqueness/multi-consumer model (R24) as a dependent follow-on; it is not authorized or implemented here. Dependencies: the integrated F-39 migration-runner guard, the 75-migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers, and the bounded local attribution/claim-index facets; shared inbox remains scaffolded/unwired (R24). Required owner decisions remain column naming/compatibility strategy, `text` versus `jsonb` payload representation, legacy `timestamp` to `timestamptz` conversion semantics, inbox uniqueness/multi-consumer model, rollout/backfill/legacy-row preflight/data remediation, and DDL lock timing/index-build/rollback sequencing. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated.

## WP-05 / F-17–F-18 bounded outbox organization attribution and partial claim index local integration on 26 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring reviewer PASS (session `924815f4-4b4f-48ef-a7c6-98504efd9017`; eligibility confirmed; 8/8 criteria PASS; no material findings; non-blocking limitations accepted), bounded local synthetic scope only, was recorded on 26 December 2026. The accepted candidate `f19b4669c4c11da9174c0ca026c1ac99fc002076` (tree `035511c920e7f08837f3af9ef5a09f6d6732968e`, sole parent `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2`) was locally fast-forward integrated into `integration/continuation-20261201` from `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2` (tree `102d6700ff66a1f4552202118ab556cd906da7c6`); ancestry is linear (`81c79ffb → f19b4669`, one commit, no merge). The 102-entry candidate seal SHA-256 is `517b8159e93d57c16824baec0e080ba244e0f23b7313f50661a772916fabd045` and remained unchanged before and after integration. The candidate worktree remained clean and unchanged. [Integration record](evidence/wp05-f17-f18-outbox-20261226/integration.md) · [Integrity receipt](evidence/wp05-f17-f18-outbox-20261226/integrity.txt)

The package adds nullable `shared.outbox."organization_id" uuid` with no default, foreign key or backfill, populated only by `OutboxService.saveEventEnvelope` from the authorized envelope organization identity, and adds partial btree index `IDX_shared_outbox_claim` on `("createdAt","id") WHERE "processed" = false AND "deadLettered" = false`. Migration `AddOutboxOrganizationAndClaimIndex1798000000011` (SHA-256 `324e5377eafc8825683c6df650fb754a4facd8e9cc703f7f824921057e95bcca`) takes the local baseline to 74 migration files: all 73 prior files preserved 73/73 (manifest SHA-256 `7a1d9b6325c104b5ab999db67d6053372da26d4419e16f08a41623fb98d5567d`) plus this additive migration; working 74 files verify 74/74 (`3d27113f3f9cba7f384e6edfad34163e685f6679a676693a182cede30d3511f9`), 12 contract digests verify 12/12 (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`), the published migration manifest is unchanged (61 entries, `304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`), and dependency/web/contract diffs are zero. Verification was reused, not re-run: typecheck/lint exit 0; fresh 74, repeat `[]`; exact 73→74 upgrade/revert/reapply/repeat; three legacy rows unchanged and NULL; index catalog and synthetic EXPLAIN using the claim index; affected hermetic 34 passed/2 skipped suites (204 passed/9 skipped, 0 failed); affected gated 32/32; API gate 151/151 including `auth-09`/`auth-10`; F-12b preservation 12/12; mutants M1/M2 assertion-killed and restored to source hashes; cleanup/Redis/process checks clean. Reviewer provenance: fresh non-authoring read-only session that reviewed source and reconciled sealed logs/manifests but did not execute jest, typecheck, lint, migrations, PostgreSQL or the API gate; no standalone reviewer-authored record exists. Accepted non-blocking limitations: raw-catalog citation for index validity is asserted in the gated spec; no full backend hermetic suite captured; local synthetic scope only with no performance claim. The seven owner-approved rulings are preserved: retain camel-case columns, `text` payloads and `timestamp` semantics (deferred facets OPEN/DEFERRED); add nullable `organization_id` without default/FK/backfill populated only from authorized `saveEventEnvelope` identity with legacy/`saveEvent` NULL and not a tenant-authorization boundary; defer inbox uniqueness/consumer wiring (R24); add one validated partial claim index non-concurrently inside the F-39 transaction with no forced-index performance claims; expand-only rollout with down dropping only new objects under data-loss, worker-quiescence and owner-approval gates.

**Updated bounded dispositions:** **F-17 bounded outbox organization-attribution facet — CLOSED — BOUNDED LOCAL SCOPE.** **F-18 bounded partial claim-index facet — CLOSED — BOUNDED LOCAL SCOPE.** **Overall F-17/F-18 remain OPEN/PARTIAL**; column naming, payload `text`, `timestamp` and inbox uniqueness/multi-consumer facets remain OPEN/DEFERRED; **R24 and R39 remain unresolved**. Production DDL lock timing and index-build strategy, mixed-writer NULL behavior and legacy attribution limits, nullable `organization_id` not a tenant-authorization boundary, rollout/rollback/data-loss sequencing (down drops the new index/column), production migration execution/data remediation/deployment and production evidence remain owner/operational obligations. Release-readiness gates retain the 2 December 2026 checkpoint classifications with the local migration annotation now 74 entries and local F-17/F-18 bounded facets verified: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope; event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED; hosted CI UNVERIFIED. **R04, R09 and R35 remain PARTIAL; F-46 OPEN; dependency-security release FAIL; F-25 publication HOLD; recovery PENDING; database-integrity release BLOCKED; pilot and production NO-GO.**

The next smallest eligible software-development package in the current execution register is **WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment** for `shared.outbox`/`shared.inbox` (legacy column naming, `text` payload representation and `timestamp` semantics), with the inbox uniqueness/multi-consumer model (R24) as a dependent follow-on. Dependencies: the integrated F-39 migration-runner guard, the 74-file migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers, and the bounded local attribution/claim-index facets closed here; shared inbox remains scaffolded/unwired (R24). Required owner decisions: column rename/replace versus compatibility views/dual-write; `text` versus `jsonb` payload representation and envelope compatibility; legacy `timestamp` to `timestamptz` conversion semantics; inbox uniqueness key and multi-consumer model/wiring; rollout/backfill/legacy-row preflight/data remediation; and DDL lock timing, index-build strategy and rollback/data-restoration sequencing. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated. This documentation-only closure commit follows the authorized fast-forward; no remote push, main merge, deployment, production access, migration execution, database change or test rerun occurred.

## WP-05 / F-12b identity-email uniqueness local integration on 26 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring reviewer PASS for the F-12b correction, bounded local synthetic scope only, including the documented rollback, migration concurrency, ICU compatibility and enumeration limitations, was recorded on 26 December 2026. The accepted candidate `1b65abb7f45ee33968b063310ac4e7296f56b4df` (tree `a0b463c5c8b806b371d5455c076faadcc7454e2b`, sole parent `3a8c77f1b46cea105aa721a4e022eab5b5cce6d7`) was locally fast-forward integrated into `integration/continuation-20261201` from `fc9fc1822d2fca2a2ca0d66c1e23680f7ff964e7` (tree `d7b5a02970a60cbf1722e79f9b1c44f4e39f4de5`); ancestry is linear (`fc9fc182 → 3a8c77f1 → 1b65abb7`). The 106-entry correction seal SHA-256 is `507ddee9184fb05a3befae06bb9024b26d92f261dbdf16d1865d4bb217ff1954`; the original candidate seal `adcbe168937ff3288acba79dc478c13cb5afed3512536102cdd7b6dfd874cdb2` (106 entries) remains unchanged. Both candidate worktrees remained clean and unchanged. [Integration record](evidence/wp05-f12b-identity-email-20261226/integration.md) · [Integrity receipt](evidence/wp05-f12b-identity-email-20261226/integrity.txt)

The package makes PostgreSQL the sole identity-email normalizer: `public.identity_email_normalize(value)` trims the exact 25 ECMAScript whitespace code points and lowercases under deterministic ICU root collation `pg_catalog."und-x-icu"`, shared by the unique expression index `UQ_identity_users_email_normalized`, a `BEFORE INSERT OR UPDATE OF email` trigger and both sides of lookups; DTOs only trim before validation and writes reload canonical rows. Global uniqueness includes inactive identities; only this index's `23505` maps to generic conflicts; login remains uniform 401. Migration `AddIdentityEmailUniqueness1798000000010` (SHA-256 `c3b4cfe7a8413c9b291b144c563c5fec11489f2c7fd94a9233acac0c688b11d9`) takes the local baseline to 73 migration files: the 72 prior files preserved 72/72 (manifest SHA-256 `f1da1e1501e001b012e5558924b4f92d539ac79059c1985e18abd665bb4b2444`) plus this additive migration; working 73 files verify 73/73 (`7a1d9b6325c104b5ab999db67d6053372da26d4419e16f08a41623fb98d5567d`), 12 contract digests verify 12/12 (`f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`), and the published manifest is unchanged. Verification was reused, not re-run. Reviewer provenance: the candidate was authored separately; the non-authoring review was read-only, reviewed source and reconciled sealed logs/manifests, and did not execute jest, typecheck, lint, migrations, PostgreSQL or the API gate; no standalone reviewer-authored record exists. Accepted limitations retained: rollback drops schema objects only and does not restore rows canonicalized by the trigger; non-concurrent validated index build and un-locked legacy guard require production writer coordination, DDL lock timing, legacy-data inventory, ICU collation/version parity, staged validation and rollback/data-restoration gates; registration 201 versus generic 409 remains a bounded enumeration risk with throttling, uniform active/inactive conflicts and uniform login 401 preserved.

Release-readiness gates retain the 2 December 2026 checkpoint classifications with the local migration annotation now 73 entries and local F-12b identity-email uniqueness verified: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 73-entry replay/upgrade, compiled runner and F-12/F-19/F-12b constraints verified); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED. Hosted CI remains UNVERIFIED. R04 and R09 remain PARTIAL; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. The next eligible software-development package is **WP-05 / F-17 — outbox/inbox event schema, uniqueness and claim-index gaps** for `shared.outbox`/`shared.inbox` (finding F-17 event schema): camel-case columns, `text` payloads, timestamps without time zone, inbox uniqueness on `correlationId` alone, missing outbox `organization_id` and only a PK index (related F-18/R39 claim-index gap). It depends on the F-39 runner guard, the 73-file migration baseline, existing outbox/inbox entities/services, WP-01 lease semantics, event envelopes and transactional outbox callers; inbox remains unwired (R24). Required owner decisions: schema/column-naming and compatibility strategy, payload `text` versus `jsonb`, timestamp conversion semantics, adding/backfilling `outbox.organization_id`, inbox uniqueness/multi-consumer model, claim-index shape/build mode/DDL lock timing, and rollout/rollback/writer-reader compatibility with legacy-row preflight and data remediation. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated.

## WP-05 / F-19 branch-settings tenant foreign-key integrity local integration on 25 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring review's overall PASS for candidate `370a916c2bfc8e56c16f1b1297a5d49f6a956684` (tree `fd8846b9fa9688d660657ee464ea9c63bc0c152e`, sole parent `35aeca3871e96417405f374e2f1a1aa7d3cd5cfe`) was recorded on 25 December 2026, and the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `35aeca3871e96417405f374e2f1a1aa7d3cd5cfe` to `370a916c2bfc8e56c16f1b1297a5d49f6a956684`. The 63-entry evidence seal SHA-256 is `d296684ea930a5d0d11ab49de2de7542644f0f53a21fb8891e3e600d0c422607` and the exact candidate diff SHA-256 is `17cdd7f178ad3b61fbd23d7ac9df8977e61c8d29ff348ec350b112c4611d334f`; the sealed evidence remains unchanged under the candidate worktree. The package adds supporting unique key `UQ_tenancy_branches_id_organization_id` and validated composite tenant FKs `FK_tenancy_branch_settings_branch_org` and `FK_tenancy_branch_settings_history_branch_org` with NO ACTION and NOT DEFERRABLE, migration `AddBranchSettingsTenantForeignKeys1798000000009` (SHA-256 `971f96eb6ce856fb53ae2ba27cad52bd759def8994f87db231502ac28d10cda8`). Verification was reused, not re-run. [Integration record](evidence/wp05-f19-branch-settings-fks-20261225/integration.md) · [Integrity receipt](evidence/wp05-f19-branch-settings-fks-20261225/integrity.txt)

The local migration baseline after integration is 72 migration files: the 71 prior files preserved 71/71 (manifest SHA-256 `4328e73889360051d7ea1862fb8b07a641e6b900e7de306430d7e5d28ff9eb55`) plus additive `AddBranchSettingsTenantForeignKeys1798000000009`; 12 contract digests verify 12/12 and no contract, dependency, existing migration or API contract changed. Protected non-target worktrees matched their preflight fingerprints; the candidate worktree remained clean and unchanged. Reviewer provenance: the parent session authored the candidate and could not act as its own independent reviewer; the acceptance review was performed by a fresh non-authoring reviewer context under strict read-only constraints, with author-session read-only corroboration, and no standalone reviewer-authored record exists in the candidate, sealed evidence or campaign repository. Recorded non-blocking owner dispositions: README rows 58–59 filename correction (authoritative sealed files `raw/wp05_f19_fk_35aeca_bad_settings-baseline-apply.log` and `raw/wp05_f19_fk_35aeca_bad_history-baseline-apply.log`); gated environment corroborated rather than directly captured in the test-log header; empty process-check output supported by sentinel verification; invalid-data capture differences limited to query-exit labels with persisted state/rows matching; reviewer provenance preserved as above.

Release-readiness gates retain the 2 December 2026 checkpoint classifications with the local migration annotation now 72 entries and local F-19 branch-settings composite tenant FKs verified: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 72-entry replay/upgrade, compiled runner and F-12/F-19 FKs verified); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED. Hosted CI remains UNVERIFIED. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. R04 and R09 remain PARTIAL; this F-19 closure covers `TENANCY_BRANCH_SETTINGS` and `TENANCY_BRANCH_SETTINGS_HISTORY` only, with broader tenant-FK policy, production orphan inventory/remediation, DDL lock timing, staged validation, deployment and rollback separately gated. The next eligible software-development package is **WP-05 / F-12b — identity-email uniqueness** for `IDENTITY_USERS.email` (finding F-12 identity-email facet; requirement R04), requiring separate owner authorization and policy decisions on uniqueness semantics/normalization, uniqueness scope including inactive accounts and duplicate handling, duplicate-registration conflict/API semantics, and validated versus staged rollout; it depends on the F-39 runner guard, the 72-file migration baseline and the existing identity/auth registration and lookup paths. The read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory is not initiated by this record.

## WP-05 / F-23/R32 branch-settings history integrity local integration on 25 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent non-authoring review technical PASS for candidate `d5fb36c955ff54d081e8ecae7f0e20d1213f0301` (tree `187e78d9a9b2eee678f3e089d6214ce3d410204d`, sole parent `96a433cb69c4914b7502f4c166f2e3d984066fde`) with a recorded owner erratum on 25 December 2026 resolved the review's sole evidence HOLD, and the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `96a433cb69c4914b7502f4c166f2e3d984066fde` to `d5fb36c955ff54d081e8ecae7f0e20d1213f0301`. The 35-entry evidence seal SHA-256 is `a6a0a1cef45b134ff1760946e80b66c3ccc2dd8a96520f727b3b3649bd58db8e` and remains unchanged under the candidate worktree. Owner erratum: the prompt and sealed README printed the parent as `96a433cb69c4914b7502f4f166f2e3d984066fde`; that is a documentation transcription error and not a candidate ancestry or implementation defect. The authoritative actual parent is `96a433cb69c4914b7502f4c166f2e3d984066fde`, matching campaign HEAD and the sealed machine-generated identity records. The original reviewer HOLD verdict is preserved unchanged in the independent review record supplied to the owner and resolved separately by this erratum; no historical evidence or sealed file was rewritten. [Integration record](evidence/wp05-f23-branch-settings-history-20261225/integration.md) · [Integrity receipt](evidence/wp05-f23-branch-settings-history-20261225/integrity.txt)

The four-file package fixes branch-settings history delta semantics and atomicity: omitted fields remain untouched, explicit null clears an override, only present and materially changed fields produce history, one row is written per changed PATCH and none for a no-op, and settings plus history commit in one transaction serialized by an authorized branch-row lock. Verification was reused, not re-run: typecheck/lint exit 0; tenancy hermetic 9 passed/3 skipped suites (94 passed/24 skipped); tenancy gated sequential 12/12 suites, 118/118 tests; branch-settings real-PostgreSQL spec 14/14; expanded API gate 149/149; three valid mutation proofs killed by assertion. The initial parallel gated attempt failed at the default 5 s `beforeAll` hook while loading 71 migrations (18 failed, 100 passed) and is retained and superseded by the sequential rerun. No migration, schema, contract, dependency or controller change occurred; 71 migration files and 12 contract digests are preserved. No reviewer-authored file record exists in the candidate evidence directory or campaign repository; the independent review verdict and original HOLD were provided in the owner decision/session record and are recorded here with that provenance limitation.

R32 remains partial overall: this closure covers the branch-settings history delta and transactional-integrity defect only; the general tenant-change audit trail and owner decision on a general audit log remain open. F-19 branch-settings parent FKs, identity-email uniqueness (F-12b), production data remediation and deployment remain separate owner-gated items. Release-readiness gates, pilot **NO-GO**, production **NO-GO**, dependency-security release **FAIL**, F-46 **OPEN**, R35 **PARTIAL**, F-25 publication **HOLD**, recovery **PENDING**, PR #65 restrictions, D8 / PROV-10 / PROV-11 obligations and off-device custody/restoration requirements remain unchanged. The next executable software-engineering package is **WP-05 / F-19 — branch-settings tenant foreign keys**, requiring separate owner authorization and policy rulings on tenant-FK shape, delete/update actions, validated/`NOT VALID` rollout and production orphan evidence/remediation; identity-email uniqueness remains a separate future package requiring authoritative policy decisions, and the read-only deployment ownership and legacy-runner inventory (D8 / PROV-10 / PROV-11) is not initiated.

## WP-05 / F-12 tenant-settings integrity local integration on 24 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Owner acceptance of the independent Claude Code review PASS for candidate `45bf2f535a0326dbc11313d727ac3e1584b23b9b` (tree `e929b07b542079cb8d1a30ba6e13da2622bf1dea`, sole parent `b195b498b46c405a860122b7410bb1a9ee58530d`) was recorded on 24 December 2026 and the accepted candidate was locally fast-forward integrated into `integration/continuation-20261201` from `b195b498b46c405a860122b7410bb1a9ee58530d` to `45bf2f535a0326dbc11313d727ac3e1584b23b9b`. The 39-entry evidence seal SHA-256 is `bc89f6a022bc75ba140fad6ea5510c23f6cafbb78eb5e5dcc1da8c02065a2e68` and the exact candidate diff SHA-256 is `b88dff29bdb7149ddd7fcaa6ce7bd79e8a4fc749a1e6cf5888a5b033765d603c`. The package adds validated unique organization ownership and a validated organization parent FK on `TENANCY_TENANT_SETTINGS`, deterministic 409 conflict mapping, real-PostgreSQL concurrency and tenant-isolation verification, and an expanded 149-check API gate. Verification was reused, not re-run. [Integration record](evidence/wp05-f12-tenant-settings-20261224/integration.md) · [Integrity receipt](evidence/wp05-f12-tenant-settings-20261224/integrity.txt)

The local migration baseline after integration is 71 migration files: the 70 parent migrations preserved 70/70 (`ab347a0f743f5c95d718404d6418120ff7b87cdcded5da26adb517bfc1bee5e1`) plus additive `AddTenantSettingsOrganizationConstraints1798000000008` (SHA-256 `b2ddb36006cfabc771d8deadcfed0b2b8b13c80a1ba6943d5e4fd966b903fb93`). The candidate worktree remained clean and unchanged. Four protected worktrees matched their retained fingerprints; the protected main developer checkout carried a pre-existing status delta made before this session (no edit by this pass), and all five protected worktrees were unchanged across the pass.

Release-readiness gates retain the 2 December 2026 checkpoint classifications and the IV-01 local-scope annotations, with the local migration annotation now 71 entries and local F-12 tenant-settings uniqueness/FK verified: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 71-entry replay/upgrade, compiled runner and F-12 FKs verified); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL; auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED. Hosted CI remains UNVERIFIED. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. Identity-email uniqueness remains a separate future package requiring authoritative policy decisions. The next executable software-engineering package is **F-23 / R32 — branch-settings history delta correctness and transactional atomicity**, awaiting separate owner implementation authorization. The read-only deployment ownership and legacy-runner inventory (D8 / PROV-10 / PROV-11) is not initiated by this record.

## WP-05 / F-12-IV-01 integrated verification and local artifact assurance on 24 December 2026

**CLOSED — BOUNDED LOCAL SCOPE (owner accepted 24 December 2026). INTEGRATED VERIFICATION — INDEPENDENT PASS (Package 1). LOCAL ARTIFACT ASSURANCE — INDEPENDENT PASS (Package 2).** [MEASURED]

Preflight confirmed campaign `integration/continuation-20261201` at `deacfe5053bfa10dc7375d9a224dca32a821f6fa`, tree `11f7f45ecc910928692a9a5abd108352f682e540`, the frozen source `7f76bd1bdfc1291b84298e7466f9a8b8469c921b`, tree `d2da3c7cff2afafee0f25fef8c740020684a9f1e`, 70 ordered local migrations against the 69 published baseline, 12 contract digests, five protected worktrees (canonical `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce`) and the retained seals. [Preflight capture](evidence/wp05-f12-iv-20261224/preflight.txt) · [Evidence record](evidence/wp05-f12-iv-20261224/README.md)

Package 1 passed independent review for the bounded local scope: fresh 70-migration replay, repeat no-op, exact 69-entry upgrade, 147 compiled API HTTP checks, 39 PT HTTP checks, 186 shared PostgreSQL tests, 77 dedicated PostgreSQL tests, 229 opt-in PostgreSQL tests, 10 F-25 refresh-rotation tests (nine in the full retry plus one focused rerun under an increased outer Jest watchdog), 83 web tests and four static commands, with 137 opt-in, 54 historical-finance and 48 browser identities carried forward and 376 default shared skips dispositioned once. The 86-entry seal SHA-256 is `3b6ca40f9757c42db70bd19adfcd91bb99154540fc74b46d74ee9c2e7ad777bf`; non-authoring reviewer `/root/independent_review` recorded PASS in [REVIEW.md](../../gym-saas-independent-review-7f76bd1b/coverage/independent-acceptance/REVIEW.md) and performed no independent rerun of the compiled HTTP, Jest or Playwright suites.

Package 2 verified the API builder and production images and packaged web standalone artifact against the same frozen source: pinned base digests, `GIT_REVISION` provenance, build-info fingerprint `sha256:6c3c04dd782f8a40b3156e087b71bab882389398fecf078d28f461f165eb5a56` (449 files), the 70-entry compiled migration ledger and status, 12 accepted contract digests and 40 compiled contract files in the image, dependency/manifest inventories, CycloneDX SBOMs and offline Trivy 0.77.0 scans (builder 41 rows, production 0, web 0), API and web smoke tests, cleanups and a 0-match secret scan. The 3193-entry seal SHA-256 is `1d6719a6642a27c24d96b220b5ddd18fe4f795c0b257c167d085b3bde7d6fbe1`. The independent non-authoring reviewer recorded **PASS** in [package2-review.md](../../gym-saas-independent-review-7f76bd1b/coverage/independent-acceptance/package2-review.md) (SHA-256 `1035cd73bc44ced67f2aff6fcd59e56f2728830ab636da98e9f2be135bf8a37a`), separately from Package 1 `REVIEW.md`; owner acceptance was recorded on 24 December 2026. Local artifact assurance is not production artifact or deployment assurance; broader F-12 findings, integrated release readiness and production artifact assurance are not closed.

Release-readiness gates retain the 2 December 2026 checkpoint classifications with these local-scope additions: baseline reconciliation PARTIAL (campaign local, PR #65 unmerged); architecture conformance PARTIAL; tenant security PARTIAL; financial correctness PARTIAL; database integrity BLOCKED at release scope (local 70-entry replay/upgrade, compiled runner and F-12 FKs verified); event reliability PARTIAL; API and frontend integration PARTIAL; regression testing PARTIAL (integrated local regression verified; browser carried forward; full hermetic default suite not in this matrix); auditability PARTIAL; observability PARTIAL; backup and disaster recovery BLOCKED/PENDING; performance and load testing BLOCKED; deployment and rollback readiness BLOCKED. Hosted CI remains UNVERIFIED. Earlier watchdog/timeout attempts remain visible and are superseded by exit-0 reruns. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO carry forward without waiver. Next authorized roadmap package at this checkpoint: **WP-05 / F-12 — Tenant-settings database and tenant-integrity constraints**, authorized for clean-worktree local implementation on 24 December 2026. **Superseded 24 December 2026:** the tenant-settings package was locally fast-forward integrated and closed — see the top section; the local migration baseline is 71 entries after that integration (the 70-entry figures above remain the measured IV-01 checkpoint). Identity-email uniqueness remains a separate future package requiring policy decisions. The read-only deployment ownership and legacy-runner inventory (D8 / PROV-10 / PROV-11) is not initiated by this record.

## WP-05 / F-12 member-profile FK local integration on 23 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** The owner decision “Adopt Critical Path and Authorize Integrated Verification” confirmed acceptance and local fast-forward authority for the exact candidate. The approved fast-forward advanced `integration/continuation-20261201` from `6c5e80190a662cb0d0a1bd757d71531bf23549fb` to `7f76bd1bdfc1291b84298e7466f9a8b8469c921b`, tree `d2da3c7cff2afafee0f25fef8c740020684a9f1e`. The resulting source revision is frozen for integrated verification and local artifact assurance. The closure record is documentation only.

The one-file implementation adds the validated, non-deferrable `member_id` parent FK with NO ACTION for deletes and updates. The existing independent PostgreSQL PASS and author regression evidence were reused. Preflight matched the exact Git diff, the 107-entry combined seal `49ed2c13890b39cb72cf83f959673acd9f58019a1882682513552a375e900a5b`, 69 prior migrations, 12 contracts, five protected worktrees and five prior evidence seals. [Sealed evidence](../../gym-saas-wp05-f12-profile-6c5e8019/coverage/wp05-f12-profile/README.md) · [Independent review](../../gym-saas-wp05-f12-profile-6c5e8019/coverage/wp05-f12-profile/independent/review.md)

The [ordered 70-entry migration ledger](evidence/wp05-f12-profile-20261223/ordered-migration-ledger.tsv) reconciles the sealed 69-entry preflight ledger and the successful 70-entry fresh replay with the exact source file inventory. Its SHA-256 is `e1ca1ab63087536fecf0e0649bf35852da306ff6a1c9487ed88da972784cd10f`. The 67-entry PT and 68-entry settlement fixtures retain their historical scope. Existing deployment and release restrictions remain in force.

## WP-05 / F-39 migration runner local integration on 23 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** The owner accepted the independent 18-outcome PostgreSQL replay and authorized the fast-forward of `integration/continuation-20261201` from `f559c94f91b697e81f44a9c65a25b5155ccbda12` to `fb8f241e9b014ea99dea51ee00e3546a1330d976`, tree `4f5bcecc48e233aeb1950d53204daa0ce261c7eb`. The approved nine-file implementation routes supported apply/revert through a single database-local advisory lock and refuses production API automatic migrations. All 69 published migration hashes, 12 accepted contracts, five protected worktrees and the 289-file evidence seal verified. [Owner decision, review and integration](evidence/wp05-f39-20261223/integration.md)

The initial npm smoke attempt timed out before status reported. The successful rerun used ts-node transpile-only after the separate candidate typecheck and passed all 55 compiled HTTP checks. The historical settlement fixture retains its ordered 68 entries. The separate PT HTTP fixture retains its 67-migration limitation and the downstream assertions remain unexecuted on the recorded 68- and 69-migration attempts.

F-39 production readiness remains open under D8 and PROV-10/11. The next bounded package is a read-only deployment ownership and legacy-runner inventory from retained, authorized records. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.

## WP-05 / F-12 member identifier local integration on 22 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** The owner accepted independent PostgreSQL verification and authorized the fast-forward of `integration/continuation-20261201` from `c81414017d58af587605ee0fe8672f4e1a74a22f` to `5d07240d8fe701f5d2c665126d509bbdb0ba0d70`, tree `cb7295bfff75ab87822d6d5582efde55b3445f67`. Migration `AddMemberIdentifierMemberForeignKey1798000000006` enforces parent existence for `MEMBERS_MEMBER_IDENTIFIERS.member_id`. The 80-file seal, all 68 prior migration hashes, 12 accepted contract files, five protected worktrees and retained prior evidence verified. [Owner decision, independent acceptance and integration](evidence/wp05-f12-20261222/integration.md)

The historical settlement-cutover suite retains its original ordered 68-entry ledger and reversal assertions. The separate opt-in PT HTTP fixture requires exactly 67 migrations and stopped on both the accepted 68-migration control and the 69-migration candidate. Its downstream assertions were unexecuted in both runs. The previously accepted 67-migration PT replay and outstanding PT policies retain their dispositions.

Production orphan prevalence, DDL lock duration and validation timing, writer coordination, migration-runner mutual exclusion, and deployment sequencing and rollback readiness require separate evidence and authorization. The broader F-12 findings remain open. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.

## WP-10 CI workflow hardening local integration and closure on 22 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] With owner acceptance and independent read-only PASS, `integration/continuation-20261201` fast-forwarded from `c694c28e2df573a43258a4dc3fb46b663a81e271` to `d528e86da3f1c0d58e4ebe2efd1b695d17698783`, tree `c760fcdb3e45a63feaf871b6a91cfc8137d4acf8`. The sole implementation file pins four Checkout and three Setup Node steps to upstream v4.4.0 commits and explicitly disables Checkout credential persistence in all four jobs. Workflow structure, check identities, permissions, synthetic services, cache and install controls verified. Published migrations, accepted contracts, protected worktrees and prior evidence verified. [Integration and review record](evidence/wp10-ci-hardening-20261222/integration.md)

Hosted CI remains **UNVERIFIED**. Upstream npm and Next.js bundled minimatch findings remain **OPEN**. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.

## WP-10 shared TypeScript ESLint local integration and closure on 22 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] With owner authorization and independent read-only PASS, `integration/continuation-20261201` fast-forwarded from `21dcf2eb058fc1473efdc17ec43c7f440d152d33` to `66aed1e8a262911a1663c2d82b960ded2d73e1aa` at tree `40d11b9b7c343bc23f9a8c25469f5593547f1967`. The 105-entry evidence seal, 68 published migrations, accepted contract files and five protected worktrees verified. The closure record identifies the independent review and owner authorization. [Local integration record](evidence/wp10-shared-eslint-20261222/integration.md)

Root and contracts now resolve TypeScript ESLint `8.76.0` and native `minimatch@11.0.13`, with the v6 override retired and prior lint, tooling, lifecycle and production graph controls preserved. The fresh full audit moved from six moderate entries attributed to two minimatch advisories to zero. The scoped API and web production reports each recorded zero. The historical glob applicability assessment is a separate read-only follow-up. [Dependency register](evidence/wp10-dependency-security-20261203/register.md)

WP-10-R1 and F-01 retain their bounded local closures. Glob applicability OPEN, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.

## WP-10 F-01 local integration and closure on 21 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** Under owner authorization and the independent PASS recorded on 21 December 2026 in “Review WP-10 F-01 evidence” (chat `01a297d9-99de-74f1-916e-73b15d11c1ff`), `integration/continuation-20261201` fast-forwarded from `43a8baac3c8aa95ed1dabeaf7ebaac4b53cd3de0` to `b0210ae357a024bd968c6de7f7fe9c429143d28f` (tree `9465ac57fa6c54a8bdb4342de641728a96d2786e`). The original eight-entry seal is `ec8939967ea21ffd763b14c0a47499433b344aca219cba2a712ba9e49b63e67a`. The 205-file supplement manifest SHA-256 is `53e2f535fff37b0de6b1ef95d7f00b97e836dfe4dedbedb85cfcf9010bdd4958`. [Original evidence](evidence/wp10-f01-semver-20261221/README.md) · [Supplementary evidence](../../wp10-f01-evidence-supplement-20261221/README.md)

Six development-only `semver` lockfile paths advanced from `6.3.1` to `6.3.2`, removing `GHSA-rfgr-cjwv-66j6`. The recorded full audit fell from 30 to 29 moderate findings. Both recorded API and web production audits reported zero findings. The `ts-jest` fix suggestion moved from `27.0.3` to `25.5.1`, with installed `29.4.12` and advisory attribution unchanged. The cause of the historical suggestion drift is unverified and does not block this closure.

Lifecycle controls passed in the controlled replay. Effective configuration and script execution during the original install remain historically unverified. Preflight verified all 68 published migrations, 12 accepted contract files and five protected worktree fingerprints.

F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.

## WP-10-R1 local integration and closure on 21 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] Under owner authorization and the independent PASS dated 21 December 2026, 11:27 IST, `integration/continuation-20261201` fast-forwarded from `96ae6189127c9c3e443acbe50f8a26a1f100a19f` to `ccd590283e37a7e67a5fd1b178ba7ef7c9315858` (tree `ef6c712b4b106b93e8a2ee128f7722b0419a4966`). The sole candidate change was `Dockerfile`. Preflight verified the 70-entry R1 seal (`58bcfb26db5d225dc9969b4c82e1688ed17c1c37b3cc79b4c907113c3e1f548a`), the original WP-10 and custody seals, all 68 published migrations, all 12 accepted contract files and the protected worktree fingerprints. [Sealed local evidence](../../wp10-r1-custody-793d4bb7/sealed-wp10-r1-ccd59028/REVIEW.md)

**Outstanding.** F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO. Builder-stage and frontend release evidence, Node and native-binary coverage, nested-manifest coverage, off-device custody and independent restoration remain open. The container severity threshold, findings disposition, required coverage, patch automation and rollout obligations remain owner decisions. [Approved patch policy](security-plan.md#application-security)

**Next eligible security work.** The WP-10 F-01 follow-up is a bounded assessment of the 30 moderate full-lock build/dev/test entries across four advisories. It requires separate owner authorization. Any dependency or CI changes and policy or risk decisions require their own approval. [Dependency register](evidence/wp10-dependency-security-20261203/register.md)

## Opt-in integration review on 19 December 2026

**PASS — LOCAL OPT-IN REPLAY.** [MEASURED] A fresh replay from the reviewed candidate passed all 366 matching case identities across 17 suites, with zero failures or skips. The three affected suites were also run against accepted hosted commit `1141af94fd59d47b2c05a6e254f5a0ca82e51771`. They reproduced the 14 original failures (six provider dispatch, seven renewal cancellation and one provider currency), plus two provider-dispatch timeouts. All 16 cases passed in the candidate.

Provider dispatch and renewal cancellation require exactly 68 applied migrations with no configured migrations pending. The provider currency spec supplies complete synthetic evidence through the recording transport and preserves the original Stripe SDK request and settlement assertions. Root typecheck and lint passed. Application code, all 68 published migrations, four applicable prior evidence seals, the five protected worktrees and the historical finance predecessor were verified unchanged. The private execution-evidence manifest SHA-256 is `2e2261c98f05dabc89b7ec4ded7f3902d86c8d8b91c03a24365df9b23570b588`. [Opt-in inventory](evidence/shared-ci-fixtures-20261218/README.md#skip-reconciliation)

F-46 remains OPEN, R35 PARTIAL, dependency-security release FAIL, and pilot and production NO-GO.

## Hosted CI verification for PR #65 on 18 December 2026

**PASS — HOSTED PR CHECKS.** [MEASURED] Draft PR #65 for `integration/continuation-20261201` was verified at `1141af94fd59d47b2c05a6e254f5a0ca82e51771`. The first hosted run exposed a Redis connection during the hermetic `AppModule` boot spec. Commit `1141af94` supplies in-memory cache options before Nest initializes the cache and retains the boot and dependency-injection checks. The follow-up run passed `ci (24)`, `web` and `integration`. The `docker-image` job skipped by design for pull requests. PR #65 remains open and unmerged. [PR](https://github.com/gopi-AI/Gym-Management-SaaS/pull/65) · [Passing workflow run](https://github.com/gopi-AI/Gym-Management-SaaS/actions/runs/50322067355)

## Opt-in integration verification on 18 December 2026

**PASS — LOCAL OPT-IN SCOPE.** [MEASURED] All 366 case identities in the shared CI skip inventory passed across 17 suites with zero failures or skips. The first run at `1141af94` passed 352 cases and failed 14 across provider dispatch (6), renewal cancellation (7) and provider currency (1). Provider dispatch and renewal cancellation now require an up-to-date migration ledger so their fixtures include settlement discrepancies. The provider currency spec uses the recording transport to return a complete synthetic Stripe response while preserving the request and settlement assertions. The three corrected suites passed 33/33, 17/17 and 10/10 on fresh databases, and the 14 other suites passed 306/306 on the initial run. Full Jest case names matched the inventory. [Opt-in inventory](evidence/shared-ci-fixtures-20261218/README.md#skip-reconciliation)

The run used Node 24.20.0, PostgreSQL 16.15 and Redis 7.4.11 on disposable loopback services. The pre-66 ledger reporting fixture started at 65 and applied the remaining migrations after seeding. The credit note allocation and payment methods fixtures retained their 66-migration ledger. The settlement cutover suite created and migrated its own databases. Root typecheck and lint passed, and the disposable services were removed. The fixture changes and this record are local.

The browser and remaining fault-injection items, platform and artifact verification, custody and restoration remain outstanding. F-46 remains OPEN, R35 PARTIAL, dependency-security release FAIL, and pilot and production NO-GO.

## Shared CI fixtures bounded local closure on 18 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] The owner-authorized candidate descends from independently reviewed historical finance candidate `97066bdd6b313204c2cf90600416bde2370b74d8` at the accepted campaign base `0829d613d885781010e6d9bd158dcd36b1c711ec`. It gives loyalty accrual, CRM transactional publication and outbox lease separate fully migrated databases. The membership renewal change completes the synthetic provider response using the existing test helper and preserves the financial assertions. Independent non-authoring review passed at sealed commit `26efcc4358a5be5b21a81a229d27f29e9f21bde8` after checking all 59 inputs. [Evidence and owner decisions](evidence/shared-ci-fixtures-20261218/README.md) · [Independent acceptance](evidence/shared-ci-fixtures-20261218/independent-review.md)

The shared gate passed 186 cases in both local worker modes, and the three dedicated suites passed 77. All 80 prior failures now pass. The 366 existing opt-in skips were matched by full identity across 17 suites. The historical finance runner passed all 54 cases with natural process exit. The compiled HTTP gate passed 147/147. All 68 published migrations, the protected worktrees and prior evidence seals verified. Fresh audits reported zero production findings for root and web. [Verification totals](evidence/shared-ci-fixtures-20261218/raw/verification-summary.json)

At this local checkpoint, hosted CI and PR evidence were the next verification gate. See the hosted and opt-in verification above for subsequent results. At that checkpoint, the opt-in tests, browser and fault-injection items, platform and artifact verification, custody and restoration were outstanding. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot and production NO-GO carry forward.

## SEC-04 upload-limit local integration on 17 December 2026

**INTEGRATED — BOUNDED LOCAL FAST-FORWARD.** [MEASURED] The independently accepted SEC-04 closure `196dd8477edb5c9e7754c6cfdd07de2b58c57f59` (tree `f80254814520bf5b927972fc9704727dd49a2936`) advanced `integration/continuation-20261201` from `f7402b7abed5a362ad2e3d89de32829c8efebc74`. Ancestry, independent acceptance, the 76-input seal and all five protected worktree fingerprints verified. This integration record changes documentation only. [Local integration evidence](evidence/sec04-upload-limits-20261217/integration.txt) · [Independent acceptance](evidence/sec04-upload-limits-20261217/independent-review.md)

The next proposed local scope is separate CI provisioning for the pre-66 finance fixtures, subject to owner authorization. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO continue.

## SEC-04 member document upload-limit closure on 17 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] The owner-approved route policy at `8b8eba34`, implemented at `680c401a`, allows up to 10,485,760 file bytes, 10 non-file fields and 20 multipart parts on `POST /v1/members/:memberId/documents`. The single attached file and existing rejection envelopes are preserved. The route cap replaces the SEC-07 framework parts fallback for this route. Independent non-authoring PASS `865e08a98ce5db27ab52932f883db36dc8c7a4ca` reviewed the sealed candidate `31bfbc6c3b363a9d6051523e0c20e69798690f6a` (tree `41ee0f9be57d5dfdaa2dc9769b7e7ac4d4a1c6a4`). The 76 inputs verified under manifest SHA-256 `7f055340cf63a23ca8d3bc4d50c69b269ab17ddee1eae755ad26a9b820847e8f`. [Support and result evidence](evidence/sec04-upload-limits-20261217/README.md) · [Independent acceptance](evidence/sec04-upload-limits-20261217/independent-review.md)

All 18 compiled upload checks, 156 hermetic tests, 45 real PostgreSQL member tests, and 147 protected HTTP identities passed. The rejected-upload checks verified document, consent, outbox and synthetic storage state preservation. All 68 migration hashes and five protected worktree fingerprints verified. Production and web-production npm audits recorded zero findings. The full audit recorded the same 30 moderate findings as SEC-08. [Verification totals](evidence/sec04-upload-limits-20261217/raw/verification-summary.json) · [Audit comparison](evidence/sec04-upload-limits-20261217/raw/advisory-baseline-comparison.json)

**Outstanding.** The SEC-07 KeyvAdapter bridge and Multer exception mapping retain their accepted criteria. Historical browser failures and skips, shared CI finance fixture provisioning, release platform and artifact verification, off-device custody and independent restoration, and remote CI/PR evidence remain outstanding. F-46 remains OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO. The next proposed bounded local package is SEC-08’s outstanding CI provisioning for the pre-66 historical finance fixtures, subject to owner authorization.

## SEC-08 local campaign integration on 17 December 2026

**INTEGRATED — BOUNDED LOCAL FAST-FORWARD.** [MEASURED] The accepted SEC-08 closure `13bd343b4b5b73b23b68a0b846f9a1e418c3b12e` (tree `29aa59f0ee8490082c01a6e93327187b40586975`) advanced `integration/continuation-20261201` from `a14d5b5bdce31d8d1b6edcb56e20d15dfb8fd7ad` after ancestry, independent PASS, 275/275 manifest entries and preservation checks verified. The five protected worktrees matched and only the authorized campaign checkout changed across the fast-forward. This integration record changes documentation only. [Integration evidence](evidence/sec08-glob-orm-20261217/integration.txt) · [Independent acceptance](evidence/sec08-glob-orm-20261217/independent-review.md)

F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO continue. The next proposed eligible scope is the separate SEC-04 residual upload-limit hardening package with owner authorization.

## SEC-08 glob-family and ORM compatibility closure on 17 December 2026

**CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED] The owner-authorized package was verified against `a14d5b5bdce31d8d1b6edcb56e20d15dfb8fd7ad` (tree `23b45e84dc3977ab582e06c17bf8d598a06b9982`). Implementation commits `7f7329d9`, `5a702975`, `ac545967`, `16e7b79c` and `5abee06d` cover brace-expansion, the TypeScript ESLint graph, the scoped TypeORM glob override and the finance fixtures. TypeORM remains on 0.3.31. The independent review recorded PASS in `9d736cb4a93ce5bb23792cca05796cd7356aca28` against evidence commit `08dd774240d2fc9e7007a94b7931c45a110623a6` (tree `79b00ac6ba7e1789e556ece7970d35a223c5f54d`). The sealed 275 inputs verified under manifest SHA-256 `a34fbd04a34587b2860712c3ff290ced0069b6b2e8bb674ccea5e3284c07596e`. [Evidence](evidence/sec08-glob-orm-20261217/README.md) · [Independent acceptance](evidence/sec08-glob-orm-20261217/independent-review.md)

**Verification and disposition.** Production npm audit went from four entries to zero, full from 33 to 30 moderate entries, and web production stayed at zero. Seven distinct advisories disappeared from both the full and production reports. The compiled HTTP gate passed all 147 unchanged identities. The full hermetic replay passed 2,112 tests, web unit passed 83, PostgreSQL/Redis regression passed 134, the corrected finance fixtures passed 54 on each pin, and reconciliation passed 12. Full AppModule OpenAPI matched across the three pins. PostgreSQL physical schema, entity and migration identities and RLS metadata matched. Existing schema-builder diagnostic statements reordered with the same contents. All 68 published migration hashes and five protected worktree fingerprints verified. Browser outcomes matched the accepted identities of 39 passes, six failures and three skips. [Verification totals](evidence/sec08-glob-orm-20261217/raw/verification-summary.json) · [Advisory comparison](evidence/sec08-glob-orm-20261217/raw/advisory-delta.json)

**Outstanding.** F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO. SEC-04 application upload limits, the SEC-07 multipart, KeyvAdapter and Multer exceptions, historical browser failures, fault-injection skips, the shared CI database fixture provision, platform and release-artifact verification, custody/restoration and remote CI/PR evidence remain open. The next proposed eligible security scope is separate SEC-04 residual upload-limit hardening, subject to owner authorization. [Owner decisions](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#sec-08-owner-authorization-and-dispositions--17-december-2026)

## SEC-07 campaign integration on 17 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-07 remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 17 December 2026, accepted SEC-07 closure `7447dd2ad0a243a96a6c86c835df25d48dd94f62` (tree `7176764eede4ebdc2d884e1b37deff3510e036aa`) was fast-forwarded locally onto `integration/continuation-20261201` from baseline `4987e4fd1d2600bf8e024e1a9c5f8047a5249835`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `4987e4fd` and `32021477`/`071c0142`/`8475e075` ancestors, four SEC-07 commits after baseline (implementation `32021477`, evidence `071c0142`, independent review `8475e075`, closure `7447dd2a`), sealed manifest 256/256 OK (SHA-256 `a8a9c18ead37dda936182e3124c1f5d10048222002a3b9b725eef6564e2c89ac`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3, SEC-02B, SEC-03B, SEC-04, SEC-05, SEC-05A, SEC-06 and baseline-control worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec07-nest-integration-20261217/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-07 evidence without repetition: clean install (`npm ci` exit 0, 961 packages; signatures 959/136; `npm ls` exit 0), registry/OSV/advisory checks pass (all 12 targeted advisory IDs absent), root/web typecheck/lint exit 0, contracts/backend builds exit 0, full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2112 passed/2787; Redis db15 0 before/after), web unit 9 suites/83 tests, web production build exit 0 (19/19 static pages), standalone smoke pass, express/OpenAPI/js-yaml/qs baseline-vs-candidate probes identical with recorded multipart parts-limit exception, upload security 11/11 both pins, compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, lifecycle/CORS/shutdown pass, browser fresh 39/6/3 reconciled to accepted SEC-05/SEC-02B identities, real-PG integration 10/13 cases/130 tests + outbox 4/4 + reconciliation 12/12 with pre-existing stale-fixture failures baseline-identical, audits exit full 1/production 1/web production 0 with full 33 (26/7/0), production 4 (3/1/0), web production 0, overrides retired, independent review PASS at `8475e075`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-07 closure commit `7447dd2a`; no source file changed. SEC-07 remains CLOSED — BOUNDED LOCAL SCOPE; compatibility exceptions and removal criteria recorded in the package README §6 carry forward; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, the two pre-existing stale-fixture integration specs, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation, platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-08 glob-family tooling and ORM release compatibility**, subject to separate owner authorization; SEC-05A and SEC-06 are not reopened.

## SEC-07 Nest major migration closure on 17 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 17 December 2026, SEC-07 was implemented against accepted campaign baseline `4987e4fd1d2600bf8e024e1a9c5f8047a5249835` (tree `c7f34f6ea7459bc9e6ca319d5ffa4560a3422dba`) on branch `fix/sec07-nest-4987e4fd` in `/home/cyberbeast/Projects/gym-saas-sec07-nest-4987e4fd`. Implementation commit `32021477b2edc446abd7aac6be61102b2d34c31e` (tree `bb267671761a1ddd0d4d4369f50e9bfd9c5ffd10`) migrates Nest 10.4.22 to Nest 11.2.14 with compatible companions/platform dependencies and 18 source/test compatibility files; evidence commit `071c014245f55dc2ad87a66593198a06c0fd8ece` (tree `f3e0227056572a59e7f2f1b918d3705b3da6bb38`) records verification on sealed manifest `docs/evidence/sec07-nest-major-20261217/reviewed-inputs.sha256` (SHA-256 `a8a9c18ead37dda936182e3124c1f5d10048222002a3b9b725eef6564e2c89ac`, 256 entries, 256/256 OK). Independent non-authoring read-only review PASS recorded at `8475e0758fa9c5f8964145dae7ddc7c65debb236` (tree `90229acad560ff8dbdbc8cd3550d06d0a5e52653`); no material defect or scope/integrity discrepancy was found. [Evidence](evidence/sec07-nest-major-20261217/README.md) · [Independent review](evidence/sec07-nest-major-20261217/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (961 packages; `npm audit signatures` exit 0, 959 signatures/136 attestations; `npm ls` exit 0); root/web typecheck/lint exited 0; contracts/backend builds exited 0 (build-info revision `32021477b2ed`, source fingerprint `sha256:b835c8cf183d1cc0fdd141bbfecf587b8a84056ded41f43c9e928ded56ef61fe`, 445 source files); full backend hermetic Jest exited 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2112 passed/2787; Redis db15 0 before/after); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; express/OpenAPI/js-yaml/qs probes pass (OpenAPI document SHA-256 `c41eff8a…`, YAML `d5761dd9…` identical; 5 schemas, 5 refs, 4 endpoints and security declarations identical; js-yaml hostile inputs neutralized); upload error contract 5 established cases identical and upload security 11/11 on both pins; compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, webhook checks `wh-01`..`wh-08`/`wh-sec01-01` pass; fresh browser 39 passed/6 failed/3 skipped equal accepted SEC-05/SEC-02B identities, 0 occurrences of 429; integration 10/13 cases/130 tests pass, corrected outbox replay 4/4, runtime settlement/reconciliation 12/12, two historical-fixture specs (`manual_settlement` 30, `webhook_event_lease` 21) fail identically on baseline control due to the pre-existing 65-migration fixture guard (68 migrations now published) and are reported, not suppressed; audits exit full 1/production 1/web production 0 with full 33 (26 moderate/7 high/0 critical) vs baseline 40, production 4 (3/1/0) vs baseline 10, web production 0 vs baseline 0; removed 7 `@nestjs/*` entries full/6 production, added `[]`; all 12 target advisory IDs absent; overrides `body-parser`, `multer` and scoped Swagger/js-yaml retired under recorded criteria, while `qs 6.16.1` and `cross-spawn 7.1.1` are preserved; 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), other snapshotted worktrees unchanged except candidate. Compatibility exceptions and removal criteria are recorded in the package README §6 (framework multipart parts limit 1000, Express `extended` query parser, cache-manager 6/KeyvAdapter bridge, multer message-prefix mapping).

**Outstanding obligations and next package.** [MEASURED]
F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL (remaining highs full: `@typescript-eslint/*` five, `brace-expansion`, `minimatch`; production: `brace-expansion`; web production none). Six historical browser failures and three explicit fault-injection skips remain; the two pre-existing stale-fixture integration specs remain reported; SEC-04 residual upload `fileSize`/`fields`/`parts` limits remain a separate security-hardening obligation; hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device storage, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-08 glob-family tooling and ORM release compatibility**, subject to separate owner authorization; SEC-05A and SEC-06 are not reopened.

## SEC-06 campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-06 remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, accepted SEC-06 closure `ea8ac3bc79e6c0b906a47b5b13d8b27b02b76eac` (tree `16e4573432d530fb355d9f8947b97bbdb798f5ec`) was fast-forwarded locally onto `integration/continuation-20261201` from baseline `60f8f5082dac7536d6560b67e50b2550b5cc62aa`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `60f8f508` and `98fbf23f`/`ef8cbc07`/`36943740`/`4824bff9` ancestors, seven SEC-06 commits after baseline (qs implementation `12953d4c`, qs evidence `98fbf23f`, owner decision `38ade232`, override implementation `ef8cbc07`, override evidence `36943740`, independent review `4824bff9`, closure `ea8ac3bc`), sealed manifest 100/100 OK (SHA-256 `a5ca72b8ce32f8931fbf2bd13c4f9ef6def06303b2b634f843bb4a9c64cfd01f`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3, SEC-02B, SEC-03B, SEC-04, SEC-05 and SEC-05A worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec06-serializer-integration-20261216/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-06 evidence without repetition: clean install (`npm ci` exit 0, 988 packages; single top-level `js-yaml@4.3.2`; nested 4.1.0 removed; `npm audit signatures` exit 0 with 986 signatures/132 attestations), registry/OSV/parent checks, scoped dependency delta check, baseline-vs-candidate js-yaml and OpenAPI probes (controls identical, hostile inputs neutralized, semantic equivalence), root/web typecheck/lint exit 0, contracts/backend builds exit 0, full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770), web unit 9 suites/83 tests, web production build exit 0 (19/19 static pages), standalone smoke pass, compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, browser evidence reused from accepted SEC-05 (39/6/3 reconciled), audits exit full 1/production 1/web production 0 with full 40 (33/7/0), production 10 (9/1/0), web production 0; removed `js-yaml`, all five target js-yaml advisory IDs absent, independent review PASS at `4824bff9`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-06 closure commit `ea8ac3bc`; no source file changed. SEC-06 remains CLOSED — BOUNDED LOCAL SCOPE; the dependency override exception and removal criteria recorded in the package README §6 carry forward; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation, platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-07 Nest major migration**, subject to separate owner authorization; SEC-05A is not reopened. **Superseded 17 December 2026:** SEC-07 completed and closed bounded local scope; see top closure section.

## SEC-06 backend serializer and Swagger closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner Option A authorization of 16 December 2026, the SEC-06 continuation was implemented against accepted campaign baseline `60f8f5082dac7536d6560b67e50b2550b5cc62aa` (candidate baseline `98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0`) on branch `fix/sec06-serializer-60f8f508`. The owner decision was recorded before implementation at `38ade2328f54bbdcc58253cf51de5309e7c9d044`. Implementation commit `ef8cbc07edb510b0d914d9b53958daeb766f7050` (tree `697c9ca7dead2d3b519e8c7b90bd7e422dd8d08f`) adds only the nested root override `@nestjs/swagger: { js-yaml: "4.3.2" }` and removes the stale nested `js-yaml@4.1.0` lock entry (top-level `js-yaml@4.3.2` `dev` flag removed); `qs@6.16.1`, Nest `10.4.22` packages, source, schema and migration files are unchanged. Evidence commit `369437403e105c469c8ae70a50dc686f3f01482c` records verification on sealed manifest `docs/evidence/sec06-serializer-override-20261216/reviewed-inputs.sha256` (SHA-256 `a5ca72b8ce32f8931fbf2bd13c4f9ef6def06303b2b634f843bb4a9c64cfd01f`, 100/100 OK). Independent non-authoring review PASS recorded at `4824bff99e407b18176102fec039c9e00e4aeaa3`; no material defect or scope/integrity discrepancy was found. [Evidence](evidence/sec06-serializer-override-20261216/README.md) · [Independent review](evidence/sec06-serializer-override-20261216/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (988 packages; single top-level `js-yaml@4.3.2`; nested 4.1.0 removed; `@nestjs/swagger@8.1.0` resolves `js-yaml@4.3.2 overridden`; `npm audit signatures` exit 0, 986 verified signatures and 132 verified attestations); fresh registry/OSV/parent checks passed (47 Nest 10-compatible Swagger versions pin `js-yaml 4.1.0`; all five js-yaml advisories fixed by 4.3.2); root/web typecheck/lint exited 0; contracts/backend builds exited 0 (build-info source fingerprint `sha256:7d189bb14e6d4d901f2aab4836a585b0960c3538bbebb16f624f0e8499f2d1dd`, 445 source files, revision `ef8cbc07edb5`, file SHA-256 `8b7da5e2…`); full backend hermetic Jest exited 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770 total; 88.354 s; Redis db15 0 before/after); web unit 9 suites/83 tests; web production build exit 0 (Next 16.5.2; 19/19 static pages); standalone production smoke passed (js-yaml 4.3.2, @nestjs/swagger 8.1.0, qs 6.16.1); baseline-vs-candidate js-yaml probe passed (14 exports, 15 load, 2 loadAll, 12 malformed and 15 dump controls identical; hostile prototype-pollution merge cases and merge-budget/sequence cases neutralized); OpenAPI probe passed (5 schemas, 5 unique refs resolve, 4 endpoints and security declarations identical; JSON/YAML semantic and exact YAML text equivalence); compiled HTTP gate passed 147/147 checks with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255` and Redis db15 0 before/after; browser evidence reused from accepted SEC-05 (39/6/3 reconciled to SEC-02B identities; no new run); audits exit full 1/production 1/web production 0 with full 40 (33 moderate/7 high/0 critical) vs baseline 41, production 10 (9/1/0) vs baseline 11, web production 0 (0/0/0) vs baseline 0; removed `js-yaml`; all five target advisory IDs absent; `@nestjs/swagger` remains moderate only via `@nestjs/core`; 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`) and other snapshotted worktrees unchanged. The dependency override exception and its removal criteria are recorded in the package README §6.

**Outstanding obligations and next package.** [MEASURED]
F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL (remaining highs in full: `@typescript-eslint/*` five, `brace-expansion`, `minimatch`; production: `brace-expansion`; web production none). Six historical browser failures and three explicit fault-injection skips remain; SEC-04 residual upload `fileSize`/`fields`/`parts` limits remain recorded as a separate security-hardening obligation, not implemented under SEC-06; hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device storage, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-07 Nest major migration**, subject to separate owner authorization; SEC-05A is not reopened. **Superseded 17 December 2026:** SEC-07 completed and closed bounded local scope; see top closure section.

## SEC-05A campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-05A remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, accepted SEC-05A closure `4b40f7cecef92630bc055922c8e01a66e7759e46` (tree `805a27bd4dff945e1a6444c94e86c45b8d51ffe3`) was fast-forwarded locally onto `integration/continuation-20261201` from baseline `ef3bcd102afcf0e0e674862ca198f4f3028cd4eb`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `ef3bcd10` and `2df6bdcd`/`13c2e1cc`/`3dc5a387` ancestors, four SEC-05A commits after baseline (implementation `b5156402`, evidence `882b35d1`, independent review `0945106a`, closure `4b40f7ce`), sealed manifest 76/76 OK (SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3, SEC-02B, SEC-03B, SEC-04 and SEC-05 worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec05a-integration-20261216/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-05A evidence without repetition: clean install (`npm ci` exit 0, 989 packages; single hoisted `cross-spawn@7.1.1`; `npm audit signatures` exit 0 with 987 signatures/132 attestations), root/web typecheck/lint exit 0, contracts/backend builds exit 0, full backend hermetic Jest exit 0 (suites 40 cached skip/161 passed/161 of 201; tests 675 skipped/2095 passed/2770), web unit 9 suites/83 tests, web production build exit 0 (19/19 static pages), standalone smoke pass, baseline-vs-candidate dependency behavior probe identical for POSIX subprocess paths, compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, browser evidence reused from accepted SEC-05 (39/6/3 reconciled to SEC-02B identities), audits exit full 1/production 1/web production 0 with full 45 (37/8/0), production 15 (13/2/0), web production 0; `GHSA-w3gc-668g-rf8f` absent from all three and `cross-spawn`/`foreground-child` removed, independent review PASS at `0945106a`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-05A closure commit `4b40f7ce`; no source file changed. SEC-05A remains CLOSED — BOUNDED LOCAL SCOPE; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation, Windows cross-spawn paths UNVERIFIED, platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next authorized package is WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, authorized for bounded local execution on 16 December 2026. **Superseded 16 December 2026:** SEC-06 completed and closed bounded local scope; see top closure section.

## SEC-05A residual cross-spawn closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, SEC-05A was implemented against campaign baseline `ef3bcd102afcf0e0e674862ca198f4f3028cd4eb` on branch `fix/sec05a-patches-ef3bcd10`. Implementation commit `b51564027004ea8e069c5f8979245d4fbad0a86f` (tree `32ade5a7997c3ddb30cc5f8748dcedce84a240eb`) changes only the existing root override `cross-spawn 7.1.0 → 7.1.1` and its single lock entry; no other package version, source, schema or migration changed. Evidence commit `882b35d11a4f0b4af218c93d5562ced5c755addb` records verification on sealed manifest `docs/evidence/sec05a-patches-20261216/reviewed-inputs.sha256` (SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`, 76/76 OK). Independent non-authoring review PASS recorded at `0945106ae391a328f1e060e300b7c93647a5f3aa`; no material defect or scope/integrity discrepancy found. [Evidence](evidence/sec05a-patches-20261216/README.md) · [Independent review](evidence/sec05a-patches-20261216/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (989 packages; single hoisted `cross-spawn@7.1.1`; `npm audit signatures` exit 0, 987 verified signatures and 132 verified attestations); root/web typecheck/lint exited 0; contracts/backend builds exited 0 (build-info source fingerprint `sha256:ffebfb3f9b83d21c1ebbde16ff1b107e3c80a047a0a16907f8b266e5920984d2`, 445 source files, revision `b51564027004`, file SHA-256 `99378c37b3f7a251e4762ca9867e05b3f9ceefe21a773ee3d24207ceea6f2faf`); full backend hermetic Jest exited 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770 total; a first canonical run hit two 5 s timeout suites under host load, preserved as preliminary-failed evidence with both specs passing individually 2 suites/29 tests and the canonical re-run green; no test modified); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone production smoke passed; baseline-vs-candidate dependency behavior probe identical for POSIX subprocess paths, shebang, shell, async spawn and TypeORM CLI `0.3.31` (Windows paths UNVERIFIED); compiled HTTP gate passed 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; browser evidence reused from accepted SEC-05 (39/6/3 reconciled to accepted SEC-02B identities; no new run); audits exit full 1/production 1/web production 0 with full 45 (37 moderate/8 high/0 critical) vs baseline 46, production 15 (13/2/0) vs baseline 17, web production 0 (0/0/0) vs baseline 1; `GHSA-w3gc-668g-rf8f` absent from all three audits and `cross-spawn`/`foreground-child` removed; 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`) and other snapshotted worktrees unchanged.

**Outstanding obligations and next package.** [MEASURED]
F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL (remaining highs in full: `@typescript-eslint/*` five, `brace-expansion`, `js-yaml`, `minimatch`; production: `brace-expansion`, `js-yaml`; web production none). Six historical browser failures and three explicit fault-injection skips remain; SEC-04 residual upload `fileSize`/`fields`/`parts` limits remain recorded as a separate security-hardening obligation, not implemented under SEC-05A; Windows batch/cmd cross-spawn paths remain UNVERIFIED on Linux; hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device storage, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, authorized for bounded local execution on 16 December 2026. **Superseded 16 December 2026:** SEC-06 completed and closed bounded local scope; see top closure section.

## SEC-05 campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-05 remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, accepted SEC-05 closure `2df6bdcd53ba0ca55b48a8d8707a45bd47dba3a2` (tree `95d92e5d77868bb0360c19ce44cf0e93e4699669`) was fast-forwarded locally onto `integration/continuation-20261201` from `2e9c91646935df17e6d8fc34fc53462b5f151924`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `2e9c9164` and `feeb80a1`/`73181fc0`/`7c01d6ce`/`13c2e1cc`/`3dc5a387` ancestors, four SEC-05 commits after baseline, sealed manifest 111/111 OK (SHA-256 `0e934abab45301bb13d8ac33d30694a9283c1b52a97e427d8bae2fdb2a87449d`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3, SEC-02B, SEC-03B and SEC-04 worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec05-integration-20261216/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-05 evidence without repetition: clean install (`npm ci` exit 0, 989 packages; single hoisted copies; `npm audit signatures` exit 0 with 987 signatures/132 attestations), root/web typecheck/lint exit 0, contracts/backend builds exit 0, full backend hermetic Jest exit 0 (suites 161/40/201; tests 2095/675/2770), web unit 9 suites/83 tests, web production build exit 0 (19/19 static pages), standalone smoke pass, baseline-vs-candidate dependency behavior probes pass, compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, browser 39/6/3 reconciled to accepted SEC-02B identities with real PostgreSQL/Redis, audits exit 1 with full 46/production 17/web production 1 and 0 critical entries, fixed target advisory IDs absent and residual `GHSA-w3gc-668g-rf8f` disclosed, independent review PASS at `7543a728`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-05 closure commit `2df6bdcd`; no source file changed. SEC-05 remains CLOSED — BOUNDED LOCAL SCOPE; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, residual cross-spawn high `GHSA-w3gc-668g-rf8f`, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation (not implemented under SEC-05), platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, subject to separate owner authorization.

## SEC-05 build and test patches closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, SEC-05 was implemented against campaign baseline `2e9c91646935df17e6d8fc34fc53462b5f151924` (tree `74dcb25f3eb38839fdfcd6c64e86df6bbe60d88f`) on branch `fix/sec05-patches-2e9c9164`. Implementation commit `7a54a9af1223f8dc211be0d1cb30db974e39c963` (tree `526259ae9a6ecf092b58a35daef027245b46e6a5`) adds exact root overrides for the five approved targets (`handlebars 4.7.10`, `cross-spawn 7.1.0`, `source-map-js 1.2.2`, `ws 8.23.0`, `zod 4.6.6`) and updates only those five lock entries; no other package version, source, schema or migration changed. Evidence commit `602f4ec557e26dbd990bd873bfe67065b51c9890` records verification on sealed manifest `docs/evidence/sec05-patches-20261216/reviewed-inputs.sha256` (SHA-256 `0e934abab45301bb13d8ac33d30694a9283c1b52a97e427d8bae2fdb2a87449d`, 111/111 OK). Independent non-authoring review PASS recorded at `7543a728df77c02675e9289d31c30bbb38c7e0ce`; no material defect or scope/integrity discrepancy found. [Evidence](evidence/sec05-patches-20261216/README.md) · [Independent review](evidence/sec05-patches-20261216/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (989 packages; single hoisted copies; `npm audit signatures` exit 0 with 987 verified signatures and 132 verified attestations); root/web typecheck/lint exited 0; contracts/backend builds exited 0 (build-info source fingerprint `sha256:4a617ce31f546782c53947433b4d3b3e23c43a30eae1923ffa983f1ea89fa998`, 445 source files, revision `7a54a9af1223`, file SHA-256 `21ff6cb993c10f43ce16666969b73402355a68b8a4a751e4657bde18a9ba550a`); full backend hermetic Jest exited 0 (suites 161 passed/40 skipped/201 total; tests 2095 passed/675 skipped/2770 total; includes app.boot and api-gate specs and ts-jest toolchain); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone production smoke passed; baseline-vs-candidate dependency behavior probes passed for handlebars template/config generation, cross-spawn POSIX execution, source-map-js/PostCSS maps, ws WebSocket events and zod validation/size-gating; compiled HTTP gate passed 147/147 checks with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; browser 39/6/3 reconciled to accepted SEC-02B identities with real PostgreSQL/Redis (migration exit 0, API healthy, frontend login 200). Audits exit 1 with full 46 (37 moderate/9 high/0 critical) vs baseline 50, production 17 (13/4/0, `foreground-child` high propagated via residual cross-spawn) vs baseline 17, web production 1 (0/1/0) vs baseline 2; targeted critical IDs `GHSA-ghv9-86vm-4v8m`, `GHSA-8r5x-fm3f-whwj`, `GHSA-p8wg-vrv2-v86f` and fixed target high/moderate IDs absent; residual `GHSA-w3gc-668g-rf8f` (high, fixed upstream 7.1.1) remains on approved `cross-spawn@7.1.0`, no substitution authorized. 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`) and other snapshotted worktrees unchanged.

**Outstanding obligations and next package.** [MEASURED]
Three explicit fault-injection browser skips and six historical browser failures remain open; F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL (0 critical entries; remaining highs include residual cross-spawn `GHSA-w3gc-668g-rf8f`, `@typescript-eslint/*`, `brace-expansion`, `js-yaml` and `minimatch`, plus other findings). SEC-04 residual upload limits (`fileSize`/`fields`/`parts`) remain unchanged and are recorded as a separate security-hardening obligation, not implemented under SEC-05. Windows batch/cmd cross-spawn paths remain UNVERIFIED on Linux. Hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device copy, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding where local verification cannot satisfy them. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, subject to separate owner authorization. Local fast-forward integration into `integration/continuation-20261201` is subject to mandatory integration gates and is recorded separately. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `2df6bdcd` was fast-forwarded locally onto `integration/continuation-20261201` from `2e9c9164`; see top integration section.

## SEC-04 campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-04 remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026 and the approved compatibility remediation, accepted SEC-04 closure `7c01d6ce595b9ca5c0af1d09b907eadfa78038a7` (tree `0ec5c410376dc8be9cda595b0d5abd9c0b37fe20`) was fast-forwarded locally onto `integration/continuation-20261201` from `feeb80a1f6a8dafd202cfbc06779edd54e20e71e`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `feeb80a1` and `a6d8e39f`/`13c2e1cc`/`3dc5a387` ancestors, five SEC-04 commits after baseline, sealed manifest 122/122 OK (SHA-256 `984f735a196d467fcb513f6f4e996a58116a54251b0d2abd9d6077aae2317385`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3, SEC-02B and SEC-03B worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec04-integration-20261216/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-04 evidence without repetition: clean install (`npm ci` exit 0, 989 packages; `multer 2.5.0` single hoisted copy; `@types/multer 2.2.0`), root/web typecheck/lint exit 0, contracts/backend builds exit 0, affected hermetic Jest exit 0 (suites 10/3/13; tests 135/45/180; includes 20-test compatibility spec), three real-PG member integration specs (suites 3/3; tests 45/45; 68 migrations each), compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, upload security probe 11/11 after correction (baseline control 11/11; pre-correction candidate 10/11 preserved), audits exit 1 with full 50/production 17/web production 2 and targeted multer advisory IDs absent, independent review PASS at `0e9e1b71`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-04 closure commit `7c01d6ce`; no source file changed. SEC-04 remains CLOSED — BOUNDED LOCAL SCOPE; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, residual upload limits unchanged, platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-05 build and test patches** (`handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0`, `zod 4.6.5 → 4.6.6`), subject to separate owner authorization. **Superseded 16 December 2026:** SEC-05 build and test patches completed as CLOSED — BOUNDED LOCAL SCOPE; see top closure section.

## SEC-04 member upload parser closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, SEC-04 was implemented against campaign baseline `feeb80a1f6a8dafd202cfbc06779edd54e20e71e` on branch `fix/sec04-multer-feeb80a1`. Implementation commit `b37efb876933be93ddb10efaed1c5ce9103e0f79` (tree `b41e8a8ed57b5459233230153d4750c449b17886`) updates the existing `multer` override `2.3.0 → 2.5.0`, removes the `concat-stream` subtree and leaves every other version unchanged. After the baseline-vs-candidate upload probe found `LIMIT_UNEXPECTED_FILE` returned HTTP 500 instead of baseline 400 because multer 2.5 changed its error message and Nest 10.4.22 matches messages, the owner approved an application-owned compatibility correction. Commit `a1c2e9674ff51ae071792805c5006b4f8cc6f794` (tree `faa3c074a993794e9f48c174aeb392404436f8ce`) adds a route-scoped `MulterUploadErrorFilter` that recognizes established Nest parser codes stably and preserves 400/413 envelopes while leaving unknown/new and non-Multer errors as server errors, with a 20-test regression spec. Evidence commit `de05cd1d46bded917637851ecb153b8a64cc436a` records verification on sealed manifest `docs/evidence/sec04-multer-20261216/reviewed-inputs.sha256` (SHA-256 `984f735a196d467fcb513f6f4e996a58116a54251b0d2abd9d6077aae2317385`, 122/122 OK). Independent non-authoring review PASS recorded at `0e9e1b711bc811829af4ff21ee306388dcbb8781`; no material defect or scope/integrity discrepancy found. [Evidence](evidence/sec04-multer-20261216/README.md) · [Independent review](evidence/sec04-multer-20261216/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (989 packages; single hoisted `multer 2.5.0` under `@nestjs/platform-express@10.4.22`; `@types/multer 2.2.0`); root/web typecheck/lint exited 0; contracts/backend builds exited 0 (build-info SHA-256 `028e2fb6773cae7d88eef34e6084cc48e818689b467b167cb6c81c2daa1f14f0`, 445 source files, revision `a1c2e9674ff5`); affected hermetic Jest exited 0 (suites 10/3/13 pass/skip/total; tests 135/45/180); three real-PG member integration specs passed (suites 3/3; tests 45/45; 68 migrations each); compiled HTTP gate passed 147/147 checks with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; upload security probe passed 11/11 after correction (baseline control multer 2.3.0 11/11; pre-correction candidate 10/11 preserved). Audits exit 1 with full 50 (37 moderate/11 high/2 critical), production 17 (13/3/1), web production 2 (0/1/1); only `multer` removed; `GHSA-q7qp-rjg7-q26m` and `GHSA-3pph-fpjx-jg34` absent; prior target markers absent. 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`) and other worktrees unchanged. Pre-correction candidate `b37efb87`, its 27 untracked evidence files and failed probe outputs were preserved/hashed before edits (36-file snapshot manifest `1acb0b23…`, 36/36 OK at snapshot time).

**Outstanding obligations and next package.** [MEASURED]
Six historical browser failures and three explicit fault-injection skips remain open; browser regression was not re-executed for this backend parser package and SEC-02B accepted evidence is reused. F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL (remaining criticals `cross-spawn` in all audits and dev `handlebars` in full, plus other findings). Residual upload limits remain unchanged (no fileSize/fields/parts cap; 1 MiB default fieldSize). Hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device copy, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding where local verification cannot satisfy them. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-05 build and test patches** (`handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0`, `zod 4.6.5 → 4.6.6`), subject to separate owner authorization. Local fast-forward integration into `integration/continuation-20261201` is subject to mandatory integration gates and is recorded separately. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `7c01d6ce` was fast-forwarded locally onto `integration/continuation-20261201` from `feeb80a1`; see top integration section. **Superseded 16 December 2026:** SEC-05 build and test patches completed as CLOSED — BOUNDED LOCAL SCOPE; see top closure section.

## SEC-03B campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-03B remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, accepted SEC-03B closure `73181fc056fe1a4d3810973ac723d42a7ea53c65` (tree `5be1d085adf6b54218e8f82d167db3d416aa1e9f`) was fast-forwarded locally onto `integration/continuation-20261201` from `a6d8e39fd241584bf73b1f336592c920e39d0696`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `a6d8e39f` and `13c2e1cc`/`3dc5a387` ancestors, four SEC-03B commits after baseline, sealed manifest 82/82 OK (SHA-256 `7943a35ed3efad174e08489065d98503eff862422f8c98f8cb8b974e08a82a70`), 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`), and original WP-04C3 and SEC-02B worktrees unchanged. No rebase, cherry-pick, conflict resolution, source change, remote push, main merge, production access or deployment occurred. [Integration evidence](evidence/sec03b-integration-20261216/README.md)

**Mandatory package gates before fast-forward.** [MEASURED]
Reused sealed SEC-03B evidence without repetition: clean install (`npm ci` exit 0), root/web typecheck/lint exit 0, contracts/backend builds exit 0, affected hermetic Jest exit 0 (suites 17/6/23; tests 268/63/331), six real-PG/Redis integration specs (tests 63/63; 68 migrations each), compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, runtime historical-hash/cost/boundary and glibc/musl prebuild checks, audits exit 1 with full 51/production 18/web production 2 and remaining findings, independent review PASS at `ae7677ea`. No production-platform or release-readiness claim is added.

**Preserved dispositions and next package.** [MEASURED]
This integration documentation and evidence commit follows SEC-03B closure commit `73181fc0`; no source file changed. SEC-03B remains CLOSED — BOUNDED LOCAL SCOPE; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL; six historical browser failures, three explicit fault-injection skips, platform/artifact UNVERIFIED, custody/restoration PENDING and remote CI/PR requirements remain outstanding without waiver. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-04 member upload parser** (`multer 2.3.0 → 2.5.0`), subject to separate owner authorization. **Superseded 16 December 2026:** SEC-04 completed as CLOSED — BOUNDED LOCAL SCOPE; see top closure section.

## SEC-03B bcrypt native-installation isolation closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, WP-10 bcrypt remediation was assigned SEC-03B (no prior SEC-03B identifier existed; completed SEC-03/SEC-03A authentication-lifecycle work was not reopened) and implemented against campaign baseline `a6d8e39fd241584bf73b1f336592c920e39d0696` on branch `fix/sec03b-bcrypt-a6d8e39f`. Implementation commit `30a55c03eb5c1d949e22211b2412fb1cd0835e09` (tree `7b0fa60f1a8d6a271fc8d0e1175696ae2c239b13`) upgrades bcrypt `5.1.1 → 6.0.0` with `node-gyp-build 4.8.4` and `node-addon-api 8.9.2`, removes the bcrypt-associated `@mapbox/node-pre-gyp 1.0.11`/`tar 7.5.22` path and obsolete root `tar` override, updates the exact `allowScripts` entry, and adds historical-hash/cost/boundary compatibility tests. Evidence commit `f39c4a7083293281f884d4d377b3dd07497f3f13` records verification on sealed manifest `docs/evidence/sec03b-bcrypt-20261216/reviewed-inputs.sha256` (SHA-256 `7943a35ed3efad174e08489065d98503eff862422f8c98f8cb8b974e08a82a70`, 82/82 OK). Independent non-authoring review PASS recorded at `ae7677ea5b1ec808691c66274e1d03ab6f4241f3`; no material defect or scope/integrity discrepancy found. [Evidence](evidence/sec03b-bcrypt-20261216/README.md) · [Independent review](evidence/sec03b-bcrypt-20261216/independent-review.md)

**Verification and integrity.** [MEASURED]
Clean `npm ci` exited 0 (994 packages; `bcrypt 6.0.0`, `node-gyp-build 4.8.4`, `node-addon-api 8.9.2`), root/web typecheck and lint exited 0, contracts/backend builds exited 0, affected hermetic Jest exited 0 (suites 17/6/23 pass/skip/total; tests 268/63/331), six real-PG/Redis integration specs passed (tests 63/63; 68 migrations each), and compiled HTTP gate passed 147/147 checks with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`. Historical bcrypt 5.1.1 `$2b$`/`$2a$` hashes verify true, wrong passwords reject, cost-10 hashing and 72-byte boundary parity hold; glibc prebuild load and bounded Alpine musl prebuild load are measured; no production-platform claim is made. Audits exit 1 with remaining findings: full 51 (37 moderate/12 high/2 critical), production 18 (13/4/1), web production 2 (0/1/1); 33 targeted tar/SEC-01/SEC-02 advisory IDs are absent, while `cross-spawn` (all) and dev `handlebars` (full) criticals remain. 68/68 migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`); protected five worktrees fingerprint match (`b2db7ce3…` / `e22518f3…`) and original WP-04C3 worktree unchanged.

**Outstanding obligations and next package.** [MEASURED]
Six historical browser failures and three explicit fault-injection skips remain open; browser regression was not re-executed for this backend dependency package and SEC-02B accepted evidence is reused. F-46 remains OPEN, R35 remains PARTIAL and dependency-security release remains FAIL. Hosting/platform/OS/libc/production artifact digest/provenance/scans/SBOM remain UNVERIFIED; preservation off-device copy, custody and independent restoration remain PENDING; remote CI/PR requirements remain outstanding where local verification cannot satisfy them. Pilot and production remain NO-GO. Next eligible package is WP-10-proposed **SEC-04 member upload parser** (`multer 2.3.0 → 2.5.0`), subject to separate owner authorization. Local fast-forward integration into `integration/continuation-20261201` is subject to mandatory integration gates and is recorded separately. **Post-closure integration (16 December 2026):** after mandatory package gates and independent PASS, closure commit `73181fc0` was fast-forwarded locally onto `integration/continuation-20261201` from `a6d8e39f`; see top integration section. **Superseded 16 December 2026:** SEC-04 completed as CLOSED — BOUNDED LOCAL SCOPE; see top closure section.

## SEC-02B campaign integration on 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD; SEC-02B remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
Under owner authorization of 16 December 2026, accepted SEC-02B closure `b6579f0a1a177e9cd95d79c69e5448c6831a7a8b` (tree `c6974a77f81b4337555888e3a72e04dbed1c32b7`) was fast-forwarded locally onto `integration/continuation-20261201` from `47dbd88f04fa1446965c778c4783af5678f60430`. Preflight confirmed clean candidate and integration worktrees, linear ancestry with merge-base `47dbd88f` and `13c2e1cc` and `3dc5a387` as ancestors, sealed manifest `docs/evidence/sec02b-20261216/reviewed-inputs.sha256` (SHA-256 `00252d164550a1332ebedc808292d0f0a3a259a53e0d48454b86b17b5a5eaed0`) 130/130 OK, 68/68 published migration hashes unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), protected five worktrees fingerprint `b2db7ce3092a595be70b97b0c397176baa6b7614847ef8f41f76134a1f04b4e5` / `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce` match, and original WP-04C3 worktree unchanged. No rebase, cherry-pick, conflict resolution or source change occurred. [Integration evidence](evidence/sec02b-integration-20261216/README.md)

**Integration gates executed before fast-forward.** [MEASURED]
On the clean candidate tree at `b6579f0a`, root typecheck EXIT 0, root lint EXIT 0 and web typecheck EXIT 0. The outstanding full backend hermetic Jest suite (`npx jest --passWithNoTests`, with `JWT_SECRET` and `RUN_DB_INTEGRATION` unset) exited 0: suites 160/40/200 (pass/skip/total), tests 2072/675/2747 (pass/skip/total), snapshots 0, time 348.459 s, Redis db15 DBSIZE 0 before and after; only the known worker teardown warning appeared. Accepted SEC-02B evidence was reused without repetition: compiled protected HTTP gate 147/147 with unchanged inventory hash, real-PG integration 48/48 plus reconciliation 12/12, web unit/build and standalone smoke, browser reconciliation 39/6/3, audits and provenance, and independent review PASS at `89ef93d2`. Running the full suite clears the prior local verification limit only; remote CI/PR requirements remain outstanding where local verification cannot satisfy them.

**Integration record and preserved dispositions.** [MEASURED]
This integration documentation and evidence commit follows the seven fast-forwarded SEC-02B commits on `integration/continuation-20261201`; no remote push, main merge, production access or deployment occurred. SEC-02B remains **CLOSED — BOUNDED LOCAL SCOPE**. F-46 remains **OPEN**, R35 remains **PARTIAL** and dependency-security release remains **FAIL**. Six historical browser failures and three explicit fault-injection skips, platform/artifact UNVERIFIED, preservation off-device storage/custody/independent restoration PENDING and all other campaign obligations carry forward without waiver. Pilot and production remain **NO-GO**. Next eligible package remains the WP-10-proposed **SEC-03 bcrypt native-installation isolation** (`bcrypt 5.1.1 → 6.0.0`, removing the `@mapbox/node-pre-gyp`/`tar` path; fallback requires separate owner approval), subject to separate owner authorization. **Superseded 16 December 2026:** SEC-03B bcrypt native-installation isolation completed as CLOSED — BOUNDED LOCAL SCOPE; see top closure section.

## SEC-02B bounded local closure on 16 December 2026

**Status: CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]
The owner accepted the independent non-authoring AI reviewer PASS recorded at `89ef93d234e93da86edbbddb8da0c8d2fb49d18c` (review performed at sealed candidate `40cdc337b0143da655753f286b632f8d97d85dcc`) and closed SEC-02B for bounded local scope only. The Next 16.5.2 / React 19.3.1 framework lifecycle migration, its B-01/B-02 baseline remediation and all verification evidence are accepted on the sealed manifest `docs/evidence/sec02b-20261216/reviewed-inputs.sha256` (SHA-256 `00252d164550a1332ebedc808292d0f0a3a259a53e0d48454b86b17b5a5eaed0`, 130/130 OK at closure). [Evidence](evidence/sec02b-20261216/README.md) · [Independent review](evidence/sec02b-20261216/independent-review.md)

**Campaign ancestry and kickoff satisfaction.** [MEASURED]
Candidate branch `fix/sec02b-baseline-blockers-47dbd88f` is a clean linear descendant of `integration/continuation-20261201` at `47dbd88f04fa1446965c778c4783af5678f60430`; accepted campaign commits `13c2e1cca0b1e395b152ca5b00ad792828322a14` and `3dc5a3875088a3ea175c7c57ffc8964148998050` are ancestors of both. The 68 published migration hashes are unchanged (digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`), five protected worktrees matched before/after (`b2db7ce3…` / `e22518f3…`), and the original WP-04C3 worktree was unchanged. Mandatory kickoff criteria are satisfied: owner authorization D1–D8; exact pinned target and registry provenance; scoped lockfile delta and single deduped React 19.3.1; compiled HTTP gate 147/147 with unchanged inventory hash `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; real-PG integration base 48/48 plus reconciliation 12/12; browser reconciliation 39/6/3 against historical identities and explicit skips; audits/provenance repeated; rollback/withholding retained; preservation refresh and manifest reconciliation before edits; independent reviewer sealed-manifest and replay PASS. Kickoff prerequisite 8 is dispositioned by owner authorization: the preservation refresh, encrypted delta archive, manifest reconciliation, pre-edit worktree fingerprints and 68 migration hashes were completed before edits; off-device storage, custody and independent restoration remain PENDING release blockers and are not waived. Hosting/platform/artifact evidence also remains UNVERIFIED and release-blocking.

**Accepted commits (local only).** [MEASURED]
`0e6824e2` B-01 interface export; `9195e887` B-02 fixture-only wh-06/wh-07; `5b1aa63f` Next 16.5.2/React 19.3.1 upgrade; `18e855ad` baseline remediation evidence; `40cdc337` combined candidate verification evidence and sealed manifest; `89ef93d2` independent PASS record. Source scope from `47dbd88f` is exactly six files.

**Full backend suite disposition.** [MEASURED]
The full backend hermetic Jest suite was not executed under SEC-02B; `scripts/api-gate.spec.ts` 15/15 was the only hermetic backend spec run, alongside the compiled HTTP gate and real-PG runtime suites. This is recorded as an unexecuted verification limit, not a waiver: the kickoff's backend regression criterion is affected suites, the only backend source change is the type-only B-01 export and B-02 is test-gate fixture code; the full suite remains required for ordinary CI/PR/merge verification before any integration beyond this bounded local closure. The independent reviewer confirmed no TS4053 and found no defect. **Updated 16 December 2026:** the full backend hermetic Jest suite was executed on `b6579f0a` before local fast-forward integration and exited 0; see the top integration section.

**Integration requirements and next package.** [MEASURED]
Campaign integration is not performed by this closure: the candidate includes six accepted implementation/evidence commits after `integration/continuation-20261201` plus this closure documentation commit and is fast-forward eligible, but any local integration is an owner-authorized action; no remote push, main merge or deployment occurred. The original WP-04C3 worktree remains read-only and unchanged. The next eligible engineering package is the WP-10-proposed **SEC-03 bcrypt native-installation risk isolation** (`bcrypt 5.1.1 → 6.0.0`, removing the `@mapbox/node-pre-gyp`/`tar` path; fallback needs separate owner approval), distinct from the completed SEC-03/SEC-03A authentication-lifecycle series; it and all other queued packages require separate owner authorization. **Superseded 16 December 2026:** owner-authorized bounded local fast-forward integration of `b6579f0a` onto `integration/continuation-20261201` completed; see the top integration section. SEC-02B remains CLOSED — BOUNDED LOCAL SCOPE.

**Outstanding obligations carried forward without waiver.** [MEASURED]
Six historical browser failures and three explicit fault-injection skips remain open for owner disposition; browser/regression release gates remain incomplete. F-46 remains OPEN, R35 remains PARTIAL, dependency-security release remains FAIL; targeted SEC-01/SEC-02 advisory dispositions pass, while remaining criticals (`cross-spawn` Windows path, dev `handlebars`) and other findings remain. Hosting architecture, OS/libc, deployed start command, release artifact digest, native/OS provenance, inventories, scans and SBOM remain UNVERIFIED. Preservation off-device copy, owner credential custody and independent restoration verification remain PENDING; recoverability is not claimed. SEC-02B closure does not alter WP-04C3/CUR-14/WP-04 OPEN status, F-11 PARTIAL, F-22 OPEN or other campaign gates; pilot and production remain **NO-GO**.

## WP-04C3 synthetic cutover verification on 15 December 2026

**Bounded local verification accepted and locally integrated. WP-04C3 remains OPEN.**
The sealed WP-04C3 synthetic writer cutover, drain and reversion candidate against baseline `3dc5a387` (tree `7b3304f102b00359558702b4be322753d4c77712`) passed 3 of 3 cases in primary and independent replay on separate disposable loopback PostgreSQL 16.15 environments with zero failures or skips. The non-authoring reviewer verified manifest `7473d6dc425495dd44d2264a3c6604ed592c50b8206e84ab9a9d43b0185c4cfa` before and after its own replay and returned PASS. The manifest seals the verification script, integration spec and two fixtures plus `package.json`, `package-lock.json`, `jest.config.js` and `tsconfig.spec.json`; tracked fixture `provider-crash-child.ts` is pinned by the unchanged baseline. A preliminary pre-fix harness failure (`No observed PostgreSQL wait from cutover_worker_old`) is preserved at `raw/preliminary-failed/`; the harness was corrected to cooperative polling and re-sealed. Root typecheck and lint passed. Five protected-worktree snapshots matched `a12ca5a08bffd4aec3d847e75491a47ce06165f7bd0e4e07206650cfe8efe63f` before and after. The candidate and evidence were committed locally as `13c2e1cca0b1e395b152ca5b00ad792828322a14` (tree `f1031ba4198b5a1f3cfb8721d0d466b18b8b0e3a`) and integrated locally on `integration/continuation-20261201`; the owner ratified that integration by current-dated decision on 15 December 2026 without altering reflogs. No production or provider contact occurred. Synthetic evidence does not establish L-4/L-5/L-6/L-9/L-11, O-2, IN-10, external provider evidence, retention/ownership or re-drive authority; those remain gated. [Evidence](evidence/wp04c3-cutover-20261215/README.md)

## WP-04C3 settlement reconciliation acceptance record on 15 December 2026

**Current-dated reconciliation record for accepted checkpoint `3dc5a387` (14 December 2026).**
No original 14 December register section exists for this accepted checkpoint; this entry is recorded on 15 December and does not backdate an approval. Accepted checkpoint `3dc5a3875088a3ea175c7c57ffc8964148998050` (tree `7b3304f102b00359558702b4be322753d4c77712`, commit message “Checkpoint accepted WP-04C3 settlement reconciliation”) passed 12 of 12 cases in primary and independent verification on separate PostgreSQL 16.15 and Redis environments. The 22 reviewed inputs matched manifest `b655c372038b739725c4f5bf836b4bda5019c7cfe29851ba35ab65f6f62b958b`; the prior 48-case runtime evidence and manifest `466f75c6a90112e1445cfd2f9cf2e018bdf63e604ac96d1c14dcc48b2ae75409` were verified by hash and preserved. Migration 68 (`1798000000005-AddSettlementDiscrepancies.ts`) adds the tenant/provider-operation-scoped discrepancy case and append-only journal while preserving the 67 prior migrations. The operator list, detail and audit-only resolution routes require local permission-check names `finance:reconciliation-read` and `finance:reconciliation-resolve`; verification supplies synthetic grants only, no migration provisions production grants, and the local candidate includes no automated expiry or deletion. Owner decisions of 15 December 2026 ratify the implemented durable storage and audit-only operator workflow for bounded local scope and ratify local integration of `3dc5a387`. External provider evidence (CUR-14/L-9), O-2, L-4/L-5/L-6/L-11, Finance Operations ownership, production access and retention/deletion approval, IN-10 rollout/recovery, migration operation and re-drive/compensation authority remain open. [Evidence](evidence/wp04c3-reconciliation-20261214/README.md)

## WP-02D bounded local closure confirmation on 15 December 2026

**WP-02D remains closed for bounded local Model A delivery; disposition unchanged.**
The recorded accepted source `4949b74ed1aca20872819384fe59214fbfa91dcf` (tree `1eb35320616ccb8bab859ea00c1a1d55f7023939`) and the sole forward migration `1796515200000-EnforceActiveMembershipSlot.ts` are unchanged in `13c2e1cc`; the migration bytes are `77fe7f447cbcc2bc3840e324e92c669aa6ef829b6a6eab7c1278c3a45082d573` and the 15 raw evidence files remain present. F-07 remains remediated in that scope and F-06 remediation carries forward. Production duplicate-active inventory, historical disposition, writer coordination and rollback remain owner/operational gates. [Evidence](evidence/wp02d-membership-creation-20261206/README.md)

## Reconciled remaining engineering, owner and operational gates on 15 December 2026

**Owner dispositions recorded on 15 December 2026.** WP-04C2-P2 bounded local closure is confirmed with R-04 PARTIAL carried forward. WP-04C2-P4 and WP-04C2-P5 bounded local closure are accepted on their recorded measured evidence, carrying all deployment prerequisites and the P5 J.1/J.2/J.3 limitations; no independent acceptance evidence is manufactured. CUR-14's implemented durable storage and audit-only operator workflow are ratified for bounded local scope; `finance:reconciliation-read` and `finance:reconciliation-resolve` are approved as local permission-check names with synthetic grants only; no production provisioning, retention/deletion policy or re-drive authority is granted. Local integration of `3dc5a387` and `13c2e1cc` is ratified by current-dated decision; the historical authorization gap is preserved and no reflog or approval is altered. The F2 untracked digest remains UNVERIFIED; the F3 reviewer-attribution/independence uncertainty and the three missing intermediate register states are recorded as declared historical evidence gaps; corrected v2 recovery pointers are operative with originals retained.

**Preservation.** The 15 December 2026 refreshed encrypted archive and manifests cover the current committed, uncommitted and exclusive evidence, including `13c2e1cc` and this documentation reconciliation, while the existing `20261214` archive and historical manifests remain unchanged. The D3 owner-held public-key model is adopted with a recorded public-key fingerprint; private key and passphrase custody remain owner-held. Independent off-device storage and independent restoration verification using the corrected pointer-neutralization procedure remain pending; recoverability acceptance is not claimed. Existing recovery credentials are retained until every retained archive has independently verified recovery access.

**SEC-02B.** SEC-02B is designated the next engineering priority. Its bounded kickoff scope, current dependency facts, protected HTTP baseline, platform/artifact evidence requirements, regression criteria, rollback/withholding conditions and worktree/reviewer prerequisites are recorded in [the SEC-02B kickoff](evidence/sec02b-kickoff-20261215/README.md). Source and dependency modifications remain unauthorized until separate implementation authorization after preservation and kickoff prerequisites are satisfied. **Superseded 16 December 2026:** bounded implementation, verification and independent acceptance completed; SEC-02B is **CLOSED — BOUNDED LOCAL SCOPE** (see the top section).

**Remaining engineering:** WP-04C3 provider evidence and operational gates above; WP-04C1B O-2 gate 2 and gate 4; WP-04C2-P5 `NOT VALID` validation/data hygiene and P4 O-2/R-1 drain; F-11 PARTIAL, F-22 OPEN, F-21d, F-32, F-38, F-46, F-13, F-25; SEC-02B lifecycle work (closed bounded local scope 16 December 2026; see top section); remaining SEC-08 dependency package (SEC-07 Nest major migration, SEC-06 backend serializer and Swagger changes, SEC-05A residual cross-spawn advisory, SEC-05 build and test patches, SEC-04 member upload parser and SEC-03B bcrypt native-installation isolation closed bounded local scope 16–17 December 2026; see top closure sections); WP-03B token storage; R23/R24, F-17/F-21, DEF-23, DEF-26, P0-07; audit logging, observability, backup/DR, performance and deployment/rollback readiness.

**Remaining owner/operational gates:** production provider evidence (CUR-14/L-9), O-2 inventory, L-4/L-5/L-6/L-11, IN-10, Finance Operations ownership and retention/deletion approval, re-drive/compensation authority; PI-14 and OD-C1A-04 obligations; C1B-RR-02; OD-02/OD-03 and all 63 grants; P0-03B3; explicit WP-05 mapping and P3-11/P3-12 policy decisions; preservation off-device storage, private-key/passphrase custody and independent restoration verification; no remote push, merge to main, production access or deployment. WP-04C3, CUR-14 and WP-04 remain OPEN; F-11 remains PARTIAL; F-22 remains OPEN; pilot and production remain NO-GO.

## CUR-11 bounded PT package currency compatibility on 13 December 2026

**New PT package creation is verified against the shared CUR-11 registry.**
The package service validates an explicit or inherited effective currency
under the existing organization lock and rejects malformed or unsupported
values before package persistence. Existing package snapshots, booked
commissions and financial events carry forward. The production route and
writer census identified a package creation service and no shipped package
create or update endpoint. The verification-only Nest route exercised the
production DTO, guards and service while the historical cases used shipped
cancellation and payout routes.

The primary and independent PostgreSQL 16.15 HTTP probes each passed all
33 cases with zero failures or skips. The work credits this bounded closure
to CUR-11 and preserves the accepted prior arithmetic and HTTP evidence.
Global CUR-11, F-22 and WP-04 remain open. Formal WP-05 assignment remains
unverified. F-11 remains PARTIAL. O-2, IN-10 and operational ownership remain
gated. Pilot and production remain **NO-GO**.
[Verification and independent acceptance](evidence/cur11-pt-package-currency-20261213/README.md)

## P3-11/P3-12 bounded HTTP acceptance on 13 December 2026

**Local HTTP acceptance verified at application baseline `8b745d09`.**
The opt-in compiled gate passed 39 checks with zero failures or skips on
synthetic PostgreSQL 16.15 and Redis. An independent reviewer replayed the
same 39 checks on separate disposable services and returned PASS.

The accepted evidence covers end-to-end cancellation, populated payout
create/process/detail, authentication, membership, permission separation,
foreign-resource refusal and zero persisted side effects on denied requests.
PT-OD-01A and earlier gate receipts carry forward. Credit this evidence to
P3-11, P3-12 and R03. Formal WP-05 assignment remains unverified.
[HTTP matrix, evidence and disposition](evidence/p3-11-p3-12-http-20261213/README.md)

WP-04 remains OPEN, F-11 PARTIAL and F-22 OPEN. O-2, IN-10 and operational
ownership remain gated. Pilot and production remain **NO-GO**.

## P3-11/P3-12 bounded PT commission arithmetic on 13 December 2026

**Bounded local correction accepted under PT-OD-01A.** New commission accrual
uses exact decimal arithmetic and a single half-up rounding step for INR, USD,
EUR, GBP, CAD, AUD and AED. Other package currencies are refused before
enrollment or any financial write. Payouts aggregate booked values exactly
and retain historical commission amounts.

PostgreSQL 16.15 verified the corrected INR 0.64 payout, all seven approved
currencies, atomic currency rejection, historical payout and clawback, and the
ten prior concurrency, rollback, retry and scope checks. An independent review
replayed the cases on a separate synthetic database.
[Verification and disposition](evidence/p3-11-p3-12-arithmetic-20261213/README.md)

This closes the bounded arithmetic correction only. The R03 verification
evidence expands for PT and formal WP-05 assignment remains unverified.
Package currency validation and the remaining payout, cancellation and Finance
integration decisions stay open. WP-04 remains OPEN, F-11 PARTIAL and F-22
OPEN. O-2, IN-10 and operational ownership remain gated. Pilot and production
remain **NO-GO**.

## WP-04C3 offline evidence comparison on 13 December 2026

**Bounded local comparison accepted. Runtime and external reconciliation open.**
The offline CUR-14 check compares normalized success evidence with the frozen
request and immutable financial facts from delivered baseline `801cab0a`. Its
34 synthetic cases passed in implementation and independent review. Provider
evidence attribution and retrieval, runtime convergence, durable discrepancy
storage and operator resolution remain open. O-2, IN-10 and Finance Operations
ownership remain gated. F-11 stays PARTIAL and F-22 stays OPEN. Pilot and
production remain **NO-GO**. [Scope, evidence and dependencies](evidence/wp04c3-20261213/README.md)

**WP-02D is closed locally.** Its active-slot migration and accepted Model A
evidence carry forward. Production duplicate inventory and writer coordination
remain gated. The next independently executable candidate is real PostgreSQL
coverage for PT commission clawback and payout under P3-11/P3-12. The WP-05
roadmap mapping is unverified.

## WP-04E bounded local closure on 13 December 2026

**OD-E01 and OD-E02 closed for the bounded local scope.** The accepted
implementation is `53bf2b38cf48aed81fe225d5cf4db584832cfceb`, tree
`1d81e97c0e12907a62e9a866038ae7325dbfd4dd`, on the
`integration/continuation-20261201` delivery line.

Late provider settlement preserves cancellation and creates one attributable
Finance Operations observation. An eligible fully discounted renewal closes its
invoice without charge and fulfills the membership cycle atomically. The invoice
status is `closed_no_charge` with null `paid_at`. Positive-value settlement
continues through its existing evidence-backed path.

Focused local verification passed 25 synthetic PostgreSQL checks, 198 backend
tests and the frontend status test. The 66 published migration hashes and the
prior cancellation evidence are preserved. Actual Finance Operations ownership,
O-2 and IN-10 remain operationally gated. Pilot and production remain **NO-GO**.
[Closure and independent acceptance](evidence/wp04e-owner-20261213/README.md)

## WP-04F1 bounded local closure on 12 December 2026

**WP-04F1 CLOSED for bounded local delivery.** The independent reviewer accepted the cumulative
credit-allocation and refund-idempotency corrections against `33051d6427eef4071e8fcc3f32c18917635319e3`.
The campaign ref `integration/continuation-20261201` advanced directly to
`fd9ba437fe30f3b0c4f719eb85b9cf28f0aaf2f8`, tree `eecdd048b654272864b78d000fd42858b0a67ba4`.
All seven committed paths and 431 compiled inputs match the reviewed candidate.

The credit-note writer applies the approved CUR-12 cumulative target within the invoice's
remaining component balances. Refund replay checks the authorized tenant, payment, canonical
amount, reason and any supplied date. A savepoint contains insert conflicts, and equivalent
requests commit one refund and one event. The previously failing cross-payment case now passes.

The final gate passed 17 targeted and nine existing synthetic PostgreSQL cases, 88 historical
hermetic identities, and the original compiled `fin-05`, `fin-06` and `fin-08` assertions.
Typecheck, lint and build passed. All 66 migration hashes and five protected worktree snapshots
matched. Scratch resources were cleaned up, and the earlier HOLD receipt remains available.

- [Independent acceptance](/home/cyberbeast/Projects/gym-saas-wp04f1-33051d6/docs/evidence/wp04f1-33051d6/raw/resolution/independent-acceptance.json)
- [Final verification](/home/cyberbeast/Projects/gym-saas-wp04f1-33051d6/docs/evidence/wp04f1-33051d6/raw/resolution/review-submission.json)
- [Delivery and committed-input equivalence](/home/cyberbeast/Projects/gym-saas-wp04f1-33051d6/docs/evidence/wp04f1-33051d6/raw/resolution/delivery.json)
- [Preservation and cleanup](/home/cyberbeast/Projects/gym-saas-wp04f1-33051d6/docs/evidence/wp04f1-33051d6/raw/resolution/preservation-and-cleanup.json)

O-2 remains open as an operational deployment gate. ML-08 remains separately scoped to WP-04E.
WP-04C1B and WP-04 remain open. Pilot and production remain **NO-GO**.

## WP-04F3 bounded local closure on 12 December 2026

**WP-04F3 CLOSED for bounded local verification.** An independent read-only reviewer accepted
delivered commit `33051d6427eef4071e8fcc3f32c18917635319e3` and tree
`78cf30ed55e5abef1a8e3a02a837867907bb69c5` on `integration/continuation-20261201`.

Six focused synthetic PostgreSQL cases passed with zero skips under OD-C1B-05 and OD-C1B-13.
Uncertain obligations stayed excluded from dunning and repeat or replacement collection.
An attributable decline produced one failure, one overdue event and one escalation under
competing sweeps. A concurrent successful settlement produced no dunning. Tenant-scoped debt
eligibility, historical exhaustion and financial evidence were verified. All 66 migration hashes
and their committed order matched. Five protected worktree snapshots matched and synthetic
resources were cleaned up.

- [Independent acceptance](/home/cyberbeast/Projects/gym-saas-wp04f3-33051d6/docs/evidence/wp04f3-33051d6/raw/independent-acceptance.json)
- [Verification and evidence attribution](/home/cyberbeast/Projects/gym-saas-wp04f3-33051d6/docs/evidence/wp04f3-33051d6/raw/review-submission.json)
- [Synthetic PostgreSQL results](/home/cyberbeast/Projects/gym-saas-wp04f3-33051d6/docs/evidence/wp04f3-33051d6/raw/synthetic-postgres-receipt.json)
- [Preservation and cleanup](/home/cyberbeast/Projects/gym-saas-wp04f3-33051d6/docs/evidence/wp04f3-33051d6/raw/preservation-and-cleanup.json)

**Next eligible engineering task.** Separately authorize a read-only WP-04F1 assessment of R-07
cumulative credit allocation against the recorded counterexample and CUR-12. Implementation
requires an owner decision. ML-08 remains separately scoped to WP-04E. O-2 remains open as an
operational deployment gate. WP-04C1B and WP-04 remain open. Pilot and production remain **NO-GO**.

## WP-04F2 bounded local closure on 12 December 2026

**WP-04F2 CLOSED for bounded local delivery.** A read-only reviewer independent of implementation
accepted the three reviewed source and test paths against baseline `64b8e76e9c3caaf5a984c6fa804325da6fccc9f3`.
The campaign branch `integration/continuation-20261201` advanced locally to
`33051d6427eef4071e8fcc3f32c18917635319e3`, tree `78cf30ed55e5abef1a8e3a02a837867907bb69c5`.
Committed input hashes and modes match the reviewed inputs, all 431 compiled inputs match the
verified build fingerprint, and all 66 migration hashes and five protected worktree snapshots match.

Tenant-scoped default replacement takes one member lock in one transaction. Five synthetic
PostgreSQL cases passed for concurrency, rollback, tenant isolation and frozen binding protection.
All 29 scoped hermetic cases passed. The original compiled `fin-09` and `fin-10` assertions passed
using synthetic PostgreSQL and a fixture-only in-process blacklist. Typecheck and lint passed.

- [Independent acceptance](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/review/independent-acceptance.json)
- [Targeted PostgreSQL, typecheck, lint and preservation](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/verification-summary.json)
- [Supplemental hermetic receipt](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/review/hermetic-receipt.json)
- [Compiled HTTP receipt](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/review/compiled-attach-receipt.json)
- [Delivery and committed-input equivalence](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/review/delivery.json)
- [Verification cleanup](/home/cyberbeast/Projects/gym-saas-wp04f2-64b8e76/docs/evidence/wp04f2-atomic-defaults/raw/review/verification-cleanup.json)

**Next eligible engineering task.** Separately authorize bounded WP-04F3 dunning and collection
eligibility verification on the delivered baseline using synthetic PostgreSQL. Verify that uncertain
obligations remain excluded and definitive declines follow the existing evidence and eligibility
checks under OD-C1B-05 and OD-C1B-13. O-2 remains an open operational deployment gate. WP-04C1B
and WP-04 remain open. Pilot and production remain **NO-GO**.

## WP-04C1B O-2 intake preparation complete on 12 December 2026

**O-2 intake preparation COMPLETE. O-2 gate 2 remains OPEN and deployment-blocking.** The
restricted, tenant-scoped intake template is ready for an owner-supplied authoritative inventory.
Closure requires classification and disposition under the frozen gate, or an independently
accepted zero-exposure disposition for the agreed scope. Gate 1 remains CLOSED and gate 3 remains
ACCEPTED against the delivered implementation. WP-04C1B and WP-04 remain OPEN. Pilot and
production remain NO-GO.
[Custodian export template](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/o2-export.template.json)
· [Approved closure register](evidence/wp04c1b-20261209/README.md#m-closure-gates--od-c1b-11)

## WP-04C1B R-1 gate 1 closure on 12 December 2026

**R-1 gate 1 CLOSED.** The independent read-only reviewer accepted the local delivery of
sealed candidate `b094cdc91619`, and the owner authorized recording closure against
`integration/continuation-20261201` at commit `64b8e76e9c3caaf5a984c6fa804325da6fccc9f3`,
tree `ec518dff968dcde745b4f400f9d3c4d67352c9e0`. The delivered overlay matches all 41 sealed paths
and file modes, all 66 migration hashes, and all 431 compiled inputs. The reviewer confirmed
that the previously accepted request-equivalence, stable-key and confirmed single-use dispatch
evidence applies to this delivery.

- [Delivery identity and evidence packet](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/wp04c1b-delivery-b094cdc/review-submission.json)
- [Seal equivalence](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/wp04c1b-delivery-b094cdc/delivery-prepared.json)
- [Committed path and migration hashes](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/wp04c1b-delivery-b094cdc/committed-path-verification.json)
- [Preservation and campaign ref verification](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/wp04c1b-delivery-b094cdc/preservation-and-ref-verification.json)

**Gate 3 remains ACCEPTED. O-2 (gate 2) remains OPEN.** Deployment authorization remains a
separate gate. WP-04C1B and WP-04 remain OPEN. Pilot and production remain NO-GO.
[Approved closure register](evidence/wp04c1b-20261209/README.md#m-closure-gates--od-c1b-11)

## WP-04C1B bounded local acceptance under gate 3 on 12 December 2026

**Gate 3 ACCEPTED.** The owner acknowledged independent B1-R and B2 acceptance of sealed
candidate `b094cdc916191b0aabc23fbae0346366db7b34461c6f994096a1ed2adaf72249` and authorized
this entry. The supplemental independent review closed all six B2 evidence findings.
The accepted candidate, the frozen §K criteria and the passing verification evidence retain
their existing identities.

- [B1-R evidence](/home/cyberbeast/Projects/gym-saas-wp04c1b-b1-correction-02db9f6/docs/evidence/wp04c1b-20261209/raw/b1-remediation-6a8787dd/review-submission.json)
- [Candidate seal](/home/cyberbeast/Projects/gym-saas-wp04c1b-b1-correction-02db9f6/docs/evidence/wp04c1b-20261209/raw/b1-remediation-6a8787dd/remediation-candidate.json)
- [B2 verification and preserved regression evidence](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/b2-b094cdc-wh06-accepted-input/review-submission.json)
- [Six-gap supplemental verification and preservation receipts](/home/cyberbeast/Projects/gym-saas-wp04c1b-b2-b094cdc/docs/evidence/wp04c1b-20261209/raw/b2-b094cdc-six-gap-verification/review-submission.json)

**R-1 (gate 1) remains OPEN.** OD-C1B-11 requires an identified delivered implementation
of capability-based dispatch and independent acceptance of proof that a changed request body
cannot reach the provider, the same operation retains one provider-visible key, and each dispatch
requires a valid capability. Under OD-C1B-02–04 and OD-C1B-12, the prerequisites are atomic payment
and provider-binding preparation, a consistent P3 binding in the prepared state, equivalence to
the frozen request in the validated provider namespace, a successful CAS and positively confirmed
commit of the durable intent, and consumption by the original holder of its process-local
single-use capability. Failed, rolled-back or
unconfirmed commits confer zero dispatch authority. A committed uncertain intent remains
non-dispatchable across retry, lease expiry and restart.
[Approved closure register](evidence/wp04c1b-20261209/README.md#m-closure-gates--od-c1b-11)
· [Owner decisions OD-C1B-02–04 and OD-C1B-11–12](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-owner-policy-ratification-and-frozen-design-checkpoint-on-9-december-2026)

**Next owner action.** Authorize a focused, read-only gate-1 disposition. Have an independent
reviewer correlate the delivered implementation identity with the accepted K-1, K-3, K-4, K-12
and K-24 receipts for the sealed candidate. If the delivery identity cannot be established,
leave R-1 open and identify the exact delivery step requiring separate authority. Reuse accepted
verification unless a material discrepancy calls for a focused check.

**Separate work.** O-2 (gate 2) requires an authoritative inventory and disposition of historical
and in-flight exposure. WP-04C3 owns external settlement reconciliation and requires separate
authorization. WP-04E and WP-04F1–F3 retain their existing financial scopes. F-11 remains PARTIAL
and F-22 remains OPEN. Gate 4 requires gates 1–3, OD-C1A-04, effective production writer
exclusion and monitoring. WP-04C1B and WP-04 remain OPEN. Live provider contact, production data
changes, gateway expansion and deployment remain outside this authorization. **Pilot and production
remain NO-GO.**

## WP-04C1B webhook intake scope checkpoint on 11 December 2026

**OD-C1B-43 recorded. Targeted independent confirmation pending. B1 suspended.**
The owner accepted the renewed B1 HOLD and authorized one additional implementation path,
`src/finance/services/gateway-webhook.service.ts`, for the existing §G.2 webhook conflict alarm.
The 33-row allowlist preserves rows 1–32 and uses row 25 for K-17 verification. This checkpoint
contains documentation changes only.
[Owner decision](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-webhook-intake-authorization-amendment-on-11-december-2026)

The input checkpoint was HEAD `c5ee40df6502109ed6e6e3e3085fb81c09c2bc4d`, tree
`2d4a9210af99b0fa082b0666a24a91d6d6a33435` and source
`06071922f3acbb8566357b78ca82addba6221b66`. All three HOLD packages, the B0 evidence and
421 build inputs are preserved. B0 remains applicable and its execution remains attributed to
`5696dcb162ba10948c2fde4e76389005163298a8`.
[Renewed B1 HOLD](evidence/wp04c1b-20261209/raw/b1-renewed-c5ee40df/HOLD.md)

WP-04C1B and WP-04 remain open. B2 and WP-04C3 remain unauthorized. Gateway expansion remains
blocked. Pilot and production remain NO-GO.

## Historical WP-04C1B Stage A.9 checkpoint on 10 December 2026

**OD-C1B-42 recorded. Combined independent confirmation pending. B1 suspended.**
The owner resolved the Stage A.8 expiry recovery finding. Automatic expiry preserves
an otherwise eligible, unconsumed due cycle until its ordinary preparation opportunity,
including across recovery, rollback, bounded passes and restart. The existing end date,
access checks, renewal eligibility and financial lifecycle still govern.
[Owner decision](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a9-deferred-renewal-recovery-and-expiry-on-10-december-2026)

The amendment starts from HEAD `389ded527801a6e636f0a48d599f8f4684b9d439`, tree
`04df0dfc7d645a0475e476fa4c43b22882b9e6b5`, and source
`06071922f3acbb8566357b78ca82addba6221b66`. The 65 migrations, historical evidence and
421 build inputs remain preserved. B0 execution remains at
`5696dcb162ba10948c2fde4e76389005163298a8`. Combined review and ratification cover
applicability at the amended checkpoint. Zero-value fulfilment remains open before
relevant production behaviour is accepted.
[Combined review and B0 continuity](evidence/wp04c1b-20261209/README.md#aa6-stage-a9-combined-independent-review-and-b0-continuity)

WP-04C1B and WP-04 remain open. B2 and WP-04C3 remain unauthorized. Gateway expansion
remains blocked. Pilot and production remain NO-GO.

## Historical WP-04C1B Stage A.8 checkpoint on 10 December 2026

**OD-C1B-40 and OD-C1B-41 recorded. Combined independent confirmation pending. B1 suspended.**
The owner resolved the two Stage A.7 preparation findings. Missing eligible default method and
provider-invalid invoice amount or currency now defer new automatic renewal without partial
financial preparation. OD-C1B-39 retains its namespace scope. Existing bound or ambiguous
payments and handling of temporary client unavailability retain their approved rules.
[Owner decisions](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a8-consolidated-renewal-preparation-on-10-december-2026)

The amendment starts from HEAD `793143c0991468b8e26f795d0769f275f732a8e9`, tree
`e542f074f3c9f3a1c7ee0f80ec1a3c49d0e2bdc3`, and unchanged source
`06071922f3acbb8566357b78ca82addba6221b66`. The three historical evidence packages, 65
migrations and 421 build inputs remain preserved. B0 execution remains at
`5696dcb162ba10948c2fde4e76389005163298a8`. Combined review and owner disposition are
pending for expiry on recovery between bounded passes. Zero-value fulfilment remains open
before relevant production behaviour is accepted.
[Readiness and continuity](evidence/wp04c1b-20261209/README.md#aa3-stage-a8-bounded-implementation-readiness-inspection)

WP-04C1B and WP-04 remain open. B2 and WP-04C3 remain unauthorized. Gateway expansion
remains blocked. Pilot and production remain NO-GO.

## Historical WP-04C1B Stage A.7 checkpoint on 10 December 2026

**OD-C1B-39 recorded. Targeted independent confirmation pending. B1 suspended.**
The owner accepted the resumed HOLD and approved deferral of new renewal preparation
when the required provider account or environment is missing or invalid. The due cycle
remains eligible. No partial financial preparation or provider invocation is allowed.
OD-C1B-38 retains its prior scope. A valid namespace with an unavailable gateway follows
the existing policy. Other missing canonical request inputs still require owner disposition.
[Owner decision](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a7-renewal-creation-with-unavailable-provider-namespace-on-10-december-2026)

The amendment starts from HEAD `0e56ee970054ce4c2561a2b3fb05119d56eba751`, tree
`1f57af8ca69d455752fa65d7205088db8a2997fe`, and source
`06071922f3acbb8566357b78ca82addba6221b66`. All three historical evidence packages and all
65 migrations are retained. B0 applicability at Stage A.7 awaits independent confirmation
and ratification. B0 remains attributed to `5696dcb162ba10948c2fde4e76389005163298a8`.
WP-04C1B and WP-04 remain open. B2 and WP-04C3 remain unauthorized. Gateway expansion
remains blocked. Pilot and production remain NO-GO.
[Continuity and review gate](evidence/wp04c1b-20261209/README.md#aa2-stage-a7-independent-gate-and-b0-continuity)

## Historical WP-04C1B Stage A.6 checkpoint on 10 December 2026

**K-12 corrected under OD-C1B-38. Targeted independent confirmation pending. B1 suspended.**
The owner accepted the B1 HOLD finding and authorized a documentation-only amendment.
A failed or unconfirmed intent commit permits zero dispatch or HTTP-client invocations from
the failed holder. The controlled post-response settlement fault has one recorded prior
HTTP-client invocation and zero additional invocations after fault or restart. The payment
remains pending and the existing ambiguity and financial integrity rules govern.
[Owner decision](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a6-k-12-failure-phase-accounting-clarification-on-10-december-2026)

The amendment starts from HEAD `5696dcb162ba10948c2fde4e76389005163298a8`, tree
`5b58c60d455f106c93e6fabb5d015f69e125346f` and source
`06071922f3acbb8566357b78ca82addba6221b66`. Accepted B0 and B0-R evidence remains at that
original checkpoint. The four-path diff and preserved source and evidence support an independent
baseline-applicability review. Candidate execution remains pending. WP-04C1B and WP-04 remain
open. B2 and WP-04C3 remain unauthorized. Gateway expansion remains blocked. Pilot and
production remain NO-GO.
[Baseline and review gate](evidence/wp04c1b-20261209/README.md#aa-stage-a3-semantic-walkthrough-and-independent-review-gate)

## Historical WP-04C1B Stage A.4 checkpoint on 10 December 2026

**Stage A.5 SQLSTATE erratum recorded. Targeted independent confirmation pending. B0/B1/B2 are unauthorized.**
The owner accepted the Stage A.3 author's self-review HOLD. OD-C1B-36 requires pending and version
1 for ordinary new non-manual inserts, even when binding evidence is available. Application
creation and the database check refuse invalid initial state. K-20 and K-28 now require exact
rollback and unchanged paid totals on rejection, followed by verification of the existing
evidence-guarded transition from a valid pending payment. Manual and historical behaviour
retain their approved scope. [Stage A.4 owner decision](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a4-initial-payment-state-correction-on-10-december-2026)

The amendment input was `802e44d0d8d3f2ee1e5961e9df9db3ed793f51a2`, tree
`f6f7da9b35f247f85c06d2186c4612fe1a828b37`. Source remains
`06071922f3acbb8566357b78ca82addba6221b66`. The four-path documentation correction retains
the 32-row allowlist, all 65 migrations, both raw ledgers, all historical decision rows,
the baseline procedure and standing obligations. W-17 records the corrected initial-state gap.
No implementation or runtime verification occurred.

The owner accepted the Stage A.4-R finding. OD-C1B-37 and W-18 scope `23514` to initial-state
guard violations and retain native `22001` for the overlength status case. K-28 checks exact state
and invoice paid totals for both. PostgreSQL execution remains pending. The next gate is
targeted independent confirmation of the erratum and checkpoint integrity. WP-04C1B and WP-04 remain OPEN. WP-04C3 is unauthorized. Gateway
expansion remains blocked. Pilot and production remain NO-GO.

## Historical WP-04C1B Stage A.3 checkpoint on 10 December 2026

**Documentation complete. Focused independent acceptance pending. B0/B1/B2 not authorized.**
The Stage A.2-R HOLD was accepted. OD-C1B-32 through 35 correct H1 through H4 in the
[authoritative owner ledger](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c1b-stage-a3-semantic-correction-on-10-december-2026).

- **H1** specifies null-safe classification, version-1 ordinary non-manual inserts, preserved
  historical NULLs and all-row classification immutability.
- **H2** specifies one binding predicate and a testable parent-first synthetic lifecycle that
  preserves active evidence and the existing immediate refund constraint. Candidate K-33
  execution must confirm visibility, rollback and successful cleanup.
- **H3** specifies broken required operation linkage as a distinct committed-state finding and
  keeps intentionally unmatched webhooks outside the C1B observation scan.
- **H4** requires the future B0 authority to pin the exact independently accepted documentation
  HEAD and tree. Source remains `06071922f3acbb8566357b78ca82addba6221b66`. The 65-file
  reconciliation retains the older manifest and differentiates recorded digests from historical
  byte comparisons. R3-A retains the fixed loopback database name and separate authorities.

The Stage A.2 input and historical parent is `0801c7ddd4c0611a8a5f7c00f969150de3331118`, tree
`ab4d059eae1cae0c9df208a6fc85e7cfd66df85a`. The amendment leaves the 32-row allowlist, all 65
migration bytes, both untracked raw ledgers, and the preservation recorder unchanged. Static
inspection does not establish runtime outcomes or current reproducibility of the historical
preservation digest. [Stage A.3 trace and readiness boundary](evidence/wp04c1b-20261209/README.md#aa-stage-a3-semantic-walkthrough-and-independent-review-gate)

Stage A.3 called for focused review. Stage A.4 above records the current gate. B-2 remains local-acceptance blocking. REQ-1 remains
candidate-dependent and REQ-3 still requires both separate executions. B-1/L-11, O-2, L-5 and L-9
retain their deployment restrictions. P4 non-attribution remains the accepted local limitation.
R-1, L-4, PI-14, C1B-RR-02, F-11, F-22 and P0-03B3 retain their standing dispositions. WP-04C1B and
WP-04 are open. WP-04C3 is unauthorized, gateway expansion is blocked, and pilot and production
remain NO-GO.

## Historical WP-04C1B Stage A.2 amendment on 10 December 2026 (superseded by Stage A.3)

The **Stage A.1-R** independent review returned **HOLD** on three confirmed blockers: **H1** guard
population contradiction, **H2** missing-evidence attribution plus the OD-17/OD-23 alarm conflict, and
**H3** a frozen local acceptance case (K-8(c)) requiring a control with no authorized path. The HOLD is
accepted without dispute. Owner decisions **OD-C1B-28…31** record the correction.

Status after Stage A.2: **WP-04C1B DESIGN AMENDED THREE TIMES — NOT INDEPENDENTLY ACCEPTED — STAGE
B0/B1/B2 NOT AUTHORIZED.**

* **H1 resolved.** Guard population is **`P0 ∪ P3 ∪ P4 ∪ P5`** — non-manual with a non-null
  `interaction_evidence_version`. `P0` no longer escapes enforcement through a literal reading of the
  withdrawn `P3 ∪ P4 ∪ P5` wording. **Classification fields are immutable after insert**, so a row cannot
  be moved out of the guard by rewriting `operation_kind` or resetting the version marker. §Q.7
  dispositions nine inconsistent combinations; K-27 enumerates exactly `P0`…`P5`.
* **H2 resolved as a specification, with a stated limitation.** `P4` is an **ambiguous missing-evidence
  condition**: non-dispatchable, transition-refusing, **detectable**, never verified historical, never
  attributed. Three distinct signal classes (`missing_evidence` / `inconsistent_provenance` /
  `invalid_version`) are never merged. **Evidence-lifecycle protection** rejects deletion or mutation of
  binding evidence while the parent payment exists — a *lifecycle invariant, not a retention policy* —
  and **L-4 stays open**. The **non-attribution limitation** is recorded and carried into **O-2**;
  **REQ-2 is closed** as an attribution solution.
* **H3 resolved by authorizing the path, not by descoping the case.** Allowlist is **exactly 32 rows**,
  adding `src/finance/services/provider-invariant-detector.service.ts`; registration reuses row 29.
  **§Y** specifies the detector as a **read-only committed-state scan**, because a rejected transition
  leaves no durable trace. **B-2 remains local-acceptance blocking until implemented and verified.**
* **OD-C1B-31** ratifies the reconstructed OD-C1B-14 wording with its reconstruction label and W-9
  disclosure intact.

**Additional dispositions:** B-1/L-11 interim condition **accepted for bounded local acceptance only**
(operational recovery unresolved); **REQ-1** corrected — migration-65 B0 cannot enumerate migration-66
impact; **REQ-3 method R3-A selected** with both fresh 34-case executions still required; **W-14** added;
**§V.5** adds the pre-change and post-change harness procedures.

**Blockers open, by category:** **B-2** local-acceptance blocking; **REQ-3** baseline-execution blocking;
**REQ-1** Stage-B planning blocking; **B-1/L-11**, **O-2**, **L-4**, **L-5**, **L-9** deployment-blocking;
**P4 non-attribution** an accepted limitation via O-2. **Next required step: a focused Stage A.2-R
independent acceptance** limited to H1/H2/H3 and their directly affected requirements. **No execution is
authorized.**

Unchanged: **R-1 open**, **O-2 OPEN and deployment-blocking**, L-5 writer exclusion, L-9 dependency on
C3, L-11 interrupted-renewal escalation, PI-14 raw-key reservation deferred, `C1B-RR-02` legacy exposure
OPEN, F-11 PARTIAL, F-22 OPEN, P0-03B3 retained, WP-04 OPEN, WP-04C3 NOT AUTHORIZED, gateway expansion
BLOCKED, pilot NO-GO, production NO-GO.

## WP-04C1B Stage A.1 corrective amendment on 10 December 2026 (historical, superseded by subsequent amendments)

The **Stage A-R independent architecture acceptance review** returned **HOLD — Stage A not accepted as
complete**. It confirmed 4 of 6 conditions (C-1, C-2, C-3, C-6) and 4 of 6 findings (F-1, F-2, F-3,
F-5), leaving **C-4, C-5, F-4, F-6 open**, plus findings IR-01…IR-05 and defects A-1…A-12. The HOLD is
accepted without dispute.

Owner decisions **OD-C1B-18…27** authorise and record a documentation-only corrective amendment.

Status after Stage A.1: **WP-04C1B DESIGN AMENDED TWICE — NOT INDEPENDENTLY ACCEPTED — STAGE B0/B1/B2
NOT AUTHORIZED.**

* **One normative population matrix** (§Q) replaces the contradictory §H.1/§H.2 scope: `P0` invalid
  version, `P1` manual, `P2` historical, `P3` participating, `P4` `unevidenced_post_scaffold`,
  `P5` `integrity_anomaly`; guard population = `P0 ∪ P3 ∪ P4 ∪ P5` *(Stage A.1 wrote `P3 ∪ P4 ∪ P5`;
  corrected by Stage A.2)* **regardless of `B` presence**; `P1`/`P2`
  outside the guard and never locked out.
* **`DEFAULT 1` is not writer provenance** (OD-C1B-23). Participation provenance is the **provider-operation
  row**; the column is a schema-era marker; `evidence_created_by_version` is erased; only `P0`/`P5` alarm.
* **Interrupted historical renewal** is specified (§R): adoption of a pre-C1B `unknown` pending payment is
  refused, with a complete no-fabrication consequence list. **No safe escalation path exists inside the
  authorized boundary → blocker B-1**, recorded rather than invented; L-11 added as deployment-blocking.
* **Mixed-fleet safety is not assumed** (§S): migration 66 is not deployable where a non-participating
  writer can still settle payments. Deployment ordering is a gate-4 obligation.
* **Trust boundary corrected to five levels** (§H.3): a transaction-local GUC is protocol conformance,
  **not** ownership proof; the default `DB_USERNAME=postgres` application role is disclosed.
* **K-21 split**: K-21.A (B0 pre-change equality) and K-21.B (post-change delta reconciliation).
  Unchanged aggregates are no longer demanded after authorized additions. **K-25…K-32** added.
* **Baseline figures corrected** (OD-C1B-27): **155** hermetic files, **7** completed, **≈19 min**,
  **0.368 files/min**, **2.71 min/file**, **≈7 h** extrapolation — a **planning estimate only**. The
  earlier "2.7 files/minute ⇒ ≈60 minutes" claim is withdrawn as a unit inversion.
* **Dual preservation** (§U): the original recorder, its scope and `460725ca…` are retained and **not
  executed**; a separate campaign integrity manifest is specified. Thirteen errata (W-1…W-13) are
  recorded in the checkpoint §W with the raw evidence preserved byte-for-byte.

**Blocker found and disclosed during the amendment:** `OD-C1B-14` had **no row** in `owner-decisions.md`
(16 rows for 17 decisions) even though four checkpoint sections and allowlist row 30 cite it. The row is
restored as a **declared reconstruction** (W-9), not presented as a recovered original.

**Blockers open by design:** **B-1** interrupted-renewal escalation (§R.5); **B-2** the detective control
had no allowlisted path at that time (§R.6 — **path authorized by Stage A.2, OD-C1B-30**). **Open owner decisions:** REQ-1 (integration-suite expansion implied by
the fail-closed guard, enumerable only from B0), REQ-2 (optional `P4` attribution), REQ-3 (P3-harness
restoration: R3-A or R3-B).

**Next required step: Stage A.1-R independent review.** Completion of Stage A.1 is **not** acceptance and
authorizes no execution. **B0 (baseline-only) is specified in checkpoint §V and is NOT authorized.**

Unchanged blockers: **R-1 open**, **O-2 OPEN and deployment-blocking**, L-5 writer exclusion
deployment-blocking, L-9 dependency on C3, L-11 interrupted-renewal escalation deployment-blocking,
PI-14 raw-key reservation deferred, `C1B-RR-02` legacy exposure OPEN, F-11 PARTIAL, F-22 OPEN, WP-04 OPEN,
WP-04C3 NOT AUTHORIZED, gateway expansion BLOCKED, pilot NO-GO, production NO-GO.

## WP-04C1B Stage A amendment on 9 December 2026

Independent acceptance review of the frozen checkpoint returned **HOLD** with six narrow findings
(F-1 capability commit validity, F-2 unimplementable decline timeline, F-3 misclassified config
decision, F-4 provenance contradiction, F-5 count-as-authorization, F-6 unspecified guard
mechanism). Owner decisions **OD-C1B-12…17** close them and authorize a documentation-only Stage A
plus **conditional** bounded local implementation.

Status after Stage A: **WP-04C1B DESIGN AMENDED / CONDITIONALLY AUTHORIZED FOR BOUNDED LOCAL
IMPLEMENTATION (not implemented)**. Dispatch is a single-use capability whose validity requires a
**positively confirmed commit** (K-24 A–F); the decline path is frozen to **Option B** (immediate
terminal, one dispatch, truthful counters, no scheduler, no fabricated attempts); configuration
identity is `STRIPE_ACCOUNT_ID` + `STRIPE_ENVIRONMENT` with `.env.example` authorized; the lease is a
200 000 ms liveness default; local financial transitions are guarded at both application and database
level with a bounded scope and a recorded privileged-role caveat; provenance uses
`interaction_evidence_version` so a missing operation row is never read as "historical". *(That last
clause was **amended on 10 December 2026** — see the Stage A.1 entry below: the column is a schema-era
marker only, and participation provenance is the provider-operation row, not the column default.)*
L-1/L-3 resolved, L-10 provisional; L-2/L-4/L-5/L-6/L-7/L-8/L-9 retained.

Unchanged blockers: **R-1 open pending independent evidence acceptance**, **O-2 OPEN and
deployment-blocking**, L-5 writer exclusion deployment-blocking, L-9 dependency on C3, PI-14 raw-key
reservation deferred, `C1B-RR-02` legacy exposure OPEN, F-11 PARTIAL, F-22 OPEN, WP-04C3 NOT
AUTHORIZED, gateway expansion BLOCKED, pilot NO-GO, production NO-GO.

## WP-04C1B frozen policy and design checkpoint on 9 December 2026

WP-04C1B policy is **ratified as principles** (OD-C1B-01…11) and one design checkpoint is frozen
for independent acceptance: [wp04c1b-20261209](evidence/wp04c1b-20261209/README.md). The eight
final review corrections are resolved; the single-dispatch **capability** model (a CAS-returned
ownership generation, not a state query, not a lease, not a transmission count) replaces every
earlier dispatch-authorization variant; attempts are strictly append-only with transport outcomes
carried as observations; retention is a **prohibition**, never an authorization; public payment
statuses, DTOs and event schemas are unchanged while the changed **behaviours** are enumerated
(twelve, not two). One recorded correction: the v2.1 claim that an ordinary HTTP 500 produces two
transport attempts is **withdrawn** — the locked SDK checks its retry limit before its status-code
branches.

**Nothing was implemented or executed.** Source remains `06071922f3acbb8566357b78ca82addba6221b66`,
all 65 migrations, tests, manifests, lockfile, configuration, scripts and contracts are unchanged,
and no test, build, migration, container, database, provider API or recorder was run. Ten
remaining decisions are classified by blocking stage (none is class A): L-1…L-10 in the checkpoint
§L. **WP-04C1B remains POLICY BLOCKED**; the four closure gates (R-1, O-2, bounded local
acceptance, deployment) remain separate. WP-04C1A remains ACCEPTED / BOUNDED LOCAL CLOSURE and is
not reopened. WP-04C3 NOT AUTHORIZED. WP-04 OPEN. F-11 PARTIAL. F-22 OPEN. O-2/R-1 OPEN and
deployment-blocking. Gateway expansion BLOCKED. Pilot and production NO-GO.


## WP-04C1A bounded local closure checkpoint on 9 December 2026

WP-04C1A is **ACCEPTED / BOUNDED LOCAL CLOSURE** for the authorised Stage 1 internal payment
identity scope (PI-01…PI-16) against source `06071922f3acbb8566357b78ca82addba6221b66`, on the
independent closure review and six owner decisions OD-C1A-01…06 recorded in the
[owner decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md).
The Stage A activity was **documentation-only**: the evidence record was corrected (nine paths /
five new; 39 and 10 new hermetic tests; 14 → 17 existing assertions), five evidence claims were
qualified (stage-level agreement is not per-test identity; upgrade equivalence is count-based
plus new-object definitions; attribution is supported, not cryptographically bound; preserved
anomalous runs are harness failures; no re-execution occurred), the review's residual labels were
namespaced `WP04C1A-RR-01…10`, and all standing findings were retained. For the record:
`src` remains exactly `06071922…`, all 65 migrations, all test files, manifests, lockfile,
scripts, DTOs, permissions and contracts are unchanged, and the raw test, mutation-control and
preservation artifacts are unmodified.

PI-14 provider-stage obligations remain **deferred, not complete**. The nine OD-C1A-04
pre-deployment obligations remain mandatory and unmet. Migration 65 `down()`/reapply can discard
recorded operation identity — schema rollback verification is not lossless production data
rollback. WP-04C1B is **POLICY BLOCKED**. WP-04C3 is **NOT AUTHORIZED**. F-11 PARTIAL, F-22 OPEN,
O-2/R-1 OPEN and deployment-blocking, R-04 residual, permission-catalog baseline equality OPEN
(P0-03B3), gateway expansion BLOCKED, WP-04 OPEN. Pilot and production remain **NO-GO**.
[Evidence](evidence/wp04c1a-20261209/README.md)


## WP-04C2-P1 implementation checkpoint on 7 December 2026

Source commit `89dd448690c6b45a6ca4a807aebf9de77a45b5c2`, tree `564a4ada376eb10511f95f0ebb3a8858aa418251`, on top of V-01 `0b5de90c` and dependency `5f81a1a4`. Finance monetary arithmetic is exact: finance unit suite 250 passed with zero failures, monetary precision on real PostgreSQL 9/9, invoice numbering 36/36 on both baseline and candidate, and five behavioural controls each detected their intended defect with every source hash restored. The compiled HTTP gate did **not** execute in this environment, so the 147-definition inventory is recorded and the gate result is NOT RUN. Migrations remain 61 with all hashes preserved. Pilot and production remain **NO-GO**.

## WP-04C2-P1 baseline verification checkpoint on 7 December 2026

Verified against policy commit `3c7a07a2136ccb06d39f3c133a8041f4e449fecd`, tree `ef5c7f563ea066bbfd69ae6f726624f4c01feef7`, with a clean worktree, the accepted WP-04D source present, all 61 published migration hashes matching and all 145 gate definitions present. The prospective protected-worktree fingerprint and the post-cleanup fingerprint are byte-identical at `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`, the digest WP-04D recorded for the unrecovered artifact; the historical exception and its **UNVERIFIED** status are unchanged and no new fingerprint is substituted for historical evidence. Baseline work ran in an isolated archive of the accepted source; the campaign worktree was never written to. Characterization produced 16 recorded cases, and the existing finance and memberships suites produced 31 passed / 1 failed / 8 skipped suites with 430 passed / 1 failed / 183 skipped tests. The single failure is pre-existing and non-monetary: `memberships.service.spec.ts:288` asserts the pre-WP-04D lock mode (V-01). [WP-04C2-P1 evidence](evidence/wp04c2p1-baseline-20261207/README.md)

No candidate code, dependency installation, database access, container operation or provider call occurred, and no reported result is promoted to freshly verified. F-22 remains OPEN, F-11 remains PARTIAL, ML-08 remains unresolved, WP-04C1A remains deferred, F-21d, F-32, F-38 and F-46 remain OPEN, R-07 remains unresolved, the earlier loyalty timeout remains an integrated verification concern, and pilot and production remain **NO-GO**.

## WP-04C2-D policy closure on 7 December 2026

Policy recorded against evidence commit `e69f55bb7a4ee664dbd1043c20f3ca7348d870c2`, tree `6c4c0e3e97281df9ed920b9c5f4cca44473c3d56`. Before the documentation-only commit, all 61 published migration hashes matched their recorded baseline, all 145 HTTP gate definitions were present, the accepted WP-04D source `50587394892af4623d78a8b4b9beebb80473d16e` was present and the dependency manifests and lockfiles were unchanged. CUR-01 through CUR-16 are ratified with CUR-07 staged, CUR-09 deferred, CUR-11 a target product policy, CUR-13 compatibility-bound, CUR-14 storage undecided and CUR-15 direction only. No test, build, migration, database or provider operation was executed at this checkpoint and no reported result is promoted to freshly verified. [Owner decisions](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04c2-d-currency-and-monetary-precision-decisions-on-7-december-2026)

The WP-04D five-worktree fingerprint artifact (SHA-256 `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`) remains **UNVERIFIED**. Progression is permitted by an explicit owner exception that does not certify historical preservation, does not convert UNVERIFIED into PASS and does not authorize substituting new fingerprints; the WP-02B commit and tree comparisons are corroboration only. F-22 remains OPEN, F-11 remains PARTIAL, ML-08 remains unresolved, WP-04C1A remains deferred, F-21d, F-32, F-38 and F-46 remain OPEN, the earlier loyalty timeout remains an integrated verification concern, and pilot and production remain **NO-GO**.

## WP-04D local verification checkpoint on 6 December 2026

Verified source commit `50587394892af4623d78a8b4b9beebb80473d16e` has tree `00ffa5c733643e8524f41d5ad516f6d6201eea57`. The genuine WP-04B baseline reproduced PostgreSQL 23505 on cold counter insertion and 40P01 in the linked manual invoice and renewal counter wait cycle. The WP-04D candidate passed 36 dedicated PostgreSQL cases, detected five behavioral controls, and passed the compiled **145-check** HTTP gate with zero failures and zero skips. All 143 prior definitions retain the same bytes and order. All 61 published migration hashes and five protected-worktree fingerprints match. [Commands and results](evidence/wp04d-invoice-numbering-20261206/README.md)

F-22 first-use allocation and measured lock compatibility are remediated in this local candidate. Missing-counter refusal is verified. F-22 overall stays OPEN, F-11 stays PARTIAL, and ML-08 remains unresolved. WP-04C1A stays deferred. F-21d, F-32, F-38 and F-46 remain OPEN. Preserve OD-02, OD-03, OD-06 retry provenance, all nine unresolved original decisions and all 63 grant dispositions. Pilot and production remain **NO-GO**.

## WP-04B local verification checkpoint on 6 December 2026

Verified source commit `18b182674e0e7be3723d911eb7e818d5f7cedbe1` has tree `126dce9a03e6201c3705474c0840f905c223b5ac`. The accepted baseline reproduced rejection of a distinct second partial and complete local rollback. The candidate passed 30 dedicated PostgreSQL cases, seven behavioral fault controls and the required regression suites. The compiled HTTP gate passed **143 checks, zero failures, zero skips**. It retains all 141 prior definitions and order. All 61 published migrations and dependency resolutions carry forward. [Evidence and source identity](evidence/wp04b-manual-payment-integrity-20261206/README.md)

The manual F-11 facets pass locally. F-11 overall remains PARTIAL. Gateway settlement, F-22, ML-08, F-21d, F-32, F-38 and F-46 retain their open dispositions. Preserve OD-02, OD-03, OD-06 detailed retry provenance, all nine unresolved original provenance entries and 63 grant decisions. Campaign transaction and API checks remain PARTIAL, and release database and deployment readiness remain BLOCKED. The earlier WP-02A timeout evidence remains unresolved. Recommend separately authorized WP-04C1, retaining currency compatibility as a prerequisite for expanded gateway acceptance. Pilot and production remain **NO-GO**.

## WP-02E local verification checkpoint on 6 December 2026

F-08 is remediated in the verified local conversion candidate at source commit `afb1384f02a2f1a44d502729e02b5a4647b2fe1b`, tree `9ea8fae055a53f53a17a0b0eb7b8c0882707e6f6`. Four genuine baseline behaviors reproduced. The candidate passed 29 dedicated PostgreSQL conversion cases, the 36-case WP-02B transaction regression and the required surrounding suites. Nine behavioral controls detected their intended defects. The compiled HTTP gate passed **141 checks with zero failures and zero skips**. The 137 original checks carry forward in their original order, and all 61 published migrations match. [Evidence and source identity](evidence/wp02e-crm-conversion-20261206/README.md)

F-09 remains remediated in its verified scope. R23 passes for the measured producer, and R23/R24 and the integrated transactional and API gates remain PARTIAL overall. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. F-21d, F-32, F-38 and F-46 remain OPEN. Preserve OD-02, OD-03, the nine original provenance gaps and all 63 grant dispositions. Historical conversion consistency, mixed-version writer coordination and the earlier WP-02A timing concern remain separate. Pilot and production remain **NO-GO**. Recommend a separately authorized F-11/F-22 financial-integrity assessment including in-flight renewal and cancellation.

## WP-02D local verification checkpoint on 6 December 2026

F-07 is remediated within the approved local Model A scope. Verified source commit `4949b74ed1aca20872819384fe59214fbfa91dcf` has tree `1eb35320616ccb8bab859ea00c1a1d55f7023939`. PostgreSQL reproduced the free and paid F-07 baseline races. All 44 active-slot cases and 37 WP-02C lifecycle cases passed on the candidate. The compiled HTTP gate passed **137 checks with zero failures and zero skips**. The 61-migration ledger preserves all 60 prior files and matches source, compiled and authorized scratch-upgrade verification. [Verification and source identity](evidence/wp02d-membership-creation-20261206/README.md)

Scoped transactional and migration verification passes. Campaign transactional-integrity and API integration remain PARTIAL, and database integrity and deployment/rollback readiness remain BLOCKED at release scope. F-32, F-38 and F-46 remain OPEN. F-22 and the potential finance lock-order issue remain separate. Preserve OD-02, OD-03, the nine original provenance entries and all 63 grant decisions. Recommend WP-02E under separate authority. Pilot and production remain **NO-GO**.

## WP-02C local verification checkpoint on 6 December 2026

F-06 is remediated within the local candidate. The source commit is `3f213e6266d7965e72a85ef5aa60647c4fba661f`, tree `7896eb90879c3d8eee8ccef737e70639c06167a2`. All 37 dedicated PostgreSQL lifecycle cases passed. The baseline and four typed fault controls failed their intended behavioral assertions. The compiled gate passed **133 checks with zero failures and zero skips**, and all 60 migration files and historical identities carry forward. The existing 129 check bodies and their order were retained. [Evidence and source identity](evidence/wp02c-membership-lifecycle-20261205/README.md)

The scoped lifecycle and transactional-publication checks pass. R23/R24 and the overall transactional-integrity and API integration release gates remain PARTIAL. The original OD-04 provenance and the 63 individual role-grant decisions remain open. PATCH/unfreeze date ordering passed designated checks. In-flight renewal and cancellation remain a financial reconciliation follow-up. Recommend WP-02D for F-07 under separate authority. Pilot and production remain **NO-GO**.

## WP-02B local implementation checkpoint on 5 December 2026

WP-02B verifies the five CRM and inventory F-09 paths with genuine baseline reproductions, PostgreSQL failure injection and independent worker visibility checks. The same transaction now owns the conversion counter, member, lead, conversion link and both events. F-09 is remediated for these five paths. F-08 partial-state remediation is bounded and the broader finding remains OPEN. F-17/F-21 wider contract and schema work remains OPEN. R23/R24 and broader event reliability remain PARTIAL. [Five-path disposition and evidence](evidence/wp02b-transactional-publication-20261205/README.md)

The 129 HTTP checks retain all 124 original check bodies. All 60 published migrations and approved permissions are preserved. The transaction fitness function passes for WP-02B; overall transactional-integrity and API integration release evidence remain PARTIAL. F-32, F-38 and F-46 remain OPEN. F-47 remediation carries forward. Pilot and production remain **NO-GO**. Recommend bounded F-06 membership lifecycle concurrency under separate authority. [Local identities and preservation](evidence/wp02b-transactional-publication-20261205/raw/checkpoint.txt)

## WP-02A local implementation checkpoint on 5 December 2026

The owner approved the bounded package and LD-01 through LD-12. The planning checkpoint is `d4d30ca7f0a12b955108abc032b2cee74aa85f2f`, tree `68a7eff5cabeaf57f6c912032b237d8e0cbc4a5c`. The separately verified implementation contains the attendance activity receipt and durable delivery bindings, FIFO credit consumption and strict expiry with account-row serialization. The source commit and its verified tree are identified in the checkpoint evidence. [Source and evidence](evidence/wp02a-loyalty-integrity-20261205/raw/checkpoint.txt)

**Verified baselines.** All 59 prior migrations retain their hashes. The 60-migration schemas and ledgers match after fresh source, fresh compiled and historical replay. The HTTP gate passed **124/124**, including all prior 121 and three additive loyalty checks. Focused PostgreSQL and Redis regressions passed with eight behavioral fault controls detected. Campaign work applies to the local candidate. [Complete results](evidence/wp02a-loyalty-integrity-20261205/IMPLEMENTATION.md)

**Disposition.** F-04 and F-05 are remediated within the verified live loyalty slice. R23/R24 and event reliability remain PARTIAL overall. F-17/F-21 remain open outside that slice. F-32, F-38 and F-46 remain OPEN. R35 remains PARTIAL and dependency security remains FAIL. OD-02/OD-03, the nine unreconciled OD entries, all 63 grant dispositions and production decisions remain open. Pilot and production remain **NO-GO**. Recommend separately authorizing the bounded WP-02B transactional publication work for the five F-09 producers. [Decision register](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#wp-02a-final-owner-execution-amendment-on-5-december-2026)

### Consolidated acceptance verification

The follow-up serializes rule resolution for the first award on the tenant's member row until an account exists. The exact HTTP check bodies from the preceding baseline are retained. The strengthened 124-check candidate, fault controls, real PostgreSQL results and preserved history are recorded against the supplemental source checkpoint. [Consolidated verification](evidence/wp02a-loyalty-integrity-20261205/CONSOLIDATED.md)

## SEC-03A local closure and WP-02A read-only assessment on 5 December 2026

**SEC-03A closed in the verified candidate.** Source commit `38241187e29f43ced5ef5ee191ced70833ef1a99` matches verified tree `ee0eb9a92d55795b2f0b8b6a430e0e79b0d80116`. The separate evidence commit is `d11adbe1ddcab6fcbbde6354864b63bb5e0967d0`, tree `1cc77917713d94b29b6118c334e72494f5b3cb16`. The clean checkpoint was 39 ahead of local main and all five protected worktrees matched. F-47 is remediated within this candidate. The migration and HTTP baselines are 59 and 121 respectively. [Closure evidence](evidence/sec03a-durable-session-invalidation-20261204/README.md)

**WP-02A assessed.** Source review confirmed the F-04 consumer gaps and the F-05 adjustment/expiry paths. Production data and race outcomes were not measured during planning. The proposal uses a tenant-scoped loyalty receipt, the existing credit remainders and account row lock, with a narrow forward migration subject to owner execution approval. Interim planning has no implementation, database or new test results. Relevant F-17/F-21 and F-32 remain open beyond the scoped proposal. F-38 and F-46 remain OPEN. OD-02, OD-03, nine original OD provenance gaps and all 63 grant dispositions remain open. Pilot and production remain **NO-GO**. [Assessment and acceptance criteria](evidence/wp02a-loyalty-integrity-20261205/README.md)

## SEC-03A checkpoint on 5 December 2026

The owner accepted D1–D13 and explicitly authorized AD-01–AD-10. The three approved documentation edits were committed first at `3ef363868ddafc120cc1b1a69a501e12a6b4bb23`, tree `86fe78a71a0186cc63adec8b3120722f61689404`. SEC-03A used that clean checkpoint and verified protected-worktree preservation. [Checkpoint and evidence](evidence/sec03a-durable-session-invalidation-20261204/README.md)

The owner accepted the bounded verification and authorized local closure. Source commit `38241187e29f43ced5ef5ee191ced70833ef1a99` has the exact verified tree `ee0eb9a92d55795b2f0b8b6a430e0e79b0d80116`. The following documentation commit records the evidence against that source. [Source identity and closure verification](evidence/sec03a-durable-session-invalidation-20261204/raw/checkpoint.txt)

**Measured disposition.** SEC-03A and the F-47 lifecycle acceptance criteria pass in the isolated candidate. Account deactivation advances durable generation in the same write. Old credentials stayed invalid after reactivation, complete concurrent lifecycle transitions, process restart and loss of the scratch Redis state. Fresh login and MFA worked. Correctly signed legacy credentials were denied. The loader retains 58 historical migration identities and hashes plus one forward-only migration. The new HTTP baseline is **121 passed, zero failed, zero skipped**. The authentication lifecycle fitness function passes within the D1/D2/D11 scope.

**Gates and next work.** F-38 remains OPEN. R07/R17 broader conformance, tenant security and API/frontend integration remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED. Cutover must exclude earlier issuers and validators and preserve generation state through rollback. Historical gates, nine unresolved OD provenance entries, OD-02/OD-03, the 63 grant dispositions, F-13, F-25, DEF-26 and F-46 retain their separate dispositions. Recommend WP-02A under separate authority. Pilot and production remain **NO-GO**. [Cutover and recovery conditions](evidence/sec03a-durable-session-invalidation-20261204/README.md#g-cutover-rollback-and-database-restoration)

## Owner policy checkpoint on 4 December 2026

**Owner-approved policies.** D1–D13 are approved under the owner's 4 December 2026 decision record. This checkpoint records policy and reconciles available provenance. Its status uses retained implementation and verification findings. [Per-policy evidence, acceptance criteria and dependencies](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#owner-decision-record-of-4-december-2026)

| Policies | Current implementation and verification disposition |
|---|---|
| D1 · Inactive accounts | Implemented and verified in the bounded SEC-03 candidate after committed deactivation. |
| D2 · Reactivation | Open. SEC-03 verified the failure case where old unrevoked access and refresh tokens work after reactivation. Fresh authentication is now an explicit acceptance requirement. |
| D3 and D10 · Authorization | Scoped controls verified through P0-05, WP-09 and SEC-03. The historical A-1 tenant exceptions need review against D3. OD-02, OD-03 and all 63 individual grants remain open. F-38 stays OPEN. |
| D4 · Delivery and idempotency | Outbox lease verification stands. Durable prevention of duplicate consumer effects remains partial. |
| D5 and D6 · Loyalty and payments | Selected behavior verified. Broader loyalty balance and tenant-scoped payment side-effect guarantees remain partial. Detailed business and retry semantics stay owner-gated. |
| D7 · Migration consistency | Scoped loader, published hashes and replay verified. Broader schema and migration consistency remain PARTIAL. |
| D8 · Migration runner | Policy settled. Implementation and operational verification of single-runner enforcement remain open. |
| D9 · Production initialization | Catalog-only verification stands. Operator onboarding and production-equivalent initialization remain open. |
| D11 · Fail closed | Scoped identity-store and revocation-store outages verified. Durable lifecycle enforcement and wider infrastructure-failure verification remain open. |
| D12 · Dependency exceptions | F-46 stays OPEN and the dependency-security release gate remains FAIL. Each exception requires its own owner ruling. |
| D13 · Release | Pilot and production remain **NO-GO**. The approved policy requires integrated readiness evidence and separate release authorization. |

**Next execution approval.** SEC-03 remains **PARTIAL** and F-47 stays **OPEN**. D1, D2 and D11 are binding. The immediate dependency is separate approval for the proposed SEC-03A durable account-wide invalidation, including any required schema change and legacy-credential rollout. P0-03B3 privileged activation remains gated. WP-02A follows F-47 and the remaining owner-decision reconciliation, subject to separate authority. The original entries for nine OD IDs still require their source record. [Execution plan](EXECUTION-PLAN.md#owner-policy-approvals-on-4-december-2026) · [OD reconciliation](evidence/p003b1-permission-provisioning-20261204/owner-decisions.md#od-01-through-od-18-reconciliation)

## SEC-03 checkpoint on 4 December 2026

The owner accepted P0-03B2 and authorized F-47 remediation. The campaign began clean at `c3d246034a40fc4b9313560080b39410c1af7a1f`, tree `bbd1d89655cd4914383f04c17b68ce22025439fd`. SEC-03 is **PARTIAL**. Access and refresh denial while an account is inactive passed in the verified scratch candidate. The baseline bypass and token resurrection after reactivation were both measured. F-47 remains OPEN for durable invalidation implementation under the now-approved reactivation policy. [SEC-03 results](evidence/sec03-f47-auth-lifecycle-20261204/README.md)

R07/R17 retain scoped verification and broader gaps. The lifecycle fitness function, tenant security and API/frontend integration are PARTIAL. The HTTP gate passed 118/118 with zero failures or skips. P0-03B3 readiness remains pending F-47 and individual role decisions. F-38 remains OPEN. Pilot and production remain NO-GO.

The bounded source and test checkpoint is `143e170909ebc2ead1ab9531793c38fb59429214`, tree `a2afec4c20b77b8fdfa0d8433af56d6b87ed7ead`. The five protected worktree snapshots matched after scratch cleanup. [Checkpoint and cleanup](evidence/sec03-f47-auth-lifecycle-20261204/raw/checkpoint.txt)

## P0-03B2 checkpoint on 4 December 2026

The owner accepted P0-03B1 and approved catalog creation for 20 keys. The campaign began clean at `fd93d7aec957fc796a383f7e19fa7b67e24e72ac`, tree `7d83382b0930ec63f572dbfee374d638615c58bf`. All 57 earlier migration hashes and the five protected worktree snapshots matched. [Source and verification checkpoint](evidence/p003b2-permission-catalog-20261204/README.md)

**Measured disposition.** Verified source `61761ec1192634d12b7091432d0fcd86eaafeed8`, tree `fe9b96a171b44084cc43764c91596408f12309d2`. The 58-migration candidate contains all 63 required keys across 116 permission-requiring routes of 135 registered routes. Migration-only startup showed 77 active catalog rows and the prior 57 permission links. Exact assignment and HTTP authorization comparisons passed. P0-03A historical replay remains verified. Broader P0-03 and migration consistency remain PARTIAL. The production permission catalog fitness function passes in scope.

**Release status.** F-38 and F-47 remain OPEN. The already-issued token behavior requires remediation before enabling new privileged grants. R07 and R17 retain scoped evidence and broader open coverage. R10, R11 and R13 existing authorization contracts passed scoped checks. Tenant security remains PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED. Pilot and production remain NO-GO. The 63 individual grant decisions and runner/onboarding controls require separate authority.

## P0-03B1 checkpoint on 4 December 2026

The owner accepted the P0-03A historical compatibility result. This read-only assessment began at `d45ad2363cff5760578a3047329e554aabe5471f`, tree `42099c4ea963885efb0b08044951ecdb017fef3b`. Verified source remains `42b31743c07425189169731421837cf909aad9cc`, tree `d60e6a470c6bc4196b17aad3ecdadcced88b4353`. The five protected worktree preservation snapshots matched. [Assessment evidence](evidence/p003b1-permission-provisioning-20261204/README.md)

**Measured disposition.** Source and retained runtime evidence agree on 135 routes and 63 required keys. The migration-only catalog snapshot supplies 43 required keys and 14 other keys. The 20 missing keys and their role grants are separate owner decisions. The development-bootstrap gate remains 115 checks. No new runtime checks were executed for this assessment.

**Release status.** F-38 OPEN, P0-03 and migration consistency PARTIAL, database integrity and deployment/rollback readiness BLOCKED, tenant security PARTIAL. Pilot and production remain NO-GO. Pending next authority is P0-03B2 catalog-only provisioning for individually approved entries. Role grant activation, runner controls and production onboarding each require their own decision.

## P0-03A checkpoint on 4 December 2026

**Starting checkpoint.** Clean `integration/continuation-20261201` at `120ff51aa7067ea03c40ff07e28999b844220438`, tree `4e7f86e0235759bf3ddcd3adb1cff39a54c1c20f`. The owner accepted the P0-03 investigation and authorized only the compatibility migration and loader fitness function. [Evidence and source identity](evidence/p003a-historical-compatibility-20261204/README.md)

**Measured disposition.** P0-03A bounded acceptance and P0-03 historical replay pass at source `42b31743c07425189169731421837cf909aad9cc`, tree `d60e6a470c6bc4196b17aad3ecdadcced88b4353`. The genuine original ledger upgrades from 54 to 57 in both source and compiled execution. The prior 56-entry ledger appends only the earlier-timestamp repair. The repair is forward-only. F-20 is controlled under the exact three-name exception. R04, R05, R09, R39 and the broader migration consistency fitness function remain PARTIAL. The loader contract passes in scope.

**Release status.** Database integrity and deployment/rollback readiness remain BLOCKED. Production permission provisioning, the historical permission down defect, migration-runner serialization, catalog drift and zero-downtime rollout remain open. F-46 OPEN, R35 PARTIAL and dependency-security FAIL carry forward. Pilot and production remain NO-GO. Recommend separate P0-03B permission provisioning and approval of single-runner operational controls. [Remaining blockers](evidence/p003a-historical-compatibility-20261204/README.md#n-remaining-blockers-and-next-package)

## P0-03 checkpoint on 4 December 2026 — migration replay and schema discipline

This section records the investigation checkpoint before P0-03A.

**Disposition and identity.** P0-03 is PARTIAL. The clean campaign began at `325a95b25ad7a9901917b192f72b90413ce13d07`, tree `fb7f572fa07dd287f41079c2e7570b65a4869e03`. SEC-02 source `3970155b3b9296d5da9ff9a946305c30e10ef042`, tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2`, remains the application source checkpoint. All five protected snapshots match. The owner accepted SEC-02 and ratified sharp 0.35.6 in its scope. [Preflight and source proposal](evidence/p003-migration-replay-20261204/README.md#a-preflight-and-preservation)

**Measured verification.** All 56 migrations applied to two clean source databases and an independent compiled database. Ordered ledgers, schema and permission invariants match. Source repeats applied none. Root typecheck, lint and builds passed, as did 81 migration tests, 84 PostgreSQL regression tests and all 115 HTTP gate checks. The validated loader proposal is preserved outside the application source checkpoint. [Verification](evidence/p003-migration-replay-20261204/README.md#l-regression-and-http-gate)

**Measured blockers.** The database built from the original branch-settings merge has a non-unique index under the same historical ledger identity used later for a unique index. Its upgrade fails closed at `1792939267116` and rolls back. The pre-merge and corrected post-merge paths pass. The branch permission down operation deletes a pre-existing permission and mapping. The read-only schema comparison logged 441 proposals and the migration-only permission census found 20 missing route authorities. [Historical proof](evidence/p003-migration-replay-20261204/README.md#g-historical-upgrades)

**Gate sequence.** Database integrity and deployment/rollback readiness are **BLOCKED**. P0-03, R04/R05/R09/R39 and migration consistency remain PARTIAL. F-12, F-17, F-19, F-20 and F-39 remain open. F-46 OPEN, R35 PARTIAL and SEC-02B and other dependency security packages carry forward. Pilot and production remain **NO-GO**. First authorize forward compatibility and rollback decisions for the branch-settings history. **Superseded 16 December 2026:** SEC-02B is CLOSED — BOUNDED LOCAL SCOPE (see top section); F-46 and R35 retain their open dispositions. WP-02A loyalty idempotency and balance integrity remains the next preferred schema-dependent package after that decision. [P0-03 evidence](evidence/p003-migration-replay-20261204/README.md)

## SEC-02 checkpoint on 4 December 2026 — frontend and native dependency security

**Verified identity.** The campaign started clean at `4f00ef0d00b483465ba55bd8052eafbc15f3aec7`, tree `a88c6a4412fa3e79a720ce068bd2551636e111aa`, and 26 ahead of main. SEC-02 verified source `3970155b3b9296d5da9ff9a946305c30e10ef042`, tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2`. The five protected snapshots matched. [Preflight](evidence/sec02-web-security-20261203/README.md#a-preflight-and-preservation)

**Measured dispositions.** Next 15.5.29, sharp 0.35.6 and the loaded signed libvips 8.18.8 bundle with librsvg 2.63.4 were verified in the x64 glibc standalone candidate. The eight targeted advisory IDs disappeared. Full and production unique advisory counts are 45 and 37. Candidate production audit has 20 package-level findings. The previous SEC-01 remediations were preserved. [Audit reconciliation](evidence/sec02-web-security-20261203/README.md#k-advisory-inventory-reconciliation)

**Measured verification.** Root and web typecheck/lint and contracts/backend/production-web builds passed. The web suite passed 82, including all 45 WP-03A cases. The API suite passed 182 and the real PostgreSQL/Redis suite passed 94. The HTTP gate passed 115/115 with zero skips and no additions. Eleven intercepted WP-03A browser cases passed. The separate full-stack coverage recorded 27 passes, the same six open baseline failures and three existing skips. [Verification](evidence/sec02-web-security-20261203/README.md#h-build-and-regression-results)

**Disposition and next.** SEC-02 bounded acceptance met. **F-46 OPEN**, **R35 PARTIAL**, dependency-security fitness function **PARTIAL**, dependency-security release **FAIL** and pilot and production **NO-GO**. Production platform, artifact, browser and deployment evidence are still gated. SEC-02B tracks migration to a supported Next.js line before release authorization or 31 January 2027. Recommend separate **P0-03** authorization next. **Superseded 16 December 2026:** SEC-02B is CLOSED — BOUNDED LOCAL SCOPE (see top section); platform/artifact, browser and deployment obligations remain open. [SEC-02 evidence](evidence/sec02-web-security-20261203/README.md)

## SEC-01 checkpoint on 3 December 2026 — API ingress remediation

**Verified identity.** SEC-01 started on a clean `integration/continuation-20261201` at `0744353069564e3c44e3fe30a4d4dc006cf5a477`, tree `f06cd47bc2e0a629a1d9330068320911fbc21b64`, and 24 ahead of main. Verified source commit `4bfff0a631e57ed600f52027e85968fb152a0d46`, tree `30092bab9e093678627f63aeac9808ceb0c7d9cc`. [Preflight and preservation](evidence/sec01-api-ingress-20261203/README.md#a-preflight-and-preservation)

**Measured dispositions.** GHSA-27r3-jxmh-p828 is remediated on both parser paths with `body-parser@1.20.9`. GHSA-jqcg-44mw-7w3h is remediated on the Express path with `proxy-addr@2.0.8`. Both IDs are absent from all candidate audits. The production audit contains 19 affected package entries and 45 unique advisory IDs. [Dependency evidence](evidence/sec01-api-ingress-20261203/README.md#h-beforeafter-audit)

**Measured verification.** Root/web typecheck and lint, contracts/backend/Next builds, 82 web Jest tests, 182 focused backend tests, 94 real PostgreSQL/Redis tests and all **115 HTTP checks** passed. The HTTP count retains all 111 prior checks and adds URL-encoded registration, the encoding policy, safe parser errors and Stripe byte fidelity. No HTTP checks were skipped. The default direct-access proxy trust behavior passed the forwarding/throttle probe. [Verification](evidence/sec01-api-ingress-20261203/README.md#f-verification)

**Status and sequence.** SEC-01 bounded acceptance criteria met. **F-46 OPEN**, **R35 PARTIAL**, dependency-security fitness function **PARTIAL**, release gate **FAIL**, pilot and production **NO-GO**. Actual proxy topology, origin access and deployed-artifact verification remain owner-gated. Recommend **SEC-02 before P0-03** based on the remaining frontend production exposure. Both require separate authorization. [Evidence and decisions](evidence/sec01-api-ingress-20261203/README.md#n-next-bounded-package)

## WP-10 checkpoint on 3 December 2026 — dependency security

**Measured identity and scope.** Preflight was clean on `integration/continuation-20261201` at `ac88848904e5ea39a2fd2d80825f7cc8cc136dfb`, tree `5e403db014e8d8e5c4f9d61535f216a6936270ac`, zero behind and 23 ahead of local main. The verified source remains `6370538a09d6591640acc485244253f628f815ed`, tree `3c4a36c7d86632cce4053e75d3269db457ea24f1`. Manifest, lockfile, configuration, source and migration checks found no changes. The original, both isolated implementation worktrees and both DEF-26 worktrees matched their WP-10 preflight signatures. [Evidence report](evidence/wp10-dependency-security-20261203/README.md)

**Measured dependency findings.** A shared npm v3 lock covers the root API, standalone Next workspace and shared contracts workspace. Node 24.20.0 and npm 11.19.0 produced 33 full package entries (4 critical, 19 high, 10 moderate) and 21 omit-dev entries (3 critical, 8 high, 10 moderate). The deduplicated register records 55 full and 47 production advisory IDs. Historical 32 is the earlier npm package tally. Installed and lock inventories agree wherever both have a node. Sixty-six lock-only entries are optional. Root typecheck and lint exited 0. HTTP gate inventory confirms 111 checks. Runtime gate evidence remains the accepted WP-09 result of 111/111. [Register](evidence/wp10-dependency-security-20261203/register.md)

**Exposure and gate effect.** F-46 is OPEN. High-severity compressed body parsing is reachable before API authentication in the inspected production design. Critical Next.js/native image and proxy-trust exposure depends on deploy and ingress prerequisites. Critical Windows command spawning is outside inspected Linux paths and the Handlebars critical findings are in development tooling. Actual release images, frontend deployment, native package provenance, production scans and SBOM remain UNVERIFIED. R35 remains PARTIAL. Dependency security fails the release condition. Tenant security, API/frontend integration and deployment/rollback readiness remain PARTIAL, with WP-09 accepted in scope.

**Proposed next authorization.** SEC-01 API ingress dependency remediation before P0-03. SEC-02 Next/sharp remediation separately before pilot. The owner also needs to approve pilot ingress topology, release artifact evidence, and any subsequent CI policy or time-limited exception. Existing owner-gated decisions remain recorded. No exception has been accepted. Pilot and production remain **NO-GO**. [Sequenced remediation and regression gates](evidence/wp10-dependency-security-20261203/remediation-and-fitness.md)

## WP-09 checkpoint on 3 December 2026 — tenant resource ownership

**Measured source identity.** Campaign branch `integration/continuation-20261201` started at `790658fd1f3350487e1572d4e75351d03efe13d3`, clean and 21 commits ahead of `main`. Verified source/test commit `6370538a09d6591640acc485244253f628f815ed`, tree `3c4a36c7d86632cce4053e75d3269db457ea24f1`. The original, both isolated campaign implementation worktrees and both DEF-26 worktrees matched their preflight preservation snapshots. [WP-09 evidence](evidence/wp09-tenant-ownership-20261203/README.md)

**Measured verification.** Root typecheck and lint exited 0. Focused hermetic verification passed 13 suites and 169 tests. Six real PostgreSQL suites passed 84 tests. The HTTP gate passed 111/111 with zero skips, preserving all 103 prior checks. Seven targeted controls typechecked and produced 12 behavioral assertion failures. Database/outbox rows, storage-object hashes and denial responses are covered for the selected resource operations.

**Dispositions.** WP-09 bounded acceptance criteria met. F-10 document parent/child, consent parent/document/ledger, and measurement ownership and recorder-attribution facets are remediated or regression-verified. F-35 malformed authentication-only context and guard/interceptor identity divergence are remediated within this scope. F-24 remains open beyond the verified P0-05-D2 behavior. P2-07 D-01, D-02, D-04 and D-05 pass the bounded evidence. D-03/E-8 remain blocked. P0-05 has focused L3 regression evidence. R07, R09 and R17 gain measured coverage for selected routes. Tenant-ownership fitness-function coverage is implemented at service, PostgreSQL and HTTP levels for the selected resources.

**Release gates and next sequence.** Tenant security and API/frontend integration remain PARTIAL. The owner accepted WP-03A within frontend scope. F-27 remains remediated and verified within that scope. F-13, F-43 and R33 remain incomplete. OD-02 and OD-03, broader resource coverage and full-stack browser integration remain open. The next bounded package is production dependency security assessment, followed by P0-03 migration replay. Pilot and production remain **NO-GO**.

## Closure checkpoint on 3 December 2026 — WP-03A frontend lifecycle isolation

**Measured source identity.** Local branch `integration/continuation-20261201`, candidate source commit `13867f8e74a669554b88d959168f0c426251fe9b`, source tree `b78414351788835f24d7d2d320b23780c9478e91`. The clean preflight started at `b0377d1a2314a0c2a7a420e7844cfc312dfc4f96` with 19 commits ahead of `main`. The original, both isolated campaign implementation worktrees and both DEF-26 worktrees matched the preflight preservation snapshot after verification. [Preflight and preservation](evidence/wp03a-closure-20261203/preflight.txt)

**Measured verification.** Root/web typecheck and lint, complete web suite (8 suites / 82 tests), and the production build (20 static pages) exited 0. Chromium passed 11 focused journeys with intercepted synthetic APIs, zero failures and zero skips. The fixtures check rendered data, request binding, tab-to-tab transitions, refresh and reload. Forty-five focused Jest cases cover query, mutation, logout and request boundaries. Five targeted controls typechecked and produced 27 behavioral assertion failures with two same-context positive guards still passing. [Commands, output and limitations](evidence/wp03a-closure-20261203/README.md)

**Current dispositions.** The owner accepted WP-03A within its bounded frontend scope. F-27 is remediated and verified within that frontend scope. F-13 remains OPEN for token storage, CSP/SRI and related architecture. F-43 remains OPEN at the architecture level, with the OOS-05 frontend logout race remediated. R33 remains PARTIAL. The cache-isolation fitness function now covers the HTTP request layer, mutation effects and Chromium journeys. The tenant-security and API/frontend integration release gates remain PARTIAL. The package used intercepted browser APIs. Current-tree full-stack browser and HTTP gate runs remain unverified here, and the prior WP-01 HTTP gate remains historical.

**Sequence at that checkpoint.** The next major package was foreign-member ownership and tenant authorization, now recorded above as WP-09. WP-02 and WP-03B also remain pending and require their own execution authority. Pilot and production remain **NO-GO**.

## Historical checkpoint on 3 December 2026 — initial WP-03A implementation

**Verified source identity (MEASURED).** Branch `integration/continuation-20261201`; verified source commit `6d559d31b6353467bcd67cfbe6295633c392ac6e`; code tree `09da1b1b34065d136bf7808e721110537e99da74`; `git status --porcelain -uall` 0 lines at that commit. The verified source commit is 18 commits ahead of `main` `9c11f0d3`; this documentation checkpoint follows it and changes only documentation and evidence. The campaign branch is local-only and has no upstream.

**Preflight and preservation (MEASURED).** Campaign checkpoint `d7775dfc` was clean, tree `705d676c`, 17 commits ahead. The isolated frontend worktree was at `9420f23d` with three modified files (diff SHA256 `5b6e10dfdc36b6cf0ad7045677055056833331af361c28c29fb37674fb727a25`, status SHA256 `ad648052871df380e805aafdaaadd1deb39b7a59561e703c3de249d05fafdae3`); its three base files matched the campaign HEAD, and the delta applied with `git apply --check` EXIT=0. Original worktree remains `ccc5bccb` (tracked-diff `bde81e268e4e956ca348a566512945af16c0fd9fa6e4817bb239800110ed71ea`, plain porcelain 53, `-uall` `ac9586fd…` with the audit report as the only added untracked file). Isolated P0-06 worktree remains `456dac04` with 8 status lines. No preserved worktree changed.

**Scope and implementation (MEASURED).** WP-03A only; token storage remains WP-03B. Six files integrated at `6d559d31`: `token-store.ts` (session generation, principal, subscription), `api.ts` (session+tenant cache key, request/refresh/retry binding, `SessionChangedError`), `providers.tsx` (QueryClient remount and clear on the session+tenant key), `hooks.ts` (scoped query keys), `organizations/page.tsx` (remount replaces manual invalidation), and the new `tenant-cache.test.tsx`. No backend, route, dependency, migration or database change.

**Verification (MEASURED, 3 December).** Root typecheck EXIT=0; root lint EXIT=0. Web typecheck EXIT=0; web lint EXIT=0 with 21 pre-existing warnings and 0 errors (none in changed files); web tests 7 suites / 50 tests passed, 7.201 s; production web build EXIT=0 with 20/20 static pages. The new tenant-cache suite is 13/13. Negative control against vulnerable baseline `d7775dfc` in a disposable detached worktree: 12 of 13 tests failed; the one pass is the same-session refresh regression guard. Playwright inventory is 36 tests in 7 files and the Chromium revision is installed, but no isolated E2E API/scratch database environment was provisioned, so the browser-level tenant-switch/logout journey is UNVERIFIED. No API gate was run: this is a frontend-only change with no backend route, response or database change. Raw evidence: `docs/evidence/wp03a-20261203/`.

**Dispositions.** F-27 cache-isolation facets: REMEDIATED — VERIFIED (component-level). F-13 token storage: OPEN (`localStorage`, no CSP/SRI, WP-03B). F-43 logout architecture: OPEN (Navbar/Sidebar still call `authApi.logout` directly; both entry points are behavior-tested). R33: PARTIAL (cache isolation verified; token-storage requirement unresolved). Frontend cache-isolation fitness function: IMPLEMENTED. Tenant-security gate: PARTIAL (cache takeover closed at component level; token storage/XSS/browser evidence open). API/frontend integration gate: PARTIAL (web gates pass; browser E2E unverified). No claim that frontend security is complete.

**Residual risks.** XSS/token theft from `localStorage`, absent CSP/SRI, direct logout calls, no CSRF/XSS review, and no browser-level evidence remain. Concurrent logout/login races on the logout request were not changed. Cross-tab logout advances the session generation; a browser-level cross-tab journey was not executed.

**Rollback.** Reverting `6d559d31` reintroduces the cross-tenant cache confidentiality defect. It is not a safe production rollback without compensating controls such as forced logout and disabling tenant-scoped pages until a corrected build is deployed.

**Retained queues.** WP-02 consumer/producer correctness remains queued; foreign-member ownership is a critical upcoming package; production dependency security is an early priority; P0-03 replay is a prerequisite for schema-changing packages; all previously identified event-reliability residual risks remain.

**Release disposition.** NO-GO. No pilot or production-readiness claim is made.

## Checkpoint on 3 December 2026 — WP-01 P0-06 lease integration

**Verified source identity (MEASURED).** Branch `integration/continuation-20261201`; verified source commit `e0d2ea88c7c26a397402136d298015cca2422cdb`; code tree `6c234152515cb514497507e2291e4a4a478210a6`; `git status --porcelain -uall` 0 lines at that commit. The verified source commit is 16 commits ahead of `main` `9c11f0d3`; this documentation checkpoint follows it and changes only documentation and evidence. `origin/main` was checked on 3 December and still resolves to `9c11f0d3`; the campaign branch is local-only and has no upstream.

**Preflight and preservation (MEASURED).** Original worktree remains at `ccc5bccb`; tracked-diff SHA256 `bde81e268e4e956ca348a566512945af16c0fd9fa6e4817bb239800110ed71ea` matches campaign start. Plain porcelain has 53 entries (11 modified tracked + 42 untracked); the only untracked addition since the audit snapshot is `INDEPENDENT-ARCHITECTURE-AUDIT-2026-12-02.md`, so the `-uall` hash is `ac9586fdd7326c42f85083383944198cc0cd801618209d6192d01afb986f9cf0` rather than the campaign-start `a0cca8ab07c73552820ee63609294a5b145b8822cc4d33930b27ade2b791f705`. No tracked DEF-26 file changed. The isolated P0-06 worktree remains at `456dac04` with its five modified files and three untracked files; its source hashes matched the integrated files. The two baseline scratch files were excluded.

**Integration (MEASURED).** Six files integrated at `e0d2ea88`: `outbox.service.ts`, `outbox.poller.ts`, `outbox.service.spec.ts`, `outbox.poller.spec.ts`, `loyalty-accrual.integration.spec.ts`, and the new `outbox-lease.integration.spec.ts`. No migration, dependency, schema or unrelated change. `git diff --check` EXIT=0; `git write-tree` equals `HEAD^{tree}`; status clean after commit.

**Verification (MEASURED, 3 December).** `npm run typecheck` EXIT=0; `npm run lint` EXIT=0. Focused hermetic outbox/poller/loyalty: 3 suites / 24 tests passed, 20.678 s. Webhook/member/membership regression: 5 suites / 126 tests passed, 25.642 s. Inbox focused: 1 suite / 6 tests passed, 14.906 s. Real-PostgreSQL lease: 1 suite / 4 tests passed, 14.505 s, against the 56-migration scratch database `gym_test_outbox_wp01_20261203`; `RUN_DB_INTEGRATION=1` and only DB_* variables exported; no `JWT_SECRET`. API gate: 103 pass / 0 fail / 0 skip, `RESULT: PASS (0 failed)`, EXIT=0; gate scratch `gym_gate_55f9998f` dropped. Redis db15 DBSIZE 0 before and after; no test/app process remained; scratch database dropped; temporary env and process-check files removed. Raw evidence: `docs/evidence/wp01-20261203/`.

**Dispositions.** F-03 lease mechanism: REMEDIATED — VERIFIED on the integration branch. P0-06 overall: IMPLEMENTED — PARTIAL ACCEPTANCE; lease claim/finalization verified, but R24 consumer idempotency is OPEN and F-04/F-09 remain OPEN. R23: PARTIAL; the claim race is closed, but five producers (CRM create/update/activity/conversion and inventory item create) still omit the transaction manager. Event-reliability gate: PARTIAL, not PASS. No exactly-once claim is made; delivery is at-least-once.

**Residual risks.** Lease expiry during a handler, crash after side effects before acknowledgement, and crash before `markAsFailed` can all cause replay; `MAX_ATTEMPTS` bounds handled failures, not crash loops. Consumer dedupe and inflight idempotency remain F-04/R24. The outbox has no index (F-18) and no organization_id column (F-17). Full rollback steps are in `docs/evidence/wp01-20261203/README.md`.

**Next.** WP-02 (F-04 consumer idempotency and F-09 producer transactions) is the next bounded package; no other work is authorized. Final release disposition remains NO-GO.

## Checkpoint on 2 December 2026

Campaign is in progress. The current WP-01 and WP-03A assessments are recorded in the later checkpoints above. Stage 2 was READY WITH CONDITIONS at this checkpoint.

Original branch fix/ah-01-ah-02-tenant-outbox is at ccc5bccb6bfb3e2a1349f37a1c818e9047e99592. Chosen delivery baseline main and recorded origin/main are 9c11f0d3cd4d8aca95f29964d90e413711512e31. Remote freshness has not been checked. Both committed trees are 3445cd051100b40a1033709d21555861ffef27ed. Original tracked diff SHA256 is bde81e268e4e956ca348a566512945af16c0fd9fa6e4817bb239800110ed71ea, reconfirmed on resume. Initial porcelain -uall SHA256 was a0cca8ab07c73552820ee63609294a5b145b8822cc4d33930b27ade2b791f705. Existing worktrees and branches remain preserved.

Isolated worktree is /home/cyberbeast/Projects/gym-saas-campaign-20261201 on integration/continuation-20261201. Created with `git worktree add -b integration/continuation-20261201 ../gym-saas-campaign-20261201 main`.

Read-only parallel reviews examined auth, outbox and data tasks before a service usage limit interrupted those agents. Their findings inform the plan and require execution evidence. The previous takeover report was recovered from the prior conversation session artifact, avoiding repetition of the full audit.

## Candidate inventory and decisions

- P0-05 aa6792f6 comprises b4515a12, 529937fc and aa6792f6 after afc6bf7b. Reviewed against all four decisions. Candidate and #61 paths are disjoint. Pending integration and validation.
- P2-06 5639f0f8 contains a narrow SQL correction and unit/PostgreSQL tests. Integrate only that commit, preserving later changes. ccc5bccb's subject incorrectly describes Diet evidence, its actual change concerns member deactivation.
- P2-07 e93341bc and 0f08aca7 functionality already reached delivery through #58/#59. Remaining settled decisions require additional implementation after authorization.
- P2-08 existing adjustment locking can inform accrual. Current account creation has a select/insert race and accrual cap reads lack serialization.
- P0-06 claim select/update/refetch are separate statements. Claim update omits lease eligibility and finalization uses ID only. Require reproduction and fencing review.
- Contracts declare dist/index.js and dist/index.d.ts while source index is absent. Consumers mostly redeclare types. Reproduce package resolution before minimal correction.
- Frontend stores organization in localStorage and invalidates shared query keys on selection. Inspect in-flight response and cache behavior before correction.

## Incomplete classifications

| Scope | State | Remaining prerequisite |
|---|---|---|
| P0-05 | IMPLEMENTED — UNVERIFIED in candidate | integration, focused/DB/HTTP validation |
| P0-06, frontend cache, P2-06, contracts | IMPLEMENTED WITH DEFECTS on baseline | reproduce, correct and verify |
| P2-07 settled scope | PARTIALLY IMPLEMENTED | authorization verification and missing decisions |
| P2-08 | IMPLEMENTED — UNVERIFIED | reproduce and resolve concurrency defects |
| P0-03 | IMPLEMENTED — UNVERIFIED | isolated database replay and tenant evidence |
| DEF-26 lifecycle | BLOCKED | corrected D3-01/D4-03 records reserve U-02/U-12, proposal asserts approval without reconciled source |
| Measurement D03/E8, DEF18, Diet D6 closure | DEFERRED | separate decisions/authorization |

DEF-26 dirty org-01..04 gates differ from delivered catalog behavior and are excluded pending reconciliation. P0-05 D2 provides no additional lifecycle authority. Other eligible tasks can proceed.

## Verification and next actions

Executed repository status, branch/worktree inventory, tree hash comparison, candidate diff review and original-diff preservation check. Runtime tests have not yet run in this campaign. No database instance has been started. Node 24, local dependencies, Docker PostgreSQL 16 and Redis 7 images, and Playwright browsers are available.

Next integrate P0-05, establish isolated dependencies and run focused checks. Continue independent Diet correction and database verification, then remaining eligible tasks. Final broad verification and owner review remain pending. Local integration only, owner review should use `git diff main...integration/continuation-20261201` from the integration worktree after checking current main ancestry. Do not merge until acceptance evidence and blocked items have been reviewed.

## Resume and contracts checkpoint

On 2 December the prior processes had ended and /tmp logs were absent. The original tracked-diff hash still matches; the `-uall` porcelain hash changed only because the independent audit report was added as an untracked file, with no tracked change. The isolated PostgreSQL/Redis containers were stopped and have been restarted after confirming bindings and bounds. PostgreSQL uses localhost 55432, 512 MiB memory, one CPU and a 512 MiB tmpfs, Redis uses localhost 56379 and 128 MiB memory. PostgreSQL initialization was re-established and pg_isready succeeded. All data is synthetic. Heavy checks are serialized after the earlier host I/O contention.

P0-05 candidate integrated as 26450495, 7087aef4 and 456dac04. Independent review confirmed candidate paths and #61 paths. Malformed organization IDs can reach the UUID lookup before route pipes. A correction is underway on campaign/p0-05-org-id-validation. Runtime acceptance remains pending.

P0-01/02 package entry-point correction adds packages/contracts/src/index.ts exporting existing event modules, with a consumer regression in src/shared/contracts.spec.ts. `npm run build --workspace=@gym-management/contracts` passed, followed by `./node_modules/.bin/jest --runInBand src/shared/contracts.spec.ts`, 1 suite / 1 test passed. Runtime import also passed in the prior turn. Jest emitted existing transform configuration warnings for compiled JS. Evidence is in ../gym-campaign-evidence-20261202/contracts-build.log and contracts-test.log. This narrow correction is IMPLEMENTED — UNVERIFIED against the full campaign acceptance pending application builds and typechecks. Broader DTO consumption architecture remains outside this small correction.

Diet correction is available as c3138a72 on campaign/data-20261202, pending integration and database evidence. Outbox and loyalty changes remain in their isolated campaign worktrees. No successful results are inferred from the interrupted earlier jobs.

## Checkpoint on 2 December 2026 — maturity program integrated; P0-05 runtime acceptance

> **Superseded (3 December 2026): WP-01 integrated the P0-06 lease rewrite at `e0d2ea88`. The dispositions below are the 2 December record; see the 3 December checkpoint for the current state.**

**Checkpoint identity at 2 December 2026 (MEASURED, historical).** Branch `integration/continuation-20261201`, HEAD `9963bf4a198423a34226c28a24c307314abe35ae`, tree `83f383a6a90d28ba7441e94fc0e712ccfe7ac871`, `git status --porcelain -uall` → 0 lines. `main` and `origin/main` both resolve locally to `9c11f0d3cd4d8aca95f29964d90e413711512e31`; remote freshness was not re-checked in this checkpoint. Original worktree `fix/ah-01-ah-02-tenant-outbox` remains at `ccc5bccb6bfb3e2a1349f37a1c818e9047e99592`; its tracked-diff SHA256 is still `bde81e268e4e956ca348a566512945af16c0fd9fa6e4817bb239800110ed71ea`, matching campaign start. Its `-uall` porcelain SHA256 was `a0cca8ab07c73552820ee63609294a5b145b8822cc4d33930b27ade2b791f705` at campaign start and is now `ac9586fdd7326c42f85083383944198cc0cd801618209d6192d01afb986f9cf0` solely because the independent audit report was added as an untracked file; no tracked change was introduced.

**Maturity program integrated.** `docs/EXECUTION-PLAN.md` now records the owner's Architecture Conformance and Implementation Maturity Program: the L0–L5 scale and evidence rules, the conformance-matrix schema and location, the eighteen review areas, the fitness-function scope, the verification requirements, the definition of done, the thirteen release-readiness gates, and the final-report deliverable. The program does not widen implementation authority and does not approve deployment, Phase 3 closure or Phase 4 entry.

**Base checks (MEASURED, this checkpoint).** `npm run typecheck` → EXIT=0. `npm run lint` → EXIT=0. Focused hermetic suites covering every changed path: 14 suites / 227 tests passed / 0 failed, 75.95 s, EXIT=0 (`identity.service`, `permissions.guard`, `tenant-context.service`, `branches.controller`, `organizations-branch.controller`, `organizations.controller`, `branch-settings.controller`, `diet.service`, `meal-templates.controller`, `membership-plans.controller`, the two AI permission migrations, `contracts`, `app.boot`).

**Real-PostgreSQL acceptance (MEASURED, this checkpoint).** Isolated PostgreSQL at `127.0.0.1:55432`, database `gym_test`, 56 migrations applied; only `DB_*` exported, never `JWT_SECRET`. `identity-authorization.integration.spec.ts` 22/22; `permissions.guard.integration.spec.ts` 13/13; `branches.service.integration.spec.ts` 3/3; `diet-tab.integration.spec.ts` 5/5 — 4 suites / 43 tests passed / 0 failed, each run EXIT=0. This supplies L3 evidence for the P0-05 authorization chain and the P2-06 diet read.

**Additional real-DB verification (MEASURED, this checkpoint).** `members.service.integration.spec.ts` against `gym_test`: 30/30 tests passed, EXIT=0, including tenant and branch scoping, the three btree indexes and EXPLAIN checks, cross-organization deactivation and reactivation refusals, and member update and deactivation rollback when outbox persistence fails.

**HTTP API gate (MEASURED, this checkpoint).** Full gate on the synthetic env with `DEV_DB_PUBLISHED_PORT=55432`, scratch Redis db15: **103 checks passed, 0 failed, 0 skipped** across seed 11, boot 3, auth 8, tenancy 6, inventory 18, finance 11, crm 13, pt 3, loyalty 8, membership 14, webhook 8; `RESULT: PASS (0 failed)`, EXIT=0. Includes `ten-02` exact `Access to this organization is not allowed`, `ten-05` malformed organization IDs → 400, and `ten-06` inactive organization → 403 `Missing permission branch:read` with restore → 200. The gate created `gym_gate_ec050cb3`; it was dropped, Redis db15 returned to DBSIZE 0, the gate log was removed, and no app process remained (all verified after the run).

**Full hermetic suite (MEASURED, caveat recorded).** `npx jest --passWithNoTests` under host load average ≈12 (it overlapped the read-only conformance workflow): 145 of 146 executed suites passed; 1 suite / 2 tests failed by 5 s test timeout in `src/shared/cache/service-unavailable-retry.filter.spec.ts` (a real-HTTP probe module). The same file re-run whole-file in 10 fresh processes: **10/10 passed (4/4 tests each)**. The failing spec's dependency closure is `@nestjs/*`, `@sentry/nestjs/setup`, `./cache-unavailable.exception` and `./service-unavailable-retry.filter`; it includes none of the changed files, so the changed lines are unreachable from the failing path. Classified load-induced (non-reproducibility MEASURED; cause INFERRED). Totals for the run: 1704 passed, 2 failed, 189 skipped (17 gated suites); the run exited 1. A fully green full-suite run under serialized conditions remains required at the final verification gate.

**Web checks (MEASURED, 2 December checkpoint; superseded by WP-03A on 3 December).** `npm run typecheck` EXIT=0; `npm run lint` EXIT=0 with 21 pre-existing warnings and 0 errors; `npm run test` 6 suites / 37 tests passed / 0 failed; `npm run build` EXIT=0. No Playwright E2E was run. WP-03A later records 7 suites / 50 tests and the same 21-warning lint baseline.

**Real-Redis DEF-15 (MEASURED, this checkpoint).** `src/shared/auth/def-15-cache-hang.integration.spec.ts` against isolated Redis db15: 9/9 tests passed, EXIT=0, including the guard's 503 in 513 ms and the unbounded-control probe that must not settle. Redis db15 DBSIZE was 0 before and after; `JWT_SECRET` was not exported. Jest printed a haste-map collision warning caused by `apps/web/.next/standalone/apps/web/package.json` created by the web build; it did not affect the run.

**Production builds (MEASURED, this checkpoint).** `npm run build --workspace=@gym-management/contracts` EXIT=0. Root `npm run build` EXIT=0; `dist/build-info.json` records revision `f9f6e3d3c024`, sha256 `048b69db1491e25d0b448491fdb6a2f3111ecba2ceb8dc1aeb37c6795d435a86` over 406 source files, and `dist/main.js` exists.

**Updated classifications.** P0-05 is now IMPLEMENTED — FOCUSED ACCEPTANCE VERIFIED (L2 components; L3 real-DB authorization and HTTP tenancy). It is not yet marked VERIFIED COMPLETE because full regression and the final broad gate are pending. P0-01/02 contracts is IMPLEMENTED — entry point compiles in the application typecheck and its consumer regression passes (L2). P2-06 is IMPLEMENTED — unit and real-PostgreSQL evidence pass at the integration revision `9420f23d` (this supersedes the earlier "pending integration" note for `c3138a72`: the integration branch carries the commit with its real-DB spec). P0-06, frontend cache, P2-08, P0-03, P2-07 settled scope and DEF-26 keep their prior states until their own evidence exists.

**Next actions.** The architecture conformance matrix and fitness-function inventory are recorded in `EXECUTION-PLAN.md`. WP-01 integrated the P0-06 lease rewrite at `e0d2ea88` (hermetic 24/24 and real-DB lease 4/4 reproduced; API gate 103/103); WP-03A cache isolation is integrated at `6d559d31` and WP-03B token storage remains owner-gated. The earlier proposed sequence listed WP-02 (F-04/F-09), P2-08 concurrency and P0-03 migration replay. The current recommended sequence is recorded in the closure checkpoint above.

**Superseded by WP-01.** The P0-06 worktree `/home/cyberbeast/Projects/gym-saas-campaign-p006-20261201` (branch `campaign/p006-20261201`, base `456dac04`) held an uncommitted lease rewrite: a transactional `SELECT ... FOR UPDATE SKIP LOCKED` claim, a per-claim `workerId:uuid` token, lease-scoped `markAsProcessed`/`markAsFailed` with atomic dead-lettering, and a poller lease re-check. Its hermetic outbox and mock-based loyalty suites were run on 2 December: 3 suites / 24 tests passed / 0 failed, EXIT=0. Its new real-PostgreSQL lease spec (`src/shared/outbox/outbox-lease.integration.spec.ts`) was run on 2 December against a dedicated scratch database `gym_test_outbox_p006` (56 migrations; `shared.outbox` and `shared.inbox` present): **1 suite / 4 tests passed / 0 failed, EXIT=0**. The four cases cover concurrent claimants splitting pending rows, rejection of expired, foreign and older same-worker leases before any mutation, one increment per lease with atomic dead-lettering on the last failure, and transactional envelope rollback with a single inbox acknowledgement. The scratch database was dropped, the temporary env file was removed and Redis db15 was 0 (all verified). The worktree also passes `npm run typecheck` EXIT=0 and `npm run lint` EXIT=0. The change was integrated as `e0d2ea88` on 3 December; see the 3 December checkpoint. Two untracked baseline scratch files (`.p006-baseline.cjs`, `src/shared/outbox/.baseline.service.ts`) were excluded and remain uncommitted.

**Corrections landed in this campaign (traceability).** P0-05 organization-scoped authorization foundation at `26450495`, with `7087aef4`, `456dac04` and the malformed-organization-ID correction `9963bf4a`; the contracts workspace entry point at `ae39f3b1`; and the P2-06 diet daily-totals SQL correction at `9420f23d`. Each is integrated on `integration/continuation-20261201` and is covered by the verification recorded above.

### Release-readiness gate status at this checkpoint

Statuses are evidence-based and conservative. A missing execution is BLOCKED or PARTIAL, never PASS; an owner-approved deferral is not a failure.

| Gate | Status | Evidence | Limitation |
|---|---|---|---|
| Baseline reconciliation | PARTIAL | Original worktree HEAD `ccc5bccb`; tracked-diff hash matches, while the `-uall` porcelain hash changed only by the added audit report [M]; `main` and `origin/main` both resolve to `9c11f0d3` (remote ref checked 3 December) [M]; the WP-01 verified source commit `e0d2ea88` is 16 commits ahead [M] | The campaign branch is local-only and not merged; the recovery report still awaits owner review |
| Architecture conformance | PARTIAL | 55-requirement matrix and a 12-area fitness-function inventory recorded in `EXECUTION-PLAN.md` [M] | Multiple deviations remain: JWT TTL, password policy, token storage, unwired inbox, audit logging, P0-07 cache-aside degradation, API-plan conventions, duplicate migration timestamp, outbox index; most fitness areas have only partial checks or none |
| Tenant security | PARTIAL | SEC-03A verifies durable account status, representative authorization paths and denied side effects. WP-09 measures ownership [M]. | F-38 grants, OD-02, OD-03 and wider resource coverage remain open. |
| Financial correctness | PARTIAL | Gate fin-01..11 pass [M]; discount-before-tax unit specs; webhook lease real-DB proof reported [R] | Payment retry can duplicate an external charge across instances; no reconciliation job; PT clawback and payout money paths are mock-only |
| Database integrity | BLOCKED | SEC-03A verified replay and source/compiled schema parity with 59 migrations. All 63 required catalog keys present in scratch [M]. | Production grants, entity/schema divergence, member and tenant FKs, uniqueness and outbox/inbox gaps remain open. |
| Event reliability | PARTIAL | Members real-DB rollback tests 30/30 [M]; gate asserts outbox rows [M]; WP-01 integrated at `e0d2ea88`; focused hermetic 24/24, real-DB lease 4/4, API gate 103/103 reproduced [M] | Claim/finalize, live loyalty idempotency and all five F-09 producer transactions verified. Shared inbox and campaign-wide contract and consumer guarantees remain open |
| API and frontend integration | PARTIAL | SEC-03A HTTP 121/121, 12 intercepted WP-03A browser journeys and 82 web Jest tests [M]. | Full-stack browser verification and frontend authentication architecture remain open. |
| Regression testing | PARTIAL | Historical backend run 145/146 executed suites green, with the two timeouts re-run 10/10 in isolation [R]. WP-03A web suite passed 82 tests and intercepted Chromium passed 11 journeys [M] | A fully green serialized backend run and full-stack browser verification remain pending |
| Auditability | PARTIAL | Domain audit trails for branch settings, AI, attendance and finance [M] | No central append-only audit or authentication and authorization security-event log; branch-settings history can record a false change |
| Observability | PARTIAL | pino structured logs, Sentry and a health endpoint [M] | No metrics, tracing, alerting or dependency-checking readiness probe; health can pass while PostgreSQL and Redis are down |
| Backup and disaster recovery | BLOCKED | Design documents only; no backup, restore, PITR or drill has been executed [M] | Level 2 operational validation requires explicit owner authorization |
| Performance and load testing | BLOCKED | No load, capacity or latency test executed; scale targets unverified [M] | Requires authorization and dedicated infrastructure; page caps and outbox scan are known risks |
| Deployment and rollback readiness | BLOCKED | P0-03A and P0-03B2 verified forward-only behavior, scoped atomicity and the 115-check HTTP gate in scratch [M]. | Single-runner enforcement, historical permission down, approved onboarding, zero-downtime rollout, backup/restore and release evidence remain open. |

**Preliminary program assessment.** Pilot and production remain NO-GO. Remaining blockers include F-46 dependency remediation and release-artifact assurance, tenant authorization outside accepted WP-09 scope, consumer idempotency and producer transactionality, token-storage/XSS risk, audit logging, backup/recovery, full-stack browser integration and performance evidence.

### Owner decisions surfaced by this checkpoint

1. Access-token TTL: shipped default 3600 s versus the 15-minute security-plan design; password minimum 8 versus the documented 12.
2. Branch-level authorization model: branch access is currently ownership-only, not a per-user branch scope.
3. Frontend token storage: localStorage versus memory or HttpOnly cookies, plus the tenant-cache fix approach.
4. DEF-23: the authenticated `mfa-verify` route remains an unthrottled TOTP oracle.
5. DEF-26: inactive-organization lifecycle and the dirty main-worktree implementation remain blocked.
6. Audit logging: whether to build a central append-only tenant-change and security-event log.
7. Observability scope: metrics, tracing, alerting and readiness checks.
8. `api-plan.md`: target design or shipped contract, and whether to adopt its error, pagination and idempotency conventions.
9. Backup and disaster recovery: authorize Level 2 execution and restore-drill prerequisites.
10. Performance and load testing: authorize targets, environment and execution.
11. Inbox: wire idempotent consumption now or record an owner-approved deferral.
12. Duplicate migration timestamp 1792402551252: approve a safe renumbering when the migration history permits.
13. P0-07 Redis degradation: implement cache-aside PostgreSQL reads with backoff and cache warming, or record an owner-approved deferral.

Final verification still requires a serialized full backend/web run, production builds, the applicable gates and Playwright journeys. Owner review and merging remain outside this checkpoint.
