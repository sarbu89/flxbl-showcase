import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0,200)));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForTimeout(2500);
console.log('URL:', page.url());
console.log('TITLE:', await page.title());
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-01-landing.png', fullPage: false });
const info = await page.evaluate(() => ({
  text: document.body.innerText.slice(0, 1500),
  inputs: [...document.querySelectorAll('input')].map(i => ({ name: i.name, id: i.id, type: i.type, placeholder: i.placeholder, autocomplete: i.autocomplete })),
  buttons: [...document.querySelectorAll('button')].map(b => ({ text: b.innerText.trim().slice(0,50), type: b.type })).slice(0,20),
  links: [...document.querySelectorAll('a')].map(a => ({ text: a.innerText.trim().slice(0,40), href: a.getAttribute('href') })).slice(0,25),
}));
console.log(JSON.stringify(info, null, 1));
console.log('console errors:', errors.slice(0,10));
await browser.close();
