# WP-04C2-P4 — Provider-specific currency and exact amount conversion

**Checkpoint 1 — approved policy and design.** Date 2026-12-08. Campaign worktree
`/home/cyberbeast/Projects/gym-saas-campaign-20261201`, branch
`integration/continuation-20261201`.

This document is the **design/policy checkpoint required by §11 of the P4
authorization**. It is committed **before** any permanent source implementation,
which is the process order the owner established as a standing rule after the
accepted P3 governance exception (`C`). It contains **no implementation**; the
implementation and its evidence are recorded in the same directory by later
commits.

Boundary statement, stated once and intended to apply to every claim below:
WP-04C2-P4 implements **provider currency selection and exact amount conversion**.
It does **not** complete external settlement reconciliation (WP-04C3), payment
identity redesign (WP-04C1A/B), historical currency backfill or financial repair,
historical reporting correction, database constraint activation (P5) or gateway
expansion. Pilot remains **NO-GO**; production remains **NO-GO**; WP-04 remains
**OPEN**.

---

## A. Recorded bounded P3 closure

The owner **accepted bounded local closure of WP-04C2-P3 — Currency Validation,
Enforcement and Organization Currency Freeze**, on the evidence package
`docs/evidence/wp04c2p3v2-20261208/`. Recorded accepted results, as reported and
accepted (not re-measured in this session):

| Accepted P3 result | Value |
| --- | --- |
| Backend unit suite | 1797 passed, 0 failed |
| Mandatory gated integration inventory | 481 passed, 0 failed, 0 unexecuted |
| Additional service-level acceptance | 34 / 34 |
| Behavioural controls C1–C6 | detected and restored |
| Compiled HTTP gate | 147 passed, 0 failed, 0 skipped |
| Migration-loader fitness | 11 / 11 |
| Production permission-catalog assertions | PASS |
| Root typecheck, lint, contracts and backend builds | PASS |
| Accepted migrations | all 62 preserved |
| Protected-worktree fingerprints | before-state, after-cleanup and post-commit all match |

Dispositions accepted **as already recorded**, not re-litigated here:

- **G-1** — the conservative plan-currency immutability policy stands as the
  approved policy.
- **C** — the P3 governance chronology deviation is accepted as a bounded,
  recorded exception for P3 only; the standing rule it established (design
  checkpoint committed before permanent implementation) is honoured by this
  document.
- **OBS-1** — accepted **narrowly**: a supported free membership that creates no
  financial transaction may retain its existing behaviour. This does **not**
  authorize incompatible invoice creation, paid renewal, financial relabelling
  or subsequent incompatible monetary activity.
- **OBS-2** — accepted: the relevant coordination invariants are **freshness,
  lock ordering and transaction lifetime**, not blocking alone.

### A.1 Evidence qualifications retained

These qualifications are carried forward in effect and are **not** upgraded by
this package:

1. **Permission-catalog assertions** were executed through a scratch harness
   (`wp04c2p3v2-20261208/raw/catalog-check.cjs.txt`) because the committed
   verifier `scripts/verify-production-permission-catalog.cjs` is
   checkpoint-pinned (`assert.equal(current.ledger.length, 58)`). Its **original
   assertions are preserved** in that harness, which asserts the same catalogue
   invariants against the current schema. This package does **not** claim
   execution of the unchanged verifier against the current 62-migration schema.
2. **C-15 worker-path invariants** are established by the **committed, DB-gated**
   `src/memberships/services/memberships-discount-renewal.integration.spec.ts`,
   which drives `renewDueMemberships` — the real worker entry point — on real
   PostgreSQL, plus the hermetic `membership-expiry.worker.spec.ts` in the unit
   suite. The approved HTTP coverage substitution is preserved: no HTTP gate
   check is claimed to cover the C-15 worker path.
3. The **34 additional acceptance cases and the behavioural controls** have
   reproducible retained artifacts: the harness source is archived at
   `wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt`, and each
   control retains its pristine/mutant/restored hashes, mutation diff and logs
   under `raw/c-*` and `raw/c2-*`. They are **temporary** verification harnesses,
   **not** permanent regression coverage, and are described that way.
4. **Test-identity reconciliation** is preserved: the 34 service-level cases and
   the 147 HTTP checks are not counted as members of the 481 gated inventory, and
   the 481 is not re-counted inside the 1797 hermetic unit passes. This package
   adds its own new tests and reconciles them the same way (§J, §M).

**No new verification of P3 behaviour was performed in order to record this
acceptance.** The P3 campaign was not repeated. P3 closure is application-layer
closure, not database-level or deployment acceptance.

---

## B. Starting checkpoint (MEASURED in this session, before any modification)

| Item | Expected | Measured | Result |
| --- | --- | --- | --- |
| Campaign branch | `integration/continuation-20261201` | `integration/continuation-20261201` | exact |
| HEAD | `b5a09bec512dc35b32e0b6bffa2e5536d6add5e2` | same | exact |
| HEAD tree | `17f211afff40707ff918a3506705a81cb7872e01` | same | exact |
| Campaign worktree | clean | `git status --porcelain -uall` → 0 entries, 0 staged | clean |
| P3 implementation commit | `8589e5bdd21fce0d2699128a0dac4b7be9d84e77` | same; `merge-base --is-ancestor … HEAD` exits 0 | exact |
| P3 implementation tree | `d57e27fed907dfacc217f3a4e1362428a451dfe3` | same | exact |
| Unchanged P3 source subtree | `9c4bf21d94225512864ea2528fc7bb0538e8f9e9` | `git rev-parse HEAD:src` → same | exact |
| Documentation-only delta since P3 | no `src`/`scripts`/`packages`/`apps` change | `git diff --name-only 8589e5bd HEAD \| grep -vc '^docs/'` → `0` | exact |
| Accepted migrations | 62 identities + hashes | 62 files; per-file sha256 diff vs `wp04c2p3v2/raw/migration-hashes-after.txt` empty | exact |
| HTTP gate definitions | 147, byte-for-byte and in order | `node scripts/api-gate.js --list-checks` → 147 lines, byte-identical to `wp04c2p3v2/raw/http-definitions-now.txt`, sha256 `aea98abf…f7255` | exact |
| HTTP definition identifiers | unique | 147 distinct ids across 147 rows | unique |
| `decimal.js` | exact `10.6.0` | root `package.json` → `"decimal.js": "10.6.0"` | exact |
| Manifests / lockfile / contracts / permissions / configuration | unchanged since P3 | covered by the docs-only delta above | unchanged |
| P1 arithmetic preservation | `src/finance/finance.constants.ts` sha256 `28a113f6…64572` | same | preserved |
| Protected-worktree fingerprint (5 worktrees, committed recorder) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | re-ran `preservation-method.py` **before any change** → same digest | exact |

No unexpected discrepancy. No stop condition at the checkpoint.

**Resources.** Pre-existing services are left untouched: system PostgreSQL
`127.0.0.1:5432`, `gym-postgres` (`:5433`), `gym-redis` (`:6379`) — verified
unchanged in the closing report's cleanup section. This package uses
**independently owned** scratch PostgreSQL
(`wp04c2p4-pg`, `127.0.0.1:55432`) and Redis (`wp04c2p4-redis`,
`127.0.0.1:56379`), created and removed by this package.

---

## C. Gate 1 — provider and financial-operation census

Measured from committed source at the checkpoint HEAD. **One provider exists in
the repository: Stripe.** There is no second adapter, no multi-provider
abstraction and no provider switch. `PAYMENT_GATEWAY` is bound at
`src/finance/finance.module.ts:113` to the Stripe adapter when `STRIPE_SECRET_KEY`
is set, and to `UnavailablePaymentGateway` otherwise.

Installed SDK: `stripe@18.5.0` (`node_modules/stripe/package.json`), whose
declared latest API version is `2025-08-27.basil`
(`node_modules/stripe/types/lib.d.ts:30`).

### C.1 Every provider-facing financial operation

| # | Operation | Provider · adapter | Source entry point | Actual SDK contract | Currency source **today** | Amount source **today** | Required provider representation | Conversion **today** | Authoritative financial root | Transaction + idempotency boundary | Existing error/refusal behaviour | Downstream settlement effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Create + confirm PaymentIntent with a saved method (staff-initiated charge) | Stripe · `StripePaymentGatewayAdapter.charge` | `PaymentsService.process` ← `POST /v1/payments/:id/process` (`finance:record-payment`) | `paymentIntents.create(params, { idempotencyKey })` | **hardcoded literal `'usd'`** (`stripe-payment-gateway.adapter.ts:30`) — read from nowhere | `payment.amount` (`FINANCE_PAYMENTS.amount`, `numeric(15,2)` string) | positive **integer** in the currency's smallest unit + lowercase ISO-4217 code | `Math.round(Number(payment.amount) * 100)` — binary float, fixed ×100 | `TENANCY_ORGANIZATIONS` → `FINANCE_INVOICES.currency` → `FINANCE_PAYMENTS` (FK `invoice_id`) | Provider call **outside** any transaction; outcome applied in its own transaction (`applyRetryOutcome`, `maxAttempts: 1`); idempotency key = `payment.idempotency_key` (unique index) | provider exception → `failure` outcome (`PAYMENT_NOT_SUCCEEDED` / `GATEWAY_ERROR`); non-`succeeded` status → `PAYMENT_NOT_SUCCEEDED` | `PaymentSucceeded` / `PaymentFailed` outbox events; invoice status recomputed by `applySuccessfulPaymentToInvoice` |
| O2 | Same charge, **worker-driven retry / collection** | Stripe · same | `PaymentRetryService.retryDuePayments` ← `PaymentRetryWorker` → `PaymentsService.attemptWithSavedMethod` | same | same literal | same | same | same | same | call outside transaction; backoff `paymentRetryDelayMs`, `MAX_ATTEMPTS = 3`; the same idempotency key on every retry | no saved method → `NO_SAVED_PAYMENT_METHOD`, `gatewayStatus: 'not_attempted'`; not configured → skipped run, no mutation | the same two events |
| O3 | Same charge, **membership renewal auto-collection** | Stripe · same | `MembershipsService.renewOne` → `attemptWithSavedMethod(..., maxAttempts: 1)` (`memberships.service.ts:598`) | same | same literal | `invoice.total_amount` copied into a `pending` payment (`memberships.service.ts:584`) | same | same | `FINANCE_INVOICES` of the renewal | after the renewal transaction commits; one attempt | as O1 | the same two events; on success the membership end date is extended |
| O4 | **Refund** | Stripe · `StripePaymentGatewayAdapter.refund` | **no production caller** — `RefundsService` deliberately does not inject `PAYMENT_GATEWAY` (P3-02 manual refunds) and DEF-14 deleted the webhook refund branch | `refunds.create({ payment_intent, amount, metadata }, { idempotencyKey })` | **none supplied** (the provider inherits the charge currency) | `refund.amount` | integer in the smallest unit; `currency` is **optional** on refunds | `Math.round(Number(refund.amount) * 100)` — binary float | `FINANCE_REFUNDS` → `FINANCE_PAYMENTS` → `FINANCE_INVOICES` | unreachable | unreachable | none |
| O5 | Webhook **receive / verify** | Stripe · `GatewayWebhookService.receive` | `POST /v1/webhooks/stripe` (`@Public`, signature-authenticated) | `webhooks.constructEvent(rawBody, signature, secret)` | n/a (inbound) | n/a | n/a | n/a | `FINANCE_WEBHOOK_EVENTS` | insert + unique index on `provider_event_id`; no lock held | invalid signature → `400`; duplicate delivery → `received: true` | none by itself |
| O6 | Provider **response interpretation** | Stripe · `WebhookEventProcessor.processOne` | worker `processBatch` (lease, attempt ceiling) | `Stripe.Event` payload; only `payment_intent.succeeded` / `payment_intent.payment_failed` change state (DEF-06) | **not read** | **not read** | n/a | n/a | `FINANCE_WEBHOOK_EVENTS` → `FINANCE_PAYMENTS` via `metadata.paymentId` | one transaction per event, `pessimistic_write` on the event row; `FOR UPDATE SKIP LOCKED` claim | org mismatch → event **parked** `dead_lettered` (DEF-13); non-UUID/absent reference → recorded, no state change | `PaymentsService.applyGatewayOutcome` — the only path that settles a payment from a provider |
| O7 | No provider configured | none · `UnavailablePaymentGateway` | DI binding | n/a | n/a | n/a | n/a | n/a | n/a | n/a | `GATEWAY_NOT_CONFIGURED`; the worker reports a skipped run and mutates nothing | none |

