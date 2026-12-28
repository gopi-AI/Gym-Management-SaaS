# WP-04C1B — frozen policy and design checkpoint

Status **OD-C1B-43 WEBHOOK INTAKE SCOPE RECORDED, TARGETED INDEPENDENT CONFIRMATION PENDING**. B1 remains suspended.
Date 11 December 2026 · Campaign `/home/cyberbeast/Projects/gym-saas-campaign-20261201` ·
branch `integration/continuation-20261201` · source `06071922f3acbb8566357b78ca82addba6221b66`.

Historical amendment chain: pre-Stage-A `6e619cea856c33df06fa073258b95119c6b3855e` /
`493d3164f552507707ab56b89d5650a8a21f73cf`; Stage A `da79de20ad48c497e520fb51b35143eb33729e29` /
`fa897cf80df0b9eaf4d3a67a246db27e5bc13a72`; Stage A.1 `7c5496978456935f3fa55955ddf634fbed83e84e` /
`618cc704ff7ca6b46abc53ad683bde0d52571b96`; Stage A.2 `0801c7ddd4c0611a8a5f7c00f969150de3331118` /
`ab4d059eae1cae0c9df208a6fc85e7cfd66df85a`; Stage A.3 `802e44d0d8d3f2ee1e5961e9df9db3ed793f51a2` /
`f6f7da9b35f247f85c06d2186c4612fe1a828b37`, the input and parent of Stage A.4.
The separate owner-issued B0 authorization pinned the accepted documentation commit and tree
for that execution (§U.2, §V.1). §AA identifies that historical checkpoint.

The owner ledger records OD-C1B-01…43 and their precedence. OD-C1B-36 governs initial payment state
with OD-C1B-37's SQLSTATE clarification. OD-C1B-38 governs K-12 failure-phase invocation
accounting. OD-C1B-39 through 41 govern new renewal preparation. OD-C1B-42 preserves the
ordinary preparation opportunity through recovery and expiry. §§F.3–F.4 and AA record the
policy, bounded inspection and combined review gate. OD-C1B-43 adds §J row 33 for the
existing §G.2 webhook intake control. §AA.7 records the current scope check and review gate.

WP-04C1A remains **ACCEPTED / BOUNDED LOCAL CLOSURE** and is not reopened by this document.

---

## A. Charter and ownership — OD-C1B-01

| Layer | Owner | Authority boundary |
| --- | --- | --- |
| Internal payment operation identity | **C1A (delivered)** | `(organization_id, idempotency_key)`, request binding, replay refusal |
| Durable provider operation identity, request consistency, dispatch authorization, transport policy, uncertainty protection, durable interaction evidence | **C1B** | writes `B`, `C`, `D` layers only |
| New external reconciliation decisions and financial convergence | **C3 — NOT AUTHORIZED** | layer `E` |

C1B **may preserve** an existing authorized financial transition when a **definitive,
attributable provider observation** supports it (a `succeeded` intent, or a documented decline
that returns the intent to `requires_payment_method`). C1B **must not** introduce new
settlement authority and must not redesign reconciliation. `applyGatewayOutcome` remains the
only settlement path; C1B feeds it, it does not replace it.

---

## B. Provider operation identity — OD-C1B-02, FR-05

### B.1 Four independent scopes

| Scope | Meaning | Where it lives |
| --- | --- | --- |
| **Provider** | the provider product (Stripe) | configuration, not a column |
| **Account** | the provider account (`acct_…`), which is what Stripe's own documentation scopes keys to ("unambiguously identify a single operation **within your account**", `https://docs.stripe.com/error-low-level`) | `provider_account_id` on `B` |
| **Environment** | `live` vs `test`; sandbox and live are isolated (`https://docs.stripe.com/keys`) | `provider_environment` on `B` |
| **Key** | the idempotency key string sent in `Idempotency-Key` | `provider_key` on `B`; equals the existing `FINANCE_PAYMENTS.idempotency_key` |
| **Tenant** | local ownership | `organization_id` on every row; **not** part of provider namespace |

### B.2 Corrected uniqueness (FR-05)

The v2.1 narrative said provider identity excludes `organization_id` while its proposed
constraint included it. Corrected, and now stated once:

- **Provider namespace uniqueness:** `UNIQUE (provider_account_id, provider_environment, provider_key)` — **independent of tenant ownership**.
- **Local tenant consistency:** composite foreign key on `(organization_id, payment_id)` and `(organization_id, provider_operation_id)`; **not** part of the provider key.
- **Existing local uniqueness preserved:** `UQ_finance_payments_idempotency_key` (global, from `CreateFinanceSchema`) is retained unchanged (PI-01/PI-15/PI-16). It already implies that a `provider_key` can appear at most once globally, so the new provider-namespace constraint is a **strengthening**, not a new restriction.
- **Shared provider account:** several organizations may share one account; because local key uniqueness is global, two tenants cannot share a key *and* the provider namespace cannot be silently conflated across accounts/environments.

### B.3 Stability (OD-C1B-02)

Attempt number, ownership generation, lease expiry, process restart and an uncertain outcome
**never** rotate `provider_key`. There is **no** automatic replacement provider operation. A
genuinely new provider operation requires separate authority.

### B.4 PI-14 split — explicitly, without overclaiming

| PI-14 element | Disposition |
| --- | --- |
| "Preserve original provider keys" | **honoured** — no key is changed |
| "Reserve raw keys for provider-capable and unknown rows" | **partially honoured**: a provider-capable dispatch may use only a `provider_key` recorded on a `B` row, and must refuse a key owned by a `manual` row (C1A already supplies `operation_kind` for this). |
| Manual rows claiming raw-looking keys | **still deferred.** Completing it would change accepted manual replay semantics, so it remains **separately gated**. |
| "Expanded provider acceptance remains separate" | unchanged |

**PI-14 is NOT complete.** Stable keys are necessary for it, not sufficient.

---

## C. Atomic preparation, dispatch intent and dispatch authorization — OD-C1B-03, OD-C1B-04, FR-02, FR-06

### C.1 The dispatch capability model (resolves FR-02, F-1; OD-C1B-12)

Dispatch is **not** derived from state, count or lease. It is a **single-use capability** created
by one statement and consumed by the caller that obtained it:

1. **Preparation** — for a gateway-capable payment, the `B` row is inserted **in the same
   database transaction that creates the payment row** (OD-C1B-03), using §Q.8's binding definition.
   A committed version-1 payment without a binding remains possible for a non-participating or defective
   writer. It is ambiguous P4 and enters detection and refusal (§Q). Under OD-C1B-39 through 41
   a participating renewal writer defers a new renewal if the required namespace, eligible
   saved default method or approved provider amount and currency are unavailable. Deferral
   commits no payment or partial financial preparation (§F.3).
2. **Atomic intent acquisition** — one conditional statement:
   `UPDATE B SET state='intent_recorded', ownership_generation = ownership_generation + 1
    WHERE id = :id AND state='prepared' AND (lease_expires_at IS NULL OR lease_expires_at < now())
    RETURNING ownership_generation`
   **The statement alone grants nothing.** A successful CAS — and its `RETURNING` value — is a
   *candidate* capability only (OD-C1B-12, independent finding F-1).
3. **Commit validity — the capability exists only after confirmed commit** (OD-C1B-12).
   The capability becomes usable when, and only when, the transaction that performed the CAS **and
   wrote the durable intent** has committed successfully **and commit success has been positively
   established** by the holder. It is void if the transaction rolls back, if the commit fails, or if
   the commit outcome is **unknown**. Verification of the commit is a positive act (the transaction
   API returned success); the absence of an error is not positive confirmation, and a lost
   acknowledgement is treated as unknown, never as success.
   * **Confirmed rollback** → the holder dispatches nothing, and a fresh acquisition is permitted
     only through the normal preparation/CAS transaction.
   * **Unknown outcome** → the holder dispatches nothing, the capability is discarded, and the
     operation is treated as possibly intent-committed: it remains non-dispatchable and uncertain
     (§C.4). An unknown outcome **does not** establish rollback.
   * A capability is **never** recreated because the recorded transmission count is zero, through
     lease expiry, through worker restart, or through an ownership-generation change.
4. **Consumption** — the holder dispatches at most once. The capability is not stored, not
   derivable and not transferable. A second consumption attempt in the same process is rejected
   (single-use latch), and another process cannot obtain a second capability because the row is no
   longer `prepared`.
5. **Lease** — governs only liveness of a claim *before* intent. It never authorizes dispatch.
   The provisional local coordination value is **200 000 ms** (OD-C1B-15); it is a liveness
   parameter, not dispatch authority, and correctness does not depend on its magnitude.
   If a lease expires **during** an external call, another worker's CAS fails because
   `state <> 'prepared'`; there is no second application-level dispatch. Acceptance must prove
   this under an intentionally shortened lease (§K-7).
6. **Crash before intent commit** — the transaction aborts with the process; the operation stays
   `prepared` and a later worker may acquire legitimately (K-24.B/E). **Crash after a confirmed
   intent commit but before consumption** — the capability is lost with the process and the
   operation is **not** dispatchable by anyone: it is promoted to `ambiguous` and escalated. This
   is OD-C1B-03's "absence of transmission evidence is not proof of non-dispatch", applied
   honestly: the design accepts an irreducible crash window rather than papering over it with a
   count check.

OD-C1B-38 distinguishes the pre-dispatch **intent commit** from the post-response local
**settlement commit**. K-12.A applies the confirmed-commit rule above to the original holder.
K-12.B begins after confirmed intent and capability consumption. A subsequent database fault
leaves the operation non-dispatchable under the existing state model (§E.2, K-12.B).

### C.2 Authorization matrix (the single table; replaces all earlier variants)

Dispatch requires **P3 under §Q.1 and §Q.8**, equivalence to the requested canonical operation and
validated runtime provider identity (§I), a **positively confirmed intent commit** (OD-C1B-12), the
in-process single-use capability from that commit, and durable `state='prepared'` at the CAS.
**A recorded-transmission count is never an authorization criterion** (OD-C1B-17). The column is
retained below as an *observable* that documents why every other row is non-dispatchable.

| `B.state` | Equivalence | Writer version | Transmissions (observable only) | Dispatch authorized | Authorization driver |
| --- | --- | --- | --- | --- | --- |
| `prepared` | pass | known | — (not an input) | **YES** — only via a confirmed-commit CAS that yields the single-use capability | capability |
| `prepared` | fail | known | any | **NO** → `request_conflict` | equivalence mismatch |
| `prepared` | pass | unknown | any | **NO** → `writer_incompatible` | writer version |
| `intent_recorded` | any | any | any | **NO** → `ambiguous` (no promotion while this process holds the unspent capability) | state |
| `issued_unobserved` / `observed_ambiguous` | any | any | ≥1 | **NO** — C3/operator only | state |
| `observed_terminal_success` / `observed_terminal_decline` | any | any | ≥1 | **NO** (concluded) | state |
| `observed_nonterminal` | any | any | ≥1 | **NO** | state |
| `historical_unverifiable` | any | any | unknown | **NO** | provenance |
| `integrity_anomaly` | any | any | unknown | **NO** + alarm | provenance |
| no `B` row / provenance unresolved | any | any | any | **NO** | provenance (§C.4) |

**There is no retention override flag** (OD-C1B-04) and **no count-based override**
(OD-C1B-17): a zero recorded-transmission count is not evidence that no dispatch occurred.
Retention never appears as an authorization condition; it appears only as a *prohibition* (§C.3).

### C.3 Retention as prohibition (FR-06)

