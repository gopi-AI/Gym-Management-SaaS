# SEC-02B bounded implementation kickoff — 15 December 2026

**Status: KICKOFF PREPARED — documentation only. No source, dependency, lockfile, test, build, migration or database change was made.** Source and dependency modifications require separate implementation authorization after preservation and the kickoff prerequisites below are satisfied. **Post-closure status (16 December 2026):** SEC-02B is **CLOSED — BOUNDED LOCAL SCOPE** on owner acceptance of independent PASS at `89ef93d234e93da86edbbddb8da0c8d2fb49d18c`; see [SEC-02B evidence](../sec02b-20261216/README.md). This dated kickoff record retains its historical state.

Campaign baseline: `13c2e1cca0b1e395b152ca5b00ad792828322a14` (tree `f1031ba4198b5a1f3cfb8721d0d466b18b8b0e3a`). Authority: owner decision of 15 December 2026 designating SEC-02B as the next engineering priority. Existing approved scope remains [EXECUTION-PLAN §SEC-02B](../../../EXECUTION-PLAN.md) and [SEC-02 evidence](../sec02-web-security-20261203/README.md).

## 1. Current recorded dependency state (read from repository files; no install/build run)

| Item | Recorded current value |
| --- | --- |
| Web framework | `apps/web/package.json`: `"next": "15.5.29"` (exact); lock `node_modules/next@15.5.29`; resolved `@next/env@15.5.29` and `@next/swc-*@15.5.29`; Next engine range `^18.18.0 || ^19.8.0 || >= 20.0.0`; Next peer `react`/`react-dom` `^18.2.0 || 19.0.0-rc… || ^19.0.0` |
| React | `apps/web/package.json`: `react ^18.3.1`, `react-dom ^18.3.1`; locked `react@18.3.1`, `react-dom@18.3.1`; `react-dom` peer `react ^18.3.1` |
| Native image dependency | optional `sharp 0.35.6` in `apps/web/package.json`; locked `sharp@0.35.6` (engine `>=20.9.0`), with locked `@img/sharp-*`/`@img/sharp-libvips-*` platform packages |
| Lint peer | `apps/web/package.json` devDependency `eslint-config-next ^16.3.5` (peer alignment must be rechecked against the target Next line) |
| Node / package manager | `.nvmrc` = `24`; CI `node-version: [24]`; prior measured runtime Node v24.20.0 and npm 11.19.0 in SEC-02 evidence |

These are recorded repository facts only; peer resolution must be rechecked against the selected target before implementation.

## 2. Supported Next.js target and lifecycle status

- Recorded lifecycle status: Next 15 maintenance window ends **31 January 2027** per the existing SEC-02 evidence and plan; SEC-02B must complete before release authorization or that date, whichever comes first.
- Supported target line/version: **NOT ESTABLISHED by this kickoff**. The approved criteria require reconfirming the supported target at kickoff against the official support policy. No live network/provider lookup was performed under this authorization, and no target version may be inferred from package contents. The exact target is an implementation prerequisite/owner confirmation.
- Do not modify `apps/web/package.json` or `package-lock.json` until the target, peer ranges and platform facts are confirmed.

## 3. Exact dependency and lockfile change scope (proposed ceiling)

- Permitted scope after separate authorization: `apps/web/package.json` (`next`, aligned `@next/env`/`@next/swc-*` and traced native assets through lock resolution, optional `sharp` only if required, `eslint-config-next` alignment if required by the selected line) and the root `package-lock.json`; minimal compatibility code changes only if the verified target requires them and are separately authorized.
- Preserve `react`/`react-dom` 18.3.1 unless the chosen supported line requires a peer change and the owner approves it; preserve the separate PostCSS override unless a verified compatibility issue requires a decision; no new dependency or major unrelated upgrade; no schema/migration; no public contract change; no HTTP gate definition modification; no backend/runtime change.
- Record complete lock diff, clean lockfile-based install under Node 24/npm, resolved tree, native optional selection and standalone trace before/after. Recheck advisory ranges/peer metadata at implementation.

## 4. Hosting platform and artifact evidence requirements

The following are required evidence and are **not established in the repository/platform record**; this kickoff does not invent them:

