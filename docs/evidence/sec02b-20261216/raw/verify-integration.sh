#!/usr/bin/env bash
# Focused real-PostgreSQL runtime settlement integration spec replay.
# Runs the 48-test base suite and the 12-test reconciliation suite (with Redis).
# Usage: verify-integration.sh <empty-output-dir-outside-repo>
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-integration.sh <empty-output-dir-outside-repo>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec02b-impl-int-pg-$SUFFIX"
REDIS="sec02b-impl-int-redis-$SUFFIX"
SCRATCH="$(mktemp -d /tmp/sec02b-impl-int.XXXXXX)"
cleanup() {
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$SCRATCH"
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

cd "$ROOT"
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=0

run_case() {
  label="$1"; db="$2"; shift 2
  docker exec "$PG" createdb -U postgres "$db"
  export DB_DATABASE="$db"
  npm run migration:run > "$OUT/migrations-$label.log" 2>&1
  node -e 'const {Client}=require("pg");(async()=>{const c=new Client({host:"127.0.0.1",port:Number(process.env.DB_PORT),user:"postgres",password:"postgres",database:process.env.DB_DATABASE});await c.connect();const r=await c.query("SELECT count(*)::int AS n FROM typeorm_migrations");console.log("typeorm_migrations_count="+r.rows[0].n);await c.end();})()' > "$OUT/migration-count-$label.txt"
  mkdir -p "$SCRATCH/$label"
  set +e
  env RUN_DB_INTEGRATION=1 NODE_ENV=test C3_SCRATCH="$SCRATCH/$label" "$@" \
    npx jest src/finance/services/runtime-settlement.integration.spec.ts --runInBand --json --outputFile="$OUT/jest-$label.json" \
    > "$OUT/jest-$label.log" 2>&1
  ec=$?
  set -e
  echo "$label exit=$ec"
  grep -E 'Test Suites:|Tests:|Snapshots:|Time:' "$OUT/jest-$label.log" | tail -4
  if [ -f "$SCRATCH/$label/database-evidence.json" ]; then
    cp "$SCRATCH/$label/database-evidence.json" "$OUT/database-evidence-$label.json"
    echo "$label database_evidence_bytes=$(stat -c %s "$OUT/database-evidence-$label.json")"
  fi
  return "$ec"
}

set +e
run_case base wp04c3_runtime_base; BASE_EC=$?
run_case recon wp04c3_runtime_recon C3_RECONCILIATION=1 C3_RECON_REDIS_PORT="$RPORT"; RECON_EC=$?
set -e
echo "base_exit=$BASE_EC recon_exit=$RECON_EC"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec02b-impl-int' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec02b-impl-int.* 2>/dev/null || true)"
} > "$OUT/cleanup.txt"
if [ "$BASE_EC" -ne 0 ] || [ "$RECON_EC" -ne 0 ]; then exit 1; fi
exit 0
