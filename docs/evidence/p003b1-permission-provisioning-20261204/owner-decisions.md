# P0-03B1 owner-decision register

Rule on individual entries in the [catalog decisions](catalog-decisions.tsv) and [role-grant decisions](grant-decisions.tsv). Each role/key has its own disposition. The operational entries below govern how an already approved decision can safely be realized.

| ID | Affected role / permission | Authority | Recommendation | Alternatives | Security consequences | Compatibility consequences | Blocking |
|---|---|---|---|---|---|---|---|
| PROV-01 | All 20 catalog entries, independent of roles | F-38; R05/R17; CAT entries | Approve a forward catalog-only slice | Approve a subset and leave uncovered keys open; defer until grant rulings | Catalog presence has no ordinary authorization effect without links; verify unexpected links | Full production workflows still need grants and onboarding | Blocks catalog implementation |
| PROV-02 | Organization `owner` for each approved OG grant | P0-05-D1/D2; identity role and membership entities | Require environment-attested, active role UUID and approved assignment scope | Withhold the grant; separately approve role identity lifecycle | A name-only lookup can select a custom role; a shared UUID reaches every bound tenant | Without a verified target, affected tenant actions remain unavailable | Blocks organization grants |
| PROV-03 | Existing role for each approved global C-1 grant | P0-05-C-1; SG entries | Require a verified platform role UUID and an approved population isolated from tenant ownership | Defer the grant; authorize a separate role lifecycle package | Existing global owner assignments could receive unintended cross-organization control | Catalog endpoints are unavailable to intended operators until platform role/grant/onboarding exist | Blocks global grant and live platform workflows |
| PROV-04 | Shared roles and custom roles for all 63 keys | P0-05-D1/D2/C-1; role/membership entities | Preserve all custom records; inspect both global and membership links including inactive assignments before a target grant | Restrict positively approved existing bindings; authorize scope-specific role separation later | A shared role change can affect multiple tenant memberships and globally linked users | Strict scope mismatch blocks activation in installations that reuse role IDs | Blocks any affected grant on ambiguous or mixed-scope role |
| PROV-05 | Missing and existing permission metadata | R05/R17; current catalog and P0-03A immutability | Reject duplicate keys/names, conflicting metadata and unexpected links; escalate sampled drift | Approve an explicit correction by ID in a follow-up; defer affected entry | Arbitrary merge or rename can rebind existing grants | Conflicting installations need an approved repair before successful provisioning | Blocks affected catalog or grant write |
| PROV-06 | Existing inactive permission, role or assignment | P0-05-D2/C-1 | Preserve inactivity and refuse the affected provisioning assertion | Authorize an audited identity-specific reactivation with fresh review | Silent reactivation can restore revoked access | Workflows depending on the inactive entity remain denied | Blocks affected rows only |
| PROV-07 | Permission writes between catalog validation and DML | R05/F-39; P0-03 runner evidence | Approve bounded table locking and an exclusive maintenance writer window | Separately design canonical uniqueness constraints and a documented online approach | Concurrent writers otherwise can create duplicates or invalidate role checks | Maintenance may briefly delay permission administration and requires verified timeouts | Blocks execution policy |
| PROV-08 | Any newly inserted permission or role-permission mapping | P0-03 rollback experiment; R05 | Approve transactional up and forward-only down refusal | Explicit row-ownership registry; non-destructive no-op down with ledger drift | Preserves pre-existing rows and makes surviving grants visible; reverse requires new reviewed correction | Operators must use forward remediation, tested restore or an authorized rollback playbook | Blocks rollback-policy acceptance |
| PROV-09 | First platform account, tenant memberships and role bindings | Backlog 5 October onboarding deferral | Retain deferral and require a separately approved operator-owned onboarding process | Keep rollout blocked; separately authorize a bounded onboarding package | Prevents default privileged account, silent activation and unsafe reuse of development credentials | Catalog provisioning alone leaves production users without admin/tenant access | Blocks onboarding and release; catalog-only work independent |
| PROV-10 | Production migration runner | P0-03 operational evidence; F-39 | Approve deployment job lease per database and cooperating PostgreSQL session lock | Deploy-only lease with documented single-entry guarantee; defer deployment | Reduces overlapping migration decisions and ledger races | Interruptions require verified session/ledger reconciliation before retry | Blocks deployment readiness |
| PROV-11 | Runtime principal and replica migration controls | AppModule; R05/F-39 | Require auto-migration disabled for every API/worker replica and a separate schema principal | Use an equivalently enforced platform restriction with ledger check; defer rollout | Prevents replication and startup from bypassing runner serialization | Replica startup must wait for verified ledger readiness | Blocks deployment readiness |
| PROV-12 | Existing access tokens for users later deactivated | P0-05-D2 describes organization, membership, role and permission activity; current JwtAuthGuard | Verify token revocation and decide on separate hardening if an old token remains effective | Enforce operator revocation as an approved procedure or separately authorize request-time account checks | Old credentials may retain permitted actions until token expiry or revocation | A stronger check may require lifecycle, cache and availability review | Blocks affected privileged enablement if verification fails |
| PROV-13 | Tenant organization list and frontend organization selection | P0-05-C-1; organization screen and dashboard | Preserve global scope; examine an authorized tenant membership discovery path separately | Restrict screens to platform operators; approve scoped UI/API discovery in a dedicated work package | Using a global catalog grant as UX workaround can expose other tenants | Tenant users can receive 403 in screens currently using the global list | Blocks release where tenant UI requires discovery; catalog slice independent |
| OD-02 | Organization activity lifecycle and any use of `organization:update` | WP-09 and deployment decisions | Preserve P0-05-D2 and keep full lifecycle policy open | Decide inactive organization visibility and authorized transitions separately | Broad catalog update can affect tenant availability | UI and platform operational flows may differ after future lifecycle ruling | Blocks lifecycle change; catalog-only work independent |
| OD-03 | Branch-grant reach within any organization role | WP-09 and security plan | Preserve branch ownership checks; defer per-user branch policy ruling | Approve assigned-branch rules and cross-branch exceptions separately | Ownership-only checks do not establish branch-specific staff restriction | Alternative policy changes access for cross-branch staff workflows | Blocks branch policy change; catalog-only work independent |
| ROLE-ADMIN | Design persona Admin, any key | Security plan; P0-05-C-1 | Defer persona provisioning and require distinct approval for any platform operator authority | Propose exact separate organization and platform definitions for approval | An ambiguous administrator profile can cross the tenant boundary | No new admin persona through this slice | Non-blocking for current scope; blocks persona activation |
| ROLE-MANAGER | Design persona Manager, any key | Security plan; P0-05-D1/D2 | Defer persona provisioning and document required workflows first | Approve a per-key organization matrix later | A blanket template can expose billing and member data | Manager-specific workflows require separate validation | Non-blocking for current scope |
| ROLE-TRAINER | Design persona Trainer, any key | Security plan trainer ownership intent; OD-03 | Defer persona provisioning and establish explicit client/branch boundaries first | Approve role-specific scope and service checks separately | Tenant-wide permissions may expose other trainers' clients | Role-specific trainer workflows remain outside current acceptance | Non-blocking for current scope |
| ROLE-FRONTDESK | Design persona FrontDesk, any key | Security plan; attendance policy | Defer provisioning and identify approved desk operations separately | Propose individual check-in/read/write permissions and branch limits | Broad tenant grants may expose unnecessary financial or member detail | Desk workflows require a dedicated role matrix | Non-blocking for current scope |
| ROLE-MEMBER | Design persona Member, any key | Security plan; A-1 concerns auth-only API exceptions | Defer provisioning and settle self-versus-staff resource boundaries separately | Approve a dedicated self-service matrix and data ownership rules | Organization-level membership alone is insufficient for broad member visibility | Member-facing workflow acceptance remains independent | Non-blocking for current scope |

## Owner Decision Record of 4 December 2026

The project owner explicitly approved D1–D13 in the campaign conversation under **OWNER DECISION RECORD — 2026-12-04**. These identifiers belong to that dated record. Earlier P0-05, Diet and Phase 3 decisions retain their original identifiers, scope and provenance. Approval covers policy. Implementation, schema changes, operational execution and release require the applicable bounded authority. Verification below cites retained campaign evidence.

| ID | Approved policy | Implementation status | Verification status | Remaining acceptance criteria | Dependent work |
|---|---|---|---|---|---|
| D1 | Previously issued access and refresh tokens cannot authorize new protected operations for inactive accounts. | Implemented at the shared access and credential-issuance boundaries in the SEC-03 candidate. | SEC-03 verified old-token and delayed-refresh denial after committed deactivation and denied writes without business effects. | Preserve these checks in the lifecycle follow-up. An operation already authorized can finish. | SEC-03 / F-47, P0-03B3 |
| D2 | Reactivated users must authenticate again. Pre-deactivation credentials must stay invalid. | Open. The account flag and per-token blacklist lack durable account-wide invalidation. | SEC-03 observed original unrevoked access and refresh credentials regain validity after reactivation. | Separately authorize a durable mechanism and rollout. Verify invalidation across devices, lifecycle races and service restarts, and successful fresh authentication. | Proposed SEC-03A / F-47, P0-03B3 |
| D3 | Tenant operations require membership, approved role permissions and resource ownership. Prohibit global fallback. System-wide authority requires explicit authorization independent of tenant ownership. | Scoped P0-05 and WP-09 controls exist. The eight historical P0-05-A-1 tenant member routes lack role-permission metadata. | Real PostgreSQL and HTTP verified representative membership, RBAC, ownership and global-fallback denials. Cross-module coverage is partial. | Review how D3 applies to the historical A-1 tenant exceptions. Verify approved grants, ownership and remaining paths. Preserve the separate P0-05-C-1 system catalog. | P0-05, WP-09, P0-03B3, DEF-26, OD-03 |
| D4 | Retain at-least-once delivery. Use durable consumer idempotency to prevent duplicate committed business effects. Exactly-once delivery claims are prohibited. | Outbox leasing and finalization exist. The shared inbox is scaffolded and durable deduplication remains incomplete. | WP-01 and SEC-03 verified PostgreSQL leases. End-to-end replay safety across consumers remains unverified. | Verify durable deduplication and business effects in the same transaction, including concurrent delivery, rollback and replay after commit. | P0-06, WP-02 (F-04/F-09), affected consumers |
| D5 | Prevent negative balances, duplicate awards, unsafe concurrent redemption, unsafe expiry and unsafe balance adjustments. Detailed loyalty semantics require individual review. | Loyalty flows and selected safeguards exist. Broader balance and award integrity remain partial. | Existing loyalty tests and HTTP gate exercise selected flows. Full concurrent redemption, expiry and adjustment safety remains unverified. | Review detailed rules individually. Verify concurrent and duplicate requests, expiry, nonnegative balances, ledger consistency, tenant separation and transactional effects on PostgreSQL. | WP-02A, P2-08 |
| D6 | Scope payment idempotency keys and operations to each organization. Prevent duplicate financial effects. Detailed failed-payment retries stay owner-gated. | Finance keys and per-path protections exist. Full tenant-scoped financial idempotency remains partial. | Existing finance and webhook checks exercise selected replays. Full cross-organization and concurrent side-effect guarantees remain unverified. | Verify same-key replay, cross-organization independence, payload conflicts, concurrency and gateway and ledger effects. Obtain separate decisions for detailed failed-payment retries. | Finance and payment idempotency, P0-06 event reliability |
| D7 | Preserve published migration identities and contents. Keep only the exact approved historical timestamp exception. Require unique new timestamps and automated consistency checks. | Loader checks and the hash manifest are integrated. The grandfathered collision and approved out-of-order compatibility repair stay bounded to P0-03A. | Historical, fresh and compiled replay passed in scope. SEC-03 reverified 58 published hashes and loader parity. Broader consistency remains partial. | Maintain source and compiled CI checks, pin newly published hashes, reject new collisions and verify each new migration's replay. | P0-03, P0-03A, future authorized migrations |
| D8 | Require one deployment-owned migration runner per database with enforced database-specific mutual exclusion. Prevent uncontrolled replica migrations. | Operational enforcement is open. The app has an auto-migration option. | Scratch migration replay does not establish deployment serialization. | Separately authorize and verify the runner, mutual exclusion, replica restrictions, interrupted-run recovery, ledger reconciliation and retries. | P0-03 / F-39, PROV-10/11, deployment and rollback |
| D9 | Production initialization must be independent of bootstrap-dev, synthetic privileged accounts, development credentials and test fixtures. | P0-03B2 provides a migration-only permission catalog. Production grants and onboarding remain open. | Scratch verification found all 63 required keys, 57 preserved links and zero fresh users before dev bootstrap. Production initialization remains unverified. | Approve exact grants and audited operator onboarding. Demonstrate production-equivalent provisioning without development prerequisites. | P0-03B2, P0-03B3, F-38, PROV-09 |
| D10 | Approve role identities, permissions and assignment scopes explicitly. Prohibit automatic expansion, blanket grants and implicit platform authority. | Existing scoped guards and catalog links are in place. All 63 individual grant dispositions remain pending. | P0-03B2 verified assignment preservation. Future production assignments remain unverified. | Record each role identity, key, scope and affected assignment population. Verify shared-role impact, least privilege and denials after separately authorized activation. | P0-03B3, F-38, PROV-02/03/04, ROLE entries |
| D11 | Fail closed when identity or authorization state is unverifiable. Preserve security through infrastructure failures and account lifecycle changes. | SEC-03 implements activity checks and retains blacklist enforcement. Durable reactivation enforcement remains open. | Scratch PostgreSQL and Redis tests verified refusal on exercised outages. SEC-03 observed the reactivation gap. | Verify durable invalidation and refusal under unavailable or indeterminate state, connection-pool pressure and relevant races. | SEC-03 / F-47, proposed SEC-03A, DEF-15, operational readiness |
| D12 | Residual dependency exceptions require individual evidence, compensating controls, a time limit, owner approval and reassessment criteria. Blanket acceptance is prohibited. | SEC-01/02 targeted remediations exist. F-46 remains open and release enforcement is incomplete. | Retained audits and local candidate checks cover targeted paths. The production release artifact remains unverified. | Verify release artifacts and residual exposure. Document scope, evidence, controls, expiry and reassessment for each proposed exception and obtain individual approval. | WP-10, SEC-01/02/02B, F-46/R35, remaining dependency remediation |
| D13 | Pilot and production require satisfactory integrated regression, security, database integrity, backup and recovery, deployment, rollback, performance and operational evidence. | Individual fitness checks exist. The complete release evidence set remains incomplete. | SEC-03 established 118 passing local HTTP checks. The broader release gates include partial, failed and blocked criteria. | Verify each gate on the applicable candidate in an authorized environment. Obtain separate owner release authorization after review. | Final integrated verification, operational readiness, pilot and production |

### OD-01 through OD-18 reconciliation

