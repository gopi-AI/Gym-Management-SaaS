#!/usr/bin/env bash
# Run the remaining affected specs. The upload contract suite has its own report.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
container="sec04-policy-hermetic-$(openssl rand -hex 5)"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  test -z "$(docker ps -a --filter "name=^/$container$" --format '{{.Names}}')"
  echo "removed_container=$container"
}
trap cleanup EXIT
docker run --rm -d --pull=never --name "$container" --publish 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 30); do
  if [[ "$(docker exec "$container" redis-cli ping 2>/dev/null)" = PONG ]]; then break; fi
  sleep 1
done
[[ "$(docker exec "$container" redis-cli ping)" = PONG ]]
port="$(docker port "$container" 6379/tcp | awk -F: 'NR==1 { print $NF }')"
before="$(docker exec "$container" redis-cli -n 15 DBSIZE)"
printf 'redis_db15_before=%s\n' "$before"
cd "$root"
mapfile -t specs < <(rg --files src/members -g '*.spec.ts' | LC_ALL=C sort | rg -v '^src/members/controllers/multer-upload-error.filter.spec.ts$')
test "${#specs[@]}" -gt 0
status=0
env -i PATH="$PATH" NODE_ENV=test REDIS_HOST=127.0.0.1 REDIS_PORT="$port" REDIS_DATABASE=15 \
  ./node_modules/.bin/jest --runInBand --forceExit --runTestsByPath \
  "${specs[@]}" scripts/api-gate.spec.ts src/app.boot.spec.ts \
  --json --outputFile="$raw/affected-hermetic.json" > "$raw/affected-hermetic.log" 2>&1 || status=$?
tail -n 9 "$raw/affected-hermetic.log"
after="$(docker exec "$container" redis-cli -n 15 DBSIZE)"
printf 'redis_db15_after=%s\n' "$after"
test "$before" = 0
test "$after" = 0
exit "$status"
