# WP-04C2-P3-V2 — outstanding verification and final acceptance

Date 2026-12-08. Campaign worktree `/home/cyberbeast/Projects/gym-saas-campaign-20261201`,
branch `integration/continuation-20261201`. Candidate under test: the **unchanged**
WP-04C2-P3 implementation commit `8589e5bd` (tree `d57e27fe`). **No permanent
application source, test, migration, dependency, contract, permission or HTTP-gate
change was made.** Every result below is MEASURED in this session unless explicitly
labelled CARRY-FORWARD or UNVERIFIED.

## A. Executive disposition

The entire outstanding mandatory verification inventory from WP-04C2-P3-V1 is now
**executed and passing** against the unchanged candidate:

| Mandatory gate (P3-V1 §S) | P3-V1 status | P3-V2 measured result |
| --- | --- | --- |
| Full gated PostgreSQL integration inventory (~481 tests) | NOT RUN | **481 passed, 0 failed, 0 unexecuted** |
| Compiled 147-check HTTP gate | NOT RUN | **147 passed, 0 failed, 0 skipped (EXIT 0)** |
| Behavioural controls C3–C6 | NOT RUN | **4/4 detected, 4/4 restored, hashes match** |
| Migration-loader fitness | NOT RUN | **11 passed, EXIT 0** |
| Production permission catalog | NOT RUN | **PASS, EXIT 0** |
| Real-PG service-level plan/membership refusal + concurrency | NOT RUN | **34 passed, EXIT 0** |

Both owner observations are dispositioned (`G-1` approved as standing policy,
`C` accepted as a bounded governance exception for P3) and recorded in the decision
register **before** the remaining verification, per instruction.

No source defect and no unresolved business-policy issue was discovered. **No code
correction is required or recommended.** Two material *observations* are recorded
(§N, OBS-1 and OBS-2); neither is a defect. This package recommends **bounded closure
of WP-04C2-P3** within the evidence boundaries in §M/§N. Pilot and production remain
**NO-GO**.

## B. Exact checkpoint and preservation (MEASURED)

Full record: `raw/checkpoint.txt`. Recorder: `raw/preservation-method.py.txt` (the
established five-worktree committed recorder).

- Branch `integration/continuation-20261201`; campaign worktree **clean** at start.
- HEAD `75a92d6cdcc4cf7d37bebb675a946a24f82adb4f` = **expected checkpoint, exact**.
- HEAD tree `8f118929bb2861f5233a2f004603c9f105cc0c6c` = **expected tree, exact**.
- Implementation commit `8589e5bdd21fce0d2699128a0dac4b7be9d84e77`, tree
  `d57e27fed907dfacc217f3a4e1362428a451dfe3` = **expected, exact**.
- Ancestry (each `git merge-base --is-ancestor … HEAD` exited 0):
  `8589e5bd → b958e188 → 75a92d6c (= HEAD)`.
- Documentation-only difference since the implementation: `git diff 8589e5bd HEAD`
  touches only files under `docs/evidence/`; `git diff --stat 8589e5bd HEAD --
  src scripts packages apps` is empty.
- Migrations: **62 files, 62 hashes recorded** (`raw/migration-hashes-62.txt`), of
  which the **61 published** hashes verify `61 OK / 0 FAILED`; the single
  non-published file is the P2 additive migration
  `1797000000000-AddFinanceInvoiceCurrency.ts` sha256
  `d6f58380614d060d2cf2043901b4dda39a2729301c674b1446690351458401f5` — identical to
  the accepted P2 record. **All 62 accepted migration identities and hashes verified.**
- HTTP gate definitions: **147**, **147 unique identifiers**, **byte-for-byte
  identical and in order** to the recorded P3 snapshot
  (`raw/http-definitions-now.txt`, re-verified after the run in
  `raw/http-definitions-after.txt`).
- `decimal.js` exact production dependency **10.6.0** (manifest and lock).
- `src/finance/finance.constants.ts` sha256 `28a113f6…64572` — P1 arithmetic preserved.
- Manifests, lockfile, contracts, permissions, configuration: `git diff 8589e5bd HEAD`
  empty for `package.json package-lock.json packages/ .github/ src/permissions
  src/config src/shared src/migrations scripts`.
- Compiled build identity: `sha256:6ace79a601b4191ef686fc794598aac0ca273c7235152af8b7d4cb1049036bc9`
  (416 source files, revision `75a92d6cdcc4`) — **identical source fingerprint** to the
  P3-V1 verified backend build.
- **Protected-worktree before-state fingerprint** (`raw/preservation-before.json`)
  sha256 `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` —
  **matches the expected fingerprint byte-for-byte**. Five-worktree scope and recorder
  unchanged.

## C. G-1 and C dispositions (recorded before the remaining verification)

Recorded in `docs/evidence/p003b1-permission-provisioning-20261204/owner-decisions.md`
under *"WP-04C2-P3-V2 owner dispositions — 8 December 2026"*:

- **G-1 — RESOLVED.** The conservative policy that an existing plan's currency is
  immutable through ordinary update paths is **explicitly approved as the standing
  policy**. Compatible pricing updates, unrelated non-monetary edits and existing
  incompatible legacy plans (preserved without conversion/rewrite) are preserved.
  Correction of an unused incompatible plan may use existing supported
  replacement-plan workflows or a separately authorized mechanism; **no new

## D. Carried-forward evidence (inspected and re-confirmed applicable)

