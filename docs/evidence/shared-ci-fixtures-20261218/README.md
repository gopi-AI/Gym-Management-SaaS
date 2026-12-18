# Shared CI fixture remediation

18 December 2026. The accepted campaign checkpoint was `0829d613d885781010e6d9bd158dcd36b1c711ec` with tree `52238bb582432351fded6157cc6eb72528d639bf`. This candidate descends from independently reviewed `97066bdd6b313204c2cf90600416bde2370b74d8` with tree `b35d6c8f5a0bf9631455ada0b1f441f57f74c3c0`.

| Owner decision | Disposition |
| --- | --- |
| Dedicated PostgreSQL fixtures | Provision with all published migrations for loyalty accrual, CRM transactional publication and outbox lease. Preserve the shared database, the original tests and all 54 historical finance cases. |
| Membership discount renewal | Diagnose all three failures. Correct demonstrated test fixture defects. Application and financial-policy changes require separate authorization. |
| Verification and delivery | Account for every original shared result, seal fresh local evidence, obtain independent non-authoring acceptance, and permit a local fast-forward only after the mandatory gates pass. |
| Release and external actions | F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, pilot and production NO-GO. Remote push, main merge, branch protection changes, and deployment are outside scope. |

## Cause and correction

The predecessor reproduced the same 80 failures at the accepted base and its candidate. The shared database name tripped the existing loyalty and CRM guards, and the outbox suite lacked its dedicated database variable. CI now gives each of those suites a randomly suffixed, owned database on the loopback service, applies the full ledger, and checks the completed ledger both before and after Jest. The CRM fixture uses the previously accepted single-connection writer mode. The original guard names remain valid and the additional names must match the fixture-specific prefix and a 24-digit hexadecimal suffix. The outbox suite's existing guard applies to its assigned name through `OUTBOX_TEST_DATABASE`.

The three renewal cases supplied `succeeded` in a synthetic Stripe response without the account header, test-mode flag, amount, currency, captured total or payment metadata. `observedPaymentIntent` projects those observed facts and `checkSuccess` requires them to match the stored payment and request. The existing `completeSyntheticSuccess` helper now supplies the synthetic response fields using the request produced by the unchanged adapter. The same assertions still verify the settled discounted invoices, payment state, membership extension, discount snapshots and outbox event. The change lives in the test fixture and continues to use the local recording transport. [Renewal fixture](../../../src/memberships/services/memberships-discount-renewal.integration.spec.ts) · [Settlement comparison](../../../src/finance/settlement-evidence.ts)

## Skip reconciliation

The predecessor recorded 366 pending cases in 17 whole suites. Their existing conditions require the opt-ins below. The ordinary integration gate continues to discover those suites. This package provisions the three authorized dedicated fixtures and preserves the other opt-ins and their test identities.

| Suites | Cases | Existing opt-in |
| --- | ---: | --- |
| Provider dispatch | 33 | `wp04c1b_b1`; an additional defensive case requires `B1_DEFENSIVE_DATABASE` |
| Runtime settlement and settlement cutover | 51 | `wp04c3_runtime_*` and `WP04C3_CUTOVER=1`, respectively |
| Renewal cancellation, membership active slot and lifecycle | 99 | `gym_test_wp04e`, approved `gym_test_wp02d_*` and `gym_test_wp02c_*` names |
| Invoice numbering, credit note allocation and payment methods | 58 | Approved `gym_test_wp04d_*` names, `gym_test_wp04f1` and `gym_test_wp04f2` |
| CRM conversion integrity | 29 | Approved `gym_test_wp02e_*` names |
| Ledger reporting currency, currency backstops, currency representation, provider currency, monetary precision and currency freeze | 73 | Corresponding dedicated `gym_test_p*` name for each suite |
| Payment identity | 23 | `gym_test_c1a_identity` |
| Total | 366 | 17 suites |

## Local results

The regular shared step passed 186 cases across 18 suites. The three dedicated suites passed 77 cases. Across those steps all 629 predecessor case identities reconciled exactly, with 80 failures now passing, 183 existing passes preserved and 366 existing opt-in skips preserved. The shared command also passed on a second clean database using the workflow's default Jest worker mode with identical case statuses. [Verification summary](raw/verification-summary.json) · [Skip identities](raw/skip-identities.json) · [Default-worker run](raw/workflow-shared.log)

All 54 historical finance identities passed with natural child exit. The two databases seeded at migration 65 and applied the three migrations through 68. The three dedicated databases each applied all 68 migrations and were removed. The shared SQL dump and Redis index remained intact through the isolated runners. An injected child exit 23 made the dedicated launcher fail and release its database and scratch files. The compiled HTTP gate passed all 147 accepted identities in order, with zero failures and skips. All disposable services and application processes were cleaned up. [Local CI run](raw/local-ci.log) · [HTTP gate](raw/api-gate.log)

Clean install, root typecheck and lint, and contracts/backend builds passed. Fresh root and web production audits found zero issues. Published migrations, lockfiles, the five protected worktrees, the accepted predecessor checkout and prior evidence directories were preserved. The previous 84-entry historical seal, 76-entry SEC-04 seal and 275-entry SEC-08 seal were verified at their original Git pins. The earlier historical seal includes the previous workflow and runner, which this package amends. [Published migration checks](raw/migrations.log) · [Prior seals](raw/prior-seals.txt)

This evidence covers local PostgreSQL and Redis replay, the exact shared check selection, its default worker mode, and a compiled API gate. Hosted CI and PR checks, the 17 suites' separate opt-in runs, historical browser and fault-injection items, release platforms and artifacts, custody and restoration remain outside this evidence. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot and production NO-GO carry forward.
