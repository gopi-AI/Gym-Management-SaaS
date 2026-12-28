#!/usr/bin/env bash
# SEC-07 affected real-PostgreSQL / Redis integration replay.
# Usage: verify-integration.sh <absolute-empty-output-dir>
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-integration.sh <absolute-empty-output-dir>}"
[[ "$OUT" = /* ]] || { echo "output directory must be an absolute path: $OUT" >&2; exit 64; }
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

unset JWT_SECRET || true

SUFFIX="$(openssl rand -hex 4)"
PG="sec07n-int-pg-$SUFFIX"
REDIS="sec07n-int-redis-$SUFFIX"
cleanup() {
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run --pull=never -d --rm --name "$PG" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U postgres -d postgres >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG" pg_isready -U postgres -d postgres >/dev/null
for _ in $(seq 1 30); do
  [ "$(docker exec "$REDIS" redis-cli ping 2>/dev/null || true)" = "PONG" ] && break
  sleep 1
done
[ "$(docker exec "$REDIS" redis-cli ping)" = "PONG" ]

PGPORT="$(docker port "$PG" 5432/tcp | head -n1 | awk -F: '{print $NF}')"
RPORT="$(docker port "$REDIS" 6379/tcp | head -n1 | awk -F: '{print $NF}')"
echo "integration_pg_port=$PGPORT redis_port=$RPORT"
echo "redis_db15_dbsize_before=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"

cd "$ROOT"

run_db_case() {
  label="$1"; spec="$2"; db="$3"
  docker exec "$PG" createdb -U postgres "$db"
  export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres \
    DB_DATABASE="$db" OUTBOX_TEST_DATABASE="$db" REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=15
  npm run migration:run > "$OUT/migrations-$label.log" 2>&1
  node -e 'const {Client}=require("pg");(async()=>{const c=new Client({host:"127.0.0.1",port:Number(process.env.DB_PORT),user:"postgres",password:"postgres",database:process.env.DB_DATABASE});await c.connect();const r=await c.query("SELECT count(*)::int AS n FROM typeorm_migrations");console.log(r.rows[0].n);await c.end();})()' > "$OUT/migration-count-$label.txt"
  count="$(tr -d '\n' < "$OUT/migration-count-$label.txt")"
  echo "$label migrations_count=$count"
  if [ "$count" != "68" ]; then
    echo "$label expected 68 migrations, got $count" >&2
    return 1
  fi
  env RUN_DB_INTEGRATION=1 NODE_ENV=test \
    npx jest "$spec" --runInBand --json --outputFile="$OUT/jest-$label.json" \
    > "$OUT/jest-$label.log" 2>&1
  ec=$?
  echo "$label exit=$ec"
  grep -E 'Test Suites:|Tests:|Snapshots:|Time:' "$OUT/jest-$label.log" | tail -4
  return "$ec"
}

run_redis_case() {
  label="$1"; spec="$2"
  env -u JWT_SECRET RUN_DB_INTEGRATION=1 REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=15 \
    npx jest "$spec" --runInBand --json --outputFile="$OUT/jest-$label.json" \
    > "$OUT/jest-$label.log" 2>&1
  ec=$?
  echo "$label exit=$ec"
  grep -E 'Test Suites:|Tests:|Snapshots:|Time:' "$OUT/jest-$label.log" | tail -4
  return "$ec"
}

set +e
failures=0
run_db_case permissions_guard src/shared/auth/permissions.guard.integration.spec.ts gym_scratch_sec07n_permissions_guard; failures=$((failures + $?))
run_db_case identity_authorization src/identity/services/identity-authorization.integration.spec.ts gym_scratch_sec07n_identity_authz; failures=$((failures + $?))
run_db_case mfa_enable_reauth src/identity/services/mfa-enable-reauth.integration.spec.ts gym_scratch_sec07n_mfa_reauth; failures=$((failures + $?))
run_db_case branches_service src/tenancy/services/branches.service.integration.spec.ts gym_scratch_sec07n_branches; failures=$((failures + $?))
run_db_case branch_settings src/tenancy/services/branch-settings.service.integration.spec.ts gym_scratch_sec07n_branch_settings; failures=$((failures + $?))
run_db_case outbox_lease src/shared/outbox/outbox-lease.integration.spec.ts gym_test_outbox_sec07n; failures=$((failures + $?))
run_db_case webhook_event_lease src/finance/services/webhook-event-lease.integration.spec.ts gym_scratch_sec07n_webhook_lease; failures=$((failures + $?))
run_db_case payment_identity src/finance/services/payment-identity.integration.spec.ts gym_test_c1a_identity; failures=$((failures + $?))
run_db_case manual_settlement src/finance/services/manual-settlement.integration.spec.ts gym_test_wp04b_manual; failures=$((failures + $?))
run_db_case members_service src/members/services/members.service.integration.spec.ts gym_scratch_sec07n_members_service; failures=$((failures + $?))
run_db_case member_resources src/members/services/member-resource-ownership.integration.spec.ts gym_scratch_sec07n_member_resources; failures=$((failures + $?))
run_redis_case def15_cache_hang src/shared/auth/def-15-cache-hang.integration.spec.ts; failures=$((failures + $?))
run_redis_case throttler_storage src/shared/throttling/redis-throttler-storage.integration.spec.ts; failures=$((failures + $?))
echo "case_failures=$failures"
echo "redis_db15_dbsize_after=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
DB15_AFTER="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec07n-int' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
} > "$OUT/cleanup.txt"

if [ "$failures" -ne 0 ] || [ "$DB15_AFTER" != "0" ]; then
  exit 1
fi
exit 0
