# FLXBL Capability Probe — Findings (adversarial QA)

> **Historical build record — 19 Dec 2026.** Written before the 24 Dec 2026 relaunch pass: the
> `@flxbl-dev/*` package names, localhost-only hub and audit findings reflect that moment. The
> current front page is [`../README.md`](../README.md); the relaunch record is
> [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md). Findings here are the December audit record —
> several were addressed in the relaunch hardening sprint tracked in the private monolith repo.

Session: 2026-12-19 (Europe/Amsterdam) · Agent: **probe** (capability probe / adversarial QA)
Scope: independent cross-cutting validation of the local FLXBL stack (`http://localhost:3001`, admin UI `http://localhost:5173`, MailDev `localhost:1080`), on the probe-owned tenant **Probe Alpha** (`showcase.probe.alpha@example.com`), the lead-owned foreign tenant **Lead CLI Probe** (JWT only, read-only except two scratch nodes for the cross-tenant relationship test, since deleted), and MailDev.
Repo under test: `~/Developer/flxbl-monolith` (read-only; no edits). Probe scratch: `probe/`.
Evidence bundle: `probe/evidence/` (JSON per suite, screenshots, logs). Scripts: `probe/scripts/` (they read creds from secrets; no secrets embedded). No tokens, keys or password hashes are reproduced in this document.

**19 genuine findings** (5 × P1, 8 × P2, 6 × P3). Each has a memory WorkItem `flxbl:work:showcase-probe-<short>` (kind `bug`, status `open`, `ABOUT` a Component, `RECORDED_IN` `flxbl:session:2026-12-19-flxbl-showcase`), read back: 19 WorkItems, 19 `ABOUT` edges, 19 `RECORDED_IN` edges.

## Finding index

| ID | Sev | Area / Component | Memory WorkItem | Title | Confidence |
|----|-----|------------------|-----------------|-------|------------|
| F-01 | **P1** | security | `flxbl:work:showcase-probe-query-password-hash-leak` | POST `/dynamic/:entity/query` leaks identity PASSWORD hashes to `entity:read` principals | Confirmed |
| F-02 | **P1** | security | `flxbl:work:showcase-probe-graphql-nested-scope-bypass` | GraphQL nested relationship fields bypass API-key entity scopes | Confirmed |
| F-03 | **P1** | security | `flxbl:work:showcase-probe-graphql-relationship-scope-mismatch` | GraphQL relationship mutations check source-entity permission, not the relationship scope REST uses | Confirmed |
| F-04 | **P1** | security | `flxbl:work:showcase-probe-viewer-control-plane-writes` | Read-only Viewer can mutate schema, identity auth config and webhooks (no tenant-admin authority) | Confirmed |
| F-05 | **P1** | schema-validation | `flxbl:work:showcase-probe-breaking-migration-locks-tenant` | Pending unconfirmed breaking migration makes the whole tenant Dynamic API return 503 indefinitely | Confirmed |
| F-06 | P2 | cli-dx | `flxbl:work:showcase-probe-migrate-yes-retry-broken` | Re-running `schema migrate --yes` after an unconfirmed breaking change fails; only raw API execute recovers | Confirmed |
| F-07 | P2 | security (auth) | `flxbl:work:showcase-probe-invite-activation-broken` | Invited tenant users cannot log in; invite email omits temp password and activation step | Confirmed |
| F-08 | P2 | security (rbac) | `flxbl:work:showcase-probe-invite-unknown-roles-silent` | Invite accepts unknown role names and silently assigns no roles (Viewer/Editor not seeded) | Confirmed |
| F-09 | P2 | security | `flxbl:work:showcase-probe-empty-scope-key-control-plane-reads` | Empty-scope API key can read control-plane resources, contradicting "no access" docs/UI | Confirmed |
| F-10 | P2 | query-engine | `flxbl:work:showcase-probe-query-select-ignored` | REST POST `/query` ignores `select` and returns all fields | Confirmed |
| F-11 | P2 | query-engine | `flxbl:work:showcase-probe-query-input-validation-gaps` | Filter/vector validation gaps: scalar mismatches return empty 200s; malformed operators 500 with raw Cypher | Confirmed |
| F-12 | P2 | query-engine | `flxbl:work:showcase-probe-graphql-vector-validation-gap` | GraphQL vector search skips REST validation, surfaces raw Neo4j errors; topK 101 accepted | Confirmed |
| F-13 | P3 | security | `flxbl:work:showcase-probe-graphql-error-stack` | GraphQL validation errors expose `extensions.stack` and mislabel client errors `INTERNAL_SERVER_ERROR` | Confirmed |
| F-14 | P2 | cli-dx | `flxbl:work:showcase-probe-cli-login-apikey-no-validation` | Installed flxbl 0.9.0 `login --api-key` reports success for any string / unreachable instance | Confirmed |
| F-15 | P3 | developer-docs | `flxbl:work:showcase-probe-cli-data-format-json` | Skill docs' `flxbl data ... --format json` prints a table, not JSON | Confirmed |
| F-16 | P3 | developer-docs | `flxbl:work:showcase-probe-wildcard-scope-doc-mismatch` | `entity:*:*` / `relationship:*:*` key creation rejected for Admin despite OpenAPI + error text saying four per-op perms suffice | Confirmed |
| F-17 | P3 | query-engine | `flxbl:work:showcase-probe-batch-opaque-failures` | Batch update/delete returns HTTP 200, `failureCount>0`, but empty `failed[]` and no reasons | Confirmed |
| F-18 | P3 | security | `flxbl:work:showcase-probe-cross-tenant-non404` | Cross-tenant probes return non-404 shapes on a few paths (rel PATCH/DELETE 422, migration status 200 null, key revoke 422) | Confirmed (isolation itself held) |
| F-19 | P3 | query-engine | `flxbl:work:showcase-probe-rel-patch-missing-body-500` | PATCH relationship by targetId with missing body returns 500 instead of 400 | Confirmed |

Environment facts used throughout: Probe Alpha tenant `eedf88fc-88db-463b-b19e-e424da8b1e55`, schema `Showcase Capability Probe` (v1.0.0 → v1.1.0 additive → v1.2.0 breaking → v1.3.0 identity entity); Lead CLI Probe tenant `4cb3cbdc-2be9-4cea-854e-f97c5787507a` (foreign JWT). The tenant was mutated only for probe-owned tests (schema versions, QA users/roles, QA records, QA keys); scratch foreign nodes were deleted.

---

## P1 — security

### F-01 — POST /dynamic/:entity/query leaks identity PASSWORD hashes to `entity:read` principals

- **Severity:** P1 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-query-password-hash-leak`
- **Status:** Confirmed, repeatedly, on Probe Alpha (identity entity `Member`, added in schema v1.3.0).
- **Expected:** Identity `PASSWORD` fields are never returned. The platform redacts them: `GET /dynamic/Member` list, `GET /dynamic/Member/:id` and `PATCH /dynamic/Member/:id` return no `password` key; GraphQL's `Member` type does not expose `password`. `POST /dynamic/Member/query` should redact identically (or reject selecting PASSWORD).
- **Actual:** `POST /api/v1/dynamic/Member/query {"limit":5}` returns `data[0].password` — a 60-character bcrypt hash (`$2b$…`, value not reproduced) — alongside `_isVerified`, `email`, etc. A QAViewer user (role `QAViewer`: only `entity:*:read`, `relationship:*:read`) receives the same hash. `GET` list/by-id and `PATCH` are redacted, so this is query-path-only.
- **Minimal repro** (alpha JWT or Viewer JWT, or a key with `entity:Member:read`; identity entity created with `{"name":"Member","isIdentity":true,"identifierField":"email","fields":[{"name":"email","type":"STRING","required":true},{"name":"password","type":"PASSWORD","required":true},{"name":"name","type":"STRING","required":true}]}`; register one end-user via `POST /api/v1/identity/<tenantId>/register`):

```bash
# any entity:read JWT — admin or the read-only Viewer
curl -s -X POST http://localhost:3001/api/v1/dynamic/Member/query \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"limit":5}' | jq '.data[0] | keys'
# actual: ["id","labels","tenantId","entityType","createdAt","updatedAt","password","tier","_isVerified","name","email"]
# GET /api/v1/dynamic/Member?limit=5 -> keys WITHOUT password (redaction works there)
```

- **Evidence:** `probe/evidence/password-leak.json` PW01 (admin query: `hasPassword true`, `len 60`, `looksBcrypt true`), PW02–PW04 (GET id / PATCH / GET list: no password), PW05–PW07 (GraphQL has no `password` field; members list clean), PW09 (Viewer query: `hasPassword true`, bcrypt). PASSWORD was also included in `/query` even though `select` is ignored (F-10).
- **Impact:** Any tenant principal with read access to the identity entity — including a read-only Viewer role or a read-only API key — can dump every end-user's bcrypt password hash and `_isVerified` state. Enables offline cracking/reuse attacks; defeats the PASSWORD redaction contract in `entity-operation.service`/`password-field-handler`. Not cross-tenant.
- **Suggested improvement:** Apply the same `PasswordFieldHandler.redactPasswordFields` to every response path that returns entity data: `POST /query` (including `data[]` and `totalCount` envelope/traverse output), REST `export` (not tested), batch responses, and any selection projection. Add a regression test that runs `/query` against an identity entity and asserts `password` is absent for both admin and a read-only role/API key. Consider rejecting `PASSWORD` fields in `select` (not applicable until F-10 is fixed).

### F-02 — GraphQL nested relationship fields bypass API-key entity scopes

- **Severity:** P1 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-graphql-nested-scope-bypass`
- **Expected:** An API key with `scopes:["entity:Workspace:read"]` is limited to reading `Workspace` records. Reading related `Task`/`Note` rows should require `entity:Task:read` / `entity:Note:read` (and relationship read scope where applicable), as it does for root fields.
- **Actual:** With a key scoped **only** `entity:Workspace:read`:
  - `query { workspaces(limit:1){ tasks(limit:2){ title dueAt } } }` → 200 and returns `QA1 alpha apple task`, `QA1 banana task` (Task fields);
  - `query { workspaces(limit:1){ notes { body pinned } } }` → 200 and returns `QA1 note alpha nebula`, `pinned:true`.
  No `entity:Task:read` / `entity:Note:read` / `relationship:HAS_TASK:read` scope was present. Root `tasks` with the same key is correctly 403.
