# WP-02A consolidated authorization verification

## Governing checkpoint and scope

The consolidated authorization supersedes the original execution prompt. It preserves all final LD-01 through LD-12 dispositions already recorded, including D4/D5 and the existing OD-05/OD-13 provenance. Its stated 59-migration and 121-check starting point is the historical pre-implementation checkpoint. The campaign had already committed the planning and candidate. Their ancestry, tree identities, migration inventories and protected-worktree hashes were reconciled before supplemental work. SEC-03A remained closed. [Decision record](owner-decisions.md#owner-execution-amendment-of-5-december-2026) · [Original checkpoint](raw/checkpoint.txt)

The additional work is limited to the live loyalty consumer's first-account processing order, focused real-PostgreSQL tests, and a missing-account refusal assertion within the approved `loyalty-09` gate check. The one existing WP-02A migration, lockfile, dependency manifests and authorization definitions remain byte-identical. Rewards redemption, workout activation, rule provisioning, historical balance repair, shared inbox redesign and WP-02B remain separately gated.

## Confirmed first-account rule ordering defect

The initially committed candidate resolved the rule when the account read found no row. A competing first delivery could then wait at account insertion while retaining the stale configuration. In the controlled schedule, the first transaction earns 20 points and pauses before commit. A second source blocks, and the rule changes to 30 while it waits. The still-vulnerable candidate awards 20 to the delayed delivery. The corrected candidate waits on the scoped member row, re-reads the account, resolves the current rule and awards 30. Existing accounts go directly through the account-row lock. Legitimate no-rule processing still avoids creating an account.

The lock order is activity receipt → delivery association → member row when the account is missing → account → affected credits if applicable. Adjustment and expiry start from the account row. The worker releases the entire transaction on a persistence or configuration error.

## Required supplemental evidence

- Real PostgreSQL verifies same-account cap reads under lock, concurrent duplicate sweeps, one expiry debit and outgoing event, full expiry rollback and retry, dead-letter handling of ambiguous rules, and complete award rollback on an injected PostgreSQL deadlock SQLSTATE. The injected SQLSTATE exercises retry handling. The test does not depend on timing an actual database deadlock.
- The upgraded 59-migration fixture includes two historical adjustments whose direction cannot be inferred from the ledger. The 60-migration upgrade preserves both as unsigned, retains their original fields and keeps the business-record digest identical. Invalid ledger balance and malformed disposition attempts each roll back. The existing forward-only protection rejects down migration.
- On the full HTTP gate, `loyalty-09` checks the existing 404 response on a new member before the first award. `loyalty-09` and `loyalty-10` invoke distinct operating-system child processes, each using the registered NestJS consumer and actual poller. This verifies replay after process turnover. The source comparison retained all 121 original check bodies and their order. `loyalty-11` retains the partial debit and expiry exercise.
- The supplemental controls independently catch logical-identity loss, missing delivery validation, forgotten aliases, receipt persistence outside the business transaction, pre-lock cap reads, wrong FIFO ordering, inclusive expiry and the earlier first-account rule race. Existing controls retain coverage of dedupe enforcement, correlation, swallowed errors, account locking, stale expiry, skipped allocation, tenant validation and legacy replay.

## Verification inheritance and release boundaries

The shared lease and inbox services, migration, auth and tenant code and production permission catalog are unchanged from the prior fully tested checkpoint. Their prior regression results and source/compiled schema parity carry forward. The full HTTP gate ran again because the live loyalty path changed. The first gate invocation was refused before database access because the disposable fixture selected the same default Redis index as the requested scratch workload. The fixture was corrected and the full gate passed.

F-04 duplicate-award and incorrect-acknowledgement facets pass in the live attendance consumer. F-05 expiry concurrency and adjustment-remainder facets pass in the live writers. The verified loyalty portions of F-17/F-21 preserve stable tenant and delivery identity and the existing event contracts. Broader F-17/F-21 and R23/R24 remain open or PARTIAL as previously recorded. F-32/F-38/F-46 remain OPEN. F-47 remediation carries forward. Production historical reconciliation, deployment and release acceptance remain separately gated.

The prior cutover and recovery plan applies. Fence old writers and consumers and drain in-flight work before the deployment-owned migration. Restore loyalty, attendance and delivery history to a common recovery point. If history cannot be reconciled, keep processing paused. A corrective forward release preserves the receipts, bindings, ledger allocation and outgoing-event history.

OD-02, OD-03, OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 remain unresolved with their prior dispositions, alongside all 63 role-grant decisions. Pilot and production remain **NO-GO**. WP-02B is the recommended separately authorized follow-up for the five identified F-09 CRM and inventory publication paths.

## Evidence indexes

The candidate passed 104 focused checks, including 37 WP-02A PostgreSQL cases and five existing adjustment integration cases. Direct constraint probes confirmed negative remainders and duplicate activity and delivery keys were rejected, then rolled back the scratch probes. A rule-history fixture verified that a committed 20-point award retained its original 365-day expiry after a rule change. First processing under the changed configuration earned 31 points with a seven-day expiry.

[HTTP inventory](consolidated/gate-inventory.json) · [Schema and ledger parity](consolidated/parity.txt) · [Integrity probes](consolidated/integrity-probes.txt) · [Focused totals](consolidated/focused-summary.txt) · [Verification commands](consolidated/verification.txt) · [Negative controls](consolidated/controls.jsonl) · [Local checkpoint](consolidated/checkpoint.txt)

All 16 behavior controls were detected. The campaign verified all five protected worktrees against their preflight hashes. The owned PostgreSQL and Redis containers, volumes, API storage and scratch export were removed. The pre-existing development services remained running. [Cleanup record](consolidated/cleanup.txt) · [Transcript archive checksum](consolidated/transcripts.sha256)
