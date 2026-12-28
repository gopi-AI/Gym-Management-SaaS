# WP-04C2-P1-C1 exact arithmetic completion

## State

GAP-A..GAP-E and the narrow R-04 boundary are implemented and committed. The mandatory PostgreSQL
campaign did NOT complete: every database-gated suite aborted in beforeAll with Jest 5000 ms hook
timeout while three suites and a full tsc ran concurrently (raw/pg-*.log). That is a harness timeout,
not an assertion failure, and no PostgreSQL result is claimed.

## Measured

- Root typecheck: 0 errors (after repairing a real import regression in dunning.service.ts).
- money.spec.ts: 15/15, including 4 new C1 oracle cases (outstanding balance, credit-note ratio,
  refusal of malformed stored money, refundable/creditable differences).
- Residual float-money census over the six services: none (only a comment matches).
- PostgreSQL suites: NOT RUN (hook timeout). Compiled 147-check gate: NOT RUN.
- Lint, builds, loyalty/outbox/membership suites: NOT RUN.

## Required next step

Re-run the database suites sequentially with the documented longer hook budget (--testTimeout=18000,
as WP-04D used) on an idle host, then the compiled gate. The R-04 HTTP classification is established
by construction and typecheck only.

F-22 OPEN; F-11 PARTIAL; ML-08 unresolved; WP-04C1A deferred; F-21d/F-32/F-38/F-46 OPEN;
R-07 unresolved; R-04 PARTIAL; pilot NO-GO; production NO-GO.
