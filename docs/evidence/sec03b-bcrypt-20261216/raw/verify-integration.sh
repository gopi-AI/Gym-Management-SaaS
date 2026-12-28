#!/usr/bin/env bash
# SEC-03B affected real-PostgreSQL/Redis integration spec replay.
# Usage: verify-integration.sh <empty-output-dir>
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-integration.sh <empty-output-dir>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

# CI does not export JWT_SECRET for Jest; keep it out of this environment.
unset JWT_SECRET || true

SUFFIX="$(openssl rand -hex 4)"
PG="sec03b-bcrypt-int-pg-$SUFFIX"
REDIS="sec03b-bcrypt-int-redis-$SUFFIX"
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
  db="gym_verify_sec03b_${SUFFIX}_${label}"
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
run_case identity_authorization src/identity/services/identity-authorization.integration.spec.ts; E1=$?
run_case mfa_enable_reauth src/identity/services/mfa-enable-reauth.integration.spec.ts; E2=$?
run_case permissions_guard src/shared/auth/permissions.guard.integration.spec.ts; E3=$?
run_case def15_cache_hang src/shared/auth/def-15-cache-hang.integration.spec.ts; E4=$?
run_case branches_service src/tenancy/services/branches.service.integration.spec.ts; E5=$?
run_case branch_settings src/tenancy/services/branch-settings.service.integration.spec.ts; E6=$?
echo "exits=$E1,$E2,$E3,$E4,$E5,$E6"
DB15_AFTER="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
echo "redis_db15_dbsize_after=$DB15_AFTER"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec03b-bcrypt-int' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
} > "$OUT/cleanup.txt"

if [ "$E1" -ne 0 ] || [ "$E2" -ne 0 ] || [ "$E3" -ne 0 ] || [ "$E4" -ne 0 ] || [ "$E5" -ne 0 ] || [ "$E6" -ne 0 ] || [ "$DB15_AFTER" != "0" ]; then
  exit 1
fi
exit 0
