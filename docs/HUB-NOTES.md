# FLXBL Showcase hub — curation notes (curator, 19 Dec 2026)

## Where the final files are

Staging is authoritative: **my sandbox still blocks writes to `~/Developer/flxbl-showcase`** (tested: `touch` → `Operation not permitted`, and the write tool is refused), so the lead must copy. Nothing in `~/Developer/flxbl-showcase` was modified by me.

```
/tmp/showcase-curation/
├── hub/
│   ├── index.html          ← the whole hub: 106 KB, inline CSS + tiny vanilla JS, no external assets/fonts/CDNs
│   └── shots/              ← 5 live app screenshots, 1440×1000 PNG, referenced by ./shots/<slug>.png
│       ├── relaydesk.png  fieldledger.png  shiftkind.png  hireloop.png  stockroom.png
├── HUB-NOTES.md            ← this file
├── shots/                  ← verification screenshots (1440 / 900 / 390 sections, full pages, cases) + verify-final.json
├── appshots/               ← originals of the 5 app screenshots
├── shoot.cjs / shoot2.cjs / shoot3.cjs  ← Playwright capture scripts (system Chrome)
└── index.skeleton.bak.html, serve.log, serve.pid
```

**Exact copy command (from any shell with write access):**

```bash
cp -R /tmp/showcase-curation/hub/. ~/Developer/flxbl-showcase/hub/
```

This overwrites `hub/index.html` and adds `hub/shots/` (leaves `serve-hub.mjs`, `.serve.pid`, `.serve.log` intact). `serve-hub.mjs` already serves `.png` and sends `Cache-Control: no-store`, so **no server restart is needed** — just reload `http://localhost:5180/`.

Post-copy smoke check:

```bash
ls ~/Developer/flxbl-showcase/hub/shots/            # 5 png files
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5180/
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5180/shots/relaydesk.png
```

Verified on a spare server at `http://127.0.0.1:5190` (never used 5180–5185 for serving and did not touch running servers).

## What is in the page

Single self-contained editorial "product studio case-study index" — ink/paper palette, Iowan Old Style/Palatino serif display + system sans + mono metadata, one accent colour per app, CSS grain, slow capability marquee, reveal-on-scroll, scroll-spy-free sticky top bar. All content is static HTML; the small JS only enhances (reveal safety-net, copy buttons).

Sections / anchors (all exist, all nav + footer links resolve):

| # | id | What |
|---|---|---|
| — | `top` | Sticky top bar: FLXBL mark (a "spine" of five nodes), section nav, "Live local demo" pill. |
| — | — | **Hero**: kicker "Showcase · December 2026" + Vol. 01 / 19 Dec 2026, H1 "Five products. One spine.", lede (five real multi-tenant products, local FLXBL stack, two isolated tenant workspaces), live/reviewable line, CTAs, the five-app "index" spine (jumps to `#relaydesk` … `#stockroom`), stats strip (05 / 10 / 01 / v1→v2). Decorative capability marquee below. |
| 01 | `#index` (`#relaydesk`, `#fieldledger`, `#shiftkind`, `#hireloop`, `#stockroom`) | Five case-study rows: number, vertical, one-line pitch, `<dl>` Vertical / Frontend / Complexity (dots + text) / Entities, 4 capability tags, big per-app-coloured CTA, framed plate with live app screenshot (or inline CSS art fallback) + "Fig. 0N" caption. |
| 02 | `#workspaces` | Shared demo password chip (`DemoPass2026!`, copy button), 10-account table (5 `<tbody>` groups × 2 workspaces: workspace name, sign-in email, copy button), notes on one-click workspace switching and tenant isolation. |
| 03 | `#built` | 3-step request path (browser → FLXBL Dynamic REST/GraphQL (JWT) → tenant schema graph), then 4 mechanics: generated typed SDK, schema evolution v1→v2, two tenants per schema, local stack links (API 3001 docs / admin 5173 / MailDev 1080). |
| 04 | `#findings` | Two ledgers: **What FLXBL did well** (6 items + "verdict" aside) and **What we'd fix next** (6 crisp items with P1/P2 pills and memory/FINDINGS refs). |
| 05 | `#review` | Five-step review guide + "Verification shelf" links to admin UI, MailDev, API docs. |
| — | footer | Repo paths, local-only/fictional-demo note, password, date, stack links, "Five products. One spine." |

**Preserved agent anchors** (same ids + URLs as the old skeleton, same tab, same accessible name):
`open-relaydesk` → `http://localhost:5181/` · `open-fieldledger` → `:5182` · `open-shiftkind` → `:5183` · `open-hireloop` → `:5184` · `open-stockroom` → `:5185`. Accessible name of each is `Open <App> →` (arrow is `aria-hidden`; `innerText` is "Open RelayDesk →").

