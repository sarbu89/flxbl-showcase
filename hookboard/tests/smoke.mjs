#!/usr/bin/env node
/**
 * Local browser smoke for Hookboard (Playwright, chromium).
 *
 * Runs against the demo build served by `vite preview` on :5186 + the local
 * receiver on :5196 + the local FLXBL dev backend (seeded via `seed.mjs
 * fixtures`). It is a LOCAL smoke: the preview Events are synthetic local
 * fixtures (the shared local backend rejects localhost webhook targets while
 * ALLOW_INSECURE_WEBHOOK_TARGETS is off), so the real signed-delivery proof is
 * the live VPS run. What this proves: production bundle boots, same-origin BFF
 * calls work, feed/detail/send/queued states render, no console errors, no
 * horizontal overflow at 390, no credentials in the browser, no `/api` calls.
 *
 * Usage: npm run smoke [-- --no-build] [-- --keep]
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const SHOTS = path.join(APP, 'screenshots');
const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const keep = args.includes('--keep');

const RECEIVER = 'http://127.0.0.1:5196';
const BASE = 'http://127.0.0.1:5186';
const APP_URL = `${BASE}/hookboard/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}\n`);
  if (!ok) process.exitCode = 1;
}

async function waitFor(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch {
      /* retry */
    }
    await sleep(300);
  }
  return false;
}

const spawned = [];
function spawnBg(cmd, argv, opts = {}) {
  const child = spawn(cmd, argv, { cwd: APP, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  let out = '';
  child.stdout?.on('data', (d) => (out += String(d)));
  child.stderr?.on('data', (d) => (out += String(d)));
  child._out = () => out;
  spawned.push(child);
  return child;
}

async function ensureServers() {
  if (!(await waitFor(`${RECEIVER}/healthz`, 1500))) {
    console.log('starting receiver (node --env-file-if-exists=.env.local receiver/server.mjs)…');
    spawnBg(process.execPath, ['--env-file-if-exists=.env.local', 'receiver/server.mjs']);
    if (!(await waitFor(`${RECEIVER}/healthz`, 15000))) throw new Error(`receiver did not become healthy on ${RECEIVER}`);
  }
  if (!(await waitFor(`${BASE}/hookboard/`, 1500))) {
    if (!noBuild) {
      console.log('building demo bundle (vite build, VITE_HOOKBOARD_DEMO_MODE=1)…');
      const build = spawnSync('npm', ['run', 'build:demo'], { cwd: APP, stdio: 'inherit' });
      if (build.status !== 0) throw new Error('build:demo failed');
    }
    console.log('starting preview server on 127.0.0.1:5186…');
    spawnBg('npm', ['run', 'preview', '--', '--host', '127.0.0.1']);
    if (!(await waitFor(`${BASE}/hookboard/`, 15000))) throw new Error(`preview server did not start on ${BASE}`);
  }
}

function attachWatchers(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const requests = [];
  const badResponses = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('request', (req) => {
    const url = req.url();
    let u;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    requests.push({
      url,
      pathname: u.pathname,
      origin: u.origin,
      method: req.method(),
      headers: req.headers(),
      postData: req.postData(),
    });
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().startsWith(BASE)) badResponses.push(`${res.status()} ${res.url()}`);
  });
  return { consoleErrors, pageErrors, requests, badResponses };
}

async function waitForFeed(page, min = 3) {
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="event-row"]').length >= n, min, {
    timeout: 15000,
  });
}

