# FLXBL Showcase — Consolidated Report & Remediation Plan

> **Historical build record — 19 Dec 2026.** Written before the 24 Dec 2026 relaunch pass: the
> `@flxbl-dev/*` package names, localhost-only hub and audit findings reflect that moment. The
> current front page is [`../README.md`](../README.md); the relaunch record is
> [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md). Findings here are the December audit record —
> several were addressed in the relaunch hardening sprint tracked in the private monolith repo.

**Date:** 19 December 2026 (Europe/Amsterdam) · **Memory session:** `flxbl:session:2026-12-19-flxbl-showcase`
**Stack:** local FLXBL at `http://localhost:3001` + admin UI `http://localhost:5173` · **Hub (then):** localhost `:5180` — replaced by `gallery/` in the 24 Dec relaunch
**Companion evidence:** [`PLAN.md`](./PLAN.md) · [`LEAD-VERIFICATION.md`](./LEAD-VERIFICATION.md) · [`CAPABILITY-MAP.md`](./CAPABILITY-MAP.md) · [`FINDINGS-probe.md`](./FINDINGS-probe.md) · [`audit-evidence.json`](./audit-evidence.json)

---

## 1. Executive summary

We built **five working, multi-tenant products on FLXBL as the backend** — agency feedback, field
service, volunteer coordination, recruitment and inventory — each in a different lightweight frontend
stack (Svelte 5, React 19, Vue 3, Preact, vanilla TypeScript), each with **two isolated FLXBL tenants**,
a **generated typed client**, **Dynamic REST + GraphQL**, relationship graphs and a live **v1 → v1.1
schema evolution**. An independent capability probe then attacked the platform's cross-cutting
behaviour (isolation, RBAC, API-key scopes, schema safety, query semantics, files, identity, CLI, admin UI).

**The verdict is positive on the core bet, negative on the perimeter.**

- **The schema-first bet holds.** One runtime-defined tenant schema really did drive five unrelated
  verticals with no hand-written CRUD layer: REST reads/writes, GraphQL dashboards (votes, technician
  workload, programme hours, hiring funnel, low-stock), relationship edge properties, cursors, search
  and typed client generation all worked. Additive v2 evolution completed for all 10 tenants, data
  preserved, new fields immediately usable; every app's two tenant workspaces were isolated in UI and API.
- **The guardrails need work.** The probe reproduced 5 P1 — including **password-hash leakage from
  `POST /dynamic/Member/query`**, **GraphQL nested fields bypassing API-key scopes**, **read-only
  Viewers mutating schema/auth/webhooks**, a **breaking-migration 503 lockout with broken CLI recovery**,
  and broken invitation onboarding. Builders additionally hit a P1 **browser-fatal `@flxbl-dev/client`
  fetch binding bug**, generated-client strict-TS failures, loose query validation, `select` being
  ignored, coarse throttles and CLI auth/documentation drift.

**Verified from the showcase paths:** all five `typecheck` + `build` pass; **17/17 Playwright E2E tests
pass**; portfolio audit **0 failures / 30-of-30 cross-tenant GET-by-id → 404**; all 10 tenants `ACTIVE` at
**v1.1.0**; all five apps walked as a real user through Chrome computer-use.

**Memory:** **37 WorkItems** (6 P1, 19 P2, 12 P3; 34 open, 2 duplicates superseded, 1 delivery done),
**5 E2E TestRuns**, 1 guideline, 1 completed Session. Every WorkItem carries repro/expected/actual/
impact and a concrete **fix plan**.

---

## 2. What we set out to do

From the brief: examine FLXBL, bring up the local development stack, plan 4–5 **real-world** use cases
worth building on it, then have a team of agents use FLXBL **as real developers/users would** —
frontend + FLXBL as backend, using the CLI, skills, admin UI and computer-use — **with multitenancy**.
Second objective: discover and record bugs, misalignments and improvements in `/flxbl-memory`.

How we did it (`docs/PLAN.md`):

- **Lead:** verified the stack, built shared provisioning/token/audit helpers, cleared the derived
  registration-throttle state so tenants could be created, ran integration verification, wrote the hub
  + this report, and closed the memory graph.
- **5 builder agents** (relaydesk, fieldledger, shiftkind, hireloop, stockroom): one app each — schema,
  provisioning, seed, v2 migration, generated client, UI, Playwright E2E, CUA walkthrough, README,
  FINDINGS and memory WorkItems.
- **probe:** independent adversarial QA + capability sweep on its own tenant (19 findings, 63 evidence
  files, 43 scripts, schema iterations v1.0→v1.3).
- **curator:** the editorial hub page and app screenshots.

**Use cases were chosen where FLXBL's edge matters**: per-tenant schemas that evolve without a backend
rewrite, graph-shaped domains (client→project→feedback→comments; site→asset→work-order↔technician;
programme→shift→signup←volunteer; client→job→application←candidate; supplier→product→movement/PO).