**External links** only to verified local targets: 5181–5185, 5173, 1080, 3001 (`/api/docs`, `/health` text only). All were 200 at 13:29. MailDev `/` returns 404 to `curl` without an HTML Accept header but 200 `text/html` with `Accept: text/html` (browser). No links to unserved `docs/*` files — `docs/FINDINGS-probe.md`, `docs/CAPABILITY-MAP.md`, `docs/SHOWCASE-REPORT.md` are mentioned as `<code>` text only. No external/CDN/font requests.

## Screenshot slots (important)

- Slot pattern: **`hub/shots/<slug>.png`** for `relaydesk`, `fieldledger`, `shiftkind`, `hireloop`, `stockroom`.
- Each `<figure class="plate">` has a bespoke inline CSS/SVG-art mini dashboard in the background and an `<img class="plate__shot" src="./shots/<slug>.png" … onerror="this.remove()">` layered on top. **If the file exists, the screenshot replaces the art; if it fails/missing, the art shows.** So: to remove a screenshot just delete that file; to add new ones drop them in with the same names (4:3 crop via `object-fit: cover`, `object-position: top center`; 1440×1000 works well).
- Shipped screenshots were captured by me on **19 Dec 2026, ~13:24–13:25**, from **workspace A** on each live app after one-click sign-in: relaydesk = Northwind Digital overview, fieldledger = Apex Facilities overview, shiftkind = Riverside Mutual Aid overview, hireloop = TalentBridge Search overview, stockroom = Cedar & Co. Hardware overview. Unedited full browser windows (1440×1000), no PII/secrets (demo accounts only).
- Known cosmetic dirt in the captured app state: **ShiftKind** shows a few builder E2E rows (`E2E Community Lunch 824516`, `E2E Community Kitchen 969198`); **RelayDesk** "Recent activity" includes one `E2E zqmxudtbpu — Offline arrival notifications (edited)` row; Stockroom's own sidebar label still reads "SCHEMA V1.1". They are illegible at plate size, but replace the shot if the builder cleans the data (or delete `shots/shiftkind.png` etc. to fall back to art).
- If the lead later has cleaner screenshots, same names, overwrite; no HTML change needed.

## Verification done (with evidence)

- **Playwright + system Chrome** (`channel:'chrome', headless:true`), hub served from `/tmp/showcase-curation/hub` on `127.0.0.1:5190`.
- **1440×900**: page 9,885 px tall; `scrollWidth == 1440`; 0 elements overflowing; 0 `[data-reveal]` left hidden after walk. Screens: `shots/1440-hero.png`, `1440-index.png`, `1440-case-*.png`, `1440-workspaces.png`, `1440-built.png`, `1440-notes-full.png`, `1440-findings.png`, `1440-review.png`, `1440-footer.png`, `1440-full.png`.
- **900×900**: page 13,470 px tall (single-column cases, steps 3+2, mech 2×2); `scrollWidth == 900`; no horizontal overflow. Screens: `shots/900-*.png` incl. `900-full.png`.
- **390×844** spot check: no page-level horizontal scroll (`html.scrollWidth == 390`; demo table scrolls inside its `role=region` wrapper). Not a target width, but checked.
- All 5 `shots/<slug>.png` load after scroll (`ok: true` in `shots/verify-final.json`); if removed the inline art fallback is what renders (that is what the first screenshot pass reviewed and it looked good in its own right).
- **Interactions**: demo-password copy → `#copy-status` announced "Copied DemoPass2026! to the clipboard.", class `is-copied` applied, resets; first email copy works; buttons have accessible names. Keyboard Tab order starts Skip → brand → nav → hero CTA → spine rows → case CTAs; `:focus-visible` computes `solid 2px rgb(220,247,111)`.
- **A11y/structure**: `lang=en`, 1 `<h1>`, logical h2→h3→h4, no duplicate ids, no empty links/buttons, every `href="#…"` resolves, 34 links total, no JS console/page errors (only the expected 404 attempts for missing shot slots before they are removed — none missing now).
- 5 app servers (5181–5185), admin UI (5173), API docs (3001/api/docs), health (3001/health), MailDev with HTML Accept (1080) all 200 at 13:29.

## Things the lead may want to refresh / confirm before publish

