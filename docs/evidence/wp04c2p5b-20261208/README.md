# WP-04C2-P5b — Ratified currency-aware reporting and database backstops

**Policy/design checkpoint.** Date 2026-12-08. Campaign worktree
`/home/cyberbeast/Projects/gym-saas-campaign-20261201`, branch
`integration/continuation-20261201`, starting HEAD
`b148e976cb9e95d01e11a951aabba8d91e8a2c3a` (tree
`e276a54aa4e1258f6c2c2a4771b52b26b7ed714e`).

This document is the **separate policy/design commit required by §10** of the
P5b ratification, written before any implementation. It records the ratified
owner decisions, the exact approved reporting contracts, the direct consumer
inventory, the exact B1/B2 validation and constraint expressions, the exact
B3/B8 trigger design, the lock-order and concurrency analysis, the historical
compatibility and activation analysis, the R-04 classification, the exact
changed-path allowlist, the acceptance corpus and the deployment/rollback
limitations.

The completed P5 census is **accepted and is not repeated here**. Where a
statement below depends on that census it cites it
(`docs/evidence/wp04c2p5-20261208/README.md` §C, §E, §F, §G).

---

## A. Ratified owner decisions (authoritative register entry for P5-D1…P5-D5)

| # | Decision | Ratified disposition |
| --- | --- | --- |
| **P5-D1** | Reporting contracts (§4/§5 of the ratification) | **APPROVED.** The three reporting paths may change their public response contracts: nullable legacy monetary scalars, explicit currency context, currency-dimensioned totals, explicit unknown-currency exclusion indicators and counts, and directly related shared types. |
| **P5-D2** | Currency validation and error surfaces (§6) | **APPROVED** for the B1/B2 candidates only: an application-level currency validator on the organization create/update DTO with the existing 400 surface, then the additive `NOT VALID` CHECKs once the writer inventory is conformant. B4/B5/B6 stay **REJECTED**; B7/R-07 stay with **WP-04F1**. |
| **P5-D3** | Database immutability and freeze (§7) | **APPROVED WITH GATES.** Invoice-currency immutability and organization currency-freeze triggers are authorized where they establish the invariant with no broad privilege/transaction redesign. A new durable freeze marker is **not required** by the design adopted here (§F.3). |
| **P5-D4** | R-04 overflow classification (§8) | **APPROVED.** A tax-configuration-induced header overflow stays a server-integrity (HTTP 500) classification; every client-attributable overflow stays HTTP 400. |
| **P5-D5** | Zero-value renewal | **CONFIRMED DEFERRED** to WP-04E. No lifecycle change is made or authorized here. |

---

## B. Approved reporting contracts (exact before/after)

Contract surfaces, verified by inspection: the three response interfaces are
declared **only** in `src/finance/services/ledger.service.ts`
(`MemberOutstandingBalance`, `RevenueSummary`/`RevenueSummaryBucket`,
`OutstandingByStatus`/`OutstandingByStatusBucket`).
`packages/contracts` contains **no** reporting type (grep for
`RevenueSummary|OutstandingByStatus|total_revenue|outstanding_balance` over
`packages/` → 0 matches), so no shared contract package changes.

### B.1 `GET /v1/members/{id}/outstanding-balance`

Before (measured shape, P5 §C.2):

```jsonc
{ "member_id", "organization_id",
  "currency": "USD",              // ALWAYS the organization setting
  "outstanding_balance": "130.00", "total_invoiced": "180.00",
  "total_paid": "50.00", "invoice_count": 3,
  "oldest_due_date", "days_overdue", "ageing_bucket" }
```

After:

```jsonc
{ "member_id", "organization_id",
  "currency": "USD" | null,             // single known transaction currency, no unknown rows
  "outstanding_balance": "60.00" | null,
  "total_invoiced": "100.00" | null,
  "total_paid": "40.00" | null,
  "invoice_count": 1,                   // NON-monetary: total across every currency row
  "oldest_due_date", "days_overdue", "ageing_bucket",
  "currency_totals": [                  // one row per currency actually present
    { "currency": "USD" | null, "is_unknown": false,
      "total_invoiced": "100.00", "total_paid": "40.00",
      "outstanding_balance": "60.00", "invoice_count": 1 } ],
  "unknown_currency_excluded": false,
  "unknown_currency_note": null | "1 invoice has no recorded currency; its 30.00 is excluded from outstanding_balance" }
```

### B.2 `GET /v1/financial-reports/revenue-summary`

Before: `total_revenue: string` (a cross-currency sum labelled by nothing);
bucket `currency` = the **organization setting**.

After:

