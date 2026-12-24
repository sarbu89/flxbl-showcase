# RelayDesk — FLXBL findings

> **Historical build record — 19 Dec 2026.** Package names (`@flxbl-dev/*`) and the old
> localhost-only hub reflect the state at build time; the current scope is `@sarbu89/*` and the
> public front door is the gallery in [`../gallery/`](../gallery/). Several findings below were
> addressed in the relaunch hardening sprint — read this as the audit record, not current status.
> See [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

Session `flxbl:session:2026-12-19-flxbl-showcase` · Component `showcase-relaydesk` · recorded 2026-12-19 by the
RelayDesk builder. Everything below was hit while building and verifying this app. Each item is also a `WorkItem`
in the FLXBL memory graph (`flxbl:work:showcase-relaydesk-*`) linked `ABOUT showcase-relaydesk` and `RECORDED_IN`
this session. No secrets, tokens or credential values are included; all repros use local demo tenants.

| # | Finding | Kind | Priority | Memory WorkItem |
|---|---|---|---|---|
| RD-1 | `@flxbl-dev/client@0.6.0` invokes `fetch` as a detached method → `Illegal invocation` in browsers | bug | **P1** | `flxbl:work:showcase-relaydesk-client-fetch-binding` |
| RD-2 | Generated `client.ts` fails strict typecheck with TS 5.9 (TS2352 on relationship-list casts) | bug | **P2** | `flxbl:work:showcase-relaydesk-codegen-ts2352` |
| RD-3 | Migration progress counters mix units: `processedNodes` 24 vs `totalNodes` 48 for 24 feedback nodes | bug | P3 | `flxbl:work:showcase-relaydesk-migration-progress-units` |
| RD-4 | Tenant-wide 100 req/min throttle is starved by concurrent tooling; SDK has no 429 backoff | follow_up | P3 | `flxbl:work:showcase-relaydesk-tenant-throttle-429` |

---

## RD-1 — `@flxbl-dev/client@0.6.0`: browser `fetch` is invoked as a method → `Illegal invocation` (P1, bug)

**Area:** `@flxbl-dev/client` 0.6.0 browser usage with JWT (`createFlxblClient({ instanceUrl, accessToken })`).

**Evidence**

- In the first RelayDesk browser run, `POST /api/v1/auth/login` and `GET /api/v1/auth/me` (plain `fetch`) succeeded,
  but the Overview showed *“Could not load the overview. Network error — could not reach the FLXBL API.”* and the
  browser network log showed **no data-plane request at all**.
- Minimal repro in Chrome (Playwright, system Chrome, headless):

  ```js
  const o = { fetchFn: window.fetch };
  await o.fetchFn('/api/v1/auth/me');
  // TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation
  await (0, window.fetch)('/api/v1/auth/me'); // → 401 (request is sent, expected without a token)
  ```

- Root cause: `node_modules/@flxbl-dev/client/dist/client.js`:
  `this.fetchFn = config.fetch ?? globalThis.fetch;` then `await this.fetchFn(url, options)` — as a property call,
  `this` inside `fetch` becomes the `FlxblClient` instance, not `Window`. The SDK catches the TypeError and wraps it
  as `FlxblApiError(…, statusCode 0)`, so every data call looks like a network outage.
- This is the default path: no custom `fetch` passed → `globalThis.fetch` stored and called as a method.

**Expected:** the documented browser/JWT pattern (`createFlxblClient({ instanceUrl, accessToken })`) works in Chrome.

**Actual:** every data-plane call rejects with `Network error: Failed to execute 'fetch' on 'Window': Illegal
invocation`; sign-in can succeed and then the whole app looks offline. No request reaches the backend.

**Impact:** all browser SPAs using the SDK's default transport are broken on first data call; easy to misdiagnose as
CORS/backend outage. Any browser consumer needs an undocumented workaround.

**Workaround used in RelayDesk (verified):** pass a bound/wrapped fetch in `src/lib/session.svelte.ts`:

```ts
createFlxblClient({
  instanceUrl: window.location.origin,
  accessToken: session.token,
  fetch: (input, init) => globalThis.fetch(input, init),
});
```

After this change the Overview, lists, detail, writes and GraphQL calls all succeed in the browser (Playwright E2E:
2 passed). Suggested upstream fix: store a bound call — `this.fetchFn = (config.fetch ?? globalThis.fetch).bind(globalThis)`
or `this.fetchFn?.call(globalThis, …)` — or call `globalThis.fetch(...)` when no custom fetch is configured.

**Also reported by the capability probe** (lead relay, same session): this item keeps the app-level evidence and the
verified workaround for RelayDesk.

**Fix plan (upstream):** bind the stored fetch in `FlxblClient` — `this.fetchFn = config.fetch ? config.fetch.bind(globalThis) : globalThis.fetch.bind(globalThis)` (or call `globalThis.fetch(...)` when no custom fetch is configured) — so no receiver is attached. Add a browser-mode regression test (Chromium/jsdom) that creates the client without a custom `fetch`, performs one request and asserts it reaches the server (currently it throws before sending). Add a `packages/client` test asserting `globalThis` is the receiver when the default fetch is used; release a patch and switch RelayDesk back to the plain documented call.
---

## RD-2 — Generated client fails strict typecheck under TypeScript 5.9: TS2352 on all three relationship-list casts (P2, bug)

**Area:** `flxbl generate` (`@flxbl-dev/cli@0.9.0`) output consumed by a strict TypeScript 5.9 / `svelte-check` app
with `@flxbl-dev/client@0.6.0`.

**Repro**

1. `FLXBL_INSTANCE_URL=http://localhost:3001 FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" flxbl generate --output src/flxbl/_generated --json`
   → `entityCount: 4, relationshipCount: 3`, `schemaVersion: 1.1.0`.
2. `npm run typecheck` (`svelte-check --tsconfig ./tsconfig.json`, TypeScript 5.9):

```
src/flxbl/_generated/client.ts:44:30  Error: Conversion of type
  'Promise<{ items: Record<string, unknown>[]; count: number; }>' to type
  'Promise<{ items: HAS_PROJECTWithProject[]; count: number; }>' may be a mistake because
  neither type sufficiently overlaps with the other.
  ... convert the expression to 'unknown' first. (ts)
```

Same error at `client.ts:58:30` (`HAS_FEEDBACKWithFeedback`) and `client.ts:72:30`
(`HAS_COMMENTWithComment`). `svelte-check found 3 errors` in the generated file only.

**Expected:** the generator's output compiles under strict typecheck without hand edits (generated files are
documented as "commit, do not edit").

