#!/usr/bin/env node
/**
 * Hookboard operator helper — provisioning, real-delivery seeding, local
 * preview fixtures and bounded-growth cleanup. Run by an operator only.
 *
 *   node seed.mjs provision   create/reuse the webhook, store its signing
 *                             secret server-side, write local `.env.local`
 *   node seed.mjs seed        create fictional Orders via the operator admin
 *                             JWT so FLXBL delivers real signed events
 *   node seed.mjs fixtures    LOCAL ONLY: write synthetic preview Events via
 *                             the scoped key (for UI work without deliveries)
 *   node seed.mjs status      list webhooks / counts (no secrets)
 *   node seed.mjs cleanup     trim demo tenant to keep-events / keep-orders
 *
 * No secret value is printed. Signing secrets live in
 * `HOOKBOARD_SECRETS_DIR/<webhookId>` (0600); local credentials live in the
 * gitignored `.secrets/` directory.
 *
 * Env (all optional for local; live gets them from the operator):
 *   HOOKBOARD_INSTANCE_URL   FLXBL API base (default http://localhost:3001)
 *   HOOKBOARD_ADMIN_TOKEN    workspace admin JWT (or HOOKBOARD_ADMIN_TOKEN_FILE)
 *   HOOKBOARD_DEMO_TENANT_ID demo tenant uuid (else from .secrets/demo.json / /auth/me)
 *   HOOKBOARD_API_KEY        scoped data-plane key (else .secrets/demo.json local)
 *   HOOKBOARD_TARGET_URL     webhook target (default http://localhost:5196/hookboard/hooks/orders)
 *   HOOKBOARD_WEBHOOK_SLUG   default orders
 *   HOOKBOARD_SECRETS_DIR    default <hookboard>/.secrets/receiver
 *   HOOKBOARD_RECEIVER_URL   default http://127.0.0.1:5196
 *   HOOKBOARD_SKIP_RECEIVER_HEALTH=1   same as --no-health
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SECRETS = path.join(HERE, '.secrets');
const SCHEMA_NAME = 'Hookboard';
const EVENT_TYPES = ['entity.created', 'entity.updated', 'entity.deleted'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function parseArgs(argv) {
  const out = { _: [] };
  const booleans = new Set(['no-env', 'all', 'force', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (booleans.has(key)) out[key] = true;
      else out[key] = argv[++i];
    } else {
      out._.push(a);
    }
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
const command = opts._[0];

const env = process.env;
const instanceUrl = String(opts.instance || env.HOOKBOARD_INSTANCE_URL || 'http://localhost:3001').replace(/\/+$/, '');
const localInstance = LOCAL_HOSTS.has(new URL(instanceUrl).hostname);
const slug = env.HOOKBOARD_WEBHOOK_SLUG || 'orders';
const targetUrl = String(opts.target || env.HOOKBOARD_TARGET_URL || `http://localhost:5196/hookboard/hooks/${slug}`).replace(/\/+$/, '');
const secretsDir = path.resolve(
  HERE,
  opts['secrets-dir'] || env.HOOKBOARD_SECRETS_DIR || path.join('.secrets', 'receiver'),
);
const receiverUrl = String(env.HOOKBOARD_RECEIVER_URL || 'http://127.0.0.1:5196').replace(/\/+$/, '');
const envLocalPath = path.join(HERE, '.env.local');
const credPath = path.join(SECRETS, 'demo.json');
const metaPath = path.join(SECRETS, 'webhook.meta.json');

function log(msg) {
  process.stdout.write(`${msg}\n`);
}
function fail(msg) {
  process.stderr.write(`✗ ${msg}\n`);
  process.exit(1);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readJsonFile(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function readTokenFile(p) {
  try {
    return fs.readFileSync(p, 'utf8').trim();
  } catch {
    return '';
  }
}

const cred = readJsonFile(credPath);
const adminToken =
  env.HOOKBOARD_ADMIN_TOKEN ||
  (env.HOOKBOARD_ADMIN_TOKEN_FILE ? readTokenFile(env.HOOKBOARD_ADMIN_TOKEN_FILE) : '') ||
  (localInstance ? cred?.jwt || '' : '');
const apiKey = env.HOOKBOARD_API_KEY || (localInstance ? cred?.apiKey || '' : '');
const tenantId = env.HOOKBOARD_DEMO_TENANT_ID || (localInstance ? cred?.tenantId || '' : '');

function requireAdminToken() {
  if (!adminToken) {
    fail(
      'No workspace admin JWT. Set HOOKBOARD_ADMIN_TOKEN (or HOOKBOARD_ADMIN_TOKEN_FILE) — the operator admin login for the demo tenant. Local runs may use .secrets/demo.json.',
    );
  }
}

async function api(method, urlPath, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${instanceUrl}${urlPath}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    fail(`Cannot reach FLXBL at ${instanceUrl} (${err?.name || 'network error'}).`);
  }
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: res.status, ok: res.ok, json, text };
}

function apiMessage(r) {
  const msg = r.json?.message;
  if (Array.isArray(msg)) return msg.join('; ');
  return typeof msg === 'string' ? msg : `HTTP ${r.status}`;
}

function writeSecretFile(webhookId, secret) {
  fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
  const file = path.join(secretsDir, webhookId);
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${String(secret).trim()}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
  return file;
}

function writeEnvLocal(extra) {
  const lines = [
    '# generated by seed.mjs — LOCAL ONLY, gitignored, mode 0600.',
    '# No production secret belongs in this file. Do not commit it.',
    'HOOKBOARD_DEMO_MODE=1',
    'HOOKBOARD_HOST=127.0.0.1',
    `HOOKBOARD_PORT=5196`,
    `HOOKBOARD_API_BASE=${instanceUrl}`,
    `HOOKBOARD_DEMO_TENANT_ID=${tenantId}`,
    `HOOKBOARD_API_KEY=${apiKey}`,
    'HOOKBOARD_SECRETS_DIR=./.secrets/receiver',
    `HOOKBOARD_WEBHOOK_SLUG=${slug}`,
    'HOOKBOARD_ORDER_CAP=200',
    'HOOKBOARD_RATE_IP_BURST=2',
    'HOOKBOARD_RATE_IP_INTERVAL_MS=10000',
    'HOOKBOARD_RATE_GLOBAL_BURST=5',
    'HOOKBOARD_RATE_GLOBAL_INTERVAL_MS=3000',
    '',
  ];
  fs.writeFileSync(envLocalPath, lines.join('\n'), { mode: 0o600 });
  fs.chmodSync(envLocalPath, 0o600);
  if (extra) log(extra);
  return envLocalPath;
}

/* ========================================================================== */
/* provision                                                                  */
/* ========================================================================== */

