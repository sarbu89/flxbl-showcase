import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha'); const b = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/foreign.json','utf8'));
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const { rec, save } = makeRecorder('isolation2'); let n=0;
const R=(l,r,e={})=>rec('F'+String(++n).padStart(2,'0'),l,r,{detail:r.text.slice(0,320),...e});
// find rel target for taskIds[0]
let r = await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: a.jwt });
const rels = (r.json||[]).map(x=>({id:x.relationship.id,target:x.relationship.targetId}));
console.log('rels', JSON.stringify(rels));
const t0rel = rels.find(x=>x.target===d.taskIds[0]);
if (t0rel) {
  R('alpha PATCH rel by targetId (same as B attempt, check 422 cause)', await raw('PATCH', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${d.taskIds[0]}`, { token: a.jwt, body: { properties: {} } }));
  R('alpha DELETE rel by targetId? (skip destructive; inspect error with bogus relId via B?)', await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${'node_0000000000000_bogus'}`, { token: a.jwt }));
  R('B PATCH rel by targetId with no body', await raw('PATCH', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${d.taskIds[0]}`, { token: b.jwt }));
  R('B DELETE rel by targetId correct target', await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${d.taskIds[0]}`, { token: b.jwt }));
}
// B delete by targetId with correct existing target (rel_140f)
// batch failure shape with alpha token on nonexistent id
R('alpha batch update nonexistent id (failure shape)', await raw('PATCH', '/api/v1/dynamic/Task/batch', { token: a.jwt, body: { items: [{ id: 'node_0000000000000_nope', data: { title: 'x' } }] } }));
R('alpha batch delete nonexistent id (failure shape)', await raw('DELETE', '/api/v1/dynamic/Task/batch', { token: a.jwt, body: { ids: ['node_0000000000000_nope'] } }));
R('alpha batch update invalid data (failure shape)', await raw('PATCH', '/api/v1/dynamic/Task/batch', { token: a.jwt, body: { items: [{ id: d.taskIds[2], data: { priority: 'nonsense' } }] } }));
// B migration status for random vs alpha vs own
R('B migration status alpha id -> ?', await raw('GET', `/api/v1/schemas/migrations/4365898f-8160-4921-ba6a-f39314993083/status`, { token: b.jwt }));
R('B migration status random id -> ?', await raw('GET', `/api/v1/schemas/migrations/00000000-0000-0000-0000-000000000001/status`, { token: b.jwt }));
R('B API key GET /tenants/me', await raw('GET', '/api/v1/tenants/me', { token: null }));
save();
