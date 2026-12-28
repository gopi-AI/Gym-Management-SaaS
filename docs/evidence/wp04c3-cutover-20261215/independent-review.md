# Independent review disposition

**Reviewer provenance.** The review was executed on 15 December 2026 by a separate,
non-authoring Claude Code CLI session (`claude 2.1.284`, `--print`) with a read-only tool
allowlist (`Read`, `sha256sum`, the sealed verification script, `git status`, `git rev-parse`,
`docker ps`, `ls`). The reviewer did not create or modify candidate inputs or repository state.
It verified the sealed manifest before and after its own replay on a separate disposable loopback
PostgreSQL 16.15 container and wrote its own evidence directory. The reviewer does not claim to
be a human reviewer; its verbatim disposition follows.

---

VERDICT: PASS

- **Manifest file sha256:** `7473d6dc425495dd44d2264a3c6604ed592c50b8206e84ab9a9d43b0185c4cfa` — matches expected (MEASURED).
- **Manifest check before:** all 8 entries `OK` (script, spec, 2 fixtures, package.json, package-lock.json, jest.config.js, tsconfig.spec.json), exit 0 (MEASURED).
- **Replay command:** `scripts/verify-settlement-cutover.sh /tmp/wp04c3-review-evidence` — exit status 0 (MEASURED). Wall time ~58 s (jest 58.208 s).
- **Manifest check after:** all 8 entries `OK` (MEASURED).
- **Jest (`jest.json`):** `success: true`, `numPassedTests: 3`, `numFailedTests: 0`, `numPendingTests: 0`, `numTodoTests: 0`, `numPassedTestSuites: 1`, `wasInterrupted: false`; exit status 0 (MEASURED).
- **Case titles** (all `passed`, 99/35/20 passing assertions, 16319/3452/2089 ms):
  - (a) `drains a live writer, fences stale principals and restarts interrupted signed-receipt processing`
  - (b) `reverts an empty journal with uninterrupted writer exclusion and preserves financial rows`
  - (c) `refuses reversion of a committed evidence-bearing journal and preserves its payload and financial rows`
- **Persisted-state summary (MEASURED):**
  - Disposable cluster: PostgreSQL 16.15, DB `wp04c3_cutover_asjefjdz`; each case recorded a 68-migration inventory ending `AddSettlementDiscrepancies1798000000005`.
  - (a): pending preparation mid-provider-call; old-worker SIGKILL, 3 sessions terminated, login denials `28000`/`42501` across 9 table targets, egress 403; restart by non-superuser `cutover_next_writer` processed 1 row, payment succeeded `12.34`, replayed receipt `processed` attempts 2, queued receipt later deduped, new settlement in `next` cohort.
  - (b): journal empty `{cases:0,journal:0}`, two granted AccessExclusiveLock rows, both writer roles login-denied and egress 403, `undoLastMigration` dropped tables (67/68 intermediate→restored), financial rows byte-equal before/after.
  - (c): committed evidence+confirmation journal; reversion rejected with `Preserve settlement reconciliation evidence`, 68 migrations retained, payload/receipt and financial rows identical before/after.
- **Cleanup check:** `docker ps -a --format '{{.Names}}' | grep wp04c3 || true` returned no output; `cleanup.txt` records owned container `08b3cd94…` and scratch dir `.wp04c3-cutover.ASJ4f9DZ` removed (MEASURED).
- **Git:** HEAD `3dc5a3875088a3ea175c7c57ffc8964148998050` unchanged; `git status --porcelain=v1` identical before and after (9 untracked entries, no staged/modified tracked files) (MEASURED).
- **Caveats:**
  - Spec is `describe.skip` unless `WP04C3_CUTOVER=1`; under the script it ran fully, but the same file is inert in ordinary runs.
  - Script creates a temporary `.wp04c3-cutover.XXXXXXXX` directory inside the worktree and removes it; git status confirms it is gone.
  - Spec also imports tracked baseline fixture `src/finance/services/__fixtures__/provider-crash-child.ts`, which is outside the sealed manifest (pinned only by unchanged HEAD/clean tracked file); its writes target the supplied scratch path and it makes no network calls (INFERRED from grep/read, not a full audit).
  - Only synthetic `sk_test_cutover_*`/`whsec_cutover_fixture` keys, loopback egress rewritten to `127.0.0.1`, and the local `postgres:16` image (`--pull never`) are used; no assertion skips/weakenings found.

---

Reviewer replay artifacts are copied to `raw/independent-*`:
`independent-jest.json` (`fa51297e…`), `independent-persisted-state.json` (`ab5f805b…`),
`independent-environment.txt`, `independent-cleanup.txt`, `independent-inputs-after.txt`.
The reviewer's independent PostgreSQL container and scratch directory were removed;
the primary operator separately confirmed no cutover container or scratch directory remained.