async function cmdProvision() {
  requireAdminToken();
  const me = await api('GET', '/api/v1/auth/me', { token: adminToken });
  if (me.status !== 200) fail(`Admin token is not accepted by /api/v1/auth/me (HTTP ${me.status}: ${apiMessage(me)}).`);
  const meTenant = me.json?.tenantId || me.json?.tenant?.id;
  if (!meTenant) fail('Could not resolve the tenant from /api/v1/auth/me.');
  if (tenantId && tenantId !== meTenant) fail('HOOKBOARD_DEMO_TENANT_ID does not match the admin token tenant.');
  if (!tenantId) fail('HOOKBOARD_DEMO_TENANT_ID is required for provisioning.');

  const list = await api('GET', '/api/v1/webhooks', { token: adminToken });
  if (!list.ok) fail(`Could not list webhooks (HTTP ${list.status}: ${apiMessage(list)}).`);
  const hooks = Array.isArray(list.json) ? list.json : list.json?.items || list.json?.data || [];
  const schemaHooks = hooks.filter((h) => h.schemaName === SCHEMA_NAME);
  let hook = schemaHooks.find((h) => h.targetUrl === targetUrl) || null;

  let secret = null;
  let created = false;
  let rotated = false;

  if (!hook) {
    if (schemaHooks.length > 0) {
      log(`note: replacing ${schemaHooks.length} existing ${SCHEMA_NAME} webhook(s) whose targetUrl is not ${targetUrl}`);
      for (const old of schemaHooks) {
        const del = await api('DELETE', `/api/v1/webhooks/${old.id}`, { token: adminToken });
        if (!del.ok && del.status !== 404) fail(`Could not delete old webhook ${old.id} (HTTP ${del.status}).`);
      }
    }
    const res = await api('POST', '/api/v1/webhooks', {
      token: adminToken,
      body: { schemaName: SCHEMA_NAME, entityNames: ['Order'], targetUrl, eventTypes: EVENT_TYPES },
    });
    if (res.status !== 201 || !res.json?.id || !res.json?.secret) {
      if (localInstance && res.status === 400 && /targetUrl/i.test(apiMessage(res))) {
        log('! The local backend rejected the localhost webhook target (strict target validation; ALLOW_INSECURE_WEBHOOK_TARGETS is off).');
        log('  Expected on the shared local stack: real local deliveries need a local backend started with');
        log('  ALLOW_INSECURE_WEBHOOK_TARGETS=true (dev only). Falling back to LOCAL PREVIEW setup (no webhook).');
        fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
        let envWritten = false;
        if (apiKey && !opts['no-env']) {
          writeEnvLocal();
          envWritten = true;
        }
        log(`  local env → ${envWritten ? `${path.relative(HERE, envLocalPath)} (0600, gitignored)` : 'not written (no scoped key)'}`);
        log('');
        log('Next (local preview):');
        log('  npm run receiver            # terminal 1 — loads .env.local on 127.0.0.1:5196');
        log('  node seed.mjs fixtures      # synthetic local preview Events (NOT real deliveries)');
        log('  npm run dev                 # http://localhost:5186/hookboard/');
        log('Live provisioning uses the public HTTPS target and works with strict SSRF.');
        return;
      }
      fail(`Could not create the webhook (HTTP ${res.status}: ${apiMessage(res)}).`);
    }
    hook = res.json;
    secret = res.json.secret;
    created = true;
  } else {
    const file = path.join(secretsDir, hook.id);
    const existingSecret = fs.existsSync(file) ? readTokenFile(file) : '';
    if (!existingSecret) {
      // The create response is the only time the secret is returned; if our
      // local file is gone, rotate (no overlap window) and store the new one.
      const res = await api('POST', `/api/v1/webhooks/${hook.id}/rotate-secret`, { token: adminToken });
      if (!res.ok || !res.json?.secret) fail(`Webhook exists but secret file is missing; rotate failed (HTTP ${res.status}).`);
      secret = res.json.secret;
      rotated = true;
    }
  }

  let secretFile = path.join(secretsDir, hook.id);
  if (secret) secretFile = writeSecretFile(hook.id, secret);
  else {
    try {
      fs.chmodSync(secretFile, 0o600);
    } catch {
      /* ignore */
    }
  }

  fs.mkdirSync(SECRETS, { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    metaPath,
    `${JSON.stringify(
      {
        webhookId: hook.id,
        tenantId,
        schemaName: SCHEMA_NAME,
        entityNames: ['Order'],
        eventTypes: EVENT_TYPES,
        targetUrl,
        slug,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  );

  const health = await fetch(`${receiverUrl}/healthz`, { signal: AbortSignal.timeout(2500) })
    .then((r) => r.ok)
    .catch(() => false);

  let envWritten = false;
  if (localInstance && !opts['no-env']) {
    if (!apiKey) {
      log('note: no scoped HOOKBOARD_API_KEY available; not writing .env.local (export it yourself).');
    } else {
      writeEnvLocal();
      envWritten = true;
    }
  }

  log(`${created ? '✓ created' : rotated ? '✓ reused (rotated secret)' : '✓ reused'} webhook ${hook.id}`);
  log(`  schema=${SCHEMA_NAME} tenant=${tenantId} target=${targetUrl}`);
  log(`  events=${EVENT_TYPES.join(',')} entities=Order active=${hook.isActive !== false}`);
  log(`  signing secret → ${path.relative(HERE, secretFile)} (0600; value not printed)`);
  if (envWritten) log(`  local env → ${path.relative(HERE, envLocalPath)} (0600, gitignored)`);
  log(`  receiver health now: ${health ? 'up' : 'not reachable'}`);
  if (localInstance) {
    log('');
    log('Next (local):');
    log('  npm run receiver            # terminal 1 — loads .env.local on 127.0.0.1:5196');
    log('  node seed.mjs seed          # terminal 2 — real Orders → signed deliveries');
    log('    (needs ALLOW_INSECURE_WEBHOOK_TARGETS=true on the LOCAL backend only; otherwise:)');
    log('  node seed.mjs fixtures      # synthetic local preview Events for UI work');
  } else {
    log('');
    log('Next (live): ensure the receiver is running with HOOKBOARD_SECRETS_DIR set to this secrets dir, then:');
    log(`  HOOKBOARD_INSTANCE_URL=${instanceUrl} HOOKBOARD_ADMIN_TOKEN_FILE=<admin-jwt-file> HOOKBOARD_DEMO_TENANT_ID=${tenantId} node seed.mjs seed`);
  }
}

/* ========================================================================== */
/* seed — real deliveries                                                     */
/* ========================================================================== */

const SEED_ORDERS = [
  { reference: 'ORD-2041', customer: 'Meridian Supply', amount: 1240, stage: 'confirmed' },
  { reference: 'ORD-2042', customer: 'Solstice Labs', amount: 560, stage: 'confirmed' },
  { reference: 'ORD-2043', customer: 'Northwind Traders', amount: 1850, stage: 'draft', then: 'confirmed' },
  { reference: 'ORD-2044', customer: 'Harbor Point Retail', amount: 415, stage: 'confirmed' },
  { reference: 'ORD-2045', customer: 'Cedar & Co.', amount: 740, stage: 'draft' },
  { reference: 'ORD-2046', customer: 'Atlas Provisions', amount: 3200, stage: 'confirmed', then: 'fulfilled' },
  { reference: 'ORD-2047', customer: 'Meridian Supply', amount: 248, stage: 'draft', remove: true },
  { reference: 'ORD-2048', customer: 'Solstice Labs', amount: 2120, stage: 'confirmed' },
];

async function queryEntity(entity, body, token) {
  const res = await api('POST', `/api/v1/dynamic/${entity}/query`, { token, body });
  if (!res.ok) return { ok: false, res };
  return { ok: true, data: Array.isArray(res.json?.data) ? res.json.data : [], totalCount: res.json?.totalCount };
}

async function cmdSeed() {
  requireAdminToken();
  const skipHealth = Boolean(opts['no-health']) || env.HOOKBOARD_SKIP_RECEIVER_HEALTH === '1';
  if (!skipHealth) {
    const health = await fetch(`${receiverUrl}/healthz`, { signal: AbortSignal.timeout(2500) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!health?.ok) {
      fail(
        `Receiver is not reachable at ${receiverUrl}. Start it first (\`npm run receiver\` locally) or pass --no-health when the receiver has no published port (live VPS: the public HTTPS webhook target is the real reachability check).`,
      );
    }
  } else {
    log('note: receiver health preflight skipped (--no-health); the signed webhook deliveries are the real check.');
  }

  const meta = readJsonFile(metaPath);
  const hooks = await api('GET', '/api/v1/webhooks', { token: adminToken });
  if (!hooks.ok) fail(`Could not list webhooks (HTTP ${hooks.status}).`);
  const list = Array.isArray(hooks.json) ? hooks.json : hooks.json?.items || hooks.json?.data || [];
  const schemaHooks = list.filter((h) => h.schemaName === SCHEMA_NAME);
  const hook = schemaHooks.find((h) => h.targetUrl === targetUrl) || schemaHooks[0] || null;
  if (!hook) fail(`No ${SCHEMA_NAME} webhook exists yet. Run \`node seed.mjs provision\` first.`);
  if (hook.targetUrl !== targetUrl) {
    log(`note: webhook ${hook.id} targets ${hook.targetUrl} (expected ${targetUrl}); deliveries go to the configured target.`);
  }
  if (hook.isActive === false) fail(`Webhook ${hook.id} is inactive — activate it before seeding.`);

  const created = [];
  const existing = [];

  for (const def of SEED_ORDERS) {
    const found = await queryEntity('Order', { where: { reference: { $eq: def.reference } }, limit: 1 }, adminToken);
    if (!found.ok) fail(`Order query failed (HTTP ${found.res.status}).`);
    if (found.data.length > 0) {
      existing.push(def.reference);
      continue;
    }
    const res = await api('POST', '/api/v1/dynamic/Order', {
      token: adminToken,
      body: { reference: def.reference, customer: def.customer, amount: def.amount, stage: def.stage },
    });
    if (res.status !== 201 || !res.json?.id) fail(`Order create failed for ${def.reference} (HTTP ${res.status}: ${apiMessage(res)}).`);
    const order = res.json;
    let emitted = 1;
    let expectedEvents = ['entity.created'];

    if (def.then) {
      const upd = await api('PATCH', `/api/v1/dynamic/Order/${order.id}`, { token: adminToken, body: { stage: def.then } });
      if (!upd.ok) fail(`Order update failed for ${def.reference} (HTTP ${upd.status}: ${apiMessage(upd)}).`);
      emitted += 1;
      expectedEvents.push('entity.updated');
    }
    if (def.remove) {
      const del = await api('DELETE', `/api/v1/dynamic/Order/${order.id}`, { token: adminToken });
      if (!del.ok) fail(`Order delete failed for ${def.reference} (HTTP ${del.status}: ${apiMessage(del)}).`);
      emitted += 1;
      expectedEvents.push('entity.deleted');
    }

    created.push({ def, orderId: order.id, expectedEvents, emitted });
    log(`→ ${def.reference} ${def.customer} $${def.amount} ${def.stage}${def.then ? ` → ${def.then}` : ''}${def.remove ? ' → deleted' : ''}  (expect ${emitted} event${emitted === 1 ? '' : 's'})`);
  }

  if (created.length === 0) {
    log(`✓ All ${existing.length} seed orders already exist — nothing new created. (${existing.join(', ')})`);
    return;
  }

  log(`waiting for ${created.length} order${created.length === 1 ? '' : 's'} to produce ${created.reduce((n, c) => n + c.emitted, 0)} real signed event(s)…`);
  const deadline = Date.now() + 35_000;
  let pending = created.slice();
  let lastCounts = '';

  while (Date.now() < deadline && pending.length > 0) {
    await sleep(1000);
    const still = [];
    for (const item of pending) {
      const ev = await queryEntity('Event', { where: { entityId: { $eq: item.orderId } }, limit: 10 }, adminToken);
      if (!ev.ok) continue;
      const types = ev.data.map((e) => e.eventType);
      const haveAll = item.expectedEvents.every((t) => types.includes(t));
      if (!haveAll) still.push(item);
    }
    lastCounts = `${pending.length} pending`;
    pending = still;
  }

  if (pending.length > 0) {
    log('');
    log(`✗ ${pending.length} of ${created.length} seeded order(s) have not produced all expected Events after 35s: ${pending.map((p) => p.def.reference).join(', ')}`);
    log('  Check: webhook is active and targets the public receiver; receiver logs show hook_accepted;');
    log('  for a LOCALHOST target the local backend must run with ALLOW_INSECURE_WEBHOOK_TARGETS=true (dev only).');
    log('  Run `node seed.mjs status` and `node seed.mjs fixtures` (local preview) if needed.');
    process.exit(1);
  }

  log(`✓ seeded ${created.length} order(s) and observed all ${created.reduce((n, c) => n + c.emitted, 0)} signed Events in the ledger.`);
}

