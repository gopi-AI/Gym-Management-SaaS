#!/usr/bin/env bash
# SEC-07 compiled application startup, HTTP surface, CORS and shutdown probe.
# Usage: verify-lifecycle.sh <absolute-empty-output-dir>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-lifecycle.sh <absolute-empty-output-dir>}"
[[ "$OUT" = /* ]] || { echo "output directory must be an absolute path: $OUT" >&2; exit 64; }
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }
[ -f "$ROOT/dist/main.js" ] || { echo "dist/main.js missing; run npm run build first" >&2; exit 65; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec07n-life-pg-$SUFFIX"
REDIS="sec07n-life-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec07n-life.XXXXXX)"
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
  -e POSTGRES_DB=sec07n_life_dev postgres:16 >/dev/null
docker run --pull=never -d --rm --name "$REDIS" --publish 127.0.0.1::6379 \
  redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U postgres -d sec07n_life_dev >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG" pg_isready -U postgres -d sec07n_life_dev >/dev/null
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
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE=sec07n_life_dev
export REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=0
export PORT
export DB_MIGRATIONS_RUN=true
export JWT_SECRET="sec07n-life-$(openssl rand -hex 24)"
export JWT_REFRESH_SECRET="sec07n-life-refresh-$(openssl rand -hex 24)"
export MFA_ENCRYPTION_KEY="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")"
export SENTRY_DSN='' AI_ENABLED=false WORKERS_ENABLED=false TRUST_PROXY=''

cd "$ROOT"
env -u JWT_SECRET DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres \
  DB_DATABASE=sec07n_life_dev npm run migration:run > "$OUT/migration.log" 2>&1
echo "migration_exit=0"
# Restore the synthetic test JWT secret after the migration subprocess (which uses no app env).
export JWT_SECRET="sec07n-life-$(openssl rand -hex 24)"
export JWT_REFRESH_SECRET="sec07n-life-refresh-$(openssl rand -hex 24)"

NODE_OPTIONS="--require $TMP/bind-guard.cjs" node dist/main.js > "$OUT/app.log" 2>&1 &
APP_PID=$!
for _ in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:$PORT/v1/health" > "$OUT/health.json" 2>/dev/null; then break; fi
  if ! kill -0 "$APP_PID" >/dev/null 2>&1; then echo "application exited early" >&2; tail -60 "$OUT/app.log" >&2; exit 66; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/v1/health" > "$OUT/health.json"
echo "health_status=200"

BASE="http://127.0.0.1:$PORT" node - <<'JS' > "$OUT/http-probe.json"
(async () => {
  const base = process.env.BASE;
  const out = {};
  const opt = await fetch(base + '/v1/auth/login', {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:3001',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,authorization,x-organization-id',
    },
  });
  out.cors_allowed = {
    status: opt.status,
    allow_origin: opt.headers.get('access-control-allow-origin'),
    allow_credentials: opt.headers.get('access-control-allow-credentials'),
    allow_headers: opt.headers.get('access-control-allow-headers'),
    allow_methods: opt.headers.get('access-control-allow-methods'),
  };
  const denied = await fetch(base + '/v1/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' },
  });
  out.cors_denied = {
    status: denied.status,
    allow_origin: denied.headers.get('access-control-allow-origin'),
  };
  const reg = await fetch(base + '/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'sec07n.life@example.test',
      password: 'SyntheticLifePass1!',
      first_name: 'Life',
      last_name: 'Probe',
    }),
  });
  const regBody = await reg.json();
  out.register = {
    status: reg.status,
    set_cookie: reg.headers.get('set-cookie'),
  };
  const login = await fetch(base + '/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'sec07n.life@example.test', password: 'SyntheticLifePass1!' }),
  });
  const loginBody = await login.json();
  out.login = {
    status: login.status,
    has_access_token: typeof loginBody.accessToken === 'string' && loginBody.accessToken.length > 20,
    has_refresh_token: typeof loginBody.refreshToken === 'string',
    set_cookie: login.headers.get('set-cookie'),
    token_in_cookie: (login.headers.get('set-cookie') || '').includes('accessToken'),
  };
  const unauth = await fetch(base + '/v1/members');
  out.protected_without_token = { status: unauth.status };
  console.log(JSON.stringify(out, null, 2));
})().catch((error) => { console.error(error); process.exit(1); });
JS

kill -TERM "$APP_PID"
for _ in $(seq 1 100); do
  if ! kill -0 "$APP_PID" >/dev/null 2>&1; then break; fi
  sleep 0.1
done
if kill -0 "$APP_PID" >/dev/null 2>&1; then
  echo "shutdown_within_10s=false"
  kill -9 "$APP_PID" >/dev/null 2>&1 || true
  wait "$APP_PID" >/dev/null 2>&1 || true
  APP_PID=""
  echo "process_terminated_after_sigterm=false"
else
  set +e
  wait "$APP_PID"
  CODE=$?
  set -e
  APP_PID=""
  echo "shutdown_within_10s=true"
  echo "process_terminated_after_sigterm=true"
  echo "sigterm_exit_code=$CODE"
fi
echo "listener_after_shutdown=$(ss -ltnH 2>/dev/null | grep -E ":${PORT} " || true)"

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec07n-life' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec07n-life.* 2>/dev/null || true)"
} > "$OUT/cleanup.txt"
cat "$OUT/http-probe.json"
