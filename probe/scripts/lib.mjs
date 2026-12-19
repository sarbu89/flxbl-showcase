import fs from 'node:fs';
export const INSTANCE = 'http://localhost:3001';
export const MAILDEV = 'http://localhost:1080';
const DIR = '/tmp/flxbl-probe/secrets';
export function loadCred(key) { return JSON.parse(fs.readFileSync(`${DIR}/${key}.json`, 'utf8')); }
export function saveCred(key, cred) { fs.writeFileSync(`${DIR}/${key}.json`, JSON.stringify(cred, null, 2), { mode: 0o600 }); }
export async function raw(method, path, { token, apiKey, tenantId, body, headers = {}, base = INSTANCE, redirect } = {}) {
  const auth = apiKey ? apiKey : token;
  const h = { Accept: 'application/json', ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (auth) h.Authorization = `Bearer ${auth}`;
  if (tenantId) h['x-tenant-id'] = tenantId;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), redirect });
  const text = await res.text();
  let json; try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, json, text, headers: Object.fromEntries(res.headers.entries()) };
}
export function brief(r, max = 260) {
  const t = r.text || '';
  let s = t.replace(/\s+/g, ' ');
  return `${r.status} ${s.slice(0, max)}${s.length > max ? '…' : ''}`;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function makeRecorder(name) {
  const out = [];
  function rec(id, label, result, extra = {}) {
    const row = { id, label, status: result.status, brief: brief(result, 300), ...extra };
    out.push(row);
    console.log(`[${row.id}] ${label} -> ${row.status} ${row.brief.slice(0, 220)}`);
    return row;
  }
  function save(extra = {}) {
    fs.writeFileSync(`/tmp/flxbl-probe/out/${name}.json`, JSON.stringify({ at: new Date().toISOString(), rows: out, ...extra }, null, 2));
  }
  return { rec, save, out };
}
export function ids(cred) { return cred.tenantId; }
