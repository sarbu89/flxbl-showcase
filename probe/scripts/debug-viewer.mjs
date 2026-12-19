import fs from 'node:fs';
import { loadCred, raw, sleep, MAILDEV } from './lib.mjs';
const a = loadCred('alpha');
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const u = users.find(x=>x.key==='viewer');
let r = await raw('GET', '/api/v1/users', { token: a.jwt });
console.log('users list:', r.status, JSON.stringify(r.json).slice(0, 800));
r = await raw('POST', '/api/v1/auth/forgot-password', { body: { email: u.email } });
console.log('forgot:', r.status, r.text.slice(0,100));
await sleep(1500);
const list = await (await fetch(MAILDEV + '/api/email')).json();
const m = list.filter(x=>x.to?.some(t=>String(t.address||'').toLowerCase()===u.email)).sort((x,y)=>new Date(y.time)-new Date(x.time))[0];
console.log('mail subject:', m?.subject, 'time:', m?.time);
const combined = (m?.text||'') + ' ' + (m?.html||'');
const token = (combined.match(/reset-password\?token=([A-Za-z0-9._~%-]+)/)||[])[1];
console.log('token found:', !!token);
const np = 'NewPass2026!';
r = await raw('POST', '/api/v1/auth/reset-password', { body: { token: decodeURIComponent(token||''), newPassword: np } });
console.log('reset:', r.status, r.text.slice(0,120));
for (const pw of [np, 'ProbeUserPass2026!']) {
  r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: pw } });
  console.log('login with', pw === np ? 'new' : 'old', ':', r.status, r.text.slice(0,140));
  if (r.status === 200 || r.status === 201) { u.jwt = r.json.access_token; break; }
}
fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