The candidate identity is unchanged (`8589e5bd` / tree `d57e27fe`), so the P3-V1
results remain applicable and were **not** re-run merely for being another session:

| Stage | Recorded result | Artefact |
| --- | --- | --- |
| Root typecheck | EXIT 0 | `wp04c2p3v1-20261208/` |
| Root lint | EXIT 0 | `wp04c2p3v1-20261208/raw/root-lint.txt` |
| Contracts build | EXIT 0 | `wp04c2p3v1-20261208/raw/contracts-build.txt` |
| Backend build | PASS, `dist/main.js` | `wp04c2p3v1-20261208/raw/backend-build.txt`; source fingerprint re-matched (`raw/e-build.txt`) |
| Full backend unit suite | **1797 passed, 0 failed, 481 skipped** | `wp04c2p3v1-20261208/raw/unit-suite.txt` |
| Skip inventory | **481 across 29 gated suites, 0 non-gated** | `wp04c2p3v1-20261208/raw/skip-matrix.json` |
| Fresh 62-migration replay | PASS | re-measured this session (`raw/template-migrate.txt`, 62/62) |
| P3 core PostgreSQL integration | 9/9 | re-measured this session (`raw/d-p3-freeze.txt`, 9/9) |
| Behavioural controls C1, C2 | detected + restored | `wp04c2p3-20261207/raw/control-c1-*`, `c2-*` |

The 9 P3 freeze tests were re-measured only because they are part of the 481-test
inventory; no other completed stage was re-executed. Root typecheck was re-measured
once (`raw/typecheck-acceptance.txt`, EXIT 0) because the temporary acceptance
harness had to be type-clean before use. Node v24.20.0 / npm 11.19.0 (`.nvmrc` = 24);
manifests and lockfile unchanged.

## E. Actual inventory / PT / membership / plan acceptance (MEASURED, owned PostgreSQL)

Harness: the **temporary** service-level acceptance spec
`src/finance/services/p3v2-acceptance.integration.spec.ts`, full source preserved at
`raw/p3v2-acceptance.integration.spec.ts.txt`. Created only for this session, gated on
its own owned database `gym_test_p3v2_accept`, and **deleted from the worktree before
the evidence commit**. It drives the real service entry points
(`InventoryService.createPurchaseOrder/receivePurchaseOrder/consumeStock`,
`PtPackagesService.create`, `MembershipsService.create/renew`,
`MembershipPlansService.create/update`, `OrganizationsService.update`,
`InvoicesService.create/createForMembershipSale`) on genuine transactions.

Result: **34 passed / 34 total, 0 failed, EXIT 0** (`raw/accept-b-final.txt`).
Two earlier iterations of this harness failed for **harness** reasons only (a
`null ?? default` fixture bug, a missing transaction for a pessimistic lock, and an
invalid `pg_locks` probe for row-level locks); they are retained as
`raw/accept-B-first-attempt-superseded.txt` and
`raw/accept-B-second-attempt-superseded.txt` for transparency. **No product defect
was involved.**

### E.1 Inventory writers (D-2) — which operations persist qualifying history

| Writer | Entry point | Qualifying rows written | Freezes currency |
| --- | --- | --- | --- |
| Purchase-order creation | `createPurchaseOrder` | `INVENTORY_PURCHASE_ORDERS` (+ lines) | **yes** (measured) |
| Purchase-order receipt | `receivePurchaseOrder` | `INVENTORY_LOTS` + `INVENTORY_TRANSACTIONS(unit_cost NOT NULL)` | **yes** (measured) |
| Stock consumption | `consumeStock` | `INVENTORY_TRANSACTIONS(unit_cost NOT NULL)` | **yes** (measured) |
| Catalog price edit | `updateItem` | none | **no** (measured: purely non-monetary; a later change still commits) |
| Zero-cost receipt | `receivePurchaseOrder(unit_cost = 0)` | `INVENTORY_LOTS.unit_cost = 0.00` (NOT NULL) | **yes** (zero value is still financially meaningful under D-2) |

Each of the three writers was shown to **wait on the organization row** while a
currency change was held open and to have written **nothing** while blocked
(`rowsWhileBlocked = 0`). A failed receipt (`NotFound`) rolled back completely and
created **no** freeze.

  correction workflow is introduced in P3-V2**.
- **C — ACCEPTED** as a **bounded, recorded exception for P3 only**: owner
  authorization preceded implementation (`8589e5bd`) but the formal decision-register
  checkpoint (`b958e188`) did not. Git history is not rewritten and no retrospective
  evidence was fabricated. **Standing rule going forward:** the approved
  policy/design checkpoint must be committed **before** permanent source
  implementation.

Runtime verification of the G-1 behaviours is in §F.

### E.2 PT packages (D-1)

- Creation participates, blocks on an open currency change, writes nothing while
  blocked, and **freezes** the currency after commit.
- The stored snapshot is resolved **under the lock**: after a committed currency
  change USD→EUR, `create()` (no explicit currency) stores **EUR**, never a stale
  pre-lock `USD` — settings-first ordering verified at service level.
- An explicitly supplied currency is uppercased and snapshotted verbatim.
- A rejected package (invalid `valid_to`) rolls back: no row, no freeze.
- A **zero-price** package is still applicable history and freezes (D-1 includes
  zero-value packages).

### E.3 Membership sale and renewal (D-3)