/* ========================================================================== */
/* fixtures — LOCAL synthetic preview Events only                             */
/* ========================================================================== */

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

const FIXTURE_PLAN = [
  { reference: 'ORD-2041', customer: 'Meridian Supply', amount: 1240, stage: 'confirmed', type: 'entity.created', offsetMs: 75 * 60_000 },
  { reference: 'ORD-2042', customer: 'Solstice Labs', amount: 560, stage: 'confirmed', type: 'entity.created', offsetMs: 58 * 60_000 },
  { reference: 'ORD-2043', customer: 'Northwind Traders', amount: 1850, stage: 'draft', type: 'entity.created', offsetMs: 44 * 60_000 },
  { reference: 'ORD-2043', customer: 'Northwind Traders', amount: 1850, stage: 'confirmed', type: 'entity.updated', offsetMs: 31 * 60_000 },
  { reference: 'ORD-2044', customer: 'Harbor Point Retail', amount: 415, stage: 'confirmed', type: 'entity.created', offsetMs: 23 * 60_000 },
  { reference: 'ORD-2045', customer: 'Cedar & Co.', amount: 740, stage: 'draft', type: 'entity.created', offsetMs: 17 * 60_000 },
  { reference: 'ORD-2046', customer: 'Atlas Provisions', amount: 3200, stage: 'confirmed', type: 'entity.created', offsetMs: 12 * 60_000 },
  { reference: 'ORD-2046', customer: 'Atlas Provisions', amount: 3200, stage: 'fulfilled', type: 'entity.updated', offsetMs: 8 * 60_000, seenCount: 2 },
  { reference: 'ORD-2047', customer: 'Meridian Supply', amount: 248, stage: 'draft', type: 'entity.created', offsetMs: 5 * 60_000 },
  { reference: 'ORD-2047', customer: 'Meridian Supply', amount: 248, stage: 'draft', type: 'entity.deleted', offsetMs: 2 * 60_000 },
  { reference: 'ORD-2048', customer: 'Solstice Labs', amount: 2120, stage: 'confirmed', type: 'entity.created', offsetMs: 20_000 },
];

