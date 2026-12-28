#!/usr/bin/env bash
# SEC-07 bounded synthetic upload-security replay.
# Usage: APP_ROOT=<worktree-with-dist-and-node_modules> verify-upload-security.sh <empty-output-dir>
# Defaults APP_ROOT to the repository containing this script.
# Creates and removes its own disposable loopback PostgreSQL 16 / Redis 7 containers.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
APP_ROOT="${APP_ROOT:-$DEFAULT_ROOT}"
PROBE="$SCRIPT_DIR/upload-security-probe.js"
OUT="${1:?usage: verify-upload-security.sh <empty-output-dir>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }
[ -f "$APP_ROOT/dist/main.js" ] || { echo "dist/main.js missing in $APP_ROOT; run npm run build first" >&2; exit 65; }
[ -x "$APP_ROOT/node_modules/.bin/ts-node" ] || { echo "ts-node missing in $APP_ROOT" >&2; exit 65; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec07n-upload-pg-$SUFFIX"
REDIS="sec07n-upload-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec07n-upload.XXXXXX)"
APP_PID=""
cleanup() {
  if [ -n "$APP_PID" ]; then kill "$APP_PID" >/dev/null 2>&1 || true; wait "$APP_PID" >/dev/null 2>&1 || true; fi
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

docker run --pull=never -d --rm --name "$PG" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sec07n_upload_dev postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U postgres -d sec07n_upload_dev >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG" pg_isready -U postgres -d sec07n_upload_dev >/dev/null
for _ in $(seq 1 30); do
  [ "$(docker exec "$REDIS" redis-cli ping 2>/dev/null || true)" = "PONG" ] && break
  sleep 1
done
[ "$(docker exec "$REDIS" redis-cli ping)" = "PONG" ]

PGPORT="$(docker port "$PG" 5432/tcp | head -n1 | awk -F: '{print $NF}')"
RPORT="$(docker port "$REDIS" 6379/tcp | head -n1 | awk -F: '{print $NF}')"
PORT="$(node -e "const net=require('net');const s=net.createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close();})")"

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

export NODE_ENV=test
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE=sec07n_upload_dev
export REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=0
export PORT
export S3_LOCAL_ROOT="$TMP/storage"
export DB_MIGRATIONS_RUN=true
export JWT_SECRET="sec07n-upload-$(openssl rand -hex 24)"
export JWT_REFRESH_SECRET="sec07n-upload-refresh-$(openssl rand -hex 24)"
export MFA_ENCRYPTION_KEY="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")"
export STRIPE_SECRET_KEY="sk_test_sec07n_upload_$SUFFIX"
export STRIPE_WEBHOOK_SECRET="whsec_sec07n_upload_$SUFFIX"
export SENTRY_DSN=''
export AI_ENABLED=false
export WORKERS_ENABLED=false
export TRUST_PROXY=''
export THROTTLE_LOGIN_IP_LIMIT=1000 THROTTLE_REGISTER_IP_LIMIT=1000 THROTTLE_REFRESH_IP_LIMIT=1000
export THROTTLE_VERIFY_MFA_IP_LIMIT=1000 THROTTLE_WEBHOOK_IP_LIMIT=1000 THROTTLE_LOGIN_PAIR_LIMIT=1000
export APP_ROOT BASE_URL="http://127.0.0.1:$PORT" STORAGE_ROOT="$TMP/storage"
mkdir -p "$TMP/storage"

cd "$APP_ROOT"
NODE_OPTIONS="--require $TMP/bind-guard.cjs" node dist/main.js > "$TMP/app.log" 2>&1 &
APP_PID=$!

READY=0
for _ in $(seq 1 150); do
  if node -e "fetch(process.argv[1]).then(r=>r.json()).then(j=>process.exit(j&&j.status==='ok'?0:1)).catch(()=>process.exit(1))" "$BASE_URL/v1/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$APP_PID" >/dev/null 2>&1; then break; fi
  sleep 1
done
if [ "$READY" != "1" ]; then
  echo "application failed to become healthy" >&2
  tail -60 "$TMP/app.log" >&2 || true
  exit 66
fi

REDIS15_BEFORE="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
echo "upload_probe_app_root=$APP_ROOT"
echo "upload_probe_pg_port=$PGPORT redis_port=$RPORT app_port=$PORT"
echo "upload_probe_redis_db15_before=$REDIS15_BEFORE"
echo "upload_probe_multer_version=$(node -p "require('$APP_ROOT/node_modules/multer/package.json').version")"
echo "upload_probe_migration_count=$(node -e 'const {Client}=require(process.env.APP_ROOT+"/node_modules/pg");(async()=>{const c=new Client({host:"127.0.0.1",port:Number(process.env.DB_PORT),user:"postgres",password:"postgres",database:process.env.DB_DATABASE});await c.connect();const r=await c.query("SELECT count(*)::int AS n FROM typeorm_migrations");console.log(r.rows[0].n);await c.end();})()')"

set +e
node "$PROBE" > "$OUT/result.json" 2> "$OUT/probe.stderr"
PROBE_EXIT=$?
set -e
REDIS15_AFTER="$(docker exec "$REDIS" redis-cli -n 15 DBSIZE)"
echo "upload_probe_redis_db15_after=$REDIS15_AFTER"
echo "upload_probe_exit=$PROBE_EXIT"
if [ "$PROBE_EXIT" -ne 0 ]; then
  tail -80 "$TMP/app.log" >&2 || true
  tail -40 "$OUT/probe.stderr" >&2 || true
fi
cat "$OUT/result.json" || true

cleanup
APP_PID=""
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec07n-upload' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec07n-upload.* 2>/dev/null || true)"
} > "$OUT/cleanup.txt"
if [ "$PROBE_EXIT" -ne 0 ] || [ "$REDIS15_AFTER" != "0" ]; then exit 1; fi
exit 0
