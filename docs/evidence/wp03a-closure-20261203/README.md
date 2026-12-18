# WP-03A closure evidence

3 December 2026 · `integration/continuation-20261201` · Gym Management SaaS

## A. Baseline and preservation

The campaign started clean at `b0377d1a2314a0c2a7a420e7844cfc312dfc4f96`, tree `969d3c4f2a62f6548c20ba334e4b7764593d8d93`, 19 commits ahead of `main` with zero commits behind. Previous source commit `6d559d31b6353467bcd67cfbe6295633c392ac6e` is an ancestor. The intervening commit changed execution documents and evidence. The tracked diff and status hashes matched the recorded original and frontend-isolation baselines. The prior P0-06 worktree had its recorded eight status entries.

The preflight and closeout capture HEAD, Git tree, status, staged and tracked diffs, and a path-and-content digest of untracked files for the original, the two campaign implementation worktrees, and both DEF-26 worktrees. [Preflight](preflight.txt) · [Preservation comparison and cleanup](closeout.txt)

## B. Acceptance gaps at intake

The previous 13 cases demonstrated cache partitioning, basic session and tenant replacement, and refusal of some stale retries. Its ABA coverage remounted React consumers between visits. It supplied no direct regression for a mutation callback, an old logout completing after a new login, or an HTTP response surviving a batched ABA transition. Its browser evidence established only the installed browser and test inventory.

The previous negative control recorded 12 behavioral failures and one positive refresh guard. The mounted probes retained A's data or issued only one query during a context switch, retry cases received `ApiError` in place of `SessionChangedError`, and partition keys compared equal across contexts. The log shows no compilation, unresolved symbol, or test-harness exception. [Previous negative control](../wp03a-20261203/negative-control.txt)

## C. Confirmed defects and review findings

| Finding | Evidence and correction |
|---|---|
| Retained mutation work | React Query still invoked hook-level success, error and settled handlers under the prior design. The real invalidation and AI cache-write hooks and their caller effects were observable with the guard removed. Delayed registration could issue a follow-up login. |
| OOS-05 delayed logout | Prior handlers could clear credentials and organization selection and navigate after login B. Both entry points reproduced credential loss when the session-ownership check was removed. |
| HTTP ABA and response delivery | Old responses could pass a comparison using only organization ID or principal, and a successful response had no lifecycle check across body parsing. Targeted controls reproduced stale deliveries, replays and old refresh handling. |
| Browser transition rendering | The first intercepted Chromium run recorded duplicate list requests when separate organization storage writes arrived in a peer tab and an anonymous list request from a protected route during cross-tab logout. The test also initially counted dashboard preview requests as directory requests. The revised fixture distinguishes them by page size and keeps exact request-count checks for the directory. |

