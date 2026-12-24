# FLXBL Capability Map — independent probe (2026-12-19)

> **Historical build record — 19 Dec 2026.** Written before the 24 Dec 2026 relaunch pass: the
> `@flxbl-dev/*` package names, localhost-only hub and audit findings reflect that moment. The
> current front page is [`../README.md`](../README.md); the relaunch record is
> [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md). Findings here are the December audit record —
> several were addressed in the relaunch hardening sprint tracked in the private monolith repo.

Scope: cross-cutting capabilities of local FLXBL (`localhost:3001`, admin UI `:5173`, MailDev `:1080`) validated on probe tenant **Probe Alpha** (schema `Showcase Capability Probe`, evolved v1.0.0 → v1.3.0) and foreign tenant **Lead CLI Probe** (read-only JWT + 2 deleted scratch nodes). Detailed evidence: [FINDINGS-probe.md](./FINDINGS-probe.md); raw evidence `probe/evidence/`; repro scripts `probe/scripts/`.

**Status legend:** ✅ VERIFIED (works as documented) · ⚠️ PARTIAL (works with caveat/gap) · ❌ FAILED (confirmed defect/mismatch) · ❓ UNVERIFIED (not tested / blocked)
**Finding IDs** (F-xx) link to `FINDINGS-probe.md`; memory IDs are `flxbl:work:showcase-probe-*`.

## 1. Feature inventory

### Tenant isolation

| Capability | Status | Evidence / notes |
|---|---|---|
| Cross-tenant GET by id (Task/Workspace/Note) → 404 | ✅ | `isolation.json` T02/T07/T08; foreign JWT = Lead CLI Probe, ids from Alpha |
| Cross-tenant PUT/PATCH/DELETE by id → 404, no mutation | ✅ | T03–T09 (target unchanged / still present after attempts) |
| Cross-tenant query: `where.id`, `where.tenantId`, `$or` tenantId, top-level tenantId | ✅ | T13–T17: 0 rows for all; top-level tenantId → 400 whitelist |
| `X-Tenant-Id` header / `?tenantId=` override on GET list & by-id | ✅ | T05/T06/T11/T12/T19/T20: ignored; only caller-tenant rows |
| GraphQL wrong tenant path (B token on A path, A token on B path) | ✅ | 404 "Schema not found" (T31/T32); own-path `task(alphaId)` → null (T33) |
| GraphQL nested traversal crossing tenants | ✅ (indirect) | 404 on foreign path; relationship creation across tenants blocked both directions with scratch nodes (`cross-tenant-rel.json` X04–X10); no cross-tenant edge can exist |
| Relationship list/create/update/delete with cross-tenant source/target | ✅ (isolation) / ⚠️ error shapes | 404 for list/create/by-id; 422 "Source node not found" for PATCH/DELETE by targetId (F-18); no edge created, both directions with real nodes on each side |
| Batch update/delete with foreign ids | ✅ (no mutation) / ⚠️ shape | T28–T30: no change; response HTTP 200 `failureCount:1`, `failed:[]` (F-17) |
| Search & vector cross-tenant | ✅ | T34/T37 (search 0), T36 (vector on entity absent from B schema → 404); vector `where.tenantId` → 400 unknown field |
| Control-plane cross-tenant (schema GET/PUT, openapi, user roles, specs) | ✅ / ⚠️ | 404 (T38–T40, T42); migration status → 200 `null` (F-18); key revoke → 422 (F-18) |
| `tenantId` present in entity/relationship responses | ✅ expected | system props `tenantId, labels, entityType, createdAt, updatedAt`; values always caller's tenant; filterable in `/query` where but ANDed with credential tenant; no leak |
| Data-plane key (alpha) used on foreign GraphQL path | ✅ | 404 "Schema not found" (`graphql-rel-perm2.json` P06) |

### RBAC, invites, API keys