**Pending and ambiguous financial states.** `FINANCE_PAYMENTS.status` is
`pending | succeeded | failed`. A `pending` row is terminal-ambiguous: the
provider may have accepted a request whose outcome was never observed (retry
ceiling reached, a crash between request and `applyGatewayOutcome`, or a webhook
that never arrived). `gateway_status` / `gateway_response` record what was last
observed. **P4 changes none of this**; it changes only what is placed into a *new*
request.

**Existing idempotency-key generation and replay.** `payment.idempotency_key` is
either client-supplied or server-generated (`manual:${invoiceId}:${uuid}` for
manual recordings; the renewal path builds its own key); it is unique per table
(`FINANCE_PAYMENTS` unique index) and is passed verbatim to the provider as
`{ idempotencyKey }`. Replay semantics are unchanged by P4 (§I).

### C.2 Located hardcoded currency literals and unconditional scaling

| Location | Content | Classification |
| --- | --- | --- |
| `src/finance/services/stripe-payment-gateway.adapter.ts:30` | `currency: 'usd'` | **the defect P4 corrects** (CUR-04) |
| `src/finance/services/stripe-payment-gateway.adapter.ts:29` | `Math.round(Number(payment.amount) * 100)` | **the defect P4 corrects** (CUR-04/CUR-05) |
| `src/finance/services/stripe-payment-gateway.adapter.ts:65` | `Math.round(Number(refund.amount) * 100)` | provider refund amount conversion on an unreachable path (§H) |
| `src/memberships/dto/create-membership-plan.dto.ts:15`, `update-membership-plan.dto.ts:14` | `SUPPORTED_CURRENCIES = ['USD','EUR','GBP','CAD','AUD','INR','JPY','AED']` | plan allowlist — **not** a provider capability list; **not modified** (CUR-11: JPY is not removed) |
| `src/scripts/bootstrap-dev.ts:178` | dev seed `currency: 'USD'` | dev fixture, not a provider request; **not modified** |
| `src/finance/services/ledger.service.ts:154` | `SELECT currency FROM "TENANCY_ORGANIZATIONS"` | reporting currency (CUR-06 / P5); **not modified** |

### C.3 Every binary-float expression in provider monetary conversion

There are exactly **two** in provider request construction, both in
`stripe-payment-gateway.adapter.ts` (`:29` charge, `:65` refund), and both are
`Math.round(Number(<decimal string>) * 100)`. No `parseFloat`, no
`Number(...).toFixed(...)` and no other `* 100` appears on a provider-facing path
(repository search). §J separates what is **measured** about those expressions
from what is **inferred**.

### C.4 Census scope statement

This census is targeted, not a broad financial-architecture reassessment. It
covers provider-facing operations and the currency/amount sources that feed them.
It does **not** re-open the P3 writer census
(`wp04c2p3-20261207/raw/writer-census.md`), which remains the authority for which
writers create applicable financial history.

---

## D. Gate 2 — provider capability matrix

**Retrieval date: 2026-12-08.** Installed SDK `stripe@18.5.0`; SDK-declared API
version `2025-08-27.basil`. Sources read: `docs.stripe.com/currencies` (`.md`),
`docs.stripe.com/api/payment_intents/create`, `docs.stripe.com/api/refunds/create.md`,
`docs.stripe.com/payments/currencies/localize-prices.md`,
`docs.stripe.com/payments/currencies/settlement-payouts.md`.

### D.1 Operation-level matrix

| Property | O1–O3 `paymentIntents.create` | O4 `refunds.create` |
| --- | --- | --- |
| Currency parameter | required, `string`: "Three-letter ISO currency code, in lowercase. Must be a supported currency." (`PaymentIntents.d.ts:96-98`) | **optional**, same ISO-lowercase form; "We always refund the customer the exact amount they paid and in the currency they paid in" (localize-prices) |
| Currency-code formatting | lowercase ISO-4217; "Make sure to use all lowercase letters when entering the three-letter ISO code in any payment request" (currencies) | same |
| Amount representation | `integer`: "A positive integer representing how much to charge in the smallest currency unit (e.g., 100 cents to charge $1.00 or 100 to charge ¥100, a zero-decimal currency)" | `integer`, optional: "A positive integer in the smallest currency unit … Can refund only up to the remaining, unrefunded amount of the charge." |
| Decimal rule | "Currencies are two-decimal currencies unless otherwise specified" with a documented zero-decimal exception set | inherits the charge's currency and exponent |
| Minimum amount | "$0.50 US or equivalent in charge currency" + a per-currency minimum table (see D.3) | not separately documented; bounded by the charge |
| Maximum amount | "The amount value supports up to eight digits (e.g., a value of 99999999 for a USD charge of $999,999.99)". Card payments: up to 12 digits for most networks; non-card: 8 digits for all other currencies (`99999999`), 9 digits for INR (`999999999`) | bounded by the remaining charge amount |
| Integer/serialization limits | JavaScript `number`; safe-integer conformance is the caller's responsibility | same |
| Operation-specific restrictions | `confirm: true` creation is "equivalent to creating and confirming the PaymentIntent in the same call" | raises an error once fully refunded or when refunding more than remains |
| Account / region / payment-method restrictions | currency availability depends on the merchant account country and enabled payment methods ("Currencies without an asterisk might still be unavailable for American Express payments in your Stripe account's country") | none beyond the original charge |
| Refund currency requirement | n/a | not required; must equal the charge's currency |

### D.2 Approved target currency scope (CUR-11)

| Currency | ISO-4217 minor-unit exponent | In scope for a provider request under P4 |
| --- | --- | --- |
| INR | 2 | yes |
| USD | 2 | yes |
| EUR | 2 | yes |
| GBP | 2 | yes |
| CAD | 2 | yes |
| AUD | 2 | yes |
| AED | 2 | yes |
| JPY | 0 (zero-decimal) | **no** — CUR-11 defers JPY financial acceptance until zero-decimal precision is separately verified; P4 adds no zero-decimal expansion |
| anything else (e.g. a legacy plan currency) | not established | **no** — refused, never guessed |

The seven approved currencies are two-decimal under ISO 4217, and Stripe's
documented rule is that a currency is two-decimal unless explicitly listed as an
exception. **Documented gap (recorded, not worked around):** the fetcher truncated
the middle of the currencies page in this session, so the exact zero-decimal /
three-decimal exception lists and the per-currency minimum table beyond the rows
shown in D.3 could not be captured. This cannot cause a mis-scaled request,
because the converter refuses **every** currency outside the seven-currency table
above — an unretrieved exception is therefore a refusal, never a wrong exponent.

### D.3 Minimum / maximum bounds actually used by the implementation

| Bound | Value | Basis |
| --- | --- | --- |
| Maximum minor units (all seven currencies) | `99,999,999` | retrieved: "The amount value supports up to eight digits (e.g., … 99999999 for a USD charge of $999,999.99)"; non-card: "8 digits for all other currencies, for a maximum charge of 999,999.99 (`99999999`)" |
| Lower bound applied locally | `> 0` minor units | retrieved: the amount must be "a positive integer"; CUR-04 refusal condition; no zero-value provider request is authorized |
| Per-currency minimum charge | **not enforced locally** | the per-currency minimum table was only partially retrieved (the tail rows `… PLN 2.00, RON 0.50, RUB 3.00, SEK 0.50, THB 10, …` survived truncation; the rows for AED/AUD/CAD/EUR/GBP/INR/USD did not). Stripe also states the minimum is "equivalent in charge currency" and varies by payment method. Hard-coding an unretrieved table would invent a provider capability, so an amount under the minimum is **not** pre-refused: it follows the provider's own rejection, which the existing code already surfaces as a `PAYMENT_NOT_SUCCEEDED` failure outcome. **Deployment prerequisite D-1** records this. |
| Digit ceiling for INR non-card (`999999999`) | not used | the admitted ceiling stays at the narrower eight-digit bound, so passing it is never a false refusal and the wider limit is unused headroom |

### D.4 Capability items that require a real merchant account (not verifiable here)

| Prerequisite | Why it cannot be established locally | Effect on P4 |
| --- | --- | --- |
| **D-1** per-currency minimum charge amounts and any card-network ceiling tighter than eight digits | requires the provider's live parameter validation for the actual account and method | no local pre-check; the provider declines and the existing failure path records it |
| **D-2** availability of INR/AED/CAD/AUD/GBP/EUR presentment for this merchant account, its country and enabled payment methods | "A generally documented currency capability does not establish availability for a particular merchant account" | P4 emits the authoritative currency and performs no conversion; a refused currency arrives as a provider failure, never as a silent USD charge |
| **D-3** settlement-currency configuration | account setting, not an API contract | out of scope; CUR-01 excludes FX |

No new currency, provider or gateway availability is activated by this package.



---

## E. Gate 3 — authoritative currency design

### E.1 Where the provider currency comes from

For a payment the authoritative currency is resolved **from the financial
transaction**, never from a setting:

```
FINANCE_PAYMENTS.invoice_id  →  FINANCE_INVOICES.currency   (authoritative, immutable)
```

- `FINANCE_PAYMENTS` has **no** currency column (verified: no `currency` member in
  `payment.entity.ts`); CUR-02 inheritance through the NOT NULL parent key is the
  representation.
- `FINANCE_INVOICES.currency` is the P2 immutable snapshot: `varchar(3)`,
  `select: false`, `update: false`, written once by `InvoicesService.persistInvoice`
  from the membership's `currency_at_signup` (membership-linked) or the
  organization's billing currency (standalone desk invoice).
- For a membership-linked invoice it is therefore the **sale snapshot**, which is
  what makes the provider denomination independent of the current organization
  setting — the case §13 of the authorization requires to be tested.
- The read is **tenant-scoped**: `invoice.id AND invoice.organization_id =
  payment.organization_id`, with `organization_id` taken from the payment row
  (server-derived), never from a request body.
