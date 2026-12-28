# WP-04E local acceptance record

The owner approved OD-E01 and OD-E02 against delivered baseline
`fd9ba437fe30f3b0c4f719eb85b9cf28f0aaf2f8` on 13 December 2026. The
invoice-status follow-up authorized `closed_no_charge`, a null `paid_at`,
and only the additive schema and compatibility work required by WP-04E.

## OD-E01 settlement after cancellation

Cancellation and settlement serialize on the linked invoice while a provider
payment is pending. A provider success that commits after cancellation retains
its payment, invoice settlement, provider evidence and ordinary payment event.
The same transaction records one Finance Operations observation per tenant and
payment. The record links the invoice, membership and available cancellation
history to the underlying payment. A success committed before cancellation
does not create an observation. The membership finalization guard preserves
terminal cancellation and the existing membership dates when cancellation wins
before finalization.

The observation is a durable database assignment. Local verification assigned
it to `wp04e-synthetic-finance-operations` through
`WP04E_FINANCE_OPERATIONS_RECIPIENT`. The default `finance_operations` is a
logical queue. Actual Finance Operations ownership, access and monitoring
remain deployment prerequisites. No automatic refund, credit or reinstatement
is part of this decision.

## OD-E02 fully discounted renewal

The existing exact monetary calculation determines the authoritative invoice
total and persists the discount snapshot. Under the membership and invoice
serialization, the transaction checks the frozen discount and zero total,
closes the invoice, advances dates, and saves the renewal history and
`MembershipRenewed.v1` together. A scoped, unique history reference records
the fulfilled cycle. Previously fulfilled invoices cannot be reused for a later
cycle even when they were issued after that cycle became due.

Invoice history and the explicit status filter include `closed_no_charge`.
The outstanding filter, ledger counts and ageing, dunning and collection
exclude it. The invoice carries a null `paid_at` and no payment, payment event,
cash receipt, revenue or payment count is introduced. Positive invoices retain
the existing evidence-backed settlement path. The new migration adds an
invoice-state check, cycle uniqueness and the reconciliation observation
table. It carries no historical invoice update.

## Evidence

- The earlier correction's five PostgreSQL passes and ten lifecycle passes
  remain attributable to the original candidate. Its
  [original receipt](../wp04e-fd9ba43/raw/finalization/postgres-receipt.json)
  and [execution digest](../wp04e-fd9ba43/raw/finalization/execution-receipt.json)
  are carried forward. The reconstructed [patch](raw/cancellation-correction.patch.txt)
  and [fixture](raw/cancellation-original-fixture.ts.txt) reproduce both
  original source SHA-256 values.
- The [synthetic PostgreSQL receipt](raw/postgres-receipt.json) records the
  exact checked cases, source hashes, migration order, owned fixture cleanup
  and loopback-only access. Restart checks reconstructed the services and
  opened fresh PostgreSQL connections against the committed database.
- The failed [assertion trial](raw/first-trial-receipt.json) used the wrong
  shape for a serialized outbox payload. The subsequent
  [schema fixture trial](raw/schema-guard-trial-receipt.json) passed the 17
  WP-04E cases and positive discount regressions, then stopped at a legacy
  fixture's exact count of 66 migrations. The compatibility adjustment names
  the sole WP-04E migration explicitly and retains the historical count.
- The [backend checks](raw/backend-tests.log.txt) and
  [frontend status check](raw/web-status.log.txt) record the focused
  compatibility results. [Independent acceptance](raw/independent-acceptance.md)
  identifies the exact accepted implementation tree.

O-2 and IN-10 remain operationally gated. Pilot and production remain
**NO-GO**. The local verification used no production resources or live
provider contacts.
