# WP-04C2-P1-C2 — gate fitness, computed-overflow classification and final closure

Bounded correction package on the V2 candidate. Two permanent changes were
authorized and made: the **F-V1 test-only** gate-fitness correction and the
**R-04 client-attributable computed-overflow** correction in Finance. Everything
else here is verification and evidence.

| Stage | Scope | State |
| --- | --- | --- |
| A | Checkpoint, ancestry, preservation before-state | **COMPLETE** |
| B | F-V1 reproduction, grammar validation, correction | **COMPLETE** |
| C | R-04 before/after over real HTTP + behavioural control | **COMPLETE** |
| D | Full mandatory verification on the final candidate | **COMPLETE** |
| E | Skip reconciliation (461 identities) | **COMPLETE** |
| F | Compiled 147-check gate | **PASS 147/0/0** |
| G | Cleanup, preservation after/post-commit | **COMPLETE** |

## A. Executive disposition (short form)

- **F-V1 is fixed** (`0965ca2a`): the gate-fitness spec now expresses the
  identifier grammar the 147 definitions actually use, and is stricter than a
  permissive rewrite — 15/15 CLI tests pass, including representative valid and
  invalid identifiers.
- **R-04's client-attributable computed overflow is now HTTP 400** (`81c16038`)
  with zero counter/invoice/line/discount/tax/outbox writes; the direct-operand
  case keeps its 400, the maximum representable amount still persists exactly, and
  a configuration-induced header overflow deliberately stays a server integrity
  failure (HTTP 500).
- **Full suite: 1778 passed, 0 failed, 461 skipped** (was 1772/1/461).
- **Compiled HTTP gate: 147 passed, 0 failed, 0 skipped.**
- **All 461 previously skipped tests are reconciled** to a documented successful
  execution against the final candidate — including four suites that no earlier
  stage had ever executed (43 tests), which this package ran for the first time.
- **WP-04C2-P1 can be recommended for bounded closure**; see section Q for the two
  residual facets that keep R-04 PARTIAL and the standing items that stay open.

## B. Checkpoint and preservation (MEASURED)

`raw/` (checkpoint captured before any change)

- Branch `integration/continuation-20261201`, worktree **clean**.
- HEAD `66a1edca06fb44569188605df71b5ca9458478af`, tree
  `bdd6651226b674551405a6d1f0fe18632fd4b58a` — the expected prefixes.
- `bb0f7b0c` (C1) is an **ancestor**; the seven V2 evidence checkpoints are the
  seven commits `f49d4e9b … 66a1edca` on top of it.
- **61/61** migration hashes match the recorded baseline; **147** gate
  definitions with **147 unique** identifiers, in order, byte-for-byte unchanged
  (`scripts/api-gate.js` untouched by this package); `"decimal.js": "10.6.0"`
  exact; manifests, lockfile, contracts, permissions and configuration identical
  to `bb0f7b0c`.
- Prospective before-state fingerprint
  `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — matches the
  expected value exactly.

## C. F-V1 — provenance, reproduction, grammar and correction (MEASURED)

`raw/f1-reproduce.txt`, `raw/f1-corrected.txt`

**Reproduction against the accepted source** (`66a1edca`, before any change):

```
✕ lists the check inventory without touching a database
  Expected pattern: /^(?:[a-z]+|auth-f47|wh-sec01)-\d+$/
  Received string:  "crm-pub-01"
  at scripts/api-gate.spec.ts:111:25