```jsonc
{ "organization_id", "from", "to", "period", "branch_id",
  "total_revenue": "40.00" | null,
  "total_revenue_currency": "USD" | null,
  "buckets": [ { "period_start", "branch_id", "currency": "USD" | null,
                 "payment_count", "revenue_amount" } ],   // currency = TRANSACTION currency
  "currency_totals": [ { "currency", "is_unknown", "revenue_amount", "payment_count" } ],
  "unknown_currency_excluded": false }
```

### B.3 `GET /v1/financial-reports/outstanding-by-status`

Before: `total_outstanding: string`; buckets carry **no currency at all**.

After:

```jsonc
{ "organization_id",
  "total_outstanding": "60.00" | null,
  "total_outstanding_currency": "USD" | null,
  "buckets": [ { "status", "ageing_bucket", "invoice_count",
                 "total_invoiced", "total_paid", "outstanding_balance",
                 "currency": "USD" | null } ],              // APPENDED last
  "currency_totals": [ { "currency", "is_unknown", "total_invoiced", "total_paid",
                         "outstanding_balance", "invoice_count" } ],
  "unknown_currency_excluded": true,
  "unknown_currency_note": "1 invoice has no recorded currency; its 30.00 is excluded from total_outstanding" }
```

**Deviation from the P5 §E.3 sketch, recorded deliberately.** §E.3 sketched R3's
`buckets` as `UNCHANGED`. That sketch is not implementable under the binding §4
semantics: with the view now grouped by transaction currency, a bucket that
omitted the currency would itself be a cross-currency denominated total — the
exact aggregation §4 forbids. `buckets[].currency` is therefore **appended** to
the R3 bucket (an additive JSON field) and the bucket cardinality becomes
(status, ageing_bucket, currency). Every monetary field in a bucket is then
same-currency by construction. `currency_totals` and the scalar rule are as
sketched.

### B.4 Binding scalar rule (all three paths)

A legacy monetary scalar (`currency`, `outstanding_balance`, `total_invoiced`,
`total_paid`, `total_revenue`, `total_revenue_currency`, `total_outstanding`,
`total_outstanding_currency`) is populated **iff** the relevant monetary
population contains

1. exactly one distinct **known** currency, and
2. **no** unknown-currency row.

Otherwise the scalar is `null` — never `0`, never one currency picked out of
several. Consequences, each required by §4:

- **Empty population** (no monetary rows at all): the scalar keeps today's bytes
  (`"0.00"`) and the currency is the organization setting, `currency_totals` is
  `[]`, `unknown_currency_excluded` is `false`. An empty population is *not* a
  denomination claim about history; it is the existing, contract-preserving
  answer for a population that contains no money.
- **All-unknown population**: scalars are `null`, one `is_unknown` row is
  present, `unknown_currency_excluded` is `true`. Distinguishable from empty by
  `currency_totals.length` and the exclusion flag.
- **Mixed known currencies**: scalars are `null`, `unknown_currency_excluded` is
  `false`, `currency_totals.length > 1`.
- **Known zero-value records** stay inside their own known currency group with
  `0.00` and are never reclassified as unknown.

### B.5 Exclusion-count unit, defined per metric

| Path | Unknown row identity | Count field and unit |
| --- | --- | --- |
| B.1 member outstanding | `currency_totals[is_unknown]` | `invoice_count` = number of distinct **outstanding invoices** of that member whose `FINANCE_INVOICES.currency` is `NULL` |
| B.2 revenue summary | `currency_totals[is_unknown]` | `payment_count` = number of **succeeded payments** in the requested window/branch whose parent invoice currency is `NULL` (refunds stay netted into `revenue_amount`, never counted, matching the existing convention) |
| B.3 outstanding by status | `currency_totals[is_unknown]` | `invoice_count` = number of distinct **outstanding invoices** of the organization whose currency is `NULL` |

`unknown_currency_note` restates the count and the excluded amount in one
sentence for B.1/B.3 (the two paths where §E.3 specified it). B.2 discloses the
same fact structurally through the `is_unknown` row and the flag.

---

## C. Direct consumer inventory (measured)

Method: `grep -rn 'outstanding-balance|revenue-summary|outstanding-by-status|outstanding_balance|total_revenue|total_outstanding|RevenueSummary|OutstandingByStatus'`
over `src/`, `apps/`, `packages/`, excluding `node_modules`.

