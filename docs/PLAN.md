# FLXBL Showcase — Portfolio Plan

> **Historical build record — 19 Dec 2026.** Written before the 24 Dec 2026 relaunch pass: the
> `@flxbl-dev/*` package names, localhost-only hub and audit findings reflect that moment. The
> current front page is [`../README.md`](../README.md); the relaunch record is
> [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md). Findings here are the December audit record —
> several were addressed in the relaunch hardening sprint tracked in the private monolith repo.

> Session: 2026-12-19. Goal: prove FLXBL as the backend for real-world, multi-tenant
> products, exercised through the FLXBL CLI, generated typed client, Dynamic REST,
> GraphQL, schema evolution and tenant isolation — and record product findings in
> the FLXBL memory graph.

## Why these five

FLXBL's edge is **runtime-defined tenant schemas + a graph data plane + generated
REST/GraphQL**. It shines where every customer wants slightly different fields,
records are connected (client → project → feedback → comments), and shipping a
new tenant-specific field should not need a backend migration/deploy. These five
verticals all have that shape, but differ in complexity, data shape and UI.

| # | Project | Vertical | Complexity | Frontend | Tenant model |
|---|---------|----------|------------|----------|--------------|
| 1 | **RelayDesk** | Agency client feedback & product roadmap | Medium | Svelte 5 + Vite | 2 agencies, each with clients/projects/feedback |
| 2 | **FieldLedger** | Field service & equipment maintenance | High | React 19 + Vite | 2 facilities-service companies, sites → assets → work orders |
| 3 | **ShiftKind** | Volunteer & program coordination | Medium-High | Vue 3 + Vite | 2 nonprofits, programs → shifts → signups ← volunteers |
| 4 | **HireLoop** | Recruitment / applicant tracking | High | Preact + Vite | 2 recruiting firms, clients → jobs → applications ← candidates |
| 5 | **Stockroom** | Inventory & purchasing for independent retailers | High | Vanilla TypeScript + Vite | 2 retailers, suppliers/products/purchase orders/movements |

A static **showcase hub** links all five, shows the portfolio, how to sign in,
and the consolidated findings. A **capability probe** (adversarial QA + API/CLI
feature sweep) covers cross-cutting FLXBL behaviour the apps do not.

## Shared app contract (all five)

- **Backend**: local FLXBL at `http://localhost:3001` (Dynamic REST
  `/api/v1/dynamic/...`, GraphQL `/api/v1/dynamic-gql/{tenantId}`), local admin UI
  at `http://localhost:5173`, MailDev at `http://localhost:1080`.
- **Auth**: browser app signs in via `POST /api/v1/auth/login` with the tenant's
  FLXBL user email + password; uses the returned JWT as `accessToken` on the
  generated `createFlxblClient` (never embeds an API key in the browser). Each
  tenant has its own admin account; "Switch workspace" signs out and lets the
  reviewer enter the other tenant. Demo accounts are visibly listed on the login
  screen. Token in `localStorage`; `/api/v1/auth/me` validates on reload.
- **Multi-tenancy**: two fully provisioned FLXBL tenants per app (same schema),
  each with realistic seed data. Cross-tenant isolation is tested explicitly:
  tenant B's UI never sees tenant A's data, and tenant B's token gets 404 when
  asking for an A record id.
- **Codegen**: `flxbl generate` against a tenant token store → `src/flxbl/_generated`;
  commit generated files; do not hand-edit them. Regenerate after schema change.
- **Schema evolution**: every app seeds v1 data, then applies a non-breaking v2
  schema migration through `flxbl schema migrate --file ... --yes` and uses the
  new field in the UI. Old records keep working.
- **GraphQL**: at least one dashboard/insight query per app via
  `client.graphql(tenantId, ...)` (not just REST).
- **UI quality**: distinct product identity, dense real app shell, loading /
  empty / error / form validation states, keyboard labels, confirmation for
  destructive actions, no dead buttons, no fake hard-coded records.
- **Verification**: Playwright (system Chrome channel, headless) E2E happy path +
  tenant switch + isolation; plus a real-user walkthrough in a Chrome incognito
  window via the computer-use skill (CUA) with screenshots.
- **Ports**: RelayDesk 5181, FieldLedger 5182, ShiftKind 5183, HireLoop 5184,
  Stockroom 5185. Hub 5180 (lead). Each agent runs its own dev server via nohup.
- **Directory**: `~/Developer/flxbl-showcase/<project>/` (agent-owned).
  Shared helpers/docs in `_shared/` and `docs/` are read-only for builders.

## Use case briefs

### 1. RelayDesk — client feedback & roadmap (Svelte 5, port 5181)
Tenants: **Northwind Digital** (`relaydesk.northwind@example.com`) and **Bluepeak Studio**
(`relaydesk.bluepeak@example.com`). Password `DemoPass2026!`.

