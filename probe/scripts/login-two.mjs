import fs from 'node:fs';
import { loadCred, raw } from './lib.mjs';
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const a = loadCred('alpha');
for (const u of users) {
  if (u.jwt) continue;
  for (const pw of ['ProbeUserPass2026!', 'NewPass2026!']) {
    const r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: pw } });
    console.log(u.key, 'login', r.status);
    if (r.status === 200) { u.jwt = r.json.access_token; u.password = pw; break; }
  }
  if (u.jwt) {
    const roles = await raw('GET', `/api/v1/users/${u.userId}/roles`, { token: a.jwt });
    u.assignedRoles = roles.json;
    console.log(u.key, 'roles', roles.status, JSON.stringify(roles.json).slice(0,200));
  }
}
fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
console.log('state', users.map(x=>x.key+':'+(x.jwt?'jwt':'no')).join(','));
