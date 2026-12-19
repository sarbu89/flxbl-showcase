import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 500)));
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('response', async (r) => {
  if (r.url().includes('/api/')) {
    let body = '';
    try { body = (await r.text()).slice(0, 300); } catch {}
    console.log('RESP', r.status(), r.url().replace('http://localhost:5185', ''), body.replace(/\s+/g, ' ').slice(0, 220));
  }
});
await page.goto('http://localhost:5185/');
await page.getByTestId('demo-cedar').click();
await page.waitForTimeout(3000);
console.log('BODY TEXT:', (await page.locator('#view-root').innerText()).slice(0, 600));
await page.screenshot({ path: 'screenshots/smoke-overview.png', fullPage: true });
await browser.close();
