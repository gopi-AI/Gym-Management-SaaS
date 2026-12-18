#!/usr/bin/env bash
# Replay CI commands against owned loopback services. No GitHub runner is used.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
cd "$root"
mode="${1:-}"
if [[ "$mode" = --teardown-only ]]; then
  raw="${2:?absolute output directory required}"
  [[ "$raw" = /* ]]
  mkdir "$raw"
fi
suffix="$(openssl rand -hex 5)"
pg="ci-finance-pg-$suffix"
redis="ci-finance-redis-$suffix"
export GITHUB_RUN_ID="$(date +%s)" GITHUB_RUN_ATTEMPT=1
shared="gym_ci_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
scratch="$(mktemp -d "$root/node_modules/.ci-finance-proof.XXXXXX")"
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
unset JWT_SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET SENTRY_DSN OPENAI_API_KEY
export DB_HOST=127.0.0.1 DB_USERNAME=postgres DB_PASSWORD=postgres DB_DATABASE="$shared"
export DB_PORT="$(docker port "$pg" 5432/tcp | awk -F: 'NR == 1 {print $NF}')"
export REDIS_HOST=127.0.0.1 REDIS_DATABASE=15
export REDIS_PORT="$(docker port "$redis" 6379/tcp | awk -F: 'NR == 1 {print $NF}')"
export CI=true

docker exec "$pg" createdb -U postgres "$shared"
if [[ "$mode" != --teardown-only ]]; then
  npm run migration:run > "$raw/shared-migrations.log" 2>&1
  [[ "$(docker exec "$pg" psql -At -U postgres "$shared" -c 'SELECT count(*) FROM typeorm_migrations')" = 68 ]]
fi
shared_snapshot() {
  docker exec "$pg" pg_dump -U postgres --no-owner "$shared" |
    sed -E '/^\\(un)?restrict /d' | sha256sum
}
assert_clean() {
  local databases
  databases="$(docker exec "$pg" psql -At -U postgres postgres -c "SELECT datname FROM pg_database WHERE datname LIKE 'gym_test_wp04b_manual_%' OR datname LIKE 'gym_test_webhook_pre66_%'")"
  [[ -z "$databases" ]]
  [[ -z "$(find node_modules -mindepth 1 -maxdepth 1 -name '.historical-finance-*' -print)" ]]
}
shared_snapshot > "$raw/shared-before.sha256"
if [[ "$mode" != --teardown-only ]]; then
echo "shared_migrations=68 redis_before=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
node scripts/ci-historical-finance.cjs > "$raw/historical-a.log" 2>&1 &
first=$!
node scripts/ci-historical-finance.cjs > "$raw/historical-b.log" 2>&1 &
second=$!
first_status=0
second_status=0
wait "$first" || first_status=$?
wait "$second" || second_status=$?
printf 'parallel_historical_exits=%s,%s\n' "$first_status" "$second_status"
(( first_status == 0 && second_status == 0 ))
assert_clean
node - "$raw" <<'NODE'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const raw = process.argv[2];
const prior = 'docs/evidence/sec08-glob-orm-20261217/raw/fixtures-candidate/';
const legacy = ['manual-settlement', 'webhook-event-lease'].flatMap(spec => {
  const results = JSON.parse(fs.readFileSync(prior + spec + '.json'));
  return results.testResults[0].assertionResults.map(test => test.fullName);
}).sort();
const names = [];
for (const label of ['a', 'b']) {
  const log = fs.readFileSync(`${raw}/historical-${label}.log`, 'utf8');
  const actual = [...log.matchAll(/^historical_finance_case=(.*)$/gm)].map(m => m[1]).sort();
  assert.equal(actual.length, 54);
  assert.equal(new Set(actual).size, 54);
  assert.deepEqual(actual, legacy);
  assert.equal([...log.matchAll(/historical_finance_seed_database=\S+ applied=65/g)].length, 2);
  assert.equal([...log.matchAll(/historical_finance_tail=AddProviderInteractionEvidence1798000000003,/g)].length, 2);
  const created = [...log.matchAll(/^historical_finance_created=(\S+)/gm)].map(m => m[1]);
  const dropped = [...log.matchAll(/^historical_finance_dropped=(\S+)$/gm)].map(m => m[1]);
  const final = [...log.matchAll(/^historical_finance_final_database=(\S+) migrations=68$/gm)].map(m => m[1]);
  assert.equal(created.length, 2);
  assert.deepEqual(dropped, created);
  assert.deepEqual(final, created);
  names.push(...created);
}
assert.equal(new Set(names).size, 4);
console.log('identity_match=54_each separate_databases=4 pre_seed_ledger=65 final_ledger=68');
NODE
fi

cat > "$scratch/fail-child.cjs" <<'JS'
if (process.argv.includes('--runTestsByPath')) {
  console.error('Synthetic nonzero child exit for cleanup verification');
  process.exit(23);
}
JS
fault=0
NODE_OPTIONS="--require=$scratch/fail-child.cjs" node scripts/ci-historical-finance.cjs > "$raw/failed-child.log" 2>&1 || fault=$?
[[ "$fault" = 1 ]]
grep -q 'Jest exited with 23' "$raw/failed-child.log"
if grep -q '^historical_finance_passed=' "$raw/failed-child.log"; then exit 1; fi
assert_clean

cat > "$scratch/interruption-child.cjs" <<'JS'
if (process.argv.includes('--runTestsByPath')) {
  const { mkdtempSync } = require('node:fs');
  const { join } = require('node:path');
  mkdtempSync(join(process.env.B1_OWNED_SCRATCH, 'b1-p2-interruption-'));
  console.log('owned_provider_scratch_created=true');
  setInterval(() => {}, 1_000);
  // Stop before loading Jest so the process stays alive until the signal.
  require('node:module').runMain = () => {};
}
JS
NODE_OPTIONS="--require=$scratch/interruption-child.cjs" bash -c 'exec node scripts/ci-historical-finance.cjs' > "$raw/interrupted.log" 2>&1 &
runner=$!
for _ in $(seq 1 180); do
  if grep -q '^owned_provider_scratch_created=true' "$raw/interrupted.log"; then break; fi
  kill -0 "$runner"
  sleep 2
done
grep -q '^owned_provider_scratch_created=true' "$raw/interrupted.log"
child="$(sed -n 's/^historical_finance_child_pid=\([0-9]*\) stage=manual-settlement Jest$/\1/p' "$raw/interrupted.log")"
[[ "$child" =~ ^[0-9]+$ ]]
kill -0 "$child"
kill -TERM "$runner"
interrupted=0
wait "$runner" || interrupted=$?
[[ "$interrupted" = 1 ]]
grep -q 'interrupted by SIGTERM' "$raw/interrupted.log"
if kill -0 "$child" 2>/dev/null || kill -0 -- "-$child" 2>/dev/null; then exit 1; fi
assert_clean
shared_snapshot > "$raw/shared-after.sha256"
cmp "$raw/shared-before.sha256" "$raw/shared-after.sha256"
echo "failure_exit=$fault interruption_exit=$interrupted child_and_group_terminated=true shared_database_equal=true"
echo "redis_after_historical=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
if [[ "$mode" = --historical-only || "$mode" = --teardown-only ]]; then exit 0; fi

shared_command="$(node -e '
const fs = require("node:fs");
const yaml = require("js-yaml");
const workflow = yaml.load(fs.readFileSync(".github/workflows/ci.yml", "utf8"));
const steps = Object.values(workflow.jobs).flatMap(job => job.steps);
const step = steps.find(item => item.name === "Integration specs (real Postgres and Redis)");
if (!step?.run) process.exit(1);
console.log(step.run);
')"
./node_modules/.bin/jest --listTests --runInBand --testPathPattern='\.integration\.spec\.ts$' > "$raw/shared-discovery-before.txt"
bash -c "$shared_command --listTests --runInBand" > "$raw/shared-discovery-after.txt"
node - "$raw" <<'NODE'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const raw = process.argv[2];
const read = name => fs.readFileSync(`${raw}/shared-discovery-${name}.txt`, 'utf8').trim().split('\n').sort();
const before = read('before');
const isolated = before.filter(file => /\/src\/finance\/services\/(manual-settlement|webhook-event-lease)\.integration\.spec\.ts$/.test(file));
assert.equal(isolated.length, 2);
assert.deepEqual(read('after'), before.filter(file => !isolated.includes(file)));
console.log(`shared_discovery_preserved=${before.length - isolated.length} historical_suites_reassigned=${isolated.length}`);
NODE
shared_result=0
bash -c "$shared_command --runInBand --json --outputFile '$raw/shared-tests.json'" > "$raw/shared-tests.log" 2>&1 || shared_result=$?
grep -E '^Test Suites:|^Tests:' "$raw/shared-tests.log"
echo "shared_exit=$shared_result redis_after_shared=$(docker exec "$redis" redis-cli -n 15 DBSIZE)"
exit "$shared_result"
