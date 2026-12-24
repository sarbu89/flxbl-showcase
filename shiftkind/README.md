# ShiftKind

**Volunteer & program coordination for community nonprofits** — a real, multi-tenant product on FLXBL.
Vue 3 + Vite + TypeScript · port **5183** · canonical tenant schema **v1.1.0** (evolved live from v1.0.0).

ShiftKind is the calm home for a small nonprofit's programs, shifts, rosters and hours. Coordinators see
what is coming up and how full each roster is, sign volunteers up to shifts, mark attendance, credit hours,
and add the programs, shifts and people that keep the work going. Two independent organizations share the
same product: **Riverside Mutual Aid** (food, shelter, reading, cleanups, wellness) and **BrightPaths
Foundation** (tutoring, family literacy, green corridors, community health) — each with its own FLXBL tenant,
JWT, schema and realistic, distinct data.

---

## Demo accounts

Password for both: **`DemoPass2026!`** (shown on the sign-in screen; both accounts are listed there as
one-click buttons that fill the form and sign in).

| Workspace | Coordinator | Email | Tenant ID |
|---|---|---|---|
| Riverside Mutual Aid | Nora Ellis | `shiftkind.riverside@example.com` | `4de68052-7ace-4956-8f6e-1dc13216da63` |
| BrightPaths Foundation | Priya Shah | `shiftkind.brightpaths@example.com` | `6c28bd7f-977a-48c3-aee9-fd7d32106fca` |

- The browser never holds an API key. Sign-in calls `POST /api/v1/auth/login`, stores the returned JWT in
  `localStorage` (`shiftkind.token.v1`), validates it with `GET /api/v1/auth/me` on every reload, and every
  data call goes through `createFlxblClient({ instanceUrl: window.location.origin, accessToken })` (same-origin
  `/api` via the Vite proxy).
- **Switch workspace** (sidebar) clears the token, returns to sign-in with a notice, and lets you enter the
  other organization. Cross-tenant IDs are not readable in another workspace: the UI shows a not-found state
  and a BrightPaths JWT requesting a Riverside shift gets **404**.

## Why FLXBL

The domain is a graph — `Program → Shift → Signup ← Volunteer` — and every nonprofit wants slightly different
fields and workflows. FLXBL gives ShiftKind:

- a **runtime tenant schema** per organization with generated typed collections (`src/flxbl/_generated`);
- a **graph data plane** where a signup is a node linked from both the shift and the volunteer (no join tables);
- **Dynamic REST** for CRUD and Relay-style cursor pagination on shifts;
- **GraphQL** for one-traversal insights (hours by program) and a whole-workspace snapshot in a single request;
- **live schema evolution** — ShiftKind seeded and shipped on v1.0.0, then migrated both tenants to v1.1.0
  (`Shift.transportNeeded`, `Volunteer.emergencyContact`) without downtime or a backend deploy;
- **JWT auth with per-tenant isolation** and a generated typed client.

## How to run

Prerequisites: the local FLXBL stack on `http://localhost:3001` (PostgreSQL + Neo4j + Redis), MailDev on
`:1080` for provisioning, Node 22+, and Google Chrome for the Playwright/CUA flows. Dependencies are already
installed in this folder.

```bash
cd ~/Developer/flxbl-showcase/shiftkind
npm install --cache /tmp/flxbl-showcase-npm-cache      # only if node_modules is missing
npm run dev -- --port 5183 --strictPort                 # http://localhost:5183
```

The dev server in this session was started detached with:

```bash
nohup npm run dev -- --port 5183 --strictPort > .dev.log 2>&1 &
```

### First-time provisioning from scratch (already done for these tenants)

