# WP-04C2-P3 — Gate 2/Gate 3: freeze boundary, compatibility and coordination design

This file records the bounded implementation design (authorized activity:
"Recording the bounded implementation design") AND the exact unresolved
decisions that prevent implementation under the accepted policy. It is grounded
in the Gate 1 census (`writer-census.md`) and the ratified CUR register
(`docs/evidence/p003b1-permission-provisioning-20261204/owner-decisions.md`
lines 289–349).

## 1. What CUR-03 actually fixes, and what it does not

CUR-03 (APPROVED): *"The organization billing currency cannot change after
relevant financial history exists. The freeze must be atomic with creation of the
first applicable financial transaction. All relevant financial writers, including
relevant PT and inventory paths, must be inventoried before the freeze boundary
is finalized. No automatic future unfreeze; no currency redenomination workflow is
authorized."*

The ratified register records the CUR-03 boundary as **open, not decided**:

- line 331: `CUR-03 freeze boundary and writer inventory, including PT and inventory paths | Required before implementation`
- line 348: `The CUR-03 freeze boundary, which cannot be finalized until every relevant financial writer including PT and inventory is inventoried.`

The P3 authorization therefore requires me to *inventory* the writers (done,
Gate 1) and then *finalize* the boundary — **but forbids inventing it**:
"report the exact unresolved decision before implementing it" (§5) and "If a
material policy or architectural dependency remains unresolved, stop before
implementation" (§9). §9's PT clause is decisive: *"Narrow PT ... participation
may be included only where the accepted CUR-03 history policy explicitly requires
participation ... Otherwise, stop and obtain a separate scope decision."*

## 2. The applicable-history predicate: what the census forces

The freeze predicate must be a set of rows whose existence forbids a
`TENANCY_ORGANIZATIONS.currency` (S1) change. Candidates from the census:

| Candidate history set | In predicate? | Justification status |
|-----------------------|---------------|----------------------|
| `FINANCE_INVOICES` rows (any status) | **Uncontested** | S6 is the immutable financial transaction root (CUR-02). Durable (no delete; void keeps row). |
| `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` | Covered transitively | Membership at signup produces a Finance invoice when priced > 0; snapshot = plan.currency. |
| `PT_PACKAGES` rows (S7, currency snapshot) | **UNRESOLVED (D-1)** | PT snapshots S1 but creates no Finance invoice. CUR-03 names PT "to be inventoried", not "to participate". §9 requires an explicit requirement to include it. |
| inventory monetary rows (S9, undennominated) | **UNRESOLVED (D-2)** | Money with no currency. A currency freeze cannot change an undennominated amount, but CUR-03 also names inventory. CUR-09 defers inventory currency remediation. |
| `MEMBERSHIPS_MEMBERSHIP_PLANS.currency` (S4) | **UNRESOLVED (D-3)** | Editable config, not history; but plan.currency becomes the invoice currency for membership sales. |
| draft invoices | **UNRESOLVED (D-4)** | "Atomic with the first applicable financial transaction": is a `draft` invoice a financial transaction? |
| voided / settled / refunded invoices | **In predicate** | §10 of the task: must not unfreeze merely because settled/voided; invoices are permanent rows. |

### D-1 (blocking): Does PT-package history participate in the freeze?
Including PT means an org that has ever created a PT package can never change S1
even with zero enrollments. Excluding PT leaves a currency-snapshot root outside
the freeze that CUR-03 asks to "reconcile every writer including PT" for
(P2 README §349). The accepted policy does **not** explicitly require PT
participation, so §9 mandates a separate scope decision before including it.

### D-2 (blocking): Does undennominated inventory money participate?
Inventory has amounts but no currency. Freezing S1 because inventory exists is a
product decision CUR-03 does not state, and CUR-09 defers inventory remediation.

### D-3 (blocking): Is plan currency a freeze trigger, or only a compatibility input?
See Gate 3 §4 below.

### D-4 (blocking): draft-status inclusion.
Not established.

## 3. Durability of the predicate (MEASURED)

- Invoices: no hard-delete path; `voidInvoice` sets `status=void` keeping the row.
- Plans: soft-delete via `deleted_at` (rows persist).
- Memberships: status transitions; rows persist.
- Organizations: `remove()` sets `is_active=false` (row persists).
## 4. Gate 3 — currency compatibility analysis

**Standalone invoices (S1):** resolve currency under the coordination boundary,
persist S6, reject stale context. Design is clear once the boundary is fixed.

**Membership-linked invoices (S5):** preserve `currency_at_signup`; if a
membership has no snapshot (legacy) keep unknown (NULL) — never substitute S1.
Already true in P2; P3 must not regress it.

