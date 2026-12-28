# WP-10 F-01 semver remediation candidate

**Author verification passed on 21 December 2026 IST. Independent review pending.** Campaign baseline `43a8baac3c8aa95ed1dabeaf7ebaac4b53cd3de0` (tree `a56625805469758b3d79ca7b594e9b32d216a829`). The lockfile update changes version, resolved URL and integrity on exactly six development-only `semver` records from 6.3.1 to 6.3.2. The existing parent ranges accept the patch. Both clean installs yielded 942 packages. Installed records outside those six matched exactly, and `jsonwebtoken` and `sharp` still resolve production `semver@7.8.6`. Full and production `npm ls` passed. [Resolved paths and verification receipt](results.json)

The published tarball matched the registry integrity and both attestation subjects. The upstream Git tag matches the registry gitHead. The publishing workflow ran one commit later, contains the tag checkout, and added only publishing workflow and template changes. The tarball library and CLI files match the tagged files byte-for-byte. `npm audit signatures --json` returned zero invalid and zero missing entries. [Registry metadata](https://registry.npmjs.org/semver/6.3.2) · [Upstream release](https://github.com/npm/node-semver/releases/tag/v6.3.2)

| Scope | Observed result |
|---|---|
| Full npm audit | Exit 1 with 29 moderate entries and three advisory IDs. The exact prior entry and node set is preserved after removing the `semver` record. [Fresh report](audit-full.json) |
| API and web production npm audits | Exit 0 with zero entries each. [API](audit-production.json) · [Web](audit-web-production.json) |
| Root and web lint and typecheck | Exit 0 on baseline and candidate. Diagnostics match after normalizing checkout paths and ESLint rule-column padding. |
| Jest transformation and coverage | The same 18 root and 21 web tests passed per revision with identical covered files and counters. The web coverage filter was corrected to track `api.ts`, which the lifecycle spec imports. |
| Build parity | The 1,725 backend artifacts match after removing the build-info timestamp. The 40 contracts artifacts are byte-identical. Both web builds produced the same 21 routes, three normalized route/prerender manifests and standalone semver inventory. |
| Preservation | All manifests, 68 migration hashes, 12 accepted contract files, the protected worktree fingerprints and accepted WP-10 evidence seals verified. |

The remaining advisories are GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. The glob applicability decision and TypeScript ESLint follow-up remain separate. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, recovery PENDING and pilot/production NO-GO.

## Independent review

From the candidate root, run `sha256sum --strict --check docs/evidence/wp10-f01-semver-20261221/SHA256SUMS`. Confirm direct ancestry, the six lock record changes and invariant production resolutions. The only other changed paths should be in this evidence directory. The prior audit is at `b01040f913a0c25d5e34c9f00183e7a22b3f7df4:docs/evidence/wp10-api-release-artifact-preflight-20261220/raw/audit-full.json`.

For replay, use disposable baseline and candidate worktrees under Node 24.20.0 and npm 11.19.0. Run `npm ci --registry=https://registry.npmjs.org --no-audit --no-fund --prefer-offline` in each and record stdout as `control-install.log` and `candidate-install.log` under the candidate's `coverage/wp10-f01`. Run [check-tooling.bash](check-tooling.bash) from each worktree root with arguments `control` or `candidate`, the absolute path to that output directory, and the baseline revision. From the candidate root run the following commands, saving the three audit reports as `audit-full.json`, `audit-production.json` and `audit-web-production.json`, and the signature response as `signatures.json`, in that output directory.

```bash
npm ls --all --json
npm ls --all --omit=dev --json
npm audit --json
npm audit --json --omit=dev
npm audit --json --omit=dev --workspace @gym-management/web
npm audit signatures --json
```

[compare-results.py](compare-results.py) accepts the baseline worktree, candidate worktree and prior audit JSON as arguments. It reads the generated tooling and audit outputs. For replay of the comparisons, restore `registry.json` and `resolution.json` in the output directory from the `registryAndProvenance` and `resolvedGraph` fields of the verification receipt. Recheck registry provenance and consumer resolution separately when doing a fresh verification. Audit feeds may change after the recorded run.
