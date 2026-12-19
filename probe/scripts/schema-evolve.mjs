import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadCred, raw, sleep, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('schema-evolution');
const REPO = '/Users/marko/Developer/flxbl-monolith';
const env = { ...process.env, FLXBL_INSTANCE_URL: 'http://localhost:3001', FLXBL_TOKEN_PATH: '/tmp/flxbl-probe/secrets/alpha.tokens.json' };
delete env.FLXBL_API_KEY;
function cli(args) {
  try {
    const out = execFileSync('flxbl', args, { cwd: REPO, env, encoding: 'utf8', stdio: ['ignore','pipe','pipe'], timeout: 30000 });
    return { code: 0, stdout: out, stderr: '' };
  } catch (e) { return { code: e.status ?? -1, stdout: String(e.stdout||''), stderr: String(e.stderr||'') }; }
}
function logCli(id, label, r) {
  console.log(`\n=== ${id} ${label}: exit=${r.code}`);
  console.log('stdout:', r.stdout.slice(0, 1200));
  if (r.stderr) console.log('stderr:', r.stderr.slice(0, 600));
  rec(id, label, { status: r.code === 0 ? 200 : 500, brief: (r.stdout || r.stderr).slice(0,300) }, { detail: { exit: r.code, stdout: r.stdout.slice(0, 900), stderr: r.stderr.slice(0, 400) } });
  let j = null; try { j = JSON.parse(r.stdout); } catch {}
  return { r, j };
}
async function schemaState(tag) {
  const s = await raw('GET', '/api/v1/schemas', { token: a.jwt });
  const arr = s.json || [];
  const rows = arr.map(x => ({ id: x.id, version: x.version, status: x.status, isActive: x.isActive, desc: x.description }));
  console.log(`\n== schemas (${tag}):`, JSON.stringify(rows));
  return arr;
}
await schemaState('before');
// 1. diff
const d2 = logCli('S01', 'schema diff v2 (additive)', cli(['schema','diff','/tmp/flxbl-probe/schema.v2.json','--json']));
// 2. migrate v2
const m2 = logCli('S02', 'schema migrate v2 --yes --json', cli(['schema','migrate','--file','/tmp/flxbl-probe/schema.v2.json','--yes','--json']));
const migId = m2.j?.migrationId;
console.log('migration id:', migId, 'status:', m2.j?.status, 'schemaStatus:', m2.j?.schemaStatus, 'executed:', m2.j?.executed, 'activated:', m2.j?.activated);
let st = null;
if (migId) {
  for (let i = 0; i < 40; i++) {
    const r = await raw('GET', `/api/v1/schemas/migrations/${migId}/status`, { token: a.jwt });
    st = r.json;
    if (i === 0) console.log('first status:', r.status, JSON.stringify(st).slice(0,500));
    if (st?.status === 'COMPLETED' || st?.status === 'FAILED') break;
    await sleep(500);
  }
  console.log('final migration status:', JSON.stringify(st).slice(0,600));
  rec('S03', 'migration status after poll', { status: 200, brief: st?.status }, { detail: st });
}
// migration status via CLI
if (migId) { const stCli = logCli('S04', 'schema migration-status (CLI)', cli(['schema','migration-status', migId, '--json'])); }
const arr2 = await schemaState('after v2');
const v2 = arr2.find(x => x.version === '1.1.0');
rec('S05', 'schema active v1.1.0?', { status: v2?.status === 'ACTIVE' ? 200 : 500, brief: JSON.stringify(v2 && {version:v2.version,status:v2.status,isActive:v2.isActive}) }, { detail: { v2: v2 && { version: v2.version, status: v2.status, isActive: v2.isActive } } });
// 3. old data preserved + new field usable
const q0 = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 20 } });
console.log('old data after v2:', q0.status, 'n=', q0.json?.data?.length, 'has estimateHours=', 'estimateHours' in (q0.json?.data?.[0]||{}), 'reviewNote key present=', 'reviewNote' in (q0.json?.data?.[0]||{}));
rec('S06', 'old data preserved after v2', q0, { detail: { n: q0.json?.data?.length, firstKeys: Object.keys(q0.json?.data?.[0]||{}) } });
const small = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $eq: 'QA1 cherry task' } }, limit: 1 } });
const tid = small.json?.data?.[0]?.id;
if (tid) {
  let r = await raw('PATCH', `/api/v1/dynamic/Task/${tid}`, { token: a.jwt, body: { reviewNote: 'QA review note v2' } });
  rec('S07', 'PATCH old task with new v2 field reviewNote', r, { detail: { status: r.status, reviewNote: r.json?.reviewNote } });
  r = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { reviewNote: { $contains: 'v2' } }, limit: 5 } });
  rec('S08', 'query new v2 field', r, { detail: { n: r.json?.data?.length, reviewNote: r.json?.data?.[0]?.reviewNote } });
  r = await raw('POST', '/api/v1/dynamic/ProbeDoc', { token: a.jwt, body: { label: 'QA doc zero', category: 'greek', rank: 1, embedding: [1,0,0,0,0,0,0,0] } });
  rec('S09', 'create ProbeDoc (new entity) with 8-dim vector', r, { detail: { status: r.status, id: r.json?.id, dims: r.json?.embedding?.length } });
}
// 4. breaking v3 diff only, then migrate without --yes
const d3 = logCli('S10', 'schema diff v3-breaking (remove Task.estimateHours)', cli(['schema','diff','/tmp/flxbl-probe/schema.v3-breaking.json','--json']));
console.log('diff v3 JSON breakingChanges:', JSON.stringify(d3.j?.breakingChanges)?.slice(0,600));
const m3 = logCli('S11', 'schema migrate v3 WITHOUT --yes (must not apply)', cli(['schema','migrate','--file','/tmp/flxbl-probe/schema.v3-breaking.json','--json']));
console.log('v3 no-yes JSON:', JSON.stringify(m3.j)?.slice(0,600));
const arr3 = await schemaState('after v3 no-yes');
const stillv2 = arr3.find(x => x.version === '1.1.0')?.status === 'ACTIVE' && !arr3.find(x => x.version === '1.2.0' && x.status === 'ACTIVE');
rec('S12', 'breaking change not auto-applied; v1.1.0 still ACTIVE', { status: stillv2 ? 200 : 500, brief: 'stillv2=' + stillv2 }, { detail: arr3.map(x=>({version:x.version,status:x.status,isActive:x.isActive})) });
const pendingMig = m3.j?.migrationId;
if (pendingMig) {
  const ps = await raw('GET', `/api/v1/schemas/migrations/${pendingMig}/status`, { token: a.jwt });
  console.log('pending migration status:', ps.status, JSON.stringify(ps.json).slice(0,500));
  rec('S13', 'pending breaking migration status', ps, { detail: ps.json });
}
// verify new breaking field isn't active: query estimateHours still works
const qe = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { estimateHours: { $gte: 0 } }, limit: 1 } });
rec('S14', 'old field estimateHours still queryable before confirm', qe, { detail: { n: qe.json?.data?.length } });
// 5. confirm with --yes
const m3y = logCli('S15', 'schema migrate v3 WITH --yes', cli(['schema','migrate','--file','/tmp/flxbl-probe/schema.v3-breaking.json','--yes','--json']));
console.log('v3 yes JSON:', JSON.stringify(m3y.j)?.slice(0,600));
const mig3y = m3y.j?.migrationId || pendingMig;
let st3 = null;
if (mig3y) {
  for (let i = 0; i < 40; i++) {
    const r = await raw('GET', `/api/v1/schemas/migrations/${mig3y}/status`, { token: a.jwt });
    st3 = r.json;
    if (st3?.status === 'COMPLETED' || st3?.status === 'FAILED') break;
    await sleep(500);
  }
  console.log('v3 final status:', JSON.stringify(st3).slice(0,600));
  rec('S16', 'v3 breaking migration completed', { status: st3?.status === 'COMPLETED' ? 200 : 500, brief: st3?.status }, { detail: st3 });
}
const arr4 = await schemaState('after v3 yes');
const activeAfter = arr4.find(x => x.isActive || x.status === 'ACTIVE');
console.log('active after v3:', JSON.stringify(activeAfter && { version: activeAfter.version, status: activeAfter.status }));
// data preserved after breaking
const q1 = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { title: { $startsWith: 'QA1 ' } }, orderBy: 'title', orderDirection: 'ASC', limit: 20 } });
console.log('data after v3:', q1.status, 'n=', q1.json?.data?.length, 'first keys=', Object.keys(q1.json?.data?.[0]||{}).join(','));
rec('S17', 'data preserved after breaking v3', q1, { detail: { n: q1.json?.data?.length, firstKeys: Object.keys(q1.json?.data?.[0]||{}) } });
const qe2 = await raw('POST', '/api/v1/dynamic/Task/query', { token: a.jwt, body: { where: { estimateHours: { $gte: 0 } }, limit: 1 } });
rec('S18', 'removed field estimateHours filter after v3', qe2, { detail: qe2.text.slice(0,300) });
save();
