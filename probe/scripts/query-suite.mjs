import { loadCred, raw, makeRecorder } from './lib.mjs';
import fs from 'node:fs';
const a = loadCred('alpha');
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json', 'utf8'));
const { rec, save } = makeRecorder('query');
const T = '/api/v1/dynamic/Task/query';
const W = '/api/v1/dynamic/Workspace/query';
async function q(path, body, token = a.jwt) { return raw('POST', path, { token, body }); }
function titles(r) { const arr = r.json?.data || (Array.isArray(r.json) ? r.json : null); return arr ? arr.map(x => x.title ?? x.name ?? x.id).join('|') : null; }
function sum(r) { return r.json?.data ? { n: r.json.data.length, titles: titles(r), totalCount: r.json.totalCount, pageInfo: r.json.pageInfo } : (r.json?.message ?? null); }

const cases = [
  ['eq', T, { where: { done: { $eq: false } } }],
  ['neq', T, { where: { priority: { $neq: 'low' } } }],
  ['in', T, { where: { priority: { $in: ['high', 'low'] } } }],
  ['notIn', T, { where: { priority: { $notIn: ['low'] } } }],
  ['contains', T, { where: { title: { $contains: 'apple' } } }],
  ['startsWith', T, { where: { title: { $startsWith: 'QA1 alpha' } } }],
  ['endsWith', T, { where: { title: { $endsWith: 'task' } } }],
  ['and', T, { where: { $and: [{ done: { $eq: false } }, { priority: { $eq: 'high' } }] } }],
  ['or', T, { where: { $or: [{ priority: { $eq: 'low' } }, { done: { $eq: true } }] } }],
  ['isNull true', T, { where: { dueAt: { $isNull: true } } }],
  ['isNull false', T, { where: { dueAt: { $isNull: false } } }],
  ['nested and-or', T, { where: { $and: [{ $or: [{ priority: { $eq: 'low' } }, { priority: { $eq: 'high' } }] }, { done: { $eq: true } }] } }],
  ['number gt', T, { where: { estimateHours: { $gt: 2 } } }],
  ['number gte', T, { where: { estimateHours: { $gte: 3.5 } } }],
  ['number lt', T, { where: { estimateHours: { $lt: 2 } } }],
  ['number lte', T, { where: { estimateHours: { $lte: 1 } } }],
  ['number neq', T, { where: { estimateHours: { $neq: 9 } } }],
  ['datetime gt', T, { where: { dueAt: { $gt: '2026-12-20T00:00:00.000Z' } } }],
  ['bool eq true', T, { where: { done: { $eq: true } } }],
  ['enum eq', T, { where: { priority: { $eq: 'medium' } } }],
  // errors
  ['unknown field filter', T, { where: { nope: { $eq: 1 } } }],
  ['wrong bool type', T, { where: { done: { $eq: 'yes' } } }],
  ['wrong date type', T, { where: { dueAt: { $gt: 'not-a-date' } } }],
  ['wrong number type', T, { where: { estimateHours: { $gt: 'abc' } } }],
  ['invalid operator', T, { where: { title: { $regex: 'QA1' } } }],
  ['$in non-array', T, { where: { priority: { $in: 'high' } } }],
  ['$contains number', T, { where: { estimateHours: { $contains: 2 } } }],
  ['$isNull non-bool', T, { where: { dueAt: { $isNull: 'yes' } } }],
  ['empty where', T, { where: {} }],
  ['where tenantId alpha', T, { where: { tenantId: { $eq: a.tenantId } } }],
  ['where tenantId zero', T, { where: { tenantId: { $eq: '00000000-0000-0000-0000-000000000000' } } }],
  ['top-level tenantId bogus', T, { tenantId: '00000000-0000-0000-0000-000000000000', where: { title: { $startsWith: 'QA1 ' } } }],
  // sorting
  ['order title ASC', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 10 }],
  ['order title DESC', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'DESC', limit: 10 }],
  ['order dueAt ASC (nulls)', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'dueAt', orderDirection: 'ASC', limit: 10 }],
  ['order dueAt DESC (nulls)', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'dueAt', orderDirection: 'DESC', limit: 10 }],
  ['order estimateHours ASC (nulls)', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'estimateHours', orderDirection: 'ASC', limit: 10 }],
  ['order unknown', T, { orderBy: 'nope', orderDirection: 'ASC', limit: 5 }],
  ['order lowercase dir', T, { orderBy: 'title', orderDirection: 'asc', limit: 5 }],
  ['order injection', T, { orderBy: 'title MATCH (n) RETURN n', orderDirection: 'ASC', limit: 5 }],
  // pagination
  ['limit 2 offset 1 title', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 2, offset: 1 }],
  ['limit 0', T, { where: { title: { $startsWith: 'QA1 ' } }, limit: 0 }],
  ['limit -1', T, { where: { title: { $startsWith: 'QA1 ' } }, limit: -1 }],
  ['limit 1001', T, { where: { title: { $startsWith: 'QA1 ' } }, limit: 1001 }],
  ['offset -1', T, { where: { title: { $startsWith: 'QA1 ' } }, offset: -1 }],
  ['includeCount offset', T, { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 2, offset: 2, includeCount: true }],
  ['includeCount false', T, { where: { title: { $startsWith: 'QA1 ' } }, limit: 2 }],
  // select
  ['select title', T, { where: { title: { $startsWith: 'QA1 alpha' } }, select: ['title'] }],
  ['select unknown', T, { select: ['title', 'nope'], limit: 1 }],
  // search
  ['search apple', T, { search: 'apple', limit: 10 }],
  ['search high nonsearchable', T, { search: 'high', limit: 10 }],
  ['search QA1', T, { search: 'QA1', limit: 10 }],
  ['search empty', T, { search: '', limit: 10 }],
  ['search where combo', T, { search: 'fruit', where: { done: { $eq: false } }, limit: 10 }],
  ['search partial', T, { search: 'ban', limit: 10 }],
  ['search note nebula', '/api/v1/dynamic/Note/query', { search: 'nebula', limit: 10 }],
  ['search workspace Primary', W, { search: 'Primary', limit: 10 }],
  // traversal
  ['traverse out HAS_TASK', W, { where: { name: { $startsWith: 'QA1 ' } }, traverse: [{ relationship: 'HAS_TASK', direction: 'out' }], limit: 5 }],
  ['traverse out filtered', W, { where: { name: { $startsWith: 'QA1 ' } }, traverse: [{ relationship: 'HAS_TASK', direction: 'out', where: { title: { $contains: 'apple' } } }], limit: 5 }],
  ['traverse in from Task', T, { where: { title: { $startsWith: 'QA1 alpha' } }, traverse: [{ relationship: 'HAS_TASK', direction: 'in' }], limit: 5 }],
  ['traverse invalid rel', W, { traverse: [{ relationship: 'NOPE', direction: 'out' }], limit: 5 }],
  ['traverse bad direction', W, { traverse: [{ relationship: 'HAS_TASK', direction: 'sideways' }], limit: 5 }],
];
const out = [];
let n = 0;
for (const [name, path, body] of cases) {
  n++;
  if (n % 8 === 0) await new Promise(r => setTimeout(r, 1500));
  const r = await q(path, body);
  let detail = sum(r);
  if (name.startsWith('select')) detail = r.json?.data?.[0] ? Object.keys(r.json.data[0]) : detail;
  if (name.startsWith('traverse')) detail = r.status < 300 ? JSON.stringify(r.json).slice(0, 260) : (r.json?.message || r.text.slice(0,160));
  rec(`Q${String(n).padStart(2,'0')}`, `${name}`, r, { detail, body });
}
save({ data: { wsId: d.wsId, tasks: d.taskIds } });
console.log('saved', n);
