import fs from 'node:fs';
import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: '/tmp/flxbl-probe/out/ui-auth-state.json' });
const page = await ctx.newPage();
const errors = []; const failed = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0,200)));
page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(/token=[^&]+/,'token=…')}`); });
const routes = ['/schemas','/data','/api-keys','/webhooks','/audit-log','/users','/roles','/profile','/settings','/billing'];
const out = [];
for (const route of routes) {
  const b = errors.length;
  await page.goto('http://localhost:5173' + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(1600);
  const info = await page.evaluate(() => ({ url: location.pathname + location.search, heading: (document.querySelector('h1,h2')?.innerText || '').slice(0,90), text: document.body.innerText.replace(/\s+/g,' ').slice(0, 1400), buttons: [...document.querySelectorAll('button')].map(b=>b.innerText.replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,25), inputs: [...document.querySelectorAll('input,textarea,select')].map(i=>({ph:i.placeholder||'',type:i.type||i.tagName,label:i.getAttribute('aria-label')||''})).slice(0,15) }));
  out.push({ route, ...info, errors: errors.slice(b) });
  await page.screenshot({ path: `/tmp/flxbl-probe/out/ui-route-${route.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')}.png`, fullPage: false });
  console.log(`\n### ${route} -> ${info.url} heading=${info.heading} errors=${JSON.stringify(errors.slice(b))}`);
  console.log(info.text.slice(0, 520));
  console.log('BUTTONS:', JSON.stringify(info.buttons.slice(0,12)));
}
console.log('\nALL console errors:', errors.length, errors.slice(0,12));
console.log('failed responses:', [...new Set(failed)].slice(0,20));
fs.writeFileSync('/tmp/flxbl-probe/out/ui-routes.json', JSON.stringify(out, null, 2));
try { await browser.close(); } catch {}
process.exit(0);