**Plans (S4) vs organization (S1):**
- `plan.currency` may differ from `S1`; a membership sale then yields an invoice
  in `plan.currency` (S5). CUR-01 says "one operational billing currency per
  organization", but CUR-11 says existing plans/memberships/renewals must not be
  invalidated and JPY must not be removed.
- **D-3 (blocking):** does P3 *enforce* `plan.currency == S1` at plan
  create/update (refusing a mismatch), or only *record* the compatibility, or
  leave plans untouched? The accepted policy does not explicitly require a
  refusal; Gate 3 says "preserve existing accepted inputs and legacy behaviour
  unless the approved policy explicitly requires refusal". So enforcement here is
  **not authorized without a decision**.

**Branches (S3, CUR-08):** branch `currency` (S3) is a *display override* over S2,
used only by AI reports; it is **not** a billing currency (invoices ignore it).
CUR-08 wants branch billing currency inheritance and a compatible explicit
policy without silently implying independent billing. The design must document
that S3 is display-only and must **not** rewrite existing branch settings. No
code change is required to satisfy "do not introduce branch-specific billing
currencies", because none exists — but confirming this is a documentation
posture, not an enforcement change.

**Payments/refunds/credit notes/dunning:** carry no currency; inherit S6 via the
invoice join. "Known parent/child consistency" is structural (FK), no writer to
change. No new refusal is required or authorized.

**Provider-facing (P4, deferred):** `stripe-payment-gateway.adapter.ts` hardcodes
`currency: 'usd'`. Not touched. Documented as a P3/P4/WP-04C3 deployment
dependency.

## 5. D-5 (blocking): two mutable org-currency columns

The census shows **two independent, writable org-scoped currency columns**: S1
(`TENANCY_ORGANIZATIONS.currency`, billing) and S2
(`TENANCY_TENANT_SETTINGS.currency`, settings/reporting). Freezing S1 does **not**
freeze S2. Thus after a P3 freeze:

- invoices/PT are frozen to S1 (assumed), but
- the settings/branch/AI reporting currency (S2/S3) can still be changed to a
  different code, so reports can label S1-denominated amounts with a different S2
  code. This is exactly the "reporting currency is not currency-safe" gap P2
  flagged (§S.8) and assigned to **P5/CUR-06** — but CUR-01's "one operational
  currency per organization" arguably requires reconciling S1 and S2 *now*.

**Decision required:** Does P3 (a) freeze/coordinate only S1 and treat S2/S3 as
reporting-only deferred to P5, (b) freeze S2 in lockstep with S1, or (c) unify
S1/S2? Options (b)/(c) change the `tenant-settings` public contract and AI
behaviour — an architecture decision beyond a "narrow compatibility correction".

## 6. Transaction coordination and lock-order design (specification only)

The minimal mechanism that can enforce "atomic with the first financial
transaction" **without a new migration** is a shared row lock on the organization
row (`TENANCY_ORGANIZATIONS` `FOR UPDATE`/`FOR SHARE`). Specification, contingent
on D-1..D-5:

- **Currency-change writer** (`OrganizationsService.update`, when `dto.currency`
  changes): in one transaction — `SELECT ... FOR UPDATE` the org row; count the
  chosen applicable-history set scoped to that org; if non-empty, refuse with an
  existing compatible error (e.g. `ConflictException`/`BadRequestException` — no
  new response shape); else update S1.
- **First-financial-writer** (invoice `persistInvoice`; and, iff D-1 resolves to
  include PT, `PtPackagesService.create`): `SELECT ... FOR SHARE` the org row
  inside the writing transaction before persisting, so a concurrent change
  serialises against it.
- **Lock order:** org row is acquired **before** the invoice-number counter
  (`InvoiceNumberService`) and before membership-slot locks. To preserve existing
  behaviour the org lock must be the *outermost* financial lock: membership
  flows already take slot/membership locks then counter; adding an org `FOR SHARE`
  must precede them, giving a single global order org -> slot/membership ->
  counter -> row writes.
- **First-writer-wins:** invoice takes `FOR SHARE`, commits; the change's
  `FOR UPDATE` waits, then its post-lock history count sees the committed invoice
  and refuses.
- **Settings-writer-wins:** change commits a new S1; a waiting invoice's
  `FOR SHARE` proceeds, re-reads S1 under the new value and stamps it (or refuses
  if a supplied context is now stale).
- **Deadlock surface:** only the org row is shared between the two writers; the
  change touches no counter/slot, so no cycle with invoice flows. Concurrent
  invoices share `FOR SHARE` (no mutual block). Contention: a currency change
  blocks until in-flight invoices for that org release their shared locks.
