# HireLoop

A recruitment / applicant-tracking workspace for boutique search firms — built on **FLXBL** (Preact + Vite + TypeScript, port **5184**).

Two independent recruiting firms live on the same schema and codebase: **TalentBridge Search** and **Northstar People**. Each signs in with its own FLXBL tenant user; a JWT from `POST /api/v1/auth/login` is the only credential in the browser — no API key is bundled or stored.

> **Live:** http://localhost:5184 · hub http://localhost:5180 · FLXBL API http://localhost:3001

---

## Why FLXBL

An ATS is a graph: clients → jobs → applications ← candidates, applications → interviews, and every customer wants slightly different fields (equity bands, visa sponsorship, …). FLXBL fits that shape:

- **Runtime tenant schema** — `Client`, `Job`, `Candidate`, `Application`, `Interview` + four relationships, provisioned once per tenant and evolved without a deploy.
- **Generated typed client** — `flxbl generate` → `src/flxbl/_generated` (`createFlxblClient`), used for every Dynamic REST read/write and typed relationship helper.
- **GraphQL insight** — the dashboard's stage funnel, totals and average score are one `client.graphql(tenantId, …)` query; cross-entity link maps come from one reverse GraphQL traversal.
- **Schema evolution** — v1 seeded first, then a non-breaking v2 migration adds `Job.equityBand` and `Candidate.visaSponsorship` on **both** tenants (existing rows keep working; v1 API fields untouched).
- **Multi-tenancy** — each workspace only sees its own data; tenant B's JWT receives **404** for tenant A's record ids (tested).

---

## Demo accounts

Password for both: **`DemoPass2026!`** (shown on the sign-in screen; one-click sign-in per workspace card).

| Workspace | User | Email | Data |
|---|---|---|---|
| **TalentBridge Search** | Alex Morgan · Managing Partner | `hireloop.talentbridge@example.com` | 6 clients · 13 jobs · 27 candidates · 38 applications · 28 interviews |
| **Northstar People** | Riley Chen · Talent Director | `hireloop.northstar@example.com` | 6 clients · 17 jobs · 25 candidates · 43 applications · 32 interviews |

Both data sets are distinct (different companies, roles, candidates, skills and interview pipelines). **Switch workspace** (sidebar) clears the JWT from `localStorage` and returns to the sign-in screen.

---

## Run it

Prerequisites: local FLXBL stack on `:3001` (Postgres/Neo4j/Redis up), Node 22+, npm cache workaround `--cache /tmp/flxbl-showcase-npm-cache`.

```bash
cd ~/Developer/flxbl-showcase/hireloop

# 1. dependencies (playwright uses the system Chrome — no browser download)
npm install --cache /tmp/flxbl-showcase-npm-cache

# 2. provision both tenants (idempotent; writes .secrets/*.json + *.tokens.json)
node ../_shared/provision.mjs provision.config.json

# 3. seed v1 data (idempotent; paced under the 100 req/min Dynamic REST tenant throttle, auto-retries 429)
unset FLXBL_INSTANCE_URL FLXBL_API_KEY
HIRELOOP_INSTANCE_URL=http://localhost:3001 node seed.mjs

# 4. schema v2: diff → migrate → poll COMPLETED → regenerate client → backfill v2 fields
for t in talentbridge northstar; do
  FLXBL_INSTANCE_URL=http://localhost:3001 FLXBL_TOKEN_PATH="$PWD/.secrets/$t.tokens.json" \
    flxbl schema migrate --file schema.v2.json --yes --json
  # poll: FLXBL_INSTANCE_URL=... FLXBL_TOKEN_PATH=... flxbl schema migration-status <migrationId> --json
done
FLXBL_INSTANCE_URL=http://localhost:3001 FLXBL_TOKEN_PATH="$PWD/.secrets/talentbridge.tokens.json" \
  flxbl generate --output src/flxbl/_generated
node scripts/patch-generated.mjs        # see "Generated client" below
HIRELOOP_INSTANCE_URL=http://localhost:3001 node seed.mjs --v2

# 5. dev server
nohup npm run dev -- --port 5184 --strictPort > .dev.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5184/   # 200

# 6. checks
npm run typecheck
npm run build
npx playwright test          # 4 tests, system Chrome headless
node scripts/capture.mjs     # screenshots (dev server must be running)
```

