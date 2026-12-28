# WP-04C2-P3 — Currency validation, enforcement and organization currency freeze

Date: 2026-12-07 · Campaign worktree `/home/cyberbeast/Projects/gym-saas-campaign-20261201`
· Branch `integration/continuation-20261201` · Source HEAD `a2fbb9ed` (tree `5f67fab4`).

Labels: **MEASURED** = command output captured here; **INFERRED** = reasoned from
source; **UNKNOWN/UNRESOLVED** = not established.

## A. Executive disposition

WP-04C2-P3 is executed up to and including the **design checkpoint (Gate 1–3)**.
Implementation (Gate 4), PostgreSQL concurrency (Gate 5), enforcement acceptance
(Gate 6) and full regression (Gate 7) are **NOT RUN**: they hit a **mandatory stop
condition** (task §7/§9) because the CUR-03 freeze *boundary* is not explicitly
established by the accepted policy and is recorded in the ratified register as
**"Required before implementation"** (`owner-decisions.md` line 331, 348). I am
forbidden to invent the predicate, so implementation is withheld and the exact
decisions are reported (`D-1..D-5`, [freeze-boundary-analysis.md](raw/freeze-boundary-analysis.md) §9).

**No source file was modified.** Delivered: a durable, fully-evidenced
**writer/currency-source census** + **freeze and compatibility design** + the
**explicit unresolved-decision report** the policy requires before the freeze can
be implemented. No migration, dependency, contract or gate changed.

## B. Bounded P2 closure (recorded, accepted)

Owner accepted bounded local closure of WP-04C2-P2 within its demonstrated
evidence boundaries. Recorded accepted results (MEASURED in P2 evidence, re-verified
at preflight here):

- Currency representation acceptance **11/11**; PostgreSQL/integration **608
  passed, 0 failed, 0 skipped**; full backend **1785 passed, 0 failed**; **472**
  gated skips reconciled; compiled HTTP gate **147/0/0**; fresh replay **62/62**;
  upgrade 61->62 verified; zero invented historical denominations; four behavioural
  controls detected with restoration; protected-worktree fingerprints matched
  before/after/after-final-commit.
- Retained authoritative Finance invoice currency representation; application-level
  immutability accepted **only** within exercised ORM/service paths. **Not** claimed:
  DB-level immutability, historical reporting correctness, complete mixed-version
  safety, provider settlement correctness.
- **Preflight reconciliation (MEASURED).** P2 `controls.json` recorded
  `sha256_before = f2ff6789…` for `invoices.service.ts`; the committed file is
  `23f92d24…` (== `control-pristine-hashes.txt`). `f2ff6789` is neither pre-P2
  (`ab2627d0…`) nor committed — it was the isolated control **copy**. I re-ran the
  four restored assertions on the committed file: **4 passed, EXIT=0**
  ([p2-preflight-reconciliation.txt](raw/p2-preflight-reconciliation.txt)). No broad
  P2 re-assessment was commissioned.

## C. Starting checkpoint and preservation (MEASURED)

Full record: [raw/checkpoint.txt](raw/checkpoint.txt).

- Branch `integration/continuation-20261201`, worktree **clean**.
- HEAD `a2fbb9ed2df11a2fc68607f3cf43ba5c703a57d4`, tree `5f67fab4703583f2db1f4ec85d0b16b1489f3d93`.
- Ancestry (all `merge-base --is-ancestor` exited 0): `c7ae43da`, `a080af76`,
  `7ce99d8d`, `464cc4cc`, `a2fbb9ed`.
- Changed-path boundaries: `7ce99d8d` = finance source + migration + specs only;
  the four docs commits = evidence only. No manifest/lockfile/contract/permission
  change across `c7ae43da..a2fbb9ed`.
- Migrations: 61 published **61 OK / 0 FAILED**; 62 total files; P2 additive
  `1797000000000-AddFinanceInvoiceCurrency.ts` sha256 `d6f58380…401f5`
  ([raw/migration-hashes-now.txt](raw/migration-hashes-now.txt)). All 62 immutable
  for P3.
- HTTP gate: live **147** definitions, **147** unique, **byte-for-byte identical and
  in order** to the recorded snapshot ([raw/http-definitions-now.txt](raw/http-definitions-now.txt)).
- `decimal.js` production dependency **10.6.0** (exact).
- P1 arithmetic preserved: `src/finance/finance.constants.ts` sha256 `28a113f6…64572`
  == P1v2 pristine.
