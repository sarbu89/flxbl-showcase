/**
 * FLXBL Showcase gallery — progressive enhancement only.
 *
 * 1. Resolves the three "open demo" links from gallery.config.js:
 *      - demoBaseUrl set  -> <demoBaseUrl>/<slug>/          ("Open live demo")
 *      - opened on localhost, no base -> local Vite servers ("Open local demo")
 *      - otherwise        -> no link is shown; the card keeps its "not public yet"
 *                              state and the source link. Never a dead link.
 * 2. Reveals sections on scroll (skipped with prefers-reduced-motion / no IO).
 */
(function () {
  'use strict';

  var cfg = window.FLXBL_GALLERY_CONFIG || {};
  var host = (window.location.hostname || '').toLowerCase();
  var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  var demoBase = String(cfg.demoBaseUrl || '').replace(/\/+$/, '');
  var live = typeof cfg.demosLive === 'boolean' ? cfg.demosLive : Boolean(demoBase);

  /** @param {string} slug @returns {string|null} */
  function demoUrlFor(slug) {
    if (live && demoBase) return demoBase + '/' + slug + '/';
    if (isLocal && cfg.localDemoUrls && cfg.localDemoUrls[slug]) return cfg.localDemoUrls[slug];
    return null;
  }

  var state = live && demoBase ? 'live' : isLocal ? 'local' : 'pending';
  document.documentElement.setAttribute('data-demo-state', state);

  // --- demo links ----------------------------------------------------------
  var statusEl = document.querySelector('[data-demo-status]');
  if (statusEl) {
    statusEl.textContent =
      state === 'live'
        ? 'Live demos · three apps'
        : state === 'local'
          ? 'Local preview · live demos pending'
          : 'Public gallery · live demos pending';
  }

  var links = document.querySelectorAll('[data-demo]');
  Array.prototype.forEach.call(links, function (link) {
    var slug = link.getAttribute('data-demo');
    var url = demoUrlFor(slug);
    var scope = link.closest('.app') || document;
    var pending = scope.querySelector('[data-demo-pending]');
    var note = scope.querySelector('[data-demo-note]');
    var label = link.querySelector('[data-demo-label]');

    if (url) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.hidden = false;
      if (label) label.textContent = state === 'live' ? 'Open live demo' : 'Open local demo';
      if (pending) pending.hidden = true;
      if (note) {
        note.textContent =
          state === 'live'
            ? 'Opens in a new tab. Fictional demo data; the workspaces are writable — please don’t enter real data.'
            : 'Running on the local FLXBL stack (API on :3001). Live demos are not public yet; the source and screenshots are.';
      }
    } else {
      link.hidden = true;
      if (pending) pending.hidden = false;
      if (note) note.textContent = 'Live demo links switch on when the public demo is approved. The source and screenshots are here now.';
    }
  });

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
