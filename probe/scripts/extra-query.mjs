import { loadCred, raw, makeRecorder } from './lib.mjs';
import fs from 'node:fs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('query2');
const T = '/api/v1/dynamic/Task/query', W = '/api/v1/dynamic/Workspace/query';
const q = (p, b) => raw('POST', p, { token: a.jwt, body: b });
// traverse shape from previous evidence
const prev = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/out/query.json','utf8'));
const q58 = prev.rows.find(r=>r.id==='Q58');
let r = await q(W, { where: { name: { $startsWith: 'QA1 ' } }, traverse: [{ relationship: 'HAS_TASK', direction: 'out' }], limit: 5 });
console.log('traverse top keys:', Object.keys(r.json||{}), 'item keys:', Object.keys(r.json?.data?.[0]||{}));
console.log(JSON.stringify(r.json,null,1).slice(0,1400));
for (const [name, body] of [
  ['search apple + where done=false', { search: 'apple', where: { done: { $eq: false } }, limit: 10 }],
  ['search apple + where done=true', { search: 'apple', where: { done: { $eq: true } }, limit: 10 }],
  ['search multiword QA1 apple', { search: 'QA1 apple', limit: 10 }],
  ['search banana', { search: 'banana', limit: 10 }],
  ['select only title (check keys)', { where: { title: { $startsWith: 'QA1 alpha' } }, select: ['title'] }],
  ['filter id eq', { where: { id: { $eq: 'node_1797681161878_s8erxh62i' } }, limit: 5 }],
  ['filter createdAt gt', { where: { createdAt: { $gt: '2026-12-19T11:52:41.900Z' } }, limit: 10 }],
  ['filter labels', { where: { labels: { $eq: 'Task' } }, limit: 10 }],
  ['orderBy createdAt + title? (comma)', { orderBy: 'priority,title', orderDirection: 'ASC', limit: 10 }],
  ['orderBy multi-field array', { orderBy: ['priority', 'title'], orderDirection: 'ASC', limit: 10 }],
  ['where $or with raw field', { where: { $or: [{ priority: { $eq: 'high' } }, { tenantId: { $eq: '00000000-0000-0000-0000-000000000000' } }] }, limit: 10 }],
]) {
  const res = await q(T, body);
  let detail;
  if (name.startsWith('select')) detail = res.json?.data?.[0] ? Object.keys(res.json.data[0]) : res.text.slice(0,200);
  else if (res.json?.data) detail = { n: res.json.data.length, titles: res.json.data.map(x=>x.title ?? x.id) };
  else detail = res.text.slice(0, 300);
  rec("X" + (save.n = (save.n||0)+1), name, res, { detail });
}
save();
