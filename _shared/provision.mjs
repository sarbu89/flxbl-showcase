#!/usr/bin/env node
/**
 * FLXBL showcase tenant provisioning helper (local dev only).
 *
 * Creates/activates FLXBL tenant admin accounts, creates the tenant's first
 * schema from a JSON file, creates a full-access data-plane API key, and writes
 * local demo credentials + a CLI token store.
 *
 * Usage:
 *   node _shared/provision.mjs <config.json> [--force-key]
 *
 * Config shape (paths relative to ~/Developer/flxbl-showcase/<project>/):
 * {
 *   "project": "relaydesk",
 *   "instanceUrl": "http://localhost:3001",
 *   "maildevUrl": "http://localhost:1080",
 *   "password": "DemoPass2026!",
 *   "schemaFile": "schema.json",
 *   "apiKeyScopes": ["*"],
 *   "tenants": [
 *     {"key":"northwind","label":"Northwind Digital","tenantName":"Northwind Digital","email":"relaydesk.northwind@example.com","fullName":"Maya Chen"}
 *   ]
 * }
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED_DIR = path.dirname(fileURLToPath(import.meta.url));
const SHOWCASE_ROOT = path.resolve(SHARED_DIR, '..');
const args = process.argv.slice(2);
const configPath = args.find((a) => !a.startsWith('--'));
if (!configPath) {
  console.error('Usage: node _shared/provision.mjs <config.json> [--force-key]');
  process.exit(2);
}
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const INSTANCE = (config.instanceUrl || 'http://localhost:3001').replace(/\/$/, '');
const MAILDEV = (config.maildevUrl || 'http://localhost:1080').replace(/\/$/, '');
const PROJECT = config.project;
const PROJECT_DIR = path.join(SHOWCASE_ROOT, PROJECT);
const SECRETS_DIR = path.join(PROJECT_DIR, '.secrets');
const PASSWORD = config.password || 'DemoPass2026!';
const FORCE_KEY = args.includes('--force-key');
fs.mkdirSync(SECRETS_DIR, { recursive: true, mode: 0o700 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, urlPath, { body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(INSTANCE + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, json, ok: res.ok };
}

function fail(msg, extra) {
  console.error('✗ ' + msg);
  if (extra !== undefined) {
    console.error(typeof extra === 'string' ? extra : JSON.stringify(extra, null, 2).slice(0, 1500));
  }
  process.exit(1);
}

async function login(email) {
  const r = await call('POST', '/api/v1/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200 || !r.json?.access_token) return null;
  return r.json.access_token;
}

async function profile(token) {
  const r = await call('GET', '/api/v1/auth/me', { token });
  if (r.status !== 200) fail('GET /auth/me failed', r);
  return r.json;
}

async function findActivationCode(email, afterMs) {
  const wanted = email.toLowerCase();
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(MAILDEV + '/api/email');
      if (res.ok) {
        const list = await res.json();
        const matches = (Array.isArray(list) ? list : [])
          .filter((m) => m.to?.some((t) => String(t.address || '').toLowerCase() === wanted))
          .filter((m) => /activat/i.test(m.subject || '') || /Activation Code/i.test(m.text || ''))
          .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
        for (const m of matches) {
          if (afterMs && new Date(m.time || 0).getTime() + 2000 < afterMs) continue;
          const text = m.text || '';
          const html = m.html || '';
          let code = (text.match(/Your Activation Code\s*\n+\s*(\d{6})/i) || [])[1];
          if (!code) code = (text.match(/^\s*(\d{6})\s*$/m) || [])[1];
          if (!code) code = (html.replace(/<[^>]+>/g, ' ').match(/Activation Code\s*(\d{6})/i) || [])[1];
          if (code) return code;
        }
      }
    } catch (e) { /* maildev may be briefly unavailable */ }
    await sleep(400);
  }
  return null;
}