async function run() {
  await ensureServers();
  fs.mkdirSync(SHOTS, { recursive: true });

  const browser = await chromium.launch();
  try {
    /* ------------------------------ Desktop ------------------------------ */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const w = attachWatchers(page);

    const resp = await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    check('demo build loads on /hookboard/ (HTTP 200)', resp?.status() === 200, `status=${resp?.status()}`);
    await waitForFeed(page, 3);
    await page.waitForSelector('[data-testid="event-detail"]', { timeout: 10000 });

    check('page is the demo build (data-mode=demo)', (await page.locator('.page').getAttribute('data-mode')) === 'demo');
    check('demo banner carries the honest label', (await page.locator('[data-testid="demo-banner"]').innerText()).includes('not Dedicated-instance verified'));
    check('Sandbox webhooks-off wording present', (await page.locator('[data-testid="demo-banner"]').innerText()).includes('Webhooks are off in Sandbox'));
    check('no local setup panel in the demo build', (await page.locator('[data-testid="local-setup"]').count()) === 0);
    check('no login/password inputs', (await page.locator('input[type="password"]').count()) === 0);

    const rowCount = await page.locator('[data-testid="event-row"]').count();
    check('feed renders the local preview Events (>= 8)', rowCount >= 8, `${rowCount} rows`);
    const firstRowText = await page.locator('[data-testid="event-row"]').first().innerText();
    check('newest event is first and summarised', /ORD-2048/.test(firstRowText) && /entity\.created/.test(firstRowText), firstRowText.replace(/\n/g, ' | ').slice(0, 110));
    const statEvents = await page.locator('[data-testid="stat-events"]').innerText();
    check('hero stat reflects the feed count', statEvents === String(rowCount).padStart(2, '0'), `stat=${statEvents} rows=${rowCount}`);

    // Screenshot 1 — top of the page (hero + send card + honest banner + first rows).
    await page.screenshot({ path: path.join(SHOTS, 'local-feed.png') });

    // Select an event and verify detail.
    await page.locator('[data-testid="event-row"]').first().click();
    await page.waitForFunction(() => !!document.querySelector('[data-testid="event-detail"]'));
    const detail = await page.locator('[data-testid="event-detail"]').textContent();
    check('event detail shows the selected event + payload', detail.includes('Order ORD-2048 created') && detail.includes('ORD-2048') && detail.includes('Sanitised payload'), detail.slice(0, 140));
    check('event detail shows body SHA-256 + HMAC note', /[0-9a-f]{64}/.test(detail) && detail.includes('Signature verified over the raw body'));
    check('event detail shows timing + seenCount', /occurred at/i.test(detail) && /seen count/i.test(detail) && /received at/i.test(detail));

    // Seen-count fixture (ORD-2046 updated, seenCount 2).
    const seenRow = page.locator('[data-testid="event-row"]').filter({ hasText: 'seen ×2' }).first();
    if ((await seenRow.count()) > 0) {
      await seenRow.click();
      await page.waitForFunction(() => document.querySelector('[data-testid="detail-seen"]')?.textContent?.includes('2'));
      const seen = await page.locator('[data-testid="detail-seen"]').innerText();
      check('dedupe seenCount renders on an event (2×)', seen.includes('2'), seen);
    } else {
      check('dedupe seenCount fixture present', false, 'no row with seen ×2');
    }

    // Screenshot 2 — board viewport (feed + detail) with ORD-2048 selected.
    await page.locator('[data-testid="event-row"]').first().click();
    await page.evaluate(() => {
      const el = document.getElementById('feed');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 18);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, 'local-event.png') });

    // Capture the same-origin POST fired by the Send button.
    const postPromise = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/hookboard/api/demo/event'), {
      timeout: 10000,
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('[data-testid="send-demo-event"]').click();
    const req = await postPromise;
    check('Send demo event POSTs same-origin /hookboard/api/demo/event with no body', req.postData() === null || req.postData() === '');
    await page.waitForSelector('[data-testid="send-status"][data-send-state="queued"]', { timeout: 10000 });
    await page.waitForTimeout(300);
    const queuedText = await page.locator('[data-testid="send-status"]').textContent();
    check('queued state shown with the generated Order reference', /Order ORD-\d{6}-[0-9A-F]{4} created/.test(queuedText) && queuedText.includes('Waiting for the signed'), queuedText.replace(/\n/g, ' ').slice(0, 100));
    check('send button disabled while waiting for delivery', await page.locator('[data-testid="send-demo-event"]').isDisabled());

    // Screenshot 3 — send card in queued state (top viewport).
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, 'local-send-event.png') });

    /* ---- same-origin / no-credential / no-/api checks (desktop) ---- */
    const origin = new URL(BASE).origin;
    const external = w.requests.filter((r) => r.origin !== origin);
    check('all browser requests are same-origin (no external/CDN calls)', external.length === 0, external.map((r) => r.url).join(', '));
    const apiCalls = w.requests.filter((r) => r.pathname.startsWith('/api/') || r.pathname.includes('/api/v1/'));
    check('zero FLXBL control-plane /api calls from the browser', apiCalls.length === 0, apiCalls.map((r) => r.pathname).join(', '));
    const allowedPaths = w.requests.every(
      (r) =>
        r.pathname === '/hookboard/' ||
        r.pathname.startsWith('/hookboard/assets/') ||
        r.pathname === '/hookboard/favicon.svg' ||
        r.pathname.startsWith('/hookboard/api/demo/'),
    );
    check('every request is under the public /hookboard/ surface', allowedPaths, [...new Set(w.requests.map((r) => r.pathname))].join(' '));
    const authHeaders = w.requests.filter((r) => r.headers.authorization || r.headers.cookie);
    check('no Authorization / Cookie header sent by the browser', authHeaders.length === 0);
    const storage = await page.evaluate(() => ({
      ls: Object.keys(localStorage).length,
      ss: Object.keys(sessionStorage).length,
      cookies: document.cookie,
    }));
    check('localStorage / sessionStorage / cookies are empty', storage.ls === 0 && storage.ss === 0 && storage.cookies === '', JSON.stringify(storage));
    const html = await page.content();
    const hasJwt = /eyJ[A-Za-z0-9_-]{10,}/.test(html);
    const hasKey = /flxbl_[A-Za-z0-9_]{8,}/.test(html);
    check('page HTML contains no JWT / API key shapes', !hasJwt && !hasKey);
    const scripts = await page.evaluate(() => Array.from(document.scripts).map((s) => s.src).filter(Boolean));
    let bundleScan = '';
    for (const src of scripts) {
      const r = await page.request.get(src);
      bundleScan += await r.text();
    }
    const bundleHasJwt = /eyJ[A-Za-z0-9_-]{10,}/.test(bundleScan);
    const bundleHasKey = /flxbl_[A-Za-z0-9_]{8,}/.test(bundleScan) || bundleScan.includes('HOOKBOARD_API_KEY=');
    check('JS bundle contains no JWT / API key / secret-env assignment', !bundleHasJwt && !bundleHasKey, `${scripts.length} script(s), ${Math.round(bundleScan.length / 1024)} KiB scanned`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no horizontal overflow at 1440', overflow <= 0, `overflow=${overflow}px`);
    check('no console errors (desktop)', w.consoleErrors.length === 0, w.consoleErrors.join(' | ').slice(0, 200));
    check('no uncaught page errors (desktop)', w.pageErrors.length === 0, w.pageErrors.join(' | ').slice(0, 200));
    check('no failed same-origin responses (desktop)', w.badResponses.length === 0, w.badResponses.join(' | ').slice(0, 200));
    await ctx.close();

    /* ------------------------------- Mobile ------------------------------ */
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const mpage = await mctx.newPage();
    const mw = attachWatchers(mpage);
    const mresp = await mpage.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    check('mobile 390 loads (HTTP 200)', mresp?.status() === 200);
    await waitForFeed(mpage, 3);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no horizontal overflow at 390', mOverflow <= 0, `overflow=${mOverflow}px`);
    await mpage.screenshot({ path: path.join(SHOTS, 'local-mobile.png') });
    // Mobile: scroll to the board and open an event detail.
    await mpage.evaluate(() => {
      const el = document.getElementById('feed');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12);
    });
    await mpage.waitForTimeout(300);
    await mpage.locator('[data-testid="event-row"]').first().click();
    await mpage.waitForSelector('[data-testid="event-detail"]', { timeout: 8000 });
    const mDetail = await mpage.locator('[data-testid="event-detail"]').textContent();
    check('mobile event detail renders', mDetail.includes('Sanitised payload') && /[0-9a-f]{64}/.test(mDetail));
    const mOverflow2 = await mpage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no horizontal overflow at 390 with detail open', mOverflow2 <= 0, `overflow=${mOverflow2}px`);
    check('no console errors (mobile)', mw.consoleErrors.length === 0, mw.consoleErrors.join(' | ').slice(0, 200));
    check('no uncaught page errors (mobile)', mw.pageErrors.length === 0, mw.pageErrors.join(' | ').slice(0, 200));
    await mctx.close();
  } finally {
    await browser.close();
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} browser smoke checks passed.`);
  if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log(`  ✗ ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
    process.exitCode = 1;
  }
}

run()
  .catch((err) => {
    console.error('smoke failed:', err?.stack || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (!keep) {
      for (const child of spawned) {
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
      }
      await sleep(400);
    } else {
      console.log(`kept ${spawned.length} spawned process(es) (--keep)`);
    }
  });
