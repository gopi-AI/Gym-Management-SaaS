#!/usr/bin/env bash
# Compare AppModule document generation across the SEC-07 control and closure.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${1:?usage: verify-openapi-full.sh <absolute-new-output-directory> <control-root> <sec07-root> [sec08-root]}"
[[ "$out" = /* ]]
mkdir "$out"
control="${2:?}"
closure="${3:?}"
candidate="${4:-}"
suffix="$(openssl rand -hex 5)"
pg="sec08-openapi-pg-$suffix"
redis="sec08-openapi-redis-$suffix"
cleanup() {
  docker rm -f "$pg" "$redis" >/dev/null 2>&1 || true
  test -z "$(docker ps -a --filter "name=^/$pg$" --filter "name=^/$redis$" --format '{{.Names}}')"
}
trap cleanup EXIT
docker run --pull=never --rm -d --name "$pg" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=postgres postgres:16 >/dev/null
docker run --pull=never --rm -d --name "$redis" --publish 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  if docker exec "$pg" pg_isready -U postgres -d postgres >/dev/null 2>&1 &&
     [[ "$(docker exec "$redis" redis-cli ping)" = PONG ]]; then break; fi
  sleep 1
done
docker exec "$pg" pg_isready -U postgres -d postgres >/dev/null
[[ "$(docker exec "$redis" redis-cli ping)" = PONG ]]
pgport="$(docker port "$pg" 5432/tcp | awk -F: 'NR==1 { print $NF }')"
rport="$(docker port "$redis" 6379/tcp | awk -F: 'NR==1 { print $NF }')"
cd "$out"
run() {
  local name="$1" root="$2" database="sec08_openapi_$1"
  docker exec "$pg" createdb -U postgres "$database"
  env -i PATH="$PATH" NODE_ENV=test DB_HOST=127.0.0.1 DB_PORT="$pgport" \
    DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE="$database" DB_MIGRATIONS_RUN=true \
    REDIS_HOST=127.0.0.1 REDIS_PORT="$rport" REDIS_DATABASE=15 WORKERS_ENABLED=false AI_ENABLED=false \
    JWT_SECRET=sec08-openapi-local-only-synthetic-jwt-secret \
    JWT_REFRESH_SECRET=sec08-openapi-local-only-synthetic-refresh \
    timeout 90s node "$raw/capture-openapi.cjs" "$root" "$out/$name" > "$name.log" 2>&1
  cat "$name.summary.json"
}
if [[ "$control" = --candidate-only ]]; then
  # Current accepted controller paths contain the v1 prefix. Reconcile all pins
  # when the comparison input came from the preliminary synthetic-prefix run.
  if grep -q '"/v1/v1/' "$candidate"; then
    run control /home/cyberbeast/Projects/gym-saas-sec07-baseline-4987e4fd
    run sec07 /home/cyberbeast/Projects/gym-saas-sec07-nest-4987e4fd
    cmp control.json sec07.json
    echo 'sec07_canonical_json_equal=true'
    candidate="$out/sec07.json"
  fi
  run sec08 "$closure"
  cmp "$candidate" sec08.json
  echo 'sec08_canonical_json_equal=true'
  exit 0
fi
run control "$control"
run sec07 "$closure"
if cmp -s control.json sec07.json; then
  echo 'sec07_canonical_json_equal=true'
else
  diff -u control.json sec07.json > sec07.diff || [[ "$?" = 1 ]]
  echo 'sec07_canonical_json_equal=false'
fi
if [[ -n "$candidate" ]]; then
  run sec08 "$candidate"
  cmp sec07.json sec08.json
fi
