// Usage: node _shared/seed-token.mjs <project-secrets-dir>   (local dev only)
import fs from 'node:fs';
const dir = process.argv[2];
const cred = JSON.parse(fs.readFileSync(dir + '/credentials.json', 'utf8'));
const payload = JSON.parse(Buffer.from(cred.jwt.split('.')[1], 'base64url').toString());
const token = {
  instanceUrl: cred.instanceUrl || 'http://localhost:3001',
  accessToken: cred.jwt,
  email: cred.email,
  tenantId: cred.tenantId,
  userId: cred.userId,
  expiresAt: new Date(payload.exp * 1000).toISOString(),
  storedAt: new Date().toISOString(),
};
const store = { version: 2, tokens: { 'http://localhost:3001': token } };
fs.writeFileSync(dir + '/tokens.json', JSON.stringify(store, null, 2), { mode: 0o600 });
console.log('seeded token store for', cred.email, 'expires', token.expiresAt);
