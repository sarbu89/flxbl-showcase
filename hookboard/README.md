# Hookboard — Every event, on the board.

**Webhook inbox & delivery console** · a [FLXBL](https://getflxbl.com) showcase · React 19 + Vite + TypeScript · zero-dependency Node 24 receiver/BFF.

- **Live demo (public, no login):** <https://showcase.getflxbl.com/hookboard/>
- **Source:** this directory (`flxbl-showcase/hookboard/`)
- **Schema:** one schema `Hookboard` v1.0.0 — 2 entities, 0 relationships ([`schema/`](./schema/README.md))

> **Live demo on a non-Sandbox demo tenant on the shared VPS — not Dedicated-instance verified.**
> Webhooks are off in Sandbox. The live surface is read + “Send demo event” only: no login, no admin
> console, no credentials in your browser. The demo tenant is a persistent `SELF_HOST` plan on the shared
> VPS (the same plan a Dedicated instance would use) — there is no separate Dedicated VM.

Hookboard is the receiving end of FLXBL webhooks. A tiny receiver verifies every delivery as
**HMAC-SHA256 over the exact raw body bytes**, dedupes on `eventId`, and writes the event ledger back
into FLXBL. The console watches that ledger fill up. The **“Send demo event”** button creates one
fictional `Order` through a server-side scoped key; FLXBL emits a real `entity.created` delivery; the
receiver verifies it; the new Event appears in the feed a few seconds later.

This is the **focused v0.4.2 patch**: one live tenant, one single-schema demo, feed + detail + send.
The wider webhook admin console (create/test/replay/rotate, per-attempt delivery history, triage /
Incidents) and the earlier draft's schema v1.0 → v1.1 migration are **not** part of this build. See
[Honest limits](#honest-limits).

---

## What it proves

| Proven here | How |
| --- | --- |
| Raw-body HMAC verification **before** parsing | `POST /hookboard/hooks/orders` reads one `Buffer`, checks `X-Webhook-Signature` = lowercase hex HMAC-SHA256 of those exact bytes with the secret for `X-Webhook-Id` (`length` check + `timingSafeEqual`), and only then calls `JSON.parse`. Bad / missing / unknown → 401; re-stringified JSON with the same values → 401. |
| Dedupe on `eventId` with `seenCount` | Existing `Event` (queried by `eventId`) → `PATCH { seenCount: n+1 }`; otherwise `POST` a new Event. One Event per `eventId` in the receiver's serialised write path. |
| Real signed deliveries from FLXBL | Seeded Orders and the “Send demo event” button create real Orders via FLXBL; FLXBL queues and signs `entity.created`; deliveries are accepted only when the signature verifies. |
| Server-side scoped credential only | One data-plane API key with the minimum scopes: `entity:Order:read`, `entity:Order:create`, `entity:Event:read`, `entity:Event:create`, `entity:Event:update`. No `*`, no control-plane access. No JWT/API key/token ever reaches the browser, JS bundle, HTML, storage or feed. |
| Same-origin-only browser surface | The page calls `/hookboard/api/demo/*` on its own origin only. There is no `/api` proxy on `showcase.getflxbl.com`, no CORS header on the receiver, and no login form. |
| Bounded, rate-limited demo writes | Per-visitor token bucket (burst 2, 1 token / 10 s), shared token bucket (burst 5, 1 token / 3 s), and an Order cap (default 200). Over the limit → `429` + `Retry-After`. Request bodies are ignored; the receiver generates the fictional Order. |
| Safe public rendering | Event payloads are whitelisted to documented fields before storage and again on read; the feed never returns tenant ids, headers, signatures, secrets or emails. |

### Verified test evidence (this build)

| Check | Command | Result |
| --- | --- | --- |
| Receiver unit/integration (fake FLXBL store, real HTTP) | `node --test receiver/*.test.mjs` | **21/21 pass** |
| TypeScript | `npm run typecheck` | pass |
| Demo build (`/hookboard/` base, live demo mode) | `npm run build:demo` | pass — bundle contains the live label, **zero** local-console/setup strings |
| Local console build | `npm run build` | pass — local setup panel + banner, no live claim |
| Local browser smoke (demo build, real receiver, local synthetic fixtures) | `npm run smoke` | **33/33 checks** — feed/detail/send-queued, 1440 + 390 no overflow, no console errors, no `/api` calls, no credentials in storage/HTML/JS/requests |
| **Live capture** (post-deploy, 2026-12-24 23:39 CET) | `node scripts/capture-live.mjs` | **36/36 checks**, 5 live PNGs + `screenshots/live-capture-report.json` — real Send `ORD-261224-B7E9` → new `entity.created` (`7ee211ac-5d6…09be`), rows 23→24; real `429` + `Retry-After` (button `RATE LIMITED — RETRY IN 4S`); same-origin only, no browser creds, 1440/390 overflow 0 |
| Live security probes (W3, public HTTP) | `curl` | bad signature → **401** `invalid_signature`; `GET /hookboard/api/webhooks` → **404**; 270 KB hook body → **413**; `/hookboard` → 308 → `/hookboard/`; feed 25 Events (22 created / 2 updated / 1 deleted) after capture |

Receiver tests cover: 401 missing/bad/unknown signature *before* `JSON.parse` (malformed JSON with a bad
signature is 401, not 400); raw-body proof (re-stringified JSON with identical values fails); 413 over
the 256 KiB cap; dedupe and concurrent same-`eventId` deliveries (one Event, `seenCount` 2); 500 on a
FLXBL write failure with a successful retry; 400 for signed-but-invalid payloads; 429 per-IP, global and
Order-cap with `Retry-After`; X-Forwarded-For first-hop keying; feed sanitisation/sort/limit and 502 on
upstream failure; demo mode off; and a scan that no secret, API key, signature or raw payload appears in
responses or logs.

> The **local smoke** uses synthetic preview Events (`seed.mjs fixtures`) because the shared local dev
> backend currently keeps strict webhook targets (`ALLOW_INSECURE_WEBHOOK_TARGETS` off) — it refuses
> `http://localhost` targets. Real signed delivery, `seenCount` on redelivery and the live 429 flow are
> proven on the live VPS, where the webhook target is public HTTPS.
>
> **CSP / font note (live-only fix):** `showcase.getflxbl.com` sets `Content-Security-Policy … font-src
> 'self'`. Vite's default 4 KiB inline limit inlined one tiny JetBrains Mono subset as
> `data:font/woff2`, which CSP blocks (and logs a console error). `vite.config.ts` therefore sets
> `build.assetsInlineLimit: 0` — every font stays a self-hosted file under `/hookboard/assets/`. Keep
> that setting when changing fonts/build config. Verified with the exact live CSP header: 17 fonts, 0
> console errors. During the live rate-limit test Chrome also logs its own `Failed to load resource: …
> 429` line — that is the expected response to the intentional 429, not an app error. The capture
> script collects console messages strictly, snapshots state before the deliberate burst, and allows
> only `/status of 429/` entries recorded *during* that burst; any entry before it or any non-429
> entry fails. It records `report.console = {raw, beforeBurst, burst, expected429, unexpected}` —
> final: raw 1, beforeBurst 0, burst 1, expected429 1, unexpected 0.

---

## Architecture

```
 Browser (React 19, /hookboard/)
        │  same-origin only: GET /hookboard/api/demo/health | feed ; POST /hookboard/api/demo/event
        ▼
 flxbl-hookboard-receiver  (hookboard/receiver/server.mjs, Node 24 builtins only, :5196, no public port)
        │  Authorization: Bearer <scoped API key>  (server-side env only)
        ▼
 FLXBL backend (internal http://backend:3000 in prod / http://localhost:3001 locally)
        │
        └─ FLXBL webhook delivery ── POST https://showcase.getflxbl.com/hookboard/hooks/orders
                                       headers: X-Webhook-Id, X-Webhook-Signature, X-Event-Id
                                       body: exact signed bytes → HMAC verify → parse → dedupe → Event
```

One hardened Node process is **both** the webhook receiver and the demo BFF. It holds the scoped API key
and the webhook signing secret(s); the browser holds nothing.

### Public routes (everything else is 404)

| Method + path | Behaviour | Statuses |
| --- | --- | --- |
| `GET /healthz` | container healthcheck | `200 {ok:true}` |
| `GET /hookboard/api/demo/health` | BFF liveness (no tenant data) | `200 {ok:true}` |
| `GET /hookboard/api/demo/feed` | newest ≤50 sanitised `Event` records from the demo tenant via the scoped key; no query params accepted | `200 {events,count,pollMs,serverTime}` · `502 feed_unavailable` |
| `POST /hookboard/api/demo/event` | ignores request body; per-IP → global token bucket → Order cap → server-generated fictional `Order` via scoped key; returns queued | `202 {queued:true,orderId,reference,customer,amount,stage}` · `429` + `Retry-After` · `502 upstream_unavailable` · `413` body >16 KiB |
| `POST /hookboard/hooks/<slug>` | `<slug>` must equal `HOOKBOARD_WEBHOOK_SLUG` (`orders`); raw `Buffer` cap 256 KiB → secret file for `X-Webhook-Id` → HMAC-SHA256 raw bytes (`timingSafeEqual`) → **only then** parse → validate → dedupe/write Event | `200 {ok:true,eventId,duplicate,seenCount}` after the FLXBL write · `401 invalid_signature` · `413 payload_too_large` · `400 invalid_json/invalid_payload` · `500 storage_failed` (FLXBL retries: 1 + 2 retries, 2 s / 4 s) · `404` unknown slug |
| anything else | including `/hookboard/api/webhooks`, `/hookboard/api/demo/export`, `/api/*`, `GET /hookboard/hooks/orders` | `404 {error:'not_found'}` |

The receiver serves the **full `/hookboard/...` path**; Caddy reverse-proxies `/hookboard/api/*` and
`/hookboard/hooks/*` to `flxbl-hookboard-receiver:5196` **without** `strip_prefix` and serves
`/hookboard/*` statically from `/srv/showcase/hookboard` with `try_files … /index.html`.

### FLXBL calls the receiver makes (scoped key; verified against local `:3001`)

```
Authorization: Bearer $HOOKBOARD_API_KEY
POST $HOOKBOARD_API_BASE/api/v1/dynamic/Order                {reference,customer,amount,stage} → 201 {id,reference,…}
POST $HOOKBOARD_API_BASE/api/v1/dynamic/Order/query          {limit:1, includeCount:true}        → 200 {data:[…], totalCount}
POST $HOOKBOARD_API_BASE/api/v1/dynamic/Event/query          {where:{eventId:{$eq:id}}, limit:1} → 200 {data:[…]}
POST $HOOKBOARD_API_BASE/api/v1/dynamic/Event                {eventId,eventType,entityName,entityId?,occurredAt,…,payload,source,seenCount} → 201 {id,…}
PATCH $HOOKBOARD_API_BASE/api/v1/dynamic/Event/<id>          {seenCount:n+1}                     → 200 {…}
POST $HOOKBOARD_API_BASE/api/v1/dynamic/Event/query          {limit:50, orderBy:'receivedAt', orderDirection:'DESC'} → 200 {data:[…]}
```

Webhook payload (documented contract, see `flxbl-site/docs#webhooks`): `{eventId, eventType, timestamp,
tenantId, schemaName, entityName, schemaVersion, data}`. `data.id` is the entity id; the receiver stores
it as `entityId`. `occurredAt` = payload `timestamp`; `receivedAt` = receiver clock when accepted;
`bodySha256` = SHA-256 of the exact verified raw bytes; `source` = `event` for entity events, `test` for
`webhook.test`. The receiver rejects a delivery whose payload `tenantId` is present and does not match
`HOOKBOARD_DEMO_TENANT_ID` (the scoped key is tenant-bound anyway).

### Environment contract (all server-side; names only — no real secrets)

| Variable | Required | Default | Meaning |
| --- | --- | --- | --- |
| `HOOKBOARD_DEMO_MODE` | yes (live) | off | `1` enables `/hookboard/api/demo/*`. When off, only the receiver routes exist; the demo BFF is 404. |
| `HOOKBOARD_PORT` | no | `5196` | HTTP listen port |
| `HOOKBOARD_HOST` | no | `0.0.0.0` | Bind address. Container: `0.0.0.0` on `flxbl-network`, no published ports. Local: set `127.0.0.1` (`.env.local` does). |
| `HOOKBOARD_API_BASE` | yes | `http://localhost:3001` | FLXBL API base. Prod: `http://backend:3000` (internal network). |
| `HOOKBOARD_DEMO_TENANT_ID` | yes | — | The single persistent demo tenant uuid. Payload tenant check. |
| `HOOKBOARD_API_KEY` | yes | — | Scoped data-plane key (see below). Never in the browser. |
| `HOOKBOARD_SECRETS_DIR` | yes | `/run/secrets` | One file per webhook id: `<webhookId>` = raw signing secret, mode 0600. Read per request (file replacement rotates without restart). |
| `HOOKBOARD_WEBHOOK_SLUG` | no | `orders` | Public hook path: `/hookboard/hooks/<slug>`. Live: `orders`. |
| `HOOKBOARD_ORDER_CAP` | no | `200` | Total Orders in the demo tenant before `Send demo event` returns `429 demo_cap_reached`. |
| `HOOKBOARD_ORDER_RETRY_AFTER_SEC` | no | `300` | `Retry-After` when the Order cap is hit. |
| `HOOKBOARD_RATE_IP_BURST` | no | `2` | Per-visitor token bucket burst. |
| `HOOKBOARD_RATE_IP_INTERVAL_MS` | no | `10000` | Per-visitor refill: 1 token per 10 s. |
| `HOOKBOARD_RATE_GLOBAL_BURST` | no | `5` | Shared token bucket burst. |
| `HOOKBOARD_RATE_GLOBAL_INTERVAL_MS` | no | `3000` | Shared refill: 1 token per 3 s (~20/min sustained). |
| `HOOKBOARD_MAX_BODY_BYTES` | no | `262144` | Raw webhook body cap (256 KiB) → `413` before auth/parse. |
| `HOOKBOARD_FEED_LIMIT` | no | `50` | Feed size, clamped to ≤50. |
| `HOOKBOARD_API_TIMEOUT_MS` | no | `8000` | Upstream FLXBL call timeout (below the 10 s webhook delivery timeout). |

`receiver/env.example` is the canonical list. `deploy/hookboard.env.example` mirrors it for the compose
overlay; `deploy/hookboard.env` (root 600 on the host) holds the real values.

**Scoped key — exact minimum:** `entity:Order:read`, `entity:Order:create`, `entity:Event:read`,
`entity:Event:create`, `entity:Event:update`. No `*`, no delete, no relationship scopes, no control-plane
access. Create it with the operator admin JWT: `POST /api/v1/keys` body `{name, scopes:[…]}` (the same
endpoint `_shared/provision.mjs` uses), or `flxbl access-key create hookboard-demo-receiver --scopes "…"`.

**Signing secret:** created once via the operator admin JWT (`POST /api/v1/webhooks` → `secret` in the
201). It is stored only in `$HOOKBOARD_SECRETS_DIR/<webhookId>` (0600) and mounted read-only. If the file
is lost, rotate (`POST /api/v1/webhooks/<id>/rotate-secret`, no overlap window) and write the new secret
with `node seed.mjs provision` (it detects a missing file and rotates).

### `Hookboard` schema v1.0.0

Canonical file: [`schema/hookboard.schema.json`](./schema/hookboard.schema.json) · notes:
[`schema/README.md`](./schema/README.md).

| Entity | Fields |
| --- | --- |
| `Order` | `reference` STRING searchable · `customer` STRING · `amount` NUMBER · `stage` ENUM `draft\|confirmed\|fulfilled\|cancelled` |
| `Event` | `eventId` STRING searchable · `eventType` STRING · `entityName` STRING · `entityId` STRING (optional) · `occurredAt` DATETIME · `receivedAt` DATETIME · `bodySha256` STRING · `payload` JSON · `source` ENUM `event\|test\|replay` · `seenCount` NUMBER |

**2 entities, 0 relationships, one schema version** — no `Endpoint`/`Incident`, no v1.1, no migration.

---

## Run locally

Prerequisites: **Node 24** (`export PATH="$HOME/.nvm/versions/node/v24.24.0/bin:$PATH"`), the shared local
FLXBL dev stack running (API `http://localhost:3001`, admin `:5173`, MailDev `:1080`; data services in
Docker — **do not reset/stop them**), and npm registry access. Everything below runs from `hookboard/`.

```bash
cd hookboard
npm ci

# 1. Local demo tenant + schema + admin/scoped-key credentials (.secrets/demo.json, gitignored).
node ../_shared/provision.mjs provision.config.json

# 2. Webhook + signing secret (server-side) + local .env.local.
node seed.mjs provision

# 3. Terminal 1 — receiver/BFF on 127.0.0.1:5196 (loads .env.local).
npm run receiver

# 4a. If the LOCAL backend runs with the dev-only bypass (ALLOW_INSECURE_WEBHOOK_TARGETS=true):
#     real Orders → real signed deliveries → real Events (needs receiver up).
node seed.mjs seed

# 4b. Otherwise (the shared local backend keeps strict targets): synthetic LOCAL preview Events,
#     written directly through the scoped key so the UI has content. NOT deliveries, never live proof.
node seed.mjs fixtures

# 5. Console (dev server proxies /hookboard/api → 127.0.0.1:5196).
npm run dev            # http://localhost:5186/hookboard/

# or the production demo build served locally:
npm run build:demo && npm run preview    # http://localhost:5186/hookboard/
```

- `ALLOW_INSECURE_WEBHOOK_TARGETS=true` is a **dev-only** bypass on the FLXBL backend for `http://localhost`
  webhook targets. Production keeps strict SSRF (public HTTPS only) and never sets it. The local flag is
  **not** enabled on the shared dev backend — `node seed.mjs provision` detects the 400 and falls back to
  local-preview mode (writes `.env.local`, no webhook); local real deliveries need a backend started with
  the flag. **Never** enable `FLXBL_SANDBOX_WEBHOOKS`.
- `seed.mjs provision` writes `.secrets/receiver/<webhookId>` (0600), `.secrets/webhook.meta.json`
  (non-secret), and local `.env.local` (0600). All of `.secrets/`, `.env.local`, `node_modules/`, `dist/`,
  `test-results/`, `playwright-report/` are gitignored in `hookboard/.gitignore` (and repo root `.gitignore`).
- Local dev default plan must allow webhooks (legacy `TRIAL` does; a `SANDBOX` tenant gets 403
  `PLAN_FEATURE_UNAVAILABLE`). Never flip Sandbox webhooks on to make the demo work.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:demo` | Vite dev server on `:5186` (base `/hookboard/`), proxies `/hookboard/api`, `/hookboard/hooks` → `127.0.0.1:5196` |
| `npm run build` / `npm run build:demo` | production build to `dist/` (base `/hookboard/`); `build:demo` sets `VITE_HOOKBOARD_DEMO_MODE=1` for the public live surface |
| `npm run preview` | serve `dist/` on `:5186` with the same proxy |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run receiver` | `node --env-file-if-exists=.env.local receiver/server.mjs` |
| `npm run test:receiver` | `node --test receiver/*.test.mjs` (21 tests, no backend/network) |
| `npm run smoke` | local Playwright chromium smoke against the demo build + receiver + local fixtures; writes `screenshots/local-*.png` |
| `npm run capture:live` | capture the 5 live screenshots from `https://showcase.getflxbl.com/hookboard/` (run after deploy) |
| `node seed.mjs <provision\|seed\|fixtures\|status\|cleanup>` | operator helper, see below |
| `node scripts/capture-live.mjs [--base …] [--out …]` | same as `capture:live` |

`seed.mjs` is an **operator** tool. It never prints secret values. Admin JWT is read from
`HOOKBOARD_ADMIN_TOKEN` or `HOOKBOARD_ADMIN_TOKEN_FILE` (or local `.secrets/demo.json`); the scoped key
from `HOOKBOARD_API_KEY` (or local `.secrets/demo.json`).

---

## Live provisioning & deployment runbook (operator: lead / W6)

The live demo is **one persistent non-Sandbox `SELF_HOST` demo tenant** on the shared VPS, schema
`Hookboard` v1.0.0, webhook target `https://showcase.getflxbl.com/hookboard/hooks/orders`. No DNS, no
spend, no Sandbox webhook flag, no insecure-target flag, strict SSRF unchanged.

### 1. Tenant, schema, scoped key (operator, once)

1. Provision the demo tenant through the normal invite/registration/activation flow with an owner-controlled
   alias (W6/lead scripts; never print the alias/credentials in reports), then set exactly one
   `tenant_plans` row to `SELF_HOST` (owner-approved) — **do not** set `FLXBL_SANDBOX_WEBHOOKS` or touch
   other rows.
2. Create/activate schema **`Hookboard` v1.0.0** from `schema/hookboard.schema.json`.
3. Create a scoped data-plane key with exactly:
   `entity:Order:read, entity:Order:create, entity:Event:read, entity:Event:create, entity:Event:update`
   (`POST /api/v1/keys` body `{ "name": "hookboard-demo-receiver", "scopes": [ … ] }` with the admin JWT).
   Keep the admin JWT and the scoped key server-side.

### 2. Deploy receiver + static app + Caddy (W6 compose/Caddy)

- Static: `cd hookboard && npm run build:demo` → copy `dist/` → `/opt/flxbl/showcase/hookboard/`.
- Receiver: copy `hookboard/receiver/server.mjs` → `/opt/flxbl/hookboard/receiver/server.mjs` (nothing else
  is imported; zero dependencies).
- Secret: `/opt/flxbl/hookboard/secrets/<webhookId>` (0600, root) — see step 3.
- Env: `/opt/flxbl/hookboard.env` (root 600), names per `receiver/env.example`:
  `HOOKBOARD_DEMO_MODE=1`, `HOOKBOARD_PORT=5196`, `HOOKBOARD_API_BASE=http://backend:3000`,
  `HOOKBOARD_DEMO_TENANT_ID=<uuid>`, `HOOKBOARD_API_KEY=<scoped key>`, `HOOKBOARD_SECRETS_DIR=/run/secrets`,
  `HOOKBOARD_WEBHOOK_SLUG=orders` (+ optional rate/cap knobs).
- Compose service `hookboard-receiver` (node:24-alpine, read-only, tmpfs, cap-drop ALL, no-new-privileges,
  no ports, `flxbl-network`, healthcheck `GET http://127.0.0.1:5196/healthz`).
- Caddy `showcase.getflxbl.com`: `handle /hookboard/hooks/*` and `handle /hookboard/api/*` →
  `reverse_proxy flxbl-hookboard-receiver:5196` (no strip); `handle /hookboard/*` → static
  `/srv/showcase/hookboard` (`uri strip_prefix /hookboard`, `try_files {path} /index.html`). No `/api/*`
  proxy. Validate Caddy, backup first, recreate caddy only if the mounted file inode changed.

### 3. Create the webhook + staging secret (operator laptop, before/after receiver is up)

```bash
cd hookboard
export HOOKBOARD_INSTANCE_URL="https://api.getflxbl.com"
export HOOKBOARD_ADMIN_TOKEN_FILE="/tmp/hookboard-admin.jwt"   # 0600, never echoed
export HOOKBOARD_DEMO_TENANT_ID="<demo-tenant-uuid>"
export HOOKBOARD_TARGET_URL="https://showcase.getflxbl.com/hookboard/hooks/orders"
export HOOKBOARD_SECRETS_DIR="./.secrets/live-receiver"        # then copy files to /opt/flxbl/hookboard/secrets/

node seed.mjs provision
```

`provision` lists `GET /api/v1/webhooks`, creates the webhook if absent (`POST /api/v1/webhooks` body
`{schemaName:"Hookboard", entityNames:["Order"], targetUrl, eventTypes:["entity.created","entity.updated","entity.deleted"]}`
→ 201 `{id, secret, …}`), writes the secret to `<secrets-dir>/<webhookId>` (0600) and non-secret
`.secrets/webhook.meta.json`, and (re-)uses an existing target match. If the secret file is missing it
rotates with `POST /api/v1/webhooks/<id>/rotate-secret` (no overlap window) and writes the new secret.
It never prints the secret. Copy the secret files to the host's `/opt/flxbl/hookboard/secrets/`
(root-owned, 0600), then start/recreate the receiver.

### 4. Seed ~11 real Events (after the receiver is healthy)

```bash
# same env as above, plus:
export HOOKBOARD_SKIP_RECEIVER_HEALTH=1   # receiver has no published port; the webhook delivery is the real check
node seed.mjs seed
```

`seed` creates 8 fictional Orders (`ORD-2041`…`ORD-2048`): 2 get a stage update and 1 is deleted → 11
expected signed Events (8 `entity.created`, 2 `entity.updated`, 1 `entity.deleted`). It polls the Event
ledger (`where entityId`) up to 35 s and fails loudly if deliveries do not arrive. Idempotent: existing
`reference`s are skipped (`ORD-2047` delete means a re-run creates it again if absent).
`node seed.mjs status` lists webhooks/counts (no secrets). **Do not run `fixtures` against live** (the
script refuses non-local instances unless `--force`).

### 5. Live verification + screenshots

```bash
node scripts/capture-live.mjs          # → screenshots/hookboard-{feed,event,send-event,ratelimit,mobile}.png
                                       #   + screenshots/live-capture-report.json
```

The capture is a public, credential-free Playwright run: it waits for the seeded feed, captures feed +
event detail, clicks **Send demo event**, waits for the new real `entity.created` Event, keeps sending
until the real `429 + Retry-After` state renders (screenshot), checks 1440/390 overflow, no console
errors, no `/api` calls, no Authorization/Cookie headers, empty storage, no JWT/API-key shapes in
HTML/bundle. Only after the live run exists are the `hookboard-*.png` files final; `local-*.png` are
local synthetic previews and must not be presented as live. **Result (2026-12-24 23:39 CET): 36/36
checks**, captured against the live bundle `index-rl2cgjQ5.js` + `index-Djzq9VON.css` (post-CSP-fix).

Post-deploy server probes (W6/lead): `GET /hookboard/api/demo/health` 200; feed ≥ seeded events; unknown
`/hookboard/api/...` 404; bad/missing signature 401; unknown webhook 401; oversize 413; `GET
/hookboard/api/webhooks` 404; no secrets in HTML/JS/feed/logs; receiver restart → feed + send still work;
strict `/health`; `FLXBL_SANDBOX_WEBHOOKS` off + `ALLOW_INSECURE_WEBHOOK_TARGETS=false`.

### 6. Retention, cap, cleanup & reset

- **Order cap (default 200):** before creating a demo Order the receiver counts Orders in the demo tenant;
  at/over the cap → `429 {error:'demo_cap_reached', retryAfter}` + `Retry-After: 300`. Count includes the
  seeded Orders (7 remain after seed: 8 created, 1 deleted).
- **Rate limits are in memory** and reset when the receiver restarts (per-IP burst 2 + 1/10 s; global
  burst 5 + 1/3 s). Caddy sets `X-Forwarded-For`; the receiver trusts only its first hop. Locally the
  receiver binds loopback so the header cannot be spoofed.
- **Events are not auto-pruned** by the receiver. Growth is bounded by the Order cap and rate limits.
  Operator-only trim (admin JWT, demo tenant only):

  ```bash
  node seed.mjs cleanup --keep-events 200 --keep-orders 50
  # full demo reset (deletes every Order + Event in the demo tenant; off-local needs --force):
  node seed.mjs cleanup --all
  ```

  Cleanup deletes Orders beyond the newest `keep-orders`, waits for their `entity.deleted` deliveries to
  land, then deletes Events beyond the newest `keep-events`. Seeded anchors are the oldest events and stay
  until enough newer events push them past `keep-events`. After `--all`, run `seed` again for a clean
  seed. There is **no public reset endpoint**.
- **Secret rotation:** rotate via operator API (`POST /api/v1/webhooks/<id>/rotate-secret`) then replace
  `$HOOKBOARD_SECRETS_DIR/<webhookId>` with the new value (0600) — the receiver re-reads it per request,
  no restart needed. Old secret stops working immediately (no overlap).

---

## Screenshots

| File | Viewport | Source |
| --- | --- | --- |
| `screenshots/hookboard-feed.png` | 1440×1000 | **live** — top: hero, Send card, honest live label, newest event `ORD-261224-FE6D` (captured 2026-12-24 23:39 CET, 23 Events) |
| `screenshots/hookboard-event.png` | 1440×1000 | **live** — board: feed rows + selected event detail (sanitised payload, SHA-256) |
| `screenshots/hookboard-send-event.png` | 1440×1000 | **live** — `Delivered — ORD-261224-B7E9 arrived as a signed event`; new `entity.created` at top (24 Events) |
| `screenshots/hookboard-ratelimit.png` | 1440×1000 | **live** — `RATE LIMITED — RETRY IN 4S` + `429 … Retry-After: 3s` (25 Events) |
| `screenshots/hookboard-mobile.png` | 390×844 | **live** — honest label + mobile feed (25 Events) |
| `screenshots/local-*.png` | 1440×1000 / 390×844 | **LOCAL synthetic preview only** — not real deliveries; never publish as live |
| `screenshots/live-capture-report.json` | — | 36/36 checks + counts from the live capture run (no secrets; sha256 `44ae7eeb8fbce264…`) |

Fictional data only: Order references/customers/amounts/stages; no emails, secrets, tokens or headers.
`hookboard-feed.png` is the intended `homeShot`; W4 copies to `gallery/shots/hookboard-*.png`, W5 to
`flxbl-site/assets-src/showcase/`.

---

## Audit evidence

`docs/audit-evidence.json` / `_shared/audit-showcase.mjs` are **unchanged** by Hookboard. That portfolio
audit covers the five original two-tenant local apps: **5 projects / 10 tenants / 30 cross-tenant
isolation checks** (`relaxed` — 6 per app), each at schema v1.1.0. Hookboard is a single-tenant,
single-schema live demo on the VPS — not on the localhost audit instance and with no two-tenant
isolation matrix — so it is intentionally not added (adding it would misstate the 10 → 11 local tenant
counts). Hookboard's own evidence is its receiver tests + local smoke + live capture report + this
README. Tenant counts for the wider showcase: **6 apps · 5 frontend stacks · 11 tenants** (10 existing
local + 1 live Hookboard demo tenant); Hookboard is single-schema v1.0.0 (no v1.1 claim).

---

## Honest limits

- **Demo-grade receiver, not production-ready.** Query-then-create dedupe is not an atomic unique
  constraint; the receiver serialises writes inside one process (so concurrent duplicates here yield one
  Event + `seenCount` 2), but two receiver processes against the same tenant could race. A production
  receiver would use a unique constraint or transaction.
- **At-least-once, no ordering, no exactly-once.** FLXBL can retry or replay (same `eventId` → `seenCount`
  increments). `seenCount` counts verified deliveries observed by the receiver; it is not a delivery
  history.
- **Rate limits are in-memory** (reset on restart, not shared across instances) and are a demo
  abuse-control, not a security boundary. The Order cap bounds demo-tenant growth but is a count check,
  not a hard reservation.
- **No delivery-history admin API** is exposed (no `/api/v1/webhooks` from the browser, no attempts/test/
  replay/rotate UI). The admin console is intentionally not built for this patch.
- **No login, no user accounts, no second tenant, no v1.1 migration, no triage/Incident.** One persistent
  `SELF_HOST` demo tenant, one schema `Hookboard` v1.0.0.
- **Not Dedicated-instance verified.** The live demo runs on a non-Sandbox demo tenant on the shared VPS.
  Webhooks are off in Sandbox; strict SSRF stays on; `ALLOW_INSECURE_WEBHOOK_TARGETS` stays false in
  production. Do not describe this as a Dedicated instance or as Sandbox webhooks.
- **Fictional data only.** No real customer data, emails, PII or secrets. Public feed payloads are
  whitelisted; headers, signing secrets and tenant ids are never returned.
- **Browser never holds credentials**; the scoped key and webhook secrets live in the receiver process.
  The live surface is read + one rate-limited write (a server-generated fictional Order).
- **Known local-dev gap:** the shared dev backend does not enable the dev-only insecure webhook target
  bypass, so local real loopback deliveries need a backend started with `ALLOW_INSECURE_WEBHOOK_TARGETS=true`
  (or use `seed.mjs fixtures` for local preview). The live VPS is the real delivery proof.
