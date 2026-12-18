# WP-04C2-P5-V1 — Preservation reconciliation and final acceptance

Date: 2026-12-09 (session clock) · Campaign worktree
`/home/cyberbeast/Projects/gym-saas-campaign-20261201` · branch
`integration/continuation-20261201` · starting HEAD `db62b3c1` / tree `fff16ccd`.

**This package is documentation-only plus transient verification.** No application,
test, migration, dependency or configuration file was changed; no source assertion was
weakened, skipped or disabled; no protected worktree was modified, reset, restored,
stashed or cleaned; nothing was pushed, merged or deployed. The only transient file
(`src/finance/services/p3v2-acceptance.integration.spec.ts`, the archived P3-V2 harness
re-executed as required) was deleted after its run and `git status --porcelain -uall`
was confirmed to show **zero** changes outside this evidence directory.

## A. Headline

| Question the owner asked | Answer |
| --- | --- |
| Is the accepted preservation baseline `460725ca…` reproducible? | **Yes — byte-identically, after all six P5b commits.** Continuity ESTABLISHED. |
| Was it a content change or a recorder difference? | **Recorder.** `f07ceb4c…` was a *different quantity* from a re-implementation. |
| Are there nine gated failures? | **No. There are zero.** The nine were wrong-mode runs; the same suites pass their acceptance corpus on this candidate. |
| Does 491 reconcile with what was reported? | **Yes: 491 + 34 = 525 executed, 525 passed, 0 failed, 0 skipped, 0 unexecuted.** |
| Can P5 close? | **Yes — bounded local closure**, with the two limitations in §H. |

Two P5b claims are **withdrawn** here, not softened:

1. *"The nine gated failures are pre-existing at the accepted checkpoint."* — The A/B
   comparison compared baseline-mode against baseline-mode and therefore matched
   trivially. It proved nothing about pre-existence. §D.
2. *"Four of five protected worktrees carry uncommitted content that changed after the
   P5 commit."* — Disproved by the accepted recorder: §B.

---

## B. Stage 1 — Preservation reconciliation (mandatory gate, PASSED)

### B.1 The baseline was never lost: two P5 artifacts already carried it

`sha256sum docs/evidence/wp04c2p5-20261208/raw/preservation-{after-cleanup,post-commit}.json`
returns `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` for **both**.
The accepted fingerprint is the digest of the **file bytes** that the accepted recorder
prints — not an inner aggregate.

### B.2 The accepted recorder, executed verbatim, reproduces it now

The recorder is committed evidence: `docs/evidence/wp04c2p1-baseline-20261207/raw/
preservation-recorder.py.txt` (sha256 `70cf9c3a…62df60`), and
`wp04c2p1v2-20261207/raw/preservation.txt:2` names its algorithm as *the* accepted
recorder semantics. Run unmodified, after all six P5b commits:

```
$ python3 docs/evidence/wp04c2p1-baseline-20261207/raw/preservation-recorder.py.txt \
    > raw/preservation-accepted-recorder-now.json       # exit=0
$ sha256sum raw/preservation-accepted-recorder-now.json
460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095
$ cmp raw/preservation-accepted-recorder-now.json wp04c2p5-20261208/raw/preservation-post-commit.json
IDENTICAL
$ cmp raw/preservation-accepted-recorder-now.json wp04c2p5-20261208/raw/preservation-after-cleanup.json
IDENTICAL
```

### B.3 Why P5b produced a different number

`f07ceb4c…` is an *inner* field (`fingerprint_canonical`) of a *different*
implementation. The two differ in every command that feeds the digest:

| Measurement | Accepted recorder | P5b re-implementation |
| --- | --- | --- |
| status | `--porcelain=v1 -z --untracked-files=all` | `--porcelain` |
| working diff | `--binary --no-ext-diff` | plain `diff` |
| index diff | `--cached --binary --no-ext-diff` | plain `diff --cached` |
| untracked | `path \0 mode \0 sha256 \n`, git order | `path \0 "file"/"link" \0 raw content \0`, sorted |
| reported digest | sha256 of the printed file | sha256 of an inner aggregate |

