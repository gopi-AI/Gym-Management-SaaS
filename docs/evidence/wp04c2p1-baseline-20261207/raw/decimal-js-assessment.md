# CUR-15 dependency assessment — decimal.js

Assessment date: 2026-12-07. Sources: npm registry packument (`registry.npmjs.org/decimal.js`
and `/latest`), the GitHub Advisory Database REST endpoint, and the npm downloads API.
**Nothing was installed. No manifest or lockfile was modified.** No package tarball was
downloaded, unpacked or executed.

| Item | Finding | Source |
| --- | --- | --- |
| Exact proposed version | **10.6.0** (registry `dist-tags.latest`) | registry `/latest` |
| Package identity | `decimal.js`, "An arbitrary-precision Decimal type for JavaScript" | registry `/latest` |
| Provenance | `repository: git+https://github.com/MikeMcl/decimal.js.git`, `homepage: https://github.com/MikeMcl/decimal.js#readme`, `gitHead f1ee2f404d6bf96d59c04db80c1f404742afa3fa`, maintainer `mikemcl` (single maintainer) | registry `/latest` |
| License | **MIT** | registry `/latest` |
| Maintenance status | `dist-tags.latest = 10.6.0`; 605,800,925 downloads in the window 2026-11-07 to 2026-12-06; single maintainer; `scripts.test` present in the package. **Publish timeline not retrieved** — the full packument was truncated by the fetch, so release cadence is UNVERIFIED. | downloads API, registry |
| Known security advisories | **Zero.** The GitHub Advisory endpoint returned `[]` for ecosystem `npm` affecting `decimal.js` on 2026-12-07. This is a point-in-time source check, not a guarantee. | `api.github.com/advisories?ecosystem=npm&affects=decimal.js` |
| Transitive dependencies | **Zero runtime dependencies.** No `dependencies` field in the published document; `_hasShrinkwrap: false` | registry `/latest` |
| Node / TypeScript compatibility | `engines` **absent** (no declared Node constraint). Ships `types: decimal.d.ts` with an `exports` map (`import` → `decimal.mjs`, `require` → `decimal.js`), so it is dual CJS/ESM and typed out of the box. `_nodeVersion: 23.11.0` records the publisher's build Node, not a requirement. | registry `/latest` |
| Package integrity | `dist.integrity = sha512-YpgQiITW3JXGntzdUmyUR1V812Hn8T1YVXhCu+wO3OpS4eU9l4YdD3qjyiKdV6mvV29zapkMeD390UVEf2lkUg==`; `dist.shasum = e649a43e3ab953a72192ff5983865e509f37ed9a`; `fileCount 6`; `unpackedSize 284347`; tarball `https://registry.npmjs.org/decimal.js/-/decimal.js-10.6.0.tgz` | registry `/latest` |
| Import / build compatibility | Single default export; `main: decimal`, `module: decimal.mjs`. The backend compiles with `tsc` (`rootDir ./src`) and `tsconfig.spec.json` already includes `packages/contracts/src/**/*`; a typed npm package needs no path mapping. No `esModuleInterop` hazard is expected because the package exports a default class, but this is a **static expectation, not a build result** — no build was run. | registry + repo tsconfig |
| **Already in the installed tree** | **Yes — `decimal.js@10.6.0` is already resolved** transitively: `@gym-management/web → jest-environment-jsdom@29.7.0 → jsdom@20.0.3 → decimal.js@10.6.0` (verified with `npm ls decimal.js --all` against the existing install). Promoting it to a direct root dependency therefore adds **no new package content and no new transitive subtree**; the lockfile change is a resolution-graph edit, not a new download. | local `npm ls` |
| Existing dependency-policy implications | Root `package.json` carries 27 runtime dependencies and **all use caret ranges (`^`); zero are exact-pinned**. An exact-version pin for this package would be the only exact pin in the manifest — a deliberate deviation that must be recorded rather than slipped in. The repository has no `.npmrc` (no registry pinning), and the WP-10 dependency-security package recorded an audit built on a public-only registry allowlist; F-46 remains OPEN, so adding a direct production dependency to the money path is a governance item. | `package.json`, WP-10 evidence |
| Proposed pin | `"decimal.js": "10.6.0"` (exact, as directed). Alternative for consistency with the manifest's uniform style: `"^10.6.0"`. **Decision required; not applied.** | — |

## Assessment blockers

1. **Release cadence / commit activity UNVERIFIED** — the packument fetch truncated before the
   `time` map. Maintenance is evidenced only by the current `latest` tag, download volume and the
   presence of a repo, not by a release history.
2. **No build, typecheck or bundler execution** — import/build compatibility is a static
   expectation. It must be proven by an actual `tsc` build under implementation authorization.
3. **No advisory guarantee beyond the point-in-time query** — one GET to one advisory source.
   A full `npm audit`-equivalent check belongs to the installation authorization.
