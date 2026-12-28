#!/usr/bin/env bash
# SEC-07 baseline-control confirmation that the 65-migration historical fixture
# specs fail identically on the accepted baseline against 68 published migrations.
# Usage: verify-stale-fixture-baseline.sh <absolute-empty-output-dir>
set -euo pipefail

BASELINE="${BASELINE_ROOT:-/home/cyberbeast/Projects/gym-saas-sec07-baseline-4987e4fd}"
OUT="${1:?usage: verify-stale-fixture-baseline.sh <absolute-empty-output-dir>}"
[[ "$OUT" = /* ]] || { echo "output directory must be an absolute path: $OUT" >&2; exit 64; }
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

unset JWT_SECRET || true
SUFFIX="$(openssl rand -hex 4)"
PG="sec07n-stale-pg-$SUFFIX"
REDIS="sec07n-stale-redis-$SUFFIX"
cleanup() { docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run --pull=never -d --rm --name "$PG" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null
for _ in $(seq 1 30); do docker exec "$PG" pg_isready -U postgres -d postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec "$PG" pg_isready -U postgres -d postgres >/dev/null
for _ in $(seq 1 30); do [ "$(docker exec "$REDIS" redis-cli ping 2>/dev/null || true)" = "PONG" ] && break; sleep 1; done
[ "$(docker exec "$REDIS" redis-cli ping)" = "PONG" ]
PGPORT="$(docker port "$PG" 5432/tcp | head -n1 | awk -F: '{print $NF}')"
RPORT="$(docker port "$REDIS" 6379/tcp | head -n1 | awk -F: '{print $NF}')"
DB=gym_test_wp04b_manual
docker exec "$PG" createdb -U postgres "$DB"

cd "$BASELINE"
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE="$DB"
export REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=15
npm run migration:run > "$OUT/migrations.log" 2>&1
node -e 'const {Client}=require("pg");(async()=>{const c=new Client({host:"127.0.0.1",port:Number(process.env.DB_PORT),user:"postgres",password:"postgres",database:process.env.DB_DATABASE});await c.connect();const r=await c.query("SELECT count(*)::int AS n FROM typeorm_migrations");console.log(r.rows[0].n);await c.end();})()' > "$OUT/migration-count.txt"
echo "baseline_stale_fixture migrations_count=$(tr -d '\n' < "$OUT/migration-count.txt") db=$DB"

set +e
for case in manual_settlement:src/finance/services/manual-settlement.integration.spec.ts webhook_event_lease:src/finance/services/webhook-event-lease.integration.spec.ts; do
  label="${case%%:*}"; spec="${case#*:}"
  env RUN_DB_INTEGRATION=1 NODE_ENV=test npx jest "$spec" --runInBand --json --outputFile="$OUT/jest-$label.json" > "$OUT/jest-$label.log" 2>&1
  code=$?
  echo "$label baseline_exit=$code"
  grep -E 'Test Suites:|Tests:|Historical fixture requires' "$OUT/jest-$label.log" | tail -3
done
set -e
echo "redis_db15_dbsize_after=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec07n-stale' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
} > "$OUT/cleanup.txt"
exit 0
