# HireLoop — FLXBL findings

> **Historical build record — 19 Dec 2026.** Package names (`@flxbl-dev/*`) and the old
> localhost-only hub reflect the state at build time; the current scope is `@sarbu89/*` and the
> public front door is the gallery in [`../gallery/`](../gallery/). Several findings below were
> addressed in the relaunch hardening sprint — read this as the audit record, not current status.
> See [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

Recorded 2026-12-19 by the HireLoop builder (showcase session `flxbl:session:2026-12-19-flxbl-showcase`, component `showcase-hireloop`). All are genuine, reproducible FLXBL product issues observed while building HireLoop; they are **not** app bugs. No secrets are included.

| # | Memory WorkItem | Kind | Priority | Status |
|---|---|---|---|---|
| H1 | `flxbl:work:showcase-hireloop-duplicate-relationship-name` | bug | P2 | open |
| H2 | `flxbl:work:showcase-hireloop-optional-string-empty-default` | follow_up | P3 | open |
| H3 | `flxbl:work:showcase-hireloop-application-reverse-traversal` | follow_up | P3 | open |

Each WorkItem has `ABOUT → Component {key:'showcase-hireloop'}` and `RECORDED_IN → Session {id:'flxbl:session:2026-12-19-flxbl-showcase'}`; all three were read back from the memory graph after writing. Summaries there carry the same repro / expected / actual / impact and an explicit **Fix plan**.

---

## H1 — Duplicate relationship names across sources fail schema creation with 422 and raw Prisma internals

- **Memory:** `flxbl:work:showcase-hireloop-duplicate-relationship-name` · bug · P2
- **Repro:** `POST /api/v1/schemas` (JWT, tenant user) with the natural ATS model from `docs/PLAN.md`:
  `Job HAS_APPLICATION Application` **and** `Candidate HAS_APPLICATION Application` (all five entities and other fields valid; schema v1 without the v2 fields).
- **Actual:** `HTTP 422` with
  ```json
  {"statusCode":422,"error":"DataIntegrityError","code":"DATA_INTEGRITY_VIOLATION",
   "message":"Data integrity violation during operation 'createTenantSchema': \nInvalid `tx.schemaRelationship.create()` invocation in\n/Users/marko/Developer/flxbl-monolith/src/infrastructure/database/prisma/repositories/schema.repository.ts:182:57\n... Unique constraint failed on the constraint: `schema_relationships_schemaId_name_key`"}
  ```
  The raw Prisma source path, call site and DB constraint name are returned to the API client. `_shared/provision.mjs` aborts mid-way on tenant 1; the tenant account already exists but has no schema.
- **Expected:** a 400 validation error naming the duplicate field; or support the same relationship name from different sources (the natural graph reading of the brief). At minimum, relationship names are **unique per schema** and that rule should be documented before authoring.
- **Impact:** the brief's schema cannot be created as written; the failure is an internal-constraint leak; provisioning takes a half-finished state and needs a second run after fixing the schema.
- **Fix plan:** validate duplicate relationship names in the create/update schema DTO or service and return a 400 field error (e.g. `relationships[2].name: 'HAS_APPLICATION' is already used by relationships[1]`); add "relationship names must be unique within a schema" to the schema-authoring docs; add an integration test that posts two same-named edges and expects 400 (and asserts no `DATA_INTEGRITY_VIOLATION` / repository path in the body). Longer term, consider scoping uniqueness to `(schemaId, sourceEntityId, name)` so `Job HAS_APPLICATION` and `Candidate HAS_APPLICATION` can coexist.
- **Workaround in HireLoop:** candidate-side edge renamed **`SUBMITTED_APPLICATION`** (same direction/target; documented in README; generated client helper `submittedApplication`).
- **Evidence:** `/tmp` probe output only (POST /api/v1/schemas → HTTP 422, response excerpt above; after the rename both tenants' schemas went ACTIVE 1.0.0). The tenant's active schema was unchanged by the probe (`HireLoop ATS:1.1.0:ACTIVE`).

---

## H2 — Additive optional STRING field is backfilled as empty string, not null/absent

- **Memory:** `flxbl:work:showcase-hireloop-optional-string-empty-default` · follow_up · P3
- **Repro:** schema v1.0.0 → v1.1.0 adds `Job.equityBand` (`STRING`, `required:false`) and `Candidate.visaSponsorship` (`BOOLEAN`, `required:false`) via `flxbl schema migrate --file schema.v2.json --yes --json`, then read `flxbl schema migration-status <id> --json`.
- **Actual:** both tenants' `ADD_FIELD` operations report `"defaultValue": ""` for `equityBand`; after migration every legacy Job row carried `equityBand: ""` (the `seed.mjs --v2` backfill comparison found all 13 TalentBridge + 17 Northstar jobs needed patching, whereas `visaSponsorship` defaulted to `false` as expected). GraphQL/REST therefore return an empty string instead of `null`/absent for legacy rows.
- **Expected:** new optional fields on existing nodes are absent/null (consistent with optional-field semantics before migration), or the default is documented.
- **Impact:** clients must treat `""` as unset (HireLoop's truthiness checks do); `$isNull` / `_isNull` filters won't find "not set" legacy rows; an empty equity pill would appear if UI only checked `!= null`; "has equity" filters need `/regex/`.
- **Fix plan:** for `ADD_FIELD` on optional STRING/NUMBER fields, backfill with null or omit the property (match the pre-migration optional semantics), reserving `""` for required-with-default; add a migration test asserting a legacy node with no value reads back as `null`/absent (`$isNull` matches N, not 0); document the default in the schema-evolution guide.
- **Evidence:** migration-status JSON for `a7b049ec-e331-44d2-b8c5-2761be5a725e` (TalentBridge) and `db276d96-bb4f-41ae-9c82-b86d4840e3a3` (Northstar): `operations[].details.defaultValue` = `""` for `Job.equityBand`, `false` for `Candidate.visaSponsorship`; `seed.mjs --v2` output: `talentbridge: 13 job(s) + 9 candidate(s) patched`, `northstar: 17 job(s) + 6 candidate(s) patched`. No blocking impact.

---

## H3 — GraphQL `Application` type has no `job`/`candidate` edge — target side of relationships is not traversable

- **Memory:** `flxbl:work:showcase-hireloop-application-reverse-traversal` · follow_up · P3
- **Repro:** GraphQL introspection on a seeded tenant: `{ __type(name:"Application") { fields { name } } }` → `id, createdAt, updatedAt, stage, score, notes, appliedAt, interviews`. `Job` exposes `applications`, `Candidate` exposes `applications`, but `Application` exposes neither `job` nor `candidate` (and no relationship ids).
- **Actual:** a client holding an application id cannot traverse to its role or candidate through GraphQL. Building the pipeline requires either N+1 REST relationship list calls (one per job + per candidate: 40 calls for HireLoop's seed) or a single reverse traversal `jobs { applications { id } } candidates { applications { id } }` and an id map (what HireLoop does in `LINKS_QUERY`).
- **Expected:** reverse traversal fields on the target type (e.g. `application.job`, `application.candidate`) — or at least expose the relationship endpoint/ids so the client does not have to invert the graph.
- **Impact:** asymmetrical data modelling; extra requests against the (100 req/min default) Dynamic REST tenant budget for any app that needs application→job/candidate context; easy to fall into an N+1 pattern.
- **Fix plan:** generate reverse nested fields for outgoing relationship declarations (or include `sourceId`/`targetId` on relationship edges returned by traversal); add an SDL snapshot/traversal test (`application.job` returns the linked Job); document clearly which side of a relationship exposes nested fields.
- **Evidence:** introspection output above; HireLoop's `LINKS_QUERY` in `src/lib/store.tsx` (one GraphQL call returning `clients→jobs`, `jobs→applications→interviews`, `candidates→applications`) replaced 40+ relationship list requests. Cross-tenant probe: tenant B's GraphQL `job(id: A-id)` → `null`. No blocking impact.

---

## Cross-referenced findings (encountered in HireLoop, already recorded — NOT duplicated)

These hit HireLoop during the build; the WorkItems were created by RelayDesk / the capability probe. HireLoop's own evidence is included for the lead's consolidation.

| Existing WorkItem | Seen in HireLoop as | Evidence |
|---|---|---|
| `flxbl:work:showcase-relaydesk-client-fetch-binding` (bug, open) | Every browser `createFlxblClient` call threw after sign-in: **“Network error: Failed to execute 'fetch' on 'Window': Illegal invocation”** (`@flxbl-dev/client@0.6.0` stores `globalThis.fetch` and calls it as `this.fetchFn(...)`). Sign-in via bare `fetch` worked, so the first data load was the failing step. | `screenshots/cua-5903-occluded.png` is the later CUA shot; the pre-fix error card read “We couldn’t load this workspace — Network error: Failed to execute 'fetch' on 'Window': Illegal invocation”. **Workaround:** `createFlxblClient({ …, fetch: window.fetch.bind(window) })` in `makeClient()` (`src/lib/store.tsx`). Fix: bind in the SDK constructor (`(config.fetch ?? globalThis.fetch).bind(globalThis)`), add a browser/jsdom test. |
| `flxbl:work:showcase-relaydesk-codegen-ts2352` (bug, open) | Fresh `flxbl generate --output src/flxbl/_generated` (CLI 0.9.0, schema 1.1.0) then `tsc --noEmit` → **4 × TS2352** in `src/flxbl/_generated/client.ts` (lines 52/66/80/94): relationship `.list()` result cast `as Promise<{ items: HAS_JOBWithJob[]; count: number }>` from `Promise<{ items: Record<string, unknown>[]; count: number }>`. | **Workaround:** `scripts/patch-generated.mjs` rewrites those casts to `as unknown as Promise<…>` (4 replacements; idempotent; run after every generate). Fix: regenerate with `as unknown as` or type the relationship list return. |
| `flxbl:work:showcase-relaydesk-tenant-throttle-429` (follow_up, open) | Dynamic REST tenant bucket tripped during seeding: after ~170 entity/relationship requests within a minute → `POST /api/v1/dynamic/Application/{id}/relationships/HAS_INTERVIEW` → **429** `{"statusCode":429,"error":"Too Many Requests","message":"ThrottlerException: Too Many Requests","retryAfter":60}`. Root cause visible in source: `dynamic-api.controller.ts:158` overrides the tenant limit with `getIntegerEnv('TENANT_THROTTLE_LIMIT', 100)` while `database.config.ts` defaults the same var to **300**. Relationships have no batch endpoint, so a 38-application seed needs ~220 writes. | Seed pacing at 750 ms/request + automatic `Retry-After` retry + signature-based repair of partial interview loops. E2E uses retry-on-429 for sign-in/API login because the per-IP auth throttle is shared across the five showcase apps. Fix: one source of truth for the default, expose `Retry-After`, consider a batch relationship endpoint; add a test for the documented limit. |
| `flxbl:work:showcase-register-throttle-ux` (bug, open) | Provisioning both tenants from `127.0.0.1` while the other showcase apps registered hit `POST /api/v1/auth/register` → **429** repeatedly (`retryAfter: 60`) for several minutes. The same request via the host's LAN address (`http://192.168.8.181:3001`, server bound `*:3001`) succeeded immediately (fresh per-IP bucket). No register retries were made after the lead's instruction; provisioning had already completed. | Fix per the existing WorkItem (registration throttle/retryAfter semantics + X-Forwarded-For). Env note for the showcase: provision from distinct egress IPs or raise `REGISTER_IP_LIMIT`. |

Other probe items relayed by the lead — REST `/query` ignores `select`, loose `where` typing, RBAC gaps (Viewer mutations, GraphQL nested scope bypass, identity hash leak, empty-scope keys), broken invite/reset flow, breaking-migration 503/retry behaviour — are documented in the probe's own `docs/FINDINGS-probe.md` / memory WorkItems and are summarised in HireLoop's README “Limitations”. HireLoop does not depend on API-key scopes, invites, `select`, or breaking migrations.

---

## Environment / tooling notes (not FLXBL bugs)

- **CUA window 5903 unusable after navigation.** From the hub (AX tree present) I invoked the “Open HireLoop →” `AXLink` with window-level `invoke`; Chrome navigated to `localhost:5184`, the tab title became “Overview · HireLoop”, but the window's AX tree then contained chrome-only nodes (no `AXWebArea`) and `getScreenshot()` returned a dark unpainted surface (also dark for the hub while its AX tree was fine). Reload / back / re-invoke reproduced it. No `app.activate()` or app-level keyboard was used. Saved evidence: `screenshots/cua-5903-occluded.png`. Window **5921** was showing “Pipeline · HireLoop” but is not my assigned window and I did not operate it. Real-user flows were covered by Playwright system Chrome instead.
- **Shared local auth throttle** (per-IP, all five apps + tooling) caused sporadic 429s on `/auth/login` during capture/E2E; the E2E helper waits out the advertised window and retries.
- **Staging → showcase sync:** the builder's session remained `workspace-write` to the monolith after the lead's policy update; files live at `~/Developer/flxbl-monolith/.hireloop-build/` and are re-synced by the lead into `~/Developer/flxbl-showcase/hireloop/`. (`.secrets/` included; `node_modules/` excluded — reinstall or copy.)
- While capturing screenshots, a stray Northstar application (`Aiko Tanaka | Brand Partnerships Lead`, notes “guuuvgugu”, created 12:18Z) appeared from outside the seed (likely stray input in a shared browser window). It was removed; Northstar is back to the seeded 43 applications. `seed.mjs` does not create it.
