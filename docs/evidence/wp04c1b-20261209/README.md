# WP-04C1B — frozen policy and design checkpoint

Status: **DESIGN AMENDED THREE TIMES — HOLD RESOLVED PENDING FOCUSED INDEPENDENT RE-ACCEPTANCE.** Not
implemented. Not implementation-authorized. Stage B0, B1 and B2 are **not** authorized.
Date: 10 December 2026 · Campaign `/home/cyberbeast/Projects/gym-saas-campaign-20261201` ·
branch `integration/continuation-20261201` · source
`06071922f3acbb8566357b78ca82addba6221b66` (unchanged across all three amendments).
Amendment chain: **Stage A** `da79de20ad48c497e520fb51b35143eb33729e29` (tree
`fa897cf80df0b9eaf4d3a67a246db27e5bc13a72`, parent `5aa4056d…`) → **Stage A.1**
`7c5496978456935f3fa55955ddf634fbed83e84e` (tree `618cc704ff7ca6b46abc53ad683bde0d52571b96`, parent
`da79de20…`) → **Stage A.2**, the commit that carries this revision, whose parent is `7c549697…`.
Previous reviewed checkpoint (pre-Stage-A): `6e619cea856c33df06fa073258b95119c6b3855e`, tree
`493d3164f552507707ab56b89d5650a8a21f73cf`. *(A document cannot embed the hash of the commit that
contains it; §Z states how the Stage A.2 identity is established after the fact — erratum W-6.)*

This checkpoint records **approved owner policy principles** (OD-C1B-01…11), the **resolved final review
corrections** (C1B-FR-01…08), the **Stage A amendment** (OD-C1B-12…17), the **Stage A.1 corrective
amendment** (OD-C1B-18…27) and the **Stage A.2 targeted final corrective amendment** (OD-C1B-28…31). It
authorizes nothing: no source, test, migration, dependency or configuration change, and no execution of
any kind. Owner decisions recorded here are policy *principles with stated limitations*, not
implementation approval.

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
   database transaction that creates the payment row** (OD-C1B-03). There is therefore no
   C1B-era state "payment exists, operation does not"; that combination is a *classification*
   (§C.4), never an ambiguity.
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

### C.2 Authorization matrix (the single table; replaces all earlier variants)

Dispatch requires **all** of: a **positively confirmed intent commit** (OD-C1B-12), the in-process
capability obtained from that commit, and durable `state='prepared'` at the moment of the CAS.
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

### C.4 Provenance classification — OD-C1B-17 as amended by OD-C1B-19 and OD-C1B-23 (corrects F-4; supersedes the earlier six-category table)

A missing `B` row is **never** sufficient proof that a payment is historical. Classification is by
**provenance class**, defined once in **§Q** (the normative population matrix). This section states
only what the categories mean; **§Q governs** where the two differ.

Two corrections to the previous text, both material:

1. **`interaction_evidence_version` is a schema-era marker, not writer provenance** (OD-C1B-23). The
   migration adds it nullable with no backfill and sets `DEFAULT 1`. A column default records only
   *"this INSERT omitted the column and happened after migration 66"*. It is applied equally to
   participating C1B writers, non-participating writers, seeds and ad-hoc SQL, so **`DEFAULT 1` is
   not evidence of C1B-aware writer identity** and must never be cited as such. The operative
   participation provenance is the **existence of the `B` row written in the same transaction as the
   payment row**.
2. **Every classification is qualified by `isChargeableOperationKind(payment.operation_kind)`**
   (OD-C1B-19), the existing predicate at `src/finance/payment-identity.ts:286–288`
   (`kind !== PAYMENT_OPERATION_KIND.MANUAL`). The previous text applied this qualifier to the
   historical row but omitted it from the anomaly row, which would have classified every
   post-migration **manual** payment as an integrity anomaly and contradicted §H.2.

| Class (§Q) | Population | Authoritative test | Dispatch |
| --- | --- | --- | --- |
| **P0** `invalid_evidence_version` | non-manual, version ∉ {NULL, 1} | explicit stored value | refused **+ alarm** |
| **P1** `manual` | `operation_kind='manual'` | `isChargeableOperationKind` = false | never dispatchable (PI-14); **outside** the guard |
| **P2** `historical_unverifiable` | non-manual, version IS NULL | no `B` row, pre-migration row | refused (OD-C1B-05); **outside** the guard, must not be locked out |
| **P3** `participating` | non-manual, version = 1, exactly one consistent `B` | `B.organization_id`/`provider_key` agree | allowed **once**, after a confirmed-commit CAS (§C.1(3)) |
| **P4** `unevidenced_post_scaffold` | non-manual, version = 1, **no** `B` row | post-scaffold insert without participation evidence | refused; guarded; **detected as `missing_evidence`** (OD-C1B-29 — mandatory, and distinct from corruption) |
| **P5** `integrity_anomaly` | non-manual, version = 1, `B` present but **inconsistent** | duplicate `B`, tenant mismatch, key mismatch | refused **+ alarm** |

**Every** non-`P3` class refuses dispatch. Classification never converts "unknown" into "safe", and a
zero transmission count never upgrades a class. The `restored_uncertain` condition (§G.3) remains a
**computed** condition layered on P2/P3, not a seventh row: a restore point that predates a `C`/`D`
row escalates whatever class it lands in.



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
payment method, no gateway configured, provider-request refusal before dispatch).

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

**Inventory status.** The table was previously stated as complete at 12 rows. It was **not** complete:
row 13 was missing, which is the substance of independent finding A-3. The inventory is now 13 rows and
that claim is withdrawn until an independent reviewer re-derives it from the source.


---


## G. Evidence model, deduplication and tenant consistency — OD-C1B-07, FR-07

### G.1 Three tables (no table for layer E)

| Table | Owner | Cardinality | Mutability |
| --- | --- | --- | --- |
| `FINANCE_PAYMENT_PROVIDER_OPERATIONS` (`B`) | C1B | exactly 1 per gateway-capable payment | controlled transitions on `state` only, guarded by the CAS (§C.1) |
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

### G.3 Unmatched and restored evidence

- `provider_operation_id` is **NOT NULL** on `D`; `attempt_id` is **nullable** with
  `attempt_resolved boolean`.
- An inbound observation that cannot be linked to an operation stays against the existing webhook
  event with `link_status ∈ {matched, unmatched, ambiguous}`. **No `B` row is ever fabricated from
  webhook evidence**, and an unmatched observation never authorises anything.
