# WP-05 / F-19 branch-settings tenant foreign-key integrity local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 25 December 2026 the owner accepted the independent non-authoring review's overall bounded-acceptance PASS for the exact candidate and authorized a local fast-forward only into `integration/continuation-20261201`.

## Owner acceptance, reviewer provenance and evidence dispositions

**Accepted independent review verdicts:** Evidence and scope **PASS**; Constraint correctness and tenant isolation **PASS**; Lifecycle and index compatibility **PASS**; Migration/reversal safety **PASS**; Verification adequacy **PASS**; F-23 and preservation **PASS**; Overall bounded acceptance **PASS**. No technical blocker was found. The review was read-only and did not rerun tests, typecheck, lint, migrations, databases or the API gate.

**Reviewer provenance.** The parent session authored the candidate and therefore could not act as its own independent reviewer. The acceptance review was performed by a fresh, non-authoring reviewer context under strict read-only constraints; the authoring session independently corroborated the top identity, seal, migration source, totals, lifecycle logs and preservation manifests read-only. No standalone reviewer-authored file record exists in the candidate worktree, the sealed evidence directory or the campaign repository; no reviewer-authored file is claimed or manufactured. The original 63-entry sealed evidence package remains preserved unchanged under `/home/cyberbeast/Projects/gym-saas-wp05-f19-35aeca38/coverage/wp05-f19-branch-settings-fks/`.

**Owner dispositions recorded on 25 December 2026 (non-blocking):**

- README rows 58–59 contain incorrect log filenames. The authoritative sealed files are `raw/wp05_f19_fk_35aeca_bad_settings-baseline-apply.log` and `raw/wp05_f19_fk_35aeca_bad_history-baseline-apply.log`.
- The gated environment is corroborated by the all-30 skipped tests passing in the gated JSON, the scratch-target record and cleanup evidence rather than directly captured in the test-log header.
- Empty `raw/process-check-after-api-gate.log` output is supported by the live-sentinel process-check verification and `process_check_exit=1` no-match record.
- Invalid-data capture differences are limited to the query-exit label lines (`BEFORE_QUERY_EXIT=0` / `AFTER_QUERY_EXIT=0`); persisted state and rows match, as recorded by the sealed diff artifacts.
- Reviewer provenance is preserved with the absence of a standalone reviewer record and the distinction between the non-authoring review and author-session read-only corroboration above.

The original sealed evidence was not edited, re-sealed or rewritten.

## Candidate identity and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Candidate branch | `fix/wp05-f19-branch-settings-fks-35aeca38` |
| Campaign baseline and sole candidate parent | `35aeca3871e96417405f374e2f1a1aa7d3cd5cfe` |
| Campaign baseline tree | `14ae336ccf75fc7f4eaf9de4bd3b522c23b3d55b` |
| Integrated implementation | `370a916c2bfc8e56c16f1b1297a5d49f6a956684` |
| Integrated tree | `fd8846b9fa9688d660657ee464ea9c63bc0c152e` |
| Candidate evidence seal | 63 entries, SHA-256 `d296684ea930a5d0d11ab49de2de7542644f0f53a21fb8891e3e600d0c422607` |
| Candidate diff SHA-256 | `17cdd7f178ad3b61fbd23d7ac9df8977e61c8d29ff348ec350b112c4611d334f` |
| Migration | `1798000000009-AddBranchSettingsTenantForeignKeys.ts` |
| Migration source SHA-256 | `971f96eb6ce856fb53ae2ba27cad52bd759def8994f87db231502ac28d10cda8` |

Preflight measured candidate and campaign worktrees clean (`git status --porcelain=v1 -uall` zero lines), candidate HEAD/tree matching the authorized values, and campaign HEAD at `35aeca38…` with tree `14ae336c…`. The candidate's sole parent is the campaign baseline. The sealed manifest verified 63/63 OK with `sha256sum --strict --check` (exit 0), 64 files including the manifest, and no entry-set difference. The seven-file source diff (`git diff --name-status 35aeca38… 370a916c…`) was:

