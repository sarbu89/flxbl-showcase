import { FlxblApiError, FlxblAuthError } from '@flxbl-dev/client';
import { expireSession } from './session.svelte';

/** Human-friendly error text for FLXBL API failures; 401s end the session. */
export function errText(e: unknown): string {
  if (e instanceof FlxblAuthError) {
    expireSession();
    return 'Your session expired. Please sign in again.';
  }
  if (e instanceof FlxblApiError) {
    if (e.statusCode === 401) {
      expireSession();
      return 'Your session expired. Please sign in again.';
    }
    if (e.statusCode === 404) return 'That record could not be found in this workspace.';
    if (e.statusCode === 429) return 'Too many requests just now — wait a few seconds and try again.';
    if (e.statusCode === 0) return 'Network error — could not reach the FLXBL API.';
    return e.message || `Request failed (${e.statusCode})`;
  }
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

export function isNotFound(e: unknown): boolean {
  return e instanceof FlxblApiError && e.statusCode === 404;
}
