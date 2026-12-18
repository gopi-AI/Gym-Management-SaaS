# Repository engineering rules

Read CLAUDE.md, the committed .clinerules and the approved requirements relevant to each task. Preserve historical approval records. Existing implementation is evidence of behavior, and business decisions require their recorded authority.

Enforce Auth Identity → Tenant Context → RBAC → Scoped Service → Scoped DB Query. Scope every tenant read and mutation by the authorized organization. Application-layer isolation is the approved architecture. Preserve P0-05 route exceptions, DEF-07, DEF-22 and DEF-23. Domain writes and their outbox records share one transaction. Account for retries, concurrent operations and rollback.

Use existing NestJS, TypeORM and React Query patterns. Keep changes scoped, explicit and readable. UI data access belongs in dedicated hooks. Tests must cover positive, negative and relevant concurrency behavior. Execute checks and record observed results and limitations.

Preserve existing dirty worktrees and Git history. Campaign work belongs in isolated worktrees. Local commits are authorized for this campaign. Remote publication, merging, deployment, destructive database operations and production access require separate authorization. Use disposable local infrastructure with synthetic data.

Consult docs/EXECUTION-PLAN.md and docs/EXECUTION-STATE.md for this campaign. Measurement D-03/E-8, DEF-18 fencing, Diet D6 closure, backup execution, BR-01, EA-9/10, Phase 3 owner closure and Phase 4 entry remain outside implementation authority.