| Capability | Status | Evidence / notes |
|---|---|---|
| Viewer role: entity/relationship read only | ✅ | R01–R10, R11–R16: reads 200; writes 403 explicit; GraphQL mutation FORBIDDEN |
| Editor role: create/update, not delete | ✅ | R18–R23: create 201, patch 200, delete 403, rel create 201, GraphQL create 200 |
| Zero-role user | ✅ | R27–R31: all dynamic 403/FORBIDDEN; /auth/me 200 |
| Admin-only users/roles/invite endpoints | ✅ | R12/R16/R26/E05: 403 "Tenant owner or admin authority is required" |
| Tenant-admin authority on schema / identity config / webhook writes / audit logs | ❌ | **F-04**: Viewer got 200 on PUT schema, PUT identity/config, 201 webhook + secret, rotate 200, delete 204; GET audit-logs 200 |
| Invite → accept → login (non-test env) | ❌ | **F-07**: invited user isActivated=false; invite email says "log in" but has no temp password/activation; reset→login 401; only resend-activation→activate→login works |
| Invite with role names from docs ("Viewer"/"Editor") | ❌ | **F-08**: only Admin role exists; invite 201 but zero roles assigned silently; all data 403 |
| Role CRUD + permission discovery | ✅ | roles POST/GET 201/200 (`rbac-setup.json`), GET /roles/permissions/available lists 20 permissions |
| API key scoped read-only (`entity:Task:read`) REST + GraphQL root | ✅ | K20–K26, K28–K32; other entity 403; create/patch/delete 403; control-plane GET/POST 403 |
| Scoped `entity:Task:read,create`; `entity:Task:*`; `entity:*:read`; `*`; relationship scopes | ✅ | K04/K07/K08/K33–K36/K41/K47–K49; wildcard data-plane 200, control-plane 403 (WK) |
| Relationship scopes keyed by RELATIONSHIP name (not source entity) | ✅ | `relationship:HAS_TASK:create` 201 K41; `relationship:Workspace:read` rejected 400 K14; `relationship:HAS_TASK:read` list allowed once throttle cleared (see note) |
| Empty-scope key (`scopes:[]`) | ❌ docs/design | **F-09**: data-plane 403 but 12 control-plane GETs incl. `/users`, `/audit-logs`, `/keys` → 200; DTO + UI say "no access". Scoped/`*` keys correctly 403. |
| Revoked key / expired key | ✅ | K50 expired 401; K51–K52 revoke 204 then 401 |
| API key control-plane gates (scoped, `*`, writes) | ✅ | K30–K32, WK02–WK05: 403; writes 403 "API keys cannot modify control-plane resources" |
| API key scopes on GraphQL **nested** reads | ❌ | **F-02**: `entity:Workspace:read` key reads nested Tasks + Notes |
| API key scopes on GraphQL relationship mutations | ❌ | **F-03**: uses source-entity permission (`entity:Workspace:create` creates via GQL, REST 403; `relationship:HAS_TASK:create` only REST works) |
| API-key creation by non-admin within own permissions | ✅ / ⚠️ | Viewer POST /keys read scope 201, write scope 403 SCOPE_EXCEEDS_PERMISSIONS (R14/R15); can also mint empty-scope key |
| `entity:*:*` creation by Admin | ⚠️ docs | **F-16**: 403 despite DTO/error text; requires literal wildcard permission/`*`; behaviour matches e2e test |
| API key wildcard `*` vs `entity:*:*` | ⚠️ | `*` works; `entity:*:*` not obtainable by default Admin (F-16) |

### Schema evolution

