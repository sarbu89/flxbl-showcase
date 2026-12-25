# Beacon screenshots

Real app captures (no mockups), produced by `../scripts/capture-live.mjs` (Playwright · system Chrome · headless).

| File | Viewport | State shown |
| --- | --- | --- |
| `beacon-room.png` | 1440×1000 | Seeded room: 6 signals (active first), selected `Checkout API returning 502s across EU region` with its 3-update timeline, empty "No events yet" live wire, connection pill `Live`. |
| `beacon-wire.png` | 1440×1000 | Second tab raised `Payments API p99 rising in eu-west-1`, posted a mitigation and acknowledged it. Tab A shows the live signal selected + 3 wire rows (`incidentUpdated`, `incidentUpdateCreated`, `incidentCreated`) and `7 / 24 signals`. |
| `beacon-mobile.png` | 390×844 | Selected signal detail at 390: back button, chips, title, meta, summary, status action, timeline; wire collapsed (`<details>` closed). |

`live-capture-report.json` records the capture checks: no console errors, overflow 0 at both widths, pill `live`,
mobile wire open=false, and the wire row kinds seen in the second-tab shot.

## Status — LIVE recapture (2026-12-25 18:35 CET)

These three PNGs are the **live recapture** from `https://showcase.getflxbl.com/beacon/` after the v0.8.0
deploy + smoke cleanup (room at 6 incidents / 13 updates). `live-capture-report.json` is the live run:
`base: https://showcase.getflxbl.com/beacon/`, `consoleErrors: []`, room `6` incidents / pill `live` / overflow `0`;
wire `7` incidents / `3` wire rows (`incidentUpdated`, `incidentUpdateCreated`, `incidentCreated`) / overflow `0`;
mobile `390x844` / overflow `0` / wire open=false / detail visible. The temporary signal + update the wire shot
creates were deleted via REST right after; the live room was verified back at 6 incidents / 13 updates / 0 orphans.

| File | Dimensions | sha256 |
| --- | --- | --- |
| `beacon-room.png` | 1440×1000 | `85e25cfc09c920194b2d7c7e6b8d6adf47dc6a17ff4d35805e36945370c9e7ab` |
| `beacon-wire.png` | 1440×1000 | `3a05592064ee57a6ec4f86c6080ef47d48e145552218bc14983886375e02e6d5` |
| `beacon-mobile.png` | 390×844 | `25e6b69c92b51d871fa2ccd45de5649f6a95d8d1b0d188f1e20191560a63d9a5` |

The same three files (byte-identical sha256) were copied to `../gallery/shots/beacon-{room,wire,mobile}.png` for the
hub. The earlier local-dev capture has been replaced by this live set. To recapture again after any change:

```bash
# from beacon/ — defaults to the live base + live API
node scripts/capture-live.mjs
```

The script's wire shot creates **one temporary** signal + one timeline update in the room through the UI, captures,
then deletes both via the REST API (looked up by title; seed rows are never touched) and asserts no console errors.
