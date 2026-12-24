# FLXBL Showcase

**Three working products built on FLXBL — one schema each, two isolated workspaces apiece, and a
real additive migration from schema v1.0.0 to v1.1.0.** Real UIs on real generated APIs: no mocked
records, no hard-coded statistics, no hand-written endpoints.

The public front door is the **gallery** in [`gallery/`](gallery/) — locally at
<http://localhost:5180/>. The canonical public URL is `https://showcase.getflxbl.com/` once the
owner approves demo hosting (see [`deploy/README.md`](deploy/README.md)); **nothing is deployed or
pushed from this repo without approval.**

| App | What it is | Frontend | Workspaces | Schema |
|---|---|---|---|---|
| **RelayDesk** | Agency client feedback & roadmap | Svelte 5 + Vite | Northwind Digital · Bluepeak Studio | `RelayDesk` · 4 entities · 3 relationships |
| **FieldLedger** | Field service & equipment maintenance | React 19 + Vite | Apex Facilities · Harbor Mechanical | `FieldLedger Field Service` · 5 entities · 4 relationships |
| **Stockroom** | Inventory & purchasing | Vanilla TypeScript + Vite | Cedar & Co. Hardware · Volt Supply | `Stockroom` · 4 entities · 4 relationships |

Each app has its own schema, seed, generated typed client, Playwright specs, README and migration
evidence. Users sign in to a workspace with email + password; the browser holds only the workspace
JWT, never an API key.

## Schema story — change the model, keep the data

Every app started at `v1.0.0`, then added two optional fields and shipped a regenerated client:

| App | Added in v1.1.0 | Migrations |
|---|---|---|
| RelayDesk | `Feedback.targetQuarter` (STRING), `Feedback.confidence` (ENUM) | 2 / 2 `COMPLETED` — 24 + 27 nodes processed |
| FieldLedger | `WorkOrder.slaHours` (NUMBER), `WorkOrder.safetyRisk` (ENUM) | 2 / 2 `COMPLETED` — 18/18 + 17/17 nodes |
| Stockroom | `Product.binCode` (STRING), `Product.abcClass` (ENUM) | 2 / 2 `COMPLETED` — 23/23 products backfilled per store |

The loop: model at v1.0.0 → add fields (non-breaking diff) → `flxbl schema migrate --yes` per
workspace → poll `migration-status` to `COMPLETED` → `flxbl generate` → ship the new fields. Existing
records were preserved; the new field values were backfilled afterwards by each app's idempotent
backfill script. The admin keeps v1.0.0 as `SUPERSEDED` and v1.1.0 as `ACTIVE`.

Per-app READMEs have migration IDs, processed-node counts and schema tables:
[RelayDesk](relaydesk/README.md) · [FieldLedger](fieldledger/README.md) · [Stockroom](stockroom/README.md).

**Re-verified 24 Dec 2026:** all 10 showcase workspaces (5 apps × 2) are ACTIVE at `v1.1.0`; all 30
cross-tenant record-id checks in the December build audit returned 404. Machine-readable evidence:
[`docs/audit-evidence.json`](docs/audit-evidence.json).

## Also in the repo

Two more complete apps from the same build, not part of the public demo deploy:

- **ShiftKind** — volunteer & program coordination · Vue 3 · [`shiftkind/`](shiftkind/README.md)
- **HireLoop** — recruitment / applicant tracking · Preact · [`hireloop/`](hireloop/README.md)

## Run it locally

You need the FLXBL stack running (API on `:3001`, admin UI on `:5173`, Postgres/Neo4j/Redis data
services) with the demo tenants provisioned. Use Node 24. The dev ports are fixed
(`strictPort`) and each app's Vite server proxies `/api` to `http://localhost:3001`.

```bash
# 1. Start the three featured apps (each has its own lockfile + node_modules)
cd relaydesk   && npm install && npm run dev      # http://localhost:5181
cd fieldledger && npm install && npm run dev      # http://localhost:5182
cd stockroom   && npm install && npm run dev      # http://localhost:5185

# 2. Serve the gallery / hub
node gallery/serve-gallery.mjs                    # http://localhost:5180
```

Open <http://localhost:5180/>, pick an app and use its one-click demo workspace card. Demo password
for every workspace account: `DemoPass2026!` (also listed on each sign-in screen). All data is
fictional; the workspaces are writable, so don't enter real data.

Each app can also be built and type-checked on its own:

```bash
cd relaydesk   && npm run typecheck && npm run build     # svelte-check
cd fieldledger && npm run typecheck && npm run build     # tsc --noEmit
cd stockroom   && npm run typecheck && npm run build     # tsc --noEmit
cd shiftkind   && npm run typecheck && npm run build     # vue-tsc --noEmit
cd hireloop    && npm run typecheck && npm run build     # tsc --noEmit
```

