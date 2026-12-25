/**
 * Beacon's realtime layer — a thin, typed adapter over the first-party
 * `@sarbu89/client/realtime` SDK (`createRealtimeClient`, 0.8.0) and its
 * `graphql-ws@^6` transport.
 *
 * What it owns:
 *  - creates the realtime client (platform JWT via `getAccessToken`, read on
 *    every (re)connect; token goes only in the `connection_init` payload);
 *  - subscribes to the 5 generated subscription fields from the typed
 *    `SubscriptionMap` (incidentCreated/Updated/Deleted,
 *    incidentUpdateCreated/Deleted);
 *  - maps `next` payloads to `RoomEvent`s (the SDK hands us `{field: payload}`);
 *  - exposes a 4-state connection status for the pill:
 *      connecting → live → reconnecting → offline
 *  - on reconnect (`connected({ wasRetry: true })`) tells the room to refetch
 *    a snapshot (there is NO replay), then dedupes by id in `room.ts`;
 *  - on close 4401 (bad/expired/revoked token) or 4005 (missing token) stops
 *    and reports `onAuthLost` → the app clears the session and asks for a
 *    fresh demo login, then resubscribes with the new token;
 *  - on retry exhaustion / fatal close reports `offline`; a manual
 *    `restart()` (or the browser coming back online) recreates the client and
 *    refetches on the next `connected`.
 *
 * Debug surface for the showcase smoke tests (also documented in the README):
 *    window.__beaconDebug.forceDisconnect()  closes the socket with a
 *                                            retryable 4000 → auto-reconnect
 *                                            → connected({wasRetry:true})
 *                                            → refetch + dedupe
 *    window.__beaconDebug.pause() / resume()  deterministic offline gap
 *    window.__beaconDebug.status() / state()  connection + counters
 */
import {
  createRealtimeClient,
  isRealtimeCloseEvent,
  type RealtimeClient,
  type RealtimeError,
} from '@sarbu89/client/realtime';
import type { SubscriptionField, SubscriptionMap } from '../flxbl/_generated/subscriptions';
import type { Incident, IncidentUpdate } from '../flxbl/_generated/entities';
import type { RoomEvent } from './room';

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

/** Root payload of one subscription field, e.g. `{ incidentCreated: Incident }`. */
export type SubscriptionRoot<K extends SubscriptionField> = { [P in K]: SubscriptionMap[P] };

export const INCIDENT_FIELDS =
  'id title summary severity status service commander openedAt createdAt updatedAt';
export const UPDATE_FIELDS = 'id incidentId body author kind createdAt updatedAt';

/**
 * The 5 subscription fields Beacon's room consumes. The generated
 * `SubscriptionMap` types all 6 fields (it also emits `incidentUpdateUpdated`);
 * this UI never edits an update, so it subscribes to the 5 events it renders.
 * `updated`/`deleted` also accept an optional `$id: ID` filter on the server;
 * the room subscribes to all changes and routes them client-side by id, so no
 * variables are sent.
 */
export type BeaconSubscriptionField = Exclude<SubscriptionField, 'incidentUpdateUpdated'>;

export const SUBSCRIPTION_QUERIES: Record<BeaconSubscriptionField, string> = {
  incidentCreated: `subscription IncidentCreated { incidentCreated { ${INCIDENT_FIELDS} } }`,
  incidentUpdated: `subscription IncidentUpdated { incidentUpdated { ${INCIDENT_FIELDS} } }`,
  incidentDeleted: `subscription IncidentDeleted { incidentDeleted }`,
  incidentUpdateCreated: `subscription IncidentUpdateCreated { incidentUpdateCreated { ${UPDATE_FIELDS} } }`,
  incidentUpdateDeleted: `subscription IncidentUpdateDeleted { incidentUpdateDeleted }`,
};

export const REALTIME_KEEPALIVE_MS = 30_000;
export const REALTIME_RETRY_ATTEMPTS = 8;
/** No reconnect within this window → the pill switches from Reconnecting… to Offline. */
export const RECONNECT_GRACE_MS = 12_000;

export interface BeaconLiveHandlers {
  onEvent(event: RoomEvent): void;
  onStatus(status: RealtimeStatus): void;
  onAuthLost(): void;
  onRefetch(): void;
  onSubscriptionError(kind: SubscriptionField, message: string): void;
}

