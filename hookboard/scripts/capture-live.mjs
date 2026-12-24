#!/usr/bin/env node
/**
 * Capture the 5 LIVE Hookboard screenshots from the deployed public demo.
 * Run only after the lead/W6 deploy + seed. No credentials needed: this is
 * exactly what a visitor sees (same-origin BFF only).
 *
 *   node scripts/capture-live.mjs [--base https://showcase.getflxbl.com/hookboard/] [--out screenshots/]
 *
 * Produces (1440×1000 unless noted):
 *   hookboard-feed.png       top viewport: hero, Send card, honest live label, first feed row
 *   hookboard-event.png      board viewport: feed rows + selected event detail (payload, SHA-256)
 *   hookboard-send-event.png top viewport after a real Send demo event was delivered
 *   hookboard-ratelimit.png  top viewport in the 429 + Retry-After state
 *   hookboard-mobile.png     390×844: honest label + mobile feed
 * plus live-capture-report.json (counts + checks; no secrets).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const base = arg('base', 'https://showcase.getflxbl.com/hookboard/').replace(/\/?$/, '/');
const outDir = path.resolve(APP, arg('out', 'screenshots'));
fs.mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}\n`);
  if (!ok) process.exitCode = 1;
}

function watch(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const requests = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('request', (r) => {
    let u;
    try {
      u = new URL(r.url());
    } catch {
      return;
    }
    requests.push({
      origin: u.origin,
      pathname: u.pathname,
      method: r.method(),
      headers: r.headers(),
      postData: r.postData(),
    });
  });
  return { consoleErrors, pageErrors, requests };
}

const report = { capturedAt: new Date().toISOString(), base, screenshots: [], checks: [] };

async function main() {
  const origin = new URL(base).origin;
  const browser = await chromium.launch();
  try {
    /* ------------------------------ Desktop ------------------------------ */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const w = watch(page);

    const resp = await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 45000 });
    check('live /hookboard/ returns 200', resp?.status() === 200, `status=${resp?.status()}`);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="event-row"]').length >= 3, null, { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('[data-testid="health-pill"]')?.getAttribute('data-health') === 'ok', null, { timeout: 15000 }).catch(() => {});
    await page.waitForSelector('[data-testid="event-detail"]', { timeout: 15000 });

    check('page is the demo build (data-mode=demo)', (await page.locator('.page').getAttribute('data-mode')) === 'demo');
    const banner = await page.locator('[data-testid="demo-banner"]').innerText();
    check('honest live label: non-Sandbox shared-VPS demo, not Dedicated', banner.includes('non-Sandbox demo tenant on the shared VPS') && banner.includes('not Dedicated-instance verified'));
    check('Sandbox webhooks-off wording', banner.includes('Webhooks are off in Sandbox'));
    check('no local setup panel in the live build', (await page.locator('[data-testid="local-setup"]').count()) === 0);
    check('no login/password inputs', (await page.locator('input[type="password"]').count()) === 0);
    check('health pill is Live', (await page.locator('[data-testid="health-pill"]').getAttribute('data-health')) === 'ok');

    const initialRows = await page.locator('[data-testid="event-row"]').count();
    const initialTexts = await page.locator('[data-testid="event-row"]').allInnerTexts();
    check('seeded feed is rendered (>= 5 events)', initialRows >= 5, `${initialRows} rows`);
    check('feed includes real entity.created + seeded variety', initialTexts.some((t) => /entity\.created/.test(t)) && initialTexts.some((t) => /entity\.(updated|deleted)/.test(t)), initialTexts.slice(0, 3).map((t) => t.split('\n')[0]).join(' | '));

    // 1) feed.png — top of page
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(outDir, 'hookboard-feed.png') });
    report.screenshots.push({ file: 'hookboard-feed.png', viewport: '1440x1000', at: 'top: hero + send card + honest label + newest row' });
    check('feed screenshot 1440×1000', (await page.evaluate(() => [window.innerWidth, window.innerHeight].join('x'))) === '1440x1000');

    // 2) event.png — board viewport with a created event selected
    const createdRow = page.locator('[data-testid="event-row"]').filter({ hasText: 'entity.created' }).first();
    await createdRow.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="event-detail"]')?.textContent?.includes('entity.created'), null, { timeout: 10000 });
    await page.evaluate(() => {
      const el = document.getElementById('feed');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 18);
    });
    await page.waitForTimeout(450);
    const detailText = await page.locator('[data-testid="event-detail"]').textContent();
    check('event detail shows sanitised payload + 64-hex body SHA-256 + HMAC note', detailText.includes('Sanitised payload') && /[0-9a-f]{64}/.test(detailText) && detailText.includes('Signature verified over the raw body'));
    check('event detail shows occurredAt / receivedAt / seenCount', /occurred at/i.test(detailText) && /received at/i.test(detailText) && /seen count/i.test(detailText));
    check('detail payload contains a fictional Order reference', /ORD-\d+/.test(detailText));
    await page.screenshot({ path: path.join(outDir, 'hookboard-event.png') });
    report.screenshots.push({ file: 'hookboard-event.png', viewport: '1440x1000', at: 'board: feed rows + selected event detail (sanitised payload)' });

    // 3) send-event.png — Send demo event → real delivery → new entity.created at the top
    await page.evaluate(() => window.scrollTo(0, 0));
    // Runs one Send click and waits for a terminal UI state (delivered / rate_limited / error / timeout).
    const runSend = async () => {
      await page.locator('[data-testid="send-demo-event"]').click();
      try {
        await page.waitForFunction(
          () => {
            const s = document.querySelector('[data-testid="send-status"]')?.getAttribute('data-send-state');
            return s === 'delivered' || s === 'rate_limited' || s === 'error' || s === 'timeout';
          },
          null,
          { timeout: 30000 },
        );
      } catch {
        /* read the state below and let the checks report it */
      }
      return await page.locator('[data-testid="send-status"]').getAttribute('data-send-state');
    };

    let outcome = await runSend();
    // An earlier probe may have consumed the visitor burst: wait out the cooldown and retry.
    let cooldownRetries = 0;
    while (outcome === 'rate_limited' && cooldownRetries < 3) {
      cooldownRetries += 1;
      const txt = await page.locator('[data-testid="send-status"]').textContent();
      const m = /Try again in (\d+)s/.exec(txt || '');
      const waitSec = Math.min(25, (m ? Number(m[1]) : 10) + 2);
      process.stdout.write(`  · first Send hit a pre-existing rate limit; waiting ${waitSec}s for the cooldown…\n`);
      await sleep(waitSec * 1000);
      await page.waitForFunction(() => document.querySelector('[data-testid="send-status"]')?.getAttribute('data-send-state') !== 'rate_limited', null, { timeout: 8000 }).catch(() => {});
      await page.waitForFunction(() => !document.querySelector('[data-testid="send-demo-event"]')?.disabled, null, { timeout: 5000 }).catch(() => {});
      outcome = await runSend();
    }

    if (outcome !== 'delivered') {
      const stateText = await page.locator('[data-testid="send-status"]').textContent();
      check('first Send demo event delivered a new signed Event', false, `state=${outcome} text=${String(stateText).slice(0, 140)}`);
    } else {
      const newTexts = await page.locator('[data-testid="event-row"]').allInnerTexts();
      const newFirst = newTexts[0] || '';
      const added = newTexts.length - initialTexts.length;
      const changed = newFirst !== initialTexts[0] && /entity\.created/.test(newFirst);
      const sendStatus = await page.locator('[data-testid="send-status"]').textContent();
      check(
        'Send demo event returned 202 and a new entity.created Event appeared after real delivery',
        added >= 0 && changed,
        `rows ${initialTexts.length} → ${newTexts.length}${added === 0 ? ' (feed capped at 50; top row changed)' : ''}`,
      );
      check('new Event is selected and the delivery state is shown', (await page.locator('#detail-title').innerText()).length > 0 && /Delivered/.test(sendStatus), String(sendStatus).replace(/\s+/g, ' ').slice(0, 120));
      const ref = (String(sendStatus).match(/ORD-\d+-[0-9A-F]+/) || [])[0] || '';
      check('delivered reference appears in the new event row', ref !== '' && newFirst.includes(ref), ref);
      report.send = {
        delivered: true,
        reference: ref,
        newEventId: await page.locator('[data-testid="event-row"]').first().getAttribute('data-event-id'),
        rowsBefore: initialTexts.length,
        rowsAfter: newTexts.length,
      };
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(outDir, 'hookboard-send-event.png') });
    report.screenshots.push({ file: 'hookboard-send-event.png', viewport: '1440x1000', at: 'top: Send demo event delivered + new entity.created at top of feed' });
    // Snapshot console state before we intentionally trigger a 429 (Chrome logs non-2xx
    // fetch responses as a console "Failed to load resource" line — expected, not an app error).
    const errorsBeforeRateLimit = w.consoleErrors.slice();

    // 4) ratelimit.png — keep sending until the real 429 lands (per-IP burst/cooldown)
    let rateState = outcome;
    let rateText = '';
    let rateButton = '';
    if (outcome === 'delivered') {
      for (let attempt = 0; attempt < 8 && rateState !== 'rate_limited'; attempt++) {
        await page.waitForFunction(() => !document.querySelector('[data-testid="send-demo-event"]')?.disabled, null, { timeout: 5000 }).catch(() => {});
        await page.evaluate(() => window.scrollTo(0, 0));
        rateState = await runSend();
        if (rateState === 'delivered') await sleep(150);
      }
      rateText = await page.locator('[data-testid="send-status"]').textContent();
      rateButton = await page.locator('[data-testid="send-demo-event"]').innerText();
    }
    if (rateState === 'rate_limited') {
      check('rate limit hit: 429 + Retry-After rendered in the UI', /429/.test(rateText) && /Retry-After:\s*\d+s/.test(rateText), String(rateText).replace(/\s+/g, ' ').slice(0, 160));
      check('button shows the cooldown countdown', /Rate limited — retry in \d+s/i.test(rateButton), rateButton.replace(/\s+/g, ' ').slice(0, 80));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, 'hookboard-ratelimit.png') });
      report.screenshots.push({ file: 'hookboard-ratelimit.png', viewport: '1440x1000', at: 'top: 429 rate-limited state with Retry-After countdown' });
      report.rateLimit = { status: 429, text: String(rateText).replace(/\s+/g, ' ').trim(), button: rateButton.replace(/\s+/g, ' ').trim() };
    } else {
      check('rate limit hit within 8 rapid sends', false, `last state=${rateState}`);
      report.rateLimit = { status: 'not_reached', lastState: rateState };
    }

    /* ---- security / hygiene checks on the live page ---- */
    await sleep(300);
    const external = w.requests.filter((r) => r.origin !== origin);
    check('all browser requests are same-origin', external.length === 0, external.map((r) => r.origin).join(', '));
    const apiCalls = w.requests.filter((r) => r.pathname.startsWith('/api/') || r.pathname.includes('/api/v1/'));
    check('zero /api control-plane calls', apiCalls.length === 0, apiCalls.map((r) => r.pathname).join(', '));
    const allowed = w.requests.every(
      (r) =>
        r.pathname === new URL(base).pathname ||
        r.pathname.startsWith('/hookboard/assets/') ||
        r.pathname === '/hookboard/favicon.svg' ||
        r.pathname.startsWith('/hookboard/api/demo/'),
    );
    check('all requests stay under /hookboard/ public surface', allowed, [...new Set(w.requests.map((r) => r.pathname))].join(' '));
    const authHeaders = w.requests.filter((r) => r.headers.authorization || r.headers.cookie);
    check('no Authorization / Cookie header sent by the browser', authHeaders.length === 0);
    const storage = await page.evaluate(() => ({ ls: Object.keys(localStorage).length, ss: Object.keys(sessionStorage).length, cookies: document.cookie }));
    check('localStorage / sessionStorage / cookies empty', storage.ls === 0 && storage.ss === 0 && storage.cookies === '', JSON.stringify(storage));
    const html = await page.content();
    check('page HTML has no JWT / API key shapes', !/eyJ[A-Za-z0-9_-]{10,}/.test(html) && !/flxbl_[A-Za-z0-9_]{8,}/.test(html));
    const scripts = await page.evaluate(() => Array.from(document.scripts).map((s) => s.src).filter(Boolean));
    let bundle = '';
    for (const src of scripts) bundle += await (await page.request.get(src)).text();
    check('JS bundle has no JWT / API key / HOOKBOARD_API_KEY= assignment', !/eyJ[A-Za-z0-9_-]{10,}/.test(bundle) && !/flxbl_[A-Za-z0-9_]{8,}/.test(bundle) && !bundle.includes('HOOKBOARD_API_KEY='), `${scripts.length} script(s), ${Math.round(bundle.length / 1024)} KiB`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no horizontal overflow at 1440', overflow <= 0, `overflow=${overflow}px`);
    // Console classification (strict): collect every console error; only a 429 resource
    // message that was recorded DURING the deliberate rate-limit burst is expected.
    const expected429Log = /Failed to load resource: the server responded with a status of 429/;
    const burstErrors = w.consoleErrors.slice(errorsBeforeRateLimit.length);
    const expectedRateLimit = burstErrors.filter((t) => expected429Log.test(t));
    const unexpectedConsole = [
      ...errorsBeforeRateLimit,
      ...burstErrors.filter((t) => !expected429Log.test(t)),
    ];
    check('no console errors before the intentional 429', errorsBeforeRateLimit.length === 0, errorsBeforeRateLimit.join(' | ').slice(0, 200));
    check('exactly one expected 429 resource console log recorded during the deliberate burst', expectedRateLimit.length === 1, `expected=${expectedRateLimit.length} burst=${burstErrors.length}`);
    check('no other console errors (only the expected burst 429 resource log is allowed)', unexpectedConsole.length === 0, unexpectedConsole.join(' | ').slice(0, 200));
    check('no uncaught page errors (desktop)', w.pageErrors.length === 0, w.pageErrors.join(' | ').slice(0, 200));
    report.console = {
      raw: w.consoleErrors.slice(),
      beforeBurst: errorsBeforeRateLimit.length,
      burst: burstErrors.length,
      expected429: expectedRateLimit.length,
      unexpected: unexpectedConsole.length,
    };
    report.feed = { initialRows, finalRows: await page.locator('[data-testid="event-row"]').count() };
    await ctx.close();

    /* ------------------------------- Mobile ------------------------------ */
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const mpage = await mctx.newPage();
    const mw = watch(mpage);
    const mresp = await mpage.goto(base, { waitUntil: 'domcontentloaded', timeout: 45000 });
    check('mobile 390 loads 200', mresp?.status() === 200);
    await mpage.waitForFunction(() => document.querySelectorAll('[data-testid="event-row"]').length >= 3, null, { timeout: 30000 });
    await mpage.waitForSelector('[data-testid="event-detail"]', { timeout: 15000 });
    await mpage.evaluate(() => {
      const el = document.querySelector('[data-testid="demo-banner"]');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 1);
    });
    await mpage.waitForTimeout(450);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no horizontal overflow at 390', mOverflow <= 0, `overflow=${mOverflow}px`);
    const mBanner = await mpage.locator('[data-testid="demo-banner"]').innerText();
    check('mobile shows the honest live label', mBanner.includes('non-Sandbox demo tenant on the shared VPS') && mBanner.includes('not Dedicated-instance verified'));
    check('mobile feed rows visible', (await mpage.locator('[data-testid="event-row"]').count()) >= 3);
    await mpage.screenshot({ path: path.join(outDir, 'hookboard-mobile.png') });
    report.screenshots.push({ file: 'hookboard-mobile.png', viewport: '390x844', at: 'mobile: honest label + feed rows' });
    check('no console errors (mobile)', mw.consoleErrors.length === 0, mw.consoleErrors.join(' | ').slice(0, 200));
    check('no uncaught page errors (mobile)', mw.pageErrors.length === 0, mw.pageErrors.join(' | ').slice(0, 200));
    await mctx.close();
  } finally {
    await browser.close();
  }

  report.checks = checks;
  report.passed = checks.filter((c) => c.ok).length;
  report.total = checks.length;
  fs.writeFileSync(path.join(outDir, 'live-capture-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${report.passed}/${report.total} live capture checks passed; screenshots → ${outDir}`);
  if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log(`  ✗ ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('live capture failed:', err?.stack || err);
  process.exitCode = 1;
});
