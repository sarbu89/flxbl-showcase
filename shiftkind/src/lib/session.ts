import { reactive, computed } from 'vue';
import { FlxblAuthError } from '@flxbl-dev/client';
import { loginRequest, meRequest, HttpError, type MeResponse } from './api';

export const TOKEN_STORAGE_KEY = 'shiftkind.token.v1';

export interface SessionState {
  status: 'booting' | 'anon' | 'authed' | 'error';
  token: string | null;
  me: MeResponse | null;
  error: string | null;
  notice: string | null;
  bootError: string | null;
}

export const session = reactive<SessionState>({
  status: 'booting',
  token: null,
  me: null,
  error: null,
  notice: null,
  bootError: null,
});

export const isAuthed = computed(() => session.status === 'authed' && !!session.me && !!session.token);

function persist(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    /* storage may be unavailable in private modes; the session still works in-memory */
  }
}

export function clearSession(notice?: string): void {
  persist(null);
  session.token = null;
  session.me = null;
  session.status = 'anon';
  session.error = null;
  session.notice = notice ?? null;
}

/** Validate a stored JWT against /api/v1/auth/me on every reload. */
export async function restoreSession(): Promise<void> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    token = null;
  }
  if (!token) {
    session.status = 'anon';
    return;
  }
  session.token = token;
  session.bootError = null;
  try {
    const me = await meRequest(token);
    session.me = me;
    session.status = 'authed';
  } catch (e) {
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
      clearSession('Your session expired — please sign in again.');
    } else {
      session.status = 'error';
      session.bootError = e instanceof Error ? e.message : 'Could not validate your session.';
    }
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  session.error = null;
  session.notice = null;
  const res = await loginRequest(email, password);
  if (!res?.access_token) throw new Error('The FLXBL login response did not include an access token.');
  // Validate the token and hydrate the workspace profile before persisting it.
  const me = await meRequest(res.access_token);
  persist(res.access_token);
  session.token = res.access_token;
  session.me = me;
  session.status = 'authed';
  session.error = null;
  session.notice = null;
}

export function switchWorkspace(): void {
  // Carried on the session (not the URL) so the notice survives whichever
  // navigation wins: the App.vue auth watcher or the shell's router.replace.
  clearSession('You’ve left your workspace. Choose a demo account below to sign in to the other organization.');
}

/** Call when any FLXBL data-plane call returns 401: drop the session, route to sign-in. */
export function handleAuthLoss(e: unknown): boolean {
  if (e instanceof FlxblAuthError) {
    clearSession('Your session expired — please sign in again.');
    return true;
  }
  return false;
}

export function errorText(e: unknown): string {
  if (e instanceof HttpError) {
    if (e.status === 401) return 'That email and password don’t match a demo account.';
    return e.message;
  }
  if (e instanceof FlxblAuthError) return 'Your session expired — please sign in again.';
  if (e instanceof Error) return e.message;
  return 'Something went wrong. Please try again.';
}