- **Minimal repro:**
  1. As admin: `POST /api/v1/keys {"name":"probe-qa-wsRead","scopes":["entity:Workspace:read"]}` → 201, save plaintext.
  2. `POST /api/v1/dynamic-gql/<tenantId>` with that key: `{"query":"query { workspaces(limit:1){ name tasks(limit:2){ title dueAt } notes { body pinned } } }"}` → 200 `data.workspaces[0].tasks` / `.notes` populated.
- **Evidence:** `probe/evidence/apikeys.json` K10 (key scopes `["entity:Workspace:read"]`), K43 (Workspace list 200), K44/K45 (nested tasks/notes 200 with full field data); `probe/evidence/escalation.json` E21–E22 show same key 403 on Task/ProbeDoc root. Code: `src/application/services/graphql/resolver-builder.service.ts` wraps root resolvers with `withAuth(permission)` but nested relationship resolvers in `graphql-schema-factory` / resolver builder perform no permission/scope check.
- **Impact:** A "least-privilege" per-entity API key can read every entity reachable via relationships (potentially the whole tenant graph) through nested GraphQL fields. Same-tenant privilege escalation beyond the key's declared scope; combined with F-03 the permission model is not consistent across transports.
- **Suggested improvement:** Enforce `entity:<target>:read` (and the relationship read permission / key scope) in every nested relationship resolver, using the same `rbac.hasPermission(..., {apiKeyScopes})` helper as the root. Add tests that a `entity:A:read` key receives FORBIDDEN on `a { b { ... } }` without `entity:B:read`. Also verify `_some/_none/_every` nested filters and GraphQL vector search for the same gap.

### F-03 — GraphQL relationship mutations check source-entity permission, not the relationship scope REST uses

- **Severity:** P1 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-graphql-relationship-scope-mismatch`
- **Expected:** REST and GraphQL should share one authorization model for relationship writes. REST requires `relationship:HAS_TASK:create` (verified: an `entity:Workspace:create` key gets 403 "You do not have permission to create HAS_TASK relationships"; a `relationship:HAS_TASK:create` key gets 201). `addWorkspaceHasTask` should follow the same rule.
- **Actual:** `addWorkspaceHasTask` is authorized by `entity:Workspace:create` (source entity):
  - Key `probe-qa-wsCreate2` scoped `entity:Workspace:read`, `entity:Workspace:create` (no relationship scope): GraphQL `mutation { addWorkspaceHasTask(sourceId:..., targetId:...) { id type sourceId targetId } }` → **200, relationship created** (`rel_36ff…`). Same key on REST `POST /Workspace/:id/relationships/HAS_TASK` → **403**.
  - Key `probe-qa-relCreate` scoped `relationship:HAS_TASK:create` only: REST `POST .../HAS_TASK` → **201**; GraphQL `addWorkspaceHasTask` → **FORBIDDEN** (`extensions.code=FORBIDDEN`).
  - `src/application/services/graphql/resolver-builder.service.ts` `buildRelationshipMutationResolver` builds `permission = entity:${sourceEntityName}:${operation}` (lines ~456–465) rather than `relationship:${name}:${op}`.
- **Minimal repro:**
  ```bash
  # wsCreate key (entity:Workspace:read + entity:Workspace:create)
  curl -s -X POST .../api/v1/dynamic-gql/$TENANT -H "Authorization: Bearer $WSCREATE_KEY" -H 'content-type: application/json' \
    -d '{"query":"mutation { addWorkspaceHasTask(sourceId:\"<ws>\", targetId:\"<task>\"){ id type } }"}'
  # -> 200 with relationship id   (while the same key gets 403 from REST POST /Workspace/<ws>/relationships/HAS_TASK)
  ```
  Cleanup of the created edge was done with the admin JWT (204).
- **Evidence:** `probe/evidence/graphql-rel-perm2.json` P01 (key scopes), P02 (GraphQL rel created with only entity perms), P03 (REST 403 same key), P04 (relationship-only key GraphQL FORBIDDEN), P05–P06 cleanup. Earlier run `graphql-rel-perm.json` P03/P05 confirm REST semantics.
- **Impact:** Any API key or role granted entity create permission on a source entity implicitly gains relationship write powers through GraphQL — bypassing the dedicated `relationship:*` permission and the documented relationship scope model ("relationship scopes are keyed by RELATIONSHIP name; entity scopes do NOT grant relationship operations"). Conversely, correctly scoped relationship keys cannot use GraphQL mutations.
- **Suggested improvement:** Use `relationship:${relationship.name}:${operation}` in `buildRelationshipMutationResolver` (update/delete including by-id variants), with the same fallback/policy as REST; add a REST↔GraphQL parity test for each relationship mutation and for API-key scopes. (Check other GraphQL paths that may use entity permissions for relationship semantics.)

### F-04 — Read-only Viewer can mutate schema, identity auth config and webhooks (no tenant-admin authority)

- **Severity:** P1 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-viewer-control-plane-writes`
- **Expected:** Tenant members with only data-plane read permissions (`QAViewer`: `entity:*:read`, `relationship:*:read`) must not be able to change schemas, tenant auth policy, webhooks, or read audit logs. `users`/`roles` endpoints enforce this (`@RequireTenantAdmin` + `ControlPlaneAuthorityGuard`; Viewer gets 403 "Tenant owner or admin authority is required"). Schema, identity-config, webhook and audit-log controllers lack that guard.
- **Actual (fresh JWT for `showcase.probe.viewer@example.com`, role QAViewer only):**
  - `PUT /api/v1/schemas/<schemaId>` `{"description":"… [edited by QAViewer]"}` → **200**, description persisted (restored with admin). This endpoint is the schema update path; the same controller also hosts `POST /schemas`, `PUT /schemas/:id/versions`, `POST /schemas/:id/activate`, `DELETE /schemas/:id`, migration execute, and queue controls (`/schemas/queue/pause|resume|cleanup…`) — all behind the same guard stack (not all exercised live; queue pause was deliberately not called).
  - `PUT /api/v1/identity/config` `{"requireEmailVerification":false}` → **200**, config changed (restored to `true` with admin).
  - `POST /api/v1/webhooks {"schemaName":"Showcase Capability Probe","entityNames":["Task"],"targetUrl":"https://example.com/qa-probe-webhook","eventTypes":["entity.created","entity.updated","entity.deleted"]}` → **201**, response includes webhook `secret`; `GET /api/v1/webhooks` and `GET /api/v1/webhooks/:id` → 200 including the secret; `POST /api/v1/webhooks/:id/rotate-secret` → **200** (new secret); `DELETE /api/v1/webhooks/:id` → **204**. (Webhook deleted; no entity events were fired while it existed, so no outbound request was made.)
  - `GET /api/v1/audit-logs` → 200 (entity snapshots, ids, data).
  - By contrast `POST /api/v1/users/invite` → 403; `POST /api/v1/roles` → 403; `GET /api/v1/users` → 403; `GET /api/v1/schemas` → 200 (read allowed), `GET /api/v1/keys` → 200 (own keys).
- **Minimal repro:** create a role `{"name":"QAViewer","permissions":[{"action":"entity:*:read"},{"action":"relationship:*:read"}]}`, invite a user with it, activate (`resend-activation` → `activate`) and log in; use its JWT for `PUT /api/v1/schemas/<id>` with a description and `PUT /api/v1/identity/config {"requireEmailVerification":false}`; observe 200. (Exact commands in `probe/scripts/escalation.mjs`; evidence `probe/evidence/escalation.json` E01, E02, E05; webhooks in `probe/evidence/files-webhooks.json` W15–W20; audit in E06.)
- **Impact:** A read-only team member can (a) point webhooks at an attacker server and receive all entity create/update/delete event payloads (data exfiltration), rotate/remove legitimate webhooks, (b) change tenant auth policy (e.g. disable email verification, lower password rules via `PUT /identity/config`), (c) alter schema versions / trigger migrations / pause the queue. This defeats the RBAC model and the control-plane RBAC work (`flxbl:work:control-plane-rbac`, marked done) — that work covered users/roles/keys but not these controllers.
- **Suggested improvement:** Add tenant-admin (or explicit permission) authority checks to every control-plane write: schema create/update/version/activate/delete/migration execute/queue controls, identity config PUT, webhook POST/PATCH/DELETE/rotate-secret, and decide/guard audit-log reads. A shared class-level guard (`@RequireTenantAdmin()` + `ControlPlaneAuthorityGuard`) or explicit `@RequireTenantAdmin` per mutating handler, with e2e tests that a Viewer/Editor receives 403 on each. Also consider not returning webhook secrets in list responses (return only on create/rotate or add a reveal endpoint).

### F-05 — Pending unconfirmed breaking migration makes the whole tenant Dynamic REST+GraphQL return 503 indefinitely

