# WP-04C2-P2 — Immutable Currency Representation

Design-before-implementation record, then implementation and verification evidence.
This package is **representation only**: no enforcement, no FX, no conversion, no
backfill, no provider change.

## Deliverable index (owner §19)

| # | Deliverable | Section |
| --- | --- | --- |
| A | Executive disposition | §1 and §U |
| B | Recorded P1 bounded closure | §1 |
| C | Starting checkpoint and preservation | §2 |
| D | Currency representation design and entity matrix | §3 |
| E | Authoritative currency sources and writer boundaries | §4 |
| F | Approved changed-path allowlist | §8 |
| G | Additive migration and physical schema design | §9, §11 |
| H | Historical unknown-currency handling | §5, §11 |
| I | Application-level immutability implementation | §6, §12 |
| J | New and linked financial-record persistence verification | §12 |
| K | Fresh and upgrade migration evidence | §11 |
| L | Tenant isolation, rollback and transactional consistency | §12 |
| M | Behavioural controls and restoration | §13 |
| N | Complete mandatory regression inventory and skip reconciliation | §N |
| O | Measured compiled HTTP gate | §O |
| P | Migration, dependency, contract and permission preservation | §P |
| Q | Full local commit and tree identities | §Q |
| R | Cleanup and final preservation fingerprints | §R |
| S | Mixed-version and deployment compatibility limitations | §S |
| T | Remaining findings and required subsequent packages | §T |
| U | Explicit WP-04C2-P2 closure recommendation | §U |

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

## 10. Gate 3 — bounded application implementation (MEASURED)

`src/finance/entities/invoice.entity.ts` — one column, with the immutability and
projection guards described in §6.

`src/finance/services/invoices.service.ts`:

- new private `resolveTransactionCurrency(organizationId, membershipId, manager)`
  — a tenant-scoped column read on the caller's transaction (membership snapshot,
  else organization billing currency), in the same shape as the existing
  exemption read;
- `persistInvoice()` resolves the currency once, writes it on the INSERT, and then
  hands back the **default projection** re-read, so the response/ledger shapes are
  byte-identical to pre-P2.

**Serialization inspected explicitly** (owner §10): the invoice controller returns
service results directly and there is no global serializer interceptor, so three
entity spreads exist (`voidInvoice`, `findOne` detail, payment status return). All
three spread an entity loaded through the **default projection**, from which
`currency` is excluded by `select: false`, and no `SELECT *` over
`FINANCE_INVOICES` exists anywhere. The event payload is built field-by-field
(`InvoiceCreatedPayload`: invoiceId, memberId, invoiceNumber, issueDate, dueDate,
totalAmount, lineItems) — **no contract change**.

**No other writer changed**: payments, refunds, credit notes, items, tax lines,
discounts and dunning write no currency and inherit through their NOT NULL parent
key. Invoice numbering, manual settlement/replay, Model A/MP-06, refund and
credit-note allocation, the transactional outbox, tenant isolation and the P1
exact arithmetic are untouched.

## 11. Gate 4 — baseline and migration evidence (MEASURED)

`raw/migrations.txt`, `raw/acceptance-migrate.txt`

| Step | Result |
| --- | --- |
| Fresh replay into an empty database | **62 applied, EXIT=0**, `typeorm_migrations` = 62, `currency` column present |
| 61-migration baseline in a disposable database (apply all, revert only the new one) | ledger **61**, `currency` column **absent** (0), revert `EXIT=0` |
| Representative historical fixture on that baseline | org + branch + member + invoice `1234.56 / 18.00 / 1252.56` + payment `252.56` + refund `52.56` |
| Apply **only** the new migration | `AddFinanceInvoiceCurrency1797000000000` executed, ledger **62**, EXIT=0 |
| Historical row after upgrade | `1234.56|18.00|1252.56|sent|currency=<NULL>` — amounts identical, currency **unknown** |
| Historical payment / refund after upgrade | `252.56|invoice` and `52.56|payment` — unchanged relationships |
| Rows given an invented denomination | **0** |
| Column shape | `is_nullable = YES`, `column_default = <none>` |