> **Env gotcha:** this shell has `FLXBL_INSTANCE_URL=https://api.flxbl.dev` exported globally. Always override it to `http://localhost:3001` (and `unset FLXBL_API_KEY`) for `flxbl` commands; `seed.mjs` reads `HIRELOOP_INSTANCE_URL` (defaults to localhost) so it is immune.

`.secrets/` holds the provisioned demo credentials, JWTs and CLI token stores (mode 600, gitignored). Never commit or print them.

### What the provisioning / migration actually did

- Provisioned both tenants via `_shared/provision.mjs` (see `.secrets/`), schema v1 `1.0.0` ACTIVE.
- Migration ids (for the record): TalentBridge `a7b049ec-e331-44d2-b8c5-2761be5a725e`, Northstar `db276d96-bb4f-41ae-9c82-b86d4840e3a3` — both **COMPLETED**, `1.0.0 → 1.1.0`, 40/42 nodes, 2 `ADD_FIELD` operations each (`Job.equityBand`, `Candidate.visaSponsorship`), zero breaking changes.
- `schema.v1.json` = seeded version, `schema.v2.json` = migration, `schema.json` = canonical current (v2, `1.1.0`).

---

## Schema

`schema.json` (v2, `1.1.0`). All enums are lowercase in the API; the UI labels them.

| Entity | Fields |
|---|---|
| **Client** | `companyName`* · `industry` · `contactName` · `contactEmail` · `tier` (`standard/preferred/strategic`) · `notes` |
| **Job** | `title`* · `location` · `employmentType` (`full_time/part_time/contract`) · `seniority` (`junior/mid/senior/lead`) · `status` (`open/on_hold/closed`) · `salaryMin` · `salaryMax` · `openedAt` · `workMode` (`onsite/hybrid/remote`) · **`equityBand` (v2)** |
| **Candidate** | `name`* · `email` · `headline` · `skills` (STRING_ARRAY) · `location` · `source` (`referral/linkedin/website/event/outbound`) · `yearsExperience` · **`visaSponsorship` (v2)** |
| **Application** | `stage` (`sourced/screening/interview/offer/hired/rejected`) · `score` (1–5) · `notes` · `appliedAt` |
| **Interview** | `scheduledAt` · `format` (`video/phone/onsite`) · `interviewer` · `outcome` (`pending/passed/failed`) · `feedback` |

**Relationships** (v1 and v2):

- `Client HAS_JOB Job`
- `Job HAS_APPLICATION Application`
- `Candidate SUBMITTED_APPLICATION Application`
- `Application HAS_INTERVIEW Interview`

> **Deviation from the plan brief:** the brief lists `Candidate HAS_APPLICATION Application` too, but FLXBL requires relationship names to be unique within a schema — creating two `HAS_APPLICATION` edges fails with a raw `DATA_INTEGRITY_VIOLATION` (recorded as a finding). The candidate-side edge is therefore named `SUBMITTED_APPLICATION` (same direction/target).

`seed.mjs` is idempotent: entities are matched on natural keys (company name, job title, candidate email, candidate+job application), relationships are only created when missing, and interview loops are compared by a desired-vs-existing signature (interviewer, format, outcome, time-of-day) — an application whose loop differs is repaired; a matching loop is left untouched. Re-running the full seed prints `0 new` everywhere.

---

## Features exercised

