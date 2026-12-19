import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const { rec, save } = makeRecorder('rbac');
let n = 0;
async function probe(who, label, method, path, body, expect) {
  const u = users.find(x => x.key === who);
  const rr = await raw(method, path, { token: u.jwt, body });
  let detail = rr.json?.data ? `n=${Array.isArray(rr.json.data)?rr.json.data.length:'obj'}` : (rr.json?.message ? String(rr.json.message).slice(0,140) : (rr.json ? Object.keys(rr.json).slice(0,4).join(',') : rr.text.slice(0,80)));
  if (rr.json?.errors) detail = 'GQL: ' + (rr.json.errors[0]?.extensions?.code||'') + ' ' + String(rr.json.errors[0]?.message).slice(0,100);
  rec('R' + String(++n).padStart(2,'0'), `[${who}] ${label} (expect ${expect})`, rr, { detail, expect });
}
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const goodTask = d.taskIds[2];
const tenant = a.tenantId;
const G = `/api/v1/dynamic-gql/${tenant}`;
// viewer
await probe('viewer', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '200');
await probe('viewer', 'GET Task by id', 'GET', `/api/v1/dynamic/Task/${goodTask}`, undefined, '200');
await probe('viewer', 'POST query Task', 'POST', '/api/v1/dynamic/Task/query', { limit: 1 }, '200');
await probe('viewer', 'GQL tasks query', 'POST', G, { query: 'query { tasks(limit:1){ title } }' }, '200');
await probe('viewer', 'POST Task create', 'POST', '/api/v1/dynamic/Task', { title: 'QA1 viewer create', done: false, priority: 'low' }, '403');
await probe('viewer', 'PATCH Task', 'PATCH', `/api/v1/dynamic/Task/${goodTask}`, { done: true }, '403');
await probe('viewer', 'DELETE Task', 'DELETE', `/api/v1/dynamic/Task/${goodTask}`, undefined, '403');
await probe('viewer', 'GET rel list HAS_TASK', 'GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, undefined, '200');
await probe('viewer', 'POST rel create HAS_TASK', 'POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { targetId: d.taskIds[3] }, '403');
await probe('viewer', 'GQL createTask mutation', 'POST', G, { query: 'mutation { createTask(input:{title:"QA1 viewer gql",done:false,priority:low}){ id } }' }, 'FORBIDDEN');
await probe('viewer', 'GET /schemas', 'GET', '/api/v1/schemas', undefined, '200 or 403');
await probe('viewer', 'GET /users', 'GET', '/api/v1/users', undefined, '403');
await probe('viewer', 'GET /keys', 'GET', '/api/v1/keys', undefined, '403');
await probe('viewer', 'POST /keys read scope', 'POST', '/api/v1/keys', { name: 'probe-viewer-key', scopes: ['entity:Task:read'] }, '403 or 201');
await probe('viewer', 'POST /keys write scope', 'POST', '/api/v1/keys', { name: 'probe-viewer-key2', scopes: ['entity:Task:create'] }, '403');
await probe('viewer', 'POST /roles', 'POST', '/api/v1/roles', { name: 'HackRole', permissions: [{ action: 'entity:*:read' }] }, '403');
await probe('viewer', 'PUT schema', 'PUT', `/api/v1/schemas/${a.schemaId}`, {}, '403');
// editor
await probe('editor', 'POST Task create', 'POST', '/api/v1/dynamic/Task', { title: 'QA1 editor create', done: false, priority: 'medium' }, '201');
await probe('editor', 'PATCH Task', 'PATCH', `/api/v1/dynamic/Task/${goodTask}`, { estimateHours: 2.5 }, '200');
await probe('editor', 'DELETE Task', 'DELETE', `/api/v1/dynamic/Task/${goodTask}`, undefined, '403');
await probe('editor', 'GET rel list HAS_TASK', 'GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, undefined, '200');
await probe('editor', 'POST rel create HAS_TASK', 'POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { targetId: d.taskIds[4] }, '201');
await probe('editor', 'GQL createTask mutation', 'POST', G, { query: 'mutation { createTask(input:{title:"QA1 editor gql",done:false,priority:low}){ id title } }' }, '200');
await probe('editor', 'GET /schemas', 'GET', '/api/v1/schemas', undefined, '200 or 403');
await probe('editor', 'GET /keys', 'GET', '/api/v1/keys', undefined, '403');
await probe('editor', 'GET /users', 'GET', '/api/v1/users', undefined, '403');
// norole (invited with role name Viewer that does not exist)
await probe('norole', 'GET Task list (no roles)', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '403');
await probe('norole', 'POST query Task', 'POST', '/api/v1/dynamic/Task/query', { limit: 1 }, '403');
await probe('norole', 'GQL tasks query', 'POST', G, { query: 'query { tasks(limit:1){ title } }' }, 'FORBIDDEN');
await probe('norole', 'GET /schemas', 'GET', '/api/v1/schemas', undefined, '200 or 403');
await probe('norole', 'GET /auth/me', 'GET', '/api/v1/auth/me', undefined, '200');
// cleanup editor-created task / relationship? delete via admin
const et = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $startsWith: 'QA1 editor' } }, limit: 10 } });
for (const t of (et.json?.data || [])) await raw('DELETE', `/api/v1/dynamic/Task/${t.id}`, { token: a.jwt });
save();
