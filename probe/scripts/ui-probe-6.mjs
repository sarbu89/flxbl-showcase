import fs from 'node:fs';
import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: '/tmp/flxbl-probe/out/ui-auth-state.json' });
const page = await ctx.newPage();
const errors = []; const failed = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0,200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0,200)));
page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
const out = {};
// ---- Data Explorer: click Task
await page.goto('http://localhost:5173/data', { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.waitForTimeout(1800);
try { await page.getByText('Task', { exact: true }).first().click({ timeout: 4000 }); } catch (e) { console.log('Task click failed:', String(e).slice(0,150)); }
await page.waitForTimeout(2200);
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-data-explorer-task.png', fullPage: false });
let txt = await page.evaluate(() => document.body.innerText.replace(/\s+/g,' ').slice(0, 2000));
console.log('\n### Data Explorer Task text:\n', txt.slice(0, 1500));
out.dataExplorerTask = { text: txt.slice(0,80) === '' ? '' : txt, errors: [...errors] };
// ---- API Keys create
await page.goto('http://localhost:5173/api-keys', { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.waitForTimeout(1600);
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-api-keys-before.png' });
await page.getByRole('button', { name: 'Create API Key', exact: true }).click({ timeout: 5000 });
await page.waitForTimeout(1200);
let dialog = await page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]') || document.body;
  return { text: (d.innerText||'').replace(/\s+/g,' ').slice(0,1200), inputs: [...d.querySelectorAll('input,textarea')].map(i => ({ type: i.type, placeholder: i.placeholder, name: i.name, aria: i.getAttribute('aria-label'), value: i.type==='checkbox' ? i.checked : (i.type==='password'?'<pw>':i.value) })).slice(0,12), buttons: [...d.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean).slice(0,10) };
});
console.log('\n### Create API Key dialog:\n', JSON.stringify(dialog, null, 1).slice(0, 2000));
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-api-keys-dialog.png' });
out.apiKeyDialog = dialog;
// try fill name and scopes: text input with placeholder...
let filled = false;
const nameInput = page.locator('[role="dialog"] input[type="text"], [role="dialog"] input:not([type])').first();
try { await nameInput.fill('ui-probe-key', { timeout: 3000 }); filled = true; } catch (e) { console.log('name fill failed', String(e).slice(0,120)); }
// click a scope checkbox for Task read if present
let clickedScope = false;
try {
  const labels = page.locator('[role="dialog"] label, [role="dialog"] [role="checkbox"], [role="dialog"] button');
  const c = await page.getByText(/Task.*read/i).first().count();
  if (c) { await page.getByText(/Task.*read/i).first().click({ timeout: 2000 }); clickedScope = true; }
} catch (e) { console.log('scope click failed', String(e).slice(0,120)); }
console.log('filled name:', filled, 'clickedScope:', clickedScope);
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-api-keys-dialog-filled.png' });
const beforeText = await page.evaluate(() => document.body.innerText);
let submitErr = null;
try { await page.getByRole('button', { name: /Create|Generate|Save/i }).last().click({ timeout: 3000 }); } catch (e) { submitErr = String(e).slice(0,150); }
await page.waitForTimeout(2200);
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-api-keys-after-create.png' });
const afterText = await page.evaluate(() => document.body.innerText);
const masked = afterText.replace(/schemapod_[A-Za-z0-9_-]+/g, 'schemapod_<redacted>');
console.log('\n### after create text (masked):\n', masked.replace(/\s+/g,' ').slice(0, 1200));
out.apiKeyAfter = { submitErr, maskedText: masked.replace(/\s+/g,' ').slice(0,1500), createdRow: afterText.includes('ui-probe-key'), newPlaintextShown: /schemapod_[A-Za-z0-9_-]{20,}/.test(afterText) };
console.log('\nconsole errors:', errors.slice(0,10));
console.log('failed responses:', [...new Set(failed)].slice(0,10));
fs.writeFileSync('/tmp/flxbl-probe/out/ui-interactions.json', JSON.stringify(out, null, 2));
process.exit(0);
