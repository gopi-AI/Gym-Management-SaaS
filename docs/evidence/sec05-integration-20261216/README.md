# SEC-05 campaign integration — 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD. SEC-05 remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]

## Authorization and scope

Under owner authorization of 16 December 2026, accepted SEC-05 closure `2df6bdcd53ba0ca55b48a8d8707a45bd47dba3a2` (tree `95d92e5d77868bb0360c19ce44cf0e93e4699669`) was fast-forwarded locally onto `integration/continuation-20261201` from baseline `2e9c91646935df17e6d8fc34fc53462b5f151924`. Integration was fast-forward only: no rebase, cherry-pick, conflict resolution or source changes. No schema/migration changes, unrelated refactoring, remote push, main merge, production access or deployment occurred.

## Preflight and integrity

- Candidate worktree `/home/cyberbeast/Projects/gym-saas-sec05-patches-2e9c9164` was clean at closure `2df6bdcd`; integration worktree `/home/cyberbeast/Projects/gym-saas-campaign-active-20261215` was clean at `2e9c9164`. Linear ancestry confirmed: merge-base `2e9c9164`; `2e9c9164`, `feeb80a1`, `73181fc0`, `7c01d6ce`, `13c2e1cc` and `3dc5a387` are ancestors; four SEC-05 commits follow baseline (implementation `7a54a9af`, evidence `602f4ec5`, independent review `7543a728`, closure `2df6bdcd`).
- Sealed manifest `docs/evidence/sec05-patches-20261216/reviewed-inputs.sha256` (SHA-256 `0e934abab45301bb13d8ac33d30694a9283c1b52a97e427d8bae2fdb2a87449d`, 111 entries) verified 111/111 OK with exit 0. Published migrations 68/68 verified with exit 0 and digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`.
- Protected five worktrees matched the recorded fingerprint: pretty `b2db7ce3092a595be70b97b0c397176baa6b7614847ef8f41f76134a1f04b4e5`, canonical `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce`. The original WP-04C3 worktree remained unchanged at `47dbd88f`; SEC-02B worktree at `b6579f0a`; SEC-03B worktree at `73181fc0`; SEC-04 worktree at `7c01d6ce`. [Integrity receipt](raw/integrity.txt)

## Mandatory package gates before fast-forward

Reused sealed SEC-05 evidence; no package gate was repeated during integration:

| Gate | Result | Evidence |
| --- | --- | --- |
| Dependency delta, provenance and install | Exact overrides for `handlebars 4.7.10`, `cross-spawn 7.1.0`, `source-map-js 1.2.2`, `ws 8.23.0`, `zod 4.6.6`; lock version delta only those five entries (no added/removed packages); clean `npm ci` exit 0 (989 packages; single hoisted copies); `npm audit signatures` exit 0 (987 verified signatures, 132 attestations) | [Lock diff](../sec05-patches-20261216/raw/lock-diff-summary.txt) · [Install](../sec05-patches-20261216/raw/npm-ci.log) · [Tree](../sec05-patches-20261216/raw/dependency-tree.txt) · [Signatures](../sec05-patches-20261216/raw/audit-signatures.log) |
| Typecheck, lint, builds | Root/web typecheck and lint exit 0; contracts/backend builds exit 0 (build-info source fingerprint `4a617ce3…`, 445 files, revision `7a54a9af1223`) | [Checks](../sec05-patches-20261216/raw/checks-summary.txt) · [Builds](../sec05-patches-20261216/raw/builds-summary.txt) |
| Dependency behavior probes | Baseline vs candidate PASS for handlebars template/config generation, cross-spawn POSIX execution, source-map-js/PostCSS maps with offset guard, ws WebSocket events, zod validation and size gate | [Comparison](../sec05-patches-20261216/raw/probe-comparison.txt) |
| Full backend hermetic Jest | Exit 0; suites 161 passed/40 skipped/201 total; tests 2095 passed/675 skipped/2770 total; includes app.boot and api-gate specs | [Log](../sec05-patches-20261216/raw/backend-hermetic-jest.log) |
| Web unit, build, standalone smoke | Web unit 9 suites/83 tests; Next 16.5.2 production build exit 0 (19/19 static pages); standalone smoke PASS (source-map-js 1.2.2, no runtime standalone copy) | [Unit](../sec05-patches-20261216/raw/web-unit.log) · [Build](../sec05-patches-20261216/raw/web-build.log) · [Smoke](../sec05-patches-20261216/raw/runtime/standalone-smoke/standalone-smoke.txt) |
| Compiled HTTP gate | Exit 0; 147/147 checks (0 failed, 0 skipped); inventory hash unchanged `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; Redis db15 0 before/after | [Run](../sec05-patches-20261216/raw/gate-run.txt) · [Gate](../sec05-patches-20261216/raw/runtime/gate/gate.txt) |
| Real-PG/Redis browser regression | 48 tests: 39 passed/6 failed/3 skipped (3.3 m), all identities equal accepted SEC-02B evidence; migration exit 0, API healthy, frontend login 200, clean cleanup | [Run](../sec05-patches-20261216/raw/browser-run.txt) · [Reconciliation](../sec05-patches-20261216/raw/browser-reconciliation.txt) |
| Security audits | Exit 1 each: full 46 (37 moderate/9 high/0 critical), production 17 (13/4/0; `foreground-child` high propagated via residual cross-spawn), web production 1 (0/1/0); fixed target IDs absent; residual high `GHSA-w3gc-668g-rf8f` present as disclosed | [Comparison](../sec05-patches-20261216/raw/audit-comparison.txt) · [Full](../sec05-patches-20261216/raw/audit-full.json) · [Production](../sec05-patches-20261216/raw/audit-production.json) · [Web production](../sec05-patches-20261216/raw/audit-web-production.json) |
| Independent review | PASS recorded at `7543a728`; manifest 111/111 OK before/mid/after; probes, targeted hermetic, web unit and compiled 147-check gate replays passed | [Independent review](../sec05-patches-20261216/independent-review.md) |

## Integration action and preserved dispositions

- `git merge --ff-only 2df6bdcd53ba0ca55b48a8d8707a45bd47dba3a2` exited 0 and advanced `integration/continuation-20261201` to closure commit `2df6bdcd` (tree `95d92e5d77868bb0360c19ce44cf0e93e4699669`). This integration documentation and evidence commit follows; no source change was made.
- SEC-05 remains **CLOSED — BOUNDED LOCAL SCOPE**. F-46 remains OPEN, R35 remains PARTIAL, and dependency-security release remains FAIL. Three explicit fault-injection browser skips, six historical browser failures, residual cross-spawn high `GHSA-w3gc-668g-rf8f` at approved 7.1.0, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation (not implemented under SEC-05), platform/hosting/artifact UNVERIFIED, preservation off-device storage/custody/independent restoration PENDING and all other campaign obligations carry forward without waiver. Remote CI/PR requirements remain outstanding where local verification cannot satisfy them. Pilot and production remain **NO-GO**.
- Next eligible engineering package: WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, subject to separate owner authorization.
