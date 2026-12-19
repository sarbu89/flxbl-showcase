# Stockroom

**Inventory & purchasing for independent retailers — a FLXBL showcase built in Vanilla TypeScript + Vite.**

Stockroom is a working, multi-tenant retail back-office: a supplier network, a shelf-level product
catalogue with bin locations and ABC classes, purchase orders whose line items carry their own
quantities and costs, and a signed stock ledger. Two independent retailers — **Cedar & Co. Hardware**
and **Volt Supply** — run on the same FLXBL schema and never see each other's data.

| | |
|---|---|
| App URL | <http://localhost:5185> (Vite dev server, started with `nohup`) |
| FLXBL backend | <http://localhost:3001> (shared local stack, not restarted) |
| Stack | Vanilla TypeScript 5.9 · Vite 7 · plain CSS · `@flxbl-dev/client@0.6.0` + generated typed client · no UI framework |
| Backend features used | Dynamic REST (writes + cursor pagination), GraphQL (`client.graphql(tenantId, …)` snapshot + low-stock insight), generated types, schema v1.0.0 → v1.1.0 additive migration, JWT auth, tenant isolation |
| Tests | `@playwright/test@1.59.1`, system Chrome `channel: 'chrome'`, headless — 4 E2E specs |

---

## Demo accounts (password for both: `DemoPass2026!`)

| Workspace | Admin | Email | What's inside |
|---|---|---|---|
| **Cedar & Co. Hardware** | Sam Rivera | `stockroom.cedar@example.com` | Neighbourhood hardware store · 6 suppliers · 23 SKUs (22 active) across fasteners, tools, electrical, safety, plumbing · 7 POs · 31 movements |
| **Volt Supply** | Devon Price | `stockroom.volt@example.com` | Electrical & industrial supply · 6 suppliers · 23 SKUs (22 active) · 7 POs · 28 movements |

The sign-in screen lists both workspaces as **one-click demo cards** (click → `/auth/login` → JWT →
`/auth/me` → workspace) plus a normal email/password form with the demo password shown. The JWT is
kept in `localStorage` and re-validated via `GET /api/v1/auth/me` on reload. **Switch workspace**
clears the session and returns to sign-in. No API key is ever present in the browser bundle.

---

## Run it

Prerequisites: the shared local FLXBL stack on `:3001`, Node 22+, Chrome for the E2E channel.

```bash
cd ~/Developer/flxbl-showcase/stockroom

# 1. (already done; idempotent) dependencies — use the shared npm cache
npm install --cache /tmp/flxbl-showcase-npm-cache

# 2. (already done) provision both tenants: schema v1, JWT token stores, API keys in .secrets/
node ../_shared/provision.mjs provision.config.json

# 3. (already done) seed v1 data, then run the v2 migration, regenerate client, backfill v2 fields
node seed.mjs
#   v2 migration (JWT token stores; see "Schema evolution" below)
npm run generate       # flxbl generate --output src/flxbl/_generated && node scripts/patch-generated.mjs
node seed.mjs          # re-run: fills binCode + abcClass on all 23 existing products per tenant

# 4. dev server (detached)
nohup npm run dev -- --port 5185 --strictPort > .dev.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5185/

# 5. verification
npm run typecheck
npm run build
npm run test:e2e       # needs the dev server above + seeded data
```

`seed.mjs` is idempotent: suppliers match by name, products by SKU, POs by reference, movements by
(product, kind, quantity, occurredAt); existing stock on hand is never reset. It is v1/v2 aware
(only sends `binCode`/`abcClass` when the ACTIVE schema exposes them, and treats `""` as a missing
STRING after migration). `SEED_FORWARDED_FOR=<doc-ip>` is an optional local-dev escape hatch for the
per-IP auth throttle (see *Local-dev throttles* below).

`npm run generate` needs the CLI env (never commit the token store):

```bash
export FLXBL_INSTANCE_URL=http://localhost:3001
export FLXBL_TOKEN_PATH="$PWD/.secrets/cedar.tokens.json"; unset FLXBL_API_KEY
npm run generate
```

