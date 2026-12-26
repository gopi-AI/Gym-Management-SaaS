# WP-05 / F-12b identity-email uniqueness local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 26 December 2026 the owner accepted the independent non-authoring reviewer PASS for the F-12b correction, bounded local synthetic scope only, including the documented rollback, migration concurrency, ICU compatibility and enumeration limitations, and authorized bounded local fast-forward integration and closure documentation.

## Owner acceptance, reviewer provenance and preserved findings

**Accepted independent review verdicts (preserved):** Candidate identity, ancestry, cleanliness and evidence seals **PASS**; resolution of original Unicode normalization findings **PASS**; database-authoritative normalization consistency across registration, lookup, writes and uniqueness **PASS**; global uniqueness including inactive accounts, duplicate conflict semantics and acknowledged enumeration risk **PASS**; migration compatibility, legacy-data rejection, rollback limitations and concurrency **PASS**; verification adequacy, mutation proofs and preservation **PASS**; overall bounded acceptance **PASS**. No blocking finding was identified.

**Reviewer provenance.** The candidate was authored in a separate session and could not act as its own independent reviewer. The acceptance review was performed by a fresh non-authoring reviewer context under strict read-only constraints. It read the implementation and reconciled the sealed evidence, manifests, logs and source; it did **not** independently execute jest, typecheck, lint, migrations, PostgreSQL or the API gate. Every verification result below is a reused sealed author-captured log carrying its own exit status, not an independently executed review test. No standalone reviewer-authored file record exists in the candidate worktree, sealed evidence directory or campaign repository; no reviewer-authored file is claimed or manufactured. The original candidate worktree `/home/cyberbeast/Projects/gym-saas-wp05-f12b-fc9fc182` and sealed package remain unchanged, as does the correction worktree `/home/cyberbeast/Projects/gym-saas-wp05-f12b-corr-3a8c77f1` and its sealed package.

**Reviewer findings preserved as accepted limitations:**

- **Rollback:** `down()` drops the trigger, trigger function, unique index and normalizer in dependency order. The sealed revert evidence preserves pre-existing legacy rows, but rows canonicalized by the trigger while the migration was active retain canonical values after rollback; original casing/whitespace is not restored.
- **Migration concurrency/deployment:** the validated unique expression index is built non-concurrently inside the migration transaction, and the legacy guard takes no table lock before trigger/index DDL; concurrent writers during migration execution could escape the guard snapshot. Post-migration uniqueness is index-enforced and the concurrent registration/update tests show one winner. Production writer coordination/quiescence, DDL lock timing, index-build strategy, staged validation, legacy-data inventory, ICU collation/version parity (`und-x-icu`, local `collversion 153.136`), deployment and rollback/data-restoration remain owner/operational gates.
- **Enumeration:** registration 201 versus generic 409 remains an acknowledged bounded account-existence signal. Throttling `register-ip` 10/hour, uniform active/inactive conflict handling without state disclosure, and uniform login 401 are preserved.

## Candidate identity and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Candidate branch | `fix/wp05-f12b-identity-email-corr-3a8c77f1` |
| Campaign baseline | `fc9fc1822d2fca2a2ca0d66c1e23680f7ff964e7` |
| Campaign baseline tree | `d7b5a02970a60cbf1722e79f9b1c44f4e39f4de5` |
| Accepted candidate / sole parent | `1b65abb7f45ee33968b063310ac4e7296f56b4df` / `3a8c77f1b46cea105aa721a4e022eab5b5cce6d7` |
| Integrated tree | `a0b463c5c8b806b371d5455c076faadcc7454e2b` |
| Original candidate | `3a8c77f1b46cea105aa721a4e022eab5b5cce6d7` / tree `39fbb1372a614f1c01bec9178595fce3446de6f1` |
| Correction evidence seal | 106 entries, SHA-256 `507ddee9184fb05a3befae06bb9024b26d92f261dbdf16d1865d4bb217ff1954` |
| Original candidate seal | 106 entries, SHA-256 `adcbe168937ff3288acba79dc478c13cb5afed3512536102cdd7b6dfd874cdb2` |
| Correction commit diff SHA-256 | `60d08bd728fe8ececdeb5d14a1f8ce5af937db04eb1b95c5308e53b4998890d4` |
| Cumulative candidate diff SHA-256 | `39edf432d956daf13c9c65079b8f86e2e424eb2191bd0d52eb0260b951b83945` |
| Migration | `1798000000010-AddIdentityEmailUniqueness.ts` |
| Migration source SHA-256 | `c3b4cfe7a8413c9b291b144c563c5fec11489f2c7fd94a9233acac0c688b11d9` |