They cannot agree even with byte-identical content. Full analysis:
`raw/preservation-discrepancy-analysis.md`.

### B.4 The five required categories

| Category | Finding |
| --- | --- |
| Changed protected content | **NONE** — all seven fields of all five worktrees match the accepted capture |
| Recorder / serialization difference | **the entire discrepancy** |
| Missing historical evidence | P5b never captured an accepted-recorder artifact at all (its files use the other schema); closed by `raw/preservation-accepted-recorder-now.json` |
| Actual P5b preservation behaviour | **non-interfering** — the accepted recorder returns the accepted baseline after P5b |
| Deviation from the mandatory stop condition | **one, disclosed**: P5b recorded the discrepancy as a limitation instead of stopping, and added the four-worktrees inference that §B.3 disproves. Withdrawn above (§A) |

**No owner decision is required to proceed.** Continuity is established on the same
basis the accepted baseline itself was established (the accepted recorder, byte-equal
output). The new fingerprint `f07ceb4c` is **not** adopted and no longer appears as a
preservation measurement anywhere except as an artefact of the superseded recorder.

---

## C. Checkpoint verified

| Item | Measured |
| --- | --- |
| HEAD | `db62b3c192579a5c453f812c349bfe79d606a2e6` (prefix `db62b3c1` ✓) |
| tree | `fff16ccdca9ce48fe1c9300eb4384b447942bdb1` (prefix `fff16ccd` ✓) |
| branch | `integration/continuation-20261201`, **no upstream configured** |
| worktree at start | clean — `git status --porcelain -uall` → 0 entries |
| commits ahead of the accepted checkpoint | 6 |
| ancestry | `b148e976…` **is** an ancestor of HEAD |
| changed paths vs `b148e976` | 62 paths: 45 under `docs/evidence/wp04c2p5b-20261208/`, 17 under `src/` |
| `src` subtree | `2c61b780a2b8ab5be0e01db042af9c25c3d14190` — **identical** at `0f20fd09` and at HEAD: all six commits are docs-only after the implementation |
| migrations | 64 files; **0** of the 62 accepted migrations modified |
| HTTP definitions / manifests / lockfile / permissions | untouched by all six commits |

---

## D. Stage 2 — the nine "failures": root cause and matrix

### D.1 Root cause (source-measured)

Four integration specs are **dual-mode defect-reproduction suites** that choose their
test corpus from the *database name*:

| Suite | Selector | Line |
| --- | --- | --- |
| `memberships-active-slot` | `const baseline = database === 'gym_test_wp02d_baseline'` | 31 |
| `conversion-integrity` | `const baseline = database === 'gym_test_wp02e_baseline'` | 35 |
| `manual-settlement` | `const baseline = database === 'gym_test_wp04b_baseline'` | 38 |
| `invoice-numbering` | `const baseline = database === 'gym_test_wp04d_baseline'` | 37 |

In baseline mode each registers **only** the cases asserting the historical defect still
reproduces, then returns before the acceptance corpus:
`memberships-active-slot.integration.spec.ts:256-289` registers two cases
(`reproduces two baseline enrollments with paid=false/true`) and returns at 288;
`invoice-numbering.integration.spec.ts:282` is literally `if (baseline) return;`.

P5b ran all four against databases named `*_baseline`, on a schema that **contains the
fixes**. The reproduction assertions therefore failed *because the defect is gone* —
exactly what the fixed schema must do. It was a **runner mode-selection defect**, not a
product defect and not a pre-existing one.

### D.2 Matrix — baseline result vs candidate result

"Baseline" = the accepted P4 stage run at the accepted checkpoint's source and
62-migration schema (`wp04c2p4/raw/d-runner.txt`). "Candidate" = this package, 64
migrations, correct mode.

