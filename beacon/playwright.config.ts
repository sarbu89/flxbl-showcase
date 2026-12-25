import { defineConfig } from '@playwright/test';

/**
 * Beacon browser tests — system Chrome (channel: 'chrome'), headless, against
 * the Vite dev server on :5187 (base `/beacon/`). Specs create their own
 * browser contexts at 1440×1000 and 390×844 so both layouts are exercised in
 * one `npm run test:e2e`.
 *
 * Prerequisites:
 *   - local backend on :3001 and the Beacon dev workspace seeded:
 *       node scripts/provision-local.mjs      (register → MailDev activate →
 *                                              schema → seed, idempotent)
 *   - `npm run dev` on :5187 (or let Playwright's webServer start it)
 *
 * Tests create their own `[e2e <run>]` records and clean them up through the
 * REST API in `afterEach`, so repeated runs leave the room at its 6 seeded
 * signals + 13 updates.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:5187/beacon/',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5187/beacon/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