---

## 3. Local stack — what was actually used

The local stack snapshot (`docs/STACK.md`) had the verification detail (removed in the 24 Dec pass). In short, the stack was already running and healthy; we
verified and used it, and the **Docker Compose data plane** was the Docker part:

| Layer | What ran |
|---|---|
| Docker Compose (`flxbl-monolith`) | PostgreSQL 15, Neo4j 5.26, Valkey 8 (redis), MinIO/Silo, MailDev — all up/healthy |
| FLXBL backend | local NestJS dev server on `:3001` (`GET /health` → postgres/redis/neo4j true) |
| FLXBL admin UI | local Vite dev server on `:5173` |
| Showcase hub | static Node server on `:5180` |
| FLXBL memory | separate Neo4j, accessed only via the `flxbl_memory` MCP tools |
| Showcase apps | five Vite dev servers on `:5181`–`:5185`, run from the showcase directories |

**Honest caveat:** `docker-compose.yml` also defines containerized backend/frontend services, but ports
3001/5173 were already occupied by the hot-reload dev servers, so we used the repository's documented
dev mode (**Docker data services + local backend/frontend dev servers**). No containerised app image
was built. See the `STACK.md` snapshot in git history (removed in the 24 Dec pass).

Operational facts that mattered:
- **MailDev** REST list is `/api/email`; activation codes are read from there.
- **Auth throttles:** `register-ip` 5/hour/IP + `default` 10/min/IP + `/auth/login` 10/min/IP, shared
  by all localhost tooling. The lead cleared only the derived `*register-ip*` / `*:default}:hits` Redis
  keys to provision 10 tenants; some builders pinned `X-Forwarded-For` in their local Vite proxy.
- **Dynamic REST tenant throttle** is 100 req/min, shared by every credential/tool for that tenant —
  seeds were paced/batched; dashboards moved to GraphQL snapshots. Both throttle topics became findings.
- **Python/Node tooling:** Node 22.22 default; `flxbl` global CLI is `@flxbl-dev/cli@0.9.0`; packages are
  installed per app with a writable npm cache. No FLXBL source was modified (`git status` clean).

---

## 4. Portfolio at a glance

| # | App | Vertical | Frontend | Complexity | Entities / rels | Tenants | Records A / B (post-E2E audit) | Schema |
|---|---|---|---|---|---|---|---|---|
| 1 | **RelayDesk** | Agency client feedback & roadmap | Svelte 5 + Vite | Medium | 4 / 3 | Northwind Digital · Bluepeak Studio | 58 / 60 | v1.0 → **v1.1.0** |
| 2 | **FieldLedger** | Field service & maintenance | React 19 + Vite | High | 5 / 4 | Apex Facilities · Harbor Mechanical | 56 / 50 | v1.0 → **v1.1.0** |
| 3 | **ShiftKind** | Volunteer & programme coordination | Vue 3 + Vite | Medium-High | 4 / 3 | Riverside Mutual Aid · BrightPaths Foundation | 167 / 129 | v1.0 → **v1.1.0** |
| 4 | **HireLoop** | Recruitment / applicant tracking | Preact + Vite | High | 5 / 4 | TalentBridge Search · Northstar People | 128 / 123 | v1.0 → **v1.1.0** |
| 5 | **Stockroom** | Inventory & purchasing | Vanilla TS + Vite | High | 4 / 4 | Cedar & Co. Hardware · Volt Supply | 67 / 64 | v1.0 → **v1.1.0** |

**Shared app contract:** browser login through FLXBL `POST /api/v1/auth/login` (tenant workspace user
JWT; no API key in any bundle) → `/auth/me` revalidation → `createFlxblClient({instanceUrl, accessToken})`
from `flxbl generate`; one-click demo accounts for both tenants; "Switch workspace"; at least one
GraphQL insight; a non-breaking v2 migration via `flxbl schema migrate --yes` → poll `COMPLETED` →
regenerate client → use new fields; Playwright E2E + a real CUA walkthrough; findings in README/FINDINGS
and the memory graph with fix plans.

Counts are after the final E2E/audit runs — Playwright tests are additive in FieldLedger/ShiftKind/
HireLoop (a handful of `E2E …` / `Maya E2E …` rows remain; seeded baselines are in each README).

---

## 5. Case studies

### 5.1 RelayDesk — client feedback & product roadmap (Svelte 5, `:5181`)

**Problem.** Agencies collect client feedback in inboxes and spreadsheets; every account wants its own
fields and its own view, and the roadmap changes weekly. **Why FLXBL fits:** per-agency tenants, graph
model `Client → HAS_PROJECT → Project → HAS_FEEDBACK → Feedback → HAS_COMMENT → Comment`, and feedback
fields that evolve per quarter without a backend release.

