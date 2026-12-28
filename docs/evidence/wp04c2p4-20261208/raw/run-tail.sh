#!/usr/bin/env bash
# WP-04C2-P4 — Batch F/G tail: full hermetic unit suite, then batch E, then the
# compiled 147-check HTTP gate. Sequential, owned resources only.
set -u
cd /home/cyberbeast/Projects/gym-saas-campaign-20261201 || exit 90
RAW=/tmp/wp04c2p4/raw

echo "### START unit-suite $(date -Is)" | tee -a "$RAW/f-runner.txt"
npx jest --runInBand > "$RAW/f-unit-suite.txt" 2>&1
unit=$?
echo "$unit" > "$RAW/f-unit-suite.exit"
echo "### END unit-suite $(grep -E '^Tests: ' "$RAW/f-unit-suite.txt" | tail -1) EXIT=$unit" | tee -a "$RAW/f-runner.txt"

bash "$RAW/run-e.sh"

echo "### START http-gate $(date -Is)" | tee -a "$RAW/f-runner.txt"
env DEV_DB_PUBLISHED_PORT=55432 node scripts/api-gate.js \
  --env-path=/tmp/wp04c2p4/scratch.env --redis-db=15 --built --boot-timeout-ms=180000 \
  > "$RAW/f-http-gate.txt" 2>&1
gate=$?
echo "$gate" > "$RAW/f-http-gate.exit"
echo "### END http-gate $(tail -3 "$RAW/f-http-gate.txt" | tr '\n' ' ') EXIT=$gate" | tee -a "$RAW/f-runner.txt"

echo "### TAIL FINISHED $(date -Is)" | tee -a "$RAW/f-runner.txt"
