# FLXBL Showcase — five real products, one schema-driven backend

**Live hub → <http://localhost:5180/>** · Local stack: FLXBL API `http://localhost:3001`, admin UI
`http://localhost:5173`, MailDev `http://localhost:1080`.

Five working, multi-tenant products built **on FLXBL as the backend** — different industries, five
lightweight frontend stacks, two isolated FLXBL tenants each. Everything is a real local app backed by
the local FLXBL stack (Dynamic REST, GraphQL, generated typed client, schema evolution, relationships).
A sixth, adversarial capability probe exercised the platform across the API/CLI/admin UI to find what
works and what does not.

> Demo password for every workspace: **`DemoPass2026!`** (demo accounts are listed on each login screen).
> All data is fictional and local-only.

## What is live

| App | Vertical | Frontend | Complexity | URL | Walk through |
|---|---|---|---|---|---|
| **RelayDesk** | Agency client feedback & roadmap | Svelte 5 + Vite | Medium | <http://localhost:5181/> | [README](./relaydesk/README.md) · [findings](./relaydesk/FINDINGS.md) |
| **FieldLedger** | Field service & equipment maintenance | React 19 + Vite | High | <http://localhost:5182/> | [README](./fieldledger/README.md) · [findings](./fieldledger/FINDINGS.md) |
| **ShiftKind** | Volunteer & program coordination | Vue 3 + Vite | Medium-High | <http://localhost:5183/> | [README](./shiftkind/README.md) · [findings](./shiftkind/FINDINGS.md) |
| **HireLoop** | Recruitment / applicant tracking | Preact + Vite | High | <http://localhost:5184/> | [README](./hireloop/README.md) · [findings](./hireloop/FINDINGS.md) |
| **Stockroom** | Inventory & purchasing | Vanilla TypeScript + Vite | High | <http://localhost:5185/> | [README](./stockroom/README.md) · [findings](./stockroom/FINDINGS.md) |

The hub at <http://localhost:5180/> is the designed entry point: portfolio, demo accounts, what was
built, what FLXBL did well and the short list of fixes. Fully self-contained HTML/CSS/JS (no build).

## Demo workspaces (each is a separate FLXBL tenant)

| App | Tenant A | Tenant B |
|---|---|---|
| RelayDesk | Northwind Digital — `relaydesk.northwind@example.com` | Bluepeak Studio — `relaydesk.bluepeak@example.com` |
| FieldLedger | Apex Facilities — `fieldledger.apex@example.com` | Harbor Mechanical — `fieldledger.harbor@example.com` |
| ShiftKind | Riverside Mutual Aid — `shiftkind.riverside@example.com` | BrightPaths Foundation — `shiftkind.brightpaths@example.com` |
| HireLoop | TalentBridge Search — `hireloop.talentbridge@example.com` | Northstar People — `hireloop.northstar@example.com` |
| Stockroom | Cedar & Co. Hardware — `stockroom.cedar@example.com` | Volt Supply — `stockroom.volt@example.com` |

One-click demo cards on each login screen; use "Switch workspace" to hop between tenants. The browser
holds only a FLXBL **workspace-user JWT** (from `POST /api/v1/auth/login`); no API keys are in any bundle.

## Try it in 5 minutes

1. Open the hub <http://localhost:5180/>, pick **RelayDesk**, click the **Northwind Digital** demo card.
2. Look at the GraphQL insight, search/filter the feedback list, open a feedback item (v2 fields
   `targetQuarter` / `confidence`), add a comment, move a stage.
3. **Switch workspace** to Bluepeak Studio — different data; the old item is not found. (The audit
   confirms the API agrees: tenant B's JWT gets **404** for tenant A's record ids.)
4. Repeat for the other four apps: FieldLedger (assign a technician + edit assignment edge props, log
   inspection), ShiftKind (sign a volunteer up to a shift, mark attended), HireLoop (move a kanban
   stage, schedule an interview), Stockroom (receive/issue stock, open a PO with ORDERS line items).
5. Open the FLXBL admin UI <http://localhost:5173/> and sign in with any demo email/password to see the
   schema v1.1.0, tenant data and API usage; MailDev <http://localhost:1080/> shows activation emails.

## What each app proves (FLXBL surface exercised)