**Actual:** `TypedFlxblClient` relationship helpers are emitted as
`this.relationships("Client", id).list("HAS_PROJECT", options) as Promise<{ items: HAS_PROJECTWithProject[]; count: number }>`.
The base client returns `Promise<{ items: Record<string, unknown>[]; count: number }>`, and TS 5.9 rejects the direct
assertion (TS2352) because the two types do not sufficiently overlap. This blocks a clean `npm run typecheck` for any
strict consumer; the generated file would otherwise be committed as-is.

**Workaround used in RelayDesk (verified):** `scripts/postgenerate.mjs` prepends `// @ts-nocheck` to **generated
`client.ts` only**; `npm run generate` = `flxbl generate --output src/flxbl/_generated && node scripts/postgenerate.mjs`.
No other generated file or app file is suppressed; generated entity/DTO types are still checked, and typecheck is
**0 errors / 0 warnings**. This is a deterministic post-generation step, not a manual edit (re-running the generator +
script reproduces it). Suggested upstream fix: emit `as unknown as Promise<…>` (or type the base
`relationships().list` result generically) so generated code is assertion-safe.

**Also reported by the capability probe** (lead relay, same session): this item records the RelayDesk evidence and
workaround.

**Fix plan (upstream):** make the generator's relationship helpers assertion-safe — emit `as unknown as Promise<{ items: …; count: number }>` (or type `relationships().list` generically so no cast is needed) for `hasProject` / `hasFeedback` / `hasComment`. Add a CI/conformance fixture that runs `tsc --noEmit` (strict, TS 5.9) over `flxbl generate` output against the published `@flxbl-dev/client`, with a schema containing relationships; assert zero TS2352. Then regenerate RelayDesk's client and delete `scripts/postgenerate.mjs`.
---

## RD-3 — Migration progress counters mix units: `processedNodes` 24 vs `totalNodes` 48 for a 24-node migration (P3, bug)

**Area:** `flxbl schema migrate --file schema.v2.json --yes --json` and
`flxbl schema migration-status <id> --json` for the additive **v1.0.0 → v1.1.0** migration
(`Feedback.targetQuarter` STRING + `Feedback.confidence` ENUM; two `ADD_FIELD` operations on `Feedback`).

**Evidence (actual responses)**