| Consumer | Kind | Affected? |
| --- | --- | --- |
| `src/finance/services/ledger.service.ts` | producer + contract declaration | **yes** — rewritten |
| `src/finance/controllers/financial-reports.controller.ts` | pass-through | no (returns the service value unchanged) |
| `src/finance/controllers/member-outstanding-balance.controller.ts` | pass-through | no |
| `src/finance/services/ledger.service.spec.ts` | unit spec | **yes** — updated for the new contract |
| `src/finance/controllers/ledger.controller.spec.ts` | controller spec | no (asserts delegation only) |
| `apps/web/**` | frontend | **none exists** |
| `packages/contracts/**` | shared contracts | **none exists** |
| `scripts/api-gate.js` | compiled HTTP gate | one check (`fin-08`) asserts **only** `status === 200`; no shape assertion, so it stays byte-identical |

**Recorded fact: there is no frontend consumer of the three reporting
endpoints.** `apps/web/src/lib/finance-api.ts` mirrors only
`/v1/invoices*` and `/v1/payments*`; the payments page renders invoice-list rows,
whose `outstanding_amount` comes from `InvoicesService`, not from the ledger
views. Consequently the "directly affected frontend consumer corrections"
authorized in §5 of the ratification are **zero paths** — there is nothing to
correct, and inventing a consumer in order to "fix" it would be fabricated work.
This also means no application consumer can silently combine denominations today,
and the required behaviours of §5 ("separate known-currency totals displayed
correctly", "unknown-currency exclusions disclosed") are properties of the JSON
contract that a future consumer must honour; they are pinned by the server tests
in §L rather than by a UI assertion, which is stated as a limitation.

### C.1 Coordinated rollout and version compatibility

The change is additive except for four nullability widenings
(B.1 `currency`, `outstanding_balance`, `total_invoiced`, `total_paid`;
B.2 `total_revenue`; B.3 `total_outstanding`) and one meaning change
(bucket `currency` = transaction currency). A client compiled against the old
contract still parses every response; a client that *assumes* a non-null scalar
must be updated whenever its tenant holds a mixed or partly-unknown population.
Required rollout:

1. Deploy the server with the new contract.
2. Single-currency tenants with no unknown rows observe byte-identical scalars, so
   no client change is needed for them.
3. Any client that renders a scalar must be updated to handle `null` and to render
   `currency_totals` when present, **before** a tenant is allowed to hold
   mixed-currency history. Since no such client exists in this repository, the
   obligation is a downstream/consumer-integration note, not a code change here.

Limitation, stated plainly: there is **no** version negotiation on these routes
(the URIs are unversioned in practice — `/v1/financial-reports/...`) and no
feature flag, so a server-first deployment is the only supported order. The old
misleading bytes cannot be restored without reverting the migration.

---

## D. P5-D2 — B1/B2 validation and constraint expressions (exact)

### D.1 The invariant

- **B2**: `TENANCY_ORGANIZATIONS.currency` — the authoritative billing currency —
  is a 3-letter upper-case code.
- **B1**: `FINANCE_INVOICES.currency` is either `NULL` (unknown, CUR-10) or a
  3-letter upper-case code.

Deliberately **not** part of the invariant: any closed currency allowlist. P4's
seven provider-supported currencies are a *provider* capability set, not an
internal currency allowlist, and are not re-used here. `JPY` stays in every
public contract it appears in; `CUR-11` legacy codes stay accepted;
`tenancy/dto/update-branch-settings.dto.ts`'s `^[A-Za-z]{3}$` (S3, lower case
allowed) is untouched and remains a non-authority.

### D.2 Existing violating states in the schema as shipped

Measured on a fresh replay of the accepted 62 migrations:
`TENANCY_ORGANIZATIONS` has **no** CHECK constraint and `currency varchar(3) NOT
NULL`; `FINANCE_INVOICES.currency` is `varchar(3)` nullable with no default and no
CHECK (P5 §F.1). The repository seeds and fixtures write `'USD'`, `'EUR'`,
`'INR'`, `'GBP'`, `'AED'`, `'JPY'` — all conformant. No repository writer and no
fixture writes a non-conformant organization currency into the database (the
lower-case strings found by grep are provider request-body expectations and a
PT-package input that the service upper-cases before persisting).

### D.3 Application writer inventory (the gate for activation)

| Writer | Path | Conformant today? |
| --- | --- | --- |
| organization create | `OrganizationsService.create` ← `CreateOrganizationDto` | **no** — `@IsString()` only → fixed in D.4 |
| organization update | `OrganizationsService.update` ← `UpdateOrganizationDto` | **no** — `@IsString()` only → fixed in D.4 |
| standalone invoice | `InvoicesService.resolveTransactionCurrency` → org currency | inherits the above |
| membership-linked invoice | `InvoicesService.resolveTransactionCurrency` → `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` | yes for every API writer: the snapshot is copied from `MembershipPlan.currency`, which `CreateMembershipPlanDto`/`UpdateMembershipPlanDto` constrain with `@IsIn(['USD','EUR','GBP','CAD','AUD','INR','JPY','AED'])`; PT packages upper-case theirs |

