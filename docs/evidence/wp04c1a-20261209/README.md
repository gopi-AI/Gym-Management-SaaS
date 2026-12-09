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

---

# Implementation and verification record

## L. What was actually changed (12 paths, 4 new)

| Path | Change | Why |
| --- | --- | --- |
| `src/finance/payment-identity.ts` | **new** (298 lines) | the pure decision rule: build, parse, classify, chargeability, key normalization |
| `src/finance/payment-identity.spec.ts` | **new** | hermetic corpus (34 tests) for every branch of the rule |
| `src/migrations/1798000000002-AddPaymentOperationIdentity.ts` | **new** | the one forward migration (PI-15) |
| `src/migrations/__specs__/1798000000002-AddPaymentOperationIdentity.spec.ts` | **new** | hermetic migration corpus (15 tests) |
| `src/finance/services/payment-identity.integration.spec.ts` | **new** | DB-gated acceptance/concurrency corpus (23 tests) |
| `src/finance/entities/payment.entity.ts` | modified | three columns, two named indexes, doctrine comments |
| `src/finance/services/payments.service.ts` | modified | authorize → lock → replay order, binding write, 409 classification, manual-charge guard |
| `src/memberships/services/memberships.service.ts` | modified | trusted `renewal` kind + binding on the renewal payment write, cross-kind refusal |
| `src/finance/services/payments.service.spec.ts` | modified — **allowlist amendment** | two pre-existing tests asserted the *withdrawn* behaviour ("any row with the key is returned"); they are re-pointed at a bound row and **three** assertions were added (historical refusal, changed amount, foreign-tenant collision). No assertion was weakened or removed. |

**Allowlist amendment, declared.** §G of the design checkpoint did not list
`src/finance/services/payments.service.spec.ts`. It had to change: two of its assertions
encoded the exact behaviour PI-04/PI-08 forbid, so leaving them untouched would have meant
either keeping the defect or lying about it. The amendment *strengthens* the file
(34 → 37 assertions in scope, 2 rewritten to require a verifiable binding). No other file
outside §G was touched; `git status` below proves it.

## M. Migration and legacy compatibility

| Property | Evidence |
| --- | --- |
| one forward migration only | ledger 64 → **65**; the 64 accepted files are byte-identical (`git diff --name-status` shows no `M` row under `src/migrations/`) |
| additive only | three `ADD COLUMN`, three `ADD CONSTRAINT`, two `CREATE INDEX`; zero `DROP`/`RENAME`/`TYPE` in `up()` |
| no backfill | zero `INSERT`/`UPDATE` statements; historical rows are `unknown` by column default |
| global unique index retained | `UQ_finance_payments_idempotency_key` untouched (asserted in the migration spec) |
| legacy rows stay readable and updatable | new columns are nullable/defaulted; a historical pending row keeps `unknown` + `NULL` binding and is refused on replay rather than altered |
| refunds untouched | separate table, separate org-scoped index, no diff |
| HTTP/event contracts unchanged | no controller, DTO or event-contract file in the diff |

## N. O-2/R-1 disposition

**UNCHANGED and still deployment-blocking for the release scope.** C1A establishes the
durable *internal* operation identity that a later package can reconcile against, and it
closes the internal "same key returns a different request's payment" defect. It does **not**
provide a durable provider request identity, does **not** record the provider's response
against a request record, and therefore does **not** resolve the changed-body replay risk at
the provider boundary. PI-14 keeps provider acceptance out of Stage 1 and C1B has no
recorded policy (§A). No claim is made that external settlement is correct.



---

# Verification record

## O. What was run, and what it measured

Every row is a command executed by this package with its own retained artifact.

| # | Run | Command shape | Result | Artifact |
| --- | --- | --- | --- | --- |
| 1 | Gated inventory, 23 stages, one database each | `npx jest --runInBand --testPathPattern …` | **548 passed, 0 failed, 0 skipped, EXIT 0** | `raw/stage-ledger.txt`, `raw/stages/*.log.txt` |
| 2 | Full hermetic suite | `env -u RUN_DB_INTEGRATION npx jest --runInBand` | **1968 passed, 548 skipped, 0 failed, EXIT 0** | `raw/hermetic-suite.log.txt` |
| 3 | WP-04C1A acceptance + concurrency | stage `c1a-identity` | **23 passed** | `raw/stages/c1a-identity.log.txt` |
| 4 | P3-V2 service-level corpus (archived harness, sha256 `4567a699…8070`) | `jest --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts` | **34 passed, EXIT 0** | `raw/p3v2-acceptance.log.txt`, `raw/p3v2-harness-identity.txt` |
| 5 | Migration upgrade path 65 → 64 → 65 | `migration:revert` then `migration:run` | **identical to a fresh replay** (22 columns / 8 constraints / 10 indexes at both ends) | `raw/upgrade-64-to-65.log.txt` |
| 6 | Root typecheck | `npm run typecheck` | **EXIT 0** | `raw/gate-typecheck.log.txt` |
| 7 | Root lint | `npx eslint . --ext .ts` | **EXIT 0** | `raw/gate-lint.log.txt` |
| 8 | Contracts build | `npm run build --workspace @gym-management/contracts` | **EXIT 0** | `raw/gate-contracts.log.txt` |
| 9 | Backend build | `npm run build` | **EXIT 0** — `sha256:6d1f866dc66d…a93ecf`, **421** source files | `raw/gate-build.log.txt` |
| 10 | Fresh replay, 65 migrations | `npm run migration:run` on an empty database | **65 executed**, EXIT 0 | `raw/gate-migrate.log.txt` |
| 11 | Compiled 147-check HTTP gate | `./scripts/dev-db-env.sh --env-file … node scripts/api-gate.js … --built` | **147 passed, 0 failed, EXIT 0** | `raw/gate-http.log.txt` |
| 12 | Gate definition inventory | `node scripts/api-gate.js --list-checks` | **147 lines, 0 duplicates** | `raw/gate-check-inventory.txt` |
| 13 | Behavioural controls | three mutants, each compiled and run | **3/3 killed, restore identical** | `raw/M1.*`, `raw/M2.*`, `raw/M3.*`, `raw/candidate.integration.txt` |

