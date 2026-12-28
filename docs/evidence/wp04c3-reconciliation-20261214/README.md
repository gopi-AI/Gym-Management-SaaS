# WP-04C3 local commit ordering and reconciliation

Continuation baseline `9001ed51723c8d6fe05f2fb1a7bbb72af48082cd`. This is an isolated follow-up to the accepted WP-04C3 application gate. The original 48-case evidence and reviewed inputs remain sealed in the original isolated worktree. [Accepted application evidence](../wp04c3-runtime-20261213/README.md) · [CUR-14 owner requirement](../p003b1-permission-provisioning-20261204/owner-decisions.md)

## Implementation

Immediate and retry outcome transactions, verified terminal webhook intake, and webhook settlement take a PostgreSQL transaction advisory lock scoped to the tenant and payment. The gate is acquired before financial, inbox or discrepancy write locks. Signed input routes a receipt. A tenant-bound C1B operation and a proved provider object establish attribution. Duplicate event IDs retain the original signed inbox payload and acknowledgment. Material same-ID variants are retained as allowlisted normalized facts, with a separate immutable confirmation when object attribution becomes available. No new raw provider payload is stored.

Migration 68 adds one case per tenant and provider operation and a tenant-scoped append-only evidence and resolution journal. Disposition uses a case revision and an idempotency key scoped to the case. Identical requests replay the existing result. A stale revision or conflicting key reuse is rejected. A newly confirmed material fact reopens the case. No financial effects or outbox events are produced by resolution.

The owner approved dedicated `finance:reconciliation-read` and `finance:reconciliation-resolve` checks, with synthetic grants only. `GET /v1/finance/settlement-discrepancies` lists confirmed cases and `GET /v1/finance/settlement-discrepancies/:id` returns the confirmed evidence and disposition history. `POST /v1/finance/settlement-discrepancies/:id/resolution` requires `Idempotency-Key`, `reason`, `expectedRevision` and confirmed `evidenceIds`. Provisional cases are excluded from reads and resolutions. The local candidate has no automated expiry or deletion. Finance Operations and privacy must approve the production access, retention and deletion schedule before rollout.

## Replay

Use Node 24, the existing lockfile, and separately owned PostgreSQL 16 and Redis 7 instances bound to loopback. Apply all 68 migrations. Set the scratch `DB_*` configuration with a database named `wp04c3_runtime_<letters>`, `C3_RECON_REDIS_PORT` to the Redis mapped port, and `C3_SCRATCH` to an owned directory. Run:

```bash
sha256sum -c docs/evidence/wp04c3-reconciliation-20261214/raw/reviewed-inputs.sha256
RUN_DB_INTEGRATION=1 C3_RECONCILIATION=1 node_modules/.bin/jest --runInBand \
  --runTestsByPath src/finance/services/runtime-settlement.integration.spec.ts
```

The acceptance matrix uses observed PostgreSQL lock waits to make both commit orders deterministic. Its second database connection records committed Finance rows, exact amounts, outbox events, inbox metadata, and discrepancy journal rows. The HTTP fixture uses the actual JWT guard, Redis revocation check, persisted membership and permission repositories, tenant interceptor, validation and operator controller.

## Verified results

Primary and independent verification each passed 12 of 12 cases with zero failures or skips on separate PostgreSQL 16.15 and Redis 7 environments. All 22 candidate inputs matched the sealed manifest before independent replay and after both runs. The persisted states agree across 15 synthetic fixtures per run. Seven payments settled at exactly EUR 12.34 with one `PaymentSucceeded.v1` each. Eight payments remained pending, with unchanged invoices and zero paid amount or success events. Each run recorded 13 synthetic gateway invocations, 13 HTTP-client invocations, 13 committed attempts, 18 distinct evidence entries, 17 confirmations and two audit resolutions.

The affected unit and app-boot suites passed 27 checks. Eight selected PostgreSQL regressions passed. The other 40 cases in the accepted 48-case suite were excluded from the targeted regression invocation. Backend typecheck and lint passed. Preliminary verification corrected a duplicate webhook confirmation and test fixtures for a worker claim barrier and Redis-backed authentication. The results here are from the final sealed inputs.

[Case matrix and counts](raw/verification-summary.json) · [Primary persisted state](raw/primary-persisted-state.json) · [Independent persisted state](raw/independent-persisted-state.json) · [Independent disposition](independent-review.md) · [Sealed inputs](raw/reviewed-inputs.sha256) · [Preservation and cleanup](raw/preservation.txt)

## Standing gates

WP-04C3 and CUR-14 remain open. Integration remains HOLD. O-2 historical and in-flight disposition, L-5 incompatible writer exclusion, external account and mode provenance, L-9 retrieval, L-11 escalation, Finance Operations ownership and IN-10 coordinated rollout and recovery remain gated. Pilot and production remain NO-GO.
