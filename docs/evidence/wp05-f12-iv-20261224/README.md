# WP-05 / F-12-IV-01 — Integrated verification and local artifact assurance

24 December 2026 (IST).

**Status: INTEGRATED VERIFICATION — INDEPENDENT PASS (Package 1). LOCAL ARTIFACT ASSURANCE — IMPLEMENTED AND LOCALLY VERIFIED — INDEPENDENT ACCEPTANCE PENDING (Package 2). WP-05 / F-12-IV-01 is not closed.**

No application source, migration, dependency, Dockerfile or CI change was made by this package. No push, merge, deployment, production access or hosted CI execution occurred. Local artifact assurance is not production artifact or deployment assurance. Pilot and production remain **NO-GO**.

## 1. Candidate identity and preflight (MEASURED)

Preflight output is preserved verbatim in [preflight.txt](preflight.txt).

| Identity | Measured value |
| --- | --- |
| Campaign worktree | `/home/cyberbeast/Projects/gym-saas-campaign-active-20261215` |
| Campaign branch | `integration/continuation-20261201` |
| Campaign HEAD / tree | `deacfe5053bfa10dc7375d9a224dca32a821f6fa` / `11f7f45ecc910928692a9a5abd108352f682e540` (`git write-tree` equals `HEAD^{tree}`, status clean before evidence creation) |
| Frozen source revision | `7f76bd1bdfc1291b84298e7466f9a8b8469c921b` (ancestor of campaign HEAD; parent `6c5e80190a662cb0d0a1bd757d71531bf23549fb`) |
| Frozen source tree | `d2da3c7cff2afafee0f25fef8c740020684a9f1e` |
| Frozen implementation diff | `A src/migrations/1798000000007-AddMemberProfileMemberForeignKey.ts` (sole file) |
| Campaign HEAD over frozen source | Documentation only: `docs/EXECUTION-STATE.md` and `docs/evidence/wp05-f12-profile-20261223/ordered-migration-ledger.tsv` |
| Local migration inventory | 70 migration source files; names and timestamps match the 70-entry ordered ledger (`SHA-256 e1ca1ab63087536fecf0e0649bf35852da306ff6a1c9487ed88da972784cd10f`) |
| Published migration baseline | 69 SHA-256 digests verified 69/69 OK |
| Accepted contracts | 12 SHA-256 digests verified 12/12 OK |
| Protected worktrees | All five match the accepted snapshot; canonical SHA-256 `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce` |
| Prior evidence seals | Profile combined seal 107/107 OK (`49ed2c13890b39cb72cf83f959673acd9f58019a1882682513552a375e900a5b`); prior 105-, 205- and 70-entry seals verified OK |

**Inspection worktrees.** The frozen application tree is checked out clean in the artifact-assurance and independent-review worktrees at `7f76bd1b` (tree `d2da3c7c...`). The integrated-verification worktree is clean at the harness-only commit `304ca5d0cf65cd3c6bafee8347ab477c012f8256` (tree `57eed1a7169621361834b27454fc799044d5241e`) whose sole change on `7f76bd1b` adds `scripts/verification/pt-current-7f76bd1b.cjs` and `scripts/verification/pt-ledger-7f76bd1b.tsv` (the frozen PT acceptance harness). The application tree is unchanged; the independent reviewer reviewed that harness commit explicitly.

## 2. Package 1 — Integrated verification

**Sealed evidence:** `/home/cyberbeast/Projects/gym-saas-integrated-verification-7f76bd1b/coverage/integrated-verification` — 86 entries, manifest [SHA256SUMS](../../../../gym-saas-integrated-verification-7f76bd1b/coverage/integrated-verification/SHA256SUMS) SHA-256 `3b6ca40f9757c42db70bd19adfcd91bb99154540fc74b46d74ee9c2e7ad777bf`; `sha256sum --strict --check` exit 0. The manifest excludes `*.log` runtime logs and itself, following the harness convention.

