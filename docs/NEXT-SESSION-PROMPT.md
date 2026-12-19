# Prompt for a fresh FLXBL remediation session

You are starting a fresh session on the FLXBL monorepo at `/Users/marko/Developer/flxbl-monolith` (product name FLXBL; code/packages still use SCHEMAPOD names — do not rename). Your job: take the findings from the **2026-12-19 FLXBL Showcase** session and drive them to fixed, tested, verified outcomes, using **parallel agents** with strict architectural discipline and regression coverage. The previous session built five showcase apps and a probe; **it did not modify the monolith**.

## 1. Orient first (15–20 min, read-only)

- Read `AGENTS.md`; load the skills via the `skill` tool and follow them: `flxbl-monolith`, `flxbl-memory`, `flxbl-tenant-security`, `flxbl-query-engine`, `flxbl-schema-evolution`, `flxbl-api-contracts`, `flxbl-control-plane`, `flxbl-debugging`, `flxbl-change-verification` (load `flxbl` too if you inspect consumer apps). Load specialist skills before touching their areas.
- Check `git status --short --branch` and recent history; preserve any uncommitted user work. Verify the six P1 problems still reproduce before fixing anything (findings may be stale or intentionally by design — re-scope/close with evidence, don't force a fix).
- **FLXBL memory** (via the `flxbl_memory` MCP tools only — never connect to the DB directly):
  - Check schema version (`MATCH (v:SchemaVersion) RETURN max(v.version)`) — stop and report if newer than v1.
  - Session: `flxbl:session:2026-12-19-flxbl-showcase` (completed; do not alter its summary).
  - Pull the findings: `MATCH (w:WorkItem) WHERE w.id STARTS WITH 'flxbl:work:showcase-' RETURN w.id, w.priority, w.status, w.title, w.summary` — each summary carries **repro / expected vs actual / impact / fix plan**. Also read the 5 TestRuns and the guideline `flxbl:guideline:showcase-consumer-app-recipe`.
  - `showcase-stockroom-delivery` is a done delivery record; `showcase-shiftkind-codegen-ts2352` and `showcase-fieldledger-graphql-stacktrace` are superseded duplicates — don't reopen them.
- **Showcase evidence** (read-only):
  - `~/Developer/flxbl-showcase/docs/SHOWCASE-REPORT.md` — §7 has the consolidated findings + proposed remediation sequence; §6 probe coverage.
  - `~/Developer/flxbl-showcase/docs/FINDINGS-probe.md` — F-01…F-19 with minimal repro + evidence paths; `docs/CAPABILITY-MAP.md` — what was verified/not.
  - `~/Developer/flxbl-showcase/docs/LEAD-VERIFICATION.md` — final stack/E2E/audit/CUA evidence and gaps.
  - `~/Developer/flxbl-showcase/probe/evidence/`, `probe/scripts/`, `probe/schemas/`; each app's `FINDINGS.md`/`README.md`.
  - The five showcase apps in `~/Developer/flxbl-showcase/<app>/` are real external consumers and a regression fixture — **don't edit them unless a deliberate API change requires it**, and say why.

## 2. Ground rules

- Run Node 24 (`.nvmrc`); use the repo's scripts. On this host npm's default cache may be root-owned — use `npm_config_cache=/tmp/...` if you see EPERM. Never print/commit `.env*` values, tokens, API keys or password hashes; never store secrets in memory.
- Do not reset/rebase/switch branch/delete Docker volumes; no destructive DB resets on existing data. Use the test compose stacks / dedicated scratch tenants for probing. The showcase live stack may still be running (backend `:3001`, admin UI `:5173`, hub `:5180`, apps `:5181–5185`; Docker data plane postgres/neo4j/redis/minio/maildev). Verify before assuming; don't kill it blindly or corrupt showcase tenants (`audit-showcase.mjs` is read-only). If the stack is down, start it per `README.md`/`AGENTS.md` (hot-reload dev mode is the documented setup: Docker data services + local backend/frontend). Watch shared per-IP auth throttles before provisioning: register-ip 5/h, login/default 10/min; MailDev list is `GET http://localhost:1080/api/email`.
- Do not rename SCHEMAPOD→FLXBL. Do not publish npm packages. Do not hand-edit generated outputs (`frontend/src/api/**`, `openapi-spec.*`, `dist/**`, `packages/*/dist`); regenerate them and review the diffs.
- Follow `AGENTS.md` architecture rules: domain is pure; dependencies point inward (presentation→application→domain←infrastructure); application services depend on ports/tokens, not concrete infra; controllers stay thin; every tenant-scoped operation includes `tenantId` and cross-tenant access is 404; use domain errors + structured logger; close Neo4j sessions/convert integers; REST and GraphQL converge on canonical query objects. Preserve existing behavior outside the scope of each fix.
- If a finding is a product/policy decision, choose the least-surprising safe default, document it, and flag it for the owner rather than blocking independent work.
- Do **not** add dated plans/specs/progress docs to the monolith (per `AGENTS.md`); use the memory graph and PR/commit description. No admin/security settings weakened just to make tests pass.

## 3. The 37 WorkItems (pull full summaries from memory)

**P1 — 6 (all open, fix first)**
- `flxbl:work:showcase-probe-query-password-hash-leak`
- `flxbl:work:showcase-probe-graphql-nested-scope-bypass`
- `flxbl:work:showcase-probe-graphql-relationship-scope-mismatch`
- `flxbl:work:showcase-probe-viewer-control-plane-writes`
- `flxbl:work:showcase-probe-breaking-migration-locks-tenant`
- `flxbl:work:showcase-relaydesk-client-fetch-binding`

**P2 — 19 WorkItems (17 open + 1 superseded + 1 delivery done)**
- Auth/security: `showcase-probe-invite-activation-broken`, `showcase-probe-invite-unknown-roles-silent`, `showcase-probe-empty-scope-key-control-plane-reads`, `showcase-probe-cli-login-apikey-no-validation`, `showcase-fieldledger-login-throttle`, `showcase-register-throttle-ux`
- Schema: `showcase-probe-migrate-yes-retry-broken`, `showcase-fieldledger-number-default-zero`, `showcase-hireloop-duplicate-relationship-name`
- Query/data plane: `showcase-probe-query-select-ignored`, `showcase-probe-query-input-validation-gaps`, `showcase-probe-graphql-vector-validation-gap`, `showcase-stockroom-search-or-tokens`, `showcase-shiftkind-fanout-throttle`
- CLI/codegen: `showcase-cli-api-key-control-plane`, `showcase-cli-env-publish-drift`, `showcase-relaydesk-codegen-ts2352` (supersedes `showcase-shiftkind-codegen-ts2352`)
- Done: `showcase-stockroom-delivery` (do not reopen)

**P3 — 12 WorkItems (11 open + 1 superseded)**
- `showcase-probe-graphql-error-stack` (supersedes `showcase-fieldledger-graphql-stacktrace`), `showcase-probe-cli-data-format-json`, `showcase-probe-wildcard-scope-doc-mismatch`, `showcase-probe-batch-opaque-failures`, `showcase-probe-cross-tenant-non404`, `showcase-probe-rel-patch-missing-body-500`, `showcase-schema-create-active-state`, `showcase-hireloop-application-reverse-traversal`, `showcase-hireloop-optional-string-empty-default`, `showcase-relaydesk-migration-progress-units`, `showcase-relaydesk-tenant-throttle-429`

Prefix all IDs with `flxbl:work:`. All are `RECORDED_IN` the old session and `ABOUT` a Component. **Priority: all P1 first, then the P2 clusters that protect the perimeter and contracts; P3 as capacity allows.**

## 4. Parallelization plan (lead does phase 0 before/while spawning)

### Phase 0 — lead / small design pass (do this first)
1. Reproduce the six P1s with a scratch tenant/API calls; note exact file locations (`grep` the finding keywords; don't trust the paths in this prompt blindly).
2. Write a short **authorization & contract decision table** (principal × action × expected outcome) covering: platform user roles, API-key scopes, end-user identity tokens, REST vs GraphQL parity. Decide where enforcement lives (one policy layer, not more one-off controller guards) and what stays 403 vs 404. Decide the migration state machine (serve active while a proposal is `PENDING_MIGRATION`? cancel/execute/recovery), and the CLI auth model (API key tenant resolution, `--tenant`, schema/codegen path, JWT requirement). Record decisions as `Decision` (proposed) in memory and share a 1-page summary with teammates.
3. Build a **write-scope map**: one owner per shared file. Create team tasks with `write_scopes` and `blocked_by`; put P1 tasks first. Start independent streams immediately; do not create a monolithic "fix everything" task.

### Workstreams (6 fix streams + independent QA; 6–7 teammates is plenty)

| Stream | Owns (findings) | Likely code areas | Depends on |
|---|---|---|---|
| **WS-A — Access-control core & control plane** | F-04 viewer control-plane writes (P1), empty-scope API key control-plane reads (P2), shared policy helper + tests | `src/presentation/guards/**`, existing `ControlPlaneAuthorityGuard`/`RolePermissionService`; schema/identity/webhook/audit/keys controllers; tests for 403 matrix | none; publish policy helper early for WS-B |
| **WS-B — GraphQL authorization & error contract** | F-02 nested scope bypass, F-03 relationship scope mismatch (both P1), GraphQL vector validation (P2), GraphQL error stack/error codes (P3) | `src/application/services/graphql/**`, `src/presentation/dynamic-gql/**`, GraphQL error formatter, tests incl. REST↔GraphQL parity | consumes WS-A policy helper/interface; can start with read-only analysis |
| **WS-C — Query/data-plane safety & response contracts** | F-01 password hash leak in `/query` (P1), `select` ignored, filter/input validation gaps, batch opaque failures, relationship PATCH 500, non-404 cross-tenant shapes (P2/P3) | `src/presentation/dynamic-api/**`, query DTO/validation + canonical-query/Cypher layer, entity operation/password handling; tests | none; owns dynamic-api controller |
| **WS-D — Schema evolution safety** | F-05 breaking-migration 503 lockout (P1), F-06 `migrate --yes` retry, optional NUMBER/STRING backfill defaults, duplicate relationship names, `schema create` active-state, migration progress units (P2/P3) | `src/application/services/schema-version/**`, `schema.service`, schema validation/diff, schema controllers, `packages/cli/src/commands/schema/**`; tests | none; may lean on WS-A for admin authority; keep CLI schema commands in this stream |
| **WS-E — Client, codegen, CLI, release/DX** | P1 detached fetch; TS2352 codegen; CLI API-key-only control plane; env/publish drift; `login --api-key` validation; `--format json`; wildcard docs; 429 Retry-After helper if in SDK | `packages/client/**`, `packages/cli/src/codegen/**` + non-schema CLI commands, `packages/shared/**`, package READMEs, conformance tests | none; don't touch `packages/cli/src/commands/schema/**` (WS-D) |
| **WS-F — Auth lifecycle, invites & throttles** | invite activation broken, invite unknown roles silent, login throttle, register throttle UX, X-Forwarded-For trust decision, fan-out/tenant-throttle docs+helpers (P2/P3) | `src/presentation/auth/**`, auth guards/throttler config (`src/app.module.ts`), users/invite/roles services, token store; tests | coordinate with WS-A on admin guards; do not edit the same guard files |
| **WS-G — Independent QA / regression** | no feature code: codify P1 reproductions into durable regression tests near the end; run the REST/GraphQL/tenant-isolation matrix; verify every fix; run final gates; maintain mapping finding→test | new `test/e2e/specs/` or dedicated regression files (disjoint from builders' files); runs `test/integration`, probe scripts, showcase E2E/audit | starts immediately on reproductions; final gate after Wave 1 + Wave 2 |

**Suggested waves:** Wave 1 = all six P1 fixes in parallel (WS-A, B, C, D, E + QA; WS-F can start invite/throttle in parallel if a slot is free). Wave 2 = remaining P2/P3, parallel by stream. Lead keeps integration, conflict resolution, generated artifacts, and final verification. **One writer per shared file**; use `blocked_by` for policy-helper consumers; don't let two agents edit `role-permission.service.ts`, the dynamic-api controller, or `app.module.ts` simultaneously.

### Architecture notes to enforce in reviews
- **Authorization:** centralize the policy decision (principal × action × resource) in one application/domain policy surface that REST and GraphQL both call; keep existing users/roles/keys guards intact. API-key scopes and role permissions intersect; deny-by-default; 403 vs 404 consistent; end-user identity tokens stay rejected on dynamic APIs unless explicitly decided otherwise. No security decision only in UI. Test every controller/route in the matrix, including negative cases.
- **Redaction/projections:** fix once at the service/projection boundary so `/query`, traverse/envelope, export, batch and vector all inherit it; never treat REST `select` as a security control. Validate `select` names or drop the field.
- **Query validation:** schema-aware operand validation (arrays for `$in`/`$notIn`, ISO dates, booleans for `$isNull`, strings for string operators, known `orderBy`), 400/422 not 500; never leak raw Cypher/tenant ids; GraphQL must reuse REST vector-search validation and `BAD_USER_INPUT`; REST↔GraphQL parity tests.
- **Schema evolution:** make the migration state machine explicit and centralized; serve the active schema while a proposal is only `PENDING_MIGRATION` (quiesce only while actually migrating); provide cancel + CLI `--yes` recovery; align `schema create` state + CLI output; optional `ADD_FIELD` defaults (`NUMBER`→null, `STRING`→null) or documented equivalent; duplicate relationship-name validation with a clean 422; progress units consistent.
- **Client/SDK:** bind stored fetch; emit type-safe relationship helpers or `unknown` casts that pass strict TS; add browser-mode regression test; add `retryAfter` on API error + bounded 429 helper for idempotent calls; stop requiring app-level workarounds.
- **CLI:** publish a command × auth matrix; derive tenant from an API key claim or accept `--tenant`; make codegen work from a data-plane schema endpoint or fail with an actionable JWT hint; validate `login --api-key`; unify env prefix (accept aliases if needed); align docs (`--json`, not `--format json`); don't publish, but note release/version tasks.
- **Contracts:** when DTO/OpenAPI changes, run `npm run generate:openapi` then `cd frontend && npm run generate-api`; review generated diffs; update CLI/SDK conformance/fixtures; update affected tests.

## 5. Testing & regression requirements (non-negotiable)

- **Every fixed finding gets a regression test** that fails before the fix (or an explicit reproduction recorded) and passes after. Map WorkItem → test file/name in the memory update.
  - unit beside source (`src/**/*.spec.ts`); integration under `test/integration/**` for repos/tenant boundaries; backend E2E under `test/e2e/specs/**` for HTTP/GraphQL behaviors; negative authorization matrix tests for security fixes (Viewer, API-key scopes, empty scopes, cross-tenant 404).
  - REST↔GraphQL parity tests for shared semantics (scopes, filters, select, vector validation, error shape).
  - Browser-mode test for the SDK fetch bug (jsdom/Playwright) and strict `tsc --noEmit` fixture over generated client output.
  - Migration tests: unconfirmed breaking proposal keeps reads 200, confirm executes, cancel/retry works, data preserved, progress units consistent.
- Do not weaken/delete existing tests or guards to pass. Do not extend architecture-boundary allowlists to hide a leak. Keep backward compatibility unless the finding explicitly calls for a change; if a deliberate contract change affects the showcase consumers, update only what's needed and call it out.
- Continuous targeted runs; at milestones run the gates from `flxbl-change-verification`: `npm run typecheck`, `npm run build`, `npm run test`, `npm run lint`, `npm run format`, relevant integration/E2E (`test:integration*` / `test:e2e` with the test compose stack), frontend `typecheck` + `build` + `test -- --run` when generated client/DTOs change, workspace packages typecheck/build/tests/conformance. Regenerate OpenAPI/frontend client after API changes and review diffs. Follow `flxbl-change-verification` before declaring any change complete; independent review by someone other than the author for security fixes.
- **External regression after fixes:** `node ~/Developer/flxbl-showcase/_shared/audit-showcase.mjs` (expect 0 failures, 30/30 cross-tenant GET-by-id → 404, 10 tenants ACTIVE at v1.1.0) and the five showcase Playwright suites (17 tests; space runs because of shared login throttle; RelayDesk and Stockroom pin X-Forwarded-For). Also adapt the probe matrix (`probe/scripts`, `probe/evidence`) into durable repo tests rather than relying on stale tenant state.
- If a check can't run (Docker/test stack unavailable), say so explicitly — never claim a green gate without fresh evidence.

## 6. Team workflow & deliverables

- Use Agent Teams (`team_task_create` with `write_scopes`/`blocked_by`, claims with latest revision, complete on evidence). Lead owns final integration/review; keep tasks small and vertically complete; don't spawn more workers than disjoint scopes.
- Do not write memory progress chatter; use the `flxbl-memory` skill at start and end: a **new Session node** for this session; mark claimed WorkItems `in_progress`; when done, update status + append what changed/evidence; add `TestRun` nodes with real counts/commands/outcomes, `VERIFIED`/`FAILED_FOR` edges, `Decision` nodes (proposed) for the authorization/migration/CLI choices, `Guideline` if reusable. Don't modify the old session's summary. Do not create duplicates for existing WorkItems; new findings get new `flxbl:work:...` ids. Read back at close and confirm no secrets.
- **Final reply:** a concise report — P1/P2/P3 fixed vs still open (WorkItem ids + tests), decisions made, exact gate results/commands, remaining risks, new follow-ups, files changed; plus a pointer to the new Session/memory evidence.
- First response expected **before** launching the team: verify state; read memory + evidence; reproduce (or show already fixed) the six P1s; return a short implementation plan with workstream table, write scopes, dependencies, wave schedule and any decisions that need the owner. Then start Wave 1.
