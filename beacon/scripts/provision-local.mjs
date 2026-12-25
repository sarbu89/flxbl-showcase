#!/usr/bin/env node
/**
 * LOCAL DEV provisioning for Beacon — creates the demo workspace on the
 * shared local backend (:3001), activates the `Beacon` v1.0.0 schema, writes
 * an operator state file and runs the seed.
 *
 * This is NOT the live provisioning path: production provisioning lives in
 * the phase-10 operator harness and targets https://api.getflxbl.com with a
 * one-use invite. This script is for local dev/Playwright only:
 *
 *   1. login as the demo account from provision.config.json (or register it
 *      through MailDev if it does not exist yet),
 *   2. ensure the `Beacon` v1.0.0 schema exists and is ACTIVE,
 *   3. write 0600 state to .secrets/local-tenant.json,
 *   4. run seed.mjs (idempotent).
 *
 * Env: BEACON_INSTANCE_URL (default provision.config.json instanceUrl),
 *      BEACON_MAILDEV_URL (default provision.config.json maildevUrl),
 *      BEACON_LOCAL_STATE (default .secrets/local-tenant.json).
 *
 * Never prints the demo email, password or token.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskId, runSeed } from '../seed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'provision.config.json'), 'utf8'));
const TENANT = CONFIG.tenants[0];
const BASE = (process.env.BEACON_INSTANCE_URL || CONFIG.instanceUrl || 'http://localhost:3001').replace(/\/+$/, '');
const MAILDEV = (process.env.BEACON_MAILDEV_URL || CONFIG.maildevUrl || 'http://localhost:1080').replace(/\/+$/, '');
const STATE_PATH = process.env.BEACON_LOCAL_STATE || path.join(ROOT, '.secrets', 'local-tenant.json');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, CONFIG.schemaFile || 'schema.json'), 'utf8'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function jsonFetch(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json };
}

async function tryLogin() {
  const r = await jsonFetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: TENANT.email, password: CONFIG.password }),
  });
  if (r.ok && r.json?.access_token) return { token: r.json.access_token, status: r.status };
  return { token: null, status: r.status, message: r.json?.message };
}

async function findActivationCode(email, timeoutMs = 30_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await jsonFetch(`${MAILDEV}/api/email`);
      const list = Array.isArray(r.json) ? r.json : [];
      const mine = list.find((m) => (m.to || []).some((t) => t.address === email));
      if (mine) {
        const text = `${mine.text || ''}\n${mine.html || ''}`;
        const m = text.match(/\b(\d{6})\b/);
        if (m) return m[1];
      }
    } catch {
      /* maildev may still be starting */
    }
    await sleep(500);
  }
  return null;
}

async function ensureDemoAccount() {
  let login = await tryLogin();
  if (login.token) return login.token;

  if (login.status === 429) {
    throw new Error('Login is rate-limited (429). Wait a moment and rerun, or run phase10/qa/clear-dev-throttle.sh first.');
  }

  console.error('  demo account does not exist yet — registering it through the local MailDev activation flow…');
  const reg = await jsonFetch(`${BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      email: TENANT.email,
      password: CONFIG.password,
      tenantName: TENANT.tenantName,
      fullName: TENANT.fullName,
    }),
  });
  if (reg.status === 429) {
    throw new Error(
      'Register is rate-limited (429) for this IP. Run phase10/qa/clear-dev-throttle.sh, then rerun provision:local.',
    );
  }
  if (reg.status !== 201 && reg.status !== 200) {
    login = await tryLogin();
    if (login.token) return login.token;
    throw new Error(
      `Register failed (HTTP ${reg.status}): ${typeof reg.json?.message === 'string' ? reg.json.message : JSON.stringify(reg.json).slice(0, 200)}`,
    );
  }

  const code = await findActivationCode(TENANT.email);
  if (!code) throw new Error('No activation code arrived in MailDev within 30s. Is MailDev running on :1080?');
  const act = await jsonFetch(`${BASE}/api/v1/auth/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: TENANT.email, activationCode: code }),
  });
  if (!act.ok) {
    throw new Error(`Activation failed (HTTP ${act.status}).`);
  }
  login = await tryLogin();
  if (!login.token) throw new Error(`Login after activation failed (HTTP ${login.status}).`);
  return login.token;
}