**Method.** Integrated verification re-ran the applicable integrated campaign behavior against the frozen 70-migration candidate: fresh and upgrade compiled migration replay, HTTP gates, real-PostgreSQL Jest suites, dedicated/historical fixtures, local F-25 refresh rotation, web Jest and static checks. Accepted bounded evidence was reused where the applicable source and fixture were unchanged; the exact case-level disposition is recorded in `case-reconciliation.tsv` and `case-totals.json` (1386 case rows; no FAIL or undisposed row).

### 2.1 Independently resumable verification groups (MEASURED)

| Group | Commands / scope | Actual results | Evidence references | Failures and limits | Continuation point |
| --- | --- | --- | --- | --- | --- |
| G1 Build and static | contracts build, API build, root `typecheck`, root `lint`, web `typecheck`, web `lint` | contracts and API builds completed and emitted `dist`/build-info (`sha256:6c3c04dd…`, 449 files); static commands all exit 0 (`resume-20261224/static-exits.tsv` all 0) | `build-contracts.log`, `build-api.log`, `source-and-preservation.txt`; `resume-20261224/typecheck.log`, `lint.log`, `web-typecheck.log`, `web-lint.log` | An earlier run hit host-load timeouts (exit 124) and is retained in `frontend-exits.tsv`; superseded by the resumed exit-0 run | None |
| G2 Migration replay | compiled `dist/migration-cli.js`: fresh apply, repeat apply, 69-entry baseline upgrade, ordered ledger compare | 70 fresh applied; repeat applied 0; upgrade applied exactly `AddMemberProfileMemberForeignKey1798000000007`; 70-entry ledgers match | `fresh-apply.log`, `fresh-repeat.log`, `upgrade-apply.log`, `fresh-ledger.tsv`, `upgrade-before-ledger.tsv`, `upgrade-after-ledger.tsv`, `baseline-apply.log` | None in final result | None |
| G3 HTTP gates | compiled API gate (`--built`), compiled PT acceptance gate with frozen 70-migration harness | API 147/147 PASS, 0 failed, exit 0; PT 39/39 PASS, 0 failed, exit 0 | `resume-20261224/api-http.log` (147 checks), `pt-retry.json` (39 checks), `api-discovery.tsv`, `pt-discovery.tsv`, `http-inventory-preservation.txt` | First PT attempt timed out before health (exit 3, `postgres-exits.tsv`); first API watchdog attempt retained in `api-http.log`; both superseded by exit-0 reruns | None |
| G4 Shared real PostgreSQL | `RUN_DB_INTEGRATION=1` on the provisioned shared database with the five dedicated fixtures excluded | 186 PASS across 18 suites, 0 failed, exit 0 | `resume-20261224/shared-jest.json` (36 suites total: 18 executed, 18 skipped), `shared-before-ledger.tsv`, `shared-after-ledger.tsv` | First attempt exit 124 (host load); resumed exit 0. The 376 skipped cases are the separately dispositioned opt-in/F-25 identities, each counted once | None |
| G5 Dedicated PostgreSQL fixtures | `scripts/ci-historical-finance.cjs --dedicated` | 77 PASS (CRM transactional publication 36, loyalty accrual 37, outbox lease 4), exit 0 | `resume-20261224/dedicated-jest.log`, `dedicated-jest.stderr` | First attempt exit 124; resumed exit 0 | None |
| G6 Opt-in PostgreSQL | 10 opt-in integration suites on disposable provisioned databases | 229 PASS (conversion-integrity 29, memberships-lifecycle 38, memberships-active-slot 44, invoice-numbering 36, payment-identity 23, monetary-precision 9, currency-representation 11, currency-freeze 9, provider-currency 10, currency-backstops 20) | Per-suite `<suite>.json`, `<suite>.log`, `<suite>.ledger.tsv`; `resume-20261224/case-reconciliation.tsv` | None in final results | None |
| G7 Local F-25 refresh rotation | `refresh-rotation.integration.spec.ts` on a clean clone with owned Redis | 9/10 passed in the full retry; the tenth timed out at the 5 s Jest default; one focused rerun with a 30 s outer Jest watchdog passed 1/1 (9 skipped) | `resume-20261224/refresh-rotation.json`, `refresh-rotation.stderr`, `resume-20261224/f25-focused.json`, `f25-focused.stderr`, `f25-focused-ledger.tsv` | Earlier timeout retained; no application assertion or timing control was changed. Redis DB15 receipts: API 0, focused run 1 (isolated container, removed). F-25 publication HOLD remains | Publication decision is owner-gated |
| G8 Web unit and browser reuse | web Jest; browser discovery comparison; apps/web tree comparison | web Jest 83/83 PASS across 9 suites, exit 0; browser discovery byte-identical to the accepted receipt with an unchanged `apps/web` tree; 48 Playwright identities carried forward | `resume-20261224/web-jest.json`, `web-jest.log`; `browser-discovery.tsv`, `browser-applicability.txt` | No fresh browser replay in this package | Re-run browser only if the frontend tree changes |
| G9 Case reconciliation | `reconcile.cjs` over all accepted and current results | 1386 rows: 147 API, 39 PT, 186 shared, 77 dedicated, 229 opt-in executed, 10 F-25, 83 web = 771 Executed PASS; 137 opt-in + 54 historical-finance + 48 browser = 239 Carried forward; 376 default shared skips dispositioned | `case-reconciliation.tsv`, `case-totals.json` | Carried-forward rows retain their original accepted evidence; no fresh execution is claimed | None |
| G10 Preservation and cleanup | accepted preservation comparator, sealed manifests, container cleanup | Five protected worktrees match; seals verified; owned PostgreSQL/Redis containers and scratch directories removed (`preservation-final.txt`, `postgres-container-check.txt`, `f25-focused-container-check.txt`, `final-databases.txt` = postgres/template0/template1) | `source-and-preservation.txt`, `preservation-final.txt`, `harness-commit-receipt.txt` | None | None |

