# WP-04C3 bounded runtime settlement evidence gate

The isolated candidate is based on `9001ed51723c8d6fe05f2fb1a7bbb72af48082cd`.
It reuses the accepted offline comparator through a shared pure Finance
function and preserves the CLI interface.

| Channel | Observed evidence authority | Existing settlement authority |
| --- | --- | --- |
| Immediate response | PaymentIntent metadata, object, status, mode, amount, currency and amount received come from the authenticated SDK response. Account comes from the explicit response header. The frozen request supplies expected values. | A first response establishes an object link through its committed attempt and independently matching facts. |
| Already-authorized retry response | The same authenticated response and fields. | The retry worker uses the same dispatcher and already-authorized intent. The comparison creates no dispatch capability. |
| Signed webhook | The dispatcher re-reads the locked processing receipt from verified intake and derives observations from its payload. Tenant and payment come from provider metadata, and account and mode come from the event. | The signed object must be linked to the scoped payment's current C1B attempt. Caller-supplied facts cannot mint a success permit. |

The gate re-checks the scoped payment, invoice, binding, generation, frozen
request and financial eligibility under the existing lock order. Only the
exact outcome and transaction manager receive a single-use application
permit to settle. Direct success calls and the legacy retry helper cannot
obtain one by supplying a classification or a SQL-compatible observation.
P2 history and the accepted C1B definitive-decline rule retain their scope.
Known material conflicts use existing C1B observation flags and the webhook
inbox disposition. A signed same-ID conflict keeps the original payload
and acknowledgment, logs the existing alarm, and can mark the inbox row
when both receipts are attributable to the same terminal object.

## Local verification

The primary and independent suites each executed 48 cases with zero
failures or skips on separate PostgreSQL 16.15 environments after applying
all 67 migrations. The final replay receipts are from 14 December 2026. Its independent database
reader recorded financial rows, bindings, attempts, observations, outbox
events, and committed amounts. The first fixture trial failed because the
direct route fixture lacked its member service and the legacy fixture had
not set the historical provenance marker. The accepted primary execution
used corrected fixtures and a fresh database. An affected B1R-05 regression
also caught an extra observation on an already ambiguous operation. The
final candidate preserves that inbox-only disposition unless the new
evidence establishes a material attributable conflict. A supplemental
WP-04E fixture used hyphens in a synthetic PaymentIntent ID and was refused
by the same object validation. The fixture now returns a valid synthetic
object ID. This change is outside the mandatory replay's source graph.

Across the 48 fixtures, the primary run recorded 45 gateway calls,
45 HTTP-client invocations and 46 attempt rows. The additional attempt row
is the uncertain intent-commit control, with zero provider calls.
Successful cases persisted EUR 12.34 and one success event per payment.
Rollback and restart cases captured both the financial and dispatch state.
A late cancellation retained cancelled membership dates and produced one
OD-E01 Finance Operations observation.

[Executed inventory](raw/executed-cases.json) ·
[Primary persisted state](raw/primary-persisted-state.json) ·
[Primary Jest receipt](raw/primary-jest.json) ·
[Candidate manifest](raw/reviewed-inputs.sha256) ·
[Independent review](independent-review.md) ·
[Preservation](raw/preservation.txt) ·
[Selected regressions and build checks](raw/regression-results.txt)

For replay, use Node 24, the locked dependencies and a fresh loopback
PostgreSQL 16 database named `wp04c3_runtime_<letters>` with all 67 migrations.
Set the scratch `DB_*` settings, `RUN_DB_INTEGRATION=1` and
`C3_SCRATCH` to an owned directory. Run
`node_modules/.bin/jest --runInBand --runTestsByPath src/finance/services/runtime-settlement.integration.spec.ts`.
Require all 48 cases to execute and pass. The 116 focused tests, four
selected C1B regressions and six selected WP-04E regressions also passed,
along with typecheck, lint and the backend build. The SDK uses an in-process client
and the webhook harness generates local signatures.

## Remaining gates

The gate blocks conflicts visible in committed, attributable evidence at
the decision boundary. Direct response settlement reads the committed inbox
without locking raw intake rows in reverse order. A concurrent signed
receipt that commits after that read but before the financial transaction
commits can surface a later discrepancy. This design does not establish a
barrier for every receipt committed before financial commit. A response
lost before observation commit remains unavailable for local re-drive. The existing webhook marker records the
presence of a material same-ID conflict while retaining the first payload.
A separate conflicting payload and adjudication history are absent.
The published SQL predicates keep their existing protection. The full
provenance and monetary check is enforced by the application gate.

CUR-14 still requires approved durable operator-visible discrepancies,
evidence retention and access policy, auditable resolution, and separate
authority for re-drive or compensation. External verification must
establish actual provider account provenance and webhook namespace
behavior. Missing observed namespace fails closed. L-9 retrieval remains
undecided. O-2 historical and in-flight disposition, L-5 writer exclusion,
L-11 escalation, Finance Operations ownership and IN-10 coordinated rollout
and recovery remain deployment gates. Pilot and production remain NO-GO.
