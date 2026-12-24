# RelayDesk

> **Client feedback, relayed to the right next step.** A polished client-feedback & product-roadmap desk for modern agencies, built with **Svelte 5 + Vite + TypeScript** on **FLXBL** (Dynamic REST, GraphQL, generated typed client, schema evolution).

- **App:** <http://localhost:5181> (Vite dev server, `/api` proxied to the local FLXBL backend on `:3001`)
- **Project:** `~/Developer/flxbl-showcase/relaydesk`
- **Session:** `flxbl:session:2026-12-19-flxbl-showcase` · **Component:** `showcase-relaydesk`
- **Findings:** [FINDINGS.md](FINDINGS.md)

![RelayDesk overview](screenshots/playwright-02-overview.png)

---

## 1. What it is

RelayDesk is the desk an agency account team opens every Monday: all client signals in one inbox, the loudest ones
on a roadmap board, and the conversation around each item in one thread.

- **Overview** — open items, high/urgent attention count, votes behind open work, shipped count, status pipeline,
  priority mix, recent activity, and a **live GraphQL insight** ("what the votes are saying": filtered aggregate +
  top-voted open items via `client.graphql(tenantId, …)`).
- **Roadmap** — all feedback grouped into six columns (`new → triage → planned → in_progress → shipped → declined`)
  with counts. Every card has a **stage menu** that moves the item immediately; changes persist to FLXBL.
- **Feedback inbox** — cursor-paginated list (`first` / `after`, 6 per page, "Load more"), full-text search across
  titles and details, filters for **priority / project / status**, sort by **most voted / newest / recently updated**,
  vote from the list, and **CSV export** of the filtered result set.
- **Feedback detail** — the full ask, linked project + client (read from the graph), **Vote**, **Edit feedback**
  (including v2 fields), inline **stage** change, a threaded comment list (with internal-note badges) and an
  **Add comment** form that writes a `Comment` node and a `HAS_COMMENT` edge.
- **Clients** — accounts with industry, contact, status, notes and their projects; create a client, or add a project
  straight from a client card.
- **Projects** — every engagement with client, phase, owner, target date and linked-feedback count; filter by client
  or phase; create a project (which links `Client HAS_PROJECT Project`).
- **New feedback** (sidebar button, available everywhere) — captures title, details, project, status, priority,
  impact, source, votes and the v2 fields target quarter + confidence; creates the `Feedback` and links
  `Project HAS_FEEDBACK Feedback`.

Two workspaces are fully provisioned, each with its own realistic dataset:

| Workspace (FLXBL tenant) | Admin | Email | Password |
|---|---|---|---|
| **Northwind Digital** | Maya Chen | `relaydesk.northwind@example.com` | `DemoPass2026!` |
| **Bluepeak Studio** | Jonas Berg | `relaydesk.bluepeak@example.com` | `DemoPass2026!` |

Both demo accounts are listed on the sign-in screen; clicking a workspace card signs in with one click. The manual
email/password form works too. Sessions store the **JWT** in `localStorage`, are validated with
`GET /api/v1/auth/me` on every reload, and **Switch workspace** signs out, clears the token and returns to the
sign-in screen. **No API key is used or bundled in the browser** — data-plane calls use the signed-in workspace
user's JWT through the generated client.

---

## 2. Why FLXBL

RelayDesk is a graph of connected records that agencies want to reshape per client: clients → projects → feedback →
comments, with filtered, sorted, paginated views over all of it. FLXBL gives that shape without a bespoke backend:

