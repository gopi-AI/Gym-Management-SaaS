# WP-04C2-P1-V2 — sequential verification and evidence closure

**This document is a progressive record.** Each stage was committed only after its
own raw artifact was captured. Every stage A-G is now complete; the package is
**not** closed, because one pre-existing failure in the mandatory inventory remains
(`scripts/api-gate.spec.ts`, finding F-V1) and R-04 stays PARTIAL.

| Stage | Scope | State |
| --- | --- | --- |
| A | Preflight, checkpoint, preservation, environment readiness | **COMPLETE** |
| B | Arithmetic unit / property / precision-bound verification | **COMPLETE** |
| C | Sequential PostgreSQL verification | **COMPLETE** |
| D | Behavioral controls and restored-candidate reruns | **COMPLETE** |
| E | Dependency, lint, builds, remaining regression inventory | **COMPLETE** |
| F | Compiled 147-check HTTP gate | **PASS (147/147)** |
| G | Cleanup and final preservation | **COMPLETE** |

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

## D. Behavioral controls and restoration (MEASURED)

`raw/controls.json`, `raw/controls-m2.json`, `raw/control-M*-*.txt`

Baseline first: the five control assertions pass on the **unmodified** isolated
candidate (`raw/controls-baseline-2.txt`, 5 passed). Every mutant then ran in the
isolated owned copy only — the campaign worktree was never mutated.

| Control | Mutant | File | Typecheck | Mutant run | Restored run | Killed |
| --- | --- | --- | --- | --- | --- | --- |
| CTL-1 half-cent tie | `ROUND_HALF_UP` → `ROUND_DOWN` | `money.ts` | 0 | 1 failed (expected `0.01`, received `0.00`) | 0 | **yes** |
| CTL-2 30-digit product | `precision: 40` → `20` | `money.ts` | 0 | 1 failed | 0 | **yes** |
| CTL-3 inclusive tax | divisor `(100+rate)` → `100` | `finance.constants.ts` | 0 | 1 failed | 0 | **yes** |
| CTL-4 credit-note ratio | exact division → `Number(g)*Number(t)/Number(n)` | `credit-notes.service.ts` | 0 | 1 failed | 0 | **yes** |
| CTL-5 Model A balance | exact subtraction → float `Math.max(0, …)` | `money.ts` | 0 | 1 failed (expected `0.01`, received `0.02`) | 0 | **yes** |
| CTL-6 R-04 boundary | pre-write client-bound check removed | `invoices.service.ts` | 0 | gate probe `r04-probe-01` FAIL, `status=500` | 0 | **yes** |

Every control recorded `sha256` before, mutant and restored (restored **equals**
before in all six), the intended assertion failing by **assertion** (never a
timeout or a compile error), and the same assertion passing again after restore.

- **CTL-2 needed amending, and that is disclosed.** The first version used only
  `9999999999999.99 × 9999999999999.99`; precision 20 still produced the same
  cents because that product lands on a 1e6 boundary. The control now adds the
  asymmetric pair `9999999999999.99 × 1234567890123.45`, which needs 30
  significant digits (40-digit: `12345678901234487654321098.76`, 20-digit:
  `12345678901234487654000000.00`), and the mutant is killed
  (`raw/control-M2-mutant.txt`). The survivor state is retained in
  `raw/controls-run.txt`.
- **CTL-5 is a representation invariant, not a valid-domain behaviour change.**
  Measured: reintroducing binary float into `max(0, total−paid−credited)` produces
  **0 divergences** across the whole 2 dp domain at small magnitudes and at 1e13
  magnitudes, because an exact 2 dp difference sits 0.005 from any rounding
  boundary while the float error is at most ~1e-4. The control therefore uses the
  documented legitimate parsed-number boundary (`parseMoney` accepts sub-cent
  stored strings): `1234567890123.4549999 − 1234567890123.44` is `0.0149999`
  exactly (→ `0.01`) but `0.0150146484375` in binary float (→ `0.02`). That is
  classified as a **structural representation invariant** control, per §12.
