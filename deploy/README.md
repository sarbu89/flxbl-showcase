# Showcase deploy runbook — static hub + (owner-gated) three live apps

**Live today (24 Dec 2026):** the static hub at <https://showcase.getflxbl.com>, served by the
main-site Caddy (`/opt/flxbl/Caddyfile.site`, mounted in `/opt/flxbl/docker-compose.site.yml`) from
`/opt/flxbl/showcase` on the FLXBL VPS. It is the contents of `gallery/` only — see §0.

**Not deployed:** the three app subpaths `/relaydesk/`, `/fieldledger/`, `/stockroom/` and the
`/api/*` proxy. Those stay owner-gated: they need a public FLXBL API seeded with the demo tenants,
a demo-data policy and licence confirmation. §1–§8 cover that app-hosting path — prepared and
dry-run locally, not live.

## 0. Deploy the static hub (current production path)

### What goes where

Every file in `gallery/` is copied flat into `/opt/flxbl/showcase/` (40 files, ~3.1 MB):

| Path under `/opt/flxbl/showcase/` | What |
|---|---|
| `index.html`, `styles.css`, `gallery.js`, `gallery.config.js` | the hub + runtime config — keep the git defaults (`demoBaseUrl: ''`, `demosLive: false`) while the apps are not live |
| `favicon.svg`, `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `manifest.webmanifest` | icons + manifest |
| `brand/` | canonical tri-node SVGs + source notes (the footer uses `brand/flxbl-mark-paper.svg`) |
| `fonts/` | 4 self-hosted woff2 files — Instrument Serif, Inter Tight, JetBrains Mono (OFL) |
| `shots/` | 11 app/admin screenshots + `og-cover.png` (1200×630) |
| `robots.txt`, `sitemap.xml`, `serve-gallery.mjs` | crawler files + the zero-dependency local server |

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
- Clean `git status` on the reviewed hub commit; phase-3 hub QA green (desktop 1440 + mobile 390,
  links, axe, metadata; see the phase-3 handoff).

### 0.2 Build the artifact (workstation)

```bash
cd ~/Developer/flxbl-showcase
git status --short                       # clean; hub commit checked out
tar -C gallery --exclude='._*' --exclude='.DS_Store' --exclude='node_modules' \
  -czf /tmp/flxbl-showcase-hub.tgz .
shasum -a 256 /tmp/flxbl-showcase-hub.tgz | tee /tmp/flxbl-showcase-hub.tgz.sha256
tar -tzf /tmp/flxbl-showcase-hub.tgz | wc -l      # 44 entries (40 files, `.` + 3 dirs)
```

### 0.3 Backup the live directory, upload, verify the checksum

```bash
ssh root@<vps> 'tar -C /opt/flxbl -czf /root/flxbl-showcase-backup-$(date +%Y%m%d-%H%M%S).tgz showcase \
  && ls -la /root/flxbl-showcase-backup-*.tgz | tail -1'
