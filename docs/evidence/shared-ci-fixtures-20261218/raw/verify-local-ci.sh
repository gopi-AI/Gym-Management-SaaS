#!/usr/bin/env bash
# Replay the integration workflow against disposable, synthetic local services.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
cd "$root"
prefix=''
if [[ "${1:-}" == --workflow-shared ]]; then prefix='workflow-'; fi
suffix="$(openssl rand -hex 5)"
pg="shared-ci-pg-$suffix"
redis="shared-ci-redis-$suffix"
scratch="$(mktemp -d "$root/node_modules/.shared-ci-proof.XXXXXX")"
cleanup() {
  docker rm -f "$pg" "$redis" >/dev/null 2>&1 || true
  rm -r -- "$scratch"
  test -z "$(docker ps -a --filter "name=^/$pg$" --filter "name=^/$redis$" --format '{{.Names}}')"
  echo "removed_containers=$pg,$redis"
}
trap cleanup EXIT
docker run --pull never --rm -d --name "$pg" --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=postgres postgres:16-alpine >/dev/null
docker run --pull never --rm -d --name "$redis" -p 127.0.0.1::6379 redis:7-alpine >/dev/null
for _ in $(seq 1 60); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null &&
     [[ "$(docker exec "$redis" redis-cli ping 2>/dev/null)" = PONG ]]; then break; fi
  sleep 1
done
docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null
[[ "$(docker exec "$redis" redis-cli ping)" = PONG ]]
unset JWT_SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY OUTBOX_TEST_DATABASE B1_TARGETED_P2 WP04C3_CUTOVER
export CI=true GITHUB_RUN_ID="$(date +%s)" GITHUB_RUN_ATTEMPT=1
export DB_HOST=127.0.0.1 DB_USERNAME=postgres DB_PASSWORD=postgres
export DB_PORT="$(docker port "$pg" 5432/tcp | awk -F: 'NR == 1 {print $NF}')"
export DEV_DB_PUBLISHED_PORT="$DB_PORT"
export REDIS_HOST=127.0.0.1 REDIS_DATABASE=15
export REDIS_PORT="$(docker port "$redis" 6379/tcp | awk -F: 'NR == 1 {print $NF}')"
shared="gym_ci_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
workflow_step() {
  node - "$1" <<'NODE'
const yaml = require('js-yaml');
const workflow = yaml.load(require('node:fs').readFileSync('.github/workflows/ci.yml', 'utf8'));
const step = workflow.jobs.integration.steps.find(item => item.name === process.argv[2]);
if (!step?.run) throw new Error('CI step missing: ' + process.argv[2]);
console.log(step.run);
NODE
}
database_names() {
  docker exec "$pg" psql -At -U postgres postgres -c 'SELECT datname FROM pg_database ORDER BY datname';
}
snapshot() {
  docker exec "$pg" pg_dump -U postgres --no-owner "$shared" | sed -E '/^\\(un)?restrict /d' | sha256sum;
}
redis_empty() {
  [[ "$(docker exec "$redis" redis-cli -n 15 DBSIZE)" = 0 ]];
}
docker exec "$pg" createdb -U postgres "$shared"
bash -c "$(workflow_step 'Run migrations on the scratch database')" > "$raw/${prefix}shared-migrations.log" 2>&1
[[ "$(docker exec "$pg" psql -At -U postgres "$shared" -c 'SELECT count(*) FROM typeorm_migrations')" = 68 ]]
database_names > "$scratch/databases"
snapshot > "$raw/${prefix}shared-before.sha256"
redis_empty
echo 'shared_migrations=68 redis_before=0'