**Domain (v1.1.0).** `Client` (name, industry, contactEmail, status, notes), `Project` (name, summary,
ownerName, status, targetDate), `Feedback` (title, detail, status 6-value enum, priority, impact,
source, voteCount + **v2 `targetQuarter`, `confidence`**), `Comment` (author, body, isInternal).
3 typed relationships. **v2 migration:** 2 `ADD_FIELD` on Feedback; 24/27 nodes, both `COMPLETED`; 14+13
records backfilled; old data intact.

**Built.** Editorial dark/cream "desk": workspace overview with GraphQL votes insight (top voted open
items, 252 votes), roadmap board by status, filter/search/sort, cursor "Load more" (6→12), feedback
detail with threaded comments + vote, create/edit incl. v2 fields, clients/projects, CSV, one-click
sign-in, switch workspace. **Tenants:** Northwind Digital / Bluepeak Studio; seed 5/8/24/16 and 5/9/27/19.

**Verified.** typecheck + build pass; **E2E 2 passed (19.7s)** from showcase; CUA window 5874
walkthrough (Bluepeak → switch → Northwind overview → list → detail → roadmap); 6/6 isolation probes 404.

**What worked / friction.** Generated client + GraphQL dashboard + schema evolution were smooth. Hit the
**P1 browser fetch-binding bug** (`Illegal invocation`; worked around with `fetch: (i,o)=>globalThis.fetch(i,o)`),
**TS2352** in generated client (postgenerate `// @ts-nocheck` on client.ts), migration progress unit
mismatch (24 vs 48), and tenant-throttle starvation. See `relaydesk/FINDINGS.md` RD-1…RD-4.

### 5.2 FieldLedger — field service & equipment maintenance (React 19, `:5182`)

**Problem.** Facilities teams juggle sites, installed assets, work orders, technicians and inspections;
each customer wants its own SLA/risk fields. **Why FLXBL fits:** multi-hop graph (`Site → Asset →
WorkOrder ↔ Technician`) with **edge properties** (`shift`, `plannedHours`) and additive schema changes.

**Domain (v1.1.0).** `Site`, `Asset`, `WorkOrder` (priority/status/dueAt/estimatedHours/completedAt +
**v2 `slaHours`, `safetyRisk`**), `Technician`, `Inspection`. 4 relationships incl. `ASSIGNED_TO` with
edge properties and `HAS_INSPECTION`. **v2:** 18/17 WOs backfilled; migrations `COMPLETED` (Apex 18
nodes, Harbor 17 nodes); both `ACTIVE`.

**Built.** Operations overview (open/urgent/overdue/completion, GraphQL crew workload from edge props,
v2 SLA/safety cards), work orders list + board (filters, search, due-date sort, cursor paging, CSV),
create WO linked to an asset, assign technician with edge props + edit edge + confirm unassign, status
rail, log inspection, asset detail history, create site/asset/technician. Seed 6 sites/15 assets/6 techs/
18 WOs/7 inspections (Apex) and 6/15/5/17/7 (Harbor).

**Verified.** typecheck/build pass; **E2E 2 passed (8.6s)** from showcase after the lead fixed an app
bug (Modal footer was never rendered → no dialog submit buttons) and the isolation test's route
assumption; **CUA completed by the lead** in window 5885 after `AXRaise` + Reload (Apex dashboard → work
orders → detail → switch workspace → Harbor "not found" → Harbor list); 6/6 isolation 404.

**Friction.** Generated-client TS2352; optional NUMBER `ADD_FIELD` backfilled `0` (not null) so a
nullish backfill skipped all 35 rows; login 10/min per-IP bucket broke E2E sign-ins until the shared
bucket was quiet; GraphQL error stack trace. **Findings:** FL-1, FL-2, FL-3 (FL-3 superseded by probe F-13).

### 5.3 ShiftKind — volunteer & programme coordination (Vue 3, `:5183`)

**Problem.** Nonprofits coordinate programmes, shifts, volunteers and attendance across spreadsheets.
**Why FLXBL fits:** a junction entity (`Signup`) modelled as two relationships (`Shift HAS_SIGNUP`,
`Volunteer MADE_SIGNUP`), array fields for skills/availability, reporting via GraphQL.

**Domain (v1.1.0).** `Program`, `Shift` (+ **v2 `transportNeeded`**), `Volunteer` (skills[],
availability[] + **v2 `emergencyContact`**), `Signup` (status, hours, notes). 3 relationships.
**v2 migration:** 2 `ADD_FIELD`; 34/34 nodes each, `COMPLETED`; v2 flags backfilled.