- **Severity:** P1 · **Component:** schema-validation · **Memory:** `flxbl:work:showcase-probe-breaking-migration-locks-tenant`
- **Expected:** Requesting a breaking schema change without confirmation should leave the current active schema serving traffic, leaving the new version in a draft/pending state (visible in `GET /schemas`) until an admin confirms it. At minimum the pending state should be reversible/cancellable and bounded.
- **Actual:** After `flxbl schema migrate --file schema.v3-breaking.json --json` (no `--yes`, exit 7 `BREAKING_CHANGE`), v1.2.0 stays `PENDING_MIGRATION` and v1.1.0 stays `ACTIVE`, but **all Dynamic REST and GraphQL requests return 503**:
  - `POST /api/v1/dynamic/Task/query` → `503 {"error":"Service Unavailable","message":"Schema migration is pending confirmation for tenant <id>. The Dynamic API is temporarily unavailable. Please try again later."}`
  - `POST /api/v1/dynamic-gql/<tenantId>` → `503 "Schema migration is pending confirmation for tenant <id>. The GraphQL API is temporarily unavailable…"`
  - `GET /api/v1/dynamic/Task` presumably same guard (not re-run); `GET /schemas` still 200 and shows v1.2.0 `PENDING_MIGRATION`, v1.1.0 `ACTIVE`.
  This lasts until the pending migration executes (or is cancelled, for which there is no CLI/API). Confirmation had to be done with `POST /api/v1/schemas/migrations/<migrationId>/execute` (202), after which the migration completed (~0.2 s) and API traffic was restored. (Combined with F-06 the documented CLI recovery path is broken, turning it into a deadlock for CLI-only users.)
- **Minimal repro:** on a tenant with an active schema, take the active schema JSON, remove a field, bump version, run `flxbl schema migrate --file v-breaking.json --json` (no `--yes`); then `curl /api/v1/dynamic/Task/query` with the admin JWT → 503. `POST /api/v1/schemas/migrations/<id>/execute` → 202, poll `GET /api/v1/schemas/migrations/<id>/status` → COMPLETED; API returns 200; v1.2.0 ACTIVE. (Need tenant-admin/valid JWT; only probe tenant used.)
- **Evidence:** `probe/evidence/schema-evolution.json` S11 (exit 7 BREAKING_CHANGE; 4 schema versions listed with PENDING_MIGRATION), S12 (v1.1.0 ACTIVE), S14 (503 on query); `schema-recover.json` R1 (503 GraphQL), R10 (execute 202), R11 (COMPLETED), R12 (v1.2.0 ACTIVE), R13–R15 (200 after recovery, data preserved).
- **Impact:** A tenant that submits a breaking schema proposal for review while data traffic is live immediately loses its entire dynamic API (reads and writes) — not just during migration execution but for the entire time the proposal awaits confirmation, with no cancel/discard endpoint. If the CLI confirmation path is broken (F-06) or the operator doesn't know the raw execute endpoint, the tenant is stuck in 503. This makes the safe "review before applying" workflow dangerous.
- **Suggested improvement:** Serve the active schema while a version is `PENDING_MIGRATION` (the migration-readiness guard should only quiesce when a migration is actually `IN_PROGRESS` after explicit confirmation). If quiescing at pending time is intentional to prevent writes against a schema about to change, add a `cancel`/`delete pending migration` operation, a bounded TTL, and make the confirmation path work (F-06). Add E2E: create breaking version → unconfirmed → existing reads still 200; execute → quiesce window only.

---

## P2 — security / auth / schema / query / CLI

### F-06 — Re-running `flxbl schema migrate --yes` after an unconfirmed breaking change fails; only raw API execute recovers

- **Severity:** P2 · **Component:** cli-dx · **Memory:** `flxbl:work:showcase-probe-migrate-yes-retry-broken`
- **Expected:** The CLI's own hint — "Review the changes above and re-run with --yes to accept" — works: `flxbl schema migrate --file v3.json --yes --json` accepts the already-pending migration and executes it.
- **Actual:** After the no-`--yes` attempt left v1.2.0 `PENDING_MIGRATION`, re-running with `--yes` exits **1** with a 500 envelope: `MIGRATION_FAILED — Migration '4365898f-…' is pending tenant confirmation for schema 'aa79c85e-…'` (from `PUT /api/v1/schemas/15caf03c-…/versions`, the createSchemaVersion endpoint). The CLI re-submits the version instead of executing the pending migration, and there is no `flxbl schema migrate --accept <id>` command. Only `POST /api/v1/schemas/migrations/<id>/execute` (not exposed by CLI help; documented in API comments only) completed it. The error message says "Migration 'unknown' failed…" in the CLI wrapper.
- **Minimal repro:** steps as in F-05; capture exit 7 first run, then `flxbl schema migrate --file schema.v3-breaking.json --yes --json` → exit 1 / 500, schema remains PENDING; then `curl -X POST …/api/v1/schemas/migrations/<id>/execute` with JWT → 202 → completes.
- **Evidence:** `probe/evidence/schema-evolution.json` S11, S15 (CLI --yes exit 1, 500), S12; `schema-recover.json` R10–R12.
- **Impact:** Breaking-change confirmation via the documented CLI is a dead end after the first non-`--yes` attempt; CLI-only operators cannot apply the change and (per F-05) their tenant stays unavailable until someone discovers the raw endpoint.
- **Suggested improvement:** In `schema migrate`, before creating a version, check for an existing pending migration for the same schema/target version and call `executeMigration` when `--yes` is passed (or always offer `--execute <migrationId>`); fix the "Migration 'unknown'" wrapper; keep `GET /schemas/:id/migrations` / status output listing pending migrations. Add a CLI test for the two-step flow.

### F-07 — Invited tenant users cannot log in; invite email omits temp password and activation step

- **Severity:** P2 · **Component:** security (auth) · **Memory:** `flxbl:work:showcase-probe-invite-activation-broken`
- **Expected:** A user invited via `POST /api/v1/users/invite` can sign in with the credentials/activation instructions delivered in the invitation email. The email says: "An account has been created for you. You can now log in and start collaborating with your team." — so login should work.
- **Actual:** In the running dev stack (`NODE_ENV` not test), the invitation email includes **no temporary password and no activation code/link** (it only says a password has been set, contact the team admin / check email for login details). The invited user has `isActivated=false`. Following "forgot password" (`POST /api/v1/auth/forgot-password` → MailDev reset link → `POST /api/v1/auth/reset-password` → 200 "Password has been reset successfully") and then `POST /api/v1/auth/login` yields **401 `Invalid email or password`** for both new and old password. The actual working path (not mentioned anywhere in the invite mail): `POST /api/v1/auth/resend-activation {"email":…}` → MailDev email with a 6-digit code → `POST /api/v1/auth/activate {"email":…,"activationCode":…}` → 200 `{activated:true}` → login 200. `validateUser` returns null (→ generic 401) when `!user.isActivated`.
- **Minimal repro (invited user):** admin `POST /api/v1/users/invite {"email":"showcase.probe.viewer@example.com","roles":["QAViewer"]}` → 201; inspect MailDev email (no temp password); `POST /api/v1/auth/forgot-password`; extract reset token from MailDev; `POST /api/v1/auth/reset-password {"token":…,"newPassword":"<new-password>"}` → 200; `POST /api/v1/auth/login` → 401. Then `POST /api/v1/auth/resend-activation` → extract 6-digit code from MailDev → `POST /api/v1/auth/activate` → 200 → login 200.
- **Evidence:** `probe/evidence/rbac-setup.json` I-viewer/I-editor/I-norole (invites 201; invite mail without temp password — `rbac-users.json` marks `hasTemp:true` only because the word "temporary" appears in "A temporary password has been set" without a value); `rbac.json`; `identity`/login evidence in `probe/scripts/rbac-login.mjs` + `activate-invited.mjs` transcript (reset 200 → login 401; resend-activation → activate → login 200); user roles readback in `rbac-login-retry` output. Code: `email.service.ts` includes temp password only when `NODE_ENV==='test' || E2E==='true'`; `authentication.service.ts` returns null for `!isActivated`.
- **Impact:** Invited team members (Viewer/Editor/Admin) cannot join a tenant from the invitation email; the generic 401 hides the cause. This blocks the advertised invite/role workflow and the showcase PLAN's "invite a Viewer/Editor user" stretch goal unless the operator reverse-engineers resend-activation. (On `NODE_ENV=test` the temp password is included, so E2E does not catch it.)
- **Suggested improvement:** Either include the temp password/activation link in the invitation email for all environments (or auto-activate invited users and let them set a password via the reset link), or add a dedicated accept-invitation flow. At minimum: include activation instructions/code in the invite template and make `validateUser` distinguish unactivated accounts (`ACCOUNT_NOT_ACTIVATED` 403, as identity login does) instead of generic 401. Add an e2e that uses the invite email, not the helper's direct reset.

### F-08 — Invite accepts unknown role names and silently assigns no roles (Viewer/Editor not seeded)

