# Shared local-dev facts & helpers (read-only for builders)

## What is running (verified 2026-12-19)

- **FLXBL backend**: `http://localhost:3001` — local NestJS dev server (`npm run start:dev`)
  against the Docker data services. Health: `GET /health` → `{"status":"healthy",...}`.
  Swagger: `http://localhost:3001/api/docs`. OpenAPI JSON: repo `openapi-spec.json`.
- **FLXBL admin UI**: `http://localhost:5173` (local Vite dev server). Log in with a
  showcase tenant account to inspect schema/data/usage in the FLXBL UI.
- **Docker Compose data services** (project `flxbl-monolith`): `schemapod-postgres`
  (5432), `schemapod-neo4j` (7687/7474), `schemapod-redis` (6379),
  `schemapod-minio` (9000/9001), `schemapod-maildev` (1025/1080).
- **MailDev**: `http://localhost:1080` UI; REST list is `GET http://localhost:1080/api/email`
  (note: `/api/email`, not `/email`).
- **FLXBL memory graph** (`flxbl-memory-neo4j`): use only the
  `mcp__flxbl_memory__read-cypher` / `write-cypher` tools; never connect directly.
- Do NOT restart/kill the backend, frontend, Docker containers, or run db reset.
  If something looks broken, record it and tell the lead.

## Local stack env gotcha

Global `flxbl` CLI = `@flxbl-dev/cli@0.9.0` (reads `FLXBL_INSTANCE_URL`,
`FLXBL_API_KEY`, `FLXBL_TOKEN_PATH`). The default instance is
`https://api.flxbl.dev`, and the default token store is `~/.flxbl/tokens.json`
(owned by the user). **Always override** in every shell:

```bash
export FLXBL_INSTANCE_URL=http://localhost:3001
export FLXBL_TOKEN_PATH="$HOME/Developer/flxbl-showcase/<project>/.secrets/<tenant>.tokens.json"
unset FLXBL_API_KEY   # unless deliberately testing data-plane API-key auth
```

Never print or commit `.secrets/*`, JWTs, API keys, or token-store contents.

## Provisioning (already prepared)

`provision.config.json` (in each project) → `node _shared/provision.mjs <project>/provision.config.json`
does: register tenant admin via `/api/v1/auth/register` → read activation code from
MailDev → `/api/v1/auth/activate` → login → create first schema from `schema.json`
→ poll until ACTIVE → create full-access data-plane API key. Writes
`<project>/.secrets/<tenant>.json` (email/password/jwt/tenantId/apiKey/schema…),
`<tenant>.tokens.json` (CLI token store), and `tenants.json` (demo accounts only).
It is idempotent for an existing credential file (validates login, reuses).

All demo accounts use password `DemoPass2026!`.

## Auth modes (important)

- **JWT** (`POST /api/v1/auth/login` `{email,password}` → `{access_token}`;
  profile at `GET /api/v1/auth/me` with `Authorization: Bearer <jwt>`) = tenant
  workspace user. Works for control plane (`/schemas`, `/keys`, …) and data plane
  (Dynamic REST, GraphQL). **Use this in the app login screen** and for CLI schema
  work via a token store.
- **API key** (`schemapod_…`, created by `POST /api/v1/keys` `{name, scopes:["*"]}`;
  plaintext only returned once) = data-plane only (Dynamic REST + GraphQL).
  403 `API keys with data-plane scopes cannot access control-plane endpoints` on
  `/auth/me`, `/schemas`, `/keys`, `/context`, etc.
- CLI with API key: `flxbl data/entity/relationship ...` work; `flxbl graphql` needs
  `-t <tenantId>` (otherwise it tries `getActiveSchema` → 403); `flxbl generate` and
  `flxbl schema *` / `context` need a JWT token store. (Known friction; record if
  it blocks real use.)
- CLI with JWT: `FLXBL_TOKEN_PATH=<tenant>.tokens.json flxbl whoami --json` works.
  `flxbl login --email` is interactive-only (TTY); use the provisioned token store
  (simulates a completed login) or write one as in `_shared/seed-token.mjs`.
- The **installed npm CLI differs from workspace source** (e.g. `whoami` with a
  data-plane API key says AUTH_EXPIRED in installed 0.9.0 but returns `scoped:true`
  from `node packages/cli/bin/schemapod ...`). Prefer installed `flxbl` for the
  FLXBL/real-user flow; note discrepancies in findings, don't chase them.

## Codegen

```bash
# from <project>/, with a tenant JWT token store:
FLXBL_INSTANCE_URL=http://localhost:3001 \
FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" \
flxbl generate --output src/flxbl/_generated --json
```

Generated client imports `@flxbl-dev/client` (npm `0.6.0`; install it:
`npm install @flxbl-dev/client --cache /tmp/flxbl-showcase-npm-cache`).
Generated TS files use explicit `.js` import specifiers; Vite/tsc handle them.
Do NOT hand-edit generated files; regenerate after schema change.
`flxbl context --json` gives tenant/schema/endpoints; `flxbl schema show --format json`
is deprecated in favour of `--json`.

## Schema evolution (v1 → v2)

