/**
 * Beacon's typed FLXBL client + room snapshot loader.
 *
 * `instanceUrl` is `window.location.origin`: live that is
 * https://showcase.getflxbl.com (the existing `/api/*` allowlist proxy), local
 * dev is http://localhost:5187/beacon/ (Vite proxy with `ws: true`). The same
 * origin derives the WebSocket URL `ws(s)://<origin>/api/v1/dynamic-gql/ws`.
 * Only the signed-in user's platform JWT is held client-side; no API key is
 * bundled or used.
 */
import { createFlxblClient, type TypedFlxblClient } from './_generated';
import type { Incident, IncidentUpdate } from './_generated/entities';
import type { RoomSnapshot } from '../lib/room';

export type { TypedFlxblClient };

export function createBeaconClient(accessToken: string): TypedFlxblClient {
  return createFlxblClient({
    instanceUrl: window.location.origin,
    accessToken,
    // Bind the saved fetch reference to the window (browsers throw
    // "Illegal invocation" when a stored fetch is called unbound).
    fetch: (input, init) => window.fetch(input, init),
  });
}

/**
 * Load the whole room: every Incident and every IncidentUpdate. The room is
 * soft-capped at 24 signals, so a single page is plenty; the limits below are
 * headroom, not pagination.
 */
export async function fetchSnapshot(db: TypedFlxblClient): Promise<RoomSnapshot> {
  const [incidents, updates] = await Promise.all([
    db.incidents.findMany({ limit: 200 }),
    db.incidentUpdates.findMany({ limit: 500, orderBy: 'createdAt', orderDirection: 'ASC' }),
  ]);
  return {
    incidents: incidents.items as Incident[],
    updates: updates.items as IncidentUpdate[],
  };
}
