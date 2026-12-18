# WP-09 tenant resource ownership and authorization

3 December 2026 · Gym Management SaaS · `integration/continuation-20261201`

## A. Preflight and preservation

**Measured.** The campaign started clean at `790658fd1f3350487e1572d4e75351d03efe13d3`, tree `f5afd32aca6eb1c9ab62ebf3ea964713fccc1c37`, 21 commits ahead and zero behind `main`. Its verified source parent is `13867f8e74a669554b88d959168f0c426251fe9b`, tree `b78414351788835f24d7d2d320b23780c9478e91`. The original worktree, two isolated campaign implementation worktrees and two DEF-26 worktrees matched the previous checkpoint's SHA256 entries, including index, tracked diffs, porcelain and untracked path/content manifests. [Preflight](preflight.txt)

The December independent architecture audit was read from the preserved original worktree. Its F-10/F-24/F-35 claims were checked against the current source and the tracked campaign conformance reconciliation at `8cae1bd1` and its successor execution-plan entries. A separate audit-to-campaign reconciliation artifact under that title was not located in the repository, project worktrees or provided attachment. The settled implementation authority was the owner-approved P0-05 record, the recorded P2-07 D-01/D-02/D-04/D-05 decisions, and the WP-09 authorization. The D-03 concurrency proposals and the OD-02/OD-03 questions remained open. [P0-05 decisions](../../p0-05-authorization-decisions.md) · [Execution plan](../../EXECUTION-PLAN.md)

WP-09 is the campaign package for F-10, the applicable F-35 residual and the settled P2-07 ownership and attribution work. It validates P0-05 tenant authorization and touches document ownership within the existing P0-10 storage and P1-01 member surface. The package adds no duplicate defect tickets.

## B. Route and ownership inventory

The detailed route table identifies methods, permission metadata, context sources, parent and child predicates, actor handling, effects and verification. The TypeScript AST census covers decorated member-related controllers, with an independent source scan for member parameters and field references. No new application endpoint was added. [Route review](ROUTES.md) · [AST census](route-census.txt) · [Source cross-check](route-input-cross-check.txt)

## C. Confirmed findings and already-protected paths

- **Documents.** Upload accepted a member from another organization before storage and insert. Existing metadata and soft delete applied an organization/member/child predicate to the document row but never independently verified the parent member. A previously inconsistent document row could therefore still match those predicates. The list similarly depended on the child-row predicate.
- **Consents.** Grant accepted a foreign parent and an optional unverified document association. Revoke's existing current-grant predicate applied to the ledger row. A historical row with inconsistent parent ownership could satisfy that predicate. Reads previously exposed the linked document identifier from a local consent even if that document belonged elsewhere.
- **Measurements.** Current intake source already verified the parent for writes with an organization-scoped lookup. It accepted arbitrary `measured_by`, permitted inactive-member writes and used a scoped list without enforcing the approved foreign/missing-parent 404. The first HTTP run also confirmed that validation still required the legacy query `member_id`.
- **Context.** P0-05 permission routes already validated tenant UUIDs and denied mismatches. Authentication-only member routes could pass a malformed organization header to the membership UUID lookup. JWT guard and interceptor separately parsed the header and disagreed on case and whitespace.
- **Already protected.** Member reads and writes, identifier parent and child operations, Member 360 profile lookup and the inspected finance nested paths already established parent or row ownership. Approved authentication-only and system-wide metadata were preserved.

## D. Implementation changes

Documents verify parent ownership and an authenticated uploader before building an object key. Existing object operations keep their scoped document predicate. The filename is required to be a single storage-key segment, protecting the local storage implementation even when the service is invoked directly.

Consent grant checks an optional document against both the organization and the parent member inside the write transaction. Grant/revoke retain the existing ledger-plus-envelope transaction. Read paths check the parent and redact legacy document associations that cannot be resolved within the same organization and member. Historical records and storage objects are preserved.

Measurement reads prove the current parent and keep URL identity authoritative. A legacy query ID is optional. New writes refuse inactive members and persist the authenticated recorder's ID. A different valid client actor receives 403. Existing profile and measurement writes remain one transaction.

The interceptor takes identity from the access-token guard, establishes the async request scope during subscription, and records the route or header organization as requested context. The tenant service checks UUID shape before membership lookup. The guard rejects an ambiguous non-string authorization value before verification. Tenant RBAC, global catalog access, role assignment, the authentication-only allowlist and DEF-26 policy are unchanged.

The HTTP gate gained eight checks and a run-owned local document storage directory. The exact source/test file set and SHA256 hashes are listed in [the source manifest](source-tree.txt).

## E. Tenant and actor security invariants