- `restored_uncertain` (§C.4) is a *provenance class*, not a row: computed from the restore point
  versus `C`/`D` timestamps.

### G.4 Tenant consistency, structurally

Composite foreign keys `(organization_id, payment_id)` and `(organization_id,
provider_operation_id)` referencing unique `(organization_id, id)` pairs make cross-tenant
parentage **impossible to insert**, not merely discouraged. This requires one additive unique index
on `FINANCE_PAYMENTS (organization_id, id)`, plus **one additive nullable column**
`FINANCE_PAYMENTS.interaction_evidence_version` (§C.4, OD-C1B-17) that supplies a **schema-era
marker** — *not* writer provenance, see §Q.3 and erratum W-10. Both `FINANCE_PAYMENTS` changes are
additive: no column is dropped, retyped or backfilled, and every pre-existing row keeps `NULL`.

### G.5 Evidence content and security (OD-C1B-07)

Stored, allowlisted by construction: provider account, environment, API version, operation type,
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
| 2 | Detection of incompatible writes | scheduled invariant: terminal payment with no definitive observation; observation with no operation; `P4`/`P5`/`P0` population surfacing | detective | **yes — path authorized by OD-C1B-30 (allowlist row 32).** At Stage A.1 this read "no allowlisted path exists"; that is superseded. **B-2 remains local-acceptance blocking until the detector is implemented and verified** (§R.6, §Y) |
| 3a | Prevention of unauthorized **local** financial transitions — **application** | dispatcher/`applyGatewayOutcome` re-checks ownership generation and performs conditional transitions (`UPDATE … WHERE status='pending' AND generation=:g`) | preventive, in-process | yes |
| 3b | Prevention of unauthorized **local** financial transitions — **database** | `BEFORE UPDATE` trigger on `FINANCE_PAYMENTS`, created in migration 66 | preventive, in-DB, **fail-closed**, protocol-conformance (not ownership-proof — §H.3) | yes |
| 4 | Prevention of incompatible **external dispatch** | **not database-enforceable**; requires effective exclusion of old binaries | unsolved | **NO — deployment blocker** |

*(Erratum W-1: the previous row 1 required a "known `evidence_created_by_version`". That identifier was
never defined anywhere in this checkpoint and is **erased**. The single version identifier is
`FINANCE_PAYMENTS.interaction_evidence_version`, and the operative participation signal is the `B`
row — see §Q and OD-C1B-23.)*

### H.1 Exact database guard preconditions (OD-C1B-16, reconciled by OD-C1B-18 and **OD-C1B-28**)

**Population — normative, stated once.** The trigger fires on `NEW.status <> OLD.status` **only for**:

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
| Operation relationship | **exactly one** `B` row with `B.payment_id = NEW.id` **and** `B.organization_id = NEW.organization_id` **and** `B.provider_key = OLD.idempotency_key` |
| Operation state | `succeeded` ⇒ `B.state='observed_terminal_success'`; `failed` ⇒ `B.state='observed_terminal_decline'` |
| Ownership | `B.ownership_generation` equals the generation the mutating transaction declares (§H.3 limits what this proves) |
| Evidence | at least one `D` row with `D.provider_operation_id = B.id`, `D.observation_kind` of the **right class** (§E.1), and `D.attempt_id` linked to a `C` row of the same operation |
| Attempt sufficiency | a bare `C` row **never** satisfies the guard |
| Direction | any other transition in the population (e.g. `failed → succeeded`, `succeeded → pending`, re-entry) is rejected |

For **`P4` and `P5`** the guard **rejects every status change**, because the operation-relationship
precondition cannot be satisfied. This is deliberate and is the direct consequence of OD-C1B-18's
"a participating payment must not escape enforcement because its binding is missing". It also means
such a row **cannot be settled locally by any writer**, and must be escalated (§Q.6).

The generation is passed through a transaction-scoped GUC (`set_config('c1b.ownership_generation', …, true)`);
the trigger is `SECURITY INVOKER` and raises `check_violation` with a stable SQLSTATE so the
application can distinguish a guard rejection from a transient failure.



### H.2 Guard scope — reconciled with §Q and explicitly bounded

| Population (§Q) | Guard applies? | Rationale |
| --- | --- | --- |
| `P3` participating (`version = 1`, exactly one consistent `B`) | **yes** | the fully-evidenced population |
| `P4` `unevidenced_post_scaffold` (`version = 1`, **no** `B`) | **yes — rejects every transition** | OD-C1B-18: missing evidence must not be an escape hatch. Previously this class was outside the guard by implication, which allowed a `P4` row to be settled locally |
| `P5` `integrity_anomaly` (`version = 1`, inconsistent `B`) | **yes — rejects every transition** | inconsistent evidence can never authorise a local transition |
| `P0` invalid evidence version | **yes — rejects every transition** | an unknown writer version is not a licence to settle |
| `P1` manual (`operation_kind='manual'`) | **no** | never gateway-dispatched, no `B` row, written `succeeded` at creation; unchanged accepted WP-04B behaviour (OD-C1B-19) |
| `P2` historical (`version IS NULL`) | **no** — must not be locked out | they predate the evidence model; they remain `historical_unverifiable` for dispatch purposes, and blocking their existing webhook-driven transitions would change accepted behaviour |
| Existing webhook processing | **yes**, same rules | the processor routes through the same conclusion path; no bypass |
| Refund-related operations | **no** | refunds are outside C1B scope (no refund redesign) |

**Compatibility exception, stated once and without ambiguity.** `P1` and `P2` are outside the guard
because they have no C1B evidence to reason about. That is the *only* exception, it is enumerated in
the population matrix rather than granted by prose, and it is what makes the §H.1 population
reconciliation non-circular. **No population is granted a broad bypass.**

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
* Provider identity is part of the equivalence/evidence identity (§G.5), so a configuration change
  that alters it cannot silently reuse an existing operation.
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

## J. Frozen implementation allowlist (activated for Stage B)

**Thirty-two rows**, frozen by owner authority: 15 new files, 16 modified files and 1 authorized
evidence package. No wildcards, no unnamed files, no "related paths". Every entry is a full path.
Adding a path requires an owner decision — not an amendment in flight.

