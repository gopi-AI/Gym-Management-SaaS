# SEC-03B bcrypt native-installation isolation — 16 December 2026

**Status: IMPLEMENTATION AND PRIMARY VERIFICATION COMPLETE; INDEPENDENT REVIEW PENDING; SEC-03B NOT YET CLOSED.**
Bounded local work against campaign baseline `a6d8e39fd241584bf73b1f336592c920e39d0696`. No schema/migration changes, unrelated authentication refactoring, remote push, main merge, production access or deployment occurred. F-46 remains OPEN, R35 remains PARTIAL, dependency-security release remains FAIL, and pilot/production remain NO-GO.

## 1. Authorization, assignment and baseline

- Owner authorization of 16 December 2026 authorized bounded local WP-10 bcrypt remediation against campaign baseline `a6d8e39f`, assigning **SEC-03B** (no prior SEC-03B identifier existed; completed SEC-03/SEC-03A authentication-lifecycle work is not reopened).
- Implementation worktree: `/home/cyberbeast/Projects/gym-saas-sec03b-bcrypt-a6d8e39f`, branch `fix/sec03b-bcrypt-a6d8e39f`, baseline `a6d8e39f` (tree `54d572714d6f28efca39ae5f212f95ac4e45e58a`), clean before implementation. [Preflight](raw/preflight.txt)
- Approved plan: [WP-10 remediation and fitness §SEC-03](../wp10-dependency-security-20261203/remediation-and-fitness.md) with the owner's bounded authorization. Target `bcrypt 5.1.1 → 6.0.0`; no fallback, unrelated upgrade or schema change.
- Implementation commit: `30a55c03eb5c1d949e22211b2412fb1cd0835e09` (tree `7b0fa60f1a8d6a271fc8d0e1175696ae2c239b13`), changing `package.json`, `package-lock.json` and the focused password compatibility tests in `src/identity/services/auth.service.spec.ts`.
- Sealed reviewed inputs: `docs/evidence/sec03b-bcrypt-20261216/reviewed-inputs.sha256`, SHA-256 `7943a35ed3efad174e08489065d98503eff862422f8c98f8cb8b974e08a82a70`, 82 entries covering the changed candidate files, baseline audit inputs and every file under `raw/`; `README.md`, `independent-review.md`, the manifest and `manifest-check-before-review.txt` are excluded. Pre-review verification: 82/82 OK, exit 0. [Manifest check](manifest-check-before-review.txt)

## 2. Preservation, protected worktrees and migration inventory

- Preservation package `/home/cyberbeast/preservation/Gym-Management-SaaS-preservation-20261216`: archive SHA-256 `9451d3bd578b510523b60b206185443768d644489e6b271d286cd61da00c91b4`, 328,151 bytes, mode 600, 124 recorded members; D3 public key `7C6267DAB9C9A83B0AE0FA803A670C973F4F5921`; public-only keyring (zero secret keys); package manifest `sha256sum -c` exit 0. The two registered dirty worktrees remain byte-identical to the preserved pre-edit snapshots (candidate-remediation worktree is now clean at `b6579f0a`; original WP-04C3 worktree unchanged at `47dbd88f`). Off-device storage, owner custody and independent restoration remain PENDING; recoverability is not claimed. [Preservation check](raw/preservation-check.txt)
- Protected five worktrees snapshot matched before and after: pretty `b2db7ce3092a595be70b97b0c397176baa6b7614847ef8f41f76134a1f04b4e5`, canonical `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce`. Integration worktree `gym-saas-campaign-active-20261215` remained clean at baseline `a6d8e39f`; SEC-02B worktree and original WP-04C3 worktree were unchanged. [Pre-edit](raw/pre-edit-snapshot.json) · [Post](raw/post-worktree-snapshot.json) · [Post integrity](raw/post-integrity.txt)
- 68 published migration hashes are unchanged; `migrations-pre.sha256` matches the SEC-02B inventory, SHA-256 `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`, verification exit 0. [Inventory](raw/migrations-pre.sha256)

## 3. Dependency delta and provenance