Domain: `Client`, `Project`, `Feedback`, `Comment`.
- Client: `name`, `industry`, `contactEmail`, `status` (active/prospect/archived), `notes`
- Project: `name`, `summary`, `ownerName`, `status` (discovery/active/paused/launched), `targetDate`
- Feedback: `title`, `detail`, `status` (new/triage/planned/in_progress/shipped/declined),
  `priority` (low/medium/high/urgent), `impact` (small/medium/large), `source` (client/internal/research),
  `voteCount` (NUMBER) — plus v2 fields: `targetQuarter` (STRING), `confidence` (ENUM low/medium/high)
- Comment: `author`, `body`, `isInternal` (BOOLEAN)
- Relationships: `Client HAS_PROJECT Project`, `Project HAS_FEEDBACK Feedback`, `Feedback HAS_COMMENT Comment`

Must-have flows: sign-in/tenant switch; dashboard (totals by status/priority, recent
activity, top voted open items, GraphQL insight); roadmap board by status with move
status action; filter/search/sort; create client/project/feedback; feedback detail
with comments; add comment; vote; edit feedback incl. v2 fields; cursor pagination
on the feedback list. Stretch: invite a Viewer/Editor tenant user via the FLXBL API
and verify role permission; CSV export.

### 2. FieldLedger — field service & maintenance (React 19, port 5182)
Tenants: **Apex Facilities** (`fieldledger.apex@example.com`) and **Harbor Mechanical**
(`fieldledger.harbor@example.com`).

Domain: `Site`, `Asset`, `WorkOrder`, `Technician`, `Inspection`.
- Site: `name`, `address`, `city`, `contactName`, `contactPhone`, `siteType` (office/retail/industrial/residential), `serviceTier` (standard/priority/vip)
- Asset: `name`, `category` (HVAC/electrical/plumbing/fire_safety/other), `serialNumber`, `installedAt` (DATETIME), `warrantyUntil` (DATETIME), `condition` (good/fair/poor/critical), `notes`
- WorkOrder: `title`, `description`, `priority` (low/medium/high/urgent), `status` (open/scheduled/in_progress/on_hold/completed), `dueAt` (DATETIME), `estimatedHours` (FLOAT), `completedAt` (DATETIME), plus v2: `slaHours` (NUMBER), `safetyRisk` (ENUM low/medium/high)
- Technician: `name`, `role` (technician/lead/contractor), `phone`, `email`, `active` (BOOLEAN)
- Inspection: `summary`, `passed` (BOOLEAN), `findings` (TEXT), `inspectedAt` (DATETIME)
- Relationships: `Site HAS_ASSET Asset`; `Asset HAS_WORKORDER WorkOrder`; `WorkOrder ASSIGNED_TO Technician` (edge props `shift` day/night/on_call, `plannedHours` FLOAT); `WorkOrder HAS_INSPECTION Inspection`

Must-have flows: ops dashboard (open/urgent/overdue counts, completion rate, GraphQL
technician workload); work-order board/list with priority/status/search filters and
sort by due date (cursor pagination); create work order from an asset; assign
technician with edge properties and edit the edge; move status; log inspection;
asset detail with related history; site/asset/technician create; v2 SLA/risk fields
used in list + detail. Stretch: CSV export; a Viewer account restricted from edits;
read-only API key demo.

### 3. ShiftKind — volunteer & program coordination (Vue 3, port 5183)
Tenants: **Riverside Mutual Aid** (`shiftkind.riverside@example.com`) and
**BrightPaths Foundation** (`shiftkind.brightpaths@example.com`).

Domain: `Program`, `Shift`, `Volunteer`, `Signup`.
- Program: `name`, `category` (food/housing/education/environment/health), `summary`, `status` (active/upcoming/archived), `startDate`, `endDate`
- Shift: `title`, `startsAt` (DATETIME), `endsAt` (DATETIME), `location`, `capacity` (NUMBER), `notes`, `status` (open/full/cancelled)
- Volunteer: `name`, `email`, `phone`, `skills` (STRING_ARRAY), `availability` (STRING_ARRAY), `status` (active/inactive)
- Signup: `status` (confirmed/attended/no_show/cancelled), `hours` (FLOAT), `notes`
- Relationships: `Program HAS_SHIFT Shift`; `Shift HAS_SIGNUP Signup`; `Volunteer MADE_SIGNUP Signup`
- v2: `Shift.transportNeeded` (BOOLEAN), `Volunteer.emergencyContact` (STRING)

Must-have flows: dashboard (upcoming shifts, volunteer count, confirmed/attended
hours, fill rate, GraphQL hours-by-program); shift list with date/status filters
and capacity fill bars; shift detail roster; add volunteer; sign-up volunteer to
shift (create Signup + both relationships), update signup status/hours; mark
attended; create program/shift; volunteer directory with skills search/filter;
v2 fields in UI. Stretch: copy last week's shift; CSV export; Viewer account check.

### 4. HireLoop — recruitment / applicant tracking (Preact, port 5184)
Tenants: **TalentBridge Search** (`hireloop.talentbridge@example.com`) and
**Northstar People** (`hireloop.northstar@example.com`).

