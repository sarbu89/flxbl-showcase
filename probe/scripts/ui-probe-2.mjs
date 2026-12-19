import fs from 'node:fs';
import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const cred = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha.json','utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = []; const failed = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,250)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0,250)));
page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(/token=[^&]+/,'token=…')}`); });
await page.goto('http://localhost:5173/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.getByPlaceholder('your@email.com').fill(cred.email);
await page.getByPlaceholder('Your password').fill(cred.password);
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForTimeout(3500);
console.log('URL after login:', page.url());
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-02-dashboard.png', fullPage: false });
const info = await page.evaluate(() => ({
  title: document.title,
  text: document.body.innerText.slice(0, 2500),
  links: [...document.querySelectorAll('a')].map(a => ({ text: a.innerText.trim().replace(/\s+/g,' ').slice(0,40), href: a.getAttribute('href') })).filter(x=>x.href).slice(0,40),
  buttons: [...document.querySelectorAll('button')].map(b => b.innerText.trim().replace(/\s+/g,' ').slice(0,40)).filter(Boolean).slice(0,25),
}));
console.log(JSON.stringify(info, null, 1));
console.log('console errors:', errors.slice(0,12));
console.log('failed responses:', failed.slice(0,12));
await page.context().storageState({ path: '/tmp/flxbl-probe/out/ui-auth-state.json' });
await browser.close();
