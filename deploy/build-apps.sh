#!/usr/bin/env bash
# Build the public showcase apps for subpath hosting and stage them in deploy/site/.
#
#   bash deploy/build-apps.sh              # assumes node_modules are installed
#   bash deploy/build-apps.sh --install    # runs `npm ci` in each app first
#
# Output:
#   deploy/site/relaydesk/    (built with --base=/relaydesk/)
#   deploy/site/fieldledger/  (built with --base=/fieldledger/ — BrowserRouter basename follows BASE_URL)
#   deploy/site/stockroom/    (built with --base=/stockroom/)
#   deploy/site/beacon/       (built with --base=/beacon/ — realtime incident room, phase 10)
#
# Node 24 (see repo README). Requires network only for `--install` (packages: @sarbu89/client etc).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITE="$ROOT/deploy/site"
INSTALL=0
[[ "${1:-}" == "--install" ]] && INSTALL=1

NODE_BIN="${NODE_BIN:-node}"
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  echo "node not found. Install Node 24 or set NODE_BIN=/path/to/node." >&2
  exit 1
fi
node_major="$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')"
if [[ "$node_major" -lt 20 ]]; then
  echo "Node >= 20 required (Node 24 recommended); found $("$NODE_BIN" -v)." >&2
  exit 1
fi

mkdir -p "$SITE"

build_app() {
  local slug="$1" cmd="$2"
  echo "== building $slug ($cmd)"
  if [[ "$INSTALL" -eq 1 ]]; then
    (cd "$ROOT/$slug" && npm ci --no-audit --no-fund)
  fi
  (cd "$ROOT/$slug" && eval "$cmd")
  rm -rf "$SITE/$slug"
  cp -R "$ROOT/$slug/dist" "$SITE/$slug"
  if ! grep -q "/$slug/assets/" "$SITE/$slug/index.html"; then
    echo "Build for $slug did not pick up base=/$slug/ — check the build command." >&2
    exit 1
  fi
  echo "   staged deploy/site/$slug"
}

if [[ -n "${NODE_BIN_PATH:-}" ]]; then
  export PATH="$NODE_BIN_PATH:$PATH"
fi

build_app relaydesk   'npm run build -- --base=/relaydesk/'
build_app fieldledger 'npm run build -- --base=/fieldledger/'
build_app stockroom   'npm run build -- --base=/stockroom/'
build_app beacon      'npm run build -- --base=/beacon/'

# Tiny marker so `docker compose` can see what is staged.
{
  echo "built-at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  for slug in relaydesk fieldledger stockroom beacon; do
    echo "$slug=$(find "$SITE/$slug" -type f | wc -l | tr -d ' ') files"
  done
} > "$SITE/BUILD-INFO.txt"

echo
echo "Staged builds in deploy/site/. Next: node deploy/configure-gallery.mjs --demo-base-url https://<domain> --live"
