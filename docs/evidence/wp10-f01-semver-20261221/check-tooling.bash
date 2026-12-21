#!/usr/bin/env bash
set -euo pipefail
name=${1:?supply run label}
out=${2:?supply absolute output directory}
base=${3:?supply baseline revision}
repo=$PWD
export NEXT_TELEMETRY_DISABLED=1
export GIT_REVISION="$base"
export CI=true
unset JWT_SECRET
report() {
    local check=$1
    shift
    printf '%s %q' "$check" "$1" >>"$out/$name.commands"
    printf ' %q' "${@:2}" >>"$out/$name.commands"
    printf '\n' >>"$out/$name.commands"
    if "$@" >"$out/$name-$check.log" 2>&1; then
        printf '%s %s PASS\n' "$name" "$check"
    else
        local error=$?
        tail -30 "$out/$name-$check.log" >&2
        printf '%s %s FAIL (%s)\n' "$name" "$check" "$error" >&2
        return "$error"
    fi
}
report contracts-build npm run build -w packages/contracts
report backend-build npm run build
report root-typecheck npm run typecheck
report root-lint npm run lint
report root-jest ./node_modules/.bin/jest --runInBand --no-cache --coverage --coverageProvider=babel \
    --collectCoverageFrom=src/ai/config/ai-analysis-window.ts --collectCoverageFrom=src/ai/config/ai-usage-limits.ts \
    --coverageReporters=json-summary --coverageDirectory="$out/$name-root-cov" --json --outputFile="$out/$name-root-jest.json" \
    --runTestsByPath src/ai/config/ai-analysis-window.spec.ts src/ai/config/ai-usage-limits.spec.ts
cd apps/web
report web-typecheck npm run typecheck
report web-lint npm run lint
report web-jest "$repo/node_modules/.bin/jest" --config jest.config.js --runInBand --no-cache --coverage --coverageProvider=babel \
    --collectCoverageFrom=src/lib/api.ts --collectCoverageFrom=src/components/members/MembershipsTab.tsx \
    --coverageReporters=json-summary --coverageDirectory="$out/$name-web-cov" --json --outputFile="$out/$name-web-jest.json" \
    --runTestsByPath src/lib/request-lifecycle.test.ts src/components/members/MembershipsTab.test.tsx
report web-build npm run build