| # | Test identity (baseline-mode registration) | Baseline (P4) | P5b wrong mode | V1 correct mode | Root cause | Smallest correction |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `WP-02D › reproduces two baseline enrollments with paid=false` | suite **44 passed** | FAIL — `Expected 2 PostgreSQL waiters on INSERT INTO "MEMBERSHIPS_MEMBERSHIPS"` | suite **44 passed** | mode by DB name | run with `gym_test_wp02d_slots` |
| 2 | `WP-02D › reproduces two baseline enrollments with paid=true` | (same suite) | FAIL — same message | (same suite) | same | same |
| 3 | `WP-02E › same lead, warm counter: both eligibility checks pass and the loser gets the raw index error` | suite **29 passed** | FAIL | suite **29 passed** | mode by DB name | `gym_test_wp02e_convert` |
| 4 | `WP-02E › baseline conversion consumes stale lead details after a committed qualification edit` | (same suite) | FAIL | (same suite) | same | same |
| 5 | `WP-02E › baseline PATCH can manufacture converted status and subsequently demote a real conversion` | (same suite) | FAIL | (same suite) | same | same |
| 6 | `WP-02E › distinct leads, cold counter: both first inserts wait and one gets the counter index error` | (same suite) | FAIL — `Expected length: 1` | (same suite) | same | same |
| 7 | `WP-04B › reproduces F-11 against the accepted baseline and preserves final settlement` | suite **30 passed** | FAIL | suite **30 passed** | mode by DB name; the F-11 repro is stale by design (the deliberate `continuedPartial` allowance) | `gym_test_wp04b_manual` |
| 8 | `WP-04D › cold manual allocations arbitrate the absent counter` | suite **36 passed** | FAIL — `Expected length: 1` | suite **36 passed** | mode by DB name | `gym_test_wp04d_counter` |
| 9 | `WP-04D › keeps a linked manual invoice compatible with renewal holding the membership` | (same suite) | FAIL | (same suite) | same | same |

**No correction to application source, tests, migrations or configuration is required.**
The correction is operational — which database name the runner uses — and it has been
executed here. Nothing was weakened, disabled or reclassified: all four suites now run
their full acceptance corpora (44 / 29 / 30 / 36).

### D.3 Two further P5b harness mistakes, also resolved

| Observation | Cause | Now |
| --- | --- | --- |
| `outbox-lease` 4 failed | `OUTBOX_TEST_DATABASE` not supplied for that stage | **4 passed** (stage 13 supplies it) |
| `loyalty` reported 37 not 42 | only `loyalty-accrual` selected; the accepted stage also covers `loyalty-adjust` (5) | **42 passed** (stage 12) |

---



## E. Stage 3 — complete test-identity reconciliation

### E.1 The instrument

Owned, isolated, sequential — the accepted P4 §T structure re-derived and re-executed
rather than trusted: PostgreSQL `wp04c2p5v1-pg` (`postgres:16-alpine`, `127.0.0.1:55440`,
separate from `gym-postgres`, `wp04c2p4-pg` and the host cluster) and Redis
`wp04c2p5v1-redis` (`127.0.0.1:56390`, index 6). One 64-migration template
(`p5v1_template`, `typeorm_migrations = 64`, last two = the two P5b migrations) was
migrated once from zero and cloned per stage. Runner `/tmp/p5v1/run-stages.sh`; ledger
`raw/stage-ledger.txt`; 22 per-stage logs `raw/<stage>.log.txt` (the `.txt` suffix is
required: `.gitignore:18` ignores `*.log`, so a plainly named log would not be retained). One
`npx jest --runInBand --testPathPattern …` per stage, no two stages sharing a live
database.

### E.2 Stage ledger — accepted counts reproduced, then extended

