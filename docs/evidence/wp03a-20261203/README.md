# WP-03A — frontend tenant-cache isolation evidence

**Date:** 2026-12-03  
**Branch:** `integration/continuation-20261201`  
**Campaign worktree:** `/home/cyberbeast/Projects/gym-saas-campaign-20261201`

**Verified source commit:** `6d559d31b6353467bcd67cfbe6295633c392ac6e`  
**Verified code tree:** `09da1b1b34065d136bf7808e721110537e99da74`

This directory is committed after the verified source commit as a documentation-only
checkpoint. Later documentation commits do not change the verified code tree.

## Scope

WP-03A is the cache-isolation portion of the existing frontend work package.
Token storage, CSP, SRI and the `localStorage` architecture remain **WP-03B**,
pending separate owner approval. No backend file, route, migration, dependency
or database change is included.

## Environment

- Node `v24.20.0`; npm `11.19.0`.
- Commands ran in `apps/web` unless noted.
- No production API, database, Redis or external service was used.
- No JWT, access token or personal data is included in the logs. Test tokens
  are synthetic strings generated in the suite.

## Results

| Check | Result | Evidence |
|---|---|---|
| Root typecheck | EXIT=0 | `root-typecheck.txt` |
| Root lint | EXIT=0 | `root-lint.txt` |
| Web typecheck | EXIT=0 | `web-typecheck.txt` |
| Web lint | EXIT=0; 21 pre-existing warnings, 0 errors; none in changed files | `web-lint.txt` |
| Web test suite | 7 suites / 50 tests passed; 7.201 s | `web-test.txt` |
| New tenant-cache suite | 13 tests passed | included in `web-test.txt` |
| Production web build | EXIT=0; 20/20 static pages generated | `web-build.txt` |
| Negative control at vulnerable baseline `d7775dfc` | 12 of 13 tests failed; 1 passed (same-session refresh guard) | `negative-control.txt` |
| Playwright harness | 36 tests in 7 files; Chromium revision present | `playwright-list.txt`, `playwright-browser.txt` |
| Browser-level tenant-switch/logout journey | **UNVERIFIED** — no isolated E2E API/scratch database was provisioned; existing specs skip without `E2E_API_ISOLATED=1` | — |
| HTTP API gate | Not run — frontend-only change; no backend route or response changed | — |

## Commands

| Check | Command | Result |
|---|---|---|
| Root typecheck | `npm run typecheck` (campaign root) | EXIT=0 |
| Root lint | `npm run lint` (campaign root) | EXIT=0 |
| Web typecheck | `npm run typecheck` (`apps/web`) | EXIT=0 |
| Web lint | `npm run lint` (`apps/web`) | EXIT=0; 21 warnings, 0 errors |
| Web tests | `npm run test -- --runInBand` (`apps/web`) | 7 suites / 50 tests passed; 0 skipped; 7.201 s |
| Web build | `npm run build` (`apps/web`) | EXIT=0; 20/20 static pages |
| Playwright inventory | `npx playwright test --list` (`apps/web`) | 36 tests in 7 files |
| Browser availability | `npx playwright install --dry-run chromium` | Chromium revision directory present |
| Negative control | `node_modules/.bin/jest --config jest.config.js --runInBand src/lib/tenant-cache.test.tsx` in a detached worktree at `d7775dfc` | 12 failed / 1 passed / 13 total |
| API gate | Not executed | Frontend-only change; no backend route or response changed |

## Security invariant and coverage

Data obtained under one authenticated principal and organization must not
become visible, reusable or actionable under a different principal or
organization.

The suite covers:

- A. Organization A → B with identical resource identifiers.
- B. An A response resolving after switching to B.
- C. Rapid A → B → A switching with stale-response rejection.
- D. Logout then login as another user in the same organization.
- E. Logout then login as another user while the organization is null.
- F. Logout while a query remains in flight.
- G. Refresh/retry during a user or organization transition.
- H. Both Navbar and Sidebar logout entry points.
- I. Same-session, same-organization cache preservation across refresh.
- J. Failed organization-B request without stale A exposure.
- Query-key partitioning by session and organization.

## Negative control

The same test file was copied into a disposable detached worktree at the
vulnerable baseline `d7775dfc` (the WP-01 checkpoint), with a symlink to the
campaign's existing `node_modules`. The worktree was removed after the run.

- **12 tests failed** against the baseline: organization switch, delayed
  response, rapid switch, both user-switch cases, in-flight logout, both
  refresh/retry transition cases, both logout entry points, failed-request
  exposure, and query-key partitioning.
- **1 test passed**: same-session/same-organization refresh preservation. It is
  a regression guard, not a defect detector.
- The failures demonstrate the original defect: the baseline had one
  QueryClient for the application lifetime, organization-only remounting, no
  user/session partition, and retries re-read the current token/organization.

## Residual risks

- **F-13 remains OPEN**: access and refresh tokens are still in `localStorage`;
  no CSP; the Tabler CDN script has no SRI. This is WP-03B.
- **F-43 remains OPEN**: Navbar and Sidebar still call `authApi.logout`
  directly rather than through a hook; both entry points are behavior-tested.
- XSS/CSRF and the token-storage architecture are not reviewed or changed.
- Browser-level tenant-switch/logout remains UNVERIFIED; the jsdom suite is not
  presented as browser evidence.
- Cross-tab logout advances the session generation; a browser-level cross-tab
  journey was not executed.
- Concurrent logout/login races on the logout request itself were not changed.

## Rollback

Reverting the source commit reintroduces the cross-tenant cache confidentiality
defect. It is **not** a safe production rollback without compensating controls
(for example, forcing logout and disabling tenant-scoped pages until a corrected
build is deployed). The previous behavior must not be represented as safe.