- **Restored-candidate reruns**: `raw/d-restored-precision.txt` — after all
  mutations were restored, the real-PostgreSQL suite P-01…P-09 (which contains
  **P-02**, the C-15 discount case, and **P-03**, the per-line tax case) ran again
  on the pristine candidate: **9 passed, 9 total, EXIT=0**.

## E. Dependency, lint, builds and regression inventory (MEASURED)

`raw/stage-e-runner.txt` and the per-step artifacts.

| Step | Result | Exit |
| --- | --- | --- |
| Root typecheck (`tsc --noEmit -p tsconfig.spec.json`) | 0 errors | 0 |
| Root lint (`eslint . --ext .ts`) | clean | 0 |
| Contracts build (`npm run build -w @gym-management/contracts`) | built | 0 |
| Production backend build (`npm run build`) | built | 0 |
| Migration-loader fitness, compiled (`VERIFY_COMPILED_MIGRATIONS=1`) | **11 passed, 11 total** | 0 |
| Complete Finance unit suite (hermetic) | **254 passed, 96 skipped, 350 total** | 0 |
| Complete backend suite (hermetic) | **1772 passed, 461 skipped, 1 failed, 2234 total** | **1** |
| Fresh reproducible install (`npm ci`, unchanged manifest + lockfile) | installed | 0 |
| Production-only dependency resolution | 414 paths, `decimal.js@10.6.0` | 0 |
| Production permission catalog on a fresh 61-migration schema | **PASS** | 0 |

**The 96 skipped Finance tests are reconciled exactly.** They are the four gated
Finance integration suites — monetary precision 9 + invoice numbering 36 + manual
settlement 30 + webhook lease 21 = **96** — and all 96 were executed and passed
individually in stage C under their own databases. Nothing in that count is
unverified.


F-22 OPEN - F-11 PARTIAL - ML-08 unresolved - WP-04C1A deferred -
F-21d/F-32/F-38/F-46 OPEN - R-07 unresolved (WP-04F1) - R-04 PARTIAL -
pilot NO-GO - production NO-GO.

### Finding F-V1: the full hermetic suite has one pre-existing failure

`raw/e-full-suite.txt` — `scripts/api-gate.spec.ts` fails:

```
- api-gate CLI > lists the check inventory without touching a database
  Expected pattern: /^(?:[a-z]+|auth-f47|wh-sec01)-\d+$/
  Received string:  "crm-pub-01"
  at scripts/api-gate.spec.ts:111:25
```

- **Provenance (MEASURED, static):** `crm-pub-01` entered `scripts/api-gate.js` in
  `9b8c7e9a` (CRM/inventory publication). The spec's ID pattern was last changed in
  `38241187` (SEC-03A). **Both commits are ancestors of the previous checkpoint
  `b6a05ca3`**, and C1 touches nothing under `scripts/`. The failure therefore
  pre-dates this candidate and is not a C1 regression.
- **Scope:** **23** hyphenated check IDs are rejected by that pattern
  (`raw/hyphenated-ids.txt`: `crm-pub-*`, `inv-pub-01`, `membership-life-*`,
  `membership-enroll-*`, `crm-conversion-*`, `fin-manual-*`, `fin-number-*`,
  `fin-precision-*`); the spec aborts on the first one.
- **Smallest corrective change:** widen the pattern at `scripts/api-gate.spec.ts:111`
  to accept hyphenated prefixes, e.g. `/^[a-z]+(?:-[a-z0-9]+)*-\d+$/`. That is a
  **test change**, which this package is not authorized to make. **Zero failures in
  the mandatory inventory therefore cannot be declared**, and WP-04C2-P1 cannot be
  closed until that change is authorized and applied.

### Fresh install, advisories and catalog (MEASURED)

- `raw/e-npm-ci.txt` — `npm ci` in an owned scratch tree built from byte-identical
  `package.json`, `package-lock.json` and workspace manifests: **EXIT=0**. Install
  scripts were skipped (`--ignore-scripts`) so no native compile was required;
  bcrypt's native build is therefore **not** exercised in the scratch tree.
