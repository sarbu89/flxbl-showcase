import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const b = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/foreign.json','utf8'));
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const { rec, save } = makeRecorder('cross-tenant-rel'); let n=0;
const R=(l,r,e={})=>rec('X'+String(++n).padStart(2,'0'),l,r,{detail:r.text.slice(0,280),...e});
// create scratch nodes in B (lead approved)
let r = await raw('POST', '/api/v1/dynamic/Workspace', { token: b.jwt, body: { name: 'QA Foreign Scratch Workspace', status: 'active' } });
const bWs = r.json?.id; R('B create scratch Workspace', r, { detail: { status: r.status, id: bWs } });
r = await raw('POST', '/api/v1/dynamic/Task', { token: b.jwt, body: { title: 'QA Foreign Scratch Task', done: false, priority: 'low' } });
const bTask = r.json?.id; R('B create scratch Task', r, { detail: { status: r.status, id: bTask } });
// B: create its own rel (sanity)
if (bWs && bTask) {
  r = await raw('POST', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK`, { token: b.jwt, body: { targetId: bTask } });
  R('B create own rel (sanity)', r, { detail: { status: r.status, id: r.json?.id } });
  // B tries to link its ws to alpha target
  r = await raw('POST', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK`, { token: b.jwt, body: { targetId: d.taskIds[0] } });
  R('B POST rel B source -> alpha target (expect 404/422, no create)', r, { detail: { status: r.status, message: r.json?.message?.slice(0,120), id: r.json?.id } });
  // B tries linking alpha ws -> its task (foreign source)
  r = await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: b.jwt, body: { targetId: bTask } });
  R('B POST rel alpha source -> B target (expect 404)', r, { detail: { status: r.status, id: r.json?.id } });
  // alpha tries linking alpha ws -> B task
  r = await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: a.jwt, body: { targetId: bTask } });
  R('alpha POST rel alpha source -> B target (expect 404/422, no create)', r, { detail: { status: r.status, message: r.json?.message?.slice(0,140), id: r.json?.id } });
  // alpha tries linking B ws -> alpha task
  r = await raw('POST', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK`, { token: a.jwt, body: { targetId: d.taskIds[0] } });
  R('alpha POST rel B source -> alpha target (expect 404)', r, { detail: { status: r.status, message: r.json?.message?.slice(0,140) } });
  // check B rel list only has own relation (count 1) and alpha rel list unchanged (count)
  r = await raw('GET', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK`, { token: b.jwt });
  R('B own rel list after attempts (expect only own rel)', r, { detail: { status: r.status, n: r.json?.length, targets: (r.json||[]).map(x=>x.relationship?.targetId) } });
  r = await raw('GET', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: a.jwt });
  R('alpha rel list after attempts (no foreign targets)', r, { detail: { status: r.status, n: r.json?.length, targets: (r.json||[]).map(x=>x.relationship?.targetId) } });
  // alpha tries read B rel list
  r = await raw('GET', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK`, { token: a.jwt });
  R('alpha GET B rel list (expect 404)', r, { detail: { status: r.status } });
  // cleanup B rel + nodes
  r = await raw('DELETE', `/api/v1/dynamic/Workspace/${bWs}/relationships/HAS_TASK/${bTask}`, { token: b.jwt });
  R('cleanup B rel', r, { detail: { status: r.status } });
  r = await raw('DELETE', `/api/v1/dynamic/Task/${bTask}`, { token: b.jwt });
  R('cleanup B task', r, { detail: { status: r.status } });
  r = await raw('DELETE', `/api/v1/dynamic/Workspace/${bWs}`, { token: b.jwt });
  R('cleanup B workspace', r, { detail: { status: r.status } });
}
save();