Stripe retention attaches to **the original provider request**, not to local age
(`error-low-level`: "Limit retries of an unresolved operation to the first 24 hours after the
original request … If the outcome is still unknown after that window, don't retry with either
the old key or a new one").

| Situation | Retention status | Consequence |
| --- | --- | --- |
| `prepared`, never dispatched | **not consumed at all** | provider retention is irrelevant; the operation is *new* |
| dispatched once, outcome unknown, inside window | inside | still **not** dispatchable (capability spent); reconciliation only |
| dispatched once, outcome unknown, outside window | outside | still not dispatchable; **escalate** — never re-key, never re-create |
| restored database with evidence of a transmission | unknown | **unknown retention** → escalate |

A **never-dispatched** operation must never be described as having "expired provider
retention". Any *local* maximum-preparation-age policy is a **separate proposal** requiring
owner approval (§L-8) and is **not** part of this design.

### C.4 Provenance classification — §§Q.1, Q.3 and Q.8 govern

The schema-era marker is nullable for genuine historical payments. Migration 66 installs the default
and insert enforcement in §Q.1 before it admits new writers. An ordinary new non-manual row has version
1, including when its writer omits the field. The version records schema era and grants neither
participation nor dispatch authority. The ordinary participating writer commits the payment and its
consistent binding together (§C.1 and §Q.8).

Only P3 is eligible for the capability protocol. P4 denotes ambiguous missing evidence, P5 inconsistent
binding, and P0 invalid stored version. Each refuses dispatch and every status change. Manual P1 retains
its existing behaviour. Historical P2 retains its existing permitted local transitions and refuses
dispatch. Each class uses the predicates in §Q.1. The computed `restored_uncertain` condition (§G.3)
can block a P3 request even with consistent binding and cannot upgrade P2 or create dispatch authority.

---

## D. Transport policy and corrected SDK facts — OD-C1B-10, FR-01

### D.1 Verified against the locked dependency (not the web)

`node_modules/stripe` = **18.5.0** (matches `package-lock.json`); the adapter constructs
`new Stripe(key)` with **no options** (`stripe-payment-gateway.adapter.ts:51`).

| Fact | Value | Source in the locked package |
| --- | --- | --- |
| declared API version | `2025-08-27.basil` | `cjs/apiVersion.js` |
| default timeout | 80 000 ms | `cjs/stripe.core.js:17,71` |
| default max network retries | 2 | `cjs/stripe.core.js:72` |
| explicit `0` survives validation | **yes** — `validateInteger` returns the value when `Number.isInteger(n)` | `cjs/utils.js:304-307` |
| per-request `0` honoured | **yes** — `_getMaxNetworkRetries` prefers integer settings | `cjs/RequestSender.js:193-197` |
| retry decision order | connection-closed special case **first**, then `numRetries >= maxRetries`, then header, then 409, then ≥500 | `cjs/RequestSender.js:138-171` |
| SDK auto-generates a key only when the caller supplies none, and only if `maxRetries > 0` | `_defaultIdempotencyKey` | `cjs/RequestSender.js:199-215` |

### D.2 FR-01 — the v2.1 assertion was wrong and is corrected

With `maxNetworkRetries = 0`, `_shouldRetry` returns `false` at `numRetries >= maxRetries`
**before** the status-code branches, so an ordinary error response is not retried:

| Injected condition | HTTP-client invocations | Reason |
| --- | --- | --- |
| ordinary HTTP 500 response | **1** | `0 >= 0` → stop, before the `>= 500` branch |
| ordinary HTTP 409 response | **1** | same |
| ordinary HTTP 503 response | **1** | same |
| qualifying initial **connection-closure** failure | **2** (at most) | special case fires at `numRetries === 0`, before the limit check |

The earlier claim that "a forced 500 yields exactly 2 transmissions" is **withdrawn**. No retry
behaviour is added to satisfy a corrected test.

### D.3 Five levels that must never be conflated

| Level | Observable locally? | Asserted by |
| --- | --- | --- |
| application dispatch invocation | yes | dispatcher test double |
| HTTP-client invocation | yes, via a recording `httpClient` | transport corpus |
| actual network transmission | **not provably** (socket-level resets, TLS retry) | bounded only, never asserted |
| provider-received request | **no** | never asserted locally; C3 territory |
| external financial operation | **no** | never asserted locally |

**No exactly-once claim at any level.** The design claims only a bounded invocation count, a
single stable key, and a single-use dispatch capability.

### D.4 Policy values

| Setting | Value | Status |
| --- | --- | --- |
| SDK version | **18.5.0, preserved** | approved (no upgrade) |
| API version | `2025-08-27.basil`, set **explicitly** on the client | approved; recorded per operation for equivalence |
| `maxNetworkRetries` | **0**, set explicitly | approved |
| `timeout` | **80 000 ms**, set explicitly (preserves today's behaviour) | approved |
| `httpClient` | injected recording wrapper (telemetry + test seam) | proposed |
| lease duration | sized for coordination/availability, **≥ timeout × invocation bound + margin**; never the duplicate-dispatch mechanism | principle approved; value = §L |

---

## E. Classification, lifecycle and state machine — OD-C1B-04, OD-C1B-06, FR-04

### E.1 Provider signal to financial effect

| Provider signal | Class | Financial effect | Dispatch after |
| --- | --- | --- | --- |
| intent `status = succeeded` | definitive success | existing `applyGatewayOutcome(true)` | none |
| decline error; intent returned to `requires_payment_method` | definitive decline | **existing authorized failure recording, immediately terminal** (OD-C1B-13) | **new operation only, separately authorized** |
| intent `status = processing` | **non-terminal** | none; stays `pending` | none |
| intent `status = requires_action` | **non-terminal** (authentication) | none; stays `pending` | none |
| intent `status = requires_capture` | **non-terminal** | none; stays `pending` | none (§L-2) |
| intent `status = canceled` | terminal, no charge | none; stays `pending` | none |
| HTTP 409 (same key still executing) | **ambiguous** | none | none |
| HTTP 5xx | **ambiguous** (indeterminate per `error-low-level`) | none | none |
| transport error / no response / timeout | **ambiguous** | none | none |
| `Idempotent-Replayed: true` | replay of a prior outcome | the **original** transmission's class applies | none |

**Rule:** non-`succeeded` is not failure. The current adapter's binary test
(`intent.status === 'succeeded'`, `stripe-payment-gateway.adapter.ts:106`) collapses
`processing`, `requires_action` and `requires_capture` into failure; C1B replaces it with the
table above **without changing which transitions are authorized**, with the single authorised timing
change of OD-C1B-13: a supported definitive decline concludes immediately instead of after the
former three-attempt exhaustion path.

### E.2 Internal states (C1B-owned; no public status added)

`prepared` → `intent_recorded` → {`issued_unobserved`, `observed_terminal_success`,
`observed_terminal_decline`, `observed_nonterminal`, `observed_ambiguous`} → `concluded_*` (C3).
Exception states: `request_conflict`, `writer_incompatible`, `historical_unverifiable`,
`restored_uncertain`. **No provider-retention state exists** (§C.3).

For the post-response fault in K-12.B, use the already committed evidence and state to
interpret ambiguity. For example, a durable `intent_recorded` with a spent capability
is non-dispatchable under §C.2 even if the fault prevents recording an observation. Assert
committed state through a separate read and identify any later recovery or observation
separately. The fault case requires no successful ambiguity write during database unavailability.

### E.3 Definitive decline — frozen policy (OD-C1B-13; resolves L-1 and FR-04)

Today a declined attempt leaves the payment `pending` with `next_retry_at` scheduled
(`payments.service.ts:643-647`), the retry worker re-dispatches it with the **same** key
(`payment-retry.service.ts:81`), and — per `error-low-level` ("Retrying a cached 400 response
with the same key returns the same error") — the provider replays the cached decline. The
existing automatic retry is therefore **provably futile for declines inside retention**, and it
is what created the earlier three-attempt exhaustion path.

**Owner decision OD-C1B-13 selects Option B — immediate terminal failure — for an
evidence-supported definitive decline.** This section is normative; the earlier A/B option table
is withdrawn and **no undecided option remains**.

| Aspect | Frozen behaviour |
| --- | --- |
| Trigger | one attributable provider observation of the approved definitive-decline class (§E.1 row 2) |
| Financial conclusion | the **existing authorised failure transition** (`pending → failed`) plus `PaymentFailed.v1`, **once**, atomically, inside the observation-driven conclusion transaction — no new financial path is created |
| `retry_count` | **truthful existing semantics preserved**: it counts real application-level dispatches. It is incremented for the one actual dispatch and is **never** incremented for a non-dispatch decision |
| Dispatch count | exactly **1** |
| Attempt rows | no fabricated attempt rows, no fabricated provider responses, no synthesised retry-exhaustion history |
| Dunning eligibility | existing authorised debt/renewal/obligation checks still run unchanged; only the *timing* moves earlier |
| Replacement collection | **not permitted** — no new provider operation, no new key, no replacement payment (OD-C1B-04) |
| Decline-delay scheduler | **not created**; no such component is authorised |

**Explicitly accepted consequence (owner):** failure-event timing and dunning eligibility may now
occur **earlier** than the former three-attempt exhaustion model, and the former model is not
reproduced. This is a recorded, authorised behaviour change (§F.2 rows 2, 3, 6, 9).

**Outside Option B** — these remain conservatively uncertain and may **never** produce a terminal
failure: timeout, lost response, transport failure, HTTP 5xx, concurrent-key conflict (409),
non-terminal provider status (`processing`, `requires_action`, `requires_capture`, `canceled`),
uncertain or conflicting observations, and any `historical_unverifiable`, `restored_uncertain` or
`integrity_anomaly` operation.

**Stop condition checked — no conflicting invariant exists.** `applyGatewayOutcome` already performs
the terminal transition on an exhausted result, dunning is predicated on `failed`, and the failure
event is emitted by the same call path; Option B changes only *when* that path runs. No existing
business invariant requires the three-attempt delay.

Automatic retry survives **only** for provably non-dispatched failures (local refusals: no saved
payment method, no gateway configured, provider-request refusal before dispatch). Any retry of a
prepared payment still requires the original frozen request and the normal confirmed-commit
capability (§C). OD-C1B-39 through 41 govern a new renewal before a payment exists.
Deferral leaves a due membership cycle and creates no payment retry item.

---

## F. Uncertainty protection and the complete behaviour inventory — OD-C1B-05, FR-08

### F.1 Public contracts: unchanged schema, **changed behaviour**

| Contract | Schema change | Behaviour change |
| --- | --- | --- |
| `PAYMENT_STATUS` (`pending`/`succeeded`/`failed`) | **none** | a payment may stay `pending` longer, and indefinitely for ambiguous/non-terminal operations |
| payment DTO / HTTP | **none** | same |
| `PaymentSucceeded.v1` / `PaymentFailed.v1` | **none** | `PaymentFailed.v1` is **suppressed** for non-definitive outcomes |
| event envelope / outbox | **none** | fewer failure events |

**Explicitly not claimed:** unchanged schemas do not imply unchanged behaviour.

### F.2 Behaviour inventory — every changed contract (FR-08)

| # | Area | Site | Change |
| --- | --- | --- | --- |
| 1 | Retry eligibility | `payments.service.ts:549-556` `findDueRetries` | **provenance-based** exclusion (OD-C1B-20): a payment whose provenance class is not `P3` is never re-selected by any retry scan. The previous wording ("excludes operations with a spent capability / non-`prepared` state") was **insufficient**: a `P2`/`P4` payment has **no `B` row at all**, so no state-based predicate can exclude it, and every scan would re-select it forever |
| 2 | Retry scheduling | `payments.service.ts:643-647` | no same-operation re-dispatch; definitive decline concludes **immediately** (OD-C1B-13); uncertain outcomes stay `pending` with no terminal schedule |
| 3 | Retry driver | `payment-retry.service.ts:71-95` | claim-aware; counts only real dispatches; a spent capability is never re-dispatched |
| 4 | Renewal dispatch | `memberships.service.ts:638-642` | goes through the dispatcher; replacement operation prevented |
| 5 | Renewal outcome | `memberships.service.ts:646-672` | unchanged (still keys on `succeeded`). *(Stage A.1, erratum W-5: the previous reference read `:646-472`, an inverted range.)* |
| 6 | Dunning / collection | `dunning.service.ts:123` | excludes uncertain obligations; a definitive decline is `failed` immediately and therefore dunnable **earlier** (OD-C1B-13) |
| 7 | Adapter classification | `stripe-payment-gateway.adapter.ts:103-155` | class table §E.1 replaces the binary test |
| 8 | Webhook application | `webhook-event.processor.ts:133-182` | links an inbound observation; respects the class |
| 9 | Events | `payments.service.ts:629,658` | `PaymentFailed.v1` suppressed for non-definitive outcomes; emitted **once** on an immediate terminal decline (OD-C1B-13) |
| 10 | Operator visibility | no operator surface exists today | new internal states are observable only in the database; a lookup capability is separately gated (§L-6) |
| 11 | Reporting | `ledger.constants.ts:150`, `invoices.service.ts:242` | unchanged predicates; longer `pending` residence changes ageing behaviour |
| 12 | Configuration / DI | `stripe-payment-gateway.adapter.ts:48-52`, `finance.module.ts:102-113` | explicit transport + identity configuration; new service registered |
| 13 | **Interrupted historical renewal** (new — OD-C1B-20) | `memberships.service.ts:584-595` (adoption) → `:638-642` (dispatch) | a pre-C1B `unknown` renewal payment adopted by an interrupted cycle is **`P2` historical**; dispatch is **refused** and the cycle **stops collecting**. This reverses the C1A invariant documented in the code comment at `:589-595` (*"refusing would strand a legitimate interrupted historical cycle"*) and was **absent from the previous 12-row inventory**. Full specification, consequences and blocker **B-1** in §R |
| 14 | **New renewal creation with unavailable provider namespace** (OD-C1B-39) | `memberships.service.ts` · new-payment branch and renewal/expiry selection | Defer the new renewal before any financial write can commit. An existing invoice and the due cycle remain intact. This changes the prior invoice/payment commit ahead of the gateway check only when the account or environment is missing or invalid and the cycle requires a new payment. §F.3 distinguishes the namespace condition and K-2 covers the deferral. |
| 15 | **New automatic renewal without an eligible saved default method** (OD-C1B-40) | New-payment branch in memberships.service.ts and the existing scoped method selection | Defer without committed financial preparation. Once a default is eligible, ordinary preparation can freeze its references. A later default change cannot rewrite an existing binding. |
| 16 | **New automatic renewal with provider-ineligible amount or currency** (OD-C1B-41) | New-payment branch in memberships.service.ts and the existing provider-money.ts validation | Defer without committed financial preparation. Preserve existing invoice and provider money rules. Zero-value commercial fulfilment remains open. |
| 17 | **Deferred-cycle recovery and automatic expiry** (OD-C1B-42) | Existing renewal and expiry selection and locked expiry recheck | Preserve the ordinary preparation opportunity of the otherwise eligible, unconsumed due cycle through bounded batches, prerequisite recovery, rollback and restart. Existing payment and access rules retain their scope. |
| 18 | **Authenticated webhook intake content conflicts** (OD-C1B-43) | `gateway-webhook.service.ts`, §J row 33 | Apply the existing §G.2 alarm at sequential repeat receipt and after the existing concurrent uniqueness conflict. Preserve the authoritative event and use row 25 for K-17 verification. |

**Inventory history.** Finding A-3 added row 13. Stage A.7 added row 14, Stage A.8 added rows
15–16, and Stage A.9 adds row 17. OD-C1B-43 records the existing webhook intake requirement in
row 18. Existing-payment behaviours retain their scope.

### F.3 New renewal preparation under OD-C1B-39

OD-C1B-40 and OD-C1B-41 add two prerequisites to OD-C1B-39. Revalidate the tenant, ordinary
renewal eligibility and the scoped cycle under existing concurrency and idempotency rules.
Resolve existing payments and invoices before applying new-payment prerequisites. A new
ordinary participating renewal requires the validated namespace, an eligible saved default
method, and approved provider amount and currency. Commit the pending payment at evidence
version 1 and exactly one consistent immutable B in the same transaction.

| Condition | Preparation | Invocation and recovery |
| --- | --- | --- |
| **A. New payment and missing or invalid provider account or environment** | Defer under OD-C1B-39. Preserve any existing invoice and commit no new preparation. | Zero invocations or attempt increments. Continue through ordinary processing once the namespace is valid and the cycle remains eligible. |
| **B. Valid preparation inputs and temporarily unavailable gateway or client** | Prepare the pending version-1 payment and its immutable B atomically, creating or reusing the invoice under existing rules. | Known pre-dispatch unavailability authorizes no invocation or outcome. Later dispatch needs normal eligibility, equivalence, CAS and confirmed commit. If intent or an invocation is uncertain, apply §§C/E. |
| **C. Existing historical pending payment** | Preserve the §R adoption path and historical P2. | No dispatch, reconstruction, replacement, retry re-selection, or fabricated outcome. |
| **D. Existing payment with an immutable binding** | Reuse the same payment, B and frozen request. | A still-prepared eligible operation follows §§C/I. A missing, invalid or mismatched runtime namespace grants no dispatch. A changed default method cannot replace the frozen method. A different requested body is refused under K-4. |
| **E. New payment without an eligible saved default method** | Defer under OD-C1B-40. Preserve any existing invoice and commit no new preparation. | Zero invocations or attempt increments. Ordinary preparation may proceed once a valid scoped default becomes available. |
| **F. New payment with an invoice amount or currency refused by the provider validator** | Defer under OD-C1B-41. Preserve any existing invoice and commit no new preparation. | Zero invocations or attempt increments. Later preparation requires valid authoritative inputs. Preserve immutable existing invoice facts. |
| **G. Existing spent or ambiguous operation** | Preserve the payment, evidence and frozen request. | Changes in prerequisites authorize no reconstruction, automatic redispatch, replacement payment or invented outcome. |

For A, E and F, preserve exact committed invoices and their related rows, invoice counters,
payment and attempt state, B/C/D evidence, paid and ledger totals, membership state and dates,
history and outbox. Commit no new financial or provider records and no financial, renewal or
terminal outcome. Do not consume the renewal obligation. Use the same cycle key and existing
concurrency safeguards when valid prerequisites and ordinary eligibility allow later preparation.

**Method and binding.** Reuse the current organization/member/default method selection. Freeze
the selected and validated customer and method references with the validated namespace and
canonical provider amount and currency. Do not substitute another default through a second
read. A change after B exists is handled under K-4. No arbitrary fallback, placeholders, null
required operands or binding backfill are allowed.

**Amount and currency.** Use the final renewal invoice total under existing discount and tax
rules and the invoice's authoritative currency. A reused invoice keeps its immutable snapshot.
Apply the existing exact provider conversion, precision, currency capability and amount bound.
Reject the existing refusal categories, including zero/non-positive, above-bound, inexact,
malformed and unsafe amounts as applicable, and unsupported or unknown currency. No silent
rounding, substituted currency, new limits or unapproved conversions.

**Zero-value fulfilment remains open.** A fully discounted renewal may be a legitimate commercial
entitlement. Under this automatic provider-payment path, defer with no new invoice or payment
from that attempt, no settlement or terminal event, and no extension or entitlement grant.
Commercial fulfilment requires a separate owner disposition before relevant production behaviour
is accepted. This is an interim provider-payment rule.

**Expiry and cycle eligibility.** OD-C1B-42 protects the ordinary preparation opportunity
across the three deferral paths and after prerequisite recovery. Keep the existing end-date
access checks. §F.4 governs the expiry recheck and §AA records the selection and access assessment.

### F.4 Deferred cycle recovery and expiry under OD-C1B-42

Derive protection from existing committed state. Identify the scoped membership and due cycle
from the organization, membership identity and renewal date. Revalidate the established renewal
conditions, including lifecycle status, due date, and applicable cancellation or automatic-renewal
disablement, under the ordinary locks. Resolve the existing cycle payment using the existing
renewal key and apply the existing invoice reuse and payment classification rules. A reused
invoice can exist without a cycle payment. Check committed preparation independently of expiry
selection or an earlier failed attempt.

For an otherwise eligible due cycle requiring new preparation, both a prior deferral with no
committed writes and the same due cycle awaiting its first selection have the same durable
state. Protect the ordinary opportunity in both cases. Neither continued prerequisite failure
nor prerequisite recovery removes that protection. Before changing expiry status, re-read the
lifecycle, cycle and relevant committed records under the existing scoped expiry row lock.
A recorded observation or attempted write supplies no proof that the payment and binding
committed. The existing eligibility, reuse and access rules govern outside this boundary.

| Recovery condition | Renewal outcome | Automatic expiry |
| --- | --- | --- |
| **A. Preparation still deferred** | Preserve the unconsumed due cycle and any existing invoice. No new committed preparation, dispatch, attempt increment or financial outcome. | Keep the eligible cycle discoverable without emitting an expiry event solely for lack of preparation. |
| **B. Preparation now eligible but not yet selected** | Preserve the same cycle key and eligibility for ordinary processing. | Apply the same committed-state guard even when the prerequisite is now valid or the cycle fell outside the renewal batch. |
| **C. Preparation attempted but failed or rolled back** | Read committed state. Failed or rolled-back preparation does not consume the due cycle. | Retain protection while this same cycle is eligible and unprepared. |
| **D. Successful atomic preparation** | The pending version-1 payment and consistent immutable B commit together, with the invoice created or reused. | Apply the established invoice/payment lifecycle and existing open renewal invoice guard where applicable. Preparation itself grants neither access nor settlement. |
| **E. Definitive ineligibility under established rules** | Honor cancellation, disablement and other established eligibility rules. Existing historical, bound, spent or ambiguous payments retain their existing handling. | Apply normal expiry where applicable. Keep terminal memberships terminal and preserve existing expiry exclusions. |

Renewal and expiry can use separate bounded selections and run in either order. Keep existing
tenant-scoped serialization, organization-before-membership lock ordering where applicable,
cycle key and uniqueness. Scheduling or process-local state supplies no authority to expire or
dispatch. Preserve existing worker cadence and batch bounds. No new scheduler, durable marker,
field or migration beyond approved migration 66 is required.

Keep the original end date and current access and entitlement checks. Protection neither
extends membership nor creates a grace period, access, payment or settlement. The existing
rules for staff actions and the active slot retain their scope. An indefinitely unavailable
prerequisite can leave a cycle unprepared. Zero-value fulfilment remains open before relevant
production behaviour is accepted. The policy guarantees neither prerequisites nor execution
opportunities for unconditional eventual renewal.

---


## G. Evidence model, deduplication and tenant consistency — OD-C1B-07, FR-07

### G.1 Three tables (no table for layer E)

| Table | Owner | Cardinality | Mutability |
| --- | --- | --- | --- |
| `FINANCE_PAYMENT_PROVIDER_OPERATIONS` (`B`) | C1B | at most one per payment, exactly one consistent binding for P3 | frozen identity and request material. Only already-approved protocol state, lease and ownership fields may change (§C.1, §Q.8) |
| `FINANCE_PAYMENT_DISPATCH_ATTEMPTS` (`C`) | C1B | 0..n per operation | **strictly append-only, zero UPDATEs** |
| `FINANCE_PAYMENT_PROVIDER_OBSERVATIONS` (`D`) | C1B | 0..n per attempt / per operation | **append-only**, insert-only dedup |

Reconciliation (`E`) has **no table here**: creating one would silently extend C1B into C3.

### G.2 Identity and deduplication that actually works (FR-07)

PostgreSQL treats NULLs as distinct, so a plain `UNIQUE(attempt_id, provider_request_id)` does
**not** deduplicate when the request id is unknown. Corrected design:

| Observation kind | Identity | Constraint |
| --- | --- | --- |
| transport (no provider response) | `(attempt_id, transmission_no)`, NOT NULL | `UNIQUE (attempt_id, transmission_no)` |
| provider response, request id known | `(attempt_id, provider_request_id, content_sha256)` | unique — exact duplicates collapse, **conflicting content with the same id is retained** |
| provider response, request id unknown | `(attempt_id, observation_kind, content_sha256)` | partial unique index `WHERE provider_request_id IS NULL` |
| inbound webhook | `provider_event_id` (provider-assigned, NOT NULL) | `UNIQUE (provider_event_id)` on `FINANCE_WEBHOOK_EVENTS` (exists) |

**Conflicting content is never overwritten.** Deduplication is by *content hash*, so a second
observation with the same provider id but different content is a **distinct retained row**, flagged
`evidence_conflict = true` rather than merged. For inbound events, a payload whose hash differs
from the stored one for the same `provider_event_id` is an **integrity anomaly**: the insert is
rejected by the existing unique index, the anomaly is alarmed, and the stored payload is **not**
replaced.

OD-C1B-43 authorizes §J row 33 for this intake requirement. After signature verification, compare
against the authoritative committed event using the accepted content-equivalence definition. For a
sequential repeat, that is the event already stored under the existing provider event ID. When the
existing unique index rejects a concurrent insert, respect the failed write's transaction boundary
and read the committed winner before comparison. Compare only against a committed record and preserve
the original payload and its attribution. Retain the public response contract and exact-duplicate
acknowledgement. The integrity alarm must respect §G.5. K-17 traces these paths to existing test
row 25.

### G.3 Unmatched and restored evidence

- `D.provider_operation_id` and `D.organization_id` are required. A nullable `attempt_id` with
  `attempt_resolved` describes attempt linkage only. An attached attempt must belong to the same
  operation and tenant. Settlement requires a resolved right-class observation under §H.1.
- An inbound webhook that cannot be linked stays in the existing webhook record with its
  `unmatched` or `ambiguous` disposition. It yields no D row, no fabricated B, no finding for a
  broken D-to-B link, and no settlement or dispatch authority. Matched webhooks use the ordinary
  linkage rules for any C1B observation they create.
- `restored_uncertain` is a computed condition layered on the §Q.1 classes, based on the
  restore point and `C`/`D` timestamps. It carries no dispatch authority.

### G.4 Tenant consistency, structurally

The new composite references in §Q.8 enforce same-tenant payment, operation and attempt ownership.
The payment table gains the additive unique pair `(organization_id, id)` and the initially nullable
`interaction_evidence_version` installed in the order specified in §Q.1. Pre-existing rows keep NULL.
Ordinary committed writes cannot leave dangling or cross-tenant evidence. Defensive classification
and detection cover invalid stored evidence, including restore anomalies, without inferring provenance.

### G.5 Evidence content and security (OD-C1B-07)

Stored, allowlisted by construction: provider account and environment, including the independently checked copies in the frozen request identity (§Q.8), API version, operation type,
canonical amount in minor units, provider currency code, customer reference, payment-method
reference, `confirm`/`off_session`, metadata ids, equivalence hash, provider object id, provider
status, provider request id, `Idempotent-Replayed`, error code and HTTP status, content hash.
**Never stored**: PAN, CVC, tokens, secrets, raw credential material.

**No indefinite raw payloads** — the whole PaymentIntent JSON and the whole provider error object
are not copied into new evidence. **Explicit limit:** this secures only the new tables. Legacy
exposures `C1B-RR-02` (payment `gateway_response`, `last_failure_reason`, webhook `payload`,
`PaymentFailed.v1.failureReason`, retry log lines) remain **OPEN** and are not remediated here.
Retention durations, reader roles and deletion obligations are **not invented** (§L-4).

---


## H. Writer compatibility and recovery — OD-C1B-08, OD-C1B-16 (as amended by OD-C1B-18 and OD-C1B-25), FR-03, F-6

Five controls, kept strictly separate. **No layer is claimed to do another layer's job.** Control 2 was
originally specified without an authorized path; **OD-C1B-30 supplies it (row 32)** and the row below
records both that history and the fact that the control is not yet implemented.

| # | Control | Mechanism | Strength | Enforceable in-repo? |
| --- | --- | --- | --- | --- |
| 1 | New-writer enforcement | application: the dispatcher requires a `P3` provenance class, a confirmed-commit capability, and a recognised `interaction_evidence_version` | strong for new binaries | yes |
| 2 | Detection of incompatible writes | committed-state scan (§Y): terminal-without-evidence, broken required D-to-B linkage, and separate P4/P5/P0 signals | detective | **yes — path authorized by OD-C1B-30 (allowlist row 32).** At Stage A.1 this read "no allowlisted path exists"; that is superseded. **B-2 remains local-acceptance blocking until the detector is implemented and verified** (§R.6, §Y) |
| 3a | Prevention of unauthorized **local** financial transitions — **application** | dispatcher/`applyGatewayOutcome` re-checks ownership generation and performs conditional transitions (`UPDATE … WHERE status='pending' AND generation=:g`) | preventive, in-process | yes |
| 3b | Prevention of unauthorized **local** financial transitions — **database** | `BEFORE UPDATE` trigger on `FINANCE_PAYMENTS`, created in migration 66 | preventive, in-DB, **fail-closed**, protocol-conformance (not ownership-proof — §H.3) | yes |
| 4 | Prevention of incompatible **external dispatch** | **not database-enforceable**; requires effective exclusion of old binaries | unsolved | **NO — deployment blocker** |

*(Erratum W-1: the previous row 1 required a "known `evidence_created_by_version`". That identifier was
never defined anywhere in this checkpoint and is **erased**. The single version identifier is
`FINANCE_PAYMENTS.interaction_evidence_version`, and the operative participation signal is the `B`
row — see §Q and OD-C1B-23.)*

### H.1 Exact database guard preconditions (OD-C1B-16, OD-C1B-28, OD-C1B-32…33, OD-C1B-36)

**Population — normative, stated once.** The status-transition check runs for an actual status change (`NEW.status IS DISTINCT FROM OLD.status`) **only for**:

> **`P0 ∪ P3 ∪ P4 ∪ P5`** — equivalently, **every non-manual payment whose
> `interaction_evidence_version` is NOT NULL** — equivalently, non-manual **minus `P2`**.

`P2` historical (`version IS NULL`) and `P1` manual are **outside** the guard. **`P0` is inside the
guard** and must not escape enforcement merely because its version is not 1.

*(Correction, OD-C1B-28: the Stage A.1 text defined the population as "every payment with
`interaction_evidence_version = 1` that is not `P1` manual … `P3 ∪ P4 ∪ P5`". That was a **normative
error**, not a stylistic one: `P0` is `version ∉ {NULL, 1}`, so a literal reading of the old sentence
**excluded the very class whose transitions §Q.4 and §H.2 require to be rejected**, leaving an
unknown-version writer able to settle locally. The sentence is replaced by the formulation above and
§Q.4, §Q.7, §H.2, §X.3, K-8, K-15, K-20, K-27 and K-28 are reconciled to it.)*

The earlier phrase "gateway-capable payment" remains **withdrawn as a population predicate**:
`isChargeableOperationKind('unknown')` is **true**, so it would have placed `P2` inside the guard and
locked historical rows out. It survives only as a description of the `P1`/non-`P1` distinction.


For **`P3`** the guard permits `pending → succeeded` (or `pending → failed` for the decline class) only
when *all* of the following hold:

| Precondition | Exact requirement |
| --- | --- |
| Operation relationship | §Q.8 `binding_consistent(payment)`, including exactly one B in total and consistency of tenant, key, frozen account and frozen environment |
| Operation state | `succeeded` ⇒ `B.state='observed_terminal_success'`; `failed` ⇒ `B.state='observed_terminal_decline'` |
| Ownership | `B.ownership_generation` equals the generation the mutating transaction declares (§H.3 limits what this proves) |
| Evidence | at least one right-class `D` (§E.1) with `D.provider_operation_id = B.id` and matching organization, and `D.attempt_id` resolved to a `C` of that same operation and organization |
| Attempt sufficiency | a bare `C` row **never** satisfies the guard |
| Direction | any other transition in the population (e.g. `failed → succeeded`, `succeeded → pending`, re-entry) is rejected |

For **P0, P4 and P5** the guard rejects every status change with `23514`, including when a writer
declares a generation or supplies terminal evidence. P0 has an unsupported version. P4 and P5 lack
consistent binding. Generation and right-class observation are additional requirements for P3 only.
The §Q.1 application and database insertion checks enforce `pending` before any ordinary new
non-manual payment can persist. Initial terminal status cannot substitute for this settlement
protocol, even with binding or terminal evidence. The status-transition guard applies to
subsequent updates and the independent all-row immutability checks still apply (§Q.7).

The generation is passed through a transaction-scoped GUC (`set_config('c1b.ownership_generation', …, true)`);
the trigger function uses `SECURITY INVOKER` and raises `check_violation` (`23514`) so the
application can distinguish a guard rejection from a transient failure.



### H.2 Guard scope — reconciled with §Q and explicitly bounded

| Population (§Q) | Guard applies? | Rationale |
| --- | --- | --- |
| `P3` participating (`version = 1`, exactly one consistent `B`) | **yes** | the fully-evidenced population |
| `P4` `unevidenced_post_scaffold` (`version = 1`, **no** `B`) | **yes — rejects every transition** | OD-C1B-18: missing evidence must not be an escape hatch. Previously this class was outside the guard by implication, which allowed a `P4` row to be settled locally |
| `P5` `integrity_anomaly` (`version = 1`, inconsistent `B`) | **yes — rejects every transition** | inconsistent evidence can never authorise a local transition |
| `P0` invalid evidence version | **yes — rejects every transition** | an unknown writer version is not a licence to settle |
| `P1` manual (`operation_kind='manual'`) | **no** | never gateway-dispatched. Ordinary manual creation has no B and is born succeeded. An unexpected B is a separate finding (§Q.7) |
| `P2` historical (`version IS NULL`) | **no** — must not be locked out | they predate the evidence model; they remain `historical_unverifiable` for dispatch purposes, and blocking their existing webhook-driven transitions would change accepted behaviour |
| Existing webhook processing | **yes**, same rules | the processor routes through the same conclusion path and applies the payment class, including P1/P2 compatibility |
| Refund-related operations | **no** | refunds are outside C1B scope (no refund redesign) |

P1 and P2 retain only the status-transition compatibility specified in §Q.4, even if unexpected B
evidence is found under §Q.7. All-row classification immutability still applies. No status
exception is granted for P0, P3, P4 or P5.

*(Erratum W-2: the previous §H.2 said the guarded population was "`interaction_evidence_version=1`
**with `B`**", while §H.1 said "gateway-capable". Those are different populations with opposite
consequences. OD-C1B-18 resolves the conflict in favour of the wider population above; the narrower
phrasing is withdrawn.)*



### H.3 Database trust boundary — five levels, never conflated (OD-C1B-25; supersedes the earlier caveat)

The guard is a **database object, not a security boundary**. The previous text said only that a
superuser or trigger-owner could disable it, and that an old binary "may bypass (1), (2), (3a) and
(3b)". Both statements were imprecise. The correct decomposition:

| Level | What it establishes | What it does **not** establish |
| --- | --- | --- |
| **Application authorization** | the in-process caller held a single-use capability produced by a positively confirmed commit (§C.1) | nothing about any other process or binary |
| **Database protocol enforcement** | a status change was accompanied by a declared generation and by right-class evidence rows | that the declaring transaction *owned* the operation |
| **Transactional consistency** | the financial transition, the outbox record and the evidence share one transaction boundary | nothing about external provider state |
| **Database role and privilege limits** | what a given role can do to the schema and to the trigger | nothing when the application role *is* the owner |
| **External provider behaviour** | **nothing at this level** | whether any request reached the provider, or was charged |

**A transaction-local setting is not authentication.** `set_config('c1b.ownership_generation', …, true)`
is written **by the mutating transaction itself**. Any session that can read `B.ownership_generation`
can set a matching value, so the "Ownership" precondition enforces **protocol conformance**, not
ownership. Its genuine value is real and must be stated in the same breath: it **fails closed for
writers that do not participate in the protocol at all** (legacy binaries, ad-hoc SQL, manual
corrections). It proves nothing about a participating writer that chooses to set the variable.

**Reported default role configuration and its implications.** `.env.example:24` sets
`DB_USERNAME=postgres` and `src/app.module.ts:155` defaults to the same value, so the **default
deployment connects the application as the table owner**, which can `ALTER TABLE … DISABLE TRIGGER`
or set `session_replication_role` itself. In that configuration control 3b carries **no weight against
the application**; it constrains only other binaries using a different role. **Production role
separation, least privilege and independent deployment verification are therefore mandatory** before
the guard is described as an operational control. **P0-03B3 and all associated owner gates are
retained.**

**Correction to the bypass claim.** An old binary running as an ordinary non-owner role **cannot**
bypass control 3b: its `UPDATE` is rejected with `check_violation`, which is an **availability event**,
not a harmless bypass. That asymmetry is the difference between "old binaries ignore the guard" and
"old binaries fail hard against the guard", and it is why §S makes deployment ordering a hard
requirement rather than a preference.

**Unchanged:** a database constraint cannot prevent an arbitrary outbound call, and a simulated local
status update proves nothing about outbound behaviour. Effective old-writer exclusion remains an
**infrastructure-dependent deployment gate** (§L-5); bounded local acceptance is a **separate** gate
(§M). No production rollback, recovery, credential rotation or cutover is authorized.



---

## I. Provider configuration identity — OD-C1B-09, OD-C1B-14 (resolves L-3)

Measured configuration surface today: **no `src/config` directory and no validation schema**;
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are read inline via `ConfigService.get`
(`stripe-payment-gateway.adapter.ts:49`, `gateway-webhook.service.ts:21-22`) and declared in
`.env.example:73,78`. There is **no** account identifier, environment marker, API-version override
or transport-policy setting.

**No equivalent name exists**, so the proposed names in OD-C1B-14 are adopted as authorised:

| Key | Meaning | Required for dispatch? | Secret? |
| --- | --- | --- | --- |
| `STRIPE_ACCOUNT_ID` | provider account identity (`acct_…`) | **yes** | no |
| `STRIPE_ENVIRONMENT` | `live` \| `test` — deployment environment marker, **not** inferred | **yes** | no |
| `STRIPE_SECRET_KEY` | existing credential | yes (already) | **yes — never logged, never stored in evidence** |

Semantics:

* All three are read through the existing `ConfigService.get` convention — **no new configuration
  path, loader, module or schema is introduced**.
* Any missing or invalid value ⇒ the adapter reports itself **unconfigured** and the dispatcher
  **refuses dispatch** (`writer_incompatible`/`unconfigured`), matching the existing
  `if (!key) → unconfigured` pattern; nothing throws at boot.
* `STRIPE_ENVIRONMENT` is an operator declaration consumed as configuration. **It is never inferred
  from an account id, key prefix or provider response**, and no real account identifier is invented
  or committed.
* Validate the declared account and environment independently of credential/client availability.
  Validating the namespace requires no provider request. Only missing or invalid account/environment
  triggers OD-C1B-39 for new renewal creation. An otherwise valid namespace can be captured when
  the client is temporarily unavailable. Dispatch still requires the existing usable gateway,
  equivalence and capability checks. A configuration change cannot silently reuse the operation
  for dispatch. Local evidence checks use the frozen identity even without live provider access.
* Transport policy is preserved unchanged: SDK **18.5.0**, effective API version
  **`2025-08-27.basil`**, timeout **80 000 ms**, ordinary SDK retry count **explicitly 0**,
  existing provider-visible idempotency keys. No upgrade, no API-version override, no credential
  rotation.
* `PROVIDER_DISPATCH_DEFAULTS` (lease **200 000 ms** per OD-C1B-15 + the 80 000 ms transport
  timeout reference) is declared **inside `provider-dispatch.service.ts`**, because
  `src/finance/finance.constants.ts` is explicitly excluded from the allowlist. This creates **no
  new path**.
* Local tests use **synthetic** configuration and deterministic provider doubles only. **Deployed
  account, credential and environment identity remains a release gate**, outside bounded local
  acceptance.

---

## J. Frozen implementation allowlist

**Thirty-three rows**, frozen by owner authority. There are 15 new files, 17 modified files and one
authorized evidence package. OD-C1B-43 appends row 33. Rows 1–32 retain their existing paths and
scope. B1 remains suspended pending targeted independent confirmation and separate renewed authority.
Every entry is an exact path. Additional paths require owner authorization.

*(Erratum W-3, corrected by Stage A.1: this paragraph previously read "Thirty paths" while the table
below contains 31 rows, and `docs/EXECUTION-PLAN.md` described it as "the 30-path allowlist (plus the
authorized `.env.example` row and the evidence-package row)", which arithmetically implies 32. **The
table is the authoritative instrument.** Both prose statements are withdrawn. **Stage A.2 (OD-C1B-30)
adds row 32, the invariant detector, on explicit owner authority**, so the instrument then contained
**32 rows**. OD-C1B-43 adds row 33. REQ-1, temporary post-change REQ-3 restoration and REQ-4 retain
their separate authorization boundaries.)*

| # | Path | Nature |
| --- | --- | --- |
| 1 | `src/migrations/1798000000003-AddProviderInteractionEvidence.ts` | new |
| 2 | `src/migrations/__specs__/1798000000003-AddProviderInteractionEvidence.spec.ts` | new |
| 3 | `src/finance/entities/payment-provider-operation.entity.ts` | new |
| 4 | `src/finance/entities/payment-dispatch-attempt.entity.ts` | new |
| 5 | `src/finance/entities/payment-provider-observation.entity.ts` | new |
| 6 | `src/finance/provider-identity.ts` | new — classification, canonicalisation, hash, state vocabulary |
| 7 | `src/finance/provider-identity.spec.ts` | new |
| 8 | `src/finance/services/provider-dispatch.service.ts` | new — prepare → capability CAS → invoke → observe |
| 9 | `src/finance/services/provider-dispatch.service.spec.ts` | new |
| 10 | `src/finance/services/provider-dispatch.integration.spec.ts` | new — real PostgreSQL corpus |
| 11 | `src/finance/services/provider-transport.integration.spec.ts` | new — recording `httpClient`, invocation counts |
| 12 | `src/finance/services/provider-crash-recovery.spec.ts` | new — spawns the child below |
| 13 | `src/finance/services/__fixtures__/recording-http-client.ts` | new — transport double + telemetry seam |
| 14 | `src/finance/services/__fixtures__/provider-crash-child.ts` | new — real `SIGKILL` harness |
| 15 | `src/finance/services/payments.service.ts` | modified — both dispatch sites (`:494`, `:538`), transition guard wiring, failure suppression |
| 16 | `src/finance/services/payments.service.spec.ts` | modified |
| 17 | `src/finance/services/payment-gateway.port.ts` | modified — outcome gains classification + transmission telemetry |
| 18 | `src/finance/services/payment-retry.service.ts` | modified — claim-aware, capability-consuming loop |
| 19 | `src/finance/services/payment-retry.service.spec.ts` | modified |
| 20 | `src/finance/services/stripe-payment-gateway.adapter.ts` | modified — explicit `apiVersion`/`maxNetworkRetries`/`timeout`/`httpClient`; classified outcome; **request body unchanged** |
| 21 | `src/finance/services/stripe-payment-gateway.adapter.spec.ts` | modified |
| 22 | `src/finance/services/dunning.service.ts` | modified — uncertainty exclusion (`:123`) |
| 23 | `src/finance/services/dunning.service.spec.ts` | modified |
| 24 | `src/finance/services/webhook-event.processor.ts` | modified — link inbound observation, respect class |
| 25 | `src/finance/services/webhook-event.processor.spec.ts` | modified |
| 26 | `src/memberships/services/memberships.service.ts` | modified — `B` in the payment transaction; dispatch via the dispatcher (`:638-642`) |
| 27 | `src/memberships/services/memberships.service.spec.ts` | modified |
| 28 | `src/memberships/services/memberships-lifecycle.integration.spec.ts` | modified |
| 29 | `src/finance/finance.module.ts` | modified — register the new service + entities |
| 30 | `.env.example` | modified — **authorized** by OD-C1B-14: `STRIPE_ACCOUNT_ID`, `STRIPE_ENVIRONMENT`, non-secret placeholders only, no real identifiers |
| 31 | `docs/evidence/wp04c1b-20261209/` | **authorized evidence package** (OD-C1B-17): new raw artifacts, verification ledgers and the implementation acceptance record **inside this package only**; existing frozen design history and accepted raw artifacts preserved |
| 32 | `src/finance/services/provider-invariant-detector.service.ts` | **new — added by Stage A.2, OD-C1B-30.** Read-only invariant detector implementing the mandatory §H control 2 and K-8(c): committed-state scan, `missing_evidence` / `inconsistent_provenance` / `invalid_version` signals. **Specified in §Y. No code may be written under this amendment.** Registration reuses row 29 (`finance.module.ts`); no other non-test path is created |
| 33 | `src/finance/services/gateway-webhook.service.ts` | modified — OD-C1B-43, exclusively for the existing §G.2 integrity alarm on authenticated sequential and concurrent content conflicts. Use existing test row 25 for K-17. |

**Explicitly excluded:** `src/finance/finance.constants.ts` (no `PAYMENT_STATUS` change),
`packages/contracts/**` (no event change), any DTO, any permission, refunds, and the C1A identity
module. Every other evidence package is excluded — there is **no wildcard** across
`docs/evidence/**`. Adding a path outside this table requires an owner decision, not an amendment in
flight.

### J.4 Requested expansions — reported, **NOT activated**

Stage A.1 identified three possible expansions. **Stage A.2 resolved two of them** (REQ-2 closed as an
attribution solution; REQ-3 method selected as R3-A, which needs no permanent row) and **added a fourth**
(REQ-4). Everything still listed here is **inert** until separately authorized, and none has been
created or modified.

| ID | Path(s) | Trigger | Why it may be needed | Status |
| --- | --- | --- | --- | --- |
| **REQ-1** | a subset of the 33 `*.integration.spec.ts` files that create a `FINANCE_PAYMENTS` row directly and then drive it to a terminal status | the OD-C1B-28 guard is **fail-closed** for `P4`, so a suite-created row (`version = 1` by default, no `B`) can no longer reach `succeeded`/`failed` | those suites would need to construct `P3` evidence or assert the new rejection. **Static inspection narrows the candidate set** — 8 integration specs reference payment creation and 2 drive status — but **static reading cannot determine which fixtures a given suite actually exercises at runtime** | **NOT ACTIVATED.** **Corrected by Stage A.2:** the definitive impact set is **NOT** obtainable from B0. A B0 run executes against **migration 65** and never creates the C1B tables (§V.3), so it cannot observe migration-66 effects. **Definitive enumeration requires separately authorized candidate execution with migration 66 applied.** Each required test modification must be individually justified; no unrelated assertion may be weakened and no expected outcome silently changed |
| **REQ-2** | `src/finance/entities/payment.entity.ts` | previously framed as the way to make `P4` attributable to a writer | a writer-set marker is **omitted by the same defect it aims to detect**, and does nothing about evidence deletion | **CLOSED in that role** (OD-C1B-29): **not approved as a standalone attribution solution.** Any future proposal must come with the detection and lifecycle-protection duties OD-C1B-29 imposes |
| **REQ-3** | `src/finance/services/p3v2-acceptance.integration.spec.ts` | the 34-case P3 harness must be executed fresh, twice (pre-change and post-change), and the file is absent from the tree | hash-verified temporary restoration | **METHOD SELECTED: R3-A** (§J.5). **No permanent allowlist row.** Not activated; nothing restored in Stage A.2. Procedure in §V.2 item 4 and §V.5 |
| **REQ-4** | `src/finance/services/provider-invariant-detector.service.spec.ts` | the detector (row 32) is a new service; a dedicated unit spec is the natural home for its classification and signal assertions | better isolation than embedding detector assertions in another unit spec | **NOT ACTIVATED.** **Not required to satisfy K-8(c)** — see §Y.5: the detector's database-truth assertions fit the already-authorized row 10 (`provider-dispatch.integration.spec.ts`, real PostgreSQL). This row is recommended for clarity, not mandated |

### J.5 REQ-3 options — R3-A selected, execution authority separate

| Option | Procedure | Advantage | Cost / risk |
| --- | --- | --- | --- |
| **R3-A — temporary restore, hash-verified, then removed** | copy `docs/evidence/wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt` to `src/finance/services/p3v2-acceptance.integration.spec.ts`; `sha256sum` must equal `4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070` **before** execution; run; then delete the file and prove `git status` is clean of it | exact identity, no permanent scope growth | creates a transient source file; must be provably removed; the deletion must be recorded |
| **R3-B — permanent allowlist row** | add the harness path to §J permanently | reproducible for every future gate | would widen the frozen implementation scope permanently by adding a harness row |
| **R3-C — approved equivalent isolated execution** | execute the archived harness from outside `src/` in an isolated verification environment | no source-tree write at all | not specified yet; would itself need an authorization and an equivalence argument |

**SELECTED: R3-A** (OD-C1B-29/REQ-3 disposition; owner ledger, Stage A.2). It preserves the frozen
allowlist, keeps identity provable by hash, and leaves no permanent scope growth. **R3-B is not
selected** and R3-C is not specified. R3-A still requires **explicit authorization** because it writes a
source path. **Nothing is restored during Stage A.2**, and **method selection does not authorize
restoration or execution** — both fresh 34-case executions (pre-change B0 and post-change acceptance)
remain separate, separately authorized steps with the procedure in **§V.5**.



---


## K. Frozen acceptance specification — 35 cases (documentation stages only, execution pending)

**Baseline reference (corrected by OD-C1B-27).** The accepted pre-change corpus is 1,968 hermetic
passed and 548 skipped · 548 database-gated passed across 23 stages · 34 P3 service-level · 147
compiled HTTP definitions · 65 existing migration files · all accepted preservation obligations.
**Counts do not establish test identity**; identity is established by unchanged suite files plus named
new cases. **Equality is required only in B0, before any source change (K-21.A).** After implementation
the requirement is "no pre-existing test identity lost" plus reconciliation of every delta (K-21.B).
The earlier framing, which demanded unchanged aggregate totals *after* adding authorized acceptance
tests, was **unsatisfiable** and is withdrawn (OD-C1B-21).

**Corpus size figures are planning figures.** 155 hermetic spec files, not 159: 192 `*.spec.ts`
− 33 `integration.spec.ts` − 4 Playwright e2e specs that the accepted hermetic command excludes by
configuration. The earlier "7 / 159" denominator was wrong by the 4 excluded files and is withdrawn
(OD-C1B-27, erratum W-4).

| # | Acceptance case | Exact assertion |
| --- | --- | --- |
| K-1 | Provider operation identity and stable keys | with N injected failures and process restarts, `COUNT(DISTINCT provider_key)` per payment = **1**, equal to `FINANCE_PAYMENTS.idempotency_key` |
| K-2 | Atomic preparation and deferred renewal recovery (OD-C1B-03/39/40/41/42) | Participating creation commits its payment and exactly one consistent B together, or rollback leaves neither. Verify the consolidated preparation and expiry-recovery scenarios below. The P4 negative control in K-28 remains allowed for a defaulted non-participating insert and never authorizes dispatch. |
| K-3 | Pre-dispatch intent and commit validity | dispatch occurs **only** after (i) `prepared → intent_recorded` and (ii) **confirmed commit** of the intent transaction; the capability used is the generation returned by that committed CAS; **zero** dispatch invocations and **zero** HTTP-client invocations occur when the commit is rolled back, fails, or is unconfirmed (extended by OD-C1B-12; see K-24) |
| K-4 | Request equivalence | each allowlisted field mutated ⇒ hash differs ⇒ **0** dispatch invocations; a field outside the closed allowlist set is **rejected**, not ignored (the mechanism must be named, mirroring `buildRequestBinding`). Verify that validated provider namespace, customer and method references, and canonical amount and currency equal the frozen values. Changing the default after B exists cannot mutate it or authorize a different request. |
| K-5 | Provider namespace integrity | Duplicate `(account, environment, provider_key)` insertion fails. Existing global payment-key uniqueness is preserved. Consistency and frozen namespace assertions also apply under K-15 and K-33. |
| K-6 | Concurrent ownership | two workers racing one operation ⇒ **exactly one** CAS succeeds ⇒ **exactly one** dispatch invocation |
| K-7 | Lease expiry during the external call | lease expires mid-call; the second worker's CAS fails; `dispatch_invocations(operation) = 1`; the stale worker performs **no** financial transition. **Also asserts** that the configured default lease equals **200 000 ms** (OD-C1B-15) — an *observable*, never a correctness dependency: the same case must pass with the lease shortened to the smallest value the harness can drive |
| K-8 | Stale-worker completion and independent detection | (a) Application generation fence refuses a stale conclusion and permits only its authorized evidence append. (b) Candidate guard independently rejects stale P3 settlement and every status change on P0/P4/P5. (c) In separately committed fixtures the detector returns the exact §Y.2 findings asserted by K-35, including the broken required D-to-B linkage and the absence of a finding on an intentionally unmatched webhook. A rejected transition on an otherwise clean row creates no finding by itself. (d) External dispatch prevention remains a deployment obligation. |
| K-9 | SDK transport behaviour | `maxNetworkRetries=0`: HTTP 500 ⇒ **1** HTTP-client invocation; 409 ⇒ **1**; 503 ⇒ **1**; qualifying initial connection-closure ⇒ **≤2**; every invocation in a dispatch carries the **same** `Idempotency-Key` |
| K-10 | Corrected HTTP 500 assertion | the withdrawn "500 ⇒ 2 transmissions" expectation is **absent** from the corpus, and the record states it was withdrawn |
| K-11 | Process-crash recovery | real `SIGKILL` of a child process in each pre-dispatch and post-intent window; after restart exactly one provenance class per window; no window yields a second dispatch |
| K-12 | Database failure boundaries (OD-C1B-38) | Both scenarios below are mandatory. A proves zero dispatch and HTTP-client invocations by the failed intent holder. B proves one recorded HTTP-client invocation before the post-response fault and zero additional dispatch or HTTP-client invocations after the fault or on restart. Both require independent committed-state assertions. |
| K-13 | Ambiguity and non-terminal outcomes | 409 / 5xx / timeout / `processing` / `requires_action` / `requires_capture` each ⇒ payment stays `pending`, **0** further dispatches, **0** `PaymentFailed.v1`, **0** dunning eligibility |
| K-14 | Definitive decline — **frozen to Option B** (OD-C1B-13) | a definitive-decline observation ⇒ status `failed`, `last_failure_reason` set from the attributable evidence, **exactly one** `PaymentFailed.v1`, `retry_count` = 1 (real dispatches only), **0** additional dispatch invocations, **0** fabricated `C`/`D` rows, no new `B` row, no key rotation, and dunning eligibility follows the existing checks; the former "failure after three attempts" expectation is **absent** from the corpus |
| K-15 | Provenance and binding classification | Under §§Q.1 and Q.8, clean P1/P2 preserve compatibility and never dispatch, P0 emits `invalid_version`, P4 emits `missing_evidence` without attribution, and P5 emits `inconsistent_provenance`. For P3, one completely consistent B is necessary. For P5, vary duplicate count, payment/tenant, key, account, and environment independently, including missing bound values, a false comparison from NULL and one matching candidate among duplicates. Each fails binding and produces zero dispatches and no terminal transition. An unexpected B on P1/P2 retains the original class and yields the separate inconsistency signal. Use the isolated fixtures below when ordinary constraints reject the input. |
| K-16 | Replacement collection prevention | after any non-success class, no new `B` row, no new key and no replacement payment is created by any path |
| K-17 | Observation dedup and conflicts | exact duplicates collapse; same provider id with different content ⇒ **both retained** and flagged; unmatched inbound evidence fabricates no `B` row |
| K-18 | Tenant-consistent relationships | Required C/D→B and B→payment composite references reject missing or foreign parents, and the nullable D→C reference rejects a present attempt from another operation or tenant. A null attempt alone is allowed on a valid D and confers no settlement authority. Ordinary broken D→B links fail with `23502` or `23503`; the separate detector fixture is K-35. |
| K-19 | Sensitive-data exclusion | captured evidence, logs and event payloads contain no PAN/CVC/token/secret; only allowlisted fields exist; **no real provider data** is used locally |
| K-20 | Migration and writer compatibility | Prove additive migration 66 and all 65 prior hashes. Verify K-25/K-28 manual P1 and historical P2 compatibility, version enforcement and pending-only creation. Exercise the application creation boundary and an independent direct database insert. Reject all prohibited initial states, and compare persisted financial rows and paid totals after rollback as specified in K-28. Starting from an ordinarily inserted pending P3 payment, prove that valid binding, operation state, generation and linked right-class evidence permit only the approved success or decline update. Pending and failed payments contribute nothing to the invoice paid aggregation. An approved success contributes its amount there exactly once under the existing predicate. Verify application and direct database update refusal separately for stale or missing generation, a bare C, wrong-class D, missing or wrongly linked C, and invalid binding. Every P0/P4/P5 status change fails, even with a generation or terminal evidence. Check persisted state and no financial/outbox change after rejection. External writer exclusion remains a deployment obligation. |
| K-21.A | Existing behaviour, pre-change B0 only | Latch the owner-pinned accepted documentation HEAD/tree, source `06071922…` and §U.2 inventory. Verify by identity and outcome 1,968 hermetic passes, 548 expected skips, 548 gated passes across 23 serial stages, 34 P3 passes, 147 compiled definitions and passes, 65 replayed migrations, 65→64→65 equivalence and all 65 hashes. Aggregate equality applies to B0 only. |
| K-21.B | Existing financial and event behaviour — **post-implementation** (OD-C1B-21) | **no pre-existing test identity is lost, skipped or weakened** without explicit recorded owner approval, proven by a per-file/per-case reconciliation against the B0 baseline; **every** new or intentionally changed test is reconciled **by identity** with a stated reason in the candidate acceptance record and cross-reference to §AA; unchanged C1A identity behaviour and unchanged manual payment semantics. **Aggregate totals are expected to change and are not compared for equality** |
| K-22 | Mutation controls | ≥3 mutants per guard (capability CAS bypass, equivalence disabled, class ⇒ failed, fence ignored); mutants **compiled**, assertion-killed, restoration proven by sha256; a compilation failure is **not** a kill |
| K-23 | Evidence attribution | every artifact records source identity, stripe version, API version, configuration identity, command, exit status and environment; provider-double results are labelled non-production |
| K-24 | **Commit boundary** (OD-C1B-12) | sub-cases A–F below; each asserts both **application dispatch invocations** and **HTTP-client invocations**, never merely the expected row state |

### K-17 verification — authenticated webhook intake (OD-C1B-43)

The rule in §G.2 for an inbound event ID uses the existing unique webhook record. K-17 retains both
distinct direct observations where §G.2 calls for them. These intake assertions use §J row 25.

| Receipt ordering | Required assertions |
| --- | --- |
| A. Sequential duplicate receipt | After signature verification, compare with the stored authoritative event using the accepted content-equivalence definition. For conflicting content, record the existing integrity alarm with approved identifiers only. Verify the original payload and attribution are preserved, the public response contract is unchanged, and the repeat produces no duplicate processing. Exercise an exact duplicate and verify its existing acknowledgement without a conflict alarm. |
| B. Concurrent receipt through the existing uniqueness conflict | Drive the branch where the first lookup misses and the insert encounters the existing unique constraint. Compare with the committed winner after the failed write's transaction boundary. Verify the same conflict signal, preserved original event and payload, unchanged response contract and absence of duplicate processing. Exercise an exact duplicate through this branch as well. |

Preserve the existing signature rejection and tenant-scoping semantics. Candidate verification is
pending renewed B1 authority.

### K-2 verification — renewal preparation and deferral

| Fixture | Invocation and committed-state assertions |
| --- | --- |
| **Unavailable namespace for a new renewal** | Separately exercise missing account, invalid account, missing environment and invalid environment, once with no renewal invoice and once with an existing invoice for the same cycle and no payment. Observe zero application dispatches and HTTP-client invocations outside the transaction. Independently read committed state before and after each attempt. Verify no new invoice, payment, B, C or D, exact preservation of the existing invoice and its related rows, unchanged invoice numbering, paid and ledger totals, membership status and renewal/end dates, and unchanged attempt counts and membership history. Verify no outbox write attributable to the deferred attempt, including any terminal payment or renewal event. |
| **No eligible saved default method** | With valid other inputs, exercise no eligible default both with and without an existing invoice. Include a saved non-default method as a control against fallback. Apply the namespace case's independent before/after reads. The invocation counters show zero calls. Committed reads show no attempt increment, financial or evidence addition, or outbox effect. |
| **Provider-invalid invoice amount or currency** | Exercise a zero total after discounting, an above-bound total, unsupported currency and unknown currency. Cover the other approved validator refusals at the existing request-input seam where ordinary invoice persistence cannot produce them. Require exact committed-state preservation and zero invocations as in the namespace refusal fixtures. Check zero-value deferral for no extension, entitlement or terminal event. |
| **Recovery and valid preparation** | Supply a valid namespace to the same still-due cycle with otherwise valid request inputs. Assert pending/version 1 and exactly one consistent B, including the immutable namespace, committed with the payment. Verify creation or unchanged reuse of the cycle invoice. Verify no duplicate invoice, payment or B under repeated or competing ordinary renewal attempts. Observe the preparation commit independently of any later intent or settlement. Also recover the same eligible due cycle after an eligible default is attached, and after authoritative amount/currency inputs validly become available. Where an existing immutable invoice remains invalid, verify its preservation; do not manufacture recovery by editing it. |
| **Valid namespace with gateway unavailable before dispatch** | Use valid payment/request inputs and separately control client availability. Observe prepared pending/version-1 payment and B with unchanged financial outcome or membership dates and zero invocations. Retry only after ordinary eligibility and the confirmed-commit checks allow it. |
| **Existing payments** | Run the K-26 historical pending adoption control. For a valid existing binding, verify same-row reuse and no mutation of frozen evidence, with refusal on a runtime namespace mismatch or a spent/uncertain operation. |
| **Frozen method and existing bindings** | After committing a valid B, change the default method. Independently verify the original binding and cycle payment are unchanged and a changed requested method yields zero dispatch/HTTP invocations under K-4. A spent or ambiguous operation remains non-dispatchable even after applicable inputs recover. |
| **Expiry interaction** | Give the new-cycle deferral fixture a past end date and no open renewal invoice. Exercise renewal and the following expiry pass. Verify the deferred cycle stays eligible and emits no expiry or renewal event as a result of the deferral. Verify later eligible ordinary renewal under restored configuration. Repeat for missing-method and provider-invalid deferral. Check that date-window access remains unchanged. Preserve existing expiry controls outside the §F.4 protected-cycle boundary. Apply OD-C1B-42 and the additional recovery scenarios below. |
| **Recovered before selection** | Defer a due renewal with no existing invoice under each of OD-C1B-39 through 41. Restore the prerequisite before the next renewal pass and execute expiry first. Independently verify the same due cycle, unchanged status and dates, invoice, payment, binding/evidence, counters, ledger, history and outbox. Measure zero dispatch and HTTP calls in the protected interval. Ordinary processing can later prepare the same cycle. |
| **Batch boundary and restart** | Use more candidates than the fixture batch limit. Put the recovered cycle beyond the first renewal batch but inside the expiry scan and repeat after a fresh process starts against the same committed database. An empty local state must not forfeit the cycle. Show ordinary processing reaches a ready cycle behind persistently deferred rows and that a protected expiry prefix does not suppress normal expiry behind it when batches continue. |
| **Concurrent renewal and expiry with rollback** | Drive both lock orders on independent writer connections. Force failed or rolled-back preparation before the expiry recheck. An independent observer must see the unconsumed cycle, unchanged financial and membership state and no fabricated payment, settlement, expiry or terminal event. Verify zero dispatch/HTTP calls for failed preparation. Under later valid preparation, retries and contention must produce at most one cycle invoice, payment and immutable B, using the existing invoice reuse rule. |
| **Access and ineligibility controls** | Preserve the original end date and check-in denial of an otherwise active past-end protected membership. Verify normal expiry and its existing event behavior for a definitively ineligible expiry candidate. Cancellation and absent or disabled automatic renewal do not enter protection. Exercise the K-26 historical and spent/ambiguous classes and confirm existing frozen binding and K-4 refusal behaviour. |

Use the authorized membership lifecycle integration specification (§J row 28) for the
committed-state, concurrency, expiry and fresh-process domain paths. Use the existing
membership service spec (§J row 27) for scoped eligibility, selection and check-in predicate
controls. Use the authorized provider integration
specifications (§J rows 10–11) for the dispatch and HTTP-client seams as applicable. K-20
and K-28 retain the independent database guard lanes. K-26 retains the historical adoption case.
K-23 attribution applies to all fixtures.

### K-12 sub-cases — database failure phases

| Scenario | Fault injection | Invocation assertions | Committed-state assertions |
| --- | --- | --- | --- |
| **A — pre-dispatch intent commit** | Terminate the connection before the intent transaction commits in the known-rollback fixture. Use the K-24 seam and independent committed reads for the failed or unconfirmed commit variants. | **0** provider dispatches and **0** HTTP-client invocations by the failed holder. No capability may be reconstructed from persisted counters, generation, lease expiry or restart. | A known rollback or non-commit leaves `prepared`. An unconfirmed commit follows the two K-24.D/E branches according to actual committed state. Durable intent remains non-dispatchable. A later worker may acquire only independently against confirmed `prepared` state through the normal CAS and confirmed intent commit. The failed acquisition causes no fabricated attempt or financial outcome, no terminal outbox event and no change to invoice paid or ledger totals. |
| **B — post-provider-response local settlement** | Confirm intent and consume the capability. Use the recording HTTP client with one synthetic response. After the response reaches the holder, terminate the settlement connection before the local settlement transaction submits COMMIT. This fixture isolates known non-commit from lost commit acknowledgement. | **Exactly 1** recorded HTTP-client invocation before the fault. **0 additional** dispatch or HTTP-client invocations after the fault or on restart, and no automatic uncertain redispatch. Keep the actual invocation record and truthful counters. | A separate read after the failed settlement shows the payment still `pending`, no committed terminal success or failure, no terminal outbox event and unchanged invoice paid and ledger totals. The operation remains or is interpreted as ambiguous under §§C.2/E.2. Report the state committed before the fault separately from any later recovery or observation. |

For both scenarios, observe application dispatch and HTTP-client counts independently of row state.
In B, retain the invocation and response markers outside the failing transaction, then exercise
restart or retry against the same operation with the recorder still observing. Compare committed
payment, evidence, outbox and scoped invoice paid and ledger state before and after the fault.
Any records durably committed before the fault remain attributable to that phase. The failed
transaction cannot supply a committed settlement or a mandatory ambiguity write. A rollback
does not erase an observed HTTP invocation, and an invocation or response alone cannot establish
external financial settlement (§D.3). The one-invocation expectation applies to this controlled
fixture. K-9 retains the approved SDK transport bounds.

### K-24 sub-cases — dispatch capability commit validity

| Case | Scenario | Required assertions |
| --- | --- | --- |
| **A** | successful CAS + confirmed commit | exactly one capability is produced; exactly **one** application dispatch and **one** HTTP-client invocation follow; a second consumption attempt in the same holder is rejected with **0** additional invocations; a second worker's CAS fails |
| **B** | successful CAS, then transaction rollback | **0** application dispatches, **0** HTTP-client invocations, **0** `C` rows from the holder; no capability survives; a new worker acquires only through a normal, independently valid preparation+CAS (**1** dispatch total across the whole scenario) |
| **C** | commit failure with known non-commit outcome | **0** dispatch invocations and **0** HTTP-client invocations from the original holder; operation remains `prepared` |
| **D** | unknown commit outcome — intent **did** commit | **0** dispatch invocations by the original holder; the durable intent is **not** reconstructed into a capability by any process; **no** second application dispatch; **no** financial transition; operation is conservatively non-dispatchable and escalated |
| **E** | unknown commit outcome — transaction **did** roll back | **0** dispatch invocations by the original holder; a later worker may dispatch **only** after an independently successful acquisition against confirmed committed state |
| **F** | concurrency on real database connections | rollback + competing workers + stale capability holder never yield two permitted application dispatches; the observed total dispatch count is **≤ 1** for one operation |

**Failure-injection mechanism and its evidentiary limits** are recorded with K-24: commit-outcome
injection uses a control seam in the dispatch service's transaction runner plus a real `pg`
connection terminated at the commit boundary; the seam proves the *holder's* behaviour (invocation
counts) and **cannot** prove whether a provider received a request, and a killed backend cannot
distinguish "commit landed before the kill" from "commit did not land". Both limitations are stated
in the acceptance record; K-24.D therefore asserts **no dispatch by anyone**, not "no charge".
K-24 covers the pre-dispatch intent commit and supplies the commit-outcome variants for K-12.A.
K-12.B uses the later settlement fault after a confirmed intent commit and an observed response.

**Local acceptance vs production release.** K-1…K-24 are **bounded local acceptance**. They do
**not** establish provider production behaviour, provider receipt counts, exactly-once external
charging, production writer exclusion, retention/role policy or deployment readiness. Those are
§M gates 3–4 and the §L decisions.

### K-25…K-35 — cases added by the Stage A.1 and A.2 amendments (OD-C1B-18…31)

Uniquely numbered and non-overlapping with K-1…K-24 and with the K-24 sub-cases A–F. K-25…K-28 and
**K-33, K-34, K-35** are **behavioural**; K-29…K-32 are **governance** cases whose evidence is a record,
not a test outcome, and they are labelled so they cannot be mistaken for runtime assertions.

| # | Acceptance case | Exact assertion |
| --- | --- | --- |
| **K-25** | Manual payment exclusion | Accepted manual creation before and after migration 66 remains born succeeded, is P1, preserves replay/key ownership, and causes no dispatch or false provider-evidence finding when clean. A marker alone, including a new version-1 default, does not turn a manual row without B into an anomaly. |
| **K-26** | Interrupted historical renewal (OD-C1B-20, §R) | given a membership due for renewal whose `membership-renewal:<id>:<renewal_date>` payment already exists as a pre-C1B `unknown` **`pending`** row: the adoption path runs, provenance is `P2`, **0 dispatch invocations**, **0 HTTP-client invocations**, **0 fabricated `C`/`D`/attempt rows**, `retry_count` unchanged, status stays `pending`, no `PaymentFailed.v1`, **no** membership extension, invoice unchanged and still outstanding, and a **second** retry scan does **not** re-select the payment. Assertions are on invocation counts and row identity, not on log text |
| **K-27** | Six-class partition | Table-drive all nine §Q.7 combinations and the invalid mandatory binding operands in §Q.8. Each fixture has exactly one of P0…P5, with P0 counted once, no fallback-to-safe branch, and zero dispatch for every non-P3 class. Show a genuine historical NULL row, a manual row, a version-1 row without B, a valid P3, a present inconsistent B, and a defensively stored non-null unsupported version. Assert separate signals for unexpected B on P1/P2 without changing their class or compatibility. |
| **K-28** | Insert boundary and defensive P0 | Seed historical P2 before migration 66 and verify its preserved NULL, existing state and allowed ordinary update after migration. Verify manual P1 creation remains born succeeded under K-25. Accept ordinary non-manual pending creation at the app boundary and through the database with explicit pending or its omitted-status default. With no B and an omitted marker the row stores version 1 and yields P4. Atomic preparation with valid B yields pending P3. Reject explicit NULL and unsupported version markers, and reject initial succeeded, failed, NULL and other invalid statuses at the application and database boundaries. Exercise participating creation with valid binding inputs in the same proposed transaction and non-participating creation without B. **A — guard rejection:** otherwise valid direct inserts with succeeded, failed, explicit NULL, or an unrecognized status that fits the column must fail with `23514`, independently of binding presence. The same code applies to version violations the guard evaluates. **B — native validation:** an otherwise valid direct insert assigning `repeat('x', 51)` to the `varchar(50)` status column without an explicit truncating cast must fail with native `22001`. Confirm the error ordering on candidate PostgreSQL. After each rejection in either case, a separate committed read must show no new payment or evidence and no invoice, invoice counter, membership or outbox change attributable to the attempted creation, with exact pre/post equality for affected rows and scoped invoice paid and ledger totals. A stored invalid-version fixture seeded outside the ordinary path remains P0 and cannot settle or dispatch. Keep both ordinary and defensive checks. |
| **K-29** | Mixed-fleet deployment ordering — **governance** (OD-C1B-24) | the acceptance record states, in writing, that migration 66 is **not deployable** to any environment where a non-participating writer can still create or settle payments; that production writer exclusion is a **gate-4** precondition; and that no local test result is presented as evidence of external-dispatch prevention. **No runtime assertion is possible and none is claimed** |
| **K-30** | Trust-boundary documentation conformance — **governance** (OD-C1B-25) | the acceptance record contains **no** claim that the GUC authenticates ownership, and names all five levels (§H.3) separately; the reported default `DB_USERNAME=postgres` configuration and its implication are recorded; production role separation is listed as a deployment obligation. A record that describes the trigger as a security boundary **fails** this case |
| **K-31** | Dual preservation conformance | Keep the original external recorder and identify any run output as dated evidence separate from historical reference `460725ca…`. Record and report unrelated drift without normalizing it. The campaign manifest is independent and lists exactly the 65 reconciled names and SHA-256 values with their historical evidence classes (§U). |
| **K-32** | Execution-ledger conformance — **governance** (OD-C1B-27) | every executed stage has a ledger row carrying: source identity, tree, command, environment fingerprint, resource ownership, exit status, per-file/per-stage outcome and stop condition; **no partial run is represented as complete**; any interrupted run is marked incomplete and is resumable from its own record |
| **K-33** | Evidence-lifecycle protection | Under §Q.8, attempt independent B/C/D deletion with the payment present, including with only the new FKs deferred. Reject B frozen-field changes and C/D updates. After each rejection compare exact persisted parent, evidence and unrelated rows. Run the parent-first synthetic transaction with D→C→B cleanup, force named constraints immediate and prove commit, no orphans and exact retention of unrelated rows. Also prove parent-only validation failure and separate unchanged refund `NO ACTION` rejection, with exact persisted-state and catalog checks. Both protection and successful lifecycle halves are mandatory. |
| **K-34** | All-row classification immutability | On each P0…P5 fixture attempt changes to kind, version, key and organization, including NULL↔non-NULL and combined status/reclassification attempts. Expect `23514` and exact unchanged rows. Specifically refuse P3→manual, P4→NULL and breaking the binding key. Same-value assignments and an authorized ordinary status-neutral update must succeed and persist on each class without changing classification. |
| **K-35** | Committed-state detector | Assert the exact §Y.2 signal set on positive and negative fixtures and on separate-tenant scans. Include P0/P4/P5 and cross-cutting P1/P2 binding signals, guarded terminal without right-class evidence, and missing/mismatched required D→B linkage. Show ordinary constraint rejection and separate committed defensive fixtures for the link case. Clean rows, intentionally unmatched webhooks, a valid D and an evidence-complete terminal row produce no finding. Output matches §Y.4 exactly, including tenant ownership. Assert unchanged business and evidence rows, zero dispatch and HTTP calls, and no raw/sensitive data. |



---


### K fixture separation — candidate verification only (OD-C1B-32…34)

- **Ordinary-lane database:** apply unmodified migration 66, seeded from a genuine pre-66
  historical payment. Retain normal constraints and triggers for every positive and negative
  ordinary-lane write. Use independent reads after transaction boundaries.
- **Defensive-lane database:** authorize, isolate and label a separate synthetic schema fixture.
  To exercise P0 with the candidate update guard active, seed the invalid stored marker during a
  deliberately staged fixture setup after column creation and before availability of the insert
  guard. Install the exact candidate insert and update checks before exercising it and verify that
  a new invalid insertion is rejected. That seeded row is never counted as an ordinary write.
  For impossible duplicate/linkage combinations, use a committed fixture-only relation set in a
  separate database with the same read shape and recorded fixture constraint differences. Rows
  that ordinary FK/NOT NULL enforcement forbids must be read by the unchanged candidate
  classifier/detector. Where K-20 or K-34 requires direct database enforcement on damaged P5
  evidence, retain the exact payment trigger in the defensive lane. Test ordinary FK, B binding and
  insert rejection separately in the ordinary lane. Never weaken constraints in the ordinary lane,
  add a production bypass, or present fixture behaviour as a production insertion result.
- Record source and schema identities, the fixture provenance, catalog and guard parity checks,
  original row snapshots, post-commit reads and isolated cleanup. Pure table-driven fixtures are
  useful for the classifier but do not replace the required candidate PostgreSQL tests. Existing
  migration and integration paths in §J are sufficient. No fixture was created in Stage A.3.

---

## L. Decision ledger — two resolved, one provisional, eight retained

| # | Decision | Status | Authority | Remaining class |
| --- | --- | --- | --- | --- |
| L-1 | Definitive-decline failure timeline | **RESOLVED — Option B, immediate terminal** | **OD-C1B-13** | — (implementation-entry decision closed) |
| L-2 | `requires_capture` / non-terminal stuck-pending lifetime: whether an operator-expiry policy is needed | open — no expiry policy, no automatic retry, no replacement collection | — | **D** |
| L-3 | Provider configuration identity: key names, account/environment representation, ownership of `.env.example` | **RESOLVED — `STRIPE_ACCOUNT_ID`, `STRIPE_ENVIRONMENT`, `.env.example` authorised** | **OD-C1B-14** | — (implementation-entry decision closed) |
| L-4 | Evidence retention periods, reader roles, deletion obligations (per evidence kind) | open — no indefinite raw payload storage; no role invented | — | **D** |
| L-5 | Effective incompatible-writer exclusion mechanism (process attestation / version handshake / deployment attestation) | open — **deployment-blocking**; not claimed as locally verified external-dispatch prevention | — | **C** |
| L-6 | Operator-facing capability to inspect provider interaction state (a lookup endpoint is **not** authorized) | open — new states are observable only in the database | — | **D** |
| L-7 | Legacy sensitive-evidence remediation scope (`C1B-RR-02`) | open — legacy exposure remains | — | **D** |
| L-8 | Local maximum-preparation-age policy for never-dispatched operations (§C.3) | open — no local cutoff; never-dispatched operations are not "retention-expired" | — | **D** |
| L-9 | Whether O-2 closure depends on a C3 capability (provider outcome retrieval) | open — **deployment-blocking** | — | **C** |
| L-10 | Transport values: lease duration and timeout margin | **PROVISIONAL — lease 200 000 ms approved as a liveness default; the value itself remains confirmable** | **OD-C1B-15** | — (confirmation, not architecture) |
| L-11 | Escalation and operational-visibility route for interrupted historical renewals (`P2` adopted by an active renewal cycle) — blocker **B-1** in §R.5 | open — no truthful automatic path exists inside the authorized implementation boundary; the interim local outcome is specified and non-fabricating, but it is **not** an escalation, so **O-2 cannot close** on it | — | **C** |

*(Erratum W-7: L-10 was previously listed as "RESOLVED provisionally" while the §L heading counted it
among the resolved items. A provisional value is not a resolution — OD-C1B-15 itself says
"provisionally", so the status column now says so too. Correctness never depends on the value:
K-7 must pass with the lease shortened.)*

Classes: **A** blocks local implementation design · **B** blocks bounded local acceptance ·
**C** blocks deployment only · **D** future separately authorized work.

**No decision remains class A and none remains class B** — and that is now an assertion about
*decision* blockers only. **Specification** blockers are tracked separately as **B-1** (§R.5) and
**B-2** (§R.6); they are not §L items and their existence must not be read as "no blocker remains".
The earlier statement that "no class-A blocker exists" was **incorrect for L-1 and L-3**, which were
later shown to block implementation entry (independent review, F-2/F-3). Both are resolved by owner
authority. **Eight** items remain: L-2, L-4, L-5, L-6, L-7, L-8, L-9 and L-11 — **five** class **D**
(L-2, L-4, L-6, L-7, L-8) and **three** class **C** (L-5, L-9, L-11). *(Erratum W-8: the previous
text said "seven remaining … four future work (D) … two deployment-only (C)", which did not add up;
seven items with five class-D was already the arithmetic.)*

---

## M. Closure gates — OD-C1B-11

| Gate | Closes when | Not closed by |
| --- | --- | --- |
| 1. **R-1 technical remediation** | capability-based dispatch shipped and proven — a changed body never reaches the provider, one key per operation, no dispatch without a capability — independently reviewed | local tests alone; deployment |
| 2. **O-2 operational exposure closure** | affected historical/in-flight set inventoried, each row classified with authoritative evidence, ambiguous outcomes assigned and decided | **any source change** |
| 3. **C1B bounded local acceptance** | §K corpus passes at a named source identity with attribution | deployment activity |
| 4. **Deployment authorization** | gates 1–3 + OD-C1A-04 obligations + writer exclusion (§L-5) + monitoring | any single gate |

C1B cannot close F-11, F-22 or O-2. **MP-09 and its finding relationship remain intact**: F-22
keeps ownership of its provider-identity clause; C1B addresses it without changing F-22's status.

---

## N. Historical Stage A readiness verdict — superseded by §AA

**SUPERSEDED. Do not rely on this section's original conclusion.** It read *"DESIGN AMENDED — SIX
INDEPENDENT CONDITIONS CLOSED — CONDITIONAL BOUNDED IMPLEMENTATION AUTHORIZED"*. The Stage A-R
independent review **rejected** that self-assessment and returned **HOLD**, confirming only four of
the six conditions and four of the six findings. The current verdict is in **§X**.

The table below is retained with the language that was originally claimed next to the independent
result, because the divergence between the two is itself part of the record.

| Condition | Claimed at Stage A | Independent result (Stage A-R) | Now closed by |
| --- | --- | --- | --- |
| C-1 capability commit validity | CLOSED | ✅ confirmed closed | OD-C1B-12; §C.1(2)–(4), §C.2; **K-24 A–F**; K-3/K-12 |
| C-2 decline timeline mechanism + L-1 | CLOSED | ✅ confirmed closed | OD-C1B-13; §E.3 Option B; K-14 |
| C-3 configuration identity + `.env.example` | CLOSED | ✅ confirmed closed | OD-C1B-14; §I; allowlist row 30 |
| C-4 transition-guard mechanism | CLOSED | ❌ **NOT closed** — §H.1 and §H.2 defined different populations, so K-20(c) was not deterministically writable | **OD-C1B-18, OD-C1B-24, OD-C1B-25**; §H.1–H.3; §Q; K-8/K-20 re-derived |
| C-5 provenance and count corrections | "CLOSED … K-15 unchanged and strengthened" | ❌ **NOT closed** — the anomaly predicate contradicted §H.2, a column default is not writer provenance, and an unlisted behaviour reversal was found | **OD-C1B-19, OD-C1B-20, OD-C1B-23**; §C.4; §Q; §R; F.2 row 13; K-15/K-25/K-26/K-27/K-28 |
| C-6 evidence-directory authorization | CLOSED | ✅ confirmed closed | OD-C1B-17; allowlist row 31 |

**No implementation is authorized.** The earlier sentence "Implementation is authorized only as
bounded local implementation under the §J allowlist" is **withdrawn**: Stage A.1 completion is not
independent acceptance, Stage B0/B1/B2 require separate authorization, and a Stage A.1-R review is
required first (§X).

---

## O. Non-mutation statement — Stages A and A.1

**Stage A (9 December 2026).** Documentation only. No source, test, migration, dependency or
configuration file was changed; the source tree remains `06071922f3acbb8566357b78ca82addba6221b66`,
all 65 migrations are unchanged, raw evidence is unchanged, and no test, build, migration, container,
database, provider API or recorder was executed during Stage A.

**Stage A.1 (10 December 2026).** Documentation only, and the same statement holds with the same
identities. Additionally: the two untracked raw evidence ledgers
(`raw/stageB-entry-reconciliation.md`, `raw/stageB-baseline-hermetic.txt`) were **not** opened for
writing and remain **byte-identical** to their original hashes `e752c819…f4110f` and `35188dac…a0e3243e`;
their inaccuracies are recorded as **errata in §W** rather than corrected in place. No harness was
restored, no database or container was created, no preservation recorder was executed, and nothing was
pushed. C1A is not reopened.

---

## P. Amendment records

### P.1 Stage A record — OD-C1B-12…OD-C1B-17

| OD | Decision | Recorded in |
| --- | --- | --- |
| **OD-C1B-12** | dispatch capability commit validity | §C.1(2)–(4), §C.2, §C.4, K-3, K-12, **K-24** |
| **OD-C1B-13** | **Option B** — immediate terminal for evidence-supported definitive decline | §E.1, §E.3, §F.2 rows 2/3/6/9, K-14 |
| **OD-C1B-14** | configuration identity: `STRIPE_ACCOUNT_ID`, `STRIPE_ENVIRONMENT`, `.env.example` authorised *(row reconstructed in `owner-decisions.md` by Stage A.1 — erratum W-9)* | §I, §J row 30, K-9 |
| **OD-C1B-15** | lease 200 000 ms (provisional liveness default) | §C.1(5), §I, K-7 |
| **OD-C1B-16** | application + database transition enforcement, exact preconditions and scope *(scope superseded by OD-C1B-18)* | §H.1–H.3, K-8, K-20 |
| **OD-C1B-17** | provenance and evidence scope; count removed as an authorization criterion; evidence package authorised *(provenance mechanism amended by OD-C1B-23)* | §C.2, §C.4, §G.4, §J row 31, K-15, K-17 |

### P.2 Stage A.1 record — OD-C1B-18…OD-C1B-27

| OD | Decision | Recorded in |
| --- | --- | --- |
| **OD-C1B-18** | exhaustive, mutually exclusive guard population matrix; §H.1 vs §H.2 resolved | **§Q** (normative), §C.4, §H.1, §H.2, K-8, K-15, K-20, K-27 |
| **OD-C1B-19** | manual payment exclusion via the existing `isChargeableOperationKind` predicate | §C.4, §H.2, §Q.2, **K-25** |
| **OD-C1B-20** | interrupted historical renewal — no redispatch, defined outcome, blocker B-1 | §F.2 row 13, **§R**, K-26, L-11 |
| **OD-C1B-21** | baseline equality (B0) versus post-change regression (delta) | §K preamble, **K-21.A**, **K-21.B**, §V |
| **OD-C1B-22** | 34-case P3 harness retained as a fresh-acceptance requirement; restoration procedure | §J.4 **REQ-3**, §J.5, §V.4 |
| **OD-C1B-23** | participation provenance = the `B` row, not a column default; `evidence_created_by_version` erased | §C.4, §G.4, **§Q.3**, K-15, K-28, erratum W-1 |
| **OD-C1B-24** | mixed-fleet deployment and writer-exclusion ordering | **§S**, §H.3, K-29 |
| **OD-C1B-25** | database trust boundary — five levels; default role configuration disclosed | **§H.3**, K-30 |
| **OD-C1B-26** | dual preservation: historical recorder retained, campaign manifest added | **§U**, K-31 |
| **OD-C1B-27** | execution governance — corrected figures, resumable ledger | §K preamble, **§V**, K-32, erratum W-4 |
| **OD-C1B-28** | guard population `P0 ∪ P3 ∪ P4 ∪ P5`; classification-field immutability; inconsistent-combination dispositions; K-27 corrected | **§H.1**, **§Q.7**, §Q.4, §H.2, §X.3, K-8, K-15, K-20, K-27, K-28, K-34 |
| **OD-C1B-29** | missing evidence = ambiguous; mandatory `P4` detection; three signal classes; evidence-lifecycle protection; L-4 reconciled; attribution limitation stated | **§Q.8**, §Q.4, §Q.6, K-15, **K-33**, K-34, §W (W-14) |
| **OD-C1B-30** | mandatory detective control; allowlist → **32 rows**; K-8(c) retained and made feasible; REQ-4 reported | **§Y**, **§J row 32**, §H row 2, §R.6, **K-8(c)**, **K-35** |
| **OD-C1B-31** | ratification of the reconstructed OD-C1B-14 wording, labels preserved | `owner-decisions.md` OD-C1B-14 (W-9), §P.1 |


**OD-C1B-01…OD-C1B-11 are preserved unchanged**, except where these decisions explicitly clarify
them (§C.2 for 03/04, §E.3 for 04, §H for 08, §I for 09). **OD-C1B-12…OD-C1B-17 rows are likewise
preserved verbatim in `owner-decisions.md`**; Stage A.1 changes only the *design expression* they
point at, and every such change is listed in §X.2.

*(Erratum W-10: the paragraph below described the durable marker as establishing **authoritative
creation provenance**. OD-C1B-23 corrects that characterisation: the marker is a **schema-era**
marker, `DEFAULT 1` is **not** proof of C1B-aware writer identity, and participation provenance is
the consistent B row. The historical paragraph is superseded by §§Q.1/Q.3/Q.8 and OD-C1B-29
for current detection semantics.)*

**Design detail introduced by the Stage A amendment (recorded, not silent):** a durable marker,
`FINANCE_PAYMENTS.interaction_evidence_version` (nullable, no backfill), is added to the §G schema.
Without it, "no `B` row" cannot distinguish a pre-C1B payment from a post-scaffold payment, which is
exactly the F-4 defect. This is the minimum change that satisfies OD-C1B-17's "use authoritative
creation provenance"; it does not widen scope. **What it cannot do** — and what OD-C1B-23 records — is
distinguish a participating writer from a non-participating one, because a column default is applied
to every post-migration insert regardless of writer. That residual is carried as class `P4` and is
handled by refusal, not by alarm.

**Deferred obligations retained unchanged:** PI-14 raw-key reservation (partial), `C1B-RR-02` legacy
sensitive-evidence exposure, L-2, L-4, L-5, L-6, L-7, L-8, L-9, L-11, F-11 PARTIAL, F-22 OPEN, R-1
open, O-2 OPEN and deployment-blocking, gateway expansion BLOCKED, pilot NO-GO, production NO-GO.

---

## Q. Payment population and transition matrix — normative (OD-C1B-28…29, OD-C1B-32…33, OD-C1B-36)

Use §Q.1 for creation, dispatch, settlement and detection. §Q.8 supplies the single binding predicate,
§Q.4 governs status changes, and §Q.7 governs classification changes.

### Q.1 Evaluation order and insertion boundary

Evaluate first match below. `version` means `interaction_evidence_version`. The existing non-null
`operation_kind` determines whether a row is manual. `N` counts all B rows referring to the payment ID
before filtering on consistency. One matching row among several candidates is P5.

| Order | Population | Predicate |
| --- | --- | --- |
| 1 | **P1** manual | `operation_kind = 'manual'`, regardless of version or B |
| 2 | **P2** historical unverifiable | non-manual and `version IS NULL`; check unexpected binding independently (§Q.7) |
| 3 | **P0** invalid stored evidence version | non-manual and `version IS NOT NULL AND version <> 1` |
| 4 | **P4** ambiguous missing evidence | non-manual, `version = 1`, N = 0 |
| 5 | **P3** participating | non-manual, `version = 1`, and `binding_consistent(payment)` (§Q.8) |
| 6 | **P5** inconsistent provenance | non-manual, `version = 1`, N ≥ 1, and `binding_consistent(payment)` is false |

Manual and non-manual partition the rows. For non-manual rows the marker is NULL, 1, or a non-null
value other than 1. Version 1 divides into zero candidates, exactly one consistent candidate, and
all other nonzero candidates. This yields six classes even when the detector emits a cross-cutting
finding. Mathematical set descriptions are explanatory. SQL uses the explicit NULL predicate above
and two-valued comparisons for binding (§Q.8).

**Proposed migration 66 installation.** Use one DDL transaction and hold the payment-table DDL lock
that excludes concurrent writes through commit. Add the nullable marker without a default or
backfill. Set `DEFAULT 1` and install the row-level `BEFORE INSERT` rule and the separate update and
evidence rules (§§H.1, Q.7, Q.8) before releasing the lock. Existing payments keep NULL. No writable
gap or whole-table NOT NULL check is allowed.

**Ordinary insertion (OD-C1B-32 and OD-C1B-36, with SQLSTATE clarification in OD-C1B-37).** Every new non-manual payment starts with
`status = 'pending'` and `interaction_evidence_version = 1`. The application assigns pending on
creation and rejects an invalid initial status before writing or aborts the entire creation
transaction if the failure is discovered within it. The row-level `BEFORE INSERT` rule rejects if
`NEW.status IS DISTINCT FROM 'pending'` or `NEW.interaction_evidence_version IS DISTINCT FROM 1`.
Thus succeeded, failed, NULL and every other non-pending initial status are refused, as are NULL
and unsupported version markers. These checks apply regardless of whether the transaction provides
consistent binding evidence. Defaults fill omitted fields and the guard checks the resulting values.

The guard raises `23514` for violations it evaluates and rejects. PostgreSQL validation before guard
evaluation retains its native SQLSTATE. For the existing `varchar(50)` status column, an otherwise
valid direct insert assigning `repeat('x', 51)` as the status, without an explicit truncating cast, is
expected to fail native length validation with `22001`. Candidate PostgreSQL verification must confirm
this ordering. Both rejection paths require exact persisted-state preservation, no persisted payment
or related unauthorized financial, evidence or outbox change, and unchanged scoped invoice paid totals.

A defaulted pending payment without B is P4. A participating writer creates consistent B in the
same transaction as its pending payment, producing P3. Version 1 alone establishes no participation
or authority. Ordinary new non-manual rows cannot enter P2 or start terminal. Existing historical
P2 rows retain their marker, status and accepted transition behaviour. Manual P1 creation remains
succeeded at creation through the existing authorized path. After INSERT, §H.1 governs status
updates and §Y detects unsupported committed terminal state. The ordinary insert rule does not
change defensive classification or require changing privileged fixture provenance. P0 remains a
defensive stored-data class. A restore that cannot establish the insertion boundary does not
establish historical provenance (§S, O-2).

**Existing behaviour, directly inspected.** The status constants define pending, succeeded and
failed. Renewal creation already writes pending and the manual recorder writes succeeded. The
payment schema defaults to pending. Invoice paid totals and ledger views aggregate committed
succeeded payments, so a valid pending payment contributes nothing and a rejected terminal insert
cannot appear in those totals. Approved subsequent success and the existing manual path continue
to be recognized under the same predicates. See the [status constants](../../../src/finance/finance.constants.ts),
[renewal creation](../../../src/memberships/services/memberships.service.ts#L615),
[manual creation](../../../src/finance/services/payments.service.ts#L233),
[payment schema](../../../src/migrations/1788965263234-CreateFinanceSchema.ts#L106),
[invoice paid aggregation](../../../src/finance/services/invoices.service.ts#L236) and
[ledger views](../../../src/finance/ledger-views.constants.ts#L156).

### Q.2 Manual payments — the exclusion that was missing (OD-C1B-19)

"Gateway-capable" is **defined** as `isChargeableOperationKind(payment.operation_kind)`, the existing
predicate at `src/finance/payment-identity.ts:286–288`
(`kind !== PAYMENT_OPERATION_KIND.MANUAL`). `PAYMENT_OPERATION_KIND` has exactly three members —
`unknown`, `manual`, `renewal` — and **no** `gateway` member, which is why the term needed defining.

Manual payments are excluded **twice**, and both facts were verified in the source before this
decision:
1. they match **P1** first, before any version-aware test runs; and
2. they are written `status = succeeded` at creation (`payments.service.ts:241`), so they never cross
   the guarded `pending → terminal` transition at all.

**Preserved unchanged:** WP-04B manual recording semantics — `POST /v1/invoices/{id}/payments`,
`operation_kind = 'manual'`, key-ownership refusal (a `membership-renewal:…` key owned by a manual row
is never adopted for a renewal), replay refusal, and the absence of any provider dispatch. K-25 is the
acceptance case.

### Q.3 Participation provenance (OD-C1B-23, OD-C1B-32…33)

A participating writer freezes and commits consistent B in the **same transaction** as the new payment.
Runtime classification checks the committed binding using §Q.8. The version marker establishes schema
era for ordinary writes and cannot identify the writer. A consistent stored B does not reconstruct a
capability or authenticate its author. The creation and intent protocol applies independently.

`evidence_created_by_version` remains withdrawn. Attempt counts, timestamps, lease expiry, worker
generation, restart and an absent error confer no dispatch authority. §C.2 also requires the original
equivalence, confirmed commit and single-use capability.

### Q.4 Transitions — permitted and prohibited per population

`T` below means an UPDATE that changes status (`NEW.status IS DISTINCT FROM OLD.status`) on a
`FINANCE_PAYMENTS` row. For ordinary INSERT, §Q.1 independently requires pending and version 1
on every new non-manual payment. Pending P3 or P4 can result, depending on binding. P1 retains the
manual succeeded-at-creation path, while P2 and P0 remain historical and defensive classes
respectively for non-manual rows. No terminal initial status can substitute for a permitted `T`.

| Population | Application obligation | Database obligation (guard) | Permitted `T` | Prohibited `T` | Outcome on attempt |
| --- | --- | --- | --- | --- | --- |
| **P0** | never dispatch; raise alarm | **reject every `T`** | none | all | `23514`; scan emits `invalid_version`; escalate |
| **P1** | never dispatch (PI-14 already enforces) | **guard does not apply** | existing accepted manual behaviour (rows are born `succeeded`, so no `T` occurs in practice) | any dispatch | unchanged WP-04B behaviour |
| **P2** | never dispatch (OD-C1B-05) | **guard does not apply** — compatibility exception | existing accepted terminal transitions continue | any dispatch | unchanged accepted behaviour; the renewal consequence is §R |
| **P3** | dispatch only via a confirmed-commit capability | permit only with the §H.1 evidence predicate | `pending → succeeded`; `pending → failed` for the decline class (OD-C1B-13) | every other `T`, including `failed → succeeded`, `succeeded → pending`, and re-entry | `check_violation`; a stale worker may still append observations |
| **P4** | never dispatch; **detected** as `missing_evidence` (see §Q.8) | **reject every `T`** | none | all | `check_violation`; cannot be settled locally; surfaced by the invariant detector; escalate |
| **P5** | never dispatch; raise alarm | **reject every `T`** | none | all | `23514`; scan emits `inconsistent_provenance`; escalate |

**Alarm and signal semantics — superseded by OD-C1B-29.** The Stage A.1 note said `P4` is "silent at the
alarm layer". That is **withdrawn**: `P4` **must be detected**. What changes is the *signal class*, not
the presence of detection:

| Class | Signal | Meaning |
| --- | --- | --- |
| `P4` | **`missing_evidence`** | required binding absent — **ambiguous**, could be writer omission or a non-participating writer |
| `P5` | **`inconsistent_provenance`** | binding present but contradictory — **positively established corruption** |
| `P0` | **`invalid_version`** | unrecognised writer version — **positively established corruption** |

The three classes are **never merged**, because conflating "uncertain" with "corrupt" is exactly the
defect that made the earlier `P4`-as-anomaly wording unusable. The rationale is preserved in spirit: a
`P4` condition is **not attributable** to a writer, so it must be reported as *uncertainty*, not as a
finding of corruption — but it is **no longer unreported**.


### Q.5 Application versus database responsibility, stated once

* **Application** decides *whether to ask the provider* (provenance class + capability) and *which
  transition to attempt* (class table §E.1). It is the only layer that can prevent an outbound call.
* **Database** decides *whether a local transition is recorded at all*. It cannot observe an outbound
  call.
* **Neither** establishes what the provider did. That is C3 territory and is never inferred locally.

### Q.6 Escalation outcomes

| Population | Escalation outcome | Closed by |
| --- | --- | --- |
| P0 | alarm + operator triage; no automatic resolution | C3 / operator (L-6) |
| P4 | **detected** as `missing_evidence` by the invariant detector (§Y); no automatic resolution; remains non-dispatchable **and non-settleable locally** | **O-2** (deployment-blocking) — the `P4` inventory is an O-2 item |
| P5 | alarm + operator triage | C3 / operator (L-6) |
| P2 adopted by an active renewal cycle | **blocker B-1** — see §R; interim condition **accepted for bounded local acceptance only** (owner ledger, Stage A.2 dispositions) | **L-11** (deployment-blocking) |

### Q.7 Cross-cutting inconsistencies and all-row immutability (OD-C1B-32)

| Case | Classification and guard | Required outcome |
| --- | --- | --- |
| 1. Manual, version 1, no B | P1, outside status guard | Accepted succeeded-at-creation path, no finding |
| 2. Manual, any version, any B | P1, outside status guard | `inconsistent_provenance` for unexpected binding, no dispatch |
| 3. Manual, NULL or another version, no B | P1, outside status guard | No provider evidence finding solely from the marker |
| 4. Historical non-manual, NULL, no B | P2, outside status guard | Historical compatibility, no dispatch |
| 5. Non-manual, NULL, any B | P2, outside status guard | `inconsistent_provenance` for unexpected binding, no dispatch |
| 6. Non-manual, version 1, exactly one consistent B | P3, guarded | §§H.1 and C.2 apply |
| 7. Non-manual, version 1, no B | P4, guarded | `missing_evidence`, no dispatch or status change |
| 8. Non-manual, version 1, inconsistent or duplicate B | P5, guarded | `inconsistent_provenance`, no dispatch or status change |
| 9. Non-manual, non-null version other than 1 | P0, guarded | `invalid_version`, no dispatch or status change |

On every payment row, including P1 and P2, a row-level `BEFORE UPDATE` check rejects an actual change
to `operation_kind`, `interaction_evidence_version`, `idempotency_key` or `organization_id` with
`23514`. Compare OLD and NEW with `IS DISTINCT FROM`. Apply this to status-neutral and combined
writes. Same-value assignments and authorized ordinary updates of other fields remain permitted
under the separate status and business rules. A writer cannot reclassify a guarded row or convert an
existing compatibility row. Static inspection found the payment creation paths set these fields at
insert. K-34 verifies persistence on rejection and on permitted updates for all classes.

### Q.8 Binding consistency and referential lifecycle (OD-C1B-33)

**One binding definition.** `binding_consistent(payment)` is true only when the payment has exactly
one candidate B in total and that B satisfies all requirements below. A null mandatory value or an
unknown SQL comparison makes the predicate false.

1. **Local identity.** B references the payment ID and its organization and its immutable provider
   key equals the payment's immutable idempotency key. Provider namespace uniqueness remains
   `(provider_account_id, provider_environment, provider_key)`.
2. **Frozen namespace.** Account has the approved `acct_` prefix with a nonempty suffix and environment
   is `test` or `live`. Each namespace value exactly equals its mandatory scalar counterpart in B's
   frozen request identity. The participating writer captures the bound pair from validated §I
   configuration in the payment transaction. The indexed values and bound copies are immutable.
   Enforce validity and equality at B insertion and recheck them when reading stored evidence.
   The copies carry only already-allowlisted fields. They require no new provider capability,
   credential, configuration path or table.
3. **Consumers.** §Q.1 uses this predicate for P3/P5, §H.1 uses it before checking operation state,
   generation and right-class D linked to the same operation's C, and §Y uses it for P5 detection.
   The current deploy configuration does not determine local evidence validity. The dispatcher
   separately checks actual canonical request equivalence and current validated account/environment
   against the frozen request identity before using the §C.2 protocol. Participating payment
   creation is the only ordinary application path for B creation. Retry, webhook and detection
   cannot backfill or regenerate B for P1, P2, P4 or P5.

Zero candidate rows at version 1 gives P4. A present but incomplete, mismatched or duplicate binding
gives P5. P0 is the separate invalid stored version condition. P4 reports absence, with no writer or
cause attribution. The bounded disposition in OD-C1B-29, REQ-2 and O-2 still governs.

**Existing constraints, directly inspected.** Payment references to organization, branch, member and
invoice have `ON DELETE NO ACTION`. `FK_finance_refunds_payment` has `ON DELETE NO ACTION ON UPDATE NO
ACTION` with no deferral declaration. Migration 66 leaves these unchanged. See the [payment DDL](../../../src/migrations/1788965263234-CreateFinanceSchema.ts)
and [refund DDL](../../../src/migrations/1788965263258-CreateRefundAndCreditNoteTables.ts).

**New renewal preparation (OD-C1B-39 through 41).** Apply §F.3 at the creation boundary.
Missing or invalid namespace, no eligible default method, and invalid provider amount or
currency defer the payment and all financial preparation before commit. The participating
writer creates no unbound P4 row. The independent K-28 non-participating P4 fixture retains
its scope. If all preparation inputs are valid, client unavailability follows §F.3.B.
The binding uses exactly the validated operands. An existing B cannot be repaired by
substituting a new method or changing immutable invoice facts.

**Proposed references.** Add composite B→payment, C→B, D→B and optional D→C foreign keys with
`ON DELETE NO ACTION DEFERRABLE INITIALLY IMMEDIATE` (written as separate SQL constraint clauses)
and `ON UPDATE NO ACTION`. B→payment uses `(organization_id, payment_id)`. C→B and D→B use
`(organization_id, provider_operation_id)`. D→C uses
`(organization_id, provider_operation_id, attempt_id)` against unique C
`(organization_id, provider_operation_id, id)`. The optional D→C edge uses MATCH SIMPLE so a null
attempt alone may skip that edge. Tenant and operation columns remain required and D→B always
applies. The same-tenant FK and unique B `(organization_id, payment_id)` enforce one B at most.
Use stable names for the four new foreign keys. No cascading actions are used.

**Lifecycle checks.** B's identity and frozen request/equivalence fields cannot change. Only approved
protocol fields may change. C and D reject UPDATE. For DELETE, check OLD immutable coordinates.
B checks for its payment. C/D first require the same-tenant B still to exist, then check its parent
payment. A live payment or an unresolved C/D→B link causes `23514`. These checks run before row
deletion even when an FK is deferred. No production deletion endpoint, override flag or retention
policy is introduced.

**Synthetic lifecycle for K-33.** Use a separately authorized, fully constrained isolated candidate
database. Seed a synthetic payment with B and C/D, including D with and without an attempt. This
payment must have no refunds or other blocking inbound references. Keep its invoice and all other
business parents. Use one READ COMMITTED transaction and one connection. Lock the scoped payment
against fixture writers. Defer **only** the four named C1B FKs, delete the payment first, then delete
its D, C and B in separate statements in that order. The child checks see the transaction's own
prior deletion, and C/D can still resolve B. Force the named FKs immediate before commit. Verify
exact absence of the payment and all its evidence and exact retention of unrelated rows from a
second connection. No cascade ordering or cross-transaction visibility is assumed.

Separately attempt independent deletion, even with the named FKs deferred, prohibited mutations,
parent-only deletion with remaining evidence, and deletion of another payment with a refund.
Parent-only deletion must fail on forced validation. The existing refund FK must fail at the parent
statement. After each rejection roll back and compare exact payment, evidence, refund and unrelated
rows. This ordering is statically reasoned. K-33 must verify trigger visibility, constraint checks,
rollback and orphan-free success on candidate PostgreSQL. L-4 remains open for retention, readers
and operational deletion obligations.

---

## R. Interrupted historical renewal — behaviour, consequences and escalation (OD-C1B-20)

### R.1 The behaviour, stated exactly as the source implements it

Read from `src/memberships/services/memberships.service.ts` **[DI]**:

1. The renewal key is deterministic and cycle-scoped:
   `` `membership-renewal:${membership.id}:${membership.renewal_date}` `` (`:510`).
2. **Adoption:** an existing payment is looked up by `(organization_id, idempotency_key)` (`:511-514`).
   If no renewal invoice for the current cycle is found and such a payment exists, the invoice is taken
   from that payment (`:528-531`).
3. A payment whose `operation_kind = 'manual'` is **refused** as a renewal collection (`:588-595`).
4. A payment classified **`unknown`** — every pre-C1A renewal payment — is **explicitly NOT refused**,
   with the in-code justification *"refusing would strand a legitimate interrupted historical cycle.
   `unknown` keeps the behaviour it always had."* (`:589-595`).
5. A genuinely new payment is created `status = PENDING`, `operation_kind = RENEWAL`,
   `next_retry_at = null` (`:599-632`).
6. **Dispatch** happens **outside** the transaction, whenever the payment is `pending` and
   `next_retry_at` is null or due (`:633-642`).
7. Membership extension runs **only** when the payment reads back `succeeded` (`:646` onward).

### R.2 What C1B does to step 4, and why this is a behaviour change

An adopted `unknown` row has `interaction_evidence_version IS NULL` and no `B` row, so under §Q it is
**`P2 historical_unverifiable`**. §C.4/OD-C1B-05 refuse dispatch for that class. Therefore:

> **The interrupted cycle stops collecting.** Step 6 becomes a refusal, not a dispatch.

This is the **correct** financial-safety outcome: the operation's external settlement is unknown, its
provider retention may have elapsed, and re-dispatching the same key would either replay a cached
outcome or duplicate a charge. What is **not** acceptable is that this reversal was **absent from the
12-row §F.2 inventory**, absent from every K case, and contradicted an explicit invariant in the code
it changes. A-3 is that omission; it is now recorded as **F.2 row 13** with acceptance case **K-26**.

### R.3 Consequences — the complete list, with no fabrication

| Consequence | Resulting state | Fabrication? |
| --- | --- | --- |
| Payment status | stays **`pending`** — never forced to `failed`, never `succeeded` | none |
| `retry_count` | **unchanged** — it counts real dispatches; a refusal is not a dispatch | none |
| `last_failure_reason` | unchanged | none |
| Attempt rows (`C`) | none created | none |
| Observations (`D`) | none created | none |
| `PaymentFailed.v1` | **not emitted** — the outcome is not a failure | none |
| Membership `end_date` / `renewal_date` | **not extended** | none — a false extension is a financial misstatement |
| `MembershipRenewed.v1` | not emitted | none |
| Invoice state | unchanged; remains `sent` / `partially_paid` and therefore **outstanding** | none |
| Dunning | **no escalation**: `DUNNING_ESCALATED` requires `payment.status = failed` **and** `retry_count >= PAYMENT_RETRY_DEFAULTS.MAX_ATTEMPTS (3)` — neither holds | none |
| Retry scheduler | **must not re-select** the row. `findDueRetries` selects `status = pending AND (next_retry_at IS NULL OR next_retry_at <= now)`, and a new renewal row is created with `next_retry_at = null`, so without the §F.2 row 1 change the row is re-selected on **every** scan, forever | none, but it is an unbounded work loop |
| Operational visibility | database only — **no operator surface exists** (L-6) | none |

### R.4 Why no automatic path is authorised

Automatic re-dispatch, a replacement key, a replacement payment, a synthesised failure and a
synthesised success are **all** excluded by OD-C1B-02/04/05/13 and are not re-opened here. The refusal
is final for the bounded local scope.

### R.5 **Blocker B-1** — no safe escalation path inside the authorized boundary

Three candidate escalation routes were examined. **None is available under current authority**, and
this is reported rather than worked around:

| Route | Why it cannot be used now |
| --- | --- |
| **Terminal failure** (`pending → failed` + `PaymentFailed.v1`) | would assert a financial outcome the evidence does not support — forbidden by OD-C1B-05/13, which state that non-definitive outcomes are not failures |
| **Operator surface** (queue, list, alert endpoint) | L-6 is open and **no allowlisted path exists** for a controller, DTO or query service; the §J allowlist contains no such row |
| **Escalation event** | the only existing candidates are false here: `PaymentFailed.v1` asserts failure, and `DunningEscalated.v1` is invoice-scoped and predicated on a `failed` payment with `retry_count >= 3`. A truthful new event needs a new versioned contract, and `packages/contracts/**` is **excluded** by §J |

**Disposition.** For the **bounded local** scope the outcome is the honest non-fabricating state in
§R.3, with the retry re-selection removed (§F.2 row 1). **O-2 remains OPEN and deployment-blocking**,
and **L-11** is recorded as a class **C** deployment gate: the interrupted-renewal population must be
inventoried and given a decided outcome before deployment, alongside the O-2 inventory. **This stage
does not invent a mechanism to make the gap disappear.**

### R.6 **Blocker B-2** — detective control: path authorized, still blocking until implemented

§H control 2 requires the full §Y.2 scan: guarded terminal state without definitive evidence,
broken required D-to-B linkage, and the separate P0/P4/P5 and cross-cutting binding findings. **History:** at Stage A.1 the §J allowlist
contained no detector file, so the control was *specified but unimplementable*. **Stage A.2 (OD-C1B-30)
authorizes the path** — allowlist **row 32**, `src/finance/services/provider-invariant-detector.service.ts`,
with registration reusing row 29 and **no other non-test path**.

**B-2 is not thereby closed.** The path exists on paper only; no code may be written under this
amendment. **B-2 remains *local-acceptance blocking* until the detector is implemented and K-8(c)/K-35
pass**, which corrects the Stage A.1 statement that B-2 "does not block bounded local acceptance" — that
statement was wrong, because K-8(c) is a frozen local acceptance case that cannot pass without the
component it asserts (AR2-04, OD-C1B-30). The corrected statement is the one that binds: **a frozen
acceptance case may not be satisfied by the absence of its subject.**

---

## S. Mixed-fleet deployment and writer exclusion (OD-C1B-24)

The guard from OD-C1B-18 is **fail-closed**. A payment created by a non-participating writer is `P4`,
which means its `pending → terminal` transition is **rejected**. That converts an unsolved security
question (L-5) into a hard **ordering** constraint, and this section states it rather than leaving it
to be discovered during a deployment.

| Sequence | Status | Reason |
| --- | --- | --- |
| **Single-binary, all-participating**: stop all writers → apply migration 66 → start only participating writers | ✅ **supported** | no `P4` producer exists after the stop, so the guard has nothing to reject |
| **Rolling, old and new binaries both serving** | ❌ **prohibited** | an old-binary renewal creates `P4`; its `succeeded` transition raises `check_violation`; membership renewal fails hard |
| **Migrate first, then replace binaries** | ❌ **prohibited** | identical failure, and the window is longer |
| **Guard disabled during the transition** (`DISABLE TRIGGER`) | ❌ **prohibited** | defeats control 3b and, with the default `DB_USERNAME=postgres` role, is trivially reachable — which is precisely why it must be forbidden rather than merely discouraged |
| **Old binary that never transitions a `P4` row** (e.g. dispatch-only path, or webhook-only) | ⚠️ **unresolved** | depends on per-deployment traffic and cannot be assumed; must be established per environment by the O-2 inventory |
| Production deployment at all | ❌ **blocked** | L-5, L-9, L-11 open; O-2 open; production is NO-GO regardless |

**Mandatory gate-4 obligations, recorded:**
1. **Production writer exclusion precedes enforcement activation.** Migration 66 is not deployable to
   any environment where a non-participating writer can create or settle payments.
2. **Deployment ordering is validated**, not assumed: the O-2 inventory must classify the existing
   payment population **before** the migration is applied, because after it is applied `P4` rows
   become locally unsettleable.
3. **Role separation precedes any claim that the guard is a control** (§H.3): production must not run
   as the table owner.
4. **No external-provider prevention is inferred** from any local guarantee. A database guard cannot
   stop an outbound call.

---

## U. Dual preservation controls (OD-C1B-26)

### U.1 Historical control — retained unchanged, not executed

| Item | Value |
| --- | --- |
| Recorder | `docs/evidence/wp04c2p1-baseline-20261207/raw/preservation-recorder.py.txt` |
| Recorder sha256 | `70cf9c3a803ca072bdc4b3af9b3905364e51142d30d281b879e077614162df60` **[DI]**, matching the accepted prefix `70cf9c3a…62df60` |
| Historical reference | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — **historical evidence, not re-verified here** |
| Protected scope (as the recorder defines it) | `Gym-Management-SaaS`, `gym-saas-campaign-frontend-cache`, `gym-saas-campaign-p006-20261201`, `gym-saas-def-26-implementation`, `gym-saas-def-26-organization-deactivation` |
| Status | **retained, unmodified, not executed in Stage A or A.1** |

**Two properties of that control must be stated, because relying on it silently would be wrong:**
1. **The campaign worktree is not in its scope.** `gym-saas-campaign-20261201` — the tree actually
   being modified — is **absent** from the five-root list, so the reference does not attest the
   cleanliness of the work under acceptance.
2. **It includes a worktree that other sessions actively modify.** `Gym-Management-SaaS` was observed
   dirty (12 modified, ~50 untracked paths). **The reference therefore cannot be assumed reproducible, and
   whether it currently reproduces is UNVERIFIED** — this checkpoint makes no reproducibility claim in
   either direction, because asserting that it would *not* reproduce is itself an unexecuted measurement
   claim (erratum W-14). The reference is a point-in-time snapshot, and it must be treated as such.

**Consequence:** the historical reference is evidence about the *environment as it was*. It is never
presented as a measurement of any stage. **No normalization of unrelated drift is permitted:** drift in
those worktrees is **reported**, and the campaign is judged on its own manifest below.

### U.2 Campaign integrity manifest (OD-C1B-26 and OD-C1B-35)

A subsequent owner-issued B0 authorization pins the exact independently accepted documentation
HEAD and tree, the campaign worktree and branch. This document supplies the unchanged source tree
`06071922f3acbb8566357b78ca82addba6221b66`. B0 verifies all values before execution. The manifest
captures the latched identities, migration inventory and hashes, `package.json`, `package-lock.json`
and every workspace manifest, tracked `packages/contracts/src` files, `src/finance/finance.constants.ts`
and `.env.example` at baseline. Record authorized tracked changes by exact path against the latched
base, plus Node/Jest version, `LOAD_BEFORE`, foreign-Jest count, resource owner/name/port and per-unit outcomes.
It reconciles transient R3-A presence and cleanup separately from the tracked diff. The campaign
manifest and the historical external control remain separate (§U.1). Any new authorized recorder
result is dated, and any unrelated drift is reported without normalization.

**Deterministic inventory.** CLI and runtime both use the non-recursive
`migrations/*{.ts,.js}` glob and `typeorm_migrations` ledger
([CLI](../../../src/data-source.ts), [runtime](../../../src/app.module.ts)).
Use the loader contract's declaration-file exclusion and filename form. Enumerate regular
top-level files in the accepted Git tree with non-recursive `git ls-tree -z HEAD:src/migrations`
and compare with the actual loader-visible checkout entries. Capture the C-locale sorted list of
the 65 uniquely named source files matching `^[0-9]{13}-[A-Za-z][A-Za-z0-9]*[.]ts$`, and SHA-256 for
both committed blobs and worktree bytes, joined by exact filename. Nested specs, the older manifest,
declaration files and unrelated non-loader files are excluded. An unexpected loader-visible file,
including stray top-level JavaScript in the source directory or a malformed migration filename, or
any missing, nonregular, extra or changed migration stops B0. The compiled check separately compares
the corresponding top-level JS name/class identities to the source list using the existing loader
contract. Preserve the already accepted duplicate **timestamp** group and all distinct filename/class
identities. Do not treat Git history length as loader count.

### U.3 Complete migration hash reconciliation (65 files)

The first **61** filename/hash pairs are in the unchanged
[published SHA-256 manifest](../../../src/migrations/__specs__/published-migrations.sha256). Stage A.3
matched every listed digest to the committed and checkout bytes. The four rows below are the full
set difference, with no repeated manifest filenames. The union is the 65-file expected inventory.
Stage A.3 freshly computed all four digests and compared exact bytes with the listed historical
implementation blobs as well as Stage A.2 HEAD and the checkout.

| Migration | Current SHA-256 | Historical basis and evidence class |
| --- | --- | --- |
| `1797000000000-AddFinanceInvoiceCurrency.ts` | `d6f58380614d060d2cf2043901b4dda39a2729301c674b1446690351458401f5` | Matches the recorded [P3-V2 hash inventory](../wp04c2p3v2-20261208/raw/migration-hashes-62.txt) and the [P2 implementation checkpoint](../wp04c2p2-20261207/README.md) blob at `7ce99d8d0dae806f385b619377e836a1bfe9bf94`. |
| `1798000000000-AddCurrencyDimensionToFinanceLedgerViews.ts` | `242ce93d2fe6566826c904a923f71786d1ef212ef934b1a96ff817f212000598` | Exact historical blob at the [P5 reporting checkpoint](../wp04c2p5b-20261208/README.md), `e13fd530572b9895b1c8f956fef617d3d248cfdd`. No separate contemporaneous per-file SHA-256 located. |
| `1798000000001-AddCurrencyIntegrityBackstops.ts` | `5b18a79c1a55350671ec638b58dd4aabb9927d593b999b09d310d2dd0928a65a` | Matches recorded [P5 C5/C6 restoration digests](../wp04c2p5b-20261208/raw/behavioral-controls.log.txt) and the P5 backstop checkpoint blob at `0f20fd09d2ca59980bdff72990667c8b3e1749ae`. |
| `1798000000002-AddPaymentOperationIdentity.ts` | `4bd585bd3d9c3396489d4ac87d59cbbb80a6882e861852ed06db6fdaf2295e3b` | Exact historical blob at [C1A's bounded local implementation checkpoint](../wp04c1a-20261209/README.md), `331a723cc983a30d2e76fcbb45fcffc72d73dd93`. No separate contemporaneous per-file SHA-256 located. |

For migrations 63 and 65 the available preservation evidence is byte equality with named historical
Git blobs, independently hashed during Stage A.3. The historical digest-artifact gaps remain
explicit. No missing historical bytes were identified across the 65 files. The old manifest remains
61 entries. B0 must repeat the complete reconciliation and retain the 65-line artifact separately.

---

## V. Stage B0 — baseline-only execution plan (**specification only; nothing here is executed**)

Derived from the accepted C1A evidence (`docs/evidence/wp04c1a-20261209/README.md` §O rows 1, 2, 4, 5,
10, 11, 12). **Preserve the accepted serial test invocations, corpus and outcome requirements.** Sharding, path exclusion and a
database-template strategy are **explicitly not adopted**: each would change either the corpus
(membership) or the execution mode, and any one of them requires a written equivalence argument and
**separate acceptance** before use (OD-C1B-27).

### V.1 Identity latch and hermetic baseline (items 1–2)

**Item 1 — identity latch, before execution.** Compare the B0 owner's exact, independently accepted
documentation HEAD and tree to `git rev-parse HEAD HEAD^{tree}`. Verify the specified branch and
worktree and `HEAD:src = 06071922f3acbb8566357b78ca82addba6221b66`. Reconcile the exact 65-file Git
and checkout inventories and digests under §§U.2–U.3. Record full porcelain status. At entry allow
only the two named untracked historical ledgers at their pinned hashes and, on resume, already
authorized B0 artifacts reconciled from the durable ledger. R3-A uses the separate temporary-path
procedure in §V.5. Stop before tests, builds, database setup or recorder execution on any mismatch,
missing authority or unresolved inventory difference.

**Item 2 — hermetic, accepted method, verbatim:**

```
env -u RUN_DB_INTEGRATION npx jest --runInBand
```

* Expected: **1,968 passed, 548 skipped, 0 failed, EXIT 0**.
* **Do not** substitute `--testPathIgnorePatterns 'integration\.spec\.ts$'`: that *removes* 33 files
  instead of *skipping* 548 tests, which changes the corpus and makes the run non-comparable to the
  accepted aggregate (this was IR-05).
* **Do not** shard or parallelise. `--runInBand` is the accepted mode; the C1A record shows serial mode
  was deliberate.
* `RUN_DB_INTEGRATION` **must be absent** (`env -u`), and its absence must be **recorded**, not assumed.
* Run with a **warmed** ts-jest transform cache (a cold first run is not a datum; record cold/warm
  explicitly).
* Reconcile **by file, not by total**: every one of the **155** hermetic spec files appears as
  passed-or-skipped with its own result; the 33 gated files must appear as skipped, not absent.
* Record `LOAD_BEFORE`, foreign-`jest` count, `--json --outputFile`, and the exit code.

**Item 3 — gated, 23 stages, one owned database per stage** (accepted C1A §O row 1): the same stage
names, order and per-stage counts as the accepted `stage-ledger.txt`; expected **548 passed, 0 failed,
0 skipped, EXIT 0**; per-stage counts diffed against the accepted ledger, not only the sum.

### V.2 P3 harness, HTTP gate and migrations (items 4–7)

**Item 4 — P3 34-case harness.** R3-A is selected. §V.5 specifies the unchanged archive, exact
gating, serial invocation and temporary cleanup. A B0 authorization must cover restoration,
owned resource setup, execution and cleanup explicitly. Without that authority record
**`HELD — REQ-3`**. Historical results do not satisfy either fresh 34-case obligation.

**Item 5 — 147 compiled HTTP definitions.** Two distinct obligations: `node scripts/api-gate.js
--list-checks` (**147 lines, 0 duplicates**, no database access per its own usage text) and the
executed `--built` gate (**147 passed, 0 failed, EXIT 0**). Definitions must be byte-identical to the
C1A captured inventory.

**Item 6 — 65 migrations.** Fresh replay on an empty owned database → **65 executed, EXIT 0**; **plus**
the `65 → 64 → 65` revert/run equivalence from C1A §O row 5 (22 columns / 8 constraints / 10 indexes
identical at both ends), and confirmation that all 65 hashes equal the campaign manifest.

**Item 7 — published hashes.** All 65 migration hashes are written into the campaign manifest (§U.2)
and the B0 ledger. The count 65 and the hash list must agree in both directions.

### V.3 Resources, isolation, contamination and cleanup (items 8–9)

| Obligation | Requirement |
| --- | --- |
| **Resource ownership** | Each gated-stage database and supporting PostgreSQL/Redis instance is owned by this run. Use unique isolation identities and non-default ports, and record ownership before use. The P3 database name is fixed by its harness inside the isolated PostgreSQL instance (§V.5). No shared or pre-existing instance is used. |
| **Isolation** | one database per gated stage (accepted structure). C1B tables may be created by migration 66 **only** in the post-implementation corpus, never in B0 |
| **Contamination detection** | before quoting any timing or count: re-read `LOAD_BEFORE`, count foreign `jest` processes, and confirm none is rooted in a foreign worktree. A run sharing the host with a foreign suite is reported as contended, never silently treated as clean |
| **Cold vs warm** | recorded explicitly. A first run after install is a cold transform and is not a stability datum |
| **Cleanup** | every container/database created is removed and its removal recorded; the worktree is returned to its pre-run `git status` **except** for B0 artifacts; a leftover resource is reported as an incomplete stage |
| **No normalization** | unrelated worktree drift observed during B0 is **reported**, never cleaned, pruned or reset |

### V.4 Durable execution record, interruption recovery and stop conditions (items 10–11)

**Ledger row schema — one row per executed unit, append-only.** `unit_id` (spec path or stage name) ·
`command` (exact) · `source_identity` / `tree` · `environment` (node, jest, cold/warm, `LOAD_BEFORE`,
foreign-`jest` count) · `resource` (database/container name, port, owner) · `started_at` / `ended_at` ·
`outcome` ∈ {passed, failed, skipped, not-run, held} · `exit_code` · `artifact_path` · `stop_condition`.

**Resumability.** The ledger is the resume key: a unit is complete only when it has a row with
`outcome = passed` **and** a retained artifact. A run interrupted mid-unit leaves **no** completed row
for that unit and it is re-executed. `--json --outputFile` is written per invocation so per-file results
survive a crash. **A partially completed ledger is reported as incomplete — never as acceptance.**

**Planning figure, not a measurement.** 155 hermetic files at an observed ≈2.71 min/file on this host
gives an arithmetic extrapolation of **≈7 hours** for the hermetic set alone (OD-C1B-27). This is a
planning estimate derived from **7** observed files under **unrecorded** host contention; it is not a
validated duration, and B0 must publish its own measured figures rather than this one.

**Stop conditions — any one halts the stage and is reported; none is worked around:**
1. Missing independent acceptance or B0 authority, or any mismatch against the branch, HEAD, tree, source, status or exact migration inventory in item 1.
2. Any unexpected worktree modification beyond the authorized evidence package.
3. A hermetic total that does not equal **1,968 passed / 548 skipped / 0 failed**.
4. Any gated stage whose count differs from the accepted `stage-ledger.txt`.
5. A skip that is not an accepted gated skip — a newly skipped or silently excluded test is a stop, not
   a number to explain away.
6. HTTP `--list-checks` ≠ 147, or any definition drift.
7. Migration replay ≠ 65, or any hash mismatch, or a failed `65 → 64 → 65` equivalence.
8. The P3 row unauthorised (`HELD — REQ-3`) — recorded, and B0 declared **incomplete**.
9. A foreign `jest` process rooted in another worktree overlapping the measured run.
10. Any resource left behind, or cleanup unproven.
11. Any temptation to relax a threshold, exclude a file, or re-run toward a green result. **No threshold
    in this checkpoint may be weakened to obtain a pass.**

### V.5 P3 acceptance harness — pre-change and post-change procedures (REQ-3, method **R3-A**)

Both executions are **required** (OD-C1B-22) and are **separately authorized steps**. Method selection
authorizes neither, and **neither runs during Stage A.2**. The harness must remain **unchanged**; no
permanent allowlist row is created.

**Common mechanics — identical in both phases, and the identity proof is what makes the result citable:**

| Step | Action |
| --- | --- |
| **T-1 Restore** | copy `docs/evidence/wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt` → `src/finance/services/p3v2-acceptance.integration.spec.ts` |
| **T-2 Verify identity before running** | `sha256sum src/finance/services/p3v2-acceptance.integration.spec.ts` **must equal** `4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070`. **A mismatch aborts the phase before any execution** — this is the step that makes "the harness was unchanged" provable rather than asserted |
| **T-3 Execute** | Owned isolated PostgreSQL on its recorded non-default port with `DB_HOST=127.0.0.1`, exact `DB_DATABASE=gym_test_p3v2_accept` and `RUN_DB_INTEGRATION=1`. Run the historical serial invocation `npx jest --runInBand --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts`. Record all 34 case names with executed outcomes, 34 passes, zero skips/failures and exit 0. |
| **T-4 Cleanup** | delete the restored file; `git status` must show **no** trace of it; the deletion and the clean status are recorded |
| **T-5 Identity reconciliation** | record source identity, tree, harness hash, command, environment fingerprint and per-case outcome in the B0/B-stage ledger (§V.4 row schema); state explicitly that `HEAD` was unchanged by T-1…T-4 |

The [archived source](../wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt) contains the
exact loopback/name/gating checks and 34 named cases. The historical [serial run record](../wp04c1a-20261209/raw/p3v2-acceptance.log.txt)
reports 34 passes. Both fresh phases still require the named outcomes under the same archive hash.

**Phase-specific obligations**

| Phase | When | Additional requirements |
| --- | --- | --- |
| **Pre-change (B0)** | at the unchanged source identity `06071922…`, **before** any C1B source change, alongside §V.1–V.3 | the 34 results are **baseline identity evidence** for K-21.A. Because the temporary file is **untracked**, it does not alter `HEAD` or the campaign manifest; the manifest must nonetheless record that the file was present during this phase, so the manifest's "authorized changes" line is not silently falsified |
| **Post-change** | at the separately authorized candidate identity, with migration 66 applied, alongside K-21.B | expected **34 passed** against the same hash. A **pass** is required; a **changed** case count is a stop condition unless the change is an explicitly approved, individually justified modification. Any modification of the harness itself is **forbidden** — if a case cannot pass, that is a finding about the implementation, not a licence to edit the harness |

**Separation from REQ-1.** This procedure does **not** establish which *integration* suites break under
migration 66; that requires candidate execution with migration 66 applied (§J.4 REQ-1). The two
evidences are distinct and neither substitutes for the other.


---

## W. Errata — original evidence preserved, inaccuracies recorded

The two untracked raw ledgers were **not modified**. Their sha256 values are unchanged
(`e752c819…f4110f`, `35188dac…a0e3243e`) and they remain untracked. Their defects are recorded here
instead of being edited in place, because rewriting evidence to make it look correct retrospectively
would destroy the very property the evidence exists to provide.

| # | Location | Erratum |
| --- | --- | --- |
| **W-1** | checkpoint §H row 1 (as committed) | `evidence_created_by_version` was named once as a dispatcher precondition and never defined. **Erased.** The single version identifier is `interaction_evidence_version`. |
| **W-2** | checkpoint §H.1 vs §H.2 (as committed) | "gateway-capable" and "`version = 1` **with** `B`" defined different populations with opposite consequences. Resolved by §Q; both phrasings withdrawn as population predicates. |
| **W-3** | checkpoint §J prose and `EXECUTION-PLAN.md` | "Thirty paths" vs a 31-row table vs "the 30-path allowlist (plus two rows)" = 32. **The table governs: 31 rows.** |
| **W-4** | `raw/stageB-baseline-hermetic.txt:38-41` and `raw/stageB-entry-reconciliation.md:64-68` | "~2.7 spec files per minute … ≈60 minutes" is a **unit inversion plus a 4-file denominator error**. Corrected: 7 files in ≈19 min = **0.368 files/min** = **2.71 min/file**; denominator **155**, not 159; extrapolation **≈7 h**, not ≈60 min. **Planning estimate only.** |
| **W-5** | checkpoint §F.2 row 5 (as committed) | reference `memberships.service.ts:646-472` is an inverted range; corrected to `646-672`. |
| **W-6** | checkpoint header (as committed) | declared the checkpoint as `6e619cea` / `493d3164`, which is the **pre-amendment** identity (verified: `6e619cea^{tree} = 493d3164…`). Corrected at the header. |
| **W-7** | checkpoint §L, L-10 row | "RESOLVED provisionally" is not a resolution; status now "PROVISIONAL". |
| **W-8** | §L closing narrative and `owner-decisions.md` | "four future work (D) … two deployment-only (C)" while seven items remained (five class D). Corrected to eight items / five D / three C after L-11. |
| **W-9** | `owner-decisions.md` | **OD-C1B-14 had no table row** (16 rows for 17 decisions) although four checkpoint sections and allowlist row 30 cite it. Row added by Stage A.1 as a **declared reconstruction**, labelled as such. |
| **W-10** | checkpoint §P (as committed) | described `interaction_evidence_version` as establishing "authoritative creation provenance". It is a **schema-era marker**; participation provenance is the `B` row (OD-C1B-23). |
| **W-11** | `raw/stageB-entry-reconciliation.md` §1 | asserts the worktree was "clean ✓" while the ledger itself makes `git status` non-empty (`?? …/raw/`). Should read "clean apart from this evidence directory". |
| **W-12** | `raw/stageB-entry-reconciliation.md` §6 | asserts "No design decision is open for any step", which was false at the time (the §H.1/§H.2 conflict and the unlisted renewal reversal were open). Withdrawn; see §Q and §R. |
| **W-13** | checkpoint §F.2 (as committed) | presented as a complete inventory of 12 changed contracts. Row 13 (interrupted-renewal adoption) was missing. Inventory is now 13 rows; the completeness claim is withdrawn pending independent re-derivation. |
| **W-14** | checkpoint §U.1 (Stage A.1 text) | asserted that "a re-run today would **not** reproduce `460725ca…`". That is a **reproducibility claim made without executed evidence** — the recorder was never run. Corrected to the only defensible statement: the reference **cannot be assumed reproducible**, and whether it currently reproduces is **UNVERIFIED**. No reproducibility claim is made in either direction, and the recorder remains unexecuted. |
| **W-15** | Stage A.2 report README starting line count | Git shows **1,450** lines at parent `7c549697` and **1,742** at Stage A.2 `0801c7dd` (+367/−75). The reported starting value **963** was incorrect. No amendment-path discrepancy followed from the reporting error. |
| **W-16** | Stage A.2 §§U.2/V.1 checkpoint and migration count | The Stage A identity was historical. The old Git path-history count returned **41 commits**, not the loader's **65 migration files**. The B0 owner pins the independently accepted documentation HEAD/tree, and B0 reconciles the exact file inventory and hashes under §§U.2–U.3. |
| **W-17** | Stage A.3 §§Q.1, H.1 and §AA A/E | The ordinary insert gate enforced version 1 and left initial payment status to the writer. A terminal INSERT skips the status UPDATE guard and existing paid totals count succeeded rows. OD-C1B-36 requires pending at both creation boundaries and K-20/K-28 cover rejected initial states, unchanged totals and subsequent valid settlement. |
| **W-18** | Stage A.4 §Q.1, K-28 and walkthroughs A/E | OD-C1B-37 scopes `23514` to initial-state guard violations and preserves native pre-guard errors. The overlength `varchar(50)` case expects `22001`. Both rejection paths retain exact persisted-state and invoice paid-total checks. Actual error ordering requires candidate verification. |
| **W-19** | K-12 at the Stage A.5 checkpoint | The zero total for the failed holder contradicted the post-response fixture. OD-C1B-38 restricts that zero total to the failed intent holder. The post-response fixture records one pre-fault HTTP invocation and zero further invocations. Independent committed reads verify pending payment and absent settlement effects under the existing ambiguity model. |
| **W-20** | New renewal creation and immutable provider binding at the Stage A.6 checkpoint | The prior renewal path could commit its invoice and pending payment before checking the gateway. Required namespace values could be absent, leaving no permitted binding or backfill. OD-C1B-39 authorizes deferral only for new renewals with a missing or invalid account or environment, including preservation of the due cycle. §§F.2–F.3, K-2 and §AA record the change, acceptance evidence and remaining findings. |
| **W-21** | Saved default method at the Stage A.7 renewal boundary | The earlier renewal could commit before method lookup, while adding a method later would change the frozen request. OD-C1B-40 defers new preparation until an eligible default exists and preserves an existing B and K-4. |
| **W-22** | Amount and currency at the Stage A.7 renewal boundary | The earlier renewal could commit before the provider validator refused the invoice inputs. OD-C1B-41 requires no-partial-write deferral using the existing validator. Zero-value commercial fulfilment remains open. |
| **W-23** | Stage A.8 recovery between bounded renewal and expiry passes | The previous deferral rule could lose a due cycle when prerequisites recovered before expiry but before ordinary renewal selected it. OD-C1B-42 derives expiry protection from the committed eligible, unconsumed cycle through rollback and restart, with the original access window and existing payment lifecycle preserved. |
| **W-24** | Renewed B1 HOLD, §G.2 and §J | The signed intake service could discard the second payload before the processor saw it. OD-C1B-43 appends only the intake service as row 33 for the existing conflict alarm. Existing row 25 verifies both receipt orderings under K-17. |

**Disclosure of a gap in the Stage A-R review itself.** That review verified that OD-C1B-01…11 were
unaltered but did **not** verify that all of OD-C1B-01…17 were *present*. W-9 was therefore missed by
the independent review and found only in Stage A.1. Stated here so that this amendment does not
overstate the review that produced it.

---

## X. Stage A.1 record — dispositions and verdict

### X.1 Independent finding closure — A-1…A-12

| # | Finding | Disposition | Where | Closed? |
| --- | --- | --- | --- | --- |
| **A-1** | §H.1 vs §H.2 trigger populations contradicted each other; K-20(c) not deterministically writable | exhaustive, mutually exclusive six-population matrix; population = `P3 ∪ P4 ∪ P5` **regardless of `B` presence**; "gateway-capable" withdrawn as a predicate | OD-C1B-18; **§Q**; §H.1–H.2; K-8/K-20 | ✅ **CLOSED** |
| **A-2** | `integrity_anomaly` test omitted the manual qualifier ⇒ every post-migration manual payment would alarm | `P1` removed first; "gateway-capable" **defined** as the existing `isChargeableOperationKind`; manual rows also never transition | OD-C1B-19; §Q.1–Q.2; K-25; K-15(v) | ✅ **CLOSED** |
| **A-3** | interrupted-renewal reversal unlisted, uncased, unowned | full behaviour specification, complete consequence list, **blocker B-1** reported rather than invented around; F.2 row 13; K-26; L-11 | OD-C1B-20; **§R** | ✅ **CLOSED as a specification; B-1 remains open as a deployment blocker** |
| **A-4** | K-21 demanded an unsatisfiable equality; the 34-case harness is absent from the tree and off-allowlist | K-21 split into **K-21.A** (B0 equality) and **K-21.B** (delta reconciliation); harness retained as a fresh requirement with hash-verified restoration options | OD-C1B-21, OD-C1B-22; §K; §J.4 **REQ-3**; §J.5; §V.2 | ✅ **CLOSED as a requirement; REQ-3 awaits owner choice** |
| **A-5** | allowlist cardinality disputed (30 / 31 / 32) | table governs at **31 rows** *at the time of A-5*; both prose statements withdrawn; extra paths moved to §J.4 and marked inert. **Stage A.2 raised the count to 32 under OD-C1B-30** | §J preamble, erratum W-3 | ✅ **CLOSED** |
| **A-6** | `evidence_created_by_version` named once, never defined | **erased**; single identifier named | §H row 1 erratum W-1; §Q.3 | ✅ **CLOSED** |
| **A-7** | third provenance population (`version = 1`, no `B`) conflated with a defect | named `P4 unevidenced_post_scaffold`; refuses dispatch **and** local settlement; **detected as `missing_evidence`** *(Stage A.2 — supersedes the earlier "no alarm" disposition)*; O-2 inventory item; **REQ-2 closed** as an attribution solution | OD-C1B-23, **OD-C1B-29**; §Q.1, §Q.4, §Q.6, §Q.8 | ✅ **CLOSED** |
| **A-8** | trust boundary overstated; old-binary bypass claim imprecise | five levels separated; GUC declared protocol conformance, **not** ownership; default `DB_USERNAME=postgres` disclosed; old binary **fails hard**, which is an availability event | OD-C1B-24, OD-C1B-25; **§H.3**; **§S** | ✅ **CLOSED** |
| **A-9** | L-10 "resolved provisionally"; no acceptance hook for 200 000 ms | status **PROVISIONAL**; K-7 asserts the value as an *observable* and must also pass with the lease shortened | §L; K-7; erratum W-7 | ✅ **CLOSED** |
| **A-10** | §F.2 row 5 line reference inverted (`646-472`) | corrected to `646-672` | §F.2 row 5; erratum W-5 | ✅ **CLOSED** |
| **A-11** | checkpoint header named the pre-amendment identity | header now names `da79de20`/`fa897cf8…` **and** the previous `6e619cea`/`493d3164…`, and states why a commit cannot contain its own hash | header; erratum W-6 | ✅ **CLOSED** |
| **A-12** | baseline rate inverted ~7×; denominator 159 vs 155 | corrected and normative: 0.368 files/min, 2.71 min/file, 155 files, ≈7 h, planning-only | OD-C1B-27; §K preamble; §V.4; erratum W-4 | ✅ **CLOSED** |

### X.2 Independent review findings — IR-01…IR-05, and reconciled F/C dispositions

| # | Finding | Disposition |
| --- | --- | --- |
| **IR-01** | provenance not authoritative; DEFAULT ≥ writer identity; anomaly class ambiguous | resolved by OD-C1B-23 (§Q.3): participation = `B` row; DEFAULT re-scoped to schema-era marker; `P4` separated and silenced; manual excluded |
| **IR-02** | enforcement overstated; population contradictory; trust model wrong | resolved by OD-C1B-18/24/25 (§Q, §H.3, §S). **Residual and permanent limitation retained**: a database guard cannot prevent an outbound call, and local protocol conformance is not ownership proof |
| **IR-03** | rate arithmetic wrong ~7×; measurement not self-contained | resolved by OD-C1B-27 (§K preamble, §V.4): corrected figures, planning-only framing, ledger schema, contention recording |
| **IR-04** | ledger identities consistent; preservation reference structurally unsound | resolved by OD-C1B-26 (§U): historical reference retained and labelled; campaign manifest specified; scope mismatch disclosed; errata W-11/W-12 recorded |
| **IR-05** | baseline procedure under-specified; C1B command diverged from the accepted one | resolved by §V: accepted serial method reproduced verbatim; path-exclusion, sharding and template strategies explicitly not adopted without an equivalence argument and separate acceptance |

| # | Prior status | Reconciled status |
| --- | --- | --- |
| F-1 | closed | **unchanged: CLOSED** (no new evidence invalidates it) |
| F-2 | closed | **unchanged: CLOSED** |
| F-3 | closed | **unchanged: CLOSED** |
| **F-4** | open (Stage A-R) | **CLOSED** by OD-C1B-19/20/23 — mechanism replaced, manual exclusion fixed, unlisted reversal recorded |
| F-5 | closed | **unchanged: CLOSED** |
| **F-6** | open (Stage A-R) | **CLOSED** by OD-C1B-18/24/25 — population matrix, ordering, trust boundary |
| C-1 | closed | **unchanged: CLOSED** |
| C-2 | closed | **unchanged: CLOSED** |
| C-3 | closed | **unchanged: CLOSED** |
| **C-4** | open (Stage A-R) | **CLOSED** — §Q + §H.1/H.2 + K-8/K-20 re-derived |
| **C-5** | open (Stage A-R) | **CLOSED** — §Q.3 + F.2 row 13 + §R + K-15/K-25/K-26/K-28 |
| C-6 | closed | **unchanged: CLOSED** |

### X.3 Historical Stage A.1 and A.2 amendment ledger

Each historical row states what changed and under whose authority. §AA records the Stage A.3 walkthrough, with the owner ledger governing precedence.

| # | Change | Authority | Changes an approved expectation? |
| --- | --- | --- | --- |
| 1 | Guard population is **`P0 ∪ P3 ∪ P4 ∪ P5`** = non-manual with a non-null evidence version, enforced for every one of those classes (Stage A.2 correction, OD-C1B-28) | OD-C1B-28 | **YES** — closes the escape hatch a literal `P3 ∪ P4 ∪ P5` reading left open for `P0`. Requires deployment ordering (§S) |
| 2 | `P4` is **detected** as `missing_evidence` — distinct from `inconsistent_provenance` (P5) and `invalid_version` (P0) | OD-C1B-29 | **YES** — supersedes the Stage A.1 "P4 does not alarm" and OD-17's anomaly-alarm wording for this case. Detection is now mandatory |
| 3 | Manual payments excluded from every provenance class by the existing `isChargeableOperationKind` predicate | OD-C1B-19 | **NO** — this preserves accepted WP-04B behaviour; it removes a false positive |
| 4 | Interrupted historical renewal is **refused** where C1A dispatched it | OD-C1B-20 | **YES** — a money-path behaviour reversal. Accepted because the alternative fabricates certainty; **blocker B-1** recorded; L-11 added |
| 5 | `findDueRetries` exclusion becomes **provenance-based** rather than state-based | OD-C1B-20 | **YES** — prevents an unbounded re-selection loop; no financial effect |
| 6 | K-7 additionally asserts the 200 000 ms default **as an observable** | OD-C1B-15/27 | **NO** — adds an assertion, never a correctness dependency |
| 7 | K-21 split into K-21.A (B0 equality) / K-21.B (delta reconciliation) | OD-C1B-21 | **NO** — replaces an unsatisfiable demand with a testable one |
| 8 | K-15 re-derived into five population sub-assertions *(extended to six by Stage A.2)* | OD-C1B-18/19/23, **OD-C1B-29** | **YES** — superseded by OD-C1B-29: `P4` is now **detected** as `missing_evidence`, not silent. The Stage A.1 "P4 expects no alarm" framing is withdrawn |
| 9 | `K-25…K-32` added (4 behavioural, 4 governance) | OD-C1B-18…27 | **NO** — additions only; K-1…K-24 identifiers all preserved |
| 10 | L-10 restated as PROVISIONAL; L-11 added as class C | OD-C1B-15/20 | **NO** — status accuracy; one new deployment gate |
| 11 | Allowlist is **32 rows**: the original 31 plus the invariant detector (row 32); REQ-1/REQ-3/REQ-4 recorded as inert | OD-C1B-18/22/23/**30** | **NO** in the sense that nothing is implemented; but row 32 **is** an authorized future path, and that is a scope change recorded here |
| 12 | `evidence_created_by_version` erased | OD-C1B-23 | **NO** — an undefined identifier removed |
| 13 | Trust boundary rewritten to five levels; default role disclosed | OD-C1B-25 | **NO** — claim correction only |
| 14 | `OD-C1B-14` row reconstructed in the ledger | Stage A.1 (declared) | **NO** — restores a missing authority; labelled a reconstruction |

**No pre-existing accepted expectation is changed without an owner decision recorded here.** Rows 1, 2,
4, 5 and 8 are the five that do change expectations, and each names the OD that authorised it.

### X.4 Verdict

**(Historical — superseded by §Z.)** The verdict below recorded the Stage A.1 completion state and is
retained for the audit trail. The current verdict is **§Z.4**.

**STAGE A.1 DOCUMENTATION AMENDMENT COMPLETE — NOT INDEPENDENTLY ACCEPTED.**

Delivered: OD-C1B-18…27 recorded; A-1…A-12 closed; F-4 and F-6 closed; C-4 and C-5 closed; a single
normative population/transition matrix (§Q); the interrupted-renewal specification and its consequences
(§R); the mixed-fleet ordering constraint (§S); dual preservation (§U); the full B0 procedure (§V);
thirteen recorded errata with the original evidence byte-preserved (§W).

**What this verdict is not:**
* It is **not** independent acceptance. The Stage A-R review returned HOLD; this amendment resolves its
  findings, and it cannot certify its own resolution. **A Stage A.1-R independent review is required.**
* It is **not** implementation authorization. **Stage B0, B1 and B2 are not authorized.**
* It is **not** readiness. Two blockers remained open at that time: **B-1** (no safe escalation for
  interrupted renewals) and **B-2** (at the time, the detector had no allowlisted path). *(B-2's path was
  authorized by §Y / OD-C1B-30 in Stage A.2; see §Z.3 for the current blocker set.)*

**Open owner decisions at Stage A.1 — historical; the current set is §Z.3.** Each was required before the
corresponding step *at that time*:

| ID | Decision needed | Blocks |
| --- | --- | --- |
| **REQ-3** (R3-A or R3-B) | authorize the P3-harness restoration method | **B0 completion** (K-21.A) |
| **REQ-1** | authorize the integration-suite expansion the fail-closed guard implies, after B0 measures it | Stage B1 acceptance (K-21.B) |
| **REQ-2** | decide whether `P4` must be *attributable* rather than merely refused | optional; diagnostic only |
| **B-1 / L-11** | decide the interrupted-renewal escalation route (operator surface, new contract, or accepted non-escalation) | **deployment** |
| **B-2** | authorize a path for the detective control | **deployment** |
| L-5 / L-9 / O-2 | unchanged, deployment-blocking | deployment |

**Unchanged standing positions.** WP-04C1B **OPEN**; WP-04 **OPEN**; WP-04C3 **NOT AUTHORIZED**;
R-1 open; O-2 OPEN and deployment-blocking; L-5 and L-9 deployment-blocking; PI-14 partial;
`C1B-RR-02` OPEN; F-11 PARTIAL; F-22 OPEN; gateway expansion **BLOCKED**; pilot **NO-GO**; production
**NO-GO**.

---

## Y. Invariant detector — specification (OD-C1B-30, allowlist row 32)

**Status: authorized path, no code.** This is the specification the implementation must satisfy.
**Nothing here is implemented, and no file may be created under this amendment.**

### Y.1 Execution entry point and read-only contract

A single service, `src/finance/services/provider-invariant-detector.service.ts`, registers through
`finance.module.ts` (row 29) and exposes one committed-state scan. Use row 18's existing scheduled
retry entry to invoke it independently of gateway configuration, including when the retry run has no
configured gateway. The authorized integration harness can invoke the detector directly. Scan findings
do not enter retry eligibility or alter payment or retry state. No new worker entry point is required.

**Hard prohibitions** — each is a K-35 assertion, not a stylistic preference:
1. **No dispatch.** Never calls the gateway port, the adapter, or any HTTP client. Zero dispatch
   invocations, zero HTTP-client invocations.
2. **No financial fabrication.** Never writes `status`, `last_failure_reason`, `retry_count`,
   `next_retry_at`; never emits an outbox event; never creates a payment, attempt or observation row.
3. **No sensitive exposure.** Never reads or emits PAN, CVC, tokens, secrets or raw provider payloads.
   Finding records carry **identifiers and classification only**.
4. **No state alteration.** A pure reader; the only permitted side effect is a non-financial finding
   record or log line carrying no sensitive content.

### Y.2 Input population and findings (OD-C1B-34)

The scan uses one committed-state snapshot of the authorized tenant, or an explicitly authorized
fleet-maintenance scope. It reads guarded payments plus both cross-cutting cases in §Q.7, and all
materialized C1B D rows in scope. Use §Q.1 and §Q.8 for classification. For each D, resolve the required
B by both operation ID and organization. A matching ID in a different tenant is indistinguishable in
the finding from a missing same-tenant record.

| Finding | Exact condition | Meaning |
| --- | --- | --- |
| `invalid_version` | P0 under §Q.1 | Invalid stored evidence version |
| `missing_evidence` | P4 under §Q.1 | Required binding absent. Cause and writer unknown |
| `inconsistent_provenance` | P5 under §Q.8, or unexpected B on §Q.7 case 2 or 5 | Stored binding contradicts the expected relationship |
| `terminal_without_definitive_observation` | A guarded payment is succeeded or failed and lacks the same-operation, same-tenant, right-class D linked to C required by §H.1 | Required evidence for the recorded terminal state is absent |
| `missing_operation_link` | A materialized D has no non-null operation ID resolving to B in the same organization | Required operation link is broken. No writer, foreign tenant or provider outcome is inferred |

The D finding concerns the required operation reference itself. A present same-tenant B with an
inconsistent payment binding is handled by the payment classifier, without labeling that D link
missing merely for the P5 condition. An intentionally unmatched or ambiguous webhook remains in
the existing webhook record (§G.3). It creates no D and does not enter the D scan. A valid D with a null optional attempt is linked to
B and emits no `missing_operation_link`. A corrupt D for which the mandatory operation link
cannot be resolved can yield a D finding without an accompanying payment finding. Distinct
findings may coexist and must never be collapsed into an undifferentiated anomaly. The
terminal finding does not apply to manual or historical compatibility rows.

For ordinary writers, required D tenant/operation identifiers are NOT NULL and the composite
D→B FK prevents this broken link from committing. K-18 proves ordinary rejection of NULL, absent
and cross-tenant parents. K-35 also reads committed damaged rows from the separate defensive
lane (§K), proves the exact finding, and exercises unmatched webhooks and valid D as negative
controls. A rolled-back error record cannot substitute for either lane.

### Y.3 Why a committed-state scan, and not an error record

**A rejected transition leaves no durable trace.** When the §H.1 trigger raises `check_violation` the
transaction rolls back; anything logged *inside* that transaction is gone with it, and a log line written
after rollback proves only that something failed — not what state exists. Detection therefore **cannot**
be derived from error or audit records produced by rejected writes. It must reconstruct the condition
from **committed rows**. That is the specific AR2-04 defect, and it is why the control is a scan rather
than a hook.

### Y.4 Tenant boundary and output

An organization-scoped call takes one previously authorized organization ID and returns only
findings owned by that organization. For a D finding the owner is D's required organization, never one taken from a mismatched B.
An organization-scoped query cannot claim an owner for a defensive row with no tenant coordinate.
The explicitly authorized fleet scope retains the owning organization on every emitted finding. Expose only `finding_code`,
`organization_id`, and `payment_id` for a payment finding or `observation_id` for a D finding.
Expose neither the unresolved operation ID nor an identifier from another tenant. A finding gives
the observed class and carries no writer, cause, provider outcome or financial conclusion.
The scan reads only fields needed for its predicates, never raw provider payloads or credentials.
Findings do not feed `applyGatewayOutcome`, authorize dispatch or change financial state.

### Y.5 Verification requirements and the K-8(c) test location

| Requirement | Where verified |
| --- | --- |
| **K-8(c)** — detector reports each required finding from committed state under §Y.2 | **allowlisted row 10** (`provider-dispatch.integration.spec.ts`, real PostgreSQL) — a **feasible authorized location**, so K-8(c) needs **no** additional path |
| **K-35** — full conformance: all §Y.2 findings, ordinary constraint and committed defensive lanes, no false positives on unmatched webhook or clean rows, read-only, no sensitive data, tenant scope | same location, or **REQ-4** (`provider-invariant-detector.service.spec.ts`) if a dedicated unit spec is preferred |
| Read-only / no-dispatch assertions | unchanged row snapshots plus zero dispatch and zero HTTP-client invocations |

**No further test path is *required*.** REQ-4 is recommended for clarity and **not activated**. **B-2
stays local-acceptance blocking until the detector exists and these cases pass** — an authorized path is
not an implemented control.

---

## Z. Historical Stage A.2 record — superseded by Stage A.3 (§AA)

### Z.1 What Stage A.2 changed, and why

| Blocker | Correction | Effect |
| --- | --- | --- |
| **H1** population contradiction | §H.1 population replaced with **`P0 ∪ P3 ∪ P4 ∪ P5`** = non-manual with non-null version; §Q.7 and §X.3 reconciled; K-8, K-15, K-20, K-27, K-28 updated | `P0` can no longer escape enforcement through a literal reading; the classifier is stated once and referenced everywhere |
| **H2** missing-evidence attribution | new **§Q.8**; `P4` **must** be detected with a `missing_evidence` signal distinct from corruption; evidence-lifecycle protection required and reconciled with **L-4**; the non-attribution limitation stated explicitly; **REQ-2 closed** as an attribution solution; **OD-C1B-29 supersedes the OD-17/OD-23 alarm wording** with precedence recorded in the ledger | the missing-evidence condition is now visible and durable **without** any claim of writer attribution; `P3 → P4` via deletion is no longer silently reachable |
| **H3** detector without a path | allowlist **row 32** authorized; **§Y** specifies the control; K-8(c) **retained** and given a feasible test location; **K-35** added; §R.6 and §H row 2 corrected | the mandatory control is implementable, and **B-2 is correctly restated as local-acceptance blocking until implemented** |

**Additional corrections:** K-27 no longer double-counts P0; REQ-1's evidence-source claim corrected
(B0 at migration 65 cannot enumerate migration-66 impact); **§V.5** adds the pre-change and post-change
P3 harness procedures; **W-14** corrects the unsupported reproducibility statement in §U.1; allowlist
references reconciled to **32 rows**; **§Q.7** adds classification-field immutability and nine
inconsistent-combination dispositions.

### Z.2 What Stage A.2 deliberately did **not** do

* **Nothing was implemented, restored or executed** — no detector code, no harness, no test, no
  migration, no database, no container, no recorder.
* **No settled owner decision was reopened:** OD-C1B-01…27 rows are byte-identical, and the two
  supersessions (OD-18 population *wording*; OD-17/OD-23 alarm *semantics*) are narrow, explicit, and
  recorded with a precedence table in the authoritative ledger rather than silently rewritten.
* **No closure was claimed where a limitation remains** — the residuals are in §Z.3, not absorbed.
* **No B0 requirement was weakened:** §V's eleven items, the accepted serial method, the 155-file
  identity reconciliation and the ≈7 h *planning* framing are untouched.

### Z.3 Remaining blockers — stated plainly, not closed

| ID | Status | Category |
| --- | --- | --- |
| **B-1 / L-11** | Interim condition **accepted for bounded local acceptance only**. **Operational recovery remains unresolved**; B-1, L-11 and O-2 stay **deployment-blocking** until a truthful, independently verified reconciliation or escalation route exists | Deployment-blocking only (for local acceptance) |
| **B-2** | Path authorized (row 32), **nothing implemented**. **Local-acceptance blocking** until the detector exists and K-8(c)/K-35 pass | **Local-acceptance blocking** |
| **P4 non-attribution** | **Accepted limitation.** A defective participating writer's omission is indistinguishable from a non-participating writer's insert. Detection makes it visible, not attributed. Carried into **O-2**; **not closed** | Deployment-blocking only (via O-2) |
| **REQ-3** | Method **R3-A** selected; **both** fresh 34-case executions still required and separately authorized | **Baseline-execution blocking** (B0 completion) |
| **REQ-1** | Definitive impact enumeration requires **candidate execution with migration 66 applied** | **Stage-B planning blocking** (post-implementation) |
| **REQ-4** | Recommended detector spec; not required, not activated | Non-blocking |
| **L-4, L-5, L-9, O-2, R-1** | Unchanged and open | Deployment-blocking / open |

### Z.4 Verdict

**STAGE A.2 TARGETED CORRECTIVE AMENDMENT COMPLETE — NOT INDEPENDENTLY ACCEPTED.**

The three confirmed blockers **H1, H2 and H3 have precise, traceable dispositions**, and no contradiction
identified by the Stage A.1-R review is left without a normative answer. **This document does not certify
its own acceptance:** the HOLD was issued by an independent review, and resolving its findings is not a
substitute for re-review. **A focused Stage A.2-R independent acceptance is required**, limited to
H1/H2/H3 and the requirements they directly touch — §H.1, §Q.4, §Q.7, §Q.8, §R.6, §Y, §V.5, §J, and
K-8 / K-15 / K-20 / K-27 / K-28 / K-33 / K-34 / K-35.

**Stage A.2 completion authorizes no execution.** B0, B1, B2 and WP-04C3 are **not** authorized. The
Stage A.2 commit identity is established **after the fact**: its parent is `7c549697…`, and its tree and
hash are recorded in the amendment report and re-derivable from the branch — a document cannot embed its
own commit hash.

**Standing obligations preserved unchanged:** R-1, O-2, L-4, L-5, L-9, L-11, PI-14, `C1B-RR-02`, F-11,
F-22 and P0-03B3. **WP-04C1B OPEN**; **WP-04 OPEN**; **WP-04C3 NOT AUTHORIZED**; gateway expansion
**BLOCKED**; pilot **NO-GO**; production **NO-GO**.

---

## AA. Stage A.3 semantic walkthrough and independent review gate

OD-C1B-32 through 35 record the Stage A.3 corrections for H1 through H4. Stage A.4 updates
creation and settlement rows A/E under OD-C1B-36 following the accepted self-review HOLD. Row
numbers refer to the unchanged §J allowlist. **DI** means directly inspected, **HR** means
historically reported, and **IF** means feasibility inferred from the design. Runtime outcomes
for these documentation stages remain unavailable.

| Walkthrough and authority | Normative definition and relevant population | Proposed invariant, permitted operation, prohibited operation | Error or detection semantics | Criterion and positive assertion | Negative assertion | Authorized path and evidence obligation |
| --- | --- | --- | --- | --- | --- | --- |
| **A. Creation and classification** · OD-32/33/36/37/39/40/41/42 | §§Q.1/Q.7/Q.8. P0…P5, omitted defaults versus explicit NULL, pending-only new non-manual creation | Application assigns pending and rejects invalid creation. Atomic DDL preserves historical NULL and enforces version 1 plus pending at INSERT regardless of B. Manual creation retains its existing path. OD-C1B-39 through 41 defer preparation under §F.3.A/E/F; OD-C1B-42 preserves the ordinary opportunity under §F.4. | `23514` for initial-state guard violations. An uncast overlength status is expected to fail native validation with `22001`. A defaulted pending row without B is P4. A separately seeded invalid marker remains P0. | K-2, K-15, K-25, K-27, K-28. Pre-66 P2 survives, manual succeeds as P1, and valid pending creation yields P4 or P3 according to binding. K-2 proves eligible renewal creation after prerequisite recovery. | Terminal, NULL and invalid initial states are refused with or without B. K-28 verifies guard and native-validation rejections separately, with exact persisted-state and paid-total preservation for both. Defensive fixtures remain separate. K-2 verifies exact deferral, recovery before selection, expiry/renewal locking, rollback, restart and existing access checks. | Rows 1–2, 6–7, 10, 15, 20, 26–28. DI status constants, writers, DDL and accounting. IF proposed enforcement, pending candidate verification. |
| **B. Classification changes** · OD-32 | §Q.7, all P0…P5, including source and destination classes | Independent, null-safe OLD/NEW comparison of kind, marker, key and organization on every update. Same-value and authorized ordinary writes remain allowed. No actual mutation, including with a status change | `23514` and atomic rollback | K-34 ordinary authorized update persists in each tested class and leaves class unchanged | Reject every field change, NULL transitions, key/tenant changes and combined reclassification/status attempts. Exact rows preserved | Rows 1–2, 10. DI creation assignments; IF check placement. Execute per-class before/after assertions |
| **C. Binding creation and validation** · OD-33/39/40/41 | §§C.1, G.4, Q.1, Q.8. B candidates for P3/P4/P5, plus unexpected B on P1/P2 | One atomic consistent B. Required payment, tenant, key, valid account/environment and equality to the frozen bound pair. Count candidates before filtering. Duplicate, incomplete and mismatched bindings cannot qualify. Freeze the validated namespace, saved method and provider amount/currency. Deferral creates no unbound payment. | Required constraints/alignment checks refuse invalid ordinary writes. Committed invalid B yields P5; P1/P2 preserve class with a binding finding | K-2, K-4, K-5, K-15, K-18, K-27. Valid B with the original namespace classifies P3; current configuration change does not invalidate stored evidence. K-2 separates namespace validity from pre-dispatch availability | Vary cardinality, every reference operand and each account/environment operand including NULL. One matching B among duplicates remains P5 | Rows 1–10, 15, 20, 26, 29. DI approved provider fields and actual parent schema; IF shared predicate parity and new constraints. Execute ordinary and defensive lanes |
| **D. Dispatch eligibility** · OD-32/33/38/39/40/41, retaining OD-12/23 | §§C.1–C.2, I, Q.3/Q.4. P3 only | Consistent binding plus request equivalence, matching current provider identity, committed CAS and single-use capability. Refuse every other class and any missing authority. Neither counts nor detection grant eligibility | Zero dispatch/HTTP invocations on refusal, no reconstructed capability. K-2 records zero invocations on creation deferral or a known pre-dispatch outage. | K-3/K-4/K-24 retained, with the failed intent holder assertions traced through K-12.A; K-15/K-27/K-28 amended. Valid P3 and confirmed capability permit the authorized invocation. K-4 refuses substitution of a different default method | No dispatch for P0/P1/P2/P4/P5, wrong runtime identity, failed or unconfirmed intent commit, or reused latch | Rows 6–11, 13, 15, 17–20, 24, 26, 29. IF integration retains original protocol; execute recorded doubles and mandatory capability cases |
| **E. Terminal settlement** · OD-32/33/36/37/38, retaining OD-13/16 | §§E.1/E.2/H.1/H.2/Q.4. Initially pending new non-manual row, guarded P3, P0/P4/P5 refusal, P1/P2 compatibility | INSERT prevents a terminal starting state. UPDATE requires exact P3 binding, permitted direction and operation state, matching generation and same-tenant right-class D resolved to C. Manual and historical flows retain accepted behaviour. | `23514` for a violation rejected by the initial-state or settlement guard. Pre-guard validation retains its native SQLSTATE. No financial or outbox change after rejection. | K-8(a,b), K-15, K-20/K-28. Pending and decline contribute nothing to invoice paid totals. Valid P3 success contributes its amount there exactly once, and P1/P2 compatibility holds. | Reject terminal creation, wrong or missing binding/C/D, and stale or missing generation. Verify exact persisted state and unchanged paid totals for both K-28 rejection cases. K-12.B verifies pending payment, ambiguity, zero further invocations and unchanged settlement effects after the post-response fault. Detector coverage stays separate from prevention. | Rows 1–2, 8–10, 15, 18, 24, 26. DI ledger and writer behaviour. IF candidate transaction and committed-state assertions. |
| **F. Evidence lifecycle** · OD-33 | §Q.8. Payment and associated B/C/D with live or transaction-deleted parent | New NO ACTION FKs initially immediate, named deferral only in the synthetic parent-first transaction. Forbid deletion while payment exists, B frozen-field mutation and C/D updates. D then C then B after the parent in the same transaction. Refund FK unchanged | `23514` for evidence guard; `23503` for NO ACTION violation. Failed paths preserve exact rows | K-33. Synthetic no-refund parent deletion, ordered evidence cleanup, forced constraint check and commit leave no orphans | Independent child delete even with deferral, frozen mutation, incomplete parent-only cleanup and refund-blocked deletion fail at specified boundaries | Rows 1–5, 10. DI existing payment/refund DDL; IF same-transaction visibility and feasibility. Candidate PostgreSQL catalog, transaction and second-connection checks required |
| **G. Observation linkage and findings** · OD-34 | §§G.3, Q.8, R.6, Y. Materialized D, guarded payment anomalies and unexpected bindings. Unmatched webhooks outside D | Required same-tenant D→B FK, optional D→C scoped to same operation. Read-only committed snapshot, authorized tenant filter and minimal identifiers. No foreign IDs or state writes | Ordinary broken D linkage fails `23502`/`23503`. Defensive committed link emits `missing_operation_link`; all other codes stay distinct | K-8(c), K-18, K-35. Exact finding for absent/null/wrong-tenant required link, separate codes for other defects, correct tenant owner | Valid D and unmatched webhooks yield no broken-link finding. Clean rows and clean rollback yield no false signal. No dispatch, secret output or mutation | Rows 1–2, 5, 10, 18, 29, 32. DI current worker/module paths, IF fixtures and scan. Execute both lanes and assert exact outputs |
| **H. Baseline entry and inventory** · OD-35 retaining OD-21/22/26/27 | §§U.2–U.3, V.1–V.5. Accepted documentation tree, source, 65 files, two preservation controls, R3-A | Owner pins independently accepted HEAD/tree. Compare exact loader-visible source/compiled identities and reconciled hashes. Run serial baseline with owned, isolated resources under separate authority. No stale checkpoint, unapproved fixture or unexpected file | Stop before execution on identity/inventory mismatch or missing authority. R3-A stays held without authorization; durable ledger records any incomplete run | K-21.A/B, K-31/K-32. Match all 65 hashes, preserve original reference, obtain full accepted corpus and 34 named pre/post outcomes in their separate phases | Reject extra/missing/changed migrations and mismatched HEAD/tree/status/harness. Expected skips stay counted without sharding or exclusions. No contamination or unproven cleanup | No implementation path for B0. Row 31 evidence, existing loader/gate and original recorder, separately authorized temporary R3-A. DI hashes/loader/archive. Accepted B0 execution belongs to the original checkpoint below. Post-change execution remains pending |

**Static consistency result.** The pending-only non-manual INSERT and evidence-guarded
settlement UPDATE cover consecutive operations. A valid pending payment begins without changing
paid totals. Only the approved later success enters paid totals for a new non-manual payment.
Rejection rolls back creation and its related writes. The existing P1 manual path, P2 historical
compatibility, all-row immutability and separate P0 and damage fixtures retain their scope. P4
detection does not attribute authorship. All consumers use the same total binding predicate.
Lifecycle verification relies on named deferral plus separate statements and one transaction,
with candidate execution still required. Ordinary integrity failures and committed defensive
findings use separate fixture lanes. The B0 latch has no circular self-identity and measures file
identities instead of path history. No new implementation path is needed by this design. Migration
66, detector implementation, fixture feasibility and candidate outcomes remain unverified at runtime.

**Historical Stage A.6 baseline continuity and independent gate.** The owner accepts Stage A.5-R and B0-R.
The accepted B0 execution remains attached to HEAD `5696dcb162ba10948c2fde4e76389005163298a8`,
tree `5b58c60d455f106c93e6fabb5d015f69e125346f` and source
`06071922f3acbb8566357b78ca82addba6221b66`. Stage A.6 changes only the four authorized
documentation paths. No B0 execution is attributed to the new documentation commit.
[Accepted B0 evidence](raw/b0-5696dcb1/README.md) · [B1 hold evidence](raw/b1-5696dcb1/hold.txt)

An independent reviewer must confirm OD-C1B-38 and its narrow precedence, both K-12 fault
points, counters, persisted financial effects and recovery semantics, and the links to §§C.1/E.2,
K-3, K-24, W-19 and walkthroughs D/E. To assess applicability of the accepted baseline, verify
the amended commit, parent, tree and unchanged source, with an exact four-path diff against the
B0 checkpoint. Confirm byte identity of the executable inputs, test inventory, configuration,
dependencies, contracts and all 65 migration filenames and hashes. Reconcile all 206 B0 artifact
hashes, both untracked historical ledgers, the original recorder and archive, the exact untracked
inventory and the historical B1 hold evidence, including its campaign manifest
`b31d03414007f6a703dffc7135e9c58e46498ee25569ed970b51cad5a6719788`. Check that the prior
build provenance and per-case outcomes are attributed to the original B0 identity.
The owner subsequently accepted Stage A.6-R and ratified B0 applicability at Stage A.6.
Resumed B1 stopped before source changes. Runtime K-12 evidence and post-change R3-A remain
subject to their existing execution authority.

### AA.1 Stage A.7 bounded creation-path inspection and allowlist

**Direct inspection.** The application write inventory identifies
[renewOne](../../../src/memberships/services/memberships.service.ts#L472) as the ordinary
non-manual payment creation path. The manual recorder creates a P1 payment. Staff processing,
retry and webhook handling act on an existing payment. The renewal writer already sets
`pending`. Installing and enforcing the version-1 marker and creating a consistent B in the
same transaction where all valid inputs are available are ordinary implementation work.
The K-28 direct-insert P4 fixture represents a non-participating writer.

The current writer saves the payment before the
[gateway availability and saved-method checks](../../../src/finance/services/payments.service.ts#L508).
The current [Stripe adapter](../../../src/finance/services/stripe-payment-gateway.adapter.ts#L48)
derives availability from the secret key and does not validate separate account/environment
values. §I authorizes independent namespace validation via the existing configuration convention.
The [scheduled worker](../../../src/shared/workers/membership-expiry.worker.ts#L33) invokes
renewal then expiry. The [expiry method](../../../src/memberships/services/memberships.service.ts#L715)
uses an open invoice to protect an overdue renewal, so the no-invoice deferral must also preserve
eligibility at that service boundary. This is a direct consequence of OD-C1B-39 and fits row 26.
It introduces no paid extension. Exercise the end-of-term case in K-2.

**Historical Stage A.7 preparation findings outside OD-C1B-39.** The findings at discovery
are retained below. OD-C1B-40 and OD-C1B-41 now supply the dispositions in §F.3. Equivalence,
money, retry and settlement policies retain their scope.

| Case | Directly inspected conflict and required disposition |
| --- | --- |
| **No saved default method at creation** | The current writer can commit before lookup. The gateway path refuses locally when the method is absent, and the canonical request includes the selected customer and method references. Freezing absent references and later substituting a newly attached method changes the request and fails K-4. §E.3 recognizes the local refusal but supplies no new-renewal creation outcome compatible with mandatory atomic frozen preparation and a later eligible first attempt. Decide the creation outcome for this condition without loosening request equivalence or permitting a backfill. A method change after a valid binding already exists follows the approved request-conflict rule. |
| **Provider request cannot be constructed from the invoice amount or currency** | The renewal writer sets the payment amount from the invoice total before the adapter applies the P4 capability checks. For example, invoice discounting can reduce the total to zero, and a finance-valid USD total of 1,000,000.00 exceeds the current minor-unit bound. An unsupported or unknown invoice currency is also refused at request construction. The provider adapter cannot produce an approved canonical request for those inputs. OD-C1B-39 supplies no creation disposition for this separate refusal. Decide the invoice/payment result without changing provider monetary rules, inventing a settlement, or expanding renewal policy by inference. |

[Existing invoice discount computation](../../../src/finance/services/invoices.service.ts#L566) ·
[Provider money and currency checks](../../../src/finance/provider-money.ts#L150)

**Inferred feasibility for OD-C1B-39.** Rows 6, 8, 15, 20, 26 and 29 cover validation, dispatch
and the existing renewal/expiry boundary. The payment creation and binding can share the
existing renewal transaction. Classification and database fixture tests remain in rows 1–2, 7
and 10. Existing rows 9–11, 21 and 27–28 cover configuration, invocation, renewal and committed
effects without a new worker, endpoint, contract or implementation path. The direct renewal
service has no HTTP renewal route at this checkpoint. Row 26 can represent deferral internally
while retaining the batch response shape and successful renewal results. Candidate
checks must exercise ordinary retry after restoration and the same-cycle lock/idempotency path.
Existing legacy test impact remains a REQ-1 measurement, with separate authority for additional
test changes.

### AA.2 Historical Stage A.7 independent gate and B0 continuity

The Stage A.7 input was HEAD `0e56ee970054ce4c2561a2b3fb05119d56eba751`, tree
`1f57af8ca69d455752fa65d7205088db8a2997fe`. The amendment is limited to four documentation
paths. Unchanged executable inputs and preserved evidence support continued applicability of
B0, subject to independent confirmation at the amended checkpoint and owner ratification.
B0 ran at `5696dcb162ba10948c2fde4e76389005163298a8`, tree
`5b58c60d455f106c93e6fabb5d015f69e125346f`, with source
`06071922f3acbb8566357b78ca82addba6221b66`. Any future build carries its actual revision
under the existing provenance rules.

Independently confirm OD-C1B-39's narrow precedence, the four-condition matrix, K-2 cases and
their links to K-20/K-26/K-28, unchanged K-12.A/B and allowlist, and the §AA.1 findings. Verify
the exact amended identity and four-path diff, executable input identity, all 65 migrations,
the protected files and the entire historical evidence inventory. Reconcile the 206 B0 artifact
hashes, the 18 original B1 HOLD files and the complete resumed B1 HOLD package. Its campaign
manifest SHA-256 is `967195a180c338ef5b3d33afbb82f8f82e0d443182042d52b24336fbafab170b`.
Preserve B0's original attribution. The owner subsequently supplied the two preparation
dispositions through OD-C1B-40 and OD-C1B-41. §AA.4 gives the current combined gate.
[Resumed B1 HOLD](raw/b1-resumed-0e56ee97/HOLD.md)

### AA.3 Stage A.8 bounded implementation-readiness inspection

| Area | Observed path and feasibility |
| --- | --- |
| Eligibility, reuse and idempotency | [Renewal creation](../../../src/memberships/services/memberships.service.ts#L472) locks the organization and then the tenant's membership, rechecks active status and the due cycle, finds an existing cycle-key payment and selects or reuses the scoped invoice. Keep existing eligibility and currency compatibility. Apply the new prerequisites only if a new payment is needed. Retain the cycle key and unique payment identity. |
| Validated and frozen request | [Existing default selection](../../../src/finance/services/payment-methods.service.ts#L62) requires organization, member and default flag. Reuse that selection and freeze the same captured customer and method references. Obtain the declared namespace without relying on the client availability flag. Use the same validated currency and converted minor-unit amount for B and the equivalence check. If a later read would yield different inputs, apply K-4. |
| Amount, currency, and validation order | Check namespace and method before financial preparation. The [invoice helper](../../../src/finance/services/invoices.service.ts#L827) computes discount-adjusted and taxed totals and stores the authoritative currency. Its default projection omits currency. Read the scoped invoice's currency on the same transaction manager and validate that currency and final total with the [existing provider validator](../../../src/finance/provider-money.ts#L166) before preparation commits. Reuse a prior invoice's original amount and currency. This needs neither duplicate calculations nor changes to the invoice service. |
| Atomicity and observability | The caller's renewal transaction already owns invoice number allocation, invoice and related records, and the invoice-created outbox entry. For a newly calculated invoice, an invalid provider input must abort the caller's transaction and roll back any provisional writes, including numbering and outbox. Committing a pending version-1 payment requires the consistent immutable B in the same transaction. Application dispatch and HTTP counts are measured separately from committed state. Dispatch remains outside the transaction behind positively confirmed intent. |
| Gateway availability and existing operations | Prepare a valid new request despite pre-dispatch client unavailability. A historical, bound, spent or uncertain existing operation follows its approved path. The gateway availability flag alone cannot identify a missing provider namespace, and a response failure does not grant re-dispatch. |

**Historical Stage A.8 expiry recovery finding.** The [scheduled worker](../../../src/shared/workers/membership-expiry.worker.ts#L33)
runs a bounded renewal batch ordered by renewal date and then a separately bounded expiry batch
ordered by end date. [Expiry](../../../src/memberships/services/memberships.service.ts#L715)
can move an overdue member to expired when no open renewal invoice exists. Expiry removes the
membership from the ordinary renewal scan, which requires active status. The approved guard
protects the cycle while a prerequisite is unavailable. The following recovery case was open at Stage A.8.

A default method can become available between the two passes. Configuration can also recover
before a restart, with the now-valid cycle outside the next renewal batch but inside the expiry
batch. Expiry can then see a valid prerequisite, an active past-end membership and no renewal
invoice or payment. That committed state cannot distinguish a previously deferred cycle from
an identical due cycle that has not yet been considered. A guard that checks only whether the
prerequisite is currently invalid would allow expiry to consume the previously deferred cycle.

Stage A.8 asked whether an otherwise eligible, unconsumed due cycle without a cycle
payment must receive an ordinary renewal opportunity before automatic expiry, including when
the renewal batch omits it or a restart intervenes. This would extend the expiry rule to a
recovered cycle while preserving the existing schedule. No durable marker, new scheduling
behaviour or more general expiry exception was selected in Stage A.8. Candidate verification must exercise the
existing batch limits and order, including a recovered cycle behind deferred rows. The [check-in predicate](../../../src/memberships/services/memberships.service.ts#L137)
checks the end date independently of active status. Preserving the original end date does not
extend check-in eligibility. The existing active-slot rule retains its scope.

**Allowlist and classification of remaining work.** The approved preparation and deferral
checks fit the same 32 rows. Row 26 contains renewal and expiry. Rows 6/8/15/20/29 cover request
identity, dispatch and finance wiring, and rows 9–11/21/27–28 cover candidate tests. Reuse the
existing invoice and method selection helpers, provider validator and scheduler. Lookup
placement, rollback signalling and captured request inputs are ordinary engineering work.
Committed-state, concurrency, recovery and affected legacy-suite checks remain runtime
obligations under K-2, K-4, REQ-1 and the other retained criteria. The expiry recovery ordering was a Stage A.8 policy question. OD-C1B-42 now supplies
the disposition in §F.4 without a demonstrated need for a new implementation path. Zero-value fulfilment remains an explicit production business-policy
obligation. Other accepted deployment limits retain their scope. No further concrete
preparation-policy conflict was found in this bounded inspection.

### AA.4 Historical Stage A.8 combined independent review and B0 continuity

Stage A.8 starts at HEAD `793143c0991468b8e26f795d0769f275f732a8e9`, tree
`e542f074f3c9f3a1c7ee0f80ec1a3c49d0e2bdc3` and source
`06071922f3acbb8566357b78ca82addba6221b66`. Use one combined A.7/A.8 review to confirm
OD-C1B-39 through 41 and their precedence, the consolidated preparation cases, atomicity
and frozen request checks, the expiry recovery finding, and the zero-value residual. Confirm
K-2/K-4 with their existing controls, unchanged K-12.A/B and K-24 A–F, the 32-row allowlist,
and preservation at the exact amended checkpoint.

B0's execution stays at HEAD `5696dcb162ba10948c2fde4e76389005163298a8`, tree
`5b58c60d455f106c93e6fabb5d015f69e125346f`. The four-path documentation diff preserves
the executable inputs and the historical 421-input fingerprint
`6d1f866dc66d50f0edd366f5f7e1ea6ebc8dc9148a98aa0c4a2eb53ae1a93ecf`.
Confirm the 65 migration identities and hashes, the 206 B0 artifact hashes, all 18 original
B1 HOLD files and all 13 resumed HOLD files. Their B1 campaign manifest digests remain
`b31d03414007f6a703dffc7135e9c58e46498ee25569ed970b51cad5a6719788` and
`967195a180c338ef5b3d33afbb82f8f82e0d443182042d52b24336fbafab170b`, respectively.
Actual build attribution remains revision-specific. B0 applicability awaits combined
independent confirmation and owner ratification. The owner subsequently supplied the
expiry disposition in OD-C1B-42. B1 remains suspended. §AA.6 gives the current review gate.
[Accepted historical B0](raw/b0-5696dcb1/README.md)

### AA.5 Stage A.9 bounded renewal, expiry and access inspection

**Committed eligibility and locking.** The [renewal scan](../../../src/memberships/services/memberships.service.ts#L454)
selects active memberships with a non-null due renewal date. Preparation additionally
revalidates the scoped row, finite term, renewal snapshot and plan duration under the existing
locks, then resolves the cycle key and invoice/payment reuse. This checkout has no separate
automatic-renewal flag in the gym membership entity. An absent renewal date excludes the row.
Honor any established disablement and cancellation without adding a new setting. Provider
namespace, method and request amount/currency failures are preparation deferrals, not proof
that an otherwise eligible cycle is definitively ineligible.

The [expiry recheck](../../../src/memberships/services/memberships.service.ts#L715) locks
the scoped membership, checks status and end date, and presently preserves a membership that
has an open renewal invoice. Row 26 can apply the shared durable eligibility and same-cycle
check before automatic expiry. The check can distinguish a successful atomic preparation from
a protected due cycle by committed records. It cannot distinguish two identical unprepared
rows based on which was considered earlier. The OD-C1B-42 boundary protects both without a
marker. Retain the existing invoice guard and concurrent cancellation handling. Preparation
retains the organization-before-membership lock order and uses the same global payment-key
uniqueness constraint. Expiry must not take an organization lock after its membership lock.

**Bounded selection and starvation.** The [existing worker](../../../src/shared/workers/membership-expiry.worker.ts#L33)
calls renewal and expiry separately with finite limits. Renewal orders by renewal date and
expiry by end date. A retained oldest-first prefix of deferred rows can fill every renewal
batch. An analogous prefix of protected memberships can fill every expiry batch and delay
definitively ineligible candidates behind it. A tie-breaker alone provides stable ordering
but does not move either selection window. Use bounded progress within the existing service
passes, for example advancing a stable date-and-ID traversal across bounded batches. Do not
let an unchanged deferred or protected prefix monopolize all visits while passes continue.
Traversal mechanics are an engineering decision within row 26. Process-local traversal state
may aid progress but cannot decide protection or consumption. Test restart with no local
state and continued ordinary processing under the existing cadence and limits. This does not
guarantee progress across arbitrarily interrupted execution or permanent prerequisite failure.

**Access and status consumers.** [Attendance](../../../src/attendance/services/attendance.service.ts#L562)
authorizes check-in through the [membership predicate](../../../src/memberships/services/memberships.service.ts#L137),
which requires active status and an allowed date window. An active row retained after its
unchanged end date still fails check-in. [Member 360](../../../src/members/services/member-360.service.ts#L53)
can still display active status and suggest check-in from the status-only quick-action rule.
The [current quick-action button](../../../apps/web/src/components/members/Member360Header.tsx#L68)
has no handler. Attendance remains the authorization path for an actual check-in. The display and analytics status counts
are observable consequences of retaining status. The active-slot constraint still regards the
row as active, which can block creation of another active membership. Explicit staff lifecycle
actions continue to use their existing permissions and status rules. None of these inspected
consumers automatically extends dates or grants post-end access as a result of protection.
There is no authority to change status presentation, free the slot or widen staff operations.
The existing active slot and visible status can persist if a prerequisite remains unavailable.
Fully discounted renewal fulfilment remains a separate production policy obligation.

**Allowlist and remaining work.** Existing rows 26–28 cover the service, unit and real PostgreSQL
lifecycle cases. The lifecycle harness already uses independent writer and observer connections.
Use the existing row 10/11 provider integration paths for invocation fixtures when needed. There
is no new implementation path, scheduler, schema or durable marker. Lock revalidation and bounded
traversal are implementation decisions. Database rollback, concurrent ordering, restart,
fairness, access and old-suite effects require candidate verification. The bounded inspection
found no further owner-policy or scope blocker for OD-C1B-42. Zero-value fulfilment and accepted
deployment limitations remain open.

### AA.6 Stage A.9 combined independent review and B0 continuity

The amendment input was HEAD `389ded527801a6e636f0a48d599f8f4684b9d439`, parent
`793143c0991468b8e26f795d0769f275f732a8e9`, tree
`04df0dfc7d645a0475e476fa4c43b22882b9e6b5` and source
`06071922f3acbb8566357b78ca82addba6221b66`. Use one independent A.7/A.8/A.9 review
for OD-C1B-39 through 42 and explicit precedence. Verify the durable eligibility guard,
expiry after prerequisite recovery and rollback, bounded progress and restart, access and
status consumers, K-2/K-4 and K-26 controls, unchanged K-12.A/B and K-24 A–F, and
feasibility in the 32-row allowlist. Verify the exact four-path documentation diff.

B0 remains attributed to HEAD `5696dcb162ba10948c2fde4e76389005163298a8`, tree
`5b58c60d455f106c93e6fabb5d015f69e125346f`. Confirm unchanged executable inputs and
the 421-input fingerprint `6d1f866dc66d50f0edd366f5f7e1ea6ebc8dc9148a98aa0c4a2eb53ae1a93ecf`,
the 65 published migrations, the 206 B0 hashes, 18 original and 13 resumed B1 HOLD files,
both B1 campaign manifest pins and the original ledgers, recorder and archive. No B0 execution
is attributed to A.9. Baseline applicability awaits combined independent confirmation and
owner ratification. B1 requires separate renewed authority.
[Accepted historical B0](raw/b0-5696dcb1/README.md)

WP-04C1B and WP-04 remain open. B-1, B-2, REQ-1, REQ-3, R-1, O-2, L-4, L-5, L-9, L-11, PI-14,
`C1B-RR-02`, F-11, F-22, P0-03B3 and the other accepted deferred obligations retain their standing
dispositions. REQ-4 remains optional and unauthorized. B1 remains suspended. B2 and WP-04C3
remain unauthorized.
Gateway expansion remains blocked. Pilot and production remain NO-GO.

### AA.7 Webhook intake authorization and bounded source-ownership check

The amendment inputs are HEAD `c5ee40df6502109ed6e6e3e3085fb81c09c2bc4d`, tree
`2d4a9210af99b0fa082b0666a24a91d6d6a33435` and source
`06071922f3acbb8566357b78ca82addba6221b66`. The owner accepted the combined A.7–A.9 verdict,
ratified B0 continuity, and subsequently accepted the renewed B1 HOLD. This amendment provides
only the §J scope correction. The prior HOLD evidence is preserved.
[Renewed B1 HOLD](raw/b1-renewed-c5ee40df/HOLD.md)

| Mandatory control and acceptance criteria | Authorized ownership and verification |
| --- | --- |
| Atomic preparation, cycle reuse, deferral, expiry and historical renewal (K-2, K-26) | Rows 6, 8, 10–11, 15, 20 and 26–29 cover transaction, service and fixture wiring. Membership scans and rechecks already run through row 26. Reuse the existing scoped method lookup, invoice calculation, money validator, attendance checks and worker entry points. |
| Binding, ownership, request equivalence, transport, restart and commit phases (K-1, K-3–4, K-6–7, K-9–12, K-24) | Rows 3–15, 17–21, 26, 29 and 30 cover frozen facts, transaction and gateway seams and local fixtures. Reuse the locked SDK, current configuration convention and scope of K-12 and K-24. |
| Migration, provenance, tenant linkage, status guards and evidence lifecycle (K-5, K-15, K-18, K-20, K-25, K-27–28, K-33–34) | Rows 1–7, 10, 15, 24 and 26–29 cover additive DDL, classification, writers and ordinary and defensive fixture lanes. The migration can own the new marker and the authorized services can project it with committed evidence. This does not require changing the existing Payment entity. CLI and runtime already discover migrations, and row 29 can register new entities. Existing migration, refund, accounting and contract paths retain their roles. |
| Settlement, uncertain-payment exclusions, decline, replacement prevention and evidence minimization (K-13–14, K-16, K-19) | Rows 5–6, 8–11 and 15–28 cover observation, all affected outcome and retry writers, dunning and verification. Reuse the current outbox, invoice and membership lifecycle boundaries and event contracts. |
| Observation deduplication and the authenticated inbound conflict alarm (K-17) | Rows 1, 5, 8, 10, 24 and 25 cover direct observations and linked webhook processing. Row 33 owns the intake comparison on both branches. Row 25 covers K-17 intake verification. The public controller can retain its existing delegation to the intake service. |
| Stale-worker fence, database guard and committed-state detector (K-8, K-35) | Rows 1–2, 5–6, 8–10, 18, 24–25, 29 and 32 cover generation checks, tenant-scoped linkage, separate defensive evidence and read-only detection. Row 18 uses the existing scheduled retry entry. External writer exclusion remains a deployment obligation. |
| Baseline, regression, mutation, attribution and governance (K-21–23, K-29–32) | Row 31 carries candidate evidence and reconciliation. Existing checks may be run under applicable stage authority. The mutation targets reside in the allowlist. Actual REQ-1 impacts require candidate evidence and separate authorization for additional editing. Post-change R3-A and B2 remain separately gated. |

The review covers all 33 rows and K-1–35, including the existing mandatory sub-cases. No further
excluded source path was identified as necessary for the mandatory bounded-local controls in this
static check. Candidate outcomes and the exact REQ-1 impact set require runtime verification.
Open production and deployment obligations, including the ratified renewal limitations, retain
their standing dispositions.

The amendment preserves the 65 published migrations, all 206 B0 artifact digests, both previous
B1 HOLD packages, the renewed B1 HOLD package, both original raw ledgers, the recorder and the P3
archive. The renewed HOLD manifest SHA-256 is
`deb3426120d085ae5b575d885494cfb3b089632f8d1d32fdbcdb9259ef469ae4`.
The 421-input fingerprint remains
`6d1f866dc66d50f0edd366f5f7e1ea6ebc8dc9148a98aa0c4a2eb53ae1a93ecf`.
B0 remains applicable and attributed to its historical execution at
`5696dcb162ba10948c2fde4e76389005163298a8`.
[Accepted historical B0](raw/b0-5696dcb1/README.md)

Independent confirmation of this amendment is pending. B1 remains suspended until that confirmation
and separate renewed authority. WP-04C1B and WP-04 remain open. B2 and WP-04C3 remain unauthorized.
Gateway expansion remains blocked. Pilot and production remain NO-GO.
