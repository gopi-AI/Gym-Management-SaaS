# WP-05 / F-17A-V1 claim eligibility verification-debt closure local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 28 December 2026 the owner authorized bounded local fast-forward integration and documentation-only closure of accepted candidate `b03e48ed6b29c5858d195f50d6148bcdbc732c1f` following the independent non-authoring reviewer PASS (5/5 criteria, seal 69/69 verified before, during and after review), bounded local synthetic scope only. This record is the owner acceptance record for that bounded local scope. F-17A-V1, the mandatory verification debt registered in the WP-05 / F-17A closure (`df7e462d91f9cb5048e63253394c8c3ac1e43b80`), is resolved at bounded local scope.

## Independent acceptance, reviewer provenance and limitations

**Accepted independent-review verdicts (preserved):** candidate identity, sole parent, test-only scope and seal integrity **PASS**; claim eligibility coverage across UTC, America/New_York and Asia/Tokyo **PASS**; line-69 mutation discrimination and restoration **PASS**; regression results and API-gate non-rerun justification **PASS**; evidence transparency, cleanup and protected-state preservation **PASS**. Overall bounded local acceptance **PASS**, 5/5 criteria, no blockers.

**Reviewer provenance.** Reviewer session `d109505a-7f66-4547-8e7e-1150fda3b90d` was a fresh non-authoring read-only context. Its first command ran at `2026-12-27T20:21:20Z`, after the candidate commit (`2026-12-27 01:21:39 +0530`, `2026-12-26T19:51:39Z`) and seal (`2026-12-27 01:22:21 +0530`, `2026-12-26T19:52:21Z`); its transcript contained no authoring, editing, sealing, committing or candidate-write action, no candidate memory entry existed, and its worktree `/home/cyberbeast/Projects/Gym-Management-SaaS/.claude/worktrees/wp05-f17a-v1-acceptance-85ce23` was separate from the candidate worktree. The OS/git account is shared across sibling worktrees and the candidate commit carries a prior authoring session's `Co-Authored-By: Claude Code` trailer, so independence rests on this session's separate transcript and worktree separation, not a distinct reviewer account. The reviewer did not execute jest, typecheck, lint, migrations, PostgreSQL, Redis or the API gate; every runtime verification result below is a reused sealed author-captured log carrying its own exit status and totals. The reviewer made no repository, candidate or sealed-evidence write and created no review-record file. No standalone reviewer-authored record exists in the candidate worktree, sealed evidence directory or campaign repository; the owner directive is the acceptance source.

**Evidence limitations recorded (non-blocking):**

- The exact jest invocation and `OUTBOX_TEST_DATABASE` environment export are not captured in the sealed logs (preflight log records `DB_DATABASE=gym_test_outbox_wp05_f17a_v1_lease`); the spec's `beforeAll` guard requires a `gym_test_outbox_*` database on `127.0.0.1`, and the focused run passed 17/17, so the variable was set for the executed run.
- Live PostgreSQL/Redis/process cleanup is author-captured only; the reviewer and integration made no database or Redis connection, so live cleanup state is independently **UNVERIFIED**.
- The full backend hermetic suite was not rerun; affected outbox/inbox hermetic and gated suites cover the changed surface and CI runs the full suite on PR.
- API gate 151 pass / 0 fail / 0 skip is reused accepted F-17A evidence; it was not rerun because the permanent change is test-only and production code is byte-identical to accepted F-17A candidate `2bb01646c6562ac47a0f7a5ea2c896a7fe168d6e`.

