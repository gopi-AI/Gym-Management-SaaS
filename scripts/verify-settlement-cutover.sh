#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

out=${1:?Supply an empty evidence directory}
mkdir -p "$out"
out=$(realpath "$out")
if [[ -n "$(find "$out" -mindepth 1 -print -quit)" ]]; then
  echo 'Use an empty evidence directory' >&2
  exit 2
fi

scratch=$(mktemp -d "$PWD/.wp04c3-cutover.XXXXXXXX")
suffix=$(basename "$scratch" | cut -d. -f3 | tr '[:upper:]0123456789' '[:lower:]abcdefghij')
owned="gym-wp04c3-cutover-$suffix"
export DB_DATABASE="wp04c3_cutover_$suffix" DB_HOST=127.0.0.1 DB_USERNAME=postgres
export DB_PASSWORD=owned_synthetic_cutover RUN_DB_INTEGRATION=1 WP04C3_CUTOVER=1
export WP04C3_CUTOVER_SCRATCH="$scratch" TMPDIR="$scratch"
image=${WP04C3_CUTOVER_PG_IMAGE:-postgres:16}
container=
cleanup() {
  local prior=$?
  trap - EXIT
  if [[ -n "$container" ]]; then
    docker rm -f -v "$container" >/dev/null 2>&1 || true
    if docker container inspect "$container" >/dev/null 2>&1; then
      echo "Container cleanup failed: $container" >>"$out/cleanup.txt"
      prior=1
    else
      echo "Owned PostgreSQL container removed: $container" >>"$out/cleanup.txt"
    fi
  fi
  rm -rf -- "$scratch"
  if [[ -e "$scratch" ]]; then
    echo "Scratch cleanup failed: $scratch" >>"$out/cleanup.txt"
    prior=1
  else
    echo "Owned scratch directory removed: $scratch" >>"$out/cleanup.txt"
  fi
  exit "$prior"
}
trap cleanup EXIT

printf '%s\n' "Git $(git rev-parse HEAD)" "Node $(node -v)" "PostgreSQL image $(docker image inspect -f '{{.Id}}' "$image")" >"$out/environment.txt"
docker run --pull never --rm -d --name "$owned" --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,size=512m \
  -e POSTGRES_DB="$DB_DATABASE" -e POSTGRES_PASSWORD="$DB_PASSWORD" "$image" >"$scratch/container-id"
container=$(cat "$scratch/container-id")
export DB_PORT
DB_PORT=$(docker port "$container" 5432/tcp | sed -n 's/^127\.0\.0\.1:\([0-9]\+\)$/\1/p')
for ((attempt=0; attempt<90; attempt++)); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U "$DB_USERNAME" -d "$DB_DATABASE" >/dev/null; then
    break
  fi
  sleep 0.5
done
if ! docker exec "$container" pg_isready -h 127.0.0.1 -U "$DB_USERNAME" -d "$DB_DATABASE" >>"$out/environment.txt"; then
  docker logs "$container" >>"$out/environment.txt" 2>&1 || true
  cat "$out/environment.txt" >&2
  exit 1
fi
docker inspect --format 'Container {{.Id}} Published {{json .NetworkSettings.Ports}}' "$container" >>"$out/environment.txt"
status=0
timeout --signal=TERM --kill-after=10s 240s node_modules/.bin/jest --runInBand --no-cache --json --outputFile="$out/jest.json" \
  --runTestsByPath src/finance/services/settlement-cutover.integration.spec.ts >"$out/jest.txt" 2>&1 || status=$?
if [[ -f "$scratch/cutover-evidence.json" ]]; then
  cp "$scratch/cutover-evidence.json" "$out/persisted-state.json"
fi
if [[ $status -eq 0 ]]; then
  node -e 'const r = require(process.argv[1]); if (!r.success || r.numPassedTests !== 3 || r.numFailedTests || r.numPendingTests || r.numTodoTests) process.exit(1)' "$out/jest.json" || status=$?
fi
cat "$out/jest.txt"
exit "$status"