### 2.2 Reused accepted evidence (not re-executed)

| Evidence | Identities | Rationale |
| --- | --- | --- |
| Opt-in carry-forward | 137 cases across 7 suites (provider-dispatch 33, runtime-settlement 48, renewal-cancellation 17, credit-note-allocation 17, ledger-reporting-currency 14, payment-methods 5, settlement-cutover 3) | Accepted exact 68/66/pre-66 migration fixtures and unchanged finance/membership/settlement producers; current API/shared payment verification classified separately |
| Historical finance | 54 cases (manual-settlement 30, webhook-event-lease 24) | Accepted 65-seeded historical finance workflow and unchanged test/domain source |
| Browser / Playwright | 48 identities | Byte-identical discovery receipt and unchanged `apps/web` tree from the accepted `96ae6189` closure |
| Prior seals | 105-, 205-, 70-entry seals and the 107-entry profile combined seal | Verified unchanged by SHA-256 |

### 2.3 Independent acceptance — Package 1: PASS

The non-authoring reviewer `/root/independent_review` worked from a detached clean checkout of `7f76bd1b` and recorded **PASS for the authorized bounded local verification and harness** in [REVIEW.md](../../../../gym-saas-independent-review-7f76bd1b/coverage/independent-acceptance/REVIEW.md) (SHA-256 `f90b99d5c09f7de351c9cf6d469e12291b3f3855896f930679d77a492d1666d3`). The reviewer verified the 86-entry seal `3b6ca40f...`, the harness-only commit `304ca5d0...`, directly exercised the PT ledger controls against exact, altered and reordered inputs, and reconciled identities, checksums and case outcomes (`package1-final-reconciliation.txt`, SHA-256 `331547faa94493684de02f2b069a597d8b07996e60684c7b3614421863a37489`). The reviewer performed no independent rerun of the compiled HTTP, Jest or Playwright suites. The verdict covers the authorized synthetic and evidence scopes; hosted, production and publication gates retain their existing holds.

