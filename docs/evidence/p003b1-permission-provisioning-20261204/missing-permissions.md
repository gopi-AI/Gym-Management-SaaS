# 20 missing catalog entries

Descriptions are development values proposed for catalog approval. Grant decisions require separate approval.

| Key | Candidate description | Scope | Registered route(s) | Grant decision |
| --- | --- | --- | --- | --- |
| branch:create | Create branches | Organization-scoped | POST /v1/branches; POST /v1/organizations/:orgId/branches | OG-09 |
| branch:read | Read branches | Organization-scoped | GET /v1/branches; GET /v1/branches/:id; GET /v1/organizations/:orgId/branches | OG-10 |
| branch:update | Update branches | Organization-scoped | PATCH /v1/branches/:id | OG-11 |
| membership-plan:create | Create membership plans | Organization-scoped | POST /v1/membership-plans | OG-39 |
| membership-plan:read | Read membership plans | Organization-scoped | GET /v1/membership-plans; GET /v1/membership-plans/:id | OG-40 |
| membership-plan:update | Update membership plans | Organization-scoped | PATCH /v1/membership-plans/:id | OG-41 |
| membership:cancel | Cancel memberships | Organization-scoped | POST /v1/memberships/:id/cancel | OG-42 |
| membership:create | Create memberships | Organization-scoped | POST /v1/memberships | OG-43 |
| membership:freeze | Freeze memberships | Organization-scoped | POST /v1/memberships/:id/freeze | OG-45 |
| membership:pause | Pause memberships | Organization-scoped | POST /v1/memberships/:id/pause | OG-46 |
| membership:read | Read memberships | Organization-scoped | GET /v1/memberships; GET /v1/memberships/:id; GET /v1/memberships/member/:memberId | OG-47 |
| membership:resume | Resume memberships | Organization-scoped | POST /v1/memberships/:id/resume | OG-48 |
| membership:unfreeze | Unfreeze memberships | Organization-scoped | POST /v1/memberships/:id/unfreeze | OG-50 |
| membership:update | Update memberships | Organization-scoped | PATCH /v1/memberships/:id; POST /v1/memberships/:id/discount | OG-51 |
| organization:create | Create organizations | System-wide | POST /v1/organizations | SG-CREATE |
| organization:read | Read organizations | System-wide | GET /v1/organizations; GET /v1/organizations/:id | SG-READ |
| organization:update | Update organizations | System-wide | PATCH /v1/organizations/:id | SG-UPDATE |
| tenant-settings:create | Create tenant settings | Organization-scoped | POST /v1/organizations/:orgId/tenant-settings | OG-58 |
| tenant-settings:read | Read tenant settings | Organization-scoped | GET /v1/organizations/:orgId/tenant-settings | OG-59 |
| tenant-settings:update | Update tenant settings | Organization-scoped | PATCH /v1/organizations/:orgId/tenant-settings | OG-60 |