| Capability | Status | Evidence / notes |
|---|---|---|
| Non-breaking add field / new entity auto-queues and completes | ✅ | v1.0.0→1.1.0: diff clean, PENDING→IN_PROGRESS→COMPLETED 0.25 s, 8/8 nodes; old→SUPERSEDED; schema v1.1.0 ACTIVE (`schema-evolution.json` S01–S09) |
| Old data preserved; new field usable on old records | ✅ | 8 Task records intact; reviewNote present (default ""), PATCH/query by reviewNote works (S06–S08) |
| New entity with VECTOR(8) usable | ✅ | ProbeDoc create 201 (S09) |
| Breaking change detected, does not auto-apply | ✅ | v1.2.0 removing Task.estimateHours: diff lists FIELD_REMOVED breakingChange; `schema migrate` without `--yes` exit 7; schema stays PENDING_MIGRATION, v1.1.0 ACTIVE (S10–S12) |
| Tenant stays available while breaking change awaits confirmation | ❌ | **F-05**: all Dynamic REST + GraphQL → 503 "Schema migration is pending confirmation" until execute; unbounded |
| Confirming breaking change via `flxbl schema migrate --yes` | ❌ | **F-06**: re-run fails 500 "Migration … is pending tenant confirmation"; only raw `POST /schemas/migrations/:id/execute` (202) works |
| Breaking migration completes; data preserved | ✅ | after execute: COMPLETED 100%, v1.2.0 ACTIVE, 8 Task nodes preserved, estimateHours removed, other fields incl. reviewNote intact, removed-field filter → 422 (`schema-recover.json` R10–R15) |
| Migration status/progress via API + CLI; list migrations/versions | ✅ | `GET /schemas/migrations/:id/status`, `/progress`, CLI `schema migration-status`, `schema versions`, `schema diff` |
| Draft/inactive version visibility | ✅ | PENDING v1.2.0 in `GET /schemas` but not active; old active stays ACTIVE (`schema-evolution.json` S11–S12) |
| Migration failure/retry, activation race, unique constraints | ❓ | Not safely inducible; no schema-level unique-constraint option found in DTO/examples; no rollback test |
| Schema templates | ⚠️ | `GET /schema-templates` lists 5 templates (200); applying via CLI/UI not tested |
| Schema edits authorised | ❌ | **F-04**: Viewer can PUT /schemas/:id and (same guard stack) version/migrate/activate/delete endpoints |

### Query engine

| Capability | Status | Evidence / notes |
|---|---|---|
| Filter operators `$eq/$neq/$in/$notIn/$contains/$startsWith/$endsWith/$gt/$gte/$lt/$lte/$isNull/$and/$or` + nested | ✅ | 62-case suite `query.json` Q01–Q20, Q29–Q31; expected counts/rows verified |
| Invalid filter field / invalid operator / empty where | ✅ | unknown field 422 naming field; `$regex` 400 INVALID_QUERY_OPERATOR; empty where = all rows (Q21/Q25/Q29) |
| Invalid operand types / malformed operators | ❌ | **F-11**: scalar mismatches → 200 `data:[]`; `$isNull:"yes"` truthy; `$in` non-array & `$contains` number → 500 DATA_PLANE_ERROR w/ Cypher; vector string element → 500; unknown `orderBy` silently ignored |
| Sorting ASC/DESC, multi-field? | ✅ / ⚠️ | `orderBy` single field works; null placement ASC nulls last / DESC nulls first (Neo4j default; not documented); comma string/array rejected (404/400); unknown field ignored (F-11) |
| offset/limit bounds (0, 1001, negative) | ✅ | limit 0 → empty; −1 → 400; 1001 → 400 max 1000; offset −1 → 400; offset+limit correct (Q41–Q45) |
| Cursor pagination first/after, last/before, pageInfo, includeCount, precedence, bounds | ✅ | `cursor.json` C01–C15: forward/backward walks correct, pageInfo flags/cursors, totalCount 6, first 101/0 → 400, after-without-first 400, first+last 400, invalid cursor 400, cursor args take precedence over limit/offset |
| `includeCount` in offset envelope & cursor envelope | ✅ | Q46/Q47, C04/C07; absent without flag |
| Full-text `search` (token semantics, ranking, empty, combined with where) | ✅ | `apple`→1, `QA1`→6 ranked, `banana`→1, `ban`→0 (token not substring); non-searchable enum `high`→0; empty search→all; search+where combines correctly; Note/Workspace search works (Q50–Q57, query2 X1–X4) |
| `select` (REST /query) | ❌ | **F-10**: ignored, all fields returned; unknown select fields allowed; vector-search select works (V03) |
| `traverse` (filter semantics, multi-hop, where on target, direction) | ✅ | Q58–Q62: matches primary Workspace; target where filters source; `in` direction works; invalid rel 404; bad direction 400. Returns primary entities only (matches e2e) |
| GraphQL filters / order / limit / offset / count / aggregate / search / connections / nested traversal | ✅ (with caveat) | G01–G16, G22–G23: where equals/not/contains/startsWith/in/isNull, numeric/datetime, AND/OR, enum equality, aggregate `_sum/_avg/_min/_max/count`, connection first/after totalCount, search+where, nested works. Caveat: **enum filters only equality** (`{not:low}`/object unsupported) — parity gap vs REST; not filed |
| GraphQL error codes/stacks | ❌ | **F-13**: client validation errors → INTERNAL_SERVER_ERROR + extensions.stack (dev, absolute paths) |
| Query complexity/depth limits, full GraphQL `_some/_none/_every` matrix | ❓ | Not probed beyond basic; limit bounds verified |

