import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('wildcard-key'); let n=0;
let r = await raw('POST', '/api/v1/keys', { token: a.jwt, body: { name: 'probe-qa-wild-control', scopes: ['*'] } });
const k = r.json?.plaintextKey; const kid = r.json?.apiKey?.id;
rec('WK01', 'create wildcard key for control-plane test', r, { detail: { status: r.status, scopes: r.json?.apiKey?.scopes } });
for (const [label, method, path, body] of [
  ['GET /auth/me', 'GET', '/api/v1/auth/me', undefined],
  ['GET /schemas', 'GET', '/api/v1/schemas', undefined],
  ['GET /keys', 'GET', '/api/v1/keys', undefined],
  ['GET /users', 'GET', '/api/v1/users', undefined],
  ['POST /keys', 'POST', '/api/v1/keys', { name: 'key-via-wildkey', scopes: ['*'] }],
  ['GET /api/v1/dynamic/Task?limit=1', 'GET', '/api/v1/dynamic/Task?limit=1', undefined],
  ['POST /api/v1/dynamic-gql/<tenant>', 'POST', `/api/v1/dynamic-gql/${a.tenantId}`, { query: 'query { tasks(limit:1){ title } }' }],
]) {
  const rr = await raw(method, path, { apiKey: k, body });
  rec('WK' + String(++n).padStart(2,'0'), `wildcard key ${label}`, rr, { detail: rr.status === 200 ? (rr.text.slice(0,160)) : rr.text.slice(0,200) });
}
if (kid) { r = await raw('DELETE', `/api/v1/keys/${kid}`, { token: a.jwt }); rec('WK10', 'revoke wildcard key', r, { detail: { status: r.status } }); }
save();