async function ensureSchema(token) {
  const auth = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const listSchemas = async () => {
    const r = await jsonFetch(`${BASE}/api/v1/schemas`, { headers: auth });
    const arr = Array.isArray(r.json) ? r.json : r.json?.schemas || r.json?.items || r.json?.data || [];
    return { status: r.status, arr };
  };

  let sl = await listSchemas();
  if (sl.status !== 200) throw new Error(`GET /schemas failed (HTTP ${sl.status}).`);
  let mine = sl.arr.filter((s) => s.name === SCHEMA.name);
  if (mine.length > 1) throw new Error(`More than one schema named ${SCHEMA.name} exists in this workspace — refusing to guess.`);
  if (mine.length === 1 && mine[0].version !== SCHEMA.version) {
    throw new Error(
      `A schema named ${SCHEMA.name} exists at v${mine[0].version}, expected v${SCHEMA.version}. Refusing to overwrite.`,
    );
  }
  let schema = mine[0] || null;

  if (!schema) {
    const payload = {
      name: SCHEMA.name,
      version: SCHEMA.version,
      description: SCHEMA.description,
      entities: SCHEMA.entities,
      relationships: SCHEMA.relationships ?? [],
    };
    const r = await jsonFetch(`${BASE}/api/v1/schemas`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.status !== 200 && r.status !== 201) {
      throw new Error(`POST /schemas failed (HTTP ${r.status}): ${JSON.stringify(r.json).slice(0, 300)}`);
    }
    const created = r.json?.schema || r.json || {};
    if (!created.id) throw new Error('POST /schemas did not return a schema id.');
    schema = { id: created.id, name: created.name || SCHEMA.name, version: created.version || SCHEMA.version, status: created.status || null };
    console.error(`  schema ${SCHEMA.name} v${SCHEMA.version} created`);
  }

  if (schema.status !== 'ACTIVE') {
    const ac = await jsonFetch(`${BASE}/api/v1/schemas/${schema.id}/activate`, {
      method: 'POST',
      headers: auth,
    });
    if (ac.status !== 200 && ac.status !== 201) {
      throw new Error(`Schema activate failed (HTTP ${ac.status}): ${JSON.stringify(ac.json).slice(0, 200)}`);
    }
  }

  // Poll until ACTIVE + dynamic REST responds for Incident.
  let active = false;
  let lastStatus = '';
  for (let i = 0; i < 90; i++) {
    sl = await listSchemas();
    const cur = sl.arr.find((s) => s.id === schema.id) || sl.arr.find((s) => s.name === SCHEMA.name && s.version === SCHEMA.version);
    lastStatus = cur ? String(cur.status ?? cur.isActive) : 'missing';
    if (cur && (cur.status === 'ACTIVE' || cur.isActive === true)) {
      schema = { ...schema, ...cur };
      active = true;
      break;
    }
    await sleep(1000);
  }
  if (!active) throw new Error(`Schema ${SCHEMA.name} did not become ACTIVE (last status: ${lastStatus}).`);

  let dynStatus = 0;
  for (let i = 0; i < 30; i++) {
    const r = await jsonFetch(`${BASE}/api/v1/dynamic/Incident/query`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 1 }),
    });
    dynStatus = r.status;
    if (r.status === 200 || r.status === 201) break;
    await sleep(1000);
  }
  if (dynStatus !== 200 && dynStatus !== 201) throw new Error(`Dynamic REST did not serve Incident after activation (HTTP ${dynStatus}).`);
  return schema;
}

async function main() {
  console.error(`Beacon local provisioning → ${BASE}`);
  const token = await ensureDemoAccount();
  const me = await jsonFetch(`${BASE}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!me.ok || !me.json?.tenantId) throw new Error(`/auth/me failed (HTTP ${me.status}).`);
  const schema = await ensureSchema(token);

  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const state = {
    project: 'beacon',
    key: TENANT.key,
    label: TENANT.label,
    tenantName: me.json.tenant?.name || TENANT.tenantName,
    tenantId: me.json.tenantId,
    userId: me.json.id,
    schemaId: schema.id,
    schemaName: SCHEMA.name,
    schemaVersion: SCHEMA.version,
    schemaStatus: 'ACTIVE',
    emailMasked: TENANT.email.replace(/^(.).*(@.*)$/, '$1•••$2'),
    instanceUrl: BASE,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  console.error(`  state written (0600) → ${path.relative(ROOT, STATE_PATH)} · tenant ${maskId(state.tenantId)}`);

  const summary = await runSeed({ env: { ...process.env, BEACON_SEED_STATE: STATE_PATH } });
  console.error(`  room ready: ${summary.incidents.total} signals · ${summary.updates.total} updates`);
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify({ ok: true, state: path.relative(ROOT, STATE_PATH), summary }, null, 2)}\n`);
  }
}

main().catch((err) => {
  console.error(`\n✗ Beacon local provisioning failed: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