**Auth & tenancy**
- Sign-in screen listing both demo workspaces with one-click sign-in (`signin-talentbridge`, `signin-northstar`) *and* a manual email/password form; validation errors; `DemoPass2026!` hint.
- `POST /api/v1/auth/login` → JWT in `localStorage`; `/api/v1/auth/me` validates on every reload; expired/invalid sessions fall back to sign-in with a notice.
- Workspace name visible in the sidebar, the workspace card and the top-bar pill. **Switch workspace** signs out (clears storage) and returns to sign-in.
- Tenant isolation: all reads/writes go through the tenant-scoped JWT + generated client; cross-tenant `GET /api/v1/dynamic/{Entity}/{id}` with the other tenant's JWT → **404**.

**Overview (dashboard)**
- KPI cards: open roles (11), in the pipeline (33), interviews this week (9), offers & hires (5).
- **Stage funnel via GraphQL** — one `client.graphql(tenantId, …)` query with aliased `applicationsCount(where: {stage: …})` per stage + `applicationsAggregate { count _avg { score } }`; shows counts, % of sourced, avg score, closed/rejected, loading/error/retry states.
- **Source mix donut** (LinkedIn / Referral / Website / Event / Outbound), upcoming interviews (next 7 days), open roles, recent applications, recruiter's desk (awaiting feedback, needs screening, visa-sponsorship needs, equity roles).

**Pipeline**
- **Kanban** by stage (`sourced → screening → interview → offer → hired → rejected`) with per-card **Move to stage** select, score stars, source, visa flag, skills; search + role filter; optimistic-free updates via `db.applications.update` (mapped into workspace state).
- Application **drawer**: candidate/role links, stage select with progress track, clickable 1–5 score, notes editor + save, interview loop, **Schedule interview**, **Record outcome**. Drawer → schedule → outcome all stay in sync.
- **Cursor pagination** — List view uses `db.applications.findMany({first: 8, after: endCursor, orderBy: 'appliedAt', orderDirection: 'DESC', includeCount: true})`; Previous/Next, “Showing 1–8 of N”, disabled edges.

**Jobs**
- List with status chips (All / Open / On hold / Closed, counts), search, salary + **equity band (v2)** + applicant counts.
- Job detail: metrics, applications table, role facts incl. `Job.equityBand` (v2 tag), editable **role status** (open/on_hold/closed), client card + contact, source mix bars, **Add application** (preset role).

**Candidates**
- Directory with text search (name/headline/location/email/skills), **skill chips filter (AND)**, source filter, **visa filter (v2)**, sort, “Show more” paging, result counts, active-filter chips, clear all.
- Candidate detail: profile (contact, skills, source, `Candidate.visaSponsorship` v2 badge), applications with job/client/stage/score/notes, **interview loop** (schedule, outcome, feedback, edit debrief), snapshot, add application (preset candidate), schedule interview.

**Clients** — accounts with tier chips, contact, notes, role/application stats, expandable role list linking to job detail, **New client**.

**Interviews** — Upcoming / Completed / All tabs with counts, day-grouped list, pending notice, **Schedule interview**, **Record outcome** (pass / not progressed + required debrief), edit debrief, reschedule, candidate/job links.

**Create flows (modals, all validated, inline errors, busy states, toasts)** — New client, New job, New candidate (skills parsing, visa checkbox), New application (duplicate candidate+job guard, candidate preset or pick, role, stage, score, notes), Schedule interview (application/date/time/format/interviewer/notes, auto-move to Interview if earlier), Record outcome.

**Schema v2 in the UI** — `Job.equityBand` (cards, job facts, drawer, application cards) and `Candidate.visaSponsorship` (directory visa filter, card flag, profile badge, drawer, dashboard desk).

**Polish / states** — warm editorial design system (pine/ivory/ember, serif display), loading skeletons, empty states, error banners with retry, accessible labels, focus-visible rings, Esc/overlay-close modals & drawer, responsive breakpoints, toasts.

### How data is loaded

`WorkspaceProvider` loads `clients`, `jobs`, `candidates`, `applications`, `interviews` with the generated client's Dynamic REST collections (5 parallel `findMany`) plus **one** GraphQL traversal that returns the relationship link map (`clients→jobs`, `jobs→applications→interviews`, `candidates→applications`). 6 requests total instead of 40+ N+1 relationship calls. Mutations update the in-memory workspace map; explicit "refresh workspace" re-fetches.

