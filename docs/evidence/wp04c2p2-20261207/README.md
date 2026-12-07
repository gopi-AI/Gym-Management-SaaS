# WP-04C2-P2 — Immutable Currency Representation

Design-before-implementation record, then implementation and verification evidence.
This package is **representation only**: no enforcement, no FX, no conversion, no
backfill, no provider change.

## 1. WP-04C2-P1 bounded closure (RECORDED)

Accepted by the owner on the strength of the P1/P1-C2 evidence packages. Recorded
results: compiled gate **147/0/0**; full backend suite **1778 passed, 0 failed**;
461 gated skips reconciled by identity; PostgreSQL/integration **597 passed, 0
failed, 0 skipped**; four previously unexecuted suites **43/43**; gate-fitness
**23/23**; typecheck, lint, contracts build and backend build green;
migration-loader **11/11**; production permission catalog **PASS**; F-V1 correction
and the narrow client-attributable R-04 correction verified with behavioural
controls and restoration.

Carried forward unchanged: **R-04 PARTIAL** (tax-configuration-induced header
overflow keeps its server-integrity classification; header-aggregation overflow
paths to be reviewed in WP-04C2-P5), **R-07 unresolved** (WP-04F1), **F-46 OPEN**
(the reported advisories stand; the absence of demonstrated exploitability is not
security acceptance), **C-15** retains the approved service/worker coverage
substitution, **WP-04D historical chain of custody UNVERIFIED**. WP-04 overall
stays OPEN; pilot and production stay **NO-GO**.

## 2. Checkpoint and preservation (MEASURED)

- Branch `integration/continuation-20261201`, worktree **clean**.
- HEAD `c7ae43da52f150ba4591bd2fa7c2b83434508ddc`, tree
  `dcb2abc0cee91dc542d1582826a85af49348d35f` — expected prefixes; reported full.
- Ancestry verified for `bb0f7b0c` (C1), `0965ca2a` (F-V1), `81c16038` (R-04),
  `05876c26` and `c7ae43da` (final P1 evidence).
- **61/61** migration hashes match the recorded baseline; **147** gate definitions
  with **147 unique** identifiers, byte-for-byte and in order; `decimal.js 10.6.0`
  exact; manifests, lockfile and `packages/contracts` identical to `bb0f7b0c`.