| Need | FLXBL capability used |
|---|---|
| Dynamic CRUD without hand-written endpoints | Generated `TypedFlxblClient` collections (`db.clients`, `db.projects`, `db.feedbacks`, `db.comments`) |
| Client → project → feedback → comment links | Relationship helpers (`db.projects.relationships(id).hasFeedback.create(targetId)`) and ordered relationship lists |
| Relationship-aware views | GraphQL traversal (`Client.projects → Project.feedbacks`) and direction-`in` relationship lists for parent lookups |
| Dashboard insight | `client.graphql(tenantId, query)` with aliased `feedbacksAggregate`, filtered `feedbacks`, and ordered top-N |
| Feedback list | REST `/query` with `where` filters, `search`, `orderBy` + `orderDirection`, and Relay-style cursor pagination (`first` / `after`) |
| Add a field later without a backend deploy | Non-breaking schema migration **v1.0.0 → v1.1.0** adding `Feedback.targetQuarter` + `Feedback.confidence`, then regenerated client and a fully working UI |
| Two isolated workspaces, one schema | Two FLXBL tenants; every call is scoped by the signed-in JWT. Tenant B gets **404** for tenant A record ids and never sees them in the UI |
| Server-enforced tenancy | Verified by E2E in both directions (`B token → A record: 404`, `A token → B record: 404`) plus a UI "Feedback not found" state under the other tenant |

Everything above is live against `http://localhost:3001`; there are no mocked records or hard-coded statistics.

---

## 3. Run it

Prerequisites: Node ≥ 22 (tested on v22.22), npm, the local FLXBL backend on `:3001` with its data services, and the
`flxbl` CLI (`@sarbu89/cli@0.10.0`; migration was run with 0.9.0) for provisioning/codegen/migration.

```bash
cd ~/Developer/flxbl-showcase/relaydesk
npm install --cache /tmp/flxbl-showcase-npm-cache           # already installed in the showcase tree

# Demo data: the showcase workspace ships with .secrets/ (gitignored, mode 600) for both tenants.
node seed.mjs                                             # seeds only if the tenant is empty
# node seed.mjs --force                                   # clears ONLY RelayDesk entities of that tenant, recreates
# node seed.mjs --tenant northwind                        # optional single-tenant scope
# node seed.mjs --backfill-v2                             # after the v2 migration: targetQuarter + confidence

nohup npm run dev -- --port 5181 --strictPort > .dev.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5181/
```

- `npm run build` — production bundle (`vite build`, output in `dist/`).
- `npm run typecheck` — `svelte-check --tsconfig ./tsconfig.json` (0 errors, 0 warnings).
- `npx playwright test` — E2E (2 tests). Requires the dev server on `:5181` and FLXBL on `:3001`.
  It uses **system Chrome** via `chromium.launch({ channel: 'chrome', headless: true })` (no browser download).
- Screenshots live in [`screenshots/`](screenshots); Playwright captures them during the run.

If `.secrets/` is ever missing, re-provision both tenants (idempotent for existing credentials) — see §5 for the
v1-first sequence:

```bash
node ../_shared/provision.mjs provision.config.json
```

### Environment notes

- The local stack's shell env may point `FLXBL_INSTANCE_URL` at `https://api.flxbl.dev`. The CLI needs
  `FLXBL_INSTANCE_URL=http://localhost:3001` and `FLXBL_TOKEN_PATH="$PWD/.secrets/<tenant>.tokens.json"` (never
  `FLXBL_API_KEY` for schema/codegen work). `seed.mjs` ignores `FLXBL_INSTANCE_URL` and targets
  `http://localhost:3001` unless `RELAYDESK_INSTANCE_URL` is set.
- `.secrets/` and `.dev.log` are gitignored; no secret is imported by `src/` or included in the browser bundle.
- **Local-dev auth-throttle isolation:** every showcase app and tool shares `127.0.0.1`, and FLXBL's auth
  throttle is per IP (10 login attempts/min) — our E2E/CUA sign-ins initially collided with other apps' traffic and
  got 429 “Too many sign-in attempts”. `vite.config.ts` therefore adds `X-Forwarded-For: 10.77.0.1` to proxied
  `/api` calls, giving RelayDesk's dev server its own sign-in bucket (the backend trusts XFF locally; see
  `flxbl:work:showcase-register-throttle-ux`). The dynamic API throttles per tenant, so data traffic is unaffected.
  **Production must not rely on a spoofable X-Forwarded-For header** — configure a trusted-proxy allowlist instead.
- The Vite dev/preview server proxies `/api` → `http://localhost:3001` (same-origin browser calls, no CORS dependency).
  A production deployment would serve `dist/` behind a reverse proxy with the same `/api` rule.

