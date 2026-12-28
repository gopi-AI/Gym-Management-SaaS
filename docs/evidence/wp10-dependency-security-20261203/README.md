# WP-10 production dependency security assessment

3 December 2026 (Asia/Kolkata). **Assessment complete. F-46 remains open. Pilot and production are NO-GO.**

## A. Executive security assessment

The shipped API design gives unauthenticated requests access to the affected compressed-body parser before authorization. This is an unacceptable shared-service availability exposure. Patch API ingress first. Proxy address handling and Next's native image processor both have conditional critical runtime exposure. The historical local standalone artifact contains the affected Next.js and sharp releases plus a glibc Linux native binding. Verify and patch the web release artifact in a separate package. No active exploitation or compromise was established. [Reachability evidence](reachability.md) · [Disposition register](register.md)

## B. Baseline identity and dependency topology

**MEASURED.** Branch `integration/continuation-20261201` started clean at `ac88848904e5ea39a2fd2d80825f7cc8cc136dfb`, Git tree `5e403db014e8d8e5c4f9d61535f216a6936270ac`, zero behind and 23 ahead of local `main`. The verified source commit is `6370538a09d6591640acc485244253f628f815ed`, tree `3c4a36c7d86632cce4053e75d3269db457ea24f1`. There was no source-versus-checkpoint difference outside `docs/`. [Preflight](preflight.txt) · [SHA256 inputs](input-sha256.txt)

Node `v24.20.0`, npm `11.19.0`, Linux x64. The repository declares Node major 24 in `.nvmrc`, CI and Docker, with no separate package-manager version pin. All 1,076 external lock entries resolve from the configured HTTPS public npm registry and carry integrity metadata. The root v3 lock contains two linked local workspaces and their definitions. No independent lock, private registry configuration, package-manager alternative or npm credential file was found. No secret or environment contents were collected. [Artifact and registry census](artifact-census.txt)

| Component | Installation and delivery |
|---|---|
| API | Root NestJS app. Express, TypeORM/PostgreSQL, Redis, Stripe and S3 integration install from the root lock. `dist/main.js` is the API container entry point. |
| Web | `apps/web` is an npm workspace under the same lock. Next.js App Router produces traced Node server files and browser chunks. Its dependencies include React, React Query, Tabler and Bootstrap. Web serving and publishing are not defined in the API Dockerfile. |
| Shared contracts | `packages/contracts` is a linked workspace with TypeScript build and prepare script. Its declared production roots are class-validator and class-transformer. Its compiled output is copied by the API Dockerfile. |
| Build, dev and test | Root Jest/ts-jest, ESLint and TypeScript. Workspace-specific ESLint/Next, Jest/jsdom, Testing Library and Playwright. CI uses the shared install for API, web and PostgreSQL/Redis integration. Dev-only paths still enter the build and review environment. |

## C. Historical versus current audit

The independent 2 December report described the npm tally of 32 entries as advisories. It is kept as historical evidence. npm's current report counts package-name entries, including transitive meta-vulnerabilities. Comparing that field yields one additional entry overall, two additional high entries and one fewer moderate entry. The advisory feed changed over time and the historical per-ID result was unavailable for a precise advisory delta. The 1,080 npm dependency denominator is the shared virtual inventory excluding the root, and it is identical in the full and omit-dev metadata. Guarded bulk query scope was measured separately. [Current full output](raw/audit-full-retry.stdout.json) · [Production output](raw/audit-production.stdout.json)

| Count basis | Scope | Critical | High | Moderate | Total |
|---|---|---:|---:|---:|---:|
| Historical npm tally as reported | Full | 4 | 17 | 11 | 32 |
| Current npm affected package entries, including propagated entries | Full | 4 | 19 | 10 | 33 |
| Current npm affected package entries, including propagated entries | Omit dev | 3 | 8 | 10 | 21 |
| Current GHSAs matched by exact version, deduplicated | Full | 5 | 34 | 16 | 55 |
| Current GHSAs matched by exact version on production dependency paths | Omit dev | 3 | 29 | 15 | 47 |

## D. Full versus production inventory

