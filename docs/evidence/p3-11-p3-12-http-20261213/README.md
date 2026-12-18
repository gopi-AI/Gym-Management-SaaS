# P3-11 and P3-12 local HTTP acceptance

The continuation baseline was `8b745d0985526d3ba8770292c406b17b39b6d5eb`
with tree `160c47657e290baea6c8adda4b48a00987e55c58`. The verification
worktree started clean. This package credits the new local HTTP evidence to
P3-11, P3-12 and R03. The accepted PT-OD-01A PostgreSQL receipt and prior
`pt-01..03` carry forward. Formal WP-05 assignment is unverified.
[Accepted PT evidence](../p3-11-p3-12-arithmetic-20261213/README.md) ·
[Phase 3 criteria](../../task-backlog.md#p3-11-pt-enrollment-cancellation--commission-clawback) ·
[P0-05 authority](../../p0-05-authorization-decisions.md) ·
[R03](../../EXECUTION-PLAN.md#current-release-requirements)

## Executed matrix

The frozen candidate passed **39 checks, 0 failed, 0 skipped**, including one
fixture check and 41 requests to the four PT operations. It booted the actual
compiled Nest application on PostgreSQL 16.15 with 67 applied migrations and
disposable Redis. Two tenant fixtures and six active users used real
registration and login. The PostgreSQL reader checked committed state
independently of the HTTP response, including a whole-row comparison across
27 PT, Finance and outbox relations around each denial.

| Scenario | Cancel | Create | Process | Detail |
| --- | --- | --- | --- | --- |
| Correct single tenant grant | `pt:delete` → 200 | `pt:payout` → 201 | `pt:payout` → 200 | `pt:read` → 200 |
| Absent and invalid bearer | 401 / 401 | 401 / 401 | 401 / 401 | 401 / 401 |
| Authenticated nonmember with global PT grants | 403 membership refusal | 403 membership refusal | 403 membership refusal | 403 membership refusal |
| Active member without PT grants | 403 `pt:delete` missing | 403 `pt:payout` missing | 403 `pt:payout` missing | 403 `pt:read` missing |
| Active member with all three PT grants globally and none in the tenant | 403 | 403 | 403 | 403 |
| Each of the other two single tenant grants | 403 / 403 | 403 / 403 | 403 / 403 | 403 / 403 |
| Real foreign resource / absent UUID | Identical 404 / 404 | Foreign eligible commission excluded | Identical 404 / 404 | Identical 404 / 404 |
| Completed enrollment | 409 with no changes | | | |
| Repeat after a successful write | 409 with no changes | | 409 with no changes | |

[Executed cases and evidence](raw/primary.json) · [Expected case inventory](raw/case-inventory.tsv)

- The cancelled enrollment remained present with its commission, which moved
  from `earned` to `clawed_back` at the booked **INR 7.45**. The database
  contained exactly one matching `TrainerCommissionClawedBack.v1` event.
  The change set contained only that enrollment, commission and outbox row.
- The payout snapshot included only the two earned INR commissions on the
  inclusive date boundaries. It excluded an earlier row, a later row, an
  in-period USD row, an in-period clawed-back row and an unreserved earned
  INR row in the second tenant. The second tenant also had a populated
  pending run for the foreign-ID checks.
- The processed run and detail contained two paid items, **INR 0.11** and
  **INR 12.34**. PostgreSQL independently summed booked, snapshot and paid
  amounts to **INR 12.45** in each column. Both commissions were paid and
  each had exactly one matching `TrainerCommissionPaid.v1` event. Every
  row outside the asserted PT changes, including every Finance and
  foreign-tenant row, matched its prior state.
- Membership checks returned exactly `Access to this organization is not allowed`.
  Active members without the route grant received the corresponding
  `Missing permission pt:<action>` message. Authentication and scoped 404
  responses carried only the existing HTTP error fields and messages. Every
  denial preserved the measured rows and every detail read was read-only.

## Reproduction and preservation

Use Node 24, the delivered lockfile and a clean checkout. The primary run used
`npm ci --offline --no-audit --no-fund`, `npm run build --workspace=@gym-management/contracts`
and `npm run build`. Root typecheck and lint passed. The [build stamp](raw/build-info.json)
pins the application source fingerprint. The [reviewed-input manifest](raw/reviewed-inputs.sha256)
pins the gate, the added cases and the compiled entrypoint at verification.

Provision fresh PostgreSQL 16 and Redis 7 containers with loopback-only mapped
ports, disposable storage and synthetic configuration. Set
`DEV_DB_PUBLISHED_PORT` from the actual PostgreSQL mapping, and `REDIS_HOST`
and `REDIS_PORT` from the isolated Redis mapping. Use a local synthetic env
file with `DB_HOST`, `DB_PORT`, `DB_USERNAME`, an unused `DB_DATABASE`
name and `REDIS_DATABASE=0`. The gate creates and drops its own
`gym_gate_*` database and uses Redis index 15. From the repository root run:

```bash
node scripts/api-gate.js --only=pt-acceptance --list-checks
node scripts/api-gate.js --built --only=pt-acceptance --env-path=<synthetic-env> \
  --scratch-name=gym_gate_pt_http_verify --redis-db=15 --log=<scratch-app-log> --json
```

Require the exact 39 IDs, all PASS. A preliminary run passed the same 39
checks. Independent static review requested explicit assertions for the two
existing JWT error messages, which the frozen candidate verifies. The new group is opt-in. The default gate's original 147 definitions compare
byte-for-byte in the inventory. Neither run
re-executed the accepted `pt-01..03` or the PostgreSQL arithmetic corpus.
[Primary cleanup](raw/primary-cleanup.txt) · [Preservation receipt](raw/preservation.txt) ·
[Independent review](independent-review.md)

## Remaining obligations

The local HTTP criteria in this package are verified. Production PT grants
and onboarding remain with F-38 and P0-03B3. Package currency compatibility,
post-payout cancellation, payout-create identity and empty-run behavior,
Finance refund-triggered clawback, payout ledger treatment, and confirmed
disbursement remain for their existing owner dispositions. WP-04C3 still
requires runtime and external evidence, durable discrepancies and operator
resolution. WP-04 remains OPEN, F-11 remains PARTIAL and F-22 remains OPEN.
O-2, IN-10 and operational ownership remain gated. Pilot and production
remain **NO-GO**.
