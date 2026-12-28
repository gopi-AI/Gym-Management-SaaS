# SEC-05A campaign integration — 16 December 2026

**Status: INTEGRATED — BOUNDED LOCAL FAST-FORWARD. SEC-05A remains CLOSED — BOUNDED LOCAL SCOPE.** [MEASURED]

## Authorization and scope

Under owner authorization of 16 December 2026, accepted SEC-05A closure `4b40f7cecef92630bc055922c8e01a66e7759e46` (tree `805a27bd4dff945e1a6444c94e86c45b8d51ffe3`) was fast-forwarded locally onto `integration/continuation-20261201` from baseline `ef3bcd102afcf0e0e674862ca198f4f3028cd4eb`. Integration was fast-forward only: no rebase, cherry-pick, conflict resolution or source changes. No schema/migration changes, unrelated refactoring, remote push, main merge, production access or deployment occurred.

## Preflight and integrity

- Candidate worktree `/home/cyberbeast/Projects/gym-saas-sec05a-patches-ef3bcd10` was clean at closure `4b40f7ce`; integration worktree `/home/cyberbeast/Projects/gym-saas-campaign-active-20261215` was clean at `ef3bcd10`. Linear ancestry confirmed: merge-base `ef3bcd10`; `2df6bdcd`, `13c2e1cc` and `3dc5a387` are ancestors; four SEC-05A commits follow baseline (implementation `b5156402`, evidence `882b35d1`, independent review `0945106a`, closure `4b40f7ce`).
- Sealed manifest `docs/evidence/sec05a-patches-20261216/reviewed-inputs.sha256` (SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189`, 76 entries) verified 76/76 OK with exit 0 from the candidate worktree. Published migrations 68/68 verified with exit 0 and digest `a159e1da40a0ea8807d041b3d885f2f3d8037d6c22507aeae3ce77de42c8cf0e`.
- Protected five worktrees matched the recorded fingerprint: pretty `b2db7ce3092a595be70b97b0c397176baa6b7614847ef8f41f76134a1f04b4e5`, canonical `e22518f335b7d2c28533b5540dc34e55f9a0460bdb9bfd8b9479586aaa5036ce`. The original WP-04C3 worktree remained unchanged at `47dbd88f`; SEC-02B worktree at `b6579f0a`; SEC-03B worktree at `73181fc0`; SEC-04 worktree at `7c01d6ce`; SEC-05 worktree at `2df6bdcd`. [Integrity receipt](raw/integrity.txt)

## Mandatory package gates before fast-forward

Reused sealed SEC-05A evidence; no package gate was repeated during integration:

| Gate | Result | Evidence |
| --- | --- | --- |
| Dependency delta, provenance and install | Existing root override changed `cross-spawn 7.1.0 → 7.1.1`; lock delta only `node_modules/cross-spawn` plus root lock name metadata; clean `npm ci` exit 0 (989 packages; single hoisted `cross-spawn@7.1.1`); `npm audit signatures` exit 0 (987 verified signatures, 132 attestations) | [Lock diff](../sec05a-patches-20261216/raw/lock-diff-summary.txt) · [Install](../sec05a-patches-20261216/raw/npm-ci.log) · [Tree](../sec05a-patches-20261216/raw/dependency-tree.txt) · [Signatures](../sec05a-patches-20261216/raw/audit-signatures.log) |
| Typecheck, lint, builds | Root/web typecheck and lint exit 0; contracts/backend builds exit 0 (build-info source fingerprint `ffebfb3f…`, 445 files, revision `b51564027004`) | [Checks](../sec05a-patches-20261216/raw/checks-summary.txt) · [Builds](../sec05a-patches-20261216/raw/builds-summary.txt) |
| Dependency behavior probe | Baseline `7.1.0` vs candidate `7.1.1` identical POSIX subprocess, shell, shebang, async spawn and TypeORM CLI `0.3.31`; Windows paths UNVERIFIED | [Comparison](../sec05a-patches-20261216/raw/probe-comparison.txt) |
| Full backend hermetic Jest | Exit 0; suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770 total; first canonical run hit two 5 s timeout suites under host load, preserved, individual replay 2 suites/29 tests pass, canonical re-run green | [Log](../sec05a-patches-20261216/raw/backend-hermetic-jest.log) · [Run](../sec05a-patches-20261216/raw/backend-hermetic-jest-run.txt) |
| Web unit, build, standalone smoke | Web unit 9 suites/83 tests; Next 16.5.2 production build exit 0 (19/19 static pages); standalone smoke PASS (`cross-spawn=7.1.1`) | [Unit](../sec05a-patches-20261216/raw/web-unit.log) · [Build](../sec05a-patches-20261216/raw/web-build.log) · [Smoke](../sec05a-patches-20261216/raw/runtime/standalone-smoke/standalone-smoke.txt) |
| Compiled HTTP gate | Exit 0; 147/147 checks (0 failed, 0 skipped); inventory hash unchanged `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`; Redis db15 0 before/after | [Run](../sec05a-patches-20261216/raw/gate-run.txt) · [Gate](../sec05a-patches-20261216/raw/runtime/gate/gate.txt) |
| Browser regression | Reused accepted SEC-05 evidence without a new run: 39 passed/6 failed/3 skipped, identities equal accepted SEC-02B evidence; cross-spawn unchanged in browser/API runtime path | [Baseline log](../sec05-patches-20261216/raw/runtime/browser/browser.log) · [Baseline reconciliation](../sec05-patches-20261216/raw/browser-reconciliation.txt) |
| Security audits | Exit full 1/production 1/web production 0: full 45 (37 moderate/8 high/0 critical) vs baseline 46, production 15 (13/2/0) vs baseline 17, web production 0 (0/0/0) vs baseline 1; `GHSA-w3gc-668g-rf8f` absent from all three; `cross-spawn` and `foreground-child` removed | [Comparison](../sec05a-patches-20261216/raw/audit-comparison.txt) · [Full](../sec05a-patches-20261216/raw/audit-full.json) · [Production](../sec05a-patches-20261216/raw/audit-production.json) · [Web production](../sec05a-patches-20261216/raw/audit-web-production.json) |
| Independent review | PASS recorded at `0945106a`; manifest 76/76 OK before/mid/after; probe, targeted hermetic (4 suites/49 tests) and compiled 147-check gate replays passed | [Independent review](../sec05a-patches-20261216/independent-review.md) |

## Integration action and preserved dispositions

- `git merge --ff-only 4b40f7cecef92630bc055922c8e01a66e7759e46` exited 0 and advanced `integration/continuation-20261201` to closure commit `4b40f7ce` (tree `805a27bd4dff945e1a6444c94e86c45b8d51ffe3`). This integration documentation and evidence commit follows; no source change was made.
- SEC-05A remains **CLOSED — BOUNDED LOCAL SCOPE**. F-46 remains OPEN, R35 remains PARTIAL, and dependency-security release remains FAIL. Three explicit fault-injection browser skips, six historical browser failures, SEC-04 residual upload `fileSize`/`fields`/`parts` limits recorded as a separate security-hardening obligation (not implemented under SEC-05A), Windows cross-spawn paths UNVERIFIED, platform/hosting/artifact UNVERIFIED, preservation off-device storage/custody/independent restoration PENDING and all other campaign obligations carry forward without waiver. Remote CI/PR requirements remain outstanding where local verification cannot satisfy them. Pilot and production remain **NO-GO**.
- Next authorized package: WP-10-proposed **SEC-06 targeted backend serializer and Swagger changes**, authorized for bounded local execution on 16 December 2026.
