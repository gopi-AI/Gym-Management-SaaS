# WP-04D invoice numbering and lock compatibility

## Preflight and policies

Campaign branch `integration/continuation-20261201` began clean. Accepted WP-04B source `18b182674e0e7be3723d911eb7e818d5f7cedbe1` has tree `126dce9a03e6201c3705474c0840f905c223b5ac`. Evidence commit `f0533b660c63a457f475d5ed8959995e9784c537` has tree `989b29c1c79648696fd0ee870f21d069a74fce9d`. Its direct child `1828846bf5683cc7fc82ae21042dc858fcb4fcdf`, tree `cafc65842bfd44e6c5f2270cea6119af8a4e6092`, added 25 lines only to the owner-decision register. Source, API gate, manifests and migrations matched the WP-04B source. PI-01 through PI-16 carry forward as deferred WP-04C1A policy.

The WP-04D policy-only commit is `cb2d8f6dc088645cf26d0917d0fc40e89ac98aa5`, tree `ea20883037429ea17f053f9c0d13d5e0780940c4`. [IN-01 through IN-10](../p003b1-permission-provisioning-20261204/owner-decisions.md#wp-04d-invoice-numbering-owner-decisions-on-6-december-2026)

## Baseline measurements

The harness added only an integration spec to an archive of the actual WP-04B source. A separate connection held a table lock to make both manual writers reach counter insertion after reading the absent counter. When released, one committed `INV-000001` with counter 1, one line and one event. The other rolled back with PostgreSQL `23505` on `UQ_finance_invoice_number_counters_org`.

With an initialized counter, the manual operation acquired the number and waited at a harness barrier. Renewal acquired the membership and waited on the counter. When released, the manual operation attempted its linked invoice insert. `pg_stat_activity` and `pg_blocking_pids` showed both blocker directions. PostgreSQL returned `40P01`; one additional invoice committed for that execution and no renewal payment remained. Neither a harness timeout nor timing alone was used to identify the deadlock. [Baseline command and results](raw/baseline-attempt1.txt)

## Implementation boundaries

The allocator retains the existing locked read for initialized counters. When absent, it inserts on the caller's manager with `ON CONFLICT ("organization_id") DO NOTHING RETURNING id` against the existing scoped index. It re-reads the authoritative counter under the write lock. Only the transaction that inserted the counter checks for retained invoices in that organization. If present, it throws HTTP 409 and rolls back the provisional counter. A waiter that lost initialization skips that historical check because the winner can already have committed a legitimate first invoice. Unrelated persistence errors propagate. The companion `UQ_finance_invoices_org_number` remains the database backstop.

Three production callers share the allocator. Manual invoice creation owns the counter, invoice, lines, optional tax lines and invoice outbox record in one transaction. A paid membership sale also owns the membership, history and membership event in that transaction. Renewal preparation includes any applicable discount snapshot and pending payment. Only the renewal preparation membership lock changes to `FOR NO KEY UPDATE`, compatible with the linked invoice foreign-key check. This retains serialization against another renewal preparation and membership writers. Renewal finalization keeps its original lock. Provider execution remains outside the preparation transaction.

The candidate preserves organization numbering, first output `INV-000001`, minimum six digits, draft allocation, and void retention. There is no migration or dependency delta. [Source identity](raw/checkpoint.txt)

## Verification and review

All 36 dedicated PostgreSQL cases passed. Cold and initialized contention produced consecutive committed numbers. Manual invoicing, paid membership sales and independent renewals exercised the shared allocator. Both manual-linked-invoice and renewal lock orders completed. Same-cycle renewal contenders reused one invoice and one pending payment. Renewal preparation still blocked incompatible lifecycle writers and rechecked eligibility after terminal or non-active transitions. Expiry observed the existing open-renewal rule. Extension and administrative date edits preserved existing behavior in the exercised order. [PostgreSQL cases](raw/numbering-final.txt)

Independent committed-state reads verified scoped numbers, payments, membership/history, lines, tax, discounts and each invoice event. The held-transaction cases observed earlier committed state through a separate connection. Fault cases covered counter insertion and advancement, invoice headers and lines, tax and discount, outbox persistence, paid sale, renewal payment and deferred commit. A cold or initialized waiter obtained the correct number after rollback. Simulated response failure after commit retained the invoice and its number. No external provider was used for the exercises.

The accepted baseline failed the candidate assertions for both the counter race and the lock cycle. Three isolated, typechecked variants failed the intended assertion when the historical refusal was disabled, the counter escaped the invoice transaction, or the invoice event escaped it. Source hashes matched after variants were restored. [Control diffs and results](raw/controls-index.txt)

The compiled gate appended `fin-number-01` and `fin-number-02` to all 143 original definitions in order. Separate organizations started independently. A linked draft retained its number on void, and mismatched and foreign links returned 400 with unchanged invoice, counter and outbox state. The first execution preserved 143 passes but failed both added fixtures because their member setup lacked a branch. The corrected fixture creates the branch through the existing route. The first expanded PostgreSQL attempt also retained five failed lock captures caused by PostgreSQL's SQL-text truncation. The final matcher checks the visible SQL prefix and retains the timeout. No production implementation changed in either test correction. [HTTP test history](raw/gate-summary.txt) · [Final HTTP verification](raw/gate-final-summary.txt) · [Fixture and harness notes](raw/setup-notes.txt)

Review confirmed that counter conflict handling targets organization uniqueness, all production callers retain the same manager, and renewal finalization keeps its original lock. The historical refusal uses HTTP 409 with an organization-scoped message. Rollback and missing-counter checks covered draft and void history, post-commit response failure, and named invoice uniqueness for an initialized lagging counter. These tests establish compatibility for the exercised writer pairs. Production historical compatibility, wider financial lock ordering, gateway outcomes and invoice request replay remain unverified.

| Check | Result | Exit | Duration |
| --- | --- | --- | --- |
| [WP-04B genuine baseline](raw/baseline-attempt1.txt) | 2 passed, 2 total | 0 | 46 s |
| [WP-04D PostgreSQL](raw/numbering-final.txt) | 36 passed, 36 total | 0 | 36 s |
| [Finance including WP-04B manual settlement](raw/finance.txt) | 34 skipped, 290 passed, 324 total | 0 | 75 s |
| [Renewal and expiry](raw/renewal.txt) | 13 passed, 13 total | 0 | 24 s |
| [WP-02D sale and active slot](raw/wp02d.txt) | 44 passed, 44 total | 0 | 32 s |
| [WP-02C lifecycle](raw/wp02c.txt) | 37 passed, 37 total | 0 | 27 s |
| [WP-02E CRM and allocator](raw/wp02e.txt) | 60 passed, 60 total | 0 | 34 s |
| [WP-02B transactional publication](raw/wp02b.txt) | 36 passed, 36 total | 0 | 28 s |
| [WP-02A loyalty](raw/wp02a.txt) | 90 passed, 90 total | 0 | 72 s |
| [Authorization and ownership](raw/authorization.txt) | 64 passed, 64 total | 0 | 38 s |
| [Outbox and inbox](raw/outbox-inbox.txt) | 32 passed, 32 total | 0 | 20 s |
| [Source and compiled migration-loader fitness](raw/migration-loader.txt) | 11 passed, 11 total | 0 | 16 s |
| [Production permission catalog on fresh scratch schema](raw/permission-catalog.txt) | Passed | 0 | 0 s |
| [Root typecheck](raw/typecheck-final.txt) | Passed | 0 | 17 s |
| [Root lint](raw/lint-final.txt) | Passed | 0 | 13 s |
| [Contracts build](raw/contracts-build.txt) | Passed | 0 | 5 s |
| [Production backend build](raw/build.txt) | Passed | 0 | 15 s |
| [Fresh scratch migration replay](raw/migrations.txt) | Passed | 0 | 35 s |
| [Compiled HTTP API gate](raw/gate-final-output.txt) | 145 passed, 0 failed, 0 skipped | 0 | 83 s |

The complete Finance run skipped the gated WP-04D spec under its WP-04B database. The targeted WP-04D run used its own database and passed all 36 cases. The table lists separate runs without summing overlap. Protected worktree fingerprints matched. Follow-up verification on 7 December confirmed scratch container removal and unchanged pre-existing service identities after Docker auto-removal completed. [Preservation](raw/preservation-after.txt) · [Cleanup](raw/isolation-cleanup-confirmed.txt)

## Recovery and follow-up

Coordinate all three writers and drain in-flight operations before an eventual rollout. Mixed versions can reproduce the initialization error or manual-invoice/renewal lock cycle where older code still runs. The compatibility gate must inventory invoice/counter state before enabling writers. A missing counter with historical invoices is refused. Ahead-of-invoice counters intentionally remain ahead. Behind counters remain outside the new refusal and can still fail on an exact collision; an avoided collision does not certify historical correctness. The runtime guard does not repair missing, lagging or unexpectedly advanced counters.

Use a consistent restore point for counters, invoices, lines, tax and discount snapshots, associated memberships and payments, and outbox records. Preserve committed numbers after a lost response or restore. A source revert reintroduces both measured defects. Affected writers would need coordination or a compatible forward correction before operations resume. Historical inventory, repair and production operations require separate authority.

F-22 overall remains OPEN, F-11 remains PARTIAL, and ML-08 remains unresolved. F-21d, F-32, F-38 and F-46 remain OPEN. All pending OD provenance and grant dispositions carry forward. WP-04C1A remains deferred. The earlier loyalty timeout remains an integrated verification concern. The transactional and API gates remain PARTIAL at campaign scope, and database integrity and deployment readiness remain BLOCKED at release scope. Pilot and production remain **NO-GO**. Recommend separately authorized WP-04C2 currency and monetary precision assessment.
