/**
 * Hookboard receiver tests — Node's built-in test runner, no network and no
 * real FLXBL: `node --test receiver/*.test.mjs` from hookboard/.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReceiver, verifySignature, sanitizePayload, loadConfig } from './server.mjs';
import {
  TEST_API_KEY,
  TEST_TENANT_ID,
  TEST_WEBHOOK_ID,
  TEST_WEBHOOK_SECRET,
  TEST_WEBHOOK_SLUG,
  buildEventPayload,
  createFakeFlxbl,
  sha256Hex,
  signRawBody,
} from './test-doubles.mjs';

const SECRET = TEST_WEBHOOK_SECRET;

async function startReceiver(overrides = {}, { withSecret = true } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hookboard-test-'));
  const secretsDir = path.join(tmp, 'secrets');
  fs.mkdirSync(secretsDir, { mode: 0o700 });
  if (withSecret) fs.writeFileSync(path.join(secretsDir, TEST_WEBHOOK_ID), `${SECRET}\n`, { mode: 0o600 });
  const fake = createFakeFlxbl();
  const logs = [];
  const clock = { t: 1_700_000_000_000 };
  const receiver = createReceiver({
    config: {
      demoMode: true,
      apiBase: 'http://flxbl.test',
      apiKey: TEST_API_KEY,
      demoTenantId: TEST_TENANT_ID,
      secretsDir,
      webhookSlug: TEST_WEBHOOK_SLUG,
      rateIpBurst: 50,
      rateIpIntervalMs: 1000,
      rateGlobalBurst: 50,
      rateGlobalIntervalMs: 1000,
      ...overrides,
    },
    fetchImpl: fake.fetchImpl,
    now: () => clock.t,
    log: (entry) => logs.push(entry),
  });
  await new Promise((resolve) => receiver.server.listen(0, '127.0.0.1', resolve));
  const { port } = receiver.server.address();
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    fake,
    logs,
    clock,
    secretsDir,
    tmp,
    close: () => new Promise((resolve) => receiver.server.close(resolve)),
  };
}

function postHook(base, raw, opts = {}) {
  const { signature = signRawBody(raw), webhookId = TEST_WEBHOOK_ID, slug = TEST_WEBHOOK_SLUG, extraHeaders = {} } = opts;
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (webhookId !== null) headers['X-Webhook-Id'] = webhookId;
  if (signature !== null) headers['X-Webhook-Signature'] = signature;
  return fetch(`${base}/hookboard/hooks/${slug}`, { method: 'POST', headers, body: raw });
}

function postDemo(base, { body, ip = '203.0.113.9' } = {}) {
  const headers = { Accept: 'application/json' };
  if (ip) headers['X-Forwarded-For'] = ip;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${base}/hookboard/api/demo/event`, { method: 'POST', headers, body });
}

/* -------------------------------------------------------------------------- */

test('config: fails fast on missing server-side secrets without echoing values', () => {
  assert.throws(() => createReceiver({ config: { apiKey: '', demoTenantId: 't', secretsDir: '/tmp' } }), /HOOKBOARD_API_KEY/);
  assert.throws(() => createReceiver({ config: { apiKey: 'k', demoTenantId: '', secretsDir: '/tmp' } }), /HOOKBOARD_DEMO_TENANT_ID/);
  assert.throws(() => loadConfig({ HOOKBOARD_API_KEY: 'k', HOOKBOARD_DEMO_TENANT_ID: 't', HOOKBOARD_WEBHOOK_SLUG: 'BAD SLUG' }), /HOOKBOARD_WEBHOOK_SLUG/);
  const cfg = loadConfig({
    HOOKBOARD_DEMO_MODE: '1',
    HOOKBOARD_API_KEY: 'k',
    HOOKBOARD_DEMO_TENANT_ID: 'tenant-1',
    HOOKBOARD_SECRETS_DIR: '/tmp/secrets',
    HOOKBOARD_ORDER_CAP: '123',
  });
  assert.equal(cfg.demoMode, true);
  assert.equal(cfg.port, 5196);
  assert.equal(cfg.orderCap, 123);
  assert.equal(cfg.webhookSlug, 'orders');
});