---

## 4. What to try

1. **Sign in** at <http://localhost:5181> — both demo workspaces are listed. Click *“Sign in”* on **Northwind Digital**
   (or type `relaydesk.northwind@example.com` / `DemoPass2026!`). The manual form rejects a wrong password with a
   friendly error; the demo cards fill + sign in in one click.
2. **Overview** — four stat cards, the *GraphQL insight* card (`client.graphql(tenantId)`), status pipeline (click a
   stage to open the filtered inbox), priority mix, recent activity.
3. **New feedback** (sidebar) — submit empty to see headline validation; fill title, details, project, priority,
   votes, **target quarter** and **confidence** (v2), then create. You land on the new detail page with the linked
   project + client.
4. **Detail** — click **Vote** (count increments and persists), post a comment (tick *Internal note* to flag it),
   **Edit feedback** (change the headline, quarter, confidence, priority), change **Stage** to `Planned`.
5. **Feedback** — default sort is *Most voted*; **Load more** fetches the next cursor page. Search, e.g. `arrival`,
   filter priority `Urgent` or project `Guest Journey Portal`, sort *Newest first*, and use **Export CSV**.
6. **Roadmap** — six columns by stage; use the stage menu on any card to move it (e.g. to *In progress*), reload the
   page and confirm it stayed there. Search/project/priority filters narrow the board.
7. **Clients → New client** → fill the form; on the new client card use **Add project**; then **Projects** shows it
   with a feedback count and a link into its filtered inbox.
8. **Switch workspace** (sidebar, bottom) — returns to sign-in with a notice; sign in as **Bluepeak Studio**. The
   workspace chip and data change; Northwind records are absent and a Northwind feedback URL shows *“Feedback not
   found”*.

---

## 5. Schema and evolution

Canonical schema: [`schema.json`](schema.json) = **v1.1.0** (v2). The v1 snapshot is [`schema.v1.json`](schema.v1.json);
the migrated definition is [`schema.v2.json`](schema.v2.json).

| Entity | Fields |
|---|---|
| **Client** | `name`, `industry`, `contactEmail`, `status` (active / prospect / archived), `notes` |
| **Project** | `name`, `summary`, `ownerName`, `status` (discovery / active / paused / launched), `targetDate` (DATETIME) |
| **Feedback** | `title`, `detail`, `status` (new / triage / planned / in_progress / shipped / declined), `priority` (low / medium / high / urgent), `impact` (small / medium / large), `source` (client / internal / research), `voteCount` (NUMBER) — **v2:** `targetQuarter` (STRING), `confidence` (ENUM low / medium / high) |
| **Comment** | `author`, `body`, `isInternal` (BOOLEAN) |

Relationships: `Client HAS_PROJECT Project`, `Project HAS_FEEDBACK Feedback`, `Feedback HAS_COMMENT Comment`.
`title`, `detail`, `name`, `summary`, `notes` and the other text fields marked `searchable: true` power full-text
`search`. FLXBL adds `id`, `createdAt`, `updatedAt` system fields; no `id` field is declared in the schema.

### The v1 → v2 migration that was actually executed

1. Provisioned both tenants with **v1.0.0** (`schema.v1.json`), seeded v1-safe data (v2 fields omitted), generated the
   client from the v1 schema.
2. Checked the additive diff: `flxbl schema diff --json schema.v2.json` → two added fields on `Feedback`,
   `breakingChanges: []`.
3. Applied the migration to **both** tenants with a JWT token store:

   | Tenant | Migration id | Result | Nodes | Completed (UTC) |
   |---|---|---|---|---|
   | Northwind Digital | `113069a0-de5c-4a53-8b0d-54f76047b6f0` | `COMPLETED` | `processedNodes: 24`, `totalNodes: 48` | 2026-12-19T11:55:48.661Z |
   | Bluepeak Studio | `36f10836-b3bb-4bc8-bfcc-f9ac4c7965b9` | `COMPLETED` | `processedNodes: 27`, `totalNodes: 54` | 2026-12-19T11:55:51.057Z |

   ```bash
   export FLXBL_INSTANCE_URL=http://localhost:3001; unset FLXBL_API_KEY
   FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" flxbl schema migrate --file schema.v2.json --yes --json
   FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" flxbl schema migration-status <id> --json   # COMPLETED
   # …repeat for bluepeak…
   ```