---

## Verification evidence

Run from `~/Developer/flxbl-showcase/hireloop` (dev server on 5184, local FLXBL on 3001):

| Check | Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`, strict) | **pass** (0 errors) |
| `npm run build` (`vite build`) | **pass** — 37 modules, `dist/assets/index-*.js` ≈ 153 kB (gzip 41.6 kB), CSS 63 kB (gzip 12.5 kB) |
| `npx playwright test` — system Chrome `channel: 'chrome'`, headless, 1600×1000 | **4 passed (12.0s)** |
| Seed | TalentBridge 6 clients · 13 jobs · 27 candidates · 38 applications · 28 interviews; Northstar 6 · 17 · 25 · 43 · 32; re-runs idempotent (0 new) |
| Schema evolution | both tenants `1.0.0 → 1.1.0` **COMPLETED** (ids above), 2 `ADD_FIELD` ops, migration status `progress: 100`; client regenerated (`entityCount 5`, `relationshipCount 4`) and v2 fields backfilled (TB 13 jobs + 9 candidates; NS 17 jobs + 6 candidates) |
| Cross-tenant isolation | B JWT → `GET /api/v1/dynamic/Job|Application|Candidate/{A-id}` = **404**; list ids disjoint; GraphQL `job(id: A)` in B tenant = `null`; A's token on B's tenant path rejected (403) |
| Dev server | `GET http://localhost:5184/` → 200; `/api/v1/auth/me` via Vite proxy → 401 without token |
| CUA walkthrough | **partial / blocked** — see below |

### E2E tests (`tests/hireloop.spec.ts`, `playwright.config.ts`)

`npx playwright test` → `4 passed (12.0s)` (Chrome via `channel: 'chrome'`, headless; `workers: 1`):

1. **happy path** — sign-in → GraphQL funnel + KPIs → v2 equity band on job detail → candidate search (`Kafka` → 3) + skill chip (Figma → 3) → create candidate (validation, visa) → create application → kanban stage moves Sourced→Screening→Interview → drawer → schedule interview → validation + record outcome (passed + feedback) → candidate profile shows app + interview → list cursor pagination Next (9–16) / Previous (1–8).
2. **tenant switch** — Northstar signs in: workspace name, 14 open jobs, Northstar clients only (no Halcyon Pay), candidate search scoped (Nia found, Amara not), jobs scoped; Switch workspace clears `hireloop.session.v1`; signing back into TalentBridge shows Amara, not Nia.
3. **cross-tenant isolation** — API-level as above (log in both via `/auth/login`, `/auth/me`, Dynamic REST + GraphQL).
4. **bad password** — clear error (`login-error`), stays on sign-in, no session stored.

