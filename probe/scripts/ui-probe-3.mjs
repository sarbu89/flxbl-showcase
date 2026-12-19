import fs from 'node:fs';
import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: '/tmp/flxbl-probe/out/ui-auth-state.json' });
const page = await ctx.newPage();
const errors = []; const failed = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0,200)));
page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(/token=[^&]+/,'token=…')}`); });
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
const nav = ['Schemas', 'Data Explorer', 'Webhooks', 'API Keys', 'Audit Log', 'Users', 'Roles', 'Profile', 'Settings'];
const out = [];
for (const label of nav) {
  const before = errors.length;
  let clicked = false;
  try {
    const loc = page.getByRole('button', { name: label, exact: true }).first();
    await loc.click({ timeout: 5000 });
    clicked = true;
  } catch (e) { try { await page.getByRole('link', { name: label, exact: true }).first().click({ timeout: 3000 }); clicked = true; } catch {} }
  await page.waitForTimeout(1800);
  const info = await page.evaluate(() => ({ url: location.pathname + location.search, heading: (document.querySelector('h1,h2')?.innerText || '').slice(0,80), text: document.body.innerText.replace(/\s+/g,' ').slice(0, 700), tables: document.querySelectorAll('table').length, inputs: document.querySelectorAll('input,select,textarea').length }));
  out.push({ label, clicked, ...info, errors: errors.slice(before) });
  await page.screenshot({ path: `/tmp/flxbl-probe/out/ui-page-${label.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}.png`, fullPage: false });
  console.log(`\n### ${label} clicked=${clicked} url=${info.url} heading=${info.heading} tables=${info.tables} inputs=${info.inputs} errors=${JSON.stringify(errors.slice(before))}`);
  console.log(info.text.slice(0, 520));
}
console.log('\nALL console errors:', errors.length, errors.slice(0,15));
console.log('failed responses:', [...new Set(failed)].slice(0,20));
fs.writeFileSync('/tmp/flxbl-probe/out/ui-pages.json', JSON.stringify(out, null, 2));
await browser.close();
