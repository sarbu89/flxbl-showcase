import fs from 'node:fs';
import path from 'node:path';
import {
  test as base,
  expect,
  chromium,
  request as playwrightRequest,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

export const BASE_URL = process.env.RELAYDESK_URL || 'http://localhost:5181';
export const API_URL = process.env.RELAYDESK_API_URL || 'http://localhost:3001';
export const PASSWORD = 'DemoPass2026!';
export const ACCOUNTS = {
  northwind: { name: 'Northwind Digital', email: 'relaydesk.northwind@example.com' },
  bluepeak: { name: 'Bluepeak Studio', email: 'relaydesk.bluepeak@example.com' },
} as const;
export type AccountKey = keyof typeof ACCOUNTS;

interface Fixtures {
  /** A real Chrome (system channel, headless) page at 1440×900 — the app under test. */
  app: Page;
  /** Plain API request context for setup/teardown and cross-tenant isolation checks. */
  api: APIRequestContext;
}

export const test = base.extend<Fixtures>({
  // Intentionally launch Chrome ourselves (see task requirement): the built-in
  // `page`/`browser` fixtures are not used by these tests.
  app: async ({}, use) => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({
      baseURL: BASE_URL,
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
    await browser.close();
  },
  api: async ({}, use) => {
    const api = await playwrightRequest.newContext({ baseURL: API_URL });
    await use(api);
    await api.dispose();
  },
});

export { expect };

/** Click a demo-account card on the sign-in screen and wait for the workspace shell. */
export async function signInWithDemo(page: Page, account: AccountKey): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId(`demo-${account}`)).toBeVisible();
  await page.getByTestId(`demo-${account}`).click();
  await page.waitForFunction(() => window.location.hash === '#/overview');
  await expect(page.getByTestId('workspace-name')).toContainText(ACCOUNTS[account].name);
  await expect(page.locator('.stat-card, .empty-state').first()).toBeVisible();
}

/** Read the JWT the app stored after sign-in (never logged or written to disk). */
export async function readStoredToken(page: Page): Promise<string> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('relaydesk.auth.v1');
    if (!raw) return '';
    try {
      return (JSON.parse(raw) as { token?: string }).token ?? '';
    } catch {
      return '';
    }
  });
}

/** Wait for debounced search/refresh work and take a full-page screenshot. */
export async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  fs.mkdirSync(path.resolve(process.cwd(), 'screenshots'), { recursive: true });
  // Dismiss toasts so screenshots show the page, not a stack of notifications.
  // Always re-resolve the first toast (the list shrinks as toasts are removed) and
  // bound every click — never wait indefinitely for an auto-expired toast.
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    const count = await page.locator('.toast-x').count();
    if (count === 0) break;
    await page.locator('.toast-x').first().click({ timeout: 1200 }).catch(() => {});
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.resolve(process.cwd(), 'screenshots', name), fullPage, animations: 'disabled' });
}

/** Delete records created by the E2E run through the tenant-scoped Dynamic API. */
export async function cleanupCreated(
  api: APIRequestContext,
  token: string,
  created: Array<{ entity: 'Feedback' | 'Project' | 'Client'; id: string }>,
): Promise<void> {
  for (const item of [...created].reverse()) {
    try {
      await api.delete(`/api/v1/dynamic/${item.entity}/${item.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      /* best-effort cleanup; the next `node seed.mjs --force` resets the demo dataset */
    }
  }
}
