import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const keys = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/api-keys.json','utf8'));
const { rec, save } = makeRecorder('graphql-rel-perm2'); let n=0;
const R=(l,r,e={})=>rec('P'+String(++n).padStart(2,'0'),l,r,{detail:r.text.slice(0,300),...e});
let r = await raw('POST', '/api/v1/keys', { token: a.jwt, body: { name: 'probe-qa-wsCreate2', scopes: ['entity:Workspace:read', 'entity:Workspace:create'] } });
const wsCreate = r.json?.plaintextKey; const wsCreateId = r.json?.apiKey?.id;
R('create key entity:Workspace:read+create', r, { detail: { status: r.status, scopes: r.json?.apiKey?.scopes } });
const G = `/api/v1/dynamic-gql/${a.tenantId}`;
const g = (token, query) => raw('POST', G, { token, body: { query } });
// GraphQL rel create with wsCreate key
r = await g(wsCreate, `mutation { addWorkspaceHasTask(sourceId:"${d.wsId}", targetId:"${d.taskIds[3]}"){ id type sourceId targetId } }`);
R('GraphQL addWorkspaceHasTask with entity:Workspace:create key (NO relationship scope)', r, { detail: r.text.slice(0,400) });
const gqlSucceeded = r.status === 200 && !r.json?.errors && r.json?.data?.addWorkspaceHasTask?.id;
console.log('GraphQL rel create succeeded with only entity:Workspace:create:', !!gqlSucceeded);
// REST same key -> 403
r = await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: wsCreate, body: { targetId: d.taskIds[3] } });
R('REST POST rel create with same entity:Workspace:create key', r);
// relationship:HAS_TASK:create key via GraphQL
r = await g(keys.relCreate.key, `mutation { addWorkspaceHasTask(sourceId:"${d.wsId}", targetId:"${d.taskIds[2]}"){ id type } }`);
R('GraphQL addWorkspaceHasTask with relationship:HAS_TASK:create key only', r, { detail: r.text.slice(0,400) });
const gqlRelKeySucceeded = !r.json?.errors && r.json?.data?.addWorkspaceHasTask?.id;
console.log('GraphQL rel create succeeded with relationship:HAS_TASK:create key:', !!gqlRelKeySucceeded);
// cleanup: delete relationships created in this test using admin JWT (by targetId)
for (const tid of [d.taskIds[3], d.taskIds[2]]) {
  r = await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${tid}`, { token: a.jwt });
  R('cleanup rel target ' + tid.slice(-6) + ' via admin', r, { detail: { status: r.status } });
}
save({ wsCreateId });
