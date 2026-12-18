# P3-11/P3-12 bounded commission arithmetic correction

**Disposition on 13 December 2026.** Local correction verified for commission accrual, payout aggregation and historical compatibility under PT-OD-01A. This evidence extends the R03 PostgreSQL coverage. Full P3-11/P3-12 and release closure remain open.

## Baseline and approved scope

The continuation ref resolved to `7a5bdb88e84be1446f71ff776881c56dd1481577`, tree `1e6ca6e6657b806689046b9217e112eab30ddfa4`. The isolated candidate worktree started clean. The [release plan R03](../../EXECUTION-PLAN.md#current-release-requirements) identifies the PT database coverage gap. [P3-11 and P3-12 in the backlog](../../task-backlog.md#p3-11-pt-enrollment-cancellation--commission-clawback) and [Q15–Q17](../../phase3-scoping-plan.md#d-commission-payout--clawback) govern the existing transition and event behavior. The delivered [WP-04C3 handoff](../wp04c3-20261213/README.md#next-local-engineering-task) and baseline execution state describe formal WP-05 assignment as unverified.

The owner authorized exact arithmetic and one two-decimal `ROUND_HALF_UP` operation for new accrual. PT-OD-01A limits it to INR, USD, EUR, GBP, CAD, AUD and AED. A package with any other currency yields a domain HTTP 400 before enrollment or financial writes, including a zero-percent commission. Historical package records, booked amounts and events retain their original values and remain eligible for existing payout and clawback behavior. The package write API retains its existing behavior.

## Implementation and persisted results

The root cause was binary floating-point multiplication and the following `Math.round(value * 100)` in the PT accrual helper. INR 0.35 × 90.00% and INR 0.36 × 87.50% have the same exact product of INR 0.315000. The baseline booked and paid INR 0.31 and INR 0.32, producing INR 0.63. [Prior PostgreSQL 16.15 receipt](raw/baseline-pg16-summary.json)

The enrollment path checks the package currency against a shared registry moved from the existing CUR-11 provider mapping. The provider export still references the same frozen seven-entry mapping. PT uses the existing Decimal parser and explicitly rounds once when rendering the booked amount. Payout creation and processing sum persisted decimal amounts with the same exact arithmetic and render at the database scale. Lifecycle updates and outbox writes keep their existing transaction boundaries. No dependency, schema, migration or public contract changes were needed.

| Evidence | Persisted result on PostgreSQL 16.15 |
| --- | --- |
| Original INR counterexample | Both new commissions booked INR 0.32. Both earned events, payout item snapshots, paid item amounts and paid events carried INR 0.32. Pending and processed run totals were INR 0.64 and matched their item sums. |
| Supported currency precision | The seven approved currencies each booked 0.01 from an exact 0.005 accrual. Focused unit tests also checked values immediately below and above the half-minor-unit boundary. |
| Unsupported currency rejection | KWD, JPY, CHF and invalid `1X?` each returned HTTP 400 at the domain boundary, including explicit zero percent. Independent before/after reads showed no enrollment, commission, payout or outbox changes. Each package row was unchanged. |
| Historical amounts | Three JPY commission amounts of 0.31, 99,999,999.99 and 0.02 stayed as booked through payout. Pending and processed totals both reconciled to JPY 100,000,000.32. CHF 7.45 was clawed back at its booked amount. Stored amounts, currency, original earned events and package rows were preserved. |
| Prior behavioral coverage | All ten prior cases passed, including both cancellation and processing orderings, duplicate cancellation, duplicate processing and creation, cancellation during snapshot, three post-write rollbacks with retry, and tenant, currency and period scoping. Six races used independent PostgreSQL transactions and observed lock waits. All 19 sampled Finance tables and views were unchanged. |

[Primary PostgreSQL summary](raw/pg16-summary.json) · [Persisted states and lock chains](raw/pg16-results.jsonl) · [Migration receipt](raw/pg16-migrations.json)

Backend verification included 225 tests across 15 focused suites, the contracts build, root typecheck and root lint. The guarded HTTP gate passed 11 seed checks and all three existing PT checks with synthetic PostgreSQL and Redis. A PT-only setup attempt lacked registration fixtures. Running the seed group alongside PT resolved that setup error. [Focused tests](raw/focused-jest.txt) · [Typecheck](raw/typecheck.txt) · [Lint](raw/lint.txt) · [HTTP gate](raw/pt-http-gate.txt)

## Independent review and preservation

The reviewer did not implement the candidate. The review independently replayed the 14 cases on its own PostgreSQL 16.15 database and checked persisted outcomes. The input hashes identify the reviewed source and fixture. [Independent disposition](independent-review.md) · [Independent replay](raw/independent-pg16-results.jsonl) · [Reviewed input hashes](raw/reviewed-inputs.sha256)

The 67 migration files, accepted contracts, dependency manifests, previous tracked evidence, original local PT evidence and five protected-worktree fingerprints matched their entry records. [Preservation](raw/preservation.txt) · [Disposable runtime cleanup](raw/cleanup.txt)

## Reproduction

Use the cached `postgres:16-alpine` image and an isolated checkout with the
delivered lockfile dependencies available. Run from the repository root.

```sh
mkdir -m 777 .verification-pg16
docker run --pull never --rm -d --name gym-pt-arithmetic-7a5bdb88 --network none \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=pt_verify \
  -e POSTGRES_DB=pt_migration_seed -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_INITDB_ARGS=--no-sync -v "$PWD/.verification-pg16:/pt-socket:Z" \
  postgres:16-alpine postgres -c listen_addresses= \
  -c unix_socket_directories=/var/run/postgresql,/pt-socket -c statement_timeout=20000
```

After initialization completes, apply migrations and clone the disposable test
database from the clean seed. The runner also accepts individual case names.

```sh
TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register docs/evidence/p3-11-p3-12-arithmetic-20261213/migrate.cjs
createdb -h "$PWD/.verification-pg16" -p 5432 -U pt_verify -T pt_migration_seed pt_commission_synthetic
TS_NODE_TRANSPILE_ONLY=1 timeout 100 node -r ts-node/register docs/evidence/p3-11-p3-12-arithmetic-20261213/verify.cjs
docker stop gym-pt-arithmetic-7a5bdb88
rmdir .verification-pg16
```

## Remaining release decisions

Package validation still permits currency codes that cannot accrue a new PT commission. This is a separate release-readiness gap for catalog and package compatibility. Owner decisions remain on the formal WP-05 mapping, cancellation after payout, payout-create request identity and empty-run replay, and the requirements for Finance refund-triggered clawback, ledger posting and confirmed disbursement. Any historical monetary reconciliation requires its own authorization.

WP-04 remains OPEN, F-11 remains PARTIAL and F-22 remains OPEN. O-2, IN-10 and operational ownership remain gated. Pilot and production remain **NO-GO**.