- The read takes **no lock**. The value is immutable, and a network call must never
  hold a database lock; the existing "provider call outside the transaction" rule is
  preserved.
- `select: false` means the column must be selected explicitly, so it cannot leak
  into an HTTP response or an event payload by serialization accident. P4 adds it
  to no projection and to no contract.

### E.2 Explicitly rejected currency sources

| Rejected source | Why |
| --- | --- |
| `TENANCY_ORGANIZATIONS.currency` (S1) read at charge time | a mutable setting would re-denominate an established transaction (CUR-04, CUR-10). P3 freezes S1 only *after* history exists, so a legacy row can still disagree with its invoice |
| `TENANCY_TENANT_SETTINGS.currency` (S2), `TENANCY_BRANCH_SETTINGS.currency` (S3) | not billing authorities (D-5) |
| `MEMBERSHIP_PLANS.currency` (current plan row) | the plan is mutable configuration; the sale carried a snapshot |
| a provider default or a currency literal | the defect being corrected |
| a guessed denomination for a `NULL` historical currency | CUR-10 |
| a provider response `currency` written back into our record | CUR-10 — no historical rewriting; evidence matching is WP-04C3 |

### E.3 Invoices, refunds and retries

- **Invoice payment (O1–O3):** the invoice's own currency is resolved and the exact
  authoritative amount collected is `payment.amount` — the amount already recorded
  against that invoice. No plan, membership or organization currency is
  substituted.
- **Refund (O4):** the authoritative original payment is `refund.payment_id` →
  `FINANCE_PAYMENTS` → `FINANCE_INVOICES.currency`. However the *provider object
  identity* required to address a refund does not exist: the adapter passes
  `refund.payment_id` (an internal payment UUID) as `payment_intent`. An internal
  invoice snapshot proves nothing about what the provider historically charged, and
  no column stores the provider PaymentIntent id of a succeeded payment —
  `payment.transaction_id` holds the last observed provider id, is nullable, is
  overwritten on each attempt and is not a durable refund anchor. §H records the
  disposition.
- **Retry (O2, O3):** a retry reuses the payment row, its idempotency key and its
  financial meaning; currency and amount are re-derived from the *same* authority,
  so a retry cannot silently reconstruct a different currency or amount under an
  existing key — the derived value can only change if the authoritative invoice
  value changed, which no supported path permits (`update: false`, and no update
  statement in the codebase writes that column).

### E.4 Data-model sufficiency assessment (the §8 stop test)

| Requirement | Available? | Consequence |
| --- | --- | --- |
| Authoritative currency for a **payment** | **yes** — `FINANCE_INVOICES.currency` via FK | P4 can construct a correct charge |
| Authoritative currency for a **refund** | structurally yes, but no durable provider object identity | refuse; §H |
| Authoritative currency for a historical `NULL` invoice | no, by design (CUR-10) | refuse; §H |
| Canonical exact amount | **yes** — `numeric(15,2)` string + P1 `money.ts` | P4 can convert exactly |
| Provider object identity for a payment | partial (`transaction_id`, last observed only) | sufficient for a *new* charge; insufficient for refunds; WP-04C3 owns durable evidence |


---

## F. Gate 4 — exact provider amount-conversion design

### F.1 The module

One new narrow module, `src/finance/provider-money.ts`, a **compatible extension
of the accepted P1 arithmetic module** (`src/finance/money.ts`): it imports
`parseMoney` and the integrity error type from it and introduces **no second
source of currency truth and no second rounding boundary**. It is placed beside
`money.ts` (not inside `services/`) because it is arithmetic, not a service.

Exports (design, implemented in checkpoint 2):

| Symbol | Purpose |
| --- | --- |
| `PROVIDER_MINOR_UNIT_EXPONENTS` | frozen map of the **seven** CUR-11 currencies → `2`. Nothing else is a provider-eligible currency |
| `PROVIDER_MAX_MINOR_UNITS` | `99_999_999` (documented eight-digit ceiling) |
| `ProviderRequestRefusal` | error carrying `code` and a human message |
| `PROVIDER_REFUSAL_CODES` | the closed set of refusal codes in §G |
| `toProviderMinorUnits(amount, currency)` | the exact conversion, returning a `number` that is proven safe before it is returned |
| `providerCurrencyCode(currency)` | validates and normalises to the lowercase ISO-4217 form the provider requires |

### F.2 The algorithm (order is the specification)

For `toProviderMinorUnits(amount, currency)`:

1. **Currency gate.** `code = String(currency ?? '').trim().toUpperCase()`. If
   `code` is not a key of `PROVIDER_MINOR_UNIT_EXPONENTS` → refuse
   `PROVIDER_CURRENCY_UNSUPPORTED`. This covers `null`, `''`, JPY, a legacy plan
   currency and any unknown string — none of them is guessed or defaulted.
2. **Exact parse.** `value = money.parseMoney(amount, 'payment amount')`. Strings
   are parsed as decimals; a malformed, empty, `NaN`, `Infinity` or non-finite
   value raises `MoneyIntegrityError`. **No value is ever coerced to zero**, which
   is the current `Math.round(Number(x) * 100)` behaviour (`NaN` → `null` in the
   serialized body; measured in §J).
3. **Exact scaling.** `scaled = value.times(new Decimal(10).pow(exponent))` using
   the P1 clone's own precision (`40` significant digits, `toExpNeg/toExpPos` set
   to ±40 so no exponent notation can appear). For a 2-decimal currency this is a
   pure decimal-point shift: no rounding, no truncation, no floating point.
4. **No implicit rounding.** If `!scaled.isInteger()` → refuse
   `PROVIDER_AMOUNT_INEXACT_SCALE`. An amount carrying more precision than the
   provider's smallest unit is refused rather than rounded: silently changing the
   monetary amount is precisely what the authorization forbids.
5. **Positive.** If `scaled.lessThanOrEqualTo(0)` → refuse
   `PROVIDER_AMOUNT_NOT_POSITIVE`. (Finance supports negative revenue internally;
   a *provider charge* of a non-positive amount is not a valid operation, and
   §9 forbids attempting zero-value provider requests.)
6. **Upper bound.** If `scaled.greaterThan(PROVIDER_MAX_MINOR_UNITS)` → refuse
   `PROVIDER_AMOUNT_EXCEEDS_MAXIMUM`.
7. **Safe serialization.** `const minor = scaled.toNumber(); if
   (!Number.isSafeInteger(minor))` → refuse `PROVIDER_AMOUNT_UNSAFE_INTEGER`. This
   is an assertion about the value actually handed to the SDK, not about an
   intermediate: steps 1–6 already bound it below `2^53`, and the check makes the
   bound explicit so a future currency/limit change cannot silently lose
   precision.
8. Return `minor` — a JavaScript integer that is exactly the authoritative amount
   in the provider's smallest unit, proven against the provider's documented
   bound and against safe-integer serialization.

`providerCurrencyCode` performs step 1 and returns `code.toLowerCase()`, because
the provider documents that the ISO code must be lowercase.

### F.3 Mathematical bounds

| Property | Bound | Argument |
| --- | --- | --- |
| Stored magnitude | `|amount| ≤ 9999999999999.99` (`numeric(15,2)`) | the P1 module's `MAX_PERSISTED_MONEY` |
| Working precision | 40 significant digits | P1 clone; the shift by `10^2` is exact in any precision, so the deep precision is inherited rather than needed |
| Admitted minor units | `1 ≤ minor ≤ 99_999_999` | §D.3 |
| JS representability | `minor < 2^53` because `minor ≤ 99_999_999` | `Number.isSafeInteger` asserted on the value returned |
| Expressibility of the stored value in a 2-decimal currency | always, because a `numeric(15,2)` value has at most 2 fraction digits | step 4 therefore only fires for a value that did **not** come from a `numeric(15,2)` column (a malformed fixture, a corrupted row or a future caller) — i.e. exactly the case that must be refused |

### F.4 What the conversion may not do

- no `Number(amount) * factor` as the authoritative conversion;
- no rounding, truncation or `toFixed` on the provider amount;
- no exponential notation (the clone's `toExpNeg/toExpPos` are ±40; the provider
  amount is an integer anyway);
- no automatic currency conversion, FX or redenomination (CUR-01);
- no default, fallback or "assume USD" currency;
- no server-side mutation of the stored amount: the conversion is a pure
  projection and the payment row keeps its canonical string.

### F.5 Zero-value workflows

Manual settlement, manual refunds, credit notes, zero-value invoices and
zero-price lines never construct a provider request and are untouched. A
**pending gateway payment whose authoritative amount is zero** (reachable when a
100 % discount yields a `0.00` renewal invoice) is now refused locally instead of
being sent to the provider as `amount: 0`. It is deliberately **not** auto-settled:
settling a financial record because a request could not be constructed is a
business decision outside this package. Recorded as P4-OBS-1 with its dependency.


---

## G. Error and refusal classification

Every refusal is **local**, produces **no external request**, and is reported as a
`PaymentAttemptOutcome` failure with `gatewayStatus: 'not_attempted'` — the
vocabulary the codebase already uses for `NO_SAVED_PAYMENT_METHOD`. Nothing is
thrown out of the adapter, so no caller gains a new failure mode and no partially
applied state is possible.

| Code | Trigger | Layer | Provider request attempted | Persistence / event effect |
| --- | --- | --- | --- | --- |
| `PROVIDER_CURRENCY_UNSUPPORTED` | currency `NULL`, empty, or outside the seven-currency table (includes JPY and any legacy code) | `provider-money.ts` | **no** | the existing failure bookkeeping only: `retry_count++`, `last_failure_reason`, `gateway_status='not_attempted'`; `PaymentFailed.v1` once attempts are exhausted; **never** `PaymentSucceeded.v1`, **never** an invoice transition to `paid` |
| `PROVIDER_AMOUNT_NOT_POSITIVE` | `minor ≤ 0` | `provider-money.ts` | **no** | as above |
| `PROVIDER_AMOUNT_INEXACT_SCALE` | more precision than the currency's smallest unit | `provider-money.ts` | **no** | as above |
| `PROVIDER_AMOUNT_EXCEEDS_MAXIMUM` | `minor > 99_999_999` | `provider-money.ts` | **no** | as above |
| `PROVIDER_AMOUNT_UNSAFE_INTEGER` | result not a safe integer | `provider-money.ts` | **no** | as above |
| `PROVIDER_AMOUNT_MALFORMED` | the stored amount is not a finite decimal (P1 `MoneyIntegrityError`) | `provider-money.ts` | **no** | as above; the malformed value is **not** replaced by `0` |
| `GATEWAY_NOT_CONFIGURED` | no secret key | existing `UnavailablePaymentGateway` | no | unchanged from today |
| `REFUND_PROVIDER_IDENTITY_UNRESOLVED` | refund has no durable provider PaymentIntent identity | `stripe-payment-gateway.adapter.ts` | **no** | none — the refund path has no production caller and takes no state action |

**Refusal atomicity.** The currency read is a single SELECT before the request;
the conversion is pure. A refusal therefore cannot leave a half-written request,
a provider-side object, an outbox record or a status transition of its own. The
*only* persistence is the pre-existing outcome bookkeeping, which is applied in
its own transaction by `applyRetryOutcome`/`applyGatewayOutcome` exactly as any
provider decline is today.

