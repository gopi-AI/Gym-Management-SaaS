# WP-04C2-P3 — implementation and verification evidence

Date 2026-12-07. Baseline HEAD `5f7f3906` (tree `723a886c`). Source at authoring:
`integration/continuation-20261201`. This package implements the ratified D-1..D-5
organization billing-currency freeze and compatibility policy. Raw logs are in
`raw/`.

## 1. What was implemented (changed paths)

New:
- `src/shared/currency/organization-currency.ts` — the single coordination module:
  `lockOrganizationBillingCurrencyForWrite` (FOR SHARE), `lockOrganizationBillingCurrencyForChange`
  (FOR UPDATE), `organizationHasApplicableFinancialHistory` (the union predicate),
  `assertOrganizationCurrencyChangeAllowed`, `isKnownCurrencyIncompatible`,
  `assertKnownCurrencyCompatible`.
- `src/shared/currency/organization-currency.spec.ts` — 12 unit tests.

Modified (wiring only, no arithmetic / contract / schema change):
- `src/tenancy/services/organizations.service.ts` — currency change gate (FOR UPDATE + history).
- `src/finance/services/invoices.service.ts` — `persistInvoice` takes the org FOR SHARE lock.
- `src/pt/services/pt-packages.service.ts` — `create` is transactional with the org FOR SHARE lock (D-1).
- `src/inventory/services/inventory.service.ts` — org FOR SHARE in `createPurchaseOrder`,
  `receivePurchaseOrder`, `consumeStock` (D-2).
- `src/memberships/services/memberships.service.ts` — org FOR SHARE + known-currency
  compatibility refusal in `create`/`renewOne` (D-3).
- `src/memberships/services/membership-plans.service.ts` — new plan must match S1;
  existing plan currency is immutable (D-3).
- Specs updated only for the new DI constructor arg: `membership-plans.service.spec.ts`,
  `pt-packages.service.spec.ts`, `memberships.module.spec.ts`,
  `branches.service.integration.spec.ts`.
- `docs/evidence/p003b1-.../owner-decisions.md` — D-1..D-5 ratification recorded;
  `docs/evidence/wp04c2p3-20261207/raw/writer-census.md` — provenance wording corrected.

## 2. Freeze predicate (exact)

Scoped to the organization, applicable history exists when ANY of:
`FINANCE_INVOICES` (any row), `PT_PACKAGES` (any row), `INVENTORY_PURCHASE_ORDERS`
(any row), `INVENTORY_LOTS` (any row), `INVENTORY_TRANSACTIONS WHERE unit_cost IS NOT NULL`.
Catalog prices (`INVENTORY_ITEMS.selling_price`) and plan prices are excluded (D-3).

## 3. Coordination and lock order

- Currency change: `SELECT ... FOR UPDATE` on `TENANCY_ORGANIZATIONS`, THEN the history
  count (so the count sees writers committed while waiting — READ COMMITTED).
- First writers: `SELECT ... FOR SHARE` on the organization row at the OUTERMOST point of
  their transaction, before the member-slot lock and the invoice-number counter
  (order: organization → slot/membership → invoice counter → row writes). The settings
  change touches only the organization row, so no new deadlock is introduced.

## 4. Provenance reconciliation (§6) — result

Membership-linked invoices resolve currency from `currency_at_signup` (immutable
snapshot) for both sale and renewal, never the current `plan.currency`;
`price_at_signup`/`currency_at_signup` are snapshotted from the plan at creation. No P2
representation defect. Census wording corrected.

## 5. MEASURED results (this session)

| Check | Command | Result |
| --- | --- | --- |
| Typecheck (incl. specs) | `npx tsc --noEmit -p tsconfig.spec.json` | **EXIT 0** |
| ESLint (changed files) | `npx eslint <changed>` | **EXIT 0** |
| Full backend unit suite | `npx jest --runInBand` | **1797 passed, 0 failed, 481 skipped** (149 suites) — `raw/full-suite.txt` |
| P3 freeze/history + concurrency (real PG) | gated on `gym_test_p3_currency` | **9 passed / 9** — `raw/freeze-integration.txt` |
| Fresh migration replay (empty DB) | `migration:run` on `gym_test_p3_currency` | **62 applied** (ledger 62) — `raw/fresh-migration-replay.txt` |
| Behavioral control C1 (freeze-check removal) | mutate → helper spec | mutant **1 failed** (intended assertion ✕), restored **12 passed**, hash `b851a91a…` matched — `raw/control-c1-*.txt` |
| Behavioral control C2 (compat-removal) | mutate → helper spec | mutant **1 failed** (intended assertion ✕), restored **12 passed**, hash matched — `raw/control-c2-*.txt` |

The 9 real-PG cases cover: change allowed before history; same-currency after history;
refused after invoice history; refused after PT-package history (D-1); NULL-currency
invoice counts as history; cross-tenant independence; **first-writer race (invoice share-lock
commits first → change blocks then refuses)**; **settings-writer race (change commits first →
next writer resolves the new currency)**; first-writer rollback creates no freeze.

## 6. NOT RUN in this session (must still be executed for full P3 closure)

These mandatory-gate items were NOT executed here and are **UNVERIFIED / NOT RUN**:
compiled 147-check HTTP gate; production permission catalog; contracts build; the full
608-test PostgreSQL integration inventory (WP-04B manual settlement/replay, WP-04D invoice
numbering, WP-02A..E, outbox/inbox, migration-loader fitness); the four previously-missed
integration suites; 472-skip reconciliation by identity; and behavioral controls C3–C6
(PT participation, inventory-writer participation, authoritative historical currency
resolution, stale-currency lookup). No compiled-gate result is claimed. Consequently
**WP-04C2-P3 is implemented and core-verified but NOT fully closed**; closure requires the
remaining Gate 5–7 inventory above. Nothing here is fabricated.
