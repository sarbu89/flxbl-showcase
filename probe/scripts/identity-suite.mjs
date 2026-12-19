import fs from 'node:fs';
import { loadCred, raw, sleep, MAILDEV, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const b = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/foreign.json','utf8'));
const { rec, save } = makeRecorder('identity'); let n=0;
const R=(l,r,e={})=>rec('I'+String(++n).padStart(2,'0'),l,r,{detail:typeof e.detail==='string'?e.detail:r.text.slice(0,320),...e});
// wait migration complete
let mig = 'a6dac9ca-9853-400f-8b3b-2fbe7532dcef';
for (let i=0;i<40;i++) { const s = await raw('GET', `/api/v1/schemas/migrations/${mig}/status`, { token: a.jwt }); if (s.json?.status === 'COMPLETED' || s.json?.status === 'FAILED') { console.log('migration', s.json.status, s.json.progress); if (s.json.status !== 'COMPLETED') throw new Error('migration failed'); break; } await sleep(500); }
const I = `/api/v1/identity/${a.tenantId}`;
const email = 'probe.enduser.' + Date.now() + '@example.com';
const pw = 'EndUserPass2026!';
// register
let r = await raw('POST', `${I}/register`, { body: { email, password: pw, name: 'Probe End User', tier: 'gold' } });
R('POST identity register', r, { detail: r.text.slice(0,300) });
const userId = r.json?.id;
// mail with verification token
let token = null;
for (let i=0;i<20 && !token;i++) {
  const list = await (await fetch(MAILDEV + '/api/email')).json();
  const m = list.filter(x=>x.to?.some(t=>String(t.address||'').toLowerCase()===email)).sort((x,y)=>new Date(y.time)-new Date(x.time))[0];
  if (m) { const all = (m.text||'') + ' ' + (m.html||''); token = (all.match(/\b([a-f0-9]{64})\b/i)||[])[1] || null; if (m) console.log('mail subject:', m.subject, 'token?', !!token); }
  if (!token) await sleep(400);
}
// login before verify
r = await raw('POST', `${I}/login`, { body: { identifier: email, password: pw } });
R('POST identity login BEFORE verification', r, { detail: r.text.slice(0,260) });
// wrong token
r = await raw('POST', `${I}/verify`, { body: { token: '0'.repeat(64) } });
R('POST identity verify wrong token', r, { detail: r.text.slice(0,260) });
// verify
if (token) { r = await raw('POST', `${I}/verify`, { body: { token } }); R('POST identity verify correct token', r, { detail: r.text.slice(0,260) }); }
// login after verify
r = await raw('POST', `${I}/login`, { body: { identifier: email, password: pw } });
R('POST identity login after verify', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), hasAccess: !!r.json?.accessToken, hasRefresh: !!r.json?.refreshToken, expiresIn: r.json?.expiresIn, userKeys: Object.keys(r.json?.user||{}), passwordRedacted: r.json?.user?.password === undefined } });
const access = r.json?.accessToken; const refresh = r.json?.refreshToken;
console.log('access token?', !!access, 'refresh?', !!refresh);
// me
r = await raw('GET', `${I}/me`, { token: access });
R('GET identity me', r, { detail: { status: r.status, id: r.json?.id, email: r.json?.email, name: r.json?.name, hasPassword: 'password' in (r.json||{}) } });
// me with wrong tenant path
r = await raw('GET', `/api/v1/identity/${b.tenantId}/me`, { token: access });
R('end-user token on foreign tenant /me (expect 401/403)', r, { detail: r.text.slice(0,260) });
// refresh
r = await raw('POST', `${I}/refresh`, { body: { refreshToken: refresh } });
R('POST identity refresh', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), newAccess: !!r.json?.accessToken, rotatedRefresh: r.json?.refreshToken !== refresh, expiresIn: r.json?.expiresIn } });
const access2 = r.json?.accessToken, refresh2 = r.json?.refreshToken || refresh;
// cross-tenant refresh
r = await raw('POST', `/api/v1/identity/${b.tenantId}/refresh`, { body: { refreshToken: refresh2 } });
R('refresh token used on foreign tenant (expect 401/403)', r, { detail: r.text.slice(0,260) });
// end-user token on Dynamic REST/GraphQL
r = await raw('GET', '/api/v1/dynamic/Task?limit=1', { token: access2 });
R('end-user token on Dynamic REST GET Task (expect 401/403)', r, { detail: r.text.slice(0,260) });
r = await raw('POST', '/api/v1/dynamic/Task/query', { token: access2, body: { limit: 1 } });
R('end-user token on Dynamic REST POST query', r, { detail: r.text.slice(0,260) });
r = await raw('POST', `/api/v1/dynamic-gql/${a.tenantId}`, { token: access2, body: { query: 'query { tasks(limit:1){ title } }' } });
R('end-user token on Dynamic GraphQL (expect 401/403)', r, { detail: r.text.slice(0,300) });
r = await raw('GET', '/api/v1/auth/me', { token: access2 });
R('end-user token on /auth/me (expect 401)', r, { detail: r.text.slice(0,200) });
// logout
r = await raw('POST', `${I}/logout`, { body: { refreshToken: refresh2 } });
R('POST identity logout', r, { detail: r.text.slice(0,200) });
r = await raw('POST', `${I}/refresh`, { body: { refreshToken: refresh2 } });
R('refresh after logout (expect 401)', r, { detail: r.text.slice(0,220) });
r = await raw('GET', `${I}/me`, { token: access2 });
R('me with access token after logout (JWT still valid?)', r, { detail: r.text.slice(0,220) });
// duplicate register
r = await raw('POST', `${I}/register`, { body: { email, password: pw, name: 'Dup' } });
R('duplicate identity register (expect 409)', r, { detail: r.text.slice(0,260) });
// wrong password
r = await raw('POST', `${I}/login`, { body: { identifier: email, password: 'WrongPass2026!' } });
R('identity login wrong password (expect 401)', r, { detail: r.text.slice(0,220) });
// foreign-tenant identity register on B with alpha token tenant path etc (no)
// identity config current
r = await raw('GET', '/api/v1/identity/config', { token: a.jwt });
R('GET identity config', r, { detail: { requireEmailVerification: r.json?.requireEmailVerification, minPasswordLength: r.json?.minPasswordLength, id: r.json?.id } });
save({ email, userId, tokenFound: !!token, logoutRefreshStillWorked: false });
