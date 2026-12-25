#!/usr/bin/env bash
# Post-deploy smoke check for the FLXBL Showcase site.
#
#   HUB_ONLY=1 bash deploy/smoke.sh                       # current live state: hub + live Hookboard
#   bash deploy/smoke.sh                                  # full app-hosting bundle (owner-gated three apps)
#   BASE_URL=http://localhost:5191 bash deploy/smoke.sh   # local Caddy dry-run (full bundle)
#
# Checks the hub ("Four products", the Hookboard case study, one live Hookboard
# demo link), the live Hookboard demo (entry, demo health, demo feed, unknown
# API 404), the three original app entry points + their hashed base paths (only
# in full mode: they stay owner-gated and source-only), and that /api/* is
# really proxied to the FLXBL API (auth/me → 401 Unauthorized).
# Does not log in and does not write anything.
set -uo pipefail

BASE="${BASE_URL:-https://${SHOWCASE_DOMAIN:-showcase.getflxbl.com}}"
BASE="${BASE%/}"
HUB_ONLY="${HUB_ONLY:-0}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAIL=0

check() {
  local label="$1" url="$2" expect="$3" needle="${4:-}"
  local code
  code="$(curl -sS -L --max-time 25 -o "$TMP/body" -w '%{http_code}' "$url" 2>"$TMP/err" || echo 000)"
  if [[ "$code" != "$expect" ]]; then
    printf 'FAIL  %-36s %s → %s (expected %s)\n' "$label" "$url" "$code" "$expect"
    [[ -s "$TMP/err" ]] && sed 's/^/        /' "$TMP/err" | head -3
    FAIL=1
    return
  fi
  if [[ -n "$needle" ]] && ! grep -q -- "$needle" "$TMP/body"; then
    printf 'FAIL  %-36s %s → %s but body lacks %q\n' "$label" "$url" "$code" "$needle"
    FAIL=1
    return
  fi
  printf 'ok    %-36s %s → %s%s\n' "$label" "$url" "$code" "${needle:+ (body contains $needle)}"
}

echo "FLXBL Showcase smoke — $BASE (hub + live Hookboard; HUB_ONLY=$HUB_ONLY)"
echo

# Gallery — hub copy, assets, the Hookboard case study and the OG cover.
check "gallery /"                 "$BASE/"                                  200 "Four products"
check "gallery Hookboard case"    "$BASE/"                                  200 'id="hookboard"'
check "gallery Hookboard live URL" "$BASE/"                                 200 "https://showcase.getflxbl.com/hookboard/"
check "gallery stylesheet"        "$BASE/styles.css?v=20261225a"            200 "FLXBL Showcase"
check "gallery live config"       "$BASE/gallery.config.js?v=20261225a"     200 '"demosLive": true'
check "gallery RelayDesk live URL"  "$BASE/"                                200 "https://showcase.getflxbl.com/relaydesk/"
check "gallery FieldLedger live URL" "$BASE/"                               200 "https://showcase.getflxbl.com/fieldledger/"
check "gallery Stockroom live URL"  "$BASE/"                                200 "https://showcase.getflxbl.com/stockroom/"
check "gallery live status text"    "$BASE/"                                200 "Live demos · 4 apps · 2 source-only"
check "gallery hero screenshot"   "$BASE/shots/relaydesk-overview.png"      200 ""
check "gallery Hookboard shot"    "$BASE/shots/hookboard-feed.png"          200 ""
check "gallery OG cover"          "$BASE/shots/og-cover.png"                200 ""
check "gallery robots"            "$BASE/robots.txt"                        200 "Sitemap"
check "gallery sitemap"           "$BASE/sitemap.xml"                       200 "showcase.getflxbl.com"

# Hookboard — the one live demo (public-demo app build + receiver/BFF).
check "Hookboard live demo"       "$BASE/hookboard/"                        200 "Hookboard"
check "Hookboard demo health"     "$BASE/hookboard/api/demo/health"         200 "ok"
check "Hookboard demo feed"       "$BASE/hookboard/api/demo/feed"           200 "eventId"
check "Hookboard unknown API 404" "$BASE/hookboard/api/demo/export"         404 ""

if [[ "$HUB_ONLY" == "1" ]]; then
  echo
  echo "HUB_ONLY=1 — skipping the owner-gated three-app bundle checks (/relaydesk/, /fieldledger/, /stockroom/, /api/*)."
else
  echo
  # Apps — entry point + built base path + an SPA deep link where applicable.
  check "RelayDesk /relaydesk/"        "$BASE/relaydesk/"                200 "/relaydesk/assets/"
  check "RelayDesk deep hash"          "$BASE/relaydesk/#/overview"      200 "/relaydesk/assets/"
  check "FieldLedger /fieldledger/"    "$BASE/fieldledger/"              200 "/fieldledger/assets/"
  check "FieldLedger deep link"        "$BASE/fieldledger/work-orders"   200 "/fieldledger/assets/"
  check "Stockroom /stockroom/"        "$BASE/stockroom/"                200 "/stockroom/assets/"
  check "Stockroom hub link resolves"  "$BASE/stockroom/"                200 "/stockroom/assets/"

  # API proxy (same-origin). A missing/unauthorised token must answer 401 JSON from FLXBL.
  check "API proxy /api/v1/auth/me"    "$BASE/api/v1/auth/me"            401 "Unauthorized"
fi

echo
if [[ "$FAIL" -ne 0 ]]; then
  echo "Smoke FAILED — see lines above."
  exit 1
fi
if [[ "$HUB_ONLY" == "1" ]]; then
  echo "Smoke passed. Next: open $BASE/ and $BASE/hookboard/ (the live demo is on a non-Sandbox demo tenant on the shared VPS — not Dedicated-instance verified)."
else
  echo "Smoke passed. Next: open $BASE/ and sign in to each app with a demo workspace card."
fi
