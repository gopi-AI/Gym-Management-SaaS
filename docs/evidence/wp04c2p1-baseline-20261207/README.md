# WP-04C2-P1 baseline verification and precision preflight

## Scope and authority

Authorized: read-only source and contract inspection, dependency metadata assessment, prospective
protected-worktree fingerprint capture, local baseline verification against the accepted source, and
temporary baseline tests confined to an isolated owned scratch environment. **Not** authorized and
**not** performed: candidate implementation, dependency installation, source/test modification in the
campaign worktree, database or provider access, historical repair, rollout or deployment.

Pilot and production remain **NO-GO**. Package identifiers follow
[the alias of record](raw/package-renaming.md): this package is **WP-04C2-P1** (previously written
"WP-04E-P"). This baseline package is **WP-04C2-P1 planning and verification**, not implementation.

## Starting checkpoint

[Full command log](raw/checkpoint.txt). HEAD `3c7a07a2136ccb06d39f3c133a8041f4e449fecd`, tree
`ef5c7f563ea066bbfd69ae6f726624f4c01feef7`, parent `e69f55bb…`, branch
`integration/continuation-20261201`, worktree clean, accepted WP-04D source `50587394…` present,
**61** published migration files whose hashes all match the recorded baseline, **145** HTTP gate
definitions, dependency manifests and lockfiles unchanged. **No discrepancy.**

## Prospective preservation baseline — and a material finding

Captured with the repository's own committed recorder
([preservation-recorder.py.txt](raw/preservation-recorder.py.txt), SHA-256
`70cf9c3a803ca072bdc4b3af9b3905364e51142d30d281b879e077614162df60`, taken unchanged from
`docs/evidence/p003-migration-replay-20261204/raw/preservation-method.py.txt`), run with
`GIT_OPTIONAL_LOCKS=0` over the five protected worktrees. **Privacy review before use:** the recorder
emits only commit identities and SHA-256 digests — no file contents, no paths beyond a count, no
secrets. It was run exactly as committed, so the method identity is preserved.

| Protected worktree | HEAD | Tree | Status digest | Untracked |
| --- | --- | --- | --- | ---: |
| Gym-Management-SaaS | `ccc5bccb` | `3445cd05` | `30e97eb6…` | 49 |
| gym-saas-campaign-frontend-cache | `9420f23d` | `c98b5dbf` | `d177f7f0…` | 0 |
| gym-saas-campaign-p006-20261201 | `456dac04` | `59424256` | `61ceae41…` | 3 |
| gym-saas-def-26-implementation | `afc6bf7b` | `a504262f` | `ac4dcecb…` | 2 |
| gym-saas-def-26-organization-deactivation | `900cfacb` | `d7128beb` | `e3b0c442…` (empty) | 0 |

