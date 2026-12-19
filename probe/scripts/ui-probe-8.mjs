import fs from 'node:fs';
import pw from '/Users/marko/Developer/flxbl-monolith/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 }, storageState: '/tmp/flxbl-probe/out/ui-auth-state.json' });
const page = await ctx.newPage();
let memberResp = null;
page.on('response', async r => { if (r.url().includes('/api/v1/dynamic/Member')) { try { memberResp = { status: r.status(), body: await r.text() }; } catch {} } });
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.waitForTimeout(3500);
const card = await page.locator('[data-testid="identity-metrics-card"]').first();
try { await card.scrollIntoViewIfNeeded({ timeout: 3000 }); } catch {}
await page.waitForTimeout(800);
let cardText = null; try { cardText = await card.innerText({ timeout: 3000 }); } catch (e) { cardText = 'ERR ' + String(e).slice(0,120); }
console.log('CARD TEXT:', JSON.stringify(cardText));
console.log('MEMBER RESPONSE:', memberResp ? memberResp.body.slice(0, 600) : null);
await page.screenshot({ path: '/tmp/flxbl-probe/out/ui-dashboard-identity-card.png', fullPage: false });
// scroll so card visible and screenshot element
try { await card.screenshot({ path: '/tmp/flxbl-probe/out/ui-identity-card.png' }); console.log('card screenshot saved'); } catch (e) { console.log('card shot err', String(e).slice(0,120)); }
process.exit(0);