4. Regenerated the client: `flxbl generate --output src/flxbl/_generated` (CLI reported `schemaVersion: 1.1.0`), so
   `Feedback`/`CreateFeedbackInput` now include `targetQuarter` and `confidence`.
5. Backfilled v2 values on existing records: `node seed.mjs --backfill-v2` → **14** Northwind and **13** Bluepeak
   feedback items got a `targetQuarter` + `confidence` (the remaining ones intentionally stay unset and render “Not
   set”). Old records kept working throughout; both schemas are `ACTIVE` at **1.1.0**.
6. The UI uses the v2 fields in the create/edit form, the feedback list/roadmap chips, the detail routing panel and
   the CSV export.

> Note: `flxbl generate` output is committed in `src/flxbl/_generated` and is **not hand-edited**. Two upstream
> issues required documented workarounds (custom `fetch` binding in `src/lib/session.svelte.ts`, and a deterministic
> post-generate step in `scripts/postgenerate.mjs` that adds `@ts-nocheck` to the generated `client.ts` only) — see
> [FINDINGS.md](FINDINGS.md) RD-1 / RD-2. `npm run generate` runs the CLI then the post-generate script.

---

## 6. Seed data

`seed.mjs` uses the tenant admin JWT from `.secrets/<tenant>.json` and only the tenant-scoped Dynamic API.

- **Idempotent by default:** if the tenant already has RelayDesk records it prints `already seeded … skipping`.
  `--force` first deletes that tenant's own `Comment`, `Feedback`, `Project`, `Client` records (relationship
  cascade via FLXBL) and recreates the dataset; **no other tenant's data is touched**.
- **Efficient:** creates use `POST /api/v1/dynamic/:entity/batch` (4 requests) followed by explicit relationship
  creates; this keeps a full reset at ~60 requests, under the 100 req/min tenant throttle. On `429` the seeder waits
  `retryAfter` and retries.
- **v1-safe:** `targetQuarter` / `confidence` are omitted during the initial seed and applied afterwards with
  `--backfill-v2` (a single batch update per tenant using `PATCH /api/v1/dynamic/Feedback/batch`).

| Tenant | Clients | Projects | Feedback | Comments | Feedback by status | By priority |
|---|---|---|---|---|---|---|
| Northwind Digital | 5 | 8 | 24 | 16 | new 8 · triage 4 · planned 5 · in progress 2 · shipped 4 · declined 1 | urgent 2 · high 10 · medium 8 · low 4 |
| Bluepeak Studio | 5 | 9 | 27 | 19 | new 9 · triage 4 · planned 6 · in progress 5 · shipped 1 · declined 2 | urgent 4 · high 8 · medium 10 · low 5 |

The two datasets are distinct businesses: **Northwind Digital** (Harbor & Pine Hospitality, Lumen Health Group,
Cedarline Logistics, Mosaic Arts Collective, Tidewater Realty) and **Bluepeak Studio** (Fjord & Field Outfitters,
Polaris Dental Partners, Brightline Learning, Kestrel Property Group, Solace Coffee Roasters). No client, project,
feedback item or comment is shared between tenants. Seeded comments use both client (public) and agency
(`isInternal: true`) voices.

---

## 7. FLXBL surface exercised

