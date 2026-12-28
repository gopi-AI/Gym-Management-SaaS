# CUR-11 PT package currency compatibility

Bounded closure applies to new PT package creation on the continuation
baseline `ce7e18759f8c4a015615c9a40b8602261370168a`, tree
`d9a714f374ecd148369a4261fd0cb7975764df81`. The isolated worktree started clean.
[CUR-11](../p003b1-permission-provisioning-20261204/owner-decisions.md#ratified-currency-and-monetary-decisions) · [Shared registry](../../../src/shared/currency/release-currencies.ts) ·
[Prior PT HTTP acceptance](../p3-11-p3-12-http-20261213/README.md)

Package creation previously normalized explicit currency and accepted the stored
organization default without checking either against CUR-11. The DTO checked
type and length. This allowed a new package to persist with a currency that
PT-OD-01A would reject when enrolling. The package service now validates the
resolved currency while holding the existing organization currency lock and
before obtaining the write repository. It checks ASCII code syntax, retains
existing explicit ASCII case normalization, and checks membership in the
existing shared registry. Only omitted input inherits the organization's
stored currency. A malformed or unsupported result raises the established
Nest `BadRequestException` and leaves no partial business writes.

The source route and writer census found only `PtPackagesService.create` for
package writes. The shipped application has no package-create route or
package-update path. The HTTP verifier mounts a disposable test-only Nest
controller with the production DTO, guards, tenant interceptor and service.
It also drives the shipped payout and cancellation controllers for historical
fixtures. The verifier is outside the application build and changes no public
contract. Historical package reads use the existing service.

## Verification

| Coverage | Executed result |
| --- | --- |
| Seven explicit and seven inherited approved codes | All 14 returned HTTP 201 with the exact approved value in PostgreSQL. |
| Explicit normalization and precedence | Lowercase `gbp` stored `GBP`. Explicit `AUD` stored on the KWD-default organization. Each successful request changed exactly one package row. |
| Unsupported effective currency | Explicit and inherited KWD, JPY and CHF all returned HTTP 400. |
| Malformed explicit currency | `1X?`, Unicode `UſD`, empty and short strings, a number, explicit null and a trailing space all returned HTTP 400. A unit test also refused a malformed historical default read under the lock. |
| Atomicity and historical snapshots | Before/after comparisons across 32 PT, Finance, tenancy and outbox relations matched on each of the 13 refusals. Historical JPY and CHF packages remained readable, and their original package rows and earned events matched after verification. |
| Historical payout and clawback | The shipped payout create/process/detail returned 201/200/200, kept the booked JPY 0.31 and produced exactly one matching paid event. The shipped cancellation returned 200, retained CHF 7.45 and produced exactly one matching clawback event. Other rows matched their prior state. |

The primary compiled probe recorded **33 passed, 0 failed, 0 skipped**, exit 0,
on PostgreSQL 16.15 with 67 applied migrations and disposable Redis. Relevant
backend suites passed **98 tests across four suites**. The existing real-DB
PT-package currency-freeze case passed in isolation. Root typecheck and lint
passed. The accepted arithmetic, PostgreSQL and 39-case HTTP evidence carried
forward without replay of their corpora.
[Primary persisted-state receipt](raw/primary.json) ·
[Backend regression results](raw/backend-regression.txt) ·
[Independent review](independent-review.md) ·
[Preservation](raw/preservation.txt) · [Primary cleanup](raw/primary-cleanup.txt)

## Reproduce the bounded probe

Build using Node 24 and locked dependencies. Provision dedicated PostgreSQL 16
and Redis 7 at separate loopback ports. Use a fresh database with a name
beginning `gym_test_cur11_pt_` and Redis index 15. Supply the normal database
and Redis environment settings, `NODE_ENV=test`, distinct synthetic access
and refresh signing secrets, `DB_MIGRATIONS_RUN=true`, `WORKERS_ENABLED=false`
and `AI_ENABLED=false`. Run the following from the verification worktree:

```bash
node docs/evidence/cur11-pt-package-currency-20261213/verify.cjs
```

Require an exit-0 receipt containing all 33 PASS cases. The test-only
listener binds an ephemeral loopback port. The verifier terminates the process
after HTTP and PostgreSQL close so an idle cache client cannot keep it alive.
The retained receipts exclude the request logs. During setup, a readiness check
first encountered Redis startup and a subsequent fixture login lacked the
required refresh secret. Neither attempt exercised a package request. The
accepted run used a fresh database, a ready cache and separate synthetic keys.

## Remaining obligations

The PT package-create slice of CUR-11 is closed locally. Global CUR-11
compatibility, F-22, WP-04 and formal WP-05 disposition remain open.
Payout-create identity, post-payout recovery, refund-triggered clawback,
ledger posting, confirmed disbursement and WP-04C3 keep their existing
dispositions. O-2, IN-10 and operational ownership remain gated. Pilot and
production remain **NO-GO**.