| Tenant | Migration id | Feedback nodes | `status` | `progress` | `processedNodes` | `totalNodes` |
|---|---|---|---|---|---|---|
| Northwind Digital | `113069a0-de5c-4a53-8b0d-54f76047b6f0` | 24 | `COMPLETED` | 100 | **24** | **48** |
| Bluepeak Studio | `36f10836-b3bb-4bc8-bfcc-f9ac4c7965b9` | 27 | `COMPLETED` | 100 | **27** | **54** |

Both responses contain two `ADD_FIELD` migration operations (`targetQuarter`, `confidence`) for `Feedback`;
`totalNodes` is exactly `nodes × operations` (24 × 2 = 48, 27 × 2 = 54), while `processedNodes` equals the number of
Feedback nodes. `progress` still reports 100 at completion.

**Expected:** `processedNodes` and `totalNodes` use the same unit (a 24-node migration reports 24/24, or the fields are
named/labelled as node-operation counts).

**Actual:** while the migration runs the ratio reads at most 50%, then `progress`/completion jumps to 100% when
`processedNodes` is compared against a double-counted total. Any dashboard or CLI progress bar built on
`processedNodes/totalNodes` misleads during a migration.

**Impact:** low (reporting only). Both migrations were correct: `COMPLETED`, both tenants `ACTIVE` on schema
**1.1.0**, 24 / 27 nodes rewritten, old records kept working, v2 fields usable afterwards. Workaround: treat
`status === COMPLETED` (and `progress === 100`) as authoritative, not the raw ratio.

**Fix plan (upstream):** correct the migration progress accounting in the processor — count `totalNodes` as distinct nodes (24/24) or count `processedNodes` as node-operation pairs consistently — and cover it with a test: create 24 nodes, apply a two-ADD_FIELD migration, assert `processedNodes === totalNodes` at completion and `processedNodes <= totalNodes` mid-run (a 24-node fixture currently yields totalNodes 48). Add a CLI `migration-status` snapshot asserting the units/labels. Until then, docs/dashboards should use `status === COMPLETED` as the source of truth.
---

## RD-4 — Tenant-wide 100 req/min throttle is starved by concurrent tooling; SDK has no 429 backoff (P3, follow_up)

**Area:** Dynamic REST tenant throttle (`TENANT_THROTTLE_LIMIT` default 100 / 60 s, keyed `tenant:<tenantId>`) and
`@flxbl-dev/client` 0.6.0 error handling.

**Evidence**

- During the RelayDesk Playwright run at **2026-12-19T12:06:25 UTC**, the relationship write
  `POST /api/v1/dynamic/Project/<id>/relationships/HAS_FEEDBACK` returned **HTTP 429** with `retry-after: 60`
  (Playwright trace `trace.network`), after the test itself had issued only 6 dynamic requests. The app rolled back
  the freshly created (unlinked) Feedback and showed *“Could not save. The feedback could not be attached to its
  project, so the save was rolled back. Please try again.”*
- At the same moment the tenant's Redis throttle bucket was `{a273be21…:tenant}:hits` = 46–52, and it kept rising
  while RelayDesk made no requests; `docs/audit-evidence.json` was regenerated at **12:06:40 UTC** by the portfolio
  audit. The 100 req/min budget is **tenant-wide**, so any concurrent tool using the same tenant's credentials
  (audit, CLI, another app window, seeding) starves the UI. The 429 response is clear (`retryAfter: 60` body +
  `retry-after` header) but `@flxbl-dev/client` does not retry or expose a backoff helper.
- Related friction measured while building: the first seed version (single creates + link calls, ~101 requests per
  tenant) tripped 429 on a re-run. Switching creates to `POST /api/v1/dynamic/:entity/batch` (4 batch requests) and
  keeping the 48 relationship creates brought a full reset to ~60 requests; a `--force` re-seed now completes after
  at most one `retryAfter` wait. The E2E global setup now preflights a query and waits out the window; config
  `retries: 1` absorbs a mid-run collision (final run needed no retry).
- Minor app-side observation that surfaced here: when the relationship create returned 429, the modal's error only
  said the link failed; RelayDesk now surfaces the underlying API message (and still rolls back the orphan).

**Expected / improvement:** small bounded retry/backoff for 429 on idempotent SDK calls (or a documented helper),
and seeding guidance that steers to batch endpoints (the current docs page encourages single `entity create` loops).
Surfacing the tenant-wide nature of the limit (and when it is appropriate to pace) would prevent cross-tool
surprises. The rate limit itself is reasonable; no security issue is claimed.