```bash
# 1) tenants + first schema + data-plane key (reads MailDev activation code)
node ../_shared/provision.mjs provision.config.json
# 2) seed v1 core records for both tenants
node seed.mjs --stage v1
# 3) migrate both tenants to v1.1.0 (additive, non-breaking)
export FLXBL_INSTANCE_URL=http://localhost:3001
FLXBL_TOKEN_PATH="$PWD/.secrets/riverside.tokens.json"   flxbl schema migrate --file schema.v2.json --yes --json
FLXBL_TOKEN_PATH="$PWD/.secrets/brightpaths.tokens.json" flxbl schema migrate --file schema.v2.json --yes --json
# poll each migrationId returned above until COMPLETED:
FLXBL_TOKEN_PATH="$PWD/.secrets/riverside.tokens.json"   flxbl schema migration-status <migrationId> --json
# 4) regenerate the typed client for the active v1.1.0 schema + apply the strict-TS cast fix
FLXBL_TOKEN_PATH="$PWD/.secrets/riverside.tokens.json" flxbl generate --output src/flxbl/_generated
node scripts/postgenerate.mjs
# 5) populate the v2 fields on the seeded records
node seed.mjs --stage v2
```

`.secrets/` holds demo credentials, JWT token stores and API keys — it is gitignored and never printed.
On a tenant that is already migrated, plain `node seed.mjs` (stage `all`) is a safe idempotent re-run.

**Env gotcha:** this machine exports `FLXBL_INSTANCE_URL=https://api.flxbl.dev`, so CLI commands and manual
seeding must set `FLXBL_INSTANCE_URL=http://localhost:3001`. `seed.mjs` deliberately ignores
`FLXBL_INSTANCE_URL` and targets localhost (override with `--instance` or `SHIFTKIND_INSTANCE_URL`).

**Throttle gotcha:** Dynamic REST and GraphQL each allow **100 requests / minute per tenant** in this local
stack (`TENANT_THROTTLE_LIMIT`). `seed.mjs` paces at ~650 ms/request with 429 + `retry-after` backoff; the app
loads whole workspace state with **one GraphQL snapshot** so a page load is 1–3 requests. Do not add
per-relationship REST fan-out to page loads.

### Verification commands

```bash
npm run typecheck     # vue-tsc -p tsconfig.app.json --noEmit
npm run build         # vue-tsc + vite build → dist/
npx playwright test   # 5 E2E tests against the running dev server (system Chrome, headless)
node scripts/screenshots.mjs   # optional: re-capture the Playwright screenshots
```

## What you can do (demo tour)

1. **Sign in** — `/sign-in` lists both demo accounts; click one to fill + sign in in one go, or use the
   manual email/password form (with client-side validation). Session survives reload via `/auth/me`.
2. **Overview** (`/overview`) — greeting, four stat cards (upcoming shifts, active volunteers, hours served
   + confirmed on the books, upcoming fill rate), **Next up** shifts with fill bars and v2 *Transport needed*
   badges, a **Hours by program** chart fed by `client.graphql(tenantId, …)` (programs → shifts → signups),
   **Roster gaps** (<60% filled) and newest volunteers.
3. **Shifts** (`/shifts`) — cursor-paginated list (`first`/`after`, "Load more shifts"), date segmented filter
   (Upcoming / Past / All), status filter, full-text search, capacity fill bars, status/transport badges.
