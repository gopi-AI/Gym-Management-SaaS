# WP-04C2-P1-V2 — sequential verification and evidence closure (in progress)

**This document is a progressive record.** A stage appears here only after its own
raw artifact was captured. Stages not listed as PASS are NOT RUN and no result is
claimed for them.

| Stage | Scope | State |
| --- | --- | --- |
| A | Preflight, checkpoint, preservation, environment readiness | **COMPLETE** |
| B | Arithmetic unit / property / precision-bound verification | **COMPLETE** |
| C | Sequential PostgreSQL verification | **COMPLETE** |
| D | Behavioral controls and restored-candidate reruns | NOT RUN |
| E | Dependency, lint, builds, remaining regression inventory | NOT RUN |
| F | Compiled 147-check HTTP gate | NOT RUN |
| G | Cleanup and final preservation | NOT RUN |

WP-04C2-P1 overall closure is **not** claimed. Pilot **NO-GO**; production **NO-GO**.

## A. Preflight and checkpoint (MEASURED)

`raw/checkpoint.txt`

- HEAD `bb0f7b0c9b71a2df2e304f10bd6262ef35eb603c`, tree
  `bb96c6f784c4146129385744aec04404d60835ef`, branch
  `integration/continuation-20261201` — all three match the mandated checkpoint.
- Previous coverage checkpoint `b6a05ca3136f5da7112dfedb5cdb0da97c9242e3` is an
  **ancestor**, and its tree is `3693673f32430f3a23807c7a619fd5a521fe7d71` as
  expected.
- The campaign worktree was clean at the start of this package; the only entry
  present afterwards is the evidence directory this package creates.

`raw/c1-changed-path-allowlist.txt` — the C1 commit touches exactly 8 paths
(1 evidence doc, 1 spec, 6 source files) and the range `b6a05ca3..HEAD` adds
nothing else. A guard over manifest, lockfile, JSON, migration, contract,
permission-catalog and configuration paths reports **NONE**.

`raw/migration-hashes.txt` — 61 migration files, **all 61 hashes** equal to the
recorded baseline set.

`raw/http-definitions.txt` — `node scripts/api-gate.js --list-checks` prints
**147** definitions with **147 unique IDs**. Since the WP-04D numbering
checkpoint `e69f55bb` the only change to `scripts/api-gate.js` is the pure
insertion of 77 lines adding `fin-precision-01` and `fin-precision-02`: the diff
contains **0 removed definition lines**, so the prior 145 definitions are
byte-for-byte intact and keep their order. The C1 range does not touch the file
at all.

`raw/dependency-decimal.txt` — `"decimal.js": "10.6.0"` exactly in the manifest
and in the lockfile root range; resolved tarball
`https://registry.npmjs.org/decimal.js/-/decimal.js-10.6.0.tgz` with integrity
`sha512-YpgQiITW3JXGntzdUmyUR1V812Hn8T1YVXhCu+wO3OpS4eU9l4YdD3qjyiKdV6mvV29zapkMeD390UVEf2lkUg==`.
Installed `10.6.0`, MIT, **no transitive dependencies**, imports in the
production runtime. The accepted dependency commit `5f81a1a4` touched only
`package.json` (+1) and `package-lock.json` (2 changed lines).

### Preservation reconciliation (MEASURED)

`raw/preservation.txt`

- The historical C1 artifacts survive: `/tmp/c1/preserve/before.json` (17:29) and
  `after.json` (17:39), plus the recorder that produced them.
- **The after-state digest was read back for this package**:
  `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095`.
  The before-state digest is the same value, and **all three** — established
  baseline, C1 before-state, C1 after-state — are equal.
- A **fresh prospective before-state** captured by this package hashes to the
  same digest and is byte-identical (`diff`) to the C1 after-state.
