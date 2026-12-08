# WP-04C2-P5 — Historical Currency Compatibility, Reporting Integrity and Database Backstops

**Policy/design checkpoint.** Date 2026-12-08. Campaign worktree
`/home/cyberbeast/Projects/gym-saas-campaign-20261201`, branch
`integration/continuation-20261201`, starting HEAD
`fab08a28a70d9663342c8be849639852fc120656` (tree
`5c97826663e95bce88da60d1963b6e83fe23d134`).

This document is the **separate policy/design commit required by §12**, written
before any implementation. It records the census, the historical-uncertainty
policy, the reporting contract analysis, the database-backstop design, the R-04
disposition and the exact allowlist.

**Boundary statement, stated once.** P5 does not backfill, convert, recalculate or
relabel a single historical financial value; it does not access production data,
a live provider or an external account; it does not modify the 62 accepted
migrations, public contracts, permissions, dependencies or the 147 HTTP gate
definitions; it does not implement WP-04C1A/B, WP-04C3, WP-04E, WP-04F1/F2/F3 or
WP-05. Gateway expansion stays BLOCKED, WP-04 stays OPEN, pilot and production
stay **NO-GO**.

---

## A. Recorded bounded P4 closure (owner-accepted, not re-measured here)

| Accepted P4 result | Value |
| --- | --- |
| Full hermetic suite | 1877 passed |
| Gated integration inventory | 491 passed, 0 unexecuted |
| P3 service-level acceptance against the P4 candidate | 34 passed |
| Compiled HTTP gate | 147 passed, 0 failed, 0 skipped |
| Behavioural controls | 7 detected and restored |
| P4-authored tests | 107 (90 net additions) |
| Root lint against final committed content | EXIT 0 |
| Migrations / HTTP definitions preserved | 62 / 147 |
| Protected-worktree fingerprints | matching |

**Corrected baseline classification (recorded):** nine reproduced defects
(M-2…M-10), one preservation case (M-1) and two source findings (F-1, F-2).

**Qualified permission-catalog claim (retained):** catalog invariants PASS;
complete original canonical-verifier equivalence is **not** established.

**Binding P4 residuals carried into P5:**

- **O-2 / R-1 — OPEN and deployment-blocking.** Nothing in this package implies
  that historical provider charges, changed-body retries or ambiguous external
  states are safe. Durable provider request identity and replay compatibility
  belong to **WP-04C1A/B**; external evidence matching to **WP-04C3**; mandatory
  drain/cutover enforcement to the coordinated rollout requirements under
  **CUR-16**.
- **D-1 / D-2 / D-3** provider capability prerequisites remain unresolved.
- **Zero-value renewal failure** is retained as an explicit **WP-04E** lifecycle
  finding.
- **External provider refunds remain BLOCKED.**
- P4 closure establishes verified local request-construction behaviour, **not**
  provider settlement correctness or deployment readiness.

---

## B. Starting checkpoint (MEASURED before any change)

| Item | Expected | Measured | Result |
| --- | --- | --- | --- |
| Branch | `integration/continuation-20261201` | same | exact |
| HEAD | `fab08a28…` | `fab08a28a70d9663342c8be849639852fc120656` | exact |
| HEAD tree | `5c978266…` | `5c97826663e95bce88da60d1963b6e83fe23d134` | exact |
| Accepted P4 implementation | `ece78369…` | `ece783699efbc6f037af1a7d9ca84bafc035700b`, tree `e1d43c69601468d588bb7f3e80f27c161617056f` | exact, ancestor |
| Source subtree | `1dd331a8…` | `git rev-parse HEAD:src` → `1dd331a8fe592fcfaeffb38965caa0331e1b0799` | exact |
| Worktree | clean | `git status --porcelain -uall` → 0 entries | clean |
| Diff since P4 implementation | documentation only | `git diff --name-only ece78369 HEAD \| grep -vc '^docs/'` → `0` | exact |
| Accepted migrations | 62 identities + hashes | 62 files; per-hash diff vs `wp04c2p4/raw/migration-hashes-after.txt` empty | exact |
| HTTP gate definitions | 147, byte-for-byte, in order, unique | `--list-checks` → 147 lines, sha256 `aea98abf…f7255`, diff empty, 147 unique ids | exact |
| `decimal.js` | exact `10.6.0` | declared `10.6.0`, installed `10.6.0` | exact |
| Manifests / lockfile / contracts / permissions / configuration | unchanged | `package.json` `33abede2…`, `package-lock.json` `589b4730…`, `packages` `c3a88f90…`, `src` `1dd331a8…`, `scripts` `3a61aeb4…`, `.eslintrc.js` `f6c72db4…` | unchanged |
| Root lint at the final P4 checkpoint | EXIT 0 | `wp04c2p4v1/raw/lint-final-committed.txt` = EXIT 0; re-run now also EXIT 0 | exact |
| Protected-worktree fingerprint | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | recorder re-run before any change → same digest | exact |

No unexpected discrepancy. No stop condition at the checkpoint.

---

## C. Gate 1 — Historical currency and reporting census

### C.1 The reporting surface, as implemented