async function ensureSchema(token, schemaFile) {
  const listRes = await call('GET', '/api/v1/schemas', { token });
  if (listRes.status !== 200) fail('GET /schemas failed', listRes);
  const list = Array.isArray(listRes.json) ? listRes.json : (listRes.json?.items || listRes.json?.data || []);
  let schema = list.find((s) => s.status === 'ACTIVE') || list[0];
  if (schema) {
    return { schema, created: false };
  }
  let schemaBody;
  if (config.schema && typeof config.schema === 'object') {
    schemaBody = config.schema;
  } else {
    const schemaPath = path.resolve(PROJECT_DIR, schemaFile || 'schema.json');
    schemaBody = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  }
  if (!schemaBody.version) schemaBody = { ...schemaBody, version: '1.0.0' };
  const createRes = await call('POST', '/api/v1/schemas', { token, body: schemaBody });
  if (!createRes.ok) fail('POST /schemas failed', createRes);
  const created = createRes.json;
  const id = created.id || created.schemaId || created.schema?.id;
  // Wait for the initial schema to become active.
  let active = null;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const lr = await call('GET', '/api/v1/schemas', { token });
    const arr = Array.isArray(lr.json) ? lr.json : (lr.json?.items || lr.json?.data || []);
    active = arr.find((s) => s.id === id) || arr.find((s) => s.status === 'ACTIVE');
    if (active && active.status === 'ACTIVE') break;
    await sleep(700);
  }
  if (!active || active.status !== 'ACTIVE') fail('Schema did not become ACTIVE', { created, active });
  return { schema: active, created: true, createResponse: created };
}

async function ensureApiKey(token, project, tenantKey, existing) {
  if (existing?.apiKey && !FORCE_KEY) {
    // Validate the stored key cheaply through the data plane (Workspace/does not exist is fine).
    try {
      const r = await call('GET', '/api/v1/auth/me', { token: existing.apiKey });
      if (r.status === 403 || r.status === 200) return existing;
    } catch { /* fall through to create */ }
  }
  const keyName = `${project}-${tenantKey}-showcase`;
  const r = await call('POST', '/api/v1/keys', {
    token,
    body: { name: keyName, scopes: config.apiKeyScopes || ['*'] },
  });
  if (!r.ok) fail('POST /keys failed', r);
  const j = r.json;
  const plaintext = j.plaintextKey || j.apiKey?.key || j.key;
  if (!plaintext) fail('API key response did not contain plaintextKey', Object.keys(j));
  return {
    apiKey: plaintext,
    apiKeyId: j.apiKey?.id || j.id || null,
    apiKeyPrefix: j.apiKey?.prefix || null,
    apiKeyName: keyName,
    apiKeyScopes: j.apiKey?.scopes || config.apiKeyScopes || ['*'],
  };
}

function writeCredential(key, data, suffix = '') {
  const p = path.join(SECRETS_DIR, `${key}${suffix}.json`);
  fs.writeFileSync(p, JSON.stringify(data, null, 2), { mode: 0o600 });
  return p;
}

function tokenStoreFor(cred) {
  const payload = JSON.parse(Buffer.from(cred.jwt.split('.')[1], 'base64url').toString());
  const store = {
    version: 2,
    tokens: {
      [INSTANCE]: {
        instanceUrl: INSTANCE,
        accessToken: cred.jwt,
        email: cred.email,
        tenantId: cred.tenantId,
        userId: cred.userId,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
        storedAt: new Date().toISOString(),
      },
    },
  };
  const p = path.join(SECRETS_DIR, `${cred.key}.tokens.json`);
  fs.writeFileSync(p, JSON.stringify(store, null, 2), { mode: 0o600 });
  return p;
}

