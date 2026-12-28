# WP-02A bounded implementation verification

The following report records the first bounded checkpoint. The later consolidated authorization added verification and corrected first-account rule ordering. [Consolidated verification and latest checkpoint](CONSOLIDATED.md)

## A. Preflight and preservation

The accepted SEC-03A evidence checkpoint was `d11adbe1ddcab6fcbbde6354864b63bb5e0967d0`, tree `1cc77917713d94b29b6118c334e72494f5b3cb16`. The pending planning edits were inspected and committed separately at `d4d30ca7f0a12b955108abc032b2cee74aa85f2f`, tree `68a7eff5cabeaf57f6c912032b237d8e0cbc4a5c`. Implementation began on this clean checkpoint on `integration/continuation-20261201`. The five protected worktrees were hashed using the campaign preservation method, which covers tracked modifications and untracked file contents. [Identities and preservation](raw/checkpoint.txt)

Source verification used an immutable Git tree exported to a scratch workspace. Dependencies came from the existing lockfile using offline `npm ci --ignore-scripts`. The scratch install reused the existing local bcrypt binding with a recorded hash. No dependency files, authorization catalog source, roles, grants, user assignments or public contracts changed. Existing SEC-01/02 resolutions carry forward. SEC-03A closure carries forward. Its existing HTTP cases remained in the full gate as required.

## B. Findings and applied business decisions

F-04 allowed the live attendance consumer to commit duplicate awards and acknowledge rolled-back work. The old path keyed the historical ledger reference on the raw attendance ID without enforcing uniqueness or recording a terminal decision. It caught transaction failures and returned normally to the poller. The variants and PostgreSQL failures below demonstrate both defects.