- **Dynamic REST** via the generated typed client: CRUD, `where`/`$in`/`$contains`/`$and`/`$or`/`$isNull`,
  full-text `search`, sorting, offset and cursor pagination, `includeCount`, batch endpoints.
- **GraphQL** (`client.graphql(tenantId, …)`) for dashboards: votes behind open feedback, technician
  workload from `ASSIGNED_TO` edge props, hours by program, hiring stage funnel, low-stock summary.
- **Relationships with edge properties**: `ASSIGNED_TO {shift, plannedHours}`, `ORDERS {quantity, unitCost}`,
  junction-entity signups, multi-hop graph reads.
- **Schema evolution** in every app: seed v1 → `flxbl schema diff` → `flxbl schema migrate --yes` →
  poll `migration-status` until `COMPLETED` → `flxbl generate` → use the new v2 fields in the UI. Old
  records keep working. All 10 tenants are `ACTIVE` at **v1.1.0**.
- **Multi-tenancy**: 2 tenants per app, same schema, independent data, tested in UI + Playwright +
  the 30-probe audit (all cross-tenant GET-by-id → 404).
- **Auth/RBAC**: workspace-user JWT login, `/auth/me` revalidation, one-click demo cards, switch
  workspace. (Viewer-role and API-key demos were skipped — the probe found the RBAC/invite gaps below.)

## Findings — the other objective

**37 WorkItems** were recorded in the FLXBL memory graph for this session — **19 probe findings,
14 builder findings, 4 lead findings** (6 P1, 19 P2, 12 P3; 34 open, 2 duplicates superseded, 1 delivery
done) — plus 5 E2E TestRuns, 1 guideline and a completed Session. Each WorkItem has **repro → expected vs actual → impact → fix plan**; the 19 probe
findings are written up with minimal repro + evidence in [`docs/FINDINGS-probe.md`](./docs/FINDINGS-probe.md)
(F-01…F-19) and the platform capability matrix in [`docs/CAPABILITY-MAP.md`](./docs/CAPABILITY-MAP.md).

**Top P1s (all reproduced live):**
1. `POST /api/v1/dynamic/Member/query` leaks identity **PASSWORD bcrypt hashes** to any `entity:read`
   principal, incl. a read-only Viewer (`flxbl:work:showcase-probe-query-password-hash-leak`).
2. **GraphQL nested relationship fields bypass API-key scopes** — an `entity:Workspace:read` key reads
   nested Tasks/Notes; relationship mutations check source-entity permission instead of the
   `relationship:*` scope REST uses (two WorkItems).
3. **A read-only Viewer can mutate schema, identity auth config and webhooks** (audit logs too) — the
   schema/identity/webhook controllers lack the tenant-admin guard used by users/roles.
4. **An unconfirmed breaking migration 503s the tenant's whole Dynamic REST+GraphQL** until confirmed;
   `schema migrate --yes` retry then 500s until raw `POST /schemas/migrations/:id/execute`.
5. **Invite/onboarding is broken** (invited user cannot log in; unknown roles silently assigned none) and
   an **empty-scope API key** can still read some control-plane resources.

**Top builder/lead findings:** `@flxbl-dev/client@0.6.0` calls `fetch` detached → **“Illegal invocation”**
breaks every browser data call unless wrapped; generated `client.ts` fails strict TS with **TS2352**; REST
`POST /query` **ignores `select`** and has loose filter validation (malformed `$in` → 500 leaking Cypher,
wrong scalar types → 200 `[]`); optional `STRING`/`NUMBER` `ADD_FIELD` backfills `""`/`0`; duplicate
relationship names give a raw Prisma 500; tenant 100 req/min throttle + shared 10/min per-IP login/register
throttles starve concurrent tooling (and X-Forwarded-For bypasses them); CLI API-key-only workflows can't
run schema/codegen/graphql, `.env` var names and the published 0.9.0 CLI drift from monorepo source.

**What held up:** cross-tenant isolation (no read/write leak found), cursor pagination, search, GraphQL
queries/filters/aggregates/mutations, additive migration + data preservation, files round-trip, identity
lifecycle, revoked/expired keys, admin UI login/dashboard/Data Explorer/API-key creation. Read the
balanced verdict in [`docs/SHOWCASE-REPORT.md`](./docs/SHOWCASE-REPORT.md).

