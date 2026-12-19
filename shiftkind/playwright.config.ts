import { defineConfig } from '@playwright/test';

// E2E specs launch system Chrome explicitly with
//   chromium.launch({ channel: 'chrome', headless: true })
// The dev server (vite) is expected on :5183 and the FLXBL stack on :3001.
export default defineConfig({
  testDir: './tests',
  timeout: 150_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.SHIFTKIND_BASE_URL || 'http://localhost:5183',
    viewport: { width: 1440, height: 980 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
});
