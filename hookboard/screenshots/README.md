# Hookboard screenshots — provenance

Fictional demo data only. No real emails, secrets, tokens, API keys or headers appear in any image.

## Final live set (publish these)

Captured from the deployed public demo at <https://showcase.getflxbl.com/hookboard/> by
`node scripts/capture-live.mjs` **after** the lead/W6 live deploy + seed, with real signed FLXBL
deliveries and the real rate-limit flow — **2026-12-24 22:39:22 UTC (23:39 CET)**, live bundle
`index-rl2cgjQ5.js` + `index-Djzq9VON.css`, **36/36 checks**. Evidence: real Send `ORD-261224-B7E9` →
new `entity.created` (`7ee211ac-5d6…09be`), rows 23→24; real 429 + Retry-After; feed 25 Events after
capture. `live-capture-report.json` records counts/checks (no secrets).

| File | Viewport | Shows |
| --- | --- | --- |
| `hookboard-feed.png` | 1440×1000 | top: hero, Send card, honest live label, newest seeded event |
| `hookboard-event.png` | 1440×1000 | board: event feed rows + selected event detail (sanitised payload, body SHA-256) |
| `hookboard-send-event.png` | 1440×1000 | after a real **Send demo event**: new `entity.created` at top, delivered state |
| `hookboard-ratelimit.png` | 1440×1000 | real `429` + `Retry-After` cooldown state |
| `hookboard-mobile.png` | 390×844 | mobile: honest live label + feed rows |

Copy targets: hub `gallery/shots/hookboard-*.png` (W4), landing `assets-src/showcase/` (W5).
`hookboard-feed.png` is the intended `homeShot`. Live sha256 prefixes: feed `78e193157c6e5fd9`,
event `699f5feb01a99310`, send-event `72342d0f9d424597`, ratelimit `2989c9d0f3ea33b7`, mobile
`e06b97277a74b433`, report `44ae7eeb8fbce264`.

## Local preview set (do NOT publish as live)

`local-feed.png`, `local-event.png`, `local-send-event.png`, `local-mobile.png` (1440×1000 / 390×844)
were captured by `npm run smoke` from the **demo build served locally** against the local receiver with
**synthetic local preview Events** (`seed.mjs fixtures` — they show `evt_local_preview_*`). They are for
layout/design QA only; the shared local dev backend keeps strict webhook targets, so those rows were not
produced by signed deliveries. Never present them as the live demo. They will be overwritten/ignored
once the live set lands.
