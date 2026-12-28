# WP-05 / F-17–F-18 bounded outbox organization attribution and partial claim index local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 26 December 2026 the owner accepted the independent non-authoring reviewer PASS for candidate `f19b4669c4c11da9174c0ca026c1ac99fc002076`, bounded local synthetic scope only, including its non-blocking limitations, and authorized bounded local fast-forward integration and documentation-only closure.

## Owner acceptance, reviewer provenance and preserved rulings

**Accepted independent review verdicts (preserved):** identity, ancestry, cleanliness, six-path scope and seal **PASS**; compliance with the seven approved rulings **PASS**; authoritative organization attribution, envelope consistency, transactional integrity and legacy NULL behavior **PASS**; exact partial claim index, representative EXPLAIN and WP-01 lease preservation **PASS**; migration lifecycle, legacy preservation, mixed-writer compatibility and rollback limitations **PASS**; test adequacy, skipped-test disposition and mutation effectiveness **PASS**; preservation of 73 baseline/74 working migrations, 12 contracts, dependencies and nine protected worktrees **PASS**; deferred findings and operational release gates **PASS**. Overall bounded local acceptance **PASS**; no material findings.

**Reviewer provenance.** Reviewer session `924815f4-4b4f-48ef-a7c6-98504efd9017` was a fresh non-authoring read-only context. It reviewed the source and reconciled the sealed evidence, manifests and logs; it did **not** independently execute jest, typecheck, lint, migrations, PostgreSQL or the API gate, and it made no repository, evidence or database writes. Every verification result below is a reused sealed author-captured log carrying its own exit status, not an independently executed review test. No standalone reviewer-authored file record exists in the candidate worktree, sealed evidence directory or campaign repository. Accepted non-blocking limitations: the sealed README’s index validity row cites raw catalog dumps that show index definitions only while `indisvalid`/`indisready`/non-unique are asserted by the passing gated integration spec; no full backend hermetic suite was captured; and verification is local synthetic PostgreSQL 16/Redis 7 only with no performance claim.

**Seven approved owner rulings preserved:**

1. **Column names — retain.** Existing quoted camel-case columns stay; no renames, drops, views or dual-write. Deferred naming alignment remains OPEN/DEFERRED.
2. **Payload — retain `text`.** Keep serialized JSON text and existing `JSON.stringify`/`JSON.parse` flow; no `jsonb` conversion. Payload alignment remains OPEN/DEFERRED.
3. **Timestamps — retain `timestamp`.** Defer `timestamptz` conversion and preserve `claimNextBatch` lease arithmetic (`statement_timestamp()::timestamp`). Timestamp alignment remains OPEN/DEFERRED.
4. **Outbox `organization_id` — add nullable UUID.** No default, foreign key or backfill. Populate exclusively from the existing authorized `saveEventEnvelope` organization argument and verify equality with the serialized envelope identity; legacy/`saveEvent` rows remain NULL. Nullable `organization_id` is not a tenant authorization boundary.
5. **Inbox uniqueness — defer.** Retain existing `correlationId` unique constraint and `InboxService` keying; no inbox changes, consumer wiring or R24 closure. Inbox uniqueness/multi-consumer design remains OPEN/DEFERRED.
6. **Outbox claim index — add one validated partial btree index** on `("createdAt","id") WHERE "processed"=false AND "deadLettered"=false`, non-concurrent inside the F-39 migration transaction; no forced-index performance claims.
7. **Rollout/rollback — expand-only.** Migration first (nullable column + partial index), then application code; no backfill, rename or type conversion. Rollback drops only the new objects with data-loss warning, worker quiescence and owner approval. Mixed-writer NULL behavior, tenant attribution, DDL lock timing, production rollout and rollback/data-loss gates remain owner/operational obligations.