| # | Stage | Database | Accepted P4 | **V1 measured** | EXIT |
| --- | --- | --- | --- | --- | --- |
| 1 | provider-currency | `gym_test_p4_provider` | 10 | **10** | 0 |
| 2 | monetary-precision | `gym_test_p1_precision` | 9 | **9** | 0 |
| 3 | invoice-numbering | `gym_test_wp04d_counter` | 36 | **36** | 0 |
| 4 | manual-settlement | `gym_test_wp04b_manual` | 30 | **30** | 0 |
| 5 | webhook-event-lease | `gym_test_p1_webhook` | 21 | **21** | 0 |
| 6 | discount-renewal + ambiguity | `gym_test_wp02d_slots` | 8 | **8** | 0 |
| 7 | memberships-active-slot | `gym_test_wp02d_slots` | 44 | **44** | 0 |
| 8 | memberships-lifecycle | `gym_test_wp02c_regress` | 37 | **37** | 0 |
| 9 | extend/transfer | `gym_test_wp02c_regress` | 7 | **7** | 0 |
| 10 | conversion-integrity | `gym_test_wp02e_convert` | 29 | **29** | 0 |
| 11 | transactional-publication | `gym_test_wp02b_atomic` | 36 | **36** | 0 |
| 12 | loyalty accrual + adjust | `gym_test_wp02a_loyalty` | 42 | **42** | 0 |
| 13 | outbox-lease | `gym_test_outbox_c2p1v2` | 4 | **4** | 0 |
| 14 | authz/ownership (3 suites) | `gym_test_authz_c2p1v2` | 42 | **42** | 0 |
| 15 | currency-representation | `gym_test_p2_currency` | 11 | **11** | 0 |
| 16 | tenancy/org/inventory (6 suites) | `gym_test_tenancy_c2p1v2` | 73 | **73** | 0 |
| 17 | diet (2 suites) | `gym_test_tenancy_c2p1v2` | 27 | **27** | 0 |
| 18 | def-15-cache-hang | `gym_test_authz_c2p1v2` | 9 | **9** | 0 |
| 19 | redis-throttler-storage | `gym_test_authz_c2p1v2` | 7 | **7** | 0 |
| 20 | currency-freeze (P3) | `gym_test_p3_currency` | 9 | **9** | 0 |
| | **accepted subtotal** | | **491** | **491** | |
| 21 | **ledger-reporting-currency (new)** | `gym_test_p5_reporting` | — | **14** | 0 |
| 22 | **currency-backstops (new)** | `gym_test_p5_backstops` | — | **20** | 0 |
| | **P5b addition** | | | **34** | |
| | **TOTAL** | | 491 | **525 passed / 0 failed / 0 skipped / 0 unexecuted** | 0 |

Every accepted stage reproduced its accepted count **exactly**; the only difference is
the +34 the two P5 specs add. 32 of 32 gated suites executed: five stages cover more than
one suite, and no suite appears in two stages.

### E.3 The apparent 91-test difference, accounted for

`491 − 400 = 91`; the 91 was created by the **P5b run**, not by the inventory.

| Step | Number | Evidence |
| --- | --- | --- |
| Accepted gated inventory | 491 | `wp04c2p4/raw/d-runner.txt`, 20 stages |
| P5 additions | +34 | two new specs (14 + 20) |
| **Gated inventory on this candidate** | **525** | the hermetic suite reports `525 skipped` — exactly this set |
| P5b "pass 1" (name-agnostic, shared database) | 213 passed / 77 failed / 235 skipped, 22 of 32 suites | `gated-inventory-pass1.log.txt:2223-2224` — parallel suites collided on one database |
| P5b "named" run — its cited artifact | **132** tests: 119 passed, **13** failed, 9 suites | `gated-inventory-named.log.txt` |
| P5b README's description of that run | "14 named suites, **187** passed, 9 failed" | `wp04c2p5b/README.md:647` — **unsupported by its own log** (no artifact shows 187 or 14 suites; the log shows 13 failures, not 9) |
| Therefore the claimed total | 213 + 187 = **400** | arithmetic on an unsupported number |
| Actually supported by the artifacts | 213 + 132 = **345** observed | the two logs above |
| **Unexecuted on top of that** | **125** | 525 − 400 |

Where the 125 went:

| Cause | Tests | Now |
| --- | --- | --- |
| 4 suites ran in baseline mode and `return`ed before their corpus (44→2, 29→4, 30→1, 36→2) | 130 never registered | **139 registered, all passing** |
| `loyalty-adjust` not selected (42 − 37) | 5 | **42 passing** |
| outbox stage missing `OUTBOX_TEST_DATABASE` | 4 (failed) | **4 passing** |

Corrected statement: **the accepted 491 reproduces exactly, the candidate adds 34, and
all 525 execute and pass.** The P5b figures `400 / 391 / 9 failed` are **withdrawn** as
unsupported by their own artifacts.

### E.4 No double counting

