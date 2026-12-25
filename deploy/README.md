# Showcase deploy runbook — static hub + live Hookboard + live RelayDesk / FieldLedger / Stockroom / Beacon

**Live since 24 Dec 2026:** the static hub at <https://showcase.getflxbl.com>, served by the
main-site Caddy (`/opt/flxbl/Caddyfile.site`, mounted in `/opt/flxbl/docker-compose.site.yml`) from
`/opt/flxbl/showcase` on the FLXBL VPS. It is the contents of `gallery/` only — see §0.

**Live too — Hookboard:** <https://showcase.getflxbl.com/hookboard/>, the public-demo build of
the Hookboard webhook inbox and delivery console, from `/opt/flxbl/showcase/hookboard/` with the
`flxbl-hookboard-receiver` receiver/BFF behind `/hookboard/api/*` and `/hookboard/hooks/*`. It runs
on one persistent non-Sandbox demo tenant on the shared VPS — **not Dedicated-instance verified**;
webhooks stay off in the Sandbox. That path (receiver container, Caddy routes, secrets, demo-tenant
provisioning) is deployed by the platform site stack: see `flxbl-monolith` `deploy/README.md`
("Optional: persistent live Hookboard demo"). It is not part of the static hub tarball in §0 and
not part of the app-hosting bundle in §1–§8.

**Live since 25 Dec 2026 (phase 8, owner-approved):** the three original app subpaths
`/relaydesk/`, `/fieldledger/`, `/stockroom/` and the same-origin `/api/*` proxy, with **six
production demo workspaces** (2 per app: Northwind Digital / Bluepeak Studio, Apex Facilities /
Harbor Mechanical, Cedar & Co. Hardware / Volt Supply), schemas at v1.1.0 and seeded data. **See
§0.7 for the live procedure, backups and rollback.** ShiftKind and HireLoop remain source-only.
§1–§8 remain the reference for the app-hosting bundle layout and the original local dry-run.

**Live since 25 Dec 2026 (phase 10): Beacon** at <https://showcase.getflxbl.com/beacon/> — the
realtime incident room, one `SELF_HOST/ACTIVE` demo workspace ("Kestrel Systems — Live Ops"),
schema `Beacon` v1.0.0 (`Incident` + `IncidentUpdate`, scalar `incidentId`, 0 relationships), five
GraphQL subscriptions over `graphql-transport-ws`. The showcase CSP gains
`connect-src 'self' wss://showcase.getflxbl.com;`; `@appAssets` gains `/beacon/assets/*`; a
`redir /beacon /beacon/ 308` + `handle /beacon/*` SPA fallback is added. **No new reverse proxy**:
the existing four backend proxies (incl. `/api/v1/dynamic-gql/*`, which already carries the WS
upgrade) and `/api/*` 404 stay unchanged. Hub/landing now say **7 apps / 5 stacks / 5 live demos**.
**See §0.8 for the live procedure, backups and rollback.**

## 0. Deploy the static hub (current production path)

### What goes where

Every file in `gallery/` is copied flat into `/opt/flxbl/showcase/` (45 files, ~3.9 MB):

| Path under `/opt/flxbl/showcase/` | What |
|---|---|
| `index.html`, `styles.css`, `gallery.js`, `gallery.config.js` | the hub + runtime config — keep the git defaults (`demoBaseUrl: ''`, `demosLive: false`, `liveDemoUrls.hookboard` for the one live Hookboard link) |
| `favicon.svg`, `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `manifest.webmanifest` | icons + manifest |
| `brand/` | canonical tri-node SVGs + source notes (the footer uses `brand/flxbl-mark-paper.svg`) |
| `fonts/` | 4 self-hosted woff2 files — Instrument Serif, Inter Tight, JetBrains Mono (OFL) |
| `shots/` | 16 screenshots — 11 original app/admin captures + 5 Hookboard live captures — + `og-cover.png` (1200×630, four-product cover) |
| `robots.txt`, `sitemap.xml`, `serve-gallery.mjs` | crawler files + the zero-dependency local server |
| `hookboard/` | **Not part of the `gallery/` copy** — the built public-demo Hookboard app, deployed separately to `/opt/flxbl/showcase/hookboard/` (see above and the monolith runbook) |

Do **not** copy `.DS_Store`, AppleDouble `._*` files (an earlier copy left 44 of them in
`/opt/flxbl/showcase`) or `node_modules`.

The Caddy mount is a bind mount of the host directory (`./showcase:/srv/showcase:ro` in
`docker-compose.site.yml`). Update it **in place** — clear the directory's contents and copy the
new tree into it. Do not `mv` a new directory over it: the container would keep serving the old
inode. No Caddy reload or container restart is needed — `file_server` reads the directory on every
request.

### 0.1 Preconditions

- Owner go for the public hub deploy, and **`main` fast-forwarded** to the hub commit so the public
  repo matches the deployed hub (the `Verify` links target `blob/main/...`; they already resolve on
  the old `main`, but the README and `gallery/` there are the old versions).
- **Hookboard live first:** `/hookboard/`, `/hookboard/api/demo/health` and `/hookboard/api/demo/feed`
  answer 200 — the hub's one live demo button points there. If Hookboard is not live, hold the hub
  deploy.
- Clean `git status` on the reviewed hub commit; phase-6 hub QA green (desktop 1440 + mobile 390,
  links, axe, metadata, `HUB_ONLY=1 bash deploy/smoke.sh`; see `phase6/w4-hub.md`).

### 0.2 Build the artifact (workstation)

```bash
cd ~/Developer/flxbl-showcase
git status --short                       # clean; hub commit checked out
tar -C gallery --exclude='._*' --exclude='.DS_Store' --exclude='node_modules' \
  -czf /tmp/flxbl-showcase-hub.tgz .