**Classification discipline.** A local refusal is *not* a provider decline and is
not recorded as one: `gateway_status` is `not_attempted` and no
`gateway_response` is fabricated. Conversely, a provider-declined request keeps
today's `PAYMENT_NOT_SUCCEEDED`/`GATEWAY_ERROR` classification. Provider
acceptance of a request remains **not** proof of settlement (CUR-14, WP-04C3).

---

## H. Historical unknown currency and legacy compatibility

| Case | P4 behaviour | Preserved / deferred |
| --- | --- | --- |
| `FINANCE_INVOICES.currency IS NULL` (every pre-P2 row, and any new invoice whose membership carried no snapshot) | provider request **refused** (`PROVIDER_CURRENCY_UNSUPPORTED`); nothing guessed | the manual workflows continue to settle such an invoice (D-3: "Settlement of an existing historical invoice is never blocked" is honoured — a *manual* recording needs no provider) |
| legacy currency inside the plan allowlist but outside the seven (JPY) | provider request **refused**, provider eligibility not invented | JPY stays in the plan DTO allowlist and on existing rows (CUR-11); no zero-decimal implementation |
| legacy currency outside the plan allowlist (any other code) | refused | row preserved verbatim |
| provider requests created **before** P4 | not touched, not re-sent, not repaired | their `gateway_*` evidence is left exactly as recorded |
| refund whose original charge currency cannot be established | refused (also blocked by provider identity) | manual refunds unaffected |

**Disposition for the refund operation (O4).** No provider refund request may be
constructed in P4:

1. the address used today (`refund.payment_id`) is our internal payment UUID, not
   a provider PaymentIntent or Charge id — a request built from it is malformed;
2. no durable column stores the provider object id of the payment that was
   actually charged (`transaction_id` is last-observed and nullable);
3. the refund's currency is only knowable from the original external transaction,
   which (2) makes unaddressable.

Therefore the adapter refuses with `REFUND_PROVIDER_IDENTITY_UNRESOLVED` and the
integration is recorded as a **dependency**, not implemented: a durable
`provider_payment_intent_id` (payment identity work, WP-04C1A/B) plus CUR-14
evidence matching (WP-04C3). Manual refunds (`RefundsService`, `finance:refund`)
are untouched and remain the supported workflow. **This is the precise
prerequisite §8/§10 require to be reported rather than bypassed.**

**P5 / WP-04C3 dependencies recorded:** historical currency provenance and
backfill; reporting currency; database-level freeze; durable external settlement
evidence including amount, currency, object identity, account/mode, duplicates
and terminal-state conflicts.


---

## I. Payment identity, idempotency and retry constraints

P4 introduces no new duplicate-charge risk. The mechanisms inspected before any
change, and the constraint each imposes:

| Mechanism | Today | P4 constraint |
| --- | --- | --- |
| Idempotency key | `payment.idempotency_key`, unique per table, passed verbatim to the provider | **unchanged** — same key, same source, same lifetime |
| Request body identity | the body carries `amount`, `currency`, `confirm`, `metadata{paymentId, organizationId}`; the DEF-13 comment at `adapter.ts:39-46` records that a retried payment created before a body change reuses the key with a different body, which the provider rejects — such payments must be drained before deploy | the **only** fields P4 can change are `amount` and `currency`; for an invoice already denominated in USD the resulting body is **byte-identical** to today's (asserted by a test), so an in-flight USD payment keeps a valid key/body pair. A **non-USD** payment's body legitimately changes — it was previously a defect being sent as USD — and §N therefore requires pending/ambiguous payments to be drained |
| Transaction identity | `FINANCE_PAYMENTS.id`; one row per attempt series | unchanged |
| Provider object linkage | `gateway_reference`, `gateway_status`, `gateway_response`, `transaction_id` written from the outcome | unchanged; P4 writes none of these fields and does not start treating a constructed request as a link |
| Lifecycle restrictions | `applyGatewayOutcome` re-locks and re-checks `status = 'pending'`; terminal rows are never re-driven | unchanged |
| Model A / MP-06 | invoice balance is `max(0, total − paid − credited)` | untouched |
| Refund and credit-note policy | refunds bounded by the un-refunded balance; credit notes allocable per note | untouched |
| Retry scheduling | `retry_count`, `next_retry_at`, exponential backoff, `MAX_ATTEMPTS = 3` | unchanged |
| Ambiguous/pending historical operations | picked up by `findDueRetries` | **not** re-sent under a newly constructed request when the currency cannot be established — refused instead of guessed (§G) |
| Provider acceptance ≠ settlement | `applyGatewayOutcome` applies whichever outcome arrived; CUR-14 owns evidence matching | unchanged; P4 adds no settlement trigger and weakens no response validation |

Consequence accepted and recorded: a historical `pending` payment whose invoice
currency is unknown or unsupported now becomes terminally `failed` with an
explicit reason instead of being charged in USD. That is the required direction
(CUR-04/CUR-10), it emits `PaymentFailed` (never `PaymentSucceeded`), and it does
not touch the invoice balance.

### I.1 Mixed-version writer risk (summary; detail in §N)

Two application versions must not construct provider requests concurrently for
the same payment: the old version writes `usd`, the new one writes the
authoritative code, and the provider rejects a reused key with a different body.
Coordinated cutover, drain and no-rollback-after-new-activity are prerequisites,
not claims.


---

## J. Gate 5 baseline — measured defects versus source findings

Baseline was produced by driving the **unchanged** adapter (checkpoint state
`8589e5bd`) behind a controlled local test double. No network, no database, no
provider account, no credential. Raw capture:
`raw/baseline-provider-requests.json`; probe source: `raw/baseline-probe.ts.txt`.

### J.1 MEASURED defects (reproduced in this session)

Classification note (added by `wp04c2p4v1-20261208` §E.2): the table holds
**9 reproduced defects** (M-2 … M-10) plus **one preservation case** —
**M-1**, whose baseline body is *correct* and whose purpose is to show the
candidate did not change it. The two source findings (F-1, F-2) are in §J.2 and
are not measured wrong values.

| # | Case | Financial context | Baseline request body captured | Defect |
| --- | --- | --- | --- | --- |
| M-1 | USD invoice `12.34` | invoice currency `USD` | `{"amount":1234,"currency":"usd","confirm":true,"metadata":{…}}` | correct — the only case that was ever right |
| M-2 | EUR invoice `12.34` | invoice currency `EUR` | `{"amount":1234,"currency":"usd",…}` | **currency ignored**: an EUR 12.34 invoice charged as USD 12.34 (CUR-04) |
| M-3 | INR invoice `12.34` | invoice currency `INR` | `{"amount":1234,"currency":"usd",…}` | same |
| M-4 | AED invoice `2.00` | invoice currency `AED` | `{"amount":200,"currency":"usd",…}` | same |
| M-5 | unknown historical currency `12.34` | `currency IS NULL` | `{"amount":1234,"currency":"usd",…}` | **unknown denomination silently guessed as USD** (CUR-10) |
| M-6 | JPY `1200.00` | invoice currency `JPY` | `{"amount":120000,"currency":"usd",…}` | two errors: a zero-decimal currency scaled ×100 **and** relabelled USD |
| M-7 | zero amount `0.00` | payable row | `{"amount":0,…}` | a zero-value provider request is attempted |
| M-8 | above the documented ceiling `1000000.00` | — | `{"amount":100000000,…}` | exceeds the eight-digit provider ceiling with no local bound |
| M-9 | malformed amount `12.3.4` | — | `{"amount":null,…}` | `NaN` serialized as `null` and the request still attempted — an invalid amount reached the request builder |
| M-10 | refund | `refund.payment_id` = internal payment UUID | `{"payment_intent":"11111111-1111-4111-8111-111111111111","amount":300,…}` | the object addressed is our own payment UUID, not a PaymentIntent/Charge |

### J.2 SOURCE FINDINGS (not measured as a wrong value, and stated as such)

- **F-1 binary floating point.** `Math.round(Number(amount) * 100)` computes the
  provider amount through a float. For the corpus measured in this session the
  rounded result **agreed** with the exact minor-unit value for every well-formed
  `numeric(15,2)` input (`12.34`, `0.07`, `0.01`, `0.29`, `1.15`, `2.50`,
  `999999.99`, `9999999999999.99`), and the intermediate error was visible
  (`0.07*100 = 7.000000000000001`, `0.29*100 = 28.999999999999996`,
  `1.15*100 = 114.99999999999999`). The defect is therefore **not** a
  mis-credited cent in this corpus; it is that the expression is *inexact by
  construction*, declares no bound, and yields `NaN` for a malformed value (M-9).
  Its correctness today rests on an unstated argument — at most two fraction
  digits and a magnitude under the provider ceiling — that nothing in the code
  enforces.
- **F-2 no provider capability gate.** Nothing consults a supported-currency set,
  a per-currency exponent or a documented amount bound before building the body.

### J.3 Hypothetical financial consequences (explicitly NOT measured)

Stated only to size the risk, never as an observation: charging an EUR/INR/AED
invoice in USD would move the wrong amount of money and mis-state settlement; a
guessed USD for an unknown-denomination invoice would do the same; a `12.3.4`
amount would reach the provider as a malformed parameter. None of these was
executed against a provider, and no such execution is authorized.

### J.4 Baseline evidence identity

`raw/baseline-provider-requests.json` carries the full captured body for every
case plus the binary-float comparison table and the `NaN → null` measurement;
`raw/baseline-probe.ts.txt` carries the probe source. The probe is a temporary
artifact and is **not** permanent test coverage; the permanent assertions are the
specs listed in §K and §L.


---

## K. Approved implementation allowlist (exact paths)

No other path may be modified. This list makes the §12 authorization concrete and
is fixed **before** editing.

### K.1 Permanent source (4 files, 1 new)

| Path | Change |
| --- | --- |
| `src/finance/provider-money.ts` | **new** — capability table, bounds, refusal codes/type, exact conversion |
| `src/finance/services/payment-gateway.port.ts` | internal request interface gains an explicit authoritative-currency field; `UnavailablePaymentGateway` follows |
| `src/finance/services/stripe-payment-gateway.adapter.ts` | currency from the request instead of the literal; exact conversion; local refusals; fail-closed refund |
| `src/finance/services/payments.service.ts` | resolve the authoritative currency (tenant-scoped, from the invoice) and pass it into the gateway request at both charge call sites |

### K.2 Permanent tests (3 modified/added + 1 new DB-gated)

| Path | Change |
| --- | --- |
| `src/finance/provider-money.spec.ts` | **new** — exact conversion, bounds, refusals, malformed inputs, exponent coverage |
| `src/finance/services/stripe-payment-gateway.adapter.spec.ts` | updated to the new request shape; captured-body assertions per currency; refusal cases make **zero** SDK calls; refund refusal |
| `src/finance/services/payments.service.spec.ts` | currency resolution is tenant-scoped and passed to the gateway |
| `src/finance/services/provider-currency.integration.spec.ts` | **new**, DB-gated on `gym_test_p4_provider` — authoritative-vs-organization currency, `NULL` history, replay preservation, no-settlement-on-refusal |

### K.3 Explicitly NOT modified