| Case | Result |
| --- | --- |
| Compatible sale (plan USD, org USD) | succeeds; exactly 1 membership, 1 invoice, 1 counter row |
| Known-incompatible sale (plan EUR, org USD, price > 0) | **refused at the service level** (`BadRequestException`); invoice / counter / membership / outbox / history counters **identical before and after** — no unintended writes |
| Legacy incompatible plan, non-monetary edit | permitted; `currency` preserved, never rewritten |
| Known-incompatible **renewal** (snapshot EUR, org USD) | **refused before** any invoice/counter write; no history created |
| Unknown (`NULL`) `currency_at_signup` | never invented and never blanket-refused by the currency rule — the **pre-existing** renewable-snapshot guard rejects the cycle first with *"Membership does not have a renewable price snapshot"* (behaviour unchanged by P3) |
| Compatible renewal | succeeds; exactly one new invoice and one new counter allocation; payment `pending` |

### E.4 Plan compatibility and the approved G-1 policy (runtime verification)

| Behaviour | Result |
| --- | --- |
| Compatible new plan creation | **allowed** |
| Incompatible new plan creation | **refused** (`BadRequestException`), no row created |
| Existing plan currency mutation | **refused** (`BadRequestException`); stored currency unchanged → **G-1 policy verified at runtime** |
| Same-currency plan submission | allowed (no-op) |
| Compatible pricing update (`price`) | allowed |
| Unrelated non-monetary edit on a legacy **incompatible** plan | allowed; currency preserved |

## F. Zero-value compatibility boundary (MEASURED)

The reported guard is `memberships.service.ts:767`:
`if (Number(plan.price) > 0) assertKnownCurrencyCompatible(plan.currency, orgCurrency);`

| Case | Persisted behaviour | D-3 / D-4 assessment |
| --- | --- | --- |
| Compatible **free** membership (plan 0.00, plan currency = org) | membership created; **no invoice, no counter row, no history**; a later currency change still commits | compliant — no financial activity |
| Known-**incompatible** free membership (plan 0.00 EUR, org USD) | membership **created** with `currency_at_signup = 'EUR'`; **no invoice**; no freeze | compliant with D-3: the sale creates **no financial activity**, and a membership row is an operational record, not a monetary one. The snapshot is preserved verbatim — nothing relabelled, nothing converted. **Recorded as OBS-1** |
| Zero-value invoice (`unit_price = 0`) | invoice row persisted with `total_amount = 0.00`; **is** applicable history (D-4); freezes the currency | compliant |
| Fully discounted membership sale (50.00 with a 50.00 fixed discount) | invoice row persisted with `total_amount = 0.00`; **is** applicable history; freezes | compliant with D-4 (any persisted invoice counts) |
| Subsequent **renewal of a free membership** | `BadRequestException` *"Membership does not have a renewable price snapshot"* — the pre-existing `price_at_signup > 0` guard rejects it **before** any currency decision | compliant: a zero-value membership is not renewable at all, so no financially-meaningful cycle can occur |

No incompatible *financial* context is silently waived: every zero-amount case that
produces a monetary row (invoice, lot, transaction) freezes the currency. The only
non-refused incompatible case produces **no monetary row at all**.


## G. Actual transaction concurrency and durability evidence (MEASURED)

### G.1 Lock topology through the real service transactions

- **Transaction-manager propagation.** The shared-lock helper is always invoked on the
  **caller's** `EntityManager`, so the `FOR SHARE` lives in the writer's own
  transaction and is released only at its commit/rollback. Verified behaviourally: a
  writer blocks at the start of its service call, and its monetary row appears only
  after the blocking change ends.
- **Order is outermost.** `stock consumption acquires the organization lock before any
  lot row lock` proves the organization row is taken **before** the FIFO lot row locks:
  while the writer waits on the organization row, a probe session can still acquire
  `FOR UPDATE NOWAIT` on the organization's `INVENTORY_LOTS` rows. A writer that locked
  lots first (the C4 mutant) makes that probe fail — the discriminator used in §H.
- **Actual blocker evidence.** With a currency change held open (`FOR UPDATE`), the
  writer session is observed in `pg_stat_activity` with `wait_event_type = 'Lock'`, and
  **`pg_blocking_pids()` names the settings-transaction backend pid** as its blocker.
  (Row-level `FOR SHARE`/`FOR UPDATE` waits are not reported as rows in `pg_locks`;
  `pg_blocking_pids()` is the correct instrument.)