### Vector search

| Capability | Status | Evidence / notes |
|---|---|---|
| REST vector-search: topK, scores descending, topK default/max, dimension mismatch, non-vector/missing/unknown field, unknown entity | ✅ | V01–V12: cosine score 1.0/0.997/0.5; topK 0/−1/101 → 400; dim mismatch 400 friendly; missing vector/field 400; label 400; unknown field 400; unknown entity 404 |
| REST vector `where` + `select` | ✅ | V02/V03: category filter; select omitted fields; score preserved; `where.tenantId` rejected 400 (inconsistent with /query, safe) |
| REST vector type validation (string element) | ❌ | **F-11**: 500 DATA_PLANE_ERROR (V13) |
| GraphQL `probeDocVectorSearch` valid path (scores, where, select) | ✅ | V18–V20: matches REST |
| GraphQL vector validation (dims/non-vector/topK>100) | ❌ | **F-12**: raw Neo4j errors + stack; topK 101 accepted; no REST-equivalent validation |
| Vector-search API-key scope check | ✅ | V16/V17: taskRead → 403; entity:*:read → 200 |

### Files

| Capability | Status | Evidence / notes |
|---|---|---|
| upload-url → PUT → confirm → metadata/list → download-url → GET → delete → 404 | ✅ | `files-webhooks.json` W01–W11, end-to-end on MinIO; field is `fileId`; confirm size = actual; content round-trip exact |
| Viewer read/download tenant files | ⚠️ policy | W08/W09: any tenant member can fetch metadata/download-url for admin-uploaded file — tenant-wide file access, not tenant-isolation break. Not filed |
| File auth isolation cross-tenant | ❓ | Not tested with foreign JWT |

### Webhooks

| Capability | Status | Evidence / notes |
|---|---|---|
| Local/private target rejected (SSRF guard) | ✅ | W12–W14: `http://127.0.0.1`, `https://localhost`, `http://localhost` → 400 "must be an HTTPS URL with a valid public TLD" (ALLOW_INSECURE… not enabled) |
| Create/list/get/rotate/delete (admin) | ⚠️ | CRUD shape exercised via Viewer (F-04): 201 includes secret; list/get include secret; rotate 200; delete 204; PATCH with `{name}` rejected (wrong DTO field, not bug). Admin CRUD equivalent not re-run |
| Delivery, signature verification, retries on failing target | ❓ | Blocked: only HTTPS public targets accepted; instructions said avoid external URLs, so no delivery attempted. Not verified |
| Webhook auth (tenant admin) | ❌ | **F-04**: Viewer creates/reads secret/rotates/deletes webhook (exfil path) |

### Identity