const results = [];
for (const tenant of config.tenants || []) {
  const email = tenant.email;
  if (!tenant.key || !email) fail('tenant entries need key and email');
  const credPath = path.join(SECRETS_DIR, `${tenant.key}.json`);
  let existing = null;
  if (fs.existsSync(credPath)) {
    try { existing = JSON.parse(fs.readFileSync(credPath, 'utf8')); } catch { existing = null; }
  }

  let jwt = await login(email);
  let createdUser = false;
  if (!jwt) {
    const reg = await call('POST', '/api/v1/auth/register', {
      body: {
        email,
        password: PASSWORD,
        tenantName: tenant.tenantName || tenant.label || tenant.key,
        fullName: tenant.fullName || tenant.label || tenant.key,
      },
    });
    if (reg.status !== 201) {
      if (reg.status === 409 || /exists|already/i.test(JSON.stringify(reg.json))) {
        fail(`Account ${email} exists but password login failed. Use the password from config or a new email.`, reg.json);
      }
      fail(`Register failed for ${email} (${reg.status})`, reg.json);
    }
    createdUser = true;
    const code = await findActivationCode(email, Date.now() - 30000);
    if (!code) fail(`No activation code mail found for ${email}`);
    const act = await call('POST', '/api/v1/auth/activate', { body: { email, activationCode: code } });
    if (!act.ok && !/already/i.test(JSON.stringify(act.json))) fail(`Activation failed for ${email}`, act.json);
    jwt = await login(email);
    if (!jwt) fail(`Login after activation failed for ${email}`);
  }

  const me = await profile(jwt);
  const tenantId = me.tenantId || me.tenant?.id;
  const userId = me.id || me.userId;
  if (!tenantId) fail('Could not resolve tenantId from /auth/me', me);

  const { schema, created } = await ensureSchema(jwt, config.schemaFile);
  const keyInfo = await ensureApiKey(jwt, PROJECT, tenant.key, existing && existing.tenantId === tenantId ? existing : null);

  const cred = {
    project: PROJECT,
    key: tenant.key,
    label: tenant.label || tenant.tenantName || tenant.key,
    email,
    password: PASSWORD,
    fullName: tenant.fullName || tenant.label || tenant.key,
    tenantId,
    userId,
    tenantName: me.tenant?.name || tenant.tenantName || tenant.key,
    instanceUrl: INSTANCE,
    schemaId: schema.id,
    schemaName: schema.name,
    schemaVersion: schema.version,
    schemaStatus: schema.status,
    jwt,
    ...keyInfo,
    createdAt: new Date().toISOString(),
  };
  writeCredential(tenant.key, cred);
  writeCredential(tenant.key, cred, '.tokens');
  const tokensPath = tokenStoreFor(cred);
  results.push(cred);

  console.log(`✓ ${PROJECT}/${tenant.key}: tenant=${tenantId} schema=${schema.version} (${created ? 'created' : 'existing'}) user=${email} keyPrefix=${cred.apiKeyPrefix || 'n/a'} tokens=${path.relative(SHOWCASE_ROOT, tokensPath)}`);
  await sleep(100);
}

// Non-secret demo account summary (still inside the 700 secrets dir).
const summaryPath = path.join(SECRETS_DIR, 'tenants.json');
const summary = results.map((c) => ({
  key: c.key,
  label: c.label,
  tenantName: c.tenantName,
  tenantId: c.tenantId,
  email: c.email,
  password: c.password,
  fullName: c.fullName,
  schemaVersion: c.schemaVersion,
  schemaName: c.schemaName,
  instanceUrl: c.instanceUrl,
}));
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), { mode: 0o600 });
console.log(`\nWrote ${results.length} tenant credential file(s) in ${path.relative(SHOWCASE_ROOT, SECRETS_DIR)}/ (mode 600, gitignored).`);
console.log(`Demo accounts: ${summary.map((s) => `${s.key}=${s.email} / ${s.password}`).join(' | ')}`);
console.log(`CLI example: FLXBL_INSTANCE_URL=${INSTANCE} FLXBL_TOKEN_PATH=${path.join(SECRETS_DIR, results[0]?.key + '.tokens.json')} flxbl whoami --json`);
