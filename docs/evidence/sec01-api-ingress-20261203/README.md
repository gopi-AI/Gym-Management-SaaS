# SEC-01 API ingress security remediation

SEC-01 applies two targeted API dependency patches and disables inbound inflation for JSON and URL-encoded forms in the Nest Express bootstrap. F-46 remains **OPEN**, R35 remains **PARTIAL**, and dependency security fails the release condition. Pilot and production are **NO-GO**.

## A. Preflight and preservation

The candidate started at clean campaign commit `0744353069564e3c44e3fe30a4d4dc006cf5a477`, tree `f06cd47bc2e0a629a1d9330068320911fbc21b64`, on `integration/continuation-20261201`. It was zero commits behind and 24 ahead of main. Previous verified source `6370538a09d6591640acc485244253f628f815ed` and its tree `3c4a36c7d86632cce4053e75d3269db457ea24f1` matched. The 5 protected snapshots cover HEAD, tree, status, binary tracked diffs, staged diffs, and untracked paths, modes and content. [Preflight](raw/preflight.txt) · [Before](raw/preservation-before.json) · [After](raw/preservation-after.json)

## B. Advisory ranges and paths

| Advisory | Original resolution and production path | Affected range and fix |
|---|---|---|
| GHSA-27r3-jxmh-p828 / CVE-2026-111181 | `@nestjs/platform-express@10.4.22 → body-parser@1.20.8`. Express 4.22.1 also resolves to the same parser. Global parser wiring runs before auth. | Affected below 1.20.9 on the 1.x line, and 2.0.0 through versions below 2.4.0. Fixed here at 1.20.9. [Maintainer advisory](https://github.com/expressjs/body-parser/security/advisories/GHSA-27r3-jxmh-p828) |
| GHSA-jqcg-44mw-7w3h / CVE-2026-90711 | `@nestjs/platform-express@10.4.22 → express@4.22.1 → proxy-addr@2.0.7`. Exposure depends on the configured trust policy. | Affected from 1.1.0 through versions below 2.0.8. Fixed at 2.0.8. [Maintainer advisory](https://github.com/jshttp/proxy-addr/security/advisories/GHSA-jqcg-44mw-7w3h) |

The reachability statements are inferences from active parser order and the request-IP configuration. The runtime checks exercise ordinary request formats and bounded invalid inputs. Exploitability of an actual deployed release was unverified. [Original reachability analysis](../wp10-dependency-security-20261203/reachability.md)

## C. Exact resolution and integrity

- The existing root `body-parser` override moves from 1.20.8 to 1.20.9. This preserves the override mechanism for the Nest adapter's exact 1.20.4 request and Express's `~1.20.3` range.
- The lock resolves `proxy-addr` 2.0.8 under Express's existing `~2.0.7` range. No additional override is required.
- The two lock records change only version, tarball URL and integrity. The entire remaining lock graph, the web manifest and the contracts manifest compare equal. Both target tarballs matched approved-registry SHA-512 and SHA-1 metadata. Their npm registry signatures verified with the published signing key. Both tarballs lack install lifecycle hooks.
- npm 11.19.0 and Node 24.20.0 completed a clean install with scripts disabled. A second, offline clean production-only install mirrored the root-manifest packaging layout from the production Docker stage and retained both input checksums. Runtime verification used a copied bcrypt 5.1.1 native binary from the same-version local baseline and confirmed its hash and a synthetic hash/verify operation. The SEC-01 checks did not exercise the production Dockerfile's native installer. [Manifest diff](raw/package-manifest.diff) · [Lock diff](raw/package-lock.diff) · [Resolution and signature](raw/registry-and-resolution.txt) · [Production-only tree](raw/production-layout-targeted.stdout)

## D. Body processing policy

The repository API contracts, web request paths, integration client code and webhook contract show no requirement for compressed requests. The built API registers its Nest JSON and URL-encoded parsers after CORS configuration and before route handlers. Both use `inflate: false`, with the same content-type matching, default 100 KiB parser limit, extended form decoding and raw-body capture. A normal form registration passed. Valid compressed JSON and form inputs and an unsupported encoding returned 415. Malformed JSON returned 400, an ordinary JSON body just over 100 KiB returned 413, and health returned 200 after rejection. Stripe verified exact bytes including whitespace. Existing multipart document uploads use the route-specific Multer path, which consumes the request stream without body-parser inflation. The existing upload and authorization checks passed. The change affects inbound parsing. [Gate output](raw/api-gate-loopback.stdout)

## E. Proxy trust

Unset `TRUST_PROXY` leaves Express's default trust disabled. The direct-access gate verified that a client-supplied `X-Forwarded-For` did not reset the login throttle. Login and webhook use request-IP-based throttling. Login also combines the trusted IP and submitted email, while separate MFA and authorization flows use user or tenant identity. The checked-in Dockerfile exposes the API port and does not define a production proxy chain. A proxy deployment still needs approval and verification of an explicit trust boundary, trusted networks or exact hops, forwarded-header normalization, restricted origin access, and expected logging and throttle behavior. No production proxy values were selected. The existing operator-supplied hop/CIDR modes need coverage against that approved topology. [Gate output](raw/api-gate-loopback.stdout)

## F. Verification

| Check | Result |
|---|---|
| Root typecheck and lint | Exit 0 for both |
| Contracts and production backend builds | Exit 0 for both |
| Web typecheck and lint | Exit 0 for both |
| Complete web Jest | 8 suites, 82 tests passed on the unmodified retry. The first run hit two timestamp-sensitive logout fixtures. One of the failures recurred on the baseline. The test generates its expected token from a second `Date.now()` call. No web test changes were made. |
| Production Next build | Exit 0, with 20 static pages generated. Next reported pre-existing frontend lint warnings. |
| Browser | The standalone login page returned 200. The browser suite passed 38 checks, including login, tenant selection and logout. Six authenticated detail-route checks failed and all six failed against the original API checkpoint. Three fault-injection checks were already skipped by the suite. The test harness served the pinned Tabler script locally and rejected other nonlocal browser requests. [Candidate](raw/browser.stdout) · [Baseline](raw/browser-baseline.stdout) · [Failure comparison](raw/browser-comparison.txt) |
| Focused backend | 13 suites, 182 tests passed, including bootstrap, JWT, authorization, tenant context, throttling, cache errors, Stripe and documents |
| Isolated PostgreSQL 16 and Redis 7 | Existing migrations applied to a fresh database. Seven suites, 94 tests passed, covering guard/identity authorization, tenant resource ownership, real member/measurement paths, MFA and Redis counters |
| Existing HTTP gate plus four additions | 115 passed, 0 failures, 0 skips, all 111 original check lines retained in order |

The added gate IDs are `boot-04` (URL form registration), `boot-05` (encoding policy and health), `boot-06` (parser errors and health), and `wh-sec01-01` (Stripe byte fidelity). The candidate gate used the built backend with synthetic credentials, dedicated loopback PostgreSQL/Redis containers and Redis DB 15. Logs include commands, elapsed seconds and exit codes. A preliminary test preload missed TCP ports passed as numeric strings. Recorded browser requests in that run were loopback. The authoritative HTTP gate, the negative control and the browser baseline used the tightened loopback preload. [API and worker bindings](raw/api-gate-bound-addresses.txt) · [Initial observation](raw/initial-browser-bind-audit.txt) [Check inventory comparison](raw/gate-inventory-comparison.txt) · [HTTP results](raw/api-gate-loopback.stdout) · [PostgreSQL results](raw/postgres-regression.stderr) · [Web Jest results](raw/web-jest-retry.stderr)

## G. Defect detection

The dependency checker rejected both original versions when deliberately restored in an in-memory lock copy. Regressions use correctly framed small gzip inputs, ordinary JSON/form fixtures, a local forwarding header and synthetic Stripe signatures. A controlled run temporarily re-enabled parser inflation and disabled Stripe raw-body capture in a scratch-built copy. The encoding assertion failed for valid gzip, the signed-byte assertion failed for an otherwise valid request, and the safe-error/health check remained green. The dependency patches stayed installed and the original build hash was restored. [Control output](raw/negative-http-loopback-validation.stdout) The gate also uses invalid and missing tokens, an untrusted forwarding header against an already-throttled login, cross-tenant IDs, and a scratch-only removal/restoration of the `loyalty:adjust` grant to verify denial followed by restored access. No public exploit or uncontrolled outage was executed. [Version control](raw/lock-delta.txt) · [HTTP results](raw/api-gate-loopback.stdout)

## H. Before/after audit

| Scope | Critical package entries | High | Moderate | Total package entries | Unique advisory IDs |
|---|---:|---:|---:|---:|---:|
| Before, full | 4 | 18 | 11 | 33 | 55 |
| After, full primary | 3 | 14 | 12 | 29 | 53 |
| After, full repeat | 3 | 15 | 14 | 32 | 53 |
| Before, omit-dev | 3 | 8 | 10 | 21 | 47 |
| After, omit-dev | 2 | 6 | 11 | 19 | 45 |
| After, web workspace omit-dev | 2 | 3 | 0 | 5 | 13 |

The full rerun included three additional package-level propagated entries through `tar` and `qs` (`@mapbox/node-pre-gyp`, `body-parser` and `stripe`). The two full candidate outputs agree on the 53 advisory IDs, and the complete lock comparison accounts for every version delta. The first baseline full audit hit an ECONNRESET. A completed retry returned an advisory report. npm advisory exits of 1 are retained. Counts describe the dependency graph at query time, and audit propagation can differ. [Audit summary](raw/audit-comparison.txt) · [Full candidate](raw/audit-after-full.stdout) · [Full repeat](raw/audit-after-full-batched.stdout) · [Production candidate](raw/audit-after-prod.stdout) · [Web production candidate](raw/audit-after-web-prod.stdout)

## I. Targeted advisory dispositions

**GHSA-27r3-jxmh-p828 is remediated and verified in the SEC-01 candidate.** Both Nest adapter and Express use `body-parser@1.20.9`. The target advisory is absent from both full reports and the production-only audit. Indirect `qs` findings remain separately tracked.

**GHSA-jqcg-44mw-7w3h is remediated and verified in the SEC-01 candidate.** Express resolves `proxy-addr@2.0.8` in the installed and production-only layouts. The target advisory is absent from all candidate audits. Deployment proxy trust remains gated.

## J. Adversarial review

The production-only resolution, every target instance and the lock diff were checked independently of audit severity. The same shared lock rebuilt contracts and web, and all 111 original HTTP assertions remained intact. Parser registration retains raw Stripe bytes and standard 400/413/415 error handling. The direct-access trust default and tenant defenses were exercised at HTTP level. Known limitations are the inactive production proxy evidence, artifact and SBOM evidence, and the remaining unrelated dependency paths and pre-existing test timing sensitivity. [Gate output](raw/api-gate-loopback.stdout) · [Registry boundary and digest verification](raw/registry-and-resolution.txt)

## K. Finding and release impact

| Item | Status |
|---|---|
| SEC-01 | **COMPLETE** within the two-advisory scope. Required Jest, build, PostgreSQL and HTTP checks passed. The supplemental browser comparison identified existing failures outside SEC-01. |
| F-46 | **OPEN**. Two targeted API advisory dispositions are remediated within scope. |
| R35 | **PARTIAL**. Target-specific ingress verification and dependency evidence added. |
| Dependency-security fitness function | **PARTIAL**. The HTTP gate and dependency evidence cover SEC-01. Mandatory CI dependency reviews, exceptions, artifact inventories and scan/SBOM controls remain pending. |
| Dependency-security release gate | **FAIL**. Remaining critical and high advisory paths and actual release evidence are open. |
| Pilot and production | **NO-GO**. Existing tenant, integration, proxy topology and release-readiness conditions continue to apply. |

## L. Identities, cleanup and rollback

Verified source commit `4bfff0a631e57ed600f52027e85968fb152a0d46`, tree `30092bab9e093678627f63aeac9808ceb0c7d9cc`. The documentation checkpoint follows that source commit. Only campaign source, dependency/test files and SEC-01 evidence were changed. The runtime gate removed its own synthetic database and storage and cleared Redis DB 15. Remaining scratch infrastructure and the disposable checkout were reserved for closeout cleanup. [Source identity](raw/verified-source.txt)

Rollback for investigation means reverting the source commit in an isolated checkout and rebuilding its original lock. Restoring the prior packages reintroduces the parser-availability and client-IP risks. A release rollback to those versions needs effective compensating ingress and trust controls with verified coverage. Without verified coverage, keep the affected release withheld or isolate ingress. Rollback needs no schema change.

## M. Remaining risks and owner decisions

Approve the actual proxy and origin-access topology and validate the trust boundary with deployment evidence. Obtain the actual release images and frontend artifact with platform-specific inventories, provenance, scans and SBOMs. The local build and production-layout npm install do not establish the identity or behavior of an actual deployed release. Confirm any external client compatibility requirement before revisiting inbound compression. Frontend Next.js and sharp exposure remains conditional on release deployment and native processing paths. Other WP-10 packages remain queued separately.

## N. Next bounded package

Recommend **SEC-02 before P0-03**. The isolated web workspace's production audit still reports 2 critical and 3 high package entries, including Next.js and sharp. Resolve and verify the scoped frontend versions and actual artifact paths under separate authorization. P0-03 migration replay remains queued. [Web production audit](raw/audit-after-web-prod.stdout) · [WP-10 sequencing](../wp10-dependency-security-20261203/remediation-and-fitness.md)