```text
A	src/migrations/1798000000009-AddBranchSettingsTenantForeignKeys.ts
A	src/migrations/__specs__/1798000000009-AddBranchSettingsTenantForeignKeys.spec.ts
M	src/tenancy/entities/branch-settings-history.entity.ts
M	src/tenancy/entities/branch-settings.entity.ts
A	src/tenancy/entities/branch.entity.spec.ts
M	src/tenancy/entities/branch.entity.ts
A	src/tenancy/services/branch-settings-tenant-fk.integration.spec.ts
```

Both worktrees remained clean and the candidate worktree remained unchanged at `370a916c…` / `fd8846b9…`.

## Independent technical acceptance

The migration adds supporting unique constraint `UQ_tenancy_branches_id_organization_id` on `TENANCY_BRANCHES ("id", "organization_id")` and validated composite foreign keys `FK_tenancy_branch_settings_branch_org` and `FK_tenancy_branch_settings_history_branch_org` from `(branch_id, organization_id)` to `TENANCY_BRANCHES (id, organization_id)`, with `ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`. Both child column pairs are `uuid NOT NULL`, so there is no NULL bypass; no equivalent constraint existed at baseline. The migration contains no `NOT VALID` clause and no DML; `down()` removes only the three added constraints and preserves pre-existing keys and indexes. The only checked writer is the organization-scoped `BranchSettingsService.update`; branch/organization removal is soft-deactivation with no hard-delete or organization-move path; pre-existing child indexes on `(branch_id, organization_id)` were retained.

Reused sealed verification records report: root typecheck and lint exit 0; affected-module hermetic 34 passed / 4 skipped suites (231 passed / 30 skipped / 0 failed tests); affected-module gated 38/38 suites and 261/261 tests; the 30 hermetic skips correspond to the four gated specs (branch-settings 14, tenant-FK 6, tenant-settings 7, branches 3), all passing gated; fresh replay 72 migrations and repeat applied 0; 71→72 upgrade applied exactly `AddBranchSettingsTenantForeignKeys1798000000009`; catalog verified validated constraints, NO ACTION, `confmatchtype=s`, non-deferrable and `uuid NOT NULL` child columns; initial revert-guard rejection exited 2 with ledger 72 and constraints intact, and the corrected revert exited 0 with ledger 71 and pre-existing PKs/indexes retained, followed by reapply of the single migration and repeat `[]`; invalid-data upgrades for both child tables exited 6 with atomic rollback to ledger 71 and byte-identical state/rows; API gate 149 pass / 0 fail / 0 skip (`API_GATE_EXIT=0`); 71 baseline migration hashes preserved 71/71 and 72 total migration files verified; 12 contract digests 12/12 OK and 0 dependency/contract diffs; five non-target protected worktrees matched preflight fingerprints; scratch cleanup, Redis db15 0 and sentinel process-check evidence present.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating 35aeca38..370a916c
Fast-forward
 ...000000009-AddBranchSettingsTenantForeignKeys.ts |  58 +++
 ...0009-AddBranchSettingsTenantForeignKeys.spec.ts |  60 +++
 .../entities/branch-settings-history.entity.ts     |   3 +
 src/tenancy/entities/branch-settings.entity.ts     |   3 +
 src/tenancy/entities/branch.entity.spec.ts         |  51 +++
 src/tenancy/entities/branch.entity.ts              |   6 +
 .../branch-settings-tenant-fk.integration.spec.ts  | 524 +++++++++++++++++++++
 7 files changed, 705 insertions(+)
