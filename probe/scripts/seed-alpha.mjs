import { loadCred, raw } from './lib.mjs';
const a = loadCred('alpha');
const tag = 'qa1';
async function create(entity, data) { const r = await raw('POST', `/api/v1/dynamic/${entity}`, { token: a.jwt, body: data }); if (r.status !== 201) console.log('create fail', entity, r.status, r.text.slice(0,300)); return r; }
// deterministic names prefixed QA1
const ws = await create('Workspace', { name: `QA1 Workspace Primary ${tag}`, status: 'active', caption: 'alpha only' });
console.log('ws', ws.status, JSON.stringify(ws.json).slice(0,700));
const wid = ws.json?.id || ws.json?.data?.id;
const tasks = [];
const defs = [
  { title: 'QA1 alpha apple task', done: false, priority: 'high', dueAt: '2026-12-20T10:00:00.000Z', estimateHours: 3.5 },
  { title: 'QA1 banana task', done: true, priority: 'low', dueAt: '2026-12-18T10:00:00.000Z', estimateHours: 1 },
  { title: 'QA1 cherry task', done: false, priority: 'medium', estimateHours: 2 },
  { title: 'QA1 date task', done: true, priority: 'high' },
  { title: 'QA1 elderberry task', done: false, priority: 'low', dueAt: '2026-12-22T10:00:00.000Z', estimateHours: 8 },
  { title: 'QA1 fig task', done: false, priority: 'medium', dueAt: '2026-12-21T10:00:00.000Z', estimateHours: 0.5 },
];
for (const d of defs) { const r = await create('Task', d); tasks.push(r.json?.id || r.json?.data?.id); }
console.log('task ids', tasks);
const note = await create('Note', { body: `QA1 note alpha nebula`, tags: ['qa1','alpha'], pinned: true });
console.log('note', note.status, (note.json?.id || note.json?.data?.id));
// relationships
if (wid) {
  const r1 = await raw('POST', `/api/v1/dynamic/Workspace/${wid}/relationships/HAS_TASK`, { token: a.jwt, body: { targetId: tasks[0] } });
  console.log('rel1', r1.status, r1.text.slice(0, 300));
  const r2 = await raw('POST', `/api/v1/dynamic/Workspace/${wid}/relationships/HAS_NOTE`, { token: a.jwt, body: { targetId: note.json?.id || note.json?.data?.id } });
  console.log('rel2', r2.status, r2.text.slice(0, 300));
  const l = await raw('GET', `/api/v1/dynamic/Workspace/${wid}/relationships/HAS_TASK`, { token: a.jwt });
  console.log('list rel', l.status, l.text.slice(0, 500));
}
// GET list shape
const gl = await raw('GET', `/api/v1/dynamic/Task?limit=2`, { token: a.jwt });
console.log('GET list', gl.status, gl.text.slice(0, 700));
// POST query shape
const q = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $startsWith: 'QA1 ' } }, limit: 2 } });
console.log('POST query', q.status, q.text.slice(0, 800));
import fs from 'node:fs';
fs.writeFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json', JSON.stringify({ wsId: wid, taskIds: tasks, noteId: note.json?.id || note.json?.data?.id }, null, 2), { mode: 0o600 });
