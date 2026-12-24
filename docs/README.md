# Docs — index

This folder holds the **19 December 2026 build + audit record** for the five showcase apps, plus
the relaunch notes. Most of it is historical: it was written before the 24 Dec 2026 relaunch pass,
when the apps still used the old `@flxbl-dev/*` package scope and the hub was localhost-only.

## Current

| Doc | What |
|---|---|
| [`../README.md`](../README.md) | Showcase front page: apps, schema story, build archive, local run, links |
| [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md) | 24 Dec 2026 relaunch: scope migration, gallery, fresh screenshots, privacy scan, deploy dry-run, owner gates |
| [`../deploy/README.md`](../deploy/README.md) | Deploy runbook: §0 the live static hub copy (`/opt/flxbl/showcase`); §1–§8 the owner-gated app-hosting bundle (Caddy + compose + build/smoke/configure) |
| [`../gallery/`](../gallery/) | The public gallery / hub (static) |

## Build & audit record — 19 Dec 2026 (historical)

| Doc | What |
|---|---|
| [`SHOWCASE-REPORT.md`](SHOWCASE-REPORT.md) | Consolidated build report + prioritised remediation plan |
| [`FINDINGS-probe.md`](FINDINGS-probe.md) | 19 probe findings (F-01…F-19) with minimal repro + evidence |
| [`CAPABILITY-MAP.md`](CAPABILITY-MAP.md) | Feature-by-feature capability verification matrix |
| [`LEAD-VERIFICATION.md`](LEAD-VERIFICATION.md) | Final build / typecheck / E2E / audit evidence from the build lead |
| [`PLAN.md`](PLAN.md) | The 5-app portfolio plan and shared app contract |
| [`audit-evidence.json`](audit-evidence.json) | Per-tenant counts and cross-tenant isolation checks (machine-readable) |
| [`../probe/`](../probe/) | Probe scripts, schemas and raw evidence from the adversarial pass |
| [`../_shared/`](../_shared/) | Provisioning / token-seeding / audit helpers used for the build |

**Read these as a record, not as current state.** Two things changed after they were written:

1. **Naming** — the build ran against `@flxbl-dev/cli@0.9.0` and `@flxbl-dev/client@0.6.0`. The
   current npm scope is `@sarbu89/*` (CLI 0.10.0, client 0.7.0). The old names in these historical
   notes are kept as written; active code and manifests have no `@flxbl-dev` references.
2. **Fixes** — the findings are the December audit record. Several (schema lifecycle, WS/RBAC,
   invite/onboarding, client fetch binding, codegen) are addressed in the separate relaunch
   hardening sprint tracked in the private monolith repo. Nothing here is an acceptance claim for
   that work; read the audit and ask what is closed.

The old `HUB-NOTES.md` (curator notes), `STACK.md` (local stack snapshot with old container names)
and `NEXT-SESSION-PROMPT.md` (internal handoff) were internal working notes and were removed in the
24 Dec pass.
