import fs from 'node:fs';
import { loadCred, raw, sleep, MAILDEV } from './lib.mjs';
const PASSWORD = 'NewPass2026!';
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const a = loadCred('alpha');
for (const u of users) {
  if (u.jwt) continue;
  let r = await raw('POST', '/api/v1/auth/resend-activation', { body: { email: u.email } });
  console.log(u.key, 'resend-activation', r.status, r.text.slice(0,100));
  let code = null;
  for (let i=0;i<20 && !code;i++) {
    const list = await (await fetch(MAILDEV + '/api/email')).json();
    const m = list.filter(x=>x.to?.some(t=>String(t.address||'').toLowerCase()===u.email) && /activat/i.test(x.subject||'')).sort((x,y)=>new Date(y.time)-new Date(x.time))[0];
    const text = m?.text || '';
    code = (text.match(/Your Activation Code\s*\n+\s*(\d{6})/i)||[])[1] || (text.match(/^\s*(\d{6})\s*$/m)||[])[1] || null;
    if (!code) await sleep(400);
  }
  console.log(u.key, 'activation code found:', !!code);
  if (!code) continue;
  r = await raw('POST', '/api/v1/auth/activate', { body: { email: u.email, activationCode: code } });
  console.log(u.key, 'activate', r.status, r.text.slice(0,120));
  r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: PASSWORD } });
  console.log(u.key, 'login', r.status, r.text.slice(0,100));
  if (r.status === 200 || r.status === 201) {
    u.jwt = r.json.access_token || r.json.accessToken;
    const roles = await raw('GET', `/api/v1/users/${u.userId}/roles`, { token: a.jwt });
    u.assignedRoles = roles.json;
    console.log(u.key, 'roles:', roles.status, JSON.stringify(roles.json).slice(0,250));
  }
  fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
  await sleep(1200);
}
console.log('state', users.map(x=>x.key+':'+(x.jwt?'jwt':'no')).join(','));
