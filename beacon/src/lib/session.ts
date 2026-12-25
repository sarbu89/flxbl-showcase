/**
 * Beacon session — a platform JWT from the published demo login, kept in
 * localStorage under `beacon.session.v1`.
 *
 * Auth is a platform session JWT only: it is sent as `Authorization: Bearer`
 * on REST calls and as the `connection_init` payload on the WebSocket (the SDK
 * reads it via `getStoredToken()` on every (re)connect). It is never placed in
 * a URL, never logged, and never baked into the bundle — only the published
 * demo login credentials from `provision.config.json` live in source.
 */
import { FlxblApiError, FlxblAuthError, FlxblValidationError } from '@sarbu89/client';

export const SESSION_STORAGE_KEY = 'beacon.session.v1';
export const AUTHOR_STORAGE_KEY = 'beacon.author.v1';

export interface Session {
  accessToken: string;
  userId: string;
  tenantId: string;
  tenantName: string;
  email: string;
}

export interface MeProfile {
  id: string;
  email: string;
  tenantId: string;
  tenant?: { id: string; name: string; status?: string | null } | null;
}

export class AuthRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthRequestError';
    this.status = status;
  }
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 200) };
  }
}

function serverMessage(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null;
  const m = (json as { message?: unknown }).message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m) && m.every((x) => typeof x === 'string')) return m.join(' · ');
  return null;
}

export async function loginRequest(
  email: string,
  password: string,
): Promise<{ accessToken: string; user?: { id?: string; email?: string } }> {
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
  } catch {
    throw new AuthRequestError("Can't reach the FLXBL API on this origin. Check your connection and try again.", 0);
  }
  const json = await parseBody(res);
  if (!res.ok) {
    if (res.status === 401) {
      throw new AuthRequestError('That email and password don’t match. Use the published demo login below.', 401);
    }
    if (res.status === 429) {
      throw new AuthRequestError('Too many sign-in attempts. Wait a minute, then try again.', 429);
    }
    throw new AuthRequestError(serverMessage(json) ?? `Sign-in failed (HTTP ${res.status}).`, res.status);
  }
  const token = (json as { access_token?: string } | null)?.access_token;
  if (!token) throw new AuthRequestError('The sign-in response did not include an access token.', 500);
  return { accessToken: token, user: (json as { user?: { id?: string; email?: string } }).user };
}

export async function fetchMe(accessToken: string): Promise<MeProfile> {
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
  } catch {
    throw new AuthRequestError("Can't reach the FLXBL API on this origin. Check your connection and try again.", 0);
  }
  const json = await parseBody(res);
  if (!res.ok) {
    throw new AuthRequestError(serverMessage(json) ?? `Session validation failed (HTTP ${res.status}).`, res.status);
  }
  return json as MeProfile;
}

export function sessionFromProfile(token: string, fallbackEmail: string, me: MeProfile): Session {
  return {
    accessToken: token,
    userId: me.id,
    tenantId: me.tenantId,
    tenantName: me.tenant?.name || 'Kestrel Systems — Live Ops',
    email: me.email || fallbackEmail,
  };
}

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.tenantId !== 'string' ||
      typeof parsed.userId !== 'string'
    ) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      userId: parsed.userId,
      tenantId: parsed.tenantId,
      tenantName: parsed.tenantName || 'Kestrel Systems — Live Ops',
      email: parsed.email || '',
    };
  } catch {
    return null;
  }
}

export function writeSession(session: Session): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* private mode/storage full — the in-memory session still works for this tab */
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Token source for the realtime SDK. Called on every (re)connect so a fresh
 * login after a 4401 is picked up without recreating the realtime client.
 */
export function getStoredToken(): string | null {
  return readSession()?.accessToken ?? null;
}

/** Read/write the "posting as" name remembered across reloads. */
export function readAuthor(): string {
  try {
    return localStorage.getItem(AUTHOR_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function writeAuthor(name: string): void {
  try {
    const clean = name.trim().slice(0, 60);
    if (clean) localStorage.setItem(AUTHOR_STORAGE_KEY, clean);
    else localStorage.removeItem(AUTHOR_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Turn any thrown value from the FLXBL SDK into useful, human copy. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof FlxblAuthError) {
    return 'Your session has expired. Sign in again to continue.';
  }
  if (err instanceof FlxblValidationError) {
    const detail = err.validationErrors?.map((v) => `${v.field}: ${v.message}`).join(' · ');
    return detail ? `${err.message} (${detail})` : err.message || 'Some fields are invalid.';
  }
  if (err instanceof FlxblApiError) {
    if (err.statusCode === 404) {
      return 'That record is no longer in this workspace. It may have been deleted from another tab.';
    }
    if (err.statusCode === 403) return 'Your account does not have permission to do that.';
    if (err.statusCode === 401) return 'Your session has expired. Sign in again to continue.';
    if (err.statusCode === 429) return 'Too many requests — wait a moment and try again.';
    const msg = err.message?.trim();
    if (msg && msg.length <= 240 && !/internal server error/i.test(msg)) return msg;
    return `The FLXBL API returned an error (HTTP ${err.statusCode}).`;
  }
  if (err instanceof AuthRequestError) return err.message;
  if (err instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(err.message)) {
      return "Can't reach the FLXBL API on this origin. Check your connection and try again.";
    }
    return err.message || fallback;
  }
  return fallback;
}

export function errorStatus(err: unknown): number | null {
  if (err instanceof FlxblApiError) return err.statusCode;
  if (err instanceof AuthRequestError) return err.status;
  return null;
}
