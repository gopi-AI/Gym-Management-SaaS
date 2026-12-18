# WP-09 route and ownership review

Paths in the first two tables are relative to `/v1/members`. Every entry uses the global JWT access-token guard. For RBAC entries, P0-05 validates organization membership and permissions against the route organization when present, or `X-Organization-Id` for these member routes. The interceptor carries the guard-authenticated actor and the requested organization into the service. Services use the authorized organization or establish it from active membership. Authentication-only entries retain their approved P0-05-A-1 permissions disposition.

## Document, consent and measurement routes

| Method and path | Permission | Parent and child ownership | Actor and side effects | Evidence |
|---|---|---|---|---|
| POST /:memberId/documents | member:document-upload | Parent ID and organization before any storage work | Authenticated uploader. Local/S3 object upload, then document insert. Existing best-effort cleanup on insert failure | ten-09/10, documents unit and real PG |
| GET /:memberId/documents | member:document-read | Parent ID and organization. Rows scoped to member, organization and active flag | Read metadata only | ten-09/10, real PG with mismatched historic row |
| GET /:memberId/documents/:documentId | member:document-read | Parent ID and organization. Child ID, member, organization and active flag | Read metadata only. Uniform Document not found for unknown or mismatched parent/child | ten-09/10, real PG |
| DELETE /:memberId/documents/:documentId | member:document-delete | Same parent and child tuple as GET | Scoped soft delete. Storage object retained by existing contract | ten-09/10, real PG |
| POST /:memberId/consents | member:consent-manage | Parent ID and organization. Optional document ID must match both in the transaction | Authenticated request authorizes the operation. Existing ledger has no author column. Appends grant and organization-bound envelope atomically | ten-11/12, real PG including outbox rollback |
| POST /:memberId/consents/revoke | member:consent-manage | Parent ID and organization. Current grant selected by organization, member and consent type | Authenticated request authorizes the operation. Appends revocation and organization-bound envelope atomically | ten-11/12, real PG including legacy inconsistent grant |
| GET /:memberId/consents | member:consent-read | Parent ID and organization. Ledger rows scoped by both. Unowned legacy document link returned as null | Read only. Redaction applies to the response object and historical rows remain intact | ten-11/12, real PG |
| GET /:memberId/consents/current | member:consent-read | Same parent and ledger predicates, with optional consent type. Same link redaction | Read only | ten-11/12, real PG for single and all statuses |
| POST /:memberId/measurements | measurement:create | Existing member/organization predicate preserved. New writes also require the member to be active | Authenticated recorder persisted in `measured_by`. Log and existing profile update in one transaction. A different client-supplied UUID is refused | ten-13, controller/service and real PG |
| GET /:memberId/measurements | measurement:read | Parent member and organization, then organization and verified parent ID on log query. Optional legacy query ID is validated when provided and overwritten with the route ID | Read only. Historical data remains readable for an owned inactive subject | ten-13, controller/service and real PG |

No document download, signed-URL or storage-access authorization route exists in the inspected controller or storage service. Document GET returns metadata. Consent actions have no standalone consent-ID route. The nested consent document association is the child identifier tested on writes and sanitized on reads.

## Existing member, identifier and profile paths

| Method and path | Permission | Ownership and side effects | Verification |
|---|---|---|---|
| GET / | Authentication-only | Active member list and optional filters use authorized organization. No parent ID or actor fields | Members regression and ten-07 |
| POST / | Authentication-only | Organization is server-derived and supplied branch is checked. Member and outbox writes are transaction-scoped | Members real PG, existing fin-01 and ten-09 |
| GET /:id | Authentication-only | Active member lookup uses ID and authorized organization. Read only | Members regressions |
| PATCH /:id | Authentication-only | Member and update are organization-scoped. Existing status, branch, contact and tax controls remain applicable | Members and outbox regressions |
| GET /:memberId/identifiers | Authentication-only | Active parent member lookup, then identifiers by verified parent ID. Read only | Source review and member boundary regression |
| POST /:memberId/identifiers | Authentication-only | Same parent proof before identifier insert. DTO fields carry identifier attributes only | Source review and member boundary regression |
| DELETE /:memberId/identifiers/:identifierId | Authentication-only | Same parent proof, then delete by identifier ID and parent ID | Source review and member boundary regression |
| GET /:memberId/360/header | Authentication-only | Scoped member proof before aggregation. Profile read follows the scoped member lookup and uses its ID. Response only | Member 360 and Members focused suites |

The profile table derives ownership from its member relation and has no organization column. No independent profile write endpoint was found. The measurement API updates an existing profile. Provisioning that profile for a newly created member remains separate.

## Adjacent nested surfaces inspected

The AST census retains exact methods, paths, permission metadata and handler calls. A second source scan lists member identifiers in controller parameters and payload mapping. Findings below are backed by source inspection. Gate evidence for adjacent modules remains regression sampling.

| Surface | Existing boundary and observed side effects | Evidence and limits |
|---|---|---|
| Attendance member history, trends, streak and summary | Attendance read permission. Organization/member-scoped attendance data. Attendance writes resolve the authorized organization and scoped active member before recording | Existing attendance source and prior tests. No route or write-policy change |
| Finance member outstanding balance and payment methods | Finance permissions vary by operation. Scoped member lookup before reading organization-scoped ledger rows or writing a payment method | Existing finance gate, service source and query predicates |
| Memberships member list and lifecycle paths | Membership permissions by action. Organization-scoped queries and member verification on create. Selected membership row locked and scoped by organization for lifecycle work | Existing membership gate and prior concurrency suites. A list can safely return an empty result without applying P2-07's measurement-specific 404 contract |
| Loyalty member tab and points adjustment | Loyalty read/adjust permissions. Organization/member-scoped account and transaction reads, plus adjustment's scoped member ownership and actor checks | Existing loyalty gate. Consumer semantics remain WP-02 scope |
| Diet, PT and Workouts member tabs | Route permissions and scoped child queries. Read aggregation and authorized organization filters | Source review and existing gate coverage where applicable. Tab-specific authorization and branch policy remain broader release-gate work |

The AST census is an inspection, not a repository-wide runtime authorization guarantee. System-wide organization catalog still follows P0-05-C-1. The gate exercises catalog list and create without a tenant header. The eight member authentication-only routes above remain permitted exceptions under P0-05-A-1.
