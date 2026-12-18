#!/usr/bin/env bash
# Compare the same 38 shared suites at the accepted source checkpoint.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
baseline=0829d613d885781010e6d9bd158dcd36b1c711ec
src="$(mktemp -d)"
suffix="$(openssl rand -hex 5)"
pg="ci-finance-baseline-pg-$suffix"
redis="ci-finance-baseline-redis-$suffix"
cleanup() {
  docker rm -f "$pg" "$redis" >/dev/null 2>&1 || true
  rm -r -- "$src"
  test -z "$(docker ps -a --filter "name=^/$pg$" --filter "name=^/$redis$" --format '{{.Names}}')"
  echo "removed_containers=$pg,$redis"
}
trap cleanup EXIT
git -C "$root" archive "$baseline" src scripts packages package.json package-lock.json jest.config.js tsconfig.json tsconfig.spec.json | tar -x -C "$src"
ln -s "$root/node_modules" "$src/node_modules"
docker run --pull never --rm -d --name "$pg" --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=postgres postgres:16-alpine >/dev/null
docker run --pull never --rm -d --name "$redis" -p 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 60); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null &&
      [[ "$(docker exec "$redis" redis-cli ping 2>/dev/null)" = PONG ]]; then break; fi
  sleep 1
done
docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null
[[ "$(docker exec "$redis" redis-cli ping)" = PONG ]]
unset JWT_SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY
export CI=true RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_USERNAME=postgres DB_PASSWORD=postgres
export DB_DATABASE="gym_ci_$(date +%s)_1" REDIS_HOST=127.0.0.1 REDIS_DATABASE=15
export DB_PORT="$(docker port "$pg" 5432/tcp | awk -F: 'NR == 1 {print $NF}')"
export REDIS_PORT="$(docker port "$redis" 6379/tcp | awk -F: 'NR == 1 {print $NF}')"
docker exec "$pg" createdb -U postgres "$DB_DATABASE"
cd "$src"
npm run migration:run > "$src/migrations.log" 2>&1 || { tail -n 60 "$src/migrations.log"; exit 1; }
[[ "$(docker exec "$pg" psql -At -U postgres "$DB_DATABASE" -c 'SELECT count(*) FROM typeorm_migrations')" = 68 ]]
echo "baseline=$baseline shared_migrations=68"
mapfile -t shared < <(sed -E 's@^.*/src/@src/@' "$raw/shared-discovery-after.txt")
[[ "${#shared[@]}" = 38 ]]
result=0
node ./node_modules/jest/bin/jest.js --runInBand --cacheDirectory "$src/jest-cache" --json --outputFile "$raw/shared-baseline-tests.json" --runTestsByPath "${shared[@]}" > "$raw/shared-baseline-tests.log" 2>&1 || result=$?
grep -E '^Test Suites:|^Tests:' "$raw/shared-baseline-tests.log"
echo "baseline_exit=$result redis_after_baseline=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
exit "$result"