Three plain views (migration 1788965263253, extended by the P3-02 view migration)
are the **entire** Finance read model; `LedgerService` reads them with org-scoped
raw `SELECT`s and exposes three HTTP responses. No materialized view, export job
or dashboard aggregate exists in this repository beyond them.

| # | Path | Monetary source | Currency source **today** | Response contract | Aggregation | Incompatible currencies combined? | Unknown history relabelled? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | `V_FINANCE_MEMBER_OUTSTANDING` → `GET /v1/members/{id}/outstanding-balance` | `FINANCE_INVOICES.total_amount` − succeeded payments − issued credit notes | `TENANCY_ORGANIZATIONS.currency` joined at read time | `currency: string\|null` + money scalars + `invoice_count` | `SUM` grouped by (`organization_id`, `member_id`) only | **YES** — one row per member regardless of invoice currency | **YES** — labelled with the *current* setting |
| R2 | `V_FINANCE_REVENUE_BY_PERIOD` → `GET /v1/financial-reports/revenue-summary` | succeeded `FINANCE_PAYMENTS.amount` minus succeeded `FINANCE_REFUNDS.amount` | `TENANCY_ORGANIZATIONS.currency` (both UNION branches) | `buckets[].currency`, `total_revenue: string` (no currency) | `SUM` grouped by org/branch/currency-from-setting/day | **YES** — every payment takes the org label | **YES** — historical EUR/JPY/unknown revenue is reported under the current code |
| R3 | `V_FINANCE_OUTSTANDING_BY_STATUS` → `GET /v1/financial-reports/outstanding-by-status` | `FINANCE_INVOICES.total_amount` − paid − credited | **none — no currency column at all** | `total_outstanding: string`, buckets with **no** currency field | `SUM` grouped by org/status/ageing bucket | **YES**, silently | **worse** — the combination is invisible |

Secondary consumers inspected: `InvoicesService` list/detail (the invoice row is
returned **without** `currency` — `select: false` plus an explicit
`delete invoice.currency`), `PaymentsService` (payment has no currency column),
`RefundsService` / `CreditNotesService`, `DunningService` (currency-free balance
arithmetic), `MembershipsService` / `PtPackagesService` / `InventoryService` (their
own snapshots, no reporting aggregate), and S2
`TENANCY_TENANT_SETTINGS.currency` / S3 `TENANCY_BRANCH_SETTINGS.currency` —
**neither is read by any Finance reporting path** (D-5 confirmed by inspection).


### C.2 Reproduced misleading result (MEASURED on owned PostgreSQL 16)

Fixture: one organization whose current currency is **USD**, holding three `sent`
invoices — `USD 100.00`, `EUR 50.00`, and one whose `currency` is `NULL`
(historical unknown) — with succeeded payments `USD 40.00` and `EUR 10.00`.
Executed by `raw/p5-reporting.diagnostic.spec.ts.txt` against
`gym_test_p5_reporting` (62/62 migrations replayed, EXIT 0); machine-readable
output `raw/reporting-characterization.json`, log `raw/reporting-characterization.log.txt`.

| Object | Actual output | Why it is misleading |
| --- | --- | --- |
| `V_FINANCE_MEMBER_OUTSTANDING` | **one** row: `currency = 'USD'`, `total_invoiced = 180.00`, `total_paid = 50.00`, `outstanding_balance = 130.00`, `invoice_count = 3` | `180.00 = 100 USD + 50 EUR + 30 unknown`; three denominations summed and the sum labelled USD |
| `GET /v1/members/{id}/outstanding-balance` | `{"currency":"USD","outstanding_balance":"130.00","total_invoiced":"180.00","total_paid":"50.00","invoice_count":3}` | same figure through the public contract, with one currency code |
| `V_FINANCE_REVENUE_BY_PERIOD` | **one** row: `currency = 'USD'`, `revenue_amount = 50.00`, `payment_count = 2` | `50.00 = 40 USD + 10 EUR`; EUR revenue reported as USD revenue |
| `GET /v1/financial-reports/revenue-summary` | `total_revenue = "50.00"`, one bucket `{currency:"USD", revenue_amount:"50.00"}` | the bucket's currency is the *setting*, not the transactions' |
| `V_FINANCE_OUTSTANDING_BY_STATUS` | one row: `total_invoiced = 180.00`, `total_paid = 50.00`, `outstanding_balance = 130.00` | no currency column; three denominations combined with no disclosure |
| `GET /v1/financial-reports/outstanding-by-status` | `total_outstanding = "130.00"`, one bucket | same, through the public contract |

This is a **reproduced misleading result** — the strongest classification Gate 1
permits — and it needs no production data: it is reachable from supported
behaviour (an organization may hold pre-freeze EUR history while its setting is
USD; a pre-P2 row carries `NULL`). Two limits are recorded deliberately: no claim
is made that any production tenant holds such a population, and no historical
amount, denomination or report was modified.

### C.3 Historical uncertainty classes (exact)