| Capability | Status | Evidence / notes |
|---|---|---|
| Identity entity schema (`isIdentity`, `identifierField`, PASSWORD) via additive migration | ✅ | schema v1.3.0; migration COMPLETED; `identity.json` I01+ |
| register → MailDev verification email → verify → login → me → refresh → logout | ✅ | I01–I06, I08, I14–I15; login before verify 403 ACCOUNT_NOT_VERIFIED; wrong token 400; duplicate 409; wrong password 401 |
| Refresh rotation & logout revocation | ✅ | I08 new access + rotated refresh; I15 refresh after logout 401. Access token remains valid until 15-min expiry after logout — **documented** ("revokes the refresh token"), not a bug (I16) |
| End-user token cross-tenant /me & refresh | ✅ | I07/I09: 401 |
| End-user token on Dynamic REST & GraphQL | ✅ (documented gap) | I10–I13: 401 "Authentication required" on REST GET/query, GraphQL, /auth/me. Known limitation: identity end-users cannot use Dynamic APIs; note only |
| Admin identity config GET/PUT | ✅ / ❌ auth | GET/PUT work for admin; Viewer can PUT (F-04). GET lazily creates default config row (`id:""` first call) — minor observation |
| PASSWORD redaction on identity reads | ❌ | **F-01**: POST /query leaks bcrypt hash; GET list/by-id/PATCH and GraphQL redact. `/identity/me` redacts |
| Identity `_isVerified` filter via `/query` | ⚠️ known | 422 "Field '_isVerified' not found" — validation rejects system field (existing `identity-metrics-aggregate`); `_isVerified` is returned in data though |

### CLI / DX / docs

| Capability | Status | Evidence / notes |
|---|---|---|
| Installed `flxbl` 0.9.0 with `FLXBL_*` + token store: whoami JWT, context (--full/--section), schema show/versions/diff, generate, graphql, api spec/graphql-schema, entity list, doctor | ✅ | `evidence/cli-suite-transcript.md`: whoami exit 0; context full payload; generate 8 files; graphql 200; api spec valid; doctor ok; exit codes 2/3/4 |
| Schema migrate additive / breaking / migration-status, diff | ✅ / ❌ | works additive; breaking confirmation F-06; v1.1→1.3 applied via CLI + manual execute for v1.2 |
| `whoami` with data-plane API key | ⚠️ existing drift | Installed 0.9.0 → exit 4 AUTH_EXPIRED; workspace source → `{method:"api_key",scoped:true}`. Existing `showcase-cli-env-publish-drift`/`packages-scoped-key-whoami` |
| `FLXBL_*` vs `SCHEMAPOD_*` env | ⚠️ existing drift | Installed honours FLXBL_*; `node packages/cli/bin/schemapod` reads SCHEMAPOD_* only (`FLXBL_API_KEY` alone → exit 3 AUTH_REQUIRED). Existing `showcase-cli-env-publish-drift` |
| API-key-only graphql / generate / doctor | ⚠️ existing | graphql needs `-t`; without → generic 403 "Insufficient permissions"; generate fails even with -t; doctor schema-checks fail exit 1. Existing `showcase-cli-api-key-control-plane` |
| `login --api-key` validation | ❌ | **F-14**: bogus key + unreachable host exits 0 "Authenticated via API key" |
| `login --email` non-TTY | ✅ | exit 2 "requires an interactive TTY" (documented TTY-only friction) |
| `flxbl data … --format json` | ❌ docs | **F-15**: deprecated warning + table on stdout; `--json` works |
| `schema show --format json` deprecation | ✅ docs friction | emits valid pretty JSON + stderr warning, exit 0; docs already mark `--format json` deprecated in favour of `--json` |
| Help/exit codes | ✅ | unknown command exit 2; auth required 3; expired 4; breaking change 7 |
| API-key `whoami` / `login --api-key` coherence | ❌ | F-14 + existing drift; see FINDINGS |

### GraphQL / OpenAPI contract

| Capability | Status | Evidence / notes |
|---|---|---|
| GraphQL introspection + generated queries/mutations | ✅ | `graphql.json` G16, G22–G27, `graphql-mut.json` M01–M04; SDL fetch (31 KB → 40 KB after entity additions) |
| GraphQL tenant mismatch → 404; wrong id → null | ✅ | T31–T34, G23 |
| GraphQL error shape (codes, stack) | ❌ | **F-13**; errors HTTP 200 with `message/locations/extensions`; `INTERNAL_SERVER_ERROR` + stack for client errors |
| GraphQL nested scope/relationship authorization | ❌ | **F-02**, **F-03** |
| OpenAPI JSON served (`/schemas/:id/openapi.json`, `flxbl api spec --json`) | ✅ | 200 valid spec; not exhaustively diffed against live errors |
| Cursor envelope documented vs actual | ✅ | matches: cursor `{edges,pageInfo,totalCount}`; offset `{data,totalCount}`; REST GET list is raw array |
| GraphQL enum operator parity | ⚠️ | only equality for enums (REST has `$neq/$in/$notIn`); improvement note |
| REST↔GraphQL vector validation parity | ❌ | **F-12** |

