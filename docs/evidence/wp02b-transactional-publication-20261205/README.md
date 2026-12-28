# WP-02B transactional publication integrity

## A. Baseline, authorization and preservation

WP-02B is bounded to the five F-09 CRM and inventory producers. The campaign began at evidence commit `d08781b9e76e67c6a1621152a0019603294d9014`, tree `5656ee8b7ef8762a5e0dec8091789b7cd3a17739`, directly after verified source `836f88caa802f3685deb25201894984d0406bc89`, tree `d789aa575df34bc2b906baa5bb69dd337f1e67c7`. Branch `integration/continuation-20261201` was clean. All 60 published migration hashes and 124 HTTP definitions matched the baseline. The established preservation procedure covered the five protected worktrees, their indexes, tracked modifications and untracked contents.

The preserved independent architecture audit, sections 9.3, 9.4 and 10, identifies the five manager-less producers, F-08 conversion partial persistence and the MemberConverted contract discrepancy. The tracked campaign reconciliation at `8cae1bd12168f6a8b246b33b36fa57596e8591a8` and its successors, WP-01 lease evidence, WP-02A receipt evidence, WP-09 ownership evidence, SEC-03A lifecycle evidence, P0-05 decisions, and the recorded D3/D4/D10/D11 policies govern this work. Verification used an offline installation of the approved lockfile and a separate local PostgreSQL/Redis pair. The application and worker listeners and database identity were verified on loopback. [Baseline and preservation](raw/checkpoint.txt)

## B. Five-path inventory

| Path and permission | Existing authorization and writes | Event and eligibility | Measured source baseline |
|---|---|---|---|
| `POST /v1/leads` · `crm:create` | Authorized organization, active scoped branch, optional scoped source and stage. Inserts a lead with status `new`. | `LeadCreated.v1` after creation. | Lead saved before publication on the ambient repository. |
| `PATCH /v1/leads/:id` · `crm:update` | Scoped lead, source and stage. Updates only the existing DTO's permitted fields. | `LeadQualified.v1` on a transition into qualified. Ordinary edits and repeated qualification produce no extra event. | Lead update committed before conditional event insert. |
| `POST /v1/leads/:id/activities` · `crm:update` | Scoped parent lookup and authenticated actor. Inserts activity with existing actor, notes, kind and timestamp. The workflow performs no parent update. | `LeadContacted.v1` for each successful activity. | Activity committed before publication. |
| `POST /v1/leads/:id/convert` · `crm:convert` | Scoped lead, existing converted/member/conversion checks, existing scoped member creation and duplicate-contact validation. Writes local-ID counter, member, member event, conversion link and lead status/member link. Membership remains null. | Existing `MEMBER_CREATED.v1` and `MemberConverted.v1`. | Counter and member transaction committed independently. Conversion link and lead each saved before the open-ended event insert. |
| `POST /v1/inventory/items` · `inventory:create` | Authorized organization and active scoped branch. Existing DTO, price formatting and same-branch SKU uniqueness. Inserts only the item. | `InventoryItemCreated.v1` for the successful item. | Item committed before publication. |

The TypeScript syntax scan found 44 production envelope calls and exactly the five missing manager arguments at baseline. The candidate supplies a manager at all 44 call sites. This scan measures argument presence. Runtime acceptance concerns the five reviewed producers. No additional omitted-manager site was observed through this scan. [Syntax census](raw/publisher-census.json)

## C. Shared transaction design and event compatibility

Every path runs the business write and outgoing envelope insert on the same TypeORM manager. Lead qualification locks the scoped lead during transition evaluation so competing qualification edits see the already-committed status. Activity keeps the existing parent ownership checks and actor provenance. Inventory keeps the duplicate SKU mapping narrowly around item save so an outbox constraint failure propagates as an outbox failure.

Conversion owns the entire operation. MembersService uses the supplied outer manager for its member and outbox writes. LocalIdService uses the same manager for first counter insertion and advancement. The same manager also reaches branch, membership and reference reads made inside the transaction, so a conversion can run while the writer pool has one connection. Standalone enrollment preserves its existing counter allocation behavior. These flows perform database work only. WP-01 still handles asynchronous lease and acknowledgement after commit. Delivery stays at least once.

All six emitted envelopes retain their existing generated UUID, version `v1`, organization, envelope clock and no causation field. The first three CRM events and inventory creation retain the outbox-generated correlation UUID. Conversion uses the conversion row ID. The dependent member event uses the member global UUID.

| Event | Aggregate and existing payload |
|---|---|
| `LeadCreated` | Lead ID. `leadId, organizationId, branchId, sourceId, status`. |
| `LeadQualified` | Lead ID. `leadId, organizationId, stage, qualifiedAt`. |
| `LeadContacted` | Lead and activity IDs. `leadId, organizationId, activityId, activityType, occurredAt`. |
| `MemberConverted` | Lead and member IDs. Deployed payload remains `lead_id, member_id, organization_id`. The independently documented schema discrepancy remains F-21d. |
| `MEMBER_CREATED` | Member ID. `memberId, localId, organizationId`. Existing member contract documentation gap remains F-21c. |
| `InventoryItemCreated` | Inventory item ID. `inventoryItemId, organizationId, branchId, name, sku`. |

## D. Verification method

