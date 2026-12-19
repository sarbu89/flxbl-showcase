import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const keys = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/api-keys.json','utf8'));
const { rec, save } = makeRecorder('vector');
let n = 0;
const docs = [
  { label: 'QA vec alpha-axis', category: 'greek', rank: 1, embedding: [1,0,0,0,0,0,0,0] },
  { label: 'QA vec beta-axis', category: 'greek', rank: 2, embedding: [0,1,0,0,0,0,0,0] },
  { label: 'QA vec near-alpha', category: 'latin', rank: 3, embedding: [0.9,0.1,0,0,0,0,0,0] },
  { label: 'QA vec gamma-axis', category: 'latin', rank: 4, embedding: [0,0,1,0,0,0,0,0] },
];
for (const d of docs) { const r = await raw('POST', '/api/v1/dynamic/ProbeDoc', { token: a.jwt, body: d }); console.log('create doc', r.status, r.json?.id || r.text.slice(0,120)); }
const V = '/api/v1/dynamic/ProbeDoc/vector-search';
const G = `/api/v1/dynamic-gql/${a.tenantId}`;
function sh(r) {
  if (r.status >= 400) return r.text.slice(0, 300);
  if (r.json?.data && Array.isArray(r.json.data) && r.json.data[0]?.data) return r.json.data.map(x => `${x.data?.label}:${x.score}`).join(' | ');
  if (Array.isArray(r.json)) return r.json.map(x => `${x.label ?? x.data?.label}:${x.score}`).join(' | ') + ' keys=' + Object.keys(r.json[0]||{}).join(',');
  if (r.json?.errors) return r.text.slice(0, 350);
  return r.text.slice(0, 350);
}
async function call(id, label, method, path, { token, apiKey, body } = {}) {
  const r = await raw(method, path, { token, apiKey, body });
  rec(id, label, r, { detail: sh(r) });
  return r;
}
let r = await call('V01', 'REST vector topK 3, vector=e1', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 3 } });
console.log('V01 shape:', JSON.stringify(r.json).slice(0, 700));
r = await call('V02', 'REST where category=greek topK 5', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 5, where: { category: { $eq: 'greek' } } } });
r = await call('V03', 'REST select label,category (score always?)', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 2, select: ['label', 'category'] } });
console.log('V03 shape:', JSON.stringify(r.json).slice(0, 600));
await call('V04', 'REST default topK (no topK)', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0] } });
await call('V05', 'REST topK 0', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 0 } });
await call('V06', 'REST topK 101', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 101 } });
await call('V07', 'REST topK -1', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: -1 } });
await call('V08', 'REST dimension mismatch 7 dims', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0], topK: 2 } });
await call('V09', 'REST missing vector', 'POST', V, { token: a.jwt, body: { field: 'embedding' } });
await call('V10', 'REST non-vector field label', 'POST', V, { token: a.jwt, body: { field: 'label', vector: [1,0,0,0,0,0,0,0] } });
await call('V11', 'REST unknown field nope', 'POST', V, { token: a.jwt, body: { field: 'nope', vector: [1,0,0,0,0,0,0,0] } });
await call('V12', 'REST unknown entity', 'POST', '/api/v1/dynamic/Nope/vector-search', { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0] } });
await call('V13', 'REST string vector element', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: ['a',0,0,0,0,0,0,0] } });
await call('V14', 'REST where tenantId=alpha', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 2, where: { tenantId: { $eq: a.tenantId } } } });
await call('V15', 'REST where tenantId=zero', 'POST', V, { token: a.jwt, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 10, where: { tenantId: { $eq: '00000000-0000-0000-0000-000000000000' } } } });
// API key scope checks
await call('V16', 'REST vector-search with taskRead key (expect 403)', 'POST', V, { apiKey: keys.taskRead.key, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 2 } });
await call('V17', 'REST vector-search with entity:*:read key (expect 200)', 'POST', V, { apiKey: keys.entityReadWild.key, body: { field: 'embedding', vector: [1,0,0,0,0,0,0,0], topK: 2 } });
// GraphQL
const gq = (q) => raw('POST', G, { token: a.jwt, body: { query: q } });
const gcases = [
  ['V18', 'GQL probeDocVectorSearch topK 3', `query { probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0,0,0,0,0,0], topK:3}){ score data { label category rank } } }`],
  ['V19', 'GQL vector search with where greek', `query { probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0,0,0,0,0,0], topK:5, where:{category:{equals:"greek"}}}){ score data { label } } }`],
  ['V20', 'GQL vector search select label only', `query { probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0,0,0,0,0,0], topK:2, select:["label"]}){ score data { label category rank } } }`],
  ['V21', 'GQL vector search dim mismatch', `query { probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0], topK:2}){ score data { label } } }`],
  ['V22', 'GQL vector search non-vector field', `query { probeDocVectorSearch(input:{field:"label", vector:[1,0,0,0,0,0,0,0]}){ score data { label } } }`],
  ['V23', 'GQL vector search topK 101', `query { probeDocVectorSearch(input:{field:"embedding", vector:[1,0,0,0,0,0,0,0], topK:101}){ score data { label } } }`],
];
for (const [id, label, q] of gcases) {
  const rr = await gq(q);
  let detail;
  if (rr.json?.data?.probeDocVectorSearch) detail = rr.json.data.probeDocVectorSearch.map(x => `${x.data?.label}:${x.score}`).join(' | ');
  else detail = rr.text.slice(0, 350);
  rec(id, label, rr, { detail });
}
save();