`src/finance/money.ts` (P1 arithmetic), `src/finance/finance.constants.ts`,
`src/shared/currency/organization-currency.ts` (P3), all 62 migrations,
`package.json` / `package-lock.json`, `packages/**` (contracts), permissions,
`src/config`, `src/data-source.ts`, `.github/**`, `scripts/api-gate.js`, every
entity (no schema change), `RefundsService` / `CreditNotesService` /
`DunningService`, `MembershipsService`, `PaymentRetryService`, the webhook path,
and the `finance.module.ts` provider wiring (the charge-signature change is
absorbed by the existing DI binding).


---

## L. Baseline and candidate acceptance corpus

Each case is executed against the candidate, and — where the case is about a
defect — against the baseline capture in §J. "Observed assertion" always means the
**captured provider request body** or the **captured refusal**, never an HTTP
status and never a mock call count.

### L.1 Provider currency selection

| # | Case | Expected candidate behaviour |
| --- | --- | --- |
| C-1 | USD invoice, payment `12.34` | body `amount: 1234`, `currency: 'usd'` — **byte-identical to the baseline body** |
| C-2 | EUR invoice `12.34` | `amount: 1234`, `currency: 'eur'` |
| C-3 | GBP invoice `0.07` | `amount: 7`, `currency: 'gbp'` |
| C-4 | INR invoice `12.34` | `amount: 1234`, `currency: 'inr'` |
| C-5 | CAD / AUD / AED invoice | correct code and exact minor units |
| C-6 | lowercase stored currency (`'eur'`) | normalised to `'eur'`; no double conversion, no throw |
| C-7 | currency with surrounding whitespace | trimmed, then normalised |

### L.2 Exact amount conversion and bounds

| # | Case | Expected |
| --- | --- | --- |
| C-8 | smallest increment `0.01` | `1` |
| C-9 | `0.10`, `1.00`, `10.00` | `10`, `100`, `1000` |
| C-10 | float-trap decimals `0.07`, `0.29`, `1.15` | `7`, `29`, `115` exactly |
| C-11 | `999999.99` (documented ceiling) | `99999999` accepted |
| C-12 | `1000000.00` (one cent over) | refused `PROVIDER_AMOUNT_EXCEEDS_MAXIMUM`, **no SDK call** |
| C-13 | `9999999999999.99` (storage maximum) | refused `PROVIDER_AMOUNT_EXCEEDS_MAXIMUM`, **no SDK call** |
| C-14 | `0.00` | refused `PROVIDER_AMOUNT_NOT_POSITIVE`, **no SDK call** |
| C-15 | `-12.34` | refused `PROVIDER_AMOUNT_NOT_POSITIVE`, **no SDK call** |
| C-16 | `1.005` (half-cent, over-precision) | refused `PROVIDER_AMOUNT_INEXACT_SCALE`, **no SDK call** — not rounded to `1.00` or `1.01` |
| C-17 | `12.3.4`, `''`, `'abc'`, `'NaN'`, `'Infinity'` | refused, **never** coerced to `0`, **no SDK call** |
| C-18 | returned value | `Number.isSafeInteger` true for every accepted case |

### L.3 Currency capability and refusal

| # | Case | Expected |
| --- | --- | --- |
| C-19 | `currency = null` (historical unknown) | refused `PROVIDER_CURRENCY_UNSUPPORTED`, **no SDK call** |
| C-20 | `currency = 'JPY'` | refused — no zero-decimal implementation |
| C-21 | `currency = 'CHF'`, `'XXX'`, `''` | refused |
| C-22 | every refusal | **no** `PaymentSucceeded.v1`, **no** invoice transition to `paid`, `gateway_status = 'not_attempted'` |

### L.4 Authoritative source versus mutable setting

| # | Case | Expected |
| --- | --- | --- |
| C-23 | organization `USD`, invoice snapshot `EUR` | provider body uses `eur` — the invoice wins |
| C-24 | organization `USD`, invoice snapshot `NULL` | refused; the organization currency is **not** substituted |
| C-25 | invoice currency changed by direct SQL to another supported code after creation | the new authoritative value is used (proves it is read, not cached) |
| C-26 | invoice belonging to another organization | not-found/authorization failure, never a charge |

### L.5 Payment identity, replay and settlement

| # | Case | Expected |
| --- | --- | --- |
| C-27 | invoice payment replay (existing WP-04B suite) | unchanged: the same key returns the first payment, no second charge |
| C-28 | provider idempotency key | passed verbatim and unchanged |
| C-29 | `metadata` | unchanged `{paymentId, organizationId}` (DEF-13 preserved) |
| C-30 | manual settlement (`recordForInvoice`) | unchanged; no provider call at all |
| C-31 | pending payment with unknown currency on the worker path | refusal recorded, payment not settled, invoice not paid |
| C-32 | refund request construction | refused `REFUND_PROVIDER_IDENTITY_UNRESOLVED`, **zero** SDK calls |
| C-33 | manual refund (`RefundsService.create`) | unchanged; already covered by the WP-04B and P2 suites |

### L.6 Behavioural controls (isolated source copy)

| Control | Mutation | Discriminating assertion |
| --- | --- | --- |
| P4-C1 | reintroduce the hardcoded `currency: 'usd'` literal | C-2…C-5 (non-USD body) |
| P4-C2 | derive currency from `TENANCY_ORGANIZATIONS.currency` instead of the invoice | C-23 |
| P4-C3 | replace the conversion with `Math.round(Number(amount) * 100)` | C-16, C-17, C-19 |
| P4-C4 | use a wrong fixed factor (×1000) | C-1, C-3 |
| P4-C5 | bypass the capability gate (unknown currency defaults to USD) | C-19, C-20 |
| P4-C6 | guess the currency of an unknown historical transaction (null → organization currency) | C-19, C-24 |
| P4-C7 | bypass the unsafe-serialization / bound check | C-12, C-13 |

Each control must satisfy all seven required properties: candidate assertion
passes, mutant typechecks, the intended assertion fails, the exact mutation and
exit status are retained, the candidate source is restored, the restoration hash
matches, and the same assertion passes afterwards. A timeout, compilation error,
setup failure or invalid fixture is **not** detection.


---

## M. Mandatory regression and verification plan (Gate 6 / Gate 7)

Executed sequentially against the final candidate, using the established
procedure from `wp04c2p3v2-20261208/raw/run-d.sh.txt` (one owned scratch database
per stage) plus one new provider stage. The 1797 unit passes and the 481 gated
integration tests are used as **inventory references, not predetermined new result
counts**: new P4 tests are added and every count is reconciled by test identity.

| # | Batch | Scope |
| --- | --- | --- |
| 1 | Provider adapter and request construction | `provider-money.spec.ts`, `stripe-payment-gateway.adapter.spec.ts`, `payments.service.spec.ts`, `payment-retry.service.spec.ts`, new stage `p4-provider` (`provider-currency.integration.spec.ts`, database `gym_test_p4_provider`) |
| 2 | Finance unit and PostgreSQL integration | monetary-precision, invoice-numbering, manual-settlement, webhook-event-lease, currency-representation, currency-freeze, credit notes, refunds, dunning |
| 3 | WP-04B manual settlement and replay | `manual-settlement.integration.spec.ts` |
| 4 | WP-04D invoice numbering | `invoice-numbering.integration.spec.ts` |
| 5 | P1 arithmetic / R-04 | `monetary-precision.integration.spec.ts`, `money.spec.ts`, `finance.constants.spec.ts` |
| 6 | P2 immutable currency representation | `currency-representation.integration.spec.ts` |
| 7 | P3 freeze, compatibility and concurrency | `currency-freeze.integration.spec.ts`, `organization-currency.spec.ts` |
| 8 | Membership and renewal | lifecycle, active-slot, extend-transfer, discount-renewal, discount-ambiguity |
| 9 | C-15 discount reconciliation | `memberships-discount-renewal.integration.spec.ts` (the committed worker-path coverage) |
| 10 | PT and inventory writer coordination | PT packages, inventory tenancy, purchase-order receipt, stock consumption |
| 11 | Authorization, ownership, tenant isolation | permissions guard, identity authorization, member-resource ownership |
| 12 | WP-02A…WP-02E | loyalty accrual/adjust, transactional publication, CRM conversion |
| 13 | Outbox and inbox | outbox lease, inbox |
| 14 | The four historically missed suites | `diet-meal-templates`, `diet-tab`, `def-15-cache-hang`, `redis-throttler-storage` |
| 15 | Migration-loader fitness | `migration-loader.contract.spec.ts` with `VERIFY_COMPILED_MIGRATIONS=1` against a fresh build |
| 16 | Fresh replay of all 62 migrations | owned template database |
| 17 | Production permission-catalog assertions | scratch read-only harness (the committed verifier stays checkpoint-pinned; its assertions are preserved) |
| 18 | Root typecheck and lint | `npm run typecheck`, `npm run lint` |
| 19 | Contracts and backend builds | workspace contracts build, `npm run build` (`dist/main.js`) |
| 20 | Full backend regression suite | `npx jest` (hermetic) |
| 21 | Compiled 147-check HTTP gate | `node scripts/api-gate.js --built` against the owned PostgreSQL/Redis with synthetic credentials and no provider traffic |

Acceptance: **zero failures and zero unexecuted mandatory tests**; skips
reconciled by test identity; no overlapping execution counted twice; the 147 HTTP
definitions unchanged.


---

## N. Deployment and mixed-version restrictions

Recorded as prerequisites and **not** claimed as verified. No independent
production rollout is authorized by this package.

| # | Restriction |
| --- | --- |
| N-1 | **Historical transactions with unknown currency** can no longer be gateway-charged. A pending payment against a `NULL`-currency invoice becomes terminally `failed` with `PROVIDER_CURRENCY_UNSUPPORTED` and needs an authorized provenance decision (P5) before it can be collected electronically; manual settlement remains available |
| N-2 | **Provider-side requests created before P4** are not repaired, re-sent or re-priced. Their `gateway_*` evidence stays as recorded |
| N-3 | **Pending, retried or ambiguous payments must be drained before deploy.** A payment already accepted by the provider under a key whose body P4 would change (any non-USD invoice) is rejected by the provider if re-sent with the new body under the same key. Drain = resolve or fail every `pending` row of a non-USD organization before the new writer runs |
| N-4 | **Existing idempotency keys associated with old request bodies** must not be re-driven under a newly constructed body (CUR-16). No key-rewriting tooling is introduced |
| N-5 | **Account and provider capability prerequisites** D-1, D-2, D-3 (§D.4) remain open and are per-account facts |
| N-6 | **Mixed-version writer risk**: an old and a new instance must not both attempt provider requests for the same payment. The relabelling is silent in the old version, so the cutover must be coordinated and the old writer must not be left running |
| N-7 | **Rollback restriction**: returning to the old adapter after new external financial activity is **not** safe — it would resume charging every invoice in USD while requests in other currencies already exist. A rollback is only even discussable before any new-currency charge |
| N-8 | **WP-04C3 dependency**: settlement evidence (amount, currency, object identity, account/mode, duplicates, terminal conflicts) is still unmatched; a P4-constructed request proves nothing about settlement |
| N-9 | **P5 dependency**: no database backstop, no historical currency provenance, no reporting-currency correction |
| N-10 | **No provider expansion** is authorized or implied: the six non-USD currencies become *addressable* only where the merchant account supports them |

