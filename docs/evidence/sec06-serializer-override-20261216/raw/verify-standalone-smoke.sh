#!/usr/bin/env bash
# SEC-06 continuation standalone production frontend smoke on 127.0.0.1:3002.
# Usage: verify-standalone-smoke.sh <empty-output-dir>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
OUT="${1:?usage: verify-standalone-smoke.sh <empty-output-dir>}"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 64; }
cd "$ROOT"

STANDALONE="$ROOT/apps/web/.next/standalone"
[ -f "$STANDALONE/apps/web/server.js" ] || { echo "standalone frontend missing" >&2; exit 65; }
TMP="$(mktemp -d /tmp/sec06o-impl-smoke.XXXXXX)"
FRONT_PID=""
STATIC_ADDED=0
PROBE_CREATED=0
cleanup() {
  if [ -n "$FRONT_PID" ]; then kill "$FRONT_PID" >/dev/null 2>&1 || true; fi
  rm -rf "$TMP"
  if [ "$STATIC_ADDED" = "1" ]; then rm -rf "$STANDALONE/apps/web/.next/static"; fi
  if [ "$PROBE_CREATED" = "1" ]; then rm -f "$ROOT/apps/web/public/sec06o-probe.png"; rmdir "$ROOT/apps/web/public" 2>/dev/null || true; fi
  rm -f "$STANDALONE/apps/web/public/sec06o-probe.png"
  rmdir "$STANDALONE/apps/web/public" 2>/dev/null || true
  for _ in $(seq 1 20); do
    if ! kill -0 "$FRONT_PID" 2>/dev/null; then break; fi
    sleep 0.1
  done
  kill -9 "$FRONT_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT

mkdir -p "$STANDALONE/apps/web/.next"
if [ ! -e "$STANDALONE/apps/web/.next/static" ]; then
  cp -r "$ROOT/apps/web/.next/static" "$STANDALONE/apps/web/.next/static"
  STATIC_ADDED=1
fi
mkdir -p "$ROOT/apps/web/public"
node -e 'const fs=require("fs");const b=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");fs.writeFileSync(process.argv[1],b);' "$ROOT/apps/web/public/sec06o-probe.png"
PROBE_CREATED=1
mkdir -p "$STANDALONE/apps/web/public"
cp "$ROOT/apps/web/public/sec06o-probe.png" "$STANDALONE/apps/web/public/sec06o-probe.png"

(cd "$STANDALONE" && exec env HOSTNAME=127.0.0.1 PORT=3002 node apps/web/server.js) > "$OUT/server.log" 2>&1 &
FRONT_PID=$!
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://127.0.0.1:3002/login; then break; fi
  if ! kill -0 "$FRONT_PID" 2>/dev/null; then echo "frontend exited early" >&2; tail -40 "$OUT/server.log" >&2; exit 3; fi
  sleep 1
done

curl -sS -D "$TMP/login.headers" -o /dev/null http://127.0.0.1:3002/login
ASSET=$(node -e 'const fs=require("fs"),path=require("path");const root="apps/web/.next/static/chunks";const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()){const x=walk(p);if(x)return x;}else if(e.name.endsWith(".js"))return "/_next/static/chunks/"+path.relative(root,p).split(path.sep).join("/");}return null;};console.log(walk(root)||"");')
curl -sS -D "$TMP/asset.headers" -o /dev/null "http://127.0.0.1:3002$ASSET"
curl -fsS -D "$TMP/image.headers" -o "$TMP/image.body" "http://127.0.0.1:3002/_next/image?url=%2Fsec06o-probe.png&w=64&q=75"
{
  echo "--- login status/headers"
  head -1 "$TMP/login.headers"
  grep -iE '^(cache-control|x-nextjs-cache|x-nextjs-prerender|vary):' "$TMP/login.headers" || true
  echo "--- static asset $ASSET"
  head -1 "$TMP/asset.headers"
  grep -iE '^(cache-control|content-type|content-length):' "$TMP/asset.headers" || true
  echo "--- image optimizer"
  head -1 "$TMP/image.headers"
  grep -iE '^(cache-control|content-type|content-disposition|content-security-policy):' "$TMP/image.headers" || true
  echo "image_bytes=$(stat -c %s "$TMP/image.body")"
  echo "--- versions"
  node -e 'const p=require("./node_modules/next/package.json");console.log("next="+p.version);const r=require("./node_modules/react/package.json");console.log("react="+r.version);const d=require("./node_modules/react-dom/package.json");console.log("react-dom="+d.version);const s=require("./node_modules/sharp");console.log("sharp="+require("./node_modules/sharp/package.json").version+" vips="+s.versions.vips+" rsvg="+s.versions.rsvg);console.log("source-map-js="+require("./node_modules/source-map-js/package.json").version);console.log("cross-spawn="+require("./node_modules/cross-spawn/package.json").version);console.log("qs="+require("./node_modules/qs/package.json").version);console.log("js-yaml="+require("./node_modules/js-yaml/package.json").version);console.log("@nestjs/swagger="+require("./node_modules/@nestjs/swagger/package.json").version);'
  echo "--- manifests"
  echo "middleware:"; cat "$ROOT/apps/web/.next/server/middleware-manifest.json"; echo
  echo "server-reference:"; cat "$ROOT/apps/web/.next/server/server-reference-manifest.json"; echo
  echo "--- server log"
  cat "$OUT/server.log"
} > "$OUT/standalone-smoke.txt"

cleanup
trap - EXIT
{
  echo "listeners_3000_3001_3002=$(ss -ltnH 2>/dev/null | grep -E ':(3000|3001|3002) ' || true)"
  echo "workspace_scratch_dirs=$(ls -d /tmp/sec06o-impl-smoke.* 2>/dev/null || true)"
  echo "probe_removed=$([ ! -e "$ROOT/apps/web/public/sec06o-probe.png" ] && echo yes || echo no)"
  echo "public_dir_removed=$([ ! -d "$ROOT/apps/web/public" ] && echo yes || echo no)"
} > "$OUT/cleanup.txt"
echo "standalone_smoke=done"