`down()` was exercised only in that disposable database (the revert above). It is
documented as lossy and **not** a safe production rollback once new financial
activity exists (CUR-16, §S). Migration inventory is now **62 = 61 published + 1
additive**; all 61 published files are byte-identical (§P).

## 12. Gate 5 — currency representation acceptance (MEASURED)

`raw/acceptance.txt` — real application, real PostgreSQL, **11 passed, 11 total,
EXIT=0**:

| Case | Assertion |
| --- | --- |
| New financial root | org currency `USD` persisted; totals exact; response key set has **no** `currency` |
| Historical stability | after `UPDATE` of the org to `EUR`, the existing invoice still reads `USD`; only the next invoice takes `EUR` |
| Linked records | payment, credit note and refund all resolve `INR` **through the invoice** after the org was switched to `USD`; no `currency` column exists on any child table |
| Historical uncertainty | a pre-P2 row reads `<NULL>`; a membership-linked invoice whose membership has no snapshot reads `<NULL>` while still persisting `30.00` |
| Membership snapshot | a membership with `currency_at_signup = INR` yields `INR` even after the org changed to `EUR` |
| Immutability | `voidInvoice` leaves `GBP`; an entity `save()` carrying `USD` cannot rewrite it (persisted value stays `GBP`) |
| Transaction consistency | a failing tax code leaves **no** invoice row — the currency cannot exist without its invoice |
| Tenant isolation | two orgs keep their own currencies; a foreign membership link is rejected (`BadRequestException`) |
| Reporting unchanged | the ledger view still publishes the **current** org currency (`EUR`) while the invoice keeps `USD` — the CUR-06 gap, asserted so it cannot change silently |
| P1 arithmetic | `1.15 x 3.50` + `2.50 x 1.61` → subtotal/total `8.06` with the currency snapshot present |

## 13. Gate 6 — behavioural controls (MEASURED)

`raw/controls.json`, `raw/control-P2-*.txt` — isolated owned source copy; the
campaign worktree was never mutated. Each mutant was applied, typechecked, run
against its single intended assertion, restored, hash-compared and re-run.

| Control | Mutant | Intended assertion | Typecheck | Mutant | Restored | Killed |
| --- | --- | --- | --- | --- | --- | --- |
| P2-1 | authoritative currency dropped from the INSERT payload | `records the organization billing currency on a standalone invoice` | 0 | 1 | 0 | **yes** |
| P2-2 | membership branch disabled, so the current organization setting is used | `takes the membership currency snapshot for a membership-linked invoice` | 0 | 1 | 0 | **yes** |
| P2-3 | `update: false` removed from the column | `is write-once and outside the default projection` | 0 | 1 | 0 | **yes** |
| P2-4 | unknown membership snapshot falls back to the current organization currency | `leaves the currency explicitly unknown when the linked membership has no snapshot` | 0 | 1 | 0 | **yes** |

All four restored files matched their pre-mutant `sha256` exactly, and the restored
assertion passed. Mutants were not invented for paths that do not exist: P2-3
removes the actual mechanism (the ORM write-once guard) and its DB-level effect is
additionally covered by the acceptance case *“cannot have its currency changed by
an ordinary update path”*.

## S. Mixed-version and deployment compatibility limitations (DECLARED)

P2 is a **local representation candidate**, not a deployable complete currency
solution. What it does and does not establish:

1. **Historical unknown currency is the normal state.** Every invoice written before
   this migration carries `currency = NULL`. That is a truthful record, and there is
   no authoritative provenance to backfill from. Any provenance-based backfill,
   reconciliation or historical relabelling needs separate data-access and execution
   authorization (CUR-10). **No historical row was labelled or recomputed.**
2. **New-root provenance.** Desk sales take the organization's billing currency at
   creation; membership-linked invoices take the membership's `currency_at_signup`;
   a membership-linked invoice whose membership predates the snapshot keeps `NULL`
   rather than inventing a denomination. These are the only two sources and neither
   is a second source of truth for an existing row.