- **Both orderings.** Financial-writer-first: the writer's `FOR SHARE` makes the change
  wait and then refuse (C1/C2 evidence plus this session's `raw/d-p3-freeze.txt`).
  Settings-first: a committed change is observed by the next writer, proven at service
  level by the PT snapshot resolving to the committed `EUR`.
- **First-writer rollback.** A rolled-back writer creates no freeze (helper level:
  `raw/d-p3-freeze.txt`; service level: a failed receipt leaves
  `purchase_orders/lots/transactions = 0` and the currency change still commits).
- **Two concurrent first writers** in one organization both commit with **distinct
  invoice numbers** and no deadlock.
- **Concurrent membership renewals** in one organization do not deadlock and take
  distinct, sequential invoice numbers — the WP-04D numbering invariant is preserved
  under the added organization lock (the counter is still acquired *after* the
  organization lock).
- **No lock upgrade.** No writer holds `FOR SHARE` on the organization row and then
  requests `FOR UPDATE` on the same row; the settings path touches only the
  organization row, so no cycle can form with the writers' slot/membership/counter
  locks.

### G.2 Durability qualification (schema-level, not "no delete calls found")

The absence of delete calls in selected modules was **not** accepted as proof. The
deletion action of every foreign key that could erase qualifying history was read from
`pg_constraint`:

| Child (qualifying) | Parent(s) | `confdeltype` |
| --- | --- | --- |
| `FINANCE_INVOICES` | `TENANCY_ORGANIZATIONS`, `TENANCY_BRANCHES`, `MEMBERS_MEMBERS`, `MEMBERSHIPS_MEMBERSHIPS` | `a` (NO ACTION) ×4 |
| `INVENTORY_PURCHASE_ORDERS` | `INVENTORY_SUPPLIERS`, `TENANCY_ORGANIZATIONS`, `TENANCY_BRANCHES` | `a` ×3 |
| `INVENTORY_LOTS` | `INVENTORY_ITEMS`, `TENANCY_ORGANIZATIONS` | `a` ×2 |
| `INVENTORY_TRANSACTIONS` | `INVENTORY_ITEMS`, `TENANCY_ORGANIZATIONS`, `TENANCY_BRANCHES` | `a` ×3 |
| `PT_PACKAGES` | `TENANCY_ORGANIZATIONS` | `a` |

**Every FK that could cascade-delete a qualifying history row is NO ACTION.** Deleting
an organization, branch, member, membership, item or supplier is *blocked* by the
database rather than cascading into monetary history (asserted as a test:
`all foreign keys that could erase qualifying history are NO ACTION`). The only
`ON DELETE CASCADE` edges run **parent → its own child detail**
(`FINANCE_INVOICE_ITEMS`, `FINANCE_INVOICE_DISCOUNTS`,
`INVENTORY_PURCHASE_ORDER_ITEMS`), i.e. they can only remove line detail of a row that
is itself already being deleted, and no supported lifecycle operation deletes a
qualifying parent.

Indirect lifecycle entry points were exercised rather than assumed:
`OrganizationsService.remove` performs **DEF-26 deactivation** (`is_active = false`),
the invoice row survives, and the organization still counts as having applicable
history. `MembershipPlan` soft-deletes via `deleted_at` (plans are not in the
predicate). No retention policy, deletion marker or new migration was introduced.
**DEF-26 dependencies are retained.**


## H. Behavioural controls C3–C6 and restoration (MEASURED, isolated source copy)

All mutants were applied to a **separate isolated source copy** at
`/tmp/wp04c2p3v2/iso`; the campaign source was **never** mutated (`git status`
showed no source change throughout). Commands: `raw/run-c.sh.txt`,
`raw/run-c2.sh.txt`. Ledgers: `raw/c-runner.txt`, `raw/c2-runner.txt`. Per-control
diffs, mutant/restored hashes and logs: `raw/c*-C{3,4,5,6}-*`.

| Control | Mutation | Mutant typecheck | Candidate | Mutant | Restored | Restoration hash |
| --- | --- | --- | --- | --- | --- | --- |
| **C3** remove PT writer coordination | `const lockedCurrency = null as string \| null;` in `PtPackagesService.create` | EXIT 0 | PASS | **FAIL (EXIT 1)** | PASS | `7774a232…` (matches pristine) |
| **C4** remove applicable inventory writer coordination | all three `lockOrganizationBillingCurrencyForWrite(manager, org)` calls replaced | EXIT 0 | PASS | **FAIL (EXIT 1)** | PASS | `b6897fab…` (matches pristine) |
| **C5** replace authoritative historical-currency resolution | `organizationHasApplicableFinancialHistory` forced to `return false` | EXIT 0 | PASS | **FAIL (EXIT 1)** | PASS | `b851a91a…` (matches pristine) |
| **C6** reintroduce stale currency lookup | pre-transaction `resolveOrganizationCurrency` read, `FOR SHARE` retained, `lockedCurrency` fallback dropped | EXIT 0 | PASS | **FAIL (EXIT 1)** | PASS | `7774a232…` (matches pristine) |

Every control satisfies all seven required properties: candidate assertion passes,
mutant typechecks, intended assertion fails, exact mutation and exit status retained,
candidate source restored, restoration hashes match, same assertion passes afterwards.

**Retention note (added by `wp04c2p4v1-20261208`, O-1).** The six pristine
snapshots archived by this package — `raw/{c-C3,c-C4,c-C5,c-C6,c2-C3,c2-C4}-pristine.ts` —
were **renamed to `…-pristine.ts.txt`** in a later documentation-only commit,
because their executable `.ts` extension made the complete root lint command
(`eslint . --ext .ts`) fail with six parse errors. The change is a rename only:
each file's **SHA-256 and Git blob id are unchanged** (so the restoration-hash
rows above, `7774a232…`, `b6897fab…`, `b851a91a…`, still resolve to the same
bytes), each rename is recorded by Git at 100 % similarity, nothing was deleted,
and no ESLint configuration, ignore rule or assertion was touched. The
old-path→new-path mapping with both hashes and blob ids is retained at
`docs/evidence/wp04c2p4v1-20261208/raw/path-mapping.txt`; the historical
`raw/*.txt` logs keep their original text and are not rewritten.

**Control-design finding (material, recorded rather than worked around).** The first
C3/C4 attempt used the assertion *"the writer blocks on an open currency change"* and
**both the C3 and C4 mutants passed it** (`raw/c-runner.txt`, `raw/c-C3-2-mutant.txt`,
`raw/c-C4-2-mutant.txt`). This is not a product defect: each qualifying table carries a
foreign key to `TENANCY_ORGANIZATIONS`, so the `INSERT` itself takes a row-level
`KEY SHARE` lock on the organization row, which already serialises against the
`FOR UPDATE` currency change. **Blocking is supplied by the schema; the explicit
coordination is load-bearing for currency freshness and lock ordering, not for
blocking.** C3 was therefore re-run against the freshness detector and C4 against the
lock-ordering detector, both of which discriminate correctly. Recorded as **OBS-2**.