**Built.** Dashboard (upcoming shifts, volunteers, confirmed/attended hours, fill rates, GraphQL
hours-by-program), shift list with date/status filters and fill bars, shift detail roster, add
volunteer, sign-up volunteer (creates Signup + both edges), update hours/attendance, auto-full + repeat
shift, CSV, search, cursor pagination, programme/shift/volunteer creation. Seed Riverside 5/18/16/88 and
BrightPaths 4/17/14/94 (E2E is additive).

**Verified.** typecheck/build pass; **E2E 5 passed (18.7s)** from showcase (clean exit this run; a
builder-observed teardown linger after the download test did not reproduce); CUA window 5894 walkthrough
(Riverside → shift roster → switch → BrightPaths); 6/6 isolation 404.

**Friction.** A ~114-call REST fan-out dashboard hit the 100/min tenant throttle → moved to a GraphQL
snapshot (**fanout-throttle** P2) — a reusable lesson; generated-client TS2352; shared login throttle.
**Findings:** shiftkind-codegen-ts2352 (superseded by RelayDesk's), shiftkind-fanout-throttle.

### 5.4 HireLoop — recruitment / applicant tracking (Preact, `:5184`)

**Problem.** Recruiting firms run many client roles and candidates through stages and interviews;
pipeline views need graph traversal. **Why FLXBL fits:** many-to-many via `Application` (edges to Job and
Candidate), interviews on Applications, per-agency tenants, stage/score/funnel analytics.

**Domain (v1.1.0).** `Client`, `Job` (+ **v2 `equityBand`**), `Candidate` (skills[] + **v2
`visaSponsorship`**), `Application` (stage 6-value, score, notes), `Interview`. 4 relationships
(`Client HAS_JOB`, `Job HAS_APPLICATION`, `Candidate SUBMITTED_APPLICATION`, `Application HAS_INTERVIEW`).
**v2:** 13 jobs + 9 candidates (TB) and 17 + 6 (NS) backfilled; migrations `COMPLETED`; both ACTIVE.

**Built.** Overview (open jobs, pipeline, upcoming interviews, GraphQL stage funnel + source mix),
pipeline kanban with stage moves, job detail with applications, candidate directory with skill chips +
filters, candidate profile with applications/interviews, add candidate (v2 visa), add application,
schedule interview + outcome, cursor pagination, six-column sheet design. Seed TB 6/13/27/38/28, NS
6/17/25/43/32 (E2E adds `Maya E2E …` records).

**Verified.** typecheck/build pass; **E2E 4 passed (8.0s)** after lead hard-enforced test robustness
(`All N skills` expansion when Figma is beyond the top-12 chips; wait for the application-modal open
effect before overriding the role); **CUA completed by the lead** in window 5903 after `AXRaise` +
Reload (Northstar overview → switch → TalentBridge overview → Pipeline); 6/6 isolation 404.

**Friction.** **Relationship names are unique per schema** — two `HAS_APPLICATION` edges produced a raw
Prisma 500; renamed to `SUBMITTED_APPLICATION` (finding P2). Additive optional STRING backfilled `""`.
GraphQL `Application` type has no reverse `job`/`candidate` edge (target-side traversal gap P3).
**Findings:** hireloop-duplicate-relationship-name, hireloop-optional-string-empty-default,
hireloop-application-reverse-traversal.

### 5.5 Stockroom — inventory & purchasing (Vanilla TypeScript, `:5185`)

**Problem.** Independent retailers need stock, POs and a ledger without an ERP; receiving changes stock
and must leave a movement trail. **Why FLXBL fits:** edge properties on `PurchaseOrder ORDERS Product`
(quantity, unitCost), `Product HAS_MOVEMENT`, `Supplier SUPPLIES Product`; low-stock reporting via
GraphQL; v2 bin/ABC classification.

**Domain (v1.1.0).** `Supplier`, `Product` (sku, category, costs, reorderPoint, stockOnHand + **v2
`binCode`, `abcClass`**), `PurchaseOrder` (status, expectedAt), `Movement` (kind, quantity, reason).
4 relationships + 2 edge properties. **v2:** both tenants migrated to 1.1.0 (`COMPLETED`), products
backfilled 23/23.

**Built.** Overview (SKU count, stock value, low-stock watchlist, GraphQL low-stock insight), product
directory (search, category, low-stock, cursor paging, CSV), product edit, receive/issue/adjust with a
**tested fail-fast/rollback seam** (forced PATCH failure leaves no movement/stock change), supplier +
PO creation with ORDERS lines, partial/full receipts, ledger, v2 fields; explicit vanilla store/render.
Seed Cedar 23 products/6 suppliers/7 POs/31 movements, Volt 23/6/7/28.

**Verified.** typecheck/build pass; **E2E 4 passed (19.4s)** from showcase (incl. rollback seam and
isolation with GraphQL null); CUA window 5912 (Cedar overview → products → search "Deck Screw" → 1 row);
6/6 isolation 404. **Friction/finding:** REST **`search` is OR-tokenised** — a SKU query `VS-EW-1202`
returned the whole catalogue; worked around with `$contains` OR filters (P2). Shared findings (fetch
binding, TS2352, throttles, optional-string default) were deduped and cross-referenced.

---

## 6. Capability probe — independent validation

The probe (own tenant `Probe Alpha`) ran 60+ REST query cases, GraphQL parity/mutations, tenant-isolation
matrix, RBAC/invites, API-key scopes, schema evolution, vectors, files, identity, CLI/UI.
Full matrix: [`CAPABILITY-MAP.md`](./CAPABILITY-MAP.md); details: [`FINDINGS-probe.md`](./FINDINGS-probe.md).

**Verified good (no finding):**
- **Cross-tenant isolation held** across REST CRUD/query/list params/headers, GraphQL wrong-tenant path,
  relationships both directions (with real foreign scratch nodes), batch, search/vector, control-plane schema ids.
- **Cursor pagination** full (forward/backward, ties/nulls), **search**, GraphQL filters/aggregates/
  mutations, REST vector search, **files** upload→confirm→download→delete, identity lifecycle (end-user
  token 401 on Dynamic APIs is a documented design gap), additive migration + data preservation,
  revoked/expired keys, scoped/wildcard keys get 403 on control plane, admin UI login/dashboard/Data
  Explorer/API-key create.

**Not verified / coverage limits:** webhook delivery, signature and retry (SSRF guard requires public
HTTPS; local targets blocked — did not hit external URLs); migration failure/retry after an induced
failure; activation race; unique-constraint enforcement; some queue endpoints; `export` redaction on
identity entities (same code path as `/query` — should be checked with F-01).

---

## 7. Findings and remediation plan

### 7.1 Roll-up

| Source | WorkItems | Notes |
|---|---|---|
| Capability probe | **19** | 5 P1, 8 P2, 6 P3 — F-01…F-19 with evidence in `probe/evidence/` |
| Builders (5 apps) | **14** | 1 P1, 8 P2, 5 P3 — 1 delivery WorkItem done; 2 exact duplicates superseded |
| Lead | **4** | 3 P2, 1 P3 — CLI/auth/schema-create/register-throttle |
| **Total** | **37** (34 open · 2 superseded · 1 done) | 6 P1 · 19 P2 · 12 P3 |

**Where things live:** memory graph (`flxbl:work:showcase-*`, each with Repro/Expected/Actual/Impact/
Fix plan, `ABOUT` a Component, `RECORDED_IN` this session) · `docs/FINDINGS-probe.md` (F-01…F-19) ·
`<app>/FINDINGS.md` · `probe/evidence/` · app `README.md` verification sections.
Duplicates were not deleted: `showcase-shiftkind-codegen-ts2352` → superseded by
`showcase-relaydesk-codegen-ts2352`; `showcase-fieldledger-graphql-stacktrace` → superseded by
`showcase-probe-graphql-error-stack`.

### 7.2 P1 — fix first

| Memory ID | Issue (evidence) | Fix plan |
|---|---|---|
| `showcase-probe-query-password-hash-leak` | `POST /dynamic/Member/query` returns the 60-char bcrypt `password` hash of an identity entity to any `entity:read` principal incl. read-only Viewer; GET list/by-id/PATCH + GraphQL redact. Repro 200 with `password` key. | Apply `PasswordFieldHandler.redactPasswordFields` to the `/query` response path (data[], envelope, traverse, export, batch, vector); reject PASSWORD in projections; add admin + read-only role/API-key regression tests. (Lead independently confirmed the leak on Probe Alpha.) |
| `showcase-probe-graphql-nested-scope-bypass` | Key scoped only `entity:Workspace:read` read nested `tasks`/`notes` with full fields via GraphQL; root fields correctly 403. | Enforce per-target `entity:<Target>:read` (+ relationship read) in every nested resolver using the same `rbac.hasPermission(..., {apiKeyScopes})` helper; add tests for `a { b }` without `b` scope. |
| `showcase-probe-graphql-relationship-scope-mismatch` | GraphQL `addWorkspaceHasTask` authorized by `entity:Workspace:create`; REST requires `relationship:HAS_TASK:create`. Entity-only key created an edge via GraphQL; relationship-only key was FORBIDDEN via GraphQL but worked on REST. | Build relation permission as `relationship:<name>:<op>` in `buildRelationshipMutationResolver` for create/update/delete/by-id; add REST↔GraphQL parity tests with scoped keys. |
| `showcase-probe-viewer-control-plane-writes` | Read-only Viewer: 200 `PUT /schemas/:id`, 200 `PUT /identity/config` (flipped requireEmailVerification, restored), 201 create webhook + read secret + rotate + delete, 200 `/audit-logs`. users/roles/keys correctly 403. | Add tenant-admin/authority guard to schema mutations, migration execute/queue controls, identity-config PUT, webhook CRUD/rotate, audit logs (and stop returning webhook secrets in list); e2e 403 tests per route for Viewer/Editor. |
| `showcase-probe-breaking-migration-locks-tenant` | Unconfirmed breaking proposal leaves v1.1.0 ACTIVE but ALL Dynamic REST+GraphQL → 503 indefinitely; only raw `POST /schemas/migrations/:id/execute` recovers. No cancel. | Serve the active schema while `PENDING_MIGRATION`; quiesce only when a migration is `IN_PROGRESS`; add cancel/discard + bounded TTL; e2e: unconfirmed breaking change keeps reads 200. |
| `showcase-relaydesk-client-fetch-binding` | `@flxbl-dev/client@0.6.0` stores `config.fetch ?? globalThis.fetch` then calls `this.fetchFn(...)` → Chrome "Illegal invocation" for every browser data call; app looks offline after login. | `this.fetchFn = config.fetch ? config.fetch.bind(globalThis) : globalThis.fetch.bind(globalThis)` (or call global directly); browser-mode regression test (one request without custom fetch); patch release; remove app wrapper. |

### 7.3 P2 — next (19 WorkItems: 17 open findings + 1 superseded duplicate + 1 delivery done)

**Security / auth**
- `showcase-probe-invite-activation-broken` — invited users stay `isActivated=false`; mail has no temp password/activation step; reset→401. **Fix:** real accept-invitation flow or temp password/activation link; error distinguishes "not activated".
- `showcase-probe-invite-unknown-roles-silent` — `["Viewer"]` accepted 201 but role doesn't exist → zero roles. **Fix:** validate role names, 422 unknown; seed default Viewer/Editor roles.
- `showcase-probe-empty-scope-key-control-plane-reads` — `[]` key still reads `/users`, `/audit-logs`, `/keys` metadata, `/identity/config`, etc., while Dynamic API 403s. **Fix:** whitelist only CLI-needed GETs (`/schemas`…); require explicit scopes for the rest; align UI/docs.
- `showcase-probe-cli-login-apikey-no-validation` — installed `flxbl 0.9.0 login --api-key BOGUS --instance http://localhost:1` exits 0 "Authenticated". **Fix:** validate against a data-plane authenticated call / scope-aware whoami; fail on 401/403/network.

**Schema / migration**
- `showcase-probe-migrate-yes-retry-broken` — after a no-`--yes` breaking attempt, `schema migrate --yes` retry 500s ("pending tenant confirmation"); raw execute only. **Fix:** detect pending migration and execute when `--yes`; add `--execute <id>`; clear message.
- `showcase-fieldledger-number-default-zero` — optional NUMBER `ADD_FIELD` backfills `0`; nullish backfill skipped 35 rows. **Fix:** backfill null/absent; document coercion; test each scalar on legacy nodes.
- `showcase-hireloop-duplicate-relationship-name` — two edges with same name → 422 with raw Prisma path/constraint. **Fix:** validate duplicate names in schema validation with clean 422; document global uniqueness (or namespace relationships).

**Query / data plane**
- `showcase-probe-query-select-ignored` — POST `/query {select:['title']}` returns all fields; unknown select 200. **Fix:** project selected fields (+system), validate names; tests.
- `showcase-probe-query-input-validation-gaps` — `$in` non-array / `$contains` on number → 500 DATA_PLANE_ERROR leaking Cypher; wrong scalar → 200 `[]`; `$isNull:"yes"` truthy; unknown orderBy ignored. **Fix:** schema-aware operator validation in DTO/translator; 400/422; generic DB errors. (Lead independently confirmed.)
- `showcase-probe-graphql-vector-validation-gap` — GraphQL vector search bypasses dimension/topK validation (topK 101 accepted) and leaks Neo4j errors. **Fix:** reuse REST validation; `BAD_USER_INPUT`; cap topK; map DB errors.
- `showcase-stockroom-search-or-tokens` — REST `search` OR-tokenises: SKU "VS-EW-1202" returned all 23 products. **Fix:** document tokenisation clearly, add exact/`$contains` filter guidance + UI example, or add a field-scoped/exact search mode.
- `showcase-shiftkind-fanout-throttle` — a 114-call REST dashboard fan-out hit the 100/min tenant bucket → 429s. **Fix:** document nested GraphQL snapshot recipe + batch endpoints; consider higher limit/docs; SDK helper.
- `showcase-fieldledger-login-throttle` — login 10/min per IP shared by all apps on localhost broke E2E sign-ins. **Fix:** separate development/test limits or per-client buckets, clear message + Retry-After; docs for local multi-app setups.
- `showcase-register-throttle-ux` (lead) — 429 `retryAfter:60` from the 60s default bucket while the 1h `register-ip` bucket is blocked; `X-Forwarded-For` bypasses the per-IP limit; duplicate unactivated registration did not resend a code. **Fix:** effective retryAfter per limiting bucket; dev/test relax or namespaced limits; verify trustProxy; resend handling.

**CLI / codegen / DX**
- `showcase-cli-api-key-control-plane` (lead) — API-key-only `context`/`schema`/`generate` fail "Insufficient permissions…" despite `*`; `graphql` needs undocumented `-t`; `generate` impossible with a key. **Fix:** tenant from key claim, schema/codegen via data-plane or clear JWT hint, command×auth matrix in skill docs.
- `showcase-cli-env-publish-drift` (lead) — skill/docs say `FLXBL_*` (npm CLI reads them), monorepo CLI reads `SCHEMAPOD_*` and defaults to api.schemapod.dev; both 0.9.0 but installed whoami reports `AUTH_EXPIRED` for a valid scoped key while workspace source returns `scoped:true`. **Fix:** one env prefix (or aliases), align defaults, publish/bump CLI, update `--format json` examples.
- `showcase-relaydesk-codegen-ts2352` (supersedes shiftkind duplicate) — generated relationship-list casts fail TS 5.9 strict (`TS2352`) in every app. **Fix:** emit `as unknown as …`/generic list; tsc conformance fixture against published client; regenerate and remove per-app `@ts-nocheck`.

### 7.4 P3 — polish (12 WorkItems: 11 open + 1 superseded duplicate)

| Memory ID | Issue → fix |
|---|---|
| `showcase-probe-graphql-error-stack` (supersedes fieldledger dup) | GraphQL validation errors include `extensions.stack` + `INTERNAL_SERVER_ERROR` → map to BAD_USER_INPUT; stack only in dev. |
| `showcase-fieldledger-graphql-stacktrace` | duplicate of `showcase-probe-graphql-error-stack` — superseded, no action. |
| `showcase-probe-cli-data-format-json` | skill docs' `flxbl data --format json` prints a table → use/accept `--json`. |
| `showcase-probe-wildcard-scope-doc-mismatch` | `entity:*:*` key creation rejected despite DTO text → align permission model/docs. |
| `showcase-probe-batch-opaque-failures` | batch 200 + failureCount>0 but `failed[]` empty → return failure details/207 semantics. |
| `showcase-probe-cross-tenant-non404` | a few paths (rel PATCH/DELETE 422, migration status 200 null, key revoke 422) → 404 shapes. |
| `showcase-probe-rel-patch-missing-body-500` | PATCH relationship without body → 400. |
| `showcase-relaydesk-migration-progress-units` | processedNodes 24 vs totalNodes 48 for 24 nodes × 2 ops → consistent units + test. |
| `showcase-hireloop-application-reverse-traversal` | GraphQL `Application` lacks job/candidate back-edges → add reverse fields. |
| `showcase-schema-create-active-state` (lead) | `schema create` prints `activated:false` while the schema is ACTIVE and serving; `--activate` is a no-op → DRAFT-until-activate or report truthfully; test. |
| `showcase-hireloop-optional-string-empty-default` | optional STRING `ADD_FIELD` reads back `""` for legacy rows → leave absent/null; document; regression test (same family as NUMBER-0). |
| `showcase-relaydesk-tenant-throttle-429` | tenant-wide bucket starved by concurrent CLI/audit traffic; SDK has no Retry-After backoff → expose `retryAfter`, bounded retry for idempotent calls, document quota. |

### 7.5 Recommended sequence (what we would do next)

1. **Close the perimeter (P1):** password redaction on `/query` (F-01) → nested GraphQL authz (F-02/F-03) →
   tenant-admin guard on schema/identity/webhooks/audit (F-04) → empty-scope key reads (F-09) → invite
   + default roles (F-07/F-08). Add negative E2E for each.
2. **Make migrations safe (P1/P2):** serve active schema during `PENDING_MIGRATION` (F-05) → fix
   `migrate --yes` recovery (F-06) → add cancel → align `schema create` active messaging → test
   optional scalar backfill semantics (NUMBER 0 / STRING "" findings).
3. **Make the client and codegen browser-truthful:** bind `fetch` + browser test (P1), fix TS2352
   template + tsc conformance, add 429 retryAfter support, document throttles. Release new
   `@flxbl-dev/client`/`@flxbl-dev/cli` versions and align env names/publish source (drift finding).
4. **Tighten query contracts:** implement `select` or remove it from the DTO; schema-aware operator
   validation; GraphQL vector validation; batch failure details; search tokenisation docs/mode.
5. **Polish:** GraphQL error envelope/stack; non-404 cross-tenant shapes; CLI flags/docs; invite flow.
6. **Re-run this showcase** as a regression suite: use `_shared/audit-showcase.mjs`, the five E2E suites
   and the probe scripts. Target: all 17 E2E + 30 isolation probes + probe positive matrix stay green,
   and P1 tests turn green.

---

## 8. What FLXBL did well

- **One schema, every surface.** A single tenant schema drove Dynamic REST, GraphQL SDL, and the
  generated typed client. No app hand-writes a CRUD layer.
- **Evolution without a rewrite.** All 10 tenants moved 1.0 → 1.1 additively (per-app two new fields);
  old records kept working, new fields appeared in the generated client and UI.
- **Relationships with real edge properties.** `ASSIGNED_TO {shift, plannedHours}`, `ORDERS {quantity,
  unitCost}`, junction signups, multi-hop reads — without hand-written joins.
- **GraphQL earned its keep on dashboards.** Votes behind open feedback, technician workload, hours by
  programme, hiring funnel, low-stock summary — one round trip instead of REST fan-out (which also
  tripped the throttle).
- **Isolation held under review.** UI + E2E + 30 cross-tenant probes: no read or write crossed tenants.
  (Only a few non-404 error shapes remain, P3.)
- **The client + CLI loop was quick.** `flxbl generate` → typed client; `--json`/`--stdin`, `schema
  diff/migrate/migration-status`, `data`, `graphql` made provisioning/seeding scriptable.
- **The admin UI is a useful companion** (schema state, Data Explorer, API keys, usage) and works with
  the same tenant accounts.

**Bottom line:** the schema-first bet holds; fix the perimeter (authorization at every edge, honest
error semantics, safe migration recovery) and the client/codegen/CLI edges, and this is a compelling
backend for exactly this class of product.

---

## 9. How to review

- **Hub** `http://localhost:5180/` → pick an app; login screens list both demo workspaces (password
  `DemoPass2026!`); one-click demo sign-in; use "Switch workspace".
- **Run one app's checks:** `cd <app> && npm run typecheck && npm run build && npx playwright test`.
- **Audit:** `node _shared/audit-showcase.mjs` (read-only; rewrites `docs/audit-evidence.json`).
- **FLXBL admin UI:** `http://localhost:5173` with any demo account; **MailDev:** `http://localhost:1080`.
- **Evidence index:** `docs/LEAD-VERIFICATION.md` (final commands/results + fixes + gaps) ·
  `docs/audit-evidence.json` · app READMEs/screenshots · `docs/FINDINGS-probe.md` ·
  `probe/evidence/` · memory `flxbl:session:2026-12-19-flxbl-showcase`.

## 10. Limits & what was not verified

- Containerized Compose `backend`/`frontend` were not built/started (ports were occupied by the dev
  servers). Data plane was Docker; app processes local. See the `STACK.md` snapshot in git history (removed in the 24 Dec pass).
- Probe coverage limits: webhook delivery/signature/retry (local targets blocked by SSRF guard; we did
  not send to external URLs), migration-failure/retry, activation race, unique constraints.
- Viewer-role / API-key integration demos were skipped by builders after the probe's RBAC/invite
  findings; no app claims server-side RBAC enforcement.
- E2E is additive in HireLoop/ShiftKind/FieldLedger; a few E2E-created rows remain and appear in the
  audits/screenshots (counts in `audit-evidence.json`; seeded baselines in READMEs).
- Builder-observed E2E teardown hangs did not reproduce in the lead's final runs; treated as environment
  flakiness. One CUA paint/occlusion issue was resolved via `AXRaise` + Reload (documented).
- Some probe-claimed things were **not** reported: dashboard identity metrics are correct; the
  end-user token → Dynamic API 401 is documented/intentional design (recorded as a gap, not a bug).

## 11. Memory close-out

- Session: `flxbl:session:2026-12-19-flxbl-showcase` (started 11:34Z, ended ~12:58Z, `completed`).
- WorkItems 37 (`flxbl:work:showcase-*`): 6 P1 open · 17 P2 open + 1 P2 done + 1 P2 superseded · 11 P3
  open + 1 P3 superseded. All `RECORDED_IN` the session; probe/builders linked `ABOUT` their Component.
- TestRuns 5: `flxbl:testrun:2026-12-19-showcase-{relaydesk,fieldledger,shiftkind,hireloop}-e2e` (lead)
  and `flxbl:testrun:2026-12-19-stockroom-e2e` (builder); all outcome pass, 2/2/5/4/4 tests.
- Guideline: `flxbl:guideline:showcase-consumer-app-recipe` (the repeatable recipe/gotchas).
- No tokens, keys, password hashes or raw logs were written to memory or docs. The graph was read back
  after writes; duplicates were superseded, not deleted.