### 2.4 Requirement coverage (integrated verification)

| Requirement domain | Evidence within the authorized local scope | Residual limitation |
| --- | --- | --- |
| Tenant isolation | Shared real-PG suites: member-resource-ownership 7, inventory-tenancy 16, members 30, measurement-logs 8, branches 3, branch-settings 9, diet 27; API HTTP tenancy checks; PT HTTP tenant/permission separation | Broader composite/tenant-FK policy and production data remain open |
| Authentication and authorization | identity-authorization 22, permissions.guard 13, mfa-enable-reauth 7, def-15 cache-hang 9, throttling 7, F-25 refresh rotation 10; API/PT auth checks | F-25 publication HOLD; DEF-23 and token-storage architecture remain owner-gated |
| Database and migration integrity | Fresh 70-entry replay, repeat no-op, exact 69→70 upgrade, ordered ledgers, API smoke compiled ledger; F-39 runner acceptance reused | Production orphan prevalence, DDL lock timing, writer coordination, migration-principal/runner ownership and rollback sequencing remain UNVERIFIED |
| Financial integrity | Opt-in finance/membership suites 229 executed; 137 opt-in + 54 historical finance carried forward; API finance checks | WP-04C3 provider evidence/re-drive authority, payment-retry duplicate-charge risk and PT payout policies remain open |
| Transactional consistency | outbox-lease 4, CRM transactional publication 36, loyalty accrual 37; members outbox rollback cases | Shared inbox remains unwired; producer coverage outside verified paths remains open |
| Concurrency and idempotency | memberships-active-slot 44, conversion-integrity 29, memberships-lifecycle 38, loyalty accrual 37, F-25 refresh rotation 10, outbox lease 4 | DEF-12 duplicate payment retry risk and production concurrency remain open |
| API and event contracts | API HTTP 147 + PT HTTP 39 intact inventory ordering; contracts build exit 0; 12 contract digests verified; event emission asserted by suites | No automated contract-compatibility gate; three-way lockstep remains manual |
| Build and CI/CD compatibility | typecheck, lint, web typecheck, web lint exit 0; contracts and API builds completed; web Jest 83; frozen CI workflow unchanged | Hosted CI (`ci (24)`, `web`, `integration`) remains UNVERIFIED; PR #65 remains unmerged |
| Regression protection | 771 executed PASS and 239 carried-forward cases reconciled at identity level; 376 skips dispositioned once; no undisposed skip | Browser and carried-forward fixtures were not replayed; full hermetic default suite was not part of this matrix |
| Recoverability | F-25 lost-acknowledgment and Redis-failure withholding cases executed (10/10 cumulative with focused rerun); migration apply/repeat/upgrade verified | Backup/restore/PITR drills, rollback under deployment and off-device custody/restoration remain PENDING/BLOCKED outside local scope |

## 3. Package 2 — Local artifact assurance

**Sealed evidence:** `/home/cyberbeast/Projects/gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b` — 3193 entries, manifest [SHA256SUMS](../../../../gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/SHA256SUMS) SHA-256 `1d6719a6642a27c24d96b220b5ddd18fe4f795c0b257c167d085b3bde7d6fbe1`; `sha256sum --strict --check` exit 0 (3193/3193 OK). The manifest covers every non-log evidence file (including the contract-artifact and migration-inventory verification records and the secret scan) and excludes `*.log` runtime logs and itself. An evidence `README.md` may be added later outside the manifest so review annotations do not break the seal.

### 3.1 Build outputs, provenance, migration inventory, contracts, dependency/artifact integrity (MEASURED)

