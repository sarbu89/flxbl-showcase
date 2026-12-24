# ShiftKind — FLXBL findings

> **Historical build record — 19 Dec 2026.** Package names (`@flxbl-dev/*`) and the old
> localhost-only hub reflect the state at build time; the current scope is `@sarbu89/*` and the
> public front door is the gallery in [`../gallery/`](../gallery/). Several findings below were
> addressed in the relaunch hardening sprint — read this as the audit record, not current status.
> See [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

Findings discovered while building, seeding, migrating and verifying ShiftKind (Vue 3 + Vite + TS on the local
FLXBL stack, 2026-12-19). Every item recorded in the FLXBL memory graph is linked to component
`showcase-shiftkind` and session `flxbl:session:2026-12-19-flxbl-showcase`. No tokens/keys are stored here.

> Existing probe/lead findings that ShiftKind ran into are **referenced, not duplicated** at the bottom.

---

## New WorkItems recorded by ShiftKind

### 1. `flxbl:work:showcase-shiftkind-codegen-ts2352` — P2 · bug · open
**Generated client relationship-list casts fail strict TypeScript (TS2352)**

**Repro**
```bash
flxbl generate --output src/flxbl/_generated --json     # @flxbl-dev/cli 0.9.0, interface or zod, ShiftKind schema with 3 relationships
npx vue-tsc -p tsconfig.app.json --noEmit                 # TypeScript 5.9.3, strict: true
```
→ 3 errors in `src/flxbl/_generated/client.ts` (lines 44 / 58 / 72):
```
error TS2352: Conversion of type 'Promise<{ items: Record<string, unknown>[]; count: number; }>' to type
'Promise<{ items: HAS_SHIFTWithShift[]; count: number; }>' may be a mistake because neither type sufficiently
overlaps with the other.
```
The emitted code is `...list("HAS_SHIFT", options) as Promise<{ items: HAS_SHIFTWithShift[]; count: number }>`.
Both `--format interface` and `--format zod` emit the same casts.

**Expected** — `flxbl generate` output typechecks under a strict TypeScript app without edits.
**Actual** — every generated client fails the consuming app's typecheck until patched.
**Impact** — all strict-TS consumers must patch generated output (which docs say not to hand-edit) or silence
`client.ts` with `@ts-nocheck`; the relationship helpers are not actually typechecked.
**Workaround in this app** — `scripts/postgenerate.mjs` (run right after every `flxbl generate`, documented in
README) rewrites the cast to `as unknown as Promise<{ items: … }>` (3 occurrences). Semantics unchanged;
`vue-tsc` then passes.
**Fix plan** — in the CLI codegen template emit `as unknown as Promise<{ items: … }>` (or give the base
`relationships().list()` generic typing instead of `Record<string, unknown>`); add a codegen conformance test
that runs `tsc --noEmit --strict` over generated output for a schema with relationships and asserts 0 errors.

---

### 2. `flxbl:work:showcase-shiftkind-fanout-throttle` — P2 · follow_up · open
**Tenant throttle 100 req/min breaks relationship fan-out: one ShiftKind dashboard load issued ~114 REST calls → 429s**

**Repro (observed)**
- Tenant seeded with 5 programs / 18 shifts / 16 volunteers / 88 signups.
- A first-draft dashboard resolved the graph entirely through REST: programs list (1) + volunteers list (1) +
  per-program `HAS_SHIFT` lists (5) + per-shift `HAS_SIGNUP` lists (18) + per-signup incoming `MADE_SIGNUP`
  lists for volunteer attribution (88) ≈ **114 requests in one page load**.
- `TENANT_THROTTLE_LIMIT` default in `.env.development` is **100 / 60 s** per tenant (`TenantThrottlerGuard`
  tracks `tenant:<tenantId>`); the dashboard then returned a wall of **429 `ThrottlerException`** and rendered
  empty/error states. Separately, `seed.mjs` at 300 ms pacing (~200 req/min) got 429 after ~100 requests;
  only 650 ms pacing (<100/min) or a `retry-after: 60` backoff completed.
- Confirmed via Redis counters and by re-running at different pacing; the fresh dashboard after the fix
  (1 GraphQL snapshot + 1 GraphQL insight = 2 requests) loads cleanly with no 429s.

**Expected** — a documented request budget plus a first-class way to read a connected graph in one round-trip,
or a throttle that does not make normal page loads fail.
**Actual** — the REST client can only fetch one relationship hop per request (generated helpers have no
include/traverse option, no batch relationship-list); a real roster UI therefore fans out. The 100/min limit
and `Retry-After: 60` behaviour are only discoverable by being throttled and are not in the skill docs.
**Impact** — seed scripts, dashboards and roster pages intermittently 429; one page load can exhaust the whole
per-tenant minute.
**Workaround in this app** — all snapshot reads now use **one GraphQL traversal**:
`programs → shifts → signups` plus `volunteers → signups` (signup↔volunteer attribution), and hours-by-program
is a second GraphQL call. Page loads dropped from ~114 to 1–3 requests. `seed.mjs` paces at ~650 ms with
429 `retry-after` backoff. `loadShiftsPage` is 1 REST cursor query + 1 GraphQL snapshot.
**Fix plan**
1. Document the per-tenant Dynamic REST + GraphQL throttle (100/min), the separate buckets, and `Retry-After`
   handling in the `flxbl` skill and `_shared/README.md`.
2. Make relationship inclusion first-class in REST (`traverse`/nested nodes in one `/query` response) **or**
   add a documented "GraphQL nested-traversal snapshot" recipe to the generated-client guidance.
3. Add a smoke test that seeds a >100-record graph with the documented approach; consider raising
   `TENANT_THROTTLE_LIMIT` for local dev/showcase, and return the bucket name + reset seconds in the 429 body.

---

## Existing findings ShiftKind ran into (recorded by probe/lead — not duplicated)

| Memory ID | Why it mattered here |
|---|---|
| `flxbl:work:showcase-relaydesk-client-fetch-binding` | `@flxbl-dev/client` 0.6.0 calls the stored `fetch` as a detached method → "Illegal invocation" in Chrome. ShiftKind passes `fetch: (input, init) => window.fetch(input, init)` in `src/lib/db.ts` (documented there). |
| `flxbl:work:showcase-register-throttle-ux` | `register-ip` 5/hour + auth default 10/min blocked provisioning 10 showcase tenants from one IP; the 429 `retryAfter: 60` misreported an hour-long block. Lead cleared derived throttle state; both ShiftKind tenants were then provisioned. |
| `flxbl:work:showcase-probe-query-select-ignored` | REST `/query` ignores `select` → ShiftKind never relies on `select` (GraphQL snapshot requests explicit fields). |
| `flxbl:work:showcase-probe-query-input-validation-gaps` | `where` type errors are loose (`$in` non-array → 500, wrong scalar → `[]`); the app builds filters with correctly-typed values only. |
| `flxbl:work:showcase-probe-graphql-nested-scope-bypass`, `...relationship-scope-mismatch`, `...viewer-control-plane-writes` | RBAC gaps mean ShiftKind does **not** claim server-side role enforcement beyond JWT tenant isolation; no Viewer/role flows are exposed. |
| `flxbl:work:showcase-probe-cross-tenant-non404` | The paths ShiftKind uses for isolation (JWT `GET /dynamic/Shift/<foreign id>`) **do** return 404 — verified in E2E. Other paths are non-404 shapes; the app treats any failure as not-found. |
| `flxbl:work:showcase-probe-breaking-migration-locks-tenant` | Kept the v2 migration additive (non-breaking) so the tenant stayed queryable; `schema diff` reported `breakingChanges: []`. |
| `flxbl:work:showcase-probe-invite-activation-broken` / `...invite-unknown-roles-silent` | No invited users / Viewer account used for the demo (stretch gap). |

## Smaller observations (not filed as separate WorkItems)

- **`flxbl schema migrate --json` on a non-breaking change** returns `status: "PENDING"`, `schemaStatus:
  "MIGRATING"`, `executed: false` and the migrationId; status is only visible via
  `flxbl schema migration-status <id> --json` (which does report `COMPLETED` within ~1 s). Works as coded, but
  the top-level `migration-status` subcommand is easy to miss when the task text says "poll
  `schema migration-status`". Documented in the README commands.
- **Env:** the shell exports `FLXBL_INSTANCE_URL=https://api.flxbl.dev`; `flxbl` and any Node script reading it
  silently target the hosted API (ENOTFOUND / wrong instance). Always override for local work; `seed.mjs`
  ignores it on purpose and uses `SHIFTKIND_INSTANCE_URL` / `--instance` instead.
- **`select`-free GraphQL snapshot** is comfortably within limits: `programs → shifts → signups` +
  `volunteers → signups` in one request, and the full seeded two-tenant dataset (182 signups) resolves in
  ~0.3–0.6 s locally.
- **Cursor pagination works** via REST `first`/`after` (Relay `edges`/`pageInfo`) with `where`, `search` and
  `orderBy`; SDK types (`ConnectionResult`) match runtime for cursor calls. (A previously reported
  SDK/backend cursor mismatch did not reproduce on this stack; the earlier probe item
  `flxbl:work:packages-contract-auth-fixes` is marked done.)
- **`flxbl schema validate --file schema.v2.json --json`** → `{"valid":true,"errors":[],"warnings":[],
  "suggestions":[],"breakingChanges":[]}`; helpful for pre-migration checks.
- **`@flxbl-dev/client` 0.6.0 `QueryResult<T>` omits `pageInfo`/`edges`** although cursor calls return them;
  the typed overload for `first` correctly yields `ConnectionResult<T>` — code must keep both shapes in mind
  (ShiftKind uses `res.edges`/`res.pageInfo` for `first` calls and `res.items` for others).

## Evidence index

- Migration outputs: `.migrate-riverside.json`, `.migrate-brightpaths.json`; migration IDs in README.
- Seed logs: `.seed-v1.log`, seed summary in README (`seed.mjs` output).
- E2E: `tests/shiftkind.spec.ts` (5 tests) — see README "Verification evidence".
- Screenshots: `screenshots/` (Playwright `01`–`03`, CUA `cua-01`–`cua-03`).
- Memory readback of the two WorkItems: queried after write; both exist, `status: open`, linked to
  `showcase-shiftkind` and the showcase session.
