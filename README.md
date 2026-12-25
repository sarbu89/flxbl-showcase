# FLXBL Showcase

**Seven real showcase apps built on FLXBL — and one public hub for them.**

The public hub is **[showcase.getflxbl.com](https://showcase.getflxbl.com/)**, built from the static
gallery in [`gallery/`](gallery/): five deep-dive case studies — RelayDesk, FieldLedger, Stockroom,
**Hookboard** and **Beacon** — plus a build archive for three earlier FLXBL org demos. The marketing
**platform gallery** at [getflxbl.com/showcase](https://getflxbl.com/showcase/) profiles all seven
showcase apps — this hub's five plus ShiftKind and HireLoop — across **five frontend stacks**.

> **Live-demo status (25 Dec 2026, phase 10).** **Five live demos** now run on
> showcase.getflxbl.com: **RelayDesk** at [/relaydesk/](https://showcase.getflxbl.com/relaydesk/),
> **FieldLedger** at [/fieldledger/](https://showcase.getflxbl.com/fieldledger/) and **Stockroom**
> at [/stockroom/](https://showcase.getflxbl.com/stockroom/) — each with **two isolated production
> demo workspaces** (six in all: Northwind Digital / Bluepeak Studio; Apex Facilities / Harbor
> Mechanical; Cedar &amp; Co. Hardware / Volt Supply), seeded at schema v1.1.0 and signed in with the
> existing published demo login — plus **Hookboard** at
> [/hookboard/](https://showcase.getflxbl.com/hookboard/) on its one non-Sandbox demo tenant, and
> **Beacon** at [/beacon/](https://showcase.getflxbl.com/beacon/) — a realtime incident room on one
> live demo workspace, driven by GraphQL subscriptions over `graphql-transport-ws`.
> These are public demo workspaces on the shared VPS — **not Dedicated-instance verified**, not a
> production-readiness claim. Webhooks stay off in the Sandbox. **ShiftKind and HireLoop stay
> source-only** (repo only; no hosted demo, no live button). Runbook/rollback:
> [`deploy/README.md`](deploy/README.md) §0.7–§0.8.

| App | What it is | Frontend | Workspaces | Schema |
|---|---|---|---|---|
| **RelayDesk** | Agency client feedback & roadmap | Svelte 5 + Vite | Northwind Digital · Bluepeak Studio | `RelayDesk` · 4 entities · 3 relationships |
| **FieldLedger** | Field service & equipment maintenance | React 19 + Vite | Apex Facilities · Harbor Mechanical | `FieldLedger Field Service` · 5 entities · 4 relationships |
| **Stockroom** | Inventory & purchasing | Vanilla TypeScript + Vite | Cedar & Co. Hardware · Volt Supply | `Stockroom` · 4 entities · 4 relationships |
| **Hookboard** | Webhook inbox & delivery console | React 19 + Vite · zero-dependency Node 24 receiver/BFF | 1 live demo tenant (shared VPS) | `Hookboard` · 2 entities · 0 relationships · single schema v1.0.0 |
| **Beacon** | Realtime incident room | React 19 + Vite · `@sarbu89/client/realtime` · `graphql-ws` | Kestrel Systems — Live Ops (1 live demo workspace) | `Beacon` · 2 entities · 0 relationships · single schema v1.0.0 |
| **ShiftKind** | Volunteer & program coordination | Vue 3 + Vite | Riverside Mutual Aid · BrightPaths Foundation | `ShiftKind` · 4 entities · 3 relationships |
| **HireLoop** | Recruitment / applicant tracking (ATS) | Preact + Vite | TalentBridge Search · Northstar People | `HireLoop ATS` · 5 entities · 4 relationships |

RelayDesk, FieldLedger, Stockroom, ShiftKind and HireLoop — the **five original apps** — each run
two isolated workspaces and have their own schema, seed, generated typed client, README and
migration evidence. **Hookboard** is the sixth app: one persistent non-Sandbox demo tenant, one
`Hookboard` schema, and a small Node receiver/BFF that receives real FLXBL webhook deliveries.
**Beacon** is the seventh app: a live incident room on one live demo workspace, with one `Beacon`
schema and five GraphQL subscriptions over `graphql-transport-ws`. RelayDesk, FieldLedger,
Stockroom, Hookboard and Beacon are live demos at showcase.getflxbl.com; ShiftKind and HireLoop
remain source-only.

**Counts, honestly:** the hub deep-dives **5** apps (RelayDesk, FieldLedger, Stockroom, Hookboard,
Beacon); the platform gallery profiles **7** apps across **5 frontend stacks**, with **5 live
demos** and **2 source-only**. The December build audit covers **10 original local workspaces**
(5 apps × 2) plus the Hookboard and Beacon live demo workspaces; the phase-8 public demo adds
**six separate production demo workspaces** (3 apps × 2) at schema v1.1.0, seeded from the same
committed seed scripts. The five stacks are Svelte 5, React 19, Vue 3, Preact and vanilla
TypeScript; React 19 is used three times, for FieldLedger, Hookboard and Beacon.

Users sign in to a workspace with email + password in the original apps; the browser holds only the
workspace JWT, never an API key. On the live demos the browser calls a same-origin `/api/*` proxy
that forwards only the routes the apps use (login/me + dynamic REST/GraphQL); the operator admin
API, registration and keys/schemas/webhooks are not reachable through the showcase edge.
Hookboard's public demo is different by design: it holds no browser credentials and calls a
same-origin server-side BFF, where the scoped API key lives.
Beacon signs in with the published one-click demo login and holds only the workspace JWT;
GraphQL subscriptions send that platform JWT in the `connection_init` payload — never in a URL —
and never use an API key or an end-user token.

## Schema story — change the model, keep the data

The **five original apps** started at `v1.0.0`, then added two optional fields — a
`v1.0.0 → v1.1.0` additive change — and shipped a regenerated client:

| App | Added in v1.1.0 | Migrations |
|---|---|---|
| RelayDesk | `Feedback.targetQuarter` (STRING), `Feedback.confidence` (ENUM) | 2 / 2 `COMPLETED` — 24 + 27 nodes processed |
| FieldLedger | `WorkOrder.slaHours` (NUMBER), `WorkOrder.safetyRisk` (ENUM) | 2 / 2 `COMPLETED` — 18/18 + 17/17 nodes |
| Stockroom | `Product.binCode` (STRING), `Product.abcClass` (ENUM) | 2 / 2 `COMPLETED` — 23/23 products backfilled per store |
| ShiftKind | `Shift.transportNeeded` (BOOLEAN), `Volunteer.emergencyContact` (STRING) | 2 / 2 `COMPLETED` — 34/34 nodes per tenant |
| HireLoop | `Job.equityBand` (STRING), `Candidate.visaSponsorship` (BOOLEAN) | 2 / 2 `COMPLETED` — 40/42 nodes per tenant |

The loop: model at v1.0.0 → add fields (non-breaking diff) → `flxbl schema migrate --yes` per
workspace → poll `migration-status` to `COMPLETED` → `flxbl generate` → ship the new fields. Existing
records were preserved; the new field values were backfilled afterwards by each app's idempotent
backfill script. The admin keeps v1.0.0 as `SUPERSEDED` and v1.1.0 as `ACTIVE`.

Per-app READMEs have migration IDs, processed-node counts and schema tables:
[RelayDesk](relaydesk/README.md) · [FieldLedger](fieldledger/README.md) ·
[Stockroom](stockroom/README.md) · [ShiftKind](shiftkind/README.md) · [HireLoop](hireloop/README.md).

**Re-verified 24 Dec 2026:** all 10 original showcase workspaces (5 apps × 2) are ACTIVE at
`v1.1.0`; all 30 cross-tenant record-id checks across the five original apps in the December build
audit returned 404. Machine-readable evidence:
[`docs/audit-evidence.json`](docs/audit-evidence.json) — 5 projects, 10 tenants, 30 isolation checks.

**Hookboard is a single-schema demo, not a sixth migration story.** It ships one `Hookboard` schema
at `v1.0.0` — 2 entities (`Order`, `Event`), 0 relationships — on its one live demo tenant. There is
no v1.0 → v1.1 migration for Hookboard, no second workspace and no isolation pair, so it is **not**
part of `docs/audit-evidence.json` or the 30 cross-tenant checks. The six phase-8 public demo
workspaces were created directly at v1.1.0 (they did not run the v1.0 → v1.1 migration); the
December audit's 10 original workspaces stay the migration evidence.

## Hookboard — live webhook inbox & delivery console

Hookboard is the receiving end of FLXBL webhooks: a React 19 + Vite + TypeScript console and a
zero-dependency Node 24 receiver/BFF (`node:http` + `node:crypto`), in one [`hookboard/`](hookboard/)
folder. Open **[showcase.getflxbl.com/hookboard/](https://showcase.getflxbl.com/hookboard/)** for the
live demo — a non-Sandbox demo tenant on the shared VPS, **not Dedicated-instance verified**;
webhooks stay off in Sandbox plans.

What the live demo proves, end to end:

- **Real signed deliveries.** Seed events come from real `Order` creates; **Send demo event** makes
  the server create one fictional Order with a server-side scoped key, FLXBL emits
  `entity.created`, and the signed delivery lands in the feed seconds later.
- **HMAC over the exact raw body.** The receiver reads the request into one `Buffer`, recomputes
  HMAC-SHA256 with the secret for `X-Webhook-Id` and `X-Webhook-Signature`, and compares with a
  length check + `timingSafeEqual` **before** any `JSON.parse`. Bad, missing or unknown signatures
  get `401`; an oversize body gets `413`.
- **Dedupe / `seenCount`.** A redelivery with an existing `eventId` increments `seenCount` instead
  of creating a second `Event`. Query-then-create is not atomic — this is a demo-grade receiver.
- **Event ledger in FLXBL.** Accepted deliveries are `Event` records with `eventId`, `eventType`,
  `entityName`, `entityId`, `occurredAt`, `receivedAt`, `bodySha256`, `payload`, `source` and
  `seenCount`; the live feed polls newest ≤ 50 sanitised events every ~3 s, and event detail shows
  the sanitised payload, raw-body SHA-256, timestamps and `seenCount`.
- **Rate-limited Send demo event.** Per-IP and global limits answer `429` + `Retry-After`; demo
  writes are also capped by Order count. No request body is trusted.
- **No browser credentials.** The page calls only same-origin `/hookboard/api/demo/*`; there is no
  login, no `/api` control-plane proxy and no JWT, API key or token in HTML, JS, storage or the feed.
  All secrets stay server-side in `/run/secrets`.

**Honest limits:** the live surface is the feed, event detail and Send demo event. Login/admin
console, webhook create/test/replay/rotate UI, delivery-history/attempt rows, triage/Incident and a
v1.1 migration are **not** part of this focused patch. Rate limits are in-memory (they reset on a
receiver restart); dedupe is query-then-create; no delivery-history admin API is exposed. It is not
a production-ready receiver. Webhooks require a non-Sandbox plan and strict SSRF stays on.

**Source, locally:** the same focused console and receiver run against a local non-Sandbox dev
tenant; an operator-run seed script creates the webhook via the admin API and stores the signing
secret server-side (gitignored `.secrets/`), then seeds Orders through real deliveries. A localhost
target needs the dev-only `ALLOW_INSECURE_WEBHOOK_TARGETS=true` bypass on the local backend —
production keeps strict SSRF. Setup, env, tests and limits are in
[`hookboard/README.md`](hookboard/README.md); schema in
[`hookboard/schema/hookboard.schema.json`](hookboard/schema/hookboard.schema.json); the receiver in
[`hookboard/receiver/server.mjs`](hookboard/receiver/server.mjs).

Evidence (this build): **21/21** receiver unit/integration tests (`node --test
receiver/*.test.mjs` — raw-body HMAC 401/200, parse-after-verify, dedupe/seenCount, 413, rate-limit
429, no secret leak), typecheck, demo + local builds and a **33/33** local browser smoke
(1440 + 390, no overflow, no console errors, no `/api` calls, no credentials in storage/HTML/JS).
See [`hookboard/README.md`](hookboard/README.md) for the full table and limits. Hookboard is a
single-schema, single-tenant live demo and is **not** in `docs/audit-evidence.json`; that file
covers the five original two-tenant local apps.

## Beacon — live realtime incident room

Beacon is the realtime showcase: a React 19 + Vite + TypeScript incident room in
[`beacon/`](beacon/) that consumes the first-party `@sarbu89/client/realtime` subpath
(`graphql-transport-ws`, optional peer `graphql-ws@^6.5.0`). Open
**[showcase.getflxbl.com/beacon/](https://showcase.getflxbl.com/beacon/)** for the live demo — one
public, writable demo workspace, **Kestrel Systems — Live Ops**, on the shared VPS, **not
Dedicated-instance verified**.

Schema `Beacon` v1.0.0 — **2 entities, 0 relationships**: `Incident` (`title`, `summary`,
`severity` SEV1–SEV4, `status` OPEN / ACKNOWLEDGED / MITIGATING / RESOLVED, `service`, `commander`,
`openedAt`) and `IncidentUpdate` (`incidentId` — a scalar routing key, **not** a relationship,
`body`, `author`, `kind` NOTE / MITIGATION / ROOT_CAUSE, `createdAt`). The seed creates six
fictional incidents and ~12–14 updates; re-running it is idempotent.

What the live demo proves:

- **Real subscription deltas.** Five fields: `incidentCreated`, `incidentUpdated(id?)`,
  `incidentDeleted(id?)`, `incidentUpdateCreated`, `incidentUpdateDeleted(id?)`. Raise a signal,
  acknowledge/resolve it, post an update or delete — the REST snapshot plus live events land in
  every open tab, with duplicate events deduped by id.
- **Auth is the platform JWT only.** The demo signs in through the same-origin `/api` proxy; the
  token travels in the `connection_init` payload (`Authorization: Bearer …`), never in the URL.
  API keys and end-user tokens cannot subscribe, and no API key is bundled in the browser.
- **Reconnect → refetch, no replay.** The SDK resubscribes after a drop; `connected({ wasRetry })`
  triggers a refetch so events missed while offline are recovered. The connection pill shows
  Live / Reconnecting / Offline. There is no event replay, no ordering guarantee, no `where`
  filter and no relationship event.
- **Public writable room policy.** Fictional seeded data only; anyone with the published demo
  login can change the room; a UI soft cap of 24 signals keeps it bounded; reset is operator-only
  (`beacon/scripts/reset-demo.mjs`, never exposed in the visitor UI). Caddy's explicit
  `connect-src 'self' wss://showcase.getflxbl.com` allows the same-origin WebSocket through the
  existing `/api/v1/dynamic-gql/*` proxy — no new reverse-proxy route.

**Honest limits:** no presence, cursors, typing or "N online"; no event replay/persistence or
delivery/ordering guarantee; no relationship events or `where` filters; no API-key/end-user
subscriptions; a Caddy reload closes open WebSockets (the app reconnects and refetches); the
`Beacon` schema is a single-schema v1.0.0 demo and is **not** part of `docs/audit-evidence.json`.
Schema, seed, provisioning state, reset script, tests and runbook are in
[`beacon/README.md`](beacon/README.md); hosting/rollback is in
[`deploy/README.md`](deploy/README.md) §0.8.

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

## The hub vs. the platform gallery

- **This hub** deep-dives **five** apps: RelayDesk, FieldLedger, Stockroom, Hookboard and Beacon. It also
  carries the three-demo build archive above.
- **The platform gallery** at [getflxbl.com/showcase](https://getflxbl.com/showcase/) profiles all
  **seven** apps: this hub's five plus **ShiftKind** (volunteer & program coordination · Vue 3 ·
  [`shiftkind/`](shiftkind/README.md)) and **HireLoop** (recruitment / applicant tracking · Preact ·
  [`hireloop/`](hireloop/README.md)). Those two are in the repo and the gallery, but they have no
  case study here.
- **Status (25 Dec 2026):** **five live demos** — RelayDesk, FieldLedger, Stockroom (two production
  demo workspaces each), Hookboard (one demo tenant) and Beacon (one demo workspace). **ShiftKind
  and HireLoop are source-only** — repo and screenshots only, no hosted demo and no live button.

## Run it locally

### The hub

```bash
node gallery/serve-gallery.mjs                    # http://localhost:5180
```

The hub is plain static HTML/CSS/JS with self-hosted fonts — no build step, no dependencies, no
network calls. The checked-in `gallery/gallery.config.js` is the **live phase-10 config**
(`demoBaseUrl: "https://showcase.getflxbl.com"`, `demosLive: true`, plus explicit
`liveDemoUrls.hookboard`), so the three original demo buttons, Hookboard and Beacon all resolve to
their live URLs. `node deploy/configure-gallery.mjs --reset` restores the local-only defaults
(`demosLive: false`); on localhost the demo buttons then fall back to the Vite dev ports.
`deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live` is the
supported way to re-apply the live config. `localDemoUrls.beacon` is
`http://localhost:5187/`.

### The apps

Each original app is a Vite frontend that calls `/api/v1/...` on its own origin; the dev server
proxies `/api` to `http://localhost:3001` (see `<app>/vite.config.ts`). FLXBL is a managed platform
— the apps were built against the internal FLXBL dev stack (API `:3001`, admin `:5173`, MailDev
`:1080`), which is not public. To run them against an instance you can access:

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
cd shiftkind   && npm install && npm run dev      # http://localhost:5183
cd hireloop    && npm install && npm run dev      # http://localhost:5184
cd stockroom   && npm install && npm run dev      # http://localhost:5185
cd beacon      && npm install && npm run dev      # http://localhost:5187
```

Once a workspace is provisioned its sign-in screen lists both accounts as one-click cards; the
demo password is `DemoPass2026!`. All data is fictional; the workspaces are writable, so don't
enter real data.

**Hookboard locally** is different: it needs a non-Sandbox local dev tenant (the local dev default
is a non-Sandbox plan) and the dev-only `ALLOW_INSECURE_WEBHOOK_TARGETS=true` bypass on the local
backend, because the receiver runs on localhost. It is a focused feed + event detail + Send demo
event console, not a login/admin app. Full steps — receiver on `:5196`, demo app on `:5186`,
operator-run seed/webhook setup and the receiver test command — are in
[`hookboard/README.md`](hookboard/README.md).

**Beacon locally** is a normal Vite app on `:5187` with an `/api` proxy to `http://localhost:3001`
(`ws: true`), so the realtime WebSocket is proxied locally too. It signs in with its published demo
account against a local `Beacon` v1.0.0 schema + seed; see [`beacon/README.md`](beacon/README.md)
for the schema, seed, `BEACON_INSTANCE_URL` / `SHOWCASE_SEED_BASE` and operator reset.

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

- **FLXBL** — schema-first, graph-native backend: Dynamic REST, GraphQL, typed SDK, admin UI,
  signed webhooks (HMAC-SHA256 over the raw body, delivered at-least-once with retries).
- **`@sarbu89/client@0.8.0`** — zero-dependency TypeScript SDK (`TypedFlxblClient` wraps every entity
  and relationship helper); generated client lives in each original app's `src/flxbl/_generated/`.
  The **`@sarbu89/client/realtime`** subpath adds typed GraphQL subscriptions over
  `graphql-transport-ws` (`graphql-ws@^6.5.0` is an optional peer; the main entry stays
  zero-dependency). Beacon uses it.
- **`@sarbu89/cli@0.11.0`** — provisioning, codegen (including generated `subscriptions.ts` /
  `SubscriptionMap`), schema diff / migrate / status.
- **Frontends** — Svelte 5 (RelayDesk), React 19 (FieldLedger + Hookboard + Beacon), Vue 3
  (ShiftKind), Preact (HireLoop), vanilla TypeScript (Stockroom), all on Vite 7 with self-hosted
  fonts. That is **five** frontend stacks across seven apps — React 19 is used three times.
- **Hookboard receiver** — zero-dependency Node 24 (`node:http`, `node:crypto`) with raw-body HMAC
  verification, `timingSafeEqual`, dedupe/`seenCount` and the same-origin demo BFF.
- **Beacon realtime** — `@sarbu89/client/realtime` (`createRealtimeClient`, `subscribe`,
  `connected({ wasRetry })`) over `graphql-transport-ws`; platform JWT in the `connection_init`
  payload; reconnect → refetch + dedupe by id; no replay.
- **Tests** — Playwright specs under each original app's `tests/`; the 19 Dec build ran 17/17 green
  ([`docs/LEAD-VERIFICATION.md`](docs/LEAD-VERIFICATION.md)). Hookboard adds a Node receiver test
  suite (`node --test receiver/*.test.mjs`, **21/21**), typecheck/build and a **33/33** local
  browser smoke — see [`hookboard/README.md`](hookboard/README.md).

The December 2026 relaunch moved all apps off the old `@flxbl-dev/*` scope to `@sarbu89/*`, adapted
to the 0.7.0 client (`edges` optional, `count` instead of `totalCount`, fetch binding fixed upstream),
canonicalised links to `getflxbl.com` / `app.getflxbl.com` / `api.getflxbl.com`
(`showcase.getflxbl.com` for the hub) and added the gallery + deploy path. Details in
[`docs/relaunch-2026-12-24.md`](docs/relaunch-2026-12-24.md). Hookboard and its live demo were added
in the phase-6 patch on 24 Dec 2026.

## Deploy

**Live today:** the static hub is served at <https://showcase.getflxbl.com> from
`/opt/flxbl/showcase` on the FLXBL VPS (Caddy `Caddyfile.site` + the `showcase` mount in
`docker-compose.site.yml`). A hub update is a static copy — no container rebuild and no restart:
the contents of [`gallery/`](gallery/) (HTML, CSS, JS, config, icons, brand marks, fonts, shots,
robots/sitemap and the local `serve-gallery.mjs`) go to `/opt/flxbl/showcase`, world-readable
(`a+rX`). Exact commands, rollback and post-deploy checks are in
[`deploy/README.md`](deploy/README.md) §0.

**Hookboard live (24 Dec 2026):** the public-demo build is at
<https://showcase.getflxbl.com/hookboard/>, served from `/opt/flxbl/showcase/hookboard/`; its
receiver/BFF runs as `flxbl-hookboard-receiver` on the VPS internal network. The Caddy
routing, receiver container, secrets and demo-tenant provisioning live in the platform deploy
runbook (`flxbl-monolith`'s `deploy/Caddyfile.site`, `deploy/docker-compose.site.yml` and
`deploy/README.md`), not in this repo's `deploy/` bundle.

**App hosting is live (owner-approved, 25 Dec 2026):** `/relaydesk/`, `/fieldledger/`,
`/stockroom/`, `/hookboard/` and `/beacon/` are all served from the same `/opt/flxbl/showcase`
directory with a same-origin `/api/*` proxy (login/me + the dynamic REST/GraphQL data plane;
everything else under `/api/*` is a 404 at the edge). The three original apps have two isolated
production demo workspaces each; Hookboard and Beacon have one live demo workspace each. The
showcase builds are staged by `bash deploy/build-apps.sh` into `deploy/site/`, the gallery is
switched with `node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com
--live`, and `bash deploy/smoke.sh` checks the hub, every app entry and the `/api/*` 401. Caddy +
compose wiring lives in the platform bundle, not in this repo. The phase-10 Beacon runbook is
[`deploy/README.md`](deploy/README.md) §0.8 (provisioning, static deploy, live smoke, rollback).
ShiftKind and HireLoop remain repo-only.

**Push order:** fast-forward `main` to the relaunch commit before (or together with) deploying the
gallery, so the public repo matches the live hub.

## Repository map

```
README.md                     ← you are here
gallery/                      ← public hub (static, self-contained, no build step)
  index.html styles.css gallery.js gallery.config.js
  shots/                      ← screenshots (three original deep dives + 5 Hookboard + Beacon live captures) + og-cover.png
  fonts/                      ← self-hosted Instrument Serif, Inter Tight, JetBrains Mono (OFL)
  serve-gallery.mjs           ← zero-dependency local server (:5180)
hookboard/                    ← live Hookboard: React 19 demo console + zero-dependency Node 24 receiver/BFF
beacon/                       ← live Beacon: React 19 realtime incident room on @sarbu89/client/realtime
deploy/                       ← static-hub + app-hosting deploy runbook, build/config/smoke scripts
relaydesk/ fieldledger/ stockroom/   ← three original deep-dive apps
shiftkind/ hireloop/          ← two more apps in the repo (platform gallery, not hub deep dives)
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
- [`docs/audit-evidence.json`](docs/audit-evidence.json) — per-tenant schema version, record counts
  and cross-tenant isolation checks for the **five original** two-tenant apps (5 projects, 10
  tenants, 30 checks). Hookboard and Beacon are single-schema, single-workspace live demos and are
  not in it.
- [`hookboard/README.md`](hookboard/README.md) — Hookboard's receiver contract, schema, tests,
  local runbook and honest limits.
- [`beacon/README.md`](beacon/README.md) — Beacon's schema, seed, realtime wiring, tests and honest
  limits.

The audit found real issues — kept in the repo on purpose, as the build record. If you are
evaluating FLXBL, read the report and ask what the hardening sprint has closed; this repo is a
showcase, not a customer logo wall.

## License

Code in this repository is MIT — see [`LICENSE`](LICENSE). Demo data is fictional. FLXBL itself
(server source) is private; the CLI and TypeScript SDK are MIT on npm. The earlier `flxbl-dev`
demos listed in the build archive are separate repositories and are **not** covered by this
licence — only AMG ships a `LICENSE` file. Questions: `hello@getflxbl.com` or
<https://getflxbl.com>.
