import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const users = JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/rbac-users.json','utf8'));
const viewer = users.find(u=>u.key==='viewer');
const { rec, save } = makeRecorder('files-webhooks'); let n=0;
const R=(l,r,e={})=>rec('W'+String(++n).padStart(2,'0'),l,r,{detail:typeof e.detail==='string'?e.detail:r.text.slice(0,300),...e});
// ---- FILES ----
let r = await raw('POST', '/api/v1/files/upload-url', { token: a.jwt, body: { fileName: 'qa-probe.txt', mimeType: 'text/plain', sizeBytes: 22 } });
console.log('upload-url', r.status, r.text.slice(0,500));
R('POST /files/upload-url', r, { detail: { keys: Object.keys(r.json||{}), fileName: r.json?.fileName, fileId: r.json?.fileId, hasUrl: !!(r.json?.uploadUrl||r.json?.url) } });
const j = r.json || {};
let uploadUrl = j.uploadUrl || j.url || j.presignedUrl;
const fileId = j.fileId || j.id || j.file?.id;
if (uploadUrl) {
  const body = 'qa probe file payload';
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body });
  console.log('PUT to presigned URL', put.status, (await put.text()).slice(0,100));
  R('PUT presigned upload URL', { status: put.status, text: 'PUT ' + put.status, json: null }, { detail: 'HTTP ' + put.status });
  if (fileId) {
    r = await raw('POST', `/api/v1/files/${fileId}/confirm`, { token: a.jwt });
    R('POST /files/:id/confirm', r);
    r = await raw('GET', `/api/v1/files/${fileId}/download-url`, { token: a.jwt });
    R('GET /files/:id/download-url', r, { detail: r.text.slice(0,300) });
    const dl = r.json?.downloadUrl || r.json?.url;
    if (dl) { const get = await fetch(dl); const txt = await get.text(); R('GET presigned download URL', { status: get.status, text: 'download ' + get.status + ' body=' + txt.slice(0,60), json: null }, { detail: { status: get.status, body: txt.slice(0,80) } }); }
    r = await raw('GET', `/api/v1/files/${fileId}`, { token: a.jwt });
    R('GET /files/:id metadata', r);
    r = await raw('GET', '/api/v1/files', { token: a.jwt });
    R('GET /files list', r, { detail: r.text.slice(0,200) });
    r = await raw('GET', `/api/v1/files/${fileId}`, { token: viewer.jwt });
    R('viewer GET file metadata (tenant member)', r);
    r = await raw('GET', `/api/v1/files/${fileId}/download-url`, { token: viewer.jwt });
    R('viewer GET file download-url', r, { detail: r.text.slice(0,200) });
    r = await raw('DELETE', `/api/v1/files/${fileId}`, { token: a.jwt });
    R('DELETE /files/:id', r);
    r = await raw('GET', `/api/v1/files/${fileId}`, { token: a.jwt });
    R('GET deleted file -> 404?', r);
  } else console.log('no fileId in upload-url response');
} else console.log('no uploadUrl in response');
// ---- WEBHOOKS ----
const wh = { schemaName: 'Showcase Capability Probe', entityNames: ['Task'], eventTypes: ['entity.created', 'entity.updated', 'entity.deleted'] };
for (const target of ['http://127.0.0.1:18999/hook', 'https://localhost:18999/hook', 'http://localhost:18999/hook']) {
  r = await raw('POST', '/api/v1/webhooks', { token: a.jwt, body: { ...wh, targetUrl: target } });
  R('admin POST webhook local target ' + target, r, { detail: { status: r.status, message: r.json?.message || r.json?.statusCode, hasId: !!r.json?.id } });
}
// viewer with valid public HTTPS target (created but no entity events fired before delete)
r = await raw('POST', '/api/v1/webhooks', { token: viewer.jwt, body: { ...wh, targetUrl: 'https://example.com/qa-probe-webhook' } });
console.log('viewer create webhook', r.status, r.text.slice(0,300));
R('viewer POST webhook https public target (expect 403 for read-only role)', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), id: r.json?.id, hasSecret: /"secret"\s*:/.test(r.text) } });
let whId = r.json?.id || r.json?.webhook?.id;
if (r.status === 201 || r.status === 200) {
  r = await raw('GET', `/api/v1/webhooks/${whId}`, { token: viewer.jwt });
  R('viewer GET webhook by id (does it expose secret?)', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), hasSecretKey: /"secret"\s*:/.test(r.text), scopes: r.json?.scopes } });
  r = await raw('GET', '/api/v1/webhooks', { token: viewer.jwt });
  R('viewer GET webhooks list', r, { detail: { status: r.status, n: Array.isArray(r.json)?r.json.length:(r.json?.webhooks?.length ?? r.json?.data?.length) } });
  r = await raw('POST', `/api/v1/webhooks/${whId}/rotate-secret`, { token: viewer.jwt });
  R('viewer POST rotate-secret', r, { detail: { status: r.status, keys: Object.keys(r.json||{}), hasSecretValue: /"secret"\s*:\s*"[^"]+/.test(r.text) } });
  r = await raw('PATCH', `/api/v1/webhooks/${whId}`, { token: viewer.jwt, body: { name: 'qa-viewer-webhook' } });
  R('viewer PATCH webhook', r, { detail: r.text.slice(0,200) });
  r = await raw('DELETE', `/api/v1/webhooks/${whId}`, { token: viewer.jwt });
  R('viewer DELETE webhook', r);
  // ensure gone
  r = await raw('GET', `/api/v1/webhooks/${whId}`, { token: a.jwt });
  R('webhook gone after delete', r, { detail: { status: r.status } });
}
save();