| Area | Measured result | Evidence |
| --- | --- | --- |
| Build inputs | 8 input digests verified 8/8 OK; context archives `recipe-context.tar` `dfcee973…` and `frozen-context.tar` `28fc71a1…` match their receipts and BuildKit materials | `build-inputs.sha256`, `execution-recipe.txt`, `recipe-context.sha256`, `frozen-context.sha256` |
| API builder artifact | `gym-artifact-assurance-7f76bd1b:builder`, index/image ID `sha256:6cedfe2e324f9676079c506416fcf367ddc8305b196e0edf06e2dbb9dd26f747`, manifest `sha256:2ce90be3…`, config `sha256:61ee0e10…`, linux/amd64, 14 layers, 1,296,255,091 bytes, Node 24.24.0, npm 11.21.3, tar SHA-256 `ef54c7f1…` verified | `api-builder-inspect.json`, `api-builder-docker-manifest.json`, `api-builder-oci-index.json`, `api-builder-node-versions.json`, `api-builder.tar.sha256` |
| API production artifact | index/image ID `sha256:d3c1e4b0eaa7883f731d30ba0174239d7bbd67a030611504f8a7949bbba5da67`, manifest `sha256:207e8a9e…`, config `sha256:5752b726…`, linux/amd64, 8 layers, 508,018,064 bytes, user `node` (UID/GID 1000), cmd `node dist/main.js`, port 3000, label `org.opencontainers.image.revision=7f76bd1b…`, tar SHA-256 `bd876d2f…` verified; base images digest-pinned (`node:24.24.0-alpine3.25@sha256:deb5d667…`, `alpine:3.25.1@sha256:deacde40…`) | `api-production-inspect.json`, `api-production-docker-manifest.json`, `api-production-oci-index.json`, `api-production-build-metadata.json`, `api-production.tar.sha256`, frozen `Dockerfile` |
| Provenance | `GIT_REVISION=7f76bd1bdfc1291b84298e7466f9a8b8469c921b`; `build-info.json` `git_revision` matches, `source_fingerprint=sha256:6c3c04dd782f8a40b3156e087b71bab882389398fecf078d28f461f165eb5a56` (449 files), `version=unknown` (root manifest declares none); image `/app/dist` has 1741 files, build-info SHA-256 `b0408078…` matches the recorded build-info | `api-production-build-info.json`, `api-builder-build-info.json`, `contract-artifact-verification.txt` |
| Migration inventory | Source 70 files match the ordered 70-entry ledger; 69 published baseline digests 69/69 OK; production-image `dist/migration-cli.js` applied 70 migrations, status `ready=true applied=70 pending=[] release=7f76bd1b…`, ordered ledger identical to the frozen 70-entry ledger | `migration-inventory-verification.txt`, `api-smoke-ordered-ledger.tsv`, `api-smoke-migration-status.json`, `api-smoke-migrate.log` |
| Contract artifacts | 12 accepted contract files 12/12 OK; production image contains `/app/packages/contracts/dist` with 40 compiled files; builder compiles contracts before the API build | `contract-artifact-verification.txt`, frozen `Dockerfile` |
| Dependency and artifact integrity | Builder installed lock 675 entries, 936 manifests (0 parse errors), 10 native files, 47 symlinks; production installed lock 320 entries, 373 manifests (0 parse errors), 10 native files, 21 symlinks; prior-package runtime reconciliation 320/320 unchanged paths; web package 1523 files, 65 manifests (0 parse errors), 2 native files, 0 packaged symlinks; packaged files hash receipt verifies; web standalone tar `66705127…` verifies | `api-builder-installed-lock.json`, `api-production-installed-lock.json`, `*-manifest-inventory.json`, `api-production-prior-package-reconciliation.txt`, `web-packaged-files.sha256`, `web-symlink-containment.txt`, `web-standalone.tar.sha256` |
| Web build artifact | Host Node 24.20.0/npm 11.19.0 on Linux x86_64, offline `npm ci --ignore-scripts`, Next.js 16.5.2 build exit 0; packaged standalone served `/login` HTTP 200 (prerendered), served static JS byte-identical to packaged file, `sharp 0.35.6` PNG probe passed; smoke exit 0, worktree dependencies restored | `web-build.log`, `web-build.exit`, `web-package-source.txt`, `web-smoke-login-headers.txt`, `web-smoke-sharp.json`, `web-smoke.exit`, `web-package-source.txt`, `package-and-smoke-web.bash` |
| API smoke | Production image: guarded ordered migrations applied (direct session), `/v1/health` 200 with matching revision/source fingerprint, Redis client PING, bcrypt native probe, UID/GID 1000, no npm/npx/yarn/corepack; smoke exit 0, cleanup exit 0, owned containers/network absent | `api-smoke-health.json`, `api-smoke-runtime.txt`, `api-smoke-bcrypt.txt`, `api-smoke-node-redis.txt`, `api-smoke-command.log`, `api-smoke-cleanup.log` |
| SBOM and scans | Trivy 0.77.0, digest-pinned, offline against DB snapshot `2026-12-23T07:13:21Z` (layer/tar digests checked): builder 41 rows (26 HIGH, 12 MEDIUM, 3 LOW; alpine 12 + node-pkg 29) and CycloneDX 1.7 SBOM 848 components; production 0 rows and SBOM 343 components; web rootfs 0 rows and SBOM 18 components | `*-trivy.json`, `*-sbom.cdx.json`, `*-vulnerabilities.tsv`, `coverage-summary.jsonl`, `trivy-db.sha256`, `scanner-inputs.txt`, `scan-artifact.bash` |
| Prior package reconciliation | Builder scan vs accepted pre-R1 artifact scan: 39 matching rows, 1 prior-only (`CVE-2026-144291` glob 13.0.6 MEDIUM), 2 builder-only (`CVE-2026-127109` promzard 3.0.1 HIGH; `CVE-2026-144684` postcss-selector-parser 7.1.6 MEDIUM); not a reachability claim | `api-builder-prior-scan-reconciliation.txt` |
| Secret scan | `pattern_match_count=0`, grep exit 1 (clean), `env_key_pem_file_count=0`; exclusions: self, command-literal smoke scripts, vendored `node_modules` bytes covered by the packaged-files receipt and manifest | `secret-scan.txt`, `secret-scan.sh` |