- `raw/e-npm-resolution.txt`, `raw/e-npm-prod-count.txt` — `decimal.js@10.6.0`
  (MIT, no transitives) resolves from lockfile integrity `sha512-YpgQiITW…`,
  imports and computes exactly; 414 production dependency paths.
- `raw/e-npm-audit.txt` — production-only advisory review: **22 advisories
  (16 moderate, 5 high, 1 critical: `cross-spawn`)**, **none of them in
  `decimal.js` 10.6.0**. They are pre-existing in the accepted lockfile and
  unrelated to this package; remediation is explicitly out of scope, so **F-46
  stays OPEN** and the critical advisory is disclosed, not silently accepted.
- `raw/e-permission-catalog.txt` — 63 required keys, 20 approved additions, 77
  persisted and active permissions, 57 pre-existing role-permission grants, 61
  migrations, **PASS**. This is an **adapted** check: the recorded script
  `scripts/verify-production-permission-catalog.cjs` pins the WP-04D-era ledger
  (57 → 58 rows) and cannot pass on a 61-migration candidate without editing an
  assertion, which is not authorized. The adaptation drops only the ledger-length
  pins (migration preservation is proven separately by the 61 hashes) and keeps
  every catalog invariant.

## F. Compiled HTTP gate (MEASURED)

`raw/f-http-gate.cmd` + `raw/f-http-gate.txt`

```
CMD DEV_DB_PUBLISHED_PORT=55432 node scripts/api-gate.js --env-path=<scratch.env> \
    --redis-db=15 --built --boot-timeout-ms=180000 --log=<scratch>/app-gate.log
[api-gate] boot       healthy after 27.8s
TOTAL      pass 147  fail 0  skip 0
RESULT: PASS (0 failed)
EXIT=0
```

**147 passed, 0 failed, 0 skipped, `EXIT=0`**, against `dist/main.js` built from the
candidate, on a scratch database the gate created and dropped itself, with all 147
definitions immutable (nothing under `scripts/` was modified).

- The previously reported environment failure `[dev-db] no environment file …/.env`
  is resolved by provisioning an **owned scratch env file outside the repository**
  (scratch DB/Redis coordinates only, no application secret — the gate injects its
  own random JWT/MFA/Stripe values) and passing it with `--env-path`. The tracked
  wrapper `scripts/dev-db-env.sh` was not modified, and the guard's published-port
  assertion was satisfied with `DEV_DB_PUBLISHED_PORT`, so the pre-existing
  `gym-postgres` was never contacted.
- Source identity: HEAD `bb0f7b0c…`, tree `bb96c6f7…`; the compiled artifact was
  regenerated by `npm run build` in the same campaign (`raw/e-backend-build.txt`).
- No external provider was contacted: Stripe keys are synthetic, `AI_ENABLED=false`,
  every worker is off, and the webhook checks use stored fixtures.

### R-04 actual classification over HTTP (MEASURED)

`raw/r04-baseline-gate.txt` — three temporary probes in the isolated copy (the
147-definition inventory itself is untouched):

| Probe | Request | Measured result |
| --- | --- | --- |
| `r04-probe-01` | `unit_price = 10000000000000` (beyond `numeric(15,2)`) | **HTTP 400**, `unit_price exceeds the maximum supported amount`; invoices 9->9, counters 1->1, outbox 27->27 — **no counter, invoice, line, discount, tax or outbox write** |
| `r04-probe-02` | `quantity = unit_price = 9999999999999.99` (valid operands, unrepresentable product) | **HTTP 500**, `Internal server error`; no persistence at all |
| `r04-probe-03` | `quantity = 1`, `unit_price = 9999999999999.99` (maximum representable) | **HTTP 201/200**, `line_total` and `total_amount` exactly `9999999999999.99` |

