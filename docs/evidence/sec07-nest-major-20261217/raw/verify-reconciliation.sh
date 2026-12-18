#!/usr/bin/env bash
# SEC-07 runtime settlement / reconciliation integration replay (WP-04C3 spec).
# Usage: verify-reconciliation.sh <absolute-empty-output-dir>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-reconciliation.sh <absolute-empty-output-dir>}"
[[ "$OUT" = /* ]] || { echo "output directory must be an absolute path: $OUT" >&2; exit 64; }
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

unset JWT_SECRET || true
SUFFIX="$(openssl rand -hex 4)"
PG="sec07n-rec-pg-$SUFFIX"
REDIS="sec07n-rec-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec07n-rec.XXXXXX)"
cleanup() {
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$TMP"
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
DB=wp04c3_runtime_sec
mkdir -p "$TMP/scratch"
docker exec "$PG" createdb -U postgres "$DB"

cd "$ROOT"
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE="$DB"
export REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=15
npm run migration:run > "$OUT/migrations.log" 2>&1
node -e 'const {Client}=require("pg");(async()=>{const c=new Client({host:"127.0.0.1",port:Number(process.env.DB_PORT),user:"postgres",password:"postgres",database:process.env.DB_DATABASE});await c.connect();const r=await c.query("SELECT count(*)::int AS n FROM typeorm_migrations");console.log(r.rows[0].n);await c.end();})()' > "$OUT/migration-count.txt"
count="$(tr -d '\n' < "$OUT/migration-count.txt")"
echo "runtime_settlement migrations_count=$count"
if [ "$count" != "68" ]; then echo "expected 68 migrations" >&2; exit 1; fi

set +e
env RUN_DB_INTEGRATION=1 NODE_ENV=test C3_SCRATCH="$TMP/scratch" C3_RECONCILIATION=1 \
  C3_RECON_REDIS_PORT="$RPORT" \
  npx jest src/finance/services/runtime-settlement.integration.spec.ts --runInBand \
  --json --outputFile="$OUT/jest-runtime-settlement.json" \
  > "$OUT/jest-runtime-settlement.log" 2>&1
CODE=$?
set -e
echo "runtime_settlement_exit=$CODE"
grep -E 'Test Suites:|Tests:|Snapshots:|Time:' "$OUT/jest-runtime-settlement.log" | tail -4
if [ -f "$TMP/scratch/database-evidence.json" ]; then cp "$TMP/scratch/database-evidence.json" "$OUT/database-evidence.json"; fi
echo "redis_db15_dbsize_after=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
DB15="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec07n-rec' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec07n-rec.* 2>/dev/null || true)"
} > "$OUT/cleanup.txt"
if [ "$CODE" -ne 0 ] || [ "$DB15" != "0" ]; then exit 1; fi
exit 0
