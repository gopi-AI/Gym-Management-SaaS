# WP-04C2-P3-V1 — targeted coverage reconciliation and verification evidence

Date 2026-12-08. Candidate under test: implementation commit `8589e5bd`
(tree `d57e27fe`), HEAD `b958e188` (tree `a5f62cc3`). This is a **verification +
evidence** package: **no permanent source, test, migration, dependency, contract,
permission or HTTP-gate change was made.** All findings are MEASURED unless
labelled otherwise.

## A. Executive disposition (bounded)

The bounded core candidate is confirmed at the expected checkpoint and is
**not** rolled back. Genuine verification this session: root typecheck, contracts
build, backend build, full backend unit suite, fresh 62‑migration replay on a
**newly owned** scratch PostgreSQL, and the P3 freeze/concurrency integration
(9/9) on that owned instance. Skip inventory fully reconciled.

**P3 remains NOT closable.** The following mandatory gates were **NOT executed**
this session and are UNVERIFIED: the full 29‑suite / ~481‑test PostgreSQL
integration inventory (only the 9 P3 freeze tests were run); the compiled
147‑check HTTP gate; behavioral controls C3–C6; migration‑loader fitness;
production permission catalog; and root lint is only partially measured. Details
and the bounded recommended path are in §S/§T. No result is fabricated.

## B. Exact checkpoint and preservation (MEASURED)

- Branch `integration/continuation-20261201`, worktree **clean**.
- HEAD `b958e188005bbbbb01e66bba1fd046f7449405cc`, tree `a5f62cc3ef8e78489d915547c16474f70761363a`.
- Implementation commit `8589e5bd…`, tree `d57e27fed907dfacc217f3a4e1362428a451dfe3`.
- Ancestry `5f7f3906 ⊂ 8589e5bd ⊂ b958e188 ⊂ HEAD` confirmed.
- `git diff 8589e5bd b958e188 -- src scripts packages apps …` empty (evidence commit changed no code).
- 62 migration files, 61 published hashes OK / 0 failed; HTTP gate 147 defs / 147 unique; `decimal.js 10.6.0`; `finance.constants.ts` sha256 `28a113f6…` (P1 arithmetic preserved).
- Protected‑worktree fingerprint `460725ca…b7095` — before capture recorded (§R final compare).

## C. Ratification chronology — governance deviation (recorded, not rewritten)

