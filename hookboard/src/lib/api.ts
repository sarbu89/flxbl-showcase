/**
 * Same-origin client for the Hookboard BFF.
 *
 * The browser only ever calls `/hookboard/api/demo/*` on its own origin.
 * There are no credentials, tokens, API keys or `/api` control-plane calls here:
 * the receiver process holds the scoped FLXBL key server-side.
 */

export interface PayloadData {
  id?: string;
  reference?: string;
  customer?: string;
  amount?: number;
  stage?: string;
  notes?: string;
  test?: boolean;
  scheduled?: boolean;
}

export interface HookboardPayload {
  eventId?: string;
  eventType?: string;
  timestamp?: string;
  schemaName?: string;
  entityName?: string;
  entityId?: string;
  schemaVersion?: string;
  data?: PayloadData;
}

export interface HookboardEvent {
  id: string | null;
  eventId: string;
  eventType: string;
  entityName: string;
  entityId: string;
  occurredAt: string;
  receivedAt: string;
  source: string;
  seenCount: number;
  bodySha256: string;
  payload: HookboardPayload;
}

export interface FeedResponse {
  events: HookboardEvent[];
  count: number;
  pollMs: number;
  serverTime: string;
}

export interface DemoEventResponse {
  queued: boolean;
  orderId: string | null;
  reference: string;
  customer: string;
  amount: number;
  stage: string;
  message?: string;
}

export class DemoApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | null;
  readonly scope: string | null;

  constructor(message: string, status: number, code: string, retryAfter: number | null = null, scope: string | null = null) {
    super(message);
    this.name = 'DemoApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.scope = scope;
  }
}

const BASE = '/hookboard/api/demo';
const DEFAULT_TIMEOUT_MS = 8000;

export const DEFAULT_POLL_MS = 3000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const text = await res.text();
    if (!text) return null;
    const json: unknown = JSON.parse(text);
    return isRecord(json) ? json : null;
  } catch {
    return null;
  }
}

function failure(res: Response, json: Record<string, unknown> | null): DemoApiError {
  const code = typeof json?.error === 'string' ? json.error : `http_${res.status}`;
  const message =
    typeof json?.message === 'string' && json.message
      ? json.message
      : res.status === 429
        ? 'The demo is rate-limiting requests right now.'
        : res.status >= 500
          ? 'The demo service is having trouble reaching FLXBL.'
          : `The demo service returned HTTP ${res.status}.`;
  const headerRetry = Number(res.headers.get('Retry-After'));
  const jsonRetry = typeof json?.retryAfter === 'number' ? json.retryAfter : null;
  const retryAfter = Number.isFinite(headerRetry) && headerRetry > 0 ? headerRetry : jsonRetry;
  const scope = typeof json?.scope === 'string' ? json.scope : null;
  return new DemoApiError(message, res.status, code, retryAfter, scope);
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new DemoApiError('Could not reach the demo service. Check your connection and try again.', 0, 'network_error');
  }
  const json = await readJson(res);
  if (!res.ok) throw failure(res, json);
  return json as unknown as T;
}

export async function getHealth(signal?: AbortSignal): Promise<{ ok: boolean }> {
  const json = await getJson<{ ok?: boolean }>('/health', signal);
  return { ok: json.ok === true };
}

export async function getFeed(signal?: AbortSignal): Promise<FeedResponse> {
  const json = await getJson<FeedResponse>('/feed', signal);
  if (!Array.isArray(json.events)) {
    throw new DemoApiError('The feed response was not in the expected shape.', 500, 'bad_response');
  }
  return {
    events: json.events,
    count: typeof json.count === 'number' ? json.count : json.events.length,
    pollMs: typeof json.pollMs === 'number' && json.pollMs >= 1000 ? json.pollMs : DEFAULT_POLL_MS,
    serverTime: json.serverTime ?? new Date().toISOString(),
  };
}

/** Trigger one server-generated fictional Order. The request sends no body. */
export async function sendDemoEvent(): Promise<DemoEventResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS + 2000);
  let res: Response;
  try {
    res = await fetch(`${BASE}/event`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new DemoApiError('The demo service took too long to answer. Try again.', 0, 'timeout');
    }
    throw new DemoApiError('Could not reach the demo service. Check your connection and try again.', 0, 'network_error');
  } finally {
    window.clearTimeout(timer);
  }
  const json = await readJson(res);
  if (!res.ok) throw failure(res, json);
  if (json?.queued !== true || typeof json?.reference !== 'string') {
    throw new DemoApiError('The demo service returned an unexpected response.', 500, 'bad_response');
  }
  return {
    queued: true,
    orderId: typeof json.orderId === 'string' ? json.orderId : null,
    reference: json.reference,
    customer: typeof json.customer === 'string' ? json.customer : '',
    amount: typeof json.amount === 'number' ? json.amount : 0,
    stage: typeof json.stage === 'string' ? json.stage : '',
    message: typeof json.message === 'string' ? json.message : undefined,
  };
}
