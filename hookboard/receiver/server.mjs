#!/usr/bin/env node
/**
 * Hookboard receiver + BFF (Node 24 builtins only — zero runtime dependencies).
 *
 * One process does two jobs:
 *   1. Public webhook receiver:  POST /hookboard/hooks/<slug>
 *      - reads the exact raw body bytes (cap 256 KiB)
 *      - verifies X-Webhook-Signature = lowercase hex HMAC-SHA256 over those bytes
 *        with the secret for X-Webhook-Id, using a length check + timingSafeEqual
 *      - 401 on missing / bad / unknown before any JSON.parse
 *      - dedupes on eventId against the tenant's Event ledger (existing -> seenCount+1,
 *        else create Event) via the server-side scoped API key
 *      - 200 only after the FLXBL write succeeded; 500 on a write failure so FLXBL retries
 *   2. Public demo BFF (only when HOOKBOARD_DEMO_MODE=1):
 *      - GET  /hookboard/api/demo/health -> {ok:true}
 *      - GET  /hookboard/api/demo/feed   -> newest <=50 sanitised Events
 *      - POST /hookboard/api/demo/event  -> rate-limited server-generated fictional Order
 *      - anything else -> 404
 *
 * All credentials stay in this process: the scoped API key and the webhook signing
 * secrets (one file per webhook id in HOOKBOARD_SECRETS_DIR, mode 0600).
 * Request bodies, signatures, secrets and tokens are never logged.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const WEBHOOK_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_FEED_LIMIT = 50;
const PUBLIC_POLL_MS = 3000;

export const DEFAULTS = {
  demoMode: false,
  host: '0.0.0.0',
  port: 5196,
  apiBase: 'http://localhost:3001',
  demoTenantId: '',
  apiKey: '',
  secretsDir: '/run/secrets',
  webhookSlug: 'orders',
  orderCap: 200,
  rateIpBurst: 2,
  rateIpIntervalMs: 10_000,
  rateGlobalBurst: 5,
  rateGlobalIntervalMs: 3_000,
  maxBodyBytes: 256 * 1024,
  maxDemoBodyBytes: 16 * 1024,
  feedLimit: 50,
  apiTimeoutMs: 8_000,
  orderCapRetryAfterSec: 300,
};

/** Fictional customers and order templates used by the server-generated demo event. */
const DEMO_CUSTOMERS = [
  'Meridian Supply',
  'Solstice Labs',
  'Northwind Traders',
  'Harbor Point Retail',
  'Cedar & Co.',
  'Atlas Provisions',
];
const DEMO_AMOUNTS = [248, 415, 560, 740, 1240, 1850, 2120, 3200, 4980];
const DEMO_STAGES = ['confirmed', 'confirmed', 'confirmed', 'fulfilled'];