| Class | Definition | Reachable | Current treatment | Required treatment |
| --- | --- | --- | --- | --- |
| **U1** recorded known currency | `FINANCE_INVOICES.currency` holds a 3-char code written by `InvoicesService.persistInvoice` | yes | ignored by every report | **authoritative** in reporting |
| **U2** recorded unknown currency | `currency IS NULL` (every pre-P2 row; a membership-linked invoice whose membership carried no snapshot) | yes | folded into the org-labelled total | **excluded from known totals and disclosed** |
| **U3** transaction currency ≠ current setting | U1 code differs from `TENANCY_ORGANIZATIONS.currency` (pre-freeze history; CUR-03 binds only future changes) | yes | relabelled as the setting | reported under **its own** code |
| **U4** payment/refund without own currency | `FINANCE_PAYMENTS` / `FINANCE_REFUNDS` have no currency column (CUR-02 inheritance) | yes | org label | inherit the **parent invoice**; unknown parent → unknown |
| **U5** secondary setting disagreement | S2 / S3 disagree with S1 | yes | not read by reporting (D-5) | unchanged; **not** an authority |
| **U6** provider-settled denomination | what the provider actually charged/settled | **unknown locally** | not represented | **WP-04C3**; no inference permitted |

Evidence types, distinguished as required: **source findings** = C.1 (the
`o."currency"` join; the missing currency column on R3); **reproduced misleading
results** = C.2 (measured above); **hypothetical historical risks** = the effect of
U1/U2/U3 in a real tenant's books, which is **not** measured and **not** claimed.

---

## D. Gate 2 — Historical uncertainty and compatibility design

Approved principles, restated as the policy this package applies:

1. **Known authoritative currency remains authoritative.** `FINANCE_INVOICES.currency`
   (U1) is the only local authority for a transaction's denomination.
2. **Unknown remains unknown.** A `NULL` invoice currency stays `NULL` (U2); no
   report may present it as any code.
3. **Prohibited inference sources**, all rejected explicitly: the current
   organization currency (S1), the current plan currency, `TENANCY_TENANT_SETTINGS.currency`
   (S2), `TENANCY_BRANCH_SETTINGS.currency` (S3), any provider default, any
   provider object name or internal payment identifier, and any assumption about
   the account configuration that existed at the time.
4. **No backfill, no recomputation, no relabelling of rows.** No `UPDATE` of any
   historical monetary or currency column is authorized or performed.
5. **No coincidental-match inference.** Amount equality, FK adjacency or
   membership linkage never establishes a historical denomination.