## I. Complete mandatory integration inventory and skip reconciliation (MEASURED)

Owned scratch PostgreSQL `wp04c2p3v2-pg` (`127.0.0.1:55432`, system identifier
`7716649703502999586`, **separate** from `gym-postgres:5433` and system pg `5432`);
owned Redis `wp04c2p3v2-redis` (`127.0.0.1:56379`). One 62-migration template database
was migrated once (`raw/template-migrate.txt`) and **cloned per stage**.

Runner: `raw/run-d.sh.txt`; ledger `raw/d-runner.txt`; union table
`raw/d-inventory-summary.txt`.

| # | Stage | Database | Suites covered | Passed | EXIT |
| --- | --- | --- | --- | --- | --- |
| 1 | precision (P1 monetary) | `gym_test_p1_precision` | monetary-precision | 9 | 0 |
| 2 | numbering (WP-04D) | `gym_test_wp04d_counter` | invoice-numbering | 36 | 0 |
| 3 | manual (WP-04B settlement + replay) | `gym_test_wp04b_manual` | manual-settlement | 30 | 0 |
| 4 | webhook | `gym_test_p1_webhook` | webhook-event-lease | 21 | 0 |
| 5 | renewal | `gym_test_wp02d_slots` | memberships-discount-renewal, membership-discount-ambiguity | 8 | 0 |
| 6 | active-slot (WP-02D) | `gym_test_wp02d_slots` | memberships-active-slot | 44 | 0 |
| 7 | lifecycle (WP-02C) | `gym_test_wp02c_regress` | memberships-lifecycle | 37 | 0 |
| 8 | extend/transfer | `gym_test_wp02c_regress` | memberships-extend-transfer | 7 | 0 |
| 9 | crm (WP-02E conversion) | `gym_test_wp02e_convert` | conversion-integrity | 29 | 0 |
| 10 | transactional (WP-02B) | `gym_test_wp02b_atomic` | transactional-publication | 36 | 0 |
| 11 | loyalty (WP-02A), gated only | `gym_test_wp02a_loyalty` | loyalty-accrual, loyalty-adjust | 42 | 0 |
| 12 | outbox / inbox | `gym_test_outbox_c2p1v2` | outbox-lease | 4 | 0 |
| 13 | authz / ownership | `gym_test_authz_c2p1v2` | permissions.guard, identity-authorization, member-resource-ownership | 42 | 0 |
| 14 | p2-currency | `gym_test_p2_currency` | currency-representation | 11 | 0 |
| 15 | tenancy / org / inventory | `gym_test_tenancy_c2p1v2` | inventory-tenancy, branches.service, branch-settings.service, members.service, measurement-logs, mfa-enable-reauth | 73 | 0 |
| 16 | diet-meal-templates + diet-tab | `gym_test_tenancy_c2p1v2` | diet-meal-templates, diet-tab | 27 | 0 |
| 17 | def-15-cache-hang | `gym_test_authz_c2p1v2` | def-15-cache-hang | 9 | 0 |
| 18 | redis-throttler-storage | `gym_test_authz_c2p1v2` | redis-throttler-storage | 7 | 0 |
| 19 | p3-freeze | `gym_test_p3_currency` | currency-freeze | 9 | 0 |
| | | | **TOTAL** | **481** | **0** |

**481 passed, 0 failed, 0 skipped, 0 unexecuted** — the total is computed from the
per-stage `Tests:` lines by `awk` and equals the recorded gated inventory exactly.


### I.1 Skip reconciliation (481 = 472 outstanding + 9 P3)

`wp04c2p3v1-20261208/raw/skip-matrix.json` records **481** skipped tests across the
**29** gated suites: 472 historical + 9 `currency-freeze.integration.spec.ts`. All 29
suites are covered by the 19 stages above (several stages bundle multiple suites), and
the per-suite counts in that matrix sum to the same **481**. Therefore the **472
previously unexecuted gated tests are now executed and passing**, and **no gated test
remains unexecuted**.

### I.2 Reconciliation against the broader historical 608-test P2 campaign

`wp04c2p2-20261207/raw/pg-summary.txt` reports **608** tests. That figure is **not**
the same inventory as the 481:

- the gated integration tests in that campaign total **481** — the identical identity
  verified here;
- the remaining **127** are **hermetic** specs that P2 ran in the same mixed
  invocations: `session-security.spec.ts`, `tenant-context.service.spec.ts`,
  `outbox.service.spec.ts`, `outbox.poller.spec.ts`, `inbox.service.spec.ts`,
  `membership-expiry.worker.spec.ts`, and the non-gated loyalty unit specs. Those are
  already part of the **1797-passing full backend unit suite** and are therefore **not
  re-counted** here (the "do not double-count overlapping executions" rule).

Two further identity reconciliations:

- **C-15 worker cases.** P1/P2 evidence cites `src/memberships/c2p1v2-c15-worker.spec.ts`
  (2 tests). That file is a **temporary, never-committed** verification spec: it does
  not exist at `8589e5bd` (`git cat-file -e` fails) and only its raw output survives in
  `docs/evidence/wp04c2p1v2-20261207/raw/`. The C-15 worker requirement is satisfied
  against the accepted candidate by the **committed, DB-gated**
  `memberships-discount-renewal.integration.spec.ts`, which drives
  `renewDueMemberships` (the real worker entry point) on real PostgreSQL, plus the
  hermetic `membership-expiry.worker.spec.ts` inside the unit suite.
