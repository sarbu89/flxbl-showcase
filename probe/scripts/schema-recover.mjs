import fs from 'node:fs';
import { loadCred, raw, sleep, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('schema-recover');
const mig = '4365898f-8160-4921-ba6a-f39314993083';
async function dyn(label, method, path, body) {
  const r = await raw(method, path, { token: a.jwt, body });
  rec('R'+ (dyn.n=(dyn.n||0)+1), label, r, { detail: r.text.slice(0, 260) });
  return r;
}
await dyn('GraphQL during pending migration (expect 503?)', 'POST', `/api/v1/dynamic-gql/${a.tenantId}`, { query: 'query { tasks(limit:1){ title } }' });
// how does list schema show? already recorded. Try CLI migration-status shows pending.
let r = await raw('POST', `/api/v1/schemas/migrations/${mig}/execute`, { token: a.jwt });
rec('R10', 'POST migrations/:id/execute (confirm pending breaking migration)', r, { detail: r.text.slice(0, 500) });
for (let i = 0; i < 40; i++) {
  const s = await raw('GET', `/api/v1/schemas/migrations/${mig}/status`, { token: a.jwt });
  if (s.json?.status === 'COMPLETED' || s.json?.status === 'FAILED') { rec('R11', 'final migration status', s, { detail: { status: s.json?.status, progress: s.json?.progress, processedNodes: s.json?.processedNodes, totalNodes: s.json?.totalNodes, error: s.json?.error } }); break; }
  await sleep(500);
}
const sl = await raw('GET', '/api/v1/schemas', { token: a.jwt });
rec('R12', 'schemas after execute', sl, { detail: (sl.json||[]).map(x=>({version:x.version,status:x.status,isActive:x.isActive})) });
const q = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 20 } });
rec('R13', 'Dynamic API after breaking migration completed', q, { detail: { status: q.status, n: q.json?.data?.length, firstKeys: Object.keys(q.json?.data?.[0]||{}), firstTitle: q.json?.data?.[0]?.title, reviewNote: q.json?.data?.find(x=>x.reviewNote)?.reviewNote } });
const qe = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { estimateHours: { $gte: 0 } }, limit: 1 } });
rec('R14', 'removed field estimateHours filter after v1.2.0', qe, { detail: qe.text.slice(0,300) });
const one = q.json?.data?.[0]?.id;
if (one) {
  const g = await raw('GET', `/api/v1/dynamic/Task/${one}`, { token: a.jwt });
  rec('R15', 'GET task after v1.2.0 (data preserved)', g, { detail: { status: g.status, title: g.json?.title, hasEstimateHours: 'estimateHours' in (g.json||{}), keys: Object.keys(g.json||{}) } });
}
save();