So the C1 boundary classifies the **client-attributable** overflow as a client error
(400) and writes nothing, while a *computed* overflow from individually valid
operands is still a server-side integrity failure (500). Existing clamping and
calculation policies remain compatible (probe-03). Because that second facet is not
a client error and C1 does not resolve it, **R-04 remains PARTIAL**.

## G. Cleanup and final preservation (MEASURED)

`raw/g-residual-inspection.txt`, `raw/g-cleanup-containers.txt`,
`raw/g-cleanup-tmp.txt`, `raw/preservation-*.json`

### Residual resources and ownership

- The previous attempt's `/tmp/c1` tree was still present. Its contents were read
  first (the preservation artifacts inside it are what section A reports) and only
  then removed: `/tmp/c1` (logs + `preserve/`) plus this run's own `/tmp` helpers.
  Ownership was verified (`cyberbeast`, timestamps inside this package's window)
  before deletion.
- `/tmp/wp04c2_base.sha256`, `wp04c2_mig_list.txt`, `wp04c2_now.sha256` are dated
  14:55 — **before this package's authorization** — so they were **not** removed;
  their 61 hashes are also preserved in `raw/migration-hashes.txt`.
- Owned containers `gym-c2p1v2-pg` / `gym-c2p1v2-redis` removed. No
  `gym-c2p1v2*` container remains. The scratch install tree (1.2 GB) was removed;
  the campaign worktree's own `node_modules` survived (proved in
  `raw/g-cleanup-tmp.txt`, `decimal.js` still resolvable at 10.6.0).
- **Pre-existing services untouched:** `gym-postgres` and `gym-redis` keep their
  container IDs, are still `Running=true`, and keep the **same `StartedAt`** as
  recorded before the campaign began (`g-cleanup-containers.txt`). No database,
  key or volume belonging to them was written.

### Fingerprint comparison (explicit)

| Capture | When | Digest |
| --- | --- | --- |
| Established baseline (owner) | before this package | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| C1 before-state (historical) | 2026-12-07 17:29 | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| C1 after-state (historical) | 2026-12-07 17:39 | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| Fresh prospective before-state | this package | `460725ca…b7095` (byte-identical to the C1 after-state) |
| After cleanup | this package | `460725ca…b7095` (byte-identical to the before-state) |
| Post-commit (after `2528149b`, and again after `20eeadb5`) | this package, read back from disk each time | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |

The digest is invariant across the documentation commits because the fingerprint covers only the
five protected worktrees, none of which is the campaign worktree.

All digests are the same value; the post-commit capture is read back from disk
rather than assumed. This proves the five protected worktrees were not disturbed by
this package. It does **not** upgrade the original WP-04D historical chain of
custody, which remains **UNVERIFIED**.

### Evidence commits produced by this package

| Commit | Scope |
| --- | --- |
| `f49d4e9b` (tree `a41717b6`) | checkpoint, preservation, environment readiness, arithmetic |
| `38e96b14` (tree `36c9729c`) | sequential PostgreSQL + C-15 worker path |
| `35a13888` (tree `3501d84d`) | behavioral controls, builds, regression inventory, compiled gate |
| this commit | cleanup, fingerprints, deliverables, closure recommendation |

Every commit was staged by explicit path, verified with `git show --stat`, and
`git write-tree` equalled `HEAD^{tree}` at each step. The campaign worktree was
clean after each commit. **Nothing was pushed.**

## Deliverables (A-T)