## Candidate identity and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Campaign pre-fast-forward HEAD / tree | `df7e462d91f9cb5048e63253394c8c3ac1e43b80` / `e26a5bb1b88886546ca626a54d49f5060a5fd9a2` |
| Accepted candidate branch / worktree | `fix/wp05-f17a-v1-claim-eligibility-df7e462d` / `/home/cyberbeast/Projects/gym-saas-wp05-f17a-v1-df7e462d` |
| Accepted candidate / sole parent | `b03e48ed6b29c5858d195f50d6148bcdbc732c1f` / `df7e462d91f9cb5048e63253394c8c3ac1e43b80` |
| Accepted candidate tree / integrated tree | `6338fe6c62e246fc1cfec73020befa67373ce703` |
| Evidence package / seal | `coverage/wp05-f17a-v1-claim-eligibility/` (in candidate worktree); 69 entries, SHA-256 `3dc67b6ae99542fbf63f15149e17e0b8c4b5ef59cf1ce69c0c7e83ecbf34ede5` |
| Candidate diff SHA-256 | commit-header `045dc3b86ecb11982b18dac9f2509e03523215f06b2dfb077ab823937c9b22f7`; diff-only `ece3451ddf54fc0813ac2438ade8c2c5d50efe12f33d3a033f29ab3617d1fb42` |
| Changed path | `src/shared/outbox/outbox-lease-timezone.integration.spec.ts` (+58/−6; test-only) |

Preflight measured campaign and candidate worktrees clean (`git status --porcelain=v1 -uall` zero lines), exact HEAD/tree/parent matches, candidate sole parent equal to campaign HEAD (`df7e462d91f9cb5048e63253394c8c3ac1e43b80` → `b03e48ed6b29c5858d195f50d6148bcdbc732c1f`, one commit, linear ancestry), seal `sha256sum -c` 69/69 OK (exit 0; 70 files including manifest), single-path scope, and zero dependency/web/contract/migration diff lines. The 75-migration manifest verified 75/75 in campaign and candidate worktrees, the published 61-entry manifest verified 61/61 (diff zero) and the 12-entry contract manifest verified 12/12; the accepted F-17A seal `39f0ff10ad9495389e99268c0491af40770b75026aa6b2f890e37d6d6f97ece1` verified 54/54; all 12 sealed protected-worktree fingerprints matched live before integration (`mismatches=0`), and all 81 existing worktrees were fingerprinted before the fast-forward.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating df7e462d..b03e48ed
Fast-forward
 .../outbox-lease-timezone.integration.spec.ts      | 64 ++++++++++++++++++++--
 1 file changed, 58 insertions(+), 6 deletions(-)