Tests: 1 failed, 13 passed, 14 total
```

**Provenance** — unchanged from the V2 finding and re-verified here:
`crm-pub-01` entered `scripts/api-gate.js` in `9b8c7e9a`; the pattern was last
changed in `38241187`; **both are ancestors of `b6a05ca3`**, and C1/C2 touch
nothing under `scripts/` except this spec. The failure is **pre-existing**, not a
C1/C2 regression. The 23 rejected identifiers were listed in V2
(`raw/` of the V2 package) and are all of the hyphenated form
`crm-pub-*`, `inv-pub-01`, `membership-life-*`, `membership-enroll-*`,
`crm-conversion-*`, `fin-manual-*`, `fin-number-*`, `fin-precision-*`.

**Intended convention, expressed exactly.** The correction introduces one named
constant and applies it where the old literal was:

```ts
const CHECK_ID = /^[a-z]+(?:-[a-z0-9]+)*-\d+$/;
```

A lower-case prefix of one or more hyphen-separated `[a-z0-9]+` words, then the
numeric sequence. It is **not** a permissive rewrite: uppercase, underscores, a
missing/doubled/trailing separator, a leading digit and a non-numeric suffix are
all still rejected. The `<id>` uniqueness assertion is untouched, every existing
fitness assertion (uniqueness, `wh-06`/`wh-07` presence, per-group coverage
floors, `auth-f47-04..06` presence) is untouched, and `scripts/api-gate.js` — the
147 definitions and their order — is untouched (`git diff -- scripts/api-gate.js`
is empty).

**Added coverage (directly related, authorized):** one test that pins
representative **valid** identifiers (14, one per prefix shape, including every
previously rejected family) and representative **invalid** ones (12). Result:
**15 passed, 15 total, EXIT=0**.

## D. R-04 — before/after over the real application (MEASURED)

`raw/r04-before-gate.txt`, `raw/r04-after-gate.txt`, `raw/r04-*.cmd`

The same controlled fixture as V2 (compiled app, seeded org/member/branch, the
three diagnostic probes), run against the **unmodified** candidate and then the
**corrected** one:

| Probe | Request | Before (`66a1edca`) | After (`81c16038`) |
| --- | --- | --- | --- |
| `r04-probe-01` | `unit_price = 10000000000000` | 400 | **400** (unchanged) |
| `r04-probe-02` | `quantity = unit_price = 9999999999999.99` | **500** | **400** `invoice subtotal exceeds the maximum supported amount` |
| `r04-probe-03` | `quantity = 1`, `unit_price = 9999999999999.99` | 201/200, exact | **201/200, exact** (unchanged) |

Every rejected probe reports `invoices 9->9`, `counters 1->1` and
`outbox 27->27`: **no invoice-number counter change, no invoice row, no line row,
no discount row, no tax row and no financial outbox event**, before or after.
The 35 checks in the `seed` + `finance` groups pass in both runs.

**The correction (smallest compatible change, two files + two specs).**

- `src/finance/money.ts` — one new classifier beside the existing backstop:
  `assertClientPersistable(value, field)` throws `MoneyInputError` (client class)
  for a value exceeding `numeric(15,2)`. `assertPersistable` is **unchanged** and
  remains the server-integrity backstop.
- `src/finance/services/invoices.service.ts` (`create()` only) — the existing
  pre-write validation loop now also computes each line's own persisted amount
  (`round2(quantity x unit_price)`, exactly the value `persistInvoice` stores) and
  its running sum, and classifies an overflow of either as `MoneyInputError`,
  which the path already maps to `BadRequestException`. It runs **before the
  transaction opens**, so a refused request cannot allocate a number or emit an
  event.
- No rounding change, no arithmetic-result change, no schema/migration change, no
  DTO change, no database-constraint change, no public response-shape change, and
  no new input restriction (the exact bound is still accepted — probe-03).

**Why the classification is narrow, not universal.** `persistInvoice` keeps
`assertPersistable` on `subtotal`, `tax_amount` and `total_amount`. A header total
pushed over the bound by the organization's **tax configuration** is therefore
still `MoneyIntegrityError` → HTTP 500, proven by the new unit test
*"keeps a configuration-induced header overflow as a server integrity failure"*.

## E. HTTP classification and rollback evidence (MEASURED)

| Facet | Measurement |
| --- | --- |
| maximum valid input persists exactly | probe-03: 201, line and total `9999999999999.99`; unit test asserts `subtotal`/`total_amount` |
| direct unrepresentable input | probe-01: **400** `unit_price exceeds the maximum supported amount` |
| client-attributable computed overflow | probe-02 after: **400** `invoice subtotal exceeds the maximum supported amount` |
| invalid internal financial data keeps server class | unit test: `assertPersistable` still throws `MoneyIntegrityError`; `outstandingBalance('not-money',…)` still throws (existing suite) |
| reporting aggregates still supported | read paths use `sumMoneyValues`/`canonical` with no bound; the 10 x `numeric(15,2)` aggregate (10x maximum) still passes in `money.spec.ts` |
| rollback on every rejected invoice | counters, invoices, lines, discounts, tax and outbox counts identical before/after each probe |

Locks, tenant boundaries, state transitions and idempotency are untouched: the
check runs before the transaction, so nothing inside the transactional path moved.

## F. Arithmetic precision proof — final disposition (ACCEPTED, not re-run)

No new oracle campaign was run, per §7. The retained V2 proof is sufficient and
is re-examined for the distinction the owner asked for:

- **Observed corpus minimum (empirical).** Over 500 sampled credit-note rationals
the measured minimum distance from the exact value to a half-cent tie was
`2.210e-7` cents (V2 `raw/arithmetic-oracle-rerun.txt`). That is a *sample
statistic*, not a bound.
- **Mathematical lower bound (analytic).** Every operation under verification is
rational `n/d` with `|n| <= 1e30` in cent^2 and `d <= 1e15` in cents (2 dp
operands, 13 integer digits, `numeric(15,2)`). A half-cent tie is `m/2`, so the
distance from a non-tie to it is at least `1/(2d) >= 5e-16` cents. The 40
significant-digit context bounds the division error at `5e-25` cents. The nearest
possible tie is therefore ~9 orders of magnitude further away than the worst
intermediate error, so the single quantisation in `round2` is decided by the true
value for every supported operation — not merely for the sampled ones.
- **Bounds confirmed from source and persistence**: quantity and unit price are
2 dp with at most 13 integer digits (`InvoiceLineItemDto` + `numeric(15,2)`); tax
rates are `numeric(5,2)`; credit-note inputs are the persisted 2 dp invoice
columns. Products need at most 30 significant digits, which the 40-digit context
holds exactly.
- `decimal.js` is unchanged (10.6.0) and no second arithmetic implementation was
introduced. **No deficiency found; nothing to correct.**

## G. Targeted regression and behavioural control (MEASURED)

`raw/unit-targeted.txt`, `raw/unit-control-*.txt`, `raw/control-*.txt`

- Targeted specs (`money.spec.ts` + `invoices.service.spec.ts`): **45 passed,
  45 total, EXIT=0**, including the five new assertions (1 money classification,
  3 invoice-service, 1 gate grammar in the other file).
- **Behavioural control (unit, the detecting assertion):** mutant = the computed
  check reverted to the server class (`assertPersistable`) in the isolated copy.
  `sha256` before `ab2627d0…`, mutant `f15534f0…`, restored `ab2627d0…`
  (**matches**), typecheck `EXIT=0`, **mutant assertion `EXIT=1`**, restored
  assertion `EXIT=0` → killed by assertion.
- **Behavioural control (HTTP, corroborating):** the same mutant over the compiled
  app returns `status=500` for `r04-probe-02` while the restored candidate returns
  `400`; source hashes match after restore (`raw/control-runner.txt`).

## H. Complete mandatory verification inventory on the final candidate

All runs below executed against the **final** candidate (`81c16038`). One jest
process at a time, one dedicated scratch database per suite, documented
`--testTimeout=18000` (20000 for loyalty). `raw/pg-runner.txt`, `raw/e2-runner.txt`.

| Suite | Result | Exit |
| --- | --- | --- |
| Monetary precision P-01…P-09 | 9 passed, 9 total | 0 |
| Invoice numbering | 36 passed, 36 total | 0 |
| WP-04B manual settlement / replay / ceilings | 30 passed, 30 total | 0 |
| Finance webhook-event lease | 21 passed, 21 total | 0 |
| Renewal + discount selection + expiry worker | 13 passed, 13 total | 0 |
| WP-02D active slot | 44 passed, 44 total | 0 |
| WP-02C lifecycle | 37 passed, 37 total | 0 |
| Membership extend / transfer | 7 passed, 7 total | 0 |
| WP-02E CRM conversion + member service unit | 60 passed, 60 total | 0 |
| WP-02B transactional publication | 36 passed, 36 total | 0 |
| WP-02A loyalty integrity | 90 passed, 90 total | 0 |
| Outbox + inbox | 32 passed, 32 total | 0 |
| Authorization, ownership, tenant context | 64 passed, 64 total | 0 |
| Tenant isolation (tenancy, inventory, members, identity) | 73 passed, 73 total | 0 |
| C-15 worker path (isolated copy, corrected source) | 2 passed, 2 total | 0 |
| **diet** meal templates + diet tab (never run before) | 27 passed, 27 total | 0 |
| **DEF-15** auth cache-hang (never run before) | 9 passed, 9 total | 0 |
| Redis throttler storage (never run before) | 7 passed, 7 total | 0 |

**597 PostgreSQL/integration tests, 0 failed, 0 skipped.** Plus: root typecheck 0,
root lint 0, contracts build 0, backend build 0, migration-loader **11/11**,
gate-fitness (api-gate + dev-db-env specs) **23/23**, production permission catalog
**PASS** (63 required keys, 20 approved additions, 77 active permissions, 57 grants,
61 migrations; `raw/e-permission-catalog.txt`).

## I. Reconciliation of all 461 skipped tests (MEASURED)

`raw/skip-matrix.json` lists every skipped test identity (suite + fullName) parsed
from the full-suite jest report. All 461 are **gated integration specs** — no test
is skipped for provider or optional-environment reasons, so there is **no optional
exclusion to declare** and no live provider was contacted.

Each suite is mapped to exactly one executed run (no double counting; the counts
sum to 461):

| Skipped suite | Tests | Executed in | Result |
| --- | --- | --- | --- |
| `memberships-active-slot.integration.spec.ts` | 44 | pg-active-slot | 44 passed |
| `loyalty-accrual.integration.spec.ts` | 37 | pg-loyalty (90) | passed |
| `memberships-lifecycle.integration.spec.ts` | 37 | pg-lifecycle | 37 passed |
| `transactional-publication.integration.spec.ts` | 36 | pg-transactional | 36 passed |
| `invoice-numbering.integration.spec.ts` | 36 | pg-numbering | 36 passed |
| `manual-settlement.integration.spec.ts` | 30 | pg-manual | 30 passed |
| `members.service.integration.spec.ts` | 30 | pg-tenancy (73) | passed |
| `conversion-integrity.integration.spec.ts` | 29 | pg-crm (60) | passed |
| `diet-meal-templates.integration.spec.ts` | 22 | **gap-diet (27)** | passed |
| `identity-authorization.integration.spec.ts` | 22 | pg-authz (64) | passed |
| `webhook-event-lease.integration.spec.ts` | 21 | pg-webhook | 21 passed |
| `inventory-tenancy.integration.spec.ts` | 16 | pg-tenancy (73) | passed |
| `permissions.guard.integration.spec.ts` | 13 | pg-authz (64) | passed |
| `monetary-precision.integration.spec.ts` | 9 | pg-precision | 9 passed |
| `def-15-cache-hang.integration.spec.ts` | 9 | **gap-def15 (9)** | passed |
| `branch-settings.service.integration.spec.ts` | 9 | pg-tenancy (73) | passed |
| `measurement-logs.integration.spec.ts` | 8 | pg-tenancy (73) | passed |
| `mfa-enable-reauth.integration.spec.ts` | 7 | pg-tenancy (73) | passed |
| `member-resource-ownership.integration.spec.ts` | 7 | pg-authz (64) | passed |
| `memberships-extend-transfer.integration.spec.ts` | 7 | pg-extend | 7 passed |
| `redis-throttler-storage.integration.spec.ts` | 7 | **gap-throttling (7)** | passed |
| `diet-tab.integration.spec.ts` | 5 | **gap-diet (27)** | passed |
| `loyalty-adjust.integration.spec.ts` | 5 | pg-loyalty (90) | passed |
| `membership-discount-ambiguity.integration.spec.ts` | 5 | pg-renewal (13) | passed |
| `outbox-lease.integration.spec.ts` | 4 | pg-outbox (32) | passed |
| `memberships-discount-renewal.integration.spec.ts` | 3 | pg-renewal (13) | passed |
| `branches.service.integration.spec.ts` | 3 | pg-tenancy (73) | passed |

**Four of these suites had never been executed by any earlier package stage**
(diet x2, DEF-15, redis throttler — 43 tests). The reconciliation exposed the gap
and this package closed it: `raw/gap-*.txt` shows 27 + 9 + 7 = **43 passed,
0 failed, 0 skipped** against the final candidate.

Classification: **all 461 are mandatory** (they are the repository's gated
integration inventory); every one now has a documented successful execution
against the final candidate, so **zero mandatory tests are unexecuted**.

## J. Final full-suite result (MEASURED)

`raw/e-full-suite.txt`

```
Test Suites: 27 skipped, 148 passed, 148 of 175 total
Tests:       461 skipped, 1778 passed, 2239 total
EXIT=0
```

**0 failed.** The delta against V2 is exactly accounted for: +1 (the previously
failing `api-gate.spec.ts` inventory test) and +5 new regression tests
(1 gate grammar, 1 money classification, 3 invoice-service) = 1778.

## K. Compiled 147-check HTTP gate (MEASURED)

`raw/f-http-gate.cmd`, `raw/f-http-gate.txt`

```
CMD DEV_DB_PUBLISHED_PORT=55432 node scripts/api-gate.js --env-path=<scratch.env> \
    --redis-db=15 --built --boot-timeout-ms=180000 --log=<scratch>/app-gate-c2.log
