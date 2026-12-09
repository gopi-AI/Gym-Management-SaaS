# WP-04C1B — frozen policy and design checkpoint

Status: **FROZEN FOR INDEPENDENT ACCEPTANCE.** Not implemented. Not implementation-authorized.
Date: 9 December 2026 · Campaign `/home/cyberbeast/Projects/gym-saas-campaign-20261201` ·
branch `integration/continuation-20261201` · candidate HEAD
`6e619cea856c33df06fa073258b95119c6b3855e`, tree
`493d3164f552507707ab56b89d5650a8a21f73cf`, source
`06071922f3acbb8566357b78ca82addba6221b66`.

This checkpoint records **approved owner policy principles** (OD-C1B-01…11) and the
**resolved final review corrections** (C1B-FR-01…08). It authorizes nothing: no source, test,
migration, dependency or configuration change, and no execution of any kind. Owner decisions
recorded here are policy *principles with stated limitations*, not implementation approval.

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

### C.1 The dispatch capability model (resolves FR-02)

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
   The returned generation **is** the capability. Possession is proven in-process and cannot be
   reconstructed by a query.
3. **Consumption** — the holder dispatches at most once. The capability is not stored, not
   derivable and not transferable.
4. **Lease** — governs only liveness of a claim *before* intent. It never authorizes dispatch.
   If a lease expires **during** an external call, another worker's CAS fails because
   `state <> 'prepared'`; there is no second application-level dispatch. Acceptance must prove
   this (§K-7).
5. **Crash after intent** — the capability is lost and the operation is **not** dispatchable by
   anyone. It becomes `ambiguous` and is escalated. This is OD-C1B-03's "absence of transmission
   evidence is not proof of non-dispatch", applied honestly: the design accepts an irreducible
   crash window rather than papering over it with a count check.

### C.2 Authorization matrix (the single table; replaces all earlier variants)

| `B.state` | Transmissions recorded | Equivalence | Writer version | Provider retention | Dispatch authorized |
| --- | --- | --- | --- | --- | --- |
| `prepared` | 0 | pass | known | **irrelevant (no provider request yet)** | **YES — capability granted by the CAS** |
| `prepared` | 0 | fail | known | irrelevant | **NO** → `request_conflict` |
| `prepared` | any | any | any | any | **NO** (state contradiction; integrity anomaly) |
| `intent_recorded` | 0 or more | any | any | any | **NO** → `ambiguous` |
| `issued_unobserved` / `observed_ambiguous` | ≥1 | any | any | any | **NO** — C3/operator only |
| `observed_terminal_success` / `observed_terminal_decline` | ≥1 | any | any | any | **NO** (concluded) |
| `observed_nonterminal` | ≥1 | any | any | any | **NO** |
| `historical_unverifiable` | unknown | any | any | any | **NO** |
| any | any | any | unknown | any | **NO** → `writer_incompatible` |

**There is no retention override flag** (OD-C1B-04). Retention never appears as an authorization
condition; it appears only as a *prohibition* (§C.3).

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

### C.4 Five provenance categories (FR-05/FR-07 of the review; resolves the restored case)

| Category | Authoritative test | Dispatch |
| --- | --- | --- |
| `historical_unverifiable` | gateway-capable payment, **no** `B` row | refused (OD-C1B-05) |
| `new_prepared` | `B` exists, `state='prepared'` | allowed once (§C.2) |
| `intent_committed` | `B` exists, `state='intent_recorded'`, transmissions 0..n | refused → escalate |
| `potentially_dispatched` | `B` exists, ≥1 transmission recorded | refused |
| `restored_uncertain` | `B` exists and the database restore point predates a `C`/`D` row, or evidence and state disagree | refused → escalate |

A missing `B` row is **not** sufficient either to call an operation historical *or* to call it
new; the discriminator is `B`'s existence **plus** `evidence_created_by_version` (`B` is created
only by a C1B-era writer, in the payment's transaction) **plus** the restore marker.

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
| decline error; intent returned to `requires_payment_method` | definitive decline | existing authorized failure recording | **new operation only, separately authorized** |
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
table above **without changing which transitions are authorized**.

### E.2 Internal states (C1B-owned; no public status added)

