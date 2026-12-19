import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE_URL = process.env.RELAYDESK_URL || 'http://localhost:5181';
const INSTANCE = process.env.RELAYDESK_INSTANCE_URL || 'http://localhost:3001';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The Dynamic REST tenant throttle is 100 requests / minute per tenant. Other
 * showcase tooling (e.g. the portfolio audit) shares this tenant, so the E2E
 * preflight waits until the bucket has room again before seeding and starting.
 */
async function waitForTenantQuota(): Promise<void> {
  let token = '';
  try {
    const cred = JSON.parse(fs.readFileSync(path.join(ROOT, '.secrets', 'northwind.json'), 'utf8')) as { jwt?: string };
    token = cred.jwt ?? '';
  } catch {
    /* seeding below will surface a clearer error if credentials are missing */
  }
  if (!token) return;
  const deadline = Date.now() + 150_000;
  for (;;) {
    const res = await fetch(`${INSTANCE}/api/v1/dynamic/Feedback/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ limit: 1 }),
    });
    if (res.status !== 429) return;
    if (Date.now() > deadline) {
      throw new Error('FLXBL tenant throttle is still exhausted after waiting 150s — wait a moment and re-run the E2E.');
    }
    const retryAfter = Number(res.headers.get('retry-after') ?? 30);
    console.log(`[global-setup] Dynamic API tenant throttle is exhausted (429); waiting ${retryAfter}s for the window to reset…`);
    await new Promise((r) => setTimeout(r, Math.min(Math.max(retryAfter, 1), 65) * 1000 + 500));
  }
}

/**
 * E2E global setup:
 *  - verify the RelayDesk dev server and the FLXBL backend are reachable;
 *  - wait out any exhausted tenant rate-limit window;
 *  - ensure the demo dataset exists (`seed.mjs` is a no-op when the tenant already
 *    has data) and that the v2 fields are backfilled.
 * Run `node seed.mjs --force` first if you want to reset the demo data.
 */
export default async function globalSetup(): Promise<void> {
  const appRes = await fetch(BASE_URL).catch(() => null);
  if (!appRes || !appRes.ok) {
    throw new Error(
      `RelayDesk is not reachable at ${BASE_URL}. Start it from the project root: nohup npm run dev -- --port 5181 --strictPort > .dev.log 2>&1 &`,
    );
  }
  const healthRes = await fetch(`${INSTANCE}/health`).catch(() => null);
  if (!healthRes || !healthRes.ok) {
    throw new Error(`FLXBL backend is not reachable at ${INSTANCE} — the demo tenants live there.`);
  }

  await waitForTenantQuota();

  const env = { ...process.env, RELAYDESK_INSTANCE_URL: INSTANCE };
  const opts = { cwd: ROOT, env, stdio: 'inherit' as const };
  execFileSync('node', ['seed.mjs'], opts);
  execFileSync('node', ['seed.mjs', '--backfill-v2'], opts);
}
