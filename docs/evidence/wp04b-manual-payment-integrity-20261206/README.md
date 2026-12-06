# WP-04B manual payment and invoice state integrity

## Scope and decision record

WP-04B verifies the manual successive-payment and exercised manual invoice concurrency facets of F-11. The gateway settlement facet remains OPEN and F-11 overall remains PARTIAL. F-22 remains OPEN and ML-08 remains unresolved. The recorded payment and release policies remain in force. Pilot and production remain **NO-GO**.

The accepted starting evidence was `42204355d85dd5b29aa2f996c3b9b0a2cb1f08c9`, tree `0b74e0aaf5978afd22187811bebefadf766dfc4d`, directly after accepted source `afb1384f02a2f1a44d502729e02b5a4647b2fe1b`, tree `9ea8fae055a53f53a17a0b0eb7b8c0882707e6f6`. The campaign branch was clean. All five protected worktrees matched the established reference, including tracked, staged and untracked contents. The separate policy checkpoint records MP-01 through MP-10. All 61 published migration files match their accepted hashes and production dependencies and permissions carry forward. [Owner decisions](../p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04b-manual-payment-owner-decisions-on-6-december-2026) · [Source checkpoint](raw/checkpoint.txt)

## Genuine baseline reproduction

The genuine accepted application source ran against an isolated PostgreSQL database with synthetic invoice, organization, member, branch, identity and payments. The test uses different generated keys for each new financial recording.

| Operation on the 100.00 invoice | Invoice status | Succeeded payments | Outstanding | PaymentSucceeded events | Paid timestamp |
| --- | --- | ---: | ---: | ---: | --- |
| Created and issued | sent | 0 | 100.00 | 0 | null |
| First payment of 20.00 | partially_paid | 1 | 80.00 | 1 | null |
| Next payment of 25.00 | partially_paid | 1 | 80.00 | 1 | null |
| Final payment of 80.00 | paid | 2 | 0.00 | 2 | settlement wall clock |

The 25.00 recording received HTTP-status exception 400, “Invalid invoice transition from 'partially_paid' to 'partially_paid'”. The independent post-transaction snapshot matched the preceding state exactly. The original supplied payment date and last-attempt timestamp matched. The invoice became paid only after the final successful payment. [Runtime reproduction](raw/baseline-reproduction.txt)

## Implementation and protected transaction

- The manual path keeps its existing organization/ownership resolution and matching replay before the new-payment guards. New payments still require an organization-scoped invoice lock and payable state, and the same transaction reads succeeded payments and issued credits before checking the outstanding ceiling.
- After inserting the succeeded payment, the helper recomputes the credit-adjusted balance with the same manager. Only the explicitly manual call accepts `partially_paid` remaining `partially_paid`. The common state table, gateway call behavior and existing validation, error and persistence paths retain their contracts. No arbitrary same-state transition was added.
- New payments continue to use the supplied or defaulted payment date and initialize `last_attempt_at` to the same time, with zero retry count. Invoice `paid_at` remains null in partial settlement. Full settlement sets the existing timestamp or uses the settlement clock. Tests check these against persisted rows and existing API-derived balances.
- Payment, invoice update and its `PaymentSucceeded.v1` event share the transaction. The event retains envelope organization, invoice correlation, absent causation, and payment ID, invoice ID, amount, method and date payload. The payment inherits the invoice’s member and branch.
- The published Model A formula stays gross less succeeded payments and issued gross credits, floored at zero. Manual refunds remain separate. A valid credit after a paid invoice still succeeds; a credit issued before a waiting payment changes its authoritative ceiling.

The source change touches only `payments.service.ts`. The regression harness and two appended HTTP checks exercise the behavior through existing entry points. [Candidate PostgreSQL output](raw/manual-results.txt)

## Verification and defect detection

Independent PostgreSQL readers verified subsequent partials, credit-adjusted settlement, first-payment settlement, matching replay without effects, outstanding and excess boundaries, draft/paid/void and credit denials, retained timestamps and ownership. Both competing orders were exercised where results differ. The test observes a real blocked invoice lock before releasing the first transaction and checks visibility independently.

The rollback matrix injected failures in payment insertion, invoice update, outbox insertion, and a deferred trigger after outbox insertion. Each denied transaction left the prior committed snapshot intact, and a later eligible request using the same key succeeded. A waiting full payment also succeeded after a competing partial rolled back. The gateway fixture used a stored pending row and a local outcome. It retained the existing rejection for an unchanged partial gateway state.

The first baseline harness run stopped at a missing test branch-repository provider. The fixture was corrected before runtime reproduction. The first compiled gate attempt stopped at a missing scratch bcrypt binding. The existing binding was copied into the isolated install and verified before the gate retry. The prior WP-02A five-second timeout evidence remains unresolved. This run uses the previously reported 20-second limit. [Commands, exits, durations and skip counts](raw/verification.txt) · [Behavioral controls](raw/behavioral-controls.txt)

## Compiled HTTP gate

