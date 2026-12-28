# WP-04C3 synthetic writer cutover, drain and reversion verification

Baseline `3dc5a3875088a3ea175c7c57ffc8964148998050`, tree
`7b3304f102b00359558702b4be322753d4c77712`, the accepted WP-04C3 settlement reconciliation
checkpoint. This is an isolated local verification follow-up to the accepted 48-case runtime
environment evidence and the accepted 12-case reconciliation evidence, both of which carry
forward unchanged. [Runtime evidence](../wp04c3-runtime-20261213/README.md) ·
[Reconciliation evidence](../wp04c3-reconciliation-20261214/README.md)

## Scope

The candidate adds four files only: a verification script, one opt-in Jest integration spec and
two synchronous fixtures. No production source, migration, contract, dependency, configuration or
existing test was changed. The script creates an owned loopback-only PostgreSQL 16 container from
the local image (`--pull never`), applies all 68 published migrations in its own per-case
databases, runs the sealed suite, writes its receipts and removes its container and scratch.

| Case | Verified behaviour |
| --- | --- |
| Drains a live writer, fences stale principals and restarts interrupted signed-receipt processing | A committed pending preparation survives a mid-transport provider response. The predecessor role is made `NOLOGIN`, has table writes revoked and an already-connected stale session is refused (`42501`); new logins are refused (`28000`); its egress credential is refused (`403`). The stale worker is killed and its sessions terminated. A restart under a distinct non-superuser compatible role reclaims the aged synthetic receipt lease, processes exactly once, retains one `PaymentSucceeded.v1` with amount `12.34`, and consumes a later duplicate receipt without a second effect. |
| Reverts an empty journal with uninterrupted writer exclusion and preserves financial rows | Both writer roles are login-denied and egress-refused while two `ACCESS EXCLUSIVE` locks are held. `undoLastMigration` runs inside the transaction for an empty case/journal (`0/0`), drops only the reconciliation tables, and a compatible replay restores migration 68. Financial invoices, counter, payments, memberships, history, attempts, operations and outbox are identical before and after. |
| Refuses reversion of a committed evidence-bearing journal and preserves its payload and financial rows | With one committed discrepancy case and append-only evidence plus confirmation journal entries, `undoLastMigration` is rejected with `Preserve settlement reconciliation evidence`. All 68 migrations, the journal payload, the original webhook receipt and every financial row remain identical. |

The suite is gated: `describe.skip` unless `WP04C3_CUTOVER=1`. The script enforces that the
supplied evidence directory is empty and that all three cases execute.

## Sealed inputs and verification

`raw/reviewed-inputs.sha256` seals eight inputs (script, spec, two fixtures, `package.json`,
`package-lock.json`, `jest.config.js`, `tsconfig.spec.json`); its own SHA-256 is
`7473d6dc425495dd44d2264a3c6604ed592c50b8206e84ab9a9d43b0185c4cfa`. The tracked dependency
`src/finance/services/__fixtures__/provider-crash-child.ts` is unchanged at baseline `3dc5a387`
and is not in the sealed manifest; the independent reviewer recorded that fact.

- **Preliminary run (pre-fix candidate).** Case 1 failed with `No observed PostgreSQL wait from
  cutover_worker_old`: the observation loop spun on `setImmediate` with an 8-second deadline while
  the forked worker bootstrapped. The harness was corrected to poll cooperatively every 200 ms with
  a 25-second deadline, and the first case timeout increased to 90 seconds. The failed run is
  preserved at `raw/preliminary-failed/` outside the sealed manifest.
- **Build checks.** After the correction, root typecheck (`npm run typecheck`) exited 0 and ESLint
  on the three TypeScript files exited 0.
- **Primary verification.** `scripts/verify-settlement-cutover.sh <empty dir>` exited 0 with
  **3 passed, 0 failed, 0 skipped** (28823 / 2116 / 1762 ms) on PostgreSQL 16.15 (image
  `1beaa3084eee…`, loopback port 32768) and Node 24.20.0. The manifest verified OK before and after.
  Nine persisted-state steps were recorded across the three cases. Cleanup removed the owned
  container and scratch directory; no container or scratch remained. [Primary Jest](raw/primary-jest.json)
  · [Primary persisted state](raw/primary-persisted-state.json) · [Inputs before](raw/primary-inputs-before.txt)
  · [Inputs after](raw/primary-inputs-after.txt) · [Cleanup](raw/primary-cleanup.txt) ·
  [Environment](raw/primary-environment.txt)
- **Independent review.** A separate non-authoring reviewer session verified the same sealed
  manifest and replayed the script on its own separate disposable PostgreSQL 16.15 container. It
  recorded **3 passed, 0 failed, 0 skipped** (16319 / 3452 / 2089 ms), re-verified the manifest
  after the replay, and returned **PASS**. [Independent review](independent-review.md) ·
  [Independent Jest](raw/independent-jest.json) · [Independent persisted state](raw/independent-persisted-state.json)
  · [Cleanup](raw/independent-cleanup.txt) · [Environment](raw/independent-environment.txt)

## Preservation and limits

The five protected worktrees were measured with the accepted P5b recorder before and after
verification: snapshot byte-identical with fingerprint
`a12ca5a08bffd4aec3d847e75491a47ce06165f7bd0e4e07206650cfe8efe63f` and canonical
`f07ceb4c0ae28809e98973b3aba15ac6d1e6d4cec9ba973a6dab2b31cd1af5b6`.
[Before](raw/protected-before.json) · [After](raw/protected-after.json)

The evidence is synthetic and local. It does not establish production writer exclusion by
instance, version, ingress, replay/restore tool or database principal (L-5), production migration
or recovery operations (IN-10), external provider account, mode and object provenance (CUR-14/L-9
retrieval), retention and deletion policy or Finance Operations ownership (L-4/L-6), or an
interrupted-renewal escalation path (L-11). No live provider contact, remote publication,
deployment, re-drive or compensation occurred.

Replay from the repository root with Node 24, locked dependencies and the local `postgres:16`
image:

```bash
sha256sum -c docs/evidence/wp04c3-cutover-20261215/raw/reviewed-inputs.sha256
mkdir -p /tmp/wp04c3-cutover-replay
scripts/verify-settlement-cutover.sh /tmp/wp04c3-cutover-replay
```

WP-04C3, CUR-14 and WP-04 remain **OPEN**. F-11 remains **PARTIAL** and F-22 remains **OPEN**.
O-2, IN-10 and operational ownership remain gated. Pilot and production remain **NO-GO**.
