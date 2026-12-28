#!/usr/bin/env bash
# Reuse the accepted browser harness. Serve only the pinned Tabler asset locally.
set -euo pipefail
raw="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$raw/../../../.." && pwd)"
legacy="$root/docs/evidence/sec07-nest-major-20261217/raw"
scratch="$(mktemp -d "$root/node_modules/.cache/sec08/browser-shim.XXXXXX")"
config="$root/apps/web/playwright.sec08.local.ts"
out="${1:?absolute browser results path}"
test ! -e "$config"
pid=''
cleanup() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  fi
  if [[ -d "$out" && -f "$scratch/proxy.log" ]]; then
    cp "$scratch/proxy.log" "$out/local-asset-proxy.log"
  fi
  rm -f -- "$config"
  rm -r -- "$scratch"
}
trap cleanup EXIT
cp "$raw/browser-loopback.config.ts.txt" "$config"
export SEC08_REAL_NPX="$(command -v npx)"
asset="$root/node_modules/@tabler/core/dist/js/tabler.min.js"
test "$(node -p "require('$root/node_modules/@tabler/core/package.json').version")" = 1.5.1
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=cdn.jsdelivr.net' \
  -addext 'subjectAltName=DNS:cdn.jsdelivr.net' -keyout "$scratch/key.pem" -out "$scratch/cert.pem" \
  > "$scratch/openssl.log" 2>&1
SEC08_BROWSER_CERT_SPKI="$(openssl x509 -in "$scratch/cert.pem" -pubkey -noout |
  openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)"
export SEC08_BROWSER_CERT_SPKI
node "$raw/serve-pinned-browser-asset.cjs" "$scratch" "$asset" > "$scratch/proxy.log" 2>&1 &
pid=$!
for _ in $(seq 1 30); do
  if [[ -s "$scratch/port" ]]; then break; fi
  kill -0 "$pid"
  sleep 1
done
export SEC08_BROWSER_PROXY="http://127.0.0.1:$(cat "$scratch/port")"
curl --silent --show-error --fail --noproxy '' --proxy "$SEC08_BROWSER_PROXY" --cacert "$scratch/cert.pem" \
  'https://cdn.jsdelivr.net/npm/@tabler/core@1.5.1/dist/js/tabler.min.js' > "$scratch/probe.js"
cmp "$asset" "$scratch/probe.js"
cat > "$scratch/npx" <<'WRAPPER'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == playwright && "${2:-}" == test ]]; then
  exec "$SEC08_REAL_NPX" "$@" --config playwright.sec08.local.ts
fi
exec "$SEC08_REAL_NPX" "$@"
WRAPPER
chmod +x "$scratch/npx"
PATH="$scratch:$PATH" bash "$legacy/verify-browser.sh" "$@"
