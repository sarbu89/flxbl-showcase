import fs from 'node:fs';
import { loadCred, raw, sleep, MAILDEV, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('rbac-setup');
const PASSWORD = 'ProbeUserPass2026!';
const users = [
  { key: 'viewer', email: 'showcase.probe.viewer@example.com', role: 'QAViewer', perms: ['entity:*:read', 'relationship:*:read'] },
  { key: 'editor', email: 'showcase.probe.editor@example.com', role: 'QAEditor', perms: ['entity:*:read', 'entity:*:create', 'entity:*:update', 'relationship:*:read', 'relationship:*:create', 'relationship:*:update'] },
  { key: 'norole', email: 'showcase.probe.norole@example.com', inviteRoles: ['Viewer'] },
];
// 1. roles
let r = await raw('GET', '/api/v1/roles', { token: a.jwt });
const existingRoles = r.json || [];
for (const u of users) {
  if (!u.role) continue;
  if (existingRoles.find(x => x.name === u.role)) { console.log('role exists', u.role); continue; }
  r = await raw('POST', '/api/v1/roles', { token: a.jwt, body: { name: u.role, permissions: u.perms.map(action => ({ action })) } });
  rec('R-' + u.role, 'create role ' + u.role, r, { detail: r.status === 201 ? { id: r.json.id, perms: r.json.permissions?.map(p=>p.action) } : r.text.slice(0,300) });
}
// 2. invites
for (const u of users) {
  const inviteRoles = u.role ? [u.role] : u.inviteRoles;
  r = await raw('POST', '/api/v1/users/invite', { token: a.jwt, body: { email: u.email, roles: inviteRoles } });
  rec('I-' + u.key, `invite ${u.key} roles=${JSON.stringify(inviteRoles)}`, r, { detail: r.status === 201 ? r.json : r.text.slice(0,300) });
  if (r.status === 201) u.userId = r.json.id;
}
// 3. inspect mail for these invites (do NOT log full body/temp password)
const mail = await (await fetch(MAILDEV + '/api/email')).json();
for (const u of users) {
  const m = (Array.isArray(mail) ? mail : []).filter(x => x.to?.some(t => String(t.address||'').toLowerCase() === u.email)).sort((x,y)=>new Date(y.time)-new Date(x.time))[0];
  if (m) {
    const hasTemp = /temporary password|temp(?:orary)? pass/i.test((m.text||'') + ' ' + (m.html||''));
    console.log('mail', u.key, 'subject=', m.subject, 'hasTemporaryPasswordText=', hasTemp, 'len=', (m.text||'').length);
    u.inviteMail = { subject: m.subject, hasTemp };
  } else console.log('no mail for', u.key);
}
fs.writeFileSync('/tmp/flxbl-probe/secrets/rbac-users.json', JSON.stringify(users, null, 2), { mode: 0o600 });
save({ users: users.map(u => ({ key: u.key, email: u.email, role: u.role, userId: u.userId, inviteMail: u.inviteMail })) });