async function cmdFixtures() {
  if (!localInstance && !opts.force) {
    fail(
      '`fixtures` writes synthetic preview Events and is LOCAL ONLY. Refusing against a non-local instance (use --force only for an isolated throwaway backend, never the live demo tenant).',
    );
  }
  const token = apiKey || adminToken;
  if (!token) fail('No scoped API key / admin token available for fixtures.');
  const now = Date.now();
  let created = 0;
  let skipped = 0;

  for (let i = 0; i < FIXTURE_PLAN.length; i++) {
    const item = FIXTURE_PLAN[i];
    const n = String(i + 1).padStart(2, '0');
    const eventId = `evt_local_preview_${n}`;
    const entityId = `node_preview_${item.reference.toLowerCase()}`;
    const existing = await queryEntity('Event', { where: { eventId: { $eq: eventId } }, limit: 1 }, token);
    if (existing.ok && existing.data.length > 0) {
      skipped += 1;
      continue;
    }
    const receivedAt = new Date(now - item.offsetMs).toISOString();
    const occurredAt = new Date(now - item.offsetMs - 800).toISOString();
    const fullPayload = {
      eventId,
      eventType: item.type,
      timestamp: occurredAt,
      tenantId,
      schemaName: SCHEMA_NAME,
      entityName: 'Order',
      schemaVersion: '1.0.0',
      data:
        item.type === 'entity.deleted'
          ? { id: entityId }
          : {
              id: entityId,
              reference: item.reference,
              customer: item.customer,
              amount: item.amount,
              stage: item.stage,
              ...(item.reference === 'ORD-2045' ? { notes: 'Leave with the receiving dock — fictional demo note.' } : {}),
            },
    };
    const raw = JSON.stringify(fullPayload);
    const record = {
      eventId,
      eventType: item.type,
      entityName: 'Order',
      entityId,
      occurredAt,
      receivedAt,
      bodySha256: sha256Hex(raw),
      payload: {
        eventId,
        eventType: item.type,
        timestamp: occurredAt,
        schemaName: SCHEMA_NAME,
        entityName: 'Order',
        schemaVersion: '1.0.0',
        data: fullPayload.data,
      },
      source: 'event',
      seenCount: item.seenCount || 1,
    };
    const res = await api('POST', '/api/v1/dynamic/Event', { token, body: record });
    if (res.status !== 201 && res.status !== 200) {
      fail(`Fixture Event create failed for ${eventId} (HTTP ${res.status}: ${apiMessage(res)}). Does the key have entity:Event:create?`);
    }
    created += 1;
  }

  log(`✓ local preview fixtures: ${created} synthetic Event(s) created, ${skipped} already present.`);
  log('  These are LOCAL synthetic preview rows (NOT real deliveries) — never present them as live proof.');
  log('  The live demo tenant is seeded by `node seed.mjs seed` through real signed deliveries.');
}

