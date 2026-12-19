import { defineConfig } from '@playwright/test';

/**
 * HireLoop browser E2E — system Chrome via channel 'chrome' (no bundled browser
 * download), headless, against the dev server on http://localhost:5184.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.HIRELOOP_URL || 'http://localhost:5184',
    browserName: 'chromium',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1600, height: 1000 },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: 'off',
    locale: 'en-GB',
    timezoneId: 'Europe/Amsterdam',
  },
  projects: [{ name: 'chrome', use: { browserName: 'chromium', channel: 'chrome', headless: true } }],
});