Preflight measured campaign, candidate and original-candidate worktrees clean (`git status --porcelain=v1 -uall` zero lines), exact HEAD/tree matches, and the linear ancestry `fc9fc182 → 3a8c77f1 → 1b65abb7` (two commits, no merge). Both sealed manifests verified with `sha256sum --strict --check` (`EXIT=0`, 106/106 each). The 15-path cumulative candidate diff is the identity email implementation and its tests plus `scripts/api-gate.js`; no package manifest, lockfile, contract or web file changed.

## Independent technical acceptance and reused verification

The accepted design makes PostgreSQL the sole canonicalizer: `public.identity_email_normalize(value)` applies the exact 25 ECMAScript whitespace code points and ICU root lowercasing under deterministic `pg_catalog."und-x-icu"`. The unique expression index `UQ_identity_users_email_normalized`, the `BEFORE INSERT OR UPDATE OF email` trigger, and both sides of lookups call that function; DTOs only trim the same set before validation; writes reload the canonical row; global uniqueness includes inactive identities; and only this index's `23505` maps to the generic conflict messages.

Reused sealed verification records (author-captured, not re-executed by the reviewer) report: root typecheck and lint `EXIT=0`; affected hermetic 36 passed / 6 skipped suites (349 passed / 73 skipped / 0 failed tests, 422 total); affected gated 15 passed / 1 skipped suites (262 passed / 10 skipped / 0 failed tests, 272 total); real-PostgreSQL identity-email spec 12/12 (`NEW_SPEC_EXIT=0`); F-19 preservation 6/6 and F-25 refresh rotation 10/10; fresh replay 73 with repeat `[]`; upgrade 72→73, revert, reapply and repeat with legacy Unicode rows unchanged; duplicate and incompatible legacy fixtures rejected `EXIT=6` with 0-byte state diffs and no residual objects; API gate 151 pass / 0 fail / 0 skip (`API_GATE_EXIT=0`, including `auth-09` and `auth-10`); mutants M1/M2 typecheck `EXIT=0`, fail by assertions with no timeout, and restore to source hashes `4fce0d4a…` and `c3b4cfe7…`; scratch databases, containers, temp files and Redis db15 cleanup verified. The reviewer independently checked git identities, clean status, seal verification, migration/contract manifests and README links read-only.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating fc9fc182..1b65abb7
Fast-forward
 scripts/api-gate.js                                | 116 ++++
 src/identity/dto/identity-email.dto.spec.ts        |  64 ++
 src/identity/dto/login.dto.ts                      |   3 +
 src/identity/dto/register.dto.ts                   |   4 +
 src/identity/entities/identity-users.entity.ts     |  11 +
 src/identity/identity-email.spec.ts                | 103 +++
 src/identity/identity-email.ts                     | 120 ++++
 src/identity/services/auth.service.spec.ts         |  74 +++
 src/identity/services/auth.service.ts              |   6 +-
 .../identity-email-uniqueness.integration.spec.ts  | 706 +++++++++++++++++++++
 src/identity/services/identity.service.spec.ts     | 179 ++++++
 src/identity/services/identity.service.ts          |  36 +-
 .../1798000000010-AddIdentityEmailUniqueness.ts    | 139 ++++
 ...798000000010-AddIdentityEmailUniqueness.spec.ts |  93 +++
 src/scripts/bootstrap-dev.ts                       |   5 +-
 15 files changed, 1653 insertions(+), 6 deletions(-)
