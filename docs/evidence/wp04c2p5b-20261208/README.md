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

---

## K. Implementation (what actually changed)

| Path | Change |
| --- | --- |
| `src/finance/ledger-views.constants.ts` | new `includeTransactionCurrency` option (default `false`) plus three small helpers; the three builders render `i."currency"` and group by it only when the option is set |
| `src/migrations/1798000000000-AddCurrencyDimensionToFinanceLedgerViews.ts` | **new**; three `CREATE OR REPLACE VIEW` statements in the transaction-currency era |
| `src/finance/ledger.service.ts` | new response contracts + currency-dimensioned aggregation (`singleKnownCurrency`, `fold*RowsByCurrency`, notes); `toDateString` hoisted to module scope |
| `src/tenancy/dto/create-organization.dto.ts` | `@Matches(/^[A-Z]{3}$/)` on `currency` |
| `src/tenancy/dto/update-organization.dto.ts` | `@Matches(/^[A-Z]{3}$/)` on `currency` |
| `src/migrations/1798000000001-AddCurrencyIntegrityBackstops.ts` | **new**; two `NOT VALID` CHECKs, four functions, five triggers |

Tests added: `src/migrations/__specs__/1798000000000-…spec.ts` (10),
`src/migrations/__specs__/1798000000001-…spec.ts` (14),
`src/tenancy/dto/organization-currency.dto.spec.ts` (6),
`src/finance/services/ledger-reporting-currency.integration.spec.ts` (14),
`src/finance/services/currency-backstops.integration.spec.ts` (20), plus 9 new cases in
`ledger.service.spec.ts`. Amended: `currency-representation.integration.spec.ts`,
`provider-currency.integration.spec.ts` (§H.1).

`src/finance/ledger.constants.spec.ts` was listed in the allowlist but needed no
change: the append-only property it would have pinned is pinned instead by the new
migration spec, against the real builders.

---

## L. Verification — what was run, and the measured result

Every row below is a command **executed by this package**, with its own log.

| Run | Command shape | Result | Log |
| --- | --- | --- | --- |
| Root typecheck | `npm run typecheck` | **EXIT 0** | `raw/typecheck.log.txt` |
| Root lint (final content) | `npx eslint . --ext .ts` | **EXIT 0** | `raw/lint.txt` |
| Backend build | `npm run build` | **EXIT 0**, `sha256:74744d97…`, **419** source files | `raw/build.log.txt` |
| Fresh migration replay (64) | `migration:run` on an empty DB | **64/64 executed, EXIT 0** | `raw/migration-fresh-replay.log.txt` |
| Upgrade 62 → 64 | baseline worktree 62, then this tree | **exactly 2 new migrations, ledger 64** | `raw/upgrade-62-to-64.log.txt` |
| Schema drift, upgrade vs fresh | columns / constraints / triggers diff | **IDENTICAL** (806 columns, 227 constraints) | `raw/schema-*.txt` |
| Reporting acceptance (real PG) | 14 cases | **14 passed** | `raw/reporting-integration.log.txt` |
| Database backstops + concurrency | 20 cases | **20 passed** | `raw/backstops-integration.log.txt` |
| P2 acceptance (amended) | 11 cases | **11 passed** | `raw/p2-integration.log.txt` |
| P3 acceptance (unchanged) | 9 cases | **9 passed** | `raw/p3-integration.log.txt` |
| P4 acceptance (fixture amended) | 10 cases | **10 passed** | `raw/p4-integration.log.txt` |
| Outbox leases | 4 cases | **4 passed** | `raw/outbox-lease.log.txt` |
| Full hermetic suite | `npx jest` | **1916 passed, 525 skipped, 0 failed** | `raw/hermetic-suite.log.txt` |
| Gated inventory, pass 1 (name-agnostic) | `jest --runInBand --testPathPattern integration` | **213 passed** (19 suites) | `raw/gated-inventory-pass1.log.txt` |
| Gated inventory, named databases | 14 named suites | **187 passed, 9 failed (pre-existing)** | `raw/gated-inventory-named.log.txt`, `raw/gated-baseline-ab-proof.log.txt` |
| Compiled HTTP gate | `api:gate --built` | **147 passed, 0 failed, 0 skipped, EXIT 0** | `raw/compiled-http-gate.log.txt` |
| Gate check inventory | `api-gate --list-checks` | **147 lines, 0 duplicates**, sha256 `aea98abf…f7255` | `raw/gate-check-inventory.txt` |
| Web typecheck / lint / tests / build | `apps/web` | **EXIT 0 / 0 errors / 82 passed / EXIT 0** | `raw/web-gates.log.txt`, `raw/web-build.log.txt` |
| Permission catalog (read-only) | scratch harness on the final ledger | **PASS for every expressible assertion** | `raw/permission-catalog.txt` |
| Behavioural controls | 6 mutants | **6 detected, 6 restored** | `raw/behavioral-controls.log.txt` |

