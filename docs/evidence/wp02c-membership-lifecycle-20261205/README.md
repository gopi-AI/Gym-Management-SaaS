# WP-02C membership lifecycle concurrency

## Scope and baseline

The owner authorized bounded F-06 implementation after the ML-01 through ML-10 documentation checkpoint on 6 December 2026. Campaign branch `integration/continuation-20261201` began clean at `537a4fce8dfedb8079b9ee56017fc2976fd300cc`, tree `09ee384c065c6b4f44d4f5205383d4431c782b9c`. The accepted WP-02B source was an ancestor. Its 60 migrations, dependency resolutions, permission definitions and 129 previously verified HTTP checks carry forward. The established preservation snapshot covers every protected worktree's HEAD, tree, index, tracked modifications and untracked names, modes and content. [Owner decisions](../p003b1-permission-provisioning-20261204/owner-decisions.md#wp-02c-membership-lifecycle-owner-decisions-on-6-december-2026)

## Approved transition matrix

| Source | Approved destination and operation |
| --- | --- |
| Active | Paused via pause, frozen via freeze, cancelled via cancel, or expired via expiry |
| Paused | Active via resume, cancelled via cancel, or expired via expiry |
| Frozen | Active via unfreeze, cancelled via cancel, or expired via expiry |
| Cancelled | Terminal |
| Expired | Terminal |

The existing controller requires `membership:pause`, `membership:freeze`, `membership:resume`, `membership:unfreeze` and `membership:cancel` for their corresponding routes. ML-02 through ML-04 approve the two source restrictions and distinct permissions as new dispositions related to OD-04. The original OD-04 wording and approval provenance remain unresolved. Original state boundaries, effective-date rules and tenant ownership carry forward.

## Membership writer inventory

| Writer | Existing effect and concurrency boundary | WP-02C disposition |
| --- | --- | --- |
| Pause, resume, freeze, unfreeze, cancel | Organization-scoped membership status and lifecycle dates, actor-attributed history and existing v1 outbox event | Lock first, use current state and dates, enforce operation-specific source, condition the update and commit all effects together |
| Direct service expiry | Same lifecycle transaction, without a public route or scheduled date scan | Enforce the same authorized state graph and atomic effects |
| Scheduled expiry | The worker invokes the due scan after renewal. Each expiry already locks an organization/id row, rechecks nonterminal state and UTC cutoff, and honors the open-renewal-invoice hold | Verify competing writes against that lock and share one post-lock timestamp for history and the expiry payload |
| Administrative PATCH | Scoped replacement of explicitly supplied plan, branch or date fields. PostgreSQL obtains the row write lock for the update | Verify both PATCH/unfreeze orders. A later authorized PATCH can still replace the date it explicitly supplies while leaving the committed status and transition history intact |
| Extension | Locks an in-force membership, updates its date and commits replay-aware history and event | Verify both extension/expiry orders using the existing date and idempotency rules |
| Transfer | Locks the membership, verifies the destination branch and writes branch, history and event | Existing behavior and regression coverage retained |
| Discount creation | Locks membership before checking and saving the discount. Writes the discount record | Pricing and renewal contract regression scope |
| Creation | Inserts an initial active membership, history and event. Paid creation may also persist an invoice | F-07 concerns competing creates for a member, including when there is no membership row to lock |
| Renewal | Locks the membership to establish the cycle and create or recover financial records, releases it during payment, then locks it again before advancing dates and creating renewal history and event | After a successful payment, the second phase can write dates and an event when the cycle is unchanged after cancellation. Runtime behavior of an actual in-flight payment remains unverified here. Financial reconciliation is ML-08 follow-up |
| Billing workflows | Finance decouples payment and invoice writes from status transitions | Existing invoice/payment/retry regressions retained. No change to payment or refund policy |

## Implementation and lock order

Lifecycle entry points resolve tenant and actor before starting the database transaction. Within it the first participating lock is an organization/id `SELECT … FOR UPDATE` on the membership. It matches the existing lock used for extension, transfer and worker expiry. The service validates the returned current row, applies only the transition's fields, checks that the scoped update affects one row, and persists history and outbox through the same TypeORM manager. Validation failure or persistence failure produces no committed lifecycle effects. While holding the lock the service performs database work on the same connection.

