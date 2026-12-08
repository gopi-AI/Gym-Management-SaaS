# WP-04C1A — Payment operation identity: approved design checkpoint

Date: 2026-12-09 · Campaign `/home/cyberbeast/Projects/gym-saas-campaign-20261201` ·
branch `integration/continuation-20261201` · starting HEAD
`d55804749e085b0dfd649229d23864e86f91574d`, tree
`f746094b3ead39bd7be9cd86605507a181c86780`, `src` subtree `2c61b780…`.

**This commit is policy and design only.** No application, test, migration, dependency or
configuration file is changed by it. Implementation follows in a separate commit and is
verified in a third.

## A. Register entry — WP-04C1A and WP-04C1B disposition (authoritative for this package)

The C1A policy register already exists and is not re-litigated here:
`docs/evidence/p003b1-permission-provisioning-20261204/owner-decisions.md:213-236`
("WP-04C1A payment identity owner decisions on 6 December 2026", PI-01…PI-16). It records:
*"The owner accepted the WP-04C1 assessment and authorized additive Stage 1 execution with
exactly one forward migration."* It has been deferred at every subsequent checkpoint
("WP-04C1A remains deferred and its recorded policy decisions carry forward").

| Package | Recorded policy basis | Disposition in this checkpoint |
| --- | --- | --- |
| **WP-04C1A** (payment identity protection, Stage 1) | PI-01…PI-16, approved 6 Dec 2026 | **Sufficient authority. Implemented here, bounded to PI-01…PI-16.** |
| **WP-04C1B** (payment identity *completion*, incl. provider request identity and O-2/R-1 changed-body replay) | **none** — the identifier appears only in the package-renaming note (`wp04c2p1-baseline-20261207/raw/package-renaming.md:18`: "payment identity protection and completion"). No decision row, no scope, no acceptance corpus anywhere in the repository. | **NOT AUTHORIZED. Not implemented, not designed, not guessed.** Recorded as a blocker (§J) requiring a new owner decision. |

PI-14 is explicit that the provider boundary is out of Stage 1: *"Preserve original provider
keys, reserve raw keys for provider-capable and unknown rows, and exclude manual recordings
from charging. **Expanded provider acceptance remains separate.**"* PI-13 forbids inferring
missing provenance. Therefore the durable **provider request identity** invariant requested
in the C1A/B brief belongs to C1B/C3 scope and is **not** claimed here; what this package
delivers is the durable **internal** operation identity, which is the stated prerequisite.

## B. Current identity and retry paths (measured, not assumed)

| Path | Source | Identity today |
| --- | --- | --- |
| Manual desk recording `POST /v1/invoices/{id}/payments` | `src/finance/services/payments.service.ts:104-232` | `idempotency_key = dto.idempotency_key?.trim() ?? manual:{invoiceId}:{uuid}` (`:107`) |
| Renewal collection (worker) | `src/memberships/services/memberships.service.ts:503-589` | `membership-renewal:{membershipId}:{renewalDate}` (`:503`) |
| Refund | `src/finance/services/refunds.service.ts:145` | `refund:{paymentId}:{uuid}`; org-scoped unique index (out of C1A scope) |
| Gateway charge | `payments.service.ts:369-428` → `stripe-payment-gateway.adapter.ts:101` | passes `payment.idempotency_key` as the provider idempotency key |
| Retry bookkeeping | `payments.service.ts:457-556` | `retry_count`, `last_attempt_at`, `next_retry_at`, `last_failure_reason` on the payment row |

Database state today:

| Object | Definition | Source |
| --- | --- | --- |
| `UQ_finance_payments_idempotency_key` | **UNIQUE (`idempotency_key`) — global, not tenant-scoped** | `src/migrations/1788965263234-CreateFinanceSchema.ts:131-133` |
| `UQ_finance_refunds_org_idempotency` | UNIQUE (`organization_id`, `idempotency_key`) | `…1788965263260-AddPaymentGatewayAndWebhookEvents.ts:13` |
| `FINANCE_PAYMENTS` | no kind, no binding, no request fingerprint; `transaction_id` nullable and gateway-written only | `src/finance/entities/payment.entity.ts` |

### B.1 The five measured gaps this creates