/* ========================================================================== */
/* status                                                                     */
/* ========================================================================== */

async function cmdStatus() {
  requireAdminToken();
  const hooks = await api('GET', '/api/v1/webhooks', { token: adminToken });
  const list = hooks.ok ? (Array.isArray(hooks.json) ? hooks.json : hooks.json?.items || hooks.json?.data || []) : [];
  log(`FLXBL: ${instanceUrl}`);
  log(`webhooks (${list.length}):`);
  for (const h of list) {
    log(`  ${h.id}  ${h.isActive ? 'active' : 'INACTIVE'}  ${h.schemaName}  [${(h.eventTypes || []).join(',')}] → ${h.targetUrl}`);
  }
  const orders = await queryEntity('Order', { limit: 1000, includeCount: true }, adminToken);
  const events = await queryEntity('Event', { limit: 1000, includeCount: true }, adminToken);
  log(`Orders: ${orders.ok ? orders.totalCount ?? orders.data.length : 'query failed'}`);
  log(`Events: ${events.ok ? events.totalCount ?? events.data.length : 'query failed'}`);
  for (const file of ['webhook.meta.json']) {
    const meta = readJsonFile(path.join(SECRETS, file));
    if (meta) log(`local meta: webhookId=${meta.webhookId} target=${meta.targetUrl}`);
  }
  try {
    const files = fs.readdirSync(secretsDir).filter((f) => !f.startsWith('.'));
    log(`secret files in ${path.relative(HERE, secretsDir)}: ${files.length}`);
  } catch {
    log(`secret files in ${path.relative(HERE, secretsDir)}: directory missing`);
  }
}