- **Tenant independence:** lock is keyed by `organization.id`, so orgs never
  block each other.
- **Not a broad exclusive lock:** `FOR SHARE` on invoice creation allows parallel
  invoices; only the rare change takes `FOR UPDATE`.
- **Rollback:** both sides are ordinary transactions; a rolled-back invoice
  creates no history and releases its share lock, so no freeze is created.

## 7. Bounded implementation allowlist (if/when D-1..D-5 are decided)

The smallest authorized changed-path set for the freeze + compatibility work,
assuming a decision and no new migration:

- `src/tenancy/services/organizations.service.ts` — currency-change transaction,
  org-row lock, applicable-history count, refusal.
- `src/tenancy/services/organizations.service.spec.ts` — unit tests.
- `src/finance/services/invoices.service.ts` — org `FOR SHARE` acquisition in
  `persistInvoice` (and only that); no arithmetic change.
- `src/finance/services/invoices.service.spec.ts` — unit tests.
- *(iff D-1 includes PT)* `src/pt/services/pt-packages.service.ts` (+ spec) — org
  `FOR SHARE` before package insert; no monetary/lifecycle redesign.
- *(iff D-5 = freeze S2 too)* `src/tenancy/services/tenant-settings.service.ts`
  (+ spec), only if so decided.
- new integration/concurrency specs under `src/finance/services/` and
  `src/tenancy/services/`.
- `docs/evidence/wp04c2p3-20261207/**`.

**Explicit exclusions (unchanged from §14 of the authorization):** the 62 accepted
migrations; any new migration/constraint/backstop; historical backfill or
recalculation; gateway/provider conversion; payment identity; credit-note
redesign; PT/inventory-wide arithmetic; R-04; dependency upgrades; public
DTOs/events; permissions/tenant-scoping; existing HTTP gate definitions; CI.
`decimal.js` unchanged; exact arithmetic (`finance.constants.ts` /
`money.ts`) untouched.

## 8. Planned acceptance corpus (to run once implemented)

Baseline-characterisation of current behaviour, then candidate:
- currency change with no history → allowed;
- currency change after history (known + unknown-currency history) → refused, no
  state change;
- first-writer race (invoice commits before change) → change refuses;
- settings-writer race (change commits first) → invoice observes new S1 or refuses
  stale context;
- first-writer rollback → no freeze created;
- concurrent first writers; cross-tenant independence; cross-domain (invoice +
  PT iff in boundary);
- deadlock/lock compatibility vs renewal, lifecycle, invoice numbering, payment
  settlement, org/branch update.
Plus the existing Finance unit + PostgreSQL integration suites, P2 representation
suite (11), P1 arithmetic suite, full backend regression, fresh 62-migration
replay, 147-check compiled HTTP gate (unchanged), permission catalog.

## 9. Mandatory STOP — exact unresolved decisions

Per task §5/§7/§9 and the ratified register (line 331 "Required before
implementation"), implementation is **withheld** because the freeze boundary and
compatibility refusals are **not explicitly established** by the accepted policy,
and I am forbidden to invent them. The exact decisions the owner must ratify:

1. **D-1 — PT participation.** Include `PT_PACKAGES` (currency-snapshot monetary
   roots, no Finance invoice) in the freeze predicate? The accepted CUR-03 policy
   names PT for *inventory*, not *participation*; §9 requires an explicit
   requirement to include it.
2. **D-2 — Inventory participation.** Does undennominated inventory money freeze
   S1? (CUR-09 defers inventory currency.)
3. **D-3 — Plan/organization currency compatibility.** Enforce `plan.currency ==
   S1` (refuse mismatches) at plan create/update, or record-only, or leave
   untouched? No explicit refusal is authorized by the accepted policy.
4. **D-4 — Draft invoices** as "applicable financial history"?
5. **D-5 — S2 (`TENANCY_TENANT_SETTINGS.currency`).** Freeze only S1 and defer S2
   to P5/CUR-06, freeze both, or unify them? (b)/(c) touch the tenant-settings
   public contract.

Recommended minimal boundary (for owner consideration, NOT implemented): freeze S1
on the existence of any `FINANCE_INVOICES` row (any status incl. draft/void)
∪ any `PT_PACKAGES` row; exclude inventory (no currency, CUR-09); treat S2/S3 as
reporting-only (P5); leave plan currency as record-only compatibility (no refusal)
to honour CUR-11. This is a RECOMMENDATION only; it is a new predicate that the
accepted policy does not yet establish, so it is **not** implemented here.

No new migration is required by the design above (org-row lock + row-existence
count use only existing schema). If the owner's decision instead requires a
durable freeze flag, a constraint, or a retention policy, that is a separate
authorization (task §7 / CUR-07).