- **`members.service.integration.spec.ts`** appears in both P2's `crm` and `tenancy`
  invocations. It is counted **once** here (stage 15).

Two harness-configuration deviations were found and corrected (not product defects):

- the outbox suite requires `OUTBOX_TEST_DATABASE`; the first attempt
  (`raw/d-outbox.txt`) failed its own guard 4/4, the corrected run
  (`raw/d-outbox2.txt`) passed 4/4;
- `src/loyalty` as a path also picks up hermetic unit specs; the first attempt
  (`raw/d-loyalty.txt`) passed 90, of which **42** are gated, so the gated-only rerun
  (`raw/d-loyalty-gated.txt`) passed 42 was used for the union inventory.

## J. Migration-loader fitness and permission catalog (MEASURED)

**Migration-loader fitness** — `raw/e-migration-loader.txt`:

```
env VERIFY_COMPILED_MIGRATIONS=1 npx jest --runInBand \
  --transformIgnorePatterns=/node_modules/ --transformIgnorePatterns=/dist/ \
  --runTestsByPath src/migrations/__specs__/migration-loader.contract.spec.ts
→ 11 passed, 11 total, EXIT 0
```

Includes *"loads the same published migration identities from a production build"*
against the freshly built `dist`, and 5 negative controls (wrong filename/class/identity,
new collision, removal or misordering of the historical repair, callable exports, and a
changed or missing published migration). Build identity:
`sha256:6ace79a6…` (416 source files, revision `75a92d6cdcc4`), `dist/main.js` produced,
`npm run build` EXIT 0 (`raw/e-build.txt`).

**Production permission catalog** — `raw/e-permission-catalog.txt`:

The committed `scripts/verify-production-permission-catalog.cjs` is **checkpoint-pinned**
to the P0-03B2 ledger state (`assert.equal(current.ledger.length, 58)`), which cannot
hold on the 62-migration candidate. Its catalog assertions were therefore executed by a
read-only scratch harness (`raw/catalog-check.cjs.txt`, opened
`REPEATABLE READ READ ONLY`) against a freshly migrated database `p003b2_p3v2_catalog`:

```json
{ "inventoryKeys": 63, "approvedAdditions": 20, "persistedPermissions": 77,
  "activePermissions": 77, "distinctCatalogKeys": 77, "rolePermissionGrants": 57,
  "migrationLedger": 62, "lastMigration": "AddFinanceInvoiceCurrency1797000000000",
  "result": "PASS" }
```