### Admin UI (Playwright headless, chrome channel)

| Capability | Status | Evidence / notes |
|---|---|---|
| Login page + sign in as tenant admin | ✅ | landing screenshot `ui-01-landing.png`, dashboard `ui-02-dashboard.png`; no console errors |
| Dashboard (schema state, telemetry, identity metrics) | ✅ | metrics card correct: 1 Total / 1 Verified / 0 Unverified / 1 This Week / 100% (`ui-identity-card.png`); sidebar nav works |
| Schemas page (versions, statuses, counts) | ✅ | `/schemas`: 4 versions, v1.3.0 ACTIVE, others SUPERSEDED, entity/relationship counts, Import/Create buttons |
| Data Explorer (entity sidebar → Task records table, search/sort/pagination) | ✅ | `/data` → Task: 8 records incl. reviewNote; `ui-data-explorer-task.png`; own layout without global nav (design) |
| API Keys page + Create API Key dialog | ✅ | dialog: name/prefix/permissions matrix/expiry; created `ui-probe-key` (0 scopes) via UI → row appears; no failed responses; UI copy "no scopes → no access" contradicts F-09 |
| Webhooks / Audit Log / Users / Roles / Profile / Settings / Billing pages | ✅ | all render; audit shows Member events; 4 users; 3 roles; screenshots `ui-route-*.png`; no failed API calls. Billing showed "Projects 4 of 1 used" on trial (observed, not investigated) |
| Dev console warnings | ⚠️ | `/api-keys`: repeated React dev warning "A props object containing a 'key' prop is being spread into JSX…"; no user-facing error. Not filed |
| Invite via UI, schema edit/migration UI, webhook create form, billing upgrade | ❓ | Not exercised in UI (API already covered; billing external) |

### Docs / skill references

| Capability | Status | Evidence / notes |
|---|---|---|
| `flxbl` skill CLI reference accuracy | ❌ | F-15 (`data --format json`), F-16 (wildcard scope), existing CLI env drift/F-14; rest (context/schema/data/entity/relationship/graphql/api/auth resolution) largely matches installed CLI |
| `_shared/README`/PLAN statements | ⚠️ | "invite a Viewer/Editor user" fails unless roles created + activation discovered (F-07/F-08); "empty scopes → no permissions" (F-09); "GraphQL nested parity" not stated but implied |
| OpenAPI description accuracy (wildcard scopes; empty scopes) | ❌ | F-16, F-09 |

## 2. Errors & frictions (quick list for report)

