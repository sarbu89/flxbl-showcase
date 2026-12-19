#!/usr/bin/env node
/**
 * Captures the curated ShiftKind screenshots in screenshots/ from the running
 * dev server (:5183) with system Chrome via Playwright. Read-only: no data is
 * created or changed (modals are opened then dismissed).
 *
 *   node scripts/screenshots.mjs
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'screenshots');
const BASE = process.env.SHIFTKIND_BASE_URL || 'http://localhost:5183';
fs.mkdirSync(OUT, { recursive: true });

const shot = async (page, name, fullPage = true) => {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage, animations: 'disabled' });
  console.log('  ✓', name);
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 980 } });
const page = await context.newPage();
page.setDefaultTimeout(30_000);

try {
  // 1) Sign-in with both demo accounts
  await page.goto('/sign-in');
  await page.getByTestId('demo-riverside').waitFor();
  await shot(page, '01-signin.png');

  // 2) Riverside dashboard (GraphQL hours-by-program + v2 transport badge)
  await page.getByTestId('demo-riverside').click();
  await page.waitForURL('**/overview');
  await page.getByTestId('upcoming-row').first().waitFor();
  await page.getByTestId('hours-chart').getByText('Riverside Food Pantry').waitFor();
  await shot(page, '02-dashboard-riverside.png');

  // 3) Shift list (filters + fill bars)
  await page.goto('/shifts');
  await page.getByTestId('shift-row').first().waitFor();
  await shot(page, '03-shifts.png');

  // 4) Shift detail with a rich roster + transport-needed badge
  await page.getByTestId('shift-row').filter({ hasText: 'Riverfront cleanup: Mill Street bend' }).first().click();
  await page.getByTestId('roster-row').first().waitFor();
  await shot(page, '04-shift-detail-roster.png');

  // 5) Add-volunteer modal on the roster
  await page.getByTestId('add-volunteer-btn').click();
  await page.getByRole('dialog').waitFor();
  await page.getByTestId('volunteer-option').first().waitFor();
  await shot(page, '05-add-volunteer-modal.png', false);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  // 6) Programs
  await page.goto('/programs');
  await page.getByTestId('program-card').first().waitFor();
  await shot(page, '06-programs.png');

  // 7) Program detail
  await page.getByTestId('program-card').filter({ hasText: 'Riverside Food Pantry' }).click();
  await page.getByTestId('program-shift-row').first().waitFor();
  await shot(page, '07-program-detail.png');

  // 8) Volunteer directory (skills, availability, v2 emergency contact)
  await page.goto('/volunteers');
  await page.getByTestId('volunteer-card').first().waitFor();
  await shot(page, '08-volunteers.png');

  // 9) Volunteer profile
  await page.getByTestId('volunteer-search').fill('Maya Okafor');
  await page.getByTestId('volunteer-card').first().click();
  await page.getByTestId('emergency-contact').waitFor();
  await shot(page, '09-volunteer-detail.png');

  // 10) New-shift modal with the v2 transport flag
  await page.goto('/shifts?new=1');
  await page.getByRole('dialog').waitFor();
  await shot(page, '10-new-shift-modal.png', false);
  await page.keyboard.press('Escape');

  // 11) Second workspace — BrightPaths dashboard
  await page.goto('/overview');
  await page.getByTestId('switch-workspace').click();
  await page.waitForURL('**/sign-in**');
  await page.getByTestId('demo-brightpaths').click();
  await page.waitForURL('**/overview');
  await page.getByTestId('hours-chart').getByText('BrightPaths Tutoring').waitFor();
  await shot(page, '11-dashboard-brightpaths.png');

  console.log(`\nWrote screenshots to ${OUT}`);
} finally {
  await context.close();
  await browser.close();
}