All 141 accepted check definitions and ordering match the baseline byte for byte. The two additions use the production routes and bounded synthetic calls.

| Check | Verified behavior |
| --- | --- |
| `fin-manual-01` | Four distinct successful recordings produce three partial states and final paid state. Remaining balance is 80.00, 55.00, 40.00, then 0.00. Four payments and four matching events commit. |
| `fin-manual-02` | Excess, zero, negative, excess precision, and draft return 400. Foreign invoice returns 404, deactivated-session credentials return 401, and missing finance permission returns 403. Payment, invoice, credit and success-event effects stay unchanged. The temporary scratch permission removal is restored in the fixture. |

The compiled run used scratch PostgreSQL with independently verified identity, dedicated empty Redis DB 15, and loopback listeners. The baseline resources remained separate. [HTTP results](raw/http-results.json) · [Gate inventory](raw/gate-inventory.tsv) · [Isolation](raw/isolation.txt)

## Facet disposition and release implications

| Scope | Disposition |
| --- | --- |
| F-11 manual successive payment, manual concurrency, credit/void serialization and atomic publication | Remediated in the verified local candidate. |
| F-11 gateway settlement | OPEN. Gateway finalization still uses the shipped transition validator and separate locking. F-11 overall remains PARTIAL. |
| F-22 identity, replay and provider risk | OPEN. Matching local sequential replay passed. Cross-invoice matching, conflicting payloads, global-key mismatch, concurrent replay response and provider initiation remain separate. |
| ML-08 and other finance | Renewal reconciliation unresolved. Currency compatibility is a prerequisite for expanded gateway acceptance. Invoice counter, arithmetic, adjustment and dunning decisions retain separate scope. |
| Release decisions | The bounded transactional and HTTP checks passed. Campaign API and transactional integrity remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. F-21d, F-32, F-38 and F-46 remain OPEN. |

A rejected historical local recording is evidence of a missing local commit. It gives no evidence by itself about whether staff collected funds externally. Later authorized reconciliation should compare original request identity, invoice, administrative records and independently verified payment evidence. Preserve original identities and history. Historical repairs and replay require approval.

For rollout, coordinate manual payment writers so an older instance cannot return the old result for a valid new partial during the switch. Code rollback would restore that rejection. If rollback requires incompatible writers, pause the affected route and use a compatible forward correction. Restore invoice, payment and outbox consistently and reconcile any already-observed events before replay. The owner decisions, outstanding grant dispositions and OD-06 retries remain unchanged.

Recommend separately assessing the exact migration and contract for **WP-04C1 local payment identity and request binding**. WP-04B authorizes local implementation and verification only.

## Measured regression results

| Suite | Outcome |
| --- | --- |
| Manual settlement on real PostgreSQL | 30 passed |
| Finance, including the real webhook lease suite and an overlapping manual suite run | 23 suites and 290 passed |
| Renewal, discount selection, and expiry worker | 13 passed |
| WP-02D active-slot and WP-02C lifecycle | 44 and 37 passed |
| WP-02E conversion and member service | 60 passed |
| WP-02B atomic publication | 36 passed, with a single writer connection |
| WP-02A loyalty | 90 passed with the previously documented 20-second case limit |
| Authorization, ownership, and lifecycle | 64 passed |
| Outbox and inbox | 32 passed |
| Source and compiled migration-loader fitness | 11 passed |
| Root typecheck, root lint, contracts build, compiled backend build, production permission catalog | Passed |
| Compiled HTTP API gate | 143 passed, zero failures, zero skips |

Test group counts overlap. The ledger and financial reporting checks ran within the complete Finance suite. The initial repaired HTTP run overlapped the end of a regression during a resumed session. The gate owned Redis DB 15 during the overlapping postcheck. WP-02B and the blocked follow-on suites were subsequently run serially. [Verification log index](raw/verification.txt) · [Queue diagnostic](raw/queue-diagnostic.txt)

## Behavioral control outcomes

All seven source variants typechecked and failed the intended selected behavioral assertion. Five paired tests passed on pristine source. Tested variants were restored by byte comparison. Case selection accounts for the reported control skips.

| Isolated variant | Observed defect |
| --- | --- |
| Rejected legitimate manual partial-to-partial | The second payment reported the original transition error. |
| Omitted issued credits from the payable ceiling | Payment waiting behind a committed credit was accepted above the adjusted receivable. |
| Removed the invoice row lock | The independent PostgreSQL lock observation detected the missing waiting invoice lock. |
| Marked an open receivable paid | The first partial reported paid despite a positive receivable. |
| Removed the excess guard | A payment above invoice amount was accepted. |
| Read succeeded-payment totals outside the transaction | Exact full settlement remained partially paid because the read missed the uncommitted payment. |
| Persisted the event with an ambient repository | The independent observer saw PaymentSucceeded before the payment transaction committed. |

[Behavioral output](raw/behavioral-controls.txt) · [Variant hashes](raw/control-source-hashes.txt)
