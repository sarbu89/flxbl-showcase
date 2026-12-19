import { FlxblApiError, FlxblAuthError, FlxblValidationError } from '@flxbl-dev/client';
import { createFlxblClient, type TypedFlxblClient } from './_generated';

/**
 * The browser talks to FLXBL through the Vite same-origin proxy (`/api` → localhost:3001).
 * Only the signed-in user's JWT is ever held client-side; no API key is bundled.
 */
export function createClient(accessToken: string): TypedFlxblClient {
  return createFlxblClient({
    instanceUrl: window.location.origin,
    accessToken,
    // @flxbl-dev/client 0.6.0 calls the saved fetch reference unbound, which throws
    // "Illegal invocation" in browsers. Binding it to window fixes the call.
    fetch: (input, init) => window.fetch(input, init),
  });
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
    return { message: text.slice(0, 300) };
  }
}

function serverMessage(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null;
  const m = (json as { message?: unknown }).message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m) && m.every((x) => typeof x === 'string')) return m.join(' · ');
  return null;
}

export async function loginRequest(email: string, password: string): Promise<{ accessToken: string; user?: { id?: string; email?: string } }> {
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
  } catch {
    throw new AuthRequestError("Can't reach the FLXBL API. Check that the local stack is running on port 3001.", 0);
  }
  const json = await parseBody(res);
  if (!res.ok) {
    if (res.status === 401) throw new AuthRequestError('That email and password don’t match. Check the demo credentials below.', 401);
    if (res.status === 429) throw new AuthRequestError('Too many sign-in attempts. Wait a minute, then try again.', 429);
    throw new AuthRequestError(serverMessage(json) ?? `Sign-in failed (HTTP ${res.status}).`, res.status);
  }
  const token = (json as { access_token?: string })?.access_token;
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
    throw new AuthRequestError("Can't reach the FLXBL API. Check that the local stack is running on port 3001.", 0);
  }
  const json = await parseBody(res);
  if (!res.ok) {
    throw new AuthRequestError(serverMessage(json) ?? `Session validation failed (HTTP ${res.status}).`, res.status);
  }
  return json as MeProfile;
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
    if (err.statusCode === 404) return 'That record was not found in this workspace. It may belong to another tenant or have been removed.';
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
      return "Can't reach the FLXBL API. Check that the local stack is running on port 3001.";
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

export function isNotFound(err: unknown): boolean {
  return errorStatus(err) === 404;
}
