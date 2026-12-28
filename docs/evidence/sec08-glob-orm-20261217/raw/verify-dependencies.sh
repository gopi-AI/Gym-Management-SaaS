#!/usr/bin/env bash
# Verify the locked graph and signature policy and capture the actual audit exits.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
out="${1:?usage: verify-dependencies.sh <absolute-new-output-directory>}"
[[ "$out" = /* ]]
mkdir "$out"
cd "$root"
audit() {
  local name="$1" status=0
  shift
  npm audit --json "$@" > "$out/audit-$name.json" 2> "$out/audit-$name.stderr" || status=$?
  node -e '
    const audit = require(process.argv[1]);
    if (!audit.metadata?.vulnerabilities) throw Error("npm audit did not return a vulnerability report");
    console.log(process.argv[2], "audit_exit=" + process.argv[3], JSON.stringify(audit.metadata.vulnerabilities));
  ' "$out/audit-$name.json" "$name" "$status"
}
npm ls --all --json > "$out/npm-ls-full.json" 2> "$out/npm-ls-full.stderr"
npm ls --omit=dev --all --json > "$out/npm-ls-production.json" 2> "$out/npm-ls-production.stderr"
echo 'npm_ls_full_exit=0 npm_ls_production_exit=0'
npm audit signatures > "$out/signatures.log" 2>&1
grep -E 'verified|signature|attestation' "$out/signatures.log" | tail -5
audit full
audit production --omit=dev
audit web-production --workspace @gym-management/web --omit=dev