function envInt(env, name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${name} must be a non-negative number`);
  }
  return Math.floor(n);
}

/** Build receiver config from environment variables (server-side only). */
export function loadConfig(env = process.env) {
  const demoModeRaw = String(env.HOOKBOARD_DEMO_MODE ?? '').toLowerCase();
  const config = {
    ...DEFAULTS,
    demoMode: demoModeRaw === '1' || demoModeRaw === 'true',
    host: env.HOOKBOARD_HOST || DEFAULTS.host,
    port: envInt(env, 'HOOKBOARD_PORT', DEFAULTS.port),
    apiBase: String(env.HOOKBOARD_API_BASE || DEFAULTS.apiBase).replace(/\/+$/, ''),
    demoTenantId: String(env.HOOKBOARD_DEMO_TENANT_ID || ''),
    apiKey: String(env.HOOKBOARD_API_KEY || ''),
    secretsDir: env.HOOKBOARD_SECRETS_DIR || DEFAULTS.secretsDir,
    webhookSlug: env.HOOKBOARD_WEBHOOK_SLUG || DEFAULTS.webhookSlug,
    orderCap: envInt(env, 'HOOKBOARD_ORDER_CAP', DEFAULTS.orderCap),
    rateIpBurst: envInt(env, 'HOOKBOARD_RATE_IP_BURST', DEFAULTS.rateIpBurst),
    rateIpIntervalMs: envInt(env, 'HOOKBOARD_RATE_IP_INTERVAL_MS', DEFAULTS.rateIpIntervalMs),
    rateGlobalBurst: envInt(env, 'HOOKBOARD_RATE_GLOBAL_BURST', DEFAULTS.rateGlobalBurst),
    rateGlobalIntervalMs: envInt(env, 'HOOKBOARD_RATE_GLOBAL_INTERVAL_MS', DEFAULTS.rateGlobalIntervalMs),
    maxBodyBytes: envInt(env, 'HOOKBOARD_MAX_BODY_BYTES', DEFAULTS.maxBodyBytes),
    feedLimit: Math.min(MAX_FEED_LIMIT, Math.max(1, envInt(env, 'HOOKBOARD_FEED_LIMIT', DEFAULTS.feedLimit))),
    apiTimeoutMs: envInt(env, 'HOOKBOARD_API_TIMEOUT_MS', DEFAULTS.apiTimeoutMs),
    orderCapRetryAfterSec: envInt(env, 'HOOKBOARD_ORDER_RETRY_AFTER_SEC', DEFAULTS.orderCapRetryAfterSec),
  };
  validateConfig(config);
  return config;
}

/** Validate the minimal server contract; error messages never include secret values. */
export function validateConfig(config) {
  if (!config.demoTenantId || typeof config.demoTenantId !== 'string' || config.demoTenantId.length > 64) {
    throw new Error('HOOKBOARD_DEMO_TENANT_ID is required');
  }
  if (!config.apiKey || typeof config.apiKey !== 'string') {
    throw new Error('HOOKBOARD_API_KEY is required (scoped data-plane key, server-side only)');
  }
  if (!SLUG_RE.test(config.webhookSlug)) {
    throw new Error('HOOKBOARD_WEBHOOK_SLUG must match [a-z0-9][a-z0-9-]{0,39}');
  }
  if (!config.secretsDir || typeof config.secretsDir !== 'string') {
    throw new Error('HOOKBOARD_SECRETS_DIR is required');
  }
  if (config.port < 0 || config.port > 65535) throw new Error('HOOKBOARD_PORT must be 0-65535');
  return config;
}

/* -------------------------------------------------------------------------- */
/* Rate limiting: in-memory token buckets (demo-grade; reset on restart)      */
/* -------------------------------------------------------------------------- */

function createBucket(capacity, intervalMs, now) {
  const cap = Math.max(1, capacity);
  const interval = Math.max(1, intervalMs);
  let tokens = cap;
  let last = now();
  return {
    take() {
      const t = now();
      const elapsed = Math.max(0, t - last);
      if (elapsed >= interval) {
        const add = Math.floor(elapsed / interval);
        tokens = Math.min(cap, tokens + add);
        last += add * interval;
      }
      if (tokens >= 1) {
        tokens -= 1;
        return { ok: true };
      }
      return { ok: false, retryAfterMs: Math.max(1, Math.ceil(interval - (t - last))) };
    },
    get tokens() {
      return tokens;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Sanitisation + helpers                                                     */
/* -------------------------------------------------------------------------- */

function cleanString(value, max = 200) {
  if (typeof value !== 'string') return undefined;
  // Strip control characters and clamp; used for public payload summaries only.
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
}

function cleanScalar(value) {
  if (typeof value === 'string') return cleanString(value, 240);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value;
  return undefined;
}

const PAYLOAD_TOP_KEYS = ['eventId', 'eventType', 'timestamp', 'schemaName', 'entityName', 'entityId', 'schemaVersion'];
const PAYLOAD_DATA_KEYS = ['id', 'reference', 'customer', 'amount', 'stage', 'notes', 'test', 'scheduled'];

/**
 * Whitelist the documented webhook payload fields. Drops tenantId, headers, webhook ids
 * and any unexpected field before it is stored in FLXBL or returned by the public feed.
 */
export function sanitizePayload(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const out = {};
  for (const key of PAYLOAD_TOP_KEYS) {
    const v = cleanScalar(src[key]);
    if (v !== undefined) out[key] = v;
  }
  const data = src.data && typeof src.data === 'object' && !Array.isArray(src.data) ? src.data : {};
  const cleanData = {};
  for (const key of PAYLOAD_DATA_KEYS) {
    const v = cleanScalar(data[key]);
    if (v !== undefined) cleanData[key] = v;
  }
  out.data = cleanData;
  return out;
}

function headerString(value) {
  return typeof value === 'string' ? value : '';
}

function isoOrNull(value) {
  if (typeof value !== 'string') return null;
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Constant-time check of a lowercase hex HMAC-SHA256 signature over raw bytes. */
export function verifySignature(raw, signatureHeader, secret) {
  if (typeof signatureHeader !== 'string' || !signatureHeader || typeof secret !== 'string' || !secret) return false;
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'), 'utf8');
  const provided = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expected.length !== provided.length) return false;
  try {
    return crypto.timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

/**
 * Read the request body into one Buffer, refusing anything over maxBytes.
 * Never parses or logs the bytes. Resolves {tooLarge:true} as soon as the cap is exceeded;
 * the caller responds 413 (and closes the connection).
 */
function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      req.resume();
      resolve({ tooLarge: true });
      return;
    }
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        chunks.length = 0;
        finish({ tooLarge: true });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish({ raw: Buffer.concat(chunks) }));
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    req.on('aborted', () => finish({ raw: Buffer.alloc(0) }));
  });
}

/* -------------------------------------------------------------------------- */
/* Receiver                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Create a receiver instance without listening.
 *
 * @param {object} [options]
 * @param {object} [options.config] partial camelCase config (see DEFAULTS)
 * @param {Function} [options.fetchImpl] injectable fetch (tests use a fake FLXBL)
 * @param {Function} [options.now] injectable clock in ms
 * @param {Function} [options.log] structured log sink: (entry) => void
 */
export function createReceiver(options = {}) {
  const config = { ...DEFAULTS, ...(options.config || {}) };
  config.feedLimit = Math.min(MAX_FEED_LIMIT, Math.max(1, config.feedLimit ?? DEFAULTS.feedLimit));
  config.apiBase = String(config.apiBase || DEFAULTS.apiBase).replace(/\/+$/, '');
  validateConfig(config);

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? ((entry) => process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`));

  const globalBucket = createBucket(config.rateGlobalBurst, config.rateGlobalIntervalMs, now);
  const ipBuckets = new Map(); // ip -> { bucket, lastSeen }
  const exclusiveChain = { p: Promise.resolve() };

  /** Serialise mutations inside this process so dedupe and the Order cap are race-free here. */
  function exclusive(fn) {
    const run = exclusiveChain.p.then(fn, fn);
    exclusiveChain.p = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /* ---------- FLXBL data-plane calls (scoped API key; never logged) ---------- */

  async function flxbl(method, pathname, body) {
    let res;
    try {
      res = await fetchImpl(`${config.apiBase}${pathname}`, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(config.apiTimeoutMs),
      });
    } catch (err) {
      const e = new Error(`FLXBL request failed (${method} ${pathname}): ${err?.name || 'network error'}`);
      e.code = 'FLXBL_NETWORK';
      throw e;
    }
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!res.ok) {
      const e = new Error(`FLXBL ${method} ${pathname} returned HTTP ${res.status}`);
      e.code = 'FLXBL_HTTP';
      e.status = res.status;
      throw e;
    }
    return json;
  }

  async function queryEventByEventId(eventId) {
    const json = await flxbl('POST', '/api/v1/dynamic/Event/query', {
      where: { eventId: { $eq: eventId } },
      limit: 1,
    });
    const items = Array.isArray(json?.data) ? json.data : [];
    return items[0] ?? null;
  }

  async function countOrders() {
    const json = await flxbl('POST', '/api/v1/dynamic/Order/query', { limit: 1, includeCount: true });
    const total = json?.totalCount;
    if (typeof total === 'number' && Number.isFinite(total)) return total;
    return Array.isArray(json?.data) ? json.data.length : 0;
  }

  async function readFeed() {
    const json = await flxbl('POST', '/api/v1/dynamic/Event/query', {
      limit: config.feedLimit,
      orderBy: 'receivedAt',
      orderDirection: 'DESC',
    });
    const items = Array.isArray(json?.data) ? json.data : [];
    return items
      .map((e) => sanitizeEvent(e))
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
      .slice(0, config.feedLimit);
  }

  function sanitizeEvent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const eventId = cleanString(raw.eventId, 200);
    if (!eventId) return null;
    const occurredAt = isoOrNull(raw.occurredAt);
    const receivedAt = isoOrNull(raw.receivedAt);
    if (!occurredAt || !receivedAt) return null;
    const source = ['event', 'test', 'replay'].includes(raw.source) ? raw.source : 'event';
    const seenCount = Number.isFinite(Number(raw.seenCount)) ? Math.max(0, Math.floor(Number(raw.seenCount))) : 0;
    return {
      id: cleanString(raw.id, 120) || null,
      eventId,
      eventType: cleanString(raw.eventType, 80) || 'unknown',
      entityName: cleanString(raw.entityName, 80) || '',
      entityId: cleanString(raw.entityId, 120) || '',
      occurredAt,
      receivedAt,
      source,
      seenCount,
      bodySha256: cleanString(raw.bodySha256, 64) || '',
      payload: sanitizePayload(raw.payload),
    };
  }

  /* ---------- Rate limiting ---------- */

  function clientIp(req) {
    // Caddy sets X-Forwarded-For to the client address; trust only the FIRST hop.
    // Locally the receiver should be bound to loopback so this cannot be spoofed.
    const xff = headerString(req.headers['x-forwarded-for']);
    let ip = xff ? xff.split(',')[0].trim() : '';
    if (!ip) ip = req.socket?.remoteAddress || 'unknown';
    return ip.slice(0, 64) || 'unknown';
  }

  function takeIpToken(ip) {
    const t = now();
    let entry = ipBuckets.get(ip);
    if (!entry) {
      entry = { bucket: createBucket(config.rateIpBurst, config.rateIpIntervalMs, now), lastSeen: t };
      ipBuckets.set(ip, entry);
    }
    entry.lastSeen = t;
    if (ipBuckets.size > 2000) {
      const cutoff = t - 15 * 60 * 1000;
      for (const [key, value] of ipBuckets) {
        if (value.lastSeen < cutoff) ipBuckets.delete(key);
      }
      if (ipBuckets.size > 5000) ipBuckets.clear();
    }
    return entry.bucket.take();
  }

  /* ---------- HTTP helpers ---------- */

  function sendJson(res, status, body, extraHeaders = {}) {
    if (res.writableEnded) return;
    const buf = Buffer.from(JSON.stringify(body));
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...extraHeaders,
    });
    res.end(buf);
  }

  function sendError(res, status, error, extra = {}, extraHeaders = {}) {
    sendJson(res, status, { error, ...extra }, extraHeaders);
  }

  /* ---------- Route: GET health ---------- */

  function handleHealth(res) {
    sendJson(res, 200, { ok: true });
  }

  /* ---------- Route: GET /hookboard/api/demo/feed ---------- */

  async function handleFeed(res) {
    try {
      const events = await readFeed();
      sendJson(res, 200, {
        events,
        count: events.length,
        pollMs: PUBLIC_POLL_MS,
        serverTime: new Date(now()).toISOString(),
      });
    } catch (err) {
      log({ level: 'error', event: 'feed_failed', name: err?.name || 'Error', code: err?.code || null });
      sendError(res, 502, 'feed_unavailable', { message: 'The demo tenant feed is temporarily unavailable.' });
    }
  }

  /* ---------- Route: POST /hookboard/api/demo/event ---------- */

  function pickDemoOrder() {
    const t = now();
    const date = new Date(t);
    const y = String(date.getUTCFullYear()).slice(-2);
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const pick = (arr, offset = 0) => arr[(Math.floor(t / 1000) + offset) % arr.length];
    return {
      reference: `ORD-${y}${m}${d}-${suffix}`,
      customer: pick(DEMO_CUSTOMERS, 0),
      amount: pick(DEMO_AMOUNTS, 3),
      stage: pick(DEMO_STAGES, 1),
    };
  }

  async function handleDemoEvent(req, res) {
    // No request body is trusted. Drain and discard a small bounded body (forwarded JSON or empty).
    try {
      const body = await readRawBody(req, config.maxDemoBodyBytes);
      if (body.tooLarge) {
        sendError(res, 413, 'payload_too_large', { message: 'The demo event endpoint does not accept a body.' }, { Connection: 'close' });
        return;
      }
    } catch {
      sendError(res, 400, 'bad_request');
      return;
    }

    const ip = clientIp(req);
    const ipLimit = takeIpToken(ip);
    if (!ipLimit.ok) {
      const retryAfter = Math.max(1, Math.ceil(ipLimit.retryAfterMs / 1000));
      log({ level: 'warn', event: 'rate_limited', scope: 'ip' });
      sendError(res, 429, 'rate_limited', { scope: 'ip', retryAfter, message: 'You are sending demo events too quickly.' }, { 'Retry-After': String(retryAfter) });
      return;
    }
    const globalLimit = globalBucket.take();
    if (!globalLimit.ok) {
      const retryAfter = Math.max(1, Math.ceil(globalLimit.retryAfterMs / 1000));
      log({ level: 'warn', event: 'rate_limited', scope: 'global' });
      sendError(res, 429, 'rate_limited', { scope: 'global', retryAfter, message: 'The shared demo is busy right now.' }, { 'Retry-After': String(retryAfter) });
      return;
    }

    try {
      const result = await exclusive(async () => {
        const orders = await countOrders();
        if (orders >= config.orderCap) {
          return { capped: true };
        }
        const order = pickDemoOrder();
        const created = await flxbl('POST', '/api/v1/dynamic/Order', order);
        return { created, order };
      });
      if (result.capped) {
        const retryAfter = Math.max(1, config.orderCapRetryAfterSec);
        log({ level: 'warn', event: 'demo_cap_reached' });
        sendError(res, 429, 'demo_cap_reached', { retryAfter, message: 'The demo order cap has been reached for now.' }, { 'Retry-After': String(retryAfter) });
        return;
      }
      const orderId = result.created?.id ?? null;
      const reference = result.created?.reference ?? result.order.reference;
      log({ level: 'info', event: 'order_queued', orderId, reference });
      sendJson(res, 202, {
        queued: true,
        orderId,
        reference,
        customer: result.order.customer,
        amount: result.order.amount,
        stage: result.order.stage,
        message: 'Demo order created. FLXBL will sign and deliver entity.created shortly.',
      });
    } catch (err) {
      log({ level: 'error', event: 'order_create_failed', name: err?.name || 'Error', code: err?.code || null, status: err?.status || null });
      sendError(res, 502, 'upstream_unavailable', { message: 'FLXBL did not accept the demo order. Try again shortly.' }, { 'Retry-After': '5' });
    }
  }

  /* ---------- Route: POST /hookboard/hooks/<slug> ---------- */

  function readWebhookSecret(webhookId) {
    if (!WEBHOOK_ID_RE.test(webhookId)) return null;
    if (!config.secretsDir) return null;
    try {
      const dir = path.resolve(config.secretsDir);
      const resolved = path.resolve(dir, webhookId);
      if (path.dirname(resolved) !== dir) return null;
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) return null;
      const secret = fs.readFileSync(resolved, 'utf8').trim();
      return secret || null;
    } catch {
      return null;
    }
  }

  function validateHookPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, reason: 'not_object' };
    const eventId = payload.eventId;
    const eventType = payload.eventType;
    if (typeof eventId !== 'string' || eventId.length < 1 || eventId.length > 200) return { ok: false, reason: 'eventId' };
    if (typeof eventType !== 'string' || eventType.length < 1 || eventType.length > 80) return { ok: false, reason: 'eventType' };
    const timestamp = isoOrNull(payload.timestamp);
    if (!timestamp) return { ok: false, reason: 'timestamp' };
    if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) return { ok: false, reason: 'data' };
    if (payload.tenantId !== undefined && payload.tenantId !== config.demoTenantId) {
      return { ok: false, reason: 'tenant_mismatch' };
    }
    return { ok: true, eventId, eventType, timestamp };
  }

  async function handleHook(req, res, slug) {
    if (slug !== config.webhookSlug) {
      sendError(res, 404, 'not_found');
      return;
    }

    let body;
    try {
      body = await readRawBody(req, config.maxBodyBytes);
    } catch {
      sendError(res, 400, 'bad_request');
      return;
    }
    if (body.tooLarge) {
      log({ level: 'warn', event: 'hook_rejected', reason: 'payload_too_large' });
      sendError(res, 413, 'payload_too_large', { message: 'Webhook body exceeds the configured limit.' }, { Connection: 'close' });
      return;
    }
    const raw = body.raw;

    // ---- Authenticate the raw bytes BEFORE parsing anything ----
    const webhookId = headerString(req.headers['x-webhook-id']).trim();
    const signature = headerString(req.headers['x-webhook-signature']);
    const secret = readWebhookSecret(webhookId);
    if (!secret) {
      log({ level: 'warn', event: 'hook_rejected', reason: 'unknown_webhook' });
      sendError(res, 401, 'invalid_signature');
      return;
    }
    if (!verifySignature(raw, signature, secret)) {
      log({ level: 'warn', event: 'hook_rejected', reason: 'bad_signature' });
      sendError(res, 401, 'invalid_signature');
      return;
    }

    // ---- Only now is it safe to parse ----
    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      log({ level: 'warn', event: 'hook_rejected', reason: 'invalid_json' });
      sendError(res, 400, 'invalid_json');
      return;
    }
    const valid = validateHookPayload(payload);
    if (!valid.ok) {
      log({ level: 'warn', event: 'hook_rejected', reason: valid.reason });
      sendError(res, 400, 'invalid_payload');
      return;
    }

    const eventId = valid.eventId;
    const eventType = valid.eventType;
    const data = payload.data;
    const entityName = cleanString(payload.entityName, 80) || '';
    const entityId = cleanString(typeof data.id === 'string' ? data.id : payload.entityId, 120) || '';
    const bodySha256 = sha256Hex(raw);
    const source = eventType === 'webhook.test' ? 'test' : 'event';
    const occurredAt = valid.timestamp;

    try {
      const outcome = await exclusive(async () => {
        const existing = await queryEventByEventId(eventId);
        if (existing && existing.id) {
          const nextSeen = (Number(existing.seenCount) || 0) + 1;
          await flxbl('PATCH', `/api/v1/dynamic/Event/${encodeURIComponent(existing.id)}`, { seenCount: nextSeen });
          return { duplicate: true, seenCount: nextSeen };
        }
        const record = {
          eventId,
          eventType,
          entityName,
          ...(entityId ? { entityId } : {}),
          occurredAt,
          receivedAt: new Date(now()).toISOString(),
          bodySha256,
          payload: sanitizePayload(payload),
          source,
          seenCount: 1,
        };
        const created = await flxbl('POST', '/api/v1/dynamic/Event', record);
        return { duplicate: false, seenCount: 1, id: created?.id ?? null };
      });

      if (outcome.duplicate) {
        log({ level: 'info', event: 'hook_duplicate', eventId, eventType, seenCount: outcome.seenCount });
      } else {
        log({ level: 'info', event: 'hook_accepted', eventId, eventType, seenCount: 1 });
      }
      sendJson(res, 200, {
        ok: true,
        eventId,
        duplicate: outcome.duplicate,
        seenCount: outcome.seenCount,
      });
    } catch (err) {
      // 500 -> FLXBL retries the delivery (1 initial + 2 retries, 2s / 4s).
      log({ level: 'error', event: 'hook_storage_failed', eventId, name: err?.name || 'Error', code: err?.code || null, status: err?.status || null });
      sendError(res, 500, 'storage_failed', { message: 'The event could not be stored; retry the delivery.' });
    }
  }

  /* ---------- Router ---------- */

  async function handle(req, res) {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://receiver.local');
    const pathname = url.pathname;

    try {
      if (method === 'GET' && pathname === '/healthz') return handleHealth(res);

      if (pathname.startsWith('/hookboard/hooks/')) {
        if (method !== 'POST') return sendError(res, 404, 'not_found');
        const rawSlug = pathname.slice('/hookboard/hooks/'.length);
        if (!rawSlug || rawSlug.includes('/')) return sendError(res, 404, 'not_found');
        let slug;
        try {
          slug = decodeURIComponent(rawSlug);
        } catch {
          return sendError(res, 404, 'not_found');
        }
        return await handleHook(req, res, slug);
      }

      if (pathname.startsWith('/hookboard/api/demo/')) {
        if (!config.demoMode) return sendError(res, 404, 'not_found');
        if (method === 'GET' && pathname === '/hookboard/api/demo/health') return handleHealth(res);
        if (method === 'GET' && pathname === '/hookboard/api/demo/feed') return await handleFeed(res);
        if (method === 'POST' && pathname === '/hookboard/api/demo/event') return await handleDemoEvent(req, res);
        return sendError(res, 404, 'not_found');
      }

      // Every other route: 404, no detail. No CORS headers, no /api control-plane proxy.
      sendError(res, 404, 'not_found');
    } catch (err) {
      log({ level: 'error', event: 'unhandled_error', name: err?.name || 'Error' });
      if (!res.headersSent) sendError(res, 500, 'internal_error');
      else if (!res.writableEnded) res.end();
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) sendError(res, 500, 'internal_error');
      else if (!res.writableEnded) res.end();
    });
  });
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.on('clientError', (_err, socket) => {
    if (!socket.destroyed) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  });

  return { server, config, state: { ipBuckets, globalBucket } };
}

/* -------------------------------------------------------------------------- */
/* CLI entrypoint                                                             */
/* -------------------------------------------------------------------------- */

function main() {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (err) {
    process.stderr.write(`${JSON.stringify({ level: 'fatal', event: 'config_invalid', message: err.message })}\n`);
    process.exit(1);
  }

  let secretsDirOk = false;
  try {
    secretsDirOk = fs.statSync(config.secretsDir).isDirectory();
  } catch {
    secretsDirOk = false;
  }

  const logger = (entry) => process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
  const { server } = createReceiver({ config, log: logger });

  server.on('error', (err) => {
    logger({ level: 'fatal', event: 'listen_failed', name: err?.name || 'Error', code: err?.code || null });
    process.exit(1);
  });

  server.listen(config.port, config.host, () => {
    logger({
      level: 'info',
      event: 'listening',
      host: config.host,
      port: config.port,
      demoMode: config.demoMode,
      secretsDirPresent: secretsDirOk,
      webhookSlug: config.webhookSlug,
    });
    if (!secretsDirOk) {
      logger({ level: 'warn', event: 'secrets_dir_missing' });
    }
  });

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger({ level: 'info', event: 'shutdown', signal });
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
