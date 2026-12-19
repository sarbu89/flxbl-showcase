import fs from 'node:fs';
import { loadCred, raw } from './lib.mjs';
const a = loadCred('alpha');
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const PASSWORD = 'ProbeUserPass2026!';
let changed = false;
for (const u of users) {
  if (u.jwt) continue;
  const r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: PASSWORD } });
  if (r.status === 200 || r.status === 201) {
    u.jwt = r.json.access_token || r.json.accessToken;
    const roles = await raw('GET', `/api/v1/users/${u.userId}/roles`, { token: a.jwt });
    u.assignedRoles = roles.json;
    changed = true;
    console.log(u.key, 'LOGIN OK; roles', roles.status, JSON.stringify(roles.json).slice(0, 300));
  } else {
    console.log(u.key, 'login', r.status, r.text.slice(0, 100));
    break;
  }
}
if (changed) fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