shasum -a 256 /tmp/flxbl-showcase-hub.tgz | tee /tmp/flxbl-showcase-hub.tgz.sha256
tar -tzf /tmp/flxbl-showcase-hub.tgz | wc -l      # 49 entries (45 files, `.` + 3 dirs)
```

### 0.3 Backup the live directory, upload, verify the checksum

```bash
ssh root@<vps> 'tar -C /opt/flxbl -czf /root/flxbl-showcase-backup-$(date +%Y%m%d-%H%M%S).tgz showcase \
  && ls -la /root/flxbl-showcase-backup-*.tgz | tail -1'
scp /tmp/flxbl-showcase-hub.tgz root@<vps>:/tmp/flxbl-showcase-hub.tgz
ssh root@<vps> 'sha256sum /tmp/flxbl-showcase-hub.tgz'   # must equal the local sha256
```

### 0.4 Replace in place, fix modes, verify

**Preserve the live app dirs:** `hookboard/` (phase 6) and `relaydesk/`, `fieldledger/`,
`stockroom/`, `beacon/` (phase 8/10) inside `/opt/flxbl/showcase/` are deployed separately (not part
of the hub tarball). The `! -name ...` guards in the replace/rollback commands below keep them
intact — never clear the whole directory while any app is live. (Phase 10's scripted deploy does
this with fingerprints; see §0.8.)

```bash
ssh root@<vps> '
set -euo pipefail
STAGE=$(mktemp -d /opt/flxbl/showcase.stage.XXXXXX)
tar -xzf /tmp/flxbl-showcase-hub.tgz -C "$STAGE"
find /opt/flxbl/showcase -mindepth 1 -maxdepth 1 ! -name hookboard ! -name relaydesk ! -name fieldledger ! -name stockroom ! -name beacon -exec rm -rf {} +
cp -a "$STAGE"/. /opt/flxbl/showcase/
rm -rf "$STAGE"
find /opt/flxbl/showcase \( -name "._*" -o -name ".DS_Store" \) -delete
chown -R root:root /opt/flxbl/showcase
chmod -R a+rX /opt/flxbl/showcase
ls -la /opt/flxbl/showcase | head
'
```

```bash
# no restart needed — Caddy serves the new files immediately
curl -fsS https://showcase.getflxbl.com/ | grep -c 'class="archive-card"'   # 3
curl -fsS https://showcase.getflxbl.com/ | grep -q 'Seven products'        # new copy is live
curl -fsS https://showcase.getflxbl.com/ | grep -c 'id="hookboard"'         # 1 Hookboard case study
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' 'https://showcase.getflxbl.com/styles.css?v=20261225b'
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' https://showcase.getflxbl.com/shots/hookboard-feed.png
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' https://showcase.getflxbl.com/shots/og-cover.png
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' https://showcase.getflxbl.com/hookboard/
HUB_ONLY=1 bash deploy/smoke.sh                                            # hub + live Hookboard
```

Then run the browser/link QA against <https://showcase.getflxbl.com/> (desktop + mobile) and spot
check the archive + platform-gallery + Hookboard links from the public internet. All existing
in-page shots and fonts are unchanged; the only changed file under `/shots/` is `og-cover.png`,
replaced in place with the four-product card (social-card only, not loaded by the hub HTML — a
social crawler that cached the old card needs its normal recrawl). Five new `hookboard-*.png`
files were added. If any other shot or font changes, give it a new filename. HTML/CSS/JS
references carry `?v=20261224c` on `styles.css`, `gallery.js` and `gallery.config.js` to bust
browser caches after this release.

### 0.5 Rollback (in place)

```bash
ssh root@<vps> '
set -euo pipefail
STAGE=$(mktemp -d /opt/flxbl/showcase.rollback.XXXXXX)
tar -xzf /root/flxbl-showcase-backup-<timestamp>.tgz -C "$STAGE" --strip-components=1
find /opt/flxbl/showcase -mindepth 1 -maxdepth 1 ! -name hookboard ! -name relaydesk ! -name fieldledger ! -name stockroom ! -name beacon -exec rm -rf {} +
cp -a "$STAGE"/. /opt/flxbl/showcase/
rm -rf "$STAGE"
chown -R root:root /opt/flxbl/showcase && chmod -R a+rX /opt/flxbl/showcase
'
```

The backup tarball holds the whole previous `showcase/` directory (path prefix `showcase/`), so
`--strip-components=1` restores its contents in place. Rollback is another static copy; again, no
container restart.

### 0.6 What the phase-6 hub release changed (24 Dec 2026)

- Hero and framing are now **“Four products.”**; **Hookboard** is the fourth case study
  (`#hookboard`, after Stockroom) with five screenshots, an honest live-tenant note and a source
  local-run note. The five earlier apps stay source-only.
- **Exactly one live link:** Hookboard → <https://showcase.getflxbl.com/hookboard/>, via
  `gallery/gallery.config.js` `liveDemoUrls.hookboard`. `demoBaseUrl` stays `''` and `demosLive`
  stays `false`; the other three demo buttons stay pending on public hosts (local Vite previews on
  `localhost`), and `gallery.js` derives the topbar status per slug (“Live demo · Hookboard · 3
  source-only”).