The happy path is additive (one `Maya E2E …` candidate/application/interview per run); the seed counts in this README are the seeded baseline. The suite tolerates the shared local auth throttle: demo sign-in and API login retry after a 429 window (the local stack's per-IP auth limits are shared by all five showcase apps). Screenshots written by the suite: `screenshots/e2e-01-login.png`, `e2e-02-pipeline.png`, `e2e-03-candidate-profile.png`, `e2e-04-northstar-clients.png`.

### Screenshots (`screenshots/`)

Playwright capture (`node scripts/capture.mjs`, 1600×1000):
`01-login.png`, `02-overview.png`, `03-pipeline-board.png`, `04-pipeline-list.png`, `05-candidates.png`, `06-candidate-detail.png`, `07-jobs-list.png`, `08-job-detail.png`, `09-clients.png`, `10-interviews.png`, `11-application-drawer.png`, `12-new-application-modal.png`, plus the four `e2e-*.png` above.

### CUA real-user walkthrough — outcome

Using **only window 5903** (the assigned incognito window), from the hub at `http://localhost:5180/`:

- Read the window accessibility tree; the hub rendered (`AXWebArea` present) and the **“Open HireLoop →”** link (`AXLink`, url `http://localhost:5184/`) was invoked with `win5903.invoke(...)` → `dispatched: true`.
- Chrome navigated: URL `localhost:5184`, tab title became **“Overview · HireLoop”**, i.e. the app booted and the authenticated overview route ran (a session already existed in the shared incognito profile from another window).
- **However the assigned window was unusable for a visual/interaction walkthrough**: after navigating to the app the window's accessibility tree lost its `AXWebArea` entirely (6 kB tree, only Chrome chrome), and `getScreenshot()` returned a dark unpainted surface — also dark for the hub while the hub's AX tree was intact. Reload, back-to-hub, and re-invoking the link gave the same result. No `app.activate()` or app-level keyboard was used. Evidence: `screenshots/cua-5903-occluded.png`. Window 5921 (not assigned to me) was showing “Pipeline · HireLoop” and was not operated by me.
- Real-user flows were therefore verified through the Playwright system-Chrome runs above rather than a completed CUA click-through. The hub → Open HireLoop navigation itself succeeded.

---

## Findings

Full detail with repro, expected/actual, impact and **fix plan** in [`FINDINGS.md`](./FINDINGS.md).

HireLoop-recorded memory WorkItems (`ABOUT showcase-hireloop`, `RECORDED_IN flxbl:session:2026-12-19-flxbl-showcase`, status `open`):

- `flxbl:work:showcase-hireloop-duplicate-relationship-name` — P2 — duplicate relationship names → 422 `DATA_INTEGRITY_VIOLATION` leaking Prisma internals (renamed edge workaround).
- `flxbl:work:showcase-hireloop-optional-string-empty-default` — P3 — additive optional STRING field backfilled `""` instead of null/absent.
- `flxbl:work:showcase-hireloop-application-reverse-traversal` — P3 — GraphQL `Application` has no `job`/`candidate` edge (target side not traversable).

Encountered in HireLoop, already recorded by RelayDesk/probe (referenced, **not duplicated**): `showcase-relaydesk-client-fetch-binding` (P1, detached fetch → “Illegal invocation”), `showcase-relaydesk-codegen-ts2352` (strict TS errors in generated `client.ts`), `showcase-relaydesk-tenant-throttle-429` (Dynamic REST tenant throttle 100/min vs 300 config default), `showcase-register-throttle-ux` (shared-IP registration throttle).

---

## Generated client — workaround (documented)

`flxbl generate` (CLI 0.9.0) output is committed in `src/flxbl/_generated/`. Two FLXBL defects affect a strict browser build:

1. **TS2352 in generated `client.ts`** — relationship `.list()` casts `Promise<{items: Record<string, unknown>[]}>` directly to the typed array (`as Promise<{items: Job[]; …}>`), which TS 5.9 rejects under `strict`. `scripts/patch-generated.mjs` widens those four casts to `as unknown as Promise<…>` (behaviour-neutral, idempotent). **Run it after every `flxbl generate`.** (Memory: `showcase-relaydesk-codegen-ts2352`.)
2. **Detached `fetch` in the SDK (0.6.0, then published as `@flxbl-dev/client`)** — it stored `globalThis.fetch` and called it as `this.fetchFn(...)`, which throws `Illegal invocation` in Chrome. Fixed upstream in `@sarbu89/client@0.7.0`; `makeClient()` still passes `fetch: window.fetch.bind(window)` to `createFlxblClient`. (Memory: `showcase-relaydesk-client-fetch-binding`.)

`patch-generated.mjs` is a post-generation step, not a hand edit of generated code; regenerate then patch whenever the schema changes.

---

## Limitations / remaining gaps

- **CUA window 5903 blank** (see above): the real-user in-window walkthrough could not be completed visually; Playwright system-Chrome E2E and captures stand in. Window 5921 was not used by me.
- **CSV export** (stretch) not implemented.
- **Candidate “Show more”** paging is client-side; real **cursor pagination** is implemented on the Pipeline List view (8/page, `first`/`after`/`endCursor`).
- **No drag-and-drop** on the kanban — stage moves use an accessible per-card `<select>` (and the drawer stage select).
- **Editing** is limited to application stage/score/notes, interview outcome/feedback/interviewer and job status; jobs, candidates, clients and interviews have no full edit form after creation; there are **no delete flows** (hence no destructive-action confirmations to exercise).
- **Sorting/filters are client-side** for the directory/board (workspace data is small); server-side `where`/search is not relied on for candidate skills.
- **`select` is ignored by REST `/query`** (returns all fields) and REST `where` type coercion is loose — per the probe findings; the app never relies on `select` and validates input client-side. Keep values properly typed.
- **Server-side RBAC is not a security boundary** for this demo (probe found Viewer can mutate schema/identity/webhook config; GraphQL nested resolvers can exceed API-key scopes; invites are broken) — HireLoop does not rely on invited users or API-key scopes; it uses tenant JWT auth and never ships an API key.
- **Rate limits**: Dynamic REST tenant bucket defaults to 100 req/min on the controller (not 300); shared per-IP auth throttles affect the local five-app environment. Seeds are paced at 750 ms/req and retry 429; E2E retries 429 sign-ins. A viewer demo with a second role/user was skipped.
- **v2 existing-row semantics**: migrated optional STRING fields read as `""` (not null) on legacy rows — UI treats empty as unset.
- **No realtime/multi-tab sync** — workspace state is per-tab; “Refresh workspace” re-fetches.
- **Currency/locale** is GBP/en-GB and dates are local-time formatted; the app assumes Europe/Amsterdam demo dates for seeded interviews.
- The app was verified against local FLXBL only (no production hosting / CI).

---

## Project layout

```
src/
  app.tsx                 auth boot, providers, hash routing
  main.tsx                entry
  styles.css              design system (pine / ivory / ember)
  lib/                    auth, store (auth + toasts + workspace), actions, format, router
  components/             Icon, ui (avatars/badges/modal/fields), Shell, modals, ApplicationDrawer, AppPanels
  pages/                  Login, Overview, Pipeline, Jobs(+detail), Candidates(+detail), Clients, Interviews
  flxbl/_generated/       flxbl generate output (regenerate, do not hand-edit)
scripts/
  patch-generated.mjs     post-codegen TS2352 workaround
  capture.mjs             Playwright screenshot capture
tests/hireloop.spec.ts    Playwright E2E (4 tests)
schema.v1.json · schema.v2.json · schema.json
seed.mjs                  idempotent seed for both tenants (+ --v2 backfill)
playwright.config.ts · vite.config.ts · tsconfig.json · index.html
screenshots/ · FINDINGS.md · README.md
.secrets/                 provisioned credentials / token stores (gitignored, mode 600)
```

---

## Lead integration update (19 Dec 2026, after hand-off)

- **E2E hardened + re-run from showcase** (`npx playwright test` → **4 passed, 8.0s**, exit 0): after E2E
  runs grew the talent pool, the `Figma` chip can fall outside the default top-12 chips, so the test
  expands `All N skills` when needed; and the new-application modal waits until its open-effect has
  initialised the Role select before overriding it (then asserts the chosen value). No product change.
- **CUA completed by lead** in window 5903 after raising the occluded window with `AXRaise` and clicking
  Reload: Northstar People overview → Switch workspace → TalentBridge Search overview → Pipeline board.
  Screenshots `screenshots/cua-lead-01..03-*.png`.
- Final `npm run typecheck` + `npm run build` pass from the showcase path; the portfolio audit confirmed
  both tenants ACTIVE at v1.1.0 and 6/6 cross-tenant GET-by-id probes → 404.
- Known data note: E2E creates additive `Maya E2E …` candidates/applications/interviews in
  TalentBridge; the seeded baseline counts in this README are unchanged.
