# SEC-02 frontend framework and native image dependency security

Performed on 4 December 2026, Asia/Kolkata. The evidence directory uses the owner-specified name.

## A. Preflight and preservation

The campaign started clean on `integration/continuation-20261201` at `4f00ef0d00b483465ba55bd8052eafbc15f3aec7`, tree `a88c6a4412fa3e79a720ce068bd2551636e111aa`, zero behind and 26 ahead of local main. The expected SEC-01 source `4bfff0a631e57ed600f52027e85968fb152a0d46` and tree `30092bab9e093678627f63aeac9808ceb0c7d9cc` matched and are in the campaign's ancestry. The original and four protected sibling worktrees matched the SEC-01 snapshot before work. Preservation compares refs, Git status, staged and unstaged binary diffs, and every nonignored untracked path, mode and content. [Preflight](raw/preflight.txt) · [Before](raw/preservation-before.json) · [After](raw/preservation-after.json)

## B. Advisories and dependency paths

The web workspace directly requested Next.js and the baseline resolved `next@15.5.25`. Its image optimizer resolved optional `sharp@0.35.4`, with the Linux x64 native binding and associated libvips payload in the prior standalone artifact. The registry range check and full and production-only audits identify the following eight targeted advisory IDs. Each is **REMEDIATED** within the verified candidate.