*(Erratum W-3, corrected by Stage A.1: this paragraph previously read "Thirty paths" while the table
below contains 31 rows, and `docs/EXECUTION-PLAN.md` described it as "the 30-path allowlist (plus the
authorized `.env.example` row and the evidence-package row)", which arithmetically implies 32. **The
table is the authoritative instrument.** Both prose statements are withdrawn. **Stage A.2 (OD-C1B-30)
adds row 32, the invariant detector, on explicit owner authority**, so the instrument is now exactly
**32 rows**. Any additional path — including REQ-1, REQ-3 and REQ-4 in §J.4 — is **not** in the
allowlist and is not activated.)*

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

### J.5 REQ-3 options — mutually exclusive, owner choice required

| Option | Procedure | Advantage | Cost / risk |
| --- | --- | --- | --- |
| **R3-A — temporary restore, hash-verified, then removed** | copy `docs/evidence/wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt` to `src/finance/services/p3v2-acceptance.integration.spec.ts`; `sha256sum` must equal `4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070` **before** execution; run; then delete the file and prove `git status` is clean of it | exact identity, no permanent scope growth | creates a transient source file; must be provably removed; the deletion must be recorded |
| **R3-B — permanent allowlist row** | add the harness path to §J permanently | reproducible for every future gate | would widen the frozen scope permanently and add a **33rd** row to an instrument now fixed at 32 (§J row 32 is the detector) |
| **R3-C — approved equivalent isolated execution** | execute the archived harness from outside `src/` in an isolated verification environment | no source-tree write at all | not specified yet; would itself need an authorization and an equivalence argument |

**SELECTED: R3-A** (OD-C1B-29/REQ-3 disposition; owner ledger, Stage A.2). It preserves the 32-row
instrument, keeps identity provable by hash, and leaves no permanent scope growth. **R3-B is not
selected** and R3-C is not specified. R3-A still requires **explicit authorization** because it writes a
source path. **Nothing is restored during Stage A.2**, and **method selection does not authorize
restoration or execution** — both fresh 34-case executions (pre-change B0 and post-change acceptance)
remain separate, separately authorized steps with the procedure in **§V.5**.



---


## K. Frozen acceptance specification — 35 cases (frozen; **not executed during Stage A, A.1 or A.2**)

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
| K-2 | Atomic preparation | a `P3`-destined payment and its `B` row are created in **one** transaction; aborting it leaves neither; no payment with `interaction_evidence_version = 1` and `operation_kind <> 'manual'` exists without `B` |
| K-3 | Pre-dispatch intent and commit validity | dispatch occurs **only** after (i) `prepared → intent_recorded` and (ii) **confirmed commit** of the intent transaction; the capability used is the generation returned by that committed CAS; **zero** dispatch invocations and **zero** HTTP-client invocations occur when the commit is rolled back, fails, or is unconfirmed (extended by OD-C1B-12; see K-24) |
| K-4 | Request equivalence | each allowlisted field mutated ⇒ hash differs ⇒ **0** dispatch invocations; a field outside the closed allowlist set is **rejected**, not ignored (the mechanism must be named, mirroring `buildRequestBinding`) |
| K-5 | Provider namespace integrity | a duplicate `(account, environment, provider_key)` insert **fails**; the existing global `idempotency_key` uniqueness still fails on duplicate |
| K-6 | Concurrent ownership | two workers racing one operation ⇒ **exactly one** CAS succeeds ⇒ **exactly one** dispatch invocation |
| K-7 | Lease expiry during the external call | lease expires mid-call; the second worker's CAS fails; `dispatch_invocations(operation) = 1`; the stale worker performs **no** financial transition. **Also asserts** that the configured default lease equals **200 000 ms** (OD-C1B-15) — an *observable*, never a correctness dependency: the same case must pass with the lease shortened to the smallest value the harness can drive |
| K-8 | Stale-worker completion — **four layers distinguished, re-derived from §Q and OD-C1B-28/30** | (a) *application enforcement*: the stale worker's transition is rejected by the generation fence and it may only append an observation; (b) *database enforcement*: the trigger rejects the same transition independently of the application, for every population in the normative guard set **`P0 ∪ P3 ∪ P4 ∪ P5`**; (c) *local detection*: **the invariant detector (§Y, allowlist row 32) reports the condition from committed state**, with the correct signal class — `missing_evidence` for `P4`, `inconsistent_provenance` for `P5`, `invalid_version` for `P0`; a rejected transition leaves **no** in-transaction trace, so the assertion is on the detector's **scan output**, not on a log line from the rejected transaction; (d) *external dispatch prevention*: **not asserted** — unverifiable locally (§H.3, §L-5) |
| K-9 | SDK transport behaviour | `maxNetworkRetries=0`: HTTP 500 ⇒ **1** HTTP-client invocation; 409 ⇒ **1**; 503 ⇒ **1**; qualifying initial connection-closure ⇒ **≤2**; every invocation in a dispatch carries the **same** `Idempotency-Key` |
| K-10 | Corrected HTTP 500 assertion | the withdrawn "500 ⇒ 2 transmissions" expectation is **absent** from the corpus, and the record states it was withdrawn |
| K-11 | Process-crash recovery | real `SIGKILL` of a child process in each pre-dispatch and post-intent window; after restart exactly one provenance class per window; no window yields a second dispatch |