### L.1 The append-only rule, proven byte-for-byte before writing any migration

The pre-change builders were extracted from `HEAD`, compiled next to the new ones and
rendered for both pre-P5 eras. Both JSON dumps hash to
`379eb76f506f17531bc52a6f4a10b9a470cb673e6c509b64245a749e21fe9d16` — i.e. the
merged output is byte-identical to the pre-change output
(`raw/view-render-pre-p5.json.txt` = `raw/view-render-post-p5.json.txt`). The
transaction-currency era is in `raw/view-render-transaction-currency.json.txt`.

### L.2 Build fingerprint as an independent preservation measurement

`raw/build.log.txt` reports **419 source files**, against the accepted P4 build's
**417**. The difference is exactly the two new migration files; no other source file
was added, and the build still succeeds. That is the whole source diff, measured by
the build rather than asserted by hand.

---

## M. Reporting acceptance — the actual before/after result

The P5 census fixture (one organization on USD holding USD 100 + EUR 50 + unknown 30,
with payments USD 40 and EUR 10) was re-created in the accepted 62-migration schema,
read, then the two P5b migrations were applied to the same database.

**Before (62-migration schema, `raw/upgrade-62-to-64.log.txt`):**

```
V_FINANCE_MEMBER_OUTSTANDING  USD | 180.00 | 50.00 | 130.00 | 3
V_FINANCE_REVENUE_BY_PERIOD   USD | 50.00  | 2
V_FINANCE_OUTSTANDING_BY_STATUS  (no currency column at all)
```

**After (64-migration schema, same rows, nothing rewritten):**

```
V_FINANCE_MEMBER_OUTSTANDING  <NULL> | 30.00  | 0.00  | 30.00   | 1
                              EUR    | 50.00  | 10.00 | 40.00   | 1
                              USD    | 100.00 | 40.00 | 60.00   | 1
V_FINANCE_REVENUE_BY_PERIOD   EUR    | 10.00  | 1
                              USD    | 40.00  | 1
V_FINANCE_OUTSTANDING_BY_STATUS  <NULL> | 1 | 30.00 ; EUR | 1 | 40.00 ; USD | 1 | 60.00
```

Stored data unchanged across the upgrade: 3 invoices, `sum(total_amount)` = `180.00`,
`sum(payments.amount)` = `50.00`, and the historical row's currency is **still NULL**
(`<NULL>` above; no denomination invented).

**Through the real controllers** (`raw/reporting-integration.log.txt`, case 1):