- This closes the reported evidence gap ("captured before cleanup, digest not
  read back"). It does **not** upgrade the original WP-04D historical chain of
  custody, which remains **UNVERIFIED**: matching fingerprints taken now cannot
  prove uninterrupted historical preservation.

### Environment readiness (MEASURED)

`raw/scratch-resources.txt`

- Owned containers `gym-c2p1v2-pg` (postgres:16-alpine, `127.0.0.1:55432`) and
  `gym-c2p1v2-redis` (redis:7-alpine, `127.0.0.1:56379`), created by this run.
- Pre-existing `gym-postgres` / `gym-redis` identities recorded; neither was
  contacted for data, restarted or reconfigured. The guard received
  `DEV_DB_PUBLISHED_PORT=55432` so its published-port assertion is satisfied
  **without** querying the pre-existing container, and a scratch-only env file
  (`DB_HOST/PORT/USERNAME/PASSWORD/DATABASE`, `REDIS_*`) carries no application
  secret — the gate injects its own.
- Fresh scratch schema replay: `raw/migration-replay.txt` — **61/61 migrations
  applied from zero, `EXIT=0`**, producing the `c2p1_template` database that
  per-suite scratch databases are cloned from.

## B. Arithmetic verification (MEASURED)

`raw/unit-money.txt` — the existing monetary unit suite on the candidate source:
**15 passed, 15 total, EXIT=0** (the `COMMAND` line is inside the artifact).

`raw/arithmetic-oracle.cmd` + `raw/arithmetic-oracle-rerun.txt` — an independent
BigInt / exact-rational oracle in an **isolated source copy** (no candidate file
edited). **18 passed, 18 total, EXIT=0.** Coverage:

| Operation | Oracle | Result |
| --- | --- | --- |
| quantity x unit price | cent x cent quotient/remainder, /100 | 784 grid pairs + 392 random pairs agree |
| percentage discount | `round(price*pct/10000)` in cents | 224 combinations agree; applied + net = price always |
| exclusive tax | `round(gross*rate/10000)` | 168 combinations agree; net = gross |
| inclusive tax | `round(gross*rate/(10000+rate))` | 168 combinations agree; net + tax = gross exactly |
| credit-note allocation | `round(gross*tax/total)`, clamped | 11 curated + 300 random agree |
| Model A outstanding | `max(0, total-paid-credited)` in cents | 560 combinations agree |
| refundable / creditable | exact difference in cents | 112 combinations agree |
| ceilings and comparisons | BigInt order at 2 dp | exact, including 1-cent differences at 1e13 |
| rounding ties, both signs | half away from zero | 10 ties symmetric |
| near-zero | `0.004`->`0.00`, `0.005`->`0.01`, `-0.005`->`-0.01` | agree, never exponential |
| large aggregates | 10 maximum values, mixed signs, 1,000 random | agree |

**Precision proof.** The declared context is `precision: 40`, `ROUND_HALF_UP`, on
a cloned Decimal (`src/finance/money.ts`). The widest supported intermediate is a
13-integer-digit quantity times a 13-integer-digit unit price, i.e. at most 30
significant digits, so every product is exact in the context; every division is
by a 2 dp divisor. Measured over 500 sampled rationals of the credit-note shape,
the exact distance to the nearest half-cent tie was **2.210e-7 cents**, while the
worst-case error of a 40-significant-digit division at the supported magnitude is
**5.0e-25 cents** - a ratio of **4.4e17** (the `[oracle] min distance ...` line in
the rerun log). The single quantisation in `round2` is therefore decided by the
true value, not by intermediate truncation. No precision deficiency was found and
no restriction was added.

**Harness correction (disclosed).** The first oracle run is retained unchanged as
`raw/arithmetic-oracle-first-attempt.txt` (16 passed, 2 failed). Both failures were a defect in
the harness - it divided a cent x cent product by 10000 instead of 100 - not in the
candidate. The correction and its derivation are commented in the oracle source,
and the corrected run is the one quoted above. The candidate was never edited.

**Operand domain (MEASURED from source and persistence).** `InvoiceLineItemDto`
allows `quantity >= 0.01` and `unit_price >= 0` with `maxDecimalPlaces: 2` and **no
upper bound**; money persists as `numeric(15,2)` (13 integer digits). `money.ts`
bounds client input at `9999999999999.99` (`MoneyInputError`) and refuses an
unrepresentable **computed** amount with `MoneyIntegrityError`. The oracle
confirms both boundaries exactly.

## C. Sequential PostgreSQL verification (MEASURED)

Every suite ran **one at a time** (`--runInBand`, a single jest process on the host
at a time) against its **own database cloned from the 61-migration template**, with
the documented `--testTimeout=18000` hook budget (except the loyalty suite's
documented `--testTimeout=20000`). No suite ran beside a typecheck or a build.
`raw/pg-summary.txt` is parsed from the logs, not written by hand.

| Suite | Command record | Result | Exit |
| --- | --- | --- | --- |
| Monetary precision P-01…P-09 | `raw/pg-precision.cmd` | **9 passed, 9 total** | 0 |
| Invoice numbering (WP-04D) | `raw/pg-numbering.cmd` | **36 passed, 36 total** | 0 |
| WP-04B manual settlement | `raw/pg-manual.cmd` | **30 passed, 30 total** | 0 |
| Finance webhook-event lease | `raw/pg-webhook.cmd` | **21 passed, 21 total** | 0 |
| Renewal, discount selection, expiry worker | `raw/pg-renewal.cmd` | **13 passed, 13 total** | 0 |
| WP-02D active slot / creation concurrency | `raw/pg-active-slot.cmd` | **44 passed, 44 total** | 0 |
| WP-02C membership lifecycle | `raw/pg-lifecycle.cmd` | **37 passed, 37 total** | 0 |
| Membership extend / transfer | `raw/pg-extend.cmd` | **7 passed, 7 total** | 0 |
| WP-02E CRM conversion + member service | `raw/pg-crm.cmd` | **60 passed, 60 total** | 0 |
| WP-02B transactional publication | `raw/pg-transactional.cmd` | **36 passed, 36 total** | 0 |
| WP-02A loyalty integrity | `raw/pg-loyalty.cmd` | **90 passed, 90 total** | 0 |
| Outbox and inbox | `raw/pg-outbox.cmd` | **32 passed, 32 total** | 0 |
| Authorization, ownership, tenant context | `raw/pg-authz.cmd` | **64 passed, 64 total** | 0 |
| Tenant isolation (tenancy, inventory, members, identity) | `raw/pg-tenancy.cmd` | **73 passed, 73 total** | 0 |

**552 passed, 0 failed, 0 skipped** across the fourteen suites, plus 2 in the C-15
worker spec below.

### The 5000 ms hook timeout did not recur, and why (MEASURED)

The previous attempt's abort was reproduced in diagnosis as a *harness* effect,
not an application effect: `DataSource.initialize()` builds metadata by importing
all 61 migrations and every entity, which takes well over 5 s while three jest
workers and a full `tsc` compete for 4 cores / 2 GB free RAM (the raw
`ReferenceError: … import … after the Jest environment has been torn down` tail in
`/tmp/c1/pg-precision.log` is metadata building continuing after teardown). With
sequential execution and `--testTimeout=18000`, the same suites complete in
15–52 s each and no hook times out. No test file, timeout value or application
setting was changed. The rejected-name diagnostic runs are retained unchanged:
`raw/pg-*-harness-dbname-rejected.txt`.

**Harness configuration error (disclosed, retained).** Five suites were first run
under database names the specs reject by design — `transactional-publication`
requires exactly `gym_test_wp02b_atomic`, `loyalty-accrual` exactly
`gym_test_wp02a_loyalty`, `outbox-lease` a `gym_test_outbox_*` name, and
`identity-authorization`/`members.service` a
`/^gym_(…)*(scratch|gate|test|verify|ci)(_…)*$/` name. Those runs fail in
`beforeAll` with the spec's own guard message and are **not** application failures;
each was re-run under a conforming name and passed. Both states are kept.

**Loyalty timeout diagnosis (§14).** The previously reported loyalty timeout did
not reproduce: 90/90 passed in 51.9 s sequentially with the documented 20 s case
limit. The cause was the execution strategy (concurrency + the 5 s default hook
budget), not loyalty behaviour.

### C-15 worker path (MEASURED)

`raw/c15-worker-final.txt` (+ `.cmd`) — a temporary spec in the isolated copy
drives the **real workflow entry point**: `MembershipExpiryWorker` →
`runOnce()` → `renewDueMemberships()` → `renewOne()` → `createForMembershipSale()`,
with a genuine membership, plan and in-force percentage discount in PostgreSQL.

- **2 passed, 2 total, `EXIT=0`.**
- Persisted and asserted: one invoice with `subtotal = tax`-free net
  `0.01` from a `0.03` price at `50%`, one line item at `0.01`, one
  `FINANCE_INVOICE_DISCOUNTS` snapshot (`percentage`, `50.00`, applied `0.02`,
  linked to the discount row), one **pending** payment of `0.01` keyed
  `membership-renewal:<membership>:<renewal_date>`, exactly one `InvoiceCreated`
  outbox envelope whose nested `totalAmount` is `0.01` and `invoiceId` the new
  invoice, and a membership whose `end_date` is unchanged because the payment is
  still pending.
- Idempotency: a second cycle through both entry points creates no second invoice,
  payment or outbox row.
- The earlier C-15 attempts (`raw/c15-worker.txt`, `-rerun.txt`, `-rerun2.txt`)
  are retained: they failed on this harness's own payload field names, and one
  hung because the diagnostic left the worker's interval alive — fixed with a
  `try/finally` teardown. No candidate file was involved.
- Scope limit: this is **service-and-worker** evidence. There is still no HTTP
  route for a renewal (`fin-precision-03` stays withdrawn), so no public-HTTP
  evidence exists for C-15 and none is claimed.

## Not executed by this commit

Stages D (behavioral controls), E (dependency, lint, builds, regression
inventory), F (compiled 147-check HTTP gate) and G (cleanup and final
preservation) are **NOT RUN**. No gate, build or HTTP result is claimed. No
candidate source, test, manifest, lockfile, migration, gate, contract, permission
or configuration file was modified by this package.

F-22 OPEN - F-11 PARTIAL - ML-08 unresolved - WP-04C1A deferred -
F-21d/F-32/F-38/F-46 OPEN - R-07 unresolved (WP-04F1) - R-04 PARTIAL -
pilot NO-GO - production NO-GO.
