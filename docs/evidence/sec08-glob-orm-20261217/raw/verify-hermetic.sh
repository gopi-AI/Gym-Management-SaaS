#!/usr/bin/env bash
# Replay the unchanged AppModule hook and full suite without timeout changes.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
redis="sec08-hermetic-retry-$(openssl rand -hex 5)"
cleanup() {
  docker rm -f "$redis" >/dev/null 2>&1 || true
  test -z "$(docker ps -a --filter "name=^/$redis$" --format '{{.Names}}')"
  echo "removed_redis_container=$redis"
}
trap cleanup EXIT
docker run --pull=never --rm -d --name "$redis" --publish 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  if [[ "$(docker exec "$redis" redis-cli ping 2>/dev/null)" = PONG ]]; then break; fi
  sleep 1
done
[[ "$(docker exec "$redis" redis-cli ping)" = PONG ]]
rport="$(docker port "$redis" 6379/tcp | awk -F: 'NR==1 { print $NF }')"
unset JWT_SECRET RUN_DB_INTEGRATION STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY
export REDIS_HOST=127.0.0.1 REDIS_PORT="$rport" REDIS_DATABASE=15
echo "redis_db15_before=$(docker exec "$redis" redis-cli -n 15 DBSIZE)" > "$raw/backend-hermetic-redis.txt"
node -e '
  const result = require(process.argv[1]);
  if (!result.success || result.numPassedTests !== 5 || result.numFailedTests) process.exit(1);
' "$raw/boot-control.json"
echo 'accepted_boot_control_passed=5 control_process_terminated_after_results_due_to_known_open_handle=true'
cd "$root"
status=0
./node_modules/.bin/jest --passWithNoTests --runInBand --forceExit --json --outputFile="$raw/backend-hermetic.json" \
  > "$raw/backend-hermetic-run.log" 2>&1 || status=$?
grep -E '^Test Suites:|^Tests:|^Time:' "$raw/backend-hermetic-run.log"
echo "redis_db15_after=$(docker exec "$redis" redis-cli -n 15 DBSIZE)" >> "$raw/backend-hermetic-redis.txt"
exit "$status"
