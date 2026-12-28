# WP-05 / F-39 migration runner local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 23 December 2026 IST the owner accepted the independent F-39 review and authorized the local fast-forward of the exact candidate in “OWNER DECISION  WP-05 / F-39 Acceptance and Local Integration.”

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Candidate branch | `codex/wp05-f39-f559c94f` |
| Campaign baseline and sole candidate parent | `f559c94f91b697e81f44a9c65a25b5155ccbda12` |
| Campaign baseline tree | `2de4ea07a849ad6f2c62c9c6cc0d7937f4613dc5` |
| Integrated implementation | `fb8f241e9b014ea99dea51ee00e3546a1330d976` |
| Integrated tree before closure documentation | `4f5bcecc48e233aeb1950d53204daa0ce261c7eb` |
| Candidate evidence seal | 289 files, SHA-256 `ec18564b1fcfed9917019424833b83c2cc3ebf577842288faf5b02a49f92229e` |
| Independent review SHA-256 | `0df545516d19315dae8d798182a631b99ca879dde9a837b34ad521f6546abb93` |

Preflight verified clean campaign and candidate worktrees and compared the exact implementation diff with the sealed nine-file diff. The campaign fast-forwarded to the approved commit and tree and was clean before closure edits. All 69 published migration hashes, 12 accepted contract files, five protected worktree fingerprints, historic fixtures, CI workflow, dependency lock and earlier evidence matched. The candidate's original review and seal remain in the candidate worktree. [Exact implementation diff](../../../../gym-saas-wp05-f39-f559c94f/coverage/wp05-f39/final-candidate.diff) · [Evidence seal](../../../../gym-saas-wp05-f39-f559c94f/coverage/wp05-f39/SHA256SUMS)

```text
Updating f559c94f..fb8f241e
Fast-forward
fb8f241e9b014ea99dea51ee00e3546a1330d976 4f5bcecc48e233aeb1950d53204daa0ce261c7eb f559c94f91b697e81f44a9c65a25b5155ccbda12
```

## Guard and supported entry points

The runner uses the fixed two-integer PostgreSQL advisory key `(0x47594d53, 39)` scoped to the connected database. A pinned session acquires the exclusive lock before extension or ledger bootstrap and holds it through commit or rollback. The runner verifies the ordered ledger before and after a successful commit. The project CLI returns busy exit 3 before writes. The native TypeORM CLI retains its generic nonzero exit and emits the busy diagnostic. The admission and DDL deadlines are separate. Cleanup verifies unlock and discards an unsafe physical session. Revert checks the expected last migration while holding the lock. An uncertain commit requires read-only ledger and release reconciliation before retry.

Source and compiled project commands, native TypeORM apply/revert against the project data source, dedicated CI provisioning, and development and test startup all route through the guard. Status is read-only through both CLI adapters. Production-mode API startup refuses automatic migration. Historical fixture helpers retain their dedicated disposable databases and pinned migration sets. Their test-only execution paths remain outside the supported deployment runner.

## Independent acceptance and regression scope

Non-authoring reviewer `/root/wp05_f39_final_review` independently passed all 18 grouped OS-process outcomes on disposable PostgreSQL 16.15. In the empty-database race, source OS PID 19016 held backend 77 while compiled OS PID 19650 on backend 79 returned busy exit 3. The extension and ledger were still absent. The replay covered existing-ledger apply/revert, separate databases, lock and DDL timeouts, rollback, process death around commit, acknowledgement loss, repeat-revert refusal, unsafe-session discard and production replica refusal. The final 69-entry ledger matched the accepted F-12 identities, IDs, timestamps and order. [Independent review](../../../../gym-saas-wp05-f39-f559c94f/coverage/wp05-f39/independent-final-review.md)

Build, typecheck, scoped lint and 48 targeted Jest checks passed in implementation verification. The initial parallel npm smoke timed out before status reported and its wrapper recorded exit 1. The repeat used the same npm commands with `TS_NODE_TRANSPILE_ONLY=1` after the separate typecheck. It passed, along with all 55 compiled HTTP checks. The exact candidate settlement cutover passed 3/3 with the original ordered 68-entry inventories. The separate historical PT HTTP gate still requires exactly 67 migrations. Its recorded 68- and 69-migration attempts stopped at that assertion, with downstream cases unexecuted. Local integration reused the accepted results. [Accepted verification record](../../../../gym-saas-wp05-f39-f559c94f/coverage/wp05-f39/README.md)

## Production boundary and next package

F-39 production readiness remains open. Production requires evidence for the dedicated migration principal and direct endpoint, deployment-job ownership and sequencing, exclusion of legacy runners, removal of runtime DDL privileges, replica coordination, migration-specific DDL timing and existing data integrity, rollback and recovery, and off-device evidence custody.

The next smallest package is a separately authorized read-only D8 / PROV-10/11 inventory from retained deployment records. It should identify the designated job, database and principal, enumerate alternate runners and replica startup paths, and record missing evidence before any design or rollout decision. No deployed database or provider access was part of local integration.

F-46 OPEN · R35 PARTIAL · dependency-security release FAIL · F-25 HOLD · recovery PENDING · pilot/production NO-GO.