**Workaround used in RelayDesk:** batch creates in `seed.mjs`; `429` wait-and-retry in `seed.mjs`; tenant-quota
preflight in `tests/global-setup.ts`; UI shows “Too many requests just now — wait a few seconds and try again.” for
429 (no automatic retry in the UI).

**Fix plan (upstream):** (1) add `retryAfter` to `FlxblApiError` and a small bounded `Retry-After` retry helper for idempotent SDK calls (GET, `/query`, `count`), with a unit test that 429→retry→200 honours `Retry-After`; (2) update the seeder guidance / `references/cli.md` to recommend `POST /dynamic/:entity/batch` and note that the 100/min limit is tenant-wide across every credential and tool (audit, CLI, app) — not per user/IP; (3) optionally document a local-only higher limit for showcase/test tenants. RelayDesk-side (done): batch creates + 429 wait/retry in `seed.mjs`, tenant-quota preflight in `tests/global-setup.ts`, and surfacing the API's 429 message in the form error.
---

## Reference: findings reported by the capability probe (not duplicated here)

The lead relayed these probe results; RelayDesk was designed around them and did **not** file duplicate WorkItems:

- **REST `/query` ignores `select`** — `flxbl:work:showcase-probe-query-select-ignored`. RelayDesk never relies on
  `select`; reads fetch full records.
- **Loose REST `where` typing** (`$in` non-array → 500 leaking Cypher; wrong scalar type → 200 []; `$isNull:"yes"`
  treated true). RelayDesk keeps filter values typed: `$in` receives a `string[]` of feedback ids; enums come from
  typed options.
- **Invite/role flow broken** — `flxbl:work:showcase-probe-invite-activation-broken`; the role-permission stretch
  (invited Viewer/Editor) was therefore skipped, not claimed.
- **Viewer can mutate control-plane config** — `flxbl:work:showcase-probe-viewer-control-plane-writes`; not relied on.
- **Breaking migration locks the tenant (503) until executed**; RelayDesk used only additive changes
  (`breakingChanges: []`) and confirmed `--yes` migrations completed.
- **Registration/auth throttle UX** — `flxbl:work:showcase-register-throttle-ux` (shared localhost IP bucket;
  provisioning was done once before this app's tests; E2E avoids extra sign-ins and exercises login only 4 times).

### Observations (not filed as findings)

- **ID shapes differ by write path:** single `POST /api/v1/dynamic/Feedback` returns `node_<epoch>_<suffix>` ids,
  while the seeded batch-created records (and the migrations' existing ids) are plain UUIDs. Both work everywhere
  (URLs, `$in`, relationship targets); the E2E therefore treats ids as opaque. Not filed — likely intentional
  compatibility of two writers, but worth keeping in mind for tests that assert on id prefixes.
- **REST `where` vs GraphQL filter dialects:** REST uses `$eq`-style operators and relationship filtering is done
  with a top-level `traverse: [{ relationship, direction, where }]`; GraphQL uses `equals` / `feedbacks_some`, and
  the generated `Where` types expose only scalar fields. Using GraphQL-style keys in REST returns
  `INVALID_QUERY_OPERATOR` (“Unsupported query operator: id …”). RelayDesk uses GraphQL for the structure query and
  direction-`in` relationship lists for parents; this is a documentation/typing gap rather than a demonstrated bug.
- **`/auth/me` has no display name** (`id`, `email`, `tenantId`, `tenant{…}` only): RelayDesk maps the two demo admin
  emails to their seeded names and otherwise title-cases the local part. Cosmetic.
- **Ordering ties:** relationship list `orderBy: 'createdAt'` returns same-timestamp seeded comments in an arbitrary
  order. Cosmetic for the demo; no claim of insertion ordering.

---

## Memory records

Written through `mcp__flxbl_memory__write-cypher` for this session (all `status: open`, `ABOUT showcase-relaydesk`,
`RECORDED_IN flxbl:session:2026-12-19-flxbl-showcase`), then read back:

- `flxbl:work:showcase-relaydesk-client-fetch-binding` — bug, P1 (RD-1)
- `flxbl:work:showcase-relaydesk-codegen-ts2352` — bug, P2 (RD-2)
- `flxbl:work:showcase-relaydesk-migration-progress-units` — bug, P3 (RD-3)
- `flxbl:work:showcase-relaydesk-tenant-throttle-429` — follow_up, P3 (RD-4)
