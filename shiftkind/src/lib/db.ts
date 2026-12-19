import { createFlxblClient, type TypedFlxblClient } from '../flxbl/_generated';
import { session } from './session';

let cached: { token: string; client: TypedFlxblClient } | null = null;

/**
 * FLXBL data-plane client bound to the signed-in user's JWT.
 * Requests go same-origin through Vite's `/api` proxy; no API key ships to the browser.
 */
export function useDb(): TypedFlxblClient {
  const token = session.token;
  if (!token) throw new Error('Not signed in');
  if (!cached || cached.token !== token) {
    cached = {
      token,
      client: createFlxblClient({
        instanceUrl: window.location.origin,
        accessToken: token,
        // @flxbl-dev/client 0.6.0 stores the bare fetch and calls it as a method
        // of the client, which triggers "Illegal invocation" in browsers. Binding
        // it to window keeps fetch's receiver correct (see FINDINGS.md).
        fetch: (input, init) => window.fetch(input, init),
      }),
    };
  }
  return cached.client;
}

export function currentTenantId(): string {
  return session.me?.tenantId ?? '';
}