`prepared` → `intent_recorded` → {`issued_unobserved`, `observed_terminal_success`,
`observed_terminal_decline`, `observed_nonterminal`, `observed_ambiguous`} → `concluded_*` (C3).
Exception states: `request_conflict`, `writer_incompatible`, `historical_unverifiable`,
`restored_uncertain`. **No provider-retention state exists** (§C.3).

### E.3 Definitive decline and existing retry behaviour — FR-04

Today a declined attempt leaves the payment `pending` with `next_retry_at` scheduled
(`payments.service.ts:643-647`), the retry worker re-dispatches it with the **same** key
(`payment-retry.service.ts:81`), and — per `error-low-level` ("Retrying a cached 400 response
with the same key returns the same error") — the provider replays the cached decline. The
existing automatic retry is therefore **provably futile for declines inside retention**.

Under C1B there is **no same-operation re-dispatch**. The failure *timeline* is an owner choice
(§L-1), not an architectural one:

| Option | Failure timing | `retry_count` | Dispatches |
| --- | --- | --- | --- |
| **A — preserve timeline (proposed default)** | unchanged: `failed` only after the existing attempt budget elapses | unchanged | 1 |
| B — immediate terminal | `failed` at the first definitive decline | changes | 1 |

Either way, **replacement collection requires a new provider operation and separate authority**
(OD-C1B-04). Automatic retry survives **only** for provably non-dispatched failures (local
refusals: no saved payment method, no gateway configured, provider-request refusal before
dispatch).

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
| 1 | Retry eligibility | `payments.service.ts:549-556` `findDueRetries` | excludes operations with a spent capability / non-`prepared` state |
| 2 | Retry scheduling | `payments.service.ts:643-647` | no same-operation re-dispatch; timeline per §E.3 |
| 3 | Retry driver | `payment-retry.service.ts:71-95` | claim-aware; counts only real dispatches |
| 4 | Renewal dispatch | `memberships.service.ts:638-642` | goes through the dispatcher; replacement operation prevented |
| 5 | Renewal outcome | `memberships.service.ts:646-472` | unchanged (still keys on `succeeded`) |
| 6 | Dunning / collection | `dunning.service.ts:123` | excludes uncertain obligations |
| 7 | Adapter classification | `stripe-payment-gateway.adapter.ts:103-155` | class table §E.1 replaces the binary test |
| 8 | Webhook application | `webhook-event.processor.ts:133-182` | links an inbound observation; respects the class |
| 9 | Events | `payments.service.ts:629,658` | `PaymentFailed.v1` suppressed for non-definitive |
| 10 | Operator visibility | no operator surface exists today | new internal states are observable only in the database; a lookup capability is separately gated (§L-6) |
| 11 | Reporting | `ledger.constants.ts:150`, `invoices.service.ts:242` | unchanged predicates; longer `pending` residence changes ageing behaviour |
| 12 | Configuration / DI | `stripe-payment-gateway.adapter.ts:48-52`, `finance.module.ts:102-113` | explicit transport + identity configuration; new service registered |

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
on `FINANCE_PAYMENTS (organization_id, id)`.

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


## H. Writer compatibility and recovery — OD-C1B-08, FR-03

Four controls, kept strictly separate:

| Control | Mechanism | Strength | Enforceable in-repo? |
| --- | --- | --- | --- |
| 1. New-writer enforcement | dispatcher requires `B` + a valid capability generation | strong for new binaries | yes |
| 2. Detection of incompatible writes | scheduled invariant: terminal payment with no definitive observation; observation with no operation; attempt without capability | detective | yes |
| 3. Prevention of unauthorized **local** financial transitions | DB transition guard: `pending → succeeded\|failed` on a gateway-capable payment rejected unless `B.state` is `observed_terminal_success`/`observed_terminal_decline`, the owning generation matches, **and a matching observation exists of the right class** | preventive (in-DB) | yes — a bare attempt record is **not** sufficient |
| 4. Prevention of incompatible **external dispatch** | **not** database-enforceable; requires effective exclusion of old binaries | unsolved | **NO — deployment blocker** |

An old binary may bypass (1) and (2); a database constraint cannot prevent an arbitrary outbound
call; and a simulated local status update proves nothing about outbound behaviour. Effective
old-writer exclusion is an **infrastructure-dependent deployment gate** (§L-5); bounded local
acceptance is a **separate** gate (§M). No production rollback, recovery, credential rotation or
cutover is authorized.

---

## I. Provider configuration identity — OD-C1B-09

Measured configuration surface today: **no `src/config` directory and no validation schema**;
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are read inline via `ConfigService.get`
(`stripe-payment-gateway.adapter.ts:49`, `gateway-webhook.service.ts:21-22`) and declared in
`.env.example:73,78`. There is **no** account identifier, environment marker, API-version override
or transport-policy setting.

The design requires explicit identity for provider, account, environment, API version and
transport policy. **Concrete values, key names and credential handling are not invented here**
(§L-3). No Stripe SDK upgrade, no API-version upgrade, no credential rotation.

---

## J. Exact proposed implementation allowlist (not activated)

No wildcards, no unnamed files, no "related paths". Every entry is a full path.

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
| 30 | `.env.example` | modified — **requires owner approval** (§L-3): provider account/environment/transport keys, values not invented |

**Explicitly excluded:** `src/finance/finance.constants.ts` (no `PAYMENT_STATUS` change),
`packages/contracts/**` (no event change), any DTO, any permission, refunds, and the C1A identity
module. Adding a path outside this table requires an owner decision, not an amendment in flight.

---


## K. Frozen acceptance specification (proposed; not executed)

Regression baseline preserved and **not** re-baselined: 1,968 hermetic · 548 database-gated ·
34 P3 service-level · 147 compiled HTTP definitions · 65 existing migration files · all accepted
preservation obligations. **Counts do not establish test identity**; identity is established only
by unchanged suite files plus named new cases.

| # | Acceptance case | Exact assertion |
| --- | --- | --- |
| K-1 | Provider operation identity and stable keys | with N injected failures and process restarts, `COUNT(DISTINCT provider_key)` per payment = **1**, equal to `FINANCE_PAYMENTS.idempotency_key` |
| K-2 | Atomic preparation | a gateway-capable payment and its `B` row are created in **one** transaction; aborting it leaves neither; no C1B-era payment exists without `B` |
| K-3 | Pre-dispatch intent | dispatch occurs **only** after `prepared → intent_recorded`; the returned capability generation is the one used |
| K-4 | Request equivalence | each allowlisted field mutated ⇒ hash differs ⇒ **0** dispatch invocations; an unclassified field fails the allowlist test |
| K-5 | Provider namespace integrity | a duplicate `(account, environment, provider_key)` insert **fails**; the existing global `idempotency_key` uniqueness still fails on duplicate |
| K-6 | Concurrent ownership | two workers racing one operation ⇒ **exactly one** CAS succeeds ⇒ **exactly one** dispatch invocation |
| K-7 | Lease expiry during the external call | lease expires mid-call; the second worker's CAS fails; `dispatch_invocations(operation) = 1`; the stale worker performs **no** financial transition |
| K-8 | Stale-worker completion | a stale worker may append an observation and nothing else; its transition is rejected by the generation fence |
| K-9 | SDK transport behaviour | `maxNetworkRetries=0`: HTTP 500 ⇒ **1** HTTP-client invocation; 409 ⇒ **1**; 503 ⇒ **1**; qualifying initial connection-closure ⇒ **≤2**; every invocation in a dispatch carries the **same** `Idempotency-Key` |
| K-10 | Corrected HTTP 500 assertion | the withdrawn "500 ⇒ 2 transmissions" expectation is **absent** from the corpus, and the record states it was withdrawn |
| K-11 | Process-crash recovery | real `SIGKILL` of a child process in each pre-dispatch and post-intent window; after restart exactly one provenance class per window; no window yields a second dispatch |
| K-12 | Database failure boundaries | connection killed before intent commit ⇒ operation still `prepared`; killed after the response but before commit ⇒ `ambiguous`, not `failed` |
| K-13 | Ambiguity and non-terminal outcomes | 409 / 5xx / timeout / `processing` / `requires_action` / `requires_capture` each ⇒ payment stays `pending`, **0** further dispatches, **0** `PaymentFailed.v1`, **0** dunning eligibility |
| K-14 | Definitive decline | decline ⇒ existing failure recording per the §E.3 option in force; **1** dispatch only; no automatic new operation |
| K-15 | Historical dispatch refusal | a gateway-capable payment with no `B` row ⇒ `historical_unverifiable`, 0 dispatch invocations, operator-visible |
| K-16 | Replacement collection prevention | after any non-success class, no new `B` row, no new key and no replacement payment is created by any path |
| K-17 | Observation dedup and conflicts | exact duplicates collapse; same provider id with different content ⇒ **both retained** and flagged; unmatched inbound evidence fabricates no `B` row |
| K-18 | Tenant-consistent relationships | a cross-tenant parent insert **fails** (composite FK); an observation for a foreign operation cannot be attached |
| K-19 | Sensitive-data exclusion | captured evidence, logs and event payloads contain no PAN/CVC/token/secret; only allowlisted fields exist; **no real provider data** is used locally |
| K-20 | Migration and writer compatibility | migration spec proves additive-only; the transition guard rejects a terminal transition without a right-class observation; a writer that does not know the evidence version refuses to dispatch |
| K-21 | Existing financial and event behaviour | full regression at the exact candidate identity: 1,968 / 548 / 34 / 147, unchanged C1A identity behaviour, unchanged manual payment semantics |
| K-22 | Mutation controls | ≥3 mutants per guard (capability CAS bypass, equivalence disabled, class ⇒ failed, fence ignored); mutants **compiled**, assertion-killed, restoration proven by sha256; a compilation failure is **not** a kill |
| K-23 | Evidence attribution | every artifact records source identity, stripe version, API version, configuration identity, command, exit status and environment; provider-double results are labelled non-production |

**Local acceptance vs production release.** K-1…K-23 are **bounded local acceptance**. They do
**not** establish provider production behaviour, provider receipt counts, exactly-once external
charging, production writer exclusion, retention/role policy or deployment readiness. Those are
§M gates 3–4 and the §L decisions.

---


## L. Remaining decisions, classified by what they block

| # | Decision | Class |
| --- | --- | --- |
| L-1 | Definitive-decline failure timeline: preserve (default, §E.3 option A) or collapse to immediate terminal | **B** |
| L-2 | `requires_capture` / non-terminal stuck-pending lifetime: whether an operator-expiry policy is needed | **D** |
| L-3 | Provider configuration identity: key names, account/environment representation, ownership of `.env.example` | **B** |
| L-4 | Evidence retention periods, reader roles, deletion obligations (per evidence kind) | **D** |
| L-5 | Effective incompatible-writer exclusion mechanism (process attestation / version handshake / deployment attestation) | **C** |
| L-6 | Operator-facing capability to inspect provider interaction state (a lookup endpoint is **not** authorized) | **D** |
| L-7 | Legacy sensitive-evidence remediation scope (`C1B-RR-02`) | **D** |
| L-8 | Local maximum-preparation-age policy for never-dispatched operations (§C.3) | **D** |
| L-9 | Whether O-2 closure depends on a C3 capability (provider outcome retrieval) | **C** |
| L-10 | Transport values: lease duration and timeout margin confirmation | **B** |

Classes: **A** blocks local implementation design · **B** blocks bounded local acceptance ·
**C** blocks deployment only · **D** future separately authorized work.

**No decision is classified A.** Nothing here requires an architectural choice that is still
open: every item is a policy value, an operational mechanism, or future work.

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

## N. Readiness verdict

**DESIGN CHECKPOINT COMPLETE — INDEPENDENT ACCEPTANCE REQUIRED.**

All eight final review corrections are resolved; the design is internally consistent; no material
contradiction remains; the incorrect FR-01 assertion is withdrawn and corrected. **No
implementation is authorized**, and **no class-A design blocker exists** — the §L items are policy
values, operational mechanisms and future work, not architecture.

**WP-04C1B remains POLICY BLOCKED pending formal approval and independent acceptance of this
checkpoint.** Recommended next activity: independent acceptance of this document, then a separate
owner decision authorising an implementation *checkpoint* (not implementation).

---

## O. Non-mutation statement

Documentation only. No source, test, migration, dependency or configuration file was changed; the
source tree remains `06071922f3acbb8566357b78ca82addba6221b66`, all 65 migrations are unchanged,
raw evidence is unchanged, and no test, build, migration, container, database, provider API or
recorder was executed. C1A is not reopened.