OD-02 and OD-03 trace to the repository rows above. The earlier architecture review supplies secondary references for OD-01, OD-05, OD-06, OD-08, OD-12, OD-13 and OD-14. The full original audit-to-campaign register was unavailable for this update. [Earlier architecture review](https://chatgpt.com/c/6b102982-53a4-83ec-9103-9ef2cda85c3b)

| Original ID | Reconciliation and remaining decision |
|---|---|
| OD-01 | D3/D10 approve organization RBAC and least privilege. P0-05 membership ordering and separate system authority retain their provenance. Review the historical A-1 tenant exceptions and exact grants. |
| OD-02 | Organization lifecycle remains open. D1/D2 govern identity accounts. P0-05-D2 already governs active-organization authorization. DEF-26 visibility, transitions and operations still require their own disposition. |
| OD-03 | Branch-level policy remains open. Preserve branch ownership checks. Assigned-branch restrictions and cross-branch exceptions require separate approval. |
| OD-05 | D5 approves loyalty integrity. Award, expiry, redemption and adjustment semantics stay individually reviewable. Earlier scoped P2-08 decisions retain their provenance. |
| OD-06 | D6 approves organization-scoped payment idempotency and prevention of duplicate financial effects. Detailed failed-payment retries remain separately gated. Preserve scope-specific finance rulings. |
| OD-08 | D1/D2/D11 settle inactive-account, reactivation and fail-closed policy. F-47 stays open for implementation. Token storage, TTL, password and broader auth decisions retain their own scope. |
| OD-12 | D13 requires integrated readiness evidence and D8 sets runner policy. Operational execution, topology and release are separately authorized. |
| OD-13 | D4 approves at-least-once delivery with durable consumer idempotency. Consumer replay safety remains open. |
| OD-14 | D7/D8 settle migration immutability, uniqueness checks and serialization policy. Runner design, operational evidence and rollback readiness remain open. |
| OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17, OD-18 | Original wording and approval provenance unavailable. Carry these IDs forward for reconciliation from the original register. |

### Subsequent decisions and execution boundaries

- **Migration and provisioning.** P0-03A retains the exact approved historical exception. PROV-01 reached bounded acceptance through P0-03B2 for 20 catalog entries. D9 supplies binding policy for PROV-09. D8 supplies binding policy for PROV-10/11. Onboarding, migration-runner implementation and operational execution require separate authority. D10 reinforces PROV-02/03/04, with all 63 grants and proposed roles still awaiting individual rulings. PROV-05/06/07/08 keep their recorded approval scope. PROV-13 tenant organization discovery still needs separate authority. [P0-03A evidence](../p003a-historical-compatibility-20261204/README.md) · [P0-03B2 evidence](../p003b2-permission-catalog-20261204/README.md) · [Individual grant dispositions](grant-decisions.tsv)
- **Authentication, tenancy and measurement.** D1/D2/D11 settle the policy question in PROV-12. Durable invalidation remains the immediate F-47 execution dependency. WP-03A and WP-09 retain their scoped verification. WP-03B token storage, DEF-26 organization lifecycle, branch policy and Measurement D-03/E-8 remain separately gated. [SEC-03 evidence](../sec03-f47-auth-lifecycle-20261204/README.md) · [P0-05 decisions](../../p0-05-authorization-decisions.md) · [WP-09 evidence](../wp09-tenant-ownership-20261203/README.md)
- **Dependencies, business rules and release.** SEC-01/02 retain their targeted candidate dispositions. Production proxy trust, restricted origin access, platform verification, SEC-02B and D12 exceptions retain separate dispositions. Detailed loyalty, membership lifecycle, billing and failed-payment retries require individual review. Operational execution, dependency and schema changes outside authorized packages, remote publication, merging and deployment require their own authority. Pilot and production remain **NO-GO**. [SEC-01 evidence](../sec01-api-ingress-20261203/README.md) · [SEC-02 evidence](../sec02-web-security-20261203/README.md) · [Release gates](../../EXECUTION-STATE.md)

## SEC-03A execution approval on 5 December 2026

The owner accepted the D1–D13 documentation and explicitly approved AD-01 through AD-10 under **OWNER APPROVAL - SEC-03A Execution Authorization**. The clean policy checkpoint is `3ef363868ddafc120cc1b1a69a501e12a6b4bb23`, tree `86fe78a71a0186cc63adec8b3120722f61689404`. D1–D13 remain approved. The following dispositions apply to the verified SEC-03A candidate. [SEC-03A evidence](../sec03a-durable-session-invalidation-20261204/README.md)

| Decision | Approved scope | Implementation and verification |
|---|---|---|
| AD-01 | Durable PostgreSQL-backed account-wide authentication generation | Indexed current generation verified on the authentication path. |
| AD-02 | One narrowly scoped forward migration | One migration appended, 58 prior identities and hashes preserved, inventory 59. Historical, source and compiled replay and down refusal verified. |
| AD-03 | Atomic account deactivation and generation advancement | The database trigger enforces the transition for both account-update paths. Rollback and overlapping row locks verified. |
| AD-04 | Reactivation requires fresh authentication | Original credentials stayed invalid across repeated cycles. Fresh password and MFA authentication succeeded. |
| AD-05 | Reject legacy credentials and require fresh login at cutover | Legacy access, refresh and challenge credentials were denied. Browser evidence covers forced login and tenant-session cleanup. Production cutover remains separately gated. |
| AD-06 | Invalidate all sessions on the changed account | Two distinct device sessions lost access and refresh together. A separate account remained authorized. |
| AD-07 | Stale refresh, login and MFA proof cannot acquire a newer generation | Controlled races and fail-by-assertion controls verified issuance binding. F-25 remains a separate finding. |
| AD-08 | Durable account invalidation independent of per-token Redis state | Older credentials stayed invalid after process restart and dedicated Redis state loss. |
| AD-09 | Preserve and document the authentication boundary for in-flight requests | The existing guard position is preserved. Earlier SEC-03 in-flight evidence and SEC-03A concurrency evidence bound the guarantee to the committed identity read. |
| AD-10 | Fail closed when identity or revocation state is unavailable | PostgreSQL and Redis refusal evidence retained within scope. Wider operational evidence remains separately gated. |

F-47 and the D1/D2/D11 lifecycle slice are verified in scope. All 63 grant dispositions, OD-02 and OD-03 remain open. OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 remain unresolved pending the authoritative source. F-38 remains OPEN. Business semantics and production provisioning, deployment, recovery and signing-key operations remain separately gated. Pilot and production remain **NO-GO**.

## WP-02A loyalty decision preparation on 5 December 2026

The owner authorized the SEC-03A local checkpoint and a read-only loyalty assessment. SEC-03A is locally closed at source `38241187e29f43ced5ef5ee191ced70833ef1a99` and evidence `d11adbe1ddcab6fcbbde6354864b63bb5e0967d0`. F-47 is remediated in the verified candidate. F-38 and F-46 remain OPEN. [SEC-03A closure](../sec03a-durable-session-invalidation-20261204/README.md)

D4/OD-13 settle at-least-once delivery with durable prevention of duplicate committed effects. D5/OD-05 settle loyalty balance integrity. The original December audit's D-05 identifies the earlier debit-versus-expiry and rule-provisioning questions. P2-08 approves the existing adjustment authority, replay key, 409/404 behavior and actor audit. Phase 3 Q18 retains the rewards-redemption deferral. The assessment proposes a tenant-scoped receipt and account locking under these rulings. The remaining business choices are how to handle multiple active rules, mixed-credit debit allocation, exact expiry and cap time, historic conflicts, and temporal behavior when rules change. A narrow forward migration and the subsequent implementation need separate execution approval. [LD-01 through LD-12](../wp02a-loyalty-integrity-20261205/owner-decisions.md) · [Assessment and provenance](../wp02a-loyalty-integrity-20261205/README.md)

The independent audit and available historical reconciliation were inspected. The authoritative full OD register remains unavailable. OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 retain unresolved provenance. OD-02, OD-03, all 63 grant decisions, production loyalty rule provisioning, detailed financial and membership semantics, and operational authorizations remain separately gated. D1–D13 and AD-01–AD-10 retain their recorded approval. Pilot and production remain **NO-GO**.

## WP-02A final owner execution amendment on 5 December 2026

The owner accepted the loyalty assessment and finalized LD-01 through LD-12 in **FINAL OWNER APPROVAL — WP-02A Decision and Execution Amendment**. That record controls policies for rule ambiguity, mixed-credit FIFO, strict expiry, UTC occurrence-day caps, historical holds, terminal replay and the single forward migration. D4/D5 are verified in the isolated live attendance, adjustment and expiry slice. This does not authorize historical repair, rule provisioning, rewards redemption, workout activation, role grants or operating the changes in production. [Final decisions and bounded acceptance](../wp02a-loyalty-integrity-20261205/owner-decisions.md#owner-execution-amendment-of-5-december-2026)

OD-05 and OD-13 retain their prior traceability to D4/D5 and the published loyalty acceptance. OD-02 and OD-03, all 63 individual role-grant decisions and the original provenance for OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 remain open. F-32, F-38 and F-46 remain OPEN. Pilot and production remain **NO-GO**.

The consolidated WP-02A authorization reconfirmed the recorded LD-01 through LD-12 dispositions and tightened required evidence. It establishes no new grant or unresolved original OD provenance. [Consolidated verification](../wp02a-loyalty-integrity-20261205/CONSOLIDATED.md)

## WP-02B transactional publication authorization on 5 December 2026

The owner authorized atomic publication in four CRM paths and inventory item creation under D3, D4, D10 and D11. Scope includes the existing conversion member and local-ID effects. The transaction change preserves all route authority, event payloads and current member rules. F-08 replay policy, historical reconciliation, deployment and other data-integrity packages remain separately gated. [WP-02B scope, verification and recovery](../wp02b-transactional-publication-20261205/README.md)

OD-02 and OD-03 remain open. The original provenance for OD-04, OD-07, OD-09, OD-10, OD-11, OD-15, OD-16, OD-17 and OD-18 remains unresolved. All 63 individual role-grant dispositions remain open.

## WP-02C membership lifecycle owner decisions on 6 December 2026

The owner accepted the read-only assessment and approved ML-01 through ML-10 in **OWNER DECISION RECORD — WP-02C Membership Lifecycle**. ML-02 through ML-04 are new owner decisions related to OD-04. The original OD-04 wording and approval provenance remain unresolved.

| Decision | Approved policy |
| --- | --- |
| ML-01 | Cancelled and expired memberships remain terminal. |
| ML-02 | Resume applies only to paused memberships. |
| ML-03 | Unfreeze applies only to frozen memberships. |
| ML-04 | Preserve the distinct `membership:resume` and `membership:unfreeze` permissions. Each authorizes its corresponding operation. |
| ML-05 | Every committed lifecycle transition must be valid from its authoritative current state. |
| ML-06 | Membership changes, history and required outgoing events must remain transactionally consistent. |
| ML-07 | Preserve existing approved effective-date calculations. |
| ML-08 | Assess in-flight renewal payments and cancellation in a separate financial reconciliation assessment. Preserve successful payment outcomes and keep cancelled memberships terminal. |
| ML-09 | F-07 membership creation concurrency remains a separate package. |
| ML-10 | The bounded F-06 remediation has no proposed schema migration. |

**Pending verification and follow-up.** Verify administrative PATCH date edits against concurrent lifecycle operations that read or change effective dates. Assess renewal finalization when cancellation commits while payment is in flight, including how to reconcile a successful payment outcome while preserving the terminal membership state. D1–D13, AD-01–AD-10 and the approved LD-01–LD-12 dispositions remain in force.

**Status.** Policy approved. Implementation and verification await separate authorization. F-06 remains OPEN. The accepted baseline remains 60 migrations and 129 HTTP checks. Pilot and production remain **NO-GO**.

### WP-02C verification outcome on 6 December 2026

Separate WP-02C execution authorization was received. F-06 is remediated in the verified local candidate under ML-01 through ML-10. The new ML-02 through ML-04 approvals govern resume and unfreeze. Original OD-04 provenance remains unresolved. Administrative PATCH/unfreeze ordering passed the dedicated PostgreSQL checks. Reconciliation of successful payments during an in-flight renewal and cancellation remains separately gated under ML-08. ML-09 leaves F-07 for a separate package. OD-02, OD-03, the nine original provenance entries and all 63 role-grant decisions remain open. Pilot and production remain **NO-GO**. [WP-02C verification](../wp02c-membership-lifecycle-20261205/README.md)

## WP-02D active membership slot owner decisions on 6 December 2026

The owner accepted the WP-02D assessment, approved Model A and MC-01 through MC-12, and authorized bounded F-07 implementation and one forward migration in **EXECUTE — WP-02D: Membership Creation Concurrency and Active-Slot Integrity**.

| Decision | Approved disposition |
| --- | --- |
| MC-01 | Allow at most one row with status `active` per organization and member. The invariant is status-based. |
| MC-02 | Paused, frozen, cancelled and expired rows leave the slot available. Eligible sales can coexist with earlier paused or frozen rows. Preserve terminal protection and leave earlier memberships intact. |
| MC-03 | Organization and member identify the slot across branches, plans and categories. Preserve existing authorization and retain OD-03 separately. |
| MC-04 | Future-start and past-end rows reserve the slot while active. Preserve access dates, status handling and invoice timing. Scheduled activation and membership queues remain outside WP-02D. |
| MC-05 | Serialize conflicting acquisitions. While a release is uncommitted, an acquirer may return 409. A fresh request after release or rollback may succeed. |
| MC-06 | Preserve ML-02 through ML-04 and current reactivation eligibility. Resume and unfreeze require an available slot. Conflicts return 409 and preserve membership status, dates, history, finance and outgoing events. |
| MC-07 | Preserve the existing creation conflict and error conventions. Translate only a unique violation from the named index, after rollback. Apply the conflict category to resume and unfreeze. |
| MC-08 | Enrollment replay remains a separate contract. A valid new sale may acquire a subsequently released slot. |
| MC-09 | Commit one complete set of membership, history, invoice, counter, line, applicable tax and outbox effects for a successful sale. Rejected sales add zero committed effects. Preserve payment timing. |
| MC-10 | One forward, transactional partial unique index on active rows. Preserve the 60 published migration identities and hashes. Proposed inventory is 61. |
| MC-11 | Compatibility inspection is limited to synthetic scratch data and supplied historical evidence. Duplicates fail migration safely. Historical repair and production compatibility remain separate. |
| MC-12 | Coordinate eventual writers with the deployment-owned migration runner. Keep the index during application rollback and pause incompatible writers. Operational execution remains separately authorized. |

F-07 remains OPEN at this policy checkpoint. F-06 remains remediated within WP-02C. ML-10 governed WP-02C and the single WP-02D migration has separate authorization. D1–D13, AD-01–AD-10 and LD-01–LD-12 remain binding. Original OD provenance gaps, OD-02, OD-03 and all 63 grant dispositions remain open. Pilot and production remain **NO-GO**.

### WP-02D verification outcome on 6 December 2026

Model A and MC-01 through MC-11 passed within their applicable local implementation and scratch verification scope. MC-12 governs later operational approval. F-07 is remediated in the verified local candidate and F-06 remediation carries forward. The 61-migration history and the 137-check HTTP gate are recorded in the checkpoint. Production data compatibility, writer coordination and rollout remain separately gated. [WP-02D verification](../wp02d-membership-creation-20261206/README.md)

## WP-02E CRM conversion owner decisions on 6 December 2026

The owner accepted the read-only assessment and authorized bounded implementation and verification under **EXECUTE — WP-02E: CRM Conversion Concurrency, Domain Idempotency and State Integrity**.

| Decision | Approved disposition |
| --- | --- |
| CC-01 | One lifetime conversion per organization and lead. Member updates or deactivation leave the conversion in place. |
| CC-02 | Retain the published `UQ_crm_conversions_org_lead` index and its scope. |
| CC-03 | Preserve the existing route, permission, 201 response, eligible source states, branch rules, member creation, null membership reference and events. Trial membership remains deferred. |
| CC-04 | Serialize on the scoped lead before dependent writes. A waiter rechecks committed state and may proceed after rollback. |
| CC-05 | Keep 409 and “Lead has already been converted” for repeats. Translate only a 23505 from the published conversion index after rollback. Keep unrelated errors distinguishable. |
| CC-06 | Use existing separately authorized reads for lost-response reconciliation. Exact HTTP replay and request-key infrastructure remain separately scoped. |
| CC-07 | Conversion uses the locked lead snapshot and serializes with PATCH. Later lead edits leave the member data intact. |
| CC-08 | Dedicated conversion owns entry into converted. PATCH cannot manufacture conversions, reopen converted leads or change status on linked inconsistent records. Preserve permitted non-status edits and explicit unchanged status. |
| CC-09 | Preserve active-contact refusal and member creation. Existing-member association, customer deduplication and merges remain separate. |
| CC-10 | Preserve inconsistent historical records and refuse reconversion with a generic conflict. Historical inspection and repair remain separately gated. |
| CC-11 | Correct member local-ID initialization only if the distinct-lead first-use race is reproduced. Preserve existing scope, numbering and transaction participation. |
| CC-12 | Keep the counter, member, conversion link, lead and both outbox rows in the WP-02B transaction. Delivery remains at least once. |
| CC-13 | Preserve shipped MEMBER_CREATED.v1 and MemberConverted.v1 contracts. F-21d remains open. |
| CC-14 | Preserve all 61 migrations. WP-02E has no migration. |
| CC-15 | Coordinate conversion and PATCH writers and drain older conversions before changing lock order. Keep the index and restore business and outbox records consistently. Operational execution remains separate. |

F-08 remains PARTIAL at this policy checkpoint. Prior approvals, OD-02, OD-03, all nine original provenance gaps and all 63 role-grant decisions carry forward. Pilot and production remain **NO-GO**.

### WP-02E verification outcome on 6 December 2026

CC-01 through CC-14 passed or were retained within their applicable local scope. CC-11 applied after the cold-counter defect reproduced. CC-15 governs later coordinated rollout and recovery. F-08 is remediated for lifetime conversion uniqueness, concurrent conversion, approved repeat conflict and converted-state ownership. Lost-response reconciliation uses existing separately authorized reads. Exact response replay, historical record correction, event contract F-21d and operational execution retain their separate dispositions. Prior approvals, OD-02, OD-03, the nine original provenance gaps and the 63 grant decisions carry forward. Pilot and production remain **NO-GO**. [Verification and scope](../wp02e-crm-conversion-20261206/README.md)

## WP-04B manual payment owner decisions on 6 December 2026

The owner accepted WP-04A and explicitly authorized bounded WP-04B execution.

| Decision | Approved disposition |
| --- | --- |
| MP-01 | Accept successive distinct valid manual payments. Distinguish a new payment, existing replay, and a status-only no-op. |
| MP-02 | Preserve new manual payment eligibility on sent and partially paid invoices. Reject draft, paid and void. Preserve the existing replay path. |
| MP-03 | Permit a genuine manual settlement to retain partially paid when the credit-adjusted balance is positive. Preserve the global state table and gateway behavior. |
| MP-04 | Settle to paid at zero receivable with existing payment dates and paid-at semantics. Credit issuance alone leaves status unchanged. |
| MP-05 | Preserve positive amounts, supported precision, the outstanding ceiling and the collected-money void guard. |
| MP-06 | Preserve Model A balances, separate refunds, existing totals, tax, currency and rounding. |
| MP-07 | Retain scoped invoice-row locking and compute eligibility and settlement from authoritative totals under that lock. |
| MP-08 | Commit payment, invoice effects and PaymentSucceeded.v1 atomically on the same manager. |
| MP-09 | Preserve existing matching replay. Scope and payload binding, concurrency and provider identity remain separately gated under F-22. |
| MP-10 | Preserve all 61 migrations and the existing manual endpoint, permission, DTO, response and event contract. |

F-11 and F-22 remain OPEN at this policy checkpoint. ML-08 remains unresolved. OD-02, OD-03, OD-06 detailed retry provenance, the nine original provenance gaps and all 63 grant dispositions carry forward. Pilot and production remain **NO-GO**.

### WP-04B verification outcome on 6 December 2026

MP-01 through MP-10 passed or carry forward within their approved manual payment scope. F-11 manual successive-payment and exercised manual concurrency facets are remediated. Gateway settlement remains OPEN and F-11 overall remains PARTIAL. F-22, ML-08 and OD-06 detailed retry semantics remain separate. Pilot and production remain **NO-GO**. [Exact scope and verification](../wp04b-manual-payment-integrity-20261206/README.md)

## WP-04C1A payment identity owner decisions on 6 December 2026

The owner accepted the WP-04C1 assessment and authorized additive Stage 1 execution with exactly one forward migration. Production and pilot remain NO-GO.

| Decision | Approved disposition |
| --- | --- |
| PI-01 | Use authorized organization and normalized key as local operation identity across kinds. Retain the stronger global index through Stage 1. |
| PI-02 | Classify new operations from their trusted writer as manual recording or membership renewal. Keep unknown historical rows unknown and supported identity writes immutable after creation. |
| PI-03 | Persist a complete versioned manual binding for organization, trusted kind, invoice, amount, method, original reference and date intent. Reject malformed or unknown binding versions. |
| PI-04 | Compare the existing accepted and persisted canonical amount without changing precision or rounding rules. |
| PI-05 | Match omitted and null references, and preserve exact supplied text and current DTO behavior. |
| PI-06 | Distinguish server-default and explicit date intent. Compare explicit effective instants, preserve timestamp behavior and report any accepted timezone-less form that cannot be deterministic under the current contract. |
| PI-07 | Return the same stored payment with the existing HTTP 201 response for authorized matching replay, including after settlement, with zero additional effects. |
| PI-08 | Use the generic 409 for incompatible reuse or a named global collision without an authorized winner. Preserve unrelated database failures and prevent disclosure. |
| PI-09 | Enforce current authentication, permission and scoped invoice ownership before key lookup. Evaluate replay under the invoice lock before new-payment eligibility. |
| PI-10 | Preserve invoice serialization, use named uniqueness for different invoices, and recover only after rollback. An eligible waiter may proceed after rollback. |
| PI-11 | Preserve optional key validation, trim, case and generation. Absent or accepted blank keys create fresh identities. |
| PI-12 | Reserve the renewal prefix for new internal operations and verify trusted classification and authoritative relationships before renewal reuse. Fail safely on incompatible or ambiguous rows. |
| PI-13 | Preserve historical keys, payment evidence and unknown classification. Do not infer missing request provenance or terminalize historical pending payments. |
| PI-14 | Preserve original provider keys, reserve raw keys for provider-capable and unknown rows, and exclude manual recordings from charging. Expanded provider acceptance remains separate. |
| PI-15 | Add one forward migration for classification, binding and the two additive indexes. Preserve all 61 published migrations and keep the existing global index. |
| PI-16 | Coordinate writers and retain identity protection during compatible recovery. Require separate authority for rollout, rollback and global-index retirement. |

F-11 remains PARTIAL. F-22 remains OPEN. ML-08 and OD-06 detailed retry semantics remain unresolved. OD-02, OD-03, the nine original provenance gaps and all 63 grant decisions carry forward.

## WP-04D invoice numbering owner decisions on 6 December 2026

The owner accepted the read-only WP-04D assessment and authorized bounded implementation and isolated verification of the invoice allocator and renewal preparation. WP-04C1A remains deferred. Pilot and production remain **NO-GO**.

| Decision | Approved disposition |
| --- | --- |
| IN-01 | Use one counter per organization and preserve organization-scoped invoice number uniqueness. |
| IN-02 | Initialize a missing counter with targeted conflict handling and allocate under the authoritative row lock. Propagate unrelated persistence failures. |
| IN-03 | Serialize eligible concurrent allocations. A waiter may proceed after the competing operation commits or rolls back. |
| IN-04 | Start at INV-000001, preserve the INV- prefix and six-digit minimum width, and keep numbers beyond six digits. |
| IN-05 | Allocate on invoice creation. Draft and void invoices retain their number. |
| IN-06 | Keep allocation and dependent financial, membership and event writes in the caller transaction. Pre-commit failure rolls back allocation; a post-commit response failure cannot reclaim it. Request replay remains separate. |
| IN-07 | Change only renewal preparation to FOR NO KEY UPDATE, subject to verification. Preserve scoped eligibility, same-cycle serialization, and the finalization lock. |
| IN-08 | Refuse genuinely missing counters for organizations with existing numbered invoices within the protected initialization protocol. Preserve records and distinguish concurrent first-use winners. |
| IN-09 | Retain all 61 published migration identities and hashes and use existing unique indexes. |
| IN-10 | Coordinate eventual writer rollout and preserve counter, invoice, membership and outbox consistency during recovery. Production operations and historical repair require separate authorization. |

F-22 remains OPEN at this checkpoint. F-11 remains PARTIAL and ML-08 remains unresolved. Prior owner approvals, unresolved provenance, and all outstanding grant dispositions carry forward.

### WP-04D bounded verification disposition on 6 December 2026

IN-01 through IN-09 are verified within the local candidate. IN-10 remains the binding coordination and recovery policy for later operational authorization. F-22 remains OPEN beyond the remediated cold invoice allocation and exercised lock compatibility facets. WP-04C1A remains deferred and its recorded policy decisions carry forward. F-11 remains PARTIAL, ML-08 remains unresolved, and pilot and production remain **NO-GO**. [WP-04D evidence](../wp04d-invoice-numbering-20261206/README.md)

## WP-04C2-D currency and monetary precision decisions on 7 December 2026

The owner accepted the read-only WP-04C2 currency and monetary precision assessment and its WP-04C2-R1 independent review corrections as the engineering baseline, subject to the corrections recorded here. This checkpoint records policy and decisions only. No application implementation, test execution, build, migration, dependency installation, database access, provider call, historical financial repair or deployment is authorized by it. F-22 remains OPEN, F-11 remains PARTIAL, ML-08 remains unresolved, WP-04C1A remains deferred, F-21d, F-32, F-38 and F-46 remain OPEN, and pilot and production remain **NO-GO**.

### Assessment acceptance corrections

| Correction | Recorded disposition |
| --- | --- |
| A · C-13 and Model A | C-13 is retained as documented behaviour and a regression obligation, not a newly authorized accounting redesign. Model A and MP-06 are preserved: refunds remain separate cash movements and do not reopen invoices or change receivable balances. |
| B · C-07 | The rounding-helper asymmetry is recorded as established, with no demonstrated reachable material financial impact attributable specifically to that asymmetry. Helper behaviour is not conflated with aggregate floating-point risk; current financial materiality is not asserted as zero. |
| C · R-08 | R-08 is restored to the risk matrix. C-01 through C-14, R-01 through R-10 and U-01 through U-06 are retained without silent deletion or renumbering. |
| D · CUR-09 | CUR-09 is corrected: inventory contains monetary values. Inventory-wide precision, currency and FX remediation is deferred to a separately authorized package. |
| E · C-14 | Provider outcomes already carry `transactionId` and `gatewayReference`. C-14 is restated around the missing typed, authoritative settlement evidence and its semantics, not a missing reference string. An existing webhook dead-letter row is not assumed able to represent every immediate-charge or retry reconciliation discrepancy. |
| F · CTL-8 | CTL-8 is replaced. Defect regressions, preservation regressions, mutation controls and restored-candidate verification are separate classes, and a preservation regression is not required to fail on the baseline. The invalid exclusive-tax assertion is withdrawn and a separate tax-aggregation mutation is specified in its place. |
| G · Database constraints | Historical compatibility assessment, writer conformity and the approved error surface must precede activation. `NOT VALID` constraints affect subsequent writes. Direct SQL constraint assertions are separated from HTTP response assertions. No blanket positivity rules are adopted. |
| H · Gateway dependencies | The circular dependency is removed: F-11 closure is not a prerequisite for the work necessary to close F-11. Provider-contract dependencies between the gateway packages are identified explicitly, and no package is represented as independently deployable without evidence. |
| I · Evidence classification | No claim of actual money loss, provider charge, production exposure or runtime financial impact is recorded. Confirmed unsafe source behaviour is distinguished from unverified historical incidents. |

### Historical preservation evidence exception

The WP-04D five-worktree fingerprint artifact identified by SHA-256 `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` could not be recovered during the authorized search. Its verification status is recorded as **UNVERIFIED**, with progression permitted by explicit owner exception.

The exception does not certify historical five-worktree preservation, does not convert UNVERIFIED into PASS, does not authorize changes to protected worktrees, does not authorize substitution of newly generated fingerprints for historical evidence, does not waive future preservation requirements, and does not invalidate the reported WP-04D runtime results. Comparisons against the older WP-02B commit and tree records are corroboration only and are not a preservation verification. A prospective preservation baseline and durable evidence-retention method remain required and are proposed for separate authorization.

### Ratified currency and monetary decisions

CUR-01 through CUR-16 are ratified as recorded below. The status column distinguishes unconditional approval from staged, compatibility-bound, deferred and direction-only dispositions.

| Decision | Status | Approved disposition |
| --- | --- | --- |
| CUR-01 | APPROVED | One operational billing currency per organization, with immutable transaction-level representation. No FX, cross-currency settlement or currency revaluation in the initial release. |
| CUR-02 | APPROVED · physical design separate | Financial transaction roots retain immutable currency. Invoice items, tax lines and discounts inherit the invoice currency through an explicit parent relationship, unless a separately approved physical design requires duplicated and enforced values. Payments, refunds and credit notes must remain currency-consistent with their associated financial records. The physical schema design requires separate approval. |
| CUR-03 | APPROVED | The organization billing currency cannot change after relevant financial history exists. The freeze must be atomic with creation of the first applicable financial transaction. All relevant financial writers, including relevant PT and inventory paths, must be inventoried before the freeze boundary is finalized. No automatic future unfreeze; no currency redenomination workflow is authorized. |
| CUR-04 | APPROVED | Derive currency from the immutable transaction, not from a mutable organization setting or a literal. Use provider-specific and operation-specific currency capabilities, exact amount conversion, granularity, supported limits and refusal conditions. Currency selection and minor-unit conversion must be corrected together. No interim gateway expansion or USD-only workaround is authorized. |
| CUR-05 | APPROVED | Binary floating-point arithmetic may not produce financial amounts or monetary aggregates. Exact representations and explicitly declared rounding boundaries are preserved. Converting money to JavaScript number-based integer cents does not establish aggregate safety. |
| CUR-06 | APPROVED | Every monetary reporting value carries an unambiguous currency context. Incompatible currencies are never silently aggregated. Unknown historical currency is identified explicitly, with exclusions and incomplete totals visible to consumers. Historical rows are never silently dropped. |
| CUR-07 | APPROVED · staged | Use domain-specific monetary constraints. Valid zero-value invoices and zero-price lines are preserved. Historical compatibility assessment, writer conformity and error-surface verification must precede constraint activation. Any additive migration or constraint activation requires separate implementation authorization. |
| CUR-08 | APPROVED | Branches inherit the organization billing currency. Independent branch billing currency is unsupported in the initial release. Existing settings and overrides are handled through a compatible, explicit policy rather than silently implying independent billing support. |
| CUR-09 | DEFERRED | Inventory contains monetary amounts. Inventory-wide precision, FX and purchasing-currency remediation belongs to a separately authorized package. Any interface feeding Finance calculations must satisfy the Finance boundary contract. Inventory services are not silently modified during the finance arithmetic package. |
| CUR-10 | APPROVED | Unknown historical currency remains unknown. No silent backfill from current organization settings. Any future provenance-based backfill, reconciliation or compensation requires separate data access and execution authorization. Historical financial amounts must not be automatically recomputed. |
| CUR-11 | APPROVED · target product policy | Initial target currencies are INR, USD, EUR, GBP, CAD, AUD and AED. JPY financial acceptance is deferred until zero-decimal precision and end-to-end compatibility are separately verified. JPY is not removed from existing public contracts and existing plans, memberships and renewals are not invalidated under this authorization. Compatibility must be assessed before any future enforcement change. Application currency support does not imply payment-provider support. |
| CUR-12 | APPROVED · initial finance policy | Calculation rules and the required acceptance corpus are recorded under CUR-12 below. |
| CUR-13 | APPROVED · compatibility-bound | Canonical decimal strings are the target monetary representation. Existing compatible numeric inputs remain supported within verified bounds until a separately approved contract transition. Post-JSON-parsing validation cannot recover the original numeric literal. Accepted lexical forms, scale, magnitude, normalization, non-finite refusal and domain-specific error responses must be defined. This policy must be reconciled with deferred WP-04C1A PI-04 before canonical amount, idempotency or accepted-input behaviour changes. No public API or event-contract modification is authorized now. |
| CUR-14 | APPROVED · storage undecided | Validate authoritative provider settlement evidence before applying a financial outcome. Cover immediate outcomes, retries, webhooks, provider identity, account and mode, amounts, currencies, captured amounts, duplicate delivery, out-of-order delivery and conflicting terminal outcomes. Mismatches must not settle invoices, emit false payment-success events or trigger unsafe duplicate charges. Persist a durable, operator-visible reconciliation record. Committed financial records are never automatically rewritten. Re-drive or compensating adjustment must be authorized, auditable and idempotent. The physical reconciliation storage design remains undecided. |
| CUR-15 | APPROVED · direction only | Prefer a maintained arbitrary-precision decimal library, subject to a written comparison against a scaled-BigInt implementation covering exactness, division semantics, rounding, intermediate precision, aggregate bounds, serialization, performance, dependency security, maintenance, licensing and compatibility. Select a proposed implementation vehicle and justify it against the same acceptance corpus. No dependency installation, dependency manifest modification or lockfile change is authorized. |
| CUR-16 | APPROVED | No independently deployed incompatible monetary writers. Coordinated writer cutover, complete writer inventory, maintenance and drain boundaries, reader compatibility and verified recovery procedures are required. Gateway drain must account for pending, ambiguous, retried and late provider outcomes. An existing idempotency key is not blindly retried with a different request body. A database restore or source rollback may not discard committed financial activity. Recovery must reconcile database state, external money movement and emitted events. No production rollout, restore or recovery operation is authorized. |

#### CUR-12 calculation rules

Final monetary values use two-decimal precision for the initial target currencies. Quantities retain their separately defined supported scale. Intermediate arithmetic uses exact representations with sufficient precision and explicitly defined division behaviour. The rounding mode is half away from zero. Line amount is rounded once from exact quantity × unit price. Discounts are calculated before tax; the applied discount is rounded once and net is derived from that rounded discount. Exclusive tax is rounded per line and added to net. Inclusive tax is rounded per line and net is derived from gross. Invoice headers are exact sums of finalized line and tax components. Negative revenue remains supported. Aggregates use exact accumulation. Overflow and invalid input fail explicitly. Historical monetary amounts are never automatically rewritten.

Required acceptance corpus:

| # | Case | Expected result |
| --- | --- | --- |
| 1 | 1.15 × 3.50 | 4.03 |
| 2 | 2.50 × 1.61 | 4.03 |
| 3 | 0.03 at 50% discount | applied discount 0.02, net 0.01 |
| 4 | three 0.05 lines with 10% exclusive tax | tax 0.03, gross 0.18 |
| 5 | inclusive 0.05 at 18% | tax 0.01, net 0.04, gross 0.05 |
| 6 | negative half-cent ties | symmetric half away from zero |
| 7 | ten maximum-value `numeric(15,2)` amounts | accumulate exactly with no cent loss |

For credit notes, a deterministic cumulative allocation and residual handling that preserves all net, tax and gross ceilings across successive partial credits and complete-credit scenarios is required. The precise credit allocation algorithm remains subject to WP-04E-P review. No jurisdiction-specific tax compliance is claimed without separate assessment.

### Conditional, staged and deferred elements

| Element | State |
| --- | --- |
| CUR-02 physical representation of items, tax lines and discounts | Requires separate approval |
| CUR-03 freeze boundary and writer inventory, including PT and inventory paths | Required before implementation |
| CUR-07 constraint activation and approved error surface | Staged; separate implementation authorization |
| CUR-09 inventory precision, currency and FX remediation | Deferred to a separately authorized package |
| CUR-11 JPY enforcement change | Deferred until end-to-end zero-decimal compatibility is verified; compatibility assessed first |
| CUR-12 credit-note cumulative allocation algorithm | Subject to WP-04E-P review |
| CUR-13 canonical-input transition and PI-04 reconciliation | Not authorized |
| CUR-14 physical reconciliation storage and re-drive authority | Undecided |
| CUR-15 implementation vehicle and any dependency installation | Not authorized |

### Remaining physical design questions

1. Whether invoice items, tax lines and discounts inherit currency by parent relationship only, or duplicate and enforce it.
2. The CUR-07 constraint set, the writer inventory that must conform before activation, and the approved error surface.
3. The CUR-14 reconciliation record's physical storage and its operator resolution workflow.
4. The CUR-12 credit-note cumulative allocation algorithm and residual handling.
5. The CUR-15 arithmetic implementation vehicle.
6. The CUR-13 accepted lexical forms and magnitude bounds, and their reconciliation with deferred PI-04.
7. The CUR-03 freeze boundary, which cannot be finalized until every relevant financial writer including PT and inventory is inventoried.
8. The CUR-11 JPY end-to-end verification design.

F-22 remains OPEN. F-11 remains PARTIAL and ML-08 remains unresolved. WP-04C1A remains deferred and its recorded policy decisions carry forward. F-21d, F-32, F-38 and F-46 remain OPEN, the earlier loyalty timeout remains an integrated verification concern, and pilot and production remain **NO-GO**. No finding is closed by this checkpoint. A read-only WP-04E-P bounded arithmetic plan is the recommended next step; implementation and verification require separate explicit authorization.

## WP-04C2-P1 baseline verification on 7 December 2026

Baseline verification was completed against the accepted source (policy commit `3c7a07a2…`, tree `ef5c7f56…`). No candidate code was written and no dependency was installed. [WP-04C2-P1 evidence](../wp04c2p1-baseline-20261207/README.md)

**Package identifiers.** The monetary sub-packages proposed by WP-04C2-D were written as WP-04E through WP-04I and collided with roadmap identifiers (notably WP-04E renewal and cancellation reconciliation). They are renamed **WP-04C2-P1** (exact monetary arithmetic), **WP-04C2-P2** (immutable currency representation), **WP-04C2-P3** (currency validation and enforcement), **WP-04C2-P4** (provider-specific currency and amount conversion) and **WP-04C2-P5** (historical compatibility and monetary database backstops). Roadmap identifiers WP-04C1A/B, WP-04C3, WP-04E, WP-04F1, WP-04F2 and WP-04F3 are not repurposed. Historical documents are left as written; the alias of record is [package-renaming](../wp04c2p1-baseline-20261207/raw/package-renaming.md).

**Prospective preservation baseline.** The five protected worktrees were fingerprinted with the repository's own committed recorder before the baseline work and again after cleanup; the two artifacts are byte-identical (`diff` empty), and their SHA-256 is `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` — the same digest WP-04D recorded for the artifact that could not be recovered. This reproduces the **content** of the historical claim; it does not recover the artifact and does not upgrade the historical disposition. The preservation exception and its UNVERIFIED status remain in force, and no newly generated fingerprint is substituted for historical evidence. The protected worktrees are also at the same commit identities as the committed WP-02B record.

**Measured baseline outcomes.** Immediately visible arithmetic defects are now measured rather than inferred: the two identical exact line products `1.15 × 3.50` and `2.50 × 1.61` persist as `4.02` and `4.03`; a `0.03` line at 50 % yields an applied discount of `0.02` against a billed net of `0.02`, so discount plus line exceeds the pre-discount price by one cent (recorded as C-15); ten maximum `numeric(15,2)` amounts sum to `99999999999999.91` instead of `99999999999999.90`; every non-finite or malformed input becomes `0.00`; and amounts above the column range are accepted while the helper can emit exponential notation. Three `0.05` lines at 10 % exclusive tax and the inclusive `0.05` at 18 % case **already match** CUR-12 and are preservation regressions, not defects.

**Credit notes.** The cumulative allocation algorithm proposed during WP-04C2-D is **rejected**. Its counterexample is reproducible from the application's own allocation output: four `0.01` credits on a `1.00`/`0.50` invoice each allocate `tax 0.01`, giving cumulative `0.04`/`0.04`; the cumulative target is `0.03` and the delta would be `-0.01`. R-07 remains unresolved and the allocation redesign is deferred to **WP-04F1**. WP-04C2-P1 may propose exact arithmetic inside the existing rule only.

**CUR-15.** `decimal.js` 10.6.0 was assessed from registry metadata: MIT, zero runtime dependencies, no declared engine constraint, typed, and **zero** advisories returned by the GitHub Advisory endpoint on 7 December 2026; it is **already resolved transitively** in the installed tree via `jest-environment-jsdom → jsdom`. Proposed pin `10.6.0` (exact, as directed) would be the manifest's only exact pin; `^10.6.0` would match existing style. **Version selection and installation remain unauthorized**, and release cadence is unverified.

**Verification status.** The accepted checkpoint is **not** test-green for the memberships suite: `memberships.service.spec.ts:288` still asserts `pessimistic_write` for renewal preparation while the source uses `for_no_key_update` under WP-04D IN-07. Recorded as V-01; no correction was made. Suite totals were 31 passed / 1 failed / 8 skipped suites and 430 passed / 1 failed / 183 skipped tests, the skipped set being the `RUN_DB_INTEGRATION` specs.

F-22 remains OPEN. F-11 remains PARTIAL. ML-08 unresolved. WP-04C1A deferred. F-21d, F-32, F-38 and F-46 remain OPEN. R-07 unresolved. Inventory and PT-wide monetary remediation deferred. The earlier loyalty timeout remains an integrated verification concern. Gateway expansion BLOCKED. Pilot and production remain **NO-GO**.


## WP-04C2-P1 implementation and verification on 7 December 2026

CUR-15 is realized: `decimal.js` 10.6.0 is a direct production dependency with an exact pin. Finance money arithmetic is exact decimal with an isolated 40-digit context, rounding half away from zero at declared boundaries. C-06, C-15, R-01, R-04 and R-05 are remediated in the verified local candidate; the per-line tax discipline, Model A balances, refund ceilings, credit-note per-note allocation and payment replay canonicalisation are preserved and re-verified on real PostgreSQL. R-07 remains unresolved and the credit-note allocation redesign remains deferred to WP-04F1. The compiled HTTP gate did not execute, so no gate result is claimed. Currency representation, currency enforcement, provider conversion, historical backfill and database constraint activation remain separately authorized and unstarted.

F-22 remains OPEN. F-11 remains PARTIAL. ML-08 unresolved. WP-04C1A deferred. F-21d, F-32, F-38 and F-46 remain OPEN. Pilot and production remain **NO-GO**.

## WP-04C2-P3 owner decision ratification — 7 December 2026

The owner ratified D-1 through D-5, resolving the CUR-03 freeze boundary that this register previously recorded as *"Required before implementation"*. CUR-01 through CUR-16 are unchanged; D-1..D-5 refine them for enforcement. Implementation is authorized under the gated P3 continuation.

**D-1 (PT participation) — APPROVED.** Any successfully persisted `PT_PACKAGES` row (including zero-value and historical unknown-currency packages) is applicable history. PT package creation participates in the organization-currency coordination boundary. Existing PT currency snapshots are never relabelled. No PT arithmetic, lifecycle or contract redesign.

**D-2 (Inventory participation) — APPROVED with financial boundaries.** Financially meaningful inventory history is part of the freeze; undennominated quantity-only movement is not. The exact participation is: any `INVENTORY_PURCHASE_ORDERS` row (purchase cost); any `INVENTORY_LOTS` row (valuation, `unit_cost` NOT NULL); any `INVENTORY_TRANSACTIONS` row with `unit_cost IS NOT NULL` (cost of goods). Catalog prices (`INVENTORY_ITEMS.selling_price`) are NOT history. Participating writers (`createPurchaseOrder`, `receivePurchaseOrder`, `consumeStock`) coordinate atomically. No inventory currency column, arithmetic, FX, backfill or schema change.

**D-3 (Plan/organization currency) — APPROVED.** `TENANCY_ORGANIZATIONS.currency` (S1) is the sole authoritative billing currency. New plans must match S1; existing incompatible plans are preserved without conversion, deletion or rewriting, and remain editable except that a plan's currency may not be relabelled. New financial activity (membership sale / renewal) with a known-incompatible plan/snapshot currency is refused before financial writes. Unknown historical currency is neither invented nor blanket-refused. Settlement of an existing historical invoice is never blocked. CUR-11 (JPY not removed, legacy not invalidated) preserved.

**D-4 (Draft/status history) — APPROVED.** Any persisted `FINANCE_INVOICES` row is applicable history regardless of draft/sent/settled/void/refund/zero/unknown status. A rolled-back write that persists nothing does not freeze. Same-currency submissions remain permitted. No automatic unfreeze.

**D-5 (Secondary currency / branch) — APPROVED.** S1 is the sole billing authority. `TENANCY_TENANT_SETTINGS.currency` (S2) is not a billing authority; existing S2 values are preserved without synchronisation, conversion or rewriting, and S2 is not frozen in this package. `TENANCY_BRANCH_SETTINGS.currency` is a display override, not a billing currency (CUR-08); legacy values are preserved and no independent branch billing currency is introduced. Historical reporting-currency correction and S1/S2 reconciliation are deferred to P5; no schema unification.

**Final freeze predicate (union):** any `FINANCE_INVOICES` row, any `PT_PACKAGES` row, any `INVENTORY_PURCHASE_ORDERS` row, any `INVENTORY_LOTS` row, or any `INVENTORY_TRANSACTIONS` row with `unit_cost IS NOT NULL`, scoped to the organization. Durable: no hard-delete path exists for any qualifying table (invoices void in place; plans soft-delete; org deactivation is `is_active=false`).

**Coordination (§10):** a currency change takes `FOR UPDATE` on the organization row, then counts history under the lock and refuses; every applicable first writer takes `FOR SHARE` on the organization row for its whole transaction, then resolves/validates currency under it. Organization lock is outermost, preserving the existing slot → membership → invoice-counter order; the settings change touches only the organization row, so no new deadlock is introduced. Both sides retain the lock through transaction completion.

**Currency provenance reconciliation (§6).** Membership-linked invoices resolve currency from `MEMBERSHIPS_MEMBERSHIPS.currency_at_signup` (immutable snapshot) for both the sale and the renewal — never the current `plan.currency`. `currency_at_signup` and `price_at_signup` are both snapshotted from the plan at membership creation. The earlier P3 census phrasing ("membership-linked invoice currency = plan.currency") described the upstream source of the snapshot, not the resolver; no P2 representation defect exists. The P2 census wording is corrected accordingly.

**Participating writers:** `OrganizationsService.update` (change gate, `FOR UPDATE`); `InvoicesService.persistInvoice`, `PtPackagesService.create`, `InventoryService.createPurchaseOrder`/`receivePurchaseOrder`/`consumeStock` (first writers, `FOR SHARE`); `MembershipPlansService.create`/`update` and `MembershipsService.create`/`renewOne` (compatibility under the shared lock). Shared predicate and lock live in `src/shared/currency/organization-currency.ts`.

**Verification status:** recorded separately in `docs/evidence/wp04c2p3-20261207/` (owner ratification checkpoint, implementation checkpoint, verification evidence, final preservation).

## WP-04C2-P3-V2 owner dispositions — 8 December 2026

The owner accepted the WP-04C2-P3-V1 verification report within its demonstrated
evidence boundaries. WP-04C2-P3 remains **implemented but not closed**. The two
observations recorded in `docs/evidence/wp04c2p3v1-20261208/README.md` §G and §C
are now dispositioned by the owner. Recording these dispositions changes no
source code, migration, dependency, contract, permission or HTTP gate; it is a
decision-register entry only, and it deliberately does **not** rewrite Git
history or reconstruct retrospective evidence.

**G-1 (plan currency immutability) — RESOLVED, APPROVED as the standing policy.**
The owner explicitly approves the conservative policy that an existing plan's
currency is immutable through ordinary update paths (`MembershipPlansService.update`
refuses any `currency` change that differs from the stored value). The package
therefore remains stricter than the minimum "do not silently relabel" reading of
D-3, and that stricter behaviour is now the *approved* policy rather than an
exceeded restriction. The following are preserved:

- compatible pricing updates on an existing plan remain permitted;
- unrelated non-monetary edits remain permitted, including on a
  legacy-incompatible plan;
- existing incompatible legacy plans are preserved **without** conversion,
  deletion or automatic rewriting;
- correction of an *unused* incompatible plan may use the existing supported
  replacement-plan workflows, or a separately authorized correction mechanism.

No new correction workflow is introduced in P3-V2, and none is authorized by this
entry. The disposition is subject to runtime compatibility verification of the
above behaviours against the unchanged P3 candidate.

**C (governance chronology) — ACCEPTED as a bounded, recorded exception for P3.**
Owner authorization preceded implementation, but the formal decision-register
checkpoint did not: `8589e5bd` (implementation) predates the `b958e188`
ratification-and-evidence commit that first recorded D-1..D-5 in this register.
That process-order deviation is accepted for WP-04C2-P3 only, as a bounded
exception. Git history is **not** rewritten and no retrospective evidence is
fabricated. **Standing rule for future packages:** the approved policy/design
checkpoint must be committed **before** permanent source implementation.

**Standing dispositions unchanged by this entry.** P1 and P2 bounded closure;
F-22 OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A deferred; F-21d, F-32, F-38
and F-46 OPEN; R-04 PARTIAL (assigned to P5); R-07 unresolved (assigned to
WP-04F1); PT- and inventory-wide remediation deferred; provider conversion pending
P4; historical compatibility and database backstops pending P5; external
settlement reconciliation pending WP-04C3; WP-04D historical chain of custody
UNVERIFIED; gateway expansion BLOCKED; WP-04 overall OPEN; **pilot NO-GO;
production NO-GO**.

**Verification status:** the outstanding mandatory verification inventory for
P3-V2 is recorded in `docs/evidence/wp04c2p3v2-20261208/`.


## WP-04C2-P3 bounded closure acceptance and WP-04C2-P4 authorization — 8 December 2026

The owner **accepted bounded local closure of WP-04C2-P3** (Currency Validation,
Enforcement and Organization Currency Freeze) within the evidence boundaries
recorded in `docs/evidence/wp04c2p3v2-20261208/`, and authorized
**WP-04C2-P4 — Provider-Specific Currency and Amount Conversion**. This entry
records the acceptance and the authorization; it changes no source code,
migration, dependency, contract, permission or HTTP gate.

**Accepted P3 results** (as reported in the P3-V2 package and accepted by the
owner): backend unit suite 1797 passed / 0 failed; mandatory gated integration
inventory 481 passed / 0 failed / 0 unexecuted; additional service-level
acceptance 34/34; behavioural controls C1–C6 detected and restored; compiled HTTP
gate 147 passed / 0 failed / 0 skipped; migration-loader 11/11; production
permission-catalog assertions PASS; root
typecheck, lint, contracts and backend builds PASS; all 62 accepted migrations
preserved; matching before-state, after-cleanup and post-commit protected-worktree
fingerprints. **P3 closure is application-layer closure, not database-level or
deployment acceptance.**

**G-1 and C** are accepted as **already recorded** above; they are not
re-litigated and the P3 campaign is not repeated to record this acceptance.

**OBS-1 — accepted narrowly.** A supported free membership that creates no
financial transaction may retain its existing behaviour. This does **not**
authorize incompatible invoice creation, paid renewal, financial relabelling or
subsequent incompatible monetary activity.

**OBS-2 — accepted.** The relevant coordination invariants are **freshness, lock
ordering and transaction lifetime**, not blocking alone.

**Evidence qualifications retained** (not upgraded by the acceptance): the
permission-catalog assertions were executed through a scratch harness because the
committed verifier is checkpoint-pinned, and its original assertions are
preserved; the C-15 worker-path invariants are established by the committed,
DB-gated `memberships-discount-renewal.integration.spec.ts`, with the approved
HTTP coverage substitution preserved; the 34 additional acceptance cases and the
behavioural controls have reproducible retained artifacts but are **temporary**
harnesses, not permanent regression coverage; the test-identity reconciliation
stands and overlapping executions are not double-counted. Missing evidence is
resolved through **targeted verification only**.

**P4 authorized scope.** Provider-specific currency selection and exact amount
conversion for the existing provider operations: targeted provider adapter,
payment writer and currency-source inspection; review of authoritative provider
documentation and installed SDK contracts; provider capability and exact
amount-conversion design; narrow internal provider-adapter and
financial-request-construction changes; the directly related unit, integration
and behavioural-control tests; isolated deterministic provider test doubles; owned
isolated PostgreSQL and Redis resources; complete mandatory regression and
compiled HTTP verification; local policy, design, implementation and evidence
commits.

**P4 prohibitions.** No access to real provider accounts, no real payment
credentials, no actual external financial transactions; all provider verification
uses controlled local test doubles or isolated fixtures. **No push, merge,
deployment, production access or historical financial modification.** No new
migration, no dependency change, no public contract or permission change, and no
existing HTTP gate definition may be modified. **Gateway expansion remains
BLOCKED.**

**Binding policy for P4.** CUR-01…CUR-16 and the approved P1–P3 dispositions are
unchanged. P4 implements provider currency and amount correctness only; it does
**not** complete external settlement reconciliation (WP-04C3), payment identity
redesign (WP-04C1A/B) or historical compatibility (P5).

**Process order.** The approved policy/design checkpoint is committed **before**
permanent source implementation, per the standing rule established by `C`.

**Standing dispositions unchanged.** P1, P2 and P3 bounded local closure; F-22
OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A deferred; F-21d, F-32, F-38 and
F-46 OPEN; R-04 PARTIAL (assigned to P5); R-07 unresolved (assigned to WP-04F1);
PT- and inventory-wide monetary remediation deferred; historical reporting and
database backstops pending P5; external settlement reconciliation pending
WP-04C3; WP-04D historical preservation chain of custody UNVERIFIED; gateway
expansion BLOCKED; WP-04 overall OPEN; **pilot NO-GO; production NO-GO**.

**Verification status:** recorded in `docs/evidence/wp04c2p4-20261208/`.


## WP-04C1A owner ratification, evidence correction and closure on 9 December 2026

The owner accepted the independent WP-04C1A closure review, which concluded
**CONDITIONAL ACCEPTANCE — OWNER DISPOSITION REQUIRED**, and issued six bounded decisions.
Source, test, migration and configuration changes are not authorised by this entry; the only
execution authorised was documentation correction, register recording and one bounded
documentation-only local commit.

Reviewed candidate: HEAD `a2a0fa73c62759d2ee1bc6748f6b12582d8a855c`, tree
`1dfccf79c5f9ad61b2164f687cab59dd4a0ac058`, source `06071922f3acbb8566357b78ca82addba6221b66`.

| Decision | Approved disposition |
| --- | --- |
| OD-C1A-01 | **Bounded governance exception.** The modification of `src/finance/services/payments.service.spec.ts` outside the original eight-path design allowlist is accepted as a bounded, **retrospective** exception covering only the reviewed C1A test change: two assertions updated to reflect superseding PI policy, three additional assertions strengthening regression protection, no removal, skipping or weakening of accepted coverage. This is **not** retroactive pre-authorisation and establishes **no precedent or standing permission** for future allowlist deviations. |
| OD-C1A-02 | **Evidence corrections.** The four inaccurate statements in §L of `docs/evidence/wp04c1a-20261209/README.md` are corrected: changed paths `12 paths, 4 new` → **9 paths, 5 new**; payment-identity hermetic corpus `34` → **39**; migration hermetic corpus `15` → **10**; payments-service assertions `34 → 37` → **14 → 17**. Original execution artifacts and historical anomalous runs are preserved unchanged and **no recorded test outcome is changed**. Additionally qualified: stage-level agreement (names, order, pass counts) is **not** proof of every individual test identity; migration catalogue **count** equality plus new-object definitions is **not** full catalogue-wide equivalence; test-evidence attribution to the final source is **supported but not cryptographically bound**; all four preservation artifacts are enumerated explicitly and distinguished as two C1A measurements (P-1, P-2) and two unmodified accepted P5 references (R-1, R-2); the claim that arbitrary privileged modification of identity fields necessarily fails safely is **withdrawn**; and the claim that historical replay refusal eliminates all operational or external financial risk is **withdrawn**. |
| OD-C1A-03 | **Historical payment identity.** Refusal of unverifiable historical payment replays is accepted as the intended conservative behaviour of PI-12 and PI-13 within their authorised scope. No provenance inference, historical binding fabrication, backfill, key reissuance or automatic replacement payment is authorised. **A generic 409 must not be interpreted as confirmation that a payment failed, succeeded, or belongs to a historical row.** |
| OD-C1A-04 | **T.2 release obligations.** Nine mandatory pre-deployment obligations are adopted (below). Migration 65 `down()`/reapply **can discard previously recorded operation identity and request-binding evidence**; schema rollback verification **does not** establish lossless production data rollback; no production migration rollback or deployment is authorised. A read-only operator reconciliation procedure is the retained initial design direction; a new public or internal lookup capability requires separate authorization. |
| OD-C1A-05 | **WP-04C1B is POLICY BLOCKED.** Its identifier is historically reserved (`wp04c2p1-baseline-20261207/raw/package-renaming.md:18`) but its authoritative scope, policy decisions and acceptance corpus are absent. It is **not** retired, renamed, merged, or assigned new obligations by this closure; future ownership must be explicitly decided by the owner after the Stage B review. |
| OD-C1A-06 | **Standing findings retained** in full, without downgrade or closure, and the independent review's local residual labels are namespaced `WP04C1A-RR-01…10` so they cannot be confused with campaign findings (mapping in `docs/evidence/wp04c1a-20261209/README.md` §V). |

**OD-C1A-04 mandatory pre-deployment obligations.** (1) Coordinated monetary writer rollout;
(2) retry and in-flight request drain planning; (3) historical pending-payment reconciliation;
(4) client-facing replay conflict semantics; (5) an audited, tenant-scoped operator
reconciliation procedure; (6) conflict-rate monitoring and operational alerts; (7) verification
that refused requests create no attributable payment rows or settlement events; (8) prevention
of blind retries with changed request bodies; (9) identity-preserving recovery and rollback
strategy. None is satisfied by local closure and none is discharged by a test result.


**Closure verdict recorded.** On the corrected documentation and the independent review,
**WP-04C1A — ACCEPTED / BOUNDED LOCAL CLOSURE** applies solely to the authorised Stage 1
internal identity scope (PI-01…PI-16) against source identity `06071922f3acbb8566357b78ca82addba6221b66`.
PI-14 provider-stage obligations remain **DEFERRED, not accepted as complete**; provider
request identity, provider key reservation enforcement, provider response evidence, expanded
provider acceptance, external settlement and reconciliation are not delivered. Deployment
readiness of any kind is **not** established, and OD-C1A-04 obligations remain mandatory.

**Standing dispositions unchanged.** P1, P2, P3, P4 and P5 bounded local closure retained.
F-11 **PARTIAL** with gateway settlement OPEN; F-22 **OPEN**; **O-2/R-1 OPEN and
deployment-blocking** (the worker path still re-drives pre-P4 pending non-USD rows without
comparing the outbound request to any recorded binding); R-04 residual; ML-08, D-1/D-2/D-3,
F-21d, F-32, F-38, F-46 and R-07 unchanged; permission-catalog baseline equality **OPEN**,
assigned to P0-03B3; existing `NOT VALID` constraint limitations retained; existing reporting
consumer obligations retained; WP-04D historical preservation chain of custody **UNVERIFIED**;
gateway expansion **BLOCKED**; WP-04 overall **OPEN**; **WP-04C1B POLICY BLOCKED**; **WP-04C3
NOT AUTHORIZED**; **pilot NO-GO; production NO-GO**.

**Verification status:** recorded in `docs/evidence/wp04c1a-20261209/` (evidence read, not
re-executed; the preservation recorder was not run in this activity).


## WP-04C1B owner policy ratification and frozen design checkpoint on 9 December 2026

The owner accepted the WP-04C1B v2.1 architecture direction after independent review
(**CONDITIONAL DESIGN ACCEPTANCE — TARGETED CORRECTIONS REQUIRED**) and ratified eleven policy
**principles**. These are policy with stated limitations, **not implementation authorization**.
The consolidated design, corrections, schema, state machine, implementation allowlist and frozen
acceptance specification are recorded in
[the C1B frozen design checkpoint](../wp04c1b-20261209/README.md).

| Decision | Approved policy principle (with limitation) |
| --- | --- |
| OD-C1B-01 | **Charter and ownership.** C1A owns internal payment operation identity; C1B owns durable provider operation identity, provider request consistency, dispatch authorization, transport policy, uncertainty protection and durable interaction evidence; C3 owns new external reconciliation decisions and financial convergence. C1B may preserve an existing authorized financial transition **only** when supported by definitive, attributable provider evidence, and **must not** introduce new settlement authority or silently redesign reconciliation. |
| OD-C1B-02 | **Stable provider operation identity.** The existing provider-visible idempotency key is preserved for the same provider operation; attempt number, worker generation, lease expiry, process restart and uncertain outcome never rotate it; no automatic replacement provider operation. Local tenant ownership is separated from the external provider key namespace; the stronger existing **global** local uniqueness is retained. PI-14 raw-key reservation is **partially** satisfied (a provider dispatch may use only a recorded key and must refuse a `manual`-owned key); completing it would change accepted manual payment behaviour and therefore remains **separately gated**. **PI-14 is not complete** merely because keys remain stable. |
| OD-C1B-03 | **Atomic preparation and dispatch intent.** New gateway-capable payments establish provider operation identity **atomically** with the internal creation boundary; no external dispatch before durable identity and committed intent; no database transaction or row lock across the external call. An operation with committed intent **must not** become dispatchable merely because the recorded transmission count is zero, and absence of transmission evidence is **not** proof of non-dispatch. |
| OD-C1B-04 | **Ambiguity and retry.** No automatic application-level re-drive of an ambiguous provider operation; no automatic replacement payment, key rotation or unsupported failure conclusion. Provider retention is **not** dispatch authority; lease expiry is **not** dispatch authority. For a definitive decline only existing authorized failure recording is preserved; any genuinely new provider operation requires separate explicit authority. Consequences for existing retry, renewal and dunning behaviour are recorded in the checkpoint §E.3/§F and require decision L-1. |
| OD-C1B-05 | **Public contract and uncertainty protection.** Public payment statuses remain `pending`, `succeeded`, `failed`; non-definitive provider outcomes remain `pending` with a separate **internal** provider interaction state. Approved: suppression of `PaymentFailed.v1` for non-definitive outcomes; exclusion of uncertain financial obligations from unauthorized retry, dunning and replacement collection; no false membership extension, invoice settlement or success event. Public DTO/HTTP/event schema changes require separate approval. **Unchanged schemas do not imply unchanged behaviour** — every changed behavioural contract is enumerated in the checkpoint §F.2. |

| OD-C1B-06 | **Non-terminal provider outcomes.** `processing`, `requires_action`, `requires_capture` and any other non-definitive supported provider state must not be treated as financial failure; status remains `pending`; no automatic redispatch or replacement collection; provider observations and operator visibility are preserved. Timeouts, elapsed age and unavailable evidence must not establish financial failure. Escalation and reconciliation authority remain separately gated. |
| OD-C1B-07 | **Evidence security and retention.** Approved: minimized, classified provider interaction evidence; no new indefinite raw payload retention; no PAN, CVC, secrets or unauthorized sensitive error content in new evidence or logs; provider identity preserved for the required financial-integrity lifetime; identity, observation, transport-diagnostic and audit requirements kept separate. Concrete production retention periods, reader roles and deletion obligations are **not** decided here and are not invented. **C1B-RR-02 legacy sensitive-evidence exposure remains OPEN** and is not remediated by adding new tables. No real sensitive provider data may be used in local verification. |
| OD-C1B-08 | **Writer compatibility and recovery.** Effective prevention of incompatible monetary writers is **mandatory for deployment**. Detection of unauthorized local financial state changes is **not** equivalent to preventing external dispatch; an old binary may bypass an application-only check; database constraints cannot prevent arbitrary outbound network calls. The unresolved infrastructure dependency is retained as a **deployment blocker**. Bounded local acceptance and deployment acceptance are separate gates. No production rollback, recovery, credential rotation or cutover is authorized. |
| OD-C1B-09 | **Provider configuration.** Approved: explicit provider account, environment, API version and transport-policy identity; preservation of existing provider behaviour except for explicitly approved changes; no Stripe SDK upgrade, no API-version upgrade, no credential rotation. The real configuration and module-registration paths were inspected before freezing the allowlist. Account identifiers, environment values and credentials are **not** invented here. |
| OD-C1B-10 | **Transport policy.** Preserve Stripe SDK **18.5.0**; use the existing effective API version (verified in the locked dependency as **`2025-08-27.basil`**); set `maxNetworkRetries` explicitly to **zero**; initially preserve the existing **80 000 ms** timeout; recognise the qualifying **connection-closure special retry** in the locked SDK. Application dispatch invocation, HTTP-client invocation, actual network transmission, provider-received request and external financial operation are distinct and must not be conflated. **No exactly-once transmission or exactly-once external charging is claimed.** Lease duration is selected for coordination and availability, never as the sole duplicate-dispatch prevention mechanism. |
| OD-C1B-11 | **Separate closure gates.** Distinct gates are retained for R-1 technical remediation, O-2 operational exposure closure, C1B bounded local acceptance, and deployment authorization. C1B cannot automatically close F-11, F-22 or O-2. MP-09 and its existing finding relationship remain intact. |
| OD-C1B-12 | **Dispatch capability commit validity** (accepts independent finding F-1). A successful compare-and-set statement does **not** itself authorize dispatch. The single-use dispatch capability becomes usable only after the transaction containing the CAS and required durable intent has **successfully committed and commit success has been positively established**. The capability must remain process-local and single-use, must not be reconstructed from persisted state, must not be usable before confirmed commit, must be **voided** on rollback, failed commit or **unknown commit outcome**, and must not be recreated because the recorded transmission count is zero, through lease expiry, through worker restart or through ownership-generation change. A confirmed rollback permits a fresh acquisition only through the normal authorized preparation/CAS transaction. An unknown commit outcome **does not** establish rollback: if intent actually committed and the acknowledgement was lost, the operation remains non-dispatchable and uncertain, and no original holder may dispatch. Acceptance case **K-24 (A–F)** is mandatory. |
| OD-C1B-13 | **Definitive-decline policy — Option B, immediate terminal** (resolves L-1). An **evidence-supported** definitive decline produces the existing authorized failure transition and `PaymentFailed.v1` once, atomically, with exactly one dispatch; failure-event timing and dunning eligibility may therefore change relative to the former three-attempt exhaustion model, and this change is explicitly accepted. **No** fabricated attempts, counter increments, provider responses or retry-exhaustion history; `retry_count` keeps truthful existing semantics (real dispatches only) and the single actual dispatch is documented. This policy does **not** apply to timeout, lost response, transport failure, HTTP 5xx, concurrent-key conflict, non-terminal provider status, uncertain or conflicting observations, or historical unverifiable operations, which remain conservatively uncertain. Dunning remains subject to existing authorized debt, renewal and obligation checks; an uncertain external operation must not permit collection through a different payment row against the same obligation; no automatic new provider operation, replacement payment or key rotation; **no separate decline-delay scheduler** is authorized. K-14 is frozen to this policy and the circular reference to an undecided option is removed. |
| OD-C1B-14 | **Provider configuration identity — implementation-entry decision** (resolves L-3; corrects finding F-3). *Recorded here on 10 December 2026 by Stage A.1 as a declared **reconstruction**: the Stage A amendment cited this decision in the checkpoint §I, §J row 30, §P and §K-9 but did not write its row into this ledger, leaving allowlist row 30 without a recorded authority. The text below is reconstructed from those four corroborating locations and the Stage A execution-plan summary; it is **not** a recovered original and is labelled accordingly.* Approved key names: `STRIPE_ACCOUNT_ID` (provider account identity, `acct_…`; **not** a secret) and `STRIPE_ENVIRONMENT` (`live` \| `test`; an **operator declaration** that is never inferred from an account id, key prefix or provider response). Both are **required for dispatch**. The existing `STRIPE_SECRET_KEY` remains the credential and is never logged or stored in evidence. `.env.example` is authorized for **non-secret placeholders only**, with no real identifiers. All three are read through the existing `ConfigService.get` convention; **no** new configuration path, loader, module, schema or validation framework is introduced (there is no `src/config` directory and no validation schema). A missing or invalid value makes the adapter report itself **unconfigured** and the dispatcher **refuse dispatch**; nothing throws at boot. Provider identity is part of the equivalence/evidence identity, so a configuration change cannot silently reuse an existing operation. Transport values are unchanged by this decision (SDK **18.5.0**, API version `2025-08-27.basil`, timeout **80 000 ms**, `maxNetworkRetries` explicitly **0**, existing provider-visible idempotency keys). Local tests use **synthetic** configuration and deterministic provider doubles only; deployed account, credential and environment identity remain a **release gate**. K-9 and K-23 carry the acceptance obligations. |
| OD-C1B-15 | **Lease duration** (resolves L-10 provisionally). **200 000 ms** is approved as the provisional local coordination default, represented through existing conventions (declared inside the approved dispatch service; `finance.constants.ts` remains excluded). It is a **liveness** parameter, not dispatch authority. Correctness must hold when the lease expires before the network call returns, when a second worker attempts acquisition, when a stale worker later returns evidence, and across process restart; K-7 must demonstrate safety under an **intentionally shortened** lease. No production timeout or lease optimization is claimed. |
| OD-C1B-16 | **Financial transition enforcement** (resolves F-6). Enforcement is required at **both** levels: application-level (ownership generation and conditional transition) **and** a database transition guard inside the approved additive migration. The guard must require the applicable right-class attributable provider observation and the approved operation/attempt relationship; **an attempt row alone is insufficient**. Exact ownership, state, observation and transition preconditions are specified before implementation. The existing authorized financial transition boundary and atomic outbox behaviour are preserved. Guard scope must be explicitly defined for C1B-era gateway operations, manual payments, historical gateway payments, existing webhook processing and refund-related operations, with no invented broad bypass. The **privileged-role caveat** is recorded. Database enforcement is **not** claimed to prevent an older binary from making an external provider call; effective incompatible-writer exclusion remains **deployment-blocking**. K-8 and K-20 must distinguish application enforcement, database enforcement, local detection and unverified external-dispatch prevention. |
| OD-C1B-17 | **Provenance and evidence scope** (corrects F-4/F-5). A missing provider-operation row is **not** sufficient proof that a payment is historical; classification uses **authoritative creation provenance**. An inconsistent C1B-era payment without its required provider-operation record is an **integrity anomaly**, not automatically historical and never safe to dispatch. All unverifiable cases refuse dispatch. **Transmission count is removed as an independent dispatch-authorization criterion.** The exact evidence package `docs/evidence/wp04c1b-20261209/` is authorized for new raw artifacts, verification ledgers and the implementation acceptance record **only**; frozen design history and existing accepted raw artifacts are preserved; no wildcard access to other evidence packages. |
| OD-C1B-18 | **Exhaustive database guard population** (resolves independent finding A-1; supersedes the design expression of OD-C1B-16 in checkpoint §H.1/§H.2). The guard scope is one **exhaustive, mutually exclusive population matrix** evaluated in a fixed order, defined normatively in checkpoint §Q: **P0** invalid evidence version; **P1** manual; **P2** historical (`interaction_evidence_version IS NULL`); **P3** participating and consistent; **P4** participating with required evidence **missing** (version = 1, no `B` row); **P5** participating with evidence **present but inconsistent**. The guard **population** is every non-manual payment with `interaction_evidence_version = 1` — P3 ∪ P4 ∪ P5 — **regardless of whether the `B` row exists**, so that *a participating payment cannot escape enforcement because its required binding is missing*. P1 and P2 are **outside** the guard and must remain able to complete their existing accepted transitions; they are never locked out. §H.1 and §H.2 are reconciled to this matrix and the earlier "gateway-capable" population predicate is **withdrawn** as under-specified. Permitted and prohibited transitions, application and database obligations, compatibility exceptions and escalation outcomes are specified in §Q. K-8, K-15 and K-20 are **re-derived** from the matrix; the earlier K-15 wording is superseded. This decision may require changes to existing integration suites that create payments directly; the exact set is enumerable only from B0 evidence and is reported as **REQ-1**, **not activated**. |
| OD-C1B-19 | **Manual payment exclusion** (resolves independent finding A-2). The `integrity_anomaly` class must not capture legitimate manual payments. The exclusion uses the **existing authoritative operation-kind semantics**, inspected before this decision: `PAYMENT_OPERATION_KIND = { unknown, manual, renewal }` with **no** `gateway` member, and the existing predicate `isChargeableOperationKind(kind) = kind !== MANUAL` (`src/finance/payment-identity.ts:286–288`), whose docblock already states that a manual recording "must never be handed to a provider". "Gateway-capable" is hereby **defined as exactly that predicate** and must be cited by name wherever the classification is specified. Manual payments are additionally **doubly** excluded: they are written `status = succeeded` at creation (`payments.service.ts:241`), so they never cross the guarded transition at all. **All accepted WP-04B manual-payment behaviour is preserved unchanged**, including replay refusal, key ownership and `POST /v1/invoices/{id}/payments` semantics. K-25 adds explicit **positive and negative** cases, including manual payments **created after migration 66**. |
| OD-C1B-20 | **Interrupted historical renewal** (resolves independent finding A-3). The previously unlisted behaviour is documented normatively in checkpoint §R: `memberships.service.ts:584–595` adopts an existing payment by `(organization_id, idempotency_key = membership-renewal:<membership>:<renewal_date>)`, explicitly including rows classified `unknown`, because *"refusing would strand a legitimate interrupted historical cycle"*; the adopted row is dispatched at `:638–642`. Under C1B such a row is **P2 historical** and dispatch is **refused**. Therefore: (a) automatic re-dispatch of an unevidenced historical operation with uncertain external settlement is **NOT authorized** — refusal is the conservative and correct outcome; (b) a **defined outcome is required** and is specified for membership extension, dunning, payment status, invoice state, `retry_count` and operational visibility; (c) **no** successful settlement, provider certainty, attempt row, counter increment or success event is fabricated. Recorded consequences: no membership extension; `pending` retained; the invoice remains outstanding; `retry_count` unchanged at its real value; **the retry worker must not re-select the row on every scan** (provenance-based exclusion, not state-based — §F.2 row 1); and dunning escalation **cannot** fire, because `DUNNING_ESCALATED` is hard-predicated on `status = failed` **and** `retry_count >= PAYMENT_RETRY_DEFAULTS.MAX_ATTEMPTS (3)`. **No safe escalation path exists inside the authorized implementation boundary**: all three candidate paths need authority this stage does not hold (an operator surface is L-6 with no allowlisted path; a truthful escalation event needs a new versioned contract and `packages/contracts/**` is excluded; a terminal transition would fabricate an outcome). This is reported as **blocker B-1** and is not invented around — see §R.5. **O-2 remains OPEN and deployment-blocking.** F.2 gains row **13**; K-26 carries the acceptance criteria. |
| OD-C1B-21 | **Baseline equality versus post-change regression** (resolves independent finding A-4). K-21 is **split** into two distinct requirements. **K-21.A (B0, pre-change)** establishes the accepted corpus **by identity and outcome** at the unchanged source identity: 1,968 hermetic passed and 548 skipped, 548 gated passed across the 23 accepted stages, 34 P3 service-level passed, 147 compiled HTTP definitions, and 65 migrations executed and hash-unchanged. **K-21.B (post-implementation)** requires that **no pre-existing test identity is lost, skipped or weakened without explicit recorded owner approval**, and that **every** new or intentionally changed test is reconciled **by identity** with a stated reason. Unchanged aggregate counts are **NOT** required once authorized acceptance tests are added — demanding them was the defect. Every approved expectation change is enumerated in the checkpoint amendment ledger (§X.3). |
| OD-C1B-22 | **Missing 34-case P3 harness** (resolves the second part of independent finding A-4). Fresh execution of the 34-case P3 service-level harness **remains an acceptance requirement**; historical results alone satisfy neither B0 nor post-change acceptance. Inspected identities: the recorded file hash is `4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070` (`raw/p3v2-harness-identity.txt`), and the archived text at `docs/evidence/wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt` **hashes to exactly that value**, so hash-verified restoration is viable. Required location: `src/finance/services/p3v2-acceptance.integration.spec.ts`. Prerequisites: an owned isolated PostgreSQL instance, `RUN_DB_INTEGRATION` set, and `jest --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts`, expecting **34 passed, EXIT 0**. Restoration touches an **out-of-allowlist source path** and therefore requires explicit authorization, reported as **REQ-3** with two mutually exclusive options (§J.4) — **not activated**, and **nothing is restored or executed** during Stage A.1. |
| OD-C1B-23 | **Authoritative participation provenance** (resolves independent findings IR-01 and A-6/A-7). `DEFAULT 1` is **NOT** proof of C1B-aware writer identity and must never be described as such: a column default records only *"the INSERT omitted this column and occurred after migration 66"*, and it is applied equally to participating writers, non-participating writers, seeds and ad-hoc SQL. The **operative participation provenance is the existence of the provider-operation (`B`) row written in the same transaction as the payment row** — explicit, transactional and decidable. `FINANCE_PAYMENTS.interaction_evidence_version` is hereby re-scoped to a **schema-era marker only**. The five required classes are distinguished normatively in §Q: pre-migration historical rows (**P2**), post-migration non-participating rows (**P4**, named `unevidenced_post_scaffold`), valid participating operations (**P3**), participating operations missing required evidence (**P4**), and invalid or inconsistent evidence (**P0**/**P5**). Dispatch authorization derives **only** from provenance class plus a confirmed-commit capability — **never** from attempt counts, timestamps, lease expiry, restart, ownership generation alone, or the absence of an error. Alarm semantics are resolved: **only P0 and P5 alarm**; **P4 does not alarm**, because it is not attributable to a defect. The undefined identifier `evidence_created_by_version` is **erased as an erratum**; `interaction_evidence_version` is the single version identifier. If the owner later requires P4 to be *attributable* rather than merely *refused*, the smallest justified amendment is reported as **REQ-2** (`src/finance/entities/payment.entity.ts`), **not activated**. |
| OD-C1B-24 | **Mixed-fleet deployment and writer exclusion** (resolves the second part of independent finding A-8; supersedes the §H.3 bypass claim). Mixed-fleet safety is **NOT assumed**. Supported, prohibited and unresolved deployment sequences are specified in §S. Because the OD-C1B-18 guard is **fail-closed**, a payment created by a non-participating writer is **P4** and its local terminal transition is **rejected** — so migration 66 is **not deployable** to any environment in which a non-participating writer can still create or settle payments. **Production writer exclusion and validated deployment ordering are mandatory before enforcement is activated in production**, and are recorded as an explicit gate-4 obligation. **L-5 and O-2 are retained as deployment-blocking.** No external-provider prevention is inferred from any local database guarantee; a database guard cannot stop an outbound call. K-29 (governance case) records the obligation. |
| OD-C1B-25 | **Database trust boundary** (resolves independent findings IR-02 and A-8). §H.3 is corrected to distinguish five separate levels that must never be conflated: **application authorization**, **database protocol enforcement**, **transactional consistency**, **database role and privilege limits**, and **external provider behaviour**. A transaction-local setting is **NOT** an independent authentication of ownership: `set_config('c1b.ownership_generation', …, true)` is written *by the mutating transaction itself*, and any session able to read `B.ownership_generation` can set a matching value, so the guard enforces **protocol conformance** — genuinely useful against non-participating writers, but proving nothing about a participating one. The reported default application-role configuration is documented explicitly — `.env.example:24` sets `DB_USERNAME=postgres` and `src/app.module.ts:155` defaults to the same value, so the default deployment connects the application as the table owner, which can disable the trigger — together with its implications. **Production role separation, least privilege and independent deployment verification are required** before the guard carries operational weight. **P0-03B3 and all associated owner gates are retained.** |
| OD-C1B-26 | **Dual preservation controls** (resolves independent finding IR-04). The original accepted preservation recorder, its **protected-worktree scope** and its historical reference `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` are **retained unchanged**; that recorder is **not replaced, modified or executed** in this stage. A **separate campaign-specific integrity manifest** is specified in §U, covering the expected campaign source identity, all 65 published migration hashes, dependency manifests and lockfile, contract surface, protected paths and the authorized change set. Unrelated drift in worktrees outside campaign scope is **reported, never silently normalized**. Historical preservation evidence is labelled historical and is **never** presented as a fresh measurement. K-31 records the conformance obligation. |
| OD-C1B-27 | **Execution governance** (resolves independent findings IR-03, IR-05 and A-12). The following figures are **corrected and normative**, and the earlier "~2.7 spec files per minute ⇒ ≈60 minutes" statement is **withdrawn as an arithmetic error** (a unit inversion plus a 4-file denominator error): hermetic spec files **155** (192 `*.spec.ts` − 33 `integration.spec.ts` − 4 Playwright e2e, subject to identity reconciliation); completed files in the recorded partial run **7**; observed elapsed **≈19 minutes**; observed throughput **≈0.368 files/minute**; observed time per file **≈2.71 minutes**; arithmetic extrapolation **≈7 hours** for 155 files. The extrapolation is a **planning estimate, NOT a validated execution duration**, and must not be quoted as a measured expectation. A durable, **resumable** execution ledger is specified in §V with explicit identities, environment fingerprints, resource ownership, outcomes and stop conditions. **No partial execution may be represented as complete acceptance.** |
| OD-C1B-28 | **Database guard population — resolves H1** (authoritative; supersedes the population wording of OD-C1B-18). The normative guard population for the six existing classes is **`P0 ∪ P3 ∪ P4 ∪ P5`**, which for ordinary classification is **every non-manual payment whose `interaction_evidence_version` is NOT NULL** — equivalently, non-manual **minus `P2`**. **`P0` must not escape enforcement merely because its version is not 1**; the earlier `P3 ∪ P4 ∪ P5` formulation in §H.1 was wrong and is withdrawn. Every normative reference is reconciled by Stage A.2: §H.1, §H.2, §Q.1, §Q.4, §Q.7, §X.3, K-8, K-15, K-20, K-27, K-28. **Inconsistent combinations** of operation kind, retained version marker and unexpected binding evidence are **dispositioned explicitly in §Q.7**; none is asserted impossible unless an enforceable invariant is named, and the only invariant that is named is the one OD-C1B-29 requires (evidence-lifecycle protection) plus the classification-field immutability required here. **Unauthorized changes to classification fields are rejected**, so applicable enforcement cannot be escaped by reclassifying a row: `operation_kind`, `interaction_evidence_version`, `idempotency_key` and `organization_id` are immutable after insert on every row in the guard population, enforced in the database, and verified read-only that nothing in the current source mutates them (so the invariant breaks no accepted behaviour). K-27 is corrected to enumerate **exactly the six populations `P0`…`P5`**, counting P0 once. **Accepted WP-04B manual-payment behaviour and legitimate historical (`P2`) compatibility are preserved unchanged.** |
| OD-C1B-29 | **Missing evidence, provenance and retention — resolves H2** (authoritative; supersedes the alarm semantics of OD-C1B-17 and OD-C1B-23 **only** as to the missing-binding case, and to that extent only). A `version = 1` payment without its required binding is an **ambiguous missing-evidence condition**, not a verified historical record and not an established corruption. It **must** remain non-dispatchable, **must** reject unauthorized terminal transitions, **must** be **detectable**, **must never** be silently treated as verified historical evidence, and **must never** be definitively attributed to a particular writer without supporting evidence. **P4 detection is now mandatory** (it was previously silenced); its signal must accurately represent **missing evidence** and must **distinguish uncertainty (`missing_evidence`) from positively established corruption (`inconsistent_provenance`, `invalid_version`)** — three distinct signal classes, never merged. **No claim is made** that the database default, `B` existence alone, attempt count, ownership generation, lease expiry or process restart proves writer identity. Database-level protection against inappropriate **deletion or mutation** of required binding evidence during its protected lifecycle is required (§Q.8) and is reconciled with **L-4**: the protection is a **referential-lifecycle invariant scoped to the parent payment's existence**, **not** a retention period; **no retention policy is invented**, **no indefinite retention of sensitive evidence is established**, and L-4 remains **open**. Required behaviour is specified for **writer omission**, **incomplete evidence**, **inappropriate evidence deletion** and **inconsistent provenance**. Acceptance is extended by **K-15 (re-derived), K-33 and K-34**. **Neither deletion protection nor detection establishes authoritative writer attribution**: the exact unresolved limitation is that a `P4` row produced by a defective *participating* writer remains **indistinguishable** from one produced by a *non-participating* writer, and detection makes that condition **visible, not attributed**. **REQ-2 is NOT approved as a standalone attribution solution** and is recorded as withdrawn in that role. |
| OD-C1B-30 | **Mandatory detective control — resolves H3** (authoritative). **K-8(c) remains a mandatory local acceptance case and is NOT descoped.** The previously unavailable control is now authorized as a future implementation path: **`src/finance/services/provider-invariant-detector.service.ts`**, making the implementation allowlist **exactly 32 rows** — the existing 31 plus this detector. **Existing module-registration authorization (row 29, `finance.module.ts`) is reused; no additional non-test path is created.** **No detector code may be written during Stage A.2.** Required design is specified in **§Y**: input population, detection conditions per signal class, tenant boundary, truthful output semantics, execution entry point and verification requirements. The detector **must not** dispatch payments, fabricate financial outcomes, expose sensitive provider evidence, or alter payment state. **Detection must not rely solely on an error or audit record that disappears when the rejected transaction rolls back** — a rejected `P4` transition leaves no durable trace, so the only sound basis is a **read-only scan of committed state**. **K-8(c) has a feasible authorized test location**: the detector's database-truth assertions may be verified inside allowlisted row 10 (`provider-dispatch.integration.spec.ts`, real PostgreSQL). A dedicated unit spec is **desirable** and is reported as **REQ-4** — `src/finance/services/provider-invariant-detector.service.spec.ts` — **NOT activated**; no further test path is required to satisfy K-8(c). **B-2 remains local-acceptance blocking until the detector is implemented and verified.** |
| OD-C1B-31 | **Reconstructed configuration decision — ratification** (authoritative). The reconstructed **OD-C1B-14** row is **ratified**, having been checked for fidelity against the historical authorization before ratification. Fidelity basis: the reconstructed wording draws every element from four corroborating committed locations (§I, §J row 30, §K-9, §P) plus the Stage A execution-plan summary, and **adds no obligation that those locations do not already state**. The one element that is *restated rather than newly decided* is the unchanged transport profile (SDK 18.5.0 / API `2025-08-27.basil` / timeout 80 000 ms / `maxNetworkRetries` 0), which is **OD-C1B-10's existing decision cited, not a new one** — recorded here so the ratification cannot be read as expanding authority. **The reconstruction label and the W-9 disclosure are preserved**: the row remains identified as a declared reconstruction and is **not** represented as a recovered original row. The approved provider-identity configuration (`STRIPE_ACCOUNT_ID`, `STRIPE_ENVIRONMENT`), the **fail-closed** dispatch behaviour when configuration is missing or invalid, and the configuration-path authorization (existing `ConfigService.get`, `.env.example` non-secret placeholders only) are preserved unchanged. **No material excess over the historical authorization was found; nothing required stopping.** |






### Decision precedence — explicit, in the authoritative ledger

Later decisions supersede earlier ones **only where a row says so explicitly**. Where no supersession is
stated, the earlier decision remains in force. This rule is recorded here so that no reader has to infer
precedence from chronology or from a design section.

| Superseding row | Supersedes | Extent |
| --- | --- | --- |
| **OD-C1B-28** | **OD-C1B-18** | the **guard population wording** only (`P3 ∪ P4 ∪ P5` → `P0 ∪ P3 ∪ P4 ∪ P5`). OD-18's population *concept*, its manual/historical exclusions and its re-derivation duty remain in force |
| **OD-C1B-29** | **OD-C1B-17** | the **alarm semantics for the missing-binding case** only. OD-17's other clauses — missing `B` is never proof of "historical", all unverifiable cases refuse dispatch, transmission count is not an authorization criterion — remain in force |
| **OD-C1B-29** | **OD-C1B-23** | the **"P4 does not alarm"** clause only. OD-23's substance remains in force: `DEFAULT 1` is not writer provenance, participation provenance is the `B` row, `evidence_created_by_version` stays erased, and dispatch authorization never derives from counts, timestamps, generation or restart |
| **OD-C1B-30** | the **Stage A.1 consequence** recorded in §R.6 that B-2 "does not block bounded local acceptance" | that consequence only. The §H control-2 requirement was never withdrawn |
| **OD-C1B-31** | the **provisional status** of the OD-C1B-14 reconstruction | ratification of wording only; the reconstruction label and W-9 stay |
| **OD-C1B-32** | **OD-C1B-18/23/28** | Executable version semantics, ordinary insert boundary, fixture assumptions and exact all-row immutability scope only. The six classes, manual/historical compatibility and participation/capability policy remain. |
| **OD-C1B-33** | **OD-C1B-16/17/29** | Binding completeness and the design of protected parent/child evidence removal only. P4 non-attribution, the distinct original signals, observed settlement requirements and L-4 remain. |
| **OD-C1B-34** | **OD-C1B-30** | Complete the detector contract and mandatory acceptance assertions for broken required operation linkage. Path authority, tenant restrictions and B-2 remain. |
| **OD-C1B-35** | **OD-C1B-21/22/26/27 and the Stage A.2 R3-A procedure** | Correct the live B0 identity/inventory latch and spell out the unchanged harness prerequisites. Preserve the serial corpus, preservation controls and separate authorities. |
| **OD-C1B-36** | **OD-C1B-32, solely for ordinary insertion scope** | The version-1 insert check now also requires pending initial status. The classification, version, immutability and settled manual/historical and subsequent-transition rules retain their prior scope. |
| **OD-C1B-37** | **OD-C1B-36, SQLSTATE wording only** | `23514` applies to violations the initial-state database guard evaluates and rejects. Pre-guard PostgreSQL validation retains its native SQLSTATE. The pending/version-1 invariant, rejection and persisted-state requirements are unchanged. |
| **OD-C1B-38** | **K-12, contradictory invocation-count wording only** | Zero total dispatch and HTTP-client invocations apply to the failed holder at the pre-dispatch intent commit. After a recorded response, count the true pre-fault invocation and require zero additional invocations after fault or restart. OD-C1B-12, K-3, K-24 A–F and the existing settlement and retry rules remain in force. |
| **OD-C1B-39** | **OD-C1B-05 and §F.2, new renewal creation with missing or invalid provider account or environment only** | Authorize deferral of the new renewal write and preservation of the due cycle in that condition. OD-C1B-03 atomic preparation, §§C.1/Q.8 immutable binding, OD-C1B-38 and existing gateway-availability and existing-payment rules retain their scope. |
| **OD-C1B-40** | **OD-C1B-05 and §§E.3/F.2, only new automatic renewal preparation without an eligible saved default payment method** | Defer before any financial preparation commits. Retain existing method selection and K-4 immutable request equivalence. No fallback method or binding backfill. |
| **OD-C1B-41** | **OD-C1B-05 and §§E.3/F.2, only new automatic renewal preparation with a provider-ineligible invoice amount or currency** | Defer before any financial preparation commits, using the existing provider request validator and existing money and currency rules. Zero-value fulfilment requires a separate owner decision before relevant production behaviour is accepted. OD-C1B-39 and OD-C1B-40 retain their scope. |
| **OD-C1B-42** | **§§F.2–F.4, automatic expiry ordering for otherwise eligible, unconsumed automatic renewal cycles only** | Preserve the ordinary renewal preparation opportunity through deferral, recovery, rollback, bounded selection and restart, based on existing committed state. OD-C1B-39 through 41, financial safeguards, existing access checks and expiry outside this boundary retain their scope. |
| **OD-C1B-43** | **The 32-row limit in §J, solely for the webhook intake service** | Append row 33 for authenticated content-conflict detection already required by §G.2. K-17 uses existing test row 25 for both receipt orderings. OD-C1B-01–42 and the other authorized paths retain their scope. |

### Additional owner dispositions recorded by Stage A.2

**B-1 / L-11 — interim interrupted renewal, bounded local acceptance only.** The owner **accepts** the
explicitly documented interim condition: the payment **remains `pending`**; there is **no uncertain
automatic redispatch**; there is **no fabricated terminal failure or provider outcome**; there is **no
fabricated escalation event**; there is **no membership extension without confirmed settlement**; and
there is **no repeated retry selection**. **Operational recovery remains unresolved.** This is **not**
production acceptance: **B-1, L-11 and O-2 remain deployment-blocking** until a truthful, independently
verified reconciliation or escalation route exists.

**REQ-1 — integration-test scope.** **No claim is made** that a B0 run against **migration 65** can
determine which tests fail once **migration 66** is applied. **Static inspection may narrow the
candidate set**; **definitive impact enumeration requires separately authorized candidate execution with
migration 66 applied.** Any additional test modification must be **individually justified and
authorized**, and **no unrelated assertion may be weakened and no expected outcome silently changed.**

**REQ-2 — closed in its proposed role.** `src/finance/entities/payment.entity.ts` is **NOT approved as a
standalone attribution solution**: a writer-set marker is omitted by the same defect it aims to detect
and does nothing about evidence deletion. Any future proposal must come with the detection and
lifecycle-protection duties OD-C1B-29 imposes.

**REQ-3 — method selected: R3-A.** Temporary, hash-verified restoration; **not** a permanent allowlist
row. Required SHA-256
`4567a699b986ce6c964c7e582e0c17610c812396789419b9b08dde8bb1018070`; temporary path
`src/finance/services/p3v2-acceptance.integration.spec.ts`; archive
`docs/evidence/wp04c2p3v2-20261208/raw/p3v2-acceptance.integration.spec.ts.txt`. **Both fresh 34-case
executions remain required** (pre-change B0 and post-change acceptance), each separately authorized,
each with hash verification before execution, cleanup after, and identity reconciliation. **The harness
must remain unchanged.** Method selection **does not authorize restoration or execution during
Stage A.2.** Procedure: checkpoint §V.2 item 4 and **§V.5**.


transport attempts was **wrong** and is withdrawn: with `maxNetworkRetries = 0` the locked SDK
stops at the retry-limit check **before** its status-code branches, so an ordinary 500/409/503
produces **one** HTTP-client invocation, while a qualifying initial connection-closure failure can
produce at most two. No retry behaviour was added to satisfy the mistaken test.

**Remaining decisions are classified in the checkpoint §L** (A blocks local design, B blocks local
acceptance, C blocks deployment, D future work). **L-1, L-3 and L-10 are now resolved** by
OD-C1B-13, OD-C1B-14 and OD-C1B-15; the earlier claim that "no item is classified A" was wrong for
L-1 and L-3, which blocked implementation entry, and both are closed above. **Amended 10 December
2026 (Stage A.1):** eight items remain — L-2, L-4, L-5, L-6, L-7, L-8, L-9 and the new **L-11**
(escalation and operational-visibility route for interrupted historical renewals, OD-C1B-20, blocker
B-1). That is **five future work (D)** and **three deployment-only (C)**: L-5, L-9 and L-11. The
earlier wording "four future work (D) … two deployment-only (C)" was an arithmetic error and is
withdrawn. **No item remains class A or class B.**

**Standing dispositions updated on 9 December 2026 (Stage A).** WP-04C1A ACCEPTED / BOUNDED LOCAL
CLOSURE (not reopened); **WP-04C1B conditionally authorized for bounded local implementation only
after Stage A** — the independent review returned HOLD on six narrow conditions (F-1…F-6), all six
are closed by OD-C1B-12…17, and the implementation allowlist plus K-1…K-24 are frozen; WP-04C3 NOT
AUTHORIZED; WP-04 OPEN; F-11 PARTIAL; F-22 OPEN; **R-1 open pending independent technical evidence
acceptance**; **O-2 OPEN and deployment-blocking**; PI-14 deferred raw-key reservation retained;
`C1B-RR-02` legacy sensitive-evidence exposure retained; all other standing findings and residual
obligations unchanged; gateway expansion BLOCKED; pilot NO-GO; production NO-GO.

**Verification status:** documentation only in Stage A; no test, build, migration, container,
database, provider API or preservation recorder was executed during the amendment. **No local
verification result establishes production provider assurance or exactly-once external charging.**

---

## WP-04C1B Stage A.1 — corrective architecture amendment, 10 December 2026

**Trigger.** The Stage A-R independent architecture acceptance review returned **HOLD — Stage A not
accepted as complete**, confirming 4 of 6 conditions closed (C-1, C-2, C-3, C-6) and 4 of 6 findings
closed (F-1, F-2, F-3, F-5), with **C-4 and C-5 open** and **F-4 and F-6 open**. The HOLD is
accepted without dispute.

**Recorded defects in this ledger, disclosed rather than quietly repaired.**

| # | Defect | Disposition |
| --- | --- | --- |
| E-1 | **OD-C1B-14 had no table row.** The Stage A commit and the checkpoint (§I, §J row 30, §P, §K-9) all cite it, and allowlist row 30 depends on it, but the decision itself was never written here (16 rows for 17 decisions). The Stage A-R review verified that OD-C1B-01…11 were unaltered but **did not** verify that all of 01…17 were present; that was a gap in the Stage A-R review, stated here plainly. | Row added as a **declared reconstruction** from the four corroborating locations, labelled as such. Not presented as a recovered original. |
| E-2 | §L narrative said "four future work (D) … two deployment-only (C)" while seven items remained with five class D. | Corrected above; the arithmetic is now stated explicitly. |

**Decisions recorded by this amendment:** OD-C1B-18 (exhaustive guard population), OD-C1B-19 (manual
payment exclusion), OD-C1B-20 (interrupted historical renewal), OD-C1B-21 (baseline equality versus
post-change regression), OD-C1B-22 (missing 34-case P3 harness), OD-C1B-23 (authoritative
participation provenance), OD-C1B-24 (mixed-fleet deployment and writer exclusion), OD-C1B-25
(database trust boundary), OD-C1B-26 (dual preservation controls), OD-C1B-27 (execution governance).
**OD-C1B-01…17 rows are unchanged by this amendment** and remain verbatim.

**Requests reported and NOT activated** (each requires separate owner authorization):
**REQ-1** integration-suite expansion implied by the fail-closed guard population (exact set
enumerable only from B0 evidence); **REQ-2** `src/finance/entities/payment.entity.ts` if P4/`unevidenced_post_scaffold`
attribution is required; **REQ-3** the P3 harness restoration path (two mutually exclusive options).

**Standing dispositions superseded on 10 December 2026 (Stage A.1).** The paragraph beginning
"Standing dispositions updated on 9 December 2026 (Stage A)" above is **replaced** by: WP-04C1A
ACCEPTED / BOUNDED LOCAL CLOSURE (not reopened); **WP-04C1B DESIGN AMENDED TWICE, HOLD-WITHDRAWN
PENDING INDEPENDENT RE-ACCEPTANCE — NOT AUTHORIZED FOR IMPLEMENTATION**; Stage A.1 completion is
**not** independent acceptance and a **Stage A.1-R independent review** is required before any
further authorization; **Stage B0, B1 and B2 are NOT authorized**; WP-04C3 NOT AUTHORIZED; WP-04
OPEN; WP-04C1B OPEN; F-11 PARTIAL; F-22 OPEN; **R-1 open**; **O-2 OPEN and deployment-blocking**;
L-5 and L-9 deployment-blocking; L-11 newly recorded as deployment-blocking; PI-14 deferred raw-key
reservation retained; `C1B-RR-02` legacy sensitive-evidence exposure retained; all other standing
findings and residual obligations unchanged; gateway expansion BLOCKED; pilot NO-GO; production
NO-GO.

**Verification status:** documentation only in Stage A.1; no test, build, migration, container,
database, provider API, harness restoration or preservation recorder was executed. The two untracked
raw evidence ledgers were preserved **byte-for-byte** and their inaccuracies recorded as errata in
the checkpoint §W rather than rewritten.

---

## WP-04C1B Stage A.2 — targeted final corrective amendment, 10 December 2026

**Trigger.** The **Stage A.1-R** independent review returned **HOLD** with three confirmed blockers:
**H1** (guard population contradiction), **H2** (missing-evidence attribution and the OD-17/OD-23
alarm conflict), **H3** (a frozen local acceptance case requiring a control with no authorized path).
The HOLD is accepted without dispute.

**Decisions recorded:** **OD-C1B-28** (guard population `P0 ∪ P3 ∪ P4 ∪ P5`, classification-field
immutability, inconsistent-combination dispositions), **OD-C1B-29** (missing evidence as an ambiguous
condition, mandatory `P4` detection with three distinct signal classes, evidence-lifecycle protection
reconciled with L-4, explicit non-attribution limitation), **OD-C1B-30** (mandatory detective control,
allowlist to **exactly 32 rows**, no code in this stage), **OD-C1B-31** (ratification of the
reconstructed OD-C1B-14 wording with its reconstruction label preserved).

**Precedence is now recorded in this ledger** (see *Decision precedence* above), so no reader has to
infer supersession from chronology or from a design section.

**Additional dispositions:** B-1/L-11 interim condition accepted **for bounded local acceptance only**
(operational recovery unresolved; B-1/L-11/O-2 remain deployment-blocking); REQ-1 evidence-source claim
corrected (migration-65 B0 cannot enumerate migration-66 impact); REQ-2 **closed** as a standalone
attribution solution; REQ-3 **method selected R3-A** (temporary hash-verified restoration, both fresh
executions required, nothing authorized in this stage).

**Stage A.2 does not change any obligation.** L-4 remains **open** — the §Q.8 protection is a
lifecycle/referential invariant, not a retention policy. R-1, O-2, L-5, L-9, L-11, PI-14, `C1B-RR-02`,
F-11, F-22 and P0-03B3 obligations are preserved unchanged. WP-04C1B **OPEN**; WP-04 **OPEN**;
WP-04C3 **NOT AUTHORIZED**; gateway expansion **BLOCKED**; pilot **NO-GO**; production **NO-GO**.

**Verification status:** documentation only. No test, build, migration, container, database, provider
API, harness restoration, detector code or preservation recorder was executed. The two untracked raw
evidence ledgers remain **byte-for-byte** identical (`e752c819…f4110f`, `35188dac…a0e3243e`).

## WP-04C1B Stage A.3 semantic correction on 10 December 2026

The owner accepts the Stage A.2-R HOLD and authorizes the four named documentation amendments and
one local documentation commit. OD-C1B-01…31 rows are preserved verbatim. The precedence table
above specifies the narrow scope of the following authoritative decisions.

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-32 | **H1, null-safe classifier and ordinary insertion.** Use the explicit non-null and not-equal-to-1 predicate for P0. Migration 66 adds the nullable column without backfill, then atomically installs the default and required version-1 insert guard before releasing the payment-table write lock. Explicit NULL and unsupported versions on ordinary new non-manual rows are rejected. Existing P2 and accepted manual P1 remain compatible. Defaulted non-participating inserts may be P4 and cannot dispatch or settle. All payment rows reject actual changes to kind, version, key and tenant independently of the status guard. Same-value and permitted business writes remain. §§Q.1/Q.7 and K-27/K-28/K-34 govern ordinary and separate defensive candidate fixtures. |
| OD-C1B-33 | **H2, common binding and referential lifecycle.** §Q.8 is authoritative for classification, guard and detector. Require one candidate in total and matching immutable payment, tenant, key, valid account and environment against the frozen bound pair. Preserve request equivalence and the dispatch capability rules. Evidence deletion is refused while the payment exists. Only for a separately authorized isolated synthetic fixture with no blocking references, defer the new named NO ACTION edges in one transaction, delete the payment then D/C/B, and force verification before commit. Existing refund NO ACTION remains immediate. K-33 requires exact failed and successful persisted-state assertions. L-4 stays open and P4 remains unattributed under O-2. |
| OD-C1B-34 | **H3, missing required operation linkage.** The mandatory committed-state detector returns `missing_operation_link` for a materialized D without a valid same-tenant required B link. An intentionally unmatched webhook stays outside D. Preserve all other distinct signals, truthful identifiers-only scoped output, and the read-only/no-dispatch/no-mutation boundary. K-8(c), K-18 and K-35 require ordinary FK rejection and independent defensive committed-state assertions in existing paths. B-2 remains local-acceptance blocking until implemented and proven. |
| OD-C1B-35 | **H4, B0 execution-entry identity.** The owner-issued future B0 authorization supplies the independently accepted documentation HEAD and tree and permits only the defined baseline. §U reconciles the unchanged 61-entry manifest and four additional historical migration blobs, with artifact gaps separately classified. Use the actual top-level loader scope and exact 65 filename/hash pairs. §V retains the accepted serial corpus, both preservation controls and R3-A. The unchanged harness requires owned loopback PostgreSQL at the exact database name `gym_test_p3v2_accept`, historical gating and 34 named cases per separately authorized run. |

Stage A.3 used static inspection and hash comparison. The correction awaits a focused independent
Stage A.3-R on H1–H4. No implementation or execution authority derives from this amendment.

## WP-04C1B Stage A.4 initial payment-state correction on 10 December 2026

The owner accepts the HOLD from the Stage A.3 amendment author's read-only self-review and
authorizes a surgical documentation correction.

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-36 | **Initial payment-state integrity.** Ordinary new non-manual payments begin pending. The application explicitly assigns pending and rejects invalid initial status before writes or aborts the creation transaction. The database rejects `NEW.status IS DISTINCT FROM 'pending'` with `23514`, regardless of any binding evidence, alongside OD-C1B-32's version-1 requirement. Terminal, NULL and other invalid initial statuses are refused. The default may fill an omitted status and is not the enforcement mechanism. Rejected creation leaves no payment, related financial change or change in paid totals. Manual P1 continues to be created succeeded through its existing path. Existing historical P2 compatibility and later evidence-guarded settlement are preserved. §§Q.1/Q.4 and H.1 govern. K-20/K-28 verify both boundaries, the absence of persisted effects, and subsequent settlement. The allowlist and existing financial states, events, contracts and provider behaviour retain their approved scope. |

A separate reviewer session must review OD-C1B-36, the affected payment lifecycle requirements and
the final checkpoint. This amendment grants no independent acceptance or implementation or execution
authority.

## WP-04C1B Stage A.5 SQLSTATE acceptance erratum on 10 December 2026

The owner accepts the Stage A.4-R finding and authorizes the SQLSTATE clarification only.

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-37 | **Rejection semantics.** Ordinary new non-manual payments still begin pending at evidence version 1, regardless of binding. The initial-state database guard raises `23514` for violations it evaluates and rejects. Native PostgreSQL validation failures before guard evaluation retain their applicable native SQLSTATE. For the existing `varchar(50)` status column, an otherwise valid direct insert supplying 51 non-space characters without an explicit truncating cast is expected to fail with `22001`. Both rejection paths require exact persisted-state and invoice paid-total preservation. Candidate verification must establish the error ordering and outcomes. §§Q.1 and AA and K-28 govern the distinction. |

## WP-04C1B Stage A.6 K-12 failure-phase accounting clarification on 10 December 2026

The owner accepts the Stage B1 HOLD finding and authorizes this four-path documentation
amendment and one local documentation commit. B1 execution authority remains suspended.
[Stage B1 hold evidence](../wp04c1b-20261209/raw/b1-5696dcb1/hold.txt)

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-38 | **Failure-phase accounting clarification.** Supersedes only K-12's contradictory invocation-count wording. **A, pre-dispatch intent commit:** when the intent commit fails, rolls back or lacks positive confirmation, the failed holder makes zero provider dispatches and zero HTTP-client invocations. No capability can be reconstructed from persisted counters, generation, lease expiry or restart. Preserve the approved rollback and uncertain-commit handling with no fabricated financial outcome. **B, post-provider-response local settlement:** in the controlled single-response fixture, record exactly one HTTP-client invocation before the injected database fault. Inject the fault after the response and before successful local settlement commit. Require zero additional invocations after fault or restart, no automatic uncertain redispatch, a pending payment and an operation that remains or is interpreted as ambiguous under the approved model. Preserve truthful counters and the actual invocation history, with no fabricated terminal success or failure. A successful write while the database is unavailable is unnecessary. Distinguish the state committed before the fault from ambiguity represented through recovery or subsequent observation. An HTTP invocation or response alone cannot establish external financial settlement. §§C.1/E.2, K-12 and §AA specify the acceptance evidence. |

The approved financial behaviour, implementation allowlist and other acceptance cases
retain their existing scope. Stage A.6 requires targeted independent confirmation of
the correction and baseline applicability at the amended checkpoint.

## WP-04C1B Stage A.7 renewal creation with unavailable provider namespace on 10 December 2026

The owner accepts the resumed B1 HOLD and authorizes a four-path documentation amendment and one
local documentation commit. B1 remains suspended.
[Resumed B1 HOLD evidence](../wp04c1b-20261209/raw/b1-resumed-0e56ee97/HOLD.md)

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-39 | **New renewal creation with unavailable provider namespace.** Every new ordinary non-manual renewal payment starts pending at evidence version 1 and commits with exactly one consistent immutable binding. If the required provider account or environment is missing or invalid, defer the new renewal. Commit neither a new invoice nor a payment, binding, or operation for that attempt. Preserve any existing invoice and the due membership, its dates, and the renewal obligation. Make zero provider dispatches, HTTP-client invocations, or payment-attempt increments. Record no fabricated result or terminal financial event. Once a valid namespace is available, an otherwise eligible due renewal can proceed through ordinary creation under existing locks and idempotency rules. No partial financial preparation, placeholder identity, nullable required binding operand, or binding backfill is authorized. The decision applies only to new renewal creation under this namespace condition. Valid namespace with gateway unavailability, historical payments, and existing valid bindings retain their approved preparation, dispatch and settlement rules. §§C.1, F.2–F.3, I, Q.8, K-2/K-20/K-26/K-28 and §AA govern the verification. |

Targeted independent confirmation and separate owner ratification are required at the amended
checkpoint. The decision supplies no disposition for other missing canonical request inputs
identified in the focused §AA inspection.

## WP-04C1B Stage A.8 consolidated renewal preparation on 10 December 2026

The owner accepts the two Stage A.7 preparation findings and authorizes a four-path
documentation amendment and one local documentation commit. B1 remains suspended.

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-40 | **Missing eligible saved default payment method.** When an ordinary new automatic renewal requires a payment and has no eligible scoped saved default, defer. Commit no invoice, payment, binding, provider operation or observation, financial outcome, or terminal event. Preserve existing invoices and financial and membership state, including dates and the due cycle. Provider dispatches, HTTP-client invocations and attempt increments are zero. A later eligible default permits ordinary preparation under existing eligibility, concurrency and idempotency rules. Retain the approved default-method selection. No arbitrary fallback, placeholder, binding backfill, entitlement grant, or replacement of the method frozen in an existing binding is authorized. Existing ambiguous payments retain their existing handling. |
| OD-C1B-41 | **Invalid provider request amount or currency.** If the calculated or reused renewal invoice total and currency fail the existing provider conversion, precision, currency or bound validation, defer new automatic preparation with the same no-partial-write, unchanged-state and zero-invocation requirements as OD-C1B-39/40. This includes zero after discounting, above-bound amounts, unsupported or unknown currency and other existing validator failures. No new limits, rounding, currency substitution or unapproved conversion. Zero-value renewals may represent legitimate commercial entitlements. For this automatic provider-payment path, defer without fabricating settlement, extension or terminal event. Zero-value fulfilment requires a separate owner disposition before relevant production behaviour is accepted. This authorizes no free-renewal workflow, invoice or entitlement policy. |

OD-C1B-39 retains its scope. Temporary gateway unavailability with otherwise valid
preparation inputs and existing-payment handling retain their approved rules. §§F.3,
Q.8 and AA consolidate the decision boundaries. K-2 and K-4 define the candidate evidence.

## WP-04C1B Stage A.9 deferred renewal recovery and expiry on 10 December 2026

The owner accepts the Stage A.8 expiry recovery finding and authorizes this four-path
documentation amendment and one local documentation commit. B1 remains suspended.

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-42 | **Protect the ordinary preparation opportunity of an otherwise eligible, unconsumed automatic renewal cycle.** Automatic expiry must not permanently exclude the cycle solely because ordinary renewal has yet to reach it. This includes deferral under OD-C1B-39 through 41, restored prerequisites, and failed or rolled-back preparation. Derive protection from committed membership lifecycle, due cycle, established eligibility and existing cycle records. Revalidate under existing tenant and locking rules across separate bounded batches, worker boundaries, restart and concurrent processing. Apply the existing invoice, payment, binding and dispatch lifecycle after successful atomic preparation. Honor definitive ineligibility, cancellation and automatic-renewal disablement and preserve normal expiry where it applies. The rule does not alter the end date, access and entitlement checks, cancellation, financial truth or any existing payment restriction. No blanket expiry exception, free access, grace period, reopening, new scheduler, durable marker, state field, additional migration or new path is authorized. §§F.3–F.4 and K-2 govern recovery evidence. K-4 retains its existing scope. |

The decision protects an ordinary preparation opportunity subject to eligibility and execution.
Zero-value fulfilment remains a separate production business-policy obligation. Stage A.9 joins
the combined independent review of OD-C1B-39 through 42 and B0 continuity.

## WP-04C1B webhook intake authorization amendment on 11 December 2026

The owner accepts the renewed B1 HOLD and authorizes this four-path documentation amendment and one
local documentation commit. Independent confirmation and separate renewed implementation authority
are required before B1 resumes.
[Renewed B1 HOLD](../wp04c1b-20261209/raw/b1-renewed-c5ee40df/HOLD.md)

| ID | Authoritative decision and verification boundary |
| --- | --- |
| OD-C1B-43 | **Webhook intake scope authorization.** Append only `src/finance/services/gateway-webhook.service.ts` as §J row 33 for the existing §G.2 integrity alarm. Compare authenticated repeat deliveries against the authoritative committed event using the accepted content-equivalence definition. A sequential duplicate and a concurrent receipt that reaches the existing uniqueness conflict each require an alarm when the content conflicts. In the concurrent path, respect the failed insertion's transaction and rollback boundary before reading the committed winner. Preserve signature verification, provider event identity and tenant scoping, exact-duplicate acknowledgement, the original stored event and payload, the public response contract, processing and idempotency requirements, and approved sensitive-data restrictions. Verify both receipt orderings and exact-duplicate controls under K-17 in existing row 25. No new canonicalization or identity policy, additional implementation path, migration, dependency, public contract change or unrelated refactoring is authorized. |

Rows 1–32 retain their existing authorization. This decision changes the implementation scope for
§G.2. It grants documentation authority for the current amendment and leaves B1 suspended.

## Preservation, governance and SEC-02B owner decisions on 15 December 2026

The owner accepted the consolidated governance reconciliation report as the planning basis for
campaign baseline `13c2e1cca0b1e395b152ca5b00ad792828322a14`. These entries are current-dated
records. Historical entries, archives, manifests, evidence and reflogs above are not rewritten,
backdated or replaced.

### Preservation and recoverability

| Decision | Recorded disposition |
| --- | --- |
| Preservation refresh | Authorized bounded execution: refresh encrypted preservation coverage through `13c2e1cc`, including current committed, uncommitted and exclusive evidence. The existing `Gym-Management-SaaS-preservation-20261214` archive and historical manifests are preserved unchanged. The refreshed package is recorded under `Gym-Management-SaaS-preservation-20261215` with its own archive, manifests, metadata and verification records. |
| Encryption model | Owner D3 adopted: GPG public-key encryption, RSA-4096 key pair, passphrase-protected private key, primary key offline under owner custody, second offline recovery copy in a separate secure location, passphrase separate. Public key fingerprint recorded for the new archive: `7C6267DAB9C9A83B0AE0FA803A670C973F4F5921`; owner-custody handoff files are held under the preservation owner-custody area and are not copied into the archive. Key expiry, revocation-certificate custody, rotation cadence and hardware-token use remain owner decisions under D3 §3.5; the preparation key has no expiry and a revocation certificate is present in owner custody. |
| Off-device storage and custody | The owner will control independent off-device storage and private-key/passphrase custody. No secret values are recorded here or requested in chat. Existing recovery credentials remain in place until every retained archive has independently verified recovery access. Preparations for off-device storage do not constitute off-device storage. |
| Independent restoration | Independent restoration verification is required using the corrected pointer-neutralization procedure. It must use encrypted disposable restoration storage and must not rely on file shredding alone on copy-on-write filesystems. Recoverability acceptance is not claimed until off-device storage and independent restoration evidence actually exist. |
| Recovery pointers | Corrected v2 recovery-pointer manifests are adopted as operative while the historical originals and their hashes are retained unchanged: operative `recovery-manifests-v2-20261215/disposition-manifest.v2.tsv` SHA-256 `8b90f8365c16a8e9b6734e5d674dcaf97b4f4307b435a0921c7e211caf6cd0d4` and `evidence-files-sha256.v2.tsv` SHA-256 `6dcc5ab9ea1b995b4f2d868a16f305046c8fb5186652d355eb2248e00abdfdfa`; historical originals `reports/disposition-manifest.tsv` SHA-256 `39a5089e211d05533b1551184313f4d2d754c0a76f824911bdec423c117d51b9` and `reports/evidence-files-sha256.tsv` SHA-256 `f65109d157e669294587e0933a0a2a6d9e8c622cbf5e2af3e31584547014ca9f` remain unchanged. |
| Retirement restrictions | No branch deletion, worktree retirement, forced cleanup or historical evidence removal is authorized. |
| Evidence limitations | WP-04F2 `untracked_path_mode_content_sha256` `78e8d452…` remains **UNVERIFIED** (the documented recorder currently computes `248d74a0…`; method undocumented). WP-04F3 reviewer attribution/independence uncertainty is recorded (reviewer string `independent_wp04f2`; hashes match; no material verification defect found). The missing intermediate register states `630c333c…`, `2f0752d7…`, `dd3a66b8…` are recorded as declared historical evidence gaps. No technical package is reopened solely to repair these documentary omissions, and no missing record is fabricated or backdated. |

### Register and integration chronology

| Decision | Recorded disposition |
| --- | --- |
| Register merge | Approved the existing 54-section merge candidate `f56f15df5f108d9e854c7c7cacbb6a9a19091ca9ec7dc9ac6bbda1a2f3a34832` plus the four proposed current-dated sections, subject to preflight verification. All 54 historical section bodies are preserved byte-for-byte. The resulting authoritative register has **58 sections** and file SHA-256 **`15b597ceb34ce83578e13f3216a69f6605846bbc587e581a0d9cbf24db6aa786`**. Historical artifacts and existing dirty work are not overwritten or discarded. |
| Local integration ratification | The existing local integrations of `3dc5a3875088a3ea175c7c57ffc8964148998050` and `13c2e1cca0b1e395b152ca5b00ad792828322a14` on `integration/continuation-20261201` are ratified by this current-dated decision. The historical authorization gap is preserved; historical reflogs are not altered and no approval is backdated. No remote push, merge to main, deployment or production access is authorized. |

### Closure, CUR-14 and reconciliation permission dispositions

| Package / item | Recorded disposition |
| --- | --- |
| WP-04C2-P2 | The existing bounded local closure is confirmed, carrying **R-04 PARTIAL**. This confirms the recorded closure; it does not create independent acceptance evidence. No re-execution is required for this documentary confirmation. |
| WP-04C2-P4 | Applicable bounded local closure requirements are satisfied on the recorded measured evidence: P4 authorization of 8 December 2026, verified P4 implementation and P4-V1 acceptance evidence, and the closure disposition in `wp04c2p4v1-20261208/README.md` §J.3. Bounded local closure is accepted. No separate independent acceptance artifact is manufactured; the existing deployment prerequisites are carried forward, including O-2/R-1 drain, blocked provider refunds and gateway expansion, open payment identity/external reconciliation, historical currency/reporting/P5 boundaries and per-account capability facts D-1/D-2/D-3. |
| WP-04C2-P5 | Applicable bounded local closure requirements are satisfied on the recorded measured evidence: P5-D1…P5-D5 policy ratification in `wp04c2p5b/README.md` §A, P5/P5b implementation and verification evidence, and the closure recommendation in `wp04c2p5v1/README.md` §K. Bounded local closure is accepted. No separate independent acceptance artifact is manufactured. The J.1 permission-catalog baseline-equality limitation, J.2 no-consumer nullable-contract hazard and J.3 historical `NOT VALID` constraint validation gap are carried forward; J.3 validation or repair requires separate data-hygiene authorization. |
| CUR-14 storage and operator workflow | The implemented durable discrepancy storage and audit-only operator resolution workflow (migration 68, list/detail/resolve routes, append-only journal, no automated expiry/deletion) are ratified for **bounded local scope only**. External provider evidence (CUR-14/L-9), O-2, L-4/L-5/L-6/L-11, Finance Operations ownership, production access/retention/deletion approval, IN-10 rollout/recovery, migration operation and re-drive/compensation authority are not granted and remain open. |
| Reconciliation permissions | `finance:reconciliation-read` and `finance:reconciliation-resolve` are approved as **local permission-check names with synthetic grants only**. No production permission provisioning, retention/deletion policy or re-drive authority is granted; production grants remain with F-38/P0-03B3 or separate authorization. |
| Integration chronology | The historical gap between the `3dc5a387` checkpoint's “integration HOLD” wording and its subsequent local fast-forward is preserved as a historical record. The local integrations of `3dc5a387` and `13c2e1cc` are ratified by the current-dated register/integration decision above. No reflog, commit or historical document is altered. |
| F2 / F3 / register gaps / pointers | Recorded as stated in the Preservation and recoverability table: F2 untracked digest UNVERIFIED; F3 reviewer attribution and independence uncertainty recorded; missing intermediate register states declared historical evidence gaps; corrected v2 recovery pointers operative with historical originals retained. |

### SEC-02B and deferred scope

| Decision | Recorded disposition |
| --- | --- |
| SEC-02B next priority | SEC-02B is designated the next engineering priority. Its bounded kickoff is prepared in `docs/evidence/sec02b-kickoff-20261215/README.md` using the existing approved acceptance criteria. |
| SEC-02B authorization boundary | The kickoff establishes scope, current dependency facts, protected HTTP baseline, platform/artifact evidence requirements, regression criteria, rollback/withholding conditions and worktree/reviewer prerequisites. SEC-02B source and dependency modifications require separate implementation authorization after preservation and kickoff prerequisites are satisfied. No platform or production artifact evidence is invented. |
| Deferred scope | WP-05 remains formally undefined; the previous repository-wide definition search is not repeated. The remaining P3-11/P3-12 financial policies, WP-03B, F-46 dependency packages, production grants and all other owner-gated requirements remain explicitly pending. These deferrals are not waivers. |
| Standing status | WP-04C3, CUR-14 and WP-04 remain **OPEN**; F-11 remains **PARTIAL**; F-22 remains **OPEN**; pilot and production remain **NO-GO**. No remote push, merge to main, live provider contact, production access or deployment is authorized. |

## SEC-02B formal owner closure on 16 December 2026

The owner accepted the independent non-authoring AI reviewer PASS recorded at `89ef93d234e93da86edbbddb8da0c8d2fb49d18c` (review at sealed candidate `40cdc337b0143da655753f286b632f8d97d85dcc`) for bounded local SEC-02B and formally closed SEC-02B as **CLOSED — BOUNDED LOCAL SCOPE**. Closure documentation and evidence references are recorded in [the execution state](../../EXECUTION-STATE.md), [the execution plan](../../EXECUTION-PLAN.md) and [SEC-02B evidence](../sec02b-20261216/README.md).

| Decision | Recorded disposition |
| --- | --- |
| Closure scope and authority | Bounded local SEC-02B only; no source changes beyond accepted commits, no unauthorized integration, no remote push, no main merge, no live provider access, no production access or deployment. |
| Campaign ancestry and kickoff criteria | Candidate branch `fix/sec02b-baseline-blockers-47dbd88f` is a clean linear descendant of `integration/continuation-20261201` at `47dbd88f04fa1446965c778c4783af5678f60430`; `13c2e1cc` and `3dc5a387` are ancestors. Owner authorization D1–D8 and mandatory kickoff criteria are satisfied on sealed evidence; the 68 migration hashes and protected worktrees are unchanged. |
| Accepted commits | `0e6824e2` (B-01), `9195e887` (B-02), `5b1aa63f` (Next 16.5.2 / React 19.3.1), `18e855ad` (baseline remediation evidence), `40cdc337` (combined verification evidence and sealed manifest), `89ef93d2` (independent PASS record). |
| Independent acceptance | Independent reviewer PASS; manifest `docs/evidence/sec02b-20261216/reviewed-inputs.sha256` SHA-256 `00252d164550a1332ebedc808292d0f0a3a259a53e0d48454b86b17b5a5eaed0` 130/130 OK. |
| Full backend suite disposition | Full backend hermetic Jest suite not executed under SEC-02B; `scripts/api-gate.spec.ts` 15/15 was the only hermetic backend spec run. Recorded as an unexecuted verification limit, not a waiver; ordinary CI/PR/merge full-suite verification remains required. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, regression coverage limits, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, platform/hosting/artifact evidence UNVERIFIED, preservation off-device storage/custody/independent restoration PENDING; all carried forward without waiver. Pilot and production remain **NO-GO**. |
| Integration and next package | Candidate includes six accepted implementation/evidence commits after `integration/continuation-20261201` (before this closure documentation commit) and is fast-forward eligible; integration is not performed and requires separate owner authorization. Next eligible engineering package: WP-10-proposed **SEC-03 bcrypt native-installation isolation** (distinct from completed SEC-03/SEC-03A authentication lifecycle), subject to separate owner authorization. |

**Post-closure integration (16 December 2026):** under separate owner authorization, accepted closure `b6579f0a` was fast-forwarded locally onto `integration/continuation-20261201` from `47dbd88f` after the outstanding full backend hermetic Jest suite and applicable local integration gates passed. No source change, remote push, main merge, production access or deployment occurred. SEC-02B remains **CLOSED — BOUNDED LOCAL SCOPE**; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, all outstanding obligations carried forward, and pilot/production remain **NO-GO**. [Integration evidence](../sec02b-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

## SEC-03B bcrypt native-installation isolation authorization and closure on 16 December 2026

The owner authorized bounded local WP-10 bcrypt remediation against campaign baseline `a6d8e39f`, assigned SEC-03B (distinct from completed SEC-03/SEC-03A; no prior SEC-03B identifier existed), and authorized local fast-forward integration only after mandatory package gates and independent non-authoring acceptance passed. SEC-03B is **CLOSED — BOUNDED LOCAL SCOPE**; closure documentation is recorded in [the execution state](../../EXECUTION-STATE.md), [the execution plan](../../EXECUTION-PLAN.md) and [SEC-03B evidence](../sec03b-bcrypt-20261216/README.md).

| Decision | Recorded disposition |
| --- | --- |
| Authorization and scope | Bounded local WP-10 bcrypt remediation against baseline `a6d8e39f`; SEC-03B assigned if available (no prior SEC-03B identifier existed; completed SEC-03/SEC-03A not reopened). Upgrade bcrypt `5.1.1 → 6.0.0`, verify provenance/compatibility, remove the bcrypt-associated `@mapbox/node-pre-gyp`/`tar` path; no unrelated upgrades, fallback, schema/migration changes, unrelated auth refactoring, remote push, main merge, production access or deployment. |
| Implementation and evidence | Implementation `30a55c03eb5c1d949e22211b2412fb1cd0835e09` (package.json, package-lock.json, auth.service.spec.ts); evidence `f39c4a7083293281f884d4d377b3dd07497f3f13`; sealed manifest `docs/evidence/sec03b-bcrypt-20261216/reviewed-inputs.sha256` SHA-256 `7943a35ed3efad174e08489065d98503eff862422f8c98f8cb8b974e08a82a70` (82/82 OK). |
| Independent acceptance | Non-authoring reviewer PASS recorded at `ae7677ea5b1ec808691c66274e1d03ab6f4241f3`; [independent review](../sec03b-bcrypt-20261216/independent-review.md). |
| Verification summary | Clean `npm ci` exit 0; root/web typecheck/lint exit 0; contracts/backend builds exit 0; affected hermetic Jest suites 17/6/23 and tests 268/63/331; six real-PG/Redis integration specs with tests 63/63 and 68 migrations each; compiled HTTP gate 147/147; historical `$2b$`/`$2a$` hashes, cost 10 and 72-byte boundary parity verified; glibc and bounded Alpine musl prebuild load; audits full 51/production 18/web production 2 with 33 targeted IDs absent; 68 migrations unchanged; protected worktrees preserved. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (`cross-spawn` critical in all audits and dev `handlebars` critical in full remain), platform/artifact and Alpine clean-install/production artifact UNVERIFIED, custody/restoration PENDING; pilot/production NO-GO; remote CI/PR requirements remain outstanding. All obligations carried forward without waiver. |
| Next package | WP-10-proposed SEC-04 member upload parser (`multer 2.3.0 → 2.5.0`), subject to separate owner authorization. |

**Post-closure integration (16 December 2026):** accepted SEC-03B closure `73181fc056fe1a4d3810973ac723d42a7ea53c65` was fast-forwarded locally onto `integration/continuation-20261201` from `a6d8e39fd241584bf73b1f336592c920e39d0696` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 82/82 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-03B remains **CLOSED — BOUNDED LOCAL SCOPE**; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec03b-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

## SEC-04 member upload parser authorization, compatibility remediation and closure on 16 December 2026

The owner authorized bounded local SEC-04 under the WP-10 plan against campaign baseline `feeb80a1`, then approved a narrowly scoped application-owned Multer/NestJS error-contract compatibility correction after the candidate probe found a regression. SEC-04 is **CLOSED — BOUNDED LOCAL SCOPE**; closure documentation is recorded in [the execution state](../../EXECUTION-STATE.md), [the execution plan](../../EXECUTION-PLAN.md) and [SEC-04 evidence](../sec04-multer-20261216/README.md).

| Decision | Recorded disposition |
| --- | --- |
| Authorization and scope | Bounded local SEC-04 against baseline `feeb80a1`: upgrade `multer 2.3.0 → 2.5.0`, verify registry provenance/compatibility/advisory disposition and attributable lockfile delta; no unrelated upgrades, fallback, schema/migration changes, remote push, main merge, production access or deployment. Preserve upload contracts, authorization, tenant isolation, file validation, size/count limits and storage behavior; use bounded synthetic isolated upload-security tests. |
| Compatibility remediation | Baseline probe on `multer 2.3.0` passed 11/11; candidate `multer 2.5.0` passed 10/11 because `LIMIT_UNEXPECTED_FILE` returned 500 vs baseline 400 (message change vs Nest 10.4.22 message switch). Work stopped. Owner approved a narrowly scoped application-owned code-based error-contract correction: commit `a1c2e9674ff51ae071792805c5006b4f8cc6f794` adds a route-scoped `MulterUploadErrorFilter`, preserving baseline 400/413 envelopes for established parser codes while leaving unknown/new and non-Multer errors as server errors; no node_modules patch, Nest upgrade, fallback or unrelated refactoring. |
| Implementation and evidence | `b37efb876933be93ddb10efaed1c5ce9103e0f79` (multer override/lock); `a1c2e9674ff51ae071792805c5006b4f8cc6f794` (compatibility correction + 20-test regression spec); evidence `de05cd1d46bded917637851ecb153b8a64cc436a`; sealed manifest `docs/evidence/sec04-multer-20261216/reviewed-inputs.sha256` SHA-256 `984f735a196d467fcb513f6f4e996a58116a54251b0d2abd9d6077aae2317385` (122/122 OK). |
| Independent acceptance | Non-authoring reviewer PASS recorded at `0e9e1b711bc811829af4ff21ee306388dcbb8781`; [independent review](../sec04-multer-20261216/independent-review.md). |
| Verification summary | Clean `npm ci` exit 0; root/web typecheck/lint exit 0; contracts/backend builds exit 0; affected hermetic suites 10/3/13 and tests 135/45/180; three real-PG member integration specs suites 3/3 and tests 45/45 with 68 migrations each; compiled HTTP gate 147/147; upload probe 11/11 after correction (baseline 11/11; pre-correction 10/11 preserved); audits full 50/production 17/web production 2, only `multer` removed, `GHSA-q7qp-rjg7-q26m` and `GHSA-3pph-fpjx-jg34` absent; 68 migrations unchanged; protected worktrees preserved. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (`cross-spawn` critical in all audits and dev `handlebars` critical in full remain), residual upload limits unchanged, platform/artifact UNVERIFIED, custody/restoration PENDING; pilot/production NO-GO; remote CI/PR requirements remain outstanding. All obligations carried forward without waiver. |
| Next package | WP-10-proposed SEC-05 build and test patches (`handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0`, `zod 4.6.5 → 4.6.6`), subject to separate owner authorization. |

**Post-closure integration (16 December 2026):** accepted SEC-04 closure `7c01d6ce595b9ca5c0af1d09b907eadfa78038a7` was fast-forwarded locally onto `integration/continuation-20261201` from `feeb80a1f6a8dafd202cfbc06779edd54e20e71e` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 122/122 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-04 remains **CLOSED — BOUNDED LOCAL SCOPE**; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec04-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

## SEC-05 build and test patches authorization, advisory reconciliation and closure on 16 December 2026

The owner authorized bounded local SEC-05 under the WP-10 plan against campaign baseline `2e9c9164` with exact approved targets (`handlebars 4.7.9 → 4.7.10`, `cross-spawn 7.0.6 → 7.1.0`, `source-map-js 1.2.1 → 1.2.2`, `ws 8.22.0 → 8.23.0`, `zod 4.6.5 → 4.6.6`), requiring registry/provenance/advisory/reachability/compatibility verification and forbidding substitutions, unrelated upgrades or fallback without approval. SEC-05 is **CLOSED — BOUNDED LOCAL SCOPE**; closure documentation is recorded in [the execution state](../../EXECUTION-STATE.md), [the execution plan](../../EXECUTION-PLAN.md) and [SEC-05 evidence](../sec05-patches-20261216/README.md).

| Decision | Recorded disposition |
| --- | --- |
| Authorization and scope | Bounded local SEC-05 under WP-10 against baseline `2e9c9164`: apply the five exact approved targets via root overrides, verify provenance/advisory applicability/dependency reachability/compatibility, behavior for template generation, subprocess execution, source maps, WebSocket behavior and schema validation, preserve runtime contracts/authentication/tenant isolation; no substitutions, unrelated upgrades, fallback, schema/migration changes, remote push, main merge, production access or deployment. |
| Implementation and evidence | `7a54a9af1223f8dc211be0d1cb30db974e39c963` (root overrides and five-target lock delta only); evidence `602f4ec557e26dbd990bd873bfe67065b51c9890`; sealed manifest `docs/evidence/sec05-patches-20261216/reviewed-inputs.sha256` SHA-256 `0e934abab45301bb13d8ac33d30694a9283c1b52a97e427d8bae2fdb2a87449d` (111/111 OK). |
| Independent acceptance | Non-authoring reviewer PASS recorded at `7543a728df77c02675e9289d31c30bbb38c7e0ce`; [independent review](../sec05-patches-20261216/independent-review.md). |
| Verification summary | Clean `npm ci` exit 0 (989 packages; `npm audit signatures` exit 0, 987 signatures/132 attestations); root/web typecheck/lint exit 0; contracts/backend builds exit 0; full backend hermetic Jest exit 0 (suites 161/40/201; tests 2095/675/2770); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; dependency behavior probes baseline-vs-candidate pass; compiled HTTP gate 147/147 with unchanged inventory hash; browser 39/6/3 reconciled to accepted SEC-02B identities; audits full 46 (37/9/0), production 17 (13/4/0, `foreground-child` propagation via residual cross-spawn), web production 1 (0/1/0), exit 1 each; 68 migrations unchanged; protected worktrees preserved. |
| Advisory and skip reconciliation | Targeted critical IDs `GHSA-ghv9-86vm-4v8m`, `GHSA-8r5x-fm3f-whwj`, `GHSA-p8wg-vrv2-v86f` and fixed high/moderate target IDs absent from all candidate audits; candidate critical count 0. Residual high `GHSA-w3gc-668g-rf8f` (fixed upstream 7.1.1) remains applicable at approved `cross-spawn 7.1.0`; no substitution authorized. Three explicit fault-injection browser skips and six historical browser failures reconcile exactly to accepted SEC-02B identities; 40 hermetic integration suites/675 tests skipped by design are exercised for ORM/boot/migration/tenant path by the real-PG/Redis compiled gate and browser replay; no skips waived. |
| Separate security-hardening obligation | SEC-04 residual upload limits (`fileSize`/`fields`/`parts`; no configured cap; 1 MiB default `fieldSize`) are recorded as a separate security-hardening obligation and are not implemented under SEC-05. |
| Outstanding obligations | Three explicit fault-injection browser skips, six historical browser failures, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (0 critical entries; residual high `GHSA-w3gc-668g-rf8f` and other highs/moderates remain), Windows cross-spawn paths UNVERIFIED, platform/artifact UNVERIFIED, custody/restoration PENDING; pilot/production NO-GO; remote CI/PR requirements remain outstanding. All obligations carried forward without waiver. |
| Next package | WP-10-proposed SEC-06 targeted backend serializer and Swagger changes, subject to separate owner authorization. |

**Post-closure integration (16 December 2026):** accepted SEC-05 closure `2df6bdcd53ba0ca55b48a8d8707a45bd47dba3a2` was fast-forwarded locally onto `integration/continuation-20261201` from `2e9c91646935df17e6d8fc34fc53462b5f151924` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 111/111 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-05 remains **CLOSED — BOUNDED LOCAL SCOPE**; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations (including SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation) carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec05-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

## SEC-05A residual cross-spawn advisory authorization and closure on 16 December 2026

The owner authorized bounded local SEC-05A under WP-10 against campaign baseline `ef3bcd10` alongside SEC-06, assigning SEC-05A if available while preserving SEC-05 closure. SEC-05A is **CLOSED — BOUNDED LOCAL SCOPE**; closure documentation is recorded in [the execution state](../../EXECUTION-STATE.md), [the execution plan](../../EXECUTION-PLAN.md) and [SEC-05A evidence](../sec05a-patches-20261216/README.md).

| Decision | Recorded disposition |
| --- | --- |
| Authorization and scope | Bounded local SEC-05A under WP-10 against baseline `ef3bcd10`, preserving SEC-05 closure: upgrade `cross-spawn 7.1.0 → 7.1.1` after verifying registry provenance, compatibility and `GHSA-w3gc-668g-rf8f` disposition; verify affected subprocess behavior, dependency tree and audits; Windows paths remain UNVERIFIED unless exercised; no unrelated upgrades, schema/migration changes, remote push, main merge, production access or deployment. |
| Implementation and evidence | `b51564027004ea8e069c5f8979245d4fbad0a86f` (existing root override and single lock entry only); evidence `882b35d11a4f0b4af218c93d5562ced5c755addb`; sealed manifest `docs/evidence/sec05a-patches-20261216/reviewed-inputs.sha256` SHA-256 `b81a88c7640ce2c6190a656400362289e4c3f2ac530952028bc8e26c37696189` (76/76 OK). |
| Independent acceptance | Non-authoring reviewer PASS recorded at `0945106ae391a328f1e060e300b7c93647a5f3aa`; [independent review](../sec05a-patches-20261216/independent-review.md). |
| Verification summary | Clean `npm ci` exit 0 (989 packages; single hoisted `cross-spawn@7.1.1`; `npm audit signatures` exit 0, 987 signatures/132 attestations); root/web typecheck/lint exit 0; contracts/backend builds exit 0; full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770; first canonical run hit two 5 s timeout suites under host load, preserved with individual 2/29 replay pass and canonical re-run green; no test changed); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; dependency behavior probe baseline-vs-candidate identical for POSIX subprocess paths; compiled HTTP gate 147/147 with unchanged inventory hash; browser 39/6/3 reconciled from accepted SEC-05 evidence; audits full 45 (37/8/0), production 15 (13/2/0), web production 0 (0/0/0), exit full 1/production 1/web production 0; 68 migrations unchanged; protected worktrees preserved. |
| Advisory reconciliation | OSV `GHSA-w3gc-668g-rf8f` (high, `>=7.0.0 <7.1.1`, fixed 7.1.1): 7.1.0 affected, 7.1.1 not affected; ID absent from all three candidate audits; `cross-spawn` and `foreground-child` entries removed; remaining `qs`/`js-yaml` entries unchanged for SEC-06. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (remaining highs: `@typescript-eslint/*` five, `brace-expansion`, `js-yaml`, `minimatch` in full; `brace-expansion`, `js-yaml` in production), SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation, Windows cross-spawn paths UNVERIFIED, platform/artifact UNVERIFIED, custody/restoration PENDING; pilot/production NO-GO; remote CI/PR requirements remain outstanding. All obligations carried forward without waiver. |
| Next package | WP-10-proposed SEC-06 targeted backend serializer and Swagger changes, authorized for bounded local execution on 16 December 2026. |

**Post-closure integration (16 December 2026):** accepted SEC-05A closure `4b40f7cecef92630bc055922c8e01a66e7759e46` was fast-forwarded locally onto `integration/continuation-20261201` from `ef3bcd102afcf0e0e674862ca198f4f3028cd4eb` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 76/76 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-05A remains **CLOSED — BOUNDED LOCAL SCOPE**; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations (including SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation) carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec05a-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

## SEC-06 continuation owner authorization — Option A scoped Swagger/js-yaml override on 16 December 2026

The owner ruled **Option A — authorize a scoped Swagger/js-yaml dependency override** to continue SEC-06 against accepted campaign HEAD `60f8f5082dac7536d6560b67e50b2550b5cc62aa`, SEC-06 candidate `98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0` and branch `fix/sec06-serializer-60f8f508`. This entry records the decision before implementation. SEC-06 remains **NOT CLOSED** and **NOT INTEGRATED** at this record; F-46 remains OPEN, R35 remains PARTIAL, dependency-security release remains FAIL, and pilot and production remain **NO-GO**.

| Decision | Recorded disposition |
| --- | --- |
| Authorized override | Narrowly scoped override of `@nestjs/swagger`'s nested `js-yaml` dependency from `4.1.0` to `4.3.2`, subject to verified registry metadata, advisory remediation and compatibility. The existing verified `qs@6.16.1` remediation is preserved. |
| Explicit prohibitions | No Nest major upgrade, global `js-yaml` override, unrelated dependency upgrade or forced audit fix. No remote push, main merge, production access, live provider contact or deployment. |
| Baseline and candidate | Accepted campaign HEAD `60f8f5082dac7536d6560b67e50b2550b5cc62aa`; candidate `98fbf23f90bdd56ba2186b12fc5f892a7e8a48c0`; branch `fix/sec06-serializer-60f8f508`. Baseline and candidate integrity must be established before modification. |
| Required verification | Scoped dependency resolution and lockfile delta inspection; clean npm installation and signature verification; before/after dependency graph and full, production and web-production audits; YAML parsing and serialization compatibility verification; semantic OpenAPI JSON/YAML equivalence including schemas, references, security declarations and endpoint inventory; relevant malformed-input, hostile-input and serializer regression checks; Swagger initialization and application startup verification; backend and frontend builds, typechecks, lint and applicable regression suites; compiled HTTP gate with all 147 checks passing and unchanged inventory; migration integrity, protected-worktree preservation, evidence manifests and cleanup verification. Valid existing evidence may be reused only where the changed dependency cannot affect its applicability; skipped or reused checks must not be represented as newly executed passes. |
| Mandatory stop conditions | STOP without closure or integration if the override cannot be restricted to the authorized dependency; registry, engine or dependency compatibility requirements are not satisfied; YAML or OpenAPI semantic equivalence fails; any relevant unexplained regression occurs; the targeted js-yaml advisories remain unresolved; additional unauthorized dependency or application changes are necessary; or preservation or integrity checks fail. On a stop, retain the existing qs candidate and report whether deferral to SEC-07 is the appropriate alternative without automatically selecting Option B or C. |
| Independent acceptance and delivery | If all acceptance gates pass: commit the authorized implementation and evidence; obtain independent read-only acceptance from a reviewer who did not implement or modify the candidate; record the dependency override exception and its future removal criteria; record bounded SEC-06 closure; verify campaign ancestry and perform only the previously permitted local fast-forward integration; and record the final campaign HEAD and preservation results. Independent acceptance must not be self-certified. |
| Preserved blockers | Do not reopen SEC-05A without new material evidence. SEC-07 Nest major migration remains subject to separate owner authorization. F-46, R35 and all existing release blockers remain governed by their individual acceptance criteria. Pilot and production remain **NO-GO**. |

### SEC-06 continuation closure — 16 December 2026

| Decision | Recorded disposition |
| --- | --- |
| Implementation and evidence | Owner decision recorded pre-implementation at `38ade2328f54bbdcc58253cf51de5309e7c9d044`; implementation `ef8cbc07edb510b0d914d9b53958daeb766f7050` (nested `@nestjs/swagger` → `js-yaml 4.3.2` override; nested 4.1.0 lock entry removed; `qs 6.16.1` preserved); evidence `369437403e105c469c8ae70a50dc686f3f01482c`; sealed manifest `docs/evidence/sec06-serializer-override-20261216/reviewed-inputs.sha256` SHA-256 `a5ca72b8ce32f8931fbf2bd13c4f9ef6def06303b2b634f843bb4a9c64cfd01f` (100/100 OK). |
| Independent acceptance | Non-authoring reviewer PASS recorded at `4824bff99e407b18176102fec039c9e00e4aeaa3`; [independent review](../sec06-serializer-override-20261216/independent-review.md). |
| Dependency override exception | Recorded in [SEC-06 evidence §6](../sec06-serializer-override-20261216/README.md#6-dependency-override-exception-and-future-removal-criteria): nested only, no global js-yaml override, bounded to the SEC-06 candidate/campaign state, reassessed at SEC-07/next dependency package, removed when an accepted Nest-compatible `@nestjs/swagger` resolves a fixed `js-yaml` or at the SEC-07 Nest major migration. |
| Verification summary | Clean `npm ci` exit 0 (988 packages; single top-level `js-yaml@4.3.2`; nested 4.1.0 removed; `npm audit signatures` exit 0, 986 signatures/132 attestations); registry/OSV/parent checks pass; root/web typecheck/lint exit 0; contracts/backend builds exit 0 (build-info revision `ef8cbc07edb5`); full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2095 passed/2770); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; js-yaml/OpenAPI probes PASS (controls identical; hostile inputs neutralized; semantic equivalence); compiled HTTP gate 147/147 with unchanged inventory hash; browser 39/6/3 reused from accepted SEC-05; audits full 40 (33/7/0) vs baseline 41, production 10 (9/1/0) vs baseline 11, web production 0, removed `js-yaml`, all five target advisory IDs absent; 68 migrations unchanged; protected worktrees preserved. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (remaining highs full: `@typescript-eslint/*` five, `brace-expansion`, `minimatch`; production: `brace-expansion`), SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation, platform/artifact UNVERIFIED, custody/restoration PENDING; pilot/production NO-GO; remote CI/PR requirements remain outstanding. All obligations carried forward without waiver. |
| Next package | WP-10-proposed SEC-07 Nest major migration, subject to separate owner authorization; SEC-05A is not reopened. |

**Post-closure integration (16 December 2026):** accepted SEC-06 closure `ea8ac3bc79e6c0b906a47b5b13d8b27b02b76eac` was fast-forwarded locally onto `integration/continuation-20261201` from `60f8f5082dac7536d6560b67e50b2550b5cc62aa` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 100/100 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-06 remains **CLOSED — BOUNDED LOCAL SCOPE**; the dependency override exception and removal criteria carry forward; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations (including SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation) carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec06-serializer-integration-20261216/README.md) · [Execution state](../../EXECUTION-STATE.md)

### SEC-07 Nest major migration authorization and closure — 17 December 2026

| Decision | Recorded disposition |
| --- | --- |
| Authorization | Owner authorization of 17 December 2026 authorized bounded local SEC-07 preflight, implementation, verification, independent read-only acceptance and conditional local fast-forward integration against accepted campaign baseline `4987e4fd1d2600bf8e024e1a9c5f8047a5249835` (tree `c7f34f6ea7459bc9e6ca319d5ffa4560a3422dba`). SEC-05A and SEC-06 were not reopened. |
| Scope and implementation | Nest 10.4.22 → 11.2.14 with compatible Nest companions/platform dependencies (`@nestjs/config 4.0.4`, `@nestjs/cache-manager 3.1.3`, `cache-manager 6.4.3`, `keyv 5.6.0`, `@nestjs/jwt 11.0.2`, `@nestjs/schedule 5.0.1`, `@nestjs/swagger 11.4.8`, `@nestjs/typeorm 11.0.3`, `express 5.2.1`, `body-parser 2.4.0`, `multer 2.5.0`, `path-to-regexp 8.4.2`), 18 directly attributable source/test compatibility files, and override retirements (`body-parser`, `multer`, scoped `@nestjs/swagger → js-yaml` under SEC-06 removal criterion (b)); `qs 6.16.1` and `cross-spawn 7.1.1` preserved. Implementation commit `32021477b2edc446abd7aac6be61102b2d34c31e` (tree `bb267671761a1ddd0d4d4369f50e9bfd9c5ffd10`). |
| Evidence and independent acceptance | Evidence commit `071c014245f55dc2ad87a66593198a06c0fd8ece` (tree `f3e0227056572a59e7f2f1b918d3705b3da6bb38`); sealed manifest `docs/evidence/sec07-nest-major-20261217/reviewed-inputs.sha256` SHA-256 `a8a9c18ead37dda936182e3124c1f5d10048222002a3b9b725eef6564e2c89ac` (256/256 OK). Independent non-authoring read-only review PASS recorded at `8475e0758fa9c5f8964145dae7ddc7c65debb236`; [independent review](../sec07-nest-major-20261217/independent-review.md). |
| Verification summary | Clean `npm ci` exit 0 (961 packages; signatures 959/136; `npm ls` exit 0); root/web typecheck/lint exit 0; contracts/backend builds exit 0 (revision `32021477b2ed`, source fingerprint `sha256:b835c8cf…`, 445 files); full backend hermetic Jest exit 0 (suites 40 skipped/161 passed/161 of 201; tests 675 skipped/2112 passed/2787); web unit 9 suites/83 tests; web production build exit 0 (19/19 static pages); standalone smoke pass; express/OpenAPI/js-yaml/qs baseline-vs-candidate probes identical (OpenAPI document/YAML SHA-256 unchanged, 5 schemas/5 refs/4 endpoints/security identical, hostile inputs neutralized); upload error contract 5 established cases identical, upload security 11/11 both pins; compiled HTTP gate 147/147 with unchanged inventory hash `aea98abf…`; fresh browser 39/6/3 equal accepted SEC-05/SEC-02B identities, 0 occurrences of 429; real-PG/Redis integration 10/13 cases/130 tests pass, corrected outbox 4/4, runtime settlement/reconciliation 12/12, two pre-existing stale 65-migration fixture specs (`manual_settlement` 30, `webhook_event_lease` 21) fail identically on baseline control and are reported, not suppressed; audits full 33 (26/7/0) vs baseline 40, production 4 (3/1/0) vs baseline 10, web production 0 vs baseline 0, removed 7 `@nestjs/*` full/6 production, added none, all 12 targeted advisory IDs absent; 68/68 migrations unchanged (digest `a159e1da…`); protected worktrees preserved. |
| Compatibility exceptions | Recorded in [SEC-07 evidence §6](../sec07-nest-major-20261217/README.md#6-compatibility-exceptions-and-future-removal-criteria): framework multipart `DEFAULT_PARTS_LIMIT=1000` (>1000 parts returns 400 `Too many parts` where baseline returned 201; no application upload-limit policy added, existing SEC-04 residual limits obligation remains separate); Express 5 query parser corrected to `extended`; cache-manager 6/KeyvAdapter bridge with deprecated `cache-manager-redis-yet` and nested unused 5.7.6 copy; multer message-prefix reverse mapping pinned to platform-express 11.2.14/multer 2.5.0. Each carries removal criteria. |
| Outstanding obligations | Six historical browser failures, three explicit fault-injection skips, two pre-existing stale-fixture integration specs reported, F-46 OPEN, R35 PARTIAL, dependency-security release FAIL (remaining highs full: `@typescript-eslint/*` five, `brace-expansion`, `minimatch`; production: `brace-expansion`), SEC-04 residual upload `fileSize`/`fields`/`parts` limits as a separate security-hardening obligation, platform/artifact UNVERIFIED, custody/restoration PENDING; remote CI/PR requirements remain outstanding; pilot/production NO-GO. All obligations carried forward without waiver. |
| Bounded closure | SEC-07 is **CLOSED — BOUNDED LOCAL SCOPE** for the bounded local scope only; closure does not make the dependency-security release gate PASS. Next eligible package: WP-10-proposed SEC-08 glob-family tooling and ORM release compatibility, subject to separate owner authorization; SEC-05A and SEC-06 are not reopened. |

**Post-closure integration (17 December 2026):** accepted SEC-07 closure `7447dd2ad0a243a96a6c86c835df25d48dd94f62` was fast-forwarded locally onto `integration/continuation-20261201` from `4987e4fd1d2600bf8e024e1a9c5f8047a5249835` after mandatory package gates and independent PASS; no source change, remote push, main merge, production access or deployment occurred. Manifest 256/256 OK, 68/68 migration hashes unchanged and protected worktrees preserved. SEC-07 remains **CLOSED — BOUNDED LOCAL SCOPE**; compatibility exceptions and removal criteria carry forward; F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and all obligations carry forward; pilot/production remain **NO-GO**. [Integration evidence](../sec07-nest-integration-20261217/README.md) · [Execution state](../../EXECUTION-STATE.md)

### SEC-08 owner authorization and dispositions — 17 December 2026

| Decision | Recorded disposition |
| --- | --- |
| Authorization and checkpoint | The owner authorized bounded local WP-10 SEC-08 preflight, eligible implementation, verification, independent non-authoring read-only acceptance and conditional fast-forward of `integration/continuation-20261201` from `a14d5b5bdce31d8d1b6edcb56e20d15dfb8fd7ad`, tree `23b45e84dc3977ab582e06c17bf8d598a06b9982`. |
| Dependency scope | Address glob-family exposure, compatible TypeScript ESLint chains and eligible ORM patch/minor compatibility while prioritizing production high severity. Prefer supported releases. Allow narrow overrides with documented compatibility and removal criteria. Preserve SEC-05A, SEC-06 and SEC-07 outcomes. TypeORM major upgrades, unrelated majors, forced audit fixes and peer bypass are outside scope. |
| Fixture and SEC-07 scope | Authorize a separate fixture-only correction for 30 manual settlement and 21 webhook lease cases. Preserve pre-66 history, assertions and historical failure evidence. Reconcile full AppModule OpenAPI, accepted multipart behavior, cache-manager/KeyvAdapter debt and Multer exception coupling against the existing SEC-07 criteria. |
| Gates and stop conditions | Require clean install, signature/graph and advisory evidence, lint and types without weaker rules, builds, affected regressions, all 147 HTTP check identities, glob controls and real PostgreSQL schema, tenant/RLS, transaction, concurrency, finance, idempotency and outbox checks. Preserve all 68 migrations and protected worktrees. Stop the affected scope for an unauthorized major, public contract or material database change, required schema drift, security regression, unexplained failure, preservation discrepancy or unsupported resolution. |
| Acceptance and release | Record accepted scopes after sealed evidence and independent review. Fast-forward only the accepted campaign branch locally after ancestry and preservation verification. F-46 OPEN and R35 PARTIAL retain their individual acceptance criteria. Pilot and production remain NO-GO. The authorization excludes remote push, main merge, production access, live provider contact and deployment. |
| Measured resolution and review | Brace versions resolved natively within their ranges. Next's TypeScript ESLint 8.76.0 resolved a fixed minimatch natively. Root TypeScript ESLint 6.21.0 uses the scoped minimatch 9.0.9 override. TypeORM 0.3.31 uses the scoped glob 14.0.9 override. Independent read-only PASS `9d736cb4` verified evidence commit `08dd7742` and all 275 sealed inputs. [Evidence and retirement criteria](../sec08-glob-orm-20261217/README.md) |
| SEC-07 residuals and fixture disposition | The full AppModule OpenAPI comparison matched. Multipart 1,000-parts behavior, cache-manager/KeyvAdapter debt and Multer message-prefix coupling retain the accepted SEC-07 criteria. The corrected finance fixture passed the 51 original cases and three existing optional cases on both pins. Standard CI still requires separate historical fixture provisioning. |
| Bounded closure and next scope | SEC-08 is CLOSED for the authorized bounded local scope. The deployment and release holds continue. The next proposed eligible security scope is SEC-04 residual upload-limit hardening, subject to separate owner authorization. |
| Conditional integration | The accepted closure `13bd343b` fast-forwarded locally onto `integration/continuation-20261201` after independent PASS and verification of ancestry, seal and protected worktrees. [Integration record](../sec08-glob-orm-20261217/integration.txt) |

### SEC-04 member document upload-limit owner policy — 17 December 2026

| Decision | Recorded disposition |
| --- | --- |
| Authorization | The owner authorized bounded local upload-limit hardening at campaign HEAD `f7402b7abed5a362ad2e3d89de32829c8efebc74`, tree `fb50f920ea78c38186477dbd87498e34735545a6`, with independent non-authoring acceptance and conditional local fast-forward. |
| Route policy | `POST /v1/members/:memberId/documents` permits at most 10,485,760 file bytes (10 MiB), 10 non-file fields and 20 total multipart parts. The existing one-file `file` contract remains in force. This route's explicit parts cap replaces the SEC-07 framework fallback of 1,000. |
| Error contract | Preserve the existing envelope structure and HTTP 413 `File too large`, HTTP 400 `Too many fields`, and HTTP 400 `Too many parts`. Existing file-count, validation, authorization, tenant and storage behavior remains governed by SEC-04. |
| Compatibility precondition | The checked-in frontend has no document-upload client. The documented API takes one file with up to four recognized metadata properties. The repository's verified callers and requirements specify no higher limit. SEC-04's 2 MiB upload fits. Its 300-extra-field synthetic probe now expects rejection, with the previous observation retained. External client usage histories are unavailable within the local scope. |
| Acceptance and release | Verify exact and combined boundaries, authorization, tenant ownership, rejected-upload cleanup and absence of persistent side effects. Preserve all 68 migrations, protected worktrees, and SEC-08 production audit results. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO. |
| Bounded closure and independent acceptance | SEC-04 upload-limit hardening is CLOSED within the approved local scope. Independent non-authoring PASS `865e08a9` covers the 76-input seal at `31bfbc6c`. The route-specific cap supersedes the SEC-07 multipart fallback for this upload. Other SEC-07 and SEC-08 obligations retain their recorded status. [Independent review](../sec04-upload-limits-20261217/independent-review.md) |
| Conditional local integration | Accepted closure `196dd847` advanced `integration/continuation-20261201` from `f7402b7a` after independent PASS, ancestry, seal and worktree preservation verification. [Integration record](../sec04-upload-limits-20261217/integration.txt) |

### Separate CI provisioning for pre-66 finance fixtures — 18 December 2026

| Decision | Recorded disposition |
| --- | --- |
| Authorization | Bounded local CI and historical fixture provisioning at accepted campaign HEAD `0829d613d885781010e6d9bd158dcd36b1c711ec`, with independent read-only acceptance and conditional local fast-forward. |
| Scope | Preserve the shared fully migrated CI database and integration coverage. Give the two historical suites separate disposable databases. Keep the pre-66 guards, seed at migration 65, and apply migration 66 and the published tail. Preserve the existing 30 manual-settlement, 21 webhook-lease and three optional P2 case identities and assertions. |
| Verification | Verify isolated parallel runs, process termination, failure propagation and success/failure cleanup. Preserve all 68 published migrations, protected worktrees, sealed evidence, and zero production npm audit findings. Distinguish the local replay from GitHub-hosted CI status. |
| Release decisions | F-46 OPEN, R35 PARTIAL, dependency-security release FAIL and pilot/production NO-GO. Remote push, main merge, production access, deployment and branch protection changes are outside scope. |