- **Honest counts:** 4 hub deep dives; the platform gallery's 6 apps / 5 frontend stacks / 11
  tenants = 10 original workspaces + 1 live Hookboard demo tenant. Five original apps went
  v1.0.0 → v1.1.0; Hookboard is a single-schema (`Hookboard` v1.0.0, 2 entities, 0 relationships)
  demo with no migration claim. `docs/audit-evidence.json` is unchanged — 5 projects, 10 tenants,
  30 cross-tenant checks for the five original apps.
- Cache-buster `?v=20261224c` on `styles.css`, `gallery.js` and `gallery.config.js`; a new
  four-product `og-cover.png`; `README.md`, this runbook and `deploy/smoke.sh` updated.
- `HUB_ONLY=1 bash deploy/smoke.sh` checks the hub + live Hookboard in the current production
  state; full-mode smoke keeps the owner-gated three-app bundle checks.

## 0.7 Phase-8 live hosting (25 Dec 2026) — 3 apps + 6 production demo workspaces

**What is live:** `https://showcase.getflxbl.com/` hub with live buttons for RelayDesk
(`/relaydesk/`), FieldLedger (`/fieldledger/`), Stockroom (`/stockroom/`) and Hookboard
(`/hookboard/`); two isolated production demo workspaces per original app (six total), schema
v1.1.0, seeded and login with the existing published demo credentials; same-origin `/api/*` proxy.
ShiftKind and HireLoop stay source-only. **Not Dedicated-instance verified; not a
production-readiness claim.**

**Caddy shape (showcase.getflxbl.com block):** `/relaydesk|/fieldledger|/stockroom` redirect to
their trailing-slash path and each serves a static SPA from `/srv/showcase/<slug>/` (FieldLedger
history routes fall back to its own `index.html`); `/api/v1/auth/login`, `/api/v1/auth/me`,
`/api/v1/dynamic/*` and `/api/v1/dynamic-gql/*` reverse-proxy to `backend:3000`; everything else
under `/api/*` (operator admin, bootstrap, registration, keys/schemas/webhooks/identity control
plane) answers **404**. Hookboard handles are unchanged.

**Lead-run script set** (`~/Developer/flxbl-launch-audit-2026-12-24/phase8/qa/`):

| Step | Script | Writes |
|---|---|---|
| Caddy backup + validate + reload/recreate **caddy only** | `live-showcase-caddy-apply.cjs` | `/root/Caddyfile.site.pre-showcase-<runId>` (600) |
| 6 workspaces: invite → register → DB activate → `SELF_HOST/ACTIVE` plan → schema v1.1.0 → seed | `live-showcase-provision.cjs` | DB rows, `phase8/qa/.showcase-demo-state.json` (600), `.showcase-seed-secrets/` (deleted after seeding) |
| Hub backup tar + upload static bundle (hub + 3 app builds) + preserve `hookboard/` | `live-showcase-deploy.cjs` | `/root/flxbl-showcase-backup-<runId>.tgz` (600), `/opt/flxbl/showcase/**` except `hookboard/` |
| Full security + browser smoke | `live-showcase-smoke.cjs` + `deploy/smoke.sh` | `phase8/qa/live-showcase-smoke-result.json` |
| Rollback (only if the window fails) | `live-showcase-rollback.cjs` | restores hub tar + Caddyfile, caddy-only recreate |

**Live order (after `./upgrade.sh v0.6.0` + 35 migrations + 9 healthy containers; the new
`/opt/flxbl/Caddyfile.site` already overlaid):**

```bash
cd ~/Developer/flxbl-launch-audit-2026-12-24
export PATH="$HOME/.nvm/versions/node/v24.24.0/bin:$PATH"

# 1. Caddy: backup, validate, reload or recreate caddy ONLY (inode pitfall); proves /api proxy + denials
node phase8/qa/live-showcase-caddy-apply.cjs --preflight-only
node phase8/qa/live-showcase-caddy-apply.cjs

# 2. Provision 6 production demo workspaces (idempotent; seeds run concurrently with 429 backoff)
node phase8/qa/live-showcase-provision.cjs --preflight-only
node phase8/qa/live-showcase-provision.cjs

# 3. Static bundle: pre-change hub tar, upload, in-place replace preserving hookboard/, verify
node phase8/qa/live-showcase-deploy.cjs --preflight-only
node phase8/qa/live-showcase-deploy.cjs

# 4. Smoke (full mode) + security/browser smoke (Playwright chromium)
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh
node phase8/qa/live-showcase-smoke.cjs

# 5. Only after green: W6/lead switch landing showcase links; re-run live-showcase-smoke.cjs

# Rollback (only if the window is not green; do NOT half-host):
node phase8/qa/live-showcase-rollback.cjs --preflight-only
node phase8/qa/live-showcase-rollback.cjs
```

**Backups / rollback:** pre-change `pg_dump` + Caddyfile come from the lead's
`live-phase8-prechange-backup.cjs`; the showcase scripts add
`/root/Caddyfile.site.pre-showcase-<runId>` and `/root/flxbl-showcase-backup-<runId>.tgz`
(contains the old hub + hookboard). Rollback restores the old hub in place (never deletes
`hookboard/`) and the old Caddyfile, then reloads/recreates **caddy only**. The DB is not reverted:
the six demo workspaces stay (inert, unreferenced by the restored hub) and the 0600 state file is
kept so a retry is idempotent. If landing was already switched to live links, restore/redeploy
landing from its pre-change backup too (W6/lead). Never restore the DB for an app-only rollback.