test('health + unknown routes are 404; JSON responses are no-store and have no CORS', async () => {
  const r = await startReceiver();
  try {
    const health = await fetch(`${r.base}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const demoHealth = await fetch(`${r.base}/hookboard/api/demo/health`);
    assert.equal(demoHealth.status, 200);
    assert.deepEqual(await demoHealth.json(), { ok: true });
    assert.equal(demoHealth.headers.get('cache-control'), 'no-store');
    assert.equal(demoHealth.headers.get('access-control-allow-origin'), null);

    for (const [method, p] of [
      ['GET', '/'],
      ['GET', '/hookboard/'],
      ['GET', '/hookboard/api/webhooks'],
      ['GET', '/hookboard/api/demo/export'],
      ['GET', '/hookboard/api/demo/event'],
      ['GET', '/hookboard/hooks/orders'],
      ['GET', '/hookboard/hooks/other'],
      ['POST', '/hookboard/api/demo/unknown'],
      ['POST', '/api/v1/webhooks'],
      ['DELETE', '/hookboard/api/demo/health'],
    ]) {
      const res = await fetch(`${r.base}${p}`, { method });
      assert.equal(res.status, 404, `${method} ${p}`);
      const body = await res.json();
      assert.equal(body.error, 'not_found');
    }
    assert.equal(r.fake.state.calls.length, 0, '404 routes never touch FLXBL');
  } finally {
    await r.close();
  }
});

test('valid raw-body HMAC delivery stores a sanitised Event with bodySha256 and scoped key', async () => {
  const r = await startReceiver();
  try {
    const payload = buildEventPayload({
      extra: {
        // Fields that must never be persisted or returned by the public feed.
        headers: { authorization: 'Bearer should-not-leak', cookie: 'sid=1' },
        secret: 'TOP_SECRET_SHOULD_NOT_LEAK',
        arbitrary: 'drop-me',
      },
      data: { email: 'not-for-public@example.com', notes: 'private note' },
    });
    // Deliberately unusual whitespace / key order: the signature covers THESE bytes.
    const raw = `{\n  "eventId": ${JSON.stringify(payload.eventId)},\n  "eventType": "entity.created",\n  "timestamp": ${JSON.stringify(payload.timestamp)},\n  "tenantId": ${JSON.stringify(TEST_TENANT_ID)},\n  "schemaName": "Hookboard",\n  "entityName": "Order",\n  "schemaVersion": "1.0.0",\n  "data": ${JSON.stringify(payload.data)}\n}\n`;
    const sig = signRawBody(raw);
    const res = await postHook(r.base, raw, { signature: sig });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { ok: true, eventId: payload.eventId, duplicate: false, seenCount: 1 });
    assert.equal(res.headers.get('cache-control'), 'no-store');

    assert.equal(r.fake.state.events.length, 1);
    const stored = r.fake.state.events[0];
    assert.equal(stored.eventId, payload.eventId);
    assert.equal(stored.eventType, 'entity.created');
    assert.equal(stored.entityName, 'Order');
    assert.equal(stored.entityId, payload.data.id);
    assert.equal(stored.occurredAt, new Date(payload.timestamp).toISOString());
    assert.equal(stored.receivedAt, new Date(r.clock.t).toISOString());
    assert.equal(stored.bodySha256, sha256Hex(raw));
    assert.equal(stored.source, 'event');
    assert.equal(stored.seenCount, 1);
    // Whitelisted payload only: no headers / arbitrary fields / email / tenantId.
    assert.deepEqual(Object.keys(stored.payload).sort(), ['data', 'entityName', 'eventId', 'eventType', 'schemaName', 'schemaVersion', 'timestamp'].sort());
    assert.equal(stored.payload.data.reference, payload.data.reference);
    assert.equal(stored.payload.data.amount, 1240);
    assert.equal(stored.payload.data.email, undefined);
    assert.equal(stored.payload.data.notes, 'private note');
    assert.equal(stored.payload.headers, undefined);
    assert.equal(stored.payload.secret, undefined);
    assert.equal(stored.payload.tenantId, undefined);
    // The receiver used the scoped key for every FLXBL call.
    assert.equal(r.fake.state.lastAuth, `Bearer ${TEST_API_KEY}`);
    // 200 means the FLXBL write already happened: create call + no pending writes.
    assert.ok(r.fake.state.calls.some((c) => c.method === 'POST' && c.path === '/api/v1/dynamic/Event'));
  } finally {
    await r.close();
  }
});

test('raw-body proof: re-stringified JSON with the same values fails HMAC (401, no Event)', async () => {
  const r = await startReceiver();
  try {
    const payload = buildEventPayload();
    const raw = JSON.stringify(payload);
    const sig = signRawBody(raw);
    const pretty = JSON.stringify(payload, null, 2);
    const res = await postHook(r.base, pretty, { signature: sig });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'invalid_signature' });
    assert.equal(r.fake.state.events.length, 0);

    // Same semantic payload, compact but different key order -> different bytes -> 401.
    const reordered = Object.fromEntries(Object.entries(payload).reverse());
    const res2 = await postHook(r.base, JSON.stringify(reordered), { signature: sig });
    assert.equal(res2.status, 401);
    assert.equal(r.fake.state.events.length, 0);

    // Exact original bytes verify.
    const ok = await postHook(r.base, raw, { signature: sig });
    assert.equal(ok.status, 200);
    assert.equal(r.fake.state.events.length, 1);
    assert.equal(r.fake.state.events[0].bodySha256, sha256Hex(raw));
  } finally {
    await r.close();
  }
});

test('401 for missing/bad/unknown signature happens BEFORE JSON parse (same body, no oracle)', async () => {
  const r = await startReceiver();
  try {
    const invalidJson = '{not json at all';
    const validSig = signRawBody(invalidJson);

    // 1. malformed JSON + missing signature -> 401, not 400
    let res = await postHook(r.base, invalidJson, { signature: null });
    assert.equal(res.status, 401);
    let body = await res.json();
    assert.deepEqual(body, { error: 'invalid_signature' });

    // 2. malformed JSON + bad signature -> 401, not 400
    res = await postHook(r.base, invalidJson, { signature: 'deadbeef'.repeat(8) });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), body);

    // 3. malformed JSON + missing webhook id -> 401
    res = await postHook(r.base, invalidJson, { webhookId: null, signature: validSig });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), body);

    // 4. unknown webhook id -> same 401 shape (no enumeration oracle)
    res = await postHook(r.base, invalidJson, { webhookId: 'wh_unknown_id', signature: validSig });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), body);

    // 5. path traversal in webhook id -> 401, never reads outside the secrets dir
    res = await postHook(r.base, invalidJson, { webhookId: '../secrets', signature: validSig });
    assert.equal(res.status, 401);

    // 6. valid signature over malformed JSON is only now parsed -> 400
    res = await postHook(r.base, invalidJson, { signature: validSig });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'invalid_json' });

    // 7. signature computed with the wrong secret -> 401
    const good = JSON.stringify(buildEventPayload());
    res = await postHook(r.base, good, { signature: signRawBody(good, 'whsec_wrong_secret') });
    assert.equal(res.status, 401);

    // 8. signature of a different body -> 401
    res = await postHook(r.base, good, { signature: signRawBody(`${good} `) });
    assert.equal(res.status, 401);

    assert.equal(r.fake.state.events.length, 0, 'no Event was created by any rejected delivery');
    assert.equal(r.fake.state.calls.filter((c) => c.path === '/api/v1/dynamic/Event').length, 0, 'no FLXBL write attempted before auth');
    // Rejections are logged without the signature or raw body.
    const logText = JSON.stringify(r.logs);
    assert.ok(logText.includes('hook_rejected'));
    assert.ok(!logText.includes(validSig));
    assert.ok(!logText.includes(invalidJson));
  } finally {
    await r.close();
  }
});

test('signed but invalid payload -> 400 after verification; wrong tenant -> 400', async () => {
  const r = await startReceiver();
  try {
    const missing = JSON.stringify({ eventType: 'entity.created', timestamp: new Date().toISOString(), data: {} });
    let res = await postHook(r.base, missing, { signature: signRawBody(missing) });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'invalid_payload' });

    const badTs = JSON.stringify(buildEventPayload({ timestamp: 'not-a-date' }));
    res = await postHook(r.base, badTs, { signature: signRawBody(badTs) });
    assert.equal(res.status, 400);

    const otherTenant = JSON.stringify(buildEventPayload({ tenantId: 'some-other-tenant' }));
    res = await postHook(r.base, otherTenant, { signature: signRawBody(otherTenant) });
    assert.equal(res.status, 400);

    const notObject = JSON.stringify(['array']);
    res = await postHook(r.base, notObject, { signature: signRawBody(notObject) });
    assert.equal(res.status, 400);

    assert.equal(r.fake.state.events.length, 0);
  } finally {
    await r.close();
  }
});

test('413 when the raw body exceeds the cap (before auth and before parse); no Event', async () => {
  const r = await startReceiver({ maxBodyBytes: 1024 });
  try {
    const raw = JSON.stringify(buildEventPayload({ data: { notes: 'x'.repeat(4096) } }));
    assert.ok(Buffer.byteLength(raw) > 1024);
    const res = await postHook(r.base, raw, { signature: signRawBody(raw) });
    assert.equal(res.status, 413);
    assert.equal((await res.json()).error, 'payload_too_large');
    assert.equal(r.fake.state.events.length, 0);
    assert.equal(r.fake.state.calls.length, 0);

    // A small valid body still works.
    const small = JSON.stringify(buildEventPayload());
    assert.ok(Buffer.byteLength(small) <= 1024);
    const ok = await postHook(r.base, small, { signature: signRawBody(small) });
    assert.equal(ok.status, 200);
  } finally {
    await r.close();
  }
});

test('dedupe: same eventId increments seenCount and never creates a second Event; new eventId creates', async () => {
  const r = await startReceiver();
  try {
    const raw = JSON.stringify(buildEventPayload({ eventId: 'evt_dedupe_1' }));
    const sig = signRawBody(raw);

    const a = await postHook(r.base, raw, { signature: sig });
    assert.equal(a.status, 200);
    assert.deepEqual(await a.json(), { ok: true, eventId: 'evt_dedupe_1', duplicate: false, seenCount: 1 });

    const b = await postHook(r.base, raw, { signature: sig });
    assert.equal(b.status, 200);
    assert.deepEqual(await b.json(), { ok: true, eventId: 'evt_dedupe_1', duplicate: true, seenCount: 2 });

    const c = await postHook(r.base, raw, { signature: sig });
    assert.equal(c.status, 200);
    assert.deepEqual(await c.json(), { ok: true, eventId: 'evt_dedupe_1', duplicate: true, seenCount: 3 });

    assert.equal(r.fake.state.events.length, 1);
    assert.equal(r.fake.state.events[0].seenCount, 3);

    // Same payload bytes but a new eventId -> separate record.
    const raw2 = JSON.stringify(buildEventPayload({ eventId: 'evt_dedupe_2' }));
    const d = await postHook(r.base, raw2, { signature: signRawBody(raw2) });
    assert.equal(d.status, 200);
    assert.equal(r.fake.state.events.length, 2);
    assert.equal(r.fake.state.events[1].seenCount, 1);
  } finally {
    await r.close();
  }
});

test('concurrent duplicate deliveries are serialised: one Event, seenCount 2', async () => {
  const r = await startReceiver();
  try {
    const raw = JSON.stringify(buildEventPayload({ eventId: 'evt_concurrent_1' }));
    const sig = signRawBody(raw);
    const [a, b] = await Promise.all([
      postHook(r.base, raw, { signature: sig }),
      postHook(r.base, raw, { signature: sig }),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const bodies = [await a.json(), await b.json()];
    assert.deepEqual(bodies.map((x) => x.duplicate).sort(), [false, true]);
    assert.deepEqual(bodies.map((x) => x.seenCount).sort(), [1, 2]);
    assert.equal(r.fake.state.events.length, 1);
    assert.equal(r.fake.state.events[0].seenCount, 2);
  } finally {
    await r.close();
  }
});

test('500 on FLXBL write failure so FLXBL retries; retry succeeds; update failure on dedupe also 500s', async () => {
  const r = await startReceiver();
  try {
    const raw = JSON.stringify(buildEventPayload({ eventId: 'evt_retry_1' }));
    const sig = signRawBody(raw);

    r.fake.failNext('eventCreate');
    let res = await postHook(r.base, raw, { signature: sig });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'storage_failed', message: 'The event could not be stored; retry the delivery.' });
    assert.equal(r.fake.state.events.length, 0);

    res = await postHook(r.base, raw, { signature: sig });
    assert.equal(res.status, 200);
    assert.equal(r.fake.state.events.length, 1);

    // Duplicate path: update failure -> 500, seenCount unchanged, retry increments.
    r.fake.failNext('eventUpdate');
    res = await postHook(r.base, raw, { signature: sig });
    assert.equal(res.status, 500);
    assert.equal(r.fake.state.events[0].seenCount, 1);

    res = await postHook(r.base, raw, { signature: sig });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).seenCount, 2);

    // Query failure before create -> 500, nothing created.
    const raw2 = JSON.stringify(buildEventPayload({ eventId: 'evt_retry_2' }));
    r.fake.failNext('eventQuery');
    res = await postHook(r.base, raw2, { signature: signRawBody(raw2) });
    assert.equal(res.status, 500);
    assert.equal(r.fake.state.events.length, 1);
    // Logs never contain the raw payload or signature.
    const logText = JSON.stringify(r.logs);
    assert.ok(!logText.includes(sig));
    assert.ok(!logText.includes(raw));
  } finally {
    await r.close();
  }
});

test('unknown hook slug is 404; wrong method 404', async () => {
  const r = await startReceiver();
  try {
    const raw = JSON.stringify(buildEventPayload());
    const res = await postHook(r.base, raw, { slug: 'not-orders', signature: signRawBody(raw) });
    assert.equal(res.status, 404);
    const res2 = await fetch(`${r.base}/hookboard/hooks/orders`, { method: 'GET' });
    assert.equal(res2.status, 404);
    const res3 = await fetch(`${r.base}/hookboard/hooks/orders`, { method: 'PUT', body: raw });
    assert.equal(res3.status, 404);
    assert.equal(r.fake.state.events.length, 0);
    assert.equal(r.fake.state.calls.length, 0);
  } finally {
    await r.close();
  }
});

test('Send demo event: 202, server-generated fictional Order, request body ignored', async () => {
  const r = await startReceiver();
  try {
    const res = await postDemo(r.base, {
      ip: '203.0.113.9',
      body: JSON.stringify({
        reference: 'HACKED-REF',
        customer: 'Evil Corp',
        amount: 1,
        stage: 'cancelled',
        tenantId: 'some-other-tenant',
      }),
    });
    assert.equal(res.status, 202);
    const body = await res.json();
    assert.equal(body.queued, true);
    assert.match(body.reference, /^ORD-\d{6}-[0-9A-F]{4}$/);
    assert.notEqual(body.reference, 'HACKED-REF');
    assert.ok(['Meridian Supply', 'Solstice Labs', 'Northwind Traders', 'Harbor Point Retail', 'Cedar & Co.', 'Atlas Provisions'].includes(body.customer));
    assert.notEqual(body.customer, 'Evil Corp');
    assert.equal(typeof body.amount, 'number');
    assert.ok(body.amount > 0);
    assert.ok(['confirmed', 'fulfilled'].includes(body.stage));
    assert.equal(body.orderId, r.fake.state.orders[0].id);

    assert.equal(r.fake.state.orders.length, 1);
    const created = r.fake.state.orders[0];
    assert.equal(created.reference, body.reference);
    assert.equal(created.customer, body.customer);
    assert.equal(created.amount, body.amount);
    assert.equal(created.stage, body.stage);
    // The create call is a FLXBL Order create through the scoped key and carries only
    // the four server-generated fields (no client-supplied tenantId or other body fields).
    const orderCall = r.fake.state.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/dynamic/Order');
    assert.ok(orderCall);
    assert.deepEqual(Object.keys(orderCall.body).sort(), ['amount', 'customer', 'reference', 'stage']);
    assert.equal(orderCall.body.reference, body.reference);
    assert.equal(r.fake.state.lastAuth, `Bearer ${TEST_API_KEY}`);
  } finally {
    await r.close();
  }
});

test('Send demo event: per-IP burst/cooldown -> 429 + Retry-After; first X-Forwarded-For hop is the key; refills', async () => {
  const r = await startReceiver({ rateIpBurst: 2, rateIpIntervalMs: 10_000, rateGlobalBurst: 100, rateGlobalIntervalMs: 1000 });
  try {
    const a1 = await postDemo(r.base, { ip: '203.0.113.9, 10.0.0.1' });
    assert.equal(a1.status, 202);
    const a2 = await postDemo(r.base, { ip: '203.0.113.9, 10.0.0.1' });
    assert.equal(a2.status, 202);

    const a3 = await postDemo(r.base, { ip: '203.0.113.9, 10.0.0.1' });
    assert.equal(a3.status, 429);
    assert.equal(a3.headers.get('retry-after'), '10');
    const body3 = await a3.json();
    assert.equal(body3.error, 'rate_limited');
    assert.equal(body3.scope, 'ip');
    assert.equal(body3.retryAfter, 10);
    assert.equal(r.fake.state.orders.length, 2, 'a rate-limited request creates no Order');

    // A different first XFF hop has its own bucket (the second hop is ignored).
    const b1 = await postDemo(r.base, { ip: '198.51.100.20, 203.0.113.9' });
    assert.equal(b1.status, 202);
    assert.equal(r.fake.state.orders.length, 3);

    // Still limited for A at the same clock second.
    const a4 = await postDemo(r.base, { ip: '203.0.113.9' });
    assert.equal(a4.status, 429);

    // After the cooldown the same IP is allowed again.
    r.clock.t += 10_000;
    const a5 = await postDemo(r.base, { ip: '203.0.113.9' });
    assert.equal(a5.status, 202);
    assert.equal(r.fake.state.orders.length, 4);
    // Logs record the scope but no IP address.
    const logText = JSON.stringify(r.logs);
    assert.ok(logText.includes('rate_limited'));
    assert.ok(!logText.includes('203.0.113.9'));
  } finally {
    await r.close();
  }
});

test('Send demo event: global token bucket -> 429 scope global + Retry-After', async () => {
  const r = await startReceiver({ rateIpBurst: 10, rateIpIntervalMs: 10_000, rateGlobalBurst: 2, rateGlobalIntervalMs: 3000 });
  try {
    assert.equal((await postDemo(r.base, { ip: '203.0.113.1' })).status, 202);
    assert.equal((await postDemo(r.base, { ip: '203.0.113.2' })).status, 202);
    const blocked = await postDemo(r.base, { ip: '203.0.113.3' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '3');
    const body = await blocked.json();
    assert.equal(body.error, 'rate_limited');
    assert.equal(body.scope, 'global');
    assert.equal(body.retryAfter, 3);
    assert.equal(r.fake.state.orders.length, 2);

    r.clock.t += 3000;
    const allowed = await postDemo(r.base, { ip: '203.0.113.3' });
    assert.equal(allowed.status, 202);
    assert.equal(r.fake.state.orders.length, 3);
  } finally {
    await r.close();
  }
});

test('Send demo event: Order cap -> 429 demo_cap_reached + Retry-After, no extra Order', async () => {
  const r = await startReceiver({ orderCap: 2 });
  try {
    assert.equal((await postDemo(r.base, { ip: '203.0.113.1' })).status, 202);
    assert.equal((await postDemo(r.base, { ip: '203.0.113.2' })).status, 202);
    const capped = await postDemo(r.base, { ip: '203.0.113.3' });
    assert.equal(capped.status, 429);
    assert.equal(capped.headers.get('retry-after'), '300');
    const body = await capped.json();
    assert.equal(body.error, 'demo_cap_reached');
    assert.equal(body.retryAfter, 300);
    assert.equal(r.fake.state.orders.length, 2);
  } finally {
    await r.close();
  }
});

test('Send demo event: FLXBL failures -> 502, never a false 202', async () => {
  const r = await startReceiver();
  try {
    r.fake.failNext('orderCreate');
    let res = await postDemo(r.base, { ip: '203.0.113.1' });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error, 'upstream_unavailable');
    assert.equal(r.fake.state.orders.length, 0);

    r.fake.failNext('orderQuery');
    res = await postDemo(r.base, { ip: '203.0.113.2' });
    assert.equal(res.status, 502);
    assert.equal(r.fake.state.orders.length, 0);
  } finally {
    await r.close();
  }
});

test('feed: newest <=50, sanitised, sorted by receivedAt desc, pollMs 3000, no secrets', async () => {
  const r = await startReceiver();
  try {
    const baseT = Date.parse('2026-12-24T20:00:00.000Z');
    for (let i = 0; i < 55; i++) {
      r.fake.state.events.push({
        id: `node_event_${i}`,
        tenantId: TEST_TENANT_ID,
        eventId: `evt_feed_${i}`,
        eventType: 'entity.created',
        entityName: 'Order',
        entityId: `order_${i}`,
        occurredAt: new Date(baseT + i * 1000).toISOString(),
        receivedAt: new Date(baseT + i * 1000).toISOString(),
        bodySha256: 'b'.repeat(64),
        payload: {
          eventId: `evt_feed_${i}`,
          eventType: 'entity.created',
          tenantId: TEST_TENANT_ID,
          secret: 'TOP_SECRET_SHOULD_NOT_LEAK',
          data: { id: `order_${i}`, reference: `ORD-${i}`, customer: 'Meridian Supply', amount: i, stage: 'confirmed', email: 'hidden@example.com' },
        },
        source: 'event',
        seenCount: 1 + (i % 3),
      });
    }
    const res = await fetch(`${r.base}/hookboard/api/demo/feed`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.count, 50);
    assert.equal(body.events.length, 50);
    assert.equal(body.pollMs, 3000);
    assert.equal(body.events[0].eventId, 'evt_feed_54');
    assert.equal(body.events[49].eventId, 'evt_feed_5');
    for (const e of body.events) {
      assert.deepEqual(
        Object.keys(e).sort(),
        ['bodySha256', 'entityId', 'entityName', 'eventId', 'eventType', 'id', 'occurredAt', 'payload', 'receivedAt', 'seenCount', 'source'].sort(),
      );
      assert.equal(e.tenantId, undefined);
      assert.equal(e.payload.tenantId, undefined);
      assert.equal(e.payload.secret, undefined);
      assert.equal(e.payload.data.email, undefined);
      assert.equal(typeof e.seenCount, 'number');
      assert.equal(e.bodySha256.length, 64);
    }
    const text = JSON.stringify(body);
    assert.ok(!text.includes('TOP_SECRET_SHOULD_NOT_LEAK'));
    assert.ok(!text.includes('hidden@example.com'));
    assert.ok(!text.includes(TEST_TENANT_ID), 'feed does not expose the tenant id');
    // No query params are accepted for filtering/limit: the server always returns its own newest 50.
    const res2 = await fetch(`${r.base}/hookboard/api/demo/feed?limit=1000&tenant=other`);
    assert.equal(res2.status, 200);
    assert.equal((await res2.json()).events.length, 50);
  } finally {
    await r.close();
  }
});

test('feed: FLXBL failure -> 502 feed_unavailable', async () => {
  const r = await startReceiver();
  try {
    r.fake.failNext('eventQuery');
    const res = await fetch(`${r.base}/hookboard/api/demo/feed`);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'feed_unavailable', message: 'The demo tenant feed is temporarily unavailable.' });
  } finally {
    await r.close();
  }
});

test('demo mode off: demo BFF is 404 but the webhook receiver still works', async () => {
  const r = await startReceiver({ demoMode: false });
  try {
    assert.equal((await fetch(`${r.base}/hookboard/api/demo/health`)).status, 404);
    assert.equal((await fetch(`${r.base}/hookboard/api/demo/feed`)).status, 404);
    assert.equal((await postDemo(r.base, { ip: '203.0.113.1' })).status, 404);
    assert.equal(r.fake.state.calls.length, 0);

    const raw = JSON.stringify(buildEventPayload({ eventId: 'evt_demo_off' }));
    const res = await postHook(r.base, raw, { signature: signRawBody(raw) });
    assert.equal(res.status, 200);
    assert.equal(r.fake.state.events.length, 1);
  } finally {
    await r.close();
  }
});

test('no secret, API key, signature or raw payload leaks into responses or logs', async () => {
  const r = await startReceiver({ rateIpBurst: 3, rateIpIntervalMs: 60_000, rateGlobalBurst: 100 });
  try {
    const raw = JSON.stringify(buildEventPayload({ eventId: 'evt_leak_1', data: { reference: 'ORD-LEAKCHECK-1' } }));
    const sig = signRawBody(raw);
    const responses = [];
    responses.push(await postHook(r.base, raw, { signature: sig }));
    responses.push(await postHook(r.base, raw, { signature: sig }));
    responses.push(await postHook(r.base, raw, { signature: 'badbadbad' }));
    responses.push(await postHook(r.base, '{bad json', { signature: null }));
    responses.push(await postDemo(r.base, { ip: '203.0.113.5' }));
    responses.push(await postDemo(r.base, { ip: '203.0.113.5' }));
    responses.push(await postDemo(r.base, { ip: '203.0.113.5' }));
    responses.push(await postDemo(r.base, { ip: '203.0.113.5' })); // 429
    const responseText = (await Promise.all(responses.map((x) => x.text()))).join('\n');
    const logText = JSON.stringify(r.logs);
    for (const needle of [SECRET, TEST_API_KEY, sig, 'ORD-LEAKCHECK-1', 'authorization']) {
      assert.ok(!responseText.includes(needle), `response leaked ${needle.slice(0, 12)}…`);
      assert.ok(!logText.includes(needle), `logs leaked ${needle.slice(0, 12)}…`);
    }
    // Sanity: the expected 429 happened in this sequence.
    assert.equal(responses[7].status, 429);
    assert.ok(logText.includes('hook_accepted'));
    assert.ok(logText.includes('hook_rejected'));
    assert.ok(logText.includes('rate_limited'));
  } finally {
    await r.close();
  }
});

test('verifySignature + sanitizePayload helpers', () => {
  const raw = Buffer.from('{"b":1,"a":2}');
  const sig = signRawBody(raw);
  assert.equal(verifySignature(raw, sig, SECRET), true);
  assert.equal(verifySignature(raw, sig.toUpperCase(), SECRET), false, 'signatures are lowercase hex');
  assert.equal(verifySignature(raw, sig.slice(0, -1), SECRET), false);
  assert.equal(verifySignature(raw, '', SECRET), false);
  assert.equal(verifySignature(raw, undefined, SECRET), false);
  assert.equal(verifySignature(raw, sig, ''), false);
  assert.equal(verifySignature(raw, sig, 'wrong'), false);

  const clean = sanitizePayload({
    eventId: 'e',
    eventType: 'entity.created',
    timestamp: '2026-12-24T20:00:00.000Z',
    tenantId: 'tenant',
    headers: { authorization: 'x' },
    data: { id: 'n', reference: 'ORD-1', customer: 'Meridian Supply', amount: 12, stage: 'confirmed', email: 'a@b.c', nested: { x: 1 } },
    extra: 'drop',
  });
  assert.equal(clean.tenantId, undefined);
  assert.equal(clean.headers, undefined);
  assert.equal(clean.extra, undefined);
  assert.equal(clean.data.email, undefined);
  assert.equal(clean.data.nested, undefined);
  assert.deepEqual(clean.data, { id: 'n', reference: 'ORD-1', customer: 'Meridian Supply', amount: 12, stage: 'confirmed' });
});
