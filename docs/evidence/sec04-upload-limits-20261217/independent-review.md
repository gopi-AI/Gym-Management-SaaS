# Independent non-authoring review of SEC-04 upload limits

**PASS for bounded local SEC-04 acceptance.** I independently reviewed sealed commit `31bfbc6c3b363a9d6051523e0c20e69798690f6a`, tree `41ee0f9be57d5dfdaa2dc9769b7e7ac4d4a1c6a4`. The candidate worktree was clean. All 76 manifest entries matched their committed bytes, and the manifest SHA-256 was `7f055340cf63a23ca8d3bc4d50c69b269ab17ddee1eae755ad26a9b820847e8f`.

### Route policy and compatibility

Owner decision `8b8eba34` precedes implementation `680c401a`. The only production code change sets inclusive limits of 10,485,760 file bytes, 10 non-file fields, and 20 total parts on `POST /v1/members/:memberId/documents`. The single attached `file` contract still applies. The 20-part route limit supersedes SEC-07’s 1,000-part fallback on this route. The existing error envelope, permission check, and tenant-scoped storage path are preserved. I found no checked-in frontend upload client. The DTO defines four metadata properties, and the checked-in API gate sends three text fields and one small file.

### Verification evidence

The sealed results record HTTP 201 one below all three caps and exactly at all three caps. Each individual excess returned the approved envelope: HTTP 413 `File too large`, HTTP 400 `Too many fields`, or HTTP 400 `Too many parts`. The original 2 MiB upload passed. The historical 300-extra-field case now returned HTTP 400 `Too many fields`. The probe recorded unchanged document, consent, outbox, and synthetic storage snapshots after rejections, including malformed and aborted requests and authorization or tenant denials. A follow-up upload and health check passed. The read-only evidence checker confirmed 18 compiled policy cases, 156 hermetic tests including 41 focused cases, 45 PostgreSQL member tests, and 147/147 compiled HTTP checks with the accepted inventory.

### Preservation and limits

All 68 committed migration hashes matched the SEC-08 inventory. Both production audit scopes retained zero findings, and the full audit retained the same 30 moderate findings. The dependency manifests, lockfile, and historical SEC-04, SEC-07, and SEC-08 evidence trees matched the baseline. The sealed preflight and post-test snapshots matched for all 15 recorded worktrees, including the five protected worktrees.

My checks were read-only. Runtime outcomes and cleanup are supported by the sealed records. The browser results were reused from SEC-08. The implementation diff passed the whitespace check. The sealed evidence preserves formatting from the raw logs, tab-delimited inventory, and probe patch. External client usage, production ingress, and release platform and artifact verification remain unverified. F-46 remains OPEN, R35 PARTIAL, dependency-security release FAIL, and pilot and production NO-GO.