/* ========================================================================== */
/* cleanup — bounded growth                                                   */
/* ========================================================================== */

async function deleteEntity(entity, id, token) {
  const res = await api('DELETE', `/api/v1/dynamic/${entity}/${encodeURIComponent(id)}`, { token });
  return res.ok || res.status === 404;
}

async function cmdCleanup() {
  requireAdminToken();
  const keepEvents = opts['keep-events'] !== undefined ? Number(opts['keep-events']) : 200;
  const keepOrders = opts['keep-orders'] !== undefined ? Number(opts['keep-orders']) : 50;
  const all = Boolean(opts.all);
  if (all && !localInstance && !opts.force) {
    fail('`cleanup --all` on a non-local instance needs --force (it removes every Order and Event in the demo tenant).');
  }

  const orders = await queryEntity('Order', { limit: 1000 }, adminToken);
  if (!orders.ok) fail(`Order query failed (HTTP ${orders.res.status}).`);
  const events = await queryEntity('Event', { limit: 1000, orderBy: 'receivedAt', orderDirection: 'DESC' }, adminToken);
  if (!events.ok) fail(`Event query failed (HTTP ${events.res.status}).`);

  let removedOrders = 0;
  let removedEvents = 0;

  if (all) {
    for (const order of orders.data) {
      if (await deleteEntity('Order', order.id, adminToken)) removedOrders += 1;
    }
    if (removedOrders > 0) await sleep(2500); // let entity.deleted deliveries land
    const fresh = await queryEntity('Event', { limit: 1000, orderBy: 'receivedAt', orderDirection: 'DESC' }, adminToken);
    for (const event of fresh.ok ? fresh.data : []) {
      if (await deleteEntity('Event', event.id, adminToken)) removedEvents += 1;
    }
    await sleep(1500);
    const again = await queryEntity('Event', { limit: 1000, orderBy: 'receivedAt', orderDirection: 'DESC' }, adminToken);
    for (const event of again.ok ? again.data : []) {
      if (await deleteEntity('Event', event.id, adminToken)) removedEvents += 1;
    }
    log(`✓ cleanup --all: deleted ${removedOrders} Order(s), ${removedEvents} Event(s) in the demo tenant.`);
    return;
  }

  const sortedOrders = orders.data.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  for (const order of sortedOrders.slice(keepOrders)) {
    if (await deleteEntity('Order', order.id, adminToken)) removedOrders += 1;
  }
  if (removedOrders > 0) await sleep(2500); // entity.deleted events from the trim land first

  const freshEvents = await queryEntity('Event', { limit: 1000, orderBy: 'receivedAt', orderDirection: 'DESC' }, adminToken);
  const sortedEvents = (freshEvents.ok ? freshEvents.data : events.data)
    .slice()
    .sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')));
  for (const event of sortedEvents.slice(keepEvents)) {
    if (await deleteEntity('Event', event.id, adminToken)) removedEvents += 1;
  }
  log(`✓ cleanup: kept newest ${Math.min(keepOrders, sortedOrders.length)} Order(s) and newest ${Math.min(keepEvents, sortedEvents.length)} Event(s); deleted ${removedOrders} order(s), ${removedEvents} event(s).`);
}