F-05 allowed stale expiry debits and balance/remainder drift. Negative adjustments reduced the materialized balance without consuming the matching available credits. Expiry selected a remainder before locking and could subtract that stale value after concurrent consumption. The live paths are attendance awards, existing manual adjustments and expiry. [Original assessment and event inventory](README.md#c-event-and-mutation-inventory) · [Final LD decisions](owner-decisions.md#owner-execution-amendment-of-5-december-2026)

## C. Implementation and migration

- The loyalty consumer verifies the raw event, the current member's organization, exactly one granted decision, the event kind and the persisted occurrence instant. A checkout can have a terminal ignored outcome. One unambiguous active check-in rule can award. No rule or exhausted allowance is terminal. Ambiguous or invalid rules fail through the existing retry and dead-letter path.
- The activity primary key is organization and raw event ID in the dedicated AttendanceEventRecorded.v1 consumer table. A separate delivery table binds every accepted transport UUID to that activity within the organization, including republished aliases. Correlation is retained by the producer for tracing. The outgoing award includes the inbound envelope UUID as causation and keeps its existing payload and transaction correlation.
- A transaction claims the activity, binds the delivery, takes the account lock when required, then commits the receipt with the applicable ledger, counters and outgoing event. A DB conflict or thrown error aborts the unit. The existing outbox lease owner acknowledges only after the transaction returns.
- `1796428800001-AddLoyaltyIntegrity.ts` adds the two dedicated tables, scoped identity constraints, nullable signed `balance_delta`, account balance and credit remainder checks, unique expiry per source credit, and support for FIFO, known historical references and occurrence-day awards. It snapshots disposition metadata for recognizable historical outbox rows. The TypeORM migration is forward-only.
- The new signed field stays private in both serialized adjustments and reads. Absolute `points`, adjustment actor and reason, idempotency, lifetime-counter semantics and existing 200/403/404/409 behavior remain in effect. [Exact changed files](raw/source-files.txt)

## D. Durable processing and historical replay

Replay of a completed activity binds any newly accepted envelope before returning. A conflict on any prior envelope, including an alias, aborts before a second business effect. Another legitimate raw event may share a correlation. A reused transport UUID can represent independent deliveries in different tenants only when each matches its own authorized source.

A historical earn counts toward the UTC day of the granted source if its reference resolves uniquely to the same member and organization and its account reconciles. A previously processed or dead-lettered historical check-in with no provable award is held. Unknown, duplicate or inconsistent references require reconciliation. Existing award amounts, expiry instants, balances, ledger signs and outbox records are preserved. Pending events with no prior terminal decision use the applicable rule at processing time. Previously committed no-rule and cap outcomes remain stable as rules change.

The historical fixture upgraded from all 59 published migrations. It had a linked 17-point earn, an acknowledged check-in without an earn, a checkout and a prior dead-letter. The original earn was recognized and its republished delivery added only identity metadata. The two unknown check-ins were refused. The business-record digest stayed identical through migration and historical replays. [Upgrade trace and parity](raw/history.log)

## E. Balance and time semantics

Account acquisition validates organization/member ownership. Writers serialize on the account before taking credit row locks. An insert guarded by the unique org/member pair makes first creation safe even when simultaneous. Each credit mutation uses the current locked remainder. A divergence between the stored total and the sum of recorded remainders stops writes to the affected account for reconciliation.

Debit allocation walks eligible credits in ascending `created_at, id` order across both expiring and non-expiring credit. PostgreSQL supplies a single cutoff after the account lock. A credit remains eligible at equality and expires only when its timestamp is strictly earlier than the cutoff. Stored balance can include due credits still awaiting the sweep. Insufficient spendable credit is a 409 with no ledger, outbox or counter changes. Expiry writes exactly the re-read positive remainder once. New awards use the configured elapsed expiry interval, defaulting to 365 days. The daily cap counts awards per account and trigger using UTC half-open day intervals of persisted event occurrence. First successful processing consumes daily allowance without reordering prior awards.

## F. Real PostgreSQL concurrency

The suite runs the actual loyalty services, registration, receipt SQL and poller. Separate connections hold a first transaction before commit, read independently committed state and observe blocked SQL with `pg_blocking_pids`. It covers concurrent duplicated deliveries, first-account and cap contention, competing debits and both adjustment/expiry lock orderings. Both adjustment/expiry cases verify that the wait is on the account row. The microsecond-boundary fixtures fix only the clock value used by the decision SQL and use real database comparisons, credit locks, remainders and constraints. [Complete focused transcript](raw/loyalty-complete.log)

## G. Failure propagation and acknowledgement

PostgreSQL triggers independently reject receipt finalization, earn insertion and outgoing award insertion. The real poller records a failed attempt in each case. Independent reads show no new account, receipt, delivery binding, earn or outgoing event. Removing the fixture trigger and retrying commits one complete award. Ambiguous rules trigger the same failed-attempt path. The WP-01 lease suite independently verifies the attempt ceiling and fencing. A deliberately expired lease after a committed award cannot finalize that delivery. A new poller reclaims it and the durable binding preserves one award.

## H. Behavioral negative controls

The isolated source variants were typechecked before executing the selected real-PostgreSQL checks. Their intended failures cover bypassed durable deduplication, correlation-based identity, swallowed database errors, missing account locking, stale expiry snapshots, debits that skip credit allocation, missing tenant checks and historical replay. [Control results and exact mutations](raw/controls.jsonl) · [Fixture method](raw/wp02a-controls.py.txt)

## I. Migrations and regressions

All 59 published migration names and SHA-256 digests match the baseline. The candidate has 60. Fresh source, fresh compiled and historical upgrade paths end at identical normalized schema and migration-ledger hashes. Second applications find no pending migration. Injected invalid balance and malformed historical identity each leave the database at 59 with the same pre-attempt fixture state and without any new receipt, ledger column or constraint. Restoring the deliberately invalid scratch inputs permits clean application. The down path fails as designed and leaves all 60 recorded migrations intact. [Migration checks](raw/parity.txt) · [Published hashes](raw/migration-hashes.txt)

The scratch artifact was built using 412 fingerprinted source files. The only source-tree delta after the full HTTP build and run strengthens assertions in one excluded integration spec. The committed tree was independently tested, and its production build fingerprint matches the artifact exercised through HTTP. Root typecheck and lint, contracts and backend builds, full loyalty, outbox/inbox, relevant PostgreSQL tenancy and Redis regressions, the migration-loader fitness suite and migration-only permission catalog were verified. The catalog verifier used the previously accepted 57-migration snapshot with its expected candidate count changed from 58 to 60 in scratch only. The 63 required keys, 20 approved additions and 57 effective links reconciled, with zero new grants, users, assignments or organization memberships. [Exact commands and counts](raw/verification.md)

## J. HTTP separation and gate

The complete gate passed all **124 checks**, with **zero failures and zero skips**. The 121 existing check definitions were retained in their existing order. The additive checks are `loyalty-09` for a live granted check-in and real consumer acknowledgement, `loyalty-10` for original and republished delivery, and `loyalty-11` for a partial HTTP adjustment followed by exactly one expiry of the remainder. The one-shot worker code runs the actual Nest providers in a scratch process. No new endpoint or application test bypass was added. Dedicated PostgreSQL and Redis containers were bound to loopback. Redis 15 was reserved for the gate and 14 for regression. TCP listeners and the scratch PostgreSQL cluster identity were verified by the fixture guard. [Gate inventory](raw/gate-inventory.json) · [Gate transcript](raw/gate-verified.log)

## K. Adversarial review

- The activity/delivery order cannot cycle with balance writers. Each handler uses one activity, one delivery, then one account. Expiry and adjustment use one account followed by its current credit rows, and no balance writer acquires a receipt or delivery lock afterward.
- Terminal dedupe is independent of the outbox lease duration and retries. Unique scoped identity prevents alternate aliases from bypassing the receipt. Sharing correlation or knowing another tenant's IDs is insufficient. Contradictory or denied source decisions and invalid active rules throw.
- Mandatory constraints fail closed if historical data is incompatible. Reconciled history can continue. A member with unresolved historical balances or award sources requires a separately approved correction. Before deployment, measure queue and expiry backlogs and review the retention of pre-cutover attendance and outbox records. Previously removed events cannot be inferred from current storage.
- The bounded expiry scan can be delayed by a persistent backlog of held credits. Review hold counts, age and batch overlap before production readiness. Historical discrepancy resolution, production rule provisioning and shared event and worker changes remain separately gated.
- The first combined run exposed a one-shot verification worker that kept its Redis process handle after Nest shutdown. Gate cleanup now bounds and terminates only its child process. Early harness runs also exposed an outbox scratch-name guard, a Redis test-secret mismatch and timing contention when migrations and tests shared the machine. Final suites ran with correct fixture inputs and isolated scheduling. Test timeout and behavioral assertions were unchanged by the retry. Existing loyalty tests that modeled swallowed errors were replaced by tests requiring failure propagation through real PostgreSQL and the poller.

## L. Dispositions and release gates

| Item | Disposition |
|---|---|
| WP-02A, F-04 | Verified for the live attendance-to-loyalty consumer and bounded retry behavior. Broader consumer adoption stays open. |
| F-05, P2-08, D5 | Verified for live award, manual adjustment and expiry writers. Rewards redemption and production history reconciliation remain outside the verified scope. |
| D4, R23/R24, event reliability | Loyalty receipt and transactional effects verified. At-least-once delivery continues. Broader R23/R24 and event reliability remain PARTIAL. |
| F-17/F-21, R21/R22 | The supported attendance and outgoing loyalty contract paths were exercised. Shared schema and unrelated catalog and event drift remain open. |
| Migration and HTTP fitness | PASS for the verified local 60-migration, 124-check candidate. |
| F-32, F-38, F-46 and R35 | F-32/F-38/F-46 OPEN. R35 PARTIAL. Dependency-security release condition FAIL. |
| Deployment, recovery and release | Production compatibility and integrated readiness remain unverified. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. Pilot and production NO-GO. |

## M. Checkpoint and cleanup

The planning, source and evidence checkpoint identities are recorded in the campaign history. The verification archive records the expected source tree and the file-level difference from the HTTP-tested tree. Scratch cleanup removed only resources created for WP-02A. The campaign worktree was clean and all five protected worktrees were reverified. [Checkpoint](raw/checkpoint.txt)

## N. Cutover, forward correction and next authorization

For any later authorized production cutover, pause and drain old outbox and expiry workers plus API writers for loyalty adjustments. Fence every older instance capable of writing loyalty state or acknowledging attendance. Retain the attendance records and outbox history needed to classify historical results. Take an approved coordinated backup and inspect owner-approved history and duplicate-expiry constraints before running the single deployment-owned migration runner. Keep loyalty disabled if the migration or post-migration invariants fail. Resume through one verified application version and monitor held records, retry/dead-letter counts, award evidence and expiry delay.

Rollback must retain receipts, delivery identities, signed deltas, allocated credit remainders and expiry records. Keep older loyalty writers and attendance consumers fenced while preparing a corrective forward release. A backup restore must restore account, ledger, receipts, delivery associations, attendance and outbox at the same point. Reconcile already acknowledged or externally observed events at the restore boundary before replay. An older image or an uncoordinated database restore can reintroduce duplicate awards and stale expiry debits. No production operations were authorized or attempted.

OD-02, OD-03, 63 individual grant decisions and the original wording and approval provenance for OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 remain open. Recommend a separately authorized WP-02B slice for F-09 transactional publication in CRM create/update/activity/conversion and inventory item creation. Keep F-32 production rule provisioning, historical reconciliation, SEC-02B and other security work on their separate tracks. [Owner register](../p003b1-permission-provisioning-20261204/owner-decisions.md)