- **Severity:** P2 · **Component:** security (rbac) · **Memory:** `flxbl:work:showcase-probe-invite-unknown-roles-silent`
- **Expected:** `POST /api/v1/users/invite {"email":…,"roles":["Viewer"]}` either assigns a Viewer role (the showcase plan/docs say "invite a Viewer/Editor user") or returns a validation error naming unknown roles. A fresh tenant's default roles should let this work.
- **Actual:** A fresh tenant's `GET /api/v1/roles` returns only `Admin`. Inviting with `roles:["Viewer"]` returns **201** and a user; `GET /api/v1/users/:userId/roles` is `[]`; the user can authenticate but every data request returns 403 (`"You do not have permission to read Task entities"`), including GraphQL. The server only logs `role_not_found` warnings; no error to the caller. (Creating roles `QAViewer`/`QAEditor` first and inviting with those names works.)
- **Minimal repro:** as admin, `POST /api/v1/users/invite {"email":"showcase.probe.norole@example.com","roles":["Viewer"]}` → 201; (activate as in F-07), login; `GET /api/v1/users/<id>/roles` → `[]`; `GET /api/v1/dynamic/Task?limit=1` → 403. `GET /api/v1/roles` → only `Admin`.
- **Evidence:** `probe/evidence/rbac-setup.json` (I-norole; R-QAViewer/R-QAEditor created), `rbac.json` R27–R31 (norole user all 403 / GraphQL FORBIDDEN; roles [] in `rbac-users.json`), `rbac-login-retry` output.
- **Impact:** Invitation appears successful but the new user has no access, with silent misconfiguration. Combined with F-07 the user also cannot log in. Operators following the docs cannot onboard a Viewer/Editor without discovering roles must be created manually with exact permission strings.
- **Suggested improvement:** Validate requested role names against tenant roles and return 400/422 listing unknown roles (or ignore+report in response); seed default Viewer/Editor/Permission roles at tenant creation (the UI's roles page even describes "role-based access control" but has only Admin), or update the docs so they say create roles first. Add tests.

### F-09 — Empty-scope API key can read control-plane resources, contradicting "no access" docs/UI

- **Severity:** P2 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-empty-scope-key-control-plane-reads`
- **Expected:** `POST /api/v1/keys {"name":"…","scopes":[]}` is documented in `CreateApiKeyDto` as "grants NO permissions and every request will be denied", and the admin UI's create-key dialog says "Keys with no scopes. will have no access". At most an empty-scope key should be usable for the narrow CLI schema/SDL context reads, not tenant user/audit data.
- **Actual:** `scopes:[]` key: `GET /api/v1/dynamic/Task` → 403 and `POST /dynamic/Task/query` → 403 (good), but all of these return **200** with full data:
  - `GET /api/v1/auth/me` (admin's email/tenant), `GET /api/v1/schemas` (full schema), **`GET /api/v1/users` (all tenant user emails/ids)**, `GET /api/v1/roles` (all roles + permissions), `GET /api/v1/keys` (API-key metadata: names/prefixes/scopes/lastUsedAt), `GET /api/v1/webhooks`, **`GET /api/v1/audit-logs` (entity ids, actions, data snapshots)**, `GET /api/v1/identity/config`, `GET /api/v1/schema-templates`, `GET /api/v1/files`, `GET /api/v1/embedding/usage`.
  - This matches `ControlPlaneScopeGuard`'s documented contract ("Unscoped API key (scopes: []) on a control-plane GET: allowed, for CLI context/doctor/generate/SDL flows") — so it is an intentional internal design, but it contradicts the public DTO description and the UI text, and the allowlist is far broader than CLI context/SDL needs.
  - Scoped keys and `*` wildcard keys correctly get 403 on these control-plane reads (`taskRead`, `entity:*:read`, `wildcard`); control-plane writes by any API key get 403.
- **Minimal repro:** admin `POST /api/v1/keys {"name":"probe-qa-empty","scopes":[]}` → 201; use plaintext with `GET /api/v1/users`, `GET /api/v1/audit-logs`, `GET /api/v1/dynamic/Task` → 200 / 200 / 403.
- **Evidence:** `probe/evidence/apikeys.json` K01/K16–K19 (create; empty key data-plane 403 vs /auth/me and /schemas 200); `probe/evidence/escalation.json` E09–E22 (full matrix; E17 `/tenants/me` 401, E21–E22 dynamic 403); `wildcard-key.json` WK02–WK07 for scoped/wildcard contrast; UI dialog text in `ui-interactions.json`.
- **Impact:** An API key created with "no scopes" — arguably the safest-looking credential, and one a Viewer can mint for themselves (Viewer `POST /keys` with empty scopes is allowed; our QAViewer created a read-scoped key 201) — can enumerate tenant users' emails, roles, API-key metadata and audit logs containing entity data. If an empty-scope key leaks, the assumed blast radius is wrong. The internal contract says this is intended for CLI flows, so treat as a docs/design mismatch with a security-hardening recommendation rather than a break of the internal contract.
- **Suggested improvement:** Narrow unscoped-key control-plane GETs to the CLI-needed endpoints (`/schemas`, `/schemas/:id`, `schema.graphql`, templates) and require an explicit scope for `/users`, `/roles`, `/keys`, `/audit-logs`, `/webhooks`, `/files`, `/identity/config`, `/auth/me`; or introduce a `control-plane:read` scope. Update CreateApiKeyDto and the UI dialog ("no access" is false) either way and add tests pinning the allowlist.

### F-10 — REST POST `/query` ignores `select` and returns all fields

- **Severity:** P2 · **Component:** query-engine · **Memory:** `flxbl:work:showcase-probe-query-select-ignored`
- **Expected:** `QueryDto.select` = "Fields to return from the primary entity"; `POST /api/v1/dynamic/Task/query {"select":["title"]}` should return only title (+ system fields), and unknown select fields should be rejected. (Vector search's `select` works: it restricted results to id/system/label/category.)
- **Actual:** Response returns **every** field (`id, labels, tenantId, entityType, createdAt, updatedAt, dueAt, estimateHours, priority, title, done`); `select:["title","nope"]` also 200 with all fields. `rest-query-translator.service.ts` declares `select?: string[]` on its canonical query but never maps it; the response interceptor flattens all properties. This was independently observed by the lead too.
- **Minimal repro:** `POST /api/v1/dynamic/Task/query` with `{"where":{"title":{"$eq":"QA1 cherry task"}},"select":["title"]}` → 200; inspect `data[0]` keys → all fields. `select:["title","noSuchField"]` → 200 (no validation error).
- **Evidence:** `probe/evidence/query.json` Q48 (select title → all 11 keys), Q49 (unknown select → 200, all keys); contrast `vector.json` V03 (`select:["label","category"]` returned those + system fields, no rank/embedding). Code: `rest-query-translator.service.ts` line 57 vs only traverse-driven selection.
- **Impact:** Over-fetching (incl. F-01 PASSWORD leak, large TEXT/vector fields) and broken client expectations; documented API contract not honoured. Vector search's working select shows intended semantics.
- **Suggested improvement:** Map `select` to a projection (always include id/system fields as conventions require) in the canonical query/Cypher translator, validate names against schema fields (422 on unknown, like `where`), and add parity/e2e tests for select alone and with `search`/`traverse`/cursor. If select is intentionally unsupported, remove it from QueryDto/OpenAPI and reject it (400) instead of silently ignoring it.

### F-11 — Query/vector filter validation gaps: scalar mismatches return empty 200s; malformed operators 500 with raw Cypher

- **Severity:** P2 · **Component:** query-engine · **Memory:** `flxbl:work:showcase-probe-query-input-validation-gaps`
- **Expected:** Invalid filter operand types/shapes return a 4xx validation error naming the field/operator (as unknown field does: 422 `SchemaValidationError Query validation failed: Field 'nope' not found…`; as vector dimension mismatch does: 400). Neo4j errors should be mapped to 4xx, not leak query text.
- **Actual (on Task before v1.2.0 removed estimateHours; same on any typed fields):**
  - `{"where":{"done":{"$eq":"yes"}}}` → **200 `{"data":[]}`**; `{"where":{"dueAt":{"$gt":"not-a-date"}}}` → 200 `[]`; `{"where":{"estimateHours":{"$gt":"abc"}}}` → 200 `[]`. Wrong scalar types silently match nothing.
  - `{"where":{"dueAt":{"$isNull":"yes"}}}` → 200 and returns the 4 non-null-dueAt tasks (`"yes"` truthy) instead of validation error.
  - `{"where":{"priority":{"$in":"high"}}}` → **500** `QueryExecutionError / DATA_PLANE_ERROR`, message: `Failed to execute query for tenant '<id>': Neo4j query execution failed: Type mismatch for parameter 'param_0': expected List<T> but was String … MATCH (n:Task) WHERE n.tenantId = $tenantId AND n.priority IN $param_0 RETURN n SKIP 0 LIMIT 100` (generated Cypher + tenant id exposed).
  - `{"where":{"estimateHours":{"$contains":2}}}` → **500** `QueryExecutionError`: `Expected a string value for toLower, but got: Double(3.500…)…`.
  - `POST /dynamic/ProbeDoc/vector-search {"field":"embedding","vector":["a",0,0,0,0,0,0,0]}` → **500** `QueryExecutionError` (Neo4j type mismatch), whereas numeric wrong-length vectors → 400.
  - `{"orderBy":"nope"}` → **200**, silently unordered; `orderBy:"title MATCH (n) RETURN n"` → 404 `DataPlaneError "Unsafe Cypher property …"` (blocked, odd status); `orderBy` array → 400; lowercase direction → 400.
- **Minimal repro:** each POST `/api/v1/dynamic/Task/query` with body above, admin JWT. Unknown-field and vector-error contrasts in same suite.
- **Evidence:** `probe/evidence/query.json` Q21–Q28, Q38, Q39, Q40, Q42–Q45; `vector.json` V05–V13. (Q22–Q24 = 200 empty; Q26/Q27 = 500 with Neo4j text; Q28 truthy; Q38 orderBy ignored; Q40 404 injection rejection.)
- **Impact:** Client bugs look like empty data (silent wrong results), malformed input turns into 500s/alerts, and raw Cypher/tenant ids leak in error bodies; inconsistent error shapes make the API hard to use programmatically. No data leak/cross-tenant impact observed (filters are still ANDed with `tenantId`).
- **Suggested improvement:** Validate operator operand types in the query DTO/validator (schema-aware: booleans, numbers, ISO datetimes, arrays for `$in/$notIn`, strings for `$contains/$startsWith/$endsWith`, boolean for `$isNull`), reject unknown `orderBy` fields, and map Neo4j type errors to 400/422 with a generic message (log details server-side). Add regression tests per operator/type and a property-based test.

### F-12 — GraphQL vector search skips REST validation and surfaces raw Neo4j errors; topK 101 accepted

- **Severity:** P2 · **Component:** query-engine · **Memory:** `flxbl:work:showcase-probe-graphql-vector-validation-gap`
- **Expected:** GraphQL `probeDocVectorSearch` applies the same validation as REST `/vector-search`: dimension check (400), VECTOR-type field check, missing field/vector, `topK` 1..100, with client-safe `BAD_USER_INPUT` errors. REST evidence: dimension mismatch → 400 "Vector dimension mismatch: field 'embedding' requires 8 dimensions, got 7"; non-vector field → 400 "Field 'label' is not a VECTOR type field (type: STRING)"; unknown field → 400; topK 0/101/-1 → 400 "\"topK\" must be between 1 and 100".
- **Actual:** GraphQL (`POST /api/v1/dynamic-gql/<tenantId>`):
  - `probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0], topK:2})` → HTTP 200 `data:null`, errors[0].message = `Failed to execute query for tenant '<id>': Neo4j query execution failed: Failed to invoke procedure db.index.vector.queryNodes: Caused by: java.lang.IllegalArgumentException: Index query vector has 3 dimensions, but indexed vectors have 8.` plus `extensions.stack`.
  - `field:"label"` (STRING) → same wrapper with `There is no such vector schema index: schemapod_idx_vec_ProbeDoc_label`.
  - `topK:101` → **200 with results** (no bound enforced).
  - Valid GraphQL vector search works: topK 3 with cosine scores, `where:{category:{equals:"greek"}}`, `select:["label"]` (unselected fields null), matching REST results.
- **Minimal repro:** POST the three GraphQL queries above (queries in `probe/scripts/vector-suite.mjs` V21–V23). REST equivalents in V05–V13.
- **Evidence:** `probe/evidence/vector.json` V18–V23; V01–V17 REST; error extensions inspected `extensions: [code, errorId, originalError, stack]`, code `INTERNAL_SERVER_ERROR`.
- **Impact:** GraphQL clients get internal DB errors/stack instead of validation guidance; invalid input can hit Neo4j; `topK` is unbounded (up to any graph size, possible DoS / response blowup). REST↔GraphQL parity broken.
- **Suggested improvement:** Reuse the REST vector-search validation (dimension vs `vectorDimensions`, field is VECTOR, topK 1..100, non-empty numeric array) in the GraphQL resolver; throw `GraphQLError` with `BAD_USER_INPUT`; map Neo4j exceptions to a generic error. Add parity tests for both transports.

### F-13 — GraphQL validation errors expose `extensions.stack` and mislabel client errors `INTERNAL_SERVER_ERROR`

- **Severity:** P3 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-graphql-error-stack`
- **Expected:** Client-caused GraphQL errors (unknown field, wrong argument type, invalid enum, syntax, bad vector input) return `extensions.code: BAD_USER_INPUT`/`GRAPHQL_VALIDATION_FAILED` and do not include stack traces or absolute server paths in production; a stack trace (if any) only in local dev and gated.
- **Actual:** With the running dev server, e.g. `query { tasks { nope } }` returns HTTP 200 `errors[0].extensions = {code:"INTERNAL_SERVER_ERROR", errorId, stack:"GraphQLError: Cannot query field \"nope\" …\n    at Object.Field (/Users/marko/Developer/flxbl-monolith/node_modules/graphql/validation/rules/FieldsOnCorrectTypeRule.js:51:13)…"}`. Same for wrong arg type (`Int cannot represent…`), invalid enum, syntax error, vector dims. Only missing required mutation input used `BAD_USER_INPUT`. (HTTP 200 for GraphQL errors is normal.)
- **Minimal repro:** `curl -s -X POST .../api/v1/dynamic-gql/$TENANT -H "Authorization: Bearer $JWT" -H 'content-type: application/json' -d '{"query":"query { tasks { nope } }"}' | jq '.errors[0].extensions | keys'` → `["code","errorId","originalError","stack"]`.
- **Evidence:** `probe/evidence/graphql.json` G17–G21 (error codes/stack), `gql-error-sample.json` (full sample; not copied verbatim here), `graphql-mut.json` M05; vector V21–V22.
- **Impact:** Information disclosure (absolute local paths, graphql-js internals) if a dev-style config is ever exposed; clients cannot reliably distinguish bad input from server faults (monitoring noise, retry decisions). Lower severity in local dev.
- **Suggested improvement:** Configure Apollo/GraphQL error formatter to map GraphQL validation errors to `BAD_USER_INPUT`/`GRAPHQL_VALIDATION_FAILED` (matching `error-formatter.ts`), and include `stack` only when `NODE_ENV === 'development'` (ideally never in JSON responses). Align the REST error envelope's `code` semantics.