| K-12 | Database failure boundaries | connection killed before intent commit ⇒ operation still `prepared` **and zero dispatch invocations by the original holder**; killed after the response but before commit ⇒ `ambiguous`, not `failed`; in every injected case the HTTP-client invocation count of the failed holder is **0** (a bare "expected row state" observation is **not** accepted as proof of no external invocation) |
| K-13 | Ambiguity and non-terminal outcomes | 409 / 5xx / timeout / `processing` / `requires_action` / `requires_capture` each ⇒ payment stays `pending`, **0** further dispatches, **0** `PaymentFailed.v1`, **0** dunning eligibility |
| K-14 | Definitive decline — **frozen to Option B** (OD-C1B-13) | a definitive-decline observation ⇒ status `failed`, `last_failure_reason` set from the attributable evidence, **exactly one** `PaymentFailed.v1`, `retry_count` = 1 (real dispatches only), **0** additional dispatch invocations, **0** fabricated `C`/`D` rows, no new `B` row, no key rotation, and dunning eligibility follows the existing checks; the former "failure after three attempts" expectation is **absent** from the corpus |
| K-15 | Provenance classification — **re-derived from §Q by OD-C1B-18/19/23 and OD-C1B-28/29** | table-driven over every population: (i) `P2` non-manual `version IS NULL`, no `B` ⇒ `historical_unverifiable`, **0 dispatch invocations**, operator-visible; (ii) `P4` non-manual `version = 1`, **no** `B` ⇒ `unevidenced_post_scaffold`, **never `historical`**, **never dispatchable**, **detected as `missing_evidence`** (mandatory, OD-C1B-29) and **never reported as corruption**; (iii) `P5` `version = 1` with a `B` row that is duplicated, tenant-mismatched or key-mismatched ⇒ `integrity_anomaly`, **`inconsistent_provenance` alarm emitted**; (iv) `P0` `version ∉ {NULL, 1}` ⇒ `invalid_evidence_version`, refused, **`invalid_version` alarm emitted**; (v) a payment with `version = 1` and **no** `B` whose `operation_kind = 'manual'` is **`P1`, not any anomaly** — the negative control the previous wording would have failed; (vi) the inconsistent combinations of **§Q.7 rows 2 and 5** (`manual` with a `B`; `version IS NULL` with a `B`) each raise **`inconsistent_provenance`** while **retaining their class and their transition permissions**. No case fabricates a `B` row. **The three signal classes must remain distinguishable in the detector output** — a test that accepts one merged "anomaly" signal for all three **fails** |
| K-16 | Replacement collection prevention | after any non-success class, no new `B` row, no new key and no replacement payment is created by any path |
| K-17 | Observation dedup and conflicts | exact duplicates collapse; same provider id with different content ⇒ **both retained** and flagged; unmatched inbound evidence fabricates no `B` row |
| K-18 | Tenant-consistent relationships | a cross-tenant parent insert **fails** (composite FK); an observation for a foreign operation cannot be attached |
| K-19 | Sensitive-data exclusion | captured evidence, logs and event payloads contain no PAN/CVC/token/secret; only allowlisted fields exist; **no real provider data** is used locally |
| K-20 | Migration and writer compatibility — **four layers distinguished, re-derived from §Q** | (a) migration spec proves additive-only and the 65 accepted migrations byte-unchanged; (b) *application enforcement*: an unauthorized transition on a `P3` payment is refused before write; (c) *database enforcement*: the trigger rejects the same transition even when the application is bypassed (direct `UPDATE`, bare `C` row without a right-class `D` row, missing/incorrect generation), **and rejects every status change on `P0`/`P4`/`P5`**, **and permits the existing terminal transitions of `P1`/`P2`** (the compatibility control that the withdrawn population predicate would have violated); (d) *unverified external dispatch prevention*: **not asserted**, recorded as a deployment obligation; plus a writer that does not recognise the evidence version refuses to dispatch |
| K-21.A | Existing financial and event behaviour — **pre-change baseline (B0 only)** (OD-C1B-21) | at the **unchanged** source identity `06071922…`, establish **by identity and outcome**: 1,968 hermetic passed **and** 548 skipped, 548 gated passed across the 23 accepted stages, 34 P3 service-level passed, 147 compiled HTTP definitions passed, 65 migrations executed with all 65 hashes unchanged. **Aggregate equality is required here and only here**, because nothing has been added yet. Full procedure in §V |
| K-21.B | Existing financial and event behaviour — **post-implementation** (OD-C1B-21) | **no pre-existing test identity is lost, skipped or weakened** without explicit recorded owner approval, proven by a per-file/per-case reconciliation against the B0 baseline; **every** new or intentionally changed test is reconciled **by identity** with a stated reason in §X.3; unchanged C1A identity behaviour and unchanged manual payment semantics. **Aggregate totals are expected to change and are not compared for equality** |
| K-22 | Mutation controls | ≥3 mutants per guard (capability CAS bypass, equivalence disabled, class ⇒ failed, fence ignored); mutants **compiled**, assertion-killed, restoration proven by sha256; a compilation failure is **not** a kill |
| K-23 | Evidence attribution | every artifact records source identity, stripe version, API version, configuration identity, command, exit status and environment; provider-double results are labelled non-production |
| K-24 | **Commit boundary** (OD-C1B-12) | sub-cases A–F below; each asserts both **application dispatch invocations** and **HTTP-client invocations**, never merely the expected row state |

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
| **K-25** | Manual payment exclusion — **positive and negative** (OD-C1B-19) | *(positive)* a manual payment created through `POST /v1/invoices/{id}/payments`, **including one created after migration 66**, is classified **`P1`**, is never dispatchable, raises **no** anomaly or alarm, and its existing replay-refusal and key-ownership semantics are byte-unchanged; *(negative)* the same row's `interaction_evidence_version = 1` and its lack of a `B` row must **not** produce `integrity_anomaly` — the exact false positive the withdrawn K-15 would have produced |
| **K-26** | Interrupted historical renewal (OD-C1B-20, §R) | given a membership due for renewal whose `membership-renewal:<id>:<renewal_date>` payment already exists as a pre-C1B `unknown` **`pending`** row: the adoption path runs, provenance is `P2`, **0 dispatch invocations**, **0 HTTP-client invocations**, **0 fabricated `C`/`D`/attempt rows**, `retry_count` unchanged, status stays `pending`, no `PaymentFailed.v1`, **no** membership extension, invoice unchanged and still outstanding, and a **second** retry scan does **not** re-select the payment. Assertions are on invocation counts and row identity, not on log text |
| **K-27** | Population matrix exhaustiveness and mutual exclusivity (OD-C1B-18, **corrected by OD-C1B-28**) | a table-driven enumeration over **exactly the six populations `P0`…`P5`** — **P0 counted once**, not once as a class and again as an "invalid-version case": every fixture classifies into **exactly one** population; every non-`P3` population yields **0** dispatch invocations; the classifier is total (no unclassified row, no default-to-safe branch). The fixture set must include **every §Q.7 combination**, including the cross-cutting ones where two predicates could both appear to match (manual + `version = 1`; manual + `B`; historical + a stray `B`) |
| **K-28** | Participation provenance is not a column default (OD-C1B-23) | inserting a payment with the column **omitted** (default applies) and **no** `B` row yields **`P4`**, never `P3`; inserting with an explicit `B` row in the same transaction yields **`P3`**; setting the column to `2` yields **`P0`**. The case must **fail** if any implementation treats `interaction_evidence_version = 1` alone as participation evidence |
| **K-29** | Mixed-fleet deployment ordering — **governance** (OD-C1B-24) | the acceptance record states, in writing, that migration 66 is **not deployable** to any environment where a non-participating writer can still create or settle payments; that production writer exclusion is a **gate-4** precondition; and that no local test result is presented as evidence of external-dispatch prevention. **No runtime assertion is possible and none is claimed** |
| **K-30** | Trust-boundary documentation conformance — **governance** (OD-C1B-25) | the acceptance record contains **no** claim that the GUC authenticates ownership, and names all five levels (§H.3) separately; the reported default `DB_USERNAME=postgres` configuration and its implication are recorded; production role separation is listed as a deployment obligation. A record that describes the trigger as a security boundary **fails** this case |
| **K-31** | Dual preservation conformance — **governance** (OD-C1B-26) | the historical reference `460725ca…` is labelled historical and is **not** presented as a fresh measurement from any stage after Stage A; the campaign manifest (§U) exists, names its scope and lists the 65 migration hashes; any unrelated worktree drift is **reported** and neither normalized nor silently absorbed |
| **K-32** | Execution-ledger conformance — **governance** (OD-C1B-27) | every executed stage has a ledger row carrying: source identity, tree, command, environment fingerprint, resource ownership, exit status, per-file/per-stage outcome and stop condition; **no partial run is represented as complete**; any interrupted run is marked incomplete and is resumable from its own record |
| **K-33** | Evidence-lifecycle protection (OD-C1B-29, §Q.8) | **deleting a `B` row whose parent payment exists is rejected**; updating `B.provider_key` / `B.organization_id` / `B.payment_id` / `B.provider_account_id` / `B.provider_environment` is rejected; **updating or deleting a `C` or `D` row is rejected**. Then the reconciliation half, which is the part that matters: after a **permitted** deletion path (parent payment removed, i.e. outside the protected lifecycle) the invariant no longer applies and the case proves it does **not** silently retain sensitive content beyond L-4's own authority. A case that asserts only the rejection half **fails** — the L-4 boundary must be demonstrated too |
| **K-34** | Classification-field immutability (OD-C1B-28, §Q.7) | on a payment in the guard population, `UPDATE` of `operation_kind`, `interaction_evidence_version`, `idempotency_key` or `organization_id` is **rejected with a stable SQLSTATE**. Specifically: a `P3` row cannot be rewritten to `manual` to leave the guard; a `P4` row cannot have its version reset to `NULL` to reach the unlocked `P2` class; a `P3` row's `idempotency_key` cannot be changed to break the `B.provider_key` conjunction. The case must also show the **negative**: an ordinary non-classification `UPDATE` on the same row still succeeds, so the guard is not a blanket write lock |
| **K-35** | Invariant detector conformance (OD-C1B-30, §Y) | the detector, run against a fixture set containing one instance of each §Q.7 combination: emits **`missing_evidence`** for `P4`, **`inconsistent_provenance`** for `P5` and for §Q.7 rows 2/5, and **`invalid_version`** for `P0`; **never** emits a signal for a clean `P1`, `P2` or `P3` row; **performs no payment-state write and no dispatch** (asserted by unchanged row snapshots and zero dispatch/HTTP invocations); **emits no PAN/CVC/token/secret and no raw provider payload**; **respects the tenant boundary** — a scan scoped to one organization never reports another organization's rows. The assertion is on **committed-state scan output**, not on an error or audit record produced by a rejected transaction |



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

