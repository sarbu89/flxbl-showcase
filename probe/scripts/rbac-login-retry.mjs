import fs from 'node:fs';
import { loadCred, raw, sleep } from './lib.mjs';
const PASSWORD = 'ProbeUserPass2026!';
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const a = loadCred('alpha');
for (const u of users) {
  if (u.jwt) continue;
  for (let attempt = 0; attempt < 15 && !u.jwt; attempt++) {
    const r = await raw('POST', '/api/v1/auth/login', { body: { email: u.email, password: PASSWORD } });
    if (r.status === 200 || r.status === 201) {
      u.jwt = r.json.access_token || r.json.accessToken;
      const me = await raw('GET', '/api/v1/auth/me', { token: u.jwt });
      const roles = await raw('GET', `/api/v1/users/${u.userId}/roles`, { token: a.jwt });
      u.assignedRoles = roles.json;
      console.log(u.key, 'login OK me=', me.status, 'roles=', roles.status, JSON.stringify(roles.json).slice(0,240));
      fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
      break;
    } else {
      console.log(u.key, 'login attempt', attempt, r.status);
      await sleep(8000);
    }
  }
  await sleep(1500);
}
console.log('done', users.map(u => u.key + ':' + (u.jwt ? 'ok' : 'fail')).join(','));
