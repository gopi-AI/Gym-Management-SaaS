# Independent non-authoring review — SEC-05A cross-spawn 7.1.1

**Verdict: PASS** — 16 December 2026. No material defect or scope/integrity discrepancy was found.

## Subject

- **Worktree:** `/home/cyberbeast/Projects/gym-saas-sec05a-patches-ef3bcd10`
- **Branch:** `fix/sec05a-patches-ef3bcd10`
- **HEAD / tree:** `882b35d11a4f0b4af218c93d5562ced5c755addb` / `cd8e3a49853d4923899c49f44e012c92a64739b8` (unchanged at start and end)
- **Baseline:** `ef3bcd102afcf0e0e674862ca198f4f3028cd4eb` (tree `59481b59a3abb50207bf80d826ed9559d7ae1b7f`)
- **Commit scopes (baseline..HEAD):** `b51564027004ea8e069c5f8979245d4fbad0a86f` (tree `32ade5a7997c3ddb30cc5f8748dcedce84a240eb`) `fix(security): patch cross-spawn to 7.1.1`; `882b35d11a4f0b4af218c93d5562ced5c755addb` (tree `cd8e3a49853d4923899c49f44e012c92a64739b8`) `docs(evidence): record SEC-05A verification`
- **Sealed manifest:** `docs/evidence/sec05a-patches-20261216/reviewed-inputs.sha256`, SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`, 76 entries, `sha256sum -c` EXIT 0 / 76 OK before runs, mid-review after probe replays, and after all runs.

All claims below are MEASURED from directly captured command output in this review unless marked NOT EXECUTED / UNVERIFIED.

## Independent measurements

1. **Manifest integrity — MEASURED**
   - Before runs: `sha256sum` = `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`; `sha256sum -c` EXIT=0; 76/76 `: OK`.
   - Mid-review after probe replays: same SHA-256; `sha256sum -c` EXIT=0; 76/76 OK.
   - After all runs / post-cleanup: same SHA-256; `sha256sum -c` EXIT=0; 76/76 OK.

2. **Scope, lock delta, migrations, worktree preservation — MEASURED**
   - `GIT_OPTIONAL_LOCKS=0 git diff --name-status ef3bcd10..HEAD`: 74 paths total — `M package-lock.json`, `M package.json`, and 72 `A` paths under `docs/evidence/sec05a-patches-20261216/`. Outside `docs/evidence/sec05a-patches-20261216/` exactly `M package-lock.json` and `M package.json`.
   - `git diff --name-only ef3bcd10..HEAD -- src scripts packages apps`: 0 lines.
   - Baseline package hashes: `package.json` `285321c4dea948ae9371d95094427d21c8b7fa634c05074c5d54b7b2b55535ad`, `package-lock.json` `c4da780afdfd4efabb7c05a67abe57e655113d7d0ca52997c40b20a3ee29a8da` (match sealed). Candidate: `package.json` `062523df5561b9b96695141bb956913335e6cfcb1447f67ccd984798b6a2286c`, `package-lock.json` `0fd03ee8f0775037e678dca690430a7df475548decbf29ca28d34a48a69a07c5`.
   - Programmatic JSON lock diff: `added=[]`, `removed=[]`, `changed_count=1`; only `node_modules/cross-spawn` changed: `version` `7.1.0 -> 7.1.1`, `resolved` `…-7.1.0.tgz -> …-7.1.1.tgz`, `integrity` `sha512-/PHUIV1x… -> sha512-5C1f5EJP…`; top-level metadata differs only `name` `gym-saas-sec05-patches-2e9c9164 -> gym-saas-sec05a-patches-ef3bcd10` (`lockfileVersion: 3`, `requires: true` unchanged).
   - Migrations: `raw/migrations-pre.sha256` and `raw/migrations-post.sha256` each 68 lines; both SHA-256 `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`; `cmp` EXIT=0; `sha256sum -c migrations-pre.sha256` EXIT=0 with 68/68 OK; 68 migration `.ts` files in `src/migrations` (excluding `__specs__`); migrations diff baseline..HEAD 0 lines.
   - Worktree fingerprints: recomputed from both `raw/pre-edit-snapshot.json` and `raw/post-worktree-snapshot.json` — protected five-worktree pretty `b2db7ce3092a595be70b97b0c397176baa6b7614847ef8f41f76134a1f04b4e5`, canonical `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce`, matching expected for both snapshots. 12 snapshotted worktrees share identical key sets; only `gym-saas-sec05a-patches-ef3bcd10` changed between pre and post (`ef3bcd10 -> b5156402`, tree `59481b5… -> 32ade5a…`). Live re-snapshot via sealed `raw/snapshot-worktrees.py` (EXIT=0) recomputed the same protected pretty/canonical fingerprints; only the candidate worktree differs from post (now at evidence commit `882b35d1`); all other 11 worktrees match post.

3. **Sealed evidence inspection — MEASURED**
   - Registry `cross-spawn@7.1.1`: integrity `sha512-5C1f5EJPk6MZcJQRmWrfv8T5Vo+9H/OIZTOJdrTAZlmQDeMdmZxMQD6IHJMkvmF253SajbDvJ8UHJy3xjj9tyA==`; shasum `8be22fc31701a24c57d5a0f624cfce8503bac5af`; tarball `https://registry.npmjs.org/cross-spawn/-/cross-spawn-7.1.1.tgz`; engines `{"node":">= 8"}` (same as 7.1.0); dependencies `{"which":"^2.0.1","path-key":"^3.1.0","shebang-command":"^2.0.0"}` identical to 7.1.0 in packument; publish time `2026-11-28T23:09:49.985Z`; `signatures` count 1 (`SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U`), no `attestations` field/null in version and packument; no preinstall/install/postinstall/preprepare/postprepare/preuninstall/uninstall/postuninstall scripts (`prepare: husky` present, not run for registry tarball installs); registry latest `8.0.0`; `raw/audit-signatures.log`: `987 packages have verified registry signatures`, `132 packages have verified attestations`, EXIT=0.
   - OSV `GHSA-w3gc-668g-rf8f`: high, alias `CVE-2026-137197`, published `2026-12-04T19:52:52Z`, modified `2026-12-05T18:47:40.252503507Z`; affected 7.x range introduced `7.0.0`, fixed `7.1.1` (also older range introduced `0`, fixed `6.0.8`).
   - Audits: ran `node docs/evidence/sec05a-patches-20261216/raw/check-audits.js` — EXIT=0, `result=PASS`. Independent parse: full metadata baseline `{info:0, low:0, moderate:37, high:9, critical:0, total:46}` -> candidate `{0,0,37,8,0,45}`; production baseline `{0,0,13,4,0,17}` -> candidate `{0,0,13,2,0,15}`; web production baseline `{0,0,0,1,0,1}` -> candidate `{0,0,0,0,0,0}`. Added `[]`; removed full `["cross-spawn"]`, production `["cross-spawn","foreground-child"]`, web production `["cross-spawn"]`; `GHSA-w3gc-668g-rf8f` absent from all three; `cross-spawn` and `foreground-child` absent from all candidate audit JSONs.
   - Sealed logs: full hermetic green log (`raw/backend-hermetic-jest.log` / `raw/backend-hermetic-jest-run.txt`) shows node v24.20.0, Redis db15 0 before/after, `jest_exit=0`, `Test Suites: 40 skipped, 161 passed, 161 of 201 total`, `Tests: 675 skipped, 2095 passed, 2770 total`, `Snapshots: 0`, `Time: 65.039 s`. Preserved red run shows `2 failed, 40 skipped, 159 passed, 161 of 201 total`, `6 failed, 675 skipped, 2089 passed, 2770 total`, EXIT=1, failing suites `auth.service.spec.ts` (1 test: password hash compatibility) and `migration-loader.contract.spec.ts` (5 tests), all `Exceeded timeout of 5000 ms for a hook`; individual replay `raw/rerun-failing-specs-individually.log` shows 2 suites / 29 tests passed, EXIT=0, 12.576 s. Web unit: `9 passed, 9 total` suites, `83 passed, 83 total` tests, EXIT=0. Web build: Next.js 16.5.2, `19/19` static pages generated, EXIT=0. Standalone smoke: login 200 `x-nextjs-cache: HIT`, static asset 200 immutable, image optimizer 200 (103 bytes), versions next 16.5.2 / react 19.3.1 / react-dom 19.3.1 / sharp 0.35.6 / source-map-js 1.2.2 / cross-spawn 7.1.1, cleanup clean, EXIT=0. Compiled gate evidence: `inventory_lines=147`, `inventory_sha256=aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, Redis db15 0 before/after, `TOTAL pass 147 fail 0 skip 0`, `RESULT: PASS (0 failed)`, EXIT=0; sealed `raw/runtime/gate/list-checks.txt` hashes to `aea98abf…` and has 147 lines. Other sealed summaries inspected: root typecheck/lint EXIT=0, web typecheck EXIT=0, contracts/backend builds EXIT=0 (`build_info` SHA-256 `99378c37…`, source fingerprint `sha256:ffebfb3f…`, 445 files, revision `b51564027004`).

4. **Dependency behavior probe replay — MEASURED**
   - Baseline control root hashes rechecked: `package.json` `285321c4…`, `package-lock.json` `c4da780a…`; installed cross-spawn baseline `7.1.0`, candidate `7.1.1`.
   - Replay on `/home/cyberbeast/Projects/gym-saas-sec05-patches-2e9c9164`: EXIT=0, empty stderr, version `7.1.0`, resolved `…/gym-saas-sec05-patches-2e9c9164/node_modules/cross-spawn/index.js`.
   - Replay on `/home/cyberbeast/Projects/gym-saas-sec05a-patches-ef3bcd10`: EXIT=0, empty stderr, version `7.1.1`, resolved `…/gym-saas-sec05a-patches-ef3bcd10/node_modules/cross-spawn/index.js`.
   - `results` deep-equal true; `platform=linux`; `windows_batch_path_exercised=false`; TypeORM CLI `{status:0, stdout:"0.3.31", stderr:""}` on both.
   - Raw replay JSON byte-identical to sealed `raw/runtime/probe-baseline.json` and `raw/runtime/probe-candidate.json` (`diff` EXIT=0 both). Probe transient `/tmp/sec05a-cross-spawn-*` dirs removed by script (0 remaining).

5. **Targeted hermetic spec replay on candidate — MEASURED**
   - Ran `env -u JWT_SECRET -u RUN_DB_INTEGRATION npx jest src/identity/services/auth.service.spec.ts src/migrations/__specs__/migration-loader.contract.spec.ts src/app.boot.spec.ts scripts/api-gate.spec.ts --runInBand` (with TMPDIR pointed inside review dir): EXIT=0.
   - `Test Suites: 4 passed, 4 total`; `Tests: 49 passed, 49 total`; `Snapshots: 0`; `Time: 70.46 s`.

6. **Compiled HTTP gate replay — MEASURED**
   - Created empty `/tmp/sec05a-review-gate`; ran `bash docs/evidence/sec05a-patches-20261216/raw/verify-gate-compiled.sh /tmp/sec05a-review-gate`: EXIT=0.
   - Output: `inventory_lines=147`, `inventory_sha256=aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, `redis_db15_dbsize_before=0`, `gate_exit=0`, `TOTAL pass 147 fail 0 skip 0`, `RESULT: PASS (0 failed)`, `redis_db15_dbsize_after=0`. Replay `list-checks.txt` has 147 lines and same SHA-256; `gate.txt` has 147 PASS / 0 FAIL; `boot-02` shows `typeorm_migrations rows=68, files=68`; app launched as `node dist/main.js`; `gate.stderr` contains only the pg `DeprecationWarning` (same as sealed). Script `cleanup.txt`: `remaining_containers=`, `listeners_3000_3001_3002=`, `workspace_scratch_dirs=`.
   - Post-gate: no `sec05a-gate*` containers, no `/tmp/sec05a-gate.*`, no `/tmp/gym-api-gate-storage-*`, no listeners on ports 3000/3001/3002. `dist/main.js` SHA-256 unchanged `6355e46fe9a4994b0a66c35f3ed66a74650ca7efbcb6b306c0a3f102584a63f0` (2960 bytes, mtime `2026-12-16 20:19:14.287915915 +0530`).

