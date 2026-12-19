import { createFlxblClient, type TypedFlxblClient } from '../flxbl/_generated';

const STORAGE_KEY = 'relaydesk.auth.v1';

export interface Me {
  id: string;
  email: string;
  tenantId: string;
  tenant?: { id: string; name: string; status?: string; plan?: string };
}

type Status = 'loading' | 'anonymous' | 'authenticated';

export const session = $state({
  status: 'loading' as Status,
  token: null as string | null,
  me: null as Me | null,
  notice: null as string | null,
});

let client: TypedFlxblClient | null = null;

/** Authenticated FLXBL client (JWT from the logged-in workspace user). */
export function getClient(): TypedFlxblClient {
  if (!client) {
    if (!session.token) throw new Error('Not signed in');
    client = createFlxblClient({
      instanceUrl: window.location.origin,
      accessToken: session.token,
      // @flxbl-dev/client 0.6.0 stores the fetch reference and invokes it as a
      // method (this.fetchFn(...)), which Chrome rejects with "Illegal invocation".
      // Wrapping it restores a valid Window receiver. See FINDINGS.md.
      fetch: (input, init) => globalThis.fetch(input, init),
    });
  }
  return client;
}

export function workspaceName(): string {
  return session.me?.tenant?.name ?? 'Workspace';
}

function persist(token: string | null) {
  try {
    if (token) localStorage.setItem(STORAGE_KEY, JSON.stringify({ token }));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable (private mode) — session stays in memory */
  }
}

function readStoredToken(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed.token === 'string' && parsed.token.length > 0 ? parsed.token : null;
  } catch {
    return null;
  }
}

function reset(notice: string | null = null) {
  client = null;
  session.token = null;
  session.me = null;
  session.notice = notice;
  session.status = 'anonymous';
  persist(null);
}

async function fetchMe(token: string): Promise<Me> {
  const res = await fetch('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = new Error(res.status === 401 ? 'Session expired' : `Session check failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as Me;
}

/** Validate a stored JWT via GET /api/v1/auth/me on reload. */
export async function bootstrap(): Promise<void> {
  const token = readStoredToken();
  if (!token) {
    session.status = 'anonymous';
    return;
  }
  session.status = 'loading';
  try {
    const me = await fetchMe(token);
    session.token = token;
    session.me = me;
    session.notice = null;
    session.status = 'authenticated';
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) reset('Your session has expired. Please sign in again.');
    else reset('Could not reach the RelayDesk API. Check that the FLXBL backend is running, then sign in.');
  }
}

/** Sign in with a workspace user against FLXBL, then validate the JWT with /auth/me. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const cleanEmail = email.trim();
  if (!cleanEmail) return 'Enter your work email.';
  if (!password) return 'Enter your password.';
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password }),
    });
  } catch {
    return 'Could not reach the FLXBL API. Check that the backend is running on port 3001.';
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON error */
  }
  if (!res.ok) {
    const msg = typeof body.message === 'string' ? body.message : 'Invalid email or password.';
    if (res.status === 429) return 'Too many sign-in attempts. Wait a moment and try again.';
    return res.status === 401 ? 'That email and password do not match a workspace account.' : msg;
  }
  const token = (body.access_token ?? body.accessToken ?? body.token) as string | undefined;
  if (!token) return 'The login response did not include an access token.';
  try {
    const me = await fetchMe(token);
    client = null;
    session.token = token;
    session.me = me;
    session.notice = null;
    session.status = 'authenticated';
    persist(token);
    return null;
  } catch {
    return 'Signed in, but the session could not be validated with /auth/me.';
  }
}

/** Explicit sign out / switch workspace. */
export function signOut(notice: string | null = null) {
  reset(notice);
}

/** Called when an authenticated API call returns 401. */
export function expireSession() {
  reset('Your session expired. Please sign in again.');
}