Each path has an authorized success and identity assertion, an injected business failure, an injected outbox failure, a deferred business trigger that verifies the event exists in the transaction before causing commit failure, a visibility barrier and a tenant denial. The barrier uses PostgreSQL advisory locking and observes real blocking through a separate connection. The real poller sees zero available work until commit and observes the expected delivery afterward. Independent snapshots include both organizations, business relations, member counters and outbox state. The conversion matrix adds separate failures on existing counter advancement, first counter insertion, member insert, dependent member event and conversion link insert. The ordinary qualification test verifies no duplicate event and controlled refusal of foreign source and stage references.

The audit's F-09 source findings are distinguished from actual baseline failure runs. The baseline run uses the real prior CRM and inventory services with the same database test fixture. The additional TypeScript variants exercise dropped manager propagation, ambient business save, post-commit publication, swallowed failure, missing tenant ownership and escaped conversion member enrollment. Positive controls run against the candidate before the negative controls.

HTTP coverage adds five checks and keeps all 124 original definitions. The compiled app uses the existing public endpoints and production authorization machinery. The existing SEC-03A gate tests verify continued lifecycle behavior. The standalone SEC-03A implementation package was left closed. Migration-only catalog verification runs before any gate bootstrap.

## E. Disposition boundaries and historical recovery

Conversion transaction boundaries address the partial-state facet of F-08. F-08 stays open for request idempotency, concurrent return/replay policy and the separate event contract discrepancy. In-scope conversions still use the existing lead and conversion rules, and the existing unique index remains the database backstop. Broader member contact and counter first-writer semantics remain outside this work. No new schema, contracts, external publications or role decisions are part of WP-02B.

A later authorized reconciliation could inventory immutable lead creation, activity and inventory IDs, match conversion rows to the lead/member and both correlation identities, and compare retained payloads within their organization. The final lead status alone cannot reconstruct the historical qualification transitions. Retention, malformed payloads and payload dialects can make missing rows ambiguous. Historical event backfill and business repairs require separate authorization and independently attributable data.

For future rollout, stop or fence older CRM and inventory mutation writers and reconcile in-flight requests before enabling the corrected version. Recovery must preserve the business and outbox tables at one restore point and account for delivery states already observed by consumers. If coordination is uncertain, retain the pause while reconciling. Reverting to older producers reopens F-09. Use a forward correction under separate operational authority.

The next recommended package is bounded membership lifecycle concurrency for F-06. Current source still validates a transition before the transaction and updates without a current-status predicate. A scoped package can test conflicting transitions against existing authorized rules. Membership sale uniqueness and financial retry semantics retain their separate decisions.

Pilot and production remain **NO-GO**.

## F. Measured results and bounded dispositions

| Producer | Genuine baseline after injected outbox rejection | Candidate outcome |
|---|---|---|
| Lead creation | New lead remained | Business row and event commit together or both roll back |
| Lead qualification | Changed fields and qualified status remained | Failed publication preserves the prior committed row |
| Activity creation | Activity remained | Activity and event share the same transaction |
| Lead conversion | Counter advancement, member, member event, conversion link and converted lead remained | Complete rollback across the counter, member, conversion, lead and both outbox writes |
| Inventory item creation | New item remained | Item and event share the same transaction, with the existing SKU conflict behavior |

The exact candidate passed 36 PostgreSQL checks with one writer connection and independent observer and worker connections. It passed 170 focused hermetic checks, 88 ownership and member/inventory PostgreSQL regressions, root typecheck and lint, and the compiled backend build. The contracts build, 32 outbox/inbox tests, 90 loyalty tests, 11 migration fitness tests and migration-only permission verification ran for WP-02B on the first candidate and carry forward for those unchanged paths. The initial failure in the PostgreSQL fixture was a deferred-trigger clause ordered incorrectly in the test SQL. It was corrected before the final positive and negative runs.

The exact compiled candidate passed all 129 HTTP checks with zero failures and zero skips. The five additions are `crm-pub-01` (create), `crm-pub-02` (qualified update), `crm-pub-03` (activity), `crm-pub-04` (conversion and member envelope) and `inv-pub-01` (item, duplicate and foreign branch). All 124 previous check bodies and their order match. [HTTP inventory](raw/gate-results.json) · [Test totals](raw/test-totals.txt)

The five baseline failure assertions and six focused variants demonstrate behavioral defect detection. Variant tests intentionally select one case each. The focused variants prove an independently stored event can survive business rollback, an ambient save or post-commit publish leaves a business row, a swallowed error reports false success, a foreign lead can receive an activity if its scope check is removed, and standalone member persistence can escape conversion rollback. [Genuine baseline results](raw/baseline-reproduction.txt) · [Focused controls](raw/controls.jsonl)

R23 passes for the five producers. R24 loyalty receipt and lease behavior carries forward. Broader R23/R24 and event reliability remain PARTIAL. The transaction and HTTP fitness checks pass for the measured backend scope. Campaign-wide transactional integrity and frontend/API integrated release acceptance remain PARTIAL. F-32, F-38 and F-46 remain OPEN. F-47 remediation carries forward. The required owner and grant dispositions retain their recorded status. [Exact commands](raw/verification.txt) · [Source and commit identities](raw/checkpoint.txt) · [Cleanup](raw/cleanup.txt)