dedicated="$(workflow_step 'Dedicated integration specs (isolated PostgreSQL)')"
historical="$(workflow_step 'Historical finance integration specs (isolated PostgreSQL)')"
shared_step="$(workflow_step 'Integration specs (real Postgres and Redis)')"
if [[ "${1:-}" == --workflow-shared ]]; then
  # Run the current workflow's worker mode against a clean migrated database.
  result=0
  bash -c "$shared_step --json --outputFile '$raw/workflow-shared-tests.json'" > "$raw/workflow-shared-tests.log" 2>&1 || result=$?
  echo "workflow_shared_exit=$result"
  grep -E '^Test Suites:|^Tests:' "$raw/workflow-shared-tests.log"
  redis_empty
  bash -c "$(workflow_step 'Drop the scratch database')"
  [[ "$(database_names)" = $'postgres\ntemplate0\ntemplate1' ]]
  exit "$result"
fi
dedicated_exit=0
historical_exit=0
shared_exit=0
api_exit=0
bash -c "$dedicated" > "$raw/dedicated.log" 2>&1 || dedicated_exit=$?
echo "dedicated_exit=$dedicated_exit"
bash -c "$historical" > "$raw/historical.log" 2>&1 || historical_exit=$?
echo "historical_exit=$historical_exit"
snapshot > "$raw/shared-after-fixtures.sha256"
cmp "$raw/shared-before.sha256" "$raw/shared-after-fixtures.sha256"
database_names | cmp "$scratch/databases"
redis_empty
echo 'shared_and_redis_preserved=true owned_databases_removed=true'

cat > "$scratch/fail-child.cjs" <<'JS'
if (process.argv.includes('--runTestsByPath')) process.exit(23);
JS
negative=0
NODE_OPTIONS="--require=$scratch/fail-child.cjs" bash -c "$dedicated" > "$raw/negative.log" 2>&1 || negative=$?
[[ "$negative" = 1 ]]
grep -q 'Jest exited with 23' "$raw/negative.log"
database_names | cmp "$scratch/databases"
if find node_modules -mindepth 1 -maxdepth 1 \( -name '.dedicated-integration-*' -o -name '.historical-finance-*' \) -print -quit | grep -q .; then exit 1; fi
echo 'negative_exit=1 child_exit=23 database_and_scratch_removed=true'

bash -c "$shared_step --runInBand --json --outputFile '$raw/shared-tests.json'" > "$raw/shared-tests.log" 2>&1 || shared_exit=$?
echo "shared_exit=$shared_exit"
grep -E '^Test Suites:|^Tests:' "$raw/shared-tests.log"
redis_empty

cp .env.example "$scratch/ci.env"
{
  printf '\nDB_HOST=%s\nDB_PORT=%s\nDB_USERNAME=%s\nDB_PASSWORD=%s\nDB_DATABASE=gym_ci_dev\n' "$DB_HOST" "$DB_PORT" "$DB_USERNAME" "$DB_PASSWORD"
  printf 'REDIS_HOST=%s\nREDIS_PORT=%s\nREDIS_DATABASE=0\n' "$REDIS_HOST" "$REDIS_PORT"
  printf 'JWT_SECRET=%s\nJWT_REFRESH_SECRET=%s\nMFA_ENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -base64 32)"
} >> "$scratch/ci.env"
export RUNNER_TEMP="$scratch"
if (( dedicated_exit == 0 && historical_exit == 0 && shared_exit == 0 )); then
  bash -c "$(workflow_step 'API gate') --built" > "$raw/api-gate.log" 2>&1 || api_exit=$?
  echo "api_exit=$api_exit"
  grep -E '^RESULT:' "$raw/api-gate.log" || true
else
  echo 'api_not_run=prior_integration_step_failed'
fi
redis_empty
bash -c "$(workflow_step 'Drop the scratch database')" > "$raw/shared-teardown.log" 2>&1
[[ "$(database_names)" = $'postgres\ntemplate0\ntemplate1' ]]
echo 'all_databases_removed=true redis_after=0'
(( dedicated_exit == 0 && historical_exit == 0 && shared_exit == 0 && api_exit == 0 ))
