# Proposed P0-03B3 owner authorization

The catalog package provides the 20 missing permission definitions. Approval of the following grant and onboarding decisions remains pending. Each approved link must name an exact verified role identity, one key and an explicit scope.

| Decision | Owner ruling requested |
|---|---|
| Exact role identities | Provide each approved environment-specific role UUID and its verified authorization purpose. Scope cannot be derived from the name `owner`. |
| Organization grants | Rule on each approved OG entry and whether the role UUID is intended for one organization or every eligible membership bound to it. |
| System-wide grants | Rule separately on `organization:create`, `organization:read` and `organization:update` for an isolated platform role and approved assignment population. Preserve P0-05-C-1. |
| Shared roles and custom roles | State whether any shared role may gain a link and approve the full affected population. Keep unreviewed tenant-specific and historical role assignments protected. |
| Platform administration | Confirm which operator workflow needs each global route. Address tenant organization selection through independently approved tenancy semantics. |
| Production onboarding | Approve an audited first-operator and tenant-membership process under separate authority. The October onboarding deferral remains in force. |
| Deactivated credentials | Authorize F-47 remediation and verification before enabling new privileged grants. |
| Grant preservation and correction | Approve transactional exact-pair insertion, existing-ID and mapping preservation, fail-closed conflicts and forward-only correction. Any deprovisioning decision requires evidence of the exact link, its provenance and intended impact. |
| Deployment migration runner | Separately approve one deployment-owned job per database, database-specific mutual exclusion, and runtime auto-migration restrictions. |

Review the [63 individual grant dispositions](../p003b1-permission-provisioning-20261204/grant-decisions.tsv) and the [confirmed access-token finding](F-47-deactivated-user-access-token.md) before selecting a bounded grant package. F-38, tenant security and the release gates keep their separate acceptance criteria.
