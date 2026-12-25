#!/usr/bin/env node
/**
 * Capture Beacon's three showcase screenshots from the REAL app (no mockups):
 *
 *   screenshots/beacon-room.png    1440×1000  seeded room: signal list + selected
 *                                            signal detail/timeline + live wire panel
 *   screenshots/beacon-wire.png    1440×1000  a second tab raises a signal, posts a
 *                                            mitigation and acknowledges it; tab A
 *                                            shows the new signal + the live wire rows
 *   screenshots/beacon-mobile.png   390×844  the selected signal detail at 390px
 *
 * Default target is the live showcase; pass --base for a local dev capture.
 * The wire shot creates one temporary signal + one update in the room and
 * deletes them again through the REST API before exiting (the seeded 6 signals
 * / 13 updates are never touched). No credential or token is printed.
 *
 * Usage:
 *   node scripts/capture-live.mjs                                   # live
 *   node scripts/capture-live.mjs --base http://localhost:5187/beacon/ \
 *        --api-base http://localhost:3001                           # local dev
 *   node scripts/capture-live.mjs --out screenshots --headed
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const BASE = arg('base', 'https://showcase.getflxbl.com/beacon/').replace(/\/?$/, '/');
const API = arg('api-base', BASE.includes('localhost') || BASE.includes('127.0.0.1') ? 'http://localhost:3001' : 'https://api.getflxbl.com').replace(/\/+$/, '');
const OUT = path.resolve(ROOT, arg('out', 'screenshots'));
const HEADED = process.argv.includes('--headed');

const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'provision.config.json'), 'utf8'));
const TENANT = CONFIG.tenants[0];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loginApi() {
  const res = await fetch(`${API}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: TENANT.email, password: CONFIG.password }),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(`API login failed (HTTP ${res.status})`);
  return json.access_token;
}

async function api(token, method, p, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} → HTTP ${res.status}: ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}

async function enterRoom(browser, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('login-screen').waitFor({ timeout: 25_000 });
  await page.getByTestId('login-demo-card').click();
  await page.getByTestId('room').waitFor({ timeout: 35_000 });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="connection-pill"]')?.getAttribute('data-state') === 'live',
    undefined,
    { timeout: 30_000 },
  );
  await page.getByTestId('incident-item').first().waitFor({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await sleep(500);
  return { context, page, errors };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { base: BASE, capturedAt: new Date().toISOString(), shots: [], checks: {}, consoleErrors: [] };
  const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED });
  let createdSignal = null;
  let createdUpdate = null;
  let token = null;

  try {
    /* ---------------- 1. seeded room at 1440 ---------------- */
    const A = await enterRoom(browser, { width: 1440, height: 1000 });
    await A.page.screenshot({ path: path.join(OUT, 'beacon-room.png') });
    report.shots.push('beacon-room.png');
    report.checks.room = {
      incidents: await A.page.getByTestId('incident-item').count(),
      pill: await A.page.getByTestId('connection-pill').getAttribute('data-state'),
      selectedTitle: await A.page.getByTestId('incident-detail-title').innerText(),
      overflow: await A.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    };

    /* ---------------- 2. two-tab live wire at 1440 ---------------- */
    token = await loginApi();
    const B = await enterRoom(browser, { width: 1440, height: 1000 });

    // B raises a realistic temporary signal (selected so the detail is visible in A).
    const title = 'Payments API p99 rising in eu-west-1';
    const summary =
      'p99 on POST /v1/payments is up from 210 ms to 1.4 s in eu-west-1. Authorisations still succeed, but the gateway is queuing.';
    await B.page.getByTestId('raise-signal-button').click();
    await B.page.getByTestId('signal-title').fill(title);
    await B.page.getByTestId('signal-summary').fill(summary);
    await B.page.getByTestId('signal-severity').selectOption('SEV2');
    await B.page.getByTestId('signal-service').fill('payments-api');
    await B.page.getByTestId('signal-commander').fill('Priya Raman');
    await B.page.getByTestId('raise-signal-submit').click();
    await B.page.getByTestId('incident-detail-title').waitFor();

    const found = await api(token, 'POST', '/api/v1/dynamic/Incident/query', {
      where: { title: { $eq: title } },
      limit: 1,
    });
    createdSignal = found?.data?.[0]?.id ?? null;
    if (!createdSignal) throw new Error('capture: could not locate the temporary signal');

    // A sees it live and selects it.
    const aItem = A.page.getByTestId('incident-item').filter({ hasText: title });
    await aItem.waitFor({ timeout: 10_000 });
    await aItem.click();
    await A.page.getByTestId('incident-detail-title').waitFor();

    // B posts a mitigation and acknowledges the signal → A's wire gets 3 remote events.
    await B.page.getByTestId('update-body').fill('Shifting 10% of traffic to eu-central-1 and watching p99 for five minutes.');
    await B.page.getByTestId('update-author').fill('Nadia Okafor');
    await B.page.getByTestId('update-kind').selectOption('MITIGATION');
    await B.page.getByTestId('post-update-button').click();
    await B.page.getByTestId('update-item').first().waitFor({ timeout: 10_000 });
    await B.page.getByTestId('acknowledge-button').click();
    await B.page.getByTestId('incident-detail-status').waitFor();

    await A.page.getByTestId('update-item').first().waitFor({ timeout: 10_000 });
    await A.page.getByTestId('incident-detail-status').waitFor();
    await A.page.waitForFunction(
      () => document.querySelectorAll('[data-testid="wire-item"]').length >= 3,
      undefined,
      { timeout: 10_000 },
    );
    await sleep(700);
    await A.page.screenshot({ path: path.join(OUT, 'beacon-wire.png') });
    report.shots.push('beacon-wire.png');
    report.checks.wire = {
      incidents: await A.page.getByTestId('incident-item').count(),
      wireRows: await A.page.getByTestId('wire-item').count(),
      wireKinds: await A.page
        .getByTestId('wire-item')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-event'))),
      pill: await A.page.getByTestId('connection-pill').getAttribute('data-state'),
      selectedTitle: await A.page.getByTestId('incident-detail-title').innerText(),
    };

    // Cleanup: delete the temporary update + signal via REST (never the seed rows).
    const ups = await api(token, 'POST', '/api/v1/dynamic/IncidentUpdate/query', {
      where: { incidentId: { $eq: createdSignal } },
      limit: 50,
    });
    createdUpdate = ups?.data?.[0]?.id ?? null;
    if (createdUpdate) {
      await api(token, 'DELETE', '/api/v1/dynamic/IncidentUpdate/batch', { ids: [createdUpdate] });
    }
    await api(token, 'DELETE', '/api/v1/dynamic/Incident/batch', { ids: [createdSignal] });
    createdSignal = null;
    createdUpdate = null;
    await sleep(600);

    report.consoleErrors.push(...A.errors.map((e) => `A: ${e}`), ...B.errors.map((e) => `B: ${e}`));
    await B.context.close();
    await A.context.close();

    /* ---------------- 3. mobile 390 ---------------- */
    const M = await enterRoom(browser, { width: 390, height: 844 });
    await M.page.getByTestId('incident-item').first().click();
    await M.page.getByTestId('incident-detail').waitFor({ timeout: 10_000 });
    await sleep(600);
    await M.page.screenshot({ path: path.join(OUT, 'beacon-mobile.png') });
    report.shots.push('beacon-mobile.png');
    report.checks.mobile = {
      viewport: '390x844',
      pill: await M.page.getByTestId('connection-pill').getAttribute('data-state'),
      overflow: await M.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      wireOpen: await M.page.getByTestId('live-wire').evaluate((el) => el.open),
      detailVisible: await M.page.getByTestId('incident-detail').isVisible(),
    };
    report.consoleErrors.push(...M.errors.map((e) => `M: ${e}`));
    await M.context.close();
  } finally {
    // Best-effort cleanup if we failed mid-way.
    if (token && (createdSignal || createdUpdate)) {
      try {
        if (createdUpdate) await api(token, 'DELETE', '/api/v1/dynamic/IncidentUpdate/batch', { ids: [createdUpdate] });
        if (createdSignal) await api(token, 'DELETE', '/api/v1/dynamic/Incident/batch', { ids: [createdSignal] });
      } catch {
        /* ignore */
      }
    }
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, 'live-capture-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (report.consoleErrors.length > 0) {
    console.error(`\n✗ capture saw console errors:\n${report.consoleErrors.join('\n')}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`✗ capture failed: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