```

After the fast-forward, campaign `HEAD` was `370a916c2bfc8e56c16f1b1297a5d49f6a956684`, tree `fd8846b9fa9688d660657ee464ea9c63bc0c152e`, and `git status --porcelain=v1 -uall` was empty before this documentation commit. The candidate worktree remained unchanged.

## Preservation, bounded closure and release restrictions

The local migration baseline after integration is **72** migration files: the 71-file pre-F-19 baseline preserved 71/71 (manifest SHA-256 `4328e73889360051d7ea1862fb8b07a641e6b900e7de306430d7e5d28ff9eb55`), plus additive `AddBranchSettingsTenantForeignKeys1798000000009` (SHA-256 `971f96eb6ce856fb53ae2ba27cad52bd759def8994f87db231502ac28d10cda8`); the working 72-file manifest verifies 72/72 (SHA-256 `f1da1e1501e001b012e5558924b4f92d539ac79059c1985e18abd665bb4b2444`). The 12 contract digests verify 12/12 OK (manifest SHA-256 `f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`). No contract, dependency, existing migration or API contract changed; this closure commit is documentation only.

Protected non-target worktrees retained their sealed preflight fingerprints: main checkout `ef54d800…` with pre-existing 49 untracked paths and status `9995650a…` / diff `f9b1fee3…`; `gym-saas-campaign-frontend-cache` `9420f23d…` status `d177f7f0…`; `gym-saas-campaign-p006-20261201` `456dac04…` status `61ceae41…`; `gym-saas-def-26-implementation` `afc6bf7b…` status `ac4dcecb…`; `gym-saas-def-26-organization-deactivation` `900cfacb…` empty status. The campaign worktree advanced only by the authorized fast-forward and this docs-only closure commit.

This is a bounded F-19 closure for branch-settings and branch-settings-history tenant foreign-key integrity only. Broader tenant-FK policy and gaps beyond these two child tables remain open; R04 and R09 remain PARTIAL at campaign scope and database integrity remains BLOCKED at release scope. Identity-email uniqueness (F-12b), production orphan inventory/remediation, DDL lock timing, staged validation, deployment sequencing and rollback remain separately owner-gated. Release restrictions remain in force: pilot **NO-GO**, production **NO-GO**, dependency-security release **FAIL**, F-46 **OPEN**, R35 **PARTIAL**, F-25 publication **HOLD**, recovery **PENDING**, PR #65 restrictions, D8 / PROV-10 / PROV-11 obligations and off-device custody/restoration requirements. No remote push, merge to main, deployment or production access occurred.

## WP-05 reconciliation and next package

WP-05 bounded local integrations now include the F-39 migration runner, F-12 member identifier, F-12 member profile, F-12 tenant settings, F-23/R32 branch-settings history integrity and this F-19 branch-settings tenant foreign-key package. The local migration baseline is 72 files and 12 contract digests are preserved.

The next eligible software-development package in the current execution register is **WP-05 / F-12b — identity-email uniqueness** for `IDENTITY_USERS.email` (finding F-12 identity-email facet; requirement R04 database conventions, whose matrix gap records "Identity email uniqueness remains"). It depends on the integrated F-39 migration-runner guard, the 72-file migration baseline after F-19, and the existing identity/auth email registration and lookup paths. Unresolved owner decisions before implementation: uniqueness semantics (exact-case string versus normalized/case-insensitive comparison and whether stored emails are normalized); uniqueness scope (system-wide versus another scope, treatment of inactive/deactivated accounts, and pre-existing duplicate handling without automatic merge, deletion or reassignment); application/API conflict semantics for duplicate registration (status/body and any login-contract effect); and rollout/validation approach (validated versus staged/`NOT VALID`, index-build/lock timing, production duplicate inventory and rollback). Broader F-19 tenant-FK policy, F-17/F-20 and other WP-05 findings remain open; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory is not initiated by this record.

**Authorization request:** authorize a bounded clean-worktree local implementation of WP-05 / F-12b identity-email uniqueness from this campaign HEAD, with owner rulings on the unresolved policy decisions above, preserving the 72-file migration baseline (71 preserved prior files), 12 contract digests, F-39/F-19 behavior, dependencies and protected worktrees; scratch-only verification; no production access, data remediation, push, main merge, deployment or rollback execution.
