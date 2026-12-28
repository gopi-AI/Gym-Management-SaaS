# WP-05 / F-12 tenant-settings integrity local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 24 December 2026 IST the owner accepted the independent Claude Code review PASS for the WP-05/F-12 tenant-settings integrity implementation and authorized the bounded local fast-forward of the exact candidate in “GYM MANAGEMENT SAAS - ACCEPT TENANT-SETTINGS PACKAGE AND CONTINUE DEVELOPMENT.”

## Identities and preflight

| Checkpoint | Verified identity |
| --- | --- |
| Campaign branch | `integration/continuation-20261201` |
| Candidate branch | `fix/wp05-f12-tenant-settings-b195b498` |
| Campaign baseline and sole candidate parent | `b195b498b46c405a860122b7410bb1a9ee58530d` |
| Campaign baseline tree | `164587ebc0e69e1d72c8ec2ae155824d5219a1a6` |
| Integrated implementation | `45bf2f535a0326dbc11313d727ac3e1584b23b9b` |
| Integrated tree before closure documentation | `e929b07b542079cb8d1a30ba6e13da2622bf1dea` |
| Candidate evidence seal | 39 files, SHA-256 `bc89f6a022bc75ba140fad6ea5510c23f6cafbb78eb5e5dcc1da8c02065a2e68` |
| Exact candidate diff SHA-256 | `b88dff29bdb7149ddd7fcaa6ce7bd79e8a4fc749a1e6cf5888a5b033765d603c` |
| Migration | `AddTenantSettingsOrganizationConstraints1798000000008` |
| Migration source SHA-256 | `b2ddb36006cfabc771d8deadcfed0b2b8b13c80a1ba6943d5e4fd966b903fb93` |

Preflight measured both worktrees clean with `git write-tree` equal to `HEAD^{tree}` (candidate `e929b07b…`; campaign `164587eb…`, zero porcelain lines). The candidate had exactly one parent, the authorized campaign baseline, and `git merge-base HEAD 45bf2f53…` returned `b195b498…`. The exact 10-file source diff (`git diff --name-status b195b498… 45bf2f53…`) was:

```text
M	scripts/api-gate.js
M	scripts/api-gate.spec.ts
A	src/migrations/1798000000008-AddTenantSettingsOrganizationConstraints.ts
A	src/migrations/__specs__/1798000000008-AddTenantSettingsOrganizationConstraints.spec.ts
A	src/tenancy/controllers/tenant-settings.controller.spec.ts
A	src/tenancy/entities/tenant-settings.entity.spec.ts
M	src/tenancy/entities/tenant-settings.entity.ts
A	src/tenancy/services/tenant-settings.integration.spec.ts
M	src/tenancy/services/tenant-settings.service.spec.ts
M	src/tenancy/services/tenant-settings.service.ts
```

`candidate.diff` in the sealed package is byte-identical to `git show --format=fuller --stat --patch HEAD` (SHA-256 `b88dff29…`). The sealed manifest checked 39/39 OK with `sha256sum --strict --check` (exit 0) and was left unmodified.

## Owner acceptance and independent review

The owner accepted the independent Claude Code review PASS for candidate `45bf2f535a0326dbc11313d727ac3e1584b23b9b` with evidence manifest SHA-256 `bc89f6a022bc75ba140fad6ea5510c23f6cafbb78eb5e5dcc1da8c02065a2e68`; the independent review found no blocking defect within the approved local scope. No reviewer-authored record is committed in the campaign repository or candidate worktree, and none was authored, replaced or altered by this integration pass. The accepted authoring evidence package remains preserved under the candidate worktree at `coverage/wp05-f12-tenant-settings` with its seal and stated limitations unchanged:

- The verification was local synthetic PostgreSQL 16 and Redis only; no production data changes, production migration execution, deployment, registry publication or provider contact occurred.
- The migration is validated and intentionally fails on pre-existing production duplicates or orphans. Production duplicate/orphan prevalence, data remediation, DDL lock timing, writer coordination, deployment sequencing and rollback remain separate owner/operational gates.
- Identity-email uniqueness, other F-12 catalog findings and broader tenant-FK policy are unchanged and not closed by this package.
- F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 publication HOLD, PR #65 restrictions, D8 / PROV-10 / PROV-11 obligations and recovery/custody requirements remain in force.

The accepted verification was reused and not repeated. The sealed records report: root typecheck and lint `EXIT=0`; affected-module hermetic suites `EXIT=0` with 32 suites passed and 3 gated suites skipped (219 passed, 19 skipped, 0 failed); real-PostgreSQL `tenant-settings.integration.spec.ts` 7/7 passed `EXIT=0`; fresh replay of 71 migrations, repeat no-op, status `ready=true` applied=71 pending=0; exact 70→71 upgrade, revert and reapply; duplicate and orphan migration rejection with rollback and unchanged seeded rows; expanded API gate 149/149 (`ten-15`, `ten-16` added to the 147 retained checks); API gate spec 15/15; 70 parent migration files preserved 70/70 (`baseline-70-migrations.sha256` SHA-256 `ab347a0f743f5c95d718404d6418120ff7b87cdcded5da26adb517bfc1bee5e1`; new migration SHA-256 `b2ddb360…`); 12 accepted contract digests 12/12 OK.