- The 1916 hermetic passes and the 525 gated passes are disjoint by construction: the
  hermetic run skips exactly those 525 — `Tests: 525 skipped, 1916 passed, 2441 total`;
  `Test Suites: 32 skipped, 153 passed, 153 of 185`.
- The 34 P3-V2 service-level cases (§F.7) are a temporary harness, inside neither
  inventory, and are counted in neither.
- The 147 HTTP gate checks (§G) are not tests inside either inventory.
- `it.each` expands at run time: the totals above are the runner's own reported totals,
  not static counts.

---

## F. Stage 4 — targeted acceptance reconciliation

Every row is either **EXECUTED THIS PASS** (with its artifact) or **CARRIED FORWARD**
from P5b because the `src` subtree is byte-identical (§C: `2c61b780…` at `0f20fd09` and at
HEAD, and the build fingerprint `sha256:74744d97…` / 419 files / revision `db62b3c19257`
reproduces exactly). Carried-forward items are labelled; none is presented as re-executed.

### F.1 The 15 approved scenarios, and the difference from the 14

The approved corpus is 12 reporting cases **plus** three R-04 numbering cases; "14" is the
reporting spec's test count. Exact mapping: `raw/acceptance-case-identities.txt`.

| Cases | Where executed | Result |
| --- | --- | --- |
| 1–12 (reporting) | `ledger-reporting-currency.integration.spec.ts`, 14 tests, stage 21 | **14 passed** — EXECUTED THIS PASS |
| 13 (R-04 direct overflow → 400, no writes) | `monetary-precision.integration.spec.ts:255` "P-09 (R-04)", inside the 9-case stage 2 | **9 passed** — EXECUTED THIS PASS |
| 14 (R-04 computed multi-line overflow → 400) | `invoices.service.spec.ts:338`, hermetic | CARRIED FORWARD (inside 1916) |
| 15 (tax-induced header overflow → 500 + rollback) | `invoices.service.spec.ts:373`, hermetic | CARRIED FORWARD (inside 1916) |

The 14 reporting tests cover all twelve reporting cases and add the directly necessary
extras (the exact P5 §C.2 fixture through view **and** controller, no fan-out through two
payments × two credit notes, branch/date filtering, status semantics, unknown-revenue
disclosure).

### F.2 Comparable before/after invoiced, paid and outstanding

Same rows, same database, 62 → 64 migrations
(`wp04c2p5b/raw/upgrade-62-to-64.log.txt`, CARRIED FORWARD — those migrations are
unchanged and were replayed from zero this pass):

| View | Before (62) | After (64) |
| --- | --- | --- |
| `V_FINANCE_MEMBER_OUTSTANDING` | `USD \| 180.00 \| 50.00 \| 130.00 \| 3` — one row, three currencies summed | `<NULL> 30.00/0.00/30.00/1` · `EUR 50.00/10.00/40.00/1` · `USD 100.00/40.00/60.00/1` |
| `V_FINANCE_REVENUE_BY_PERIOD` | `USD \| 50.00 \| 2` | `EUR 10.00/1` · `USD 40.00/1` |
| `V_FINANCE_OUTSTANDING_BY_STATUS` | no currency column | `<NULL> 1/30.00` · `EUR 1/40.00` · `USD 1/60.00` |

Stored data unchanged across the upgrade: 3 invoices, `sum(total_amount)=180.00`,
`sum(payments.amount)=50.00`, the historical `currency` still `NULL`.

### F.3 Unknown currency: excluded, never aggregated into a denomination

The scalar is `null` whenever the population is not exactly one known currency with no
unknown rows; the unknown row carries `is_unknown: true`, `currency: null`, its own
amount, and `unknown_currency_excluded: true` plus a note naming count and amount
(`wp04c2p5b/README.md` §B.4, §M). No case places an unknown amount inside a known
currency's total — enforced by stage 21 cases 3 and 4.

### F.4 Exact reporting contract changes

| Path | Change |
| --- | --- |
| `GET /v1/members/{id}/outstanding-balance` | `+ currency_totals[]`, `+ unknown_currency_excluded`, `+ unknown_currency_note`; scalars now nullable |
| `GET /v1/financial-reports/revenue-summary` | `+ currency_totals[]`, `+ unknown_currency_excluded`; `total_revenue` nullable, `+ total_revenue_currency` |
| `GET /v1/financial-reports/outstanding-by-status` | `buckets[]` dimensioned by currency, `+ unknown_currency_excluded`; `total_outstanding` nullable |