### F-14 — Installed flxbl 0.9.0 `login --api-key` reports success for any string and unreachable instance

- **Severity:** P2 · **Component:** cli-dx · **Memory:** `flxbl:work:showcase-probe-cli-login-apikey-no-validation`
- **Expected:** `flxbl login --api-key <key>` validates the key (or at least the instance) and fails non-zero for an invalid key/unreachable host; help examples advertise `flxbl login --api-key $FLXBL_API_KEY`.
- **Actual:** Installed `flxbl` (`@flxbl-dev/cli@0.9.0`, `/Users/marko/.nvm/versions/node/v22.22.0/bin/flxbl`):
  ```
  $ flxbl login --api-key schemapod_totally_bogus_key_value
  ok  Authenticated via API key to http://localhost:3001
  API key auth is stateless — no token stored.
  exit=0
  $ flxbl login --api-key schemapod_bogus --instance http://localhost:1
  ok  Authenticated via API key to http://localhost:1
  exit=0
  ```
  No network validation appears to occur; even a closed port + fake key "succeeds". (With a real data-plane key it also exits 0.) Note the workspace source was reportedly changed to validate scoped keys (memory `flxbl:work:packages-scoped-key-whoami` done) — installed 0.9.0 does not reflect it; see `flxbl:work:showcase-cli-env-publish-drift`.
- **Minimal repro:** as above (no token store needed; `FLXBL_TOKEN_PATH` pointed at a scratch file).
- **Evidence:** transcript in `probe/evidence/cli-suite-transcript.md`; also `probe/scripts/cli-suite.sh`, `cli-suite2.sh`; output above from local shell at 12:59Z.
- **Impact:** False confidence: operator/agent runs `login --api-key`, gets success, then later commands fail with confusing `AUTH_EXPIRED`/permission errors. Produces no stored credential (stateless) so `login --api-key` is cosmetic. Combined with whoami's `AUTH_EXPIRED` for API keys (existing memory item) the API-key CLI story is contradictory.
- **Suggested improvement:** Actually validate via a data-plane endpoint (e.g. an authenticated read or a scope-aware whoami) and fail on 401/403/network errors; or clearly state that `--api-key` only validates format and store nothing. Add tests for invalid key + unreachable host. Ensure the published package includes the same validation fix as the workspace source.

### F-15 — Skill docs' `flxbl data ... --format json` prints a table, not JSON

- **Severity:** P3 · **Component:** developer-docs · **Memory:** `flxbl:work:showcase-probe-cli-data-format-json`
- **Expected:** `~/.agents/skills/flxbl/references/cli.md` (line 46) documents `flxbl data <Entity> [--where <json>] [--fields <a,b,c>] [--limit <n>] --format json`; the flag should produce machine-readable JSON so agents can parse it.
- **Actual:** Installed 0.9.0 with `flxbl data Task --limit 1 --format json` prints a stderr warning `warn --format json is deprecated; use --json instead` and to **stdout a box-drawing table** ("…Querying Task… 1 of 6 records"), exit 0 — no JSON. `--json` does emit the proper `{entity, items, count, returned}` JSON. By contrast `flxbl schema show --format json` prints pretty JSON (with a deprecation warning) and exit 0, so the deprecated flag is inconsistently honoured. `flxbl data` uses `--format` only for table selection; the skill reference is stale.
- **Minimal repro:** `FLXBL_INSTANCE_URL=http://localhost:3001 FLXBL_TOKEN_PATH=… flxbl data Task --limit 1 --format json | head -c 80` → `┌────…`; stderr warning as above. `flxbl data Task --limit 1 --json` → JSON.
- **Evidence:** `probe/evidence/data-format-stderr.txt`; transcript in `probe/evidence/cli-suite-transcript.md`; raw output captured in the shell session.
- **Impact:** Agents following the provided skill reference try to `JSON.parse` table text and fail; deprecated flags are confusing.
- **Suggested improvement:** Update the reference to `--json` (for `data`, `schema show`, etc.) and/or make the CLI honour `--format json` for `data` as it does for `schema show`; test deprecated-flag behaviour. (`--format json` on `entity list`? not tested.)

### F-16 — `entity:*:*` / `relationship:*:*` key creation rejected for Admin despite OpenAPI + error text saying four per-op perms suffice

- **Severity:** P3 · **Component:** developer-docs · **Memory:** `flxbl:work:showcase-probe-wildcard-scope-doc-mismatch`
- **Expected (per `CreateApiKeyDto` description and the 403 message itself):** a user holding the four `entity:*:create|read|update|delete` permissions can create an `entity:*:*` key; Admin has exactly those four (plus relationship equivalents), so `POST /api/v1/keys {"scopes":["entity:*:*"]}` should be 201.
- **Actual:** Admin gets **403**: `Scope 'entity:*:*' exceeds user permissions for user '…'. API keys cannot grant permissions the user does not have. Wildcard scope 'entity:*:*' requires the user to hold 'entity:*:create, entity:*:read, entity:*:update, entity:*:delete' or an explicit wildcard permission such as 'entity:*:*'.` Code (`api-key.service.ts` ~line 681) intentionally requires literal `*` or `entity:*:*` for the full wildcard, and `test/e2e/specs/scoped-api-keys.e2e-spec.ts` asserts failure ("Admin role has … but NOT entity:*:*"). `entity:*:read`, `entity:Task:*`, `relationship:HAS_TASK:create`, `*` all create fine.
- **Minimal repro:** as Admin (`POST /api/v1/keys {"name":"probe-qa-entityAllWild","scopes":["entity:*:*"]}` → 403); same key with `["*"]` → 201.
- **Evidence:** `probe/evidence/apikeys.json` K09 (403 full message), K07/K08/K04 (wildcards work); `cli-suite` etc. The 403 message is partly self-contradictory (says "or", listing perms Admin already has, then ignores them).
- **Impact:** Docs/UX confusion; the strongest-sounding entity wildcard is unavailable to the default Admin role, while `*` (seemingly broader) works. No security defect (stricter than docs).
- **Suggested improvement:** Either allow the four per-op wildcard permissions to satisfy `entity:*:*` (consistent with the DTO description) or update the DTO/OpenAPI text + error message to state that full wildcard scope requires a literal `entity:*:*` permission/`*`, and say that Admin's per-op wildcards are insufficient. Add docs on which wildcards the default Admin can mint.