---

## O. Explicit exclusions (not implemented, not claimed)

External settlement reconciliation (WP-04C3); deferred WP-04C1A/B payment identity
redesign; historical currency backfill or financial repair; historical reporting
correction; database constraint activation; WP-04C2-P5; renewal and cancellation
redesign (WP-04E); credit-note allocation redesign (WP-04F1); default
payment-method or dunning redesign; WP-05; FX or automatic redenomination; provider
expansion; dependency upgrades; any of the 62 accepted migrations; dependency
manifests or lockfile; public DTOs or event contracts; permissions or
tenant-scoping semantics; the 147 HTTP gate definitions; CI/CD or branch
protection. **No new migration.**

---

## P. Stop conditions assessed before implementation

| Stop condition (§21) | Assessment |
| --- | --- |
| Unexpected checkpoint discrepancy | none measured (§B) |
| Unsafe provider behaviour required | none: every refusal is local and no request is attempted |
| Unresolved currency provenance | **resolved for payments** (invoice snapshot); **not resolvable for refunds** → the refund operation is refused and its prerequisite reported (§H). This does not block the payment path |
| Unapproved business policy required | none: no zero-decimal expansion, no new currency, no auto-settlement, no new correction workflow |
| Unsafe idempotency interaction | none introduced: key untouched, the USD body is byte-identical, drain prerequisite recorded (§N) |
| Material contract incompatibility | none: no DTO, event, permission or HTTP-definition change |
| Failed mandatory acceptance gate | to be measured against the candidate (§M) |

**Proceed to implementation.** No new business policy, public contract change,
schema change or unresolved payment-identity dependency blocks the authorized
payment-currency work; the refund identity dependency is reported rather than
bypassed.


---

## Q. Implementation (checkpoint 2) — approved paths only

`git status --porcelain -uall` after the implementation lists exactly the paths
authorised in §K and nothing else:

```
 M src/finance/services/payment-gateway.port.ts
 M src/finance/services/payments.service.ts
 M src/finance/services/stripe-payment-gateway.adapter.ts
 M src/finance/services/payments.service.spec.ts
 M src/finance/services/stripe-payment-gateway.adapter.spec.ts
?? src/finance/provider-money.ts
?? src/finance/provider-money.spec.ts
?? src/finance/services/provider-currency.integration.spec.ts
```

`git diff --stat` for the modified files: 5 files, 360 insertions, 51 deletions.
That basis is the five **tracked** modifications (the three new files were still
untracked when the line was captured); the commit itself contains **8 paths,
+1136 / −51**, as the status block above already shows. See
`wp04c2p4v1-20261208/README.md` §E.1 for the exact-path inventory.

| Path | What changed |
| --- | --- |
| `src/finance/provider-money.ts` (new) | capability table for the seven CUR-11 currencies, the documented `99 999 999` minor-unit ceiling, the closed refusal-code set, `ProviderRequestRefusal`, `providerCurrencyCode`, `toProviderMinorUnits` (exact decimal scaling + refusal discipline) |
| `src/finance/services/payment-gateway.port.ts` | `PaymentChargeRequest { payment, currency: string \| null, paymentMethod? }`; `attempt`/`charge` take it; `refund` documents the identity constraint; `UnavailablePaymentGateway` follows |
| `src/finance/services/stripe-payment-gateway.adapter.ts` | `currency: 'usd'` removed; amount/currency built from the request through `provider-money`; local refusals returned as outcomes with `gatewayStatus: 'not_attempted'`; `refund` fails closed instead of addressing an internal UUID |
| `src/finance/services/payments.service.ts` | `resolveAuthoritativePaymentCurrency` (tenant-scoped, invoice-based, no lock, explicit `select` of the `select: false` column) and the two charge call sites pass it explicitly |

**Not changed** (verified by the same `git status`): `src/finance/money.ts`,
`finance.constants.ts`, `src/shared/currency/**`, every migration,
`package.json`/`package-lock.json`, `packages/**`, permissions, `src/config`,
`src/data-source.ts`, `.github/**`, `scripts/api-gate.js`, all entities,
`RefundsService`, `CreditNotesService`, `DunningService`, `MembershipsService`,
`PaymentRetryService`, the webhook path and `finance.module.ts`.

**No second source of currency truth** is introduced: the only currency read on a
provider path is `FINANCE_INVOICES.currency` through the payment's own parent key.
**No settlement trigger** is added: the adapter still only reports an outcome, and
`applyGatewayOutcome` remains the sole settlement path.

---

## R. Candidate provider request evidence (MEASURED)

The same probe that produced the baseline (§J) was re-run against the candidate.
Raw capture: `raw/candidate-provider-requests.json`; probe source:
`raw/candidate-probe.ts.txt`.

| Case | Authoritative invoice currency | Provider request attempted | Captured body / refusal |
| --- | --- | --- | --- |
| USD `12.34` | `USD` | yes | `{"amount":1234,"currency":"usd","confirm":true,"metadata":{…}}` — **byte-identical to the baseline body** |
| EUR `12.34` | `EUR` | yes | `{"amount":1234,"currency":"eur",…}` |
| INR `12.34` | `INR` | yes | `{"amount":1234,"currency":"inr",…}` |
| GBP `0.07` | `GBP` | yes | `{"amount":7,"currency":"gbp",…}` |
| AED `2.00` | `AED` | yes | `{"amount":200,"currency":"aed",…}` |
| unknown historical `12.34` | `NULL` | **no** | `PROVIDER_CURRENCY_UNSUPPORTED`, `gatewayStatus: not_attempted` |
| JPY `1200.00` | `JPY` | **no** | `PROVIDER_CURRENCY_UNSUPPORTED` |
| zero `0.00` | `USD` | **no** | `PROVIDER_AMOUNT_NOT_POSITIVE` |
| ceiling `999999.99` | `USD` | yes | `{"amount":99999999,"currency":"usd",…}` |
| one cent over `1000000.00` | `USD` | **no** | `PROVIDER_AMOUNT_EXCEEDS_MAXIMUM` |
| half cent `1.005` | `USD` | **no** | `PROVIDER_AMOUNT_INEXACT_SCALE` |
| malformed `12.3.4` | `USD` | **no** | `PROVIDER_AMOUNT_MALFORMED` |
| refund | — | **no** | `REFUND_PROVIDER_IDENTITY_UNRESOLVED` |

Every refusal carries `gatewayStatus: 'not_attempted'` and **no**
`gatewayResponse`, so a local refusal cannot be mistaken for a provider decline.
The provider test double performs no network access; **no real provider
acceptance is claimed**.

### R.1 Assertion-level coverage of the same corpus

The permanent specs assert these observations rather than the probe:
`src/finance/provider-money.spec.ts` (61 tests), the captured-body and refusal
cases in `src/finance/services/stripe-payment-gateway.adapter.spec.ts` (22
tests), the currency-resolution and tenant-scoping cases in
`src/finance/services/payments.service.spec.ts` (14 tests) and, on real
PostgreSQL, `src/finance/services/provider-currency.integration.spec.ts` (10
tests). Corpus rows C-1…C-33 are mapped as follows: `C-1…C-7` adapter +
integration, `C-8…C-18` provider-money, `C-19…C-22` provider-money/adapter/
integration (outbox assertions), `C-23…C-26` integration, `C-27…C-33` integration
plus the untouched WP-04B suite.


---

## S. Behavioural controls (MEASURED, isolated source copy)

All mutants were applied to a **separate isolated copy** at `/tmp/wp04c2p4/iso`
(a copy of the candidate tree with `node_modules` symlinked). The campaign
worktree was never mutated: `git status` showed only the approved implementation
paths throughout, and every mutated file in the isolated copy was re-compared
byte-for-byte with the candidate afterwards (`PRISTINE`).

Ledgers: `raw/c-runner-part1.txt` (C1, C2, C4) and `raw/c-runner.txt` (C3, C5, C6,
C7). Per-control mutation diff, mutant/restored hashes, typecheck and logs:
`raw/C<n>-*` and `raw/c-C<n>-*`.

| Control | Mutation | Mutant typecheck | Candidate | Mutant | Restored | Restoration hash |
| --- | --- | --- | --- | --- | --- | --- |
| **P4-C1** reintroduce the hardcoded provider currency | `currency: currencyCode` → `currency: 'usd'` in the adapter | EXIT 0 | 22 passed | **8 failed** (EXIT 1) | 22 passed | matches pristine |
| **P4-C2** derive currency from the mutable organization setting | invoice query replaced with `TENANCY_ORGANIZATIONS.currency` in `PaymentsService` | EXIT 0 | 14 passed | **1 failed** (EXIT 1) | 14 passed | matches pristine |
| **P4-C3** reintroduce binary-float conversion | exact scaling replaced with `parseMoney(String(Math.round(Number(amount) * 100)))` | EXIT 0 | 61 passed | **4 failed** (EXIT 1) | 61 passed | matches pristine |
| **P4-C4** wrong fixed scaling factor | `10^exponent` → `'1000'` | EXIT 0 | 61 passed | **22 failed** (EXIT 1) | 61 passed | matches pristine |
| **P4-C5** bypass provider capability validation | unsupported currency silently becomes `USD` | EXIT 0 | 61 passed | **14 failed** (EXIT 1) | 61 passed | matches pristine |
| **P4-C6** guess an unknown historical currency | `null` currency silently becomes `USD` | EXIT 0 | 61 passed | **4 failed** (EXIT 1) | 61 passed | matches pristine |
| **P4-C7** bypass the unsafe-amount bound | provider maximum check widened to `'1e30'` | EXIT 0 | 61 passed | **2 failed** (EXIT 1) | 61 passed | matches pristine |

Every control satisfies the seven required properties: candidate assertion passes,
mutant typechecks, the intended assertion fails, the exact mutation and exit status
are retained, the candidate source is restored, the restoration hash matches, and
the same assertion passes afterwards.

**Control-setup failure disclosed (P4-C3, first attempt).** The first C3 mutation
inserted an early `return Math.round(Number(amount) * 100)` in
`toProviderMinorUnits`; TypeScript rejected it with
`src/finance/provider-money.ts(180,71): error TS18046: 'error' is of type 'unknown'`
and **the mutant did not compile**: the ledger records
`### C3-typecheck EXIT=2` and `### C3-2-mutant EXIT=1 :: Tests: 0 total`
(`raw/c-runner-part1.txt`, `raw/c-C3-2-mutant.txt`). A compilation failure is
**not detection**, and it is recorded as such. The mutation was redesigned to keep
the type contract and was then detected 4/4, as recorded above. Because the runner
reuses filenames per control, the superseded run's `C3-typecheck.txt` /
`C3-mutation.diff` were overwritten by the corrected run; **the surviving raw
artifacts of the failed attempt are its ledger line and its zero-test mutant log**,
and the tsc error text is quoted from the session output rather than from disk. No
product defect is involved.



---

## T. Complete mandatory regression inventory (MEASURED)

Owned scratch PostgreSQL `wp04c2p4-pg` (`127.0.0.1:55432`, separate from
`gym-postgres:5433` and the system cluster on `:5432`) and owned Redis
`wp04c2p4-redis` (`127.0.0.1:56379`). One 62-migration template database
(`p4_template`) was migrated once from zero and cloned per stage.

