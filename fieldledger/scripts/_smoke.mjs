import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message.slice(0, 300)));
const shot = async (name) => { await page.screenshot({ path: `screenshots/${name}.png`, fullPage: false }); console.log('shot', name, page.url()); };
try {
  await page.goto('http://localhost:5182/', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/login', { timeout: 15000 });
  await page.getByRole('heading', { name: 'Pick up the ledger.' }).waitFor({ timeout: 15000 });
  await shot('01-login');
  await page.getByRole('button', { name: 'Sign in to Apex Facilities' }).click();
  await page.getByTestId('dashboard').waitFor({ timeout: 30000 });
  await page.getByText('Crew workload').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  await shot('02-dashboard');
  console.log('workspace:', await page.getByTestId('workspace-name').textContent());
  console.log('kpi open:', await page.getByTestId('kpi-open').innerText());
  // work orders list
  await page.locator('nav.nav').getByRole('link', { name: /^Work orders/ }).click();
  await page.getByTestId('work-orders-page').waitFor();
  await page.getByTestId('wo-row').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('03-work-orders-list');
  console.log('rows:', await page.getByTestId('wo-row').count(), 'loadmore?', await page.getByTestId('load-more').count());
  // board
  await page.getByRole('button', { name: 'Board' }).click();
  await page.getByTestId('wo-board').waitFor({ timeout: 10000 });
  await page.getByTestId('board-card').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(300);
  await shot('04-work-orders-board');
  console.log('board cards:', await page.getByTestId('board-card').count());
  // detail via first board card
  await page.getByTestId('board-card').first().click();
  await page.getByTestId('work-order-page').waitFor();
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
  await shot('05-work-order-detail');
  console.log('detail title:', await page.getByRole('heading', { level: 1 }).textContent());
  // assets
  await page.locator('nav.nav').getByRole('link', { name: /^Assets/ }).click();
  await page.getByTestId('asset-grid').waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await shot('06-assets');
  await page.getByTestId('asset-card').first().click();
  await page.getByTestId('asset-page').waitFor();
  await page.getByTestId('asset-wo-history').waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await shot('07-asset-detail');
  // sites
  await page.locator('nav.nav').getByRole('link', { name: /^Sites/ }).click();
  await page.getByTestId('site-grid').waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await shot('08-sites');
  // team
  await page.locator('nav.nav').getByRole('link', { name: /^Team/ }).click();
  await page.getByTestId('team-grid').waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await shot('09-team');
  console.log('console errors:', errors.length ? errors : 'none');
} catch (e) {
  console.log('SMOKE FAILED:', e.message);
  await page.screenshot({ path: 'screenshots/_smoke-failure.png' }).catch(() => {});
  console.log('url:', page.url());
  console.log('body snippet:', (await page.locator('body').innerText().catch(() => '')).slice(0, 600));
  console.log('console errors:', errors.slice(0, 10));
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
  process.exit(process.exitCode ?? 0);
}