3. **Linked-record inheritance is a join, not a column.** Payments, refunds (two
   hops: refund → payment → invoice), credit notes, items, tax lines and discounts
   carry no currency; consumers must join the invoice. Refunds therefore depend on
   the payment row surviving forever — an archival/purge policy for payments would
   break the refund currency path and must be designed with that constraint.
4. **Application enforcement gaps (deliberately not in P2).** No currency validation,
   no mismatch rejection, and no organization currency freeze. `TENANCY_ORGANIZATIONS.currency`
   remains mutable through the existing settings path, so an operator can still change
   the billing currency after history exists; new invoices will follow it and old ones
   will not. Freezing that transition atomically with the first financial transaction
   is CUR-03 / WP-04C2-P3 work.
5. **Database-backstop gaps.** No `NOT NULL`, no ISO-4217 `CHECK`, no immutability
   trigger and no privilege restriction was created or activated (CUR-07 /
   WP-04C2-P5). Application-level immutability is **not** protection against direct
   SQL writes, and this package does not claim it.
6. **Mixed-version writers.** The column is additive and nullable, so a pre-P2
   instance keeps working: its inserts leave `currency` `NULL` (read as *unknown*, not
   wrong) and its explicit-column selects are unaffected. Recommended order is schema
   first, then application. A pre-P2 reader can never see a wrong denomination — only
   an absent one.
7. **Organization currency-change race.** Two invoices created concurrently while the
   billing currency is being changed can be stamped with different values. Both are
   truthful snapshots of their own instant; there is no lock and no freeze.
8. **Reporting is not currency-safe yet.** The `V_FINANCE_*` views still publish the
   **current** organization currency (verified by assertion), so a reporting total can
   mix a historical currency with today's label. Reporting currency, cross-currency
   aggregation refusal and unknown-currency visibility are CUR-06 / WP-04C2-P5.
9. **Provider and settlement dependencies.** Nothing here makes a gateway charge
   correct: provider-specific currency/granularity and amount conversion are
   WP-04C2-P4; external settlement reconciliation and the reconciliation record are
   WP-04C3; payment identity remains WP-04C1A/WP-04F1.
10. **Cross-domain writers.** PT already snapshots currency on its own rows and is
    untouched; inventory carries monetary decimals with **no** currency (CUR-09,
    deferred). Neither domain's writers were modified, so any inventory-sourced amount
    that reaches Finance today would still be currency-less at the source.
11. **Rollback.** `down()` drops the column: every currency snapshot written after
    the migration is lost, and the rows it described become indistinguishable from
    historical unknowns. It is **not** a safe production rollback once new financial
    activity exists; prefer a forward correction (CUR-16).

## T. Remaining findings and required subsequent packages (DECLARED)

| Item | Disposition |
| --- | --- |
| **R-04 PARTIAL** | Tax-configuration-induced header overflow keeps its server-integrity classification (500); header-aggregation overflow paths to be reviewed in **WP-04C2-P5**. Unchanged by P2. |
| **R-07** | Unresolved; credit-note allocation redesign remains **WP-04F1**. P2 touched no allocation arithmetic. |
| **F-46 OPEN** | 22 pre-existing production advisories, incl. critical `cross-spawn` 7.0.6 at `typeorm -> glob -> foreground-child -> cross-spawn`. Not upgraded (manifests/lockfile unchanged); the absence of demonstrated exploitability is **not** security acceptance. |
| **C-15** | Approved service+worker coverage substitution retained (2/2 re-verified in this campaign); no public-HTTP evidence by design. |
| **WP-04D historical chain of custody** | **UNVERIFIED**, unchanged. This package's before/after/post-commit fingerprints are new captures only. |
| **CUR-03 freeze** | Not implemented. Organization billing currency remains mutable; **WP-04C2-P3** must freeze it atomically with the first applicable financial transaction and reconcile every writer including PT and inventory. |
| **CUR-06 reporting currency** | Not implemented. Views still publish the current organization currency (asserted). **WP-04C2-P5**. |
| **CUR-07 database backstops** | Not implemented (no NOT NULL / CHECK / trigger / privilege). **WP-04C2-P5**, and only after historical compatibility and writer conformity. |
| **Historical unknown currency** | Permanent for pre-P2 rows unless a provenance-based backfill is separately authorized (CUR-10). |
| **Currency mismatch policy** | None. P2 neither rejects nor converts; enforcement is P3, provider conversion is P4, reconciliation is WP-04C3. |
| **Process finding** | The full backend suite caught a genuine regression introduced during this package (a post-insert re-read that a hand-rolled membership spec mock did not implement). It was fixed in the implementation — a projection copy instead of a second query — and the entire campaign was then re-executed against the final source. Recorded because it is the reason the final verification is a full re-run rather than an incremental one. |