`buckets[].currency` (with `is_unknown`) is the admitted refinement: rows carry the
currency dimension (`CurrencyTotalBase`, `src/finance/services/ledger.service.ts:52-57`),
because a currency-free bucket would itself be a cross-currency denomination.

### F.5 Frontend consumers — measured absence, and the obligation it creates

`grep -rn 'outstanding-balance|revenue-summary|outstanding-by-status' apps/` → **0**
matches (re-measured this pass; `raw/acceptance-case-identities.txt`). No UI renders the
new fields, so "actual frontend rendering" **cannot be exercised** — a limitation, not a
pass. A future consumer must handle nullable scalars, the per-currency array and the
`is_unknown` row.

---


## G. Stage 5 — B1/B2/B3/B8, R-04, P3 cases, catalog and the static gates

### G.1 B1/B2 definitions and their *actual* validation status

Measured on a fresh 64-migration database (`raw/b1-b2-b3-b8-measured.txt`):

```
CHK_finance_invoices_currency_format       convalidated=false
  CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$') NOT VALID
CHK_tenancy_organizations_currency_format  convalidated=false
  CHECK (currency ~ '^[A-Z]{3}$') NOT VALID
```

`convalidated = false` on both: **no historical row was validated.** The constraints bind
new writes only — which is why legacy rows (including `NULL` currency) keep working. No
validation claim is made.

Triggers present — 8 non-internal, 7 created by P5b:

| Trigger | Table |
| --- | --- |
| `TRG_finance_invoices_currency_immutable` | `FINANCE_INVOICES` (B3) |
| `TRG_tenancy_organizations_currency_frozen` | `TENANCY_ORGANIZATIONS` (B8) |
| `TRG_finance_invoices_org_share`, `TRG_inventory_lots_org_share`, `TRG_inventory_purchase_orders_org_share`, `TRG_pt_packages_org_share` | the four `finance_organization_history_share_lock` writers |
| `TRG_inventory_transactions_org_share` | `INVENTORY_TRANSACTIONS` (own function) |
| `identity_auth_generation_on_update` | pre-existing, unrelated |

Functions: `finance_invoice_currency_immutable`, `tenancy_organization_currency_frozen`,
`finance_organization_history_share_lock`, `inventory_transaction_org_share_lock`.

Application validation — `@Matches(/^[A-Z]{3}$/)` on the organization create/update DTOs
and `@IsIn([…8 codes])` on `MembershipPlan.currency` — means the CHECKs cannot refuse an
already-accepted API flow. Legacy update compatibility holds because `NULL` passes B1 and
both CHECKs are `NOT VALID`.

B3/B8 behaviour — direct-SQL enforcement, lock ordering, first-writer concurrency — is
exercised by stage 22 (**20 passed**, EXECUTED THIS PASS): both race orderings, rollback
leaving no freeze, the counter lock, and no deadlock. The shared `FOR SHARE` organization
lock is each writer boundary's first statement, so it cannot invert against the P3
application lock order.

### G.2 No unsafe unfreeze or currency mutation, and no durable marker

B8 refuses any `TENANCY_ORGANIZATIONS.currency` change once applicable history exists — at
the database level, for direct SQL as well as the service path; B3 refuses any
`FINANCE_INVOICES.currency` change. Stage 22 asserts both, and that no escape exists: the
trigger is unconditional on history presence. The rationale for refusing a durable freeze
marker (a marker would force a `FOR SHARE → FOR NO KEY UPDATE` upgrade and risk deadlock)
stands unchanged (`wp04c2p5b/README.md` §E.4) and **no marker was added**.

### G.3 R-04 HTTP error classification and rollback

| Case | Identity | Class asserted |
| --- | --- | --- |
| direct overflow | `monetary-precision.integration.spec.ts:255` (P-09) | rejected, not persisted — EXECUTED |
| computed multi-line overflow | `invoices.service.spec.ts:338` | **400**, client-attributable, no writes |
| tax-induced header overflow | `invoices.service.spec.ts:373` | **500**, server integrity failure, complete rollback |