`EXIT 0`. Asserted: all 63 inventory keys present and active, no duplicate catalogue
definition (name or `resource:action`), all 20 approved additions present with exactly
their authorized definition and **no grant**, and the 62-migration ledger intact. All
**62 accepted migrations remain unchanged** (`raw/migration-hashes-62.txt`, re-verified
after the run). The 62/62 fresh replay was carried forward *and* re-measured on the
owned template (`raw/template-migrate.txt`: *"0 migrations are already loaded … 62
migrations were found … 62 migrations are new"*, `typeorm_migrations` = 62).

## K. Measured compiled 147-check HTTP gate (MEASURED)

```
DEV_DB_PUBLISHED_PORT=55432 node scripts/api-gate.js \
  --env-path=/tmp/wp04c2p3v2/scratch.env --redis-db=15 --built --boot-timeout-ms=180000
```

Raw output: `raw/f-http-gate.txt`; exit status `raw/f-http-gate.exit` = **0**.

- Environment: owned scratch PostgreSQL `127.0.0.1:55432` and owned Redis
  `127.0.0.1:56379` db 15, via the supported `scripts/dev-db-env.sh` wrapper
  (the gate self-wraps the guard). Scratch database `gym_gate_465da583` created and
  dropped by the gate; the development database value was never opened.
- Compiled identity: `node dist/main.js` (`--built`), i.e. the freshly built
  `sha256:6ace79a6…` source fingerprint — **not** ts-node.
- Readiness: the gate booted the real entrypoint with `DB_MIGRATIONS_RUN=true` and
  reached readiness inside the boot deadline.
- Result:

```
TOTAL      pass 147  fail 0  skip 0
RESULT: PASS (0 failed)
```

**147 passed, zero failed, zero skipped** — the required measured result. All 147
definitions remained immutable throughout (§B). No live provider access was performed:
the gate injects synthetic `sk_test_gate_*` / `whsec_gate_*` values and
`NODE_ENV=test`.


## L. Final preservation and cleanup (MEASURED)

- **Owned resources removed** (only those created by this session):
  `wp04c2p3v2-pg` and `wp04c2p3v2-redis` containers removed; all 18 scratch databases
  dropped (`gym_test_*`, `p003b2_p3v2_catalog`); the gate's own `gym_gate_465da583` was
  dropped by the gate itself; `/tmp/wp04c2p3v2/iso`, gate app logs and gate storage
  directories removed. Verified: remaining `gym%`/`p003b2%` databases on the owned
  instance = **0**; ports `55432` / `56379` no longer listening.
- **Pre-existing services verified unchanged:** `gym-postgres` (`:5433`) and
  `gym-redis` (`:6379`) are still running with the **same** `StartedAt`
  (`2026-12-07T08:18:41Z` / `08:18:39Z`) — never started, stopped, migrated or mutated
  by this session. System PostgreSQL on `127.0.0.1:5432` untouched. No other container
  was created, modified or removed.
- **Protected-worktree fingerprints** (five worktrees, same committed recorder):

| Point | sha256 | Matches expected `460725ca…` |
| --- | --- | --- |
| before-state (`raw/preservation-before.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **YES (exact)** |
| after-cleanup (`raw/preservation-after-cleanup.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **YES (byte-identical to before)** |
| post-final-commit (`raw/preservation-post-commit.json`) | recorded in the follow-up preservation commit | see §M |

- **No push, no merge, no deployment** was performed. Local documentation-only commits
  only.

## M. Full evidence commit and tree identities

This package adds **documentation only** — the owner-dispositions section in the
decision register plus `docs/evidence/wp04c2p3v2-20261208/**`. The application code
tree is **still** `d57e27fed907dfacc217f3a4e1362428a451dfe3` from `8589e5bd`.

- Pre-commit HEAD at the start of this session:
  `75a92d6cdcc4cf7d37bebb675a946a24f82adb4f`, tree
  `8f118929bb2861f5233a2f004603c9f105cc0c6c`.
- Evidence commit OID, resulting tree, and the post-commit worktree state are recorded
  verbatim in `raw/commit-identities.txt` and repeated in the follow-up preservation
  commit that adds `raw/preservation-post-commit.json` (a commit OID cannot contain
  itself).

## N. Remaining limitations and observations

**Material observations (not defects; no correction required or authorized):**

- **OBS-1 — a zero-value membership on a known-incompatible plan is created, not
  refused.** Because the guard is `price > 0`, a **free** membership whose plan currency
  conflicts with the billing currency is persisted with `currency_at_signup` taken from
  the plan and **no** invoice. This is compliant with D-3 (no financial activity is
  created and nothing is relabelled or converted) and D-4 is unaffected (no invoice).
  It is recorded because it is the one incompatible context the policy deliberately does
  not refuse. A stricter rule for non-financial records would be a **separate** decision;
  it is neither implemented nor required by D-3/D-4.
- **OBS-2 — the explicit organization coordination is not what provides blocking.**
  Each qualifying table has a foreign key to `TENANCY_ORGANIZATIONS`, so the `INSERT`
  takes a row-level `KEY SHARE` lock that already serialises against the `FOR UPDATE`
  currency change. The coordination's observable, load-bearing effects are **currency
  freshness** (resolve under the lock) and **lock ordering** (organization outermost,
  before slot/membership/counter/lot locks) — proven by the control-design finding in
  §H. No change recommended; the redundancy is defence in depth and the ordering
  property is what keeps the concurrency surface deadlock-free.


**Explicit limitations of this evidence boundary:**

- Verification is against an **application-layer** freeze. There is still **no database
  backstop** (constraint, trigger or privilege) preventing a direct `UPDATE` of
  `TENANCY_ORGANIZATIONS.currency` — that remains **CUR-07 / P5**.
- Historical reporting currency (`V_FINANCE_*`, `resolveOrgCurrency`) still labels with
  the **current** organization currency — **CUR-06 / P5**.
- `TENANCY_TENANT_SETTINGS.currency` (S2) and branch display currency remain mutable by
  design (D-5); no synchronisation was introduced.
- Provider currency remains a literal `'usd'` in the Stripe adapter — **P4**.
- Mixed-version safety, deployment safety and historical backfill are **not** claimed.
- The 147-check gate ran in `NODE_ENV=test` with synthetic provider credentials; **no
  live provider access** occurred.
- The behavioural controls use temporary mutants on an isolated copy; they prove the
  *tests* detect those mutations, not that no other defect exists elsewhere.
- Two harness deviations were corrected mid-session (outbox `OUTBOX_TEST_DATABASE`,
  loyalty path scope), disclosed in §I.2 with both attempts retained.

**Standing blockers carried forward unchanged:** F-22 OPEN; F-11 PARTIAL; ML-08
unresolved; WP-04C1A deferred; F-21d, F-32, F-38, F-46 OPEN; R-04 PARTIAL (P5); R-07
unresolved (WP-04F1); PT- and inventory-wide remediation deferred; provider conversion
pending P4; historical compatibility and database backstops pending P5; external
settlement reconciliation pending WP-04C3; **WP-04D historical chain of custody
UNVERIFIED**; gateway expansion BLOCKED; WP-04 overall OPEN.

## O. Explicit bounded P3 closure recommendation

**Recommendation: close WP-04C2-P3 as a bounded local closure**, within exactly the
evidence boundaries recorded here.

The full mandatory acceptance inventory is now satisfied against the unchanged
candidate: 481/481 gated integration tests, 147/147 compiled HTTP checks, 34/34
service-level acceptance and concurrency cases, 4/4 behavioural controls detected and
restored, 11/11 migration-loader fitness checks, permission catalog PASS, and all
preservation invariants intact (62/62 migrations, 147 HTTP definitions, `decimal.js`
10.6.0, P1 arithmetic hash, protected-worktree fingerprint `460725ca…` before and
after cleanup).

Closure here means **the P3 currency validation/enforcement implementation and its
approved policy (D-1…D-5 plus G-1) are verified and accepted at the application
layer.** It does **not** mean the monetary subsystem is complete: provider conversion
(P4), historical compatibility, reporting currency and database backstops (P5),
external settlement reconciliation (WP-04C3) and the open findings in §N remain.

**Pilot stays NO-GO. Production stays NO-GO.** WP-04 stays OPEN. No P4, P5, WP-04C3,
WP-04E, WP-04F1 or WP-05 work was started, and the original master roadmap is preserved.

## Standing dispositions (unchanged)

WP-04C2-P1 bounded closure; WP-04C2-P2 bounded closure; **WP-04C2-P3 recommended for
bounded closure by this package**; F-22 OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A
deferred; F-21d/F-32/F-38/F-46 OPEN; R-04 PARTIAL (P5); R-07 unresolved (WP-04F1);
PT/inventory-wide monetary remediation deferred; provider currency pending P4;
historical compatibility / reporting currency / DB backstops pending P5; external
settlement reconciliation pending WP-04C3; WP-04D historical chain of custody
UNVERIFIED; gateway expansion BLOCKED; **WP-04 OPEN**; **pilot NO-GO**;
**production NO-GO**.


## Durable verification ledger (P3 · P3-V1 · P3-V2)

| Acceptance requirement | Evidence identity | Candidate source | Measured result | Raw artefact | Remaining limitation |
| --- | --- | --- | --- | --- | --- |
| Checkpoint, ancestry, clean worktree | `raw/checkpoint.txt` | `75a92d6c` / tree `8f118929` | exact match | `checkpoint.txt` | — |
| Preservation (5 worktrees) | committed recorder | expected `460725ca…` | match (before + after-cleanup) | `preservation-before/after-cleanup.json` | post-commit in follow-up commit |
| Docs-only delta since implementation | `git diff 8589e5bd HEAD` | `d57e27fe` | code paths empty | `checkpoint.txt` | — |
| 62 migration identities + hashes | `raw/migration-hashes-62.txt` | 62 files | 62 hashes; 61 published OK / 0 FAILED | same | — |
| 147 HTTP definitions, byte-for-byte, unique | `raw/http-definitions-now/after.txt` | `scripts/api-gate.js` | identical; 147 unique | same | — |
| `decimal.js` 10.6.0 exact | `checkpoint.txt` | manifest + lock | 10.6.0 | `checkpoint.txt` | — |
| Manifests/contracts/permissions unchanged | `git diff` | — | empty | `checkpoint.txt` | — |
| Root typecheck | P3-V1 + this session | `8589e5bd` | EXIT 0 | `wp04c2p3v1/raw`, `raw/typecheck-acceptance.txt` | — |
| Root lint | P3-V1 | `8589e5bd` | EXIT 0 | `wp04c2p3v1/raw/root-lint.txt` | — |
| Contracts build | P3-V1 | `8589e5bd` | EXIT 0 | `wp04c2p3v1/raw/contracts-build.txt` | — |
| Backend build | this session | `75a92d6c` | EXIT 0; `dist/main.js`; `6ace79a6…` | `raw/e-build.txt` | — |
| Full backend unit suite | P3-V1 | `8589e5bd` | 1797 passed / 0 failed / 481 skipped | `wp04c2p3v1/raw/unit-suite.txt` | — |
| Gated integration inventory | this session | `8589e5bd` | **481 / 481 passed** | `raw/d-runner.txt`, `raw/d-*` | — |
| Skip reconciliation 481 = 472 + 9 | P3-V1 + this session | — | reconciled; 0 unexecuted | `raw/d-inventory-summary.txt` | — |
| Service-level acceptance + concurrency | this session | `8589e5bd` | **34 / 34 passed** | `raw/accept-b-final.txt` | temp harness (archived `.txt`) |
| Zero-value boundary (D-3/D-4) | this session | `8589e5bd` | 6 cases measured | `raw/accept-b-final.txt` | OBS-1 |
| G-1 policy at runtime | this session | `8589e5bd` | mutation refused; pricing allowed | `raw/accept-b-final.txt` | — |
| Lock topology / blocker / ordering | this session | `8589e5bd` | `pg_blocking_pids` evidence | `raw/accept-b-final.txt` | OBS-2 |
| Durability backstop | this session | schema | all qualifying FKs = NO ACTION | `raw/accept-b-final.txt` | no DB-level freeze (P5) |
| Control C1, C2 | P3 | coordination helper | detected + restored | `wp04c2p3/raw/control-c1/c2-*` | — |
| Control C3 | this session | isolated copy | detected (EXIT 1) + restored | `raw/c2-C3-*` | — |
| Control C4 | this session | isolated copy | detected (EXIT 1) + restored | `raw/c2-C4-*` | — |
| Control C5 | this session | isolated copy | detected (EXIT 1) + restored | `raw/c-C5-*` | — |
| Control C6 | this session | isolated copy | detected (EXIT 1) + restored | `raw/c-C6-*` | — |
| Migration-loader fitness | this session | migrations + `dist` | 11 / 11 passed | `raw/e-migration-loader.txt` | — |
| Fresh 62-migration replay | P3-V1 + this session | 62 files | 62 / 62 | `raw/template-migrate.txt` | — |
| Permission catalog | this session | migration seed | PASS (77/77, 57 grants, 62 ledger) | `raw/e-permission-catalog.txt` | committed verifier is checkpoint-pinned |
| Compiled 147-check HTTP gate | this session | `dist/main.js` | **147 passed / 0 failed / 0 skipped** | `raw/f-http-gate.txt` | test-mode, synthetic creds |
| Cleanup + pre-existing services | this session | — | owned removed; pre-existing unchanged | §L | — |