## Integration

The authorized local fast-forward was performed on the clean campaign worktree:

```text
Updating b195b498..45bf2f53
Fast-forward
 scripts/api-gate.js                                |  67 ++++++++
 scripts/api-gate.spec.ts                           |   2 +-
 ...008-AddTenantSettingsOrganizationConstraints.ts |  36 +++++
 ...ddTenantSettingsOrganizationConstraints.spec.ts |  57 +++++++
 .../controllers/tenant-settings.controller.spec.ts | 172 ++++++++++++++++++++
 .../entities/tenant-settings.entity.spec.ts        |  43 +++++
 src/tenancy/entities/tenant-settings.entity.ts     |   6 +
 .../services/tenant-settings.integration.spec.ts   | 174 +++++++++++++++++++++
 .../services/tenant-settings.service.spec.ts       |  53 ++++++-
 src/tenancy/services/tenant-settings.service.ts    |  29 +++-
 10 files changed, 635 insertions(+), 4 deletions(-)
 create mode 100644 src/migrations/1798000000008-AddTenantSettingsOrganizationConstraints.ts
 create mode 100644 src/migrations/__specs__/1798000000008-AddTenantSettingsOrganizationConstraints.spec.ts
 create mode 100644 src/tenancy/controllers/tenant-settings.controller.spec.ts
 create mode 100644 src/tenancy/entities/tenant-settings.entity.spec.ts
 create mode 100644 src/tenancy/services/tenant-settings.integration.spec.ts
```

After the fast-forward, `HEAD` was `45bf2f535a0326dbc11313d727ac3e1584b23b9b`, tree and `git write-tree` were `e929b07b542079cb8d1a30ba6e13da2622bf1dea`, and `git status --porcelain -uall` was empty before this documentation commit. The candidate worktree remained clean and unchanged at the same commit and tree.

## Package boundary and migration baseline

The accepted implementation adds validated unique organization ownership (`UQ_tenancy_tenant_settings_organization_id`) and the validated organization parent FK (`FK_tenancy_tenant_settings_organization_id`, `ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`) to `TENANCY_TENANT_SETTINGS`, maps only that organization-uniqueness violation to `409 Tenant settings already exist for this organization`, and adds focused hermetic, real-PostgreSQL and HTTP gate coverage. The migration is additive `1798000000008`.

The local migration baseline after integration is **71** source migration files: the 70 parent migrations (69 published baseline plus `1798000000007`) preserved byte-for-byte, plus additive `1798000000008` (`b2ddb360…`). All 70 parent files verify against the preserved manifest (70/70 OK) and the fresh/upgrade ledgers end at id 71. No existing migration was edited, reordered or renumbered.

Identity-email uniqueness was not implemented and the package was not expanded. No production data, migration deployment, provider access, publication, remote push, merge to main or deployment occurred.

## Preservation and release restrictions

The four protected worktrees other than the main developer checkout matched their retained preflight fingerprints (`gym-saas-campaign-frontend-cache` `9420f23d…` / status `d177f7f0…`; `gym-saas-campaign-p006-20261201` `456dac04…` / status `61ceae41…`; `gym-saas-def-26-implementation` `afc6bf7b…` / status `ac4dcecb…`; `gym-saas-def-26-organization-deactivation` `900cfacb…` / empty status). The main developer checkout `Gym-Management-SaaS` remained at `ef54d800…` with 49 untracked paths, but its retained preflight status hash (`30e97eb6…`) had already changed to `9995650a…` before this session began (six paths under `src/tenancy` and `scripts/api-gate.js` carry mtime 2026-12-24 22:04 IST); this pass made no edits there. Session-start and post-integration fingerprints of all five protected worktrees are identical; see `integrity.txt`. All release restrictions remain in force: pilot **NO-GO**, production **NO-GO**, dependency-security release **FAIL**, F-46 **OPEN**, R35 **PARTIAL**, F-25 publication **HOLD**, recovery **PENDING**, PR #65 publication/integration restrictions, D8 / PROV-10 / PROV-11 obligations and off-device custody/restoration requirements.

## Next package

The next executable software-engineering package is **F-23 (requirement R32) — Branch-settings history delta correctness and transactional atomicity**, awaiting a separate owner implementation authorization. Identity-email uniqueness remains a separate future package requiring authoritative policy decisions; the read-only D8 / PROV-10 / PROV-11 inventory is not initiated.
