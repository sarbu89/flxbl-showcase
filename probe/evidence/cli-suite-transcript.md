# CLI probe transcript (installed flxbl 0.9.0 vs workspace source) — secrets redacted

Env for installed CLI: `FLXBL_INSTANCE_URL=http://localhost:3001`, `FLXBL_TOKEN_PATH=…/alpha.tokens.json`, `FLXBL_API_KEY` unset unless noted. Probe Alpha JWT token store.
Node v22.22.0. `flxbl --version` → 0.9.0; `node packages/cli/bin/schemapod --version` → 0.9.0.

| # | command (abridged) | exit | observed (redacted) |
|---|---|---|---|
| A | `flxbl whoami --json` (JWT) | 0 | `{"email":"showcase.probe.alpha@example.com","userId":"…","tenantId":"…","tenantName":"Probe Alpha Labs","instanceUrl":"http://localhost:3001","method":"jwt"}` |
| B | `env -u FLXBL_TOKEN_PATH FLXBL_API_KEY=<key> flxbl whoami --json` | 4 | `{"error":true,"code":"AUTH_EXPIRED","message":"Credentials are invalid or expired. Run \`flxbl login\` or regenerate your API key."}` |
| C | `SCHEMAPOD_INSTANCE_URL=… SCHEMAPOD_TOKEN_PATH=… node packages/cli/bin/schemapod whoami --json` | 0 | `{"authenticated":true,...,"method":"jwt","scoped":false,...}` |
| D | `env -u FLXBL_TOKEN_PATH FLXBL_API_KEY=<key> SCHEMAPOD_INSTANCE_URL=… node packages/cli/bin/schemapod whoami --json` | 3 | `AUTH_REQUIRED` "…set the SCHEMAPOD_API_KEY environment variable." (workspace ignores FLXBL_API_KEY) |
| E | `SCHEMAPOD_INSTANCE_URL=… SCHEMAPOD_API_KEY=<key> SCHEMAPOD_TOKEN_PATH=<nonexistent> node packages/cli/bin/schemapod whoami --json` | 0 | `{"authenticated":true,...,"method":"api_key","scoped":true,"apiKeyPrefix":"schemapod_82818df5"}` |
| F | `flxbl context --json` | 0 | full tenant/schema/entities/relationships payload; `schemaStatus: ACTIVE` |
| G | `flxbl schema show --format json` | 0 | stderr `warn  --format json is deprecated; use --json instead`; stdout pretty JSON; exit 0 |
| H | `flxbl schema show --json` | 0 | compact JSON schema |
| I | `flxbl schema versions --json` | 0 | `{"count":1,"versions":[{"id":"…","version":"1.0.0","status":"ACTIVE",...}]}` |
| J | `flxbl definitely-not-a-command` | 2 | `error: unknown command 'definitely-not-a-command'` (printed twice) |
| K | `flxbl whoami --json` with missing token store | 3 | `{"error":true,"code":"AUTH_REQUIRED","message":"Not authenticated. Run \`flxbl login\` or set FLXBL_API_KEY."}` |
| L | `flxbl login --email </dev/null` (non-TTY) | 2 | `error --email requires an interactive TTY. Use --api-key for non-interactive auth.` |
| M | `flxbl login --api-key <real data-plane key>` | 0 | `ok    Authenticated via API key to http://localhost:3001` / "API key auth is stateless — no token stored." |
| P | **`flxbl login --api-key schemapod_totally_bogus_key_value`** | **0** | **same success output** (no validation) — F-14 |
| P2 | **`flxbl login --api-key schemapod_bogus --instance http://localhost:1`** | **0** | **`ok    Authenticated via API key to http://localhost:1`** — F-14 |
| Q | `flxbl generate --output /tmp/… --json` (JWT) | 0 | `{"schemaVersion":"1.0.0","outputDir":"…","format":"interface","entityCount":3,"relationshipCount":2,"files":["entities.ts","create-dtos.ts","enums.ts","relationships.ts","query-types.ts","client.ts","index.ts","_metadata.json"]}` |
| R | `env -u FLXBL_TOKEN_PATH FLXBL_API_KEY=<key> flxbl generate --output … --json` | 1 | `{"error":true,"code":"API_ERROR","message":"Insufficient permissions. Check your API key scope.","exitCode":1}` |
| S | `env -u FLXBL_TOKEN_PATH FLXBL_API_KEY=<key> flxbl -t <tenantId> generate … --json` | 1 | same `API_ERROR` (tenant flag does not help generate) |
| T | `flxbl graphql 'query { tasks(where:…){ title priority } }' --json` (JWT) | 0 | `{"data":{"tasks":[{"title":"QA1 alpha apple task","priority":"high"}]}}` |
| U | API key only `flxbl graphql 'query { tasks(limit:1){ title } }' --json` | 1 | `{"error":true,"code":"API_ERROR","message":"Insufficient permissions. Check your API key scope."}` |
| V | API key only `flxbl -t <tenantId> graphql '…' --json` | 0 | `{"data":{"tasks":[{"title":"QA1 alpha apple task"}]}}` (needs -t) |
| W | API key only `flxbl entity list Task --limit 1 --json` | 0 | `{"entity":"Task","items":[…],"count":6,"returned":1}` |
| X | API key only `flxbl data Task --limit 1 --format json` | 0 | stderr `warn  --format json is deprecated; use --json instead`; stdout box-drawing **table** ("…Querying Task… 1 of 6 records") — **F-15** |
| X2 | `flxbl data Task --limit 1 --json` | 0 | JSON `{"entity":"Task","items":[…],"count":6,"returned":1}` |
| Y | `flxbl doctor --json` (JWT) | 0 | `ok:true`, checks cli-version/node/config(warn)/instance/auth/active-schema/openapi… |
| Z | API key only `flxbl doctor --json` | 1 | auth ok, `schema-checks` fail "Insufficient permissions. Check your API key scope." |
| AA | `flxbl api spec --json` (JWT) | 0 | valid OpenAPI JSON (`openapi: 3.0.0`) |
| AB | API key + `-t` `flxbl api graphql-schema` | 0 | SDL printed |
| AC | `flxbl schema diff /tmp/…/schema.json --json` | 0 | `{"file":…,"remote":{"version":"1.0.0"},"added":[],"removed":[],"changed":[],"breakingChanges":[],"hasChanges":false}` |
| AD | `flxbl schema migrate --file schema.v2.json --yes --json` (additive) | 0 | `{"schemaId":"…","version":"1.1.0","migrationId":"…","status":"PENDING","schemaStatus":"MIGRATING","breakingChanges":[],"executed":false}`; poll → COMPLETED |
| AE | `flxbl schema migrate --file schema.v3-breaking.json --json` (no --yes) | 7 | `BREAKING_CHANGE` "Breaking changes detected. Review and re-run with --yes to accept." details {version 1.2.0, migrationId, schemaStatus PENDING_MIGRATION, breakingChanges [field_removed Task.estimateHours]} — leaves tenant 503 (F-05) |
| AF | rerun `… --yes --json` | 1 | `SERVER_ERROR` / `MIGRATION_FAILED`: "Migration '4365898f-…' is pending tenant confirmation for schema 'aa79c85e-…'"; CLI wrapper says Migration 'unknown' failed — F-06 |
| AG | `flxbl schema migration-status <id> --json` | 0 | status object (`COMPLETED`, progress 100, processedNodes, totalNodes, operations) |

Additional observed CLI/package drift (not re-filed; matches existing WorkItems):
- Installed 0.9.0 uses `FLXBL_INSTANCE_URL`/`FLXBL_API_KEY`/`FLXBL_TOKEN_PATH`; monorepo `packages/cli/bin/schemapod` 0.9.0 uses `SCHEMAPOD_*` only.
- Installed `whoami` with data-plane API key → exit 4 AUTH_EXPIRED; workspace source → `scoped:true` exit 0.
