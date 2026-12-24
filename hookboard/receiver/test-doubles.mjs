/**
 * Test doubles for the Hookboard receiver: an in-memory fake of the small slice
 * of the FLXBL dynamic API the receiver uses, plus raw-body HMAC helpers.
 * No network, no database, no real credentials.
 */
import crypto from 'node:crypto';

export const TEST_API_KEY = 'flxbl_test_scoped_key_not_a_real_credential';
export const TEST_TENANT_ID = 'tenant-hookboard-test';
export const TEST_WEBHOOK_ID = 'wh_test_00000000-0000-4000-8000-000000000001';
export const TEST_WEBHOOK_SECRET = 'whsec_test_only_not_a_real_secret_0123456789abcdef';
export const TEST_WEBHOOK_SLUG = 'orders';

export function signRawBody(raw, secret = TEST_WEBHOOK_SECRET) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
  return crypto.createHmac('sha256', secret).update(buf).digest('hex');
}

export function sha256Hex(raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Build a realistic FLXBL entity.created payload. */
export function buildEventPayload(overrides = {}) {
  const id = overrides.eventId ?? `evt_test_${crypto.randomBytes(4).toString('hex')}`;
  return {
    eventId: id,
    eventType: 'entity.created',
    timestamp: overrides.timestamp ?? new Date().toISOString(),
    tenantId: overrides.tenantId ?? TEST_TENANT_ID,
    schemaName: 'Hookboard',
    entityName: 'Order',
    schemaVersion: '1.0.0',
    data: {
      id: overrides.entityId ?? `node_order_${crypto.randomBytes(3).toString('hex')}`,
      reference: 'ORD-TEST-0001',
      customer: 'Meridian Supply',
      amount: 1240,
      stage: 'confirmed',
      ...(overrides.data ?? {}),
    },
    ...(overrides.extra ?? {}),
  };
}

/**
 * Fake FLXBL dynamic API for the four routes the receiver calls. Returns a
 * fetch-compatible function plus the in-memory state and failure controls.
 *
 * Supported failure injection: fake.failNext('orderCreate' | 'orderQuery' |
 * 'eventCreate' | 'eventQuery' | 'eventUpdate').
 */
export function createFakeFlxbl({ apiKey = TEST_API_KEY, tenantId = TEST_TENANT_ID } = {}) {
  const state = {
    orders: [],
    events: [],
    calls: [],
    failures: {},
    seq: 0,
    lastAuth: null,
  };
  let clock = 1_700_000_000_000;
  const tick = () => new Date((clock += 1)).toISOString();

  function jsonResponse(status, body) {
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async function fetchImpl(url, init = {}) {
    const u = new URL(String(url));
    const method = (init.method || 'GET').toUpperCase();
    const p = u.pathname;
    const auth = init.headers?.Authorization ?? init.headers?.authorization ?? null;
    state.lastAuth = auth;
    const body = typeof init.body === 'string' && init.body ? JSON.parse(init.body) : undefined;
    state.calls.push({ method, path: p, body });

    if (auth !== `Bearer ${apiKey}`) {
      return jsonResponse(401, { statusCode: 401, error: 'Unauthorized' });
    }
    if (!p.startsWith('/api/v1/dynamic/')) return jsonResponse(404, { error: 'Not Found' });

    const entity = p.slice('/api/v1/dynamic/'.length);
    const failKey = (() => {
      if (entity === 'Order' && method === 'POST') return 'orderCreate';
      if (entity === 'Order/query' && method === 'POST') return 'orderQuery';
      if (entity === 'Event' && method === 'POST') return 'eventCreate';
      if (entity === 'Event/query' && method === 'POST') return 'eventQuery';
      if (entity.startsWith('Event/') && method === 'PATCH') return 'eventUpdate';
      return null;
    })();
    if (failKey && state.failures[failKey] > 0) {
      state.failures[failKey] -= 1;
      return jsonResponse(503, { statusCode: 503, error: 'Service Unavailable' });
    }

    if (entity === 'Order' && method === 'POST') {
      const record = {
        id: `node_order_${String(++state.seq).padStart(4, '0')}`,
        tenantId,
        entityType: 'Order',
        ...body,
      };
      state.orders.push(record);
      return jsonResponse(201, record);
    }

    if (entity === 'Order/query' && method === 'POST') {
      const limit = Number(body?.limit ?? 50);
      const total = state.orders.length;
      const data = state.orders.slice(0, Math.min(limit, 1000));
      return jsonResponse(200, body?.includeCount ? { data, totalCount: total } : { data });
    }

    if (entity === 'Event' && method === 'POST') {
      const record = {
        id: `node_event_${String(++state.seq).padStart(4, '0')}`,
        tenantId,
        entityType: 'Event',
        createdAt: tick(),
        updatedAt: tick(),
        ...body,
      };
      state.events.push(record);
      return jsonResponse(201, record);
    }

    if (entity === 'Event/query' && method === 'POST') {
      let data = state.events.slice();
      const where = body?.where;
      if (where && typeof where === 'object') {
        for (const [field, cond] of Object.entries(where)) {
          if (cond && typeof cond === 'object' && '$eq' in cond) {
            data = data.filter((e) => e[field] === cond.$eq);
          } else if (typeof cond === 'string' || typeof cond === 'number') {
            data = data.filter((e) => e[field] === cond);
          }
        }
      }
      if (body?.orderBy) {
        const field = body.orderBy;
        const dir = body.orderDirection === 'ASC' ? 1 : -1;
        data.sort((a, b) => (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0) * dir);
      }
      const total = data.length;
      const limit = Number(body?.limit ?? 50);
      data = data.slice(0, Math.min(limit, 1000));
      return jsonResponse(200, body?.includeCount ? { data, totalCount: total } : { data });
    }

    const patch = entity.match(/^Event\/([^/]+)$/);
    if (patch && method === 'PATCH') {
      const id = decodeURIComponent(patch[1]);
      const record = state.events.find((e) => e.id === id);
      if (!record) return jsonResponse(404, { statusCode: 404, error: 'Not Found' });
      Object.assign(record, body, { updatedAt: tick() });
      return jsonResponse(200, record);
    }

    return jsonResponse(404, { error: 'Not Found' });
  }

  return {
    state,
    fetchImpl,
    failNext(op, count = 1) {
      state.failures[op] = (state.failures[op] || 0) + count;
    },
  };
}