4. **Shift detail** (`/shifts/:id`) — roster fill summary, seat split (confirmed / attended / no-show /
   cancelled), roster rows with volunteer links, notes, hours; **Add volunteer** (creates a `Signup` node and
   both `Shift HAS_SIGNUP Signup` + `Volunteer MADE_SIGNUP Signup` relationships, with rollback if a link
   fails); **Mark attended** (credits the shift's scheduled hours); **Edit** signup status/hours/notes;
   **Export CSV** roster; **Repeat next week** (copies the shift +7 days, no signups); **Cancel shift**
   (confirmation dialog; roster kept; reopen possible). A seat filling/opening flips Open ↔ Full
   automatically.
5. **Programs** (`/programs`, `/programs/:id`) — program cards with shift counts, upcoming fill, hours served
   and volunteers; create program (validated modal); program detail lists its shifts and schedules a new shift
   in-context.
6. **Volunteers** (`/volunteers`, `/volunteers/:id`) — directory with search (name/email/skills/availability),
   skill filter from the live skill list, status filter, add/edit volunteer (multi-skill tag input,
   availability checkboxes, **v2 emergency contact**), profile with hours served / confirmed, attendance
   counts and full signup history. Directory CSV export.
7. **Create shift** (`New shift` on dashboard/shifts/program) — program select, title, start/end
   (`datetime-local`), place, capacity, status, **v2 Transport needed** flag, notes; validates required fields
   and end > start.
8. **Switch workspace** — sidebar button; sign in to the other tenant; verify its own data (BrightPaths
   Tutoring etc.) and that the previous tenant's records are not visible.

## Schema

Canonical schema (v2) is **`schema.json`** = **`schema.v2.json`**; the original v1 is preserved as
**`schema.v1.json`**.

### Entities (v1.1.0)

| Entity | Fields |
|---|---|
| **Program** | `name` (searchable), `category` ∈ food/housing/education/environment/health, `summary` (TEXT), `status` ∈ active/upcoming/archived, `startDate`, `endDate` |
| **Shift** | `title` (searchable), `startsAt`, `endsAt`, `location` (searchable), `capacity` (NUMBER), `notes` (TEXT), `status` ∈ open/full/cancelled, **`transportNeeded` (BOOLEAN, v2)** |
| **Volunteer** | `name` (searchable), `email` (searchable), `phone`, `skills` (STRING_ARRAY), `availability` (STRING_ARRAY), `status` ∈ active/inactive, **`emergencyContact` (STRING, v2)** |
| **Signup** | `status` ∈ confirmed/attended/no_show/cancelled, `hours` (FLOAT), `notes` (TEXT) |

### Relationships

- `Program HAS_SHIFT Shift` (ONE_TO_MANY) — a program's shifts
- `Shift HAS_SIGNUP Signup` (ONE_TO_MANY) — the roster
- `Volunteer MADE_SIGNUP Signup` (ONE_TO_MANY) — who signed up

Signups are nodes linked from both the shift and the volunteer; the roster UI resolves `Signup ← MADE_SIGNUP ←
Volunteer` through the GraphQL snapshot. (`Select` on REST `/query` is ignored by the backend — ShiftKind never
relies on `select`.)

### Schema evolution evidence (v1.0.0 → v1.1.0)

Both tenants were seeded on v1.0.0, then migrated with
`flxbl schema migrate --file schema.v2.json --yes --json` (`--json` output saved in `.migrate-*.json`) and polled
with `flxbl schema migration-status <id> --json`:

| Tenant | Migration ID | From → To | Result |
|---|---|---|---|
| Riverside Mutual Aid | `64bddd62-3934-4dc7-a545-3372f5793f55` | 1.0.0 → 1.1.0 | **COMPLETED**, progress 100, 34/34 nodes, operations `ADD_FIELD` ×2 |
| BrightPaths Foundation | `d69f4203-e75d-42ab-a2c2-760798fe2552` | 1.0.0 → 1.1.0 | **COMPLETED**, progress 100, 34/34 nodes, `ADD_FIELD` ×2 |

`flxbl schema validate --file schema.v2.json --json` → `{valid:true, errors:[], breakingChanges:[]}`;
`flxbl schema diff` listed only the two added fields. The client was regenerated against v1.1.0
(`schemaVersion: 1.1.0`, `transportNeeded` / `emergencyContact` now in `entities.ts` + `create-dtos.ts`), then
`node seed.mjs --stage v2` populated the new fields on **all** existing records: Riverside — 4 transport
flags + 16 emergency contacts; BrightPaths — 4 transport flags + 14 emergency contacts. Pre-migration records
kept working throughout.

## Seed data (`seed.mjs`)

Idempotent, natural-key matched, two distinct datasets, dates anchored to the day of first seeding:

| Tenant | Programs | Shifts | Volunteers | Signups | v2 flags |
|---|---|---|---|---|---|
| Riverside Mutual Aid | 5 | 18 | 16 | 88 | 4 transport-needed shifts · 16 emergency contacts |
| BrightPaths Foundation | 4 | 17 | 14 | 94 | 4 transport-needed shifts · 14 emergency contacts |

Riverside: Riverside Food Pantry, Winter Warmth Shelter, Reading Buddies, Riverfront Cleanup Crew, Community
Wellness Clinic. BrightPaths: BrightPaths Tutoring, Family Literacy Nights, Green Corridors, Community Health
Ambassadors. Shifts span past + upcoming + cancelled + full-capacity states; signups cover confirmed, attended
(with hours/notes), no_show and cancelled. `--stage v1` (core records only), `--stage v2` (v2 field enrichment),
default `all`; `--tenant riverside|brightpaths` narrows. Re-runs match programs by name, volunteers by email,
shifts by title and signups by shift+volunteer; missing links are repaired and orphan Signup nodes from an
interrupted run are cleaned up.

## FLXBL capabilities exercised

| Capability | Where |
|---|---|
| JWT login + `/auth/me` session recovery | `src/lib/api.ts`, `src/lib/session.ts`, `SignInView.vue` |
| Generated typed client (`createFlxblClient`, collections, `findById`, `create`, `update`, relationship helpers) | `src/flxbl/_generated`, `src/lib/data.ts` |
| Dynamic REST queries: `where` (`$gte`/`$lt`), full-text `search`, `orderBy`, `includeCount`-free cursor `first`/`after` + `pageInfo` | `loadShiftsPage`, ShiftsView |
| GraphQL: `client.graphql(tenantId, …)` nested traversal for **hours by program** + workspace snapshot | `loadHoursByProgram`, `loadSnapshot` |
| Relationships: `Program HAS_SHIFT Shift`, `Shift HAS_SIGNUP Signup`, `Volunteer MADE_SIGNUP Signup`; `direction: 'in'` reversing for program/volunteer attribution | `createShift`, `createSignupForShift`, snapshot |
| Fail-fast multi-step write + compensation | `createSignupForShift` (Signup node → HAS_SIGNUP → MADE_SIGNUP; rollback link + delete node on failure), `createShift` (delete shift if HAS_SHIFT fails) |
| Schema evolution + codegen | `schema.v1.json` → `schema.v2.json`, migrations above, regenerated client |
| v2 fields live in UI | transport badges + shift form flag; emergency contact on volunteer cards/profile/form |
| Tenant isolation | separate tenants/JWTs; UI not-found on foreign id; test asserts B token `GET /dynamic/Shift/<A id>` → **404** |
| Cursor pagination | Shifts "Load more" (`first: 6`, `after: endCursor`, `hasNextPage`/`endCursor`) |
| Stretch | repeat next week, roster + directory CSV export, auto Open↔Full, cancel confirm/reopen |

## Project map

```
schema.json / schema.v2.json / schema.v1.json     canonical + v1 schema
seed.mjs                                          idempotent two-tenant seed (stage v1 / v2)
scripts/postgenerate.mjs                          strict-TS cast fix for generated client.ts
scripts/screenshots.mjs                           Playwright screenshot capture
src/flxbl/_generated/                             generated typed client (do not hand-edit; postgenerate only)
src/lib/{api,session,db,data,format,labels,toast,csv,errors,useLoader}.ts
src/components/{AppShell,Icon,StatusBadge,FillBar,ModalDialog,Toasts,ShiftFormModal,ProgramFormModal,VolunteerFormModal}.vue
src/views/{SignIn,Dashboard,Shifts,ShiftDetail,Programs,ProgramDetail,Volunteers,VolunteerDetail}View.vue
tests/shiftkind.spec.ts                           Playwright E2E (5 tests)
screenshots/                                      Playwright + CUA evidence
FINDINGS.md                                       FLXBL bugs/misalignments + fix plans + memory IDs
```

## Verification evidence

- **`npm run typecheck`** → exit 0 (`vue-tsc -p tsconfig.app.json --noEmit`, no errors).
- **`npm run build`** → exit 0: Vite 7.3.8, 97 modules transformed; `dist/index.html` 0.90 kB, CSS 63.98 kB
  (gzip 11.87), JS 240.44 kB (gzip 78.82).
- **E2E** (`npx playwright test`; `chromium.launch({ channel: 'chrome', headless: true })`, 1440×980,
  workers 1): **5 passed** — sign-in/dashboard/GraphQL/v2/reload; tenant switch + UI/API isolation (B token →
  404); cursor pagination + date/status filters + search; create program → volunteer → shift → signup → mark
  attended → edit hours; auto-full + repeat next week + CSV + cancel confirm/reopen. Known teardown gap:
  after the full suite Playwright can report a worker-teardown error after the CSV-download test
  (`browser.close()` in `afterAll` hangs; the 5 tests themselves pass). Running that test alone passes
  cleanly in ~9 s and the suite's four other tests pass as a group; see Limitations.
- **CUA real-user pass** (assigned Chrome incognito window 5894, window-level AX only; hub → "Open ShiftKind"
  link → one-click Riverside demo → dashboard → first upcoming shift roster → "Switch workspace" → BrightPaths
  demo → dashboard). Screenshots: `screenshots/cua-01-dashboard-riverside.png`,
  `cua-02-shift-roster.png`, `cua-03-dashboard-brightpaths.png`. CUA confirmed the workspace name, GraphQL
  chart, transport badges, roster "5 / 8 filled", Mark attended / Edit buttons and the switch-workspace notice.
- **Playwright screenshots**: `screenshots/01-signin.png`, `02-dashboard-riverside.png`, `03-shifts.png`
  (the screenshot script stalled after these three on the roster step; CUA covers the roster + BrightPaths).
- **Live**: `curl http://localhost:5183/` → 200; Vite dev server running detached from the app directory.

## Known limitations & gaps

- **Throttle-aware by design.** A naive REST fan-out exceeds the 100 req/min per-tenant throttle; the app
  therefore uses one GraphQL snapshot per page. Data caps: snapshot queries use `limit: 100` for programs,
  shifts and volunteers (fine for a small nonprofit showcase; larger tenants would need paginated snapshots).
- **CSV download / browser teardown** — the Playwright suite's afterAll `browser.close()` can hang after the
  CSV-download test; the tests pass but the worker teardown error is a known gap (not retried/fixed in the
  time-box). CUA and individual runs confirm the app behaviour.
- **Playwright screenshot script** completes 3 of 11 planned shots before stalling on the roster step;
  `screenshots/` therefore mixes those with the three CUA captures. Re-run `node scripts/screenshots.mjs` to
  re-capture.
- **No edit/delete for Programs or Shifts** (create + status/repeat only); the FLXBL backend has no
  transactions, so multi-node writes (shift + HAS_SHIFT, signup + 2 links) use explicit fail-fast cleanup
  rather than atomicity.
- **Viewer-role check not implemented** (stretch). The probe found RBAC gaps in FLXBL itself — ShiftKind
  does not claim server-side role enforcement beyond JWT tenant isolation.
- **No realtime/polling**; data refreshes on navigation/mutation. No dark mode. Single-page app assumes a
  modern browser (ES2022, CSS grid).
- **E2E adds records**: the happy-path/extras tests create uniquely named `E2E …` programs/volunteers/shifts
  in the Riverside tenant (they do not delete them). Seed state itself is untouched; re-running E2E is safe.
- **Known FLXBL limitations this app works around** (not app bugs): REST `/query` ignores `select`; JSON
  filter values must be correctly typed; `@sarbu89/client` 0.6.0 (the old `@flxbl-dev` package) needed `fetch` bound to `window` — fixed upstream in 0.7.0; generated
  relationship casts fail strict TS (patched by `scripts/postgenerate.mjs`); register-ip throttle blocked
  concurrent showcase provisioning (lead cleared derived throttle state). See `FINDINGS.md`.

## Findings

See [`FINDINGS.md`](FINDINGS.md). New ShiftKind WorkItems in the FLXBL memory graph (component
`showcase-shiftkind`, session `flxbl:session:2026-12-19-flxbl-showcase`):

- `flxbl:work:showcase-shiftkind-codegen-ts2352` — generated relationship-list casts fail strict TypeScript (P2).
- `flxbl:work:showcase-shiftkind-fanout-throttle` — 100 req/min tenant throttle breaks relationship fan-out;
  GraphQL-snapshot workaround (P2, follow-up).

Relevant findings already recorded by the probe/lead (referenced, not duplicated):
`flxbl:work:showcase-relaydesk-client-fetch-binding`, `flxbl:work:showcase-register-throttle-ux`,
`flxbl:work:showcase-probe-query-select-ignored`, `flxbl:work:showcase-probe-graphql-nested-scope-bypass`,
`flxbl:work:showcase-probe-viewer-control-plane-writes`, `flxbl:work:showcase-probe-cross-tenant-non404`.
