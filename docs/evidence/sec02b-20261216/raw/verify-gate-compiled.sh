#!/usr/bin/env bash
# Compiled full protected HTTP gate replay for SEC-02B final combined candidate.
# Usage: verify-gate-compiled.sh <empty-output-dir-outside-repo>
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
# Expects exit 0 with 147 passed / 0 failed / 0 skipped.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-gate-compiled.sh <empty-output-dir-outside-repo>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }
[ -f "$ROOT/dist/main.js" ] || { echo "dist/main.js missing; run npm run build first" >&2; exit 65; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec02b-impl-gate-pg-$SUFFIX"
REDIS="sec02b-impl-gate-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec02b-impl-gate.XXXXXX)"
cleanup() {
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

docker run --pull=never -d --rm --name "$PG" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sec02b_impl_dev postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null

for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U postgres -d sec02b_impl_dev >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG" pg_isready -U postgres -d sec02b_impl_dev >/dev/null
for _ in $(seq 1 30); do
  [ "$(docker exec "$REDIS" redis-cli ping 2>/dev/null || true)" = "PONG" ] && break
  sleep 1
done
[ "$(docker exec "$REDIS" redis-cli ping)" = "PONG" ]

PGPORT="$(docker port "$PG" 5432/tcp | head -n1 | awk -F: '{print $NF}')"
RPORT="$(docker port "$REDIS" 6379/tcp | head -n1 | awk -F: '{print $NF}')"

cat > "$TMP/bind-guard.cjs" <<'GUARD'
const net = require('net');
const orig = net.Server.prototype.listen;
const loopback = (h) => h === '127.0.0.1' || h === '::1' || h === 'localhost';
function normalize(args) {
  const a = Array.from(args);
  if (a.length === 0) throw new Error('refused listen without port');
  if (typeof a[0] === 'object' && a[0] !== null) {
    const opts = { ...a[0] };
    if (!opts.host) opts.host = '127.0.0.1';
    if (!loopback(opts.host)) throw new Error('refused non-loopback listen host ' + opts.host);
    a[0] = opts;
    return a;
  }
  const port = typeof a[0] === 'string' && /^\d+$/.test(a[0]) ? Number(a[0]) : a[0];
  if (typeof port !== 'number') throw new Error('refused listen without numeric port');
  let rest = a.slice(1);
  if (typeof rest[0] === 'string' && !/^\d+$/.test(rest[0]) && /[a-zA-Z:.]/.test(rest[0])) {
    if (!loopback(rest[0])) throw new Error('refused non-loopback listen host ' + rest[0]);
    rest = [rest[0] === 'localhost' ? '127.0.0.1' : rest[0], ...rest.slice(1)];
    return [port, ...rest];
  }
  return [port, '127.0.0.1', ...rest];
}
net.Server.prototype.listen = function (...args) {
  return orig.apply(this, normalize(args));
};
GUARD

cat > "$TMP/gate.env" <<EOF
NODE_ENV=test
DB_HOST=127.0.0.1
DB_PORT=$PGPORT
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=sec02b_impl_dev
REDIS_HOST=127.0.0.1
REDIS_PORT=$RPORT
REDIS_DATABASE=0
JWT_SECRET=sec02b-impl-$(openssl rand -hex 24)
JWT_REFRESH_SECRET=sec02b-impl-refresh-$(openssl rand -hex 24)
EOF
chmod 600 "$TMP/gate.env"
set -a
. "$TMP/gate.env"
set +a

cd "$ROOT"
node scripts/api-gate.js --list-checks > "$OUT/list-checks.txt"
echo "inventory_lines=$(wc -l < "$OUT/list-checks.txt")"
echo "inventory_sha256=$(sha256sum "$OUT/list-checks.txt" | awk '{print $1}')"
echo "redis_db15_dbsize_before=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"

set +e
DEV_DB_PUBLISHED_PORT="$PGPORT" GYM_API_GATE_GUARDED=1 \
  NODE_OPTIONS="--require $TMP/bind-guard.cjs" \
  node scripts/api-gate.js \
    --env-path="$TMP/gate.env" \
    --scratch-name="gym_gate_impl_$SUFFIX" \
    --redis-db=15 \
    --boot-timeout-ms=150000 \
    --log="$OUT/app.log" \
    --built \
    > "$OUT/gate.txt" 2> "$OUT/gate.stderr"
CODE=$?
set -e
echo "gate_exit=$CODE"
grep -E 'TOTAL|RESULT|FAIL' "$OUT/gate.txt" || true
echo "redis_db15_dbsize_after=$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
echo "gate_app_head=$(grep -m1 '\[api-gate\] app ' "$OUT/gate.txt" || true)"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec02b-impl-gate' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec02b-impl-gate.* 2>/dev/null || true)"
} > "$OUT/cleanup.txt"
exit "$CODE"
