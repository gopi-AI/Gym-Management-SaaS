#!/usr/bin/env bash
# WP-04C2-P4 — Batch P4-C: behavioural controls on an ISOLATED source copy.
# The campaign worktree is never mutated by this script.
set -u
ISO=/tmp/wp04c2p4/iso
RAW=/tmp/wp04c2p4/raw
: > "$RAW/c-runner.txt"

run_case() {
  local name=$1 spec=$2
  ( cd "$ISO" && npx jest --runInBand --testTimeout=30000 --runTestsByPath "$spec" \
      > "$RAW/c-$name.txt" 2>&1 )
  local code=$?
  echo "$code" > "$RAW/c-$name.exit"
  echo "### $name EXIT=$code :: $(grep -E '^Tests: ' "$RAW/c-$name.txt" | tail -1)" | tee -a "$RAW/c-runner.txt"
}

control() {
  local id=$1 spec=$2 mut=$3
  echo "=== $id start $(date -Is) target=$mut ===" | tee -a "$RAW/c-runner.txt"
  run_case "$id-1-candidate" "$spec"
  cp -p "$ISO/$mut" "$RAW/$id-pristine.ts"
  python3 "$RAW/mutate.py" "$id" "$ISO/$mut" || { echo "### $id MUTATION FAILED" | tee -a "$RAW/c-runner.txt"; return; }
  ( cd "$ISO" && sha256sum "$mut" ) > "$RAW/$id-mutant.sha256"
  ( cd "$ISO" && diff -u "$RAW/$id-pristine.ts" "$mut" ) > "$RAW/$id-mutation.diff"
  ( cd "$ISO" && npx tsc --noEmit -p tsconfig.spec.json > "$RAW/$id-typecheck.txt" 2>&1; echo $? > "$RAW/$id-typecheck.exit" )
  echo "### $id-typecheck EXIT=$(cat "$RAW/$id-typecheck.exit")" | tee -a "$RAW/c-runner.txt"
  run_case "$id-2-mutant" "$spec"
  cp -p "$RAW/$id-pristine.ts" "$ISO/$mut"
  ( cd "$ISO" && sha256sum "$mut" ) > "$RAW/$id-restored.sha256"
  run_case "$id-3-restored" "$spec"
  echo "=== $id end $(date -Is) ===" | tee -a "$RAW/c-runner.txt"
}

ADAPTER=src/finance/services/stripe-payment-gateway.adapter.ts
PAYMENTS=src/finance/services/payments.service.ts
PROVIDER_MONEY=src/finance/provider-money.ts
ADAPTER_SPEC=src/finance/services/stripe-payment-gateway.adapter.spec.ts
PAYMENTS_SPEC=src/finance/services/payments.service.spec.ts
MONEY_SPEC=src/finance/provider-money.spec.ts

selected=("$@")
if [ ${#selected[@]} -eq 0 ]; then selected=(C1 C2 C3 C4 C5 C6 C7); fi
for id in "${selected[@]}"; do
  case "$id" in
    C1) control C1 "$ADAPTER_SPEC"  "$ADAPTER" ;;
    C2) control C2 "$PAYMENTS_SPEC" "$PAYMENTS" ;;
    *)  control "$id" "$MONEY_SPEC" "$PROVIDER_MONEY" ;;
  esac
done
echo "### P4-C CONTROLS FINISHED $(date -Is)" | tee -a "$RAW/c-runner.txt"
