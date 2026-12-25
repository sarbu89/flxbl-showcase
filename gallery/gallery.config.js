/**
 * FLXBL Showcase gallery — runtime configuration.
 * WRITTEN BY deploy/configure-gallery.mjs on 2026-12-25T11:19:12.888Z.
 * Reset the defaults with: node deploy/configure-gallery.mjs --reset
 *
 * Phase 8 (25 Dec 2026): the three original deep dives are live at
 * <demoBaseUrl>/<slug>/ (RelayDesk, FieldLedger, Stockroom — two isolated demo
 * workspaces each), alongside Hookboard at liveDemoUrls.hookboard.
 * Phase 10 (25 Dec 2026): Beacon joins as the fifth live demo at
 * <demoBaseUrl>/beacon/ (realtime incident room, one live demo workspace).
 * ShiftKind and HireLoop stay source-only and have no live button here.
 */
window.FLXBL_GALLERY_CONFIG = {
  "demoBaseUrl": "https://showcase.getflxbl.com",
  "demosLive": true,
  "liveDemoUrls": {
    "hookboard": "https://showcase.getflxbl.com/hookboard/"
  },
  "localDemoUrls": {
    "relaydesk": "http://localhost:5181/",
    "fieldledger": "http://localhost:5182/",
    "stockroom": "http://localhost:5185/",
    "beacon": "http://localhost:5187/"
  },
  "siteUrl": "https://getflxbl.com",
  "docsUrl": "https://getflxbl.com/docs/",
  "repoUrl": "https://github.com/sarbu89/flxbl-showcase"
};
