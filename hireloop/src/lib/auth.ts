export interface DemoAccount {
  key: string;
  tenantName: string;
  email: string;
  userName: string;
  role: string;
  focus: string;
  monogram: string;
}

/**
 * Both demo tenant accounts are surfaced on the sign-in screen.
 * These are demo workspace logins (no API keys); the browser only ever holds
 * the short-lived JWT returned by POST /api/v1/auth/login.
 */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: 'talentbridge',
    tenantName: 'TalentBridge Search',
    email: 'hireloop.talentbridge@example.com',
    userName: 'Alex Morgan',
    role: 'Managing Partner',
    focus: 'Fintech, SaaS, health & climate search',
    monogram: 'TB',
  },
  {
    key: 'northstar',
    tenantName: 'Northstar People',
    email: 'hireloop.northstar@example.com',
    userName: 'Riley Chen',
    role: 'Talent Director',
    focus: 'Climate, education, health & civic teams',
    monogram: 'NP',
  },
];

export const DEMO_PASSWORD = 'DemoPass2026!';

export interface Session {
  accessToken: string;
  email: string;
  userId: string;
  tenantId: string;
  tenantName: string;
  userName: string;
  signedInAt: string;
}

const SESSION_KEY = 'hireloop.session.v1';

export function demoAccountForEmail(email: string | undefined | null): DemoAccount | undefined {
  if (!email) return undefined;
  return DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.toLowerCase());
}

export function userNameForEmail(email: string): string {
  return demoAccountForEmail(email)?.userName || email.split('@')[0];
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

export function readStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (!parsed.accessToken || !parsed.tenantId || !parsed.email) return null;
    return parsed as Session;
  } catch {
    return null;
  }
}

export function writeStoredSession(session: Session): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* private mode / storage disabled — session stays in memory */
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* no-op */
  }
}

interface MeResponse {
  id?: string;
  userId?: string;
  email?: string;
  tenantId?: string;
  tenant?: { id?: string; name?: string };
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function errorText(json: Record<string, unknown>): string {
  const msg = json.message;
  if (Array.isArray(msg)) return msg.map(String).join('. ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return '';
}

async function fetchMe(accessToken: string): Promise<MeResponse> {
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
  } catch {
    throw new AuthError("Couldn't reach the FLXBL API. Check that the local stack is running.", 0);
  }
  if (res.status === 401 || res.status === 403) {
    throw new AuthError('Your session has expired. Please sign in again.', res.status);
  }
  if (!res.ok) {
    const json = await readJson(res);
    throw new AuthError(errorText(json) || `Sign-in check failed (${res.status}).`, res.status);
  }
  return (await readJson(res)) as MeResponse;
}

function sessionFromMe(accessToken: string, me: MeResponse, fallbackEmail: string): Session {
  const email = me.email || fallbackEmail;
  const tenantId = me.tenantId || me.tenant?.id || '';
  const tenantName = me.tenant?.name || demoAccountForEmail(email)?.tenantName || 'Workspace';
  if (!tenantId) throw new AuthError('This account is not attached to a workspace.', 0);
  return {
    accessToken,
    email,
    userId: me.id || me.userId || '',
    tenantId,
    tenantName,
    userName: userNameForEmail(email),
    signedInAt: new Date().toISOString(),
  };
}

/** Real login: POST /api/v1/auth/login, then resolve the workspace via /api/v1/auth/me. */
export async function signIn(email: string, password: string): Promise<Session> {
  let res: Response;
  try {
    res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch {
    throw new AuthError("Couldn't reach the FLXBL API. Check that the local stack is running.", 0);
  }
  const json = await readJson(res);
  if (res.status === 429) {
    throw new AuthError('Too many sign-in attempts just now — wait a minute and try again.', 429);
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 400) {
      throw new AuthError('That email and password don’t match a workspace. Check the demo password and try again.', res.status);
    }
    throw new AuthError(errorText(json) || `Sign-in failed (${res.status}).`, res.status);
  }
  const accessToken = (json.access_token || json.accessToken) as string | undefined;
  if (!accessToken) throw new AuthError('The sign-in response did not include an access token.', 0);
  const me = await fetchMe(accessToken);
  const session = sessionFromMe(accessToken, me, email.trim());
  writeStoredSession(session);
  return session;
}

/** Validate a stored JWT against /api/v1/auth/me on reload. Returns null if invalid. */
export async function validateSession(session: Session): Promise<Session | null> {
  try {
    const me = await fetchMe(session.accessToken);
    return { ...sessionFromMe(session.accessToken, me, session.email), signedInAt: session.signedInAt };
  } catch {
    return null;
  }
}

export function isAuthFailure(err: unknown): boolean {
  if (!err) return false;
  const e = err as { name?: string; status?: number; statusCode?: number };
  return (
    e.name === 'FlxblAuthError' ||
    e.name === 'AuthError' ||
    e.status === 401 ||
    e.statusCode === 401
  );
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message || 'Something went wrong.';
  if (typeof err === 'string') return err;
  return 'Something went wrong. Please try again.';
}
