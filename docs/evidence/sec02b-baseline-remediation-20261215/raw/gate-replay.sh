#!/usr/bin/env bash
# Independent replay harness for the protected HTTP gate.
# The reviewer supplies an empty output directory outside the candidate worktree.
# This script creates its own disposable loopback PostgreSQL/Redis containers,
# runs the gate against source (ts-node, no --built), records the report, and
# removes the owned containers/temp directory. It does not modify repository
# files. The expected baseline result is exit 1 with 146 passed / 1 failed
# (wh-06) / 0 skipped; exit 0 or any other failure changes that observation.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: independent-gate-replay.sh <empty-output-dir-outside-repo>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec02b-review-pg-$SUFFIX"
REDIS="sec02b-review-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec02b-review.XXXXXX)"
cleanup() {
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

docker run --pull=never -d --rm --name "$PG" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sec02b_review_dev postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null

for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U postgres -d sec02b_review_dev >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG" pg_isready -U postgres -d sec02b_review_dev >/dev/null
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
DB_DATABASE=sec02b_review_dev
REDIS_HOST=127.0.0.1
REDIS_PORT=$RPORT
REDIS_DATABASE=0
JWT_SECRET=sec02b-review-$(openssl rand -hex 24)
JWT_REFRESH_SECRET=sec02b-review-refresh-$(openssl rand -hex 24)
EOF
chmod 600 "$TMP/gate.env"

cd "$ROOT"
node scripts/api-gate.js --list-checks > "$OUT/list-checks.txt"
echo "inventory_lines=$(wc -l < "$OUT/list-checks.txt")"
echo "inventory_sha256=$(sha256sum "$OUT/list-checks.txt" | awk '{print $1}')"

set -a
. "$TMP/gate.env"
set +a
EXTRA=()
if [ -n "${GATE_ONLY:-}" ]; then EXTRA=("--only=${GATE_ONLY}"); fi
set +e
DEV_DB_PUBLISHED_PORT="$PGPORT" GYM_API_GATE_GUARDED=1 \
  NODE_OPTIONS="--require $TMP/bind-guard.cjs" \
  node scripts/api-gate.js \
    --env-path="$TMP/gate.env" \
    --scratch-name="gym_gate_review_$SUFFIX" \
    --redis-db=15 \
    --boot-timeout-ms=150000 \
    --log="$OUT/app.log" \
    "${EXTRA[@]}" \
    > "$OUT/gate.txt" 2> "$OUT/gate.stderr"
CODE=$?
set -e
echo "gate_exit=$CODE"
grep -E 'TOTAL|RESULT|FAIL' "$OUT/gate.txt" || true

cleanup
trap - EXIT
{
  echo "reviewer_containers_remaining=$(docker ps -a --format '{{.Names}}' | grep "sec02b-review" || true)"
  echo "reviewer_pg_port=$PGPORT redis_port=$RPORT"
} > "$OUT/cleanup.txt"
exit "$CODE"
