#!/usr/bin/env node
/**
 * Capture product screenshots with Playwright + system Chrome (headless).
 * Requires the dev server on http://localhost:5184.
 *
 *   node scripts/capture.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.HIRELOOP_URL || 'http://localhost:5184';
const errors = [];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(`console: ${m.text()}`);
    console.error('CONSOLE ERROR:', m.text());
  }
});
page.on('pageerror', (e) => {
  errors.push(`pageerror: ${e.message}`);
  console.error('PAGE ERROR:', e.message);
});

const shot = async (name) => {
  await page.waitForTimeout(450);
  const file = path.join(OUT, name);
  await page.screenshot({ path: file });
  console.log('  saved', path.relative(ROOT, file));
};

const settle = async () => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(450);
};

try {
  // 1. Sign-in screen
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('signin-talentbridge').waitFor();
  await shot('01-login.png');

  // 2. Sign in as TalentBridge → Overview
  await page.getByTestId('signin-talentbridge').click();
  await page.waitForURL(/#\/overview/);
  await page.getByTestId('funnel-card').waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="funnel-count-sourced"]');
    return !!el && el.textContent !== null && el.textContent.trim() !== '';
  });
  await settle();
  await shot('02-overview.png');

  // 3. Pipeline board
  await page.getByTestId('nav-pipeline').click();
  await page.getByTestId('kanban-col-sourced').waitFor();
  await settle();
  await shot('03-pipeline-board.png');

  // 4. Pipeline cursor-paginated list
  await page.getByTestId('view-list').click();
  await page.getByTestId('pipeline-table').waitFor();
  await settle();
  await shot('04-pipeline-list.png');

  // 5. Candidates directory
  await page.getByTestId('nav-candidates').click();
  await page.getByTestId('candidate-grid').waitFor();
  await settle();
  await shot('05-candidates.png');

  // 6. Candidate detail (Amara Okafor — applications + interviews)
  await page.getByTestId('candidate-search').fill('Amara Okafor');
  await page.waitForTimeout(350);
  await page.locator('[data-testid^="candidate-card-"]').first().click();
  await page.waitForURL(/#\/candidates\/node_/);
  await page.getByText('Applications & interviews').waitFor();
  await settle();
  await shot('06-candidate-detail.png');

  // 7. Job detail (Senior Product Engineer)
  await page.getByTestId('nav-jobs').click();
  await page.getByTestId('jobs-grid').waitFor();
  await settle();
  await shot('07-jobs-list.png');
  await page.locator('[data-testid^="job-card-"]').filter({ hasText: 'Senior Product Engineer' }).first().click();
  await page.waitForURL(/#\/jobs\/node_/);
  await page.getByTestId('job-applications-table').waitFor();
  await settle();
  await shot('08-job-detail.png');

  // 8. Clients
  await page.getByTestId('nav-clients').click();
  await page.getByTestId('client-grid').waitFor();
  await page.locator('[data-testid^="client-roles-toggle-"]').first().click();
  await settle();
  await shot('09-clients.png');

  // 9. Interviews
  await page.getByTestId('nav-interviews').click();
  await page.getByTestId('interviews-count').waitFor();
  await settle();
  await shot('10-interviews.png');

  // 10. Application drawer from the pipeline
  await page.getByTestId('nav-pipeline').click();
  await page.getByTestId('view-board').click();
  await page.getByTestId('kanban-col-sourced').waitFor();
  const card = page.locator('[data-testid^="kanban-open-"]').first();
  await card.click();
  await page.getByTestId('application-drawer').waitFor();
  await settle();
  await shot('11-application-drawer.png');
  await page.getByTestId('drawer-close').click();

  // 11. New application modal (from the top bar)
  await page.getByTestId('topbar-add-application').click();
  await page.getByTestId('new-application-modal').waitFor();
  await settle();
  await shot('12-new-application-modal.png');
  await page.keyboard.press('Escape');

  // 12. Northstar workspace overview (tenant switch)
  await page.getByTestId('switch-workspace').click();
  await page.getByTestId('signin-northstar').waitFor();
  await page.getByTestId('signin-northstar').click();
  await page.waitForURL(/#\/overview/);
  await page.getByTestId('funnel-card').waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="funnel-count-sourced"]');
    return !!el && el.textContent !== null && el.textContent.trim() !== '';
  });
  await settle();
  await shot('13-northstar-overview.png');
} catch (err) {
  console.error('capture failed:', err?.message || err);
  await page.screenshot({ path: path.join(OUT, 'capture-failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  console.log(errors.length ? `\n${errors.length} browser console/page error(s) captured` : '\nNo browser console/page errors.');
  process.exit(process.exitCode || 0);
}
