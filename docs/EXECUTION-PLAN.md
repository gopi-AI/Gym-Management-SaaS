# Authorized continuation campaign

Started 1 December 2026, resumed 2 December 2026. Authority is the attached continuation request. Delivery baseline is main 9c11f0d3cd4d8aca95f29964d90e413711512e31. Integration branch is integration/continuation-20261201.

## Stage 2 decision

READY WITH CONDITIONS. Original HEAD ccc5bccb and main have identical tree 3445cd051100b40a1033709d21555861ffef27ed. Main retains #61 ancestry. Original dirty work remains in Gym-Management-SaaS. Candidate aa6792f6 is based on afc6bf7b and its 18 changed paths are disjoint from the six #61 paths. Independent read-only review found the four approved authorization decisions implemented. Runtime verification remains required.

## Dependencies and milestones

```mermaid
flowchart TD
  S[Stage 2 baseline and isolated worktree] --> A[P0-05 authorization]
  S --> C[P0-01/02 contracts]
  S --> D[P2-06 Diet SQL]
  S --> F[Frontend tenant cache]
  S --> DB[P0-03 isolated migration verification]
  A --> M[P2-07 settled Measurement decisions]
  A --> O[P0-06 outbox]
  DB --> O
  DB --> L[P2-08 loyalty concurrency]
  A --> R[DEF-26 reconciliation]
  O --> V[Final integrated verification]
  M --> V
  L --> V
  C --> V
  D --> V
  F --> V
  R --> V
```

| Task | Requirements and acceptance | Focused verification |
|---|---|---|
| P0-05 | docs/p0-05-authorization-decisions.md D1 membership before permissions, D2 active org/member/role/permission, A-1 authentication-only exceptions, C-1 system catalog. Preserve #61 and exact ten-02 refusal | identity, permissions guard and tenancy suites, real PostgreSQL integration, live tenancy gate |
| P0-06 | docs/task-backlog.md P0-06 and event-contracts.md. Atomic claims, ownership-sensitive completion/failure, stale worker rejection, transactional publication and inbox idempotency | outbox/inbox worker suites and real concurrent PostgreSQL transactions |
| Frontend cache | CLAUDE.md tenancy rules and confirmed takeover defect. Tenant switch and late responses cannot expose prior tenant results | React Query switch, retry and stale response regressions, web suite |
| P2-06 | phase2-scoping-plan.md Diet reads. Correct actual nutrition-log table and preserve scoped aggregation | candidate 5639f0f8 unit and real PostgreSQL cases |
| P2-07 | original P2-07 verification plan v1.0.6 in original worktree. D01 URL authority/optional query ID, D02 identical foreign/missing 404, D04 inactive write refusal with readable history, D05 authenticated actor | controller/service tests, PostgreSQL and HTTP checks. D03 and E8 remain blocked |
| P2-08 | phase2-scoping-plan.md section 5 and Q17–22. Unique org/member account, approved per-trigger caps and atomic balances/ledger/outbox under concurrency | concurrent initial/existing accounts, caps, independent tenants and rollback in PostgreSQL |
| P0-01/02 | task-backlog.md workspace/contracts requirements. Built package entry point resolves and consumers compile | package build, runtime import, consumer typecheck, backend/web builds |
| P0-03 | database-plan.md and both backlog P0-03 entries. Fresh migrations, repeat replay, schema and scoped CRUD consistency | disposable PostgreSQL migrations twice, relevant integration suites and schema inspection |
| DEF-26 | reconcile corrected evidence register and lifecycle proposal with P0-05 decisions | record conflicting approvals and applicable gate contracts. Implement only explicitly approved behavior |

Read relevant original requirements before each change. Reproduce defects where feasible, reuse candidates, write meaningful regressions, run focused tests, review security and scope, commit each task and checkpoint state. Milestones require affected suites, typecheck/lint and isolation checks. Final verification requires full backend/web suites, production builds, typechecks/lint, real PostgreSQL/Redis, applicable HTTP gates and Playwright journeys. Record exact commands, revision and limits. A passing mock cannot replace database or HTTP evidence.

Use new bounded localhost-only PostgreSQL/Redis instances after verifying ports and volumes. Existing services occupy 5432, 5433 and 6379. API gate requires a synthetic environment and --keep to preserve its database. Its Redis initialization flushes an index, so inspect and address that operation before running under the prohibition on destructive operations.