The class split is itself asserted (`money.spec.ts:125`). R-04 remains **OPEN** as a
defect record; its P5-D4 disposition is unchanged.

---


### G.4 The 34 required P3 service-level cases — re-executed

The archived harness (`wp04c2p3v2/raw/p3v2-acceptance.integration.spec.ts.txt`, sha256
`4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070` — identical to the
executed copy and to the P4-V1 recorded identity) was re-executed against this candidate on
an owned database cloned from the 64-migration template:

```
RUN_DB_INTEGRATION=1 DB_DATABASE=gym_test_p3v2_accept \
  npx jest --runInBand --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts
Tests:       34 passed, 34 total          EXIT=0
```

`raw/p3v2-acceptance-candidate.log.txt`. The file was then **deleted** and `git status
--porcelain -uall` confirmed 0 changes outside this evidence directory. It remains a
temporary harness, not permanent coverage, and sits inside neither inventory.

### G.5 Permission catalog — complete canonical assertions

Re-executed against a fresh 64-migration database with an independently asserted cluster
identity (`raw/permission-catalog-candidate.txt`, EXIT 0):

```
ledger_length 64 · catalog_migration_index 57 · required_keys 63 · approved_additions 20
catalog_rows 77 · active_catalog_rows 77 · roles 1 · grants 57
verdict: PASS for every assertion expressible against the final ledger
```

**NOT ESTABLISHED**, and not claimed: catalog diff, ledger-prefix equality and role/grant
equality against the P003B2-era `baseline.json`. That artifact exists nowhere in the
repository (`find docs/evidence -name baseline.json` → empty), and the checkpoint-pinned
verifier hard-asserts `baseline.ledger.length === 57` / `current.ledger.length === 58`;
running or editing it would weaken a gate.

### G.6 Static gates — all executed at this exact candidate identity

| Gate | Command | Result | Artifact |
| --- | --- | --- | --- |
| Root typecheck | `npm run typecheck` | **EXIT 0** | `raw/gate-typecheck.log.txt` |
| Root lint | `npx eslint . --ext .ts` | **EXIT 0** | `raw/gate-lint.log.txt` |
| Contracts build | `npm run build --workspace @gym-management/contracts` | **EXIT 0** | `raw/gate-contracts-build.log.txt` |
| Backend build | `npm run build` | **EXIT 0** — `sha256:74744d977cce…5ff94`, 419 source files, revision `db62b3c19257` | `raw/gate-backend-build.log.txt` |
| Fresh replay, 64 migrations | `typeorm migration:run` on an empty database | **64 executed, EXIT 0**, last two = the two P5b migrations | owned cluster, this pass |

The build fingerprint is identical to the P5b build — independent confirmation that the
source under test is the same source that produced the carried-forward evidence.

### G.7 Zero-value renewal

Retained under **WP-04E**, untouched and unstarted.

---


## H. Outstanding limitations — what this package does **not** establish

| # | Limitation | Consequence |
| --- | --- | --- |
| H.1 | Permission-catalog equality against the P003B2 `baseline.json` | artifact absent from the repository; the claim stays qualified, exactly as P4 carried it |
| H.2 | No frontend consumer of the three endpoints | rendering of the new contracts is unexercised; consumer obligations recorded in §F.5 |
| H.3 | The P3-V2 acceptance harness is temporary | the 34 P3 cases are not permanent regression coverage; P5's own 34 gated tests **are** permanent |
| H.4 | Hermetic 1916 passes and the 147-check HTTP gate | carried forward on an identical `src` subtree and an identical build fingerprint; **not** re-run in this pass |
| H.5 | Constraint validation | both CHECKs are `NOT VALID`; historical rows are **not** validated, and no plan to validate them is asserted here |
| H.6 | WP-04B F-11 | still PARTIAL, and its baseline-reproduction case is stale by design; untouched here |

---

## I. Commit and tree identities