```

After the fast-forward, campaign `HEAD` was `1b65abb7f45ee33968b063310ac4e7296f56b4df`, tree `a0b463c5c8b806b371d5455c076faadcc7454e2b`, and `git status --porcelain=v1 -uall` was empty before this documentation commit. The candidate worktree remained clean and unchanged at the same commit and tree.

## Preservation, bounded closure and release restrictions

The local migration baseline after integration is **73** migration files: the 72 prior files verified 72/72 against the preserved baseline manifest (SHA-256 `f1da1e1501e001b012e5558924b4f92d539ac79059c1985e18abd665bb4b2444`), plus additive `AddIdentityEmailUniqueness1798000000010` (SHA-256 `c3b4cfe7a8413c9b291b144c563c5fec11489f2c7fd94a9233acac0c688b11d9`); the 73-file working manifest verifies 73/73 (SHA-256 `7a1d9b6325c104b5ab999db67d6053372da26d4419e16f08a41623fb98d5567d`). The 12 contract digests verify 12/12 (manifest SHA-256 `f6735da6f99e34fa9d1fc22c9677befb87b5d30f45678bd0c9e8ddcea46c9f0c`), and `published-migrations.sha256` is unchanged (61 entries, SHA-256 `304c82877391eacc1ad6a51d3a4e8b185f424c4b6085cf718e950b416bc31ee3`). No package, lockfile, contract or web change occurred; this closure commit is documentation only.

Protected non-target worktrees retained identical pre/post fingerprints: main checkout `ef54d800…` with pre-existing 49 untracked paths and status `9995650a…` / diff `f9b1fee3…`; `gym-saas-phase6` `3f626dca…`; `gym-saas-campaign-frontend-cache` `9420f23d…`; `gym-saas-campaign-p006-20261201` `456dac04…`; `gym-saas-def-26-implementation` `afc6bf7b…`; `gym-saas-def-26-organization-deactivation` `900cfacb…`; original candidate `3a8c77f1…`; correction candidate `1b65abb7…`. The campaign worktree advanced only by the authorized fast-forward and this docs-only closure commit.

This is a bounded F-12b closure for identity-email normalization and uniqueness only. Production writer coordination, DDL lock timing, legacy-data inventory, ICU parity, rollback/data-restoration and enumeration obligations remain in force. R04 and R09 remain **PARTIAL**; F-46 **OPEN**; R35 **PARTIAL**; F-25 publication **HOLD**; recovery **PENDING**; pilot and production **NO-GO**. No remote push, merge to main, deployment, production access, migration execution or database change occurred.

## WP-05 reconciliation and next package

WP-05 bounded local integrations now include F-39 migration runner, F-12 member identifier, F-12 member profile, F-12 tenant settings, F-23/R32 branch-settings history integrity, F-19 branch-settings tenant FKs and this F-12b identity-email package. The local migration baseline is 73 files and 12 contract digests are preserved.

The next eligible software-development package in the current execution register is **WP-05 / F-17 — outbox/inbox event schema, uniqueness and claim-index gaps**. Exact residual scope from the migration audit: `shared.outbox` and `shared.inbox` carry camel-case columns (`eventType`, `correlationId`, `createdAt`/`receivedAt`, `lockedAt`, `lockedBy`, `deadLettered`), `text` payloads and timestamps without time zone; inbox uniqueness is on `correlationId` alone; outbox has no `organization_id` column and only its primary-key index (the related F-18/R39 claim-index gap and broader F-17/F-21 contract/schema drift remain referenced). Dependencies: the integrated F-39 migration-runner guard, the 73-file migration baseline, existing outbox/inbox entities/services, outbox poller/worker lease semantics verified by WP-01, the event envelope contract and transactional outbox callers; the shared inbox remains unwired (R24). Required owner decisions before implementation: physical schema and column-naming strategy (replace/rename versus compatibility views/dual-write), payload representation (`text` versus `jsonb`) and envelope compatibility, legacy `timestamp` to `timestamptz` conversion semantics, whether and how to add/backfill `outbox.organization_id`, inbox uniqueness key and multi-consumer model, outbox claim-index shape/build mode/DDL lock timing, and rollout/rollback/writer-reader compatibility with legacy-row preflight and any data remediation. F-20 remains controlled by the exact legacy three-name exception; broader F-19 tenant-FK policy remains owner-gated; the read-only D8 / PROV-10 / PROV-11 deployment-ownership and legacy-runner inventory remains separately authorized and not initiated by this record.

**Authorization request:** authorize a bounded clean-worktree local implementation of WP-05 / F-17 from this campaign HEAD, with owner rulings on the schema, payload, timestamp, organization-id, inbox uniqueness, index-build and rollout decisions above; preserve the 73-file migration baseline (72 preserved prior files), 12 contract digests, F-39/F-12b behavior, dependencies and protected worktrees; scratch-only verification; no production access, data remediation, production migration execution, push, main merge, deployment or rollback execution.
