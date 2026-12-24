/**
 * FLXBL Showcase gallery — runtime configuration.
 *
 * Read by gallery.js before it wires up the "open demo" links. Edit this file
 * (or run `node deploy/configure-gallery.mjs`) at deploy time.
 *
 *   demoBaseUrl   Public base URL where the built apps are hosted, each at
 *                 `<demoBaseUrl>/<slug>/` — e.g. "https://showcase.getflxbl.com".
 *                 Leave empty until the owner approves public demo hosting.
 *                 In deploy: `node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live`
 *   demosLive     True only when the demo URLs are actually deployed and reachable.
 *   localDemoUrls Fallback when the gallery is opened from localhost and no
 *                 public base URL is configured (the Vite dev servers).
 *
 * No live URL configured anywhere? The cards stay honest ("Live demo · launching
 * soon") and link to the public source — the page never renders a dead demo link.
 */
window.FLXBL_GALLERY_CONFIG = {
  demoBaseUrl: '',
  demosLive: false,
  localDemoUrls: {
    relaydesk: 'http://localhost:5181/',
    fieldledger: 'http://localhost:5182/',
    stockroom: 'http://localhost:5185/',
  },
  siteUrl: 'https://getflxbl.com',
  docsUrl: 'https://getflxbl.com/docs/',
  repoUrl: 'https://github.com/sarbu89/flxbl-showcase',
};
