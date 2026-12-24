# FLXBL canonical brand set (phase 2)

**Source of record:** this folder. The canonical mark is the FLXBL Showcase tri-node
mark (ink rounded tile, lime / paper / orange nodes, paper connecting lines) and the
FLXBL wordmark stays the landing's heavy, tight lettering: **Inter Tight, weight 800,
letter-spacing -0.045em**. Geometry is taken from `flxbl-showcase/gallery/favicon.svg`
(32×32 viewBox; tile rx 7; lines 1.5px at .55; nodes r 2.9 at 9/10.5, 23/10.5, 16/22.5).

No blue "F", no four-node hub. The mark is the same at every size; on ink surfaces
the tile flips to paper and the paper node flips to ink so the three-node geometry
stays legible (lime stays top-left, orange stays bottom).

```
phase2/brand/
  src/                         canonical editable SVGs + outlined wordmark
    flxbl-mark.svg             mark-only, ink rounded-square tile (canonical)
    flxbl-mark-paper.svg       inverse paper tile for ink/dark surfaces
    flxbl-mark-transparent.svg tri-node, no tile (light surfaces; paper node has ink ring)
    flxbl-mark-mono-ink.svg    single-colour ink, no tile
    flxbl-mark-mono-paper.svg  single-colour paper, no tile
    flxbl-app-icon.svg         full-bleed ink square, mark at 0.9 scale (maskable/apple)
    flxbl-wordmark.path.txt    FLXBL as Inter Tight 800 outlines at 100px, -0.045em
  generate.mjs                 reproducible generator (sharp + Playwright)
  dist/svg/                    all 8 SVGs incl. flxbl-lockup-light.svg / -dark.svg
  dist/png/                    favicon-16/32, icon-192/512, apple-touch-icon 180,
                               icon-maskable-512
  dist/og/                     flxbl-og-1200x630.png, flxbl-showcase-og-1200x630.png
  qa/                          contact-sheet.png, brand QA evidence
```

## Regenerate

```bash
cd /Users/marko/Developer/flxbl-launch-audit-2026-12-24/phase2/brand
node generate.mjs               # rebuild dist + sync landing/showcase copies + social cards
node generate.mjs --no-social   # icons/SVGs only (no Chromium)
node generate.mjs --no-sync     # only rebuild this bundle's dist/
# override repos if moved:
FLXBL_SITE_DIR=/path/flxbl-site FLXBL_SHOWCASE_DIR=/path/flxbl-showcase node generate.mjs
```

Dependencies (`sharp`, `playwright`, Chrome) are resolved from the landing repo's
`node_modules`; set `FLXBL_SITE_DIR` first if the layout changes. Fonts for the
social cards/wordmark outlines come from `flxbl-site/src/assets/fonts`
(Instrument Serif, Inter Tight, JetBrains Mono — all OFL, served locally from
`src/assets/fonts`).

To reproduce the wordmark outlines: instantiate the variable Inter Tight font at
`wght=800`, draw each glyph (`F L X B L`) at 100px with the browser-measured glyph
x-positions for `letter-spacing:-0.045em`, then store the path in
`src/flxbl-wordmark.path.txt`. The landing's `Wordmark.astro` keeps live text with the
same CSS so it remains selectable/SEO-visible; the lockup SVGs use these outlines so
they work without the font installed.

## What gets synced

| Target | Files |
|---|---|
| `flxbl-site/public/` | `favicon.svg`, `favicon-16.png`, `favicon-32.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` |
| `flxbl-site/src/assets/brand/` | all 8 SVGs (marks + lockups + app icon) + `flxbl-wordmark.path.txt` |
| `flxbl-showcase/gallery/` | `favicon.svg`, `favicon-16.png`, `favicon-32.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` |
| `flxbl-showcase/gallery/brand/` | all 8 SVGs (header uses `favicon.svg`; footer uses `brand/flxbl-mark-paper.svg`) |
| `flxbl-showcase/gallery/shots/og-cover.png` | `dist/og/flxbl-showcase-og-1200x630.png` — see the phase-6 note below: re-rendered on 24 Dec 2026 as the four-product cover |

**Phase-6 OG cover note (24 Dec 2026):** `gallery/shots/og-cover.png` is the one file here that is
no longer byte-identical to the phase-2 brand dist. It was re-rendered from the same 1200×630
social-card template with the four-product copy — “Four working products. One schema each.” ·
RelayDesk · FieldLedger · Stockroom · Hookboard — by `phase6/qa/hub/make-og-cover.mjs`, because the
hub's hero is now “Four products.” and the old three-product card no longer matched. Every other
synced brand asset above still matches the canonical tri-node kit.

Hand-synced declarations (not overwritten by the generator): landing
`public/manifest.webmanifest` and `src/components/Seo.astro` icon links; showcase
`gallery/manifest.webmanifest`, favicon/apple/manifest links + `og:image:alt`; landing
`scripts/og.mjs` reads the canonical mirror for its ten 1200×630 page cards and icon
set. `scripts/og.mjs` pricing card copy is price-free (`Pricing is TBD. Talk to us.`).

## Design notes

- `flxbl-mark.svg` is the favicon and every mark-only appearance; `flxbl-app-icon.svg`
  removes the rounded corners for Android maskable / iOS apple-touch (no transparency).
- `flxbl-lockup-light.svg` is for paper backgrounds (ink tile + ink wordmark);
  `flxbl-lockup-dark.svg` is for ink backgrounds (paper tile + paper wordmark).
- The landing `Wordmark.astro` inlines the mark with CSS variables so the same
  component works in the paper header and the `.on-ink` footer (paper tile, ink lines
  and paper node becoming ink).
- Social cards are 1200×630 PNG, are pricing-free and carry only the three tier names;
  the landing's per-page OG cards are generated separately by
  `flxbl-site/scripts/og.mjs`.
