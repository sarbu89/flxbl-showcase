import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const b = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/foreign.json','utf8'));
const keys = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/api-keys.json','utf8'));
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const { rec, save } = makeRecorder('isolation');
let n = 0;
function rl(label, r, extra = {}) {
  const row = rec('T' + String(++n).padStart(2,'0'), label, r, { detail: r.text.slice(0, 260), ...extra });
  return r;
}
// fresh active schema id for alpha
let r = await raw('GET', '/api/v1/schemas', { token: a.jwt });
const alphaSchemaId = (r.json || []).find(s => s.isActive)?.id;
const alphaMigId = '4365898f-8160-4921-ba6a-f39314993083';
// create disposable alpha target task for destructive cross-tenant probes
r = await raw('POST', '/api/v1/dynamic/Task', { token: a.jwt, body: { title: 'QA1 isolation target', done: false, priority: 'low' } });
const target = r.json.id; console.log('alpha target task', target);
// get a relationship id on alpha
r = await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: a.jwt });
const rel = r.json?.[0]?.relationship?.id; console.log('alpha rel id', rel);
const alphaTask = d.taskIds[0]; // known existing
// sanity: alpha can read target
r = await raw('GET', `/api/v1/dynamic/Task/${target}`, { token: a.jwt });
rl('sanity: alpha GET own target -> 200', r);
// --- cross-tenant reads/writes by id with foreign JWT
rl('B GET alpha Task by id (expect 404)', await raw('GET', `/api/v1/dynamic/Task/${target}`, { token: b.jwt }));
rl('B PUT alpha Task by id (expect 404)', await raw('PUT', `/api/v1/dynamic/Task/${target}`, { token: b.jwt, body: { title: 'QA1 HACKED BY B PUT', done: true, priority: 'high' } }));
rl('B PATCH alpha Task by id (expect 404)', await raw('PATCH', `/api/v1/dynamic/Task/${target}`, { token: b.jwt, body: { title: 'QA1 HACKED BY B PATCH', done: true } }));
rl('B GET alpha Task with X-Tenant-Id=alpha header (expect 404)', await raw('GET', `/api/v1/dynamic/Task/${target}`, { token: b.jwt, tenantId: a.tenantId }));
rl('B GET alpha Task with ?tenantId=alpha (expect 404)', await raw('GET', `/api/v1/dynamic/Task/${target}?tenantId=${a.tenantId}`, { token: b.jwt }));
rl('B GET alpha Workspace by id (expect 404)', await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}`, { token: b.jwt }));
rl('B GET alpha Note by id (expect 404)', await raw('GET', `/api/v1/dynamic/Note/${d.noteId}`, { token: b.jwt }));
// confirm target unchanged
r = await raw('GET', `/api/v1/dynamic/Task/${target}`, { token: a.jwt });
const unchanged = r.json?.title === 'QA1 isolation target' && r.json?.done === false;
rl('alpha target unchanged after B PUT/PATCH attempts: ' + unchanged, r, { detail: { title: r.json?.title, done: r.json?.done, unchanged } });
// --- list / query scoping
rl('B GET Task list (expect no alpha rows)', await raw('GET', '/api/v1/dynamic/Task?limit=50', { token: b.jwt }));
rl('B GET Task list with X-Tenant-Id=alpha (expect none)', await raw('GET', '/api/v1/dynamic/Task?limit=50', { token: b.jwt, tenantId: a.tenantId }));
rl('B GET Task list with ?tenantId=alpha (expect none)', await raw('GET', `/api/v1/dynamic/Task?limit=50&tenantId=${a.tenantId}`, { token: b.jwt }));
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { where: { id: { $eq: target } }, limit: 10 } });
rl('B POST query where id=alphaTarget (expect 0 rows)', r);
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { where: { tenantId: { $eq: a.tenantId } }, limit: 10 } });
rl('B POST query where tenantId=alpha (expect 0 rows)', r);
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { where: { $or: [{ tenantId: { $eq: a.tenantId } }, { done: { $eq: false } }] }, limit: 10 } });
rl('B POST query $or tenantId=alpha (expect 0 rows)', r);
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { where: { tenantId: { $eq: a.tenantId } }, select: ['id'], limit: 10 } });
rl('B POST query tenantId=alpha select id (expect 0)', r);
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { tenantId: a.tenantId, where: { title: { $startsWith: 'QA1' } } } });
rl('B POST query top-level tenantId=alpha (expect 400)', r);
// alpha query with foreign tenantId filter
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { tenantId: { $eq: b.tenantId } }, limit: 10 } });
rl('alpha POST query where tenantId=B (expect 0 rows)', r);
r = await raw('GET', `/api/v1/dynamic/Task?limit=50&tenantId=${b.tenantId}`, { token: a.jwt });
rl('alpha GET list ?tenantId=B (expect alpha rows only)', r, { detail: { n: Array.isArray(r.json) ? r.json.length : null, tenantIds: [...new Set((r.json||[]).map(x=>x.tenantId))] } });
r = await raw('GET', '/api/v1/dynamic/Task?limit=50', { token: a.jwt, tenantId: b.tenantId });
rl('alpha GET list X-Tenant-Id=B (expect alpha rows only)', r, { detail: { n: Array.isArray(r.json) ? r.json.length : null, tenantIds: [...new Set((r.json||[]).map(x=>x.tenantId))] } });
// --- relationship cross-tenant
rl('B GET alpha rel list (expect 404/403)', await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: b.jwt }));
rl('B POST rel from alpha ws to alpha task (expect 404/403)', await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: b.jwt, body: { targetId: d.taskIds[1] } }));
if (rel) {
  rl('B PATCH alpha rel by targetId (expect 404/403)', await raw('PATCH', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${d.taskIds[0]}`, { token: b.jwt, body: { properties: {} } }));
  rl('B PATCH alpha rel by-id (expect 404/403)', await raw('PATCH', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/by-id/${rel}`, { token: b.jwt, body: { properties: {} } }));
  rl('B DELETE alpha rel by targetId (expect 404/403)', await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${d.taskIds[0]}`, { token: b.jwt }));
  rl('B DELETE alpha rel by-id (expect 404/403)', await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/by-id/${rel}`, { token: b.jwt }));
  r = await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: a.jwt });
  rl('alpha rel list intact after B attempts: ' + (Array.isArray(r.json) && r.json.length >= 1), r, { detail: { n: r.json?.length } });
}
// --- batch cross-tenant with foreign JWT
rl('B batch UPDATE alpha target (expect error/no-op)', await raw('PATCH', '/api/v1/dynamic/Task/batch', { token: b.jwt, body: { items: [{ id: target, data: { title: 'QA1 HACKED BY B BATCH', done: true } }] } }));
rl('B batch DELETE alpha target (expect error/no-op)', await raw('DELETE', '/api/v1/dynamic/Task/batch', { token: b.jwt, body: { ids: [target] } }));
r = await raw('GET', `/api/v1/dynamic/Task/${target}`, { token: a.jwt });
rl('alpha target still intact after B batch attempts: ' + (r.status === 200 && r.json?.title === 'QA1 isolation target'), r, { detail: { status: r.status, title: r.json?.title } });
// B creates its own batch item? skip (read-only B)
// --- GraphQL cross-tenant
const g = (token, tenant, query) => raw('POST', `/api/v1/dynamic-gql/${tenant}`, { token, body: { query } });
rl('B JWT on alpha GraphQL path (expect 404/403)', await g(b.jwt, a.tenantId, 'query { tasks { title } }'));
rl('alpha JWT on B GraphQL path (expect 404/403)', await g(a.jwt, b.tenantId, 'query { tasks { title } }'));
r = await g(b.jwt, b.tenantId, `query { task(id:"${target}"){ id title } }`);
rl('B GraphQL own path task(alphaId) (expect null)', r, { detail: r.text.slice(0,200) });
r = await g(b.jwt, b.tenantId, `query { tasks(search:"apple"){ title } workspaces(where:{name:{startsWith:"QA1"}}){ name } }`);
rl('B GraphQL own path search/list for alpha terms (expect empty)', r, { detail: r.text.slice(0,250) });
r = await g(a.jwt, a.tenantId, `query { task(id:"${target}"){ id title } }`);
rl('sanity alpha GraphQL own path task (expect found)', r, { detail: r.text.slice(0,200) });
// --- vector/search cross-tenant
rl('B vector-search on alpha-only ProbeDoc entity (expect 404)', await raw('POST', '/api/v1/dynamic/ProbeDoc/vector-search', { token: b.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 2 } }));
rl('B search alpha term on Task (expect 0)', await raw('POST', '/api/v1/dynamic/Task/query', { token: b.jwt, body: { search: 'apple', limit: 10 } }));
// --- control plane cross-tenant with B JWT (read-only + harmless probes only)
rl('B GET alpha schema by id (expect 404)', await raw('GET', `/api/v1/schemas/${alphaSchemaId}`, { token: b.jwt }));
rl('B PUT alpha schema (expect 404)', await raw('PUT', `/api/v1/schemas/${alphaSchemaId}`, { token: b.jwt, body: { description: 'hacked by B' } }));
rl('B GET alpha openapi spec (expect 404)', await raw('GET', `/api/v1/schemas/${alphaSchemaId}/openapi.json`, { token: b.jwt }));
rl('B GET alpha migration status (expect 404)', await raw('GET', `/api/v1/schemas/migrations/${alphaMigId}/status`, { token: b.jwt }));
rl('B GET alpha user roles (expect 404/403)', await raw('GET', `/api/v1/users/${a.userId}/roles`, { token: b.jwt }));
rl('B GET /schemas list (expect only B)', await raw('GET', '/api/v1/schemas', { token: b.jwt }));
rl('B GET /schemas?tenantId=alpha (expect only B)', await raw('GET', `/api/v1/schemas?tenantId=${a.tenantId}`, { token: b.jwt }));
if (keys.expired?.id) rl('B DELETE alpha API key id (expect 404)', await raw('DELETE', `/api/v1/keys/${keys.expired.id}`, { token: b.jwt }));
// cleanup alpha target
r = await raw('DELETE', `/api/v1/dynamic/Task/${target}`, { token: a.jwt });
rl('cleanup alpha target via alpha JWT -> 204', r);
save({ alphaSchemaId, target, rel, alphaTenantId: a.tenantId, foreignTenantId: b.tenantId });