- `package.json`: `bcrypt` pinned `6.0.0`; obsolete root `tar` override removed; `allowScripts` exact entry changed from `bcrypt@5.1.1` to `bcrypt@6.0.0` (`@nestjs/core@10.4.22` unchanged); `@types/bcrypt` remains `^5.0.2` (no unrelated upgrade).
- Registry metadata for `bcrypt@6.0.0`: tarball `https://registry.npmjs.org/bcrypt/-/bcrypt-6.0.0.tgz`, integrity `sha512-cU8v/EGSrnH+HnxV2z0J7/blxH8gq7Xh2JFT6Aroax7UohdmiJJlxApMxtKfuI7z68NvvVcmR78k2LbT6efhRg==`, dependencies `node-addon-api ^8.3.0` and `node-gyp-build ^4.8.4`, engines Node `>=18`, install script `node-gyp-build`; no `@mapbox/node-pre-gyp` or `tar` dependency. [Registry](raw/registry-bcrypt-6.0.0.json)
- Scoped lock delta: version changes only `bcrypt 5.1.1 → 6.0.0` and `node-addon-api 5.1.0 → 8.9.2`; added `node-gyp-build 4.8.4`; removed 20 entries including `@mapbox/node-pre-gyp 1.0.11`, `tar 7.5.22`, and their subtree (`@isaacs/fs-minipass`, `chownr`, `minizlib`, `make-dir`, `rimraf` copy, `glob` copy, etc.); remaining changes are dev/optional metadata flags on existing entries. No unrelated package version changed. [Lock diff](raw/lock-diff-summary.txt) · [Baseline tree](raw/dependency-baseline.json) · [Candidate tree](raw/dependency-tree.txt)
- Clean install: `npm ci --no-audit --no-fund` exited 0, added 994 packages, installed `bcrypt 6.0.0`, `node-gyp-build 4.8.4`, `node-addon-api 8.9.2`; no `@mapbox/node-pre-gyp` or `tar` directory in `node_modules`, and no such entries in the lock. The install reported three pre-existing unrelated script warnings (`@anthropic-ai/claude-code`, `@scarf/scarf`, `unrs-resolver`); `bcrypt@6.0.0` was covered by `allowScripts`. [Install](raw/npm-ci.log)

## 4. Runtime, historical-hash and boundary verification

- Native loading on host Linux x64 glibc: `bcrypt@6.0.0` loaded `prebuilds/linux-x64/bcrypt.glibc.node` (84,904 bytes; SHA-256 in verification JSON), no source compile fallback. [Runtime verification](raw/bcrypt6-verification.json) · [Script](raw/verify-bcrypt-runtime.js)
- Historical bcrypt 5.1.1 `$2b$` and `$2a$` hashes verify true; wrong password false; `$2y$` false matches baseline; 72-byte and 73-byte boundary behavior matches baseline (true/true); empty password false. Baseline bcrypt 5.1.1 verified a newly generated bcrypt 6 hash as true and rejected a wrong password. [Baseline fixtures](raw/bcrypt5-baseline.json) · [Cross-check](raw/bcrypt5-verifies-bcrypt6.json)
- New hashing uses bcrypt `$2b$` at cost 10 (`getRounds` 10), verifies the password and rejects a wrong password. The focused spec pins historical `$2b$`/`$2a$` verification, wrong-password refusal, cost 10 generation and the 72-byte/empty boundary.
- Alpine/musl native load: the existing local `gym-management-saas-api:latest` Node `v24.21.0` Alpine `3.24.2` runtime, with candidate `bcrypt` and `node-gyp-build` mounted read-only, loaded the musl prebuild and verified historical hash, generation and comparison. This is not a clean musl install or production artifact claim; the deployed platform/OS/libc/start command/artifact digest/package provenance remain UNVERIFIED. [Musl load](raw/musl-prebuild-load.txt)

## 5. Builds, tests, integration and HTTP gate