Runner: `raw/run-d.sh`; ledger: `raw/d-runner.txt`; per-stage raw output
`raw/d-<stage>.txt` with exit `raw/d-<stage>.exit`.

| # | Stage | Database | Suites covered | Passed | EXIT |
| --- | --- | --- | --- | --- | --- |
| 1 | **p4-provider (new)** | `gym_test_p4_provider` | provider-currency | **10** | 0 |
| 2 | precision (P1) | `gym_test_p1_precision` | monetary-precision | 9 | 0 |
| 3 | numbering (WP-04D) | `gym_test_wp04d_counter` | invoice-numbering | 36 | 0 |
| 4 | manual (WP-04B) | `gym_test_wp04b_manual` | manual-settlement | 30 | 0 |
| 5 | webhook | `gym_test_p1_webhook` | webhook-event-lease | 21 | 0 |
| 6 | renewal | `gym_test_wp02d_slots` | memberships-discount-renewal, membership-discount-ambiguity | 8 | 0 |
| 7 | active-slot (WP-02D) | `gym_test_wp02d_slots` | memberships-active-slot | 44 | 0 |
| 8 | lifecycle (WP-02C) | `gym_test_wp02c_regress` | memberships-lifecycle | 37 | 0 |
| 9 | extend/transfer | `gym_test_wp02c_regress` | memberships-extend-transfer | 7 | 0 |
| 10 | crm (WP-02E) | `gym_test_wp02e_convert` | conversion-integrity | 29 | 0 |
| 11 | transactional (WP-02B) | `gym_test_wp02b_atomic` | transactional-publication | 36 | 0 |
| 12 | loyalty (WP-02A) | `gym_test_wp02a_loyalty` | path run 90 (includes 48 hermetic), gated-only re-run 42 | 42 | 0 |
| 13 | outbox | `gym_test_outbox_c2p1v2` | outbox-lease (`OUTBOX_TEST_DATABASE` supplied on the first attempt) | 4 | 0 |
| 14 | authz / ownership | `gym_test_authz_c2p1v2` | permissions.guard, identity-authorization, member-resource-ownership | 42 | 0 |
| 15 | p2-currency | `gym_test_p2_currency` | currency-representation | 11 | 0 |
| 16 | tenancy / org / inventory | `gym_test_tenancy_c2p1v2` | inventory-tenancy, branches, branch-settings, members, measurement-logs, mfa-enable-reauth | 73 | 0 |
| 17 | diet-meal-templates + diet-tab | `gym_test_tenancy_c2p1v2` | diet-meal-templates, diet-tab | 27 | 0 |
| 18 | def-15-cache-hang | `gym_test_authz_c2p1v2` | def-15-cache-hang | 9 | 0 |
| 19 | redis-throttler-storage | `gym_test_authz_c2p1v2` | redis-throttler-storage | 7 | 0 |
| 20 | p3-freeze | `gym_test_p3_currency` | currency-freeze | 9 | 0 |
| | | | **TOTAL** | **491** | **0** |

**491 passed, 0 failed, 0 skipped, 0 unexecuted.** The total substitutes the
gated-only loyalty count for stage 12: the path run reports 90 because it also
loads 48 hermetic loyalty unit specs, which are counted once — in the unit suite
(§U) — and never here. **491 = 481 (the accepted P3 inventory) + 10 (the new P4
suite)**, and every P3 stage reproduced its accepted count exactly.


---

## U. Unit suite, static gates, builds, loader and catalog (MEASURED)

| Gate | Command | Result | Artefact |
| --- | --- | --- | --- |
| Full backend unit suite (hermetic) | `npx jest --runInBand` | **1877 passed, 491 skipped, 0 failed, EXIT 0** | `raw/f-unit-suite.txt`, `.exit` |
| Root typecheck | `npm run typecheck` | EXIT 0 | `raw/e-typecheck.txt`, `.exit` |
| Root lint | `npm run lint` | **EXIT 1 — 6 pre-existing errors, none in P4 source** (§U.1) | `raw/e-lint.txt`, `.exit` |
| Lint, source tree only | `npx eslint src --ext .ts` | **EXIT 0, no output** | `raw/e-lint-src.txt`, `.exit` |
| Contracts build | `npm run build --workspace @gym-management/contracts` | EXIT 0 | `raw/e-contracts.txt`, `.exit` |
| Backend build | `npm run build` | EXIT 0, `dist/main.js` produced | `raw/e-build.txt`, `.exit` |
| Migration-loader fitness | `VERIFY_COMPILED_MIGRATIONS=1 npx jest … migration-loader.contract.spec.ts` | **11 passed, EXIT 0** | `raw/e-migration-loader.txt`, `.exit` |
| Production permission catalog | scratch read-only harness on a freshly migrated database | **PASS, EXIT 0** (`77` permissions, `57` grants, `62`-migration ledger, last `AddFinanceInvoiceCurrency1797000000000`) | `raw/e-permission-catalog.txt`, `.exit`, `raw/catalog-check.cjs.txt` |
| Fresh replay of all 62 migrations | `typeorm migration:run` on an empty database | **62 found / 62 new / 62 executed, EXIT 0**, `typeorm_migrations = 62` | `raw/template-migrate.txt` |

**Build identity** (`dist/build-info.json`): source fingerprint
`sha256:0322c55c38f3f4a17e6e2ac1f50b2c650e1dea1ac189d699b9f237577656bfe3`,
`417` source files, `git_revision 5c73f5875260` (the design checkpoint — the P4
source was uncommitted when the build ran). This is the artefact the HTTP gate
boots.

### U.1 Root lint: a pre-existing failure, disclosed rather than papered over

`npm run lint` exits **1** with **six** parse errors, every one of them in an
archived TypeScript snapshot committed by the **P3-V2 evidence package**
(`docs/evidence/wp04c2p3v2-20261208/raw/{c-C3,c-C4,c-C5,c-C6,c2-C3,c2-C4}-pristine.ts`):

```
✖ 6 problems (6 errors, 0 warnings)
```

- Those files are **unmodified** by this package (`git status` shows no change to
  them) and they predate it: `git log -1 -- docs/evidence/wp04c2p3v2-20261208/raw/c-C3-pristine.ts`
  resolves to the P3-V2 documentation commit `b1adbb89`. The root lint gate
  therefore already failed at the verified P3 checkpoint; the P3-V1 "root lint
  EXIT 0" record predates those artefacts.
- **No `eslint` ignore, rule change or file deletion was made to obtain a green
  result.** Weakening the gate is forbidden, and silently editing another
  package's accepted evidence is not this package's authority.
- The P4 source is lint-clean: `npx eslint src --ext .ts` exits 0 with no output.
- This package's own archived snapshots use a `.txt` suffix
  (`raw/C*-pristine.ts.txt`), so they add **no** new lint failures.

**Owner item O-1:** the P3-V2 evidence package's six `.ts` snapshots should be
renamed to `.txt` (content unchanged) or excluded by an explicit, reviewed ignore
entry — a decision outside P4's allowlist.

### U.1.1 O-1 corrected by WP-04C2-P4-V1 (supersedes the EXIT 1 above)

`docs/evidence/wp04c2p4v1-20261208/` corrects this gate under explicit owner
authorization, without weakening enforcement:

- the six artifacts were **renamed** with `git mv` from `…-pristine.ts` to
  `…-pristine.ts.txt`; the extension is `.txt`, which `eslint . --ext .ts` does
  not match, so no ignore rule, rule change, parser change or deletion was needed;
- content is unchanged: every SHA-256 and every Git blob id is **identical** to
  the pre-rename blob (`…/wp04c2p4v1-20261208/raw/path-mapping.txt`), and Git
  records each as a 100 %-similarity rename;
- the complete root lint command `npm run lint` then exits **0** with no output
  (`wp04c2p4v1-20261208/raw/lint-after.txt`, `…/lint-final-committed.txt`).

The paragraph, code block and bullet list above are retained verbatim as the
record of the failure as measured; the paths named in them are the pre-rename
paths. `raw/e-lint.txt` is likewise untouched. **Owner item O-1 is closed.**

### U.2 Test-identity reconciliation of the unit suite

| Movement | Count | Identity |
| --- | --- | --- |
| P3 accepted hermetic passes | 1797 | `wp04c2p3v1-20261208/raw/unit-suite.txt` |
| + new exact-conversion unit spec | +61 | `src/finance/provider-money.spec.ts` |
| + expanded adapter spec | +18 | 4 → 22 tests (`stripe-payment-gateway.adapter.spec.ts`) |
| + worker-path currency test | +1 | 13 → 14 tests (`payments.service.spec.ts`) |
| **= P4 hermetic passes** | **1877** | measured, EXIT 0 |
| P3 accepted skips | 481 | gated inventory |
| + new gated spec | +10 | `src/finance/services/provider-currency.integration.spec.ts` |
| **= P4 skips** | **491** | all executed in stage 1 of §T |

Skips are reconciled by identity, not by subtraction: every one of the 491
skipped tests is executed in §T, and no test is counted in both §T and §U.


---

## V. Compiled 147-check HTTP gate (MEASURED)

```
DEV_DB_PUBLISHED_PORT=55432 node scripts/api-gate.js \
  --env-path=/tmp/wp04c2p4/scratch.env --redis-db=15 --built --boot-timeout-ms=180000
```

Raw output `raw/f-http-gate.txt`; exit status `raw/f-http-gate.exit` = **0**.

- **Compiled identity**: `--built`, i.e. `node dist/main.js` from the build in §U
  (fingerprint `sha256:0322c55c…`, 417 source files) — not `ts-node`.
- **Environment**: owned scratch PostgreSQL `127.0.0.1:55432` and owned Redis
  `127.0.0.1:56379` (gate index 15, env-file index 0), `NODE_ENV=test`. The gate
  created and dropped its own `gym_gate_4bf1a555` database and its own storage
  directory.
- **Readiness**: the real entrypoint booted with `DB_MIGRATIONS_RUN=true` and
  reached readiness inside the boot deadline.
- **Result**: `TOTAL pass 147 fail 0 skip 0` and `RESULT: PASS (0 failed)` —
  **147 passed, zero failed, zero skipped**.
- **Definitions immutable**: `node scripts/api-gate.js --list-checks` re-run after
  the gate is byte-identical to the recorded P3 snapshot (sha256
  `aea98abf…f7255`, 147 unique ids) — `raw/http-definitions-after.txt` against
  `wp04c2p3v2-20261208/raw/http-definitions-now.txt`.
- **Provider credentials**: synthetic only (`sk_test_gate_p4_synthetic`,
  `whsec_gate_p4_synthetic`). The gate never configures a real key, and the
  provider code path refuses locally where a request would be unsafe. A passing
  local gate is **not** evidence of live provider compatibility or of settlement
  correctness.