Future asynchronous mutation callbacks must check the originating context again after their own waits. The existing domain callbacks are synchronous at the point they update cache or UI. The registration workflow now checks its asynchronous continuation. Browser evidence covers the installed Chromium revision and the application flows in this package. [Initial browser trace summary](initial-browser-trace-summary.txt) · [Control assertions](#h-regression-and-negative-controls)

## D. Changes

- Session and tenant visits carry distinct persisted lifecycle identities. Credential reads are suspended while login commits its token pair and during logout cleanup. Organization selection publishes the ID and visit identity in one storage entry. The legacy organization key is still read when metadata is absent and mirrored for existing readers.
- The request layer checks ownership before dispatch, across refresh and retry, and after delivery or body parsing. Same-session refresh deduplication and token replacement check the original session and refresh credential. A successful session-wide rotation can survive an organization switch when the initiating request is discarded. This preserves the refreshed credentials that the backend may already have rotated.
- Query function dispatch, retained and per-call mutation handlers, asynchronous mutation completion and registration's follow-up login are tied to the originating context. The React Query client and the protected route guard observe the lifecycle.
- Navbar and Sidebar share a session-owned sign-out operation. Local cleanup and navigation follow a completion or failure only when the initiating session is still current. Logout uses the captured credentials for one revocation attempt and does not rotate them. An expired access token can therefore leave server-side revocation incomplete even though local logout succeeds.
- Source changes are confined to the web frontend. Scope excludes backend authorization, dependency or migration changes, and token-storage redesign.

## E. Mutation and logout-race verification

The mutation regression issues an actual member POST with A's token and tenant header, switches to B, and discards the delayed 201. Separate completion-controlled tests assert no stale success, error, settled, or per-call handlers, invalidation, AI cache writes, navigation, notifications, or follow-up requests. They preserve a sentinel in the new client's cache and verify that the retired client cannot be repopulated by those hooks. Positive controls assert the same effects still execute within one context. The suite covers a mutation blocked before first dispatch, logout during a mutation, and a different principal logging in before completion.

Both actual logout UI entry points are tested with a delayed success, HTTP 401 and transport failure. Login B proceeds via the login form and the assertions cover B's retained credentials, organization, cache and navigation, and the absence of replay. Browser journeys repeat delayed completion and failures with login B in a separate tab.

These checks establish frontend isolation after transition. A business write already received by the backend may commit and requires its normal server-side authorization and transaction guarantees.

## F. ABA and request lifecycle

Direct HTTP tests deliver 200, 204, 401 and 403 after A→B→A, change context during success and error body reads or transport rejection, and complete refresh or retry after the original context is retired. They assert request counts, authorization and organization headers, stale completion errors, and new-visit success. Same-principal logout/login uses an unchanged null organization and identical synthetic credentials to isolate the session marker. Additional cases prove that an older refresh cannot overwrite or clear a later token rotation.

## G. Browser and cross-tab verification

The Playwright suite runs a production Next.js frontend on loopback in Chromium, signs in through the real UI and exercises real browser storage events. It intercepts API calls with synthetic data and serves the installed Tabler bundle locally. It blocks external traffic. The suite covers the same member ID and local ID across organizations, delayed organization A data, cross-tab ABA, another principal with the same organization and with no organization, cross-tab logout, both logout entry points during concurrent login, refresh without cache loss, reload with tenant restoration, and same-principal cross-tab logout/login with identical credentials.

Full-stack Playwright and the current-tree 103-check HTTP API gate are **UNVERIFIED in this package**. The intercepted environment needed only a local web process. It did not start PostgreSQL, Redis, or a backend API. The 103/103 result in the WP-01 evidence remains historical. [Browser output](playwright.txt) · [WP-01 gate](../wp01-20261203/api-gate.txt)

## H. Regression and negative controls

The release candidate passed root and web typecheck and lint, the complete web Jest suite (8 suites and 82 tests), the production Next.js build (20 static pages), and the focused Chromium suite (11 tests). The five negative controls produced 27 behavioral assertion failures and preserved two same-context controls. The final positive runs had zero failures and zero test skips.

See the raw logs for exact commands, exit codes, timed durations and assertion output. The control tests ran in a disposable copy. Each mutant typechecked and only the cases selected with Jest's test-name filter ran. The remaining cases show as intentional skips. Candidate file hashes were restored after each control.

| Control | Behavior removed | Expected behavioral failure |
|---|---|---|
| Tenant ABA (8 failures) | Visit identity in the tenant key | First-visit responses or retry results become visible, or the stale 401 takes the refresh path. |
| Same-principal ABA (3 failures) | Session generation in the session key | A prior session's refresh completion reaches a same-principal replacement session even with unchanged organization. |
| HTTP response binding (3 failures) | Checks after dispatch and response parsing | Stale success payload, API error, or transport error is delivered to the initiating caller. |
| Mutation lifecycle (7 failures, 2 passes) | Effect and continuation ownership checks | Retired hooks invalidate and write cache, a delayed mutation starts a request, or registration launches a login in the newer context. |
| Logout ownership (6 failures) | Session identity check after revocation attempt | Session B loses credentials or navigation ownership when an old logout settles. |

The first scratch root typecheck needed a local contracts build. An initial web lint run flagged the fixture parameter name as a React hook. One PT test timed out during a concurrent tool run. An interim same-principal control encountered an undefined mock response on the vulnerable retry. Its fixture now provides a successful replay response. Those logs are retained as setup and iteration evidence. [Root typecheck](root-typecheck.txt) · [Root lint](root-lint.txt) · [Web typecheck](web-typecheck.txt) · [Web lint](web-lint.txt) · [Web suite](web-test.txt) · [Web build](web-build.txt) · [Control runner](controls-run.txt)

## I. Source identity and checkpoints

The verified source/test commit is `13867f8e74a669554b88d959168f0c426251fe9b`, tree `b78414351788835f24d7d2d320b23780c9478e91`. The source/test tree is derived from the authorized baseline and explicit web paths. The SHA256 manifest compares the campaign files with the independent build copy. The source checkpoint is followed by a separate documentation/evidence checkpoint. [Source tree and test files](source-tree.txt) · [Local checkpoint state](closeout.txt)

## J. Dispositions and remaining risk

| Item | Disposition |
|---|---|
| WP-03A | Bounded frontend acceptance criteria met. |
| F-27 cache isolation | REMEDIATED AND VERIFIED for the frontend scope through Jest and intercepted Chromium. |
| F-13 token storage | OPEN. Both token types stay in localStorage. CSP/SRI and related XSS and authentication architecture remain unresolved. |
| F-43 logout architecture | OPEN at the architecture level. OOS-05's local race is the bounded remediation here. Revocation still depends on backend acceptance and availability. |
| R33 frontend security | PARTIAL. Cache lifecycle evidence advances and token-storage, CSP/SRI, and revocation architecture remain open. |
| Cache-isolation fitness function | IMPLEMENTED AND VERIFIED across 45 focused Jest cases, five targeted controls and 11 intercepted Chromium journeys. |
| Tenant-security release gate | PARTIAL. Backend tenant/foreign-member ownership and broader security gaps remain open. |
| API/frontend integration release gate | PARTIAL. Focused intercepted Chromium evidence and historical API gate evidence leave full-stack browser integration unverified. |

Peer-tab synchronization relies on browser storage delivery. Lifecycle identities are frontend ownership checks. They do not provide an atomic distributed credential store or a server-side authorization boundary. The browser scope excludes production conditions, hostile same-origin scripts, and simultaneous credential writes at the storage-operation level. Server-side revocation, frontend XSS and foreign-resource authorization remain distinct release risks.

**Pilot and production remain NO-GO.**

## K. Next authorized decision

The recommended next major package is foreign-member ownership and tenant authorization, followed by production dependency security assessment and P0-03 migration replay. WP-02 and WP-03B also remain pending. This closure has no execution authority for any of those packages.