**MEASURED.** The full bulk response returned 61 range records, which collapse to 55 advisories across 17 directly affected package names and 22 locked physical locations. The production query returned 50 range records, which collapse to 47 advisories across 14 directly affected package names and 15 production physical locations. All affected locked versions were present in local installed metadata. npm package entries contain 16 additional meta-vulnerable package names in full and seven in production. The report includes 41 and 22 unique physical node paths respectively when propagated entries are included. The advisory-to-location counts are 68 full and 50 production. The path supplement records representative shortest routes from each direct dependency plus all incoming dependency edges and complete graphs to reconstruct alternate routes without counting them as unique advisories.

The full logical graph has 1,081 nodes including the root. The installed graph has 1,015. Every lock-only path (66) is flagged optional. There are zero version mismatches at shared paths and zero installed-only paths. Native selection varies by deployment. The full and omit-dev versions of `npm ls --all --json` exited 0 on both actual and lock-backed views. [Full listing](raw/ls-full.stdout.json) · [Omit-dev listing](raw/ls-production.stdout.json) · [Installed graph](installed-graph.json) · [Locked graph](lock-graph.json) · [Inventory counts](inventory-summary.txt) · [Path crosswalk](advisory-paths.json)

| Component | npm full / omit-dev selector totals | GHSAs along rooted full / production dependency paths |
|---|---:|---:|
| API | 27 / 20 | 44 / 38 |
| Web | 14 / 5 | 17 / 9 |
| Contracts | 8 / 2 | 9 / 0 |

The package selectors are diagnostic and overlap in the hoisted graph. For example, contracts' omit-dev selector still reports cross-spawn and brace-expansion from the shared lock. The traced contracts production roots reach neither. Rooted graph counts are component exposure candidates and can overlap across components. The root bulk audit and graph cover all workspaces. The scoped commands are retained with timestamps, stderr and exit codes. [Audit evidence](raw/)

Successful vulnerability reports exited 1 with structured advisory metadata. The first full attempt was stopped by a conservative outbound guard that failed to recognize nested public workspace-tooling locations and npm aliases. Inputs were reviewed and the corrected public-only allowlist produced a successful full audit. Three 80-second selector attempts timed out and longer retries completed. The two direct guarded registry bulk responses independently corroborate the deduplicated results. This npm version's audit used the bulk endpoint with public package names and versions and packument lookups for public packages. Local workspace metadata was excluded. The full POST was at 12:46:18 UTC and production POST at 12:45:43 UTC. Command wrappers record start/end and stderr for each invocation. The npm cache and temporary probe files were isolated under the campaign scratch directory. [Registry guard](registry-guard.cjs.txt) · [Full bulk](raw/bulk-full.stdout.json) · [Production bulk](raw/bulk-production.stdout.json)

## E and F. Register and application exposure

The 55-row register includes identifiers, versions, severity, published CVSS when available, ranges, advisory sources, the first fixes, deployment scope, compatibility, residual risk and owner disposition. The reachability review traces each critical and high advisory or group with a shared entry point and preconditions. It also addresses other affected dependency paths and the controls that apply. GitHub Advisory Database metadata was retrieved for all 55 IDs. A later request for some advisory descriptions exceeded the API quota, so advisory pages were used where needed. The CISA KEV snapshot lists none of the checked assigned or related CVEs. Exploitation status remains UNKNOWN. [Register](register.md) · [Reachability](reachability.md) · [GitHub advisory metadata](advisory-details.json) · [KEV snapshot comparison](kev-cross-reference.json)

## G. Build, CI and container supply chain

