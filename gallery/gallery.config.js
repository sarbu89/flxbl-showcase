/**
 * FLXBL Showcase gallery — runtime configuration.
 *
 * Read by gallery.js before it wires up the "open demo" links. Edit this file
 * (or run `node deploy/configure-gallery.mjs`) at deploy time.
 *
 *   liveDemoUrls  Explicit per-app live demo URLs. Only Hookboard is live today:
 *                 the public-demo build at /hookboard/. The other apps stay
 *                 source-only until their public demo is approved, so this is
 *                 the only live switch and `demosLive` stays false.
 *   demoBaseUrl   Public base URL where ALL built apps are hosted, each at
 *                 `<demoBaseUrl>/<slug>/` — e.g. "https://showcase.getflxbl.com".
 *                 Leave empty: only Hookboard has an explicit live URL.
 *                 In deploy: `node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live`
 *   demosLive     True only when every `<demoBaseUrl>/<slug>/` URL is actually
 *                 deployed and reachable. Stays false for the phase-6 release.
 *   localDemoUrls Fallback when the gallery is opened from localhost and no
 *                 explicit/live URL exists (the Vite dev servers).
 *
 * No live URL for an app? Its card stays honest ("Live demo · not public yet")
 * and links to the public source — the page never renders a dead demo link.
 */
window.FLXBL_GALLERY_CONFIG = {
  demoBaseUrl: '',
  demosLive: false,
  liveDemoUrls: {
    hookboard: 'https://showcase.getflxbl.com/hookboard/',
  },
  localDemoUrls: {
    relaydesk: 'http://localhost:5181/',
    fieldledger: 'http://localhost:5182/',
    stockroom: 'http://localhost:5185/',
  },
  siteUrl: 'https://getflxbl.com',
  docsUrl: 'https://getflxbl.com/docs/',
  repoUrl: 'https://github.com/sarbu89/flxbl-showcase',
};
