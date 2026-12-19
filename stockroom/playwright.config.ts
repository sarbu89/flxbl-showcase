import { defineConfig } from '@playwright/test';

/**
 * Stockroom E2E — system Chrome (`channel: 'chrome'`), headless, against the
 * Vite dev server on :5185. The Vite proxy forwards /api to the local FLXBL
 * backend on :3001 and pins X-Forwarded-For so the shared-localhost auth
 * throttle doesn't collide with the other showcase apps (see README).
 *
 * Run:  npm run test:e2e          (expects `npm run dev` on 5185 + seeded data)
 */
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:5185',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
