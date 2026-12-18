#!/usr/bin/env bash
# WP-04C2-P4 — Batch D: full mandatory gated PostgreSQL integration inventory.
# Sequential (resource intensive). One owned scratch database per stage.
# Owned resources: wp04c2p4-pg 127.0.0.1:55432, wp04c2p4-redis 127.0.0.1:56379.
set -u
cd /home/cyberbeast/Projects/gym-saas-campaign-20261201 || exit 90
RAW=/tmp/wp04c2p4/raw
COMMON=(env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch
        DB_PASSWORD=scratchpw REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15)
: > "$RAW/d-runner.txt"
stage() {
  local name=$1 db=$2 timeout=$3; shift 3
  echo "### START $name $(date -Is)" | tee -a "$RAW/d-runner.txt"
  "${COMMON[@]}" DB_DATABASE="$db" npx jest --runInBand --verbose \
      --testTimeout="$timeout" "$@" > "$RAW/d-$name.txt" 2>&1
  local code=$?
  local line
  line=$(grep -E '^Tests: ' "$RAW/d-$name.txt" | tail -1)
  echo "### END $name ${line:-NO-TESTS-LINE} EXIT=$code" | tee -a "$RAW/d-runner.txt"
  echo "$code" > "$RAW/d-$name.exit"
}
stage p4-provider     gym_test_p4_provider    18000 --runTestsByPath src/finance/services/provider-currency.integration.spec.ts
stage precision       gym_test_p1_precision    18000 --runTestsByPath src/finance/services/monetary-precision.integration.spec.ts
stage numbering       gym_test_wp04d_counter   18000 --runTestsByPath src/finance/services/invoice-numbering.integration.spec.ts
stage manual          gym_test_wp04b_manual    18000 --runTestsByPath src/finance/services/manual-settlement.integration.spec.ts
stage webhook         gym_test_p1_webhook      18000 --runTestsByPath src/finance/services/webhook-event-lease.integration.spec.ts
stage renewal         gym_test_wp02d_slots     18000 --runTestsByPath src/memberships/services/memberships-discount-renewal.integration.spec.ts src/memberships/services/membership-discount-ambiguity.integration.spec.ts
stage active-slot     gym_test_wp02d_slots     18000 --runTestsByPath src/memberships/services/memberships-active-slot.integration.spec.ts
stage lifecycle       gym_test_wp02c_regress   18000 --runTestsByPath src/memberships/services/memberships-lifecycle.integration.spec.ts
stage extend          gym_test_wp02c_regress   18000 --runTestsByPath src/memberships/services/memberships-extend-transfer.integration.spec.ts
stage crm             gym_test_wp02e_convert   18000 --runTestsByPath src/crm/services/conversion-integrity.integration.spec.ts
stage transactional   gym_test_wp02b_atomic    18000 --runTestsByPath src/crm/services/transactional-publication.integration.spec.ts
stage loyalty         gym_test_wp02a_loyalty   20000 src/loyalty
echo "### START outbox $(date -Is)" | tee -a "$RAW/d-runner.txt"
"${COMMON[@]}" DB_DATABASE=gym_test_outbox_c2p1v2 OUTBOX_TEST_DATABASE=gym_test_outbox_c2p1v2 npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/shared/outbox/outbox-lease.integration.spec.ts > "$RAW/d-outbox.txt" 2>&1
outbox_code=$?
echo "### END outbox $(grep -E '^Tests: ' "$RAW/d-outbox.txt" | tail -1) EXIT=$outbox_code" | tee -a "$RAW/d-runner.txt"
echo "$outbox_code" > "$RAW/d-outbox.exit"
stage authz           gym_test_authz_c2p1v2    18000 --runTestsByPath src/shared/auth/permissions.guard.integration.spec.ts src/identity/services/identity-authorization.integration.spec.ts src/members/services/member-resource-ownership.integration.spec.ts
stage p2-currency     gym_test_p2_currency     18000 --runTestsByPath src/finance/services/currency-representation.integration.spec.ts
stage tenancy         gym_test_tenancy_c2p1v2  18000 --runTestsByPath src/inventory/services/inventory-tenancy.integration.spec.ts src/tenancy/services/branches.service.integration.spec.ts src/tenancy/services/branch-settings.service.integration.spec.ts src/members/services/members.service.integration.spec.ts src/members/services/measurement-logs.integration.spec.ts src/identity/services/mfa-enable-reauth.integration.spec.ts
stage gap-diet        gym_test_tenancy_c2p1v2  18000 --runTestsByPath src/diet/services/diet-meal-templates.integration.spec.ts src/diet/services/diet-tab.integration.spec.ts
stage gap-def15       gym_test_authz_c2p1v2    18000 --runTestsByPath src/shared/auth/def-15-cache-hang.integration.spec.ts
stage gap-throttling  gym_test_authz_c2p1v2    18000 --runTestsByPath src/shared/throttling/redis-throttler-storage.integration.spec.ts
stage p3-freeze       gym_test_p3_currency     18000 --runTestsByPath src/finance/services/currency-freeze.integration.spec.ts
echo "### ALL D STAGES FINISHED $(date -Is)" | tee -a "$RAW/d-runner.txt"