**The captured artifact's SHA-256 is
`460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — byte-identical to the digest
recorded in the WP-04D evidence for the artifact that could not be recovered.**

This is reported precisely, and it is **not** a substitution of a new fingerprint for historical
evidence:

- The **historical artifact file remains unrecovered**. The WP-04D evidence-retention exception stays
  open, and the historical verification status stays **UNVERIFIED**.
- What is now established is that a fresh capture of the current state of the five worktrees
  reproduces **exactly** the content whose digest WP-04D recorded. A SHA-256 collision is not a
  credible explanation for a 2,842-byte JSON document.
- Independently, every one of those five worktrees is at the same commit identity as the committed
  WP-02B (2026-12-05) record, so the state has been stable across WP-04B, WP-04D and today.
- Therefore the *content* of the WP-04D preservation claim is now corroborated to hash equality; the
  *chain of custody of the file* is what remains unproven. Those two statements are kept separate and
  the historical disposition is not upgraded.
- Content identity of uncommitted work is still not asserted beyond the digests themselves, and the
  recorder's `untracked_files` field carries a known off-by-one (`len(entries) - 1`, dropping the
  trailing empty element of `-z` output) that is preserved for comparability rather than corrected.

Before/after artifacts are identical (`diff` empty):

| Artifact | SHA-256 |
| --- | --- |
| `raw/preservation-before.json` | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| `raw/preservation-after.json` | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |

## Baseline method

An **archive of the accepted source** was made (`tar`, excluding `node_modules`, `.git`, `dist`,
`coverage`) and the campaign install's `node_modules` was symlinked into it, so dependency resolution
is the campaign's existing tree and no install occurred. The characterization harness
([baseline-harness.spec.ts.txt](raw/baseline-harness.spec.ts.txt)) was added **to the archive only**;
the campaign worktree was never written to. `src/finance/finance.constants.ts` in the archive hashes
to `2799300812b5…`, identical to the campaign copy.

The harness **predetermines nothing**: it records observed values and asserts only universal
invariants (2dp string shape, `net + tax = gross`, and an integer proof that both products are the
same exact decimal). Run result: **16 passed, 16 total**, exit 0
([run log](raw/baseline-harness-run.txt)). Full observations:
[baseline-observations.json](raw/baseline-observations.json) (SHA-256 `6b6fe809…`).

## Baseline characterization results

Observed on the accepted source; the "policy" column is the approved CUR-12 expectation.

| Case | Observed on accepted source | CUR-12 expectation | Classification |
| --- | --- | --- | --- |
| C1 `1.15 × 3.50` | raw `4.0249999999999995`; persisted line total **`4.02`** | `4.03` | **Defect regression** — baseline fails |
| C2 `2.50 × 1.61` | raw `4.025`; persisted line total **`4.03`** | `4.03` | **Preservation regression** — baseline passes |
| C3 cross-case determinism | `4.02` vs `4.03`, `equal = false`, while both exact products are `40250` (integer proof) | both `4.03` | **Defect regression** — identical exact values persist differently |
| C4 `0.03` @ 50% discount | applied discount `0.02`, net line `0.02`, **applied + net = `0.04` against a `0.03` price** | applied `0.02`, net `0.01` | **Defect regression** — internal inconsistency: recorded discount plus billed line exceeds the pre-discount price by one cent |
| C5 three `0.05` @ 10% exclusive | per-line tax `0.01` each; header `tax 0.03`, `total 0.18` (aggregate alternative would give `0.02`) | `tax 0.03`, `gross 0.18` | **Preservation regression** — baseline already correct; **not** a defect |
| C6 inclusive `0.05` @ 18% | `net 0.04`, `tax 0.01`, `gross 0.05` | same | **Preservation regression** |
| C7 half-cent ties | `0.005 → 0.01 / -0.005 → 0.00`; `2.675 → 2.68 / -2.675 → -2.67` (**2 of 5 asymmetric**); `1.005 → 1.00`, `0.145 → 0.14` (symmetric but below half-away-from-zero) | symmetric, half away from zero | **Defect regression** at the helper; reachable **financial** impact remains unproven |
| C8 ten × `9999999999999.99` | **`sumMoney` = `99999999999999.91`** | `99999999999999.90` | **Defect regression** — aggregate off by **+0.01** |
| C9 non-finite / malformed input | `NaN`, `±Infinity`, `'abc'`, `''`, `undefined`, `null` all → **`0.00`** | explicit refusal | **Defect regression** |
| C10 amount overflow | `10000000000000.00` accepted silently; far-over returns **`1e+24`**, a non-canonical money string | explicit refusal; canonical 2dp | **Defect regression** (no bound; output shape violated) |
| C11 numeric input canonicalization | `JSON.parse('1.15')` → `String` = `"1.15"` (round-trip true); `4.025` likewise; **but `0.1+0.2` → `"0.30000000000000004"`** | — | **Characterization** — supports refusing any blanket claim that `String(number)` recovers the original literal |
| C12 Model A balance | `118.00 − 40.00 − 18.00 = 60.00`; floors at `0.00` for over-credit and over-pay; refunds are not an input | unchanged | **Preservation regression** — all pass |
| C13 existing credit-note allocation | `33.33@18/118 → 28.25/5.08`; `18.00 → 15.25/2.75`; **`0.01@0.50/1.00 → net 0.00 / tax 0.01`** versus **`0.01@18/118 → net 0.01 / tax 0.00`**; all sum to gross | unchanged | **Characterization** — measured evidence for unresolved **R-07** |
| C14 historical-credit counterexample | four `0.01` credits on a `1.00/0.50` invoice each allocate `tax 0.01` → cumulative `0.04/0.04`; cumulative target `0.03`; **delta `-0.01`** | — | **Design characterization** — the owner's counterexample is reproduced exactly from the application's own allocation output; the cumulative algorithm is correctly rejected |

## Suite-level baseline, and a pre-existing red test on the accepted checkpoint

Existing suites under `src/finance` and `src/memberships` were run in the archive
([suite-baseline.txt](raw/suite-baseline.txt), SHA-256 `66f02ce4…`):

```
Test Suites: 1 failed, 8 skipped, 31 passed, 32 of 40 total
Tests:       1 failed, 183 skipped, 430 passed, 614 total
```

The 8 skipped suites / 183 skipped tests are the `RUN_DB_INTEGRATION`-gated specs; no database was
contacted and they are recorded as **skipped**, not passed.

**The single failure is pre-existing and is not a monetary defect:**

- `MembershipsService › renew (P3-09) › scopes the target membership to the authorized organization
  and extends only after a succeeded payment`
- `src/memberships/services/memberships.service.spec.ts:288` asserts
  `lock: { mode: 'pessimistic_write' }` for the renewal-preparation read.
- `src/memberships/services/memberships.service.ts:479` uses
  `lock: { mode: 'for_no_key_update' }` — the approved **WP-04D IN-07** change.
- The WP-04D changeset lists `src/memberships/services/memberships.service.ts` but **not** its spec,
  so the pre-existing assertion was never updated; line 1043 of the same file still carries a comment
  saying `renewOne` "already uses `pessimistic_write`".

Recorded consequences: the accepted campaign checkpoint is **not** test-green for the memberships
suite; the campaign's reported regression runs covered `src/finance` and targeted renewal/lifecycle
subsets, which do not include this spec; and any future candidate verification must either exclude
this spec by name or be preceded by a separately authorized correction. **No correction was made.**

## Findings register changes

| ID | Change in this package |
| --- | --- |
| C-06 | Upgraded from arithmetic-expression result to **genuine compiled-application result** (C1/C2/C3). |
| C-07 | Measured: 2 of 5 half-cent ties **asymmetric**; 2 of 5 symmetric but below half-away-from-zero. Reachable financial impact still unproven. |
| R-01 | Upgraded from inferred to **measured**: `sumMoney` over ten maximum-value amounts is wrong by +0.01. |
| R-05 | Measured: every non-finite and malformed input coerces to `0.00`. |
| R-04 | Measured: no bound enforced, and `toMoney` can emit exponential notation (`1e+24`). |
| **C-15 (new)** | **Membership discount path inconsistency:** on `price 0.03` at 50 %, applied discount `0.02` plus billed net `0.02` exceeds the pre-discount price by one cent. Distinct from C-06; this is an internal accounting inconsistency. |
| **V-01 (new)** | **Pre-existing red unit test** on the accepted checkpoint (WP-04D IN-07 without its spec update). Verification-integrity finding, not a financial one. |
| R-07 | Unchanged, still **unresolved**; C13/C14 supply measured evidence. |
| C-13 / Model A / MP-06 | Unchanged; C12 confirms the derived balance and its floor at zero. |

## Cleanup and preservation after the work

The 137 MB archive was removed; the campaign worktree was never written to and stayed clean
throughout. **No container was created, started or stopped** — the pre-existing `gym-postgres` and
`gym-redis` were untouched (`Up 2 hours` before and after). No database, Redis instance or payment
provider account was contacted. No dependency was installed and no manifest or lockfile was modified.
Final fingerprints equal the prospective baseline (`diff` empty,
[preservation-after.json](raw/preservation-after.json)); 61 migration hashes and 145 gate definitions
re-verified after cleanup.

## Evidence index

| File | SHA-256 |
| --- | --- |
| `raw/preservation-before.json` | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| `raw/preservation-after.json` | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| `raw/preservation-recorder.py.txt` | `70cf9c3a803ca072bdc4b3af9b3905364e51142d30d281b879e077614162df60` |
| `raw/baseline-observations.json` | `6b6fe8099a5227010bd3d21a84be0c106702f236fae88a9b2bbc83b64a096e4a` |
| `raw/baseline-harness.spec.ts.txt` | `6af7950e3b93ce474837dc59809531c32bec809b9f9c81f62de38b55117e12ba` |
| `raw/baseline-harness-run.txt` | `3786b6b09172216cd164a9c7a31e995ebfa8022eb08597dbea824959e0f928b5` |
| `raw/suite-baseline.txt` | `66f02ce4e107237313ab53c45a5c184969ad458cda934b5c9c6510efbfd14894` |

## Disposition

Baseline verification is complete for the accepted source. Nine cases are **defect regressions** with
measured baseline failures (C1, C3, C4, C7, C8, C9, C10 and, through the helper, the tie class); three
are **preservation regressions** that must keep passing (C2, C5, C6, C12); two are **characterizations**
(C11, C13) and one is a **design characterization** (C14). C-15 and V-01 are newly recorded. No
candidate code was written and no dependency was installed.

F-22 remains OPEN. F-11 remains PARTIAL. ML-08 unresolved. WP-04C1A deferred. F-21d, F-32, F-38, F-46
OPEN. R-07 unresolved. Inventory and PT-wide monetary remediation deferred. The earlier loyalty
timeout remains an integrated verification concern. Gateway expansion BLOCKED. Pilot and production
remain **NO-GO**.