**Disclosed harness deviation.** The first gate attempt was **refused by the
gate's own guard** (`--redis-db=15 is the development Redis database … Pick
another index`, EXIT 2) because the scratch env file's `REDIS_DATABASE` was also
15. The env file was corrected (gate index 15, env index 0, both on the owned
instance) and the run above is the authoritative one; the refused attempt changed
no state.


---

## W. Preservation, resource ownership and cleanup (MEASURED)

**Owned resources — all removed; nothing else touched.**

| Resource | Created by this package | Removed | Verification |
| --- | --- | --- | --- |
| PostgreSQL container `wp04c2p4-pg` (`127.0.0.1:55432`, `postgres:16-alpine`) | yes | yes | `docker ps -a` shows no `wp04c2p4*`; port 55432 no longer listening |
| Redis container `wp04c2p4-redis` (`127.0.0.1:56379`, `redis:7-alpine`) | yes | yes | port 56379 no longer listening |
| 16 scratch databases (`p4_template`, 15 × `gym_test_*`, `p003b2_p4_catalog`) plus the gate's own `gym_gate_4bf1a555` | yes | removed with the container (the gate dropped its own database and storage directory) | container no longer exists |
| `/tmp/wp04c2p4/iso`, `/tmp/wp04c2p4/gate-uploads`, `/tmp/p4` | yes | yes | directories absent |

**Pre-existing services — verified unchanged and never started, stopped, migrated
or mutated** (`raw/preexisting-services-before-cleanup.txt` vs
`raw/preexisting-services-after-cleanup.txt`, `diff` empty):

```
/gym-postgres StartedAt=2026-12-08T05:45:05.612778725Z Image=postgres:16-alpine
/gym-redis    StartedAt=2026-12-08T05:45:05.190658473Z Image=redis:7-alpine
```

System PostgreSQL on `127.0.0.1:5432` was never connected to. No container other
than the two owned ones was created, modified or removed.

**Protected-worktree fingerprint** (five protected worktrees, committed recorder,
unchanged semantics):

| Point | sha256 | Matches expected `460725ca…` |
| --- | --- | --- |
| before-state (`raw/preservation-before.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **YES — exact, re-measured live before any change** |
| after-cleanup (`raw/preservation-after-cleanup.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **YES — byte-identical to before** |
| post-final-commit (`raw/preservation-post-commit.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **YES — byte-identical to before** (re-read from disk after commit `44f58702`) |

Protected worktrees were inspected at fingerprint level only (through the
recorder); **no protected worktree was modified**, and no uncommitted source or
credential from them is disclosed here. The historical **WP-04D chain of custody
remains UNVERIFIED** and is not re-mediated by this package.


---

## X. Limitations, dispositions and the explicit P4 closure recommendation

### X.1 What this package does NOT establish

- **No external settlement reconciliation.** A constructed request is not proof of
  settlement; amount/currency/object-identity matching, duplicate and conflicting
  terminal outcomes remain **WP-04C3** (CUR-14).
- **No payment identity redesign.** No durable provider PaymentIntent identity is
  introduced, which is exactly why provider refunds are refused (§H).
- **No historical repair.** Unknown-currency invoices keep `NULL`; no backfill, no
  recomputation and no relabelling (CUR-10). Reporting currency is still the
  current organization currency (CUR-06 / P5).
- **No database backstop.** No constraint, trigger or privilege prevents a direct
  `UPDATE` of `FINANCE_INVOICES.currency` or of `TENANCY_ORGANIZATIONS.currency`
  (CUR-07 / P5).
- **No live provider verification.** Every run used a local double or a synthetic
  credential. Per-currency **minimum** charge amounts and per-account currency
  availability (D-1, D-2) remain deployment prerequisites.
- **No deployment safety claim.** Drain-before-deploy (N-3), mixed-version
  coordination (N-6) and the no-rollback-after-new-activity rule (N-7) are
  recorded restrictions, not verified procedures.
- **No provider expansion.** Six non-USD currencies become *correctly addressable*
  where the merchant account supports them; **gateway expansion stays BLOCKED**.

### X.2 Observations recorded (not defects; no correction made)

- **P4-OBS-1 — a zero-value gateway payment is now refused, not charged.** A
  pending payment whose authoritative amount is `0.00` (reachable when a 100 %
  discount produces a `0.00` renewal invoice) is refused
  (`PROVIDER_AMOUNT_NOT_POSITIVE`) instead of being sent to the provider as
  `amount: 0`. It is deliberately **not** auto-settled: settling a financial record
  because a request could not be constructed is a business decision outside P4.
  The manual path is unaffected.
- **P4-OBS-2 — a historical pending payment with an unknown currency now fails
  closed.** It becomes terminally `failed` with `PROVIDER_CURRENCY_UNSUPPORTED`,
  emits `PaymentFailed.v1` (never `PaymentSucceeded.v1`), and the invoice is not
  settled. That is the required direction under CUR-04/CUR-10, but it is a visible
  behaviour change for any deployment holding such rows, and those rows need an
  authorized provenance decision (P5) before they can be collected electronically.
- **P4-OBS-3 — the root lint gate was already red at the verified checkpoint**
  (§U.1). Owner item **O-1**.  **Superseded:** the gate was corrected by
  `wp04c2p4v1-20261208` (O-1 closed, root lint EXIT 0) — see §U.1.1.

### X.3 Standing dispositions preserved (unchanged)

P1, P2 and **P3 bounded local closure**; F-22 OPEN; F-11 PARTIAL; ML-08
unresolved; WP-04C1A deferred; F-21d, F-32, F-38 and F-46 OPEN; R-04 PARTIAL
(assigned to P5); R-07 unresolved (assigned to WP-04F1); PT- and inventory-wide
monetary remediation deferred; historical reporting and database backstops
pending P5; external settlement reconciliation pending WP-04C3; WP-04D historical
preservation chain of custody **UNVERIFIED**; **gateway expansion BLOCKED**;
**WP-04 OPEN**; **pilot NO-GO**; **production NO-GO**.

### X.4 Explicit closure recommendation

**Recommend bounded local closure of WP-04C2-P4** within exactly the boundaries
recorded in this package, on the following measured basis:

| Acceptance gate | Measured result |
| --- | --- |
| Mandatory gated PostgreSQL inventory | **491 / 491 passed**, 0 failed, 0 unexecuted (§T) |
| Full hermetic unit suite | **1877 passed**, 0 failed, 491 skipped-by-design, reconciled by identity (§U.2) |
| Compiled HTTP gate | **147 passed / 0 failed / 0 skipped**, definitions byte-identical (§V) |
| Behavioural controls | **7 / 7 detected and restored**, plus one disclosed control-setup failure that was redesigned rather than counted (§S) |
| Migration-loader fitness | 11 / 11 (§U) |
| Permission catalog | PASS, 62-migration ledger intact (§U) |
| Root typecheck, contracts build, backend build | EXIT 0 / 0 / 0 (§U) |
| Root lint | **EXIT 1** at this checkpoint — six pre-existing archived-artifact errors, none in P4 source; `eslint src` EXIT 0 (§U.1, owner item O-1). **Corrected by `wp04c2p4v1-20261208`: complete root lint now EXIT 0 (§U.1.1).** |
| 62 accepted migrations | hash-identical before and after (§B, §U) |
| 147 HTTP definitions | byte-identical and unique before and after (§B, §V) |
| `decimal.js` 10.6.0, manifests, lockfile, contracts, permissions | unchanged (§B, §Q) |
| Protected-worktree fingerprint | `460725ca…` at before-state, after-cleanup and post-commit (§W) |

Closure here means **provider currency selection and exact amount conversion are
implemented and verified at the application layer against controlled local
provider doubles**, with the refund capability deliberately fail-closed and its
dependency reported. It does **not** mean the monetary subsystem is complete:
settlement reconciliation (WP-04C3), payment identity (WP-04C1A/B), historical
compatibility, reporting currency and database backstops (P5), and the open
findings above all remain.

**Pilot stays NO-GO. Production stays NO-GO. WP-04 stays OPEN.** No P5, WP-04C3,
WP-04E, WP-04F1 or WP-05 work was started, and the original master roadmap is
preserved.


---

## Y. Commit and tree identities

| Checkpoint | Commit | Tree | Contents |
| --- | --- | --- | --- |
| **1. P3 bounded closure + P4 policy/design** | `5c73f587` | see `git rev-parse 5c73f587^{tree}` | decision-register entry, this package's design checkpoint, baseline capture, starting-checkpoint record |
| **2. Bounded implementation and tests** | `ece78369` | `e1d43c69601468d588bb7f3e80f27c161617056f` | the eight allowlisted source/test paths only |
| **3. Verification evidence** | `44f58702` | `3acec15dd6ce015de84ef7e413ba6082606422c2` | `docs/evidence/wp04c2p4-20261208/**` |
| **4. Final preservation evidence** | recorded in the follow-up preservation commit (a commit cannot contain its own OID) | — | `raw/preservation-post-commit.json` |

Pre-implementation HEAD was `b5a09bec512dc35b32e0b6bffa2e5536d6add5e2`
(tree `17f211afff40707ff918a3506705a81cb7872e01`), the exact expected checkpoint.

## Z. Durable verification ledger

| Requirement | Evidence identity | Measured result | Raw artefact | Remaining limitation |
| --- | --- | --- | --- | --- |
| Checkpoint, ancestry, clean worktree | `raw/checkpoint.txt` | exact match | same | — |
| Protected-worktree preservation | recorder, 5 worktrees | `460725ca…` before / after-cleanup | `raw/preservation-*.json` | post-commit in follow-up |
| Provider/writer census | §C | 1 provider, 7 operations, 2 float sites | this document | refund path unreachable |
| Capability matrix | §D | Stripe, SDK 18.5.0, API `2025-08-27.basil`, retrieved 2026-12-08 | this document | D-1/D-2/D-3 open; exception lists not retrievable |
| Authoritative currency source | §E, §R | invoice snapshot via payment FK | `raw/candidate-provider-requests.json` | reporting currency unchanged (P5) |
| Exact conversion + bounds | §F, §R | exact, bounded, no rounding | `raw/candidate-provider-requests.json`, `src/finance/provider-money.spec.ts` | — |
| Baseline defects | §J | 9 reproduced defects + 1 preservation case (M-1) + 2 source findings | `raw/baseline-provider-requests.json` | hypothetical consequences not measured |
| Behavioural controls | §S | 7 detected, 7 restored, 1 setup failure disclosed | `raw/C*-*`, `raw/c-runner*.txt` | isolated copy only |
| Gated integration inventory | §T | 491 / 491 passed | `raw/d-runner.txt`, `raw/d-*` | owned PostgreSQL only |
| Unit suite + identity reconciliation | §U.2 | 1877 passed / 491 skipped / 0 failed | `raw/f-unit-suite.txt` | — |
| Root lint | §U.1 | EXIT 1, 6 pre-existing docs errors | `raw/e-lint.txt`, `raw/e-lint-src.txt` | owner item O-1 |
| Migration-loader / catalog / builds | §U | 11/11; PASS; EXIT 0 | `raw/e-*` | committed verifier stays checkpoint-pinned |
| Compiled HTTP gate | §V | 147 / 0 / 0, EXIT 0 | `raw/f-http-gate.txt` | test-mode, synthetic credentials |
| Migration + HTTP-definition preservation | §B, §U, §V | 62 hashes and 147 definitions identical | `raw/migration-hashes-after.txt`, `raw/http-definitions-after.txt` | — |
| Cleanup and pre-existing services | §W | owned removed; pre-existing unchanged | `raw/preexisting-services-*.txt` | — |