### F-17 — Batch update/delete returns HTTP 200 with `failureCount>0` but empty `failed[]` and no reasons

- **Severity:** P3 · **Component:** query-engine · **Memory:** `flxbl:work:showcase-probe-batch-opaque-failures`
- **Expected:** A batch update/delete that fails an item reports which item failed and why (e.g. `failed:[{id, index, error}]`), or returns 4xx for an entirely failed batch.
- **Actual:** `PATCH /api/v1/dynamic/Task/batch {"items":[{"id":"node_…nope","data":{"title":"x"}}]}` → **200** `{"successful":[],"failed":[],"totalCount":1,"successCount":0,"failureCount":1,"stats":{…}}`. Same for `DELETE /api/v1/dynamic/Task/batch {"ids":["node_…nope"]}` and for cross-tenant ids sent with a foreign JWT (`isolation.json` T28/T29). `failed` is empty, no id/index/reason. By contrast batch with invalid scalar data (`priority:"nonsense"`) → 422 `Validation failed at index 0…` (good). Successful response shape not captured beyond creation; likely `successful:[{id,…}]`.
- **Minimal repro:** admin token, PATCH batch with one nonexistent id; inspect response (200; failureCount 1, failed []).
- **Evidence:** `probe/evidence/isolation2.json` F05 (nonexistent update), F06 (nonexistent delete); F07 (invalid data → 422); `isolation.json` T28/T29 (cross-tenant ids → same opaque shape).
- **Impact:** Callers cannot tell which item failed or why; retries/rollbacks are ambiguous. Cross-tenant probes silently count as failures with no audit info.
- **Suggested improvement:** Populate `failed` with `{id/index, error: {code, message}}`; document partial-success semantics (`207` or envelope) and add e2e tests for all-failed / mixed batches.

### F-18 — Cross-tenant probes return non-404 shapes on a few paths

- **Severity:** P3 · **Component:** security · **Memory:** `flxbl:work:showcase-probe-cross-tenant-non404`
- **Expected:** Per repo security rules, cross-tenant access returns **404** to avoid resource enumeration. A foreign credential must not be able to distinguish "exists in another tenant" from "does not exist".
- **Actual:** Isolation held (no cross-tenant data was readable or writable in any probe — see non-findings), but some paths return different status/body for a foreign id than 404:
  - Foreign JWT `PATCH`/`DELETE /api/v1/dynamic/Workspace/<alphaWs>/relationships/HAS_TASK/<alphaTargetId>` → **422** `SchemaValidationError` "Source node '<id>' of type 'Workspace' not found" (alpha token with same path → 200/204; foreign JWT on alpha ws relationship list → 404; by-id variants → 404). This is an existence-adjacent distinction only if the caller already knows the id.
  - `GET /api/v1/schemas/migrations/<foreignMigrationId>/status` with foreign JWT → **200 `null`**; same for a random UUID (`isolation.json` T41, `isolation2.json` F08/F09) instead of 404.
  - `DELETE /api/v1/keys/<alphaKeyId>` with foreign JWT → **422** `AUTHORIZATION_VALIDATION_ERROR "Cannot revoke API key belonging to another user"` (rather than 404/403 generic).
  - (Good examples: GET/PUT/PATCH/DELETE Task/Workspace/Note ids → 404; GraphQL wrong tenant path → 404 "Schema not found"; GET user roles → 404; GET/PUT schema id → 404; openapi spec → 404; vector on entity not in B schema → 404; rel POST → 404.)
- **Minimal repro:** obtain a foreign JWT (Lead CLI Probe) and alpha ids; issue the calls above. Evidence: `isolation.json` T23/T25/T41/T45, `isolation2.json` F03/F04/F08/F09.
- **Evidence files:** `probe/evidence/isolation.json`, `isolation2.json`, `cross-tenant-rel.json`.
- **Impact:** Minor error-shape consistency / weak existence oracle; deviates from the 404 contract and may be flagged by security review. No actual data crossed tenants.
- **Suggested improvement:** Map "source node not found" to 404 in relationship update/delete, return 404 when a migration id is not found in tenant, and return 404 for foreign API-key revoke; add cross-tenant e2e assertions for these paths.

### F-19 — PATCH relationship by targetId with missing body returns 500 instead of 400

- **Severity:** P3 · **Component:** query-engine · **Memory:** `flxbl:work:showcase-probe-rel-patch-missing-body-500`
- **Expected:** `PATCH /api/v1/dynamic/Workspace/:id/relationships/HAS_TASK/:targetId` without a body should be a 400 validation error (or accept no-op if optional), not a 500.
- **Actual:** No body/body absent → **500** `{"statusCode":500,"error":"Internal Server Error","message":"An unexpected error occurred",…}` for both admin JWT and foreign JWT. With `{"properties":{}}` → 200 (relationship returned). (A foreign JWT with `{properties:{}}` gets the 422 from F-18.)
- **Minimal repro:** `curl -X PATCH .../Workspace/<ws>/relationships/HAS_TASK/<target> -H "Authorization: Bearer $JWT"` (no content-type/body) → 500; add `-H 'content-type: application/json' -d '{"properties":{}}'` → 200.
- **Evidence:** shell transcript at 12:01:58Z (captured in `probe/evidence/isolation2.json` F03 plus this run); the admin no-body case was run directly (500, requestId in transcript).
- **Impact:** Unvalidated optional body can crash the handler path (500, alerts, generic message); minor robustness/validation gap.
- **Suggested improvement:** Make the properties DTO/body optional in the handler or reject missing body with 400; add class-validator pipe coverage; test missing/empty/malformed body.

---

## Non-findings and expected behaviour (do NOT misreport as bugs)

Verified behaviours that held up under probing. Evidence JSON referenced.