Seeding a fresh instance: `_shared/provision.mjs` + each app's `provision.config.json` and `seed.mjs`
(see [`_shared/README.md`](_shared/README.md)); the existing demo tenants on the local stack were
already provisioned and migrated.

## Tooling and stack

- **FLXBL** — schema-first, graph-native backend: Dynamic REST, GraphQL, typed SDK, admin UI.
- **`@sarbu89/client@0.7.0`** — zero-dependency TypeScript SDK (`TypedFlxblClient` wraps every entity
  and relationship helper); generated client lives in each app's `src/flxbl/_generated/`.
- **`@sarbu89/cli@0.10.0`** — provisioning, codegen, schema diff / migrate / status.
- **Frontends** — Svelte 5 (RelayDesk), React 19 (FieldLedger), Vue 3 (ShiftKind), Preact (HireLoop),
  vanilla TypeScript (Stockroom), all on Vite 7 with self-hosted fonts.
- **Tests** — Playwright specs under each app's `tests/`; the 19 Dec build ran 17/17 green
  ([`docs/LEAD-VERIFICATION.md`](docs/LEAD-VERIFICATION.md)).

The December 2026 relaunch moved all apps off the old `@flxbl-dev/*` scope to `@sarbu89/*`, adapted
to the 0.7.0 client (`edges` optional, `count` instead of `totalCount`, fetch binding fixed upstream),
canonicalised links to `getflxbl.com` / `app.getflxbl.com` / `api.getflxbl.com`
(`showcase.getflxbl.com` for demos) and added the gallery + deploy path. Details in
[`docs/relaunch-2026-12-24.md`](docs/relaunch-2026-12-24.md).

## Deploy (owner-gated)

The deploy bundle lives in [`deploy/`](deploy/README.md): one Caddy container serving the gallery at
`/`, the three built apps at `/relaydesk/`, `/fieldledger/`, `/stockroom/`, and a same-origin
`/api/*` proxy to the FLXBL API (`FLXBL_API_UPSTREAM`, default `https://api.getflxbl.com`).

```bash
bash deploy/build-apps.sh --install
node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
cp deploy/.env.example deploy/.env      # edit, then:
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
BASE_URL=https://showcase.getflxbl.com bash deploy/smoke.sh
```

**Owner-gated before any public deploy:** DNS for `showcase.getflxbl.com`; a public API upstream
seeded with the demo tenants (the current ten tenants live on the local dev stack — never expose
that stack or its audit data); approval to host; demo-data/reset policy; confirmation of the MIT
licence for the showcase code. The full checklist, risks and the locally verified dry-run (Caddy
on `:5191`, 13/13 smoke checks, Playwright sign-in through the proxy) are in
[`deploy/README.md`](deploy/README.md).

## Repository map

```
README.md                     ← you are here (showcase front page)
gallery/                      ← public gallery / hub (static, self-contained, no build step)
  index.html styles.css gallery.js gallery.config.js
  shots/                      ← screenshots captured 24 Dec 2026 (1440×1000)
  fonts/                      ← self-hosted Instrument Serif, Inter Tight, JetBrains Mono
  serve-gallery.mjs           ← zero-dependency local server (:5180)
deploy/                       ← owner-gated deploy bundle: Caddyfile, compose, build/smoke/configure
relaydesk/ fieldledger/ stockroom/   ← the three featured apps
shiftkind/ hireloop/          ← two more apps in the repo (not in the public demo)
_shared/                      ← provisioning, token seeding, portfolio audit
docs/                         ← build + audit records (historical, Dec 2026) and relaunch notes
LICENSE                       ← MIT (code in this repo; demo data is fictional)
```

## Docs & the build audit

- [`docs/README.md`](docs/README.md) — index; what is historical vs current.
- [`docs/SHOWCASE-REPORT.md`](docs/SHOWCASE-REPORT.md) — 19 Dec 2026 build & audit report.
- [`docs/FINDINGS-probe.md`](docs/FINDINGS-probe.md) — 19 probe findings with minimal repros.
- [`docs/CAPABILITY-MAP.md`](docs/CAPABILITY-MAP.md) — feature-by-feature verification matrix.
- [`docs/LEAD-VERIFICATION.md`](docs/LEAD-VERIFICATION.md) — build / E2E / audit evidence.
- [`docs/relaunch-2026-12-24.md`](docs/relaunch-2026-12-24.md) — 24 Dec 2026 relaunch: scope
  migration, gallery, fresh screenshots, privacy scan, deploy dry-run.

The audit found real issues — kept in the repo on purpose, as the build record. If you are
evaluating FLXBL, read the report and ask what the hardening sprint has closed; this repo is a
showcase, not a customer logo wall.

## License

Code in this repository is MIT — see [`LICENSE`](LICENSE). Demo data is fictional. FLXBL itself
(server source) is private; the CLI and TypeScript SDK are MIT on npm. Questions:
`hello@getflxbl.com` or <https://getflxbl.com>.