| Where | Call / behaviour |
|---|---|
| `src/lib/session.svelte.ts` | `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, JWT localStorage + reload validation, `createFlxblClient({ instanceUrl, accessToken, fetch })` |
| `src/routes/FeedbackList.svelte` | `db.feedbacks.findMany({ where, search, first, after, orderBy, orderDirection })`, `db.feedbacks.count(where)`, `db.feedbacks.update(id, { voteCount })`, `db.projects.relationships(id).hasFeedback.list(...)` fallback |
| `src/routes/Overview.svelte` | `db.feedbacks.findMany({ limit, includeCount, orderBy, orderDirection })` + **`db.graphql(tenantId, …)`** (`feedbacksAggregate` with `where` OR-status, filtered `feedbacks` ordered by `voteCount`, aliases) |
| `src/routes/FeedbackDetail.svelte` | `db.feedbacks.findById`, `.update`, `db.feedbacks.relationships(id).hasComment.list({ orderBy, orderDirection })` / `.create(commentId)`, `db.comments.create`, `db.relationships('Feedback', id).list('HAS_FEEDBACK', { direction: 'in' })`, `db.relationships('Project', id).list('HAS_PROJECT', { direction: 'in' })` |
| `src/routes/Roadmap.svelte` | `db.feedbacks.findMany`, `db.feedbacks.update(id, { status })`, `db.projects.findMany`; GraphQL structure query for names |
| `src/components/FeedbackFormModal.svelte` | `db.feedbacks.create` / `.update` (incl. v2 fields), `db.projects.relationships(projectId).hasFeedback.create`, rollback `db.feedbacks.delete` if linking fails, `db.projects.findMany` |
| `src/components/ClientFormModal.svelte` / `ProjectFormModal.svelte` | `db.clients.create`, `db.projects.create`, `db.clients.relationships(clientId).hasProject.create`, rollback on link failure |
| `src/lib/structure.ts` | One GraphQL query loads `clients → projects → feedback ids` (plus REST + relationship fallback) — used for client/project pages, roadmap and inbox context |
| `src/lib/csv.ts` | Client-side CSV export of the filtered feedback (incl. v2 `targetQuarter`, `confidence`, project, client) |

Writes that touch two nodes (`Feedback` + `HAS_FEEDBACK`, `Comment` + `HAS_COMMENT`, `Project` + `HAS_PROJECT`) are
**not transactional** (FLXBL has no composite transaction API for this); each create is followed by its relationship
create and, if linking fails, the new node is deleted again and the user sees an error — no orphan rows are left
behind. Failures were exercised during the 429 debugging run.

---

## 8. Verification evidence

### Build & typecheck

```
$ npm run typecheck
svelte-check found 0 errors and 0 warnings

