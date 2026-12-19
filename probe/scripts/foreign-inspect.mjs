import fs from 'node:fs';
import { raw } from './lib.mjs';
const b = JSON.parse(fs.readFileSync('/tmp/lead-cli-probe/cred.json','utf8'));
fs.writeFileSync('/tmp/flxbl-probe/secrets/foreign.json', JSON.stringify(b, null, 2), { mode: 0o600 });
let r = await raw('GET', '/api/v1/auth/me', { token: b.jwt });
console.log('B /auth/me:', r.status, r.text.slice(0,250));
r = await raw('GET', '/api/v1/schemas', { token: b.jwt });
console.log('B /schemas:', r.status, Array.isArray(r.json) ? r.json.map(s=>({id:s.id,name:s.name,version:s.version,status:s.status,entities:s.entities?.map(e=>e.name)})) : r.text.slice(0,200));
const schemaId = r.json?.[0]?.id;
if (schemaId) {
  r = await raw('GET', `/api/v1/schemas/${schemaId}`, { token: b.jwt });
  console.log('B schema detail full?', r.status, JSON.stringify(r.json).slice(0,300));
}
for (const entity of (r.json?.entities || [])) {
  const l = await raw('GET', `/api/v1/dynamic/${entity.name}?limit=3`, { token: b.jwt });
  console.log('B data', entity.name, l.status, l.text.slice(0,220));
}
r = await raw('GET', `/api/v1/dynamic-gql/${b.tenantId}/schema.graphql`, { token: b.jwt });
console.log('B SDL', r.status, r.text.length);
fs.writeFileSync('/tmp/flxbl-probe/out/foreign.graphql', r.text || '');
