# WP-04C2-P1-V1 — coverage reconciliation (verification package, stopped early)

## Outcome

**Coverage reconciliation found substantive in-scope monetary arithmetic gaps, so the expensive
closure campaign was not started** (§5 stop condition). No source, test, manifest, lockfile, gate,
contract, permission or migration was changed. This document is the durable record of the census.

## Checkpoint (measured)

- HEAD `6046472f2fc2e0fa1705fc0213eebf4130278588`, tree `b97198960c2474a701653d8525e11dc2afec1973`
- Branch `integration/continuation-20261201`, worktree **clean**
- Ancestry of `0ee34784`, `0b5de90c`, `5f81a1a4`, `89dd4486`, `6046472f`: all ancestors **OK**
- Changed paths per commit exactly as reported: V-01 (1 spec), dependency (manifest + lock), implementation
  (9 paths), evidence (4 docs paths). No unauthorised path.
- **61** migrations, **all 61 hashes match** the recorded baseline
- **147** gate definitions; `git diff e69f55bb HEAD -- scripts/api-gate.js` has **no removed lines**
  (append-only); `"decimal.js": "10.6.0"` exact; manifests unchanged
- Prospective fingerprint before-state `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`
  — matches the expected digest

## Call-site census (the finding)

| # | File:line | Operation | Representation | Status |
| --- | --- | --- | --- | --- |
| 1 | `invoices.service.ts:310-311` | `outstanding = max(0, total − paid − credited)` — **Model A balance** | binary float subtraction → `toMoney` | **GAP (material)** |
| 2 | `dunning.service.ts:72-75` | same formula, duplicated inline | binary float subtraction → `toMoney` | **GAP (material)** |
| 3 | `credit-notes.service.ts:126-141` | `splitCredit`: `(gross × tax) / total`, clamp, `gross − tax` | binary float multiply **and divide** | **GAP (material)** |
| 4 | `refunds.service.ts:166` | `refundable = payment − alreadyRefunded` | binary float subtraction | **GAP** |
| 5 | `credit-notes.service.ts:179` | `creditable = total − alreadyCredited` | binary float subtraction | **GAP** |
| 6 | `payments.service.ts:160,163,276`; `refunds.service.ts:170,173`; `credit-notes.service.ts:181,184`; `dunning.service.ts:76`; `invoices.service.ts:611` | settlement / refund / credit ceilings and void guard | binary float **comparison** of 2 dp money | **must convert or justify** |
| 7 | `ledger.service.ts:211,220,282,324` | `Number(days_overdue)`, `Number(invoice_count)`, `Number(payment_count)` | counts and days | **compliant** — not money |
| 8 | `ledger.service.ts:217-219,283,292,325-327,337` | report values | SQL `SUM(numeric)` strings through `toMoney`/`sumMoney` | **compliant** — exact at source and through the helper |
| 9 | `finance.constants.ts:170-171` | retry backoff `Math.pow`/`Math.min` | milliseconds | **compliant** — not money |
| 10 | `invoices.service.ts:561` | `unit_price: Number(netAmount)` | exact 2 dp string → DTO `number`, re-parsed exactly at persistence | **acceptable boundary**, documented |

Every one of the GAP rows sits in a file that the approved allowlist already covered; rows 1 and 2 are
pre-existing expressions that the implementation did not touch, and row 3 is the credit-note arithmetic
that the previous authorization explicitly put in scope ("convert arithmetic to exact representations
only within the existing per-note allocation policy"). Changing `toMoney` made these *rounded*
correctly; it did not make them *computed* exactly.

## C-15 HTTP reachability (measured)

`memberships.controller.ts` exposes `POST :id/discount` but **no renewal route** (`grep -rn renew
src/memberships/controllers` → none). `createForMembershipSale` has exactly two callers:
`memberships.service.ts:542` (renewal preparation, worker-driven) and `:799` (sale, whose discount
lookup is structurally dead because the membership is inserted in the same transaction). A discount
therefore cannot reach an invoice over HTTP. `fin-precision-03` is **not implementable** against the
existing contracts; P-02 exercises the real service method and real persistence instead. That is an
**owner-exception decision**, not something this package may declare satisfied.

## R-04 (measured by inspection)

A `unit_price` above `numeric(15,2)` now fails at `assertPersistable` **before persistence**, inside the
caller's transaction (complete rollback), classified `MoneyIntegrityError` → **HTTP 500**, not 400. It is
no longer a PostgreSQL overflow, but the classification is still wrong for a client-supplied value.
**R-04 stays PARTIAL.**

## Restored-candidate evidence gap closed here

The prior package recorded mutant, failure, restore hash and pass, but not a post-restore assertion rerun.
Executed now on the restored source: `money.spec.ts` **11 passed / 11 total**.

## Not executed (because of the §5 stop)

Root lint, contracts build, backend build, migration-loader fitness, permission catalog, the 96-skipped
Finance reconciliation, every PostgreSQL regression suite, and the 147-check compiled HTTP gate.
No gate result is claimed. The gate environment failure from the previous package is also unresolved.

F-22 OPEN · F-11 PARTIAL · ML-08 unresolved · WP-04C1A deferred · F-21d/F-32/F-38/F-46 OPEN ·
R-07 unresolved · **R-04 PARTIAL** · pilot NO-GO · production NO-GO.
