import fs from 'node:fs';
import { raw, sleep, saveCred, loadCred, MAILDEV } from './lib.mjs';
const PASSWORD = 'DemoPass2026!';
const email = 'showcase.probe.beta@example.com';
async function findCode(wanted, afterMs) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const res = await fetch(MAILDEV + '/api/email');
    const list = await res.json();
    const matches = (Array.isArray(list) ? list : [])
      .filter((m) => m.to?.some((t) => String(t.address || '').toLowerCase() === wanted.toLowerCase()))
      .filter((m) => /activat/i.test(m.subject || '') || /Activation Code/i.test(m.text || ''))
      .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
    for (const m of matches) {
      if (afterMs && new Date(m.time || 0).getTime() + 2000 < afterMs) continue;
      const text = m.text || '';
      let code = (text.match(/Your Activation Code\s*\n+\s*(\d{6})/i) || [])[1];
      if (!code) code = (text.match(/^\s*(\d{6})\s*$/m) || [])[1];
      if (code) return code;
    }
    await sleep(400);
  }
  return null;
}
async function main() {
  if (fs.existsSync('/tmp/flxbl-probe/secrets/beta.json')) { console.log('beta exists'); return; }
  let r = await raw('POST', '/api/v1/auth/register', { body: { email, password: PASSWORD, tenantName: 'Probe Beta Works', fullName: 'Bob Beta' } });
  console.log('register', r.status, r.text.slice(0, 200));
  if (r.status !== 201) throw new Error('register failed');
  const code = await findCode(email, Date.now() - 30000);
  if (!code) throw new Error('no activation code');
  r = await raw('POST', '/api/v1/auth/activate', { body: { email, activationCode: code } });
  console.log('activate', r.status);
  r = await raw('POST', '/api/v1/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error('login failed: ' + r.text.slice(0, 200));
  const jwt = r.json.access_token || r.json.accessToken;
  r = await raw('GET', '/api/v1/auth/me', { token: jwt });
  const me = r.json;
  console.log('me keys', Object.keys(me), 'tenantId', me.tenantId, 'id', me.id);
  const schema = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/schema.json', 'utf8'));
  schema.version = '1.0.0';
  r = await raw('POST', '/api/v1/schemas', { token: jwt, body: schema });
  console.log('create schema', r.status, r.text.slice(0, 200));
  const schemaId = r.json?.id;
  let active = null;
  for (let i = 0; i < 40; i++) {
    const lr = await raw('GET', '/api/v1/schemas', { token: jwt });
    const arr = Array.isArray(lr.json) ? lr.json : (lr.json?.items || lr.json?.data || []);
    active = arr.find((s) => s.id === schemaId) || arr.find((s) => s.status === 'ACTIVE');
    if (active?.status === 'ACTIVE') break;
    await sleep(600);
  }
  if (active?.status !== 'ACTIVE') throw new Error('schema not active: ' + JSON.stringify(active).slice(0, 300));
  r = await raw('POST', '/api/v1/keys', { token: jwt, body: { name: 'probe-beta-showcase', scopes: ['*'] } });
  if (r.status !== 201) throw new Error('key create failed: ' + r.text.slice(0, 200));
  const plaintext = r.json.plaintextKey || r.json.apiKey?.key || r.json.key;
  const keyId = r.json.apiKey?.id || r.json.id;
  const cred = {
    project: 'probe', key: 'beta', label: 'Probe Beta', email, password: PASSWORD, fullName: 'Bob Beta',
    tenantId: me.tenantId, userId: me.id || me.userId, tenantName: me.tenant?.name || 'Probe Beta Works', instanceUrl: 'http://localhost:3001',
    schemaId, schemaName: active.name, schemaVersion: active.version, schemaStatus: active.status,
    jwt, apiKey: plaintext, apiKeyId: keyId, apiKeyPrefix: r.json.apiKey?.prefix, apiKeyName: 'probe-beta-showcase', apiKeyScopes: r.json.apiKey?.scopes || ['*'],
    createdAt: new Date().toISOString(),
  };
  saveCred('beta', cred);
  // token store
  const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  fs.writeFileSync('/tmp/flxbl-probe/secrets/beta.tokens.json', JSON.stringify({ version: 2, tokens: { 'http://localhost:3001': { instanceUrl: 'http://localhost:3001', accessToken: jwt, email, tenantId: me.tenantId, userId: cred.userId, expiresAt: new Date(payload.exp * 1000).toISOString(), storedAt: new Date().toISOString() } } }, null, 2), { mode: 0o600 });
  // tenants summary merged
  const alpha = loadCred('alpha');
  fs.writeFileSync('/tmp/flxbl-probe/secrets/tenants.json', JSON.stringify([
    { key: 'alpha', label: 'Probe Alpha', tenantName: alpha.tenantName, tenantId: alpha.tenantId, email: alpha.email, password: alpha.password, fullName: alpha.fullName, schemaVersion: alpha.schemaVersion, schemaName: alpha.schemaName, instanceUrl: alpha.instanceUrl },
    { key: 'beta', label: 'Probe Beta', tenantName: cred.tenantName, tenantId: cred.tenantId, email, password: PASSWORD, fullName: 'Bob Beta', schemaVersion: cred.schemaVersion, schemaName: cred.schemaName, instanceUrl: cred.instanceUrl },
  ], null, 2), { mode: 0o600 });
  console.log('beta created', cred.tenantId, cred.schemaName, cred.schemaVersion);
}
main().catch((e) => { console.error(e); process.exit(1); });