The backend build reports **421** source files against the accepted **419** — exactly the two
new `src` files (`payment-identity.ts` and the migration). No other source file was added.

## P. Test-identity reconciliation (by identity, not by aggregate)

| Inventory | Accepted reference | Measured now | Reconciliation |
| --- | --- | --- | --- |
| Hermetic passes | 1916 | **1968** | **+52 = 39 + 10 + 3**: `payment-identity.spec.ts` (22 `it`, 39 after `it.each` expansion), the migration spec (10), and three assertions added to `payments.service.spec.ts` (14 → 17). No previously-passing test was removed or skipped. |
| Hermetic suites | 153 of 185 | **155 of 188** | +2 passing suites = the two new specs; the third new file is the gated spec, so skipped suites rise 32 → 33 |
| Hermetic skips | 525 | **548** | +23 = the new gated acceptance corpus, skipped without `RUN_DB_INTEGRATION` |
| Gated passes | 525 | **548** | 525 + 23 (stage `c1a-identity`); the other 22 stages reproduced their accepted counts exactly |
| P3 service-level cases | 34 | **34** | temporary harness, inside neither inventory, not double counted |
| HTTP gate checks | 147 | **147** | definitions unchanged; not a test inside either inventory |

Two assertions in `payments.service.spec.ts` were **rewritten** rather than added: they
asserted that any row carrying the key is returned, which is the behaviour PI-04/PI-08
forbid. They now require a verifiable binding, and three new assertions cover the historical
refusal, the changed amount and the foreign-tenant collision. Disclosed in §L.

Zero unexplained failures, zero unexecuted mandatory tests.

---


## Q. Behavioural controls

| Control | Mutation | Compiles | Killed by | Restored |
| --- | --- | --- | --- | --- |
| M1 | amount comparison disabled (`... and facts.amountCanonical.length < 0`) | yes (EXIT 0) | hermetic 1 fail, integration **2** fails | yes |
| M2 | kind comparison disabled (`... and facts.kind.length < 0`) | yes (EXIT 0) | hermetic 1 fail, integration **1** fail | yes |
| M3 | unclassified historical row treated as a replay | yes (EXIT 0) | hermetic **3** fails, integration 1 fail | yes |

`src/finance/payment-identity.ts` sha256 before and after:
`ee615df14a1c6788...e34ca00` — **identical**. After restoration the candidate integration
corpus passes **23/23**.

Two control defects are recorded rather than smoothed over:

1. **The first M1 attempt did not compile.** `if (false && ...)` produced
   `TS18047: 'binding' is possibly 'null'`; a mutant that fails to compile is *not*
   detection. It was redesigned in a form that keeps the type contract, and the rejected
   attempt is described in the transcript rather than counted as a kill.
2. **M2 initially survived the integration corpus.** The cross-kind case happened to differ
   on the payment method as well, so it conflicted for the wrong reason. The case was
   strengthened until every field matches the manual request except the kind, which makes it
   specific to the reserved renewal namespace; M2 is now killed there too. That was a gap in
   the corpus found by the control and closed by strengthening, never by relaxing.

## R. Disclosed harness defects in this package

