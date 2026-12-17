#!/usr/bin/env bash
# Apply the small policy-specific delta to the sealed, synthetic SEC-07 probe.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
prior="$root/docs/evidence/sec07-nest-major-20261217/raw"
out="${1:?absolute empty evidence directory required}"
[[ "$out" = /* ]]
scratch="$(mktemp -d "$root/.sec04-upload-proof.XXXXXX")"
trap 'rm -r -- "$scratch"' EXIT
cp "$prior/upload-security-probe.js" "$scratch/upload-security-probe.js"
git -C "$root" apply -p0 --directory="${scratch#"$root"/}" "$raw/upload-policy-probe.patch"
sed -e 's|^PROBE=.*$|PROBE="${SEC04_POLICY_PROBE:?}"|' \
    -e 's|mktemp -d /tmp/sec07n-upload.XXXXXX|mktemp -d "$SEC04_POLICY_SCRATCH/runtime.XXXXXX"|' \
    -e 's|sec07n-upload|sec04-policy-upload|g' \
    -e 's|pg_isready -U|pg_isready -h 127.0.0.1 -U|g' \
    "$prior/verify-upload-security.sh" > "$scratch/runner.sh"
env -i PATH="$PATH" APP_ROOT="$root" SEC04_POLICY_SCRATCH="$scratch" \
  SEC04_POLICY_PROBE="$scratch/upload-security-probe.js" bash "$scratch/runner.sh" "$out"