1. **Replay is unverified.** `:114-117` returns *any* row with the same key and organization,
   whatever its amount, method, invoice or date. A second request with the same key and a
   different amount silently receives the first payment as if it had been honoured. (Forbidden
   by the brief: "Do not reconstruct a materially different amount, currency or request under
   an existing idempotency key.")
2. **Key lookup precedes authorization-of-target and the invoice lock.** `:114` runs before
   `:121` `loadInvoiceForUpdate`, so replay is evaluated outside the invoice lock and before
   the target invoice's scoped ownership is established (PI-09 requires the opposite).
3. **A global-index collision returns HTTP 500.** The catch at `:224-229` looks the key up
   **within the caller's organization**; when the winner belongs to another tenant nothing is
   found and the raw unique violation escapes. PI-08 requires a generic 409 with no disclosure.
4. **No kind.** Manual recordings and renewal collections are indistinguishable in the table,
   so nothing can reserve the renewal namespace or prevent cross-kind reuse (PI-02, PI-12).
5. **No durable request meaning.** Nothing records what the key was created *for*, so a
   historical key cannot be distinguished from a coincidental reuse (PI-03, PI-13).

### B.2 What is already correct and must not regress

Organization-scoped lookup (`:115`, `:226`), invoice row lock serialization (`:121`), the
over-payment and credit-note ceilings, `PaymentSucceeded.v1` enqueued on the same transaction
(`:209-217`), manual rows written `succeeded` so the gateway can never charge them, the
provider call always **outside** the transaction (`memberships.service.ts:593-599`), and the
optional-key / trim / server-generation behaviour (PI-11).

---

## C. Proposed durable identity model (one additive migration)

`FINANCE_PAYMENTS` gains three columns and two indexes. Nothing is dropped, renamed or
backfilled.

| Object | Definition | Policy |
| --- | --- | --- |
| `operation_kind` | `varchar(16) NOT NULL DEFAULT 'unknown'`, `CHECK (operation_kind IN ('unknown','manual','renewal'))` | PI-02: new rows are classified by their trusted writer; historical rows stay `unknown` |
| `request_binding` | `jsonb NULL` | PI-03: complete versioned binding, written only by the trusted writer |
| `request_binding_version` | `smallint NULL`, `CHECK (request_binding_version IS NULL OR request_binding_version = 1)`, `CHECK ((request_binding IS NULL) = (request_binding_version IS NULL))` | PI-03: malformed or unknown versions cannot be created, and a stored row is internally consistent |
| `IDX_finance_payments_org_idempotency` | `(organization_id, idempotency_key)` | PI-01: tenant-scoped identity lookup |
| `IDX_finance_payments_kind_invoice` | `(operation_kind, invoice_id)` | PI-12: trusted-classification and authoritative-relationship verification |

Retained **unchanged**: `UQ_finance_payments_idempotency_key` (global) — PI-01 "retain the
stronger global index through Stage 1", PI-15, PI-16 — plus every other index and column.

### C.1 Binding version 1 (exact shape)

```
{
  "version": 1,
  "organization_id": "<uuid>",         // authorized org, never client-supplied
  "kind": "manual" | "renewal",        // trusted writer classification
  "invoice_id": "<uuid>",
  "member_id": "<uuid>",
  "amount_canonical": "<string>",      // money.canonical — PI-04, no precision/rounding change
  "payment_method": "<string>",
  "reference_present": true|false,     // PI-05: omitted vs null are distinct, both matchable
  "reference_value": "<string|null>",  // exact supplied text, never trimmed
  "date_mode": "server" | "explicit",  // PI-06
  "date_instant": "<ISO-8601|null>",   // resolved instant for explicit intent
  "date_supplied": "<string|null>"     // the client's original lexical form
}
```

`currency` is deliberately absent: a payment has no currency column (CUR-02) and inherits it
through `invoice_id`, so pinning the invoice pins the denomination. A separate currency field
would be a second, disagreeing source of truth (CUR-04).

## D. Replay decision rule (PI-04…PI-08, PI-12, PI-13)

Evaluated **under the invoice row lock, after authorization** (PI-09):

| Condition on the existing row | Outcome |
| --- | --- |
| `operation_kind = 'unknown'` (historical) | **409** — identity unresolved, never guessed (PI-13) |
| binding missing, malformed, or version ≠ 1 | **409** — cannot verify (PI-03, PI-12) |
| `kind` ≠ request kind | **409** (PI-02, PI-12) |
| binding `organization_id` ≠ authorized org | **409** (defence in depth) |
| binding `invoice_id` ≠ request target | **409** |
| `amount_canonical` ≠ request canonical amount | **409** (PI-04) |
| `payment_method` differs | **409** |
| `reference_present`/`reference_value` differ | **409** (PI-05) |
| `date_mode` differs, or both explicit with different instants | **409** (PI-06) |
| all equal | **replay**: stored payment, HTTP **201**, **zero** writes and events (PI-07), including after settlement |

The 409 body is the generic `ConflictException` message; it never names the winning
organization, amount or key (PI-08). When the *global* index rejects an insert and no row
exists in the caller's tenant, the outcome is the same generic 409 — never a 500 and never a
lookup outside the authorized tenant.

## E. Transaction and concurrency boundaries

1. Authorize the organization **before** any key lookup (PI-09).
2. Open the transaction; take the invoice row lock (`loadInvoiceForUpdate`) — the scoped
   ownership check.
3. Evaluate replay **inside** that lock, before new-payment eligibility (PI-09).
4. Insert with kind + binding, apply the invoice transition, enqueue `PaymentSucceeded.v1` —
   one transaction (PI-10, unchanged).
5. A same-key concurrent loser rolls back and recovers by re-reading its own tenant's row
   (PI-10); a same-invoice loser waits on the lock and then sees the winner's payment.
6. **No database lock is ever held across a provider call.** Manual recording performs no
   provider call; the renewal/retry gateway call stays outside the transaction
   (`memberships.service.ts:593-599`, `payments.service.ts:369-428`), unchanged.
7. `process()` refuses to charge a payment classified `manual` (PI-14).

## F. Legacy compatibility

| Concern | Disposition |
| --- | --- |
| Pre-existing rows | `operation_kind='unknown'`, binding NULL. **No backfill.** |
| Replay of a historical key | **409 refusal** — the only behaviour change, and the one PI-12/PI-13 require |
| Historical pending payments | left pending, never terminalised, never re-keyed (PI-13) |
| HTTP contract | unchanged: same route, same DTO, same 201 body, same 400/403/404 paths |
| Error surface | one **new** 409 on incompatible reuse / global collision, replacing a 500 |
| Manual payment semantics | unchanged ceilings, credit-note rule, `succeeded` at write, one event |
| Refund semantics | untouched |
| Migrations | all 64 accepted migrations immutable; one new forward migration |

---


## G. Exact implementation allowlist

| # | Path | Nature |
| --- | --- | --- |
| 1 | `src/migrations/1798000000002-AddPaymentOperationIdentity.ts` | **new** — one forward migration |
| 2 | `src/migrations/__specs__/1798000000002-AddPaymentOperationIdentity.spec.ts` | **new** — hermetic migration spec |
| 3 | `src/finance/entities/payment.entity.ts` | modified — three columns, two indexes |
| 4 | `src/finance/payment-identity.ts` | **new** — pure build/classify/compare helpers, no I/O |
| 5 | `src/finance/services/payments.service.ts` | modified — authorize → lock → replay order, binding write, 409 classification, manual-charge refusal |
| 6 | `src/memberships/services/memberships.service.ts` | modified — trusted `renewal` classification + binding on the renewal payment write |
| 7 | `src/finance/payment-identity.spec.ts` | **new** — hermetic unit corpus |
| 8 | `src/finance/services/payment-identity.integration.spec.ts` | **new** — DB-gated acceptance/concurrency corpus |

Nothing else. No dependency, permission, DTO, event-contract, controller or refund change; no
backfill; no global-index retirement.

## H. Acceptance corpus

Hermetic (`payment-identity.spec.ts`): binding construction for every intent combination;
every conflict row of §D; canonical-amount equality across equivalent lexical forms;
reference omitted-vs-null; explicit-vs-server date intent; malformed/unknown-version bindings;
kind mismatch.

DB-gated (`payment-identity.integration.spec.ts`, real PostgreSQL, controlled local gateway
double):

| # | Case |
| --- | --- |
| 1 | duplicate submission, identical payload → one row, one event, same payment id |
| 2 | concurrent processing of the same request → one row, one event, both see the same id |
| 3 | same-key equivalent replay **after settlement** → 201, zero additional effects |
| 4 | same-key **changed amount** → 409, no row, no event |
| 5 | same-key changed **currency** (same key, invoice in another currency) → 409, no row |
| 6 | same-key changed method / reference / date intent → 409 each |
| 7 | **cross-tenant** key collision → 409, no disclosure, no row in the second tenant |
| 8 | interruption **before** request construction → no payment; retry with the same key creates exactly one |
| 9 | interruption **after** commit, response lost → replay returns the same payment, no second charge |
| 10 | ambiguous provider outcome → the pending row keeps its key, no new key, no reissue |
| 11 | historical pending payment → untouched, replay refused |
| 12 | retry with unchanged authoritative request → 201 replay |
| 13 | refusal of unsafe historical replay → 409 generic |
| 14 | manual payment preservation: ceiling, credit note, `succeeded`, single event |
| 15 | no false settlement: a conflicting replay leaves invoice status and totals unchanged |

Behavioural controls: three mutants of the decision rule (ignore amount, ignore kind, treat
`unknown` as replay) each must be killed, with restoration proven by hash.

## I. WP-04C3 dependencies (recorded, not entered)

C1A gives C3 a durable internal operation identity to reconcile against. C3 additionally needs
a durable **provider** request identity and provider response record (C1B), the O-2/R-1
changed-body replay ruling, and a settlement-reconciliation policy. **None of those is created
or claimed here.** Gateway expansion remains BLOCKED.

## J. Blockers this checkpoint records

| # | Blocker | Needs |
| --- | --- | --- |
| J.1 | **WP-04C1B has no recorded policy** — provider request identity, changed-body replay (O-2/R-1) and durable provider response identity are unspecified | a new owner decision defining C1B; not guessed here |
| J.2 | Legacy rows become replay-refusing (409) by design | owner acknowledgement that this is the intended PI-13 outcome |
| J.3 | Timezone-less `payment_date` forms are accepted by `@IsDateString()` and resolve in the process time zone (PI-06 "report any accepted timezone-less form that cannot be deterministic") | reported, not fixed — restricting the lexical forms would be a public-contract change |

## K. Approval state

Implementation of §G proceeds **only** on the authority of PI-01…PI-16 as recorded in the
register. No new business or identity decision is invented by this checkpoint: where the
register is silent (index names inside the PI-15 allowance, the binding key spelling) the
choice is mechanical, recorded in §C/§C.1, and reversible in a single additive migration.