## N. Gate 7 — complete mandatory regression inventory (MEASURED)

`raw/pg-runner.txt`, `raw/pg-summary.txt`, `raw/e2-runner.txt`, `raw/e-full-suite.txt`

All of it ran against the **final** candidate, sequentially, one suite at a time,
with the documented timeout budget and one scratch database per suite.

| Suite | Result |
| --- | --- |
| Monetary precision P-01…P-09 | 9 passed |
| Invoice numbering | 36 passed |
| WP-04B manual settlement / replay | 30 passed |
| Finance webhook lease | 21 passed |
| Renewal + discount selection + expiry worker | 13 passed |
| WP-02D active slot | 44 passed |
| WP-02C lifecycle | 37 passed |
| Membership extend/transfer | 7 passed |
| WP-02E CRM conversion + member service | 60 passed |
| WP-02B transactional publication | 36 passed |
| WP-02A loyalty integrity | 90 passed |
| Outbox + inbox | 32 passed |
| Authorization, ownership, tenant context | 64 passed |
| **WP-04C2-P2 currency acceptance (new)** | **11 passed** |
| Tenant isolation | 73 passed |
| diet meal templates + diet tab (previously missed) | 27 passed |
| DEF-15 cache-hang (previously missed) | 9 passed |
| Redis throttler storage (previously missed) | 7 passed |
| C-15 worker path | 2 passed |

**608 passed, 0 failed, 0 skipped.** Plus: root typecheck 0, root lint 0, contracts
build 0, backend build 0, migration-loader **11/11**, gate-fitness **23/23**,
production permission catalog **PASS** on a fresh 62-migration schema
(63 required keys, 20 approved additions, 77 active permissions, 57 grants).

### Skip reconciliation (carried forward and extended)

