#!/usr/bin/env bash
# WP-04C2-P4 — Batch E: typecheck, lint, contracts build, backend build,
# migration-loader fitness, production permission-catalog assertions.
set -u
cd /home/cyberbeast/Projects/gym-saas-campaign-20261201 || exit 90
RAW=/tmp/wp04c2p4/raw
: > "$RAW/e-runner.txt"

step() {
  local name=$1; shift
  echo "### START $name $(date -Is)" | tee -a "$RAW/e-runner.txt"
  "$@" > "$RAW/e-$name.txt" 2>&1
  local code=$?
  echo "$code" > "$RAW/e-$name.exit"
  echo "### END $name EXIT=$code" | tee -a "$RAW/e-runner.txt"
}

step typecheck   npm run typecheck
step lint        npm run lint
step contracts   npm run build --workspace @gym-management/contracts
step build       npm run build

echo "### START migration-loader $(date -Is)" | tee -a "$RAW/e-runner.txt"
env VERIFY_COMPILED_MIGRATIONS=1 npx jest --runInBand \
  --transformIgnorePatterns=/node_modules/ --transformIgnorePatterns=/dist/ \
  --runTestsByPath src/migrations/__specs__/migration-loader.contract.spec.ts \
  > "$RAW/e-migration-loader.txt" 2>&1
loader=$?
echo "$loader" > "$RAW/e-migration-loader.exit"
echo "### END migration-loader EXIT=$loader :: $(grep -E '^Tests: ' "$RAW/e-migration-loader.txt" | tail -1)" | tee -a "$RAW/e-runner.txt"

echo "### START permission-catalog $(date -Is)" | tee -a "$RAW/e-runner.txt"
env DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=scratchpw \
  DB_DATABASE=p003b2_p4_catalog node "$RAW/catalog-check.cjs" > "$RAW/e-permission-catalog.txt" 2>&1
catalog=$?
echo "$catalog" > "$RAW/e-permission-catalog.exit"
echo "### END permission-catalog EXIT=$catalog" | tee -a "$RAW/e-runner.txt"

echo "### ALL E STEPS FINISHED $(date -Is)" | tee -a "$RAW/e-runner.txt"
