#!/usr/bin/env bash
# SEC-04 affected real-PostgreSQL member integration spec replay.
# Usage: verify-integration.sh <empty-output-dir>
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-integration.sh <empty-output-dir>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

unset JWT_SECRET || true

SUFFIX="$(openssl rand -hex 4)"
PG="sec04-int-pg-$SUFFIX"
REDIS="sec04-int-redis-$SUFFIX"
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
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres \
  REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=15

run_case() {
  label="$1"; spec="$2"
  db="gym_verify_sec04_${SUFFIX}_${label}"
  docker exec "$PG" createdb -U postgres "$db"
  export DB_DATABASE="$db"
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

set +e
run_case member_resource_ownership src/members/services/member-resource-ownership.integration.spec.ts; E1=$?
run_case members_service src/members/services/members.service.integration.spec.ts; E2=$?
run_case measurement_logs src/members/services/measurement-logs.integration.spec.ts; E3=$?
run_case membership_discount_ambiguity src/memberships/services/membership-discount-ambiguity.integration.spec.ts; E4=$?
run_case memberships_active_slot src/memberships/services/memberships-active-slot.integration.spec.ts; E5=$?
run_case memberships_discount_renewal src/memberships/services/memberships-discount-renewal.integration.spec.ts; E6=$?
run_case memberships_extend_transfer src/memberships/services/memberships-extend-transfer.integration.spec.ts; E7=$?
run_case memberships_lifecycle src/memberships/services/memberships-lifecycle.integration.spec.ts; E8=$?
run_case renewal_cancellation src/memberships/services/renewal-cancellation.integration.spec.ts; E9=$?
echo "exits=$E1,$E2,$E3,$E4,$E5,$E6,$E7,$E8,$E9"
DB15_AFTER="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
echo "redis_db15_dbsize_after=$DB15_AFTER"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec04-int' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
} > "$OUT/cleanup.txt"

if [ "$E1" -ne 0 ] || [ "$E2" -ne 0 ] || [ "$E3" -ne 0 ] || [ "$E4" -ne 0 ] || [ "$E5" -ne 0 ] || [ "$E6" -ne 0 ] || [ "$E7" -ne 0 ] || [ "$E8" -ne 0 ] || [ "$E9" -ne 0 ] || [ "$DB15_AFTER" != "0" ]; then
  exit 1
fi
exit 0
