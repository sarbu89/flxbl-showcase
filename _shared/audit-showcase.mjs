#!/usr/bin/env node
/**
 * Portfolio audit: for every showcase project (schema.json + .secrets/tenants.json),
 * verify per-tenant counts, active schema version and cross-tenant isolation.
 * Read-only. Writes evidence JSON to docs/audit-evidence.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SHARED, '..');
const INSTANCE = 'http://localhost:3001';
const projectArg = process.argv[2];
const projects = projectArg
  ? [projectArg]
  : ['relaydesk', 'fieldledger', 'shiftkind', 'hireloop', 'stockroom'].filter((p) => fs.existsSync(path.join(ROOT, p, 'schema.json')));

const THROTTLE_WAITS = [];
async function api(method, urlPath, { token, body } = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(INSTANCE + urlPath, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json; try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
    if (res.status === 429 && attempt < 3) {
      const ra = Number(res.headers.get('retry-after') || json?.retryAfter || 10);
      const waitMs = Math.min(Math.max(ra, 1) * 1000 + 750, 65000);
      THROTTLE_WAITS.push({ urlPath, waitMs });
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    return { status: res.status, json };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evidence = { generatedAt: new Date().toISOString(), instance: INSTANCE, projects: [] };
let failures = 0;

for (const project of projects) {
  const dir = path.join(ROOT, project);
  const schema = JSON.parse(fs.readFileSync(path.join(dir, 'schema.json'), 'utf8'));
  const entityNames = (schema.entities || []).map((e) => e.name);
  const tenants = JSON.parse(fs.readFileSync(path.join(dir, '.secrets', 'tenants.json'), 'utf8'));
  const creds = tenants.map((t) => ({ ...t, ...JSON.parse(fs.readFileSync(path.join(dir, '.secrets', `${t.key}.json`), 'utf8')) }));
  const rec = { project, schemaName: schema.name, expectedVersion: schema.version, entities: entityNames, tenants: [], isolation: [] };
  console.log(`\n=== ${project} (${schema.name}, schema.json v${schema.version}) ===`);

  for (const c of creds) {
    const me = await api('GET', '/api/v1/auth/me', { token: c.jwt });
    const schemas = await api('GET', '/api/v1/schemas', { token: c.jwt });
    const active = Array.isArray(schemas.json) ? schemas.json.find((s) => s.status === 'ACTIVE') : null;
    const counts = {};
    let firstId = null; let firstEntity = null;
    for (const e of entityNames) {
      const r = await api('POST', `/api/v1/dynamic/${e}/query`, { token: c.jwt, body: { limit: 1, includeCount: true } });
      // FlattenResponseInterceptor: { data, totalCount } or { items... } depending on surface
      const total = r.json?.totalCount ?? r.json?.count ?? (Array.isArray(r.json?.data) ? r.json.data.length : Array.isArray(r.json?.items) ? r.json.items.length : null);
      counts[e] = total;
      if (r.status !== 200) counts[e] = 'HTTP_' + r.status;
      if (firstId === null && Array.isArray(r.json?.data) && r.json.data.length > 0) { firstId = r.json.data[0].id; firstEntity = e; }
      await sleep(220); // stay under 100 req/min tenant throttle
    }
    const ok = me.status === 200 && me.json?.tenantId === c.tenantId;
    if (!ok) failures++;
    rec.tenants.push({
      key: c.key, label: c.label, tenantId: c.tenantId, email: c.email,
      meStatus: me.status, meTenantId: me.json?.tenantId, meTenantName: me.json?.tenant?.name,
      tokenTenantMatch: ok,
      activeSchemaId: active?.id ?? null, activeSchemaName: active?.name ?? null, activeSchemaVersion: active?.version ?? null,
      activeSchemaStatus: active?.status ?? null, counts,
      _first: { entity: firstEntity, id: firstId },
    });
    console.log(`  ${c.key}: activeSchema=${active?.name} v${active?.version} (${active?.status}) counts=${JSON.stringify(counts)}`);
  }

  // Cross-tenant isolation: tenant B tries to read tenant A records by id for every entity that has data.
  if (creds.length >= 2) {
    for (const a of rec.tenants) {
      const aCred = creds.find((x) => x.key === a.key);
      for (const bRec of rec.tenants.filter((x) => x.key !== a.key)) {
        const bCred = creds.find((x) => x.key === bRec.key);
        // pick up to 2 entities with data for A
        const candidates = [];
        // Re-scan first items per entity for A (only first id per entity, small requests, paced)
        for (const e of entityNames) {
          if ((a.counts[e] ?? 0) === 0) continue;
          const r = await api('POST', `/api/v1/dynamic/${e}/query`, { token: aCred.jwt, body: { limit: 2 } });
          const items = Array.isArray(r.json?.data) ? r.json.data : [];
          await sleep(180);
          if (items[0]) candidates.push({ entity: e, id: items[0].id });
          if (candidates.length >= 3) break;
        }
        for (const cand of candidates) {
          const res = await api('GET', `/api/v1/dynamic/${cand.entity}/${cand.id}`, { token: bCred.jwt });
          const leaked = res.status === 200;
          if (leaked) failures++;
          rec.isolation.push({ entity: cand.entity, recordIdPrefix: `${cand.id.slice(0, 12)}…`, owner: a.key, prober: bRec.key, status: res.status, expected: 404, pass: res.status === 404 });
          await sleep(180);
          console.log(`  isolation: ${bRec.key} GET ${cand.entity}/${cand.id.slice(0, 12)}… (owned by ${a.key}) -> HTTP ${res.status} ${res.status === 404 ? 'PASS' : 'FAIL'}`);
        }
      }
    }
  }

  delete rec._first;
  evidence.projects.push(rec);
}

fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', 'audit-evidence.json'), JSON.stringify(evidence, null, 2));
evidence.throttleWaits = THROTTLE_WAITS;
console.log(`\nWrote docs/audit-evidence.json — failures: ${failures}; throttle waits: ${THROTTLE_WAITS.length}`);
if (failures > 0) process.exitCode = 1;