scp /tmp/flxbl-showcase-hub.tgz root@<vps>:/tmp/flxbl-showcase-hub.tgz
ssh root@<vps> 'sha256sum /tmp/flxbl-showcase-hub.tgz'   # must equal the local sha256
```

### 0.4 Replace in place, fix modes, verify

```bash
ssh root@<vps> '
set -euo pipefail
STAGE=$(mktemp -d /opt/flxbl/showcase.stage.XXXXXX)
tar -xzf /tmp/flxbl-showcase-hub.tgz -C "$STAGE"
find /opt/flxbl/showcase -mindepth 1 -maxdepth 1 -exec rm -rf {} +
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
curl -fsS https://showcase.getflxbl.com/ | grep -q 'Build archive'         # new copy is live
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' https://showcase.getflxbl.com/styles.css?v=20261224b
curl -fsS -o /dev/null -w '%{http_code} %{content_type}\n' https://showcase.getflxbl.com/shots/og-cover.png
```

Then run the browser/link QA against <https://showcase.getflxbl.com/> (desktop + mobile) and spot
check the archive + platform-gallery links from the public internet. `/shots/*` and `/fonts/*` are
cached `immutable` for a year and are unchanged in this release; if a shot or font ever changes,
give it a new filename. HTML/CSS/JS references carry `?v=20261224b` on `styles.css`, `gallery.js`
and `gallery.config.js` to bust browser caches after this release.

### 0.5 Rollback (in place)

```bash
ssh root@<vps> '
set -euo pipefail
STAGE=$(mktemp -d /opt/flxbl/showcase.rollback.XXXXXX)
tar -xzf /root/flxbl-showcase-backup-<timestamp>.tgz -C "$STAGE" --strip-components=1
find /opt/flxbl/showcase -mindepth 1 -maxdepth 1 -exec rm -rf {} +
cp -a "$STAGE"/. /opt/flxbl/showcase/
rm -rf "$STAGE"
chown -R root:root /opt/flxbl/showcase && chmod -R a+rX /opt/flxbl/showcase
'
```

The backup tarball holds the whole previous `showcase/` directory (path prefix `showcase/`), so
`--strip-components=1` restores its contents in place. Rollback is another static copy; again, no
container restart.

## 1. What gets served (app-hosting bundle — not live)

One host, `https://showcase.getflxbl.com` (canonical plan; the landing site expects this shape via
`PUBLIC_SHOWCASE_DEMO_BASE_URL=https://showcase.getflxbl.com`):

| Path | What | Source |
|---|---|---|
| `/` | FLXBL Showcase gallery (static, self-contained) | `gallery/` |
| `/relaydesk/` | RelayDesk — Svelte 5, hash routes | built `relaydesk/dist` |
| `/fieldledger/` | FieldLedger — React 19, history routes + basename | built `fieldledger/dist` |
| `/stockroom/` | Stockroom — vanilla TypeScript, hash routes | built `stockroom/dist` |
| `/api/*` | reverse proxy to the FLXBL API | `FLXBL_API_UPSTREAM` |
| `/shots/*`, `/fonts/*` | gallery screenshots (24 Dec 2026) and self-hosted fonts | `gallery/` |

**Why one host and `/api` proxied:** all three apps call the generated client with
`instanceUrl: window.location.origin` and relative `/api/v1/...` paths (dev uses a Vite proxy).
Serving the apps on the same origin as a `/api/*` Caddy proxy keeps them working with **no CORS
setup, no app env config and no API keys in the browser**. The apps are built with Vite
`--base=/<slug>/`; FieldLedger's `BrowserRouter` basename follows `import.meta.env.BASE_URL`;
Stockroom's "Showcase hub" link resolves to `/` in a production build and `:5180` in dev.

ShiftKind (Vue 3) and HireLoop (Preact) stay **repo-only** — not part of this public demo.

## 2. Owner-gated prerequisites for the app subpaths (not done)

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

`gallery/gallery.config.js` is the single switch. Defaults in git: `demoBaseUrl: ''`,
`demosLive: false` → on localhost the buttons say "Open local demo" and point at the Vite dev
servers (`:5181/:5182/:5185`); on any other host without a live URL the cards say
"Live demo · not public yet" and link to the source — never a dead demo link.

For a public deploy the owner runs, on the server (after DNS is live):

```bash
node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
node deploy/configure-gallery.mjs --reset   # back to local-only / pending defaults
```

That rewrites `gallery/gallery.config.js` so the three demo buttons become
`https://showcase.getflxbl.com/<slug>/` with the label **Open live demo**. Verified in a local
Caddy dry-run: `state: live`, status "Live demos · three apps", all three links resolved and
signed in (see §6).

## 5. Caddy + compose

```bash
cp deploy/.env.example deploy/.env        # gitignored; edit SHOWCASE_DOMAIN / ACME_EMAIL / FLXBL_API_UPSTREAM
docker compose -f deploy/docker-compose.yml --env-file deploy/.env config
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
docker logs -f flxbl-showcase-caddy       # ACME issuance; expect "certificate obtained successfully"
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh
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

Not verified (cannot be, before owner approval): real DNS/ACME issuance, the actual public API
upstream (`api.getflxbl.com`) and its seeded demo tenants, shared-VPS capacity/bandwidth, or
behaviour of a daily reset job. Smoke checks only that `/api` answers; **after go-live, sign in to
each app once through the public URL** (the demo cards exercise the full dynamic API).

## 7. Update / rollback (app-hosting path only — the static hub is §0)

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
- **5 apps in repo, 3 in the app-hosting bundle**: ShiftKind + HireLoop links in the gallery point
  at their repo folders and are labelled "not part of the public demo".
- **Screenshots**: gallery images were captured 24 Dec 2026 from the running local stack with demo
  tenants only (see `docs/relaunch-2026-12-24.md` for the privacy scan). If you reseed or restyle
  the apps, recapture and review.
- `deploy/site/` may contain stale builds; `build-apps.sh` always wipes and rebuilds the three dirs.