export interface BeaconLiveOptions {
  getAccessToken: () => string | null | Promise<string | null>;
  instanceUrl?: string;
  handlers: BeaconLiveHandlers;
}

export interface BeaconLive {
  start(): void;
  stop(): void;
  restart(): void;
  pause(): void;
  resume(): void;
  forceDisconnect(): void;
  status(): RealtimeStatus;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* Track every socket the realtime client opens so the debug hook can close it
 * with a retryable 4000 close code (exercising real auto-reconnect). */
const openSockets = new Set<WebSocket>();
let TrackedWebSocketImpl: typeof WebSocket | null = null;

function trackedWebSocketImpl(): typeof WebSocket {
  if (TrackedWebSocketImpl) return TrackedWebSocketImpl;
  class TrackedWebSocket extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      openSockets.add(this);
      this.addEventListener('close', () => {
        openSockets.delete(this);
      });
    }
  }
  TrackedWebSocketImpl = TrackedWebSocket as typeof WebSocket;
  return TrackedWebSocketImpl;
}

export function createBeaconLive(options: BeaconLiveOptions): BeaconLive {
  const { handlers, getAccessToken } = options;
  const instanceUrl =
    options.instanceUrl ?? (typeof window !== 'undefined' ? window.location.origin : '');

  let client: RealtimeClient | null = null;
  let handles: Array<{ dispose: () => void }> = [];
  let status: RealtimeStatus = 'connecting';
  let stopped = true;
  let paused = false;
  let needsResync = false;
  let everLive = false;
  let authLostEmitted = false;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  function clearGrace(): void {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  }

  function setStatus(next: RealtimeStatus): void {
    if (status === next) return;
    status = next;
    handlers.onStatus(next);
  }

  function startGrace(): void {
    clearGrace();
    graceTimer = setTimeout(() => {
      graceTimer = null;
      if (!stopped && status !== 'live') setStatus('offline');
    }, RECONNECT_GRACE_MS);
  }

  function teardown(notifyOffline: boolean): void {
    stopped = true;
    clearGrace();
    const list = handles;
    handles = [];
    for (const handle of list) {
      try {
        handle.dispose();
      } catch {
        /* already gone */
      }
    }
    const current = client;
    client = null;
    if (current) {
      try {
        void current.dispose();
      } catch {
        /* already disposed */
      }
    }
    if (notifyOffline) setStatus('offline');
  }

  function emitAuthLost(): void {
    if (authLostEmitted) return;
    authLostEmitted = true;
    teardown(false);
    setStatus('offline');
    handlers.onAuthLost();
  }

  function handleSinkError(kind: BeaconSubscriptionField, err: RealtimeError): void {
    if (stopped) return;
    if (isRealtimeCloseEvent(err)) {
      if (err.code === 4401 || err.code === 4005) {
        emitAuthLost();
        return;
      }
      if (err.code === 1000) return;
      // Retry exhaustion or another fatal close. The gateway is unreachable
      // until a manual reconnect or the browser comes back online.
      clearGrace();
      needsResync = true;
      setStatus('offline');
      return;
    }
    if (Array.isArray(err)) {
      // A GraphQL `error` message is terminal for that operation. Keep the
      // socket status as-is and surface the message so the room can show a
      // banner + a reconnect action.
      const message =
        err
          .map((e) => (e && typeof e.message === 'string' ? e.message : ''))
          .filter(Boolean)
          .join(' · ') || 'The subscription was rejected.';
      handlers.onSubscriptionError(kind, message);
      return;
    }
    needsResync = true;
    setStatus('offline');
    handlers.onSubscriptionError(
      kind,
      err instanceof Error ? err.message : 'The live connection reported an error.',
    );
  }

  function subscribeAll(c: RealtimeClient): void {
    const register = <K extends BeaconSubscriptionField>(
      kind: K,
      toEvent: (payload: SubscriptionMap[K]) => RoomEvent,
    ): void => {
      let disposedHandle = false;
      let current: { dispose: () => void } | null = null;

      const sink = {
        next: (data: SubscriptionRoot<K>) => {
          const record = data as Record<string, unknown> | null;
          const payload = record ? record[kind] : undefined;
          if (payload === undefined || payload === null) return;
          try {
            handlers.onEvent(toEvent(payload as SubscriptionMap[K]));
          } catch {
            /* a consumer error must never kill the stream */
          }
        },
        error: (err: RealtimeError) => handleSinkError(kind, err),
        complete: () => {
          if (disposedHandle || stopped || c !== client) return;
          // Entity streams never complete on their own; if the server ever ends
          // one, resubscribe after a beat and resync with a snapshot.
          setTimeout(() => {
            if (disposedHandle || stopped || c !== client) return;
            try {
              current = c.subscribe<SubscriptionRoot<K>>(
                { query: SUBSCRIPTION_QUERIES[kind] },
                sink,
              );
              needsResync = true;
              handlers.onRefetch();
            } catch {
              /* the reconnect path covers it */
            }
          }, 400);
        },
      };

      current = c.subscribe<SubscriptionRoot<K>>({ query: SUBSCRIPTION_QUERIES[kind] }, sink);
      handles.push({
        dispose: () => {
          disposedHandle = true;
          try {
            current?.dispose();
          } catch {
            /* ignore */
          }
        },
      });
    };

    register('incidentCreated', (incident) => ({
      type: 'incidentCreated',
      incident: incident as Incident,
    }));
    register('incidentUpdated', (incident) => ({
      type: 'incidentUpdated',
      incident: incident as Incident,
    }));
    register('incidentDeleted', (id) => ({ type: 'incidentDeleted', id: String(id) }));
    register('incidentUpdateCreated', (update) => ({
      type: 'incidentUpdateCreated',
      update: update as IncidentUpdate,
    }));
    register('incidentUpdateDeleted', (id) => ({
      type: 'incidentUpdateDeleted',
      id: String(id),
    }));
  }

  function start(): void {
    if (!stopped || paused) return;
    stopped = false;
    authLostEmitted = false;
    clearGrace();
    setStatus(everLive ? 'reconnecting' : 'connecting');

    let c: RealtimeClient;
    try {
      c = createRealtimeClient({
        instanceUrl,
        getAccessToken,
        keepAlive: REALTIME_KEEPALIVE_MS,
        retryAttempts: REALTIME_RETRY_ATTEMPTS,
        retryWait: async (retries: number) => {
          // First retry ~1s, then 2s, 4s, 5s… — quick enough for a live room,
          // slow enough for a state change made while the socket is down to
          // land before the refetch.
          await wait(Math.min(1000 * 2 ** retries, 5000));
        },
        webSocketImpl: trackedWebSocketImpl(),
        lazy: true,
      });
    } catch (err) {
      setStatus('offline');
      handlers.onSubscriptionError(
        'incidentCreated',
        err instanceof Error ? err.message : 'Live updates are not available in this browser.',
      );
      return;
    }
    client = c;

    c.on('connecting', ({ wasRetry }) => {
      if (c !== client || stopped) return;
      if (wasRetry) setStatus('reconnecting');
    });

    c.on('connected', ({ wasRetry }) => {
      if (c !== client || stopped) return;
      clearGrace();
      everLive = true;
      setStatus('live');
      if (wasRetry || needsResync) {
        needsResync = false;
        handlers.onRefetch();
      }
    });

    c.on('closed', (ev) => {
      if (c !== client || stopped) return;
      if (ev.code === 4401 || ev.code === 4005) {
        emitAuthLost();
        return;
      }
      if (ev.code === 1000) return; // normal lazy close (we are tearing down)
      needsResync = true;
      if (status !== 'offline') setStatus('reconnecting');
      startGrace();
    });

    subscribeAll(c);
  }

  return {
    start,
    stop() {
      paused = false;
      teardown(true);
    },
    restart() {
      paused = false;
      needsResync = true;
      teardown(false);
      start();
    },
    pause() {
      if (paused) return;
      paused = true;
      needsResync = true;
      clearGrace();
      teardown(false);
      setStatus('offline');
    },
    resume() {
      if (!paused) return;
      paused = false;
      needsResync = true;
      start();
    },
    forceDisconnect() {
      if (stopped) return;
      needsResync = true;
      let closed = 0;
      for (const socket of [...openSockets]) {
        try {
          if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
            socket.close(4000, 'beacon debug disconnect');
            closed += 1;
          }
        } catch {
          /* ignore */
        }
      }
      if (closed === 0) {
        // Between retries there is no socket to close — start a fresh cycle.
        this.restart();
      }
    },
    status() {
      return status;
    },
  };
}