Because the membership snapshot is copied from a plan whose currency **is**
constrained to an upper-case allowlist, B1's writer inventory is conformant for
every writer reachable through the API, and a `NOT VALID` CHECK on
`FINANCE_INVOICES.currency` cannot reject an accepted flow.


**Order of operations actually implemented (required by §6):**

1. Record the invariant (this section).
2. Application validation on the organization DTOs — the only writer that feeds
   the *authoritative* currency (`@Matches(/^[A-Z]{3}$/)`, existing 400 surface
   through the global `ValidationPipe` in `src/main.ts`).
3. Verify actual error classification (a bad code → **400**; a bad persisted row
   → the existing server-integrity path, unchanged).
4. Establish historical/new-write compatibility (§F below).
5. Activate the additive database constraints **only where the writer inventory is
   conformant**.

**Result of step 4, and the bounded consequence.** Both the authoritative
organization currency and every API-derived transaction currency are conformant,
so neither constraint rejects a supported write. The residual exposure is narrow
and recorded rather than designed around:

- **B2 CHECK is activated**: `TENANCY_ORGANIZATIONS.currency` is upper-case
  3-letter for every row touched from now on. Existing rows are not validated
  (`NOT VALID`), so no legacy row is refused, and no `NOT NULL`/denomination
  change is made.
- **B1 CHECK is activated as `NOT VALID` with the same lexical rule.** It refuses
  a non-conformant *invoice* currency on new writes. The only way to reach a
  non-conformant invoice currency is a **direct repository/SQL insert** of a
  membership whose `currency_at_signup` bypasses the plan DTO — a fixture or
  legacy-data path, not a supported writer — plus any pre-existing legacy row,
  which `NOT VALID` deliberately does not touch. If such a row ever existed, the
  failure would surface as `23514` at invoice time (server-integrity 500, not
  400). This is recorded in §R of the report as an open limitation with the
  smallest further decision it needs.


### D.4 Exact expressions

```sql
-- B2 (TENANCY_ORGANIZATIONS)  — NOT VALID, validated on new writes only
ALTER TABLE "TENANCY_ORGANIZATIONS"
  ADD CONSTRAINT "CHK_tenancy_organizations_currency_format"
  CHECK ("currency" ~ '^[A-Z]{3}$') NOT VALID;

-- B1 (FINANCE_INVOICES)       — NOT VALID, NULL (unknown) stays legal
ALTER TABLE "FINANCE_INVOICES"
  ADD CONSTRAINT "CHK_finance_invoices_currency_format"
  CHECK ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$') NOT VALID;
```

`NOT VALID` is the mechanism CUR-07 and §6 require: it enforces every subsequent
INSERT/UPDATE and validates nothing historical. No `VALIDATE CONSTRAINT` is run,
because validating would either fail on a legacy row or silently bless one.

### D.5 Error surfaces preserved

| Condition | Surface | Changed? |
| --- | --- | --- |
| client submits a non-3-letter organization currency | **400** via `ValidationPipe` | new, approved (§6 "existing compatible client-validation mechanisms") |
| persisted `TENANCY_ORGANIZATIONS.currency` violates the lexical rule and is updated | **23514 → 500** server-integrity | by design; not converted to 400 |
| non-conformant invoice currency on a new write | **23514 → 500** server-integrity | by design |
| `MoneyIntegrityError` | **500** | unchanged |
| `MoneyInputError` | **400** | unchanged |

There is **no** blanket conversion of `23514` or `MoneyIntegrityError` into 400.

---

## E. P5-D3 — B3/B8 trigger design, locks and concurrency (exact)

### E.1 Objects created (additive only; no privilege or grant change)

| Object | Type | Table |
| --- | --- | --- |
| `finance_invoice_currency_immutable()` | function | — |
| `TRG_finance_invoices_currency_immutable` | BEFORE UPDATE FOR EACH ROW | `FINANCE_INVOICES` |
| `tenancy_organization_currency_frozen()` | function | — |
| `TRG_tenancy_organizations_currency_frozen` | BEFORE UPDATE FOR EACH ROW | `TENANCY_ORGANIZATIONS` |
| `finance_organization_history_share_lock()` | function | — |
| `TRG_finance_invoices_org_share` | BEFORE INSERT FOR EACH ROW | `FINANCE_INVOICES` |
| `TRG_pt_packages_org_share` | BEFORE INSERT FOR EACH ROW | `PT_PACKAGES` |
| `TRG_inventory_purchase_orders_org_share` | BEFORE INSERT FOR EACH ROW | `INVENTORY_PURCHASE_ORDERS` |
| `TRG_inventory_lots_org_share` | BEFORE INSERT FOR EACH ROW | `INVENTORY_LOTS` |
| `inventory_transaction_org_share_lock()` | function | — |
| `TRG_inventory_transactions_org_share` | BEFORE INSERT FOR EACH ROW | `INVENTORY_TRANSACTIONS` |

