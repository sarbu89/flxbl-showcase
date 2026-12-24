#!/usr/bin/env bash
# Post-deploy smoke check for the FLXBL Showcase site.
#
#   bash deploy/smoke.sh                                # https://showcase.getflxbl.com
#   BASE_URL=http://localhost:5191 bash deploy/smoke.sh # local Caddy dry-run
#
# Verifies the gallery, the three app entry points (and their hashed base paths),
# and that /api/* is really proxied to the FLXBL API (auth/me → 401 Unauthorized).
# Does not log in or write anything.
set -uo pipefail

BASE="${BASE_URL:-https://${SHOWCASE_DOMAIN:-showcase.getflxbl.com}}"
BASE="${BASE%/}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAIL=0

check() {
  local label="$1" url="$2" expect="$3" needle="${4:-}"
  local code
  code="$(curl -sS -L --max-time 25 -o "$TMP/body" -w '%{http_code}' "$url" 2>"$TMP/err" || echo 000)"
  if [[ "$code" != "$expect" ]]; then
    printf 'FAIL  %-34s %s → %s (expected %s)\n' "$label" "$url" "$code" "$expect"
    [[ -s "$TMP/err" ]] && sed 's/^/        /' "$TMP/err" | head -3
    FAIL=1
    return
  fi
  if [[ -n "$needle" ]] && ! grep -q -- "$needle" "$TMP/body"; then
    printf 'FAIL  %-34s %s → %s but body lacks %q\n' "$label" "$url" "$code" "$needle"
    FAIL=1
    return
  fi
  printf 'ok    %-34s %s → %s%s\n' "$label" "$url" "$code" "${needle:+ (body contains $needle)}"
}

echo "FLXBL Showcase smoke — $BASE"
echo

# Gallery
check "gallery /"               "$BASE/"                             200 "Three products"
check "gallery stylesheet"      "$BASE/styles.css"                   200 "FLXBL Showcase"
check "gallery demo config"     "$BASE/gallery.config.js"            200 "FLXBL_GALLERY_CONFIG"
check "gallery hero screenshot" "$BASE/shots/relaydesk-overview.png" 200 ""
check "gallery robots"          "$BASE/robots.txt"                   200 "Sitemap"
check "gallery sitemap"         "$BASE/sitemap.xml"                  200 "showcase.getflxbl.com"

# Apps — entry point + built base path + an SPA deep link where applicable.
check "RelayDesk /relaydesk/"        "$BASE/relaydesk/"                200 "/relaydesk/assets/"
check "RelayDesk deep hash"          "$BASE/relaydesk/#/overview"      200 "/relaydesk/assets/"
check "FieldLedger /fieldledger/"    "$BASE/fieldledger/"              200 "/fieldledger/assets/"
check "FieldLedger deep link"        "$BASE/fieldledger/work-orders"   200 "/fieldledger/assets/"
check "Stockroom /stockroom/"        "$BASE/stockroom/"                200 "/stockroom/assets/"
check "Stockroom hub link resolves"  "$BASE/stockroom/"                200 "/stockroom/assets/"

# API proxy (same-origin). A missing/unauthorised token must answer 401 JSON from FLXBL.
check "API proxy /api/v1/auth/me"    "$BASE/api/v1/auth/me"            401 "Unauthorized"

echo
if [[ "$FAIL" -ne 0 ]]; then
  echo "Smoke FAILED — see lines above."
  exit 1
fi
echo "Smoke passed. Next: open $BASE/ and sign in to each app with a demo workspace card."