## Candidate identity and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Campaign pre-fast-forward HEAD | `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2` |
| Campaign pre-fast-forward tree | `102d6700ff66a1f4552202118ab556cd906da7c6` |
| Accepted candidate branch / worktree | `fix/wp05-f17-f18-outbox-81c79ffb` / `/home/cyberbeast/Projects/gym-saas-wp05-f17-f18-81c79ffb` |
| Accepted candidate / sole parent | `f19b4669c4c11da9174c0ca026c1ac99fc002076` / `81c79ffb39b3cf1e6a4f7d16b8b98ad17a3f81e2` |
| Accepted candidate tree / integrated tree | `035511c920e7f08837f3af9ef5a09f6d6732968e` |
| Evidence seal | 102 entries, SHA-256 `517b8159e93d57c16824baec0e080ba244e0f23b7313f50661a772916fabd045` |
| Candidate diff SHA-256 | commit-header `ba815c0ac08c96255d7f8ee945dd0951a5e6f4bb1be1c3a17c34e088e2fcf10e`; diff-only `7d06bbc111beebbe5bde0861bbc02435ae082bbdb16c0032b3d484aa13fd0072` |
| Migration | `src/migrations/1798000000011-AddOutboxOrganizationAndClaimIndex.ts`, SHA-256 `324e5377eafc8825683c6df650fb754a4facd8e9cc703f7f824921057e95bcca` |

Preflight measured campaign and candidate worktrees clean (`git status --porcelain=v1 -uall` zero lines), exact HEAD/tree/parent matches, candidate sole parent equal to campaign HEAD (`81c79ffb → f19b4669`, one commit, no merge), and exact six-path candidate scope: add migration, migration spec, outbox organization/claim-index integration spec; modify outbox entity, outbox service spec and outbox service. Both manifests verified with `sha256sum --strict --check` (`EXIT=0`, 102/102). No package manifest, lockfile, contract, web or source path outside those six changed.

## Reused sealed verification and limitations

Author-captured sealed verification (not re-executed during independent review or integration) reports: root typecheck and lint `EXIT=0`; fresh apply 74 with repeat `[]` and status `ready=true`, 74 applied, pending `[]`; exact 73→74 upgrade applied only `AddOutboxOrganizationAndClaimIndex1798000000011` (ledger 74), revert removed index/column (ledger 73), reapply (ledger 74) and repeat `[]`; three pre-column legacy rows (inner-payload, envelope, dead-letter) remained byte-identical across all phases with zero-byte row diffs and all `organization_id IS NULL`; catalog showed nullable `organization_id uuid` with no default/FK and the non-unique partial index predicate; synthetic 60,000-row EXPLAIN used `Index Scan using "IDX_shared_outbox_claim"` under default planner settings (local synthetic measurement only, no performance claim); affected hermetic 34 passed / 2 skipped suites (36 total), 204 passed / 9 skipped tests (213 total), 0 failed; affected gated 4/4 suites and 32/32 tests passed (WP-01 lease/concurrency 4, new organization/claim-index 5, outbox service 13, poller 10); API gate 151 pass / 0 fail / 0 skip across all groups including `auth-09`/`auth-10`; F-12b identity-email real-PG preservation 12/12; mutants M1/M2 typecheck `EXIT=0`, failed by assertion not timeout, restored to source hashes `2f5e6859a672f6f4c56ee442cc55284040b07e1747799291849b96f96bd78443` and `324e5377eafc8825683c6df650fb754a4facd8e9cc703f7f824921057e95bcca`; scratch databases, gate database/storage/log, Redis db15 (`0` before/after heavy runs) and process checks cleaned. Tests were not rerun and no migration, database operation or production access occurred during review or integration.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating 81c79ffb..f19b4669
Fast-forward
 ...000000011-AddOutboxOrganizationAndClaimIndex.ts |  44 ++++++
 ...0011-AddOutboxOrganizationAndClaimIndex.spec.ts |  57 ++++++++
 ...ox-organization-claim-index.integration.spec.ts | 150 +++++++++++++++++++++
 src/shared/outbox/outbox.entity.ts                 |   8 ++
 src/shared/outbox/outbox.service.spec.ts           |  46 ++++++-
 src/shared/outbox/outbox.service.ts                |   5 +-
 6 files changed, 305 insertions(+), 5 deletions(-)