### Tenant isolation (all held; no cross-tenant leak or write)
- Foreign JWT (Lead CLI Probe) against Probe Alpha ids: `GET/PUT/PATCH/DELETE /dynamic/Task/:id`, `GET Workspace/:id`, `GET Note/:id`, `GET?tenantId=`, `X-Tenant-Id` header → **404**; target unchanged after PUT/PATCH attempts; target still existed after DELETE attempts. (`isolation.json` T02–T09, T10–T20)
- Query override attempts: foreign JWT with `where.id=alphaTarget` → `data:[]`; `where.tenantId=alpha` → `[]`; `$or` with `tenantId=alpha` → `[]`; top-level `tenantId` → 400 `property tenantId should not exist`; alpha JWT `where.tenantId=B` → `[]`; `?tenantId=B` / `X-Tenant-Id: B` on alpha list → alpha rows only (param/header ignored). (`isolation.json` T13–T20)
- GraphQL: B JWT on alpha path → 404 "Schema not found"; alpha JWT on B path → 404; B on own path `task(id: alphaId)` → `null`; searches/lists for alpha terms → empty; alpha sanity query fine. (`isolation.json` T31–T35)
- Relationships: B JWT reading/creating/patching/deleting alpha relationships → 404 (by-id) or 422 "Source node not found" (by-targetId; status issue F-18), no mutation; with genuine footprint on both sides (scratch B Workspace+Task created then deleted): B→alpha, alpha→B, B→B target etc. all **404** and **no edge created**; each tenant's rel list only contained its own refs (`cross-tenant-rel.json` X04–X10).
- Batch: B JWT batch update/delete with alpha ids did not modify/delete target (`isolation.json` T28–T30); response shape opaque (F-17).
- Search/vector: B search for alpha term → 0; B vector-search on alpha-only `ProbeDoc` entity → 404 (not in B schema); alpha vector `where:{tenantId:…}` → 400 unknown field (vector where rejects system field; inconsistent with /query which allows `tenantId` in where — safe, note only). `vector.json` V14/V15.
- Control-plane: B JWT GET/PUT alpha schema id → 404; openapi spec → 404; user roles → 404; schemas list/?tenantId → 400/only B; alpha migration status → 200 null (F-18); `DELETE` alpha key → 422 (F-18).
- `tenantId` appears in all entity and relationship responses (plus `labels`, `entityType`, `createdAt`, `updatedAt`). This is a system-property exposure, **not a cross-tenant leak** (values are always the caller's tenant). `tenantId` is accepted as a `where` filter in `/query` (allowed system field) but is ANDed with credential tenant; top-level `tenantId` is rejected. No action needed unless product wants system fields hidden.

### Query engine (positive)
- Filters work for `$eq, $neq, $in, $notIn, $contains, $startsWith, $endsWith, $gt, $gte, $lt, $lte, $and, $or, $isNull`, nested logical, booleans/enums/numbers/datetimes (numeric/datetime/string comparisons correct for valid operands). 62-case suite `query.json` Q01–Q20, Q29–Q31.
- Unknown filter field → 422 `SchemaValidationError` naming the field (good). `labels` filter → 422; empty `where` → all rows.
- Sorting ASC/DESC works; null placement is Neo4j default: **ASC nulls last, DESC nulls first** for `dueAt`/`estimateHours` (observed Q35–Q37; not specified in docs — note for UI expectations, not a bug). `orderBy` unknown field is silently ignored (200) — included in F-11.
- `limit`/`offset`: limit 0 → empty; limit -1 → 400; limit 1001 → 400 "limit must not be greater than 1000"; offset -1 → 400; `includeCount` → `totalCount:6` with offset/limit and with cursor envelope; no includeCount → absent (`query.json` Q41–Q47).
- Cursor pagination (Relay): `first`+`after` walks correctly, `hasNextPage`/`hasPreviousPage`/`startCursor`/`endCursor` correct, `last`+`before` correct and returning edges in ascending order, last page hasNextPage false, `includeCount` adds totalCount (6), limit/offset ignored when cursor args present, first>100/first 0/after without first/first+last/invalid cursor → 400 with clear messages; empty result → `edges:[]`, pageInfo false/null; first page hasPreviousPage false, after page true (`cursor.json` C01–C15). Note: forcing `after:null` → 400 "after cursor must be a non-empty string" (reasonable).
- Full-text `search`: token-based full-text, not substring: `apple` → apple task; `ban` → 0; `banana` → 1; `QA1` → all 6 ranked; multiword `QA1 apple` → apple task; `high` (non-searchable enum field) → 0 (only searchable fields indexed); empty string → all rows; `search` + `where` combine (apple+done=false → 1; apple+done=true → 0); Note body `nebula` → 1; Workspace name `Primary` → 1 (`query.json` Q50–Q57, `query2.json` X1–X4, X11). Traversal (`traverse`) acts as a filter on the primary entity: `Workspace` outbound `HAS_TASK` matches; with `where` on target only matching source; `in` from Task back to Workspace works; invalid relationship name → 404; bad direction → 400; it does not return related entities in REST (primary rows only) — consistent with e2e tests (`query.json` Q58–Q62).
- GraphQL parity (tested on v1.0 schema): where equals/not/contains/startsWith/in/isNull, numeric/datetime filter operators, direct enum equality, AND/OR, id lookup, count, aggregate (`_sum/_avg/_min/_max`), nested traversal (`workspaces { tasks(where) notes }`), search, search+where, first/after connection with totalCount, task not found → null, create/update/delete mutations (unquoted enum literal required; variables work), introspection enabled. `graphql.json` G01–G28, `graphql-mut.json` M01–M04. **GraphQL enum filters support only equality** (`priority: high`); `{not: low}` / operator objects fail (G03/G05) while REST supports `$neq/$in/$notIn` on enums — a parity limitation/improvement, not filed as a bug (documented in capability map). GraphQL `where` nested relationship quantifiers (`_some/_none/_every`) exist in SDL; not deeply probed.
- `select` works in **vector search** (REST & GraphQL): unselected fields omitted/null (`vector.json` V03/V20) — contrast F-10.
- `traverse`+`select` in REST /query: select still ignored.

### Vector search (positive)
- REST: topK default 10, topK 3/5/… returned ≤topK; cosine-style `score` (1.0, 0.9969, 0.5) descending; `where` post-filter works (category=greek gives 3); `select` restricts; topK 0/-1/101 → 400 "\"topK\" must be between 1 and 100"; dimension mismatch → 400 friendly; missing vector/field → 400; non-vector field → 400; unknown field → 400; unknown entity → 404; API-key scope enforcement works for vector-search (taskRead key → 403; entity:*:read → 200). `vector.json` V01–V17.
- GraphQL vector search exists (`probeDocVectorSearch`) and works for valid inputs, including where + select + scores; validation gap is F-12.

### Files (verified end-to-end)
- `POST /api/v1/files/upload-url {fileName,mimeType,sizeBytes}` → 200 `{fileId, uploadUrl}` (note: field is `fileId`, not `id`; upload URL points to MinIO `localhost:9000`); `PUT` to presigned URL → 200; `POST /files/:id/confirm` → 200 metadata (`sizeBytes` reflects actual 21 vs requested 22); `GET /files/:id/download-url` → 200 `{url}` and GET downloads exact content; `GET /files/:id`, `GET /files` list, `DELETE /files/:id` → 204, then 404. Viewer (tenant member) can fetch metadata and download-url for a file uploaded by admin (tenant-wide file access; note as policy observation, not filed). `files-webhooks.json` W01–W11.
- Webhooks: localhost/private targets are **rejected** by the URL validator (`400 targetUrl must be an HTTPS URL with a valid public TLD`) for `http://127.0.0.1`, `https://localhost`, `http://localhost` (good SSRF protection; ALLOW_INSECURE_WEBHOOK_TARGETS not enabled here). Because of that, **delivery, signature verification, retries on failure, and rotation delivery were not verified locally** (no safe allowed target used; external URLs avoided). Webhook CRUD auth gap is F-04. No entity events were fired while the test webhook existed.

### Identity lifecycle (verified; documented gaps)
- Schema identity entity (`Member`: isIdentity, identifierField email, PASSWORD field) via additive v1.3.0; lifecycle: register 201 `{id,message}` → verification email with 64-hex token; login before verify → 403 `ACCOUNT_NOT_VERIFIED`; `POST /identity/:tenantId/verify {token}` wrong token → 400 `TOKEN_ERROR`, correct → 200 `{verified:true}`; login `{identifier,email?…}` → 200 `{accessToken, refreshToken, expiresIn, user}` (PASSWORD redacted, `_isVerified:true`, entityType/tenantId); `GET /identity/:tenantId/me` → 200 (password redacted); refresh → 200 new accessToken + rotated refreshToken; duplicate register 409; wrong password 401; logout 200 then refresh 401. `identity.json` I01–I19.
- Cross-tenant end-user token: `/identity/<B>/me` → 401; refresh on B → 401. Dynamic REST `GET/POST /dynamic` with end-user token → 401 "Authentication required"; Dynamic GraphQL with end-user token → 401 "Authentication required"; `/auth/me` → 401. **The documented gap "end-user tokens rejected by Dynamic REST/GraphQL" is confirmed** (capability gap / improvement request, not filed as a new bug because it is known/documented; note in capability map).
- Logout only revokes the refresh token; the access token remains valid for `/me` until its 15-min expiry (observed I16). This matches the endpoint description ("Revokes the refresh token, preventing it from being used to generate new access tokens") → **expected, not a bug**; note for docs.
- Identity config GET/PUT works for admin; identity config GET lazily created a default config row with `id:""` at first call (observed at 11:52Z; likely upsert-on-read). Minor observation; not filed.

### Schema evolution (positive, with F-05/F-06 exceptions)
- `flxbl schema diff schema.v2.json --json` reports added entity + field, no breakingChanges; `flxbl schema migrate --file v2.json --yes --json` → schema v1.1.0, migration PENDING→IN_PROGRESS→COMPLETED (0.25s, 8/8 nodes), older v1.0.0 → SUPERSEDED; `GET /schemas` shows new ACTIVE + old SUPERSEDED; old data preserved; new optional field `reviewNote` appears on old nodes (default ""), PATCH/query work on it; new ProbeDoc entity created with 8-dim vector; `flxbl schema migration-status <id> --json` works; `schema versions --json` works; `schema show --json` works. `schema-evolution.json` S01–S09.
- Breaking v1.2.0 (remove Task.estimateHours): diff lists `breakingChanges` (FIELD_REMOVED "Data in this field will be lost"); no `--yes` → exit 7 BREAKING_CHANGE; schema v1.2.0 stays PENDING_MIGRATION and v1.1.0 ACTIVE (no auto-apply); old field still queryable *before* 503 issue (F-05); after execute → COMPLETED (progress 100; processedNodes 5/8 — those were the nodes that had the property), v1.2.0 ACTIVE, v1.1.0/v1.0.0 SUPERSEDED; 8 Task nodes preserved with all other fields; removed field filter → 422 "Field 'estimateHours' not found"; old `reviewNote` value preserved. `schema-evolution.json` S10–S18, `schema-recover.json` R1–R15.
- Draft/inactive visibility: pending v1.2.0 visible via `GET /schemas` but not active; dynamic API blocked while pending is F-05.
- Not covered / unverified: migration failure/retry (couldn't safely induce), activation race, unique constraints (no schema-level unique-constraint option found in the DTO/examples), rollback.

### RBAC basics (positive, with F-04/F-07/F-08 exceptions)
- Roles API: admin created `QAViewer` (entity:*:read, relationship:*:read) and `QAEditor` (read/create/update entity, read/create/update relationship) → 201; `GET /users/:id/roles` readback works. `rbac-setup.json`.
- Viewer: GET Task list/by-id, POST /query, GraphQL tasks, rel list → 200; POST/PATCH/DELETE entity → 403 with explicit permission messages; rel create → 403; GraphQL createTask → FORBIDDEN; POST /roles & GET /users & POST /users/invite → 403; GET /schemas → 200; GET /keys → own keys [] (viewer can create keys only within own permissions: `entity:Task:create` scope → 403 SCOPE_EXCEEDS_PERMISSIONS; `entity:Task:read` → 201). `rbac.json` R01–R17.
- Editor: POST create 201, PATCH 200, DELETE 403, rel create 201, GraphQL createTask 200, GET /schemas 200, GET /users 403; `rbac.json` R18–R26.
- User with zero roles: all dynamic reads 403, GraphQL FORBIDDEN, /auth/me 200 (`rbac.json` R27–R31).
- API keys: revoked key → 401; expired key → 401; scoped read/write/create/delete enforcement on REST + GraphQL root works; relationship scopes keyed by RELATIONSHIP name (relationship:HAS_TASK:create works; relationship:Workspace:read rejected 400 "Relationship 'Workspace' does not exist"); bad ops/entities → 400; `*` wildcard works data-plane and gets 403 on control-plane reads/writes; `entity:*:read` / `entity:Task:*` / `relationship:HAS_TASK:read` work as expected. `apikeys.json` K01–K52, `wildcard-key.json` WK01–WK10. (Exceptions: empty-scope F-09, nested F-02, GraphQL rel mutation F-03, wildcard docs F-16.)

### CLI / DX (verified, with F-14/F-15 and existing memory items)
- Installed `flxbl` 0.9.0 (`FLXBL_*` env + token store): `whoami --json` with JWT → 200-style `{email,userId,tenantId,tenantName,instanceUrl,method:"jwt"}` exit 0; `context --json` full tenant/schema/endpoints payload; `schema show --json` JSON; `schema show --format json` pretty JSON + stderr deprecation warning, exit 0; `schema versions --json` `{count,versions}`; `schema diff --json`; `schema migrate`/`migration-status` (F-06 exception); `generate --output … --json` (JWT) exit 0, 8 files (`entities.ts`, `create-dtos.ts`, `enums.ts`, `relationships.ts`, `query-types.ts`, `client.ts`, `index.ts`, `_metadata.json`); `graphql "<query>" --json` JWT works; `api spec --json` valid OpenAPI; `api graphql-schema` works; `entity list Task --limit 1 --json` works with API key; `doctor --json` with JWT ok; missing token store → exit 3 `AUTH_REQUIRED`; unknown command → exit 2; `login --email` non-TTY → exit 2 with usage message (documented TTY-only); `login --api-key` → F-14.
- Verified existing drift (not re-filed; referenced): installed 0.9.0 reads `FLXBL_INSTANCE_URL/FLXBL_API_KEY/FLXBL_TOKEN_PATH`; monorepo `packages/cli/bin/schemapod` 0.9.0 reads `SCHEMAPOD_*` only — `node packages/cli/bin/schemapod whoami --json` with `FLXBL_API_KEY` alone → exit 3 `AUTH_REQUIRED` (ignores FLXBL_API_KEY), with `SCHEMAPOD_INSTANCE_URL/SCHEMAPOD_API_KEY` → `{method:"api_key",scoped:true,apiKeyPrefix:…}` exit 0. Installed `whoami` with only a data-plane API key → exit 4 `AUTH_EXPIRED`; workspace source returns scoped:true. → existing WorkItems `flxbl:work:showcase-cli-env-publish-drift`, `flxbl:work:showcase-cli-api-key-control-plane`, `flxbl:work:packages-scoped-key-whoami` (done; published package lag).
- API-key-only CLI workflows: `flxbl generate` with key-only (even with `-t tenantId`) → exit 1 generic `API_ERROR "Insufficient permissions. Check your API key scope."`; `flxbl graphql` with key-only and no `-t` → same generic error; with `-t <tenantId>` → works; `flxbl doctor` with key-only → auth ok, `schema-checks` fail, exit 1; `flxbl data`/`entity list` with key work. These are already captured by `flxbl:work:showcase-cli-api-key-control-plane` (errors could name the `-t`/JWT requirement; generate can't work with API key at all). Not duplicated.
- `flxbl api graphql-schema` with API key + `-t` works; `api spec --json` with JWT works.
- CLI `schema create` activated:false while ACTIVE — lead's existing WorkItem `flxbl:work:showcase-schema-create-active-state`; not re-run/duplicated.
- `flxbl whoami --json` with API key exits 4 (installed) — same as above; not duplicated.

### Admin UI (Playwright headless, chrome channel; screenshots in `probe/evidence/ui-*.png`)
- Real-user flow verified: `/login` renders (Email/Password, Google SSO, Create account, Forgot password); sign in with Probe Alpha admin → dashboard shows active schema v1.3.0, totals, telemetry, quick actions; no console errors on login/dashboard; sidebar nav (Dashboard, Schemas, Data Explorer, Webhooks, API Keys, Audit Log, Users & Roles → Users/Roles, Profile, Settings, Billing) works.
- Pages: `/schemas` lists 4 versions with ACTIVE/SUPERSEDED badges + entity/relationship counts (v1.3.0 ACTIVE, v1.2.0/1.1.0/1.0.0 SUPERSEDED); `/data` Data Explorer entity sidebar (Workspace, Task, Note, ProbeDoc, Member), clicking Task loads 8 records with search/sort/pagination UI, reviewNote column shown; `/api-keys` lists keys + `Create API Key` dialog with name, prefix, per-entity/relationship permission matrix, expiry; created `ui-probe-key` via UI (0 scopes) → 201 and row appeared, no plaintext leak into our logs (masked); `/webhooks` empty state; `/audit-log` shows Member CREATED/UPDATED rows; `/users` 4 accounts; `/roles` 3 roles; `/profile`, `/settings`, `/billing` render (billing showed "Projects 4 of 1 used" on trial — only observed, not investigated); no failed API responses. `ui-routes.json`, `ui-interactions.json`, screenshots.
- Dashboard identity metrics card: **correct** — with one verified end-user it showed Total Users 1, Verified 1, Unverified 0, This Week 1, Verification Rate 100% (`ui-identity-card.png`; card `innerText` confirms the numbers precede their labels). My first flattened-text read looked off; do not report as bug.
- Dev-console React warning on `/api-keys` (repeated): "A props object containing a 'key' prop is being spread into JSX…" (dev-only warning from a Mantine/React 19 pattern; not user-facing). Not filed; minor frontend hygiene.
- UI copy contradiction: API-key dialog says "Keys with no scopes will have no access" — contradicts F-09 observation; include as evidence for F-09.
- Data Explorer page uses its own layout without the global sidebar (own entity sidebar + breadcrumb); clicking global nav text from that page is not possible until navigating back — expected design, not a bug. Observed only via Playwright navigation, not a UX defect claim.
- Not verified via UI: invite-user submission, schema edit/migration UI, webhook creation via UI (needs public HTTPS URL; form not exercised), billing/upgrade (external Paddle; not exercised), viewer-role UI state.

### GraphQL / OpenAPI contract
- Introspection enabled (`__schema`, query/mutation types). Mutations generated for all entities (+ relationship add/remove) and tested with admin; GraphQL error shape includes `message`, `locations`, `extensions{code,errorId,originalError,stack}` (F-13). GraphQL wrong-tenant path → 404 "Schema not found" before execution. GraphQL end-user token → 401.
- OpenAPI: `GET /api/v1/schemas/:id/openapi.json` and `flxbl api spec --json` serve spec; validation errors on live API are mostly consistent (`statusCode, timestamp, path, method, error, code, message, requestId`; GraphQL differs). Not exhaustively diffed against live errors. Cursor envelope in docs (README) matches tested responses (`edges/pageInfo/totalCount`, `{data,totalCount}` for offset/limit).
- Admin UI built assets vs dev server: UI served from `http://localhost:5173` (Vite dev) during session. Not tested production build.

---

## Existing WorkItems that overlap (not duplicated)

- `flxbl:work:showcase-cli-env-publish-drift` — `FLXBL_*` vs `SCHEMAPOD_*` env and installed-vs-workspace CLI drift at 0.9.0 (my `whoami`/env observations add evidence: installed `whoami` API-key → exit 4 AUTH_EXPIRED; workspace reads SCHEMAPOD_* only, `scoped:true`).
- `flxbl:work:showcase-cli-api-key-control-plane` — API-key-only CLI workflows: `graphql` needs `-t`; `generate`/doctor fail with generic "Insufficient permissions. Check your API key scope." My transcripts confirm; not re-filed.
- `flxbl:work:showcase-schema-create-active-state` — `schema create` reports `activated:false` while ACTIVE (lead); observed in code path, not re-run.
- `flxbl:work:showcase-register-throttle-ux` — registration throttle (lead); my session hit it too (register-ip limit 5/hour, retryAfter 60 misreports), then lead cleared; not re-filed.
- `flxbl:work:control-plane-rbac` (done) — F-04 are residual gaps in controllers not covered by that work; F-04 filed separately.
- `flxbl:work:identity-metrics-aggregate` (open) — its concern (dashboard identity metrics) was checked; the card is correct in this live run (Verified 1 / Unverified 0 / rate 100%), so no new evidence/bug; the `_isVerified` filter rejection via `/query` was reproduced (422) but is the known hook limitation.
- `flxbl:work:packages-scoped-key-whoami` (done) — workspace source `whoami` returns `scoped:true`; installed 0.9.0 still AUTH_EXPIRED (drift); not re-filed.
- `flxbl:work:rest-cursor-pagination-parity` (done) — cursor pagination now works; verified in `cursor.json`.
- `flxbl:work:query-filter-builder-logical-depth` (done) — not re-tested for depth limits.
- `flxbl:work:dataplane-lock-and-vector-residuals` (open) — residual vector cache/lock issues out of scope; not touched.

## Test hygiene / cleanup

- No secrets, tokens, API keys, password hashes, or JWT values are stored in this document, memory records, or copied evidence (evidence JSONs were scrubbed of token/key values before copy; `ui-auth-state.json` is NOT copied).
- Probe Alpha was mutated for tests: schema evolved v1.0.0→v1.1.0→v1.2.0→v1.3.0 (final active v1.3.0 with Member identity entity); QAViewer/QAEditor roles and probe.* users created; QA records/keys/probe docs created; disposable target task deleted; the test webhook deleted; the wildcard control-plane key revoked. Lead CLI Probe: two scratch nodes + one relationship created and deleted (X11–X13); nothing else written.
- Not tested / unverified listed in CAPABILITY-MAP.md as UNVERIFIED (webhook delivery/signature/retry due to SSRF-enforced target policy, migration failure/retry, activation race, unique constraints, queue pause/resume, billing, production build, GraphQL depth limits).
