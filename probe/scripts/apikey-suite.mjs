import fs from 'node:fs';
import { loadCred, raw, makeRecorder, sleep } from './lib.mjs';
const a = loadCred('alpha');
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const { rec, save } = makeRecorder('apikeys');
const tenant = a.tenantId;
let n = 0;
async function mk(name, scopes, extra = {}) {
  const r = await raw('POST', '/api/v1/keys', { token: a.jwt, body: { name, scopes, ...extra } });
  let key = r.json?.plaintextKey;
  return { r, key, id: r.json?.apiKey?.id, prefix: r.json?.apiKey?.prefix };
}
const keys = {};
// create scope variations
const specs = [
  ['empty', [], {}],
  ['taskRead', ['entity:Task:read'], {}],
  ['taskReadCreate', ['entity:Task:read', 'entity:Task:create'], {}],
  ['taskAll', ['entity:Task:*'], {}],
  ['relRead', ['relationship:HAS_TASK:read'], {}],
  ['relCreate', ['relationship:HAS_TASK:create'], {}],
  ['wildcard', ['*'], {}],
  ['entityReadWild', ['entity:*:read'], {}],
  ['entityAllWild', ['entity:*:*'], {}],
  ['wsRead', ['entity:Workspace:read'], {}],
  ['taskCreateOnly', ['entity:Task:create'], {}],
  ['badOp', ['entity:Task:fly'], {}],
  ['badEntity', ['entity:Nope:read'], {}],
  ['sourceNameAsRel', ['relationship:Workspace:read'], {}],
  ['expired', ['*'], { expiresAt: new Date(Date.now() - 60000).toISOString() }],
];
for (const [name, scopes, extra] of specs) {
  const { r, key, id } = await mk(`probe-qa-${name}`, scopes, extra);
  const ok = r.status === 201 && key;
  keys[name] = { key, id, status: r.status, scopes: r.json?.apiKey?.scopes, error: r.status !== 201 ? r.text.slice(0, 300) : undefined };
  rec('K' + String(++n).padStart(2,'0'), `create key ${name} ${JSON.stringify(scopes)}`, r, { detail: ok ? { scopes: r.json.apiKey.scopes, expiresAt: r.json.apiKey.expiresAt } : r.text.slice(0,400) });
}
fs.writeFileSync('/tmp/flxbl-probe/secrets/api-keys.json', JSON.stringify(keys, null, 2), { mode: 0o600 });
// create disposable task for update/delete probes
let r = await raw('POST', '/api/v1/dynamic/Task', { token: a.jwt, body: { title: 'QA1 key test target', done: false, priority: 'low' } });
const targetId = r.json?.id; console.log('target task', r.status, targetId);
// helper
async function call(method, path, opts = {}) { const rr = await raw(method, path, opts); return rr; }
async function probe(keyName, label, method, path, body, expect, tokenOverride) {
  const k = keys[keyName];
  if (!k?.key) { return; }
  const rr = await raw(method, path, { apiKey: k.key, body });
  let detail = rr.json?.data ? `n=${rr.json.data.length}` : (rr.json?.message ? String(rr.json.message).slice(0,160) : (rr.json ? Object.keys(rr.json).slice(0,5).join(',') : rr.text.slice(0,100)));
  if (rr.json?.errors) detail = 'GQL error: ' + String(rr.json.errors[0]?.message).slice(0,140);
  rec('K' + String(++n).padStart(2,'0'), `[${keyName}] ${label} (expect ${expect})`, rr, { detail, expect });
}
const goodTask = d.taskIds[0];
const ws = d.wsId;
// empty-scope key
await probe('empty', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '403');
await probe('empty', 'query POST', 'POST', '/api/v1/dynamic/Task/query', { limit: 1 }, '403');
await probe('empty', 'GET /auth/me', 'GET', '/api/v1/auth/me', undefined, '403');
await probe('empty', 'GET /schemas (unscoped key control-plane GET allowed?)', 'GET', '/api/v1/schemas', undefined, '200 per guard contract');
// taskRead key
await probe('taskRead', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '200');
await probe('taskRead', 'GET Task by id', 'GET', `/api/v1/dynamic/Task/${goodTask}`, undefined, '200');
await probe('taskRead', 'query POST Task', 'POST', '/api/v1/dynamic/Task/query', { limit: 1 }, '200');
await probe('taskRead', 'GET Workspace list (other entity)', 'GET', '/api/v1/dynamic/Workspace?limit=1', undefined, '403');
await probe('taskRead', 'POST Task create', 'POST', '/api/v1/dynamic/Task', { title: 'QA1 forbidden create', done: false, priority: 'low' }, '403');
await probe('taskRead', 'PATCH Task', 'PATCH', `/api/v1/dynamic/Task/${goodTask}`, { estimateHours: 3.5 }, '403');
await probe('taskRead', 'DELETE Task', 'DELETE', `/api/v1/dynamic/Task/${goodTask}`, undefined, '403');
await probe('taskRead', 'GET rel list HAS_TASK (entity scope only)', 'GET', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, undefined, '403 (rel scope needed)');
await probe('taskRead', 'GQL query tasks', 'POST', `/api/v1/dynamic-gql/${tenant}`, { query: 'query { tasks(limit:1){ title } }' }, '200');
await probe('taskRead', 'GQL mutation createTask', 'POST', `/api/v1/dynamic-gql/${tenant}`, { query: 'mutation { createTask(input:{title:"QA1 forbidden gql",done:false,priority:low}){ id } }' }, '403');
await probe('taskRead', 'GET /auth/me (control plane)', 'GET', '/api/v1/auth/me', undefined, '403');
await probe('taskRead', 'GET /schemas (control plane, scoped)', 'GET', '/api/v1/schemas', undefined, '403');
await probe('taskRead', 'POST /keys (control plane write)', 'POST', '/api/v1/keys', { name: 'hack', scopes: ['*'] }, '403');
// taskReadCreate key
await probe('taskReadCreate', 'POST Task create', 'POST', '/api/v1/dynamic/Task', { title: 'QA1 keyed create', done: false, priority: 'low' }, '201');
await probe('taskReadCreate', 'PATCH Task', 'PATCH', `/api/v1/dynamic/Task/${targetId}`, { done: true }, '403');
await probe('taskReadCreate', 'DELETE Task', 'DELETE', `/api/v1/dynamic/Task/${targetId}`, undefined, '403');
// task create only: read denied?
await probe('taskCreateOnly', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '403');
// rel scopes
await probe('relRead', 'GET rel list HAS_TASK', 'GET', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, undefined, '200');
await probe('relRead', 'GET Task list (no entity scope)', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '403');
await probe('relRead', 'POST rel create', 'POST', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, { targetId: d.taskIds[1] }, '403');
await probe('relCreate', 'POST rel create', 'POST', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_NOTE`, { targetId: d.noteId }, '403 (wrong rel scope)');
await probe('relCreate', 'POST rel create HAS_TASK', 'POST', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, { targetId: d.taskIds[1] }, '201');
await probe('relCreate', 'GET rel list HAS_TASK (create only)', 'GET', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, undefined, '403');
// wsRead nested scope check
await probe('wsRead', 'GET Workspace list', 'GET', '/api/v1/dynamic/Workspace?limit=1', undefined, '200');
await probe('wsRead', 'GQL nested workspaces->tasks (scope leak?)', 'POST', `/api/v1/dynamic-gql/${tenant}`, { query: 'query { workspaces(limit:1){ name tasks(limit:2){ title dueAt } } }' }, '200 or 403? nested entity scope');
await probe('wsRead', 'GQL nested workspaces->notes', 'POST', `/api/v1/dynamic-gql/${tenant}`, { query: 'query { workspaces(limit:1){ notes { body pinned } } }' }, '200 or 403?');
await probe('wsRead', 'GET rel list HAS_TASK via workspace', 'GET', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, undefined, '403?');
// wildcards
await probe('wildcard', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '200');
await probe('entityReadWild', 'GET Workspace list', 'GET', '/api/v1/dynamic/Workspace?limit=1', undefined, '200');
await probe('entityReadWild', 'POST Task create', 'POST', '/api/v1/dynamic/Task', { title: 'QA1 forbidden wild read', done: false, priority: 'low' }, '403');
await probe('entityAllWild', 'GET Task list', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '200');
await probe('entityAllWild', 'POST Note create', 'POST', '/api/v1/dynamic/Note', { body: 'QA1 entity wildcard note' }, '201');
await probe('entityAllWild', 'GET rel list HAS_TASK', 'GET', `/api/v1/dynamic/Workspace/${ws}/relationships/HAS_TASK`, undefined, '403? entity scope may not grant rel ops');
await probe('entityAllWild', 'GET /schemas (scoped key)', 'GET', '/api/v1/schemas', undefined, '403');
// expired
await probe('expired', 'GET Task list with expired key', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '401/403');
// revoke wildcard key -> use fails
if (keys.wildcard?.id) {
  const del = await raw('DELETE', `/api/v1/keys/${keys.wildcard.id}`, { token: a.jwt });
  rec('K' + String(++n).padStart(2,'0'), 'revoke wildcard key', del, { detail: del.status });
  await probe('wildcard', 'GET Task list after revoke', 'GET', '/api/v1/dynamic/Task?limit=1', undefined, '401/403');
}
// cleanup target task
await sleep(300);
save({ targetId, keyIds: Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,v.id])) });
