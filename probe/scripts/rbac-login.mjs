import fs from 'node:fs';
import { loadCred, raw, sleep, MAILDEV } from './lib.mjs';
const PASSWORD = 'ProbeUserPass2026!';
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const a = loadCred('alpha');
for (const u of users) {
  if (u.jwt) { console.log('have jwt', u.key); continue; }
  const t0 = Date.now();
  let r = await raw('POST', '/api/v1/auth/forgot-password', { body: { email: u.email } });
  console.log(u.key, 'forgot-password', r.status, r.text.slice(0,120));
  let token = null;
  for (let i = 0; i < 20 && !token; i++) {
    const list = await (await fetch(MAILDEV + '/api/email')).json();
    const m = (Array.isArray(list)?list:[]).filter(x => x.to?.some(t => String(t.address||'').toLowerCase() === u.email)).sort((x,y)=>new Date(y.time)-new Date(x.time))[0];
    const combined = (m?.text||'') + ' ' + (m?.html||'');
    token = (combined.match(/reset-password\?token=([A-Za-z0-9._~%-]+)/) || [])[1] || (m?.text||'').match(/token[:\s]+([A-Za-z0-9-]{8,})/i)?.[1] || null;
    if (!token) await sleep(500);
  }
  if (!token) { console.log('NO RESET TOKEN for', u.key); continue; }
  r = await raw('POST', '/api/v1/auth/reset-password', { body: { token: decodeURIComponent(token), newPassword: PASSWORD } });
  console.log(u.key, 'reset-password', r.status, r.text.slice(0,140));
  r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: PASSWORD } });
  console.log(u.key, 'login', r.status, r.text.slice(0,100));
  if (r.status === 200 || r.status === 201) {
    u.jwt = r.json.access_token || r.json.accessToken;
    const me = await raw('GET', '/api/v1/auth/me', { token: u.jwt });
    console.log(u.key, 'me', me.status, me.text.slice(0,160));
    const roles = await raw('GET', `/api/v1/users/${u.userId}/roles`, { token: a.jwt });
    console.log(u.key, 'assigned roles', roles.status, roles.text.slice(0,300));
    u.assignedRoles = roles.json;
  }
  await sleep(1200);
}
fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