```

`FAST_FORWARD_EXIT=0`. After the fast-forward, campaign `HEAD` was `b03e48ed6b29c5858d195f50d6148bcdbc732c1f`, tree `6338fe6c62e246fc1cfec73020befa67373ce703` (equal to the accepted candidate tree), and the only untracked path before this documentation-only closure commit was the evidence receipt `docs/evidence/wp05-f17a-v1-claim-eligibility-20261228/integrity.txt`. The candidate worktree remained clean and unchanged at the same commit/tree and its 69-entry seal remained 69/69 OK. This closure commit adds only the two register sections and the two evidence files named in the integrity receipt.

## Reused sealed verification and limitations

Author-captured sealed verification (not re-executed during review or integration) reports: the added nine real-PostgreSQL cases (three sessions × three cases: active UTC lease unclaimable, expired UTC lease reclaimed with attempts preserved, expired lease at attempt ceiling unclaimable) passed within the focused timezone spec 17/17 (`FOCUSED_TIMEZONE_SPEC_EXIT=0`); affected gated suites 6/6 and tests 55/55 passed (`AFFECTED_GATED_EXIT=0`); affected hermetic suites 3 passed / 3 skipped (6 total), tests 29 passed / 26 skipped (55 total), exit 0, reconciling 4 WP-01 lease + 5 organization/claim-index + 17 timezone cases; root typecheck `TYPECHECK_EXIT=0`; root lint `LINT_EXIT=0`; the line-69 UTC-reversion mutant (`mutant.diff`, before/restored SHA-256 `c8815944f06848ad8e7cfe11150f2a791dd9595d83103ceca699501991077d0a`, mutant `33b955043c5a1827fa82e1ebaf9ef999370876829f1780facf5d0fb1a3b79f8c`) typechecked `MUTANT_TYPECHECK_EXIT=0` and failed by assertion only (2 failed / 15 passed / 17 total, failures at spec lines 172 and 158, 15.2 s, no timeout or setup error; `MUTANT_FOCUSED_TIMEZONE_SPEC_EXIT=1`), was restored by copy (`cmp` exit 0) and passed 17/17 on rerun (`RESTORED_FOCUSED_TIMEZONE_SPEC_EXIT=0`); production `src/shared/outbox/outbox.service.ts` remains byte-identical (`c8815944f06848ad8e7cfe11150f2a791dd9595d83103ceca699501991077d0a`) to accepted F-17A candidate `2bb01646c6562ac47a0f7a5ea2c896a7fe168d6e`, so API gate 151 pass / 0 fail / 0 skip (`API_GATE_EXIT=0`) is reused from the accepted F-17A evidence; cleanup logs report the owned scratch database `gym_test_outbox_wp05_f17a_v1_lease` dropped (remaining owned 0), Redis db15 zero before and after every heavy run and at final check, and process checks clean with a live-sentinel proof. **MEASURED** here: git identities, ancestry, cleanliness, seals, migration/contract/published manifests, protected-worktree fingerprints and documentation paths. **AUTHOR** (sealed logs only): all runtime tests, typecheck/lint, mutation run, API gate and cleanup/Redis/process results.

## Preservation, bounded dispositions and release restrictions

The local migration baseline remains **75** files: working manifest `dddf6d44dc603c8d3353a93f6faa731b8d8142c04870db3bf6bab65e74c0c63b` verifies 75/75 before and after integration; the published manifest is unchanged (61 entries, SHA-256 `304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, 61/61 OK, diff zero); 12 contract digests verify 12/12 (manifest SHA-256 `f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`); dependency, contract and web diffs are zero and the candidate changed only the one outbox spec path. The accepted F-17A seal remains 54/54 OK and its worktree unchanged (`2bb01646c6562ac47a0f7a5ea2c896a7fe168d6e` / `5e5556c8fd5f71f32e7eb9c30dac81642064e149`); all 80 non-campaign existing worktrees retained identical live fingerprints (`mismatches=0`) and all 11 non-campaign sealed protected worktrees matched their sealed postflight lines; the campaign worktree advanced only by this authorized fast-forward and the documentation-only closure commit.

**Updated bounded dispositions:** **F-17A-V1 verification debt — CLOSED — BOUNDED LOCAL SCOPE.** **F-17, F-19, R04, R09 and R35 remain PARTIAL**; **R24 and F-46 remain OPEN**; **dependency-security release FAIL**; **F-25 publication HOLD**; **full recovery assurance PENDING**; **database-integrity release BLOCKED**; **pilot and production NO-GO.** No remote push, main merge, production access, deployment, migration execution, database/Redis access, test/build rerun, evidence regeneration, production-code change, new worktree or DEF-18 implementation occurred.

## WP-05 reconciliation and next action

WP-05 bounded local integrations now include the F-39 migration runner, F-12 member identifier, F-12 member profile, F-12 tenant settings, F-23/R32 branch-settings history integrity, F-19 branch-settings tenant FKs, F-12b identity-email uniqueness, the bounded F-17/F-18 outbox facets, F-19 membership tenant FKs, the F-17A outbox lease UTC facet and this F-17A-V1 claim-eligibility verification-debt closure. The local migration baseline is 75 files and 12 contract digests and 61 published hashes are preserved.

**Next candidate:** **DEF-18 — webhook lease fencing token** is the recommended next candidate, subject to its existing trigger — the next time the `WEBHOOK` worker is scheduled to be enabled (`WORKERS_WEBHOOK_ENABLED` / `WORKERS_ENABLED`; the worker is off in every shipped configuration) — and separate owner authorization. DEF-18 remains OPEN — filed, not scheduled; it requires an additive migration for a monotonic claim column, claim/check wiring in `WebhookEventProcessor.processBatch` and `processOne`, entity and real-PostgreSQL read-back spec updates. The owner-decision-gated WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment (legacy column naming, `text` payload representation, `timestamp` semantics and inbox uniqueness/multi-consumer model R24) remains separately gated and not initiated.
