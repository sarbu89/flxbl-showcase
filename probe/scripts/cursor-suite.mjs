import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const T = '/api/v1/dynamic/Task/query';
const { rec, save } = makeRecorder('cursor');
const q = (b) => raw('POST', T, { token: a.jwt, body: b });
const base = { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC' };
function sh(r) {
  const j = r.json;
  if (!j?.edges) return j?.message ? String(j.message).slice(0, 220) : JSON.stringify(j).slice(0, 200);
  return { n: j.edges.length, titles: j.edges.map(e => e.node?.title ?? e.node?.id), cursors: j.edges.map(e => e.cursor), pageInfo: j.pageInfo, totalCount: j.totalCount };
}
let r = await q({ ...base, first: 2 });
rec('C01', 'first:2', r, { detail: sh(r) });
const p1 = r.json;
r = await q({ ...base, first: 2, after: p1?.pageInfo?.endCursor });
rec('C02', 'after endCursor first:2', r, { detail: sh(r) });
const p2 = r.json;
r = await q({ ...base, first: 2, after: p2?.pageInfo?.endCursor });
rec('C03', 'next page after p2', r, { detail: sh(r) });
r = await q({ ...base, first: 2, includeCount: true });
rec('C04', 'first:2 includeCount', r, { detail: sh(r) });
r = await q({ ...base, last: 2 });
rec('C05', 'last:2', r, { detail: sh(r) });
const lastP = r.json;
r = await q({ ...base, last: 2, before: lastP?.pageInfo?.startCursor });
rec('C06', 'before startCursor last:2', r, { detail: sh(r) });
r = await q({ ...base, last: 2, includeCount: true });
rec('C07', 'last:2 includeCount', r, { detail: sh(r) });
// edge cases
for (const [id, name, body] of [
  ['C08', 'first:101', { ...base, first: 101 }],
  ['C09', 'first:0', { ...base, first: 0 }],
  ['C10', 'first + last both', { ...base, first: 2, last: 2 }],
  ['C11', 'after without first', { ...base, after: p1?.pageInfo?.endCursor }],
  ['C12', 'invalid cursor', { ...base, first: 2, after: 'not-a-valid-cursor' }],
  ['C13', 'first:2 + limit:1 offset:3 (cursor precedence)', { ...base, first: 2, limit: 1, offset: 3 }],
  ['C14', 'first:2 on empty filter', { where: { title: { $eq: 'zzz-no-match' } }, first: 2 }],
  ['C15', 'first:2 last page (after 4)', null],
]) {
  let b = body;
  if (id === 'C15') b = { ...base, first: 2, after: null }; // filled below separately
  if (!b) continue;
  const rr = await q(b);
  rec(id, name, rr, { detail: sh(rr) });
}
// walk to last page
r = await q({ ...base, first: 2 });
let cur = r.json?.pageInfo?.endCursor;
for (let i = 0; i < 3; i++) { r = await q({ ...base, first: 2, after: cur }); if (!r.json?.pageInfo?.hasNextPage) break; cur = r.json?.pageInfo?.endCursor; }
rec('C15', 'last page walk', r, { detail: sh(r) });
save();
