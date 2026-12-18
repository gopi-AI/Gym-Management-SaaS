# WP-02E CRM conversion verification

**Disposition** F-08 is remediated within the verified local domain scope. The package preserves the published conversion index, WP-02B transactional publication, the 61-migration history and all 137 previous HTTP assertions. The compiled HTTP baseline is now 141. Pilot and production remain **NO-GO**.

[Owner decisions](../p003b1-permission-provisioning-20261204/owner-decisions.md#wp-02e-crm-conversion-owner-decisions-on-6-december-2026) · [Checkpoints and file inventory](raw/checkpoint.txt) · [Verification commands and results](raw/verification.txt) · [HTTP results](raw/http-results.json)

## Preflight and scope

The campaign started clean on the approved integration branch at evidence commit `267e52f3aed6ed472d50cafdab84b50a2cd6b7bb` and tree `e203bf262f7a0382a2b6b9efc39b30db1dc84b6d`. The accepted WP-02D source is an ancestor. The separate WP-02E policy checkpoint records CC-01 through CC-15. The preservation procedure compares each protected worktree's tracked changes, staged changes and untracked file bytes with the unchanged campaign reference. The five-worktree comparison passed.

Production changes are scoped to the CRM service and member local-ID allocator. The tests add a dedicated PostgreSQL suite and four HTTP gate cases. Migrations, package manifests, lockfiles, event payloads, roles and production permissions retain their baseline contents.

The governing transaction and access evidence comes from the independent audit and reconciliation retained in WP-02B, D3/D4/D10/D11, P0-05, WP-09, SEC-03A, and the explicit CC approvals. The candidate retains WP-02D membership locking and its published active-slot index. [WP-02B audit and implementation record](../wp02b-transactional-publication-20261205/README.md) · [WP-02D record](../wp02d-membership-creation-20261206/README.md)

## Writer and reader inventory

| Path | Relevant behavior |
| --- | --- |
| CRM lead creation | Scoped creation initializes a new lead. Its own published LeadCreated transaction stays in place. |
| CRM lead PATCH, including qualification | Existing organization-scoped write lock and source/stage checks. It can change ordinary fields and qualifying status subject to converted-state ownership. |
| CRM conversion | The dedicated scoped writer of the lead's conversion member reference, converted status and conversion-link row. WP-02B member creation and local-ID allocation join its transaction. |
| CRM activities, follow-ups and SLA | These paths read or reference the lead and write child records. They do not take ownership of lead conversion state. Child foreign keys were inspected and exercised on separate connections. |
| Standalone member creation; WP-02D enrollment and lifecycle | Shared standalone allocator competes on the organization counter alone. Membership workflows use their existing member/membership lock order and active-slot index. Source inspection found no lead acquisition in these paths. |
| Lead and member detail reads | Existing authorization and organization scoping apply independently. |

## Baseline reproductions

| Measured baseline condition | Observed outcome |
| --- | --- |
| Two conversions of one lead with a warm counter | Both passed lead eligibility and waited on the locked counter. The existing conversion index allowed one commit and returned raw `23505` to the loser. The counter moved from 7 to 8, with one member, one link and two outgoing rows. |
| Conversion paused at counter while PATCH qualified the lead and changed its name | PATCH committed the new lead name and a qualification event. Conversion then created the member from the old name and overwrote the lead's new name with the old value. The final lead status was converted. |
| Ordinary lead PATCH | PATCH created converted status without a link and demoted an independently converted lead while leaving its member reference and link. |
| Distinct eligible leads with an absent organization counter | Both first counter inserts waited. One committed and the other received raw `23505` from `IDX_df4350fcf4ad78e1a23d9e386e`. Only one conversion and its two outgoing rows committed. |

The baseline used the accepted commit's application source and the same integration harness as the candidate. The exact selected observations are in [baseline output](raw/baseline-reproduction.txt).

## Implementation and lock ordering

- Conversion resolves the authorized organization before opening its transaction. A scoped `FOR NO KEY UPDATE` lead read serializes conversion with conversion and existing PATCH `FOR UPDATE`. The protected check refuses converted status, an existing member reference or a scoped conversion link before creating dependent records. Every existing source state eligible for conversion carries forward: new, contacted, qualified and lost.
- The order is scoped lead → organization local-ID counter → member, member event, conversion link, narrow lead update and conversion event. The lead update matches organization, ID, observed current status and a null member reference and must affect one row. The response reload uses the same manager. Member and branch eligibility reads participating in conversion use the same manager. Only the named conversion index's `23505` becomes the existing 409 after transaction rollback.
- CRM PATCH's pre-existing lock and source/stage checks remain in place. Ordinary status changes on unconverted, unlinked leads keep the existing behavior, including qualification publication. Forging converted status, demoting a converted lead or changing the status of a detectably inconsistent linked lead is a 409. Explicit unchanged status and permitted non-status edits remain available. A later contact edit changes the lead alone.
- CC-11 applied because the cold counter race reproduced. The allocator attempts a first-use insert with `ON CONFLICT ("organization_id") DO NOTHING`, then reads the counter with its existing row lock and advances it. The published organization counter index arbitrates first use. Concurrent warm and cold allocation, standalone contention and separate organizations passed. Standalone creation still allocates through its existing separate counter transaction, so a subsequent standalone member write failure can leave a numbering gap.
- Independent connections inserted activity, follow-up and SLA records while conversion held the lead lock. These FK checks may take `KEY SHARE`, compatible with the conversion lock. Standalone member creation and WP-02D enrollment acquire no CRM lead lock in the inspected code. The WP-02B suite exercised conversion with one writer connection and independent observer and worker pools. Read Committed waiters make decisions from the committed row available at lock acquisition.

## Consistency, authorization and historical records

The WP-02B transaction commits the counter, member, `MEMBER_CREATED.v1`, link, lead and `MemberConverted.v1` together. The application preserves the existing payloads and correlation IDs. The member payload uses `memberId`, `localId` and `organizationId`, correlating to the member global UUID. The conversion payload uses `lead_id`, `member_id` and `organization_id`, correlating to the link ID. Both leave causation unset. F-21d remains open because the shared MemberConverted contract has a different shape. Asynchronous outbox delivery remains at least once.

Independent PostgreSQL queries verified conversion rollback with counter initialization or advancement failure, member insertion, member event, link, lead update, conversion event, and deferred failure after the event was inserted. A waiting eligible request proceeded after rollback. The precommit observer and worker could see no new conversion effects. The published conversion index rejected a direct organization-and-lead duplicate. An unrelated counter unique error and a non-unique error stayed distinguishable.

The first authorized conversion preserves 201 with `{ lead, member, conversion }` and a null `membership_id`. Same-lead concurrency and sequential repeat preserve 409 and “Lead has already been converted” with no new effects or member payload. For a lost response, the existing CRM read uses `crm:read` and the member read uses the P0-05 authenticated, tenant-scoped route. Foreign organizations, revoked credentials and missing CRM permissions are tested separately. Current branch rules and active-contact 400 refusals carry forward. Existing-member association, trial membership and request-key or exact HTTP response replay remain separately scoped.

Scratch fixtures covered converted status with no link, a standalone member reference, a link with unconverted status, a missing member and an inactive member. Each retained its records, rejected conversion and prohibited status-changing PATCH. The bounded guard uses observable status/reference/link evidence. Existing schema foreign keys and indexes do not establish complete member/lead tenant-pair referential integrity or account for records whose markers and links have all been lost.

## Focused review, rollout and recovery

The fixed transaction moves the lead lock ahead of the counter. In a mixed-version overlap an old conversion can hold the counter and wait on a lead or its FK while a new writer holds the lead and waits on the counter. This lock cycle is inferred from code order. Coordinate conversion and PATCH writers and drain in-flight old conversions before starting the new version. Retain the published conversion index across rollback. Older code can resume stale input or status updates and return raw conflicts; keep affected writers paused if restoring compatibility would reintroduce those behaviors.

Before production release, separately authorize a read-only inventory of duplicate organization/lead links, converted leads missing links, references without links, links missing an owner-scoped lead or associated member, mismatched lead/link member IDs, and invalid organization pairs. Distinguish inactive linked members from orphans. Compare the counter, linked member IDs and per-conversion/member outbox correlation, allowing for documented retention. A missing archived outbox row alone provides insufficient evidence of failed publication. Contact similarities are insufficient to reconstruct conversion provenance. Historical corrections, backfills and republishing require separate decisions. Consistent restore must consider leads, members, links, counters and the outbox together.

The bounded R23 producer facet and F-09 verification carry forward. Overall transactional-integrity and API integration are PARTIAL. Broader F-17/F-21, database integrity and release deployment readiness remain unresolved. F-32, F-38 and F-46 remain OPEN. The prior WP-02A test-timeout evidence remains a separate integrated verification issue. OD-02, OD-03, all nine original OD provenance gaps and the 63 grant dispositions remain pending.

Recommend a separately authorized focused financial-integrity assessment covering F-11, F-22 and in-flight membership renewal versus cancellation reconciliation.


## F-08 facet disposition

| Facet | Disposition |
| --- | --- |
| Member creation, counter advancement, conversion link, lead status and transactional publication | WP-02B atomicity retained and reverified. WP-02E also fixes counter initialization under concurrent first use. |
| Same-lead concurrency and duplicate conversion | Remediated in the verified candidate. The lead lock protects eligibility and input capture; the published index enforces organization/lead uniqueness. |
| Repeat after commit and lost response | Generic 409 with zero additional effects. Existing independently authorized reads provide reconciliation. |
| Competing conversion inputs | The endpoint takes the lead ID. A preceding edit supplies the values used by the conversion; an edit after conversion changes only CRM data. No client payload comparison or exact-response replay was approved. |
| Converted-status ownership | Ordinary PATCH preserves the protected state and rejects known inconsistent status changes. |
| Existing-member association | Existing scoped active-contact refusal preserved. Automatic identity association has separate scope. |
| Historical consistency | Detectable cases fail closed. Production inventory, data repair and event recovery remain separately gated. |

## HTTP gate additions

| Check | Measured outcome |
| --- | --- |
| `crm-conversion-01` | First conversion returns 201, repeat returns 409, existing lead and member reads return 200, effects remain unchanged. |
| `crm-conversion-02` | Concurrent public requests return 201 and 409 with one conversion link and two conversion-related outbox rows. |
| `crm-conversion-03` | Foreign convert/lead/member requests return 404, invalidated credentials return 401, and missing CRM conversion or lead read permission returns 403. Existing records and outbox remain unchanged. |
| `crm-conversion-04` | Forged and demoting PATCH requests return 409; a legitimate converted-status-preserving edit returns 200. |

All original 137 check bodies and order match the prior checkpoint, including `crm-pub-04`. No original fixtures or assertions changed. The gate ran against the locally compiled backend with synthetic data and guarded loopback listeners. Reconciliation discarded the first response body in the fixture and used existing production routes.


## Verification and defect detection

| Verification | Result |
| --- | --- |
| Genuine accepted baseline | Four reproduced outcomes |
| Candidate real PostgreSQL conversion suite | 29 passed |
| CRM and member creation unit suites | 113 passed across eight suites |
| WP-02B transaction and worker visibility regression | 36 passed with one writer connection |
| WP-02C lifecycle and WP-02D active-slot regressions | 37 and 44 passed, respectively |
| Tenant authorization and session lifecycle | 64 passed |
| Outbox and inbox | 32 passed |
| WP-02A loyalty | 90 passed at the prior successful explicit 20-second test limit |
| Source and compiled migration-loader fitness | 11 passed. The scratch ledger contains 61 migrations and every published hash matches. |
| Production permission catalog | 77 permission rows, 57 granted keys, one pre-existing role definition, zero user roles and zero memberships in a migration-only scratch database |
| Root typecheck, lint, contracts build and compiled backend build | Passed |
| Compiled HTTP API gate | 141 passed, zero failures, zero skips |

The first baseline harness run required a typed event list. The first candidate run passed 28 cases and failed the child-write case because the synthetic SLA policy omitted required hour settings. The fixture was corrected and all 29 checks passed without a production change. The earlier WP-02A timeout concern remains open. The compiled gate emitted a PostgreSQL client query-queuing deprecation warning without a check failure. Future driver changes require separate scope. [Exact commands, exits, durations and counts](raw/verification.txt)

All eight source variants typechecked, then the intended behavioral checks failed. An additional scratch-only control disabled the published conversion index and detected a duplicate direct insert. The application lock still serialized the inspected same-lead conversion case with the index removed. The candidate index test passed with the index in place. Tested source variants were restored by byte comparison. The scoped case selections explain the skips shown in control logs.

| Removed or weakened safeguard | Detected outcome |
| --- | --- |
| Conversion lead lock | Both edit-order checks found no blocked lead-lock acquisition. The genuine baseline independently demonstrated stale member input and an overwritten CRM edit. |
| Protected conversion-state check | An already converted lead fell through to the active-contact HTTP 400. |
| Converted-status PATCH guard | Ordinary PATCH created converted status with no conversion. |
| Named conversion-index match | An unrelated counter unique violation became a conversion conflict. |
| Conversion event transaction manager | The independent observer saw a precommit conversion event. |
| Outer manager in member creation | A member, its counter effect and its member event survived a failed conversion. |
| Conditional update affected-row check | Conversion reported success while the lead remained new and unlinked. |
| Conflict-safe allocator initialization | Concurrent cold conversions returned one success and one rejection. |
| Published conversion index in scratch | An independent duplicate conversion link was accepted. |

[Fault outputs](raw/behavioral-controls.txt) · [Tested variant hashes](raw/control-source-hashes.txt)
