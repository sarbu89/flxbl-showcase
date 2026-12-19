import { FlxblApiError, FlxblValidationError } from '@flxbl-dev/client';

/** Human-friendly text for FLXBL client errors (validation details when present). */
export function friendlyError(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (e instanceof FlxblValidationError) {
    const details = e.validationErrors?.map((v) => v.message).filter(Boolean) ?? [];
    if (details.length) return details.join(' ');
    return e.message || fallback;
  }
  if (e instanceof FlxblApiError) return e.message || fallback;
  if (e instanceof Error) return e.message || fallback;
  return fallback;
}