7. **Final state and cleanup — MEASURED**
   - Candidate final: `HEAD=882b35d11a4f0b4af218c93d5562ced5c755addb`, `TREE=cd8e3a49853d4923899c49f44e012c92a64739b8`, branch `fix/sec05a-patches-ef3bcd10`; `GIT_OPTIONAL_LOCKS=0 git status --porcelain -uall` = 0 lines.
   - Manifest final check: SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`, `sha256sum -c` EXIT=0 with 76/76 OK.
   - Removed exact temp paths `/tmp/sec05a-review-work` and `/tmp/sec05a-review-gate` (`RM_EXIT=0`); both absent, no `/tmp/sec05a-*` matches remain, no `sec05a-gate*` containers, no listeners on ports 3000/3001/3002.

## Observations (non-blocking) and limits

- **Manifest composition:** 76 entries = 69 under `docs/evidence/sec05a-patches-20261216/` + 5 pre-existing reused baseline files under `docs/evidence/sec05-patches-20261216/raw/` + `package.json` + `package-lock.json`. The 72 git-added paths under the sec05a evidence directory include 3 excluded files (`README.md`, `manifest-check-before-review.txt`, `reviewed-inputs.sha256`); `independent-review.md` is not present. Consistent with the stated exclusion rule.
- **Lock metadata note:** top-level lock `name` changes only because it derives from the worktree basename; no dependency-graph effect, as stated in the package.
- **Sealed red run:** 6 tests in 2 suites hit 5 s Jest timeouts in the preserved first full run; both suites pass individually (29 tests) and the independent targeted replay passed all 49 tests. The reviewer did not re-run the full hermetic suite, web unit tests, web build, or standalone smoke — those were inspected as sealed logs only, not independently executed. The standalone smoke runner log shows two initial curl connection failures before readiness, then final PASS and clean cleanup; non-blocking.
- **Registry/osv provenance:** inspected against the sealed registry/packument/OSV JSON whose hashes are pinned by the manifest; external registry or OSV endpoints were not re-fetched. `prepare: husky` exists in package scripts but is not an install hook and is not run for tarball installs.
- **Non-target findings remain:** candidate audit still reports residual highs (full: `@typescript-eslint/*` five, `brace-expansion`, `js-yaml`, `minimatch`; production: `brace-expansion`, `js-yaml`), consistent with the package's stated SEC-06/release-blocker scope. `npm ci` log notes 3 allowed-script warnings (`@anthropic-ai/claude-code`, `@scarf/scarf`, `unrs-resolver`), none cross-spawn.
- **Windows paths:** Windows batch/cmd execution paths for cross-spawn 7.1.1 were not executed on this Linux host; UNVERIFIED (the advisory is Windows-specific). All review actions were read-only; no repository file, index, worktree, `node_modules`, `dist` or `.next` content was modified by this review.

## Disposition

**ACCEPT — PASS.** The SEC-05A package at HEAD `882b35d11a4f0b4af218c93d5562ced5c755addb` is scope-clean, its sealed manifest is intact (76/76, unchanged digest), provenance and audit dispositions match the evidence, probe replays are identical to baseline/sealed results, targeted specs pass (4 suites / 49 tests), and the compiled HTTP gate replays 147/147 PASS with clean Redis/container/listener state. Remaining Windows-path verification is explicitly out of scope on this Linux host.
