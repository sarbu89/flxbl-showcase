# Lead integration verification (19 Dec 2026, ~13:36–13:58 CET)

> **Historical build record — 19 Dec 2026.** Written before the 24 Dec 2026 relaunch pass: the
> `@flxbl-dev/*` package names, localhost-only hub and audit findings reflect that moment. The
> current front page is [`../README.md`](../README.md); the relaunch record is
> [`relaunch-2026-12-24.md`](relaunch-2026-12-24.md). Findings here are the December audit record —
> several were addressed in the relaunch hardening sprint tracked in the private monolith repo.

Everything below was run **from `~/Developer/flxbl-showcase/<app>` after syncing the builders' final
trees**, not from staging. The lead also re-ran the portfolio audit after all E2E runs.

## 1. Typecheck + production build (all pass)

| App | typecheck | build |
|---|---|---|
| RelayDesk (Svelte 5) | `svelte-check` exit 0 | vite build exit 0 — 166.10 kB JS / 55.93 kB CSS |
| FieldLedger (React 19) | `tsc --noEmit` exit 0 | exit 0 — 451.18 kB JS / 62 kB CSS |
| ShiftKind (Vue 3) | `vue-tsc` exit 0 | exit 0 — 239.31 kB JS / 63.98 kB CSS |
| HireLoop (Preact) | `tsc --noEmit` exit 0 | exit 0 — 153.52 kB JS / 63.19 kB CSS |
| Stockroom (vanilla TS) | `tsc --noEmit` exit 0 | exit 0 — 130.03 kB JS / 44.81 kB CSS |

## 2. Playwright E2E from showcase (17/17 tests pass, exit 0)

System Chrome channel, headless (`chromium.launch({ channel: 'chrome', headless: true })`), one worker.
Run serially / spaced because the local **auth login throttle is 10/min per IP** and several
apps share the localhost bucket. RelayDesk and Stockroom pin a per-app `X-Forwarded-For` in their
Vite dev proxy to isolate their bucket.

| App | Command | Result |
|---|---|---|
| RelayDesk | `cd relaydesk && npx playwright test` | **2 passed** (19.7s) — happy path + sign-in/switch/isolation |
| FieldLedger | `cd fieldledger && npx playwright test` | **2 passed** (8.6s) after lead fixes below |
| ShiftKind | `cd shiftkind && npx playwright test` | **5 passed** (18.7s), clean exit 0 this run |
| HireLoop | `cd hireloop && npx playwright test` | **4 passed** (8.0s) after lead test hardening below |
| Stockroom | `cd stockroom && npx playwright test` | **4 passed** (19.4s) |

Logs: `/tmp/lead-verify-<app>-e2e*.log`; builder evidence remains in each app's `README.md` + `verification/`.

## 3. Portfolio multitenancy audit — `_shared/audit-showcase.mjs` → `docs/audit-evidence.json`

- **10 tenants / 5 apps**, every active schema at **v1.1.0 (`ACTIVE`)** after the additive v2 migration.
- **30/30 cross-tenant `GET /api/v1/dynamic/{Entity}/{id}` attempts returned 404** (3 entities × both directions × 5 apps), performed with the other tenant's real JWT.
- Per-tenant token → `/auth/me` tenantId matches the provisioned tenant in all 10 cases.
- No audit failures; no throttle waits on the final run.
- Final counts (post-E2E; E2E is additive in some apps): see `docs/audit-evidence.json` — e.g. RelayDesk 58/60
  records; FieldLedger 56/50; ShiftKind 167/129; HireLoop 128/123; Stockroom 67/64. Seeded baselines
  are in each app's README.

## 4. Computer-use (CUA) real-user walkthroughs

All five apps were exercised as a real user in a Chrome **incognito window via window-level CUA**
(no `app.activate`, no app-level keyboard; `setValue`/`invoke`/`getScreenshot` only).

- RelayDesk (5874), ShiftKind (5894), Stockroom (5912): completed by the builder agents
  (screenshots `screenshots/cua-*.png`).
- **FieldLedger (5885) and HireLoop (5903): completed by the lead** — both windows had returned a
  blank surface/AX tree after navigation; performing the advertised `AXRaise` on the window and
  invoking its Reload button restored rendering (background paint/occlusion quirk, not an app bug).
  Lead saved: FieldLedger `screenshots/cua-lead-01..05-*.png`, HireLoop
  `screenshots/cua-lead-01..03-*.png`.
  - FieldLedger: Apex demo sign-in → dashboard (KPI + GraphQL crew workload + v2 SLA/risk) → Work
    orders list → WO detail (assignment edge shift/hours, v2 fields) → Switch workspace → Harbor
    Mechanical → old Apex URL shows **"Work order not found in this workspace"** → Harbor list (13).
  - HireLoop: Northstar People overview → Switch workspace → TalentBridge Search overview →
    Pipeline board (Sourced/Screening/Interview/Offer/Hired/Closed).

## 5. Integration fixes made by the lead (app/test only — no FLXBL source edits)

1. **FieldLedger `src/components/ui.tsx`:** `Modal` rendered `children` but never `footer`, so every
   modal using the footer prop had no action buttons (create work order, assign/edit assignment, log
   inspection, add site/asset/team). Added `{footer ? <div className="modal-foot">{footer}</div> : null}`.
   The happy-path E2E ran again green. (App bug in the builder's rewrite — not a FLXBL finding.)
2. **FieldLedger `tests/fieldledger.spec.ts`:** switching workspace while on `/work-orders` keeps
   that route in Harbor (correct workspace-scoped behaviour) — the test then expected a dashboard;
   it now clicks the exact `Overview` link first (strict-mode match). No product change.
3. **HireLoop `tests/hireloop.spec.ts`:** after E2E runs grew the talent pool, `Figma` can fall
   outside the default top-12 skill chips → the test clicks `All N skills` if needed; the new-application
   modal's open-effect can set its default role a tick after paint → test waits for the select to be
   initialised, selects the target role and asserts the value. No product change.
4. CUA window raise+reload trick described above.

## 6. Clean-up / hygiene

- Removed builder scratch dirs from the FLXBL repo (`.hireloop-build/`, `.shiftkind-staging/`);
  `git status --short` in `~/Developer/flxbl-monolith` is clean — no FLXBL source files were modified.
- `.secrets/` is gitignored in every app; secret scan for JWT-shaped strings or full API-key
  literals in all non-`.secrets`/non-`node_modules` files found **0** matches.
- All five app dev servers + hub were restarted from the showcase paths (ports 5180–5185).
- Builder staging in `/tmp` is left in place for the session (not part of the deliverable).

## 7. Still not verified / honest gaps

- The Compose `backend`/`frontend` containers were not built/started (ports 3001/5173 were already
  used by the hot-reload dev servers); the Docker data plane + local dev servers were used (see the `STACK.md` snapshot in git history).
- Probe coverage limits stand: webhook delivery/signature/retry could not be exercised (SSRF guard
  requires public HTTPS), migration failure/retry and activation races, unique constraints.
- E2E tests are additive in HireLoop/ShiftKind/FieldLedger — some E2E-created rows remain (counts in
  `audit-evidence.json`) and the HireLoop pipeline screenshot shows a few `Maya E2E …` cards.
- RBAC/Viewer and API-key integration demos were skipped by builders after the probe found broken
  invite activation and Viewer control-plane writes.
- The E2E teardown hangs seen by builders (Playwright worker lingering after download tests) did not
  reproduce in the lead's final runs; noted as environment flakiness rather than resolved.