`raw/skip-matrix.json` — the hermetic run skips **472** tests across **28** suites
(P1-C2's 461 + the 11 of the new P2 gated suite). Every one is a gated integration
spec with no provider-dependent exclusion: each is mapped to exactly one executed
run in this campaign (461 by identity exactly as in the P1-C2 matrix, the new 11 by
`p2-currency`), and the four previously-missed suites are carried forward
(`gap-diet`, `gap-def15`, `gap-throttling`). No overlapping execution is summed to
manufacture coverage, and **no mandatory test remains unexecuted**.

## O. Compiled HTTP gate (MEASURED)

`raw/f-http-gate.cmd`, `raw/f-http-gate.txt`

```
[api-gate] boot       healthy after 28s
TOTAL      pass 147  fail 0  skip 0
RESULT: PASS (0 failed)
EXIT=0
```

**147 passed, 0 failed, 0 skipped** on `dist/main.js` built from the final candidate.
All 147 definitions are byte-for-byte unchanged (`git diff -- scripts/api-gate.js` is
empty). The internal currency assertions are covered by the PostgreSQL suites, not
by new public endpoints — no endpoint was added for verification.

## P. Migration, dependency, contract and permission preservation (MEASURED)

- **All 61 published migration files are byte-identical** — every hash compared
  against the recorded baseline, and no published file appears in this package's
  diff. Migration inventory is now **62** (61 + 1 additive).
- **All 147 HTTP gate definitions unchanged**, in order, 147 unique identifiers;
  `scripts/api-gate.js` is not in the diff at all.
- **Manifests and lockfile unchanged**; no dependency was added, removed or
  upgraded, and `decimal.js` stays at the exact `10.6.0` pin with its P1 arithmetic
  untouched.
- **Contracts, permissions, DTOs, controllers, configuration and tenant scoping
  unchanged**: no file under `packages/contracts`, no controller, no DTO, no
  permission catalog entry and no config changed. The new column cannot reach a
  public response because the entity marks it `select: false` (asserted by the unit
  test *“does not hand the internal currency column back to callers”* and by the
  acceptance case asserting the response key set).
- Migration-loader contract satisfied for the new file (one exported class,
  `Name<13-digit timestamp>`, `up`/`down`): **11/11**.
- Production permission catalog on a fresh 62-migration schema: **PASS**.

## Q. Commit and tree identities (MEASURED)

| Commit | Tree | Scope |
| --- | --- | --- |
| `a080af76` | `6be24400` | P1 bounded closure record + P2 approved representation design (docs only) |
| `7ce99d8d` | `dece6ed4` | additive migration, entity column, single writer path, unit + integration tests |
| (this commit) | see `git show HEAD` | verification evidence, preservation, fingerprints |

Starting checkpoint: HEAD `c7ae43da52f150ba4591bd2fa7c2b83434508ddc`, tree
`dcb2abc0cee91dc542d1582826a85af49348d35f`.

## R. Cleanup and final preservation (MEASURED)

`raw/g-cleanup.txt`, `raw/preservation-*.json`

- Owned containers `gym-c2p1v2-pg` / `gym-c2p1v2-redis` removed; **0**
  `gym-c2p1v2*` containers remain.
- **Pre-existing services untouched:** `gym-postgres` and `gym-redis` keep their
  container IDs, are still `Running=true`, and keep the **same `StartedAt`**
  (`08:18:41Z` / `08:18:39Z`) recorded before this package began.
- This package's own `/tmp` scratch removed by explicit path; the campaign
  worktree's `node_modules` survived and `decimal.js` still resolves at `10.6.0`.
- Fingerprints, all five protected worktrees:

| Capture | Digest |
| --- | --- |
| Expected baseline (owner) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` |
| Prospective before-state (this package) | `460725ca…b7095` |
| After cleanup | `460725ca…b7095` (byte-identical to the before-state) |
| Post-final-commit (after `464cc4cc`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` (read back from disk) |

These are new captures, not retrospective evidence; the WP-04D historical chain of
custody remains **UNVERIFIED**.

## U. WP-04C2-P2 closure recommendation

**Recommend bounded closure of WP-04C2-P2 (immutable currency representation) with
R-04 PARTIAL carried forward.**

Satisfied: the design was recorded before implementation and no Gate-1 stop
condition triggered; exactly one additive nullable migration (62 total, 61
published hashes intact); one writer path resolves and persists the authoritative
currency inside the invoice transaction; linked records inherit through NOT NULL
parents with no duplicated column; historical rows stay explicitly unknown (0
invented denominations, amounts unchanged); application-level immutability is
enforced and behavioural-controlled; 608 PostgreSQL/integration tests, 1785
full-suite tests, the 147/0/0 compiled gate, typecheck, lint, both builds,
migration-loader 11/11 and the permission catalog all pass on the final candidate;
all 472 hermetic skips reconciled by identity; preservation holds at every capture.

Not satisfied **by design** (these are other packages, not defects of P2): no
organization currency freeze (CUR-03 / P3), no enforcement or mismatch rejection
(P3), no provider conversion (P4), no reporting-currency correction (CUR-06 / P5),
no database backstop (CUR-07 / P5), no historical backfill (CUR-10), no settlement
reconciliation (WP-04C3). **R-04 remains PARTIAL** for the tax-configuration
header-overflow facet awaiting the P5 validation review.

**Pilot NO-GO. Production NO-GO. WP-04 overall OPEN.** Do not start WP-04C2-P3/P4/P5,
WP-04C3, WP-04E, WP-04F1 or WP-05 from this package.
