# FieldLedger — FLXBL findings

> **Historical build record — 19 Dec 2026.** Package names (`@flxbl-dev/*`) and the old
> localhost-only hub reflect the state at build time; the current scope is `@sarbu89/*` and the
> public front door is the gallery in [`../gallery/`](../gallery/). Several findings below were
> addressed in the relaunch hardening sprint — read this as the audit record, not current status.
> See [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

Session: `flxbl:session:2026-12-19-flxbl-showcase` · Component: `showcase-fieldledger` · Built 2026-12-19 against the
local FLXBL stack at `http://localhost:3001` (installed `@flxbl-dev/cli@0.9.0`, `@flxbl-dev/client@0.6.0`, monolith
source at `~/Developer/flxbl-monolith`).

These are **FLXBL-side** findings (or platform limits), not FieldLedger app bugs. Each new WorkItem in the memory graph
carries the same repro → expected/actual → impact → **Fix plan** text. Findings already recorded by other showcase
agents are referenced, not duplicated (search first: `MATCH (w:WorkItem) WHERE w.id CONTAINS 'showcase' …`).

## New findings recorded by FieldLedger

### FL-1 · `/api/v1/auth/login` is throttled at 10/min per IP, shared across every app on localhost
**Memory:** `flxbl:work:showcase-fieldledger-login-throttle` · kind `bug` · priority **P2** · status `open`

**Observation.** `POST /api/v1/auth/login` answers with `x-ratelimit-limit: 10` and returns
`429 {"message":"ThrottlerException: Too Many Requests"}` once 10 sign-ins from one IP happen within the window. The
bucket is keyed by IP, not by account or tenant, so all five showcase apps (all on `localhost`) and any Playwright
rerun share it.

**Repro.**
1. From one IP, `POST http://localhost:3001/api/v1/auth/login` with any demo account 11 times inside 60 s.
2. The 11th response is 429; the FieldLedger login screen shows *“Too many sign-in attempts. Wait a minute, then try
   again.”*
3. A full `npx playwright test` rerun then fails at the first click: `expect(getByTestId('dashboard')).toBeVisible()`
   times out (the login error alert is on screen). We reproduced this twice while other showcase apps were being
   exercised; a curl immediately after the bucket drained returned 200 with `x-ratelimit-remaining: 6`.

**Expected.** Local/demo auth should allow 5 apps × 2 tenants plus test reruns (e.g. 60/min), or be keyed by
account/IP+email; a 429 should tell the caller how long to wait.

**Actual.** 10/min hard per IP; tenants and apps share one bucket; the 429 body has no retry window (only the header
`retry-after`, which `@flxbl-dev/client` does not surface).

**Impact.** The documented one-click demo and the E2E suite intermittently cannot start. Our happy-path suite got past
sign-in only when no other app was logging in; this is environment flakiness caused by the platform limit, not app
logic.

**Fix plan.** Raise the login throttle default for the local/showcase profile (e.g. `AUTH_LOGIN_LIMIT` 60/min) or key
the tracker on `email + req.ip`; include `Retry-After` in the 429 body; add a test that performs 11 sequential
logins across two accounts and asserts the 11th is allowed under the new limit. Document the override in the
showcase README.

**Evidence.** 429 response headers captured 2026-12-19 13:33 CET; Playwright `error-context.md` snapshot shows the
login alert “Too many sign-in attempts…”. Related, already tracked: registration throttle
`flxbl:work:showcase-register-throttle-ux`.

---

### FL-2 · `ADD_FIELD` for an optional NUMBER backfills existing nodes with `0` (not null/absent)
**Memory:** `flxbl:work:showcase-fieldledger-number-default-zero` · kind `bug` · priority **P2** · status `open`

**Observation.** The v1→v2 migration added `WorkOrder.slaHours` (`NUMBER`, `required: false`) and
`WorkOrder.safetyRisk` (`ENUM`, `required: false`). For both tenants the migration reached `COMPLETED`, and the
operation detail reports:

```json
{"operationType":"ADD_FIELD","entityName":"WorkOrder",
 "details":{"required":false,"fieldName":"slaHours","fieldType":"NUMBER","defaultValue":0}}
```

Existing work orders then read back `slaHours: 0` (e.g. *“Ammonia compressor C-1 bearing inspection”*) while
`safetyRisk` is absent/null.

**Repro.**
1. v1 schema with `WorkOrder { title, … }`; seed ≥ 2 work orders.
2. `flxbl schema migrate --file schema.v2.json --yes --json` where v2 adds an optional NUMBER field; poll
   `flxbl schema migration-status <id> --json` → `COMPLETED`.
3. `POST /api/v1/dynamic/WorkOrder/query {"limit":2}` → every legacy node has `slaHours: 0`; `safetyRisk` missing.
4. FieldLedger's first `--apply-v2` backfill checked `slaHours == null`, so it skipped **all** 35 rows; we had to
   treat `<= 0` as unset and re-run.

**Expected.** An optional numeric field added by a migration leaves existing nodes unset (absent/null), or the
migration response/codegen documents the applied default; nullish checks should identify legacy rows.

**Actual.** `0` is indistinguishable from a real “0-hour SLA target”; a nullish backfill check silently no-ops.

**Impact.** Consumers can silently mis-handle unscheduled/legacy values; backfills and analytics using `== null` skip
the records they were meant to fill. (Related but different type: `flxbl:work:showcase-hireloop-optional-string-empty-default`
reports optional STRING backfilled as `""`.)

**Fix plan.** In `migration-operation-generator` / operand execution, omit `defaultValue` for nullable NUMBER (or
default to `null` unless the schema declares an explicit default); add a migration integration test asserting
`MATCH (n:WorkOrder) RETURN n.slaHours` is null/absent for pre-existing nodes after ADD_FIELD; if `0` is intentional,
surface `defaultValue` in the `schema migrate` JSON response and in generated type comments so callers know.

**Evidence.** Apex migration `928408a6-9954-4008-bea4-2064344fe970` and Harbor `28d29b17-37fa-420e-bc24-ce42de555dc2`
(both COMPLETED; operations above); before backfill: `{"title":"Ammonia compressor C-1 bearing inspection","slaHours":0}`.
After `node seed.mjs --apply-v2`: 18 + 17 work orders carry 4/8/24/48 h targets and low/medium/high risk.

---

### FL-3 · GraphQL validation errors return the full server stack trace
**Memory:** `flxbl:work:showcase-fieldledger-graphql-stacktrace` · kind `bug` · priority **P3** · status `open`

**Observation.** Sending a GraphQL query that references a field not in the active schema (e.g. `slaHours` before
the v1.1 migration) returns HTTP 200 with
`errors[0].extensions.stack` containing absolute server paths and module frames
(`/Users/marko/Developer/flxbl-monolith/node_modules/graphql/validation/rules/FieldsOnCorrectTypeRule.js`,
`.../instrumentation.ts:…`), plus `extensions.code: INTERNAL_SERVER_ERROR` and an `errorId`.

**Repro.**
```bash
curl -s -X POST http://localhost:3001/api/v1/dynamic-gql/<apex-tenant-id> \
  -H "Authorization: Bearer <jwt>" -H 'Content-Type: application/json' \
  -d '{"query":"{ workOrders(limit:2){ slaHours } }"}' | jq '.errors[0].extensions.stack'
```
(on a tenant whose active schema is 1.0.0; after the migration the same query succeeds).

**Expected.** Client-facing GraphQL validation errors contain the message/locations/errorId but no stack trace
(dev-only at most, behind an explicit debug flag).

**Actual.** Every schema-validation error ships a full stack trace to any authenticated tenant user.

**Impact.** Leaks local filesystem paths and server module layout; error payloads are large; a poor API contract for
integrators.

**Fix plan.** Sanitize GraphQL error formatting in the dynamic-gql error handler: strip `extensions.stack` (and
equivalent) unless an explicit `DEBUG_GRAPHQL_STACKS=true` flag is set; add a controller/e2e test asserting
`errors[0].extensions.stack` is undefined for an unknown-field query.

---

## Encountered while building — already tracked by other agents (not duplicated)

| Finding | Why it matters to FieldLedger | Existing WorkItem(s) |
|---|---|---|
| `@flxbl-dev/client@0.6.0` calls the saved `fetch` reference unbound → **`TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation`** on every browser data call | First browser smoke of our dashboard showed the error state with that exact message; fixed in `src/flxbl/api.ts` by passing `fetch: (input, init) => window.fetch(input, init)` to `createFlxblClient` (per the client reference's config type). Without it no generated-client call works in a browser. | `flxbl:work:showcase-relaydesk-client-fetch-binding` |
| `flxbl generate` 0.9.0 emitted `client.ts` fails strict `tsc --noEmit` with **TS2352** on relationship-list `as Promise<…>` casts | Our v1 and v2 generated clients both failed `npm run typecheck` with 4 TS2352 errors (`client.ts:47,61,75,83`) until patched. Workaround in repo: `scripts/patch-generated.mjs` widens those 4 casts to `as unknown as Promise<…>`; run after every `flxbl generate` (documented in README). | `showcase-relaydesk-codegen-ts2352`, `showcase-shiftkind-codegen-ts2352` |
| Tenant-wide request throttle (~100/min) starved by broad REST fan-out; the client has no 429 backoff | Our first `node seed.mjs` rerun got 429 after the v1 seed; the initial workspace loader (4 list queries + 21 per-record relationship lists ≈ 25 calls per page load) would have made this worse. We made the workspace graph **one GraphQL query** with REST fallback, added 4× 429 retry (2–15 s) to React Query and 7-attempt exponential backoff to `seed.mjs`. | `flxbl:work:showcase-relaydesk-tenant-throttle-429`, `showcase-shiftkind-fanout-throttle` |
| Registration IP throttle (5/h) blocked provisioning of the two tenants until the lead cleared derived throttle state | Lead provisioned both tenants; FieldLedger never calls `/auth/register` again. | `flxbl:work:showcase-register-throttle-ux` |
| `/query` ignores `select`; loose `where` type validation; invite flow broken; RBAC not a security boundary; breaking migrations block the data plane | FieldLedger does not use `select`, sends correctly typed filters only, has no invitations, no Viewer account, no read-only API-key demo, and used only an additive v2 migration. Limits are stated in README. | Probe findings (see `docs/FINDINGS-probe.md`, e.g. `showcase-probe-invite-activation-broken`, `showcase-probe-viewer-control-plane-writes`, etc.) |

## Non-findings / notes (not FLXBL defects)

- **CUA incognito window stayed blank.** After the hub's “Open FieldLedger →” link navigated the assigned window
  `5885` to `http://localhost:5182/login`, the tab title/URL were right but the page rendered blank in that window
  (empty web-content accessibility tree; window-level Reload/address-bar attempts did not recover it). Playwright's
  system Chrome at the same URL and same Vite server works (login, dashboard, all pages). Treated as environment
  quirk, not an app or FLXBL finding; CUA real-user pass is reported as **not completed**.
- **Cursor + cache behaviour.** After loading all pages, clearing filters restores the cached 3-page (18-row) cursor
  state instead of resetting to 8 — expected TanStack Query server-state reuse (the E2E was corrected accordingly).
- **Unassign is the only destructive UI action**; it is confirmed via dialog. Creation rollback deletes the new
  work order / asset / inspection if the follow-up relationship create fails, so no orphan records remain.
- **Seed dates are relative to first seed time**; a re-seed never moves existing dates (idempotent by natural key:
  site name, asset serial, technician email, work-order title, inspection summary).
- **App-side bugs fixed during the build** (not FLXBL findings): wrong asset→work-order relationship direction in the
  asset-detail loader (`direction: 'in'` → `'out'`) made history show zero; fixed and re-verified with a passing
  asset-history E2E step. Initial 8-row list expectation after clearing filters was corrected to the cached 18 rows.