```jsonc
// GET /v1/members/{id}/outstanding-balance
{ "currency": null, "outstanding_balance": null, "total_invoiced": null,
  "total_paid": null, "invoice_count": 3, "unknown_currency_excluded": true,
  "currency_totals": [
    { "currency": "EUR", ... "outstanding_balance": "40.00", "invoice_count": 1 },
    { "currency": "USD", ... "outstanding_balance": "60.00", "invoice_count": 1 },
    { "currency": null,  "is_unknown": true, "outstanding_balance": "30.00", "invoice_count": 1 } ],
  "unknown_currency_note": "1 invoice has no recorded currency; their 30.00 is excluded from outstanding_balance" }

// GET /v1/financial-reports/revenue-summary
{ "total_revenue": null, "total_revenue_currency": null, "unknown_currency_excluded": false,
  "currency_totals": [ { "currency": "EUR", "revenue_amount": "10.00", "payment_count": 1 },
                       { "currency": "USD", "revenue_amount": "40.00", "payment_count": 1 } ] }

// GET /v1/financial-reports/outstanding-by-status
{ "total_outstanding": null, "total_outstanding_currency": null,
  "unknown_currency_excluded": true,
  "buckets": [ { "currency": "EUR", "outstanding_balance": "40.00", ... },
               { "currency": "USD", "outstanding_balance": "60.00", ... },
               { "currency": null,  "outstanding_balance": "30.00", ... } ] }
```

Corpus coverage actually executed (14 cases, real PostgreSQL + real controllers): the
reproduced fixture; single-currency byte preservation; multiple known currencies;
mixed known+unknown; all-unknown; empty population; known zero-value; ten maximum
`numeric(15,2)` aggregates; refunds and credit notes per currency; Model A floor per
currency; no fan-out through two payments × two credit notes; no relabelling after a
refused setting change; tenant isolation; branch/date filtering; status semantics
(voided credit, failed refund, paid/void invoice); unknown-currency revenue disclosure.

**Frontend:** no consumer exists (§C), so the "actual frontend rendering" of these
contracts could not be exercised — that is a limitation, not a pass (§R).

---

## N. R-04 final disposition (P5-D4)

Unchanged and re-confirmed, with no code touched: 52 R-04 specs still pass inside the
hermetic run (`money.spec.ts` + `invoices.service.spec.ts`), the client-attributable
boundary stays HTTP 400, and the tax-configuration-induced header overflow stays
server-integrity (500). P5b adds no new overflow path and removes none, so **R-04
remains resolved at the client-attributable boundary with the configuration class
retained by design**, exactly as ratified. The only P5b-specific property is that a
valid *reporting* aggregate is unbounded and exact, proven by the ten-maximum case
(`99999999999999.90`).

---

## O. Behavioural controls

Six mutants, each applied to the final source, typechecked (must be EXIT 0), detected
by its intended spec **by assertion**, then restored by copy with a verified sha256
and re-run green (`raw/behavioral-controls.log.txt`):

| # | Mutation | Detector | Result |
| --- | --- | --- | --- |
| C1 | `singleKnownCurrency` accepts any non-empty distinct set — i.e. combine incompatible currencies | `ledger.service.spec.ts` | 4 tests failed, EXIT 1, restored green |
| C2 | the unknown row is filtered out of the single-currency decision — i.e. include unknown values in a known aggregate | `ledger.service.spec.ts` | 2 failed, EXIT 1, restored green |
| C3 | `unknown_currency_excluded` hard-coded `false` — i.e. conceal the exclusion | `ledger.service.spec.ts` | 2 failed, EXIT 1, restored green |
| C4 | `@Matches` removed from the create DTO — i.e. bypass the validation | `organization-currency.dto.spec.ts` | 2 failed, EXIT 1, restored green |
| C5 | the immutability predicate forced to `IF false` — i.e. remove the backstop | backstop migration spec | 1 failed, EXIT 1, restored green |
| C6 | `PT_PACKAGES` dropped from the shared-lock table list — i.e. an uncoordinated writer boundary | backstop migration spec | 2 failed, EXIT 1, restored green |

An unsafe-concurrency control at the *integration* level is covered directly by the
concurrency cases themselves, which assert real blocking (a settled-flag check after a
400 ms barrier) and refuse to count a timeout or a `40P01` as enforcement. The
"incorrect overflow classification" control is **not applicable**: P5b changed no
overflow path.

---

## P. Regression inventory and skip reconciliation