| Point | Commit | Tree |
| --- | --- | --- |
| Accepted checkpoint | `b148e976cb9e95d01e11a951aabba8d91e8a2c3a` | `e276a54aa4e1258f6c2c2a4771b52b26b7ed714e` |
| P5b 1 — ratification + design | `8cc7d1f40babd3740d9040a9bfbcf118ecca0d6d` | `d9bb00404e5f363988f8c658716f2900e56aba3d` |
| P5b 2 — reporting implementation | `e13fd530572b9895b1c8f956fef617d3d248cfdd` | `b39b857b3c7642279047f54675eecbae1a256c92` |
| P5b 3 — database backstops | `0f20fd09d2ca59980bdff72990667c8b3e1749ae` | `c0d275e12d6db7b9e09e07e8eb3bfc315a8cae82` |
| P5b 4 — verification evidence | `0355cb748ef5223810a6adc992d90426c056a854` | `09d3c6756039f3eb25e2dd838daef57ba8246b79` |
| P5b 5 — preservation evidence | `fb241c14529294f057893160208f67fbee1d4cc7` | `51d9fc88ee4f75ca801e2b8ba5784766785c62a2` |
| **P5b 6 — final (V1 start)** | `db62b3c192579a5c453f812c349bfe79d606a2e6` | `fff16ccdca9ce48fe1c9300eb4384b447942bdb1` |
| **P5-V1 evidence** | recorded in `raw/commit-identities.txt` (a commit cannot contain its own OID) | — |

`src` subtree at every commit from `0f20fd09` onwards:
`2c61b780a2b8ab5be0e01db042af9c25c3d14190`.

---

## J. Remaining blockers and the smallest corrective authorisation

| # | Blocker | Smallest corrective authorisation |
| --- | --- | --- |
| J.1 | Permission-catalog baseline equality cannot be established | authorise locating or regenerating the P003B2 `baseline.json`, **or** accept the narrower canonical-assertion claim permanently — no code edit either way |
| J.2 | The three endpoints have no consumer; nullable scalars are a live contract hazard | authorise the consumer work when the UI is scheduled; until then the server-first rollout note (`wp04c2p5b/README.md` §C.1) stands |
| J.3 | `NOT VALID` CHECKs leave historical rows unvalidated | authorise a separate data-hygiene task if validation is ever required; **not** part of P5 |
| J.4 | Hermetic suite and HTTP gate not re-run in this pass | carried on an identical `src` subtree and build fingerprint; authorise a full re-run only if independent re-execution is required |
| J.5 | F-22 OPEN, F-11 PARTIAL, O-2/R-1 deployment-blocking, ML-08, WP-04E/F, WP-05 | unchanged standing findings, none affected by P5 |

---

## K. Recommendation

**Recommend bounded P5 closure.** On this evidence:

- preservation continuity is established **byte-identically** against the accepted recorder
  (`460725ca…`), not inferred from a re-implementation;
- the mandatory gated inventory executes **525 / 525 — 0 failed, 0 skipped, 0
  unexecuted**: the accepted 491 reproduced stage-by-stage, plus exactly the 34 new tests;
- the "nine failures" are explained to root cause and **withdrawn**; no assertion was
  weakened, no test disabled, no case reclassified as optional;
- the 34 required P3 service-level cases, both P5 acceptance suites, the R-04 members of
  the 15-case corpus, the canonical catalog assertions and all four static gates pass;
- two limitations remain (J.1, J.2) and are named rather than absorbed.

**WP-04 stays OPEN; pilot NO-GO; production NO-GO; O-2/R-1 deployment-blocking; gateway
expansion BLOCKED.** P1–P4 bounded closure is untouched. No push, merge, deployment,
production access or provider access occurred.

---

## L. Cleanup

Owned resources created and removed by this package: PostgreSQL `wp04c2p5v1-pg` and every
database it held (`p5v1_template`, the 12 `gym_test_*` stage databases,
`gym_test_p3v2_accept`, `gym_test_p5b_permcatalog`); Redis `wp04c2p5v1-redis`; the transient
`src/finance/services/p3v2-acceptance.integration.spec.ts`; `/tmp/p5v1` scratch. The
pre-existing `gym-postgres` and `gym-redis` containers were never restarted, and no
protected worktree was touched.