```bash
# edit a copy e.g. schema.v2.json (bump version e.g. 1.1.0)
FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" flxbl schema diff --json schema.v2.json
FLXBL_TOKEN_PATH="$PWD/.secrets/northwind.tokens.json" flxbl schema migrate --file schema.v2.json --yes --json
# poll: flxbl schema migration-status <migrationId> --json  until status COMPLETED
# then regenerate the client. Non-breaking changes auto-queue; wait for COMPLETED.
```
Keep the canonical `schema.json` = v2 after; save v1 as `schema.v1.json` if useful.

## App auth + client pattern (recommended)

Use same-origin `/api` via a Vite proxy (`server.proxy: {'/api': 'http://localhost:3001'}`)
and create the client with `instanceUrl: window.location.origin` (or call
`http://localhost:3001` directly — CORS allows localhost origins, verified for
:5181). Sign in with `fetch('/api/v1/auth/login', ...)`, store `access_token` in
localStorage, validate with `/api/v1/auth/me`, then:

```ts
import { createFlxblClient } from './flxbl/_generated';
const db = createFlxblClient({ instanceUrl, accessToken: jwt });
```
On 401: clear session and return to sign-in. Never put API keys in the bundle.
`FlxblClientConfig` supports `accessToken`. Keep demo accounts visible on the
login screen (both tenants) and provide "Switch workspace".

Useful data-plane calls: `db.<plural>.findMany({where, select, orderBy, orderDirection,
limit, offset, includeCount, search, first, after})`, `findById`, `create`, `update`,
`delete`, `batchCreate`, `batchUpdate`, `batchDelete`, `count`, `exists`;
`db.relationships(src,id).create('REL', targetId, {props})`, `.list('REL',{direction})`,
`.update(...)`; `client.graphql(tenantId, query, variables)`; `db.<entity>.vectorSearch(...)`.

**Field names are camelCase**; IDs are `node_…` strings (do NOT declare an `id` field).
Dynamic route paths use the **exact entity name** (e.g. `/api/v1/dynamic/WorkOrder`),
generated collections are camelCase plural (`workOrders`).
GraphQL query fields are camelCase plural (`tasks`, `workOrders`, `feedback`) and
singular (`task(id: ...)`). Use `flxbl api graphql-schema` (JWT) to inspect exact
field/argument names; GraphQL mutations are generated too.

## Playwright (automated E2E) — known-good recipe

Install in the project: `npm i -D @playwright/test@1.59.1 --cache /tmp/flxbl-showcase-npm-cache`
(no browser download). Launch the system Chrome channel:

```ts
const browser = await chromium.launch({ channel: 'chrome', headless: true });
```
This was verified to work in this environment. Headless Playwright is fine for
E2E + screenshots. Do NOT install browsers via `npx playwright install` (cache
mismatch/timeouts).

## Computer-use (CUA) — required real-user check

Read the `computer-use` skill fully via the `skill` tool BEFORE any `cua` call.
Chrome is already running (opened for this session). The lead will populate
`_shared/cua-windows.json` mapping project slug → Chrome window id; use **only**
your assigned incognito window. Use window-level API (`getWindow(id)`,
`getAccessibilityTree`, `setValue`, `invoke`, `click`, `getScreenshot`);
window-scoped keyboard is unsupported on macOS, so avoid needing to type via
app-level keyboard (sign in by `setValue` on the Email/Password fields + `invoke`
the Sign in button; your app should prefill demo credentials via a one-click
demo-account button if possible, or setValue both fields).
Do not `app.activate()` (keeps user focus undisturbed). Take a screenshot of the
working app to `<project>/screenshots/` (copy the attachment path or use
Playwright screenshots too).

## npm cache quirk

`npm install` fails with EPERM on the user's default cache. Add
`--cache /tmp/flxbl-showcase-npm-cache` (or `npm_config_cache=/tmp/flxbl-showcase-npm-cache`).
Node 24 is at `~/.nvm/versions/node/v24.24.0/bin`; default `node` is 22.22 (fine for
Vite 7/8). Do not install packages globally.

## Memory graph (findings)

- Session: `flxbl:session:2026-12-19-flxbl-showcase` (owned by lead; do not create
  or modify Session nodes). Every record you add must get
  `RECORDED_IN` this session.
- Component for your project: `showcase-<slug>` (already exists).
- WorkItem IDs: `flxbl:work:showcase-<slug>-<short-kebab>`; `kind` bug/task/follow_up;
  `status` open; `priority` P1–P3. Summary: concrete observation + repro + impact
  (not vague opinions), no secrets.
- Before adding, search existing WorkItems to avoid duplicates (`MATCH (w:WorkItem)
  WHERE toLower(w.title) CONTAINS $q OR toLower(w.summary) CONTAINS $q RETURN ... LIMIT 5`).
- Link: `MERGE (w)-[:ABOUT]->(c:Memory:Component {key:'showcase-<slug>'})` and
  `MATCH (s:Memory:Session {id:'flxbl:session:2026-12-19-flxbl-showcase'}) MERGE (w)-[:RECORDED_IN]->(s)`.
- Read back what you wrote. Also write `<project>/FINDINGS.md` with the same items
  + evidence (status code, command, screenshot path).
