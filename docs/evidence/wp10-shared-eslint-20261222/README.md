# WP-10 shared TypeScript ESLint candidate

Author verification passed on 22 December 2026 IST. Independent non-authoring review is pending. The candidate descends directly from `21dcf2eb058fc1473efdc17ec43c7f440d152d33` (tree `2076b2eb24ac92844ad026d61824335d9ffad7ac`). [Accepted F-01 and R1 closures](../../EXECUTION-STATE.md)

Both root and contracts pin the existing web versions of `@typescript-eslint/parser` and `@typescript-eslint/eslint-plugin` at `8.76.0`. Both resolve `typescript-estree@8.76.0` with native `minimatch@11.0.13`. The v6-only override is retired. ESLint `8.57.1`, TypeScript `5.9.3`, the web graph and installed production graph match the baseline. The resolver reused the existing web package records before npm normalized the lock, avoiding drift from the previous stale v6 resolution. Lock SHA-256 `0b32b826ebc383d40cdfe540bc168cb5387314e1806d531552f2fee00a19dbe3`.

| Gate | Observed result |
| --- | --- |
| Dependency graph and audits | npm 11.19.0 and Node 24.20.0. Strict-peer clean installs and npm graph checks passed. The fresh full audit against the same feed moved from six moderate entries tied to GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 to zero. Both production audits reported zero. The unchanged glob path was absent from both fresh reports and its applicability remains OPEN. |
| Lifecycle controls | Both installs disabled scripts and logged no hooks. The retained F-01 guard allowed only the same explicitly selected packages during rebuild. Bcrypt ran its approved install hook once per export and passed its native check. |
| Lint and types | Root, contracts and web passed. Exact file inventories matched for 644 root files (628 src, 10 packages, 6 scripts), 9 contracts files and 100 web files. Active rules, severities and options matched for each file. Diagnostics matched after checkout-path normalization, including the 20 existing web warnings. |
| Jest and coverage | Identical discoveries, assertion identities and outcomes. Root passed 2,119 cases with 685 skips across 202 discovered suites. Web passed all 83 cases across nine suites. Paired Babel coverage counters matched for the F-01 file sets. Full web replay covered 155 of 169 `api.ts` lines in both exports. |
| Builds | 1,724 backend artifacts and all 40 contracts artifacts matched byte-for-byte. Backend build-info fingerprints were verified separately against the two authorized manifest edits. Web matched 21 routes, three normalized Next manifests and standalone semver inventory. |
| Preservation | All 68 migration hashes, 11 byte-identical contract files and both authorized dev-pin changes in the twelfth contract file verified. Five protected worktrees, the prior failed attempt, and accepted F-01 and R1 evidence verified. |

The root configuration retains the existing `any` and unused-variable exemptions. It carries the `ban-types` exemption onto the v8 empty-object, unsafe-function and wrapper-object checks, and preserves the require exemption under `no-require-imports`. The new unused-expression and namespace-keyword recommendations were outside the accepted v6 policy. The inherited class-assignment and with-statement checks and the TypeScript-specific numeric-precision check stay active. Paired fixtures exercised the exemptions and active diagnostics in `src`, `packages/contracts` and `scripts`.

## Independent-review handoff

The local [verification capture](../../../coverage/wp10-shared-eslint/) is sealed under manifest SHA-256 `875a6dc0f3a9902f16282867e01ce2ed84ad694813b111f7639b70ef7c326ce2`. It includes the commands, audit reports, native dependency resolutions, lint inventories, Jest and coverage reports, normalized build inventories and preservation output. The capture retains the first candidate Jest discovery warning from the scratch audit manifests. Those manifests were removed before the retained clean discovery and test run.

Verify the manifest with `sha256sum --strict --check SHA256SUMS` from the capture directory. Use `verify-lock.py` from the candidate root to compare the manifests and logical web and production graphs. Replay the paired runs in the baseline export and candidate with `run-rebuild.bash` and `run-tooling.bash` using their respective labels and the absolute capture path. The same guarded clean install uses `npm ci --strict-peer-deps --ignore-scripts --no-audit --no-fund` with the npm registry. The full, API and web audit commands use `npm audit --json --package-lock-only`, adding `--omit=dev` for API and `--omit=dev --workspace @gym-management/web` for web. The retained lint and tooling comparators use the two checkout paths to normalize diagnostics and reports.

F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.