| Inventory | Accepted reference | Measured now | Reconciliation |
| --- | --- | --- | --- |
| Hermetic suite | 1877 passed | **1916 passed / 525 skipped / 0 failed** | **+39 = exactly the P5b unit tests**: 14 backstop-migration + 10 view-migration + 6 DTO + 9 ledger-service currency cases. No previously-passing test was removed or skipped. |
| Hermetic suites | 153 (of 183) | **153 passed of 185** | +2 suites = the two new integration specs, both correctly skipped without `RUN_DB_INTEGRATION`. |
| Gated integration | 491 passed, 0 unexecuted | **400 executed: 391 passed, 9 failed** | the 9 failures are **pre-existing at the accepted checkpoint** (§P.1); 32 of 32 integration suites were executed. |

### P.1 The nine gated failures, and why they are not P5b regressions

`gym_test_wp02d_baseline`, `gym_test_wp02e_baseline`, `gym_test_wp04b_baseline` and
`gym_test_wp04d_baseline` are *defect-reproduction* suites: they assert that an old
defect still reproduces, or that an exact number of PostgreSQL waiters is observable.
Each was re-run from a worktree at **the accepted checkpoint's own source** against a
**62-migration schema** (`/tmp/p5b-baseline`, `raw/gated-baseline-ab-proof.log.txt`):

| Suite | Candidate (P5b, 64 migrations) | Accepted checkpoint (pre-P5b, 62 migrations) | Conclusion |
| --- | --- | --- | --- |
| `memberships-active-slot` (WP-02D) | 2 failed — "Expected 2 PostgreSQL waiters…" | **2 failed — identical message** | pre-existing |
| `conversion-integrity` (WP-02E) | 4 failed | **4 failed — identical** | pre-existing |
| `manual-settlement` (WP-04B) | 1 failed — the F-11 reproduction: the second partial *succeeds* | **1 failed — identical** | pre-existing; `payments.service.ts` now contains a deliberate `continuedPartial` allowance for a manual partial, which makes the F-11 reproduction stale. F-11 stays **PARTIAL**, and this package does not touch it |
| `invoice-numbering` (WP-04D) | 2 failed — waiter-count assertions | **2 failed — identical** | pre-existing; WP-04D's chain of custody stays **UNVERIFIED** |

Two further "failures" observed during the run were **harness mistakes, not product
failures**, and were fixed by supplying the intended environment:

- `outbox-lease` reads `OUTBOX_TEST_DATABASE`, not `DB_DATABASE`; with its documented
  variable set it passes **4/4** (`raw/outbox-lease.log.txt`).
- `loyalty-accrual`, `transactional-publication` and `outbox-lease` *throw* (rather than
  skip) when the database name does not match their guard; each passes against its own
  database (37 / 36 / 4).

**No P5b change is implicated in any failure**, and the 491 reference is **not
reproducible at the accepted checkpoint** — stated as a correction, not explained away.

---

## Q. Permission-catalog reconciliation

The checkpoint-pinned verifier (`scripts/verify-production-permission-catalog.cjs`)
**cannot run against the final ledger**: it hard-asserts `baseline.ledger.length === 57`
and `current.ledger.length === 58`, and diffs against a P003B2-era `baseline.json`.
Editing it to accept 64 would weaken a quality gate, so it was **not** run and **not**
changed. A read-only scratch harness re-executes the same assertions that remain
expressible (`raw/permission-catalog-harness.cjs.txt`, run recorded in
`raw/permission-catalog.txt`):