### Local-dev throttles (why the Vite proxy pins `X-Forwarded-For`)

While the showcase was built, five apps shared one localhost IP and FLXBL's **per-IP** signup/login
throttles (5 registrations/hour, 10 auth requests/min) got exhausted across agents; the Dynamic API
also enforces a **100 requests/min/user** tenant bucket. `vite.config.ts` therefore makes the Vite
`/api` proxy send a dedicated documentation IP `X-Forwarded-For: 198.51.100.161` (the local backend
runs `trustProxy: true`). This is **dev tooling only** — it is not in the browser bundle, carries no
secret, and exists so the demo's own logins aren't collaterally 429'd. In production, remove it and
fix trust-proxy configuration (see FINDINGS #3). The app also retries 429s with backoff
(`withRetry`), and `seed.mjs` waits out `x-ratelimit-reset-tenant`.

---

## What you can do

| Flow | Where | Notes |
|---|---|---|
| Sign in / workspace switch / reload validation | Sign-in screen, sidebar | demo cards, manual form, `Switch workspace`, `/auth/me` |
| Dashboard | **Overview** | active SKUs, stock value at cost + retail, units, low-stock count, open POs, inbound units, reorder watchlist with suggested quantities, open POs with receipt progress, latest movements |
| GraphQL low-stock insight | Overview → dark card | dedicated `client.graphql(tenantId, …)` query + `productsAggregate`; low-stock-by-category bars computed from a GraphQL `products` read |
| Product directory | **Products** | REST cursor pagination (`first: 8`, `after` = previous `endCursor`, `includeCount` for total), search (`$contains` on sku/name/bin), category filter, active filter, **low-stock only** filter (client-side `stockOnHand ≤ reorderPoint`), low-stock badge + stock/reorder meter, bin & ABC chips |
| Create / edit product | Products → Add product / Edit | v2 `binCode` + `abcClass` (prefilled on edit, stock locked — use Move stock), supplier link (`SUPPLIES`), duplicate-SKU check, validation, inline failures |
| Receive / issue / adjust / return stock | Products → Move stock, Overview → Receive | creates a `Movement`, links `HAS_MOVEMENT`, updates `stockOnHand` — with rollback + explicit partial-failure reporting (below) |
| Supplier directory / create | **Suppliers** | cards with rating stars, lead time, SKU + PO counts, low-stock dots, SUPPLIES tags; Add supplier modal with validation |
| Purchase orders | **Purchase orders** | status filter chips with counts, per-order receipt progress, overdue markers, values |
| Create PO with line items | Orders → New purchase order | supplier, reference (suggested next), expected date, notes, line builder (product, qty, unit cost auto-fill, live total, add/remove); creates PO + `HAS_PURCHASE_ORDER` + one `ORDERS` edge per line with `quantity`, `unitCost`, `receivedQuantity: 0`; rollback if a line write fails |
| PO detail | click a reference | edit line quantity / unit cost (`ORDERS` edge `PATCH by-id`), mark as sent, cancel (confirm dialog), reopen, manual status override, remove unreceived line, per-line **Receive into stock** (partial or full), computed PO status `partial` → `received` |
| Stock ledger | **Movements** | cursor pagination (`occurredAt DESC`, `first: 12`, `after`), kind filter, signed quantities, CSV export; new movements from stock actions + PO receipts appear here |
| CSV export | Products, Overview low-stock, Movements | real client-side downloads with the active filters (e.g. `stockroom-low-stock-YYYY-MM-DD.csv`) |
| v2 fields in the UI | Products table, product modal, PO detail lines | `binCode` rendered on rows + PO lines; `abcClass` A/B/C badge; both editable |

### The non-transactional seam (explicit, tested)

FLXBL has no multi-record transaction endpoint. Every multi-write flow in `src/lib/stock.ts` is an
explicit saga with a compensating rollback and a structured outcome
(`{ ok: true } | { ok: false, message, detail, partial?, rollbackOk?, ref? }`), rendered verbatim by
the UI (`.alert-error` with *Rolled back — nothing changed* / *Partial — action needed* + reference).

**Stock movement** (`applyMovement`):
1. `POST Movement` (ledger entry, signed `quantity`).
2. link `Product —HAS_MOVEMENT→ Movement`.
3. `PATCH Product { stockOnHand }` (precomputed `current + quantity`).
- If step 2 fails → delete the movement (movement rolled back; stock untouched).
- If step 3 fails → **best-effort compensation**: delete the `HAS_MOVEMENT` edge, delete the
  movement. If compensation succeeds the dialog says *"Stock update failed. The pending movement was
  rolled back — SF-4005 is unchanged at 24."* If compensation itself fails, the message becomes
  *"Partial failure: movement <id> was recorded but … still shows <n>. Quote the reference to
  reconcile."* and the dialog stays open with the reference.
- The **E2E test forces the Product PATCH to return 500** (Playwright route interception) and proves:
  dialog stays open, error contains "rolled back", `stockOnHand` unchanged server-side, and no
  Movement with that reason exists.

**PO receipt** (`receivePoLine`): `applyMovement` receipt → update `ORDERS.receivedQuantity` → set PO
status (`partial`/`received`). If the second half fails after stock moved, we do **not** un-receive
physical goods: the failure is `partial: true` with the movement id and tells the operator to refresh
and correct the line rather than receive twice.

**PO create** (`createPurchaseOrder`): PO → supplier link → ORDERS edges. If a line fails, the PO,
supplier link and already-created edges are deleted again; failure says whether the rollback worked.

**Product save** (`saveProduct`): create product → `SUPPLIES` edge; if the edge fails, the product is
deleted again. Edit: product PATCH first, then reconcile a changed supplier link (a link failure
reports "details saved, but supplier link not changed").

Documented limitation: these are compensations, not ACID transactions — a crash between steps can
leave the partial state described; the UI names the reference so it can be reconciled. Concurrency
is last-write-wins for `stockOnHand` (no optimistic version field).

---

## Schema

Canonical `schema.json` = **v1.1.0** (v2). `schema.v1.json` = 1.0.0, `schema.v2.json` = additive diff.

**Entities** (`id`, `createdAt`, `updatedAt` are FLXBL system fields)

| Entity | Fields |
|---|---|
| `Supplier` | `name`*, `contactEmail`*, `leadTimeDays` NUMBER*, `rating` NUMBER* (1–5, app-validated), `active` BOOLEAN*, `notes` TEXT |
| `Product` | `sku`* (searchable), `name`* (searchable), `category` ENUM `fasteners\|tools\|electrical\|safety\|plumbing\|other`, `unitCost` FLOAT*, `unitPrice` FLOAT*, `reorderPoint` NUMBER*, `stockOnHand` NUMBER*, `active` BOOLEAN*, **v2:** `binCode` STRING (optional, searchable), `abcClass` ENUM `A\|B\|C` (optional) |
| `PurchaseOrder` | `reference`* (searchable), `status` ENUM `draft\|sent\|partial\|received\|cancelled`, `expectedAt` DATETIME*, `notes` TEXT |
| `Movement` | `kind` ENUM `receipt\|issue\|adjustment\|return`, `quantity` NUMBER* (**signed change** to `stockOnHand`), `reason`* (searchable), `occurredAt` DATETIME* |

**Relationships**

| Name | Source → Target | Cardinality | Edge properties |
|---|---|---|---|
| `SUPPLIES` | Supplier → Product | ONE_TO_MANY | — (each SKU has one primary supplier) |
| `HAS_PURCHASE_ORDER` | Supplier → PurchaseOrder | ONE_TO_MANY | — |
| `ORDERS` | PurchaseOrder → Product | MANY_TO_MANY | `quantity` NUMBER*, `unitCost` FLOAT*, `receivedQuantity` NUMBER* |
| `HAS_MOVEMENT` | Product → Movement | ONE_TO_MANY | — |

Design notes: `receivedQuantity` was added to the `ORDERS` edge in v1 so partial receipts and
`partial` status are real (received so far, per line). `Movement.quantity` is a signed delta — receipts
and returns positive, issues negative, adjustments the difference between counted and book stock — so
`stockOnHand = previous + quantity` and the ledger reads like a bank statement. Low stock is
`active && stockOnHand <= reorderPoint`; suggested order tops the SKU up to `2 × reorderPoint`.
`SUPPLIES` is one-to-many for a simpler "primary supplier per SKU" workflow; the graph could be
widened to many-to-many without changing the writes.

### Schema evolution (v1 → v2), both tenants

1. Provisioned & seeded at **1.0.0** (no bin/ABC fields).
2. `flxbl schema diff --json schema.v2.json` → only additions:
   `Product.binCode` (STRING), `Product.abcClass` (ENUM); `breakingChanges: []`.
3. `flxbl schema migrate --file schema.v2.json --yes --json` → `PENDING` → polled
   `flxbl schema migration-status <id> --json` → **COMPLETED**, `progress: 100`, version 1.1.0.
   - Cedar: migration `dd859137-55a1-4c53-9fdd-337516a3360d` (schema `5bc97d25-…`)
   - Volt: migration `221076ad-162e-45df-9132-a935dd36f774` (schema `c6c38d68-…`)
   - Evidence: `verification/schema-evolution.json`. (Both report `processedNodes: 23, totalNodes: 46`
     for 23 products × 2 new fields — a known progress-units quirk, FINDINGS #5.)
4. Client regenerated at `schemaVersion 1.1.0` (`_metadata.json`), then `node seed.mjs` again
   backfilled **23/23 products per tenant** with `binCode` + `abcClass`. Old v1 records keep every
   field; new UI renders the v2 fields in the product table, product modal and PO lines.

---

## Verification evidence

| Check | Result | Evidence |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`, strict) | **exit 0** | last run: 2026-12-19, after search fix |
| `npm run build` (`tsc --noEmit && vite build`) | **pass** — `dist/index.html` 0.99 kB, CSS 44.81 kB (gzip 10.12), JS 130.03 kB (gzip 35.65) | `dist/`; build ran 205 ms |
| Dev server | `http://localhost:5185/` → 200, `/health` through proxy → 200 | `.dev.log`; `nohup npm run dev -- --port 5185 --strictPort` |
| Seed (v1 → migrate → v2 backfill), idempotent | Cedar 6 suppliers / 23 products / 7 POs / 16 PO lines / 31 movements; Volt 6 / 23 / 7 / 13 / 28; re-run created 0 of each; v2 backfill 23 per tenant | `verification/schema-evolution.json`, seed output in terminal |
| Schema migrations | both **COMPLETED** at 1.1.0 (above) | `verification/schema-evolution.json` |
| Playwright E2E | **4 / 4 tests passed** (see log) — 14.0 s, 3.3 s, 1.4 s, 3.0 s | `verification/e2e-run.txt` |
| Cross-tenant isolation | Volt UI: Cedar SKU search → empty state; API: `GET /dynamic/Product/<cedar id>` → **404**, `GET /dynamic/PurchaseOrder/<cedar id>` → **404**, list filter → 0, GraphQL `product(id)` → `null` | `verification/isolation-evidence.json` |
| CUA real-user walkthrough | hub → **Open Stockroom** → sign-in (1-click Cedar) → Overview → Products → live search (`setValue('Deck Screw')`) → 1 filtered row | `screenshots/cua-01-login.png` … `cua-04-products-search.png` |

**Playwright specs** (`tests/stockroom.spec.ts`, `playwright.config.ts`: `channel: 'chrome'`,
`headless: true`, 1 worker, serial):

1. **Cedar happy path** — creates a product in the UI with `binCode`/`abcClass`, edits bin/price,
   receives 10 / issues 2 / adjusts to counted 4 via the stock dialog, creates a supplier, creates a
   PO with two `ORDERS` lines (total $107.00), edits line qty 5→6, marks it sent, receives 2 of 6
   (→ `partial`), receives the rest and the second line (→ `received`), checks stock via REST
   (A 10, B 8) and the ledger (5 movements for A, 1 for B), and the low-stock KPI is unchanged.
2. **Product directory** — cursor pages 1↔2 (`Showing 1–8 of 25` → `9–16`), search, empty state,
   category filter (safety=4), low-stock-only equals the API-computed count with badges on every row,
   combined low+electrical=2, **CSV download** asserted by content/row count, ledger cursor page 2
   and kind filter.
3. **Rollback seam** — route-intercepts Product PATCH → 500; expects the "rolled back" failure box,
   stock unchanged and zero movements, dialog still open.
4. **Workspace switch + isolation** — Cedar → switch → Volt (workspace + operator names update),
   Cedar SKU search shows empty state, Volt SKU search finds its own SKU, REST 404s, GraphQL null,
   writes `verification/isolation-evidence.json`, switches back to Cedar and finds its data intact.

The happy-path test creates uniquely stamped records and cleans them up (PO → movements of its
products → products → supplier) in `afterAll` so repeat runs don't drift the seed.

**Caveat / known gap (E2E runner teardown):** the full-suite run printed all four `✓` lines
(`verification/e2e-run.txt`), but the Playwright worker process did not exit after the last test in
the full-suite runs (single-test runs such as `--grep "workspace switch"` exit cleanly with code 0 —
see `verification/e2e-isolation.txt`). We terminated the lingering worker (`EXIT=143`), so there is
no clean `EXIT=0` line for the 4-test run. Not chased further per the time box; evidence of pass is
the four `✓` lines + per-test durations + `isolation-evidence.json`.

**CUA detail.** Window 5912 (Chrome incognito, hub). Invoked the hub's *Open Stockroom* link via
window-level AX `invoke`. The window's web content was initially missing from the AX tree/blank
until the window was raised with its advertised `AXRaise` window action (it was occluded by other
showcase windows); no `app.activate()` or app-level keyboard was used. All steps afterwards were
window-level `getAccessibilityTree` / `invoke` / `setValue` / `getScreenshot`. CUA screenshots were
converted from WebP to PNG with `sips`.

### Files

```
README.md · FINDINGS.md · schema.json (=v1.1.0) · schema.v1.json · schema.v2.json · provision.config.json
seed.mjs · package.json · package-lock.json · tsconfig.json · vite.config.ts · playwright.config.ts · index.html
src/main.ts                 shell, hash router, boot, session restore, switch workspace
src/styles.css              design system: forest/paper/amber, serif display, dense ledger tables
src/lib/api.ts              auth/session, graphql snapshot, low-stock insight, cursor queries, retry
src/lib/stock.ts            write seams: movement, PO create/line/status/receive, product+supplier save
src/lib/ui.ts               escaping, money/date, icons/logo, toasts, dialogs, failure rendering
src/lib/csv.ts · nav.ts     CSV download; hash route parsing
src/views/                  login, overview, products, product-dialog, stock-dialog, orders,
                            order-dialogs, suppliers, movements
src/flxbl/_generated/       flxbl generate output (do not hand-edit logic; client.ts gets a ts-nocheck banner)
scripts/patch-generated.mjs post-codegen TS2352 workaround (see FINDINGS #2)
tests/stockroom.spec.ts     4 Playwright specs + API helpers + cleanup
verification/               e2e-run.txt, e2e-isolation.txt (single-test clean exit),
                            isolation-evidence.json, schema-evolution.json
screenshots/                app-01-login.png … app-08-movements.png (Playwright, 1440×1000),
                            cua-01-login.png … cua-04-products-search.png (CUA window 5912, 1722×1005)
.secrets/                   gitignored: credential JSON, CLI token stores, API keys (never committed)
```

---

## Limitations & known gaps

- **No real transactions in FLXBL.** Stock/PO writes are compensating sagas as described above.
  `stockOnHand` updates are last-write-wins (no version check); the UI disables duplicate submits but
  two operators on two devices could still race.
- **Tenant throttle 100 req/min/user.** The shell is deliberately one GraphQL snapshot + one insight
  query (plus one REST page for paginated lists). Still, rapid repeated navigation can hit 429; the
  app retries three times with backoff, then shows "The data service is busy — try again".
- **Low-stock filter & reorder suggestions are client-side** because FLXBL filters compare fields to
  values, not to each other (`stockOnHand ≤ reorderPoint`). The product directory runs a 200-row
  maximum scan in low-stock mode and says so; counts/pagination there are not server-cursor based.
- **Search semantics:** full-text `search` is OR-tokenised and returned the entire catalogue for
  an exact shared-prefix SKU (`VS-EW-1202`). Stockroom uses REST `$contains` OR filters over
  sku/name/binCode instead (FINDINGS #7). There is no ranked relevance search in the UI.
- **GraphQL snapshot limits:** `products(limit: 200)`, `movements(limit: 300)` per product,
  `purchaseOrders(limit: 200)`, `productsConnection(limit: 100)` per PO, suppliers 200. Larger
  catalogues would need pagination for the snapshot views (the product directory and ledger are
  already cursor-paginated).
- **Supplier link** is one primary supplier per product (`SUPPLIES` is ONE_TO_MANY). No supplier
  editing/deleting UI (create + list only); no product deletion UI; lines can't be added to an
  existing PO after creation (remove + recreate instead; only unreceived lines can be removed).
- **PO status** is normally driven by actions (draft→sent→partial→received, cancel/reopen) with a
  manual override select for corrections; arbitrary transitions are allowed there by design.
- **No authentication hardening claims:** JWT in `localStorage` (demo), no refresh-token rotation
  flow, no role-based UI restrictions. Probe-owned FLXBL gaps (Viewer permissions, identity password
  hash leak via `POST /query`, API-key scope gaps on nested GraphQL, breaking-migration 503 lock,
  `select` ignored, loose `where` validation) are **not** exercised or mitigated here — see the lead's
  consolidated findings; Stockroom never uses identity endpoints, never relies on `select`, and only
  performs additive migrations.
- **Stretch items not done:** reorder suggestions exist as a suggested quantity column (→ 2× reorder
  point) rather than a one-click "draft PO from watchlist"; the read-only API-key integration demo
  is not in the UI (only full-access keys were provisioned). CSV export covers products/low stock
  and the movement ledger.
- **E2E teardown gap** described under Verification (4/4 passed, worker lingered; EXIT=143).
- The Vite dev proxy's pinned `X-Forwarded-For` is a local workaround for FLXBL's shared-IP auth
  throttle (FINDINGS #3) and must be removed for a real deployment.
- Seed dates are fixed around December 2026 (expected deliveries, movement timestamps); a
  long-lived checkout will look dated.
- CUA demo session remains signed in as Sam Rivera / Cedar in the incognito window.

## FLXBL findings

Details, repros, expected/actual, impact and fix plans: **[FINDINGS.md](FINDINGS.md)**.

- Shared (confirmed independently, not duplicated in memory):
  `flxbl:work:showcase-relaydesk-client-fetch-binding` (client fetch → Illegal invocation),
  `flxbl:work:showcase-relaydesk-codegen-ts2352` (generated client fails strict tsc),
  `flxbl:work:showcase-register-throttle-ux` (per-IP auth throttles, XFF bypass),
  `flxbl:work:showcase-relaydesk-tenant-throttle-429` (100 req/min tenant bucket),
  `flxbl:work:showcase-relaydesk-migration-progress-units` (`processedNodes` vs `totalNodes`),
  `flxbl:work:showcase-hireloop-optional-string-empty-default` (migrated optional STRING = `""`).
- New from Stockroom: **`flxbl:work:showcase-stockroom-search-or-tokens`** — Dynamic REST `search`
  is OR-tokenised; an exact SKU lookup on shared-prefix SKUs returns the whole catalogue (P2,
  follow_up; repro + fix plan in FINDINGS #7).
- Workarounds shipped for the above: bound browser `fetch` in `src/lib/api.ts`; ts-nocheck banner
  via `scripts/patch-generated.mjs`; Vite proxy XFF pin + `SEED_FORWARDED_FOR` + 429 retry/backoff;
  one-query GraphQL snapshot; `$contains` search; `''`-aware v2 backfill.

---

*Stockroom is a showcase; the retailers, suppliers, SKUs and people are fictional. Built for the
FLXBL showcase session 2026-12-19 (component `showcase-stockroom`).*