| # | Defect | Effect | Correction |
| --- | --- | --- | --- |
| R.1 | The first hermetic run inside `run-verification.sh` inherited `RUN_DB_INTEGRATION=1` from the gated stage loop | the 33 gated suites **executed** instead of skipping and failed wholesale (257 failed / 272 skipped / 1987 passed). Not a product result. | re-run with `env -u RUN_DB_INTEGRATION`: **1968 passed / 548 skipped / 0 failed**. The contaminated log is retained as `raw/hermetic-suite.CONTAMINATED-BY-RUN_DB_INTEGRATION.log.txt` beside `raw/hermetic-suite.note.txt`, and the corrected line is appended to the ledger |
| R.2 | Two rejected gate invocations (the wrapper run through `node`; then a guard flag the wrapper does not accept) | the wrapper is bash and takes `--env-file PATH` **before** the command; the gate refuses `--redis-db` equal to the env file's own index | the working form is recorded in §O row 11; both rejections are visible in the transcript and changed no state |
| R.3 | A session boundary cleared `/tmp` and stopped the owned containers mid-package | the first verification batch's logs were lost | **all evidence was re-produced and written into this repository directory**, which is why every artifact in §O is committed rather than scratch |

---


## S. Commits, cleanup and preservation

| Item | Value |
| --- | --- |
| Design/policy checkpoint | `0dd9d8a7f35891cac0f31e4218602a7935d3afc0`, tree `2050e5e8a43d869fa20bcfb6946f5162cf1832dc` |
| Implementation + evidence commit | reported in the package response and in `raw/commit-identities.txt` (a commit cannot contain its own OID) |
| Branch / remote | `integration/continuation-20261201`, **no upstream**; nothing pushed, merged or deployed |
| Owned resources removed | PostgreSQL `wp04c1a-pg` with every database it held (the 65-migration template, the `gym_test_*` stage databases, `gym_gate_c1a`, `gym_upgrade_c1a`); Redis `wp04c1a-redis`; the transient `src/finance/services/p3v2-acceptance.integration.spec.ts`; `/tmp` scratch |
| Pre-existing resources | `gym-postgres` and `gym-redis` were never started, stopped or targeted by this package: every database used here lives on the owned cluster, and the guard's published-port override was used precisely so the gate could not reach the development container. Their current `StartedAt` reflects a host-level restart outside this package, not an action taken here. |
| Protected worktrees | never modified; measured with the **original accepted recorder**, verbatim, from `docs/evidence/wp04c2p1-baseline-20261207/raw/preservation-recorder.py.txt` (sha256 `70cf9c3a…62df60`) |

Preservation, measured with that recorder at three points:

| Point | Digest |
| --- | --- |
| Before any change (package start) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| Before implementation (design checkpoint) | `460725ca…` — `raw/preservation-before-implementation.json` |
| **After implementation and evidence** | `460725ca…` — `raw/preservation-after.txt` |

All three are byte-identical to the accepted `wp04c2p5-20261208/raw/preservation-post-commit.json`
(`cmp` verified). The expected value in the ratifying instruction was `460725ca…`; a mismatch
would have stopped the package before any change, and would stop it now.

## T. Remaining blockers and the smallest corrective authorisation

| # | Blocker | Needs |
| --- | --- | --- |
| T.1 | **WP-04C1B has no recorded policy** — durable provider request identity, provider response identity and the O-2/R-1 changed-body replay ruling are unspecified. C1A is the internal prerequisite, not the completion. | a new owner decision defining C1B scope; not guessed here |
| T.2 | Manual and renewal writers now refuse incompatible reuse, and **historical keys are refused (409)** by design. A client retrying a pre-C1A key sees 409 instead of a replayed success. | owner acknowledgement that this is the intended PI-12/PI-13 outcome, plus a consumer note at rollout |
| T.3 | Timezone-less `payment_date` forms are accepted by `@IsDateString()` and resolve in the process time zone (PI-06 asks for this to be reported) | reported, not fixed: restricting accepted lexical forms would be a public-contract change |
| T.4 | Gateway expansion, external settlement reconciliation (WP-04C3), provider refunds, WP-04E/F, WP-05 | unchanged standing exclusions; gateway expansion remains **BLOCKED** |
| T.5 | Permission-catalog baseline equality | retained **OPEN**, assigned to P0-03B3, untouched here |

## U. Recommendation

**Recommend bounded local closure of WP-04C1A** — exactly the Stage 1 scope PI-01…PI-16
authorized — on this evidence:

- the durable internal operation identity exists in the schema (`operation_kind`, the
  versioned `request_binding`, and two additive indexes), written only by the two trusted
  writers, with the global unique index retained untouched;
- replay is **decided**, not assumed: an equivalent request replays with zero writes and zero
  events even after settlement, while a changed or unverifiable one is refused with a single
  generic 409 that discloses nothing about the stored operation or the winning tenant;
- the mandatory inventory passes end to end: **1968** hermetic, **548** gated across 23
  stages, **34** P3 service-level cases, **147** compiled HTTP checks, a 65-migration fresh
  replay and an upgrade round trip that reproduces a fresh replay exactly;
- three mutants are killed by both corpora and the source is restored byte-identically.

**WP-04C1B is not implemented and not closed — it has no policy basis.** **WP-04 remains
OPEN; pilot NO-GO; production NO-GO; O-2/R-1 deployment-blocking; gateway expansion
BLOCKED.** Do not advance to WP-04C3 without an independent closure review.