**Dry run (25 Dec 2026, local — no live mutation):**
`node phase8/qa/live-showcase-local-dryrun.cjs` → `caddy validate` OK; full `deploy/smoke.sh`
green; `live-showcase-smoke.cjs --local` **237/237** checks (hub 1440+390, 3 one-click demo logins
into seeded data, cross-tenant 404/0-row/unchanged, bundle scan clean, 0 console errors, 0
cross-origin requests, FieldLedger deep link + fonts under live CSP).
`live-showcase-provision.cjs --local-check --local-seed-check` → 97/97 against the local
dev stack (all 6 workspaces, v1.1.0, markers, counts, seed env-override plumbing).

**Live result (25 Dec 2026, lead-executed):** `caddy-apply` **28/28** (reload; backup
`/root/Caddyfile.site.pre-showcase-20261225122820-8661c1`), `provision` **179/179**, `deploy`
**97/97** (hub backup `/root/flxbl-showcase-backup-20261225123823-4d7ea8.tgz`; Hookboard tree/index
sha identical before/after), `deploy/smoke.sh` full passed, `live-showcase-smoke.cjs` **237/237**.
Hub + `/relaydesk/` + `/fieldledger/` + `/stockroom/` + `/hookboard/` are 200; `/api/v1/auth/me`
401; `/api/v1/admin/*` 404. Results: `phase8/qa/live-showcase-*-result.json`; details in
`phase8/w7-showcase-live.md` §8.

**Known follow-up — first live seed pass duplicated rows (~2x):** the first provision spawned one
seed process per tenant while every app seed seeds both tenants in one process → a race duplicated
records. Fixed in `live-showcase-provision.cjs` (one seed process per app, both tenants sequential;
`STOCKROOM_SEED_TIMEOUT_MS` default 300000 for the 429 backoff; `SEED_BASE` default
`https://api.getflxbl.com`). `phase8/qa/live-showcase-reseed.cjs` (lead-run) wipes only our six
demo tenants' records (state ids + SSH name/status cross-check + tenant-scoped tokens; children-first
batch delete; per-entity count 0) so the fixed provision re-seeds single-copy. Expected fresh counts:
relaydesk northwind 5/8/24/16, bluepeak 5/9/27/19; fieldledger apex 6/15/18/6/7, harbor 6/15/17/5/7;
stockroom cedar 6/23/7/31, volt 6/23/7/28. **Executed by lead 12:42–12:44Z:** reseed 110/110,
fixed provision 173/173 (seeded once per app), smoke 237/237 with exactly these counts
(independently re-verified). See `phase8/w7-showcase-live.md` §8.2–§8.3.

