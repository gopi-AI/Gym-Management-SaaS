#!/usr/bin/env bash
# Capture effective rules and assertion outcomes without editing lint or TypeScript configuration.
set -euo pipefail
out="${1:?usage: verify-tooling.sh <absolute-new-output-directory> <worktree>}"
root="${2:?}"
[[ "$out" = /* ]]
mkdir "$out"

cd "$root"
node_modules/.bin/eslint --print-config src/app.module.ts > "$out/root-config.json"
(
  cd apps/web
  ../../node_modules/.bin/eslint --version > "$out/root-eslint-version.txt"
  node ./node_modules/eslint/bin/eslint.js --print-config src/app/layout.tsx > "$out/web-config.json"
)
cat > "$out/lint-fixture.txt" <<'TS'
import { useState } from 'react';

export namespace Example {
  // @ts-ignore - exercise lint diagnostic
  export const item: any = ({} as { name?: { id: number } }).name?.id!;
}

export function Broken({ enabled }: { enabled: boolean }) {
  if (enabled) useState(false);
  return null;
}
TS
set +e
node_modules/.bin/eslint --stdin --stdin-filename src/sec08-lint-fixture.ts -f json \
  < "$out/lint-fixture.txt" > "$out/root-diagnostics.json" 2> "$out/root-diagnostics.stderr"
root_status=$?
(
  cd apps/web
  node ./node_modules/eslint/bin/eslint.js --stdin --stdin-filename src/app/sec08-lint-fixture.ts -f json \
    < "$out/lint-fixture.txt" > "$out/web-diagnostics.json" 2> "$out/web-diagnostics.stderr"
)
web_status=$?
set -e
[[ "$root_status" = 1 && "$web_status" = 1 ]]

cat > "$out/ts-positive.ts" <<'TS'
const money: { currency: string; minor: bigint } = { currency: 'USD', minor: 100n };
export const amount: bigint = money.minor;
TS
cat > "$out/ts-negative.ts" <<'TS'
const money: { currency: string; minor: bigint } = { currency: 'USD', minor: 100n };
export const amount: number = money.minor;
TS
node_modules/.bin/tsc --pretty false --strict --noEmit --skipLibCheck --target es2022 --types node \
  "$out/ts-positive.ts" > "$out/ts-positive.log" 2>&1
ts_status=0
node_modules/.bin/tsc --pretty false --strict --noEmit --skipLibCheck --target es2022 --types node \
  "$out/ts-negative.ts" > "$out/ts-negative.log" 2>&1 || ts_status=$?
[[ "$ts_status" = 2 ]]
grep -q 'error TS2322' "$out/ts-negative.log"
mv "$out/ts-positive.ts" "$out/ts-positive.ts.txt"
mv "$out/ts-negative.ts" "$out/ts-negative.ts.txt"
echo "root_lint_fixture_exit=$root_status web_lint_fixture_exit=$web_status valid_types_exit=0 invalid_types_exit=$ts_status"