The status predicate is a backstop. A predicate by itself cannot account for a same-status date edit or re-evaluate an operation that is still valid after the competing transition. Locking the current row before validation lets compatible transitions both commit in serialized order. The operation timestamp is taken after validation and reused for the existing status timestamps, history and lifecycle event date fields. Pause and resume preserve the existing cleanup rules, and unfreeze adds elapsed whole days to the locked row's end date when it is finite. Event type, version, organization and correlation conventions carry forward. Subsequent delivery remains at-least-once.

## Verification

All 37 lifecycle cases use real PostgreSQL. They cover every approved edge, both serial orderings of conflicting and compatible transitions, repeated operations, scheduled expiry and extension, both orders of PATCH and unfreeze, pause-field cleanup and whole-day freeze compensation, organization scoping, precise history and events, and rollback and subsequent retry. Separate connections observe actual lock blocking via `pg_blocking_pids` and independently inspect committed membership, history and outbox rows. Scratch-only PostgreSQL constraints fail the real update, history insert or outbox insert. A test hook also fails after a real envelope insertion and verifies that the outbox worker cannot claim the rolled-back event.

| Verification | Result |
| --- | --- |
| Root typecheck and lint, contracts build, compiled backend build | Passed |
| Membership, scheduled-worker behavior, invoices, payments and retry | 18 suites, 276 tests including the 37 PostgreSQL lifecycle cases |
| Relevant ownership, tenant and authentication regressions | 5 suites, 64 tests |
| Outbox and inbox regressions, including real PostgreSQL lease tests | 4 suites, 32 tests |
| WP-02A loyalty regressions | 9 suites, 90 tests |
| WP-02B real PostgreSQL transactional publication | 1 suite, 36 tests |
| Source and compiled migration loader fitness | 1 suite, 11 tests |
| Fresh production permission catalog verification before fixture bootstrap | Passed, with the prior authorization mappings and all 60 ledger entries accounted for |
| Compiled HTTP API gate | 133 passed, zero failures and zero skips |

The compiled gate preserved all 129 prior check bodies and their order. The four additions exercise pause/resume and freeze/unfreeze with matching history and envelopes, independent enforcement of both permissions, and denial of foreign and invalidated requests followed by terminal cancellation behavior. The dedicated integration run uses a `gym_test_wp02c_*` loopback scratch target. This evidence covers local verification. CI and deployment verification remain separate. [Commands, timing and counts](raw/verification.txt) · [HTTP results](raw/http-results.json) · [Network isolation](raw/isolation.txt)

## Adversarial review and operational limits

The service adds no lock order involving member, organization, invoice or payment rows. The ordinary transaction remains short with membership first and history/outbox writes afterward. Scope, lifecycle permissions, active-account checks and authentication generation continue through the existing authorization path. A rejected operation leaves independent observers with the prior state, and no transition side effect is published before commit. The update predicate and affected-row check reject inconsistent database outcomes before history or outbox work.

A mixed-version deployment can still accept a stale write through an older API replica. A future authorized rollout should coordinate API writers and worker instances, let in-flight operations complete or abort, and avoid restoring the original stale-validation writer as a rollback. Historical analysis should correlate membership history edges, state, actor and existing outbox records with reliable deployment records. Current status alone cannot reconstruct a lost transition. This package leaves historical reconciliation, any replay, production operation and recovery separately authorized.

F-07 creation concurrency, broader F-08 conversion, payment and renewal integrity, F-17/F-21 broader event work, F-32, F-38 and F-46 retain their separate dispositions. The original owner-record gaps and 63 role-grant decisions remain open. The existing administration PATCH contract can replace a date after a lifecycle event has been written. Such an event describes its committed transition. ML-08 still requires a separate decision on successful in-flight payment reconciliation after cancellation.

## Defect controls

The genuine baseline permitted a waiting pause after cancellation, accepted resume on a frozen membership, and calculated unfreeze using the unchanged end date while a PATCH committed a newer one. Real PostgreSQL blocking was observed before the leading transaction released its row. The candidate's selected checks detect the baseline failures and preserve the valid terminal-state rejection. Four independently typechecked controls remove the row lock, record the wrong previous state, use the ambient outbox repository, and omit tenant scope from the membership read. Each triggers its intended behavioral failure while a selected positive assertion passes. [Behavioral control commands and assertions](raw/behavioral-controls.txt)

The dedicated lifecycle suite is selected by its scratch database names. A general integration invocation with a different database skips these fixtures. This reserves the cross-tenant expiry scan and scratch-only failure constraints for the dedicated database. The dedicated acceptance command passed all 37 checks. This test selection change is the only difference between the compiled HTTP gate tree and the committed source tree.