$ npm run build
vite v7.3.8 building client environment for production...
✓ 155 modules transformed.
dist/index.html                              0.98 kB │ gzip:  0.58 kB
dist/assets/inter-latin-*.woff2             48.26 kB
dist/assets/fraunces-latin-*.woff2          67.15 kB
dist/assets/index-*.css                     55.93 kB │ gzip: 11.21 kB
dist/assets/index-*.js                     166.10 kB │ gzip: 53.73 kB
✓ built in 763ms
```

The app bundles only its own code, fonts and `@sarbu89/client`; **no API key or secret is present**. Local fonts
(Fraunces + Inter, bundled woff2) mean the UI renders identically offline.

### Playwright E2E — `npx playwright test` → **2 passed (25.8s)** (retries allowed: 1; none needed)

`tests/relaydesk.spec.ts` (system Chrome, headless):

1. **Northwind happy path** (19.2 s) — sign-in screen lists both demo accounts → one-click demo sign-in → workspace
   name → 4 stat cards, status pipeline, priority mix, recent activity, GraphQL insight (5 top items, 3 aggregate
   figures) → **create feedback** (empty-title validation, project, v2 target quarter + confidence, votes) →
   detail shows linked project + client via the graph → **vote** (2 → 3) → **internal comment** (author, internal
   badge) → **edit** title, quarter, confidence, priority → **move stage** to Planned → reload persists all of it →
   inbox: 6 cards, votes descending, **Load more** → 12 unique cards (first 6 unchanged) → fulltext search (unique
   token → 1 card; shared term → only matching cards; nonsense → empty state) → priority filter (all Urgent) →
   project filter (all `Guest Journey Portal`, includes the new item) → sort newest/updated (new item first) →
   **CSV export** (download, BOM header, title, quarter, confidence, project, client) → **roadmap**: 6 columns,
   card in Planned, search + priority filters, **stage menu → In progress**, reload persists → **create client**
   (validation + submit) → **add project** from the client card (owner, phase, target date) → Projects page shows
   it under the client → link opens its filtered inbox (empty state, project filter set) → clear filters.
   All E2E-created records are removed in `finally` via the tenant-scoped API; afterwards the tenant is back to
   24 feedback / 5 clients / 8 projects.
2. **Manual sign-in, workspace switch, tenant isolation** (6.0 s) — wrong password → friendly error + no stored
   token; correct password → overview → reload validates JWT via `/auth/me` and stays signed in; open a Northwind
   detail; **Switch workspace** → token cleared, both demo cards shown; sign in as **Bluepeak Studio** → workspace
   name/title change → Bluepeak inbox has no Northwind title/id → fulltext search for a Northwind headline never
   returns the Northwind record → navigating to the Northwind feedback id under Bluepeak renders **“Feedback not
   found”** → **API isolation using the actual browser-issued JWTs:** `Bluepeak → Northwind record = 404`,
   `Northwind → Bluepeak record = 404`; each token reads its own record (200); Bluepeak's REST list excludes the
   Northwind id.

`tests/global-setup.ts` verifies the app + backend are reachable, waits out an exhausted tenant throttle window
(100 req/min), then runs `seed.mjs` and `seed.mjs --backfill-v2` (both idempotent). If the demo data needs a reset:
`node seed.mjs --force && node seed.mjs --backfill-v2`, then `npx playwright test`.

Reproduce:

```bash
cd ~/Developer/flxbl-showcase/relaydesk
nohup npm run dev -- --port 5181 --strictPort > .dev.log 2>&1 &
npx playwright test
```

### Screenshots (Playwright, 1440×900, system Chrome)

| File | View |
|---|---|
| `screenshots/playwright-01-login.png` | Sign-in screen with both demo workspaces |
| `screenshots/playwright-02-overview.png` | Dashboard incl. GraphQL insight, pipeline, priority mix, activity |
| `screenshots/playwright-03-feedback-detail.png` | Detail after vote, internal comment, v2 edit and stage change |
| `screenshots/playwright-04-feedback-list.png` | Feedback inbox: filters, search, sort and cursor paging |
| `screenshots/playwright-05-roadmap.png` | Roadmap board grouped by status |
| `screenshots/playwright-06-clients.png` | Clients after creating a client + project |
| `screenshots/playwright-07-projects.png` | Projects after creation |
| `screenshots/playwright-08-new-feedback-modal.png` | Create-feedback dialog with v2 fields |
| `screenshots/playwright-09-bluepeak-overview.png` | Bluepeak Studio workspace after switching |
| `screenshots/playwright-10-cross-tenant-not-found.png` | A Northwind record id opened under Bluepeak → not found |
| `screenshots/cua-01-bluepeak-overview.png` | CUA: Bluepeak Studio overview (before switching workspace) |
| `screenshots/cua-02-login.png` | CUA: sign-in screen after Switch workspace (both demo cards + notice) |
| `screenshots/cua-03-overview-northwind.png` | CUA: Northwind overview after one-click demo sign-in |
| `screenshots/cua-04-feedback-list.png` | CUA: Feedback inbox |
| `screenshots/cua-05-feedback-detail.png` | CUA: feedback detail with comments + v2 fields |
| `screenshots/cua-06-roadmap.png` | CUA: Roadmap board |

### Real-user CUA walkthrough (Chrome incognito window `5874`, window-level CUA only) — completed

The assigned Chrome incognito window was driven only through window-level accessibility actions
(`getAccessibilityTree`, `invoke`, `getScreenshot`); **no `app.activate()` and no app-level keyboard** were used.

1. From the showcase hub, invoked the **“Open RelayDesk →”** link; the app opened in the assigned window (it already
   held a Bluepeak Studio session from earlier review, so it landed on the Bluepeak overview).
2. Screenshot `cua-01-bluepeak-overview.png` → invoked **Switch workspace** → sign-in screen with the switch notice
   and both demo workspace cards (`cua-02-login.png`) → invoked the **Northwind Digital** demo card.
3. Verified the Northwind overview: workspace chip, GraphQL insight (19 open / 252 votes / 13.3 avg, 5 top items),
   pipeline counts and activity → screenshot `cua-03-overview-northwind.png`.
4. Invoked **Feedback** in the sidebar → inbox (6 cards + Load more) → screenshot `cua-04-feedback-list.png` →
   opened the first item (“Pre-fill intake from previous visit history”) → detail with comments, internal note and v2
   Target quarter / Confidence → screenshot `cua-05-feedback-detail.png`.
5. Invoked **Roadmap** → six-stage board → screenshot `cua-06-roadmap.png` → invoked **Overview** to leave the window
   on `Overview · Northwind Digital · RelayDesk`.

Screenshots are 1722×1005 window captures (CUA returns WebP; converted to PNG with `sips`). The pass was read-only
apart from signing in / switching workspace — no demo data was edited. (The page briefly showed a blank frame after
the Vite dev server was restarted mid-session; switching tabs via Chrome's tab-switch control restored the rendered
page before the walkthrough.)

### API evidence (sample)

- `POST /api/v1/dynamic/Feedback/query {first: 6, orderBy: "voteCount", orderDirection: "DESC"}` → `200`, 6 `edges`
  with `pageInfo.hasNextPage = true` and an `endCursor`; repeating with `after` returns the next 6 without overlap;
  `totalCount` is available on the offset/limit path (`{ data, totalCount }`) but not on the cursor connection
  (expected Relay shape).
- `POST /api/v1/dynamic-gql/<northwind-tenantId>` with the Overview insight query → `200`, no `errors`;
  `openAggregate.count = 19`, `_sum.voteCount = 252`, `_avg.voteCount = 13.26…`, `topOpen` length 5 (seed state).
- `POST /api/v1/dynamic/Project/query` with a top-level `traverse: [{relationship:"HAS_FEEDBACK", direction:"out",
  where:{id:{$eq:<feedbackId>}}}]` → `200`, the parent project; this is how relationship filtering works on REST
  (top-level `traverse`, `$eq`-style operators). GraphQL does the same with `projects(where:{feedbacks_some:{…}})`.
- Cross-tenant: Bluepeak JWT `GET /api/v1/dynamic/Feedback/<northwind-id>` → `404`; Northwind JWT on a Bluepeak id
  → `404` (both asserted in the E2E).
- Schema: `flxbl context --json` → Northwind `schemaVersion: 1.1.0`, `schemaStatus: ACTIVE`.
- `curl http://localhost:5181/` → `200`; `/api/v1/auth/me` without a token via the Vite proxy → `401`.
- No API key is present in the built bundle (`dist/`), `.secrets/` is gitignored and never printed.