```

After the fast-forward, campaign `HEAD` was `f19b4669c4c11da9174c0ca026c1ac99fc002076`, tree `035511c920e7f08837f3af9ef5a09f6d6732968e` (equal to accepted candidate tree), `git status --porcelain=v1 -uall` empty before this documentation commit. The candidate worktree remained clean and unchanged at the same commit/tree and its 102-entry seal remained 102/102 OK.

## Preservation, bounded dispositions and release restrictions

The local migration baseline after integration is **74** migration files: all 73 baseline hashes preserved 73/73 (manifest SHA-256 `7a1d9b6325c104b5ab999db67d6053372da26d4419e16f08a41623fb98d5567d`), plus additive migration SHA-256 `324e5377eafc8825683c6df650fb754a4facd8e9cc703f7f824921057e95bcca`; working 74 manifest verifies 74/74 (`3d27113f3f9cba7f384e6edfad34163e685f6679a676693a182cede30d3511f9`). The 12 contract digests verify 12/12 (manifest SHA-256 `f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`); `src/migrations/__specs__/published-migrations.sha256` is unchanged (61 entries, SHA-256 `304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`, 61/61 OK from its `src/migrations` base); dependency/contract/web diffs are zero and this closure commit is documentation only. Eight non-target protected worktrees retained identical pre/post fingerprints; the campaign worktree advanced only by the authorized fast-forward and this docs-only closure commit.

**Updated bounded finding dispositions:** **F-17 bounded outbox organization-attribution facet — CLOSED — BOUNDED LOCAL SCOPE** (nullable `organization_id`, authorized envelope identity only, legacy/`saveEvent` NULL, transactional rollback). **F-18 bounded partial claim-index facet — CLOSED — BOUNDED LOCAL SCOPE** (`IDX_shared_outbox_claim` definition, validity and representative claim-plan use; WP-01 lease semantics preserved). **Overall F-17/F-18 remain OPEN/PARTIAL**; column naming, payload `text`, `timestamp` and inbox uniqueness/multi-consumer facets remain OPEN/DEFERRED; **R24 and R39 remain unresolved**. Production DDL lock timing and index-build strategy, mixed-writer NULL behavior and legacy attribution limits, nullable `organization_id` not a tenant-authorization boundary, rollout/rollback/data-loss sequencing (down drops the new index/column), production migration execution/data remediation/deployment and production evidence remain owner/operational obligations. **R04, R09 and R35 remain PARTIAL; F-46 OPEN; dependency-security release FAIL; F-25 publication HOLD; recovery PENDING; database-integrity release BLOCKED; pilot and production NO-GO.** No remote push, main merge, deployment, production access, migration execution, database change or test rerun occurred.

## WP-05 reconciliation and next package

WP-05 bounded local integrations now include F-39 migration runner, F-12 member identifier, F-12 member profile, F-12 tenant settings, F-23/R32 branch-settings history integrity, F-19 branch-settings tenant FKs, F-12b identity-email uniqueness and these bounded F-17/F-18 outbox facets. The local migration baseline is 74 files and 12 contract digests are preserved.

The next smallest eligible software-development package in the current execution register is **WP-05 / F-17–F-18 remaining outbox/inbox physical-schema alignment** for `shared.outbox`/`shared.inbox` (legacy column naming, `text` payload representation and `timestamp` semantics), with the inbox uniqueness/multi-consumer model (R24) as a dependent follow-on. Dependencies: the integrated F-39 migration-runner guard, the 74-file migration baseline, existing outbox/inbox entities and services, WP-01 lease semantics, event envelopes and transactional outbox callers, and the bounded local attribution/claim-index facets closed here; shared inbox remains scaffolded/unwired (R24). Required owner decisions before implementation: column rename/replace versus compatibility views/dual-write; `text` versus `jsonb` payload representation and envelope compatibility; legacy `timestamp` to `timestamptz` conversion semantics; inbox uniqueness key and multi-consumer model/wiring; rollout/backfill/legacy-row preflight/data remediation; and DDL lock timing, index-build strategy and rollback/data-restoration sequencing. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately gated and not initiated.

**Authorization request:** authorize a bounded clean-worktree local implementation of that remaining WP-05 package from this campaign HEAD with owner rulings on those decisions; preserve the 74-file migration baseline (73 preserved prior files), 12 contract digests, F-39/F-12b/F-17/F-18 bounded behavior, dependencies, candidate seal and protected worktrees; scratch-only verification; no production access, data remediation, production migration execution, push, main merge, deployment or rollback execution.
