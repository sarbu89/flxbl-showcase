#!/usr/bin/env node
/** Remove leftover local-dev rows created by Beacon tests/debugging (titles/bodies containing [e2e or [debug]). */
import fs from 'node:fs';
const cfg = JSON.parse(fs.readFileSync(new URL('../provision.config.json', import.meta.url), 'utf8'));
const t = cfg.tenants[0];
const base = process.env.BEACON_INSTANCE_URL || cfg.instanceUrl;
const login = await (await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: t.email, password: cfg.password }) })).json();
const H = { authorization: 'Bearer ' + login.access_token, 'content-type': 'application/json' };
const q = async (entity) => (await (await fetch(`${base}/api/v1/dynamic/${entity}/query`, { method: 'POST', headers: H, body: JSON.stringify({ limit: 500 }) })).json()).data ?? [];
const incidents = (await q('Incident')).filter((i) => /\[(e2e|debug|cap)/.test(i.title));
const ids = new Set(incidents.map((i) => i.id));
const updates = (await q('IncidentUpdate')).filter((u) => ids.has(u.incidentId) || /\[(e2e|debug|cap)/.test(u.body));
const del = async (entity, list) => { for (let i = 0; i < list.length; i += 200) await fetch(`${base}/api/v1/dynamic/${entity}/batch`, { method: 'DELETE', headers: H, body: JSON.stringify({ ids: list.slice(i, i + 200) }) }); };
await del('IncidentUpdate', updates.map((u) => u.id));
await del('Incident', [...ids]);
const after = { incidents: (await q('Incident')).length, updates: (await q('IncidentUpdate')).length };
console.log(JSON.stringify({ removed: { incidents: incidents.length, updates: updates.length }, after }));