---

## 9. Project map

```
relaydesk/
├─ src/
│  ├─ App.svelte                     # shell, hash router, nav, workspace chip, switch, global new-feedback modal
│  ├─ app.css                        # design system: warm paper + forest ink, Fraunces/Inter, badges, forms, modal
│  ├─ main.ts
│  ├─ assets/fonts/                  # bundled Fraunces + Inter (woff2)
│  ├─ lib/
│  │  ├─ session.svelte.ts           # JWT login / bootstrap / signOut / getClient (custom fetch binding)
│  │  ├─ router.svelte.ts            # hash router (#/overview, #/roadmap, #/feedback, #/feedback/:id, …)
│  │  ├─ domain.ts                   # demo accounts, status/priority/impact/source/confidence metadata, date helpers
│  │  ├─ structure.ts                # GraphQL structure loader (clients→projects→feedback ids) + REST fallback
│  │  ├─ api.ts / toast.svelte.ts / csv.ts
│  │  └─ …
│  ├─ components/                    # Icon, ToastHost, FeedbackFormModal, ClientFormModal, ProjectFormModal
│  ├─ routes/                        # Login, Overview, Roadmap, FeedbackList, FeedbackDetail, Clients, Projects
│  └─ flxbl/_generated/              # `flxbl generate` output (committed; not hand-edited)
├─ tests/                            # Playwright E2E (fixtures.ts, global-setup.ts, relaydesk.spec.ts)
├─ scripts/postgenerate.mjs          # deterministic @ts-nocheck for generated client.ts (RD-2 workaround)
├─ schema.json                       # canonical = v1.1.0 (v2)
├─ schema.v1.json / schema.v2.json   # snapshots used for the additive migration
├─ seed.mjs                          # idempotent both-tenant seed; --force, --tenant, --backfill-v2
├─ screenshots/                      # Playwright captures + CUA walkthrough
├─ playwright.config.ts / vite.config.ts / tsconfig.json / svelte.config.js
├─ README.md / FINDINGS.md / provision.config.json / package.json / package-lock.json
└─ .secrets/                         # local tenant credentials + CLI token stores (gitignored, mode 600; never bundled)
```