**Why `SELF_HOST/ACTIVE` for the demo workspaces:** registration lands on the default `SANDBOX`
plan, and legacy `TRIAL` auto-pauses after 7 days; `SELF_HOST` has no auto-pause and no Sandbox
caps (the phase-6 Hookboard demo used the same one-row `SELF_HOST/ACTIVE` precedent, and the
scripts update only that tenant's single `tenant_plans` row). Override with
`SHOWCASE_DEMO_PLAN=default` to keep the registration plan.

**Registration alias note:** normal register sends an activation email, so the 6 demo accounts are
registered under unique owner-alias plus-tags derived from
`~/Developer/flxbl-memory/.secrets/mcp-probe-email` (never printed; no `@example.com` bounces),
then the user row is moved to the published demo email immediately after 201 and before
activation/login (all logins/seeds use the demo email). State/report only hold masked emails.

**Seeding note:** seeds run against `SHOWCASE_SEED_BASE` (default `https://api.getflxbl.com`)
because the locked showcase-edge allowlist intentionally has no `/api/v1/schemas` and stockroom's
seed reads it for its v2 check; the demo login/data path is still exercised through the public
`showcase.getflxbl.com` origin by `live-showcase-smoke.cjs`. Registration uses VPS egress first
(`SHOWCASE_REGISTER_TRANSPORT=vps`, default) so the owner Mac's `register-ip` bucket (5/h) stays
free for live probes; it falls back to the Mac transport on a 429.

## 0.8 Phase-10 Beacon live hosting (25 Dec 2026) — realtime app + 1 workspace

**What is live:** `https://showcase.getflxbl.com/beacon/` — the React 19 incident room on
`@sarbu89/client/realtime` + `graphql-ws`, backed by **one** `SELF_HOST/ACTIVE` demo workspace,
**Kestrel Systems — Live Ops**, schema `Beacon` v1.0.0 (`Incident` + `IncidentUpdate`, scalar
`incidentId`, 0 relationships), six seeded incidents + ~12–14 updates. Public writable room with a
24-signal soft cap; operator-only reset. CSP `connect-src 'self' wss://showcase.getflxbl.com;`,
`@appAssets` includes `/beacon/assets/*`, `redir /beacon /beacon/ 308`, `handle /beacon/*` SPA
fallback (`try_files {path} /beacon/index.html`). **No new reverse_proxy** — the existing four
`backend:3000` proxies (incl. `/api/v1/dynamic-gql/*` for the WebSocket) and `/api/*` 404 are
unchanged. Hub copy: **7 apps / 5 stacks / 5 live demos / 2 source-only**.
**Not Dedicated-instance verified; not a production-readiness claim.**

**Lead-run script set** (`~/Developer/flxbl-launch-audit-2026-12-24/phase10/qa/`):

| Step | Script | Writes |
|---|---|---|
| Caddy backup + validate + reload/recreate **caddy only**; `/beacon` 308 probe | `live-beacon-caddy-apply.cjs` | `/root/Caddyfile.site.pre-beacon-<runId>` (600) |
| 1 workspace: invite → register → DB activate → `SELF_HOST/ACTIVE` → schema `Beacon` v1.0.0 → seed | `live-beacon-provision.cjs` | DB rows (1 tenant/user/schema/invite), `phase10/qa/.beacon-demo-state.json` (600), `.beacon-seed-secrets/` (deleted) |
| Hub backup tar + upload gallery + `beacon/`; **preserves** `hookboard/` + `relaydesk/`/`fieldledger/`/`stockroom/` | `live-beacon-deploy.cjs` | `/root/flxbl-showcase-backup-<runId>.tgz` (600), `/opt/flxbl/showcase/**` except the 4 preserved dirs |
| HTTP/CSP/WS + **two real browser contexts** (create/ack/update/delete/reconnect-refetch) + smoke-row cleanup | `live-beacon-smoke.cjs` + `deploy/smoke.sh` | `phase10/qa/live-beacon-smoke-result.json`; creates then deletes `[smoke <runId>]` rows |
| Operator reset (tenant-scoped delete + idempotent re-seed; verifies state/label first) | `live-beacon-reset.cjs` | `phase10/qa/live-beacon-reset-result.json`; re-seeds the Beacon workspace only |
| Rollback (only if the window fails) | `live-beacon-rollback.cjs` | restores old hub + old Caddyfile, caddy-only recreate; DB untouched |
| Local real-CSP dry-run (no live mutation, no SSH) | `live-beacon-local-dryrun.cjs` | temp staging + local caddy:2-alpine on `:5191`, `phase10/qa/live-beacon-local-dryrun-result.json` |
| Shared helpers | `live-beacon-lib.cjs` | — |

**Live order** (after lead's pre-change backup + `./upgrade.sh v0.8.0` with the new
`/opt/flxbl/Caddyfile.site` overlaid; 35 migrations; 9 containers):

```bash
cd ~/Developer/flxbl-launch-audit-2026-12-24
export PATH="$HOME/.nvm/versions/node/v24.24.0/bin:$PATH"

# 1. Caddy: backup, validate, reload or recreate caddy ONLY (inode pitfall); /beacon -> 308 proves the new config
node phase10/qa/live-beacon-caddy-apply.cjs --preflight-only
node phase10/qa/live-beacon-caddy-apply.cjs

# 2. Provision the one Beacon workspace + schema + seed (idempotent; state 0600)
node phase10/qa/live-beacon-provision.cjs --preflight-only
node phase10/qa/live-beacon-provision.cjs

# 3. Static: pre-change hub tar, upload gallery + beacon, in-place replace preserving hookboard + prior apps
node phase10/qa/live-beacon-deploy.cjs --preflight-only
node phase10/qa/live-beacon-deploy.cjs

# 4. Smoke: HTTP/CSP/WS + two-context real browser live event, then smoke-row cleanup
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh
node phase10/qa/live-beacon-smoke.cjs

# 5. Only after green: W8/lead switch the landing Beacon card/live link and deploy landing.

# Operator reset (optional; deletes + re-seeds only the Beacon workspace):
node phase10/qa/live-beacon-reset.cjs --preflight-only
node phase10/qa/live-beacon-reset.cjs

# Rollback (only if the window is not green; do NOT half-host):
node phase10/qa/live-beacon-rollback.cjs --preflight-only
node phase10/qa/live-beacon-rollback.cjs
```

**Order notes:** step 1 must precede step 2 (the proxy/CSP must be live; the script asserts
`/api/v1/auth/me` 401 and `/beacon` 308 before mutating). Provision seeds against
`SHOWCASE_SEED_BASE` (default `https://api.getflxbl.com`), so it does not depend on the static
upload. Do not run `deploy/smoke.sh` full mode before step 3 (`/beacon/` 404 until deployed).
The Caddy reload closes open WebSockets; Beacon's reconnect → refetch path is exercised by the
smoke's `forceDisconnect()` step.

**Local real-CSP dry-run (no live mutation):**

```bash
bash deploy/build-apps.sh                                     # rebuilds all four app builds into deploy/site/
node phase10/qa/live-beacon-local-dryrun.cjs                  # caddy validate+adapt, deploy/smoke.sh, HTTP/CSP/WS/seed via local Caddy :5191
node phase10/qa/live-beacon-local-dryrun.cjs --with-browser   # + two-context Playwright if a local Beacon workspace is seeded
```

The dry-run wraps the **exact** showcase block from `deploy/Caddyfile.site` in a local `:5191`
site (`auto_https off`, backend → `host.docker.internal:3001`, hookboard → local stub), starts
`caddy:2-alpine`, and proves `/beacon` 308, `/beacon/` 200, `/beacon/assets/*` immutable, the CSP
`connect-src` header, `/api` allow/deny, and an unauthenticated `graphql-transport-ws` handshake
through the real block → 4401. It never touches the live VPS.

**Backups / rollback:** the pre-change `pg_dump` + Caddyfile come from the lead's
`live-phase10-prechange-backup.cjs`; the Beacon scripts add
`/root/Caddyfile.site.pre-beacon-<runId>` and `/root/flxbl-showcase-backup-<runId>.tgz` (contains
the old hub + hookboard + the three phase-8 app dirs). Rollback restores the old hub in place
(never touches `hookboard/`, `relaydesk/`, `fieldledger/`, `stockroom/`; removes `beacon/`) and
the old Caddyfile, then reloads/recreates **caddy only**. The DB is not reverted: the Beacon
workspace stays inert and the 0600 state file is kept so a retry is idempotent. If landing was
already switched to the Beacon live card, restore/redeploy landing from its pre-change backup
too. Never restore the DB for an app-only rollback.

**Writes / invariants:** provision inserts exactly one invite (`createdBy='w4-beacon-provision'`),
one user, one tenant, one schema and flips that tenant's single `tenant_plans` row to
`SELF_HOST/ACTIVE`; before/after snapshots assert every pre-existing tenant/plan/user/schema/
invite row is unchanged and only our rows were added. The smoke's `[smoke <runId>]` Incident +
IncidentUpdate rows are created through the room/API and removed via tenant-scoped
`DELETE /api/v1/dynamic/<Entity>/batch`; counts must return to the pre-smoke baseline. No API
key, webhook or second workspace is created.

## 1. What gets served (app-hosting bundle — live since 25 Dec 2026)

One host, `https://showcase.getflxbl.com` (canonical plan; the landing site expects this shape via
`PUBLIC_SHOWCASE_DEMO_BASE_URL=https://showcase.getflxbl.com`):

| Path | What | Source |
|---|---|---|
| `/` | FLXBL Showcase gallery (static, self-contained) | `gallery/` |
| `/relaydesk/` | RelayDesk — Svelte 5, hash routes | built `relaydesk/dist` |
| `/fieldledger/` | FieldLedger — React 19, history routes + basename | built `fieldledger/dist` |
| `/stockroom/` | Stockroom — vanilla TypeScript, hash routes | built `stockroom/dist` |
| `/beacon/` | Beacon — React 19 realtime incident room (phase 10), SPA fallback | built `beacon/dist` |
| `/api/*` | reverse proxy to the FLXBL API | `FLXBL_API_UPSTREAM` |
| `/shots/*`, `/fonts/*` | gallery screenshots (24 Dec 2026) and self-hosted fonts | `gallery/` |

**Why one host and `/api` proxied:** all three apps call the generated client with
`instanceUrl: window.location.origin` and relative `/api/v1/...` paths (dev uses a Vite proxy).
Serving the apps on the same origin as a `/api/*` Caddy proxy keeps them working with **no CORS
setup, no app env config and no API keys in the browser**. The apps are built with Vite
`--base=/<slug>/`; FieldLedger's `BrowserRouter` basename follows `import.meta.env.BASE_URL`;
Stockroom's "Showcase hub" link resolves to `/` in a production build and `:5180` in dev.
Beacon (phase 10) is built with `--base=/beacon/`, uses the same `/api` proxy for REST and the
`graphql-transport-ws` WebSocket (`/api/v1/dynamic-gql/ws`), and needs only the CSP
`connect-src 'self' wss://showcase.getflxbl.com;` plus its own SPA handle — no new reverse proxy.

ShiftKind (Vue 3) and HireLoop (Preact) stay **repo-only** — not part of this public demo.

**Hookboard is separate and already live** (see §0): built public-demo app at `/hookboard/` plus
the receiver/BFF behind `/hookboard/api/*` and `/hookboard/hooks/*`. It is not part of this
three-app phase-8 bundle, has no `/api/*` proxy on the host (the browser only calls same-origin
`/hookboard/api/demo/*`), and does not appear in §1–§8. Beacon is the phase-10 addition; its
runbook is §0.8.

## 2. Prerequisites for the app subpaths (met for the 25 Dec 2026 phase-8 live deploy)

1. **DNS/TLS — done for the static hub.** `showcase.getflxbl.com` A/AAAA points at the VPS; the
   main-site Caddy has a valid certificate and serves `/opt/flxbl/showcase` (see §0). The app
   subpaths below would use the same host; no wildcard record is needed with subpaths.
2. **A public FLXBL API that contains the demo tenants.** This is the real dependency: static
   hosting alone is not enough. The apps need their existing tenants on the instance behind
   `FLXBL_API_UPSTREAM` (canonical plan: `https://api.getflxbl.com`):
   - RelayDesk → `RelayDesk` schema: Northwind Digital (`relaydesk.northwind@example.com`),
     Bluepeak Studio (`relaydesk.bluepeak@example.com`)
   - FieldLedger → `FieldLedger Field Service` schema: Apex Facilities
     (`fieldledger.apex@example.com`), Harbor Mechanical (`fieldledger.harbor@example.com`)
   - Stockroom → `Stockroom` schema: Cedar & Co. Hardware (`stockroom.cedar@example.com`),
     Volt Supply (`stockroom.volt@example.com`)

   All 10 showcase tenants currently live on the **local dev stack** (`http://localhost:3001`,
   Postgres/Neo4j in local Docker) and were verified ACTIVE at schema v1.1.0 on 24 Dec 2026.
   **Do not expose the dev stack or audit data publicly.** The owner must choose: (a) provision a
   dedicated demo instance/tenant set for the public sandbox and seed it, or (b) point the proxy at
   an already-public FLXBL instance that has been seeded with the same demo tenants.
   Provisioning/seed sources: `_shared/provision.mjs` (`instanceUrl` per app's
   `provision.config.json`), each app's `seed.mjs` (`<APP>_INSTANCE_URL`), and
   `docs/` per app for migration IDs. Provisioning new tenants on a prod-like instance also needs
   the invite/registration gate settings to allow it (sandbox workstream).
3. **Approval to host + demo-data policy**: the demo workspaces are writable and the demo password
   is public by design (`DemoPass2026!`, also embedded in each app's one-click sign-in cards). Use
   dedicated demo tenants only, no real/personal data. Recommend a nightly reset/backup-before-reset
   and making the public demo a dedicated instance. Rate limits already apply (per-IP login throttle
   and per-tenant request throttle from the platform).
4. **Confirm the repo licence** for the public showcase code (a root `LICENSE` is included as MIT;
   the landing site links to it — owner should confirm).

## 3. Build the apps and stage them

Requires Node 24 (`.nvmrc` in the monorepo; Node ≥ 20 accepted by the script). Run from the repo root:

```bash
bash deploy/build-apps.sh --install     # npm ci + build relaydesk / fieldledger / stockroom
# or, if node_modules are already installed:
bash deploy/build-apps.sh
```

What it does per app: `npm run build -- --base=/<slug>/` (Stockroom runs `tsc --noEmit` first), then
copies `dist/` to `deploy/site/<slug>/` and asserts the HTML references `/<slug>/assets/`.
`deploy/site/` is gitignored (build output).

Expected result: `deploy/site/{relaydesk,fieldledger,stockroom}` + `deploy/site/BUILD-INFO.txt`.
Verified 24 Dec 2026: all three built and staged, e.g. RelayDesk `dist/assets/index-bmEqOnQT.js`,
FieldLedger `dist/assets/index-BU14gu4r.js`, Stockroom `dist/assets/index-BMNdtul8.js`.

## 4. Configure the gallery for "live" links

`gallery/gallery.config.js` is the single switch. **The checked-in file since 25 Dec 2026 is the
live phase-10 config:** `demoBaseUrl: 'https://showcase.getflxbl.com'`, `demosLive: true`, plus the
explicit **`liveDemoUrls.hookboard: 'https://showcase.getflxbl.com/hookboard/'`** and
`localDemoUrls.beacon: 'http://localhost:5187/'`. RelayDesk, FieldLedger, Stockroom and Beacon
resolve to `https://showcase.getflxbl.com/<slug>/` with the label **Open live demo**; Hookboard
resolves from its explicit URL; the topbar status becomes
"Live demos · 5 apps · 2 source-only". ShiftKind and HireLoop have no button here — they stay
source-only. (Phase-10 Beacon hosting is §0.8; §0.6/§6 are the historical phase-6/8 record.)

The pre-phase-8 defaults (`demoBaseUrl: ''`, `demosLive: false`, Hookboard-only live) were replaced
by `configure-gallery.mjs --live`; `--reset` restores them for local-only work (on localhost the
buttons then say "Open local demo" and point at the Vite dev servers `:5181/:5182/:5185/:5187`; on
any other host without `demoBaseUrl` they say "Live demo · not public yet" and link to the source
— never a dead demo link). `gallery.js` resolves per slug — `liveDemoUrls[slug]`, then
`demosLive` + `demoBaseUrl`, then the localhost fallback.

```bash
node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
node deploy/configure-gallery.mjs --reset   # back to local-only / pending defaults
```

Re-apply `--live` (and redeploy `gallery/`) if you ever reset it; the early-phase-3 dry run is
described in §6 for reference:

```bash
node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
node deploy/configure-gallery.mjs --reset   # back to local-only / pending defaults
```

Verified in the phase-3 local Caddy dry-run (`state: live`, all three links resolved and signed
in; see §6) and re-verified for the phase-8 live deploy by
`phase8/qa/live-showcase-local-dryrun.cjs` (237/237 checks).

## 5. Caddy + compose

> **Production path is §0.7.** The separate `deploy/docker-compose.yml` + `deploy/Caddyfile` in
> this folder were the local dry-run harness for the app-hosting bundle; the live host serves the
> same layout from the main-site Caddy (`/opt/flxbl/Caddyfile.site` + `/opt/flxbl/showcase`).
> Do not run a second Caddy/port 80 compose on the VPS.

```bash
cp deploy/.env.example deploy/.env        # gitignored; edit SHOWCASE_DOMAIN / ACME_EMAIL / FLXBL_API_UPSTREAM
docker compose -f deploy/docker-compose.yml --env-file deploy/.env config
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
docker logs -f flxbl-showcase-caddy       # ACME issuance; expect "certificate obtained successfully"
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh   # full bundle only: after all three app subpaths are live
```

`deploy/docker-compose.yml` runs `caddy:2-alpine` only, mounts `deploy/Caddyfile`,
`gallery/ → /srv/gallery` and `deploy/site → /srv/apps` read-only, keeps Caddy data/config volumes
for certificates, and publishes 80/443. `extra_hosts: host.docker.internal:host-gateway` exists so a
local dry-run can proxy to a host API.

`.env`:

| Variable | Example | Notes |
|---|---|---|
| `SHOWCASE_DOMAIN` | `showcase.getflxbl.com` | Caddy site address; also ACME host |
| `ACME_EMAIL` | `hello@getflxbl.com` | expiry notices |
| `FLXBL_API_UPSTREAM` | `https://api.getflxbl.com` | `/api/*` target; must have the demo tenants. Local dry-run: `http://host.docker.internal:3001` |

**TLS:** automatic via Caddy/Let's Encrypt once DNS points at the host and 80/443 are open. HSTS is
sent. `X-Content-Type-Options` and `Referrer-Policy` set; `Server` stripped.

**No CORS change needed:** the browser only talks to `showcase.getflxbl.com` (same-origin); Caddy
proxies `/api/*` server-side and forwards the client IP (`X-Forwarded-For` set by Caddy) and
`Host: <upstream>`. Login POSTs worked through the local Caddy proxy even with the backend's
non-production CORS allow-list not naming the gallery origin, because browsers do not need CORS
for same-origin requests.

## 6. What was verified locally on 24 Dec 2026

Run against the running local stack (existing backend `:3001`, no restarts/resets; dev servers on
`:5173`, `:5181`, `:5182`, `:5185`; gallery `:5180`; build staging in `deploy/site`).

1. **Caddyfile syntax + compose config**
   - `docker run --rm -v deploy/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` → `Valid configuration`
   - `docker compose -f deploy/docker-compose.yml --env-file deploy/.env config` → valid, expected mounts/ports/env.
2. **Real Caddy routing dry-run** — `caddy:2-alpine` container on `:5191` with
   `SHOWCASE_DOMAIN=:5191`, `FLXBL_API_UPSTREAM=http://host.docker.internal:3001`,
   `gallery/` and `deploy/site/` mounted read-only: `BASE_URL=http://localhost:5191 bash deploy/smoke.sh`
   → **13/13 checks passed** (gallery + assets, 3 app entries with base paths, FieldLedger deep
   link SPA fallback, `/api/v1/auth/me` → 401 through the proxy).
3. **Playwright through Caddy** (bundled Chromium, headless) with the gallery configured
   `--demo-base-url http://localhost:5191 --live`:
   - gallery `data-demo-state="live"`, status "Live demos · three apps", 3 demo links
     `http://localhost:5191/<slug>/`, pending placeholders hidden;
   - RelayDesk → one-click Northwind login → `/relaydesk/#/overview` with data;
   - FieldLedger → one-click Apex login → `/fieldledger`; `/fieldledger/work-orders` → click → URL
     `/fieldledger/work-orders`, hard reload stays there (SPA fallback + basename work);
   - Stockroom → one-click Cedar login → `/stockroom/#/overview`; hub link href `/`.
   - No page errors.
4. **Gallery QA**: 1440 and 390 viewports — no horizontal overflow (`scrollWidth == innerWidth`),
   12/12 images load, all 25 links resolve (no broken `#` anchors), 0 console errors, one `h1`,
   reveal animations all fire.
5. **Builds**: `npm run typecheck` + `npm run build` pass for all five apps after the client-scope
   migration (RelayDesk svelte-check 0 errors; fieldledger/stockroom/hireloop `tsc --noEmit` 0;
   shiftkind `vue-tsc` 0). See `docs/relaunch-2026-12-24.md`.
6. **After the dry-run the gallery config was reset to local defaults** and the test container removed.

7. **Phase-6 hub QA (24 Dec 2026, pre-deploy — see `phase6/w4-hub.md`):** the updated hub
   ("Four products.", four case studies, five Hookboard screenshots, one live Hookboard link) was
   served locally and checked at 1440×900 and 390×844: no horizontal overflow, all in-page images
   load, all internal anchors resolve, external links resolve (known redirects noted), 0 console
   errors, axe-core 0 violations, one `h1`; `HUB_ONLY=1` smoke passed against a local stub for the
   Hookboard endpoints, and `deploy/smoke.sh`/`bash -n` are clean. `demosLive` is still `false`;
   only `data-demo="hookboard"` resolves to a live URL.

Not verified (cannot be, before owner approval): real DNS/ACME issuance, the actual public API
upstream (`api.getflxbl.com`) and its seeded demo tenants, shared-VPS capacity/bandwidth, or
behaviour of a daily reset job. Smoke checks only that `/api` answers; **after go-live, sign in to
each app once through the public URL** (the demo cards exercise the full dynamic API).

## 7. Update / rollback (app-hosting path only — the static hub is §0)

> **Live phase-8 updates/rollback use the lead-run scripts in §0.7** (`live-showcase-deploy.cjs`,
> `live-showcase-caddy-apply.cjs`, `live-showcase-rollback.cjs`); the commands below are the
> original standalone-dry-run reference.

```bash
git pull
bash deploy/build-apps.sh --install
node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --force-recreate caddy
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh
```

Rollback: `docker compose -f deploy/docker-compose.yml down` (keeps the `caddy_data` / `caddy_config`
volumes); or `git checkout <previous-commit> -- gallery deploy` and rebuild. No database state is
owned by this compose file.

## 8. Risks / notes

- **Writable public demo**: anyone can edit/delete demo records (that is the point of a "live demo").
  Only fake data is present. Add a nightly reset if you care about a clean first impression; the
  source scripts for rebuilding tenants are in the repo (`_shared/`, per-app `seed.mjs`).
- **Public demo credentials** are in the app bundles (one-click cards) and in the README. That is
  intentional for throwaway tenants; never reuse these accounts/tenants for anything real.
- **Rate limits**: the platform's per-IP login throttle and per-tenant request throttle still apply
  through the proxy; Caddy forwards the real client IP. Nothing extra is added here.
- **No CDN/caching layer**: Caddy gzips; static files are served as-is. Fine for a launch showcase.
- **6 apps in repo, 3 in the app-hosting bundle**: ShiftKind + HireLoop links in the gallery point
  at their repo folders and are labelled "not part of the public demo". **Hookboard is the sixth
  app and the only live demo** (see §0); the five earlier apps stay source-only.
- **Hookboard live demo is shared-VPS, not Dedicated**: it runs on one persistent non-Sandbox demo
  tenant; webhooks stay off in the Sandbox and there is no `/api/*` proxy on the showcase host.
  Rate limits are in-memory, dedupe is query-then-create and the receiver is demo-grade — not a
  production-ready receiver. See `hookboard/README.md` and the monolith deploy runbook.
- **Screenshots**: gallery images were captured 24 Dec 2026 from the running local stack with demo
  tenants only (see `docs/relaunch-2026-12-24.md` for the privacy scan); the five
  `hookboard-*.png` screenshots are captures of the live public demo (fictional data only, no
  secrets/tokens). If you reseed or restyle the apps, recapture and review.
- `deploy/site/` may contain stale builds; `build-apps.sh` always wipes and rebuilds the three dirs.