- Actual hosting architecture and OS/libc (Linux/musl/glibc or other), and whether Windows is in scope (the existing Windows `cross-spawn` finding remains a distinct release blocker if selected).
- Exact deployed standalone start command and build output.
- Release artifact digest, native/OS package provenance, installed dependency inventories, container/base-image scan evidence and CycloneDX/SPDX SBOM evidence.
- Direct-origin/CDN configuration and browser resource handling; production proxy-trust/origin-access prerequisites from SEC-01/SEC-02.
- If the real platform/artifact cannot be supplied, record platform/artifact verification as limited/unverified and keep the release gate withheld; do not treat a local Linux artifact as evidence for an untested platform.

## 5. Current protected HTTP verification baseline

- Measured read-only at this baseline with `node scripts/api-gate.js --list-checks`: **147 default checks**, inventory SHA-256 `aea98abff1c202785d0840b95c79a358ced4fc9446de18ccc934e775493f7255`, 0 duplicate identifiers. This matches the accepted 147-definition inventory recorded in WP-04C2-P4-V1/P5b evidence. The gate itself was not executed.
- The opt-in PT acceptance group (39 checks recorded in `p3-11-p3-12-http-20261213`) is separate and is not part of the 147 default baseline. Historical counts `111`/`115` in earlier WP-09/SEC-01/SEC-02 evidence are historical checkpoints, not the current protected baseline.
- Implementation must preserve all **147** default definitions byte-for-byte and in order, run the full compiled gate on isolated PostgreSQL/Redis (all 147 passed, zero failed, zero skipped), and account for any approved new checks separately. Gate/suite evidence from prior checkpoints must not be reused as a fresh run.

## 6. Browser and security regression criteria

- Web unit tests for API client session binding and route behavior; affected backend suites unchanged.
- Build and standalone-start smoke on the confirmed platform; verify App Router rendering, cache policy, empty action/Edge route inventories where intended, healthy image routes and existing cache policy.
- Browser regression: login/logout, unauthorized denial, same-session refresh, tenant switch, direct origin/CDN behavior, displayed data/request binding, cross-tab/reload behavior; preserve absence of cross-tenant side effects.
- Real PostgreSQL/Redis-backed journeys for tenant data and denied mutations under the existing API; full and production-only advisory audits on the approved lock; root and web typecheck/lint; contracts/backend builds; full protected HTTP gate with zero skips. Carry SEC-01/SEC-02 targeted advisory dispositions; F-46 remains open. No assertion weakening, skip or gate-definition modification.

## 7. Rollback and withholding conditions

- Retain the tested predecessor lockfile, image digest and standalone artifact; keep changes in isolated commits; rollback during verification means reverting the isolated commit and reproducing known inputs in a disposable environment.
- A release rollback to an affected artifact requires an owner-approved emergency control with validated coverage; no schema change is planned.
- Withhold or isolate the affected ingress/service when effective protection or platform/artifact provenance cannot be verified. Do not deploy or claim release readiness.
- No remote push, merge to main, production access or deployment is authorized.

## 8. Designated worktree and independent reviewer

- **Designated clean candidate worktree:** `/home/cyberbeast/Projects/gym-saas-wp04c3-reconciliation-9001ed51` — the existing clean reusable verification worktree (branch `codex/wp04c3-conflict-ordering-9001ed51`), currently clean at `3dc5a387`. It must be brought to the approved kickoff baseline by a separately authorized clean local update before implementation; no worktree or branch was modified in this milestone. The active worktree is not clean (it intentionally retains untracked historical trial/preservation evidence) and is not the SEC-02B implementation worktree.
- **Independent reviewer:** a non-authoring reviewer independent of the implementer, with read-only review and its own disposable verification environment. The reviewer identity must be confirmed/designated by the owner; no name or human identity is fabricated here. Prior package evidence records separate non-authoring Claude Code CLI reviewer sessions, not an individual human reviewer.

## 9. Implementation prerequisites (must be satisfied before source/dependency changes)

1. Separate owner implementation authorization for SEC-02B.
2. Confirmed supported Next.js target line/exact version and lifecycle status.
3. Confirmed React/Node/peer compatibility and approved dependency/lockfile scope.
4. Confirmed hosting platform, OS/libc and artifact evidence, or an explicit owner decision to record platform evidence as unverified with the release gate withheld.
5. Confirmed protected HTTP baseline (147) and regression/browser criteria; no approved gate-definition changes unless separately authorized.
6. Confirmed rollback/withholding plan.
7. Clean designated worktree synced to the approved baseline and confirmed independent reviewer.
8. Owner confirms preservation prerequisites (including off-device storage/custody and independent restoration verification) are satisfied for implementation to proceed.

No source, dependency, test, build or platform action is performed by this kickoff.

