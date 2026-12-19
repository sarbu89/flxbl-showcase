import { loadCred, raw, brief } from './lib.mjs';
const a = loadCred('alpha');
for (const [label, opts] of [
  ['auth/me', { method: 'GET', path: '/api/v1/auth/me', token: a.jwt }],
  ['schemas', { method: 'GET', path: '/api/v1/schemas', token: a.jwt }],
  ['schema one', { method: 'GET', path: '/api/v1/schemas/' + a.schemaId, token: a.jwt }],
  ['keys', { method: 'GET', path: '/api/v1/keys', token: a.jwt }],
  ['roles', { method: 'GET', path: '/api/v1/roles', token: a.jwt }],
  ['permissions', { method: 'GET', path: '/api/v1/roles/permissions/available', token: a.jwt }],
  ['users', { method: 'GET', path: '/api/v1/users', token: a.jwt }],
  ['tenants/me', { method: 'GET', path: '/api/v1/tenants/me', token: a.jwt }],
  ['identity config', { method: 'GET', path: '/api/v1/identity/config', token: a.jwt }],
  ['templates', { method: 'GET', path: '/api/v1/schema-templates', token: a.jwt }],
]) {
  const r = await raw(label.includes('me') && label.startsWith('auth') ? 'GET' : opts.method, opts.path, { token: opts.token });
  console.log(`\n== ${label}: ${r.status}`);
  console.log((r.text || '').slice(0, 1800));
}