Two functions for the share lock rather than one: a single function that tests
`TG_TABLE_NAME = 'INVENTORY_TRANSACTIONS' AND NEW.unit_cost IS NULL` would
reference a field the other four tables do not have, and PL/pgSQL resolves record
fields when the whole expression is planned — not lazily. Two small functions are
correct where one clever one is a runtime error waiting to happen.

### E.2 B3 — invoice currency immutability

```sql
IF OLD.currency IS NOT NULL AND NEW.currency IS DISTINCT FROM OLD.currency THEN
  RAISE EXCEPTION 'FINANCE_INVOICES.currency is immutable once established (invoice %)', OLD.id
    USING ERRCODE = 'integrity_constraint_violation';
END IF;
```

Refuses `code → other code` and `code → NULL`. **Permits** `NULL → code`, which
§7 requires to stay possible for separately authorized authoritative provenance,
and every non-currency update. No `NOT NULL`, no denomination invented, no
historical row touched. Existing supported historical `NULL` rows keep working
(they are only affected if someone tries to *change* a non-null value on them,
which cannot happen for a NULL row).

### E.3 B8 — organization billing currency freeze

```sql
IF NEW.currency IS DISTINCT FROM OLD.currency THEN
  IF EXISTS (SELECT 1 FROM "FINANCE_INVOICES"  WHERE organization_id = NEW.id)
  OR EXISTS (SELECT 1 FROM "PT_PACKAGES"       WHERE organization_id = NEW.id)
  OR EXISTS (SELECT 1 FROM "INVENTORY_PURCHASE_ORDERS" WHERE organization_id = NEW.id)
  OR EXISTS (SELECT 1 FROM "INVENTORY_LOTS"    WHERE organization_id = NEW.id)
  OR EXISTS (SELECT 1 FROM "INVENTORY_TRANSACTIONS" WHERE organization_id = NEW.id AND unit_cost IS NOT NULL)
  THEN
    RAISE EXCEPTION '...' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END IF;
```

The predicate is character-for-character the approved P3 predicate in
`src/shared/currency/organization-currency.ts` (`APPLICABLE_HISTORY_EXISTS_SQL`,
D-1…D-4): every invoice row (draft/void/zero/NULL included), every PT package,
every purchase order, every lot, and only `INVENTORY_TRANSACTIONS` rows that
carry a `unit_cost`. Same-currency submissions and pre-history changes pass
untouched.

### E.4 Why no durable freeze marker (the smallest design)

The freeze state is **derived from the durable financial rows themselves**, which
are append-only in this repository (no `DELETE` path exists for
`FINANCE_INVOICES`, `PT_PACKAGES`, `INVENTORY_PURCHASE_ORDERS`,
`INVENTORY_LOTS` or `INVENTORY_TRANSACTIONS`; credit notes are voided, invoices
are voided, nothing is removed). A separate marker column would add:

- a second, mutable representation of the same fact (the pattern CUR-02 and the
  P2 design explicitly rejected), plus
- an `AFTER INSERT … UPDATE organization` write inside every monetary writer's
  transaction — a **FOR SHARE → FOR NO KEY UPDATE lock upgrade** on the
  organization row. Two concurrent writers both holding FOR SHARE and both
  upgrading is the textbook deadlock §7 forbids, so a marker would *weaken*
  concurrency safety, not strengthen it.