## N. Readiness verdict — superseded by the Stage A.1 review outcome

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
the `B` row. The paragraph is retained for history and is superseded by §Q.3.)*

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

## Q. Payment population and transition matrix — **normative** (OD-C1B-18, OD-C1B-19, OD-C1B-23, **OD-C1B-28**, **OD-C1B-29**)

This section is the single normative statement of which payments exist, how each is classified, and
which transitions are permitted. **Where any other section disagrees with §Q, §Q governs.** It exists
because §H.1 and §H.2 previously defined different populations with opposite consequences.

### Q.1 Evaluation order — exhaustive and mutually exclusive

Evaluated **in this order, first match wins**. The classifier is **total**: there is no unclassified
row and no default-to-safe branch.

| # | Population | Predicate | Why it is exhaustive |
| --- | --- | --- | --- |
| **P0** | `invalid_evidence_version` | `isChargeableOperationKind(kind)` **and** `interaction_evidence_version NOT IN (NULL, 1)` | catches any future or unknown writer version, mirroring the C1A `request_binding_version` precedent |
| **P1** | `manual` | `NOT isChargeableOperationKind(kind)` — i.e. `operation_kind = 'manual'` | removed first, so no manual row can ever reach P2…P5 regardless of version or `B` presence |
| **P2** | `historical_unverifiable` | non-manual **and** `interaction_evidence_version IS NULL` | a `NULL` marker cannot be produced after migration 66, so this class is exactly the pre-migration population |
| **P3** | `participating` | non-manual **and** `version = 1` **and** exactly one `B` with `B.payment_id = payment.id`, `B.organization_id = payment.organization_id`, `B.provider_key = payment.idempotency_key` | the positive case: participation evidence present and internally consistent |
| **P4** | `unevidenced_post_scaffold` | non-manual **and** `version = 1` **and** zero `B` rows | the remainder of the `version = 1` population when no operation row exists |
| **P5** | `integrity_anomaly` | non-manual **and** `version = 1` **and** ≥1 `B` row failing any P3 consistency conjunct (duplicate, tenant mismatch, key mismatch) | the only remaining case in the `version = 1` population |

**Mutual exclusivity** follows from ordered evaluation plus the `B`-cardinality partition inside the
`version = 1` population (zero / exactly-one-consistent / other). **Exhaustiveness** follows because
`isChargeableOperationKind` is a total boolean, `interaction_evidence_version` is `NULL`, `1` or other,
and `B` cardinality is `0`, `1` or `>1`.

### Q.2 Manual payments — the exclusion that was missing (OD-C1B-19)

"Gateway-capable" is **defined** as `isChargeableOperationKind(payment.operation_kind)`, the existing
predicate at `src/finance/payment-identity.ts:286–288`
(`kind !== PAYMENT_OPERATION_KIND.MANUAL`). `PAYMENT_OPERATION_KIND` has exactly three members —
`unknown`, `manual`, `renewal` — and **no** `gateway` member, which is why the term needed defining.

Manual payments are excluded **twice**, and both facts were verified in the source before this
decision:
1. they are removed at step **P1**, before any version-aware test runs; and
2. they are written `status = succeeded` at creation (`payments.service.ts:241`), so they never cross
   the guarded `pending → terminal` transition at all.