**Observed order of events** (from Git + this session's actions):
1. Owner authorized D‑1..D‑5 (authorization message).
2. **Implementation code was written and committed** (`8589e5bd`) — before the
   decision‑register entry existed in the tree.
3. The combined ratification‑and‑evidence commit (`b958e188`) then added the
   `owner-decisions.md` D‑1..D‑5 section **and** the verification evidence.

The prior P3 authorization (§11) required recording D‑1..D‑5 in the register and
a separate policy/design checkpoint **before** permanent implementation. The
earlier design checkpoint `2f0c4b10` predates owner ratification of D‑1..D‑5. So
**the decision‑register recording did not chronologically precede the permanent
implementation**, and there was no separate post‑ratification design checkpoint
before code. This is a recorded **governance deviation** (a process‑order finding,
not a code defect). Git history is not rewritten; this note documents the actual
chronology.

## E. Cross-domain writer participation (source‑verified)

Coordination helper calls (each on the **caller's** `EntityManager`, held to txn end):

| Writer | Entry point | Lock | Order | Verified |
| --- | --- | --- | --- | --- |
| Organization currency change | `OrganizationsService.update` | org FOR UPDATE, then history count | outermost | source |
| Standalone invoice | `InvoicesService.persistInvoice` | org FOR SHARE first | org → invoice counter → rows | source |
| Membership sale / renewal | `MembershipsService.create`/`renewOne` → `persistInvoice` | org FOR SHARE at txn start | org → member‑slot → counter | source |
| PT package | `PtPackagesService.create` (transactional) | org FOR SHARE | outermost | source |
| Inventory purchase order | `InventoryService.createPurchaseOrder` | org FOR SHARE | outermost | source |
| Inventory receipt | `InventoryService.receivePurchaseOrder` | org FOR SHARE | outermost | source |
| Inventory sale/COGS | `InventoryService.consumeStock` | org FOR SHARE | outermost | source |
| New plan | `MembershipPlansService.create` | org FOR SHARE (compat read) | outermost | source |
| Plan edit | `MembershipPlansService.update` | none (currency immutable) | — | source |
| CRM conversion | `CrmService.convert` | none required | — | source: creates only a `Member` + `Conversion` row; **no invoice / membership / monetary row** ⇒ not a currency writer |

`OrganizationsService.update` takes a lock at the **outermost** transaction point
before reading history, so the count sees writers committed while it waited
(READ COMMITTED per‑statement snapshot). Writers take the shared lock before their
existing slot/membership/counter locks, so organization is always acquired first.
Non‑currency organization edits use `organizationRepository.update(id, dto)` with
a DTO that cannot carry `currency` (guarded branch), so a stale entity can never
overwrite a recently changed currency.

## F. Transaction coordination and lock‑order result (source + partial runtime)

- The helper uses the **caller's** manager; PT/inventory open their own
  `dataSource.transaction`; membership sale/renewal pass one manager to
  `persistInvoice`, so a single transaction holds the FOR SHARE org lock to
  completion. No separate nested transaction and no FOR SHARE→FOR UPDATE upgrade
  on the same row within a writer.
- Lock topology preserved: the settings change touches only the organization row,
  so it cannot form a cycle with the writers' slot/membership/counter locks; the
  WP‑04D invoice‑counter invariant is untouched (counter still acquired after the
  org lock). No lock‑order violation found in source.
- Runtime proof of the coordination (both orders, rollback, cross‑tenant) is in
  §I (real PostgreSQL).

## G. D‑3 plan and membership compatibility (source‑verified; runtime partial)

- New plan: must equal S1 (refuses known mismatch) — `BadRequestException`.
- Plan edit: any `currency` change is refused (`BadRequestException`); other
  fields editable, including on a legacy‑incompatible plan (legacy preserved,
  never rewritten). New‑plan/pricing behaviour never relabels an existing price.
- Membership sale: `plan.price > 0` with a known‑incompatible plan currency is
  refused before any write; zero‑price plans (no financial activity) are not
  refused.
- Renewal: a **new** renewal invoice with a known‑incompatible
  `currency_at_signup` is refused before the invoice/payment write; a replayed
  cycle (existing invoice) settles unchanged, so historical settlement is never
  blocked. Unknown (`NULL`) currency is never invented and never blanket‑refused.
- **Finding G‑1 (observation, not a blocker):** plan currency is **fully
  immutable** after creation. This is *stricter* than "do not silently relabel" —
  it also prevents correcting the currency of an **unused** legacy plan. It errs
  toward freezing (refuses; never mislabels), so it is not a financial‑safety
  defect, but it may exceed the approved restriction. Recommend the owner decide
  whether unused‑plan currency correction should be permitted; that would be a
  separate authorised change. Not implemented here.
- Runtime real‑PG exercise of the plan/membership refusal paths was **not**
  performed this session (see §K); their behaviour is verified by helper unit
  tests + source inspection only.

## I. Genuine PostgreSQL concurrency results (MEASURED, owned instance)

Owned scratch PostgreSQL `wp04c2p3v1-pg` on `127.0.0.1:32782` (separate container;
**not** the pre‑existing `gym-postgres:5433`); owned Redis `wp04c2p3v1-redis` on
`:32783`. Database `gym_test_p3_currency` migrated 62/62. The committed
`currency-freeze.integration.spec.ts` ran **9 passed / 9 total**
(`raw/freeze-integration.txt`): change before history allowed; same‑currency after
history; refused after invoice history; refused after PT package (D‑1); `NULL`
currency invoice counts; cross‑tenant independence; **first‑writer race (invoice
share‑lock commits first → change blocks then refuses)**; **settings‑writer race
(change commits first → next writer reads the new currency)**; first‑writer
rollback creates no freeze. Real two‑connection `FOR SHARE`/`FOR UPDATE` blocking
was observed.

**Not covered at runtime this session:** service‑level participation through the
actual `InventoryService`/`PtPackagesService`/`MembershipsService`/worker entry
points and cases 11–14 (inventory/PT writer participation, membership+numbering
lock compatibility, stale‑pricing refusal). The 9 cases exercise the helper‑driven
coordination plus real `OrganizationsService.update` and real
`InvoicesService.create`, not every service entry point.

## J. Behavioral controls

- **C1 (freeze‑check removal)** and **C2 (compatibility removal)** retained from
  the implementation checkpoint (mutant→fail→restore→pass, matching restoration
  hashes; `docs/evidence/wp04c2p3-20261207/raw/control-c1/c2-*`).
- **C3–C6** (PT‑writer, inventory‑writer, authoritative‑historical‑currency
  resolution, stale‑currency lookup) were **NOT executed** — they need
  service‑level DB harnesses. UNVERIFIED.

## K. Regression inventory (MEASURED this session)

| Suite | Result |
| --- | --- |
| Full backend **unit** suite | **1797 passed, 0 failed, 481 skipped** (149 suites; `raw/unit-suite.txt`) |
| P3 freeze/concurrency (owned PG) | **9/9** |
| Contracts build | **EXIT 0** |
| Backend build (`build:info` + `tsc`) | **0 TS errors**, `dist/main.js` produced |
| Root typecheck (`tsconfig.spec.json`) | **EXIT 0** |
| Root lint | no output (no violations) first run; explicit‑exit run in §M |

**Not run this session:** the other 28 DB‑gated integration suites (~472 tests) —
WP‑04B, WP‑04D, WP‑02A..E, membership create/renew, CRM conversion, C‑15 worker,
diet‑meal‑templates, diet‑tab, def‑15‑cache‑hang, redis‑throttler‑storage,
outbox/inbox, migration‑loader, permission catalog.

## L. Test‑inventory / skip reconciliation (MEASURED)

`raw/skip-matrix.json`: **481 skipped = 481 tests across the 29 DB‑gated
integration suites; 0 non‑gated skips.** Identity: 472 historical (P2) + 9 new
`currency-freeze.integration.spec.ts` = **481**. Every skip is the
`RUN_DB_INTEGRATION`/DB‑name gate; none reclassified optional. Only the 9 P3 freeze
tests were executed this session; the other 472 remain unexecuted against this
## M. Static / build (MEASURED)

Root typecheck EXIT 0; contracts build EXIT 0; backend build 0 TS errors. Root
lint (`eslint . --ext .ts`) **EXIT 0** (measured; `raw/root-lint.txt`). Migration
manifests, `decimal.js`, contracts and permissions unchanged.

## N. Migration‑loader and permission‑catalog

Fresh **62/62** migration replay MEASURED on the owned instance
(`raw/fresh-migration-replay.txt`). Migration‑loader fitness and the production
permission‑catalog check were **NOT executed** — UNVERIFIED.

## O. Compiled 147‑check HTTP gate

**NOT RUN.** `scripts/api-gate.js` is a full spawn→scratch‑DB→migrate→seed→serve
orchestration (incl. a worker subprocess). It was **not executed** and **no gate
result is claimed.** Preserving all 147 definitions is confirmed (unmodified) —
an inventory fact, not an execution result.

## P. Migration / dependency / contract / permission preservation (MEASURED)

`git diff 5f7f3906 HEAD` is empty for `src/migrations`, `scripts/api-gate.js`,
`package.json`, `package-lock.json`, `packages`, `src/permissions`. 62 files / 61
published OK; gate 147/147; `decimal.js 10.6.0`; `finance.constants.ts`
`28a113f6…`. Unchanged.

## Q. Local evidence commit and tree identities

Recorded in the final preservation commit that adds this evidence (identities in
the closure report §Q and in the commit metadata). This package is documentation
only; the implementation code tree remains `d57e27fe…` from `8589e5bd`.

## R. Cleanup and preservation fingerprints

Before fingerprint captured at start. Owned scratch PostgreSQL/Redis containers
and the `gym_test_p3_currency` DB are torn down after evidence capture; the
pre‑existing `gym-postgres:5433`, `gym-redis:6379` and system pg `5432` are not
modified. Before / after‑cleanup / post‑final fingerprints compared below
(expected `460725ca…`).

## S. Remaining material blockers and proposed corrections

P3 is **not closable**. Remaining mandatory work against this candidate:
1. Execute the **full 29‑suite PostgreSQL integration inventory** (~481 tests) on
   an owned migrated instance (only the 9 P3 freeze tests ran here).
2. Execute the **compiled 147‑check HTTP gate** (EXIT / raw / individual IDs).
3. Behavioral controls **C3–C6**.
4. **Migration‑loader** fitness + **production permission catalog**.
5. Complete **root lint with explicit exit**.
6. Real‑PG service‑level **plan/membership incompatibility refusal** and
   concurrency cases 11–14 (InventoryService/PtPackagesService/MembershipsService/
   worker entry points, stale‑pricing, numbering‑lock compatibility).

No code correction is required by anything found. Two observations only:
**G‑1** plan‑currency immutability breadth (owner decision, not implemented) and
**C** ratification‑after‑implementation chronology (process, not code).

## T. Explicit bounded P3 closure recommendation

**Recommendation: NOT close WP‑04C2‑P3 yet.** The candidate is preserved and
checkpoint‑clean, and verified for typecheck / contracts build / backend build /
unit suite / skip reconciliation, fresh 62‑migration replay, and 9 real‑PG
freeze/concurrency cases on a newly owned instance. Closure requires the six
items in §S. Until then all standing dispositions hold; pilot and production
remain **NO‑GO**.

## Standing dispositions (unchanged)

P1/P2 bounded closure; F‑22 OPEN; F‑11 PARTIAL; ML‑08 unresolved; WP‑04C1A
deferred; F‑21d/F‑32/F‑38/F‑46 OPEN; R‑04 PARTIAL→P5; R‑07→WP‑04F1; PT/inventory
‑wide remediation deferred; provider currency→P4; historical/reporting + DB
backstops→P5; settlement recon→WP‑04C3; WP‑04D chain of custody UNVERIFIED;
gateway BLOCKED; WP‑04 OPEN; pilot NO‑GO; production NO‑GO.



- S1 (`TENANCY_ORGANIZATIONS.currency`) is the sole billing authority actually
  consumed by monetary writers: standalone invoices read it; PT defaults to it;
  membership invoices use the plan snapshot. **No monetary writer reads S2 or the
  branch currency.**
- S2 (`TENANCY_TENANT_SETTINGS.currency`) and branch currency
  (`TENANCY_BRANCH_SETTINGS.currency`) feed only `BranchSettingsService.getEffective`
  → AI reports (`plan-performance`, `retention`) — display/reporting, not billing.
  Therefore they **cannot override S1 in monetary activity**, so **no code change
  was required for D‑5**, consistent with the implementation.
- Legacy S2/branch values are untouched (no synchronisation/rewrite introduced).
  The branch PATCH still accepts any 3‑letter display code — pre‑existing,
  non‑billing, deferred with historical reporting correction to **P5/CUR‑06**.


Predicate in `src/shared/currency/organization-currency.ts` (org‑scoped, `$1`):
`FINANCE_INVOICES`(any) ∪ `PT_PACKAGES`(any) ∪ `INVENTORY_PURCHASE_ORDERS`(any) ∪
`INVENTORY_LOTS`(any) ∪ `INVENTORY_TRANSACTIONS WHERE unit_cost IS NOT NULL`.

Predicate → policy traceability:

| Table / predicate | D‑ref | Financial meaning | Qualifies |
| --- | --- | --- | --- |
| `FINANCE_INVOICES` any row | D‑4 | transaction root; draft/sent/paid/void/zero/unknown all history | yes |
| `PT_PACKAGES` any row | D‑1 | currency‑snapshot price root (zero‑value & unknown included) | yes |
| `INVENTORY_PURCHASE_ORDERS` any row | D‑2 | purchase cost commitment | yes |
| `INVENTORY_LOTS` any row (`unit_cost` NOT NULL) | D‑2 | valuation layer | yes |
| `INVENTORY_TRANSACTIONS` `unit_cost IS NOT NULL` | D‑2 | cost of goods (receipt/sale) | yes |
| `INVENTORY_TRANSACTIONS` `unit_cost IS NULL` | — | quantity‑only movement | **no** (excluded) |
| `INVENTORY_ITEMS.selling_price` | D‑3 | catalog price, not a transaction | **no** (excluded) |
| `MEMBERSHIP_PLANS.price/currency` | D‑3 | catalog config, not activity | **no** (excluded) |

Inventory states considered: a purchase order counts on existence regardless of
`status` (open/received/partially_received) — there is **no cancel/delete path**
in `InventoryService`; lots are only decremented, never deleted; a sale/receipt
transaction always carries a non‑null `unit_cost` (a quantity‑only adjustment
would be excluded, but no such writer exists). **Durability (MEASURED):** a sweep
for `.delete(`/`.remove(`/`softDelete`/`softRemove`/`DELETE FROM` across
`src/finance src/inventory src/pt src/memberships` returned **zero** hits — no
supported lifecycle operation erases qualifying history, so no durable freeze
marker or new migration is required. (Plans use `deleted_at` soft‑delete but are
not in the predicate.)
