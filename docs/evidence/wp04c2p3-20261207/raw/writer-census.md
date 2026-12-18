# WP-04C2-P3 — Gate 1: complete writer and currency-source census

Scope: every existing currency-setting mutation path and every writer that can
establish currency-bearing (or undennominated) monetary history in an
organization. Measured from the accepted source at HEAD `a2fbb9ed`
(tree `5f67fab4`). Traceability matrix here; decision consequences in
`freeze-boundary-analysis.md` and `../README.md`.

## A. The currency stores (where an organization's currency lives)

| # | Column | Sole writer | Read by | Semantics |
|---|--------|-------------|---------|-----------|
| S1 | `TENANCY_ORGANIZATIONS.currency` | `OrganizationsService.update` (`PATCH /v1/organizations/:id`) | `InvoicesService.resolveTransactionCurrency` (standalone); `PtPackagesService` (PT default); `LedgerService.resolveOrgCurrency` (reporting fallback) | **Operational billing currency** (CUR-01). The value invoices/PT snapshot. |
| S2 | `TENANCY_TENANT_SETTINGS.currency` | `TenantSettingsService.create/.update` (`POST/PATCH /v1/organizations/:orgId/tenant-settings`) | `BranchSettingsService.getEffective` -> AI `plan-performance`/`retention` reports | **Settings/reporting display currency.** Independent of S1; can diverge. |
| S3 | `TENANCY_BRANCH_SETTINGS.currency` (nullable) | `BranchSettingsService.update` (`PATCH /v1/branches/:id/settings`) | `BranchSettingsService.getEffective` -> AI reports | **Per-branch display override** over S2 (null = inherit). |
| S4 | `MEMBERSHIPS_MEMBERSHIP_PLANS.currency` | `MembershipPlansService.create/.update`; allowlist `USD,EUR,GBP,CAD,AUD,INR,JPY,AED` (JPY present — CUR-11 forbids removing) | `MembershipsService.create` (copied to S5) | **Plan list-price currency** (editable config). |
| S5 | `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` (nullable) | `MembershipsService.create` only (`= plan.currency`) | `InvoicesService.resolveTransactionCurrency` (membership-linked) | **Immutable membership price snapshot.** |
| S6 | `FINANCE_INVOICES.currency` (nullable, `select:false, update:false`) | `InvoicesService.persistInvoice` only (P2) — from S5 (membership) or S1 (standalone) | Finance ledger + views; consumers join through it | **Immutable financial transaction root** (CUR-02). |
| S7 | `PT_PACKAGES.currency` | `PtPackagesService.create` — `dto.currency` else S1 snapshot | `PtEnrollmentsService` -> commissions/payouts | **PT package price currency** (snapshot). |
| S8 | `PT_TRAINER_COMMISSIONS.currency`, `PT_COMMISSION_PAYOUTS.currency`, `PT_COMMISSION_PAYOUT_ITEMS.currency` | derived from S7 | PT payouts | **Derived** from S7. |
| S9 | inventory monetary columns (`selling_price`, `unit_cost`, `total_amount`) | `InventoryService` | inventory reports | **Money with NO currency column.** CUR-09 deferred. |

## B. Writers capable of establishing applicable financial history

| Writer (entry point) | Entity | Currency source | Amount provenance | History created | Txn boundary | Lock order today | Currency validation today |
|----------------------|--------|-----------------|-------------------|-----------------|--------------|------------------|---------------------------|
| `InvoicesService.create` (`POST /v1/invoices`) | `FINANCE_INVOICES` | S1 | DTO lines, exact decimal | invoice row (permanent; void keeps row) | `dataSource.transaction` | number-counter `pessimistic_write` (in txn) | amount bounds (R-04); currency **not** validated |
| `MembershipsService.create` -> `createForMembershipSale` -> `persistInvoice` | `MEMBERSHIPS_MEMBERSHIPS` + `FINANCE_INVOICES` | S5 (`plan.currency`); S1 only if plan priced 0 | plan.price, discount | membership + sale invoice | caller `EntityManager` | slot lock (`lockSlotOwner`) then invoice counter | none |
| `MembershipsService.renewOne` (worker `renewDueMemberships`) | `MEMBERSHIPS_MEMBERSHIPS` + invoices + payments | S5 (must exist) | `price_at_signup`, active discount | renewal invoice + payment | `dataSource.transaction` | membership `for_no_key_update` -> invoice counter | refuses if no price/currency snapshot |
| `MembershipPlansService.create/update` | `MEMBERSHIPS_MEMBERSHIP_PLANS` | request body (allowlist) | price | plan config (soft-delete) | single save | none | allowlist incl JPY |
| `PtPackagesService.create` | `PT_PACKAGES` | `dto.currency` else S1 | price | PT package | single save | none | none vs S1 |
| `PtEnrollmentsService` | `PT_PT_ENROLLMENTS` + `PT_TRAINER_COMMISSIONS` | S7 (`pkg.currency`) | pkg.price | enrollment + commission | txn | package read | none |
| `CommissionPayoutsService` | `PT_COMMISSION_PAYOUTS` (+items) | S8 | commission amounts | payout run | txn | commission rows | currency-group match only |
| `PaymentsService`/`RefundsService`/`CreditNotesService`/`DunningService` | `FINANCE_PAYMENTS`/`REFUNDS`/`CREDIT_NOTES`/`DUNNING_ATTEMPTS` | **inherit S6 via invoice FK** (no currency column — verified: no `currency` in these services) | amounts | child financial rows | lock invoice via `loadInvoiceForUpdate` | invoice `pessimistic_write` | amount ceilings; no currency field |
| `InventoryService.*` | inventory entities | **none** (S9) | line amounts | undennominated | txn | none | none (CUR-09) |

## C. Non-writer currency readers (completeness)

- `finance/ledger.service.ts` — reporting aggregate resolves currency via `resolveOrgCurrency` (reads S1; fallback => P5/CUR-06 gap).
- `finance/services/stripe-payment-gateway.adapter.ts` — literal `currency: 'usd'` (P4 provider gap; not touched).
- `ai/**` — display/report currency from S2/S3 and `plan.currency` (CUR-06/P5).
- `scripts/bootstrap-dev.ts` — dev seed `currency: 'USD'` (dev only).

## D. What this census establishes (MEASURED)

1. **S1 is the billing currency** invoices and PT packages snapshot; its sole writer is `OrganizationsService.update`.
2. **S2 is a second, independent, writable org-scoped currency** — not read by invoices; it feeds branch/AI reporting. Freezing S1 alone leaves S2 mutable (CUR-01 "one operational currency" only half-covered).
3. **Membership-linked invoice currency is the membership snapshot.** The invoice
   resolver (`InvoicesService.resolveTransactionCurrency`) reads
   `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` — the immutable snapshot written at
   membership creation as `plan.currency` — for **both** the sale and the renewal.
   It never reads the current `plan.currency`; `price_at_signup` and
   `currency_at_signup` are both snapshotted from the plan at creation. **Standalone
   invoice currency = S1.** (Correction to the earlier phrasing "membership-linked
   invoice currency = plan.currency": that names the upstream source of the
   snapshot, not the resolver. No P2 representation defect.)
4. **PT packages snapshot S1** and are currency-bearing monetary roots, but create **no** Finance invoice.
5. **Inventory money is undennominated** (no currency).
6. **Only membership sales create Finance invoices** among non-Finance domains; payments/refunds/credit-notes/dunning carry no currency and inherit S6.
7. **Invoice history is durable**: no hard-delete path; void keeps the row; plans soft-delete; org deactivation sets `is_active=false`.