**Preserved unchanged:** WP-04B manual recording semantics — `POST /v1/invoices/{id}/payments`,
`operation_kind = 'manual'`, key-ownership refusal (a `membership-renewal:…` key owned by a manual row
is never adopted for a renewal), replay refusal, and the absence of any provider dispatch. K-25 is the
acceptance case.

### Q.3 Participation provenance (OD-C1B-23)

| Question | Answer |
| --- | --- |
| What proves a payment was created by a participating C1B writer? | **The `B` row written in the same transaction as the payment row.** Nothing else. |
| What does `interaction_evidence_version = 1` prove? | Only that the insert occurred after migration 66 and omitted the column. It is a **schema-era marker**. |
| What does `DEFAULT 1` prove? | Nothing about the writer. The default is applied to participating writers, non-participating writers, seeds and ad-hoc SQL alike. |
| Can `DEFAULT 1` be used as an authorization input? | **No.** It appears in no authorization predicate. |
| What is `evidence_created_by_version`? | **Erased.** It was never defined; the only version identifier is `interaction_evidence_version` (erratum W-1). |

**Explicitly not authorization inputs**, in any population: attempt counts, `C`/`D` row counts,
timestamps, lease expiry, worker generation, process restart, or the absence of an error. Authorization
derives only from the provenance class (§Q.1) plus a positively confirmed commit and the in-process
single-use capability (§C.1).

### Q.4 Transitions — permitted and prohibited per population

`T` below means a **status change** (`NEW.status <> OLD.status`) on a `FINANCE_PAYMENTS` row.

| Population | Application obligation | Database obligation (guard) | Permitted `T` | Prohibited `T` | Outcome on attempt |
| --- | --- | --- | --- | --- | --- |
| **P0** | never dispatch; raise alarm | **reject every `T`** | none | all | `check_violation` + alarm; escalate |
| **P1** | never dispatch (PI-14 already enforces) | **guard does not apply** | existing accepted manual behaviour (rows are born `succeeded`, so no `T` occurs in practice) | any dispatch | unchanged WP-04B behaviour |
| **P2** | never dispatch (OD-C1B-05) | **guard does not apply** — compatibility exception | existing accepted terminal transitions continue | any dispatch | unchanged accepted behaviour; the renewal consequence is §R |
| **P3** | dispatch only via a confirmed-commit capability | permit only with the §H.1 evidence predicate | `pending → succeeded`; `pending → failed` for the decline class (OD-C1B-13) | every other `T`, including `failed → succeeded`, `succeeded → pending`, and re-entry | `check_violation`; a stale worker may still append observations |
| **P4** | never dispatch; **detected** as `missing_evidence` (see §Q.8) | **reject every `T`** | none | all | `check_violation`; cannot be settled locally; surfaced by the invariant detector; escalate |
| **P5** | never dispatch; raise alarm | **reject every `T`** | none | all | `check_violation` + alarm; escalate |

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

### Q.7 Inconsistent combinations and classification immutability (OD-C1B-28)

**No combination below is asserted impossible.** Each is dispositioned by the ordered classifier, and
the only invariants the design relies on are the two it now *requires*: classification-field
immutability (this section) and evidence-lifecycle protection (§Q.8). Without those two, several
combinations are reachable, and the dispositions say what happens rather than pretending they cannot
occur.

| # | Combination | Classified | Guard | Disposition |
| --- | --- | --- | --- | --- |
| 1 | `manual` + `version = 1` + **no** `B` | **P1** (removed first) | not applied | correct and expected: manual recordings are written `succeeded` at creation. **No anomaly, no alarm.** The negative control the withdrawn K-15 wording would have failed (K-25) |
| 2 | `manual` + `version = 1` + **`B` present** | **P1** (removed first) | not applied | **inconsistent**: a manual recording should never own a provider operation. Detected as `inconsistent_provenance` by §Y. **Behaviour does not change** — a manual row is born `succeeded`, so no guarded transition is involved |
| 3 | `manual` + `version IS NULL` | **P1** | not applied | expected for pre-migration manual rows; no signal |
| 4 | non-manual + `version IS NULL` + **`B` absent** | **P2** | not applied | the ordinary historical compatibility case; must not be locked out |
| 5 | non-manual + `version IS NULL` + **`B` present** | **P2** | not applied | **inconsistent**: a pre-migration row cannot legitimately own a provider operation created after the scaffold. Detected as `inconsistent_provenance`. **Remains `P2` for transition purposes** so historical rows are never locked out — detection does not silently convert a historical row into a guarded one, and the signal says "unexpected binding", not "corruption by a known writer" |
| 6 | non-manual + `version = 1` + exactly one consistent `B` | **P3** | applied | the positive case |
| 7 | non-manual + `version = 1` + `B` absent | **P4** | applied | withheld dispatch, refused transitions, `missing_evidence` signal. **Reachable** if a participating writer omits the binding or the binding is deleted — see §Q.8 |
| 8 | non-manual + `version = 1` + `B` duplicated / tenant-mismatched / key-mismatched | **P5** | applied | `inconsistent_provenance` alarm |
| 9 | non-manual + `version ∉ {NULL,1}` | **P0** | **applied** | `invalid_version` alarm. **This is the case the corrected §H.1 population must cover** |

**Classification-field immutability (normative requirement).** Enforcement must not be escapable by
reclassification. On every payment row these are **immutable after insert**: `operation_kind`,
`interaction_evidence_version`, `idempotency_key`, `organization_id`. A `BEFORE UPDATE` guard rejects any
change to them with a stable SQLSTATE, so a writer cannot move a row from `P3`/`P4` into `P1` (outside the
guard) by rewriting `operation_kind`, cannot reset the version marker to `NULL` to reach the unlocked
`P2` class, and cannot break the `B.provider_key = payment.idempotency_key` conjunction after the fact.

**Feasibility, verified read-only before this requirement was written:** nothing in the current source
mutates `operation_kind` or `idempotency_key` after insert — a `grep` over `src/` (excluding specs) shows
no `update`/`.set(`/`save(` touching either, and the only writer of both is the row-creating insert in
`payments.service.ts` / `memberships.service.ts` — so the invariant removes no accepted capability.
K-34 verifies it.

### Q.8 Missing evidence, signals and evidence-lifecycle protection (OD-C1B-29)

**`P4` is an ambiguous missing-evidence condition** — not a verified historical record, not an
established corruption. Required behaviour by cause:

| Cause | Classified | Required behaviour |
| --- | --- | --- |
| **Writer omission** — a participating writer inserts the payment but not the binding | P4 | non-dispatchable; every status change rejected; surfaced as `missing_evidence`. **Not attributed** to the writer |
| **Incomplete evidence** — `B` exists but a required conjunct is missing or contradicted (tenant, `provider_key`, account, environment) | P5 | non-dispatchable; refused transitions; `inconsistent_provenance` alarm |
| **Inappropriate evidence deletion** | P4 after the fact | **the deletion itself is rejected** by the lifecycle guard below. If it occurs through a role that can bypass the guard, the resulting `P4` is still detected — but **attribution is lost** |
| **Inconsistent provenance** — more than one `B`, or evidence disagreeing with the payment | P5 | refused + alarm |
| **Unrecognised version** | P0 | refused + `invalid_version` alarm |

**Evidence-lifecycle protection (normative requirement).** During the **protected lifecycle** — defined
as *while the parent payment row exists* — the database rejects:
* **deletion of a `B` row** whose `payment_id` exists;
* **update of `B.provider_key`, `B.organization_id`, `B.payment_id`, `B.provider_account_id`,
  `B.provider_environment`** — the identity conjuncts §H.1 relies on;
* **update or deletion of `C`/`D` rows**, consistent with their existing append-only contract (§G.1),
  which stops being a *contract* here and becomes an *enforced invariant*.

**Reconciliation with L-4, stated precisely.** This is a **referential-lifecycle invariant, not a
retention policy**:
* it says nothing about how long evidence is kept, who may read it, or when a payment row itself may be
  removed — those remain **L-4, open**;
* it establishes **no indefinite retention of sensitive content**: once the parent payment no longer
  exists the invariant no longer protects the child rows, and the retention/deletion decision belongs to
  L-4 under its own authority;
* it invents no retention period, reader role or deletion schedule.

**What this does *not* establish — the exact unresolved limitation.** Deletion protection and detection
make a missing-evidence condition **visible and durable**; they do **not** establish authoritative writer
attribution. A `P4` row produced by a defective *participating* writer remains **indistinguishable** from
one produced by a *non-participating* writer, and no assertion in this checkpoint may claim otherwise.
Closing that residual needs a writer-attributable mechanism that does not exist inside the authorized
boundary; it is recorded as an **accepted limitation**, carried into **O-2**, and **not claimed closed**.
**REQ-2 is not approved as a standalone attribution solution** (OD-C1B-29).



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

§H control 2 requires a *detective* control (terminal payment with no definitive observation;
observation with no operation; `P4`/`P5`/`P0` surfacing). **History:** at Stage A.1 the §J allowlist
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

### U.2 Campaign integrity manifest — to be produced by B0, specified here

A separate, campaign-scoped manifest is required. It is a **B0 artifact**, not a Stage A.1 artifact;
this section defines its schema and the exact commands, and **no command below is executed now**.

| Field | Source | Purpose |
| --- | --- | --- |
| `campaign_head`, `campaign_tree`, `campaign_src` | `git rev-parse HEAD HEAD^{tree} HEAD:src` | pins the exact identity under acceptance (expected `da79de20` / `fa897cf8…` / `06071922…` before any change) |
| `migrations[]` | `git ls-tree -r --name-only HEAD -- src/migrations \| grep '\.ts$'` + `sha256sum src/migrations/*.ts \| sort` | **all 65** published migration hashes, plus the count 65 as a cross-check |
| `manifests` | `sha256sum package.json package-lock.json` and each workspace manifest | dependency identity |
| `contracts` | `sha256sum $(git ls-tree -r --name-only HEAD -- packages/contracts/src)` | the event/DTO surface that C1B must not change |
| `protected_paths` | hashes of `src/finance/finance.constants.ts`, `packages/contracts/**`, `.env.example` | proves the excluded set stayed untouched |
| `authorized_changes` | `git diff --name-status` against the manifest base, compared to the **32-row** allowlist | proves the change set is exactly the authorized set |
| `environment` | node version, jest version, `LOAD_BEFORE`, foreign-`jest` count, DB owner/name/port | makes the measurement attributable |
| `outcome` | per-file / per-stage results and exit status | makes it auditable |

**Rule.** A campaign manifest is **fresh measurement** by definition. It never absorbs, replaces or
"corrects" the historical reference, and the historical reference is never used to justify a campaign
conclusion.

---

## V. Stage B0 — baseline-only execution plan (**specification only; nothing here is executed**)

Derived from the accepted C1A evidence (`docs/evidence/wp04c1a-20261209/README.md` §O rows 1, 2, 4, 5,
10, 11, 12). **The accepted serial method is reproduced verbatim.** Sharding, path exclusion and a
database-template strategy are **explicitly not adopted**: each would change either the corpus
(membership) or the execution mode, and any one of them requires a written equivalence argument and
**separate acceptance** before use (OD-C1B-27).

### V.1 Identity latch and hermetic baseline (items 1–2)

**Item 1 — identity latch, before any command.** Record `git rev-parse HEAD`, `HEAD^{tree}`,
`HEAD:src`; expected `da79de20ad48c497e520fb51b35143eb33729e29` / `fa897cf80df0b9eaf4d3a67a246db27e5bc13a72` /
`06071922f3acbb8566357b78ca82addba6221b66`. Record `git rev-list --count HEAD -- src/migrations` = 65
and `git status --porcelain` (must show only the two untracked raw ledgers plus new B0 artifacts).
**Stop immediately on any mismatch.**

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

**Item 4 — P3 34-case harness.** **Cannot execute until the owner chooses REQ-3 (§J.5).** Required
sequence once authorized: restore → verify `sha256sum` equals
`4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070` → owned isolated PostgreSQL →
`RUN_DB_INTEGRATION=1` → `jest --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts`
→ expect **34 passed, EXIT 0** → remove the restored file → prove `git status` is clean of it. If REQ-3
is not authorized, the row is recorded as **`HELD — REQ-3`** and **B0 cannot be declared complete**
(OD-C1B-22: historical results do not satisfy fresh acceptance).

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
| **Resource ownership** | every database/container used for a gated stage is **created by this run**, carries a unique non-default name and port, and is recorded with its owner before use. No shared or pre-existing instance is used |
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
1. Any identity mismatch in item 1 (branch, HEAD, tree, `HEAD:src`, migration count).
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
| **T-3 Execute** | owned isolated PostgreSQL; `RUN_DB_INTEGRATION=1`; `jest --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts`; expect **34 passed, EXIT 0**. Per-case names recorded, not only the total |
| **T-4 Cleanup** | delete the restored file; `git status` must show **no** trace of it; the deletion and the clean status are recorded |
| **T-5 Identity reconciliation** | record source identity, tree, harness hash, command, environment fingerprint and per-case outcome in the B0/B-stage ledger (§V.4 row schema); state explicitly that `HEAD` was unchanged by T-1…T-4 |