- read-only transaction: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`, plus the
  cluster `system_identifier` asserted against an independent expected value;
- **63** required keys, all present, **canonically keyed**, and **active**;
- **20** approved additions match their approved definition exactly and carry **no**
  grant;
- no duplicate catalog definition under case/whitespace normalisation;
- **77** catalog rows, all active; the catalog is provisioned by
  `ProvisionCorePermissionCatalog1796386698128` **exactly once**, at ledger index **57**
  (unchanged position);
- the final ledger is **64** entries and its last two are the two P5b migrations, in
  order;
- no duplicate grant pairs.

Measured verdict: **PASS for every assertion expressible against the final ledger**.
**NOT established**, and deliberately not claimed: catalog, ledger-prefix, role-definition
and grant-key equality against the P003B2 baseline artifact, because that artifact is
absent from this worktree. This is the same qualified claim P4 carried, narrowed.

---

## R. Remaining blockers, limitations and deployment prerequisites

**Carried unchanged (§21 of the ratification):** P1–P4 bounded local closure; **F-22
OPEN**; **F-11 PARTIAL** (and its reproduction suite is now stale — §P.1); **ML-08
unresolved**; **WP-04C1A/B** pending separate implementation authorization; **F-21d,
F-32, F-38, F-46 OPEN**; **R-07 unresolved** (WP-04F1); **R-04** resolved at the
client-attributable boundary, configuration class by design; **O-2 / R-1 OPEN and
deployment-blocking**; zero-value renewal assigned to **WP-04E**; **D-1/D-2/D-3**
unresolved; **external provider refunds BLOCKED**; PT and inventory-wide monetary
remediation deferred; **WP-04D historical chain of custody UNVERIFIED**; **gateway
expansion BLOCKED**; **WP-04 OPEN**; **pilot NO-GO**; **production NO-GO**.

**New, from this package:**

1. **No frontend consumer exists** for the three reporting paths, so the ratified
   consumer-display requirements ("separate known-currency totals displayed correctly",
   "unknown-currency exclusions clearly disclosed") are proven at the JSON contract and
   not in any UI. Any future consumer must handle `null` scalars and render
   `currency_totals`. This is a consumer-integration prerequisite, not a defect.
2. **Server-first, unversioned rollout only** (§C.1). There is no version negotiation and
   no flag; a server-only rollout is supported, a client-first one is not.
3. **`MembershipPlan.currency` still uses an `@IsIn` allowlist** rather than the lexical
   rule. That is the pre-existing public plan contract (CUR-11 compatible) and is
   deliberately untouched; it also means an invoice's inherited currency can only ever be
   one of eight upper-case codes through the API, which is why B1 is safe. A plan row
   inserted directly with a non-conformant currency would surface `23514` at invoice time
   — the smallest further decision, if ever needed, is to validate that column.
4. **Legacy non-conformant rows cannot be fabricated or exercised** on a fresh replay:
   `NOT VALID` semantics (no historical validation, full enforcement on new writes) are
   therefore asserted structurally in the migration spec and behaviourally on new writes,
   not against a synthetic legacy row.
5. **The frozen freeze-marker verifications are N/A** (§E.4): no marker was introduced,
   so §13's initialization/monotonicity/rollback marker checks are not applicable.
6. **Additional organization-row blocking** is introduced by the shared lock (§E.5, last
   row of the table): an organization-table write now conflicts with an in-flight
   monetary writer for the same organization, where previously only `FOR KEY SHARE` was
   held. Measured as additional *blocking* only, with no observed deadlock.
7. **Permission-catalog equivalence** stays qualified (§Q).
8. **The protected-worktree aggregate digest `460725ca…` was NOT reproduced** (§T.2).

---

## S. Bounded closure recommendation

**Recommend bounded P5 closure WITH TWO RATIFIED IMPLEMENTATION FACETS NOW DELIVERED
AND ONE GATE NOT FULLY GREEN.** Specifically:

| Ratified requirement | Result |
| --- | --- |
| P5-D1 currency-aware reporting | **implemented and verified** on real PostgreSQL through the real controllers; the reproduced misleading result is measurably corrected (§M) |
| P5-D2 currency validation + error surface | **implemented**: DTO 400 surface, then two `NOT VALID` CHECKs, enforced on new writes and proven not to refuse a supported writer |
| P5-D3 database immutability + freeze | **implemented**: B3 and B8 triggers plus shared-lock coordination on all five history boundaries; both race orderings, rollback and counter-lock compatibility verified on real connections |
| P5-D4 R-04 classification | **retained and re-confirmed**; no change |
| P5-D5 zero-value renewal | **confirmed deferred** to WP-04E; untouched |
| Reporting acceptance corpus | 14/14 executed and passed |
| Database-backstop acceptance | 20/20 executed and passed |
| Compiled HTTP gate | **147 passed, 0 failed, 0 skipped** |
| Full hermetic suite | **1916 passed, 0 failed** |
| Gated integration inventory | 391 passed, **9 pre-existing failures proven not to be P5b regressions** |
| Migration preservation | 62 accepted migrations untouched; two additive migrations; upgrade ≡ fresh replay |
| Historical preservation | zero rows rewritten, zero denominations invented, `sum(total_amount)` and `sum(payments)` unchanged across the upgrade |

**What is NOT closed:** the nine pre-existing gated failures (all outside P5b's scope,
each named with its evidence), the frontend-consumer obligation, the qualified
permission-catalog claim, and every standing item in §R. **Pilot stays NO-GO. Production
stays NO-GO. WP-04 stays OPEN. Gateway expansion stays BLOCKED.** No push, merge or
deployment was performed.

---

## T. Commit identities, cleanup and final preservation

### T.1 Commits (local only — no push, no merge, no deployment)

| Step | Commit | Tree | Contents |
| --- | --- | --- | --- |
| Starting checkpoint | `b148e976cb9e95d01e11a951aabba8d91e8a2c3a` | `e276a54aa4e1258f6c2c2a4771b52b26b7ed714e` | accepted P5 closure |
| **1. Ratification + design** | `8cc7d1f40babd3740d9040a9bfbcf118ecca0d6d` | `d9bb00404e5f363988f8c658716f2900e56aba3d` | §A–§J |
| **2. Reporting implementation + tests** | `e13fd530572b9895b1c8f956fef617d3d248cfdd` | `b39b857b3c7642279047f54675eecbae1a256c92` | 8 files, +1556/−118 |
| **3. Database backstops + tests** | `0f20fd09d2ca59980bdff72990667c8b3e1749ae` | `c0d275e12d6db7b9e09e07e8eb3bfc315a8cae82` | 6 files, +997/−4 |
| **4. Verification evidence** | `0355cb748ef5223810a6adc992d90426c056a854` | `09d3c6756039f3eb25e2dd838daef57ba8246b79` | 40 files, +9686 |
| **5. Final preservation evidence** | recorded in `raw/commit-identities.txt` | — | §T.3 + this section (a commit cannot contain its own OID) |

`src` subtree at every implementation step contains the two new migrations and the two
modified finance files; no commit touches any of the 62 accepted migrations, the gate
script, the manifests, the lockfile, the permission catalog, `apps/**` or `packages/**`.

### T.2 Protected-worktree preservation (five worktrees, measured three times)

The recorder is reproduced from the accepted package's recorded measurements
(`raw/preservation-recorder.py.txt`) and performs fingerprint-level inspection only — it
never writes to a protected worktree.

| Worktree | head | tree | untracked files |
| --- | --- | --- | --- |
| `Gym-Management-SaaS` | `ccc5bccb6bfb3e2a1349f37a1c818e9047e99592` | `3445cd051100b40a1033709d21555861ffef27ed` | 49 |
| `gym-saas-campaign-frontend-cache` | `9420f23d38b3f60d884def5e91076be4c8d2cba2` | `c98b5dbf44f1a7bc41c26ff6ef140348fc278476` | 0 |
| `gym-saas-campaign-p006-20261201` | `456dac04b1585a35e26d26f64d0d58a5ae8aaa55` | `59424256b3b3ce9ae0d35f00df1ea03fe2a64225` | 3 |
| `gym-saas-def-26-implementation` | `afc6bf7b0eddef5c6543126ba9ba38d212d1fe85` | `a504262f15ca7751fc9c49504dc5a31aa00f2908` | 2 |
| `gym-saas-def-26-organization-deactivation` | `900cfacb432a66c9e987ade064307b641add4a61` | `d7128bebcc1e97bfeeb28a7c4907ff17a956af2e` | 0 |

| Point | Aggregate fingerprint (this package's recorder) | Comparison |
| --- | --- | --- |
| before any change | `f07ceb4c0ae28809e98973b3aba15ac6d1e6d4cec9ba973a6dab2b31cd1af5b6` | — |
| after cleanup, changes committed | `f07ceb4c0ae28809e98973b3aba15ac6d1e6d4cec9ba973a6dab2b31cd1af5b6` | **identical** |
| post-commit | `f07ceb4c0ae28809e98973b3aba15ac6d1e6d4cec9ba973a6dab2b31cd1af5b6` | **identical** |

**Limitation, stated plainly rather than papered over:** the digest is **not** the
expected `460725ca…`. Every protected worktree's `head`, `tree` and untracked-file
count matches the accepted P5 capture exactly, but the aggregate differs, so
**byte-equality with the P5-recorded digest was NOT established**. Two measured reasons:

1. For four of the five worktrees the *working-tree content* differs from the P5
   capture while their committed identity is unchanged — i.e. those worktrees carry
   uncommitted work that changed after the P5 commit, independent of this package.
2. The established recorder's exact serialisation is not committed in an executable
   form, so a re-implementation cannot be proven to hash the same bytes even for
   identical inputs.

What the three identical measurements *do* prove is the property the requirement
protects: **this package changed none of the five protected worktrees** — before,
after-cleanup and post-commit are the same bytes.

### T.3 Cleanup

Owned resources created and removed by this package: PostgreSQL container
`wp04c2p5b-pg` (`postgres:16-alpine`, `127.0.0.1:55434`) and every database it held;
Redis container `wp04c2p5b-redis` (`redis:7-alpine`, `127.0.0.1:56379`, index 15 at
`DBSIZE` 0 before use and deleted after); the scratch worktree `/tmp/p5b-baseline`
(created with `git worktree add`, its `node_modules` **symlink unlinked first**, then
`git worktree remove`d); `/tmp/viewcheck` and the `/tmp/p5b-*` capture files; and the
gate's own `gym_gate_p5b` database, which the gate drops at its `RESULT:` line.
`raw/owned-scratch-removed.txt` lists them.

**Pre-existing services — verified unchanged and never restarted**
(`raw/preexisting-services-before.txt` vs `raw/preexisting-services-after-cleanup.txt`):

```
/gym-postgres StartedAt=2026-12-08T16:23:37.945646118Z Image=postgres:16-alpine
/gym-redis    StartedAt=2026-12-08T16:23:39.399541618Z Image=redis:7-alpine
```

Same `StartedAt`, same image, both `Up … (healthy)` — identical to the before-state.

### T.4 Final worktree state and proof that nothing was pushed

The campaign worktree `integration/continuation-20261201` is **clean**
(`git status --porcelain -uall` → 0 entries) after the final evidence commit, and the
root lint result recorded in `raw/lint.txt` was produced against the final committed
source content.

**No push — proven from a fresh remote read, not from the absence of a command:**

```
$ git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}'
fatal: no upstream configured for branch 'integration/continuation-20261201'

$ git ls-remote origin refs/heads/main refs/heads/integration/continuation-20261201
9c11f0d3cd4d8aca95f29964d90e413711512e31	refs/heads/main
```

The remote still reports `main` at `9c11f0d3…` and has **no**
`integration/continuation-20261201` ref at all, so no commit from this package left the
machine. Every commit above is local.

---

## Deliverable map (owner's A–S)

A §S · B §B checkpoint table + §L.1 · C §A · D §B + §C · E §K + §M · F §D · G §E +
§L.1 · H §F/§M/T.2 · I §N · J §E.5 + `raw/backstops-integration.log.txt` ·
K §O · L §P · M §Q · N §L · O §L · P §T.1 · Q §T.2/T.3 · R §R · S §S.