- Prospective before-state fingerprint
  `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — matched
  before any source change or scratch resource was created.

## 3. Gate 1 — physical-representation matrix (MEASURED from source)

Every Finance record that carries money, with its actual relationships:

| Entity (table) | Kind | Monetary columns | Currency today | Authoritative currency source | Parent FK | New column |
| --- | --- | --- | --- | --- | --- | --- |
| `Invoice` (`FINANCE_INVOICES`) | **independent financial root** | `subtotal`, `tax_amount`, `total_amount` decimal(15,2) | **none** | organization billing currency at creation; the membership's own snapshot when the invoice is membership-linked | — (top of the Finance tree) | **YES — `currency varchar(3) NULL`** |
| `InvoiceItem` (`FINANCE_INVOICE_ITEMS`) | child | `quantity`, `unit_price`, `line_total` | none | invoice | `invoice_id` NOT NULL | no |
| `TaxLine` (`FINANCE_TAX_LINES`) | child of a child | `tax_rate`, `tax_amount` | none | invoice (via invoice item) | `invoice_item_id` NOT NULL | no |
| `InvoiceDiscount` (`FINANCE_INVOICE_DISCOUNTS`) | child | `amount`, `applied_amount` | none | invoice | `invoice_id` NOT NULL | no |
| `Payment` (`FINANCE_PAYMENTS`) | child | `amount` | none | invoice | `invoice_id` NOT NULL | no |
| `Refund` (`FINANCE_REFUNDS`) | child of a child | `amount` | none | payment → invoice | `payment_id` NOT NULL | no |
| `CreditNote` (`FINANCE_CREDIT_NOTES`) | child | `net_amount`, `tax_amount`, `gross_amount` | none | invoice | `invoice_id` NOT NULL | no |
| `DunningAttempt` (`FINANCE_DUNNING_ATTEMPTS`) | child | none (no monetary column) | none | invoice | `invoice_id` NOT NULL | no |
| `TaxRate` (`FINANCE_TAX_RATES`) | configuration | `rate` decimal(5,2) percent | none | n/a — a rate, not money | n/a | no |
| `PaymentMethod` / `WebhookEvent` | configuration / inbound provider evidence | **no monetary column** | none | n/a — provider currency belongs to WP-04C2-P4 | n/a | no |

**Exactly one independent financial root exists in Finance: `FINANCE_INVOICES`.**
Every other monetary Finance record is a child of it through a NOT NULL foreign key,
so inheritance is unambiguous and a duplicated currency column would be a second
source of truth (CUR-02, owner §7 "prefer inheritance … do not add duplicate
physical currency columns where a stable authoritative parent relationship provides
an unambiguous representation").

**Reporting relationships inspected, not modified.** The three ledger views
(`V_FINANCE_*`) enumerate their columns explicitly (no `SELECT *`) and publish
`currency` **joined from `TENANCY_ORGANIZATIONS`** — the mutable-setting defect this
package addresses at the representation layer. Changing those views is CUR-06 /
WP-04C2-P5 scope and would change reporting output, so they are untouched; adding a
nullable column to the base table changes no view.

**Excluded domains inventoried only** (their interfaces are what matters, not their
schemas): memberships (`currency_at_signup varchar(3) NULL`, plans `currency`),
PT (`pt_packages.currency`, `trainer_commissions.currency`,
`pt_commission_payout_runs/items.currency` — all NOT NULL, already snapshotted),
inventory (monetary decimals, **no currency column**, CUR-09 deferred), tenancy
(`organizations.currency`, `tenant_settings.currency`,
`branch_settings.currency`). **None is modified.**

## 4. Authoritative currency sources and writer boundaries (DECIDED)

| Financial root | Authoritative currency for a NEW record | Why |
| --- | --- | --- |
| Invoice, **membership-linked** (`membership_id` present) | that membership's `currency_at_signup`; **NULL when the membership predates the snapshot** | the membership is the transaction that priced the sale; its own snapshot is the only authoritative currency context. A legacy membership without a snapshot leaves the currency genuinely unknown rather than inventing one from a setting that may have changed since. |
| Invoice, **standalone** | `TENANCY_ORGANIZATIONS.currency` read **on the invoice's own transaction**, then frozen into the row | the organization's billing currency is the only currency truth that exists for a desk sale (CUR-01). It is *read once* and *stored*, which is what makes it immutable (CUR-04). |

**Single write path.** `InvoicesService.persistInvoice()` is the only place a
`FINANCE_INVOICES` row is inserted (both public entry points — `create()` and
`createForMembershipSale()` — go through it). The currency is therefore resolved and
written in exactly one transaction boundary. Reads of `TENANCY_ORGANIZATIONS` and
`MEMBERSHIPS_MEMBERSHIPS` use the service's established cross-domain pattern
(`manager.createQueryBuilder().select(col).from(TABLE).where(id AND organization_id)`
— the same shape as the member tax-exemption read), so no new dependency, no new
module import and no second source of truth is introduced.

**Children need no writer change.** `payments`, `refunds`, `credit-notes`,
`invoice-items`, `tax-lines`, `invoice-discounts` and `dunning-attempts` carry no
currency column and reach the invoice through a NOT NULL foreign key inside the
same tenant. Their currency resolves as `invoice.currency` — including the explicit
NULL of a historical invoice.

## 5. Historical unknown-currency handling (DECIDED)

The new column is **nullable with no default and no backfill** (CUR-10, owner §7).
Every one of the rows that exist at migration time reads back as *unknown currency*,
which is the truthful state: no authoritative per-transaction currency was recorded
for them. No row is labelled USD/INR/any denomination, no value is recomputed and no
organisation setting is copied into history.

## 6. Immutability (DECIDED — application level only)

`@Column({ type: 'varchar', length: 3, nullable: true, select: false, update: false })`

- `update: false` — TypeORM excludes the column from every ORM `UPDATE`, so no
  ordinary write path (void, status transition, save of a mutated entity) can change
  an established value. It can only be written on INSERT.
- `select: false` — the column is not part of the default projection, so it cannot
  leak into an HTTP response or an event payload by serialization accident. The
  invoice controller returns the entity directly, so this is the mechanism that keeps
the public contract byte-identical; reads that need it must select explicitly.
- **Not claimed:** this is *not* protection against arbitrary direct SQL, and no
database-backstop (trigger, constraint, privilege) is implemented or activated —
that remains CUR-07 / WP-04C2-P5 work.

## 7. Gate 1 stop-condition review

| Stop condition | Finding |
| --- | --- |
| Unresolved authoritative currency source | **None** — org settings for desk sales, membership snapshot for membership-linked sales |
| Required public API or event contract change | **None** — `select: false` keeps the response and `InvoiceCreatedPayload` unchanged |
| Ambiguous transaction-root relationship | **None** — one root (`FINANCE_INVOICES`); all children NOT NULL |
| Required historical backfill | **None** — nullable, no default, no DML |
| Unapproved mismatch/rejection policy | **None** — no validation, no rejection added |
| Organization currency-freeze implementation | **None required** — CUR-03 freeze stays out of scope; the snapshot removes the *representation* dependency |
| Modification of excluded PT/inventory writers | **None** — inventoried only |
| Provider settlement or payment-identity change | **None** |
| Constraint requiring historical remediation | **None** — no constraint is created or activated |
| Incompatible mixed-version writer behavior | **Bounded** — a pre-P2 writer inserts a row with `currency = NULL`, which reads as *unknown* rather than wrong (documented in §S) |

No owner decision is outstanding, so implementation may proceed.

## 8. Approved changed-path allowlist (DECIDED)

| Path | Change |
| --- | --- |
| `src/migrations/1797000000000-AddFinanceInvoiceCurrency.ts` | **new** additive migration: one nullable column, no default, no backfill |
| `src/finance/entities/invoice.entity.ts` | one column (`select: false`, `update: false`) |
| `src/finance/services/invoices.service.ts` | resolve + write currency inside `persistInvoice` (single insert point); return a projection without it |
| `src/finance/services/invoices.service.spec.ts` | unit regression for assignment, inheritance, immutability, projection |
| `src/finance/services/currency-representation.integration.spec.ts` | **new** real-PostgreSQL acceptance suite (gated like the other Finance integration specs) |
| `src/migrations/__specs__/…` | only if the loader contract requires it (it uses a `>= 61` floor, so likely untouched) |
| `docs/evidence/wp04c2p2-20261207/**` | this evidence package |

Nothing else may change: no DTO, no controller, no event contract, no permission,
no published migration, no manifest/lockfile, no `decimal.js`, no gate definition.

## 9. Physical schema design

```sql
ALTER TABLE "FINANCE_INVOICES" ADD COLUMN "currency" character varying(3) NULL;
```

- Representation reuses the repository's existing currency-code convention
  (`character varying(3)`, ISO-4217) used by `TENANCY_ORGANIZATIONS.currency`,
  `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` and the PT snapshot columns.
- `NULL` is meaningful: *currency unknown*, never "default to the org's".
- One migration, one column, no index (no query pattern needs it yet), no
  constraint, no data movement. Inventory after this package: **62** migrations
  (61 published + this one).
- `down()` drops the column; documented as lossy and **not** a safe production
  rollback once new financial activity exists (CUR-16, §S).