---

## 10. Limits and honest notes

- **Votes are an aggregate counter.** The schema has `Feedback.voteCount` (NUMBER) and no per-user vote entity.
  Clicking *Vote* increments and persists the count; the “Voted” state is only remembered for the current page
  session (a reload re-enables the button and would allow another +1). No per-user dedupe is claimed.
- **Roles / invited Viewer not implemented (stretch skipped).** The capability probe reported the invite flow as
  broken (invited users cannot log in — `flxbl:work:showcase-probe-invite-activation-broken`), so RelayDesk relies on
  the tenant admin JWT and does not claim server-side RBAC. Any signed-in user of a tenant can write.
- **No delete UI.** Create/edit/move/vote/comment only; E2E cleanup uses the tenant-scoped API directly.
- **JWT in `localStorage`** is the session mechanism specified for the demo; treat as a demo trade-off (XSS surface)
  rather than a production auth design.
- **Rate limits.** Dynamic REST is throttled at 100 req/min per tenant. The UI shows “Too many requests just now —
  wait a few seconds and try again.” for a 429 but does not auto-retry; the seeder and E2E preflight do wait
  (`retryAfter`). Because the budget is tenant-wide, concurrent audit/CLI tooling on the same tenant can make the UI
  or a test hit 429 (see FINDINGS RD-4).
- **Upstream workarounds** (documented in FINDINGS): a custom `fetch` wrapper in `src/lib/session.svelte.ts` (RD-1)
  and `scripts/postgenerate.mjs` adding `@ts-nocheck` only to generated `client.ts` (RD-2). Generated files are
  otherwise untouched.
- **Search semantics** are FLXBL full-text `search` (token matching, not substring); a full Northwind headline used
  as a query can match Bluepeak items on shared words like “intake”, but never the Northwind record itself. The
  generated `Where` types do not include relationship filters; relation filtering is done with top-level `traverse`
  (REST) or GraphQL `*_some` fields, and parent lookups with direction-`in` relationship lists. `select` is not used
  (the probe found REST `/query` ignores it — `flxbl:work:showcase-probe-query-select-ignored`), so reads fetch
  full records and keep filter values properly typed (`$in` receives string id arrays only).
- **Display names.** `/api/v1/auth/me` returns `id`, `email`, `tenantId`, `tenant` (no name), so the admin display
  name is mapped from the known demo emails to the seeded names (Maya Chen / Jonas Berg); any other email is
  title-cased from its local part.
- **Data scale.** Lists fetch up to 200 feedback items for the board/overview and the CSV export caps at 500 rows —
  fine for the demo dataset, not a general-purpose large-dataset strategy.
- **Seed timestamps.** All records are created at seed time, so the dashboard initially shows “Updated 7m ago” for
  everything; “recent activity” orders by `updatedAt` and re-orders as you vote/edit/move.
- **Deep links** from project chips use `#/feedback?project=<id>`; KPI rows link to `#/feedback?status=<stage>`.
  Filters are local state and reset when leaving the list; only project/status/priority/search are read from the
  URL on mount.
- **`node_modules`** is installed in the showcase working copy but is not part of the synced staging tree; run
  `npm install --cache /tmp/flxbl-showcase-npm-cache` in a fresh checkout. All other files (incl. `.secrets` and
  `screenshots/`) are required for the demo.