**Confirmed defects (memory WorkItems):**
1. **F-01/P1** POST `/dynamic/Member/query` returns bcrypt `password` hash to `entity:read` (Viewer too).
2. **F-02/P1** GraphQL nested fields ignore API-key entity scopes (`entity:Workspace:read` reads Tasks/Notes).
3. **F-03/P1** GraphQL relationship mutations use source-entity permission (`entity:Workspace:create`) while REST uses `relationship:HAS_TASK:create`.
4. **F-04/P1** Read-only Viewer can PUT schema, PUT identity config (auth policy), create/read-secret/rotate/delete webhooks; read audit logs.
5. **F-05/P1** Unconfirmed breaking migration → whole tenant Dynamic REST+GraphQL 503 until executed.
6. **F-06/P2** `schema migrate --yes` retry after no-`--yes` → 500 "pending tenant confirmation"; only raw execute endpoint recovers.
7. **F-07/P2** Invited users cannot log in (isActivated=false, no temp password/activation in email; reset→401); resend-activation→activate→login is the hidden path.
8. **F-08/P2** Invite roles `["Viewer"]` → 201, zero roles assigned (Viewer/Editor not seeded) → silent 403s.
9. **F-09/P2** Empty-scope API key reads `/users`, `/audit-logs`, `/keys`, `/identity/config` etc. though DTO/UI say "no access".
10. **F-10/P2** REST `/query` ignores `select` (all fields, incl. password hash), unknown select fields accepted.
11. **F-11/P2** Filter type mismatches → 200 empty; `$isNull:"yes"` truthy; `$in` non-array / `$contains` number → 500 with Cypher text; vector string element 500; unknown `orderBy` ignored.
12. **F-12/P2** GraphQL vector search skips REST validation → raw Neo4j errors + topK 101 accepted.
13. **F-13/P3** GraphQL client-validation errors → INTERNAL_SERVER_ERROR + `extensions.stack` (absolute server paths).
14. **F-14/P2** Installed `flxbl login --api-key <bogus>` (even unreachable host) exits 0 "Authenticated".
15. **F-15/P3** Skill docs `flxbl data … --format json` prints a table, not JSON.
16. **F-16/P3** `entity:*:*` rejected for Admin (403) despite DTO/error text saying four per-op wildcard perms suffice.
17. **F-17/P3** Batch update/delete → HTTP 200, `failureCount:1`, `failed:[]`, no reasons (also cross-tenant attempts).
18. **F-18/P3** Cross-tenant non-404 shapes: rel PATCH/DELETE by targetId 422, migration status 200 null, key revoke 422.
19. **F-19/P3** PATCH relationship by targetId with missing body → 500 instead of 400.

**Frictions / lower-severity observations (not new WorkItems):**
- API-key-only CLI: generic "Insufficient permissions. Check your API key scope." for `graphql` without `-t`; `generate` impossible with API key; `doctor` schema-checks fail (existing `showcase-cli-api-key-control-plane`).
- Installed CLI 0.9.0 vs workspace source drift: `whoami` API key AUTH_EXPIRED vs `scoped:true`; `FLXBL_*` vs `SCHEMAPOD_*` (existing `showcase-cli-env-publish-drift`).
- GraphQL enum filters equality-only vs REST operators; `_isVerified` cannot be filtered via `/query` (422) though returned in data (existing `identity-metrics-aggregate`); vector `where` rejects `tenantId` while `/query` accepts it (inconsistent, safe); `orderBy` bad/injection returns 404/ignored rather than 422.
- End-user tokens rejected by Dynamic REST/GraphQL (401) — known/documented gap; logout leaves access token valid until 15-min expiry (documented refresh-only).
- Identity config GET lazily creates default row (`id:""` first call).
- Viewer/tenant members can read all tenant files and download URLs; audit logs readable by any member (part of F-04 cluster).
- Admin UI dev-only React key-prop console warning on `/api-keys`; billing shows "Projects 4 of 1 used" on trial (unexplored).
- Register IP throttle 5/hour caused multi-agent contention (lead's `showcase-register-throttle-ux`); retryAfter 60 misreports 1h window.
- Webhook local delivery untestable because SSRF guard correctly requires public HTTPS and ALLOW_INSECURE_WEBHOOK_TARGETS is off.

## 3. Coverage limits (what this probe did NOT establish)

- No changes to or review of showcase app tenants; cross-tenant checks used only Lead CLI Probe + Alpha.
- Webhook delivery/signature/retry/rotation effects not verified (no allowed local target; external URLs avoided).
- Migration failure/retry, activation race, queue pause/resume, unique constraints, rollback not tested.
- GraphQL `_some/_none/_every` full matrix, query complexity/depth limits only lightly touched.
- OpenAPI spec↔live error exhaustive diff, production build, OAuth/Paddle/billing not tested.
- CUA Chrome window not used; admin UI tested via Playwright headless (chrome channel), per lead coordination.
- UI interactions limited to login, page walk, Data Explorer Task load, API-key create; invite/schema-edit via UI not exercised.
