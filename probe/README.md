# FLXBL showcase — capability probe (adversarial QA) artifacts

Agent: `probe` · Session: 2026-12-19 · Tenant: **Probe Alpha** (`showcase.probe.alpha@example.com`, tenant `eedf88fc-88db-463b-b19e-e424da8b1e55`) · Foreign tenant: **Lead CLI Probe** (`/tmp/lead-cli-probe/cred.json`, tenant `4cb3cbdc-2be9-4cea-854e-f97c5787507a`, read-only JWT + 2 scratch nodes since deleted).

Deliverables:
- `../docs/CAPABILITY-MAP.md` — feature inventory (verified/partial/failed/unverified) + errors/frictions.
- `../docs/FINDINGS-probe.md` — 19 detailed findings (5 P1, 8 P2, 6 P3) + non-findings + coverage limits.
- Memory: 19 WorkItems `flxbl:work:showcase-probe-*` (kind bug, status open), each `ABOUT` security / query-engine / schema-validation / cli-dx / developer-docs and `RECORDED_IN` `flxbl:session:2026-12-19-flxbl-showcase`; read back 19/19/19.
- `evidence/` — scrubbed JSON evidence per suite + logs + admin UI screenshots. **No tokens, API keys, JWTs or password hashes** (scrubbed: JWT → `<REDACTED_JWT>`, keys → `schemapod_<REDACTED_KEY>`, hashes → `$2b$<REDACTED_HASH>`; cursors are base64, not secrets). `ui-auth-state.json` (contains JWT) is deliberately NOT copied.
- `scripts/` — the Node/shell scripts used (reproduce against a live stack; they read credentials from `.secrets`/`/tmp/flxbl-probe/secrets`; no secrets embedded). Note: paths in scripts reference `/tmp/flxbl-probe/...` as used during the session.
- `schemas/` — probe schema v1.0.0, v1.1.0 (add reviewNote + ProbeDoc VECTOR(8)), v1.2.0 (breaking: remove Task.estimateHours), v1.3.0 (add identity Member).

## Evidence index (JSON rows use stable IDs referenced by FINDINGS-probe.md)
- `query.json` Q01–Q62 — REST /query filters, validation, sort, limit, select, search, traverse (v1.0.0 schema).
- `query2.json` X1–X11 — search+where, select, orderBy, system-field filters.
- `cursor.json` C01–C15 — cursor pagination (first/after/last/before/pageInfo/includeCount/bounds).
- `graphql.json` G01–G30 + `graphql-mut.json` M01–M05 — GraphQL parity, errors, mutations.
- `schema-evolution.json` S01–S18 + `schema-evolution.log` + `schema-recover.json` R1–R15 — v1.0→v1.1→v1.2 additive/breaking migrations, 503 lockout, recovery.
- `vector.json` V01–V23 — REST + GraphQL vector search (ProbeDoc 8-dim).
- `apikeys.json` K01–K52 — key creation scope validation + REST/GraphQL enforcement, control plane, expiry/revoke.
- `wildcard-key.json` WK01–WK10 — wildcard key control-plane 403.
- `escalation.json` E01–E22 — Viewer schema/identity-config/webhook/audit probes; empty-scope key control-plane matrix.
- `rbac-setup.json` (roles + invites) · `rbac.json` R01–R31 (Viewer/Editor/norole enforcement) — RBAC.
- `isolation.json` T01–T46 · `isolation2.json` F01–F10 · `cross-tenant-rel.json` X01–X13 — cross-tenant attack matrix (foreign JWT = Lead CLI Probe).
- `files-webhooks.json` W01–W21 — files end-to-end; webhook target validation + CRUD (via Viewer).
- `identity.json` I01–I19 — end-user register/verify/login/me/refresh/logout/cross-tenant/dynamic-API rejection.
- `password-leak.json` PW01–PW10 — PASSWORD hash in POST /query (bcrypt presence/length only, hash redacted).
- `graphql-rel-perm.json`, `graphql-rel-perm2.json` P01–P06 — GraphQL relationship permission vs REST.
- `ui-*.png`, `ui-routes.json`, `ui-pages.json`, `ui-interactions.json`, `ui-dashboard-after.json` — admin UI via Playwright headless (chrome channel): login, dashboard, pages, Data Explorer Task table, API-key dialog/create.
- `cli-suite-transcript.md` — installed `flxbl` 0.9.0 vs workspace CLI outputs/exit codes.
- `alpha-v2.graphql` / `foreign.graphql` — SDL after v1.3.0 / foreign SDL.

## Probe Alpha final state (mutations made by this probe, all owned/scratch)
- Schema evolved: v1.0.0 → v1.1.0 (add Task.reviewNote, ProbeDoc VECTOR(8)) → v1.2.0 (breaking, remove Task.estimateHours) → v1.3.0 (add identity entity `Member`). Final active **v1.3.0**; older versions SUPERSEDED.
- Added roles `QAViewer` (entity/relationship read) and `QAEditor` (read/create/update, no delete); invited + activated users `showcase.probe.viewer@example.com`, `showcase.probe.editor@example.com`, `showcase.probe.norole@example.com` (the last with zero roles — F-08). Admin `showcase.probe.alpha@example.com` unchanged.
- Added QA records: `QA1 …` Tasks/Notes/ProbeDocs/Member; QA API keys `probe-qa-*` (some revoked, some active; an empty-scope key and a couple of scoped keys left for inspection; `probe-qa-wild-control` revoked); `ui-probe-key` (0 scopes, created via UI); `ui-probe-key` left in key list.
- Deleted disposable target Task and test webhook; restored schema description + identity config after Viewer escalation tests.
- Lead CLI Probe: created 1 scratch Workspace + 1 scratch Task + their relationship, then deleted them (X11–X13); nothing else written.

## Environment / caveats
- Backend `localhost:3001` dev server; admin UI `localhost:5173`; MailDev `localhost:1080`; MinIO `:9000`; memory graph via MCP only.
- The file sandbox for this subagent did not permit writing to `~/Developer/flxbl-showcase` during the session, so deliverables were staged in `/tmp/flxbl-probe/{docs,probe-out}` for the lead to copy into `docs/` and `probe/`.
- Webhook delivery/signature/retry could not be tested: localhost/private targets are rejected (SSRF guard) and ALLOW_INSECURE_WEBHOOK_TARGETS is off; external URLs were avoided.
- No secrets are present in this bundle. If you re-run the scripts, provide your own credentials in the paths they reference.
