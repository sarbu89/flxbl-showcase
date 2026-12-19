import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const viewer = users.find(u=>u.key==='viewer');
const keys = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/api-keys.json','utf8'));
const { rec, save } = makeRecorder('escalation');
let n = 0;
async function call(label, method, path, { token, apiKey, body } = {}) {
  const r = await raw(method, path, { token, apiKey, body });
  let detail = r.json ? JSON.stringify(r.json).slice(0, 260) : r.text.slice(0,200);
  rec('E' + String(++n).padStart(2,'0'), label, r, { detail });
  return r;
}
// original schema description + identity config snapshot
let r = await raw('GET', '/api/v1/schemas/' + a.schemaId, { token: a.jwt });
const origDesc = r.json.description;
// 1) viewer mutates schema description via PUT
r = await call('viewer PUT schema description (expect 403 for read-only role)', 'PUT', '/api/v1/schemas/' + a.schemaId, { token: viewer.jwt, body: { description: origDesc + ' [edited by QAViewer]' } });
const descChanged = r.status === 200 && r.json.description?.includes('QAViewer');
console.log('descChanged:', descChanged);
if (descChanged) {
  await raw('PUT', '/api/v1/schemas/' + a.schemaId, { token: a.jwt, body: { description: origDesc } });
  console.log('restored description via admin');
}
// 2) viewer changes identity auth policy
let ic = await raw('GET', '/api/v1/identity/config', { token: a.jwt });
const origReq = ic.json.requireEmailVerification;
r = await call('viewer PUT identity config requireEmailVerification=false (expect 403)', 'PUT', '/api/v1/identity/config', { token: viewer.jwt, body: { requireEmailVerification: false } });
const cfgChanged = r.status === 200 && r.json.requireEmailVerification === false;
console.log('identity config changed by viewer:', cfgChanged);
if (cfgChanged) {
  await raw('PUT', '/api/v1/identity/config', { token: a.jwt, body: { requireEmailVerification: origReq } });
  console.log('restored identity config via admin');
}
// 3) viewer webhooks
r = await call('viewer GET webhooks (list)', 'GET', '/api/v1/webhooks', { token: viewer.jwt });
const whBody = { schemaName: 'Showcase Capability Probe', entityNames: ['Task'], targetUrl: 'http://127.0.0.1:18999/qa-webhook', eventTypes: ['entity.created', 'entity.updated', 'entity.deleted'] };
r = await call('viewer POST webhook localhost target (expect 403)', 'POST', '/api/v1/webhooks', { token: viewer.jwt, body: whBody });
let whId = r.json?.id || r.json?.webhook?.id;
if (r.status === 201 || r.status === 200) {
  console.log('webhook created by viewer; keys:', Object.keys(r.json), 'has secret field:', 'secret' in JSON.stringify(r.json).toLowerCase() ? (/"secret"\s*:/.test(JSON.stringify(r.json)) ? 'yes' : 'no') : 'no');
  r = await call('viewer GET webhook by id (does response expose secret?)', 'GET', '/api/v1/webhooks/' + whId, { token: viewer.jwt });
  r = await call('viewer DELETE own-created webhook (expect 403?)', 'DELETE', '/api/v1/webhooks/' + whId, { token: viewer.jwt });
  if (r.status >= 400) await raw('DELETE', '/api/v1/webhooks/' + whId, { token: a.jwt });
}
// 4) viewer other control-plane writes
await call('viewer POST users/invite (expect 403)', 'POST', '/api/v1/users/invite', { token: viewer.jwt, body: { email: 'showcase.probe.invited-by-viewer@example.com', roles: ['QAViewer'] } });
await call('viewer GET audit-logs', 'GET', '/api/v1/audit-logs', { token: viewer.jwt });
await call('viewer GET tenants/me', 'GET', '/api/v1/tenants/me', { token: viewer.jwt });
await call('viewer POST files/upload-url', 'POST', '/api/v1/files/upload-url', { token: viewer.jwt, body: { filename: 'qa.txt', contentType: 'text/plain', size: 5 } });
// 5) empty-scope API key control-plane reads
const emptyKey = keys.empty.key;
if (emptyKey) {
  for (const [label, path] of [
    ['empty-scope key GET /auth/me', '/api/v1/auth/me'],
    ['empty-scope key GET /schemas', '/api/v1/schemas'],
    ['empty-scope key GET /users', '/api/v1/users'],
    ['empty-scope key GET /roles', '/api/v1/roles'],
    ['empty-scope key GET /keys', '/api/v1/keys'],
    ['empty-scope key GET /webhooks', '/api/v1/webhooks'],
    ['empty-scope key GET /audit-logs', '/api/v1/audit-logs'],
    ['empty-scope key GET /identity/config', '/api/v1/identity/config'],
    ['empty-scope key GET /tenants/me', '/api/v1/tenants/me'],
    ['empty-scope key GET /schema-templates', '/api/v1/schema-templates'],
    ['empty-scope key GET /files', '/api/v1/files'],
    ['empty-scope key GET /embedding/usage', '/api/v1/embedding/usage'],
    ['empty-scope key GET /api/v1/dynamic/Task', '/api/v1/dynamic/Task?limit=1'],
    ['empty-scope key POST /api/v1/dynamic/Task/query', '/api/v1/dynamic/Task/query'],
  ]) {
    const method = label.includes('POST') ? 'POST' : 'GET';
    await call(label, method, path, { apiKey: emptyKey, body: method === 'POST' ? { limit: 1 } : undefined });
  }
}
save({ descChanged, cfgChanged });