Domain: `Client`, `Job`, `Candidate`, `Application`, `Interview`.
- Client: `companyName`, `industry`, `contactName`, `contactEmail`, `tier` (standard/preferred/strategic), `notes`
- Job: `title`, `location`, `employmentType` (full_time/part_time/contract), `seniority` (junior/mid/senior/lead), `status` (open/on_hold/closed), `salaryMin` (NUMBER), `salaryMax` (NUMBER), `openedAt` (DATETIME), `workMode` (onsite/hybrid/remote)
- Candidate: `name`, `email`, `headline`, `skills` (STRING_ARRAY), `location`, `source` (referral/linkedin/website/event/outbound), `yearsExperience` (NUMBER)
- Application: `stage` (sourced/screening/interview/offer/hired/rejected), `score` (NUMBER 1-5), `notes`, `appliedAt` (DATETIME)
- Interview: `scheduledAt` (DATETIME), `format` (video/phone/onsite), `interviewer`, `outcome` (pending/passed/failed), `feedback`
- Relationships: `Client HAS_JOB Job`; `Job HAS_APPLICATION Application`; `Candidate HAS_APPLICATION Application`; `Application HAS_INTERVIEW Interview`
- v2: `Candidate.visaSponsorship` (BOOLEAN), `Job.equityBand` (STRING)

Must-have flows: dashboard (open jobs, pipeline totals, interviews this week, GraphQL
stage funnel); pipeline kanban by stage (move stage); candidate directory with
skills search/filter; job detail with applications; candidate detail with
applications + interviews; create client/job/candidate; create application; schedule
interview and record outcome; v2 fields. Stretch: CSV export; source breakdown
chart; cursor pagination.

### 5. Stockroom — inventory & purchasing (Vanilla TypeScript, port 5185)
Tenants: **Cedar & Co. Hardware** (`stockroom.cedar@example.com`) and **Volt Supply**
(`stockroom.volt@example.com`).

Domain: `Supplier`, `Product`, `PurchaseOrder`, `Movement` (plus optional `Location`).
- Supplier: `name`, `contactEmail`, `leadTimeDays` (NUMBER), `rating` (NUMBER 1-5), `active` (BOOLEAN), `notes`
- Product: `sku`, `name`, `category` (fasteners/tools/electrical/safety/plumbing/other), `unitCost` (FLOAT), `unitPrice` (FLOAT), `reorderPoint` (NUMBER), `stockOnHand` (NUMBER), `active` (BOOLEAN), `binCode` (STRING, v2), `abcClass` (ENUM A/B/C, v2)
- PurchaseOrder: `reference`, `status` (draft/sent/partial/received/cancelled), `expectedAt` (DATETIME), `notes`
- Movement: `kind` (receipt/issue/adjustment/return), `quantity` (NUMBER), `reason`, `occurredAt` (DATETIME)
- Relationships: `Supplier SUPPLIES Product`; `Supplier HAS_PURCHASE_ORDER PurchaseOrder`; `PurchaseOrder ORDERS Product` (edge props `quantity` NUMBER, `unitCost` FLOAT); `Product HAS_MOVEMENT Movement`
- v2: `Product.binCode`, `Product.abcClass`

Must-have flows: dashboard (SKU count, stock value, low-stock list, open POs,
GraphQL low-stock summary); product directory with search/category filters and
low-stock indicator; create/edit product; receive/issue/adjust stock (create
Movement, update stockOnHand — explicit fail-fast/rollback on partial failure);
supplier list/create; purchase order create with line items on the ORDERS edge,
update quantities/status; receive PO line → movement; v2 bin/abc fields used.
Stretch: CSV export; reorder suggestions; API key read-only integration demo.

## Capability probe (adversarial QA + feature sweep)

One agent owns cross-cutting validation independent of the apps: tenant isolation
attack matrix (cross-tenant id GET/PATCH/DELETE, filter `tenantId`, GraphQL wrong
tenant, relationship cross-tenant link, API key scope), RBAC roles/invites,
scoped API keys, schema breaking-change gate + migration failure/retry, cursor
pagination semantics, fulltext search, vectors, files, webhooks, identity
lifecycle (end-user register/verify/login vs data plane), schema templates,
OpenAPI/GraphQL SDL, CLI/CLI-skill doc mismatches, package/source drift. Writes
`docs/CAPABILITY-MAP.md`, `docs/FINDINGS-probe.md`, and memory WorkItems.

## Definition of done (session)

1. All five apps built, seeded, running on their ports; hub at 5180 links them.
2. Each app has README, screenshots, E2E evidence and a real-user CUA walkthrough.
3. Tenant isolation demonstrated for each; schema evolution done for each.
4. `docs/SHOWCASE-REPORT.md` (lead): portfolio, what FLXBL did well, what broke,
   consolidated findings with memory IDs, how to run/review, limitations.
5. Memory graph: Session updated `completed`; WorkItems/Component links read back;
   no secrets; deduped findings.