| Check | Result | Evidence |
| --- | --- | --- |
| Root / web typecheck and lint | Root typecheck exit 0; root lint exit 0; web typecheck exit 0; web lint exit 0 (0 errors, 20 warnings) | [Exits](raw/checks-exit.txt) · [root typecheck](raw/root-typecheck.log) · [root lint](raw/root-lint.log) · [web typecheck](raw/web-typecheck.log) · [web lint](raw/web-lint.log) |
| Contracts and backend builds | Contracts exit 0; backend exit 0; build-info SHA-256 `143c7bd260c2337bfb4ed647a31d09e0db639a8caddbfdd94229346122f11401`, 444 source files, revision `30a55c03eb5c` | [Exits](raw/builds-exit.txt) · [contracts](raw/contracts-build.log) · [backend](raw/backend-build.log) |
| Affected hermetic Jest (identity, shared/auth, tenancy, app boot, API gate spec) | Exit 0; suites 17/6/23 (pass/skip/total), tests 268/63/331 (pass/skip/total), snapshots 0, time 71.002 s; six skipped suites are the RUN_DB_INTEGRATION specs executed below | [Log](raw/affected-hermetic-jest.log) |
| Real PostgreSQL 16 / Redis 7 integration replay | All six gated specs passed (identity authorization, MFA re-auth, permissions guard, DEF-15 cache hang, branches service, branch settings); suites 6/6, tests 63/63 (pass/total), zero failed/skipped; each database applied 68 migrations; Redis db15 DBSIZE 0 before/after; containers cleaned | [Run](raw/integration-run.txt) · [Script](raw/verify-integration.sh) · [Cleanup](raw/runtime/integration/cleanup.txt) |
| Compiled protected HTTP gate | Exit 0, 147/147 checks (0 failed, 0 skipped); inventory 147 lines SHA-256 `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; compiled `dist/main.js`; Redis db15 DBSIZE 0 before/after; containers/listeners cleaned | [Run](raw/gate-run.txt) · [Script](raw/verify-gate-compiled.sh) · [Gate](raw/runtime/gate/gate.txt) · [Cleanup](raw/runtime/gate/cleanup.txt) |
| Browser / web regression | Unaffected by the backend-only bcrypt change; accepted SEC-02B web build, standalone smoke and browser reconciliation 39/6/3 reused without repetition. Six historical browser failures and three explicit fault-injection skips remain open and unwaived. | [SEC-02B evidence](../sec02b-20261216/README.md) |

A preliminary harness run failed before executing any spec because the scratch database name did not match the spec's `/^gym_(?:..._)*(?:scratch|gate|test|verify|ci)...$/` allowlist; the harness was corrected to use `gym_verify_sec03b_<suffix>_<case>` and preserved at `raw/preliminary-failed-integration-allowlist/` and `raw/integration-run-preliminary-failed.txt`. No product assertion failed.

## 6. Security audits

Audits exit 1 each because unresolved findings remain (expected for the open release gate); candidate reports and comparison are recorded:

- Full: 51 total (37 moderate, 12 high, 2 critical) versus baseline 53 (38/13/2); removed `@mapbox/node-pre-gyp`, `bcrypt`, `tar`; added moderate `semver` on six unchanged nested dev-only semver 6.3.1 nodes already present in the baseline lock (not in production/web; advisory-feed difference is not further attributed). Remaining criticals: `cross-spawn` and dev `handlebars`.
- Production (`--omit=dev`): 18 total (13 moderate, 4 high, 1 critical) versus baseline 21 (14/6/1); removed `@mapbox/node-pre-gyp`, `rimraf`, `tar`; no additions. Remaining critical: `cross-spawn`.
- Web production (`--omit=dev --workspace @gym-management/web`): 2 total (0 moderate, 1 high, 1 critical) versus baseline 5 (2/2/1); removed `brace-expansion`, `glob`, `rimraf`; no additions. Remaining: critical `cross-spawn`, high `source-map-js`.
- All 23 tar advisory IDs and the 10 SEC-01/SEC-02 targeted advisory IDs are absent from candidate audits; no `next` or `sharp` entries; removed `@mapbox/node-pre-gyp`/`tar` absent from lock and install. F-46 remains OPEN, R35 remains PARTIAL, dependency-security release remains FAIL; remaining findings and production controls are not waived. [Comparison](raw/audit-comparison.txt) · [Disposition](raw/advisory-disposition-check.txt) · [Full](raw/audit-full.json) · [Production](raw/audit-production.json) · [Web production](raw/audit-web-production.json) · [Exit codes](raw/audits-exit.txt)

## 7. Limits, rollback and next steps

- Hosting architecture/OS/libc deployment, release artifact digest/provenance, inventories/scans/SBOM and production platform compatibility remain UNVERIFIED; only host Linux x64 glibc load and the bounded Alpine Node runtime prebuild load were measured. No production-platform compatibility claim is made.
- Off-device preservation copy, owner credential custody and independent restoration remain PENDING; no recoverability acceptance is claimed.
- The upgrade is isolated in one commit; revert restores the accepted predecessor lockfile and bcrypt 5.1.1/tar path. No schema or source auth-contract refactor occurred.
- Next eligible package after acceptance remains WP-10-proposed **SEC-04 member upload parser** (`multer 2.3.0 → 2.5.0`), subject to separate owner authorization.