[api-gate] boot       healthy after 31.4s
TOTAL      pass 147  fail 0  skip 0
RESULT: PASS (0 failed)
EXIT=0
```

**147 passed, 0 failed, 0 skipped, EXIT=0** against `dist/main.js` built from the
final candidate (`raw/e-backend-build.txt`, 21:05), on a scratch database the gate
created and dropped itself. No definition was added, removed, renamed, reordered
or re-asserted (`git diff -- scripts/api-gate.js` is empty). The new R-04 case is
verified through the separate HTTP integration probes in section D, not by
touching the inventory.

## L. Dependency advisory disposition (MEASURED, no change made)

`raw/` (audit artifact retained in the V2 package) + `npm ls` evidence below.

- 22 pre-existing production advisories (16 moderate, 5 high, 1 critical).
- **Critical: `cross-spawn` 7.0.6**, path
  **`typeorm@0.3.31 -> glob@10.5.0 -> foreground-child@3.3.1 -> cross-spawn@7.0.6`**
  (production-reachable through a direct dependency). Dev paths also exist
  (`eslint`, `jest -> execa`).
- Advisories on that path:
  `GHSA-ghv9-86vm-4v8m` (critical, `>=7.0.0 <7.1.0`, Windows command injection),
  `GHSA-m6qr-m48x-3xhh` (high, `>=7.0.4 <7.1.0`, Windows argument injection),
  `GHSA-w3gc-668g-rf8f` (high, `>=7.0.0 <7.1.1`, Windows command injection).
  All three are **Windows-only** and require an attacker-influenced command or
  argument; the only production use is `glob`'s file-system globbing, and no
  application code references `cross-spawn` (`grep` over `src/` and `packages/`
  returns nothing).
- Priority: **HIGH to schedule, LOW exploitable here** (Linux deployment, no
  application-controlled spawn arguments). Remediation is a lockfile bump to
  `>=7.1.1`; `fixAvailable` is `true`. **Not performed** — dependency upgrades and
  lockfile edits are outside this authorization. **F-46 stays OPEN** and this
  package does **not** constitute dependency security acceptance.

## M. Migration, contract and permission preservation (MEASURED)

- 61 published migrations, **all 61 hashes unchanged** from the recorded baseline;
  no migration was added, edited or reverted.
- 147 HTTP gate definitions, byte-for-byte and in order, **0 removed lines**;
  `scripts/api-gate.js` is not in this package's diff at all.
- Manifests, lockfile, `packages/contracts`, DTOs, permission catalog, permission
  provisioning, configuration and tenant scoping are **identical to `bb0f7b0c`**
  (`git diff --name-only bb0f7b0c HEAD -- package.json package-lock.json packages/
  src/finance/finance.constants.ts tsconfig.json` is empty before this package's
  two commits, and this package changes only `scripts/api-gate.spec.ts`,
  `src/finance/money.ts`, `src/finance/services/invoices.service.ts` and their two
  spec files).
- Permission catalog on a fresh 61-migration schema: **PASS** (section H).

## N. Changed paths and commit identities (MEASURED)

Authorized permanent change set — 6 paths, nothing else:

| Path | Change |
| --- | --- |
| `scripts/api-gate.spec.ts` | F-V1 pattern named + applied; grammar coverage added |
| `src/finance/money.ts` | `assertClientPersistable` classifier added (existing backstop unchanged) |
| `src/finance/services/invoices.service.ts` | `create()` pre-write bound on computed line subtotal |
| `src/finance/money.spec.ts` | classification regression test |
| `src/finance/services/invoices.service.spec.ts` | 3 R-04 regression tests |
| `docs/evidence/wp04c2p1c2-20261207/**` | this evidence package |

| Commit | Tree | Scope |
| --- | --- | --- |
| `0965ca2a` | `8b997835` | test-only F-V1 correction |
| `81c16038` | `dad2cb3f` | R-04 classification + regression tests |
| (this commit) | see `git show HEAD` | final verification and owner-decision evidence |

## O. Cleanup and preservation (MEASURED)

`raw/g-cleanup.txt`, `raw/preservation-*.json`

- Owned containers `gym-c2p1v2-pg` / `gym-c2p1v2-redis` removed; no
  `gym-c2p1v2*` container remains. No database, volume or key belonging to a
  pre-existing service was written.
- **Pre-existing services untouched:** `gym-postgres` and `gym-redis` keep their
  container IDs, are still `Running=true`, and keep the **same `StartedAt`**
  (`2026-12-07T08:18:41Z` / `08:18:39Z`) recorded before this package began — they
  were neither restarted nor modified.
- The campaign worktree's own `node_modules` survived; `decimal.js` still resolves
  at `10.6.0`.
- This package's own `/tmp` scratch was removed by explicit path; the V2 scratch
  install tree was already gone; `/tmp/c1` (removed in V2) remains absent.
- Fingerprints, all five protected worktrees:

| Capture | Digest |
| --- | --- |
| Expected baseline (owner) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| Prospective before-state (this package) | `460725ca…b7095` |
| After cleanup | `460725ca…b7095` (byte-identical to the before-state) |
| Post-final-commit (after `05876c26`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` (read back from disk) |

These are new captures, not retrospective historical evidence; the WP-04D
historical chain of custody remains **UNVERIFIED**.

## P. Remaining findings and release blockers

1. **R-04 stays PARTIAL (one named facet).** A header total pushed over
   `numeric(15,2)` by the organization's **tax configuration** (subtotal at the
   maximum plus an 18% exclusive rate) is still `MoneyIntegrityError` → HTTP 500.
   Disposition: deliberate — the tax rate is server-side configuration, and the
   owner's policy authorized converting only *client-attributable* overflow. A
   client can still receive a 500 for individually valid lines when the org's rate
   pushes the header over; converting that would require a pre-flight tax
   computation (a broader change) and a separate policy decision. **Owner decision
   required if this facet is to be closed.**
2. **F-46 OPEN** — 22 pre-existing advisories, including the critical
   `cross-spawn` path (section L). Dependency remediation is not authorized here.
3. **R-07 / PI-04** — payment identity binding remains WP-04C1A/WP-04F1 scope;
   C2 only re-verified the existing WP-04B behaviour (30/30).
4. **C-15 has no public-HTTP evidence** by the owner-approved withdrawal of
   `fin-precision-03`; service and worker evidence only (2/2).
5. **WP-04D historical chain of custody UNVERIFIED.**
6. No push, merge, deployment, provider access or historical financial repair was
   performed.

## Q. Recommendation for WP-04C2-P1 closure

All mandatory acceptance requirements of this package are satisfied: F-V1 is
corrected and reproduced-then-fixed with the intended assertion; the authorized
R-04 facet is corrected with before/after HTTP evidence and zero side effects; the
full mandatory inventory runs green on the final candidate (1778 passed, 0 failed);
all 461 skips are reconciled to executed runs, closing four suites that had never
run; the compiled 147-check gate is 147/0/0; and preservation holds at every
capture.

**Recommend bounded closure of WP-04C2-P1**, with these explicit dispositions:
R-04 remains **PARTIAL** for the configuration-induced header-overflow facet
(needs an owner policy decision before any further correction); **F-46 OPEN**;
F-22 OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A deferred; F-21d/F-32/F-38 OPEN;
R-07 unresolved (WP-04F1); currency representation and enforcement pending;
gateway expansion BLOCKED; WP-04D historical chain of custody UNVERIFIED.

**Pilot NO-GO. Production NO-GO. WP-04 overall OPEN.**
