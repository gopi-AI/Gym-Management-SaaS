#!/usr/bin/env bash
# Browser regression replay: standalone production frontend on 127.0.0.1:3001,
# compiled Nest API on 127.0.0.1:3000, isolated PostgreSQL 16 + Redis 7 containers.
# Usage: verify-browser.sh <empty-output-dir-outside-repo>
# Creates and removes its own containers, processes and scratch directories.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-browser.sh <empty-output-dir-outside-repo>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }
[ -f "$ROOT/dist/main.js" ] || { echo "dist/main.js missing; run npm run build first" >&2; exit 65; }
[ -f "$ROOT/apps/web/.next/standalone/apps/web/server.js" ] || { echo "standalone frontend missing; run web build first" >&2; exit 65; }

SUFFIX="$(openssl rand -hex 4)"
PG="sec02b-impl-browser-pg-$SUFFIX"
REDIS="sec02b-impl-browser-redis-$SUFFIX"
TMP="$(mktemp -d /tmp/sec02b-impl-browser.XXXXXX)"
API_PID=""
FRONT_PID=""
STANDALONE_STATIC_ADDED=0
cleanup() {
  if [ -n "$FRONT_PID" ]; then kill "$FRONT_PID" >/dev/null 2>&1 || true; fi
  if [ -n "$API_PID" ]; then kill "$API_PID" >/dev/null 2>&1 || true; fi
  for _ in $(seq 1 20); do
    if ! kill -0 "$FRONT_PID" 2>/dev/null && ! kill -0 "$API_PID" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if [ -n "$FRONT_PID" ]; then kill -9 "$FRONT_PID" >/dev/null 2>&1 || true; fi
  if [ -n "$API_PID" ]; then kill -9 "$API_PID" >/dev/null 2>&1 || true; fi
  docker rm -f "$PG" "$REDIS" >/dev/null 2>&1 || true
  rm -rf "$TMP"
  if [ "$STANDALONE_STATIC_ADDED" = "1" ]; then
    rm -rf "$ROOT/apps/web/.next/standalone/apps/web/.next/static"
  fi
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
DB=sec02b_e2e
docker exec "$PG" createdb -U postgres "$DB"

cd "$ROOT"
export DB_HOST=127.0.0.1 DB_PORT="$PGPORT" DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE="$DB"
export REDIS_HOST=127.0.0.1 REDIS_PORT="$RPORT" REDIS_DATABASE=0
npm run migration:run > "$OUT/migration.log" 2>&1
echo "migration_exit=0"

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

# Isolated browser suite performs >10 credential logins for one synthetic user.
# Raise only the disposable test API's documented throttle env limits so the
# regression suite can complete; production defaults and source are unchanged.
export NODE_ENV=test PORT=3000 JWT_SECRET="sec02b-browser-$(openssl rand -hex 24)" JWT_REFRESH_SECRET="sec02b-browser-refresh-$(openssl rand -hex 24)" \
  THROTTLE_LOGIN_PAIR_LIMIT=100 THROTTLE_LOGIN_IP_LIMIT=100
NODE_OPTIONS="--require $TMP/bind-guard.cjs" node dist/main.js > "$OUT/api.log" 2>&1 &
API_PID=$!
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/v1/health >/dev/null 2>&1; then break; fi
  if ! kill -0 "$API_PID" 2>/dev/null; then echo "API exited early" >&2; tail -40 "$OUT/api.log" >&2; exit 3; fi
  sleep 1
done
curl -fsS http://127.0.0.1:3000/v1/health > "$OUT/api-health.json"
echo "api_healthy=1"

curl -sS -o "$OUT/register.json" -w 'register_status=%{http_code}\n' -X POST http://127.0.0.1:3000/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"test2@example.com","password":"SyntheticE2ePass1!","first_name":"E2E","last_name":"User"}' > "$OUT/register-status.txt"
cat "$OUT/register-status.txt"
npm run bootstrap:dev > "$OUT/e2e-bootstrap.log" 2>&1
echo "bootstrap_exit=0"

node - <<'JS' > "$OUT/seed-fixtures.json"
const API='http://127.0.0.1:3000';
async function req(method, path, body, token, org) {
  const res = await fetch(API + path, { method, headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(org ? { 'X-Organization-Id': org } : {}),
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return data;
}
(async () => {
  const login = await req('POST', '/v1/auth/login', { email: 'test2@example.com', password: 'SyntheticE2ePass1!' });
  const token = login.accessToken;
  if (!token) throw new Error('no accessToken from login');
  const orgs = await req('GET', '/v1/organizations', undefined, token);
  const org = orgs.find(o => o.name === 'Development Gym');
  if (!org) throw new Error('Development Gym organization missing');
  const branch = await req('POST', '/v1/branches', { organization_id: org.id, name: 'E2E Branch', address: 'Synthetic', phone: '000' }, token, org.id);
  const member = await req('POST', '/v1/members', { first_name: 'E2E', last_name: 'Member', email: 'e2e.member@example.test', branch_id: branch.id }, token, org.id);
  const plan = await req('POST', '/v1/membership-plans', { name: 'E2E Monthly', price: '50.00', currency: 'USD', billing_period: 'monthly', duration_days: 30 }, token, org.id);
  const membership = await req('POST', '/v1/memberships', { member_id: member.id, plan_id: plan.id, branch_id: branch.id }, token, org.id);
  console.log(JSON.stringify({ organizationId: org.id, branchId: branch.id, memberId: member.id, planId: plan.id, membershipId: membership.id }, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
JS

STANDALONE="$ROOT/apps/web/.next/standalone"
mkdir -p "$STANDALONE/apps/web/.next"
if [ ! -e "$STANDALONE/apps/web/.next/static" ]; then
  cp -r "$ROOT/apps/web/.next/static" "$STANDALONE/apps/web/.next/static"
  STANDALONE_STATIC_ADDED=1
fi
(cd "$STANDALONE" && exec env HOSTNAME=127.0.0.1 PORT=3001 node apps/web/server.js) > "$OUT/frontend.log" 2>&1 &
FRONT_PID=$!
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://127.0.0.1:3001/login; then break; fi
  if ! kill -0 "$FRONT_PID" 2>/dev/null; then echo "frontend exited early" >&2; tail -40 "$OUT/frontend.log" >&2; exit 3; fi
  sleep 1
done
curl -sS -o /dev/null -w 'frontend_login_status=%{http_code}\n' http://127.0.0.1:3001/login

set +e
(cd "$ROOT/apps/web" && E2E_API_ISOLATED=1 E2E_TEST_EMAIL=test2@example.com E2E_TEST_PASSWORD='SyntheticE2ePass1!' \
  npx playwright test --reporter=list > "$OUT/browser.log" 2>&1)
CODE=$?
set -e
echo "browser_exit=$CODE"
grep -E 'passed|failed|skipped' "$OUT/browser.log" | tail -8 || true

cleanup
trap - EXIT
{
  echo "remaining_containers=$(docker ps -a --format '{{.Names}}' | grep '^sec02b-impl-browser' || true)"
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec02b-impl-browser.* 2>/dev/null || true)"
  echo "api_pid_alive=$(kill -0 "$API_PID" 2>/dev/null && echo yes || echo no)"
  echo "frontend_pid_alive=$(kill -0 "$FRONT_PID" 2>/dev/null && echo yes || echo no)"
} > "$OUT/cleanup.txt"
exit "$CODE"
