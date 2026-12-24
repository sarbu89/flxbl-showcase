# Stockroom — FLXBL findings

> **Historical build record — 19 Dec 2026.** Package names (`@flxbl-dev/*`) and the old
> localhost-only hub reflect the state at build time; the current scope is `@sarbu89/*` and the
> public front door is the gallery in [`../gallery/`](../gallery/). Several findings below were
> addressed in the relaunch hardening sprint — read this as the audit record, not current status.
> See [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

Session: `flxbl:session:2026-12-19-flxbl-showcase` · Component: `showcase-stockroom`
Scope: what Stockroom hit while building a real multi-tenant inventory & purchasing app on
FLXBL (local stack `http://localhost:3001`, CLI `@flxbl-dev/cli@0.9.0`, client
`@flxbl-dev/client@0.6.0`, two tenants, schema v1.0.0 → v1.1.0).

Findings below are **reproducible FLXBL issues**, not app bugs. Items already recorded by
other showcase builders were verified independently and are linked rather than duplicated in
the memory graph. Every memory WorkItem summary includes a concrete fix plan.

## Summary

| # | Finding | Severity | Memory |
|---|---------|----------|--------|
| 1 | `@flxbl-dev/client` default fetch is detached → `Illegal invocation` in browsers | P1 | shared: `flxbl:work:showcase-relaydesk-client-fetch-binding` |
| 2 | `flxbl generate` output fails strict typecheck (TS2352) | P1 | shared: `flxbl:work:showcase-relaydesk-codegen-ts2352` |
| 3 | Registration + login throttles are per-IP and exhaust on a shared localhost; `X-Forwarded-For` bypasses them | P1 | shared: `flxbl:work:showcase-register-throttle-ux` |
| 4 | Tenant throttle (100 req/min/user) is exhausted by a normal relationship-heavy seed / N+1 list reads | P2 | shared: `flxbl:work:showcase-relaydesk-tenant-throttle-429` |
| 5 | Migration progress counts double-count nodes (`processedNodes: 23, totalNodes: 46`) | P3 | shared: `flxbl:work:showcase-relaydesk-migration-progress-units` |
| 6 | After an additive migration an unset optional **STRING** reads back as `""` while an **ENUM** reads back as `null` | P3 | shared: `flxbl:work:showcase-hireloop-optional-string-empty-default` |
| 7 | Dynamic REST `search` is OR-tokenised — an exact SKU search returns the whole catalogue when SKUs share a prefix | P2 | **new:** `flxbl:work:showcase-stockroom-search-or-tokens` |

> Probe-owned issues (REST `select` ignored, loose `where` type handling, relationship name
> collisions, RBAC/identity gaps, breaking-migration 503 lock) are **not** re-recorded here —
> see the lead's consolidated findings. Stockroom's README "Limitations" references the
> relevant ones so the app makes no false security claims.

---

## 1. `@flxbl-dev/client@0.6.0` invokes `fetch` detached — every browser data call throws

**Status:** confirmed independently by Stockroom; tracked by relaydesk as
`flxbl:work:showcase-relaydesk-client-fetch-binding` (not duplicated).

**Repro (Stockroom):**
1. `createFlxblClient({ instanceUrl: window.location.origin, accessToken })` (the generated
   client with only the documented config fields).
2. Load `#/overview` after sign-in.
3. The view shows `We couldn't load this view — Network error: Failed to execute 'fetch' on
   'Window': Illegal invocation`; no `/api/v1/dynamic-gql/...` request is ever sent.
4. Passing `fetch: (input, init) => window.fetch(input, init)` fixes every call.

**Cause (read from the installed package):**
`FlxblClient` stores `this.fetchFn = config.fetch ?? globalThis.fetch` and later calls
`this.fetchFn(url, options)`; in browsers `fetch` requires `this === window`, and the
generated client does not bind it. Node's fetch is not receiver-sensitive, so CLI/Node usage
never sees it.

**Expected:** the documented `createFlxblClient({instanceUrl, accessToken})` works in a
browser. **Actual:** every Dynamic REST / GraphQL call fails with "Illegal invocation" until
the caller supplies a bound `fetch`.

**Impact:** all browser apps; the generated client + README examples omit `fetch`, so the
default path is broken for the primary consumer (vanilla TS/React/Vue/Svelte apps).

**Fix plan (as in memory):** in `packages/client/src/client.ts` bind the default:
`this.fetchFn = config.fetch ?? ((input, init) => globalThis.fetch(input, init));` (or
`globalThis.fetch.bind(globalThis)`). Add a browser-like test where `fetch` asserts its
`this` is `globalThis` (jsdom with a receiver-checking stub, or a Playwright smoke of a
generated client), then rebuild `@flxbl-dev/client` and note it in the changelog.

**Stockroom workaround:** `src/lib/api.ts` `activate()` passes
`fetch: (input, init) => window.fetch(input, init)`.

---

## 2. `flxbl generate` (CLI 0.9.0) emits `client.ts` that fails `tsc --strict` with TS2352

**Status:** confirmed independently; tracked by relaydesk as
`flxbl:work:showcase-relaydesk-codegen-ts2352` (not duplicated).

**Repro (Stockroom):**
```bash
FLXBL_INSTANCE_URL=http://localhost:3001 FLXBL_TOKEN_PATH=$PWD/.secrets/cedar.tokens.json \
  flxbl generate --output src/flxbl/_generated --json
npx tsc --noEmit -p tsconfig.json      # strict: true, skipLibCheck: true
```
→ 4 errors in `src/flxbl/_generated/client.ts` (one per relationship):
```
error TS2352: Conversion of type 'Promise<{ items: Record<string, unknown>[]; count: number; }>'
  to type 'Promise<{ items: SUPPLIESWithProduct[]; count: number; }>' may be a mistake ...
```
Example emitted line: `list: (options) => this.relationships("Supplier", id).list("SUPPLIES", options) as Promise<{ items: SUPPLIESWithProduct[]; count: number }>`.
`skipLibCheck` does not help (the file is `.ts`, not `.d.ts`).

**Expected:** generated output typechecks under the documented strict TS setup.
**Actual:** every generated relationship `list` helper casts `Record<string, unknown>[]` to a
typed array directly; TS 5.9 rejects that conversion.

**Impact:** every strict TypeScript consumer breaks `npm run typecheck` after codegen and is
pushed toward hand-editing generated files or disabling type checking.

**Fix plan (as in memory):** make the base `relationships().list` generic
(`list<T = Record<string, unknown>>(...): Promise<{ items: T[]; count: number }>`) so the
generated helper needs no cast, or emit `as unknown as Promise<...>` in the generator
template. Add a codegen snapshot test that runs `tsc --strict --noEmit` on a generated
fixture (with at least one relationship) to prevent regressions; document the regenerated
client version.

**Stockroom workaround:** `scripts/patch-generated.mjs` (run by `npm run generate`) prepends
`// @ts-nocheck` to `src/flxbl/_generated/client.ts` only — no generated logic is edited.
App code remains under `strict: true`.

---

## 3. Signup / login throttles are per-IP; shared localhost traffic exhausts them and `X-Forwarded-For` bypasses them

**Status:** tracked by the register-throttle investigation as
`flxbl:work:showcase-register-throttle-ux` (not duplicated); Stockroom independently hit
both the block and the bypass.

**Repro:**
1. Five showcase builders each provision two tenants from `127.0.0.1`: after a few
   registrations, `POST /api/v1/auth/register` returns `429 {"message":"ThrottlerException:
   Too Many Requests","retryAfter":60}` — the actual window is `REGISTER_IP_WINDOW_MS`
   (default 1h, limit 5), so `retryAfter: 60` under-reports it.
2. After retrying login a few times: `POST /api/v1/auth/login` returns `429` with
   `x-ratelimit-limit: 10` per 60s per IP. Stockroom's E2E helper had to cache API tokens and
   back off to stay under 10 logins/min.
3. Adding `X-Forwarded-For: 203.0.113.207` to the same register/login request gets `201`/`200`
   immediately (`x-ratelimit-limit` resets) — the backend runs Fastify with
   `trustProxy: true`, so any caller can rotate the key.

**Expected:** a documented way to provision several local tenant pairs without tripping
abuse limits, and IP throttles that cannot be trivially rotated by the client.
**Actual:** the whole machine shares one auth bucket; `X-Forwarded-For` is trusted from any
hop, so the per-IP limit provides no protection for a directly reachable instance.

**Impact:** setup stalls (provisioning is a legitimate operator flow); documentation/UX
gives no hint; rate limiting is bypassable behind `trustProxy: true`.

**Fix plan (as in memory):** replace `trustProxy: true` with a configured trusted-proxy
hop/CIDR (or `false` by default) and strip untrusted `X-Forwarded-For` at the edge; include a
real `Retry-After` header matching the actual window; document `REGISTER_IP_LIMIT`/
`AUTH_THROTTLE_LIMIT` overrides and a supported local-dev bypass or operator provisioning
path; add throttle tests asserting XFF does not open a new bucket when the caller is
untrusted.

**Stockroom workaround (local dev only, documented in README):** Vite's `/api` dev proxy
pins `X-Forwarded-For: 198.51.100.161` so the app's logins/data aren't collaterally blocked
by other localhost apps; `seed.mjs` accepts `SEED_FORWARDED_FOR` and retries 429s after
`x-ratelimit-reset-tenant`. The browser bundle contains no key or header logic.

---

## 4. Tenant throttle (100 req/min/user) starves relationship-heavy REST flows

**Status:** tracked by relaydesk as `flxbl:work:showcase-relaydesk-tenant-throttle-429`
(not duplicated).

**Repro (Stockroom):** the first fresh seed (six suppliers, 23 products, seven POs, 16–31
movement links each, four tenant buckets) issued ~150 sequential Dynamic REST writes/reads
per tenant in under a minute. It failed with `429 ThrottlerException: Too Many Requests`
during `GET …/relationships/SUPPLIES`. Response headers show `x-ratelimit-limit-tenant: 100`
and `x-ratelimit-reset-tenant: <seconds>` (not present in the error body, which only says
`retryAfter: 60`). Any UI that lists a relationship per row (N+1) burns the budget quickly.

**Expected:** either a higher/burst budget, a batch relationship read, or clear
`Retry-After` guidance. **Actual:** default 100/min/user; body retry hint disagrees with the
reset headers; relationship lists are one request per node.

**Impact:** realistic seeding and relationship-heavy dashboards hit 429s; GraphQL nested
reads (one request) are the only practical workaround, which is not documented as such.

**Stockroom workaround:** `seed.mjs` waits out `x-ratelimit-reset-tenant` and retries;
the shell loads its whole dashboard/PO/ledger snapshot with **one** GraphQL query
(`products { movements }`, `suppliers { products }`, `purchaseOrders { productsConnection { edges { … node } } }`)
plus one GraphQL insight query; the app's `withRetry` backs off on 429. REST is used only
for cursor-paginated product/movement pages and single-record writes.

**Fix plan (as in memory):** document the tenant budget and GraphQL snapshot pattern; add a
`Retry-After`/`x-ratelimit-reset-tenant` based backoff to `@flxbl-dev/client`; consider a
relationship bulk-read endpoint or `traverse` on REST list queries; make the local
self-host default higher (or env-documented) and add a test that relationship `list` N+1
within budget is possible.

---

## 5. Migration progress counters count ops×nodes

**Status:** tracked by relaydesk as `flxbl:work:showcase-relaydesk-migration-progress-units`
(not duplicated).

**Repro (Stockroom):** apply the additive v1.1.0 schema (2 new Product fields) to a tenant
with 23 products. `flxbl schema migration-status <id> --json` returns
`status: COMPLETED, progress: 100, processedNodes: 23, totalNodes: 46`.

**Expected:** 23/23 (one unit per product) or clearly labelled op units.
**Actual:** 46 = 23 nodes × 2 ops while `processedNodes` counts nodes only — looks like
half-done despite COMPLETED.

**Impact:** scripts that poll progress can misread completion; support dashboards look wrong.
**Fix plan (as in memory):** make `totalNodes` equal the deduplicated node count (or count
both units consistently) and add a migration status unit test with 2 ops over N nodes.

---

## 6. Additive migration: unset optional STRING reads back as `""`, ENUM reads back as `null`

**Status:** tracked by HireLoop as `flxbl:work:showcase-hireloop-optional-string-empty-default` (kind `follow_up`, P3, open) — Stockroom independently reproduced it; not duplicated.

**Repro (Stockroom, both tenants):**
1. Seed tenant at schema 1.0.0 (23 Products; no `binCode` / `abcClass`).
2. `flxbl schema migrate --file schema.v2.json --yes --json` (adds optional
   `Product.binCode: STRING [searchable]` and `Product.abcClass: ENUM [A,B,C]`); poll
   migration-status → COMPLETED.
3. Query via GraphQL: `products { sku binCode abcClass }` →
   **every existing product returns `binCode: ""` (empty string) and `abcClass` is `null`/absent.**
4. Consequence we hit in `seed.mjs`: `if (node.binCode == null)` was false for all 23 rows,
   so the v2 backfill filled `abcClass` but left `binCode` empty (0/23 filled) until the check
   was changed to treat `''` as missing.

**Expected:** unset optional fields have one "missing" representation (both `null` or both
absent), matching the nullable GraphQL types. **Actual:** STRING migrates to an empty string,
ENUM to null; `== null` checks miss half the newly added fields.

**Impact:** silent partial backfills and "field is present but empty" UI branches; generated
TypeScript types (`binCode?: string`) also suggest absence, not `''`.
**Fix plan (as in memory):** normalise missing optional STRING properties to `null` (or
explicitly document `''` semantics) in the migration writer / GraphQL mapper; add a migration
integration test asserting every newly added optional field type reads as `null` (not `''`)
on existing nodes; reflect it in generated types (`?: string | null`). Meanwhile our seed
treats both `null` and `''` as missing (`seed.mjs`, backfill branch).

**Evidence:** both migrations COMPLETED with **23 v2 backfills** per tenant after the fix;
GraphQL now returns e.g. `CF-1001 | A1-03 | A`. See `verification/schema-evolution.json`.

---

## 7. NEW — Dynamic REST `search` is OR-tokenised: a SKU-prefix query returns the whole catalogue

**Memory:** `flxbl:work:showcase-stockroom-search-or-tokens` (kind `follow_up`, P2, open).

**Repro (Stockroom, Volt Supply tenant — 23 SKUs, all `VS-…`):**
```bash
# Volt JWT; same for the /api/v1/dynamic/Product/query endpoint the app calls
POST /api/v1/dynamic/Product/query { "search": "VS-EW-1202", "limit": 50 }
→ 200, 23 items (target VS-EW-1202 first) — the full catalogue
POST /api/v1/dynamic/Product/query { "search": "THHN", "limit": 50 }
→ 200, 2 items (both THHN SKUs)
```
The full-text index tokenises `VS-EW-1202` into `vs`, `ew`, `1202`; because every Volt SKU
contains the shared `vs` token, OR-matching returns every row (the exact SKU is merely ranked
first). On Cedar, searching `CF-1001` likewise matches every `CF-…` SKU.

**Expected:** typing an exact SKU (or its distinctive part) narrows the list to that SKU.
**Actual:** exact-SKU search returns the full catalogue whenever the prefix token is shared —
the product directory can't reliably find a SKU by its code; the E2E suite originally failed
on `VS-EW-1202` for this reason. `search` is ranked, not filtering. (The probe's REST
`select`/loose-`where` items are separate; this is the `search` parameter's semantics.)

**Impact:** SKU lookup (the primary inventory search) is unreliable; clients need a separate
substring filter. It also makes "no results" states hard to reach and inflates result sets.

**Stockroom workaround (shipped):** `fetchProductPage` / `fetchLowStockProducts` no longer
send `search`; they send an explicit REST substring filter
`where: { $or: [ { sku: { $contains: q } }, { name: { $contains: q } }, { binCode: { $contains: q } } ] }`
(case-insensitive, verified). `search` stays available for a future "ranked" mode.

**Fix plan (as in memory):** document `search` as OR-tokenised full-text; add a filter
operator/option for exact-or-AND matching (e.g. `searchMode: "all"` or `minimumShouldMatch`)
or expose a dedicated SKU lookup (`where.sku.equals` is already available — document it as
the SKU-search path); add an integration test that an exact SKU on a shared-prefix
catalogue returns only that SKU under the documented SKU-search path.

---

## Additional observations (not filed; either by design or already probe-owned)

- **Probe-owned, applied as README limitations:** REST `/query` ignores `select` (fetch-all),
  loose `where` typing can 500 with Cypher leakage, `POST /query` on identity can expose
  password hashes, GraphQL nested resolvers don't enforce API-key scopes, breaking migrations
  block the tenant until executed. Stockroom never uses identity endpoints, never relies on
  `select`, keeps filters typed, and stays on additive migrations.
- `DELETE` with `Content-Type: application/json` and an empty body returns 400 "Body cannot
  be empty…" (Fastify). `@flxbl-dev/client` doesn't send Content-Type on DELETE, so app code
  is unaffected; only our hand-rolled `fetch` cleanup probe hit it.
- Relationship list `count` is the length of the returned page (after `limit`), not a total —
  Stockroom reads counts from the GraphQL snapshot and treats the helper count as page size.
- `GET /api/v1/dynamic/Product/query` (GET instead of POST) returns 404 "Product with ID
  'query' not found" — the route is POST-only; error message is misleading but harmless.
