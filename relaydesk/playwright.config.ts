import { defineConfig } from '@playwright/test';

/**
 * RelayDesk E2E.
 *
 * The spec launches Chrome itself with `chromium.launch({ channel: 'chrome', headless: true })`
 * (see tests/fixtures.ts), so no Playwright-managed browser download is needed.
 * Requirement: the Vite dev server on :5181 and the FLXBL backend on :3001 are running.
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  // One retry absorbs a transient 429 from shared local showcase tooling (the tenant
  // throttle is 100 req/min per tenant) or an HMR reload racing a test step.
  retries: 1,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.RELAYDESK_URL || 'http://localhost:5181',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