**Coverage boundaries disclosed by the evidence (not waived):** builder-stage image carries 41 advisory rows in build/dev packages (including the Node base image's busybox 1.38.0-r9 and dev tooling such as glob/minimatch/tar/promzard); the production runtime image and web rootfs scans returned zero rows. Manifest identity coverage gaps: manifests with no name/version — builder 110, production 50, web 47; Next compiled directories — builder 0, production 0, web 51; native files — builder 10, production 10, web 2. The web artifact was built on the host Node 24.20.0 (not a container image) with a synthetic loopback API URL. `build-info.version` is `unknown`. Trivy advisory coverage is OS/language-package coverage at a dated snapshot, not a complete native, bundled-code or reachability inventory. `api-builder` and `api-production` images remain on the local Docker host for review; no registry publication occurred.

### 3.2 Independent acceptance — Package 2: PENDING

The same independent reviewer `/root/independent_review` produced three raw Package 2 receipts on 24 December 2026 — `package2-context.txt` (SHA-256 `e3eb67c2337f32ff2b6c5961f06783a4ad5607aee0009dde3ddb1c59cc0617d5`), `package2-builder-web.txt` (SHA-256 `5ced20320603e4bd834fe9c488696f8bfc88801df6a3b264d5e51fe4c365bd0e`) and `package2-runtime-identity.txt` (SHA-256 `6f310b43fc829d7ded00dfb6f4cb28b6c8ac7ae19d7975bab0e06ea5de5358e7`) — but `REVIEW.md` records a verdict for Package 1 only and contains **no Package 2 verdict**. Package 2 is therefore **PENDING** independent acceptance. No final acceptance is declared.

### 3.3 Bounded reviewer handoff (Package 2)

- **Candidate:** frozen application revision `7f76bd1bdfc1291b84298e7466f9a8b8469c921b`, tree `d2da3c7cff2afafee0f25fef8c740020684a9f1e`; campaign branch `integration/continuation-20261201` at the evidence commit for this record. Worktrees to treat as read-only: campaign, `gym-saas-artifact-assurance-7f76bd1b` (clean, detached at `7f76bd1b`), `gym-saas-integrated-verification-7f76bd1b` (clean at harness-only `304ca5d0…`), `gym-saas-independent-review-7f76bd1b`.
- **Sealed manifest:** `SHA256SUMS` in the Package 2 evidence directory, SHA-256 `1d6719a6642a27c24d96b220b5ddd18fe4f795c0b257c167d085b3bde7d6fbe1`, 3193 entries. Require `sha256sum --strict --check SHA256SUMS` OK before, during and after review; also verify the per-artifact sidecars (`api-builder.tar.sha256`, `api-production.tar.sha256`, `web-standalone.tar.sha256`, `web-packaged-files.sha256`, `trivy-db.sha256`, `frozen-context.sha256`, `recipe-context.sha256`, `build-inputs.sha256`) and `secret-scan.txt` (`pattern_match_count=0`).
- **Expected identities:** builder image `sha256:6cedfe2e…`; production image `sha256:d3c1e4b0…`, manifest `sha256:207e8a9e…`, config `sha256:5752b726…`; web archive `66705127…`; build-info fingerprint `sha256:6c3c04dd…` (449 files); production and web vulnerability rows 0; builder rows 41 (26 HIGH / 12 MEDIUM / 3 LOW); SBOM components 848 / 343 / 18; production installed lock 320 entries and prior-package reconciliation 320/320; migration ledger 70 entries matching the frozen ledger; contracts 12/12 source and 40 compiled files in the production image.
- **Review scope:** read-only evidence audit and independent reconciliation of identities, checksums, outcomes and coverage boundaries. Do not rebuild or modify the candidate. If any replay is performed, use only a disposable copy of the sealed evidence and your own temp directories; do not edit, rebuild or delete anything in the candidate worktrees.
- **Reviewer record:** write the Package 2 verdict and reviewer identity separately (for example a new `package2-review.md` alongside `REVIEW.md`), then the owner can accept or reject. Package 2 remains **IMPLEMENTED AND LOCALLY VERIFIED — INDEPENDENT ACCEPTANCE PENDING** until that record exists.

## 4. Failed, blocked or unverified requirements

| Item | Disposition | Evidence |
| --- | --- | --- |
| Earlier verification attempts | Retained, superseded by exit-0 reruns: initial api-http (15 failed after watchdog timeout), shared-jest and dedicated-jest (exit 124), web-jest/typecheck/lint (exit 124), PT first attempt (exit 3), F-25 first retry (1 test exceeded 5 s Jest default) | `postgres-exits.tsv`, `frontend-exits.tsv`, `opt-in-exits.tsv`, `resume-20261224/exits.tsv`, `resume-20261224/refresh-rotation.stderr` |
| Hosted CI / PR #65 | UNVERIFIED; not executed and not authorized. PR #65 remains open/unmerged | — |
| Browser replay, historical finance, 137 opt-in carry-forward | Carried forward from accepted evidence; not re-executed | `case-reconciliation.tsv` |
| Full hermetic default suite | Not re-executed in this package; the executed integrated matrix is recorded in `case-reconciliation.tsv` (accepted bounded regression evidence reused where unchanged) | `case-reconciliation.tsv` |
| F-25 publication | HOLD remains | `resume-20261224/f25-focused.json`, `REVIEW.md` |
| Production artifact/deployment assurance | UNVERIFIED; local images only, no registry publication or deployment. Production artifact assurance is distinct from this local scope | `execution-recipe.txt` |
| Artifact coverage boundaries | Manifest name/version gaps, Next compiled directories, native binaries and dated Trivy snapshot limit completeness; not waived | `coverage-summary.jsonl`, `package2-builder-web.txt` |
| Production migration/rollback evidence | Orphan prevalence, DDL lock/validation timing, writer coordination, migration-principal/runner ownership, replica/legacy runner exclusion, deployment sequencing and rollback remain open under D8/PROV-10/PROV-11 | `EXECUTION-STATE.md` WP-05 F-39/F-12 sections |
| Release restrictions | F-46 OPEN · R35 PARTIAL · dependency-security release FAIL · F-25 HOLD · recovery PENDING · pilot/production NO-GO · PR #65 publication/integration restriction · D8/PROV-10/PROV-11 obligations · custody/restoration requirements | Carried forward without waiver |

No new candidate defect was identified in the authorized local scope.

## 5. Evidence references

- Preflight capture: [preflight.txt](preflight.txt), [link-check.txt](link-check.txt)
- Package 1 sealed manifest: [integrated-verification SHA256SUMS](../../../../gym-saas-integrated-verification-7f76bd1b/coverage/integrated-verification/SHA256SUMS) and evidence directory `gym-saas-integrated-verification-7f76bd1b/coverage/integrated-verification/`
- Package 1 independent review: [REVIEW.md](../../../../gym-saas-independent-review-7f76bd1b/coverage/independent-acceptance/REVIEW.md) (Package 1 PASS; Package 2 verdict absent)
- Package 2 sealed manifest: [local-artifact-assurance SHA256SUMS](../../../../gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/SHA256SUMS) and evidence directory `gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/`
- Package 2 verification records added in this pass: [contract-artifact-verification.txt](../../../../gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/contract-artifact-verification.txt), [migration-inventory-verification.txt](../../../../gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/migration-inventory-verification.txt), [secret-scan.txt](../../../../gym-saas-artifact-assurance-7f76bd1b/coverage/local-artifact-assurance-7f76bd1b/secret-scan.txt)
- Prior accepted package seals: [profile combined SHA256SUMS](../../../../gym-saas-wp05-f12-profile-6c5e8019/coverage/wp05-f12-profile/SHA256SUMS), `gym-saas-wp10-shared-eslint-21dcf2eb/coverage/wp10-shared-eslint/SHA256SUMS`, `wp10-f01-evidence-supplement-20261221/SHA256SUMS`, `wp10-r1-custody-793d4bb7/sealed-wp10-r1-ccd59028/SHA256SUMS`

## 6. Roadmap reconciliation and next package

Accepted bounded closures are preserved: WP-02A–WP-02E bounded local work, WP-04B/WP-04D/WP-04E/WP-04F1–F3, WP-04C1A, WP-04C2-P1–P5, WP-04C3 bounded local cutover/reconciliation (WP-04C3 remains OPEN), WP-09, WP-10-R1 and WP-10 dependency packages, SEC-01, SEC-02, SEC-02B, SEC-03A, SEC-03B, SEC-04, SEC-05, SEC-05A, SEC-06, SEC-07, SEC-08, WP-05 F-39/F-12 identifier/F-12 profile local integrations. Outstanding owner/operational items remain: WP-04C1B policy gate (POLICY BLOCKED), WP-04 open items, P0-03B3 roles/grants (owner approval pending), DEF-26 lifecycle (owner-gated), WP-03B token storage (owner-gated), WP-04C3 provider/operational evidence, broader F-12 findings, architecture conformance/maturity report, operational readiness, and the release restrictions above.

**Next executable roadmap package:** the separately authorized read-only deployment ownership and legacy-runner inventory (D8 / PROV-10 / PROV-11) from retained, authorized records — the dependency of the closed F-39/F-12 local integrations before any production authorization. Broader F-12 investigations, WP-05 mapping campaigns, remediation, deployment and production access are not initiated by this package.

## 7. Release restrictions

Pilot **NO-GO** · Production **NO-GO** · dependency-security release **FAIL** · F-46 **OPEN** · R35 **PARTIAL** · F-25 publication **HOLD** · recovery **PENDING** · PR #65 publication/integration restrictions retained · D8 / PROV-10 / PROV-11 obligations retained · off-device custody and restoration requirements retained.
