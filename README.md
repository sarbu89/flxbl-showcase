# FLXBL Showcase

**Five real products built on FLXBL — and one public hub for them.**

The public hub is **[showcase.getflxbl.com](https://showcase.getflxbl.com/)**, built from the static
gallery in [`gallery/`](gallery/): a full case book on RelayDesk, FieldLedger and Stockroom, plus a
build archive for three earlier FLXBL org demos. The marketing **platform gallery** at
[getflxbl.com/showcase](https://getflxbl.com/showcase/) profiles all five showcase apps — including
ShiftKind and HireLoop — with screenshots and stack notes.

> **Live-demo status (24 Dec 2026).** The hub itself is public. The apps' live demo subpaths
> (`/relaydesk/`, `/fieldledger/`, `/stockroom/`) and their demo workspaces are **not public yet**:
> they need a public FLXBL API seeded with the demo tenants (owner-gated; see
> [`deploy/README.md`](deploy/README.md)). Until then, the source, screenshots and audit evidence
> here are the tour.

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

## Build archive — earlier demos

Three earlier demos from the `flxbl-dev` GitHub org explored other shapes on the same graph core.
They are **not** part of the current showcase and none is a working live demo today — the hub links
only their source, with no dead demo buttons.

| Repo | What it is | Live status (24 Dec 2026) | Licence |
|---|---|---|---|
| [6 Degrees of Kevin Bacon](https://github.com/flxbl-dev/6-degrees-of-bacon) | Movie-discovery graph demo — bi-directional BFS over FLXBL GraphQL + REST · Next.js 16 | **Stale deployment.** The old Vercel URL serves a cached home page; its data route returns 500 and film pages return 404 | No `LICENSE` file; README says MIT |
| [Kickass CMS](https://github.com/flxbl-dev/kickass-cms) | Content management with an admin desk (content, pages, authors, categories, media) and a public blog · Next.js 16 + pnpm | **Deployment offline.** The old Vercel URL returns 404 | No `LICENSE` file; README says MIT |
| [BrainLinks](https://github.com/flxbl-dev/brainlinks) | AI knowledge base — Ollama embeddings + concept extraction over a vector/graph FLXBL backend · Next.js 16 | **No live deployment found.** Needs local Ollama (`qwen3-embedding:8b`, `qwen3:8b`) plus a FLXBL tenant | No `LICENSE` file; README says MIT, `package.json` says ISC |
| [AMG](https://github.com/flxbl-dev/amg) | **Tooling, not a demo** — Agent Memory Graph CLI for existing repositories | Published CLI (`@flxbl-dev/amg@0.1.3`); not a showcase app | MIT (`LICENSE`) |

All three demos predate the 24 Dec 2026 relaunch: they default to a retired API host, pin the old
package scope, and BrainLinks still documents the retired MCP workflow. To try one, point its env
at your own FLXBL API, reinstall against the current packages, and follow that repo's README (6
Degrees also needs a TMDB API key for seeding; BrainLinks needs Ollama and the two qwen3 models).
The hub's build archive carries the same status and licence notes.

**What was checked (24 Dec 2026):** all three typecheck. Kickass CMS passes 224/224 unit tests;
BrainLinks passes 61/61 unit tests and builds with a dummy API key. 6 Degrees and Kickass CMS
production builds need a seeded FLXBL workspace (Kickass lint also has 24 pre-existing errors),
and none of the three was exercised end to end against a live workspace.

## Also in the repo

Two more complete apps from the same build, featured in the platform gallery but not in this hub's
three case studies or the public demo deploy:

- **ShiftKind** — volunteer & program coordination · Vue 3 · [`shiftkind/`](shiftkind/README.md)
- **HireLoop** — recruitment / applicant tracking · Preact · [`hireloop/`](hireloop/README.md)

## Run it locally

### The hub

```bash
node gallery/serve-gallery.mjs                    # http://localhost:5180
```

The hub is plain static HTML/CSS/JS with self-hosted fonts — no build step, no dependencies, no
network calls. On `localhost` the demo buttons fall back to the Vite dev ports; on any other host
they stay hidden until `gallery/gallery.config.js` is configured for a live deployment (`node
deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live`).

### The apps

Each app is a Vite frontend that calls `/api/v1/...` on its own origin; the dev server proxies
`/api` to `http://localhost:3001` (see `<app>/vite.config.ts`). FLXBL is a managed platform — the
apps were built against the internal FLXBL dev stack (API `:3001`, admin `:5173`, MailDev `:1080`),
which is not public. To run them against an instance you can access:

1. Request a sandbox invite at <https://getflxbl.com/> (invite-only beta).
2. Point the app's Vite `/api` proxy at your FLXBL API.
3. Provision the two demo tenants from `<app>/schema.json` with `_shared/provision.mjs` — set
   `instanceUrl` in `<app>/provision.config.json`; the helper polls `maildevUrl` for activation
   codes, so on a hosted instance use the code from the inbox instead
   ([`_shared/README.md`](_shared/README.md)).
4. Seed the app with its `seed.mjs`, then run the dev server.

```bash
# run from the repo root, after the tenants are provisioned
cd relaydesk   && npm install && npm run dev      # http://localhost:5181
cd fieldledger && npm install && npm run dev      # http://localhost:5182
cd stockroom   && npm install && npm run dev      # http://localhost:5185
```

Once a workspace is provisioned its sign-in screen lists both accounts as one-click cards; the
demo password is `DemoPass2026!`. All data is fictional; the workspaces are writable, so don't
enter real data.

Each app can also be type-checked and built on its own (re-verified 24 Dec 2026):

```bash
cd relaydesk   && npm run typecheck && npm run build     # svelte-check: 0 errors, 0 warnings
cd fieldledger && npm run typecheck && npm run build     # tsc --noEmit
cd stockroom   && npm run typecheck && npm run build     # tsc --noEmit
cd shiftkind   && npm run typecheck && npm run build     # vue-tsc --noEmit
cd hireloop    && npm run typecheck && npm run build     # tsc --noEmit
```

Seeding a fresh instance: `_shared/provision.mjs` + each app's `provision.config.json` and `seed.mjs`
(see [`_shared/README.md`](_shared/README.md)); the demo tenants used for the screenshots live on
the internal dev stack and are not exposed publicly.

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
(`showcase.getflxbl.com` for the hub) and added the gallery + deploy path. Details in
[`docs/relaunch-2026-12-24.md`](docs/relaunch-2026-12-24.md).

## Deploy

**Live today:** the static hub is served at <https://showcase.getflxbl.com> from
`/opt/flxbl/showcase` on the FLXBL VPS (Caddy `Caddyfile.site` + the `showcase` mount in
`docker-compose.site.yml`). A hub update is a static copy — no container rebuild and no restart:
the contents of [`gallery/`](gallery/) (HTML, CSS, JS, config, icons, brand marks, fonts, shots,
robots/sitemap and the local `serve-gallery.mjs`) go to `/opt/flxbl/showcase`, world-readable
(`a+rX`). Exact commands, rollback and post-deploy checks are in
[`deploy/README.md`](deploy/README.md) §0.

**Not deployed yet (owner-gated):** the three app subpaths `/relaydesk/`, `/fieldledger/`,
`/stockroom/` and the same-origin `/api/*` proxy. They need a public FLXBL API seeded with the demo
tenants, a demo-data/reset policy and licence confirmation — see [`deploy/README.md`](deploy/README.md)
§2. The same runbook also covers the Caddy + compose bundle for hosting the three apps on one
origin (`build-apps.sh`, `configure-gallery.mjs`, `smoke.sh`), should that be approved later.

**Push order:** fast-forward `main` to the relaunch commit before (or together with) deploying the
gallery, so the public repo matches the live hub. (The "Verify" links already resolve on the old
`main`; what changes on `main` is the README and `gallery/`.)

## Repository map

```
README.md                     ← you are here
gallery/                      ← public hub (static, self-contained, no build step)
  index.html styles.css gallery.js gallery.config.js
  shots/                      ← screenshots captured 24 Dec 2026 (1440×1000) + og-cover.png
  fonts/                      ← self-hosted Instrument Serif, Inter Tight, JetBrains Mono (OFL)
  serve-gallery.mjs           ← zero-dependency local server (:5180)
deploy/                       ← static-hub deploy steps + owner-gated app-hosting bundle
relaydesk/ fieldledger/ stockroom/   ← the three featured apps
shiftkind/ hireloop/          ← two more apps in the repo (platform gallery, not in the hub)
_shared/                      ← provisioning, token seeding, portfolio audit
docs/                         ← build + audit records (historical, Dec 2026) and relaunch notes
LICENSE                       ← MIT (code in this repository; demo data is fictional)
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
(server source) is private; the CLI and TypeScript SDK are MIT on npm. The earlier `flxbl-dev`
demos listed in the build archive are separate repositories and are **not** covered by this
licence — only AMG ships a `LICENSE` file. Questions: `hello@getflxbl.com` or
<https://getflxbl.com>.
