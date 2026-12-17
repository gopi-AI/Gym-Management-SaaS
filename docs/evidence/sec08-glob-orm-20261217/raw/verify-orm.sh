#!/usr/bin/env bash
# Compare clean PostgreSQL replay and exercise finance, tenant, outbox and cache contracts.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
out="${1:?usage: verify-orm.sh <absolute-new-output-directory> <accepted-baseline-root>}"
control="${2:?}"
[[ "$out" = /* ]]
mkdir "$out"
suffix="$(openssl rand -hex 5)"
pg="sec08-orm-pg-$suffix"
redis="sec08-orm-redis-$suffix"
cleanup() {
  docker rm -f "$pg" "$redis" >/dev/null 2>&1 || true
  test -z "$(docker ps -a --filter "name=^/$pg$" --filter "name=^/$redis$" --format '{{.Names}}')"
  echo "removed_containers=$pg,$redis"
}
trap cleanup EXIT
docker run --pull=never --rm -d --name "$pg" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=postgres postgres:16 >/dev/null
docker run --pull=never --rm -d --name "$redis" --publish 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 60); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1 &&
     [[ "$(docker exec "$redis" redis-cli ping 2>/dev/null)" = PONG ]]; then break; fi
  sleep 1
done
if ! docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres ||
   [[ "$(docker exec "$redis" redis-cli ping)" != PONG ]]; then
  docker logs --tail 20 "$pg" >&2
  docker logs --tail 20 "$redis" >&2
  exit 1
fi
pgport="$(docker port "$pg" 5432/tcp | awk -F: 'NR==1 { print $NF }')"
rport="$(docker port "$redis" 6379/tcp | awk -F: 'NR==1 { print $NF }')"
unset JWT_SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY
export NODE_ENV=test DB_HOST=127.0.0.1 DB_PORT="$pgport" DB_USERNAME=postgres DB_PASSWORD=postgres
export REDIS_HOST=127.0.0.1 REDIS_PORT="$rport" REDIS_DATABASE=15
echo "redis_before=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"

capture() {
  local label="$1" app="$2" db="sec08_$1"
  docker exec "$pg" createdb -U postgres "$db"
  DB_DATABASE="$db" node "$raw/capture-orm.cjs" "$app" "$out/$label.inventory.json" \
    > "$out/$label.replay.log" 2>&1
  tail -1 "$out/$label.replay.log"
  docker exec "$pg" pg_dump -U postgres --schema-only --no-owner "$db" |
    sed -E '/^\\(un)?restrict /d' > "$out/$label.schema.sql"
}
cd "$root"
if [[ "$control" = --reuse-control ]]; then
  accepted="${3:?directory with accepted baseline capture}"
else
  capture baseline "$control"
  accepted="$out"
fi
capture candidate "$root"
cmp "$accepted/baseline.schema.sql" "$out/candidate.schema.sql"
echo 'physical_schema_byte_identical=true'
node "$raw/compare-orm.cjs" "$accepted/baseline.inventory.json" "$out/candidate.inventory.json" > "$out/comparison.json"
cat "$out/comparison.json"

failures=0
run_case() {
  local label="$1" spec="$2" db="gym_scratch_sec08_$1" code=0
  if [[ "$label" = outbox ]]; then db=gym_test_outbox_sec08; fi
  if [[ "$label" = payment_identity ]]; then db=gym_test_c1a_identity; fi
  docker exec "$pg" createdb -U postgres -T sec08_candidate "$db"
  RUN_DB_INTEGRATION=1 DB_DATABASE="$db" OUTBOX_TEST_DATABASE="$db" \
    ./node_modules/.bin/jest "$spec" --runInBand --json --outputFile="$out/$label.json" \
      > "$out/$label.log" 2>&1 || code=$?
  echo "$label exit=$code"
  grep -E '^Test Suites:|^Tests:' "$out/$label.log" || true
  if (( code != 0 )); then failures=$((failures + 1)); fi
}
if [[ "${4:-}" = --settings-and-redis ]]; then
  run_case settings src/tenancy/services/branch-settings.service.integration.spec.ts
  run_case cache src/shared/auth/def-15-cache-hang.integration.spec.ts
  run_case throttle src/shared/throttling/redis-throttler-storage.integration.spec.ts
  echo "redis_after=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
  (( failures == 0 ))
  exit
fi
run_case permissions src/shared/auth/permissions.guard.integration.spec.ts
run_case identity src/identity/services/identity-authorization.integration.spec.ts
run_case mfa src/identity/services/mfa-enable-reauth.integration.spec.ts
run_case branches src/tenancy/services/branches.service.integration.spec.ts
run_case settings src/tenancy/services/branch-settings.service.integration.spec.ts
run_case members src/members/services/members.service.integration.spec.ts
run_case member_resources src/members/services/member-resource-ownership.integration.spec.ts
run_case payment_identity src/finance/services/payment-identity.integration.spec.ts
run_case outbox src/shared/outbox/outbox-lease.integration.spec.ts
run_case cache src/shared/auth/def-15-cache-hang.integration.spec.ts
run_case throttle src/shared/throttling/redis-throttler-storage.integration.spec.ts

echo "redis_after=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
(( failures == 0 ))
