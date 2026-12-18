# F-47 — An already-issued access token retains an existing grant after user deactivation

**Disposition OPEN.** P0-03B2 confirmed the behavior on an isolated synthetic PostgreSQL 16.15 database with the compiled candidate, Redis and loopback binding. A synthetic active user with tenant membership and an existing `finance:read` grant authenticated through the ordinary login route. The fixture deactivated that user by changing the user row, leaving the existing membership, role and permission intact.

| Request | Observed |
|---|---:|
| Fresh login after user deactivation | 401 |
| `GET /v1/invoices` with the already-issued access token | 200 |
| Explicit logout with that token | 200 |
| The same invoice request after logout | 401 |

The request guard in `src/shared/auth/jwt-auth.guard.ts` checks the bearer token, access purpose and Redis blacklist. It sets the request identity from token claims. The organization authorization path in `src/identity/services/identity.service.ts` checks the current organization, membership, role and permission, without a current account status check. The login path checks `IDENTITY_USERS.is_active`. The resulting exposure is bounded by the token lifetime or explicit revocation for the observed path. The successful request established that the read passed authorization on an isolated fixture with an empty invoice list. Other routes, production account-deactivation workflows and token lifetimes require separate verification.

Before enabling new privileged grants, authorize a bounded remediation that enforces inactive-user access denial for already-issued credentials and verifies revocation, legitimate active access, cache outage behavior, P0-05 denial order and relevant session handling. The owner can decide whether enforcement belongs in the deactivation/revocation workflow, the request path, or both after evaluating failure cases. [Sanitized observation](raw/deactivated-token.json)