/* ========================================================================== */

const USAGE = `Usage: node seed.mjs <provision|seed|fixtures|status|cleanup> [options]

Operator-only helper for the Hookboard live demo. Never prints secrets.

Commands:
  provision   create/reuse the Hookboard webhook, store its signing secret server-side
  seed        create fictional Orders → FLXBL delivers real signed entity.* Events
  fixtures    LOCAL ONLY synthetic preview Events (not deliveries; never live proof)
  status      list webhooks and demo-tenant counts (no secrets)
  cleanup     trim to --keep-events (200) / --keep-orders (50); --all [--force off-local]

Options:
  --instance <url>       FLXBL API base (or HOOKBOARD_INSTANCE_URL)
  --target <url>         webhook target (or HOOKBOARD_TARGET_URL)
  --secrets-dir <dir>    signing secret dir (or HOOKBOARD_SECRETS_DIR)
  --no-env               do not write .env.local on local runs
  --no-health            skip the receiver /healthz preflight (live: no published receiver port)
  --force                allow --all cleanup off-local / fixtures off-local (think twice)
`;

async function main() {
  if (opts.help || !command || command === 'help') {
    log(USAGE);
    return;
  }
  switch (command) {
    case 'provision':
      return cmdProvision();
    case 'seed':
      return cmdSeed();
    case 'fixtures':
      return cmdFixtures();
    case 'status':
      return cmdStatus();
    case 'cleanup':
      return cmdCleanup();
    default:
      fail(`Unknown command "${command}".\n\n${USAGE}`);
  }
}

main().catch((err) => {
  fail(`Unexpected error: ${err?.message || err}`);
});
