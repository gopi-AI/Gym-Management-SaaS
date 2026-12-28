# SEC-04 member document upload limits

17 December 2026. This follow-up implements the [owner-approved route policy](../p003b1-permission-provisioning-20261204/owner-decisions.md#sec-04-member-document-upload-limit-owner-policy--17-december-2026) against campaign commit `f7402b7abed5a362ad2e3d89de32829c8efebc74` and tree `fb50f920ea78c38186477dbd87498e34735545a6`.

## Compatibility before implementation

The checked-in frontend lacks a member document upload client. The API upload DTO defines `document_type`, `file_name`, `mime_type` and `file_size_bytes`, and the controller accepts one actual file under `file`. The API gate's client sends three text fields and a small file. The documented consent and document workflows do not specify a higher capacity requirement. The existing 2 MiB probe fits. The prior 300-extra-field request was a bounded synthetic stress case and did not define a supported client requirement. External client usage histories and production ingress constraints were outside local verification. [Upload DTO](../../../src/members/dto/upload-document.dto.ts) · [API-gate client](../../../scripts/api-gate.js#L1356) · [Phase 2 scope](../../phase2-scoping-plan.md#event-contracts) · [Historical upload results](../sec04-multer-20261216/README.md#5-verification-results)

## Route policy

| Limit on `POST /v1/members/:memberId/documents` | Inclusive maximum | Rejection |
| --- | --- | --- |
| File bytes | 10,485,760 | HTTP 413 `File too large` |
| Non-file fields | 10 | HTTP 400 `Too many fields` |
| Total multipart parts | 20 | HTTP 400 `Too many parts` |
| Actual attached file | One under `file` | Existing unexpected/duplicate file response |

The implementation records the exact values in the route’s existing Multer options. Multer 2.5.0 implements the file and part values as inclusive caps. Existing error translation still emits `statusCode`, `message`, and `error`. The storage strategy, per-field defaults, file interceptor and route authorization are preserved. Commit `680c401ac63f4d48d8ff35c7ae22c899717aacbe` contains the policy and focused tests. [Route](../../../src/members/controllers/documents.controller.ts) · [Contract tests](../../../src/members/controllers/multer-upload-error.filter.spec.ts)

The 20-part policy supersedes the [SEC-07 multipart exception](../sec07-nest-major-20261217/README.md#6-compatibility-exceptions-and-future-removal-criteria) on this route. The KeyvAdapter bridge, Multer exception mapping, and SEC-07 removal criteria for those separate items continue. SEC-08’s shared CI fixture provisioning, platform/release-artifact verification, off-device custody/restoration, and remote CI/PR obligations continue. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO.

## Local verification

The 41 focused HTTP and filter tests passed. The compiled application passed 18 policy and regression cases over disposable PostgreSQL and Redis with synthetic local object storage. The permitted requests at 10,485,759 bytes, 9 fields and 19 parts, and exactly 10,485,760 bytes, 10 fields and 20 parts, stored the expected bytes and document rows. An additional byte, field or part produced the corresponding approved error. When count and size caps were exceeded together, the earlier field violation won. The retained 2 MiB upload passed. Rejected cases held document rows, consent rows, outbox rows and storage hashes constant. This included malformed and aborted requests and authorization failures. Missing authentication and a same-tenant actor without upload permission were denied even when the requested field count exceeded the cap. Foreign member and mismatched-tenant cases retained their expected statuses. A follow-up upload and health check passed. [Focused results](raw/upload-contract.log) · [Compiled route cases](raw/upload-policy/result.json) · [Probe delta](raw/upload-policy-probe.patch)

The probe runner derives its implementation from the sealed SEC-07 synthetic runner and preserves the original evidence. Its delta replaces the formerly accepted excess-field stress case and separately exercises below, exact, and above boundaries, combined caps, role denial, and the original in-policy metadata and tenant behavior. [Probe provenance](raw/reused-probe-inputs.txt)

Clean installation, both dependency inventories, 940 registry signatures and 144 attestations verified. Full audit retained 30 moderate entries with the same affected package names and advisory URLs. Production and web-production audits each recorded zero findings. Contracts and backend builds and root/web typecheck and lint passed. The accepted SEC-08 web build, standalone smoke, and 39/6/3 browser outcomes apply to the unchanged frontend, lockfile, and browser-covered API surfaces. SEC-04’s documented backend-only acceptance precedent reuses browser evidence for those surfaces. [Dependency results](raw/dependencies-run.log) · [Audit comparison](raw/advisory-baseline-comparison.json) · [Static checks](raw/static-results.txt) · [SEC-08 browser evidence](../sec08-glob-orm-20261217/raw/browser-reconciliation-run.log)

The full compiled gate passed 147/147 with zero failures or skips. The executed check identities matched the accepted inventory in order. All 45 gated member cases passed across document/consent ownership, member services and measurement logs, with 68 published migrations applied in each scratch database. The combined hermetic coverage was 156 passing tests. Its 45 designed skips are the real PostgreSQL cases executed separately. The affected single-worker run used Jest's process-only forced exit after recording results, consistent with SEC-08's known test teardown behavior. [Combined totals](raw/verification-summary.json) · [Compiled gate](raw/compiled-gate-run.log) · [Member integration](raw/member-integration-run.log) · [Remaining hermetic checks](raw/affected-hermetic-run.log)

## Preservation and cleanup

All 68 published migration hashes verified. The five protected worktrees and all 15 recorded campaign and protected worktree snapshots matched before and after testing. All owned containers, temporary policy directories and verification listeners were removed. The SEC-04 initial closure and SEC-07 and SEC-08 evidence files remain preserved. The accepted SEC-08 lockfile is byte-identical. The owner authorized this route policy in `8b8eba34`. [Migration hashes](raw/migration-integrity.log) · [Worktree fingerprints](raw/preservation-result.txt) · [Cleanup](raw/cleanup.txt)
