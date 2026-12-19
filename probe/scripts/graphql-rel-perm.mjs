import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const b = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/foreign.json','utf8'));
const d = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8'));
const keys = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/api-keys.json','utf8'));
const { rec, save } = makeRecorder('graphql-rel-perm'); let n=0;
const R=(l,r,e={})=>rec('P'+String(++n).padStart(2,'0'),l,r,{detail:r.text.slice(0,300),...e});
// create key with entity:Workspace:create (+read)
let r = await raw('POST', '/api/v1/keys', { token: a.jwt, body: { name: 'probe-qa-wsCreate', scopes: ['entity:Workspace:read', 'entity:Workspace:create'] } });
const wsCreate = r.json?.plaintextKey; const wsCreateId = r.json?.apiKey?.id;
R('create key entity:Workspace:read+create', r, { detail: { status: r.status, scopes: r.json?.apiKey?.scopes } });
const G = `/api/v1/dynamic-gql/${a.tenantId}`;
const g = (token, query) => raw('POST', G, { token, body: { query } });
const target = d.taskIds[3];
// GraphQL rel create with wsCreate key (lacks relationship:HAS_TASK:create)
r = await g(wsCreate, `mutation { addWorkspaceHasTask(sourceId:"${d.wsId}", targetId:"${target}"){ success } }`);
R('GraphQL addWorkspaceHasTask with entity:Workspace:create key (LACKS relationship scope)', r, { detail: r.text.slice(0,350) });
const gqlSucceeded = r.status === 200 && !r.json?.errors && (r.json?.data?.addWorkspaceHasTask != null);
console.log('GraphQL rel create succeeded with only entity:Workspace:create:', gqlSucceeded);
// same key REST relation create -> should be 403
r = await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: wsCreate, body: { targetId: d.taskIds[3] } });
R('REST POST rel create with same entity:Workspace:create key', r);
// relationship:HAS_TASK:create key via GraphQL -> expect forbidden
r = await g(keys.relCreate.key, `mutation { addWorkspaceHasTask(sourceId:"${d.wsId}", targetId:"${d.taskIds[4]}"){ success } }`);
R('GraphQL addWorkspaceHasTask with relationship:HAS_TASK:create key', r, { detail: r.text.slice(0,350) });
// relationship:HAS_TASK:create key via REST -> works (201) [already observed K41]; use target not already linked
r = await raw('POST', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK`, { token: keys.relCreate.key, body: { targetId: d.taskIds[5] } });
R('REST POST rel create with relationship:HAS_TASK:create key', r, { detail: { status: r.status, id: r.json?.id } });
// cleanup the gql-created relationship if any (delete by target via admin)
if (gqlSucceeded) {
  r = await raw('DELETE', `/api/v1/dynamic/Workspace/${d.wsId}/relationships/HAS_TASK/${target}`, { token: a.jwt });
  R('cleanup gql-created relationship via admin', r, { detail: { status: r.status } });
}
// cross-tenant GraphQL path with alpha API keys
r = await raw('POST', `/api/v1/dynamic-gql/${b.tenantId}`, { apiKey: keys.entityReadWild.key, body: { query: 'query { tasks(limit:1){ title } }' } });
R('alpha entity:*:read API key on foreign tenant GraphQL path (expect 404)', r);
r = await raw('POST', `/api/v1/dynamic-gql/${a.tenantId}`, { apiKey: keys.taskRead.key, body: { query: 'query { tasks(limit:1){ title } }' } });
R('alpha taskRead API key on own GraphQL path (expect 200)', r);
save({ wsCreateId });