- The API Dockerfile shows separate `node:24-alpine` stages. The compile stage uses `npm ci --ignore-scripts`. The final stage sets production mode, runs `npm ci --omit=dev` and starts the API as user `node`. The configured intent excludes dev-only dependencies from the final image. The build stage copies the contracts manifest before installation and the runtime stage copies only root manifests before installation. Actual install resolution and native artifacts for that layout require an artifact check. Image label and source fingerprint controls support provenance. Node, Alpine and database/cache service tags are mutable.
- The prior standalone web server and browser chunks exist locally. The standalone trace includes Next, sharp, PostCSS, source-map-js and native sharp/libvips components. The default image endpoint is enabled. The browser layout also loads a versioned Tabler script from jsDelivr without SRI. A release artifact, deployed CDN policy, exact client module attribution and runtime image reachability remain **UNVERIFIED**. The API container supplies no frontend delivery evidence.
- npm 11.19.0 recognizes the repository's exact `allowScripts` entries for Nest core and bcrypt. The lock has six lifecycle flags. Bcrypt's legacy native installation can download and extract a prebuilt archive. Contracts' workspace `prepare` invokes TypeScript. The Docker builder disables lifecycle scripts and uses an explicit build. CI and the runtime stage use installs without that flag. Their actual npm versions and enforced script policy, optional natives and entry-point behavior remain **UNVERIFIED** for a real release artifact.
- Checked-in GitHub Actions use mutable `@v4` tags for checkout and setup-node and a read-only repository token. Existing jobs cover root and web tests/build, real PostgreSQL/Redis and the API gate. The main-only API image job builds an image. The checked-in workflow has no enforced dependency review or explicit advisory gate, no container/base-image scanning, and no SBOM generation or retention step. npm install advisories, where enabled by the runner, do not establish a gating security policy. Repository-hosted settings and deployment-side scanning remain **UNVERIFIED**.
- The two historical local API images carry unrelated older source labels. The local backend `dist` stamp references `f9f6e3d3c024`. Neither proves WP-10 release contents. The local standalone tree predates the WP-09 checkpoint and lacks matching source provenance. No current production API or frontend artifact or SBOM was available. No reported npm advisory count covers OS packages, base images, npm's own bundled modules, third-party browser CDN delivery or packages outside these lockfiles. [Static artifact and configuration evidence](artifact-census.txt)

## H and I. Proposed execution and CI fitness function

SEC-01 updates the API parser and proxy dependency within existing major lines. SEC-02 updates Next and the traced sharp native dependency on the existing framework line. SEC-03 through SEC-08 cover native installation, member uploads, test/build dependencies, serialization/Swagger, a separate Nest major, and glob-family compatibility. Each package specifies lockfile and artifact checks, unit and real PostgreSQL regression, web build/browser coverage, rollback and retention of all 111 HTTP checks. The CI proposal reuses the three existing PR jobs and the API image build, with explicit dependency review, audited exception expiry, artifact scans and SBOM evidence. [Remediation and fitness function](remediation-and-fitness.md)

## J. Owner decisions

1. Authorize SEC-01 as the next bounded implementation. Confirm the intended API ingress topology, client-IP trust and whether compressed request bodies must be supported.
2. Authorize SEC-02 independently. Identify the actual web platform, image routing and CDN configuration and provide the release artifact digest and SBOM evidence when available.
3. Schedule SEC-03 through SEC-08. Confirm supported architectures and deployment build paths before native and ORM upgrades. Approve scanner, exception policy and independent release checks separately.
4. Declare and approve any temporary exception by advisory, release artifact and expiration. WP-10 approved none. Existing tenant-security, measurement, authentication and lifecycle decisions retain their existing dispositions.

## K. F-46 and release-gate dispositions

**F-46 OPEN, assessment and planning complete.** R35 and security-policy conformance remain PARTIAL. Dependency security evidence currently fails the release condition due to confirmed application exposure and missing artifact assurance. Deployment and rollback readiness remain PARTIAL, with no validated release scan or SBOM. Existing WP-09 verification and acceptance remain the source of the 111/111 HTTP result. This assessment reconfirmed the 111-check inventory and root typecheck and lint. Runtime HTTP, PostgreSQL and browser evidence remains from earlier packages. [Execution plan](../../EXECUTION-PLAN.md) · [Execution state](../../EXECUTION-STATE.md) · [Gate list summary](raw/gate-list.run.txt)

## L. Limits and checkpoint

Results measure the shared lock and installed local graph. Reachability is static and scoped to the inspected paths. Actual ingress, CDN, native runtime, image filesystem, pinned artifact, operating system and SBOM remain unverified. Advisory severity and advertised first fixes were preserved. Exact future resolutions after an approved lock change require fresh evidence. No exploit, dependency installation, source fix, database operation, build, remote branch operation or deployment was performed.

The named preserved worktrees were snapshotted using normalized porcelain, staged and unstaged diffs and untracked file content hashes at both WP-10 boundaries. They match within WP-10. Historical snapshots can use different line-count and untracked manifest representations. [Before snapshot](preservation-before.txt) · [After snapshot](preservation-after.txt) · [Closeout verification](closeout.txt)

## M. Next bounded package

**Recommend SEC-01 before P0-03.** The active pre-auth parser meets the owner's unacceptable-production-exposure criterion. Schedule SEC-02 before pilot and P0-03 after the owner has reviewed the targeted security checkpoint. Both remain separate authorizations. **Pilot and production remain NO-GO.**