6. **Supported manual workflows are preserved.** Manual settlement, manual
   refunds, credit notes and dunning are untouched (D-3: "settlement of an
   existing historical invoice is never blocked").
7. **Historical gateway collection is not reopened.**
8. **External settlement evidence stays with WP-04C3.**

**Future historical-data remediation prerequisite (identified, not executed).**
Any future provenance-based backfill requires, at minimum: a durable per-row
provenance record naming the evidence source (not the setting), operator
attestation, per-row authorization, a reversible audit trail, and CUR-14 evidence
matching where external charges are involved. **None of it is designed to be
executed here**, and no such record exists in the schema today.



---

## E. Gate 3 — Reporting semantics and contract compatibility (STOP on the public shape)

### E.1 Required semantics, applied to each path

| Requirement | R1 member outstanding | R2 revenue summary | R3 outstanding by status |
| --- | --- | --- | --- |
| Known values use the authoritative transaction currency | needs `i.currency` grouping | needs parent-invoice currency grouping | needs `i.currency` grouping |
| Same-currency values may be aggregated | yes, per currency | yes, per currency | yes, per currency |
| Different currencies never combined into one denominated amount | **cannot** be satisfied by the current single-object response | buckets can; **`total_revenue` cannot** | **cannot** — no currency field at all |
| Unknown values out of known aggregates, visible and traceable | needs an explicit unknown bucket **and** somewhere to report it | buckets can carry `currency: null`; the scalar cannot | needs a currency dimension *and* an exclusion indicator |
| No FX; exact arithmetic preserved | satisfied (`money.ts` + SQL `numeric` sums) | same | same |
| No unknown-as-zero substitution to satisfy a scalar | — | `total_revenue` would have to become `null` or be redefined | same for `total_outstanding` |

### E.2 Decision: the reporting correction cannot be implemented inside the existing contracts

The views themselves **can** be corrected additively — a new `CREATE OR REPLACE
VIEW` grouping by the authoritative transaction currency, unknown as its own
group, new columns appended at the end (the established view-evolution mechanism),
with the new migration passing its own option so no shipped migration changes
behaviour. What cannot be corrected is the **public response shape**:

- **R2 `total_revenue: string`** carries no currency context. Once the view is
  corrected, this scalar is an explicit cross-currency addition — exactly what
  CUR-06 forbids — and there is no field in which to say "incomplete" or "in USD
  only".
- **R3** has no per-bucket currency field and no place for an exclusion count, so a
  corrected view would still be summed into one unlabelled `total_outstanding`.
- **R1** returns one object per member; a member holding two currencies, or a known
  currency plus unknown history, cannot be represented without either picking one
  currency (forbidden) or adding a dimension the contract lacks.

Shipping corrected views while leaving those fields unchanged would be exactly the
failure §8 names — an internal-only correction that leaves misleading public
output. **The reporting implementation facet is stopped before any code change**,
and the exact proposed contracts are returned (§E.3). No view, service or response
was modified in this package.

### E.3 Exact proposed contracts for owner decision

`GET /v1/financial-reports/revenue-summary` — additive fields, one redefinition:

```jsonc
{
  "organization_id": "uuid", "from": null, "to": null, "period": "month", "branch_id": null,
  "total_revenue": "50.00",          // UNCHANGED bytes when exactly one known currency and
                                     // no unknown bucket is present; otherwise null
  "total_revenue_currency": "USD",   // NEW: code total_revenue is denominated in, else null
  "buckets": [ /* UNCHANGED shape; "currency" now means the TRANSACTION currency,
                  null = unknown historical currency */ ],
  "currency_totals": [               // NEW: one row per currency actually present
    { "currency": "USD", "revenue_amount": "40.00", "payment_count": 1, "is_unknown": false },
    { "currency": "EUR", "revenue_amount": "10.00", "payment_count": 1, "is_unknown": false }
  ],
  "unknown_currency_excluded": false // NEW: true when any amount was withheld from
                                     // total_revenue for lack of provenance
}
```

`GET /v1/financial-reports/outstanding-by-status` — additive:

```jsonc
{
  "organization_id": "uuid",
  "total_outstanding": null,             // single-currency only, else null
  "total_outstanding_currency": null,
  "buckets": [ /* UNCHANGED */ ],
  "currency_totals": [
    { "currency": "USD", "total_invoiced": "100.00", "total_paid": "40.00",
      "outstanding_balance": "60.00", "invoice_count": 1, "is_unknown": false },
    { "currency": "EUR", "total_invoiced": "50.00", "total_paid": "10.00",
      "outstanding_balance": "40.00", "invoice_count": 1, "is_unknown": false },
    { "currency": null, "total_invoiced": "30.00", "total_paid": "0.00",
      "outstanding_balance": "30.00", "invoice_count": 1, "is_unknown": true }
  ],
  "unknown_currency_excluded": true,     // unknown amounts appear here, never inside
                                         // total_outstanding
  "unknown_currency_note": "1 invoice has no recorded currency; its 30.00 is excluded from total_outstanding"
}
```

`GET /v1/members/{id}/outstanding-balance` — additive dimension:

```jsonc
{
  "member_id": "uuid", "organization_id": "uuid",
  "currency": "USD",                  // UNCHANGED when the member has exactly one known
                                      // currency and no unknown history; otherwise null
  "outstanding_balance": "60.00",     // single-currency only, else null
  "total_invoiced": "100.00", "total_paid": "40.00", "invoice_count": 1,
  "oldest_due_date": "2026-12-22", "days_overdue": 0, "ageing_bucket": "current",
  "currency_totals": [ /* per-currency rows as above, incl. is_unknown */ ],
  "unknown_currency_excluded": true,
  "unknown_currency_note": "1 invoice has no recorded currency; its 30.00 is excluded from outstanding_balance"
}
```

Breaking elements, stated plainly: four money/currency fields become nullable
(`total_revenue`, `total_outstanding`, `outstanding_balance`, R1 `currency`), one
field's meaning changes (bucket `currency` = transaction currency), and new fields
appear. Under §8 and CUR-13 these are **public contract changes requiring separate
authorization** and are **not** taken here. The mitigation that keeps existing
consumers whole is "single-currency populations return today's exact bytes", which
is why the proposal is additive-plus-nullable rather than a reshape.


---

## F. Gate 4 — Database-backstop inventory, design and activation decision

### F.1 Measured inventory (owned PostgreSQL 16, 62/62 migrations)

`raw/reporting-characterization.json` records every constraint on the seven
relevant tables and every `numeric` column on the `FINANCE_%` tables:

| Observation | Measured |
| --- | --- |
| `FINANCE_INVOICES` constraints | 1 PK + 4 FKs (`organization`, `branch`, `member`, `membership`) — **no CHECK of any kind** |
| `FINANCE_PAYMENTS` constraints | 1 PK + 4 FKs — **no CHECK of any kind** |
| `TENANCY_ORGANIZATIONS` constraints | 1 PK — **no CHECK**; `currency varchar(3) NOT NULL` |
| Existing monetary CHECKs | exactly two, both validated: `CHK_finance_refunds_amount_positive`, `CHK_finance_credit_notes_amounts_balance` |
| `numeric` columns on `FINANCE_%` | 16, all monetary ones `numeric(15,2)` (invoice subtotal/tax/total, item unit/line, tax-line amounts, payment amount, refund amount, credit-note net/tax/gross, discount applied) |
| `FINANCE_INVOICES.currency` | `varchar(3)`, **NULLABLE, no default** (P2 migration 1797000000000); `NULL` means unknown |
| Currency-mutation guard | application-level only: entity `update: false` + `select: false` + the P3 freeze coordination. **No database object** prevents `UPDATE "FINANCE_INVOICES" SET currency = …` |

### F.2 Monetary integrity matrix and per-invariant verdict

| # | Candidate invariant | Policy basis | Row-local? | Historical rows compatible | Writers covered | Error surface today | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | `FINANCE_INVOICES.currency` is `NULL` or ISO-shaped 3-letter | CUR-06/CUR-13 | yes | **unverified** — pre-P2 rows are all `NULL`, but post-P2 values come from `TENANCY_ORGANIZATIONS.currency`, itself unvalidated | invoice writer yes; **org-currency writer unvalidated** | raw `23514` → HTTP 500 | **NOT SAFE NOW** — would reject a reachable flow (an org stored as `usd`/`12` fails invoice creation with a 500) |
| B2 | `TENANCY_ORGANIZATIONS.currency` matches `^[A-Z]{3}$` | CUR-01/CUR-06 | yes | unverified for an existing lowercase row | create/update DTOs accept **any** string (`@IsString()` only) | raw `23514` → 500 | **NOT SAFE NOW** — changes accepted input with an unapproved error surface |
| B3 | `FINANCE_INVOICES.currency` cannot change once written | CUR-02/CUR-03/CUR-10 | **cross-row / temporal** — needs a trigger or privilege redesign | n/a | every `UPDATE` path | raises on direct SQL | **SEPARATE OWNER APPROVAL** (§10: trigger / privilege / lifecycle change) |
| B4 | `FINANCE_PAYMENTS.amount > 0` | CUR-07 | yes | **violated by design**: `0.00` payments are valid (zero-value invoices, fully discounted renewals) | payments, renewal, gateway | would reject valid workflows | **REJECTED** — prohibits valid free/fully-discounted transactions |
| B5 | `FINANCE_INVOICES.total_amount >= 0` | — | yes | negative revenue is explicitly supported (CUR-12) | invoice writers | would reject valid credit-style invoices | **REJECTED** — "do not assume all negative monetary values are invalid" |
| B6 | An organization/member outstanding ceiling | — | **cross-row** | n/a | reporting only | — | **REJECTED** — a cross-row financial ceiling is not a row-local CHECK, and no ceiling is authorized |
| B7 | Refund total ≤ payment; credit-note allocation ≤ invoice net/tax/gross | CUR-12 | cross-row | already enforced in-service | refunds, credit notes | `BadRequestException` | **unchanged** — R-07 cumulative allocation stays unresolved (WP-04F1), not activated here |
| B8 | Organization currency-freeze durability at the database layer | CUR-03 | cross-row | n/a | first writers + settings change | application lock + count only | **SEPARATE OWNER APPROVAL** — same class as B3 |

### F.3 Activation decision

**No migration is implemented in P5.** Each candidate is rejected, blocked on an
unapproved error surface, or reserved to separate owner approval:

- **B1/B2** would turn an accepted write into an HTTP 500 with no approved error
  surface. CUR-07 requires writer conformity **and** an approved error surface
  *before* activation, and the organization DTO validates nothing — so the writer
  inventory is **not** conformant.
- **B3/B8** need a trigger, privilege redesign or durable history marker; §10
  requires the exact design to be returned for separate approval rather than
  implemented.
- **B4/B5/B6** would themselves violate approved policy (zero-value and negative
  domains; no invented ceilings; no cross-row CHECK).
- Database immutability is **not** claimed from ORM metadata plus an application
  lock (§10).

**Exact design proposed for approval (not implemented):**

1. *Currency immutability.* Additive `NOT VALID` CHECKs cannot express it. Proposed:
   a `BEFORE UPDATE` row trigger on `FINANCE_INVOICES` raising when
   `NEW.currency IS DISTINCT FROM OLD.currency AND OLD.currency IS NOT NULL`
   (leaving a future authorized `NULL → code` provenance transition possible), and
   the same shape on `TENANCY_ORGANIZATIONS.currency` gated on "applicable history
   exists" — which needs the freeze predicate in SQL and therefore a decision on
   the durable history marker. Rollback: drop the triggers (lossless, no data
   change).
2. *Currency lexical conformance.* Requires, in order: an application validator on
   the organization create/update DTO with an approved 400 surface → a re-run of
   the writer census against the validated writer → then a `NOT VALID` CHECK with
   the same rule, enforcing new writes without touching history.

Both are recorded as **decisions required** (§K) and remain unexecuted.


---

## G. R-04 — overflow validation review and disposition

### G.1 What the code actually does (source at `fab08a28`, `src` `1dd331a8`)

`InvoicesService.create` opens with a pre-transaction guard (before the
transaction opens, before the number counter, before any write):

```
grossLineTotal = Σ round2(quantity × unit_price)      // per line, exact
assertClientPersistable(grossLineTotal, 'invoice subtotal')  // per line
```

`assertClientPersistable` raises `MoneyInputError` → **HTTP 400**; every other
computed amount keeps `assertPersistable` → `MoneyIntegrityError` → **HTTP 500**
inside `persistInvoice`.

### G.2 Classification, with the four causes kept apart

| Cause | Example | Class | Justified? |
| --- | --- | --- | --- |
| **Direct invalid client value** | `unit_price` not a decimal, negative quantity beyond policy | 400 | yes — existing DTO/`parseMoneyInput` boundary |
| **Calculated overflow attributable solely to client operands** | `quantity = unit_price = 9999999999999.99`; also a multi-line running sum crossing the bound at line *n* | **400** | yes — the guard covers the running sum, so a header total made unrepresentable by the client's own rounded line amounts is refused before any write |
| **Organization-controlled tax/pricing configuration** | subtotal within bound, an org tax rate pushes the header over | **500** | yes — deliberate, and asserted (the configuration, not the operands, causes it) |
| **Internal financial-integrity failure** | corrupted stored data, invariant violation | 500 | yes |
| Valid large reporting aggregate | ten maximum amounts summed in a report | not an error | `sumMoney` is exact; no ceiling is imposed |

**Residual found:** none new. Multi-line aggregation is covered by the running-sum
check *inside* the loop (the bound is enforced after every line, not only at the
end), and the tax-induced case is intentionally server-classified. R-04 therefore
moves from **PARTIAL** to **resolved for the client-attributable boundary**, with
the configuration-induced class retained as a documented, deliberate 500.

### G.3 Rollback and event preservation on refusal

Refusal happens before `dataSource.transaction`, so nothing is written: no invoice
row, no line item, **no invoice number allocated**, no outbox event — asserted by
`invoices.service.spec.ts` ("refuses a client-attributable calculated overflow as a
client error": `transaction`, `nextInvoiceNumber`, `invoiceRepo.save`,
`itemRepo.save` and `saveOutboxEventEnvelope` are all `not.toHaveBeenCalled`). No
code change was made; no new financial limit was invented; no reporting aggregate
was constrained.

---

## H. Implementation and test allowlist for P5

**Permanent source changes: none.** The two facets that would need code both stop
under the design gates:

| Facet | Status | Reason |
| --- | --- | --- |
| Reporting currency honesty (R1–R3) | **STOPPED before implementation** | requires public response-shape changes (§E.3) — separate authorization needed |
| Database backstops (B1–B8) | **STOPPED before implementation** | no invariant is both safe to activate and authorized (§F.3) |
| R-04 classification | **no change required** | verified correct and asserted (§G) |
| Historical backfill / relabel / recompute | **excluded** | CUR-10; not authorized |

**Permanent tests: none added** — there is no behaviour to pin that the existing
suites do not already pin, and a test for behaviour that was deliberately not
implemented would be fabricated coverage.

**Temporary verification artifacts (isolated copy only, never committed to the
worktree as source):** `raw/p5-reporting.diagnostic.spec.ts.txt` (characterization),
`raw/reporting-characterization.json` (its output), plus the R-04 spec run log.

---

## I. Acceptance corpus for the stopped facets (to be used when authorized)

Recorded now so the owner can authorize against a concrete corpus:

| # | Case | Expected under the proposed contracts |
| --- | --- | --- |
| 1 | same-currency aggregation (USD only) | identical bytes to today; `total_revenue_currency = USD` |
| 2 | multiple known currencies (USD + EUR) | scalar `null`; two `currency_totals` rows; buckets per currency |
| 3 | mixed known + unknown | scalar `null`; `unknown_currency_excluded = true`; note names the count and amount |
| 4 | all-unknown population | scalar `null`; single `is_unknown` row; nothing presented as a known code |
| 5 | no financial records | scalar `0.00`, currency = setting, empty `currency_totals` |
| 6 | zero-value financial records | `0.00` retained; currency present; **not** treated as unknown |
| 7 | large exact aggregates (ten max `numeric(15,2)`) | exact, no cent loss |
| 8 | refunds and credit notes | netted in revenue / outstanding respectively, per currency |
| 9 | Model A semantics | `max(0, total − paid − credited)` per currency |
| 10 | organization-setting change after history | **no** relabelling; historical buckets keep their code |
| 11 | tenant isolation | a second organization's rows never appear |
| 12 | existing API contract preservation | single-currency responses byte-identical to the P4 baseline |
| 13 | R-04 direct overflow | 400, no writes |
| 14 | R-04 computed (multi-line) overflow | 400, no number allocated, no event |
| 15 | tax-induced header overflow | 500, complete rollback |

---

## J. Explicit exclusions

No historical backfill, denomination inference or amount recomputation. No public
contract, DTO, event or permission change. No change to the 62 accepted migrations,
the 147 HTTP gate definitions, dependencies, lockfile or ESLint configuration. No
materialized view, trigger, privilege redesign or `NOT NULL` currency constraint. No
R-07 activation. No provider access, gateway expansion, production access, push,
merge or deployment. WP-04C1A/B, WP-04C3, WP-04E, WP-04F1/F2/F3 and WP-05 are not
implemented here.


---

## K. Owner decisions required before any P5 implementation

| # | Decision | Blocks | Consequence of deferring |
| --- | --- | --- | --- |
| **P5-D1** | Approve (or amend) the three reporting contracts in §E.3, i.e. authorize nullable money scalars, the `currency_totals` dimension and the unknown-exclusion indicator | the entire reporting facet | historical multi-currency and unknown populations keep returning one combined, setting-labelled figure (§C.2) |
| **P5-D2** | Approve an application-level currency validator on the organization create/update DTO and its error surface (400 vs 422), or authorize a different conformance route | B1, B2 | no currency lexical backstop can be activated without turning accepted writes into 500s |
| **P5-D3** | Approve the trigger-based immutability design for `FINANCE_INVOICES.currency` / `TENANCY_ORGANIZATIONS.currency` (including the durable history marker and whether a `NULL → code` transition must remain possible) | B3, B8 | currency immutability stays application-only; a direct `UPDATE` can still relabel history |
| **P5-D4** | Confirm that a tax-configuration-induced header overflow remains HTTP 500 (no change) — the §11 "may remain where justified" reading | R-04 closure wording | R-04 stays PARTIAL on that one class |
| **P5-D5** | Confirm the treatment of `0.00` fully-discounted renewals (currently a `PaymentFailed` and no term extension) as WP-04E scope, not P5 | nothing in P5 | a known lifecycle gap stays open with a named owner |

---

## L. Standing dispositions (maintained)

P1, P2, P3 and **P4 bounded local closure**; **F-22 OPEN**; **F-11 PARTIAL**;
**ML-08 unresolved**; **WP-04C1A/B pending separate implementation authorization**;
**F-21d, F-32, F-38, F-46 OPEN**; **R-07 unresolved** (WP-04F1); **R-04 PARTIAL**
(the configuration-induced 500 class retained by design — §G); **O-2 / R-1 OPEN and
deployment-blocking**; zero-value renewal lifecycle assigned to **WP-04E**;
**D-1/D-2/D-3 unresolved**; **external provider refunds BLOCKED**; PT and
inventory-wide monetary remediation deferred; **WP-04D historical chain of custody
UNVERIFIED**; **gateway expansion BLOCKED**; **WP-04 OPEN**; **pilot NO-GO**;
**production NO-GO**.


---

## M. Verification evidence (measured; what was run and what was not)

### M.1 Environment

Owned scratch PostgreSQL 16 (`wp04c2p5-pg`, `127.0.0.1:55433`), separate from
`gym-postgres:5433` and the system cluster on `:5432`; owned scratch copy of the
tree at `/tmp/wp04c2p5/iso` with `node_modules` symlinked. Database
`gym_test_p5_reporting` migrated from empty: `0 loaded / 62 found / 62 new / 62
executed`, **EXIT 0**, `typeorm_migrations = 62`
(`raw/scratch-migrate-summary.txt`). No pre-existing service was used or touched.

### M.2 Runs

| Run | Result | Artifact |
| --- | --- | --- |
| Reporting characterization (owned PG, real services + views) | **1 passed, EXIT 0** | `raw/reporting-characterization.log.txt`, `raw/reporting-characterization.json` |
| R-04 classification specs (`money.spec.ts` + `invoices.service.spec.ts`) | **52 passed, EXIT 0** | `raw/r04-classification-specs.txt` |
| Root typecheck (`npm run typecheck`) | **EXIT 0** | `raw/e-typecheck.txt` |
| Backend build (`npm run build`) | **EXIT 0**, `dist/main.js`, build-info `sha256:0322c55c38f3f4a17e6e2ac1f50b2c650e1dea1ac189d699b9f237577656bfe3`, 417 source files | `raw/e-build.txt` |
| Root lint, complete command, on committed design content | **EXIT 0** | `raw/lint-design-checkpoint.txt`, `raw/lint-final-committed.txt` |
| Migration / HTTP-definition / dependency preservation re-check | 62 hashes identical, 147 definitions byte-identical and unique, `decimal.js` 10.6.0, manifests unchanged | `raw/checkpoint.txt` and §B |

**The build fingerprint is a preservation measurement in its own right:** it is
byte-identical to the fingerprint recorded for the accepted P4 build (`sha256:0322c55c…`,
417 source files), which independently confirms that P5 changed **no** source file.

### M.3 Explicitly not run, and why

| Not run | Grade | Reason |
| --- | --- | --- |
| Gated integration inventory, 147-check HTTP gate, full hermetic suite | `PRIOR RUN — not re-executed` (P4 artifacts) | the source subtree is `1dd331a8`, unchanged since `ece78369`, and P5 changes no runtime path. Re-running them would re-measure the same bytes |
| Behavioural mutation campaign | **not applicable** | P5 introduced no implementation, so there is no new behaviour to mutate. Reporting a "7/7 detected" result here would be fabricated coverage |
| New migration replay / upgrade test | **not applicable** | no migration was added (§F.3) |
| Production permission-catalog harness re-run | **not re-run** | permission code, catalog data and the 62-migration ledger are untouched by P5; the P4 qualified claim stands unchanged, including its known limitation that complete canonical-verifier equivalence is not established |

No result above is promoted from a prior package to a fresh PASS, and no failure is
explained away: there were no failures to explain.

### M.4 What P5 therefore establishes

1. A **reproduced** reporting defect with exact measured outputs (§C.2) — not a
   source-only finding.
2. A complete **database-backstop inventory** with a per-invariant verdict and the
   reason each candidate is unsafe or reserved (§F).
3. R-04 **verified** at the client-attributable boundary with the configuration
   class retained by design (§G).
4. Three **exact contract proposals** and five **named owner decisions** (§E.3, §K).
5. **Zero** historical mutation: no backfill, no relabel, no recomputation, no
   schema change, no contract change.

---

## N. Commit and tree identities

| Step | Commit | Tree | Contents |
| --- | --- | --- | --- |
| Starting checkpoint | `fab08a28a70d9663342c8be849639852fc120656` | `5c97826663e95bce88da60d1963b6e83fe23d134` | accepted P4-V1 closure |
| **1. Policy/design checkpoint** | `42580a9c4ef7688de5dc9ac5699506029115dfb8` | `f7d0bf3c5501b65880173f5c42b250e5962718b9` | §A–§L design + characterization evidence |
| **2. Verification evidence** | recorded in `raw/commit-identities.txt` (a commit cannot contain its own OID) | — | §M/§N, lint/typecheck/build logs, cleanup + fingerprints |
| **3. Post-commit preservation** | the follow-up commit named in `raw/commit-identities.txt` | — | `raw/preservation-post-commit.json`, final lint on committed content |

`src` subtree at every step: `1dd331a8fe592fcfaeffb38965caa0331e1b0799` — identical
to the accepted P4 implementation.


---

## O. Compiled HTTP gate

**Not re-run** (`PRIOR RUN — not re-executed`, `wp04c2p4/raw/f-http-gate.txt`: 147
passed / 0 failed / 0 skipped, EXIT 0). P5 changes no runtime path, no route and no
controller, so the compiled candidate is byte-identical to the one the P4 gate
booted — independently evidenced by the build fingerprint `sha256:0322c55c…`
matching the accepted P4 build exactly.

What **was** re-measured: all **147** gate definitions are present, byte-for-byte
and in order (`--list-checks`, sha256 `aea98abf…f7255`, diff vs the P4 artifact
empty, 147 unique ids, 0 duplicates). The gate file itself was not modified, and no
endpoint was added for verification purposes.

---

## R. Cleanup, resource ownership and final fingerprints

**Owned resources — created and removed by this package:** PostgreSQL container
`wp04c2p5-pg` (`postgres:16-alpine`, `127.0.0.1:55433`, StartedAt
`2026-12-08T13:33:06.831350775Z`), its database `gym_test_p5_reporting`, and
`/tmp/wp04c2p5/{iso,raw}` — all removed; port 55433 closed; no `wp04c2p5*`
container remains.

**Pre-existing services — verified unchanged**
(`raw/preexisting-services-before-cleanup.txt` vs
`raw/preexisting-services-after-cleanup.txt`, diff empty, and byte-identical to the
P4 package's own artifacts):

```
/gym-postgres StartedAt=2026-12-08T05:45:05.612778725Z Image=postgres:16-alpine
/gym-redis    StartedAt=2026-12-08T05:45:05.190658473Z Image=redis:7-alpine
```

**Protected-worktree fingerprint** (five worktrees, committed recorder, unchanged
semantics):

| Point | sha256 | Expected `460725ca…` |
| --- | --- | --- |
| before-state, before any change | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **exact** |
| after-cleanup, changes uncommitted (`raw/preservation-after-cleanup.json`) | same | **exact** |
| post-commit (`raw/preservation-post-commit.json`, follow-up commit) | same | **exact** |

Fingerprint-level inspection only; no protected worktree was modified. WP-04D's
historical chain of custody remains **UNVERIFIED**.

---

## T. Bounded P5 closure recommendation

**Recommend bounded closure of WP-04C2-P5 as a design-and-verification package, with
the two implementation facets explicitly NOT closed.** This is a *stop*, not a
failure, and it is the outcome §8/§10 require:

| Requirement | Result |
| --- | --- |
| Historical currency and reporting census | complete, measured (§C) |
| Historical uncertainty classes | enumerated and classified (§C.3) |
| Historical compatibility design | recorded (§D) with the remediation prerequisite named, not executed |
| Reporting semantics | implemented **nowhere** — public shape cannot represent the result honestly; exact contracts returned (§E) |
| Database backstops | designed, **none activated**; two reserved to owner approval, six rejected with reasons (§F) |
| R-04 | **verified** at the client boundary; configuration class retained by design (§G) |
| Policy/design checkpoint before implementation | committed first (§N) |
| Preservation | 62 migrations, 147 definitions, `decimal.js` 10.6.0, manifests and source identity all unchanged; build fingerprint identical to P4 |
| Cleanup and fingerprints | owned removed; pre-existing unchanged; `460725ca…` at all three points |

**What is NOT closed and must not be read as closed:** the reporting defect measured
in §C.2 (it still returns the combined, setting-labelled figure); currency
immutability and currency lexical conformance at the database layer; and every
standing item in §L. **P5 implementation remains open pending P5-D1…P5-D3.**

**Pilot stays NO-GO. Production stays NO-GO. WP-04 stays OPEN. Gateway expansion
stays BLOCKED.**

---

## Deliverable map (owner's A–T)

A §A · B §A · C §B · D §C · E §D · F §E · G §F · H §H · I §C.2 + §M ("what P5
establishes") · J §G · K §M.2 · L §M.3 (not applicable — no implementation) · M §M ·
N §M.3 (permission catalog: not re-run; qualified claim retained)
· O §O · P §M.2 · Q §N · R §R · S §K · T §T.

