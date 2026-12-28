# WP-05 / F-23/R32 branch-settings history integrity local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 25 December 2026 the owner accepted the independent non-authoring review's technical PASS for the exact candidate and resolved its sole evidence HOLD by recorded erratum, authorizing a local fast-forward only into `integration/continuation-20261201`.

## Owner erratum and resolution of the reviewer HOLD

**Original independent reviewer verdict (preserved unchanged):**

| Area | Verdict |
| --- | --- |
| Evidence | **HOLD** — seal 35/35 and manifest SHA-256 matched, but sealed README/prompt parent hash was one character wrong |
| Scope | PASS |
| Semantics | PASS |
| Atomicity | PASS |
| Concurrency | PASS |
| Isolation | PASS |
| Verification | PASS |
| Mutation adequacy | PASS |
| Preservation | PASS |
| Overall bounded acceptance | **HOLD** pending resolution of the sole evidence discrepancy |

The reviewer's sole blocker was: the prompt and sealed README (lines 13, 15, 105) recorded parent `96a433cb69c4914b7502f4f166f2e3d984066fde`, which is not a git object; the actual parent is `96a433cb69c4914b7502f4c166f2e3d984066fde`, matching campaign HEAD and the sealed machine-generated `git-identity.txt`, preflight, postflight and cleanup records.

**Owner erratum (25 December 2026):** the discrepancy is a documentation transcription error, not a candidate ancestry or implementation defect. The authoritative actual parent is `96a433cb69c4914b7502f4c166f2e3d984066fde`. The owner accepted the bounded package on the independent review evidence, preserved the original reviewer HOLD verdict and recorded its resolution separately, and directed that historical evidence not be rewritten.

**Resolution:** the evidence HOLD is resolved by this owner erratum; the technical PASS is accepted and the candidate is accepted for bounded local integration. The original sealed evidence remains unchanged, including the README transcription error.

## Reviewer provenance limitation

No reviewer-authored file record exists in the candidate worktree, the sealed evidence directory or the campaign repository. The independent technical PASS and the original reviewer HOLD were supplied in the owner decision/session record dated 25 December 2026 and are recorded here; no reviewer-authored file is claimed or manufactured. The candidate's original 35-entry sealed evidence package remains preserved unchanged under `/home/cyberbeast/Projects/gym-saas-wp05-f23-branch-settings-history-96a433cb/coverage/wp05-f23-branch-settings-history/`.

## Candidate identity and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Candidate branch | `fix/wp05-f23-branch-settings-history-96a433cb` |
| Campaign baseline and sole candidate parent | `96a433cb69c4914b7502f4c166f2e3d984066fde` |
| Campaign baseline tree | `01a03b189e3c7b2187c61b0716e76b7ff3177a83` |
| Integrated implementation | `d5fb36c955ff54d081e8ecae7f0e20d1213f0301` |
| Integrated tree | `187e78d9a9b2eee678f3e089d6214ce3d410204d` |
| Candidate evidence seal | 35 entries, SHA-256 `a6a0a1cef45b134ff1760946e80b66c3ccc2dd8a96520f727b3b3649bd58db8e` |
| Candidate diff SHA-256 | `d3eddacc5eed1b5494111a26a86f1a9ab8d1762df232742755d001f688d23452` |

Preflight measured candidate and campaign worktrees clean (`git status --porcelain -uall` zero lines), candidate HEAD/tree matching the authorized values, and the campaign at `96a433cb…` with tree `01a03b18…`. The candidate's sole parent is the campaign baseline. The four changed paths are:

```text
src/tenancy/controllers/branch-settings.controller.spec.ts
src/tenancy/dto/update-branch-settings.dto.ts
src/tenancy/services/branch-settings.service.integration.spec.ts
src/tenancy/services/branch-settings.service.ts
```

The sealed evidence manifest verified 35/35 OK before and after the fast-forward and closure edits; its SHA-256 remained `a6a0a1ce…`. The original evidence directory was not modified, re-sealed or rewritten.

## Independent technical acceptance