Authentication, organization membership, permission and resource ownership are separate checks. Route IDs and linked child IDs are matched to authorized records, and alternate organization/member inputs cannot modify the ownership predicates. Missing and foreign measurement members both return `404 Member not found`. Document detail/delete child mismatches return `404 Document not found`. For auth-only member routes, the existing missing-context 404 remains, with a malformed supplied organization now returning 400 before SQL. Permission routes preserve the 403 context, membership, mismatch and permission response contracts.

`measured_by` is the authenticated recorder. The measured subject is the URL member. The physical measurer has no verified, independently represented attribution in this contract. A caller may echo the recorder ID for compatibility, and authorization for delegated attribution requires an owner decision and same-organization validation.

## F. Verification

The isolated PostgreSQL 16 and Redis 7 containers were created from existing local images. Both published ports bound to loopback. The integration database was freshly migrated from the existing 56 files. The outbox suite used a separate database copied from that migrated scratch database and explicitly selected through `OUTBOX_TEST_DATABASE`. Redis database 15 was designated for gate work. No production service or data was used. The HTTP gate process and its worker inherited a loopback-only socket preload. [Migrations](migrations.txt) · [Loopback preload](loopback-only-preload.txt)

| Check | Result and scope | Evidence |
|---|---|---|
| Root typecheck and lint | Both exited 0 | [Typecheck](root-typecheck.txt) · [Lint](root-lint.txt) |
| Focused hermetic | 13 suites, 169 tests, zero failures or skips. Member/360, docs, consent, measurement, tenant context, auth, outbox, AppModule boot and gate inventory | [Final run](focused-final.txt) |
| Real PostgreSQL | Six suites, 84 tests, zero failures and skips. Includes P0-05 guard/identity, member/outbox, measurement, and direct document/consent ownership | [Final run](real-postgres.txt) |
| HTTP API gate | 111/111, zero failures and zero skips. All original 103 IDs retained, with ten-07 through ten-14 added | [Final gate](api-gate.txt) · [Baseline inventory](gate-baseline-inventory.txt) · [Current inventory](gate-final-inventory.txt) |

The initial fixture iterations are retained. Initial lint flagged a control-character regex, replaced with an equivalent string check. Two initial PostgreSQL runs used an incorrectly wired storage spy and lacked the outbox suite's named DB environment. The test storage spy restoration fell through to the application local adapter, creating 16 synthetic files in the campaign's ignored uploads area. Only those exact files and their generated subtrees were removed after path, byte-content and timestamp checks. The final tests use an injected in-memory storage double with a separate scratch path as a fallback. The first full HTTP run passed 110/111 and exposed the required legacy measurement query field. Its positive measurement fixture also needed an existing member profile as the service contract expects. [Fixture cleanup](initial-storage-fixture-cleanup.txt) · [Initial HTTP results](initial-api-gate.txt)

### Added HTTP checks

| Check | Assertions |
|---|---|
| ten-07 | Authentication-only member route rejects malformed and missing tenant context safely, refuses missing and invalid tokens and a refresh token, and accepts valid mixed-case bearer context |
| ten-08 | Valid route/header match succeeds, conflicting route/header gives the approved 403 and malformed route context gives 400 |
| ten-09 | Same-tenant upload, list, metadata and soft delete against synthetic A and B with correct uploader and organization |
| ten-10 | Foreign upload/list and both parent/child swap directions on detail/delete refuse without changing rows, events or objects |
| ten-11 | Owned grant, current status, ledger read and revoke, with matching organization and IDs in two outbox envelopes |
| ten-12 | Foreign consent member and foreign linked document refusals, with unchanged rows, events and objects |
| ten-13 | URL authority, authentic recorder, inactive-history access and indistinguishable foreign/missing 404s, with unchanged snapshots after denials |
| ten-14 | Membership, role and permission denial order and restored access for the same synthetic request |

## G. Unauthorized side effects

The HTTP gate compares the document, consent, measurement and profile rows, outbox rows, and filenames/content hashes of local storage before and after denied operations. The direct PostgreSQL suite independently rereads business and outbox state and checks an in-memory storage double. Its membership fixture establishes the service context. The HTTP gate and separate PostgreSQL authorization suites exercise the real identity and RBAC chain. This includes malformed parent/child associations in historical data, valid payloads under foreign resources, forged recorder IDs and a real transactional rollback when the envelope write fails. Error checks use a generic status/message shape and prevent the denial response from carrying resource data. Audit and framework diagnostic logging is distinct from business writes.

## H. Defect detection

Seven typed controls are run in a disposable archive of the authorized baseline with candidate files overlaid. Each control removes a precise safeguard and then runs its relevant test subset. Intentional test-name filters account for the skips. The final measurement control also removes the read ownership lookup. Its earlier iteration only exercised the write assertions. The control patches and failing assertion logs show the exact behavior changed. The original candidate file SHA256 is verified after each restoration.