| # | Deliverable | Where |
| --- | --- | --- |
| A | Executive disposition | this table + the closure recommendation below |
| B | Checkpoint identities and preservation reconciliation | §A, `raw/checkpoint.txt`, `raw/preservation.txt`, §G |
| C | Residual C1 resource cleanup | §G, `raw/g-*.txt` |
| D | Verification environment readiness | §A, `raw/scratch-resources.txt`, `raw/migration-replay.txt` |
| E | Arithmetic precision proof and oracle results | §B, `raw/arithmetic-oracle-rerun.txt` |
| F | Sequential PostgreSQL suite results | §C, `raw/pg-summary.txt` |
| G | Model A, dunning and financial ceiling verification | §C (P-06…P-09, fin-*), §B oracle grid |
| H | Payment replay and PI-04 compatibility evidence | §C (30-case WP-04B suite incl. same-key replay, conflicting replay, cross-invoice keys, concurrency); PI-04 compatibility is claimed **only** for the exercised behaviour |
| I | R-04 classification and rollback | §F, `raw/r04-baseline-gate.txt` |
| J | C-15 service and worker-path results | §C C-15 subsection, `raw/c15-worker-final.txt` |
| K | Behavioral-control and restoration evidence | §D, `raw/controls*.json` |
| L | Dependency and production-only runtime acceptance | §E, `raw/dependency-decimal.txt`, `raw/e-npm-*.txt` |
| M | Complete mandatory regression inventory | §C + §E |
| N | Lint, typecheck and build results | §E |
| O | Measured compiled HTTP gate results | §F: 147/147 |
| P | Migration, contract and permission preservation | §A (61 hashes, 147 definitions unchanged, no contract/permission/config delta) + §E catalog |
| Q | Full evidence commit and tree identities | §G |
| R | Cleanup and verified fingerprints | §G |
| S | Remaining blockers and limitations | below |
| T | Closure recommendation | below |

## Remaining blockers and limitations

1. **F-V1 (blocking, new finding):** the full backend suite fails one pre-existing
   assertion in `scripts/api-gate.spec.ts` (hyphenated check IDs). Not a C1
   regression; needs an authorized test change (smallest change named in §E).
   **Zero failures in the mandatory inventory is therefore not provable today.**
2. **R-04 PARTIAL:** the client-attributable overflow is now a correct 400 with no
   side effects, but valid operands whose *product* is unrepresentable still return
   HTTP 500. Classifying that as a client error is a policy decision the owner has
   not made.
3. **F-46 OPEN:** the accepted lockfile carries 22 pre-existing advisories
   (1 critical, in `cross-spawn`). `decimal.js 10.6.0` itself is clean. Remediation
   is out of scope here.
4. **C-15 has no public-HTTP evidence**, by the owner-approved withdrawal of
   `fin-precision-03`. Service and worker evidence only.
5. **GAP-A/GAP-B and the float-sensitive ceilings are representation-exactness
   corrections** without an observable valid-domain change (measured); their
   control is the structural/parsed-boundary invariant in §D.
6. **Historical WP-04D chain of custody remains UNVERIFIED** — matching
   fingerprints taken now cannot prove uninterrupted preservation.
7. No push, merge, deployment or provider access was performed; nothing outside
   this worktree was changed.

## Standing dispositions (unchanged)

F-22 OPEN · F-11 PARTIAL · ML-08 unresolved · WP-04C1A deferred · F-21d/F-32/F-38/F-46 OPEN ·
R-07 unresolved (WP-04F1) · R-04 PARTIAL · inventory and PT-wide monetary remediation
pending · currency representation and enforcement pending · gateway expansion BLOCKED ·
historical WP-04D chain of custody UNVERIFIED · pilot **NO-GO** · production **NO-GO** ·
WP-04 overall **OPEN**.

## T. Closure recommendation

**Do not close WP-04C2-P1.** The corrective implementation (GAP-A…GAP-E and the narrow
R-04 boundary) is now verified against the C1 candidate on every gate this package
was authorized to run: 552 sequential PostgreSQL cases plus 2 C-15 worker cases, 18
independent-oracle arithmetic cases, six killed behavioral controls, the 147-check
compiled HTTP gate at 147/0/0, and clean typecheck, lint, contracts build, backend
build and 254-case Finance unit suite. What remains is **one unauthorized test
change** (`api-gate.spec.ts` ID pattern), the **R-04 policy decision**, and the
standing items above. Recommend authorizing that single test correction so a
zero-failure inventory can be demonstrated, then re-running the full suite and the
gate once to close WP-04C2-P1 without reopening implementation.