1. **Schema-v2 claim**: hub copy says every app moved v1→v2 (and the art plates mention targetQuarter/confidence, slaHours/safetyRisk, transportNeeded/emergencyContact, visaSponsorship/equityBand, binCode/abcClass). At 13:15 the staging `schema.json` for FieldLedger and ShiftKind was still 1.0.0, while by 13:24 their dashboards read "schema v2" and the other three were already 1.1.0. Confirm all five completed the v2 migration (and that these field names are right) before publishing; otherwise soften the "Each app moved…" line in "What FLXBL did well" and the evolution mechanic card.
2. **Findings digest**: updated 13:17–13:24 from memory + `docs/FINDINGS-probe.md` (19 probe findings: 5 P1, 8 P2, 6 P3) and the 4 CLI/registration WorkItems. Six "fix next" items are deliberately a digest, not the full list:
   - P1 Authorization at the edges (F-02/03/04/09)
   - P1 Secrets/internals leak (F-01/13)
   - P1 Pending migration locks tenant + migrate retry + schema-create state (F-05/06 + `showcase-schema-create-active-state`)
   - P2 Query contract + generated client (F-10/11; TS2352 + `Illegal invocation` came from the lead relay, not a WorkItem I could find — ref says "builder reports")
   - P2 CLI automation & drift (F-14/15 + `showcase-cli-api-key-control-plane`, `showcase-cli-env-publish-drift`)
   - P2 Onboarding: signup throttle + invite (F-07/08 + `showcase-register-throttle-ux`)
   All refs are plain text, not links. If `docs/SHOWCASE-REPORT.md` changes wording/counts, edit the `#findings` section; it is isolated between clearly-marked comments (`REFRESH NOTE` near line ~1070). I did not include every probe finding (e.g. GraphQL vector validation F-12, wildcard scope F-16, batch opaque failures F-17, cross-tenant non-404 F-18, rel PATCH 500 F-19, CLI login --api-key no validation F-14 is mentioned, `--format json` F-15 mentioned) — the footnote points at `docs/FINDINGS-probe.md` for the rest.
3. **`docs/SHOWCASE-REPORT.md` did not exist at 13:29** (only `FINDINGS-probe.md`, `CAPABILITY-MAP.md`, `STACK.md`, `PLAN.md`, `audit-evidence.json`). The hub only mentions the path as text; it will be correct once the lead writes it.
4. **`docs/FINDINGS-probe.md` is now in `~/Developer/flxbl-showcase/docs/`** (I read it there at 13:15) — not served by the hub; mentioned as code text only.
5. **Did-well #4 wording** was softened to "found no read or write leak — only a few non-404 error shapes left to tidy" to reflect probe F-18 (isolation held; error shapes deviate). The flow step still says `a cross-tenant id returns 404` (true for dynamic record ids; a few control-plane paths are 422/200-null per F-18) and the workspace tip says a record id answers 404. If you want pedantic accuracy, change the flow line to "a cross-tenant record id returns 404".
6. **Counts in copy**: "19 findings — five of them P1" matches `docs/FINDINGS-probe.md` as published at 13:15. If the report adds findings, update the intro sentence and optionally the footnote.
7. **Date / edition copy** is literal "December 2026", "19 Dec 2026", "Vol. 01" in hero/footer; no JS clock is used. Change if the edition changes.
8. **Screenshot refresh** — see "Screenshot slots" above. If the lead has newer/cleaner app shots, overwrite `hub/shots/<slug>.png`. If the lead prefers the inline art, delete `hub/shots/` (all five) for a consistent art-only edit.

## What I did not verify

- I did **not** sign in to tenant B on any app or exercise isolation flows myself; that relies on the builders' E2E + `docs/audit-evidence.json` + probe F-18. I did sign in to workspace A on all five via each login screen's one-click button (to capture the shots) — all five worked.
- I did not click the five "Open <App>" links from the hub in a browser session (anchors/hrefs and target URLs checked; all 200). They are plain same-tab `<a>` links, same as the old skeleton.
- I did not test the offline case (it needs only localhost; no external requests except to localhost ports — confirmed no external hosts in DOM).
- I did not test browsers other than Chrome; no Safari/Firefox checks. `color-mix()` and container queries (CSS `cqw`) are used and are fine in current Chrome/system Chrome; Safari 16.4+/Firefox 110+ also support both.
- I did not measure Lighthouse/axe; manual a11y checks above only.
- I did not verify the literal claims in the "What FLXBL did well" bullets against every app (they are from PLAN/README/memory/builder evidence + my review of app dashboards at 13:24); the schema-v2 point (#1 above) is the main one to confirm.
- Any screenshot content beyond what is visible in the image files (e.g. current DB state) is not verified.
