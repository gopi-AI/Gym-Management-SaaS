# Package identifier correction and alias of record (2026-12-07)

The original roadmap identifiers remain authoritative. The monetary sub-packages proposed by
WP-04C2-D were written as **WP-04E…WP-04I**, which collided with identifiers already used by the
roadmap (in particular **WP-04E Renewal and cancellation reconciliation**). They are renamed as
follows. **No historical document is rewritten**; this file is the alias of record for the old IDs.

| Previously written | Correct identifier | Scope |
| --- | --- | --- |
| WP-04E-P (the monetary planning package) | **WP-04C2-P1 planning** | Read-only planning for exact monetary arithmetic |
| WP-04E (monetary) | **WP-04C2-P1** | Exact monetary arithmetic |
| WP-04F (monetary) | **WP-04C2-P2** | Immutable currency representation |
| WP-04G (monetary) | **WP-04C2-P3** | Currency validation and enforcement |
| WP-04H (monetary) | **WP-04C2-P4** | Provider-specific currency and amount conversion |
| WP-04I (monetary) | **WP-04C2-P5** | Historical compatibility and monetary database backstops |

Roadmap identifiers that are **not** repurposed and keep their original ownership:
WP-04C1A / WP-04C1B (payment identity protection and completion), **WP-04C3** (external payment
reconciliation), **WP-04E** (renewal and cancellation reconciliation), **WP-04F1** (credit-note and
refund integrity), **WP-04F2** (default payment-method integrity), **WP-04F3** (dunning and
collection eligibility).

## Non-duplication boundaries

- **WP-04C3** retains ownership of external payment reconciliation (settlement matching, provider
  dispute and reconciliation reporting). WP-04C2-P3/P4 cover **currency and amount correctness** of
  provider conversion and the refusal/quarantine of a mismatched outcome; they do not implement
  external reconciliation.
- **WP-04F1** retains ownership of the credit-note allocation redesign, including the cumulative
  allocation algorithm deferred from WP-04C2-D and risk **R-07** (unresolved). WP-04C2-P1 may only
  propose exact arithmetic **inside the existing allocation rule**; it may not introduce a new
  allocation policy.

## Historical references carrying the old identifiers

These documents are **left exactly as written** and are resolved by this alias:

| File | Line | Historical text |
| --- | --- | --- |
| `docs/EXECUTION-PLAN.md` | 9 | "Recommend a read-only WP-04E-P bounded arithmetic plan" |
| `docs/evidence/p003b1-permission-provisioning-20261204/owner-decisions.md` | 324 | "subject to WP-04E-P review" |
| same | 335 | CUR-12 row: "Subject to WP-04E-P review" |
| same | 351 | "A read-only WP-04E-P bounded arithmetic plan is the recommended next step" |

Every one of those references means **WP-04C2-P1 planning**. No other old monetary identifier
appears in committed documentation; the WP-04F…WP-04I monetary names existed only in the
WP-04C2-D review response and are aliased here for completeness.
