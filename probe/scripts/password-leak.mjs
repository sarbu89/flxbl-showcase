import { loadCred, raw, makeRecorder } from './lib.mjs';
import fs from 'node:fs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('password-leak'); let n=0;
function describePw(o) {
  if (!o || typeof o !== 'object') return o;
  const has = Object.prototype.hasOwnProperty.call(o, 'password');
  const v = o.password;
  return { hasPassword: has, type: typeof v, len: typeof v === 'string' ? v.length : null, looksBcrypt: typeof v === 'string' && /^\$2[aby]\$\d\d\$/.test(v) };
}
let r = await raw('POST', '/api/v1/dynamic/Member/query', { token: a.jwt, body: { limit: 5 } });
const first = r.json?.data?.[0] || {};
rec('PW01', 'POST /dynamic/Member/query -> password field presence', r, { detail: { status: r.status, keys: Object.keys(first), ...describePw(first) } });
const memberId = first.id;
if (memberId) {
  r = await raw('GET', `/api/v1/dynamic/Member/${memberId}`, { token: a.jwt });
  rec('PW02', 'GET /dynamic/Member/:id -> password?', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), ...describePw(r.json) } });
  r = await raw('PATCH', `/api/v1/dynamic/Member/${memberId}`, { token: a.jwt, body: { tier: 'platinum' } });
  rec('PW03', 'PATCH /dynamic/Member/:id -> password?', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), ...describePw(r.json) } });
  r = await raw('GET', `/api/v1/dynamic/Member?limit=5`, { token: a.jwt });
  rec('PW04', 'GET /dynamic/Member list -> password?', r, { detail: { status: r.status, keys: Object.keys(r.json?.[0]||{}), ...describePw(r.json?.[0]) } });
  const G = `/api/v1/dynamic-gql/${a.tenantId}`;
  r = await raw('POST', G, { token: a.jwt, body: { query: `query { member(id:"${memberId}"){ id email name _isVerified } }` } });
  rec('PW05', 'GraphQL member(id) standard fields', r, { detail: r.text.slice(0,250) });
  // Try selecting password in GraphQL if field exists in type
  r = await raw('POST', G, { token: a.jwt, body: { query: `query { member(id:"${memberId}"){ id password } }` } });
  rec('PW06', 'GraphQL member(id){ password } (field exists?)', r, { detail: r.text.slice(0,300) });
  r = await raw('POST', G, { token: a.jwt, body: { query: `query { members(limit:5){ id email name } }` } });
  rec('PW07', 'GraphQL members list standard fields', r, { detail: r.text.slice(0,250) });
  r = await raw('POST', '/api/v1/dynamic/Member/batch', { token: a.jwt, body: { items: [] } });
  rec('PW08', 'batch create empty (shape)', r, { detail: r.text.slice(0,200) });
}
// Read permission: viewer can read Member records including password via query?
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const viewer = users.find(u=>u.key==='viewer');
r = await raw('POST', '/api/v1/dynamic/Member/query', { token: viewer.jwt, body: { limit: 5 } });
const vfirst = r.json?.data?.[0] || {};
rec('PW09', 'viewer POST /dynamic/Member/query (read perm) -> password?', r, { detail: { status: r.status, keys: Object.keys(vfirst), ...describePw(vfirst) } });
r = await raw('GET', `/api/v1/dynamic/Member?limit=5`, { token: viewer.jwt });
rec('PW10', 'viewer GET /dynamic/Member list -> password?', r, { detail: { status: r.status, keys: Object.keys(r.json?.[0]||{}), ...describePw(r.json?.[0]) } });
save();