## Verification (fresh, from the showcase paths)

- `npm run typecheck` + `npm run build`: **all five pass**.
- Playwright E2E (system Chrome, headless): **17/17 tests pass** — RelayDesk 2, FieldLedger 2, ShiftKind 5,
  HireLoop 4, Stockroom 4. Commands and logs in [`docs/LEAD-VERIFICATION.md`](./docs/LEAD-VERIFICATION.md).
- Portfolio audit (`node _shared/audit-showcase.mjs` → `docs/audit-evidence.json`): **0 failures;
  30/30 cross-tenant GET-by-id → 404**; 10 tenants ACTIVE at v1.1.0.
- Computer-use: all five apps walked as a real user in Chrome incognito windows (window-level CUA) —
  screenshots in each app's `screenshots/` (`cua-*.png`, plus lead-completed `cua-lead-*.png`).
- Secret scan clean; no FLXBL source changes (`git status` clean); builder staging dirs removed.

## How this was built (parallel team)

Agent-team session on the local FLXBL repo, 19 Dec 2026 (Europe/Amsterdam):

- **lead** — stack verification, shared provisioning + token helpers, throttle unblock, memory graph
  session/close-out, hub + report, integration fixes (FieldLedger Modal footer; E2E hardening), final audit.
- **5 builder agents** — one per app: schema + provisioning, seed, v2 migration, UI, E2E, CUA, README,
  FINDINGS, memory WorkItems (all with fix plans).
- **probe** — adversarial capability/QA sweep (19 findings, 63 evidence files, 43 scripts, schemas v1.0–v1.3).
- **curator** — the editorial hub page + app screenshots.

## Repository map

```
~/Developer/flxbl-showcase/
├── README.md                    ← this file
├── docs/
│   ├── PLAN.md                  ← the 4–5 use-case plan & shared app contract
│   ├── STACK.md                 ← local stack verification & state
│   ├── SHOWCASE-REPORT.md       ← consolidated report + prioritised remediation plan
│   ├── LEAD-VERIFICATION.md     ← final build/E2E/audit/CUA evidence, lead fixes, gaps
│   ├── CAPABILITY-MAP.md        ← feature-by-feature verification matrix (probe)
│   ├── FINDINGS-probe.md        ← 19 detailed findings F-01…F-19 (repro + fix)
│   ├── HUB-NOTES.md             ← hub curation notes
│   └── audit-evidence.json      ← final per-tenant counts + 30 isolation checks
├── hub/                         ← live hub (index.html + shots/) and serve-hub.mjs (:5180)
├── _shared/                     ← provisioning, token seeding, portfolio audit, briefs
├── probe/                       ← probe README, evidence/, scripts/, schemas/
├── relaydesk/  fieldledger/  shiftkind/  hireloop/  stockroom/
│   ├── README.md  FINDINGS.md  schema.json (+v1/v2)  seed.mjs
│   ├── src/  tests/  screenshots/  .secrets/ (gitignored, mode 600)
│   └── node_modules/  dist/
```

## Run / re-verify

```bash
# stack (already running): Docker data plane + local FLXBL backend :3001 + admin UI :5173
# hub:
cd ~/Developer/flxbl-showcase && node hub/serve-hub.mjs          # http://localhost:5180

# any app (each has its own package.json / lockfile / node_modules):
cd ~/Developer/flxbl-showcase/<app>
npm run dev -- --port <5181..5185> --strictPort                   # dev server
npm run typecheck && npm run build
npx playwright test                                              # E2E (system Chrome, headless)

# portfolio isolation + schema audit (read-only; writes docs/audit-evidence.json):
cd ~/Developer/flxbl-showcase && node _shared/audit-showcase.mjs
```

Per-app READMEs contain the exact seed/migrate/regenerate/get-by-id commands, schema tables, evidence
links and honest limitations. `docs/LEAD-VERIFICATION.md` records the lead's final pass and remaining gaps
(full Docker Compose backend/frontend build not run; webhook delivery and a few probe edges unverified;
E2E leaves some additive rows in HireLoop/ShiftKind/FieldLedger).

Session in the FLXBL memory graph: `flxbl:session:2026-12-19-flxbl-showcase` (status completed).
