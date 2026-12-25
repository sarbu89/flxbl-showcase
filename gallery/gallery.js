/**
 * FLXBL Showcase gallery — progressive enhancement only.
 *
 * 1. Resolves each "open demo" link per slug from gallery.config.js:
 *      - liveDemoUrls[slug] set        -> explicit live URL   ("Open live demo")
 *      - demosLive + demoBaseUrl       -> <demoBaseUrl>/<slug>/ ("Open live demo")
 *      - opened on localhost, no live  -> local Vite server   ("Open local demo")
 *      - otherwise                     -> no link is shown; the card keeps its
 *                                         "not public yet" state and the source
 *                                         link. Never a dead link.
 *    Live today (phase 8 + phase 10): RelayDesk, FieldLedger and Stockroom via
 *    demosLive + demoBaseUrl (two isolated demo workspaces each), Hookboard via
 *    its explicit liveDemoUrls entry, and Beacon via demosLive + demoBaseUrl
 *    (one live demo workspace). ShiftKind and HireLoop stay source-only — no
 *    live button for them.
 * 2. Reveals sections on scroll (skipped with prefers-reduced-motion / no IO).
 */
(function () {
  'use strict';

  var cfg = window.FLXBL_GALLERY_CONFIG || {};
  var host = (window.location.hostname || '').toLowerCase();
  var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  var demoBase = String(cfg.demoBaseUrl || '').replace(/\/+$/, '');
  var live = typeof cfg.demosLive === 'boolean' ? cfg.demosLive : Boolean(demoBase);
  var liveUrls = cfg.liveDemoUrls && typeof cfg.liveDemoUrls === 'object' ? cfg.liveDemoUrls : {};

  /** @param {string} slug @returns {{url: string, kind: 'live'|'local'}|null} */
  function demoFor(slug) {
    var explicit = liveUrls[slug];
    if (typeof explicit === 'string' && explicit) return { url: explicit, kind: 'live' };
    if (live && demoBase) return { url: demoBase + '/' + slug + '/', kind: 'live' };
    if (isLocal && cfg.localDemoUrls && cfg.localDemoUrls[slug]) return { url: cfg.localDemoUrls[slug], kind: 'local' };
    return null;
  }

  // --- demo links ----------------------------------------------------------
  var links = document.querySelectorAll('[data-demo]');
  var liveSlugs = [];
  var localSlugs = [];

  Array.prototype.forEach.call(links, function (link) {
    var slug = link.getAttribute('data-demo');
    var target = demoFor(slug);
    var scope = link.closest('.app') || document;
    var pending = scope.querySelector('[data-demo-pending]');
    var note = scope.querySelector('[data-demo-note]');
    var label = link.querySelector('[data-demo-label]');

    link.setAttribute('data-demo-kind', target ? target.kind : 'pending');

    if (target) {
      if (target.kind === 'live') liveSlugs.push(slug);
      else localSlugs.push(slug);
      link.href = target.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.hidden = false;
      if (label) label.textContent = target.kind === 'live' ? 'Open live demo' : 'Open local demo';
      if (pending) pending.hidden = true;
      if (note) {
        if (slug === 'hookboard') {
          note.textContent =
            'Live demo on a non-Sandbox demo tenant on the shared VPS — not Dedicated-instance verified. Webhooks are off in Sandbox; demo data is fictional and the write is rate-limited. The live build is the feed, event detail and Send demo event — no login, delivery-history or replay console in this patch.';
        } else if (slug === 'beacon') {
          note.textContent =
            'Live demo on a shared-VPS demo workspace — not Dedicated-instance verified. Fictional seeded data; the room is public and writable (24-signal soft cap, operator-only reset). Reconnect triggers a refetch — there is no event replay, no presence and no relationship events; subscriptions are platform-JWT only.';
        } else if (target.kind === 'live') {
          note.textContent =
            'Opens in a new tab. Fictional demo data; the workspaces are writable — please don’t enter real data.';
        } else {
          note.textContent =
            'Running on the local FLXBL stack (API on :3001). No public live demo for this app; the source and screenshots are here.';
        }
      }
    } else {
      link.hidden = true;
      if (pending) pending.hidden = false;
      if (note) {
        note.textContent =
          'Source-only for now: this app has no public live demo. The source, screenshots and audit evidence are here.';
      }
    }
  });

  var state = liveSlugs.length ? 'live' : localSlugs.length ? 'local' : 'pending';
  var root = document.documentElement;
  root.setAttribute('data-demo-state', state);
  root.setAttribute('data-demo-live-count', String(liveSlugs.length));
  root.setAttribute('data-demo-local-count', String(localSlugs.length));

  var statusEl = document.querySelector('[data-demo-status]');
  if (statusEl) {
    if (state === 'live') {
      statusEl.textContent =
        liveSlugs.length === 1 && liveSlugs[0] === 'hookboard'
          ? localSlugs.length
            ? 'Live demo · Hookboard · 3 local previews'
            : 'Live demo · Hookboard · 3 source-only'
          : liveSlugs.length === 5
            ? 'Live demos · 5 apps · 2 source-only'
            : 'Live demos · ' + liveSlugs.length + ' apps';
    } else if (state === 'local') {
      statusEl.textContent = 'Local preview · live demos pending';
    } else {
      statusEl.textContent = 'Public gallery · live demos pending';
    }
  }

  // --- reveal on scroll ----------------------------------------------------
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var items = document.querySelectorAll('.reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    Array.prototype.forEach.call(items, function (el) { el.classList.add('is-in'); });
    return;
  }
  var io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
  );
  Array.prototype.forEach.call(items, function (el) { io.observe(el); });
})();
