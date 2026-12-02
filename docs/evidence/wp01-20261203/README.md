# WP-01 — P0-06 outbox lease integration evidence

**Date:** 2026-12-03  
**Branch:** `integration/continuation-20261201`  
**Campaign worktree:** `/home/cyberbeast/Projects/gym-saas-campaign-20261201`

**Verified source commit:** `e0d2ea88c7c26a397402136d298015cca2422cdb`  
**Verified code tree:** `6c234152515cb514497507e2291e4a4a478210a6`

This directory is committed after the verified source commit as a documentation-only
checkpoint. The verified code tree above is the tree the checks ran against; later
documentation commits do not change it.

## Environment

- Node `v24.20.0`; npm `11.19.0`.
- PostgreSQL: isolated campaign container at `127.0.0.1:55432`.
- Scratch database: `gym_test_outbox_wp01_20261203`; 56 migrations applied from
  zero. It was dropped after verification.
- Redis: isolated campaign container at `127.0.0.1:56379`, database 15.
  `DBSIZE` was 0 before and after every heavy run.
- No `JWT_SECRET` was exported for any Jest run. No JWT value was persisted in
  the shell.
- The API gate used the existing synthetic environment file
  `/home/cyberbeast/Projects/gym-campaign-evidence-20261202/gate.env`; the gate
  generated its own JWT and Stripe test values. Its scratch database
  `gym_gate_55f9998f` was dropped by the gate.
- Process check: a script file (command line free of the matcher words) was
  proven against a live `jest-wp01-probe` process (matched, exit 0) and then
  against the clean state (no match, exit 1). The probe and script were removed.

## Results

| Check | Result | Evidence |
|---|---|---|
| `npm run typecheck` | EXIT=0 | `typecheck.txt` |
| `npm run lint` | EXIT=0 | `lint.txt` |
| Focused hermetic outbox/poller/loyalty | 3 suites / 24 tests passed; 20.678 s | `focused-hermetic.txt` |
| Webhook, member and membership event-producer regression | 5 suites / 126 tests passed; 25.642 s | `regression-webhook-members.txt` |
| Inbox focused regression | 1 suite / 6 tests passed; 14.906 s | `inbox-focused.txt` |
| Real-PostgreSQL outbox lease | 1 suite / 4 tests passed; 14.505 s | `outbox-lease-real-db.txt` |
| Scratch database migrations | 56 migrations applied; EXIT=0 | `migrations.txt` |
| HTTP API gate | 103 pass / 0 fail / 0 skip; `RESULT: PASS (0 failed)`; EXIT=0 | `api-gate.txt` |

The real-PostgreSQL suite covers concurrent claimants splitting pending rows,
rejection of expired, foreign and older same-worker leases before mutation, one
attempt increment per lease with atomic dead-lettering on the last failure, and
transactional envelope rollback with one inbox acknowledgement.

## Residual risks (not closed by WP-01)

- Delivery is **at-least-once**, not exactly-once.
- A lease can expire while a handler is running; a second worker may dispatch
  the same event. Side effects before acknowledgement can therefore repeat.
- A worker crash after claiming but before `markAsFailed` does not increment
  `attempts`; `MAX_ATTEMPTS` bounds handled failures, not crash loops. The lease
  still expires, so no lock is retained indefinitely.
- F-04 (consumer dedupe, loyalty error handling), F-05, F-08 and F-09 remain
  open. R24 inbox consumption is still unwired.
- The outbox has no index (F-18) and no `organization_id` column (F-17); the
  organization id travels inside the envelope.
- A lost `markAsProcessed` acknowledgement is counted as unprocessed and is not
  logged; the row is reclaimed after lease expiry.

## Rollback procedure

1. Quiesce workers (`WORKERS_ENABLED=false` or stop the application). Do not
   delete outbox rows.
2. Wait longer than the lease duration (default 30 s) so in-flight leases expire.
3. Revert the integration commit `e0d2ea88`. There is no schema migration and no
   data migration.
4. Restart workers. Pending rows remain compatible with the reverted poller;
   receipts and claim columns are unchanged.
5. A handler that is mid-flight when quiescence begins may still finish; if its
   lease expired, the reverted poller will reclaim the row after expiry.
