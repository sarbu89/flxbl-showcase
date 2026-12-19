import { loadCred, raw } from './lib.mjs';
import fs from 'node:fs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder ?? {};
import { makeRecorder } from './lib.mjs';
const R = makeRecorder('graphql-mut');
const G = `/api/v1/dynamic-gql/${a.tenantId}`;
const gql = (query, variables) => raw('POST', G, { token: a.jwt, body: { query, variables } });
let r = await gql(`mutation { createTask(input:{title:"QA1 gql created", done:false, priority:medium, estimateHours:1.5}){ id title priority estimateHours done } }`);
R.rec('M01', 'createTask unquoted enum', r, { detail: r.text.slice(0,300) });
const id = r.json?.data?.createTask?.id;
if (id) {
  r = await gql(`mutation($id:ID!){ updateTask(id:$id, input:{title:"QA1 gql updated", done:true}){ id title done priority } }`, { id });
  R.rec('M02', 'updateTask', r, { detail: r.text.slice(0,300) });
  r = await gql(`mutation($id:ID!){ deleteTask(id:$id) }`, { id });
  R.rec('M03', 'deleteTask', r, { detail: r.text.slice(0,200) });
  r = await gql(`query($id:ID!){ task(id:$id){ id title } }`, { id });
  R.rec('M04', 'task after delete', r, { detail: r.text.slice(0,200) });
}
// full error body for stack exposure
r = await gql(`query { tasks { nope } }`);
const err = r.json?.errors?.[0];
console.log('error keys:', err ? Object.keys(err) : null, 'ext keys:', err ? Object.keys(err.extensions||{}) : null);
console.log('code:', err?.extensions?.code, 'has stack:', !!err?.extensions?.stack, 'stack first lines:', String(err?.extensions?.stack||'').split('\n').slice(0,3).join(' || '));
R.rec('M05', 'GraphQL validation error full shape', r, { detail: { code: err?.extensions?.code, hasStack: !!err?.extensions?.stack, errorId: err?.extensions?.errorId } });
R.save();
fs.writeFileSync('/tmp/flxbl-probe/out/gql-error-sample.json', JSON.stringify(r.json, null, 2));