| Advisory | Baseline condition | First patched version on the applicable line |
|---|---|---|
| [GHSA-2464-fhr4-w9xw](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw) | Next image optimizer and vulnerable upstream SVG processing on affected glibc paths | Next 15.5.28 with patched sharp |
| [GHSA-4jqv-mc3x-m676](https://github.com/vercel/next.js/security/advisories/GHSA-4jqv-mc3x-m676) | Next SSG and ISR cache poisoning | Next 15.5.27 |
| [GHSA-mcj8-r9mp-w47p](https://github.com/vercel/next.js/security/advisories/GHSA-mcj8-r9mp-w47p) | Next SSG and ISR cross-user substitution and denial of service | Next 15.5.27 |
| [GHSA-p3m5-59mp-jv5r](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r) | Next App Router Server Actions denial of service | Next 15.5.28 |
| [GHSA-7qx7-33qx-rqx2](https://github.com/vercel/next.js/security/advisories/GHSA-7qx7-33qx-rqx2) | Next image optimizer SVG rejection bypass | Next 15.5.29 |
| [GHSA-f3mh-rxg3-f5g2](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2) | Next Edge response cookie header disclosure | Next 15.5.29 |
| [GHSA-pc58-hwjq-p385](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385) | Next response forwarding can disclose another client's response under certain proxy conditions | Next 15.5.29 |
| [GHSA-wq5f-xc86-pv6w](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w) | sharp bundles affected librsvg on the baseline | sharp 0.35.5, librsvg 2.63.2 |

The registry checked the candidate versions alongside both baselines and the second sharp option. The targeted ranges exclude Next 15.5.29 and both sharp patch candidates. The runtime verification evaluates behavior and artifact contents. Deployment-dependent reachability remains unverified for actual hosting. [Public registry ranges](raw/targeted-registry-advisories.json) · [Existing register](../wp10-dependency-security-20261203/register.md)

## C. Selected versions and rationale

Next `15.5.29` is the selected 15.x backport. React and React DOM 18.3.1 satisfy the release's peer ranges, and Node 24.20.0 satisfies the Next and sharp engine requirements. npm 11.19.0 installed the aligned `@next/env` and platform SWC line. The chosen sharp `0.35.6` is compatible with Next's optional `^0.34.3 || ^0.35.5` range. The web workspace pins 0.35.6 as an optional dependency so a future resolution cannot choose the older alternative. Both sharp candidates support the authorized fix. The preferred 0.35.6 adds image-handling fixes and updates the Linux x64 bundles from libvips 8.18.7/librsvg 2.63.2/libheif 1.23.5 in 0.35.5 to 8.18.8/2.63.4/1.23.7. Signed registry package contents substantiate the versions for both glibc and musl. [Next release](https://github.com/vercel/next.js/releases/tag/v15.5.29) · [sharp 0.35.5](https://sharp.pixelplumbing.com/changelog/v0.35.5/) · [sharp 0.35.6](https://sharp.pixelplumbing.com/changelog/v0.35.6/) · [Native bundle metadata](raw/native-bundles)

## D. Manifest, lock and installation

The manifest pins Next 15.5.29 and adds optional sharp 0.35.6. The lock change aligns the Next family, sharp bindings, platform libvips and WebAssembly records, plus the semver 7.8.5 to 7.8.6 patch required by sharp's `^7.8.6` constraint. No dependency records outside those families and the web workspace entry changed. In particular the SEC-01 parser/proxy and React resolutions remained identical. The npm resolver used the temporary directory basename for the top-level lock name. Verification restored the baseline name and proved complete equality outside the intended records. The initial registry attempt used stale cached metadata and a fresh isolated resolver completed. [Manifest diff](raw/web-manifest.diff)

All 38 changed version records matched public registry tarball digests and registry signatures. The changed packages had no install lifecycle hooks. The clean full install and offline production-only install used the validated shared lock with lifecycle scripts disabled. Focused runtime checks reused the existing local same-version bcrypt binary by digest and tested a synthetic hash/verify operation. SEC-02 evidence does not extend to the production API native installer. [Lock and signatures](raw/lock-and-signatures.txt) · [Lock diff](raw/package-lock.diff) · [Full install](raw/full-ci.run) · [Offline production-only install](raw/production-only-ci.run)

## E. Framework and tenant isolation

The app serves a static shell for the authenticated pages and uses client-side credentials, the auth guard and API requests with the current organization. The synthetic server HTML check contained neither the seeded tenant member nor the session login, even though the shell had shared caching headers. Source and build inventory found no tenant-specific Next route handlers, Server Actions, Edge handlers, server-only tenant reads, or application-defined framework cache directives. Next's static shell and public image cache have a different scope from the in-browser React Query state.

The existing session-generation and tenant-visit identities, query partitioning and QueryClient lifecycle were exercised without changing production auth code. Cases cover stale success/errors, queries and mutation callbacks, both directions of ABA transitions, late refresh and retry, concurrent logout/login, and cross-tab synchronization. Two test sites now compare the outbound Authorization value with the exact seeded token captured at setup, so crossing a one-second boundary cannot create a different expected expiry. This preserves the exact-value security assertion. [Framework review](raw/frontend-framework-static.txt) · [Focused Jest output](raw/wp03a-jest.stderr) · [WP-03A evidence](../wp03a-closure-20261203/README.md)

## F. Image-processing security

Source inventory found no application `next/image` usage or configured optimization sources. The framework default `/_next/image` remains active. The default accepts local sources, has an empty remote allowlist, denies SVG optimization and uses WebP negotiation. The observed config limits response bytes to 50,000,000. The optimizer passes its pixel limit and timeout into sharp. The bundled sharp implementation has a default pixel bound of 268,402,689. No application image setting was changed.

Two small locally generated PNG and JPEG fixtures decoded and resized to 64×32 WebP through the actual optimizer. Benign SVG, text and a disallowed remote host were rejected with 400. Chromium decoded the optimized output as an image subresource on the candidate. The image harness was corrected to stage public fixtures before standalone startup and to load the optimizer response as an image rather than a top-level download. If deployment review confirms the optimizer is unused, the owner can consider restricting its public ingress as a distinct exposure decision. [Runtime probes](raw/image-runtime.stdout) · [Chromium image probe](raw/image-browser.stdout)

## G. Actual candidate artifact

The clean production build emitted the existing Next standalone layout and static assets. The artifact inventory resolved Next 15.5.29, sharp 0.35.6 and the matching traced Linux x64 glibc packages from the standalone entrypoint itself. The executing binary was ELF x86-64 and the runtime was Node 24.20.0 on glibc 2.43. Runtime reported libvips 8.18.8 and sharp 0.35.6. Next tracing omitted the optional full codec-version metadata file. The loaded libvips shared object was byte-matched to the signed, integrity-verified package. Its matching registry manifest establishes the librsvg 2.63.4 and remaining bundled codec versions.

The file index covers the standalone and static build outputs before local test overlays. The verified local launch used `node apps/web/server.js` from the standalone tree and copied standalone static assets. The workspace's general `npm start` script uses `next start`. Its deployment equivalent and the actual hosting platform and command remain unverified. The repository has an API Dockerfile and no identified web container build definition. The x64 musl package inventory is recorded. Its native runtime and other target-platform behavior were unverified locally. [Artifact identity](raw/artifact-identity.txt) · [Traced inventory and library provenance](raw/artifact-inventory.stdout) · [ELF header](raw/native-elf-header.txt)

## H. Build and regression results

| Verification | Measured result |
|---|---|
| Root typecheck and lint | Pass |
| Contracts and production API builds | Pass |
| Web typecheck and lint | Pass |
| Complete web Jest | 8 suites, 82 passed, zero skips |
| WP-03A focused Jest | Existing 45 cases retained, plus 11 existing API refresh cases in the focused run. 56 passed, zero skips |
| Targeted API/auth/tenant tests | 13 suites, 182 passed |
| Scratch PostgreSQL and Redis | 7 suites, 94 passed |
| Web production build | Pass, 20 static pages generated |

No suite or gate checks were added or removed. The ordinary PostgreSQL fixture setup used the committed migration set in disposable instances solely to support the authorized integration checks. The campaign's migration and schema work remains queued. [Build, test and exit-code evidence](raw)

## I. Browser verification and failure dispositions

The existing 47-case suite ran against the candidate. Eleven intercepted WP-03A journeys passed. The remaining 36 full-stack cases had 27 passes, six baseline-equivalent failures and three existing fault-injection skips. No new failures appeared. A separate real Chromium image subresource probe passed. [Comparison](raw/browser-baseline-comparison.txt)

The browser suite used the actual candidate standalone frontend and a separate synthetic PostgreSQL/Redis-backed Nest API for the full-stack cases. Eleven existing WP-03A cases intercepted only their explicitly mocked API calls. Both modes ran in Chromium, with the pinned Tabler package served from a local fixture and other nonlocal requests blocked. The fuller failure-by-failure classification and separate remediation dispositions are recorded with baseline and candidate assertions. The browser release gate remains incomplete. [Browser results](raw/browser.stdout) · [Six historical failures](browser-disposition.md)

## J. HTTP API gate and network isolation

All **115/115** checks passed with zero failures and zero skips. Ordered names and coverage matched SEC-01. The scratch PostgreSQL and Redis publishes bound to loopback. API, worker, browser API and standalone frontend listeners were verified on loopback. The binding guard converts numeric-string ports before listening, rejects nonloopback TCP binds and checks the address on the listening event. Browser health checks and traffic started after the listener and owning process had been checked. The local Redis gate index was empty before and after use. [Gate results](raw/api-gate.stdout) · [Gate listener proof](raw/api-gate-bound-addresses.txt) · [Browser listener proof](raw/browser-listeners.txt)

## K. Advisory inventory reconciliation

| Scope | Unique IDs before | Unique IDs after | Affected package entries before | After |
|---|---:|---:|---:|---:|
| Full | 53 | 45 | 32 | 30 |
| Production | 45 | 37 | 22 | 20 |
| Web production | 13 | 5 | 5 | 3 |

In each scope exactly the eight targeted IDs disappeared and no IDs were introduced. SEC-01's 19 production package entries and the fresh baseline's 22 differ by npm propagation through tar and qs to `@mapbox/node-pre-gyp`, `body-parser` and `stripe`. The before inventory retained the same 45 authoritative production advisory IDs and dependency versions. Package propagation is distinct from direct advisories. The scoped npm inventory and native binary evidence leave OS/package-image and broader native advisory scans for release verification. [Audit comparison](raw/audit-comparison.txt) · [Remaining criticals and propagation](raw/remaining-critical.txt)

## L. Negative controls and adversarial review

The artifact verifier rejected the original standalone artifact containing affected versions, a synthetic duplicate sharp package manifest, and an isolated candidate copy whose correct native binding was removed. The canonical build hashes verified after the controls. A test-only control injected a stale A label into the synthetic B render while keeping B visible. The existing prohibition on A data failed at the exact assertion, and the original 45 WP-03A tests passed with the unmodified fixture behavior. [Tenant control](raw/control-tenant-stale-render.stderr) The ordinary installed and built checks confirm patched runtime versions and exact asset provenance. The remaining critical production package is `cross-spawn` for a Windows batch-file execution path. Next traces a bundled cross-spawn copy. The verified Linux candidate cannot enter that Windows-specific path. The remaining Handlebars criticals are in development tooling. Existing release conditions for unresolved high findings, platform scope, source-map-js and artifact security review remain open. [Control results](raw/artifact-acceptance.stdout) · [Cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

## M. Finding, requirement and release impact

Both targeted SEC-01 dispositions remain **REMEDIATED** within the verified candidate. The eight SEC-02 advisory dispositions are also **REMEDIATED** within scope. **F-46 remains OPEN**, **R35 remains PARTIAL**, the dependency-security fitness function remains **PARTIAL**, and the dependency-security release gate remains **FAIL**. Broader browser regression and release artifact coverage are still incomplete. Pilot and production are **NO-GO**.

## N. Identities and rollback

Verified source commit `3970155b3b9296d5da9ff9a946305c30e10ef042`, tree `730ab97085c784afa1b2e2c6db2c8720b999ebd2`. The documentation checkpoint follows that source commit. Gate scratch storage, database and Redis key cleanup are recorded by the verification commands. The task-owned scratch environment is subject to closeout removal. [Source identity](raw/verified-source.txt)

Reverting the source commit restores the seven framework findings and the native librsvg advisory to the corresponding dependency resolutions. Isolated rollback can reproduce the old behavior for investigation. A production rollback to those versions would need separately verified, owner-approved compensating controls. Keep ingress or the affected release withheld when effective protection cannot be established.

## O. Owner decisions and framework lifecycle

Confirm the hosting architecture, libc and deployed standalone start command. Require the actual release artifact digest, native and OS provenance, inventories, scans and SBOM evidence. The reviewed Linux artifact cannot establish security for a Windows deployment or an untested native platform. Decide the disposition of the six historical browser test/application mismatches and the three unimplemented browser fault-injection cases. Owner prerequisites from SEC-01, including API proxy trust and origin access, carry forward.

**SEC-02B** is a separately authorized migration to a supported Next.js release. Complete it before release authorization or the end of the Next 15 maintenance window on **31 January 2027**, whichever comes first. At kickoff, recheck release support, lock and peer compatibility, cache and request changes, native tracing, the 115-check gate and actual hosting artifact. [Next support policy](https://nextjs.org/support-policy)

**Post-closure status (16 December 2026):** SEC-02B is **CLOSED — BOUNDED LOCAL SCOPE** on owner acceptance of independent PASS at `89ef93d234e93da86edbbddb8da0c8d2fb49d18c` (Next 16.5.2 / React 19.3.1), with evidence at [SEC-02B evidence](../sec02b-20261216/README.md). This dated report retains its measured historical state; F-46 remains OPEN, R35 PARTIAL, dependency-security release FAIL, and browser failures/skips and platform/artifact/custody/restoration obligations carry forward without waiver. Pilot and production remain **NO-GO**.

## P. Next bounded work

Recommend **P0-03 migration replay and schema discipline** next under separate authorization. The candidate removed the identified critical web dependency exposure on the verified Linux runtime. The residual Windows-specific finding is a release blocker if Windows is selected. Platform, browser and dependency release gates stay open, and other SEC packages remain queued.