Since §7 makes the marker conditional ("*if* the accepted design requires a new
durable freeze marker") and this design does not, none is implemented. No
`currency_frozen_at` column is added, so §13's marker verifications
(initialization, monotonicity, rollback) are **not applicable** and are not
claimed.

### E.5 Lock-order and concurrency analysis

| Question (§7) | Answer established by design |
| --- | --- |
| Isolation / visibility | READ COMMITTED throughout (TypeORM default; no `REPEATABLE READ` in the repository). Each PL/pgSQL statement inside a trigger takes a fresh snapshot, so the existence query inside the BEFORE UPDATE trigger sees work committed while the UPDATE was blocked on the row lock. The application already relies on the same property (`lockOrganizationBillingCurrencyForChange` documents it). |
| Shared organization coordination | Every qualifying first writer takes `FOR SHARE` on its `TENANCY_ORGANIZATIONS` row — in the application since P3 (`lockOrganizationBillingCurrencyForWrite`), and now also in the database via the five BEFORE INSERT triggers, so a **direct-SQL** writer participates identically. A currency change takes `FOR NO KEY UPDATE` implicitly through `UPDATE`, which conflicts with `FOR SHARE`. |
| Lock acquisition order | Organization row **first**, always: the application takes it before slot → membership → invoice-counter → invoice; the DB trigger takes it at the history insert, where the application already holds it (so no new acquisition and no upgrade); the settings change touches only the organization row. No path acquires the organization row after a Finance row. |
| Direct SQL writes | `UPDATE "FINANCE_INVOICES" SET currency = …` now raises; `UPDATE "TENANCY_ORGANIZATIONS" SET currency = …` now raises once history exists; a direct `INSERT INTO "FINANCE_INVOICES"` takes the same FOR SHARE the application takes. |
| P3 freshness / first-writer invariants | Preserved: the writer still reads the currency under the shared lock, so a change that commits first is observed, and a writer that commits first makes the change refuse. Both orderings are re-verified on real connections (§J of the report). |
| Membership renewal and invoice-counter lock compatibility | Unchanged: those locks are taken *after* the organization lock in both the application and the trigger path, so the existing slot → membership → counter order is preserved and no cycle is introduced. |
| Multi-row transaction / lock upgrade | A single transaction holding FOR SHARE that then updates the organization currency would upgrade to FOR NO KEY UPDATE. No supported path does both; it is **not** claimed safe and is recorded as a documented boundary. The marker write that *would* force this upgrade in ordinary writers is exactly what E.4 avoids. |
| Rollback semantics | Both triggers and the existence predicate are transaction-scoped and read committed data only, so a rolled-back writer leaves no trace and creates no freeze (re-verified). |
| Cross-tenant independence | Every predicate is keyed on the row's own `organization_id`; two tenants share no row lock. |
| Cost, stated plainly | An organization-row write (including a non-currency edit such as `points_expiry_days` or `name`) now conflicts with an in-flight FOR SHARE from a concurrent monetary writer for that organization, where before only an FK `FOR KEY SHARE` was held (which does not conflict). This is *additional blocking*, bounded to the writer's transaction, with no lock-order inversion; it is measured in §J rather than asserted. |
| What is **not** claimed | A write-time trigger does not validate monetary reads an arbitrary SQL client performed earlier in its own transaction, and nothing here protects a privileged user who can disable triggers or alter the schema. P0-03B3 (production roles and grants) remains separate and untouched. |

### E.6 Rollback

`down()` drops the five triggers, the four functions and the two CHECK
constraints. That is lossless (no data change, no column added), so — unlike a
column-dropping migration — it is a genuine reverse step; reverting it re-opens
the enforcement gap and is therefore a *code* rollback, not a production recovery
plan (§J).

---

## F. Reporting implementation and additive migrations

### F.1 Mechanism: an append-only builder option

`src/finance/ledger-views.constants.ts` documents and enforces an append-only
rule: a builder must never change what an existing migration renders. The new
shape therefore lives behind a **new** option and only a **new** migration passes
it:

```ts
export interface LedgerViewSqlOptions {
  includeP302Terms?: boolean;
  /** Render the currency dimension from the authoritative TRANSACTION
   *  (FINANCE_INVOICES.currency) rather than the mutable organization setting.
   *  Defaults to `false` so every pre-P5 migration keeps its exact bytes. */
  includeTransactionCurrency?: boolean;
}
```

### F.2 New migration inventory (exactly two files, both additive)

| # | File | Contents |
| --- | --- | --- |
| 63 | `src/migrations/1798000000000-AddCurrencyDimensionToFinanceLedgerViews.ts` | three `CREATE OR REPLACE VIEW` statements rendered with `includeTransactionCurrency: true`; `down()` drops the three views (the established reversal — views hold no data, and `migration:run` recreates them) |
| 64 | `src/migrations/1798000000001-AddCurrencyIntegrityBackstops.ts` | the two `NOT VALID` CHECKs of §D.4, the four functions and the five triggers of §E.1; `down()` drops them |

No other migration is added. All 62 accepted migration files stay byte-identical.

### F.3 View changes (exact)

| View | Change |
| --- | --- |
| `V_FINANCE_MEMBER_OUTSTANDING` | `currency` now renders `i."currency"` (was `o."currency"`); the `TENANCY_ORGANIZATIONS` join is dropped because nothing else in the view used it; `GROUP BY` gains `i."currency"`. Column names, order and types are unchanged, so `CREATE OR REPLACE VIEW` applies to an existing database. |
| `V_FINANCE_REVENUE_BY_PERIOD` | `currency` now renders the parent invoice's currency: the payment branch joins `FINANCE_INVOICES` on (`id`, `organization_id`), the refund branch joins refund → payment → invoice. Grouping keys unchanged otherwise. |
| `V_FINANCE_OUTSTANDING_BY_STATUS` | `currency` **appended** as the last column (the only position `CREATE OR REPLACE VIEW` permits) and added to `GROUP BY`; `currency` is carried through the inner query as `i."currency"`. |

`finance`/`PT`/`inventory` write paths are untouched: the views are read-only
projections, so no monetary value, no currency snapshot and no row is modified.

### F.4 Historical compatibility of the views

Reading history through the new views changes **no stored value**: a pre-P2 row
with `currency IS NULL` renders a `NULL` currency group instead of being folded
into the setting's group. That is the whole point of the change and it is
verified against the exact P5 fixture (USD 100 / EUR 50 / unknown 30, payments
USD 40 / EUR 10) plus a fresh-replay and an upgrade-from-62 test.

### F.5 Migration activation behaviour

- Both migrations are plain DDL inside TypeORM's per-migration transaction, so
  `migration:run` applies each atomically. `ALTER TABLE … ADD CONSTRAINT …
  NOT VALID` takes `SHARE ROW EXCLUSIVE` for the duration of that statement (it
  does not rewrite the table and does not scan rows); `CREATE OR REPLACE VIEW`
  takes `ACCESS EXCLUSIVE` on the view only; `CREATE TRIGGER` on a table takes
  `SHARE ROW EXCLUSIVE`. No `VALIDATE CONSTRAINT` and no table rewrite is
  performed, so the only locking risk is a brief exclusive lock on the view
  definitions — recorded, not claimed as zero-downtime.
- Loader discovery is verified by the existing `__specs__` contract
  (`src/migrations/__specs__/migration-loader.contract.spec.ts`): the new files
  export only `class … implements MigrationInterface` plus no top-level function,
  so the 13-digit-timestamp rule and the "no exported helper in `src/migrations`"
  rule both hold.

---

## G. R-04 classification (P5-D4)

Unchanged from the verified P5 disposition (§G of the accepted package): a direct
invalid client value and a computed overflow attributable solely to the client's
own operands (including the multi-line running-sum case) stay **HTTP 400**; a
tax-configuration-induced header overflow and corrupted stored data stay
**server-integrity (HTTP 500)**; a valid large reporting aggregate is not an
error at all. **No code, no tax policy and no accounting rule changes** in P5b.
The one thing P5b adds is a *contract* consideration: `sumMoney` is exact, so the
new currency-dimensioned totals remain exact for arbitrarily large aggregates —
asserted by an acceptance case with ten `numeric(15,2)` maxima.

---

## H. Exact permanent changed-path allowlist

**Source (permanent):**

1. `src/finance/ledger-views.constants.ts` — one new option + the transaction-currency rendering.
2. `src/finance/ledger.service.ts` — contract interfaces + currency-dimensioned aggregation.
3. `src/tenancy/dto/create-organization.dto.ts` — `@Matches(/^[A-Z]{3}$/)`.
4. `src/tenancy/dto/update-organization.dto.ts` — `@Matches(/^[A-Z]{3}$/)`.
5. `src/migrations/1798000000000-AddCurrencyDimensionToFinanceLedgerViews.ts` (new).
6. `src/migrations/1798000000001-AddCurrencyIntegrityBackstops.ts` (new).

**Tests (permanent):**

7. `src/finance/services/ledger.service.spec.ts` — updated + new aggregation cases.
8. `src/finance/ledger.constants.spec.ts` — pins the new option's default-off property.
9. `src/migrations/__specs__/1798000000000-AddCurrencyDimensionToFinanceLedgerViews.spec.ts` (new).
10. `src/migrations/__specs__/1798000000001-AddCurrencyIntegrityBackstops.spec.ts` (new).
11. `src/tenancy/dto/organization-currency.dto.spec.ts` (new) — the 400 surface.
12. `src/finance/services/ledger-reporting-currency.integration.spec.ts` (new) — the 15-case corpus on real PostgreSQL.
13. `src/finance/services/currency-backstops.integration.spec.ts` (new) — B1/B2/B3/B8 + concurrency on real PostgreSQL.
14. `src/finance/services/currency-representation.integration.spec.ts` — **legitimately amended** (§H.1).
15. `src/finance/services/provider-currency.integration.spec.ts` — **legitimately amended** (§H.1).

**Documentation:** `docs/evidence/wp04c2p5b-20261208/**` only.

**Not changed:** any of the 62 accepted migrations, `scripts/api-gate.js`,
`package.json`, `package-lock.json`, `packages/**`, `apps/**`, any entity,
`src/shared/currency/organization-currency.ts`, `src/finance/services/invoices.service.ts`,
ESLint/TS configuration, CI workflows, event contracts, permissions.

### H.1 The two amended integration specs, and why the amendment preserves them

Both P2 and P4 specs reproduce *historical* facts by writing them after the fact.
They predate the backstop, so what was a faithful fixture is now (correctly) an
operation the approved invariant forbids. Each amendment keeps every original
assertion and changes only the *materialisation mechanism*:

| Spec / case | Before | After | Claim preserved |
| --- | --- | --- | --- |
| `provider-currency` fixture | create the invoice via the service, then `UPDATE … SET currency` | **insert** the invoice already carrying the target currency (the mechanism `currency-freeze.integration.spec.ts` already uses), so nothing is mutated | every assertion about the provider request/refusal is unchanged; the invoice still disagrees with the organization setting |
| `currency-representation` "does not re-denominate a historical invoice when the organization currency changes" | change the setting *after* history exists | change the setting **before** any history exists, create the invoice, then assert the *later* change is refused | the invoice keeps the currency it was recorded in; new roots take the setting; immutability is now enforced by two layers |
| `currency-representation` "resolves linked records through the invoice" | change the setting after an invoice exists | materialise the historical invoice with `INR` directly (the setting stays `USD`) | linked payment/credit/refund still resolve to `INR` through the parent key |
| `currency-representation` "leaves reporting currency unchanged (still joined from the organization)" | asserted the **CUR-06 defect** (view currency = setting) | asserts the **new** semantics (view currency = transaction currency) | this is exactly the property P5 was authorized to change — the old assertion pinned the defect and cannot survive the fix |

Nothing is deleted, renamed or disabled, and no assertion is weakened; every
amendment is listed in the report with its before/after text.

---

## I. Acceptance corpus (15 retained cases + directly necessary additions)

| # | Case | Expected |
| --- | --- | --- |
| 1 | same-currency aggregation (USD only) | scalars byte-identical to today; one known `currency_totals` row |
| 2 | multiple known currencies (USD + EUR) | scalars `null`; `unknown_currency_excluded = false`; two known rows |
| 3 | mixed known + unknown | scalars `null`; `unknown_currency_excluded = true`; note names count and amount |
| 4 | all-unknown population | scalars `null`; one `is_unknown` row; nothing presented as a known code |
| 5 | no financial records | scalars `"0.00"`, currency = setting, `currency_totals = []` |
| 6 | known zero-value records | `0.00` retained inside its known currency; not unknown |
| 7 | large exact aggregates (ten max `numeric(15,2)`) | exact, no cent loss |
| 8 | refunds and credit notes | netted per currency (revenue / outstanding respectively) |
| 9 | Model A semantics | `max(0, total − paid − credited)` per currency |
| 10 | setting change after history | no relabelling; historical rows keep their own code |
| 11 | tenant isolation | a second organization's rows never appear |
| 12 | existing contract preservation | single-currency responses byte-identical to the P4 baseline |
| 13 | R-04 direct overflow | 400, no writes |
| 14 | R-04 computed (multi-line) overflow | 400, no number allocated, no event |
| 15 | tax-induced header overflow | 500, complete rollback |

Directly necessary additions: (a) the exact P5 §C.2 fixture (USD 100 + EUR 50 +
unknown 30, payments USD 40 + EUR 10) through **both** the view and the HTTP
contract; (b) no double counting through the one-to-many joins (invoice with two
payments and two credit notes); (c) filtering and status preservation on the
revenue path; (d) the B1/B2/B3/B8 database cases required by §13.

---

## J. Deployment and rollback limitations

- No production migration is executed and no production data is read.
- `down()` of the *view* migration drops the three views; it does **not** restore
  the pre-P5 definition. A revert is therefore all-or-nothing across code +
  migration.
- `down()` of the *backstop* migration is lossless, but re-opens the enforcement
  gap for any window between the revert and a re-deploy.
- The contract change is server-first and unversioned; see §C.1.
- No claim is made that this package closes O-2/R-1, D-1/D-2/D-3, provider
  refunds, WP-04E, WP-04F1/F2/F3, WP-05 or P0-03B3.

