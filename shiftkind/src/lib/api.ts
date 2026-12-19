/** Thin auth HTTP helpers. Data-plane calls go through the generated FLXBL client. */

export interface ApiUser {
  id: string;
  email: string;
  tenantId: string;
}

export interface ApiTenant {
  id: string;
  name: string;
  slug?: string;
  status?: string;
}

export interface LoginResponse {
  access_token: string;
  user: ApiUser;
  tenant: ApiTenant;
}

export interface MeResponse {
  id: string;
  email: string;
  tenantId: string;
  tenant: ApiTenant & { name: string };
  role?: string;
  fullName?: string;
}

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function extractMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const msg = (payload as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg) && msg.length) return msg.map(String).join(' ');
    const err = (payload as { error?: unknown }).error;
    if (typeof err === 'string' && err.trim()) return err;
  }
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
    });
  } catch {
    throw new HttpError('We could not reach the FLXBL backend. Check that the local stack is running on port 3001.', 0);
  }
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const fallback = res.status === 429 ? 'The local FLXBL API is rate-limiting requests right now. Wait a moment and try again.' : `Request failed (${res.status})`;
    throw new HttpError(extractMessage(payload, fallback), res.status);
  }
  return payload as T;
}

export function loginRequest(email: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
}

export function meRequest(token: string): Promise<MeResponse> {
  return request<MeResponse>('/api/v1/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}
