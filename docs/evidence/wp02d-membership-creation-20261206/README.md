# WP-02D membership creation and active-slot integrity

## Baseline and authority

The accepted WP-02C source was `3f213e6266d7965e72a85ef5aa60647c4fba661f`, tree `7896eb90879c3d8eee8ccef737e70639c06167a2`. The campaign started clean at `e5a481113c3162f8d9da46de6c53a7de1a9c91ff`, tree `0a498c16b4abc5a4feb185dbeb03de67b1b254ef`, with 60 migrations and 133 previously passed HTTP checks. The established preservation method covers indexes, tracked changes and untracked content in the five protected worktrees. The owner approved Model A and MC-01 through MC-12 at `048db1a93e00710a75d221d747cff362440f948a`, tree `c3cad9770a165d772ac9927d49e39045871a930b`, before implementation. [Owner decisions](../p003b1-permission-provisioning-20261204/owner-decisions.md)

## Original defect

The accepted source checked organization, member and active status before starting the sale transaction. A separate synthetic PostgreSQL connection held a table SHARE lock so both baseline requests passed the read and waited on their actual INSERT. PostgreSQL reported two waiting writers. After release, the free pair committed two active rows, two history rows and two MembershipStarted events. The paid pair committed the same duplicate membership effects plus two invoices, two items, two InvoiceCreated events and two counter increments from 40 to 42. The paid counter was initialized in advance to isolate F-07 from the F-22 first-invoice race. [Measured baseline](raw/baseline-reproduction.txt)

## Writer, lock and effect boundaries

| Writer | Active-slot participation |
| --- | --- |
| Create | Uses transaction-scoped eligibility reads, locks the active organization/member parent row with FOR NO KEY UPDATE, checks the slot and inserts. For a paid sale the existing invoice counter, invoice, line and sale events commit with the membership and its history. |
| Resume and unfreeze | Use a scoped lookup for the parent, lock the organization/member row first, then lock and revalidate the scoped membership. Preserve operation permission, source-state error precedence and effective dates. An occupied-slot conflict adds no history, finance or outgoing event. |
| Pause, freeze, cancel, direct expiry and scheduled expiry | Retain membership-first transactions. An active slot is released at commit. A concurrent acquirer can receive 409 while the release remains uncommitted and can retry after release. |
| Extension, transfer, PATCH and renewal | Preserve status and slot key. The existing writer and finance arrangements carry forward. |
| Member onboarding, CRM conversion and manual invoice creation | Create a member, a conversion or an invoice respectively. They do not acquire a membership slot. |

The parent lock serializes acquisitions on distinct memberships and on an empty slot. It is compatible with PostgreSQL FK KEY SHARE locks used by membership-first history and by scoped invoice writes. The index enforces the invariant independently of cooperative application locking. The existing conditional status update still protects each WP-02C lifecycle transition. Creation keeps its existing active-member, plan, and supplied-branch eligibility. Resume and unfreeze retain their existing member eligibility rules. An active future-start or past-end row reserves the slot. Access dates and worker expiry rules continue to govern entitlement and eventual release.

The sale retains the same invoice timing. Paid fixtures produced one issued invoice, one item, and no tax row because the sale line has no tax code. All events use the existing correlation and causation fields. Required writes use the same transaction manager, including the retained sale discount lookup. A named index violation becomes the existing active-membership 409 only after rollback. Real PostgreSQL tests confirmed that an unrelated invoice unique error propagates and leaves the claimed slot and financial state unchanged. Event delivery remains at least once. Enrollment request replay is separately scoped.

## Migration and fixtures

`1796515200000-EnforceActiveMembershipSlot.ts` is the sole forward migration. It takes a SHARE table lock, checks for incompatible active duplicates, and creates the partial unique index `UQ_memberships_org_member_active` on organization and member where status is active. Entity index metadata and the migration manifest match this design. The down method refuses to remove the invariant. Existing migration files were byte-compared to their 60 baseline hashes.

Fresh source and compiled schemas and their 61-entry ledgers matched. The 60-to-61 upgrade preserved valid active, paused, frozen, cancelled and expired rows. The duplicate fixture and injected DDL failure preserved all fixture rows and the old schema and ledger. Reapplying a clean migration was a no-op. A scratch revert attempt refused to drop the index. [Migration evidence](raw/migration-compatibility.txt)

The original 133 HTTP check IDs and ordering are preserved. The existing membership-04 open-ended fixture uses a separate eligible member in the same organization. The original terminal and open-ended checks are retained. The extend/transfer and both discount and renewal integration fixtures use distinct active members for cases that previously shared one active slot. Scope and authorization assertions continue to run.

## Historical and operational constraints

Before a later authorized rollout, inventory duplicate active rows and reconcile their histories, invoices, payments and event records. Any correction requires its own disposition. Quiesce or coordinate affected membership writers and use the deployment-owned migration runner. The transactional SHARE lock permits reads but blocks normal writes while validation and index creation run. Production data compatibility and the lock window remain unverified. Older application versions can return their generic database error when the new index rejects a race. Retain the index during application rollback and pause incompatible writers. A separate recovery plan must preserve consistency across membership, invoices, history and outbox.

F-22 first-invoice counter initialization remains open. The known source-inferred manual-invoice counter versus renewal membership-FK order also remains a separate review item. The bounded verification uses a populated counter and exercises participant compatibility without redesigning finance. ML-08 in-flight payment reconciliation, the outstanding F-08 conversion work, OD-02, OD-03, all 63 grants and nine original provenance gaps remain separate. F-32, F-38 and F-46 stay OPEN. Pilot and production remain **NO-GO**.

## Verification and disposition

The dedicated PostgreSQL acceptance suite passed all 44 cases. It observed waiting writers on the member row, exercised both acquisition orders, checked release and rollback retry behavior, and independently asserted membership, invoice, history, counter and outbox state. The suite runs against its named scratch databases. The compiled HTTP gate passed all 137 checks with zero failures and zero skips. The four additions cover sale atomicity and conflict, plan and branch independence with tenant denials, occupied-slot resume and unfreeze, and terminal release with future reservation.

The controls distinguished application and database protection. Removing the parent lock triggered the lock-observation assertion while the index still rejected conflicting direct writes. Removing reactivation checks alone left the named index and conflict mapping effective. Removing both safeguards exposed the invalid return to active. Premature conflict reporting, a branch/plan-scoped index, broad error translation and an ambient event write also failed their intended assertions. Positive controls passed. [Verification commands and counts](raw/verification.txt) · [Behavioral controls](raw/behavioral-controls.txt) · [HTTP results](raw/http-results.json)

F-07 is remediated in the verified local Model A candidate. F-06 remains remediated and all 37 WP-02C lifecycle checks passed against the new index. The membership writer facet of R03 and the bounded sale atomicity facet of R23 pass locally. The broader transactional and API integration gates remain PARTIAL. Database integrity and deployment/rollback readiness remain BLOCKED at release scope. Recommend separately assessing and authorizing **WP-02E** for remaining F-08 CRM conversion concurrency and request idempotency.
