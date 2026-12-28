#!/usr/bin/env bash
# Run the historic finance specs in separate, empty, disposable PostgreSQL databases.
set -euo pipefail

root="${2:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)}"
out="${1:?usage: verify-fixtures.sh <absolute-new-output-directory>}"
[[ "$out" = /* ]]
mkdir "$out"
pg="sec08-fixtures-$(openssl rand -hex 5)"
cleanup() {
  docker rm -f "$pg" >/dev/null 2>&1 || true
  test -z "$(docker ps -a --filter "name=^/$pg$" --format '{{.Names}}')"
  echo "removed_container=$pg"
}
trap cleanup EXIT
docker run --pull=never --rm -d --name "$pg" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=postgres postgres:16 >/dev/null
for _ in $(seq 1 30); do
  if docker exec "$pg" pg_isready -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$pg" pg_isready -U postgres -d postgres >/dev/null
pgport="$(docker port "$pg" 5432/tcp | awk -F: 'NR==1 { print $NF }')"

cd "$root"
unset JWT_SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY
export DB_HOST=127.0.0.1 DB_PORT="$pgport" DB_USERNAME=postgres DB_PASSWORD=postgres
export RUN_DB_INTEGRATION=1 NODE_ENV=test
failures=0
run_case() {
  local test="$1" db="$2" expected="$3" code=0 total
  docker exec "$pg" createdb -U postgres "$db"
  test -z "$(docker exec "$pg" psql -At -U postgres -d "$db" -c "SELECT tablename FROM pg_tables WHERE schemaname='public'")"
  DB_DATABASE="$db" B1_TARGETED_P2=1 ./node_modules/.bin/jest \
    "src/finance/services/$test.integration.spec.ts" \
    --runInBand --json --outputFile="$out/$test.json" > "$out/$test.log" 2>&1 || code=$?
  grep -E '^Test Suites:|^Tests:' "$out/$test.log"
  if (( code != 0 )); then
    echo "$test exit=$code"
    failures=$((failures + 1))
    return
  fi
  total="$(docker exec "$pg" psql -At -U postgres -d "$db" -c 'SELECT count(*) FROM typeorm_migrations')"
  node -e '
    const results = require(process.argv[1]);
    const expected = Number(process.argv[2]);
    if (results.numPassedTests !== expected || results.numFailedTests || results.numPendingTests) process.exit(1);
  ' "$out/$test.json" "$expected"
  [[ "$total" = 68 ]]
  echo "$test exit=0 passed=$expected migrations_after=$total"
}
run_case manual-settlement gym_test_wp04b_manual 30
run_case webhook-event-lease gym_scratch_sec08_webhook_lease 24
(( failures == 0 ))