**Phase-specific obligations:**

| Phase | When | Additional requirements |
| --- | --- | --- |
| **Pre-change (B0)** | at the unchanged source identity `06071922…`, **before** any C1B source change, alongside §V.1–V.3 | the 34 results are **baseline identity evidence** for K-21.A. Because the temporary file is **untracked**, it does not alter `HEAD` or the campaign manifest; the manifest must nonetheless record that the file was present during this phase, so the manifest's "authorized changes" line is not silently falsified |
| **Post-change** | at the candidate identity, after implementation, alongside K-21.B | expected **34 passed** against the same hash. A **pass** is required; a **changed** case count is a stop condition unless the change is an explicitly approved, individually justified modification. Any modification of the harness itself is **forbidden** — if a case cannot pass, that is a finding about the implementation, not a licence to edit the harness |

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
| **A-5** | allowlist cardinality disputed (30 / 31 / 32) | table governs at **31 rows** *at the time of A-5*; both prose statements withdrawn; extra paths moved to §J.4 and marked inert. **Now 32 rows after OD-C1B-30** | §J preamble, erratum W-3 | ✅ **CLOSED** |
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

### X.3 Amendment ledger — every normative change and its authority

Nothing in this table is silent. Each row states what changed, under whose authority, and whether it
changes an **approved expectation**.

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

A single service, `src/finance/services/provider-invariant-detector.service.ts`, registered through the
existing `finance.module.ts` (row 29). It exposes **one** operation: a scan that **reads committed state
and returns findings**. It must be invocable from the existing scheduled-worker style used by
`PaymentRetryService`, and may also be invoked directly by a verification harness.

**Hard prohibitions** — each is a K-35 assertion, not a stylistic preference:
1. **No dispatch.** Never calls the gateway port, the adapter, or any HTTP client. Zero dispatch
   invocations, zero HTTP-client invocations.
2. **No financial fabrication.** Never writes `status`, `last_failure_reason`, `retry_count`,
   `next_retry_at`; never emits an outbox event; never creates a payment, attempt or observation row.
3. **No sensitive exposure.** Never reads or emits PAN, CVC, tokens, secrets or raw provider payloads.
   Finding records carry **identifiers and classification only**.
4. **No state alteration.** A pure reader; the only permitted side effect is a non-financial finding
   record or log line carrying no sensitive content.

### Y.2 Input population and detection conditions

Scans the **guard population** (`P0 ∪ P3 ∪ P4 ∪ P5`) **plus** the two cross-cutting inconsistencies in
§Q.7 that fall **outside** the guard (rows 2 and 5) — precisely the states nothing else reports:

| Signal | Condition | Meaning conveyed |
| --- | --- | --- |
| **`missing_evidence`** | non-manual, `version = 1`, **no** `B` (`P4`) | *uncertainty* — required binding absent. **Must not** be worded as corruption or as a known-writer defect |
| **`inconsistent_provenance`** | `P5` (duplicate / tenant-mismatched / key-mismatched `B`); **or** §Q.7 row 2 (manual with a `B`); **or** §Q.7 row 5 (`version IS NULL` with a `B`) | *established inconsistency* — evidence exists and contradicts the payment |
| **`invalid_version`** | non-manual, `version ∉ {NULL, 1}` (`P0`) | *established inconsistency* — writer version not recognised |
| **`terminal_without_definitive_observation`** | payment terminal (`succeeded`/`failed`) whose `B` has no right-class `D` per §H.1 | a terminal state the guard's evidence rules could not have authorised locally |

**The three primary signals are never merged.** An implementation emitting one undifferentiated
"anomaly" signal **fails** K-15(vi) and K-35, because merging them destroys exactly the
uncertainty/corruption distinction OD-C1B-29 requires.

### Y.3 Why a committed-state scan, and not an error record

**A rejected transition leaves no durable trace.** When the §H.1 trigger raises `check_violation` the
transaction rolls back; anything logged *inside* that transaction is gone with it, and a log line written
after rollback proves only that something failed — not what state exists. Detection therefore **cannot**
be derived from error or audit records produced by rejected writes. It must reconstruct the condition
from **committed rows**. That is the specific AR2-04 defect, and it is why the control is a scan rather
than a hook.

### Y.4 Tenant boundary and truthful output

* **Tenant boundary:** a scan is either **organization-scoped** (one authorized organization, per
  `organization_id`) or an explicit **fleet-scoped** maintenance scan. Every finding carries its
  `organization_id`, and an organization-scoped scan **never** returns another organization's rows
  (K-35).
* **Truthful semantics:** a finding states **what was observed** (`missing_evidence` on payment `X`), the
  class assigned, and **what is not known** (which writer produced it). It must **not** assert a writer, a
  cause, a provider outcome or a financial conclusion.
* **Detection is not attribution.** §Q.8 states the limitation; this service must not paper over it.
* **No financial conclusion is ever emitted from a finding.** Findings do not feed `applyGatewayOutcome`,
  do not constitute settlement authority, and do not by themselves authorise or forbid dispatch — that
  remains §C.1's capability model plus §Q.1's class.

### Y.5 Verification requirements and the K-8(c) test location

| Requirement | Where verified |
| --- | --- |
| **K-8(c)** — detector reports the condition from committed state, per signal class | **allowlisted row 10** (`provider-dispatch.integration.spec.ts`, real PostgreSQL) — a **feasible authorized location**, so K-8(c) needs **no** additional path |
| **K-35** — full conformance: per-class signals, no false positives on clean rows, read-only, no sensitive data, tenant boundary | same location, or **REQ-4** (`provider-invariant-detector.service.spec.ts`) if a dedicated unit spec is preferred |
| Read-only / no-dispatch assertions | unchanged row snapshots plus zero dispatch and zero HTTP-client invocations |

**No further test path is *required*.** REQ-4 is recommended for clarity and **not activated**. **B-2
stays local-acceptance blocking until the detector exists and these cases pass** — an authorized path is
not an implemented control.

---

## Z. Stage A.2 record — H1/H2/H3 dispositions and verdict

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

























