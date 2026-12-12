# WP-04C3 external settlement reconciliation checkpoint

Delivered input was `801cab0aa164c47816465160348d11ca953f3b2a`, tree
`861cd2952d931b11d215f2aa9e87725229d4cfe4`. CUR-14 authorizes evidence matching and
discrepancy detection. OD-C1B-01 assigns external reconciliation and financial
convergence to C3. The delivered C1B operation identity and request evidence are
the local reference. [Owner decisions](../p003b1-permission-provisioning-20261204/owner-decisions.md)

## Local scope

The [offline comparison command](../../../scripts/compare-settlement-evidence.ts)
reads a single JSON document from standard input. Run it from the repository root
with `node -r ts-node/register/transpile-only scripts/compare-settlement-evidence.ts`.

| Input | Normalized fields |
| --- | --- |
| `local` | Tenant `organizationId`, `paymentId`, already-attributed provider `objectId`, the stored payment `amount` as a decimal string and the immutable invoice `currency` |
| `request` | Frozen C1B `organizationId`, `paymentId`, `accountId`, `environment`, `amount` in provider minor units and provider `currency` |
| `observation` | Independently sourced `organizationId`, `paymentId`, `objectId`, `accountId`, `environment`, `status`, `amount`, `capturedAmount` in provider minor units and lowercase `currency` |

The comparator reuses exact P4 conversion, confirms coherence with the frozen
request and compares success facts, including full capture. It returns only a
status and reason or field names. Exit codes are 0 for matching facts, 1 for a
mismatch or incomplete evidence and 2 for unreadable input. A match establishes
equality of the supplied facts. Trust, source attribution and completeness of the
evidence set require independent proof. The command has no database, network or
financial write path and starts no reconciliation worker.

The targeted Jest command ran **34 tests with zero failures or skips**, including
the CLI entry point. Root typecheck, lint and the contracts build passed. The
independent reviewer returned **PASS for bounded local acceptance** after reviewing
the exact inputs and rerunning the same 34 cases with `--no-cache`. The accepted
SHA-256 values are `8caa0b479c61eb8960709b81865aa75304cde36abc89bc72f4cbc5385b500e1d`
for the command and `83a5b97dc4e7b118fbbe70af4dff22b6cd1c6bc9d7132d9e77b4070da9063`
for its spec. This checkpoint required no fresh PostgreSQL or provider execution.

R-1 gate 1 and the C1B gate 3 acceptance carry forward at `64b8e76e`. WP-04F2
delivery and WP-04F3 local verification carry forward at `33051d64`, WP-04F1
at `fd9ba437` and WP-04E at `53bf2b38`. All 67 migration files at entry, published
contracts and historical evidence are outside the change. The campaign's five
protected worktrees are checked across this integration with its existing recorder.

## Outstanding dependencies

| Dependency | Required to proceed |
| --- | --- |
| Actual provider evidence | Obtain authorized, attributable provider results for the frozen account, mode and object. Verify the evidence across immediate outcomes, retry observations and signed webhooks, including amount, currency, capture and coverage of duplicate, out-of-order and conflicting terminal observations. Provider outcome retrieval for O-2 remains the L-9 decision. |
| Owner decisions | Approve CUR-14 physical discrepancy storage and the operator resolution workflow, including retrieval and webhook attribution, duplicate and conflicting evidence adjudication, and auditable re-drive or compensation authority. The existing WP-04E observation serves post-cancellation settlement only. Provider dispute handling, operator reporting and gateway refunds need separate scope and decisions. |
| Production inventory | The O-2 custodian must supply an authoritative tenant-scoped inventory of historical, pending, ambiguous and in-flight obligations for classification and disposition, or an independently accepted zero-exposure disposition for an agreed scope. IN-10 requires historical invoice and counter inventory plus coordinated writer rollout and consistency-preserving recovery. |
| Operational ownership | Assign Finance Operations ownership, access, monitoring and a truthful escalation path for interrupted historical renewals (L-11). Prove incompatible writer exclusion (L-5), drain and recovery controls before deployment. |

WP-04C3 remains open for the runtime settlement checks, durable operator-visible
discrepancies and externally evidenced financial convergence. F-11 stays partial
and F-22 stays open beyond their delivered local facets. The separately gated
PI-14 raw-key reservation and C1B legacy evidence and retention decisions carry
forward. WP-04D IN-01 through IN-09 are verified locally. Its historical chain of
custody retains the recorded exception and **UNVERIFIED** disposition. The P5
historical constraints remain `NOT VALID`; validation or repair needs its own
authorization. [WP-04D evidence](../wp04d-invoice-numbering-20261206/README.md)
· [P5 limits](../wp04c2p5v1-20261208/README.md#j-remaining-blockers-and-the-smallest-corrective-authorisation)

## WP-02D status

WP-02D is closed for local Model A delivery under MC-01 through MC-12. The
delivered tree contains source `4949b74e` and the active-slot migration with its
original bytes. The accepted receipt records 44 active-slot cases, 37 lifecycle
cases and the 137-check HTTP gate. F-07 is remediated in that scope. The production
duplicate inventory, historical disposition, writer coordination and rollback
remain gated. WP-04D delivered the local counter and lock-order fix. WP-04E
delivered the local ML-08 cancellation path. [WP-02D evidence](../wp02d-membership-creation-20261206/README.md)
· [WP-04E closure](../wp04e-owner-20261213/README.md)

## Next local engineering task

The delivered plan identifies an R03 gap in real PostgreSQL coverage for PT
commission clawback and payout. The proposed WP-05 entry, subject to confirming
the roadmap mapping, is a focused P3-11/P3-12 synthetic PostgreSQL test of
cancellation versus payout, rollback, retry and tenant isolation under the
accepted Q15/Q16 rules. This can run independently of provider evidence.
[R03 and PT maturity](../../EXECUTION-PLAN.md#current-release-requirements)
· [Approved PT rules](../../phase3-scoping-plan.md#d-commission-payout--clawback)

Pilot and production remain **NO-GO**.
