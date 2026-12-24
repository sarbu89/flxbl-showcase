# Shared local-dev helpers (internal)

Small helpers used during the 19 Dec 2026 showcase build to provision and seed demo tenants on the
local FLXBL dev stack and to run the portfolio audit. Kept for reproducibility — not part of the
public product surface. The current front page is [`../README.md`](../README.md); the 24 Dec 2026
relaunch record is [`../docs/relaunch-2026-12-24.md`](../docs/relaunch-2026-12-24.md).

## Current tooling (24 Dec 2026)

- Apps use **`@sarbu89/client@0.7.0`** and the current **`@sarbu89/cli@0.10.0`** (`@flxbl-dev/*` was
  the old scope used when these scripts were first written; code and manifests have been migrated).
- Local FLXBL stack used for the build and screenshots: API `http://localhost:3001`
  (health: `GET /health`), admin UI `http://localhost:5173`, MailDev `http://localhost:1080`
  (`GET http://localhost:1080/api/email`), data services in Docker.
- Demo tenants live on that local stack; the apps' dev servers are `:5181` (RelayDesk), `:5182`
  (FieldLedger), `:5183` (ShiftKind), `:5184` (HireLoop), `:5185` (Stockroom). Gallery: `:5180`.

**Never print or commit `.secrets/*`, JWTs, API keys or token-store contents.** `.secrets/` is
gitignored; demo accounts all use the public password `DemoPass2026!`.

## Scripts

| Script | Purpose |
|---|---|
| `provision.mjs <project>/provision.config.json` | Register tenant admin → read activation code from MailDev → activate → create first schema → activate → create API key. Writes `<app>/.secrets/<tenant>.json` + token stores (idempotent for existing credentials). `instanceUrl` comes from the config. |
| `seed-token.mjs` | Writes a CLI token store for a tenant from the provisioned secrets (for `flxbl` schema/codegen work). |
| `audit-showcase.mjs` | Read-only portfolio audit: logs in as each demo tenant, checks active schema version + counts + cross-tenant isolation; writes `../docs/audit-evidence.json`. |

Provisioning a **new** instance for a public demo uses the same flow with `instanceUrl` pointed at
that instance (plus whatever invite/registration settings that instance enforces) and each app's
`seed.mjs` (`<APP>_INSTANCE_URL`). See [`../deploy/README.md`](../deploy/README.md) §2.

## Notes from the original build (historical)

The 19 Dec session notes lived here and referred to the installed CLI as `@flxbl-dev/cli@0.9.0`
(reading `FLXBL_INSTANCE_URL`, `FLXBL_API_KEY`, `FLXBL_TOKEN_PATH`). Two gotchas remain useful when
working with the local stack:

- The generated client is produced by the CLI from a tenant JWT token store; codegen and schema
  commands need a JWT, while plain data access can use a scoped API key.
- The local stack is shared — do not restart/kill the backend, admin UI or Docker data services, and
  never run a DB reset against it. Prefer fresh audit tenants for probes.

For the full audit history see [`../docs/SHOWCASE-REPORT.md`](../docs/SHOWCASE-REPORT.md) and
[`../docs/FINDINGS-probe.md`](../docs/FINDINGS-probe.md).