- **Protected-worktree before-state** (five worktrees, committed recorder):
  `raw/preservation-before.json` sha256
  `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — **matches**
  the expected prospective fingerprint (byte-identical).

## D. Gate 1 — writer and currency-source census (MEASURED, complete)

Full traceability matrix: [raw/writer-census.md](raw/writer-census.md). Headline:

- Nine currency stores (S1–S9). **`TENANCY_ORGANIZATIONS.currency` (S1) is the
  billing currency**; sole writer `OrganizationsService.update`.
- A **second independent writable org currency**: `TENANCY_TENANT_SETTINGS.currency`
  (S2), feeding branch/AI reporting only.
- Membership-linked invoice currency = **`plan.currency`** (S5), not S1; standalone
  = S1. PT packages snapshot S1 but create **no** Finance invoice. Inventory money
  is **undennominated**. Payments/refunds/credit-notes/dunning carry no currency
  and inherit the invoice (S6). Only membership sales create Finance invoices.
- Invoice history is **durable** (no hard-delete; void keeps the row).

## E–H. Freeze boundary / compatibility / coordination / allowlist (design)

Full analysis: [raw/freeze-boundary-analysis.md](raw/freeze-boundary-analysis.md).

- **Applicable-history predicate:** only `FINANCE_INVOICES` is uncontested. PT
  participation (**D-1**), inventory participation (**D-2**), plan-currency as a
  trigger (**D-3**), and draft-status inclusion (**D-4**) are **not** established.
- **Compatibility:** standalone/membership paths clear; plan-vs-org currency refusal
  is **not authorized** to add (CUR-11 / Gate 3 "preserve unless refusal explicitly
  required"); branch currency (S3) is display-only (no billing branch currency
  exists) — no rewrite.
- **Coordination design (specified, not implemented):** shared org-row lock —
  change `FOR UPDATE` + history count; first financial writer `FOR SHARE`; order
  org -> slot/membership -> counter -> rows; first-writer/settings-writer, rollback,
  tenant independence, deadlock surface documented; **no new migration** required.
- **Allowlist (conditional)** + **exclusions** in §7; `decimal.js` and exact
  arithmetic untouched.
- **D-5 (blocking):** two mutable org-currency columns (S1 vs S2); freezing S1 alone
  leaves S2 mutable — a P5/CUR-06 boundary architecture decision is required.

## I–O. Races, cross-domain/tenant, deadlock, acceptance, controls — **NOT RUN (STOP)**

These gates require an implemented freeze. Because §9 withholds implementation
pending D-1..D-5, they are **UNVERIFIED / NOT RUN**. No baseline failure was
fabricated; no candidate acceptance, concurrency, cross-domain or behavioural
control was executed or claimed. The planned corpus is specified in
[freeze-boundary-analysis.md](raw/freeze-boundary-analysis.md) §8.

## P–R. Regression, compiled HTTP gate, migrations/contracts/permissions

Retained and re-verified at preflight (**MEASURED**): 62-migration inventory + 61
published hashes, 147 HTTP definitions byte-identical, `decimal.js 10.6.0`, P1
arithmetic hash, clean manifests/permissions. The **full P3 regression, fresh
62-migration replay, and 147-check compiled HTTP execution against a P3 candidate
are NOT RUN** — there is no P3 candidate (no code changed). The 147 definitions are
preserved byte-for-byte (no change to `scripts/api-gate.js`).

## S. Local commit and tree identities

- Source/checkpoint baseline: HEAD `a2fbb9ed2df11a2fc68607f3cf43ba5c703a57d4`
  tree `5f67fab4703583f2db1f4ec85d0b16b1489f3d93` (unchanged code tree).
- This package adds **docs/evidence only**; the design/policy commit's code tree is
  therefore identical to the baseline code tree. The exact commit OID is recorded
  in the final report and by `git rev-parse HEAD` after the docs commit.

## T. Cleanup and final preservation (MEASURED)

- Owned scratch `/tmp/wp04c2p3/**` removed after artifacts were copied here.
- **No** docker container, database, Redis instance or synthetic resource was
  created: pre-existing system PostgreSQL (`127.0.0.1:5432`), `gym-postgres`
  (`:5433`) and `gym-redis` (`:6379`) were never started, stopped or mutated.
- Protected worktrees before / after-cleanup / post-final-commit fingerprints
  compared below; expected `460725ca…`.

## U. Mixed-version, deployment and historical compatibility limitations

- S1 (`TENANCY_ORGANIZATIONS.currency`) remains **mutable** (freeze not implemented);
  S2 (`TENANCY_TENANT_SETTINGS.currency`) mutable.
- Historical invoices keep `NULL` (unknown) currency; reports (`V_FINANCE_*`, ledger
  `resolveOrgCurrency`) still label/aggregate with **current** S1 → CUR-06/P5.
- Provider currency is a literal `'usd'` in the Stripe adapter → P4.
- No DB backstop (constraint/trigger/privilege) exists → CUR-07/P5.
- P3 is **not** independently safe to deploy; historical compatibility (P5),
  provider conversion (P4) and settlement reconciliation (WP-04C3) remain separate.

## V. Remaining findings and closure recommendation

- **F-46 OPEN** and all dependency advisories remain open security work; **no**
  complete dependency-security acceptance is claimed.
- **WP-04C2-P3: NOT CLOSED.** Census/design/decision-report complete; enforcement
  withheld at the mandatory stop. Closure requires the owner to ratify D-1..D-5
  (and, if a durable freeze flag/constraint is required, authorize it separately
  under CUR-07). Recommend: ratify the boundary, then re-authorize Gate 4–7 under
  the same gated conditions.

## Standing dispositions (unchanged)

WP-04C2-P1 bounded closure; WP-04C2-P2 bounded closure (preflight reconciled);
F-22 OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A deferred; F-21d/F-32/F-38/F-46
OPEN; R-04 PARTIAL (=> P5); R-07 unresolved (=> WP-04F1); PT/inventory-wide monetary
remediation deferred; provider currency pending P4; historical compatibility / DB
backstops pending P5; external settlement reconciliation pending WP-04C3; WP-04D
historical preservation chain of custody UNVERIFIED; gateway expansion BLOCKED;
WP-04 OPEN; **pilot NO-GO; production NO-GO**. No push, merge or deployment was
performed.