The accepted independent review found: no alternate `BranchSettings` writers outside the service; omitted fields preserved; explicit null clears; only present-and-changed fields enter the history delta; one row for multi-field changes and none for no-ops; settings and history share one `DataSource.transaction` with transaction-scoped repositories; the authorized active branch row is locked `FOR UPDATE` to serialize concurrent PATCHes including first-time creation; tenant predicates and response contract are unchanged. Sealed verification records (reused, not re-run) report typecheck/lint exit 0; tenancy hermetic 9 passed/3 skipped suites (94 passed/24 skipped); tenancy gated sequential rerun 12/12 suites and 118/118 tests; branch-settings real-PostgreSQL spec 14/14; expanded API gate 149/149 with the expected 149-check inventory; three valid mutation proofs killed by assertions after typecheck exit 0; the preliminary invalid atomicity mutant excluded; and the first parallel gated timeout (18 failed, 100 passed at the default 5 s `beforeAll` hook while loading 71 migrations) reconciled by the successful sequential rerun.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating 96a433cb..d5fb36c9
Fast-forward
 .../controllers/branch-settings.controller.spec.ts | 136 +++++++-
 src/tenancy/dto/update-branch-settings.dto.ts      |   2 +-
 .../branch-settings.service.integration.spec.ts    | 353 ++++++++++++++++++++-
 src/tenancy/services/branch-settings.service.ts    | 103 +++---
 4 files changed, 547 insertions(+), 47 deletions(-)
```

After the fast-forward, campaign `HEAD` was `d5fb36c955ff54d081e8ecae7f0e20d1213f0301`, tree `187e78d9a9b2eee678f3e089d6214ce3d410204d`, and `git status --porcelain -uall` was empty before this documentation commit. The candidate worktree remained clean and unchanged at the same commit and tree.

## Preservation, bounded closure and release restrictions

No schema, migration, dependency, contract or controller change was made by the candidate; this closure commit is documentation only. The 71 migration files verify against the preserved manifest (71/71 OK) and the 12 contract digests verify 12/12 OK. Protected non-target worktrees retained their sealed fingerprints across the pass: main checkout `ef54d800…` with pre-existing 49 untracked paths and status `9995650a…` / diff `f9b1fee3…`; `gym-saas-campaign-frontend-cache` `9420f23d…` status `d177f7f0…`; `gym-saas-campaign-p006-20261201` `456dac04…` status `61ceae41…`; `gym-saas-def-26-implementation` `afc6bf7b…` status `ac4dcecb…`; `gym-saas-def-26-organization-deactivation` `900cfacb…` empty status. The campaign worktree advanced only by the authorized fast-forward and this docs-only closure commit.

This is a bounded F-23/R32 closure of the branch-settings history delta and transactional-integrity defect only. The general tenant-change audit trail and owner decision on a general audit log remain open; R32 remains PARTIAL overall. F-19 branch-settings parent FKs, identity-email uniqueness (F-12b), production data remediation and deployment remain separate owner-gated items. Release restrictions remain in force: pilot **NO-GO**, production **NO-GO**, dependency-security release **FAIL**, F-46 **OPEN**, R35 **PARTIAL**, F-25 publication **HOLD**, recovery **PENDING**, PR #65 restrictions, D8 / PROV-10 / PROV-11 obligations and off-device custody/restoration requirements. No remote push, merge to main, deployment or production access occurred.

## Next package and authorization request

The next executable software-engineering package supported by the current execution register is **WP-05 / F-19 — branch-settings tenant foreign-key constraints** for `TENANCY_BRANCH_SETTINGS` and `TENANCY_BRANCH_SETTINGS_HISTORY`. It depends on the integrated F-39 migration-runner guard, the 71-file migration baseline and the serialized branch-row write path delivered by F-23. Required owner decisions before implementation: tenant-FK shape (composite `(branch_id, organization_id)` with supporting uniqueness on the branch target versus separate single-column branch and organization FKs), `ON DELETE`/`ON UPDATE` actions and deferrability, validated versus `NOT VALID` rollout and rollback policy, and the evidence/remediation handling for any pre-existing production orphan rows. Identity-email uniqueness remains a separate future package requiring authoritative policy decisions; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory requires its own authorization and is not initiated by this record.
