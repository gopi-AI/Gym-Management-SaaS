# WP-04C2-P1 exact monetary arithmetic — implementation and verification

## Scope

Authorized: V-01 test-only correction, genuine PostgreSQL baseline, CUR-15 promotion
(`decimal.js@10.6.0`, exact pin), bounded exact-arithmetic implementation, verification, local
commits. Not performed: push, merge, deployment, production/provider access, historical repair,
currency representation or enforcement, gateway conversion, database constraints, inventory/PT
remediation, WP-04C1A. Pilot and production remain **NO-GO**.

## Checkpoint

HEAD `0ee3478432cc23a398cc2469a63f588a2c76ab8c`, tree `62ebb111fcdc408d4c36fc9db87f3c5d46cd0c2e`,
branch `integration/continuation-20261201`, clean, policy `3c7a07a2` / WP-04D source `50587394` /
WP-04D evidence `e69f55bb` all ancestors, **61** migrations, **145** gate definitions, manifests
unchanged. Prospective five-worktree fingerprint captured before any scratch resource and equals
`460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`.

## V-01 (Gate 1)

Reproduced on the accepted source: **1 failed, 71 passed** in
`memberships.service.spec.ts`, failing only at line 288 (`lock: { mode: 'pessimistic_write' }`) while
the approved **WP-04D IN-07** source uses `for_no_key_update` (`memberships.service.ts:479`).
Correction touches that one expectation plus a three-line comment; every tenant, authorization and
lifecycle assertion is preserved. After: **72 passed, 72 total**. Genuine PostgreSQL invoice-numbering
regression on the corrected source: **36/36**. Test-only commit `0b5de90c`.

## Baseline (Gate 2, pre-implementation, real PostgreSQL)

`src/finance/services/monetary-precision.integration.spec.ts` encodes the approved CUR-12 policy.
Baseline: **2 failed, 7 passed**.

| Case | Baseline | Class |
| --- | --- | --- |
| P-01 (C-06) | `1.15 x 3.50` persisted **`4.02`**; `2.50 x 1.61` persisted `4.03` — same exact product | defect regression (failed) |
| P-02 (C-15) | `0.03` @ 50 % recorded applied `0.02` against net **`0.02`** | defect regression (failed) |
| P-03..P-05 | exclusive, inclusive and exempt tax already correct | preservation (passed) |
| P-06..P-08 | payment replay, Model A, refund, credit-note ceiling correct | preservation (passed) |
| P-09 | over-bound amount rejected by PostgreSQL `numeric(15,2)` overflow, not by validation | passed for the wrong reason |

## CUR-15 dependency (Gate 3)

`"decimal.js": "10.6.0"` (exact, no caret). Provenance `registry.npmjs.org`; integrity
`sha512-YpgQiITW3JXGntzdUmyUR1V812Hn8T1YVXhCu+wO3OpS4eU9l4YdD3qjyiKdV6mvV29zapkMeD390UVEf2lkUg==`;
MIT; **zero runtime dependencies**; no declared engine constraint; typed; zero GitHub advisories on
2026-12-07; already resolved transitively via `jest-environment-jsdom -> jsdom`. Promotion diff —
`package.json` +1 and `package-lock.json` root declaration +1 / `dev` flag −1, nothing else. npm also
rewrote the lockfile's root `name` to the worktree directory name; that unrelated line was
**reverted**. Dependency commit `5f81a1a4`.

## Implementation (Gate 4)

`src/finance/money.ts` (new) owns an isolated context `Decimal.clone({ precision: 40, rounding:
ROUND_HALF_UP, toExpNeg: -40, toExpPos: 40 })`, so no other module can change Finance rounding.
Precision is derived: widest supported intermediate is a 13-digit quantity times a 13-digit unit
price (26 integer + 4 fraction digits) and every division is non-terminating, so 40 leaves ≥10 guard
digits and the single boundary quantisation is decided by the true value.

Changed: `finance.constants.ts` (`toMoney`, new `toMoneyInput`, `sumMoney`, `computeLineTax`,
`computeInvoiceTotals`); `invoices.service.ts` (line total computed exactly once and reused for tax
and persistence; C-15 discount derivation; storage-bound assertions); `payments.service.ts`,
`refunds.service.ts`, `credit-notes.service.ts` (client amounts via `toMoneyInput`). Tests:
`money.spec.ts` (new, independent BigInt oracle) and `monetary-precision.integration.spec.ts` (new).
Gate additions: `fin-precision-01`, `fin-precision-02` (appended; the 145 originals untouched).
