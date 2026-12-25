#!/usr/bin/env node
/**
 * Write gallery/gallery.config.js for a deployment.
 *
 *   node deploy/configure-gallery.mjs --demo-base-url https://showcase.getflxbl.com --live
 *   node deploy/configure-gallery.mjs --reset          # back to local-only defaults
 *
 * With --live + --demo-base-url the gallery's "Open demo" buttons become
 * "<demo-base-url>/<slug>/" (relaydesk → /relaydesk/, fieldledger → /fieldledger/,
 * stockroom → /stockroom/, beacon → /beacon/) — exactly the layout deploy/Caddyfile
 * serves. Hookboard's explicit liveDemoUrls entry is preserved.
 * Without a demo base URL the gallery never renders a dead demo link: on localhost
 * it points at the Vite dev servers, anywhere else it shows "Live demo · not public yet".
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(ROOT, 'gallery', 'gallery.config.js');

const args = process.argv.slice(2);
let demoBaseUrl = null;
let live = null;
let reset = false;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--reset') reset = true;
  else if (a === '--live') live = true;
  else if (a === '--no-live') live = false;
  else if (a === '--demo-base-url') demoBaseUrl = args[++i] ?? null;
  else if (a.startsWith('--demo-base-url=')) demoBaseUrl = a.slice('--demo-base-url='.length);
  else {
    console.error(`Unknown argument: ${a}`);
    process.exit(2);
  }
}

// Read the current config so localDemoUrls / links survive a re-run.
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(CONFIG_PATH, 'utf8'), sandbox);
const cfg = sandbox.window.FLXBL_GALLERY_CONFIG ?? {};

if (reset) {
  cfg.demoBaseUrl = '';
  cfg.demosLive = false;
} else {
  if (demoBaseUrl !== null) {
    const cleaned = demoBaseUrl.trim().replace(/\/+$/, '');
    if (cleaned && !/^https?:\/\//.test(cleaned)) {
      console.error('--demo-base-url must start with https:// (or http:// for a local dry-run).');
      process.exit(2);
    }
    cfg.demoBaseUrl = cleaned;
  }
  if (live === null) {
    cfg.demosLive = Boolean(cfg.demoBaseUrl);
  } else {
    cfg.demosLive = live;
  }
  if (cfg.demosLive && !cfg.demoBaseUrl) {
    console.error('--live needs --demo-base-url (e.g. https://showcase.getflxbl.com).');
    process.exit(2);
  }
}

const header = `/**
 * FLXBL Showcase gallery — runtime configuration.
 * WRITTEN BY deploy/configure-gallery.mjs on ${new Date().toISOString()}.
 * Reset the defaults with: node deploy/configure-gallery.mjs --reset
 */
`;
const body = `window.FLXBL_GALLERY_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
fs.writeFileSync(CONFIG_PATH, header + body);

console.log(`gallery/gallery.config.js updated:`);
console.log(`  demoBaseUrl: ${cfg.demoBaseUrl || '(empty — local fallback only)'}`);
console.log(`  demosLive  : ${Boolean(cfg.demosLive)}`);
if (cfg.demoBaseUrl && cfg.demosLive) {
  for (const slug of ['relaydesk', 'fieldledger', 'stockroom', 'beacon']) {
    console.log(`  demo link  : ${cfg.demoBaseUrl}/${slug}/`);
  }
}