| Control | Subset and discriminating behavior |
|---|---|
| Document parent | Foreign upload/list and a legacy inconsistent row become actionable |
| Consent parent | Foreign grant reaches the append path despite authorization for the local organization |
| Consent document | A wrong document link is accepted or appears in the legacy read response |
| Measurement | Reads bypass ownership, actor and inactive write rules regress, and default actor is lost |
| Measurement query | Omitted, legacy query member ID fails validation again |
| Tenant UUID | The malformed context takes the membership path rather than a bad-request refusal |
| Request identity | A case-sensitive bearer recheck discards a valid guard-authenticated request |

The executed subsets produced 12 behavioral assertion failures. See [the control runner output](controls-run.txt) and each corresponding `control-*.txt` log. An initial setup error is not counted as defect-detection evidence.

## I. Adversarial review

Cross-tenant parent swaps and same-tenant sibling swaps are checked independently of row IDs. Existing tenant mismatches in historical data do not confer ownership. The consent document reference is checked before inserting a consent or envelope, and the response redaction does not rewrite history. Actor selection is bound to the same guard identity that authorized the request. UUID validation occurs before PostgreSQL, and conflict/membership/RBAC refusal order remains pinned. Source review confirms the storage operation occurs only after tenant, member, actor and filename validation.

Residual boundaries include existing upstream profile provisioning for measurements, historical invalid rows in storage/database that are refused or masked by the APIs, and time-of-check behavior during concurrent lifecycle changes. The backend remains the authorization boundary. OD-02 lifecycle, OD-03 branch-level authorization, P2-07 D-03/E-8 concurrency, and comprehensive coverage of every other tenant resource remain separate work.

The isolated application access log included authorization headers from the synthetic requests. This is a separate server-log redaction finding. Bearer values are excluded from the retained evidence.

## J. Dispositions

| Item | Scope |
|---|---|
| F-10 documents | Parent ownership and existing document tuple verified for upload, list, metadata and soft deletion. No download route in the inspected implementation |
| F-10 consents | Parent, grant/revoke, optional document and historical read boundaries verified with tenant-consistent events |
| F-10 measurement ownership | Write guard present before intake and regression-verified. Read parent ownership, URL contract and foreign/missing 404 now implemented |
| F-10 measurement actor | Recorder derived from verified request. Mismatched attribution refused. Physical/delegated attribution requires separate authority |
| F-24 | Open. Retained active-organization RBAC behavior is verified. Broader lifecycle and branch issues remain open |
| F-35 | Scoped malformed member context and identity-parser divergence addressed. Existing route/header and token-purpose contracts regression-tested |
| P2-07 | D-01, D-02, D-04 and D-05 bounded scope verified. D-03/E-8 and merge-gate administration remain outside this package |
| P0-05 | Focused L3 authorization regression. Membership before permission, active roles/permissions, catalog rules and approved auth-only routes retained |
| R07, R09 and R17 | New L3 evidence for the exercised member resources and existing RBAC. Other resources and lifecycle decisions remain open |
| Tenant-ownership fitness function | Direct service/PostgreSQL and HTTP side-effect checks implemented for the selected resources. Cross-module completeness remains partial |

## K. Release-gate impact

The tenant-security and API/frontend integration release gates remain PARTIAL. WP-03A's F-27 frontend closure was accepted by the owner. F-13, F-43 and R33 remain incomplete. The HTTP result is local backend evidence. A full-stack browser run, broader authorization decisions, and production-readiness evidence remain pending. Pilot and production remain **NO-GO**.

## L. Checkpoints and cleanup

The verified source/test commit is `6370538a09d6591640acc485244253f628f815ed`, tree `3c4a36c7d86632cce4053e75d3269db457ea24f1`. Documentation and evidence follow in a separate local checkpoint. The exact commit, postflight preservation data and resource inventory are recorded in [closeout evidence](closeout.txt).

## M. Owner decisions and rollback

OD-02 governs deactivated-organization read and lifecycle policy. OD-03 governs branch-level authorization beyond ownership. P2-07 D-03/E-8 still needs observable profile-concurrency semantics, and physical or delegated attribution needs an explicit contract with actor and same-organization rules. Current measurement writes continue to require an existing profile. Provisioning a profile on member creation remains an operational gap outside the ownership patch.

Reverting the source checkpoint restores the ability to associate documents or consents with foreign member IDs, restores measurement attribution and read gaps, and can send malformed contexts to PostgreSQL. Existing inconsistent rows remain a data remediation concern. The package makes no destructive historical data repair.

## N. Next bounded package

Production dependency security assessment, then P0-03 migration replay, pending separate authorization. WP-02 and DEF-26 stay outside the package.
