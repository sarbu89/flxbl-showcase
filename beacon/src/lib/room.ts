/**
 * Beacon room model — pure reducers for the live incident room.
 *
 * Everything here is deterministic and unit-testable without React, the
 * network or a WebSocket. The room is a set of signals (Incident), their
 * timeline updates (IncidentUpdate, routed by the scalar `incidentId`) and a
 * bounded "live wire" of subscription events.
 *
 * Merge / dedupe rules:
 *  - Every record is keyed by its server `id`; a REST response and the
 *    subscription echo for the same write collapse into one row (upsert).
 *  - On reconnect the tab refetches a snapshot and merges it by id; records
 *    that disappeared while the tab was offline are dropped, duplicates never
 *    appear.
 *  - A local write adds a pending wire row; the matching subscription echo
 *    confirms that row with the observed latency instead of adding a second.
 *  - The wire keeps the newest 20 rows (`wireTotal` is the running count).
 *  - The 24-signal cap counts Incident rows only (one signal = one Incident).
 *    Updates are not counted. The cap is a UI soft cap; the server does not
 *    enforce it.
 */
import type { Incident, IncidentUpdate } from '../flxbl/_generated/entities';

export const SIGNAL_CAP = 24;
export const WIRE_LIMIT = 20;

export type Severity = 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
export type Status = 'OPEN' | 'ACKNOWLEDGED' | 'MITIGATING' | 'RESOLVED';
export type UpdateKind = 'NOTE' | 'MITIGATION' | 'ROOT_CAUSE';

export type WireKind =
  | 'incidentCreated'
  | 'incidentUpdated'
  | 'incidentDeleted'
  | 'incidentUpdateCreated'
  | 'incidentUpdateDeleted';

export interface WireEvent {
  /** Monotonic local sequence number (stable React key). */
  seq: number;
  kind: WireKind;
  entityId: string;
  /** Epoch ms: local write time for local events, receipt time for remote ones. */
  at: number;
  /** True when this tab's own REST write produced the event. */
  local: boolean;
  /** True once the subscription echo confirmed a local write (or for remote events). */
  confirmed: boolean;
  /** local write → subscription echo latency in ms (null when unknown). */
  latencyMs: number | null;
  /** Short human label for the wire row (incident title / update excerpt). */
  label: string;
  /**
   * Record version (the record's `updatedAt`/`createdAt` at the time of the
   * event) where the payload carries one. Lets a local write and its echo
   * match exactly even when another event for the same id arrives around it.
   * Deletes carry only an id, so they match by kind + id + recency.
   */
  version?: string;
}

export interface RoomState {
  incidents: Incident[];
  updates: IncidentUpdate[];
  wire: WireEvent[];
  /** Total events observed since mount (wire is capped at WIRE_LIMIT). */
  wireTotal: number;
  seq: number;
}

export type RoomEvent =
  | { type: 'incidentCreated'; incident: Incident; at?: number; local?: boolean }
  | { type: 'incidentUpdated'; incident: Incident; at?: number; local?: boolean }
  | { type: 'incidentDeleted'; id: string; at?: number; local?: boolean }
  | { type: 'incidentUpdateCreated'; update: IncidentUpdate; at?: number; local?: boolean }
  | { type: 'incidentUpdateDeleted'; id: string; at?: number; local?: boolean };

export interface RoomSnapshot {
  incidents: Incident[];
  updates: IncidentUpdate[];
}

export const EMPTY_ROOM: RoomState = {
  incidents: [],
  updates: [],
  wire: [],
  wireTotal: 0,
  seq: 0,
};

/* ------------------------------------------------------------------ */
/* Ordering + lookups                                                  */
/* ------------------------------------------------------------------ */

const SEVERITY_RANK: Record<string, number> = { SEV1: 0, SEV2: 1, SEV3: 2, SEV4: 3 };
const STATUS_RANK: Record<string, number> = {
  OPEN: 0,
  ACKNOWLEDGED: 1,
  MITIGATING: 2,
  RESOLVED: 3,
};

export function severityOf(incident: Incident): Severity {
  const s = incident.severity;
  return s === 'SEV1' || s === 'SEV2' || s === 'SEV3' || s === 'SEV4' ? s : 'SEV4';
}

export function statusOf(incident: Incident): Status {
  const s = incident.status;
  return s === 'OPEN' || s === 'ACKNOWLEDGED' || s === 'MITIGATING' || s === 'RESOLVED' ? s : 'OPEN';
}

function timeOf(iso: string | undefined | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

/** Active signals first by severity, then status, then newest opened; resolved last. */
export function sortIncidents(incidents: Incident[]): Incident[] {
  return [...incidents].sort((a, b) => {
    const aResolved = statusOf(a) === 'RESOLVED' ? 1 : 0;
    const bResolved = statusOf(b) === 'RESOLVED' ? 1 : 0;
    if (aResolved !== bResolved) return aResolved - bResolved;

    const sev = (SEVERITY_RANK[severityOf(a)] ?? 9) - (SEVERITY_RANK[severityOf(b)] ?? 9);
    if (sev !== 0) return sev;

    const aStatus = STATUS_RANK[statusOf(a)] ?? 0;
    const bStatus = STATUS_RANK[statusOf(b)] ?? 0;
    if (aStatus !== bStatus) return aStatus - bStatus;

    const opened = timeOf(b.openedAt ?? b.createdAt) - timeOf(a.openedAt ?? a.createdAt);
    if (opened !== 0) return opened;
    return a.id.localeCompare(b.id);
  });
}

/** Timeline order: oldest first; `createdAt` is the platform record timestamp. */
export function sortUpdates(updates: IncidentUpdate[]): IncidentUpdate[] {
  return [...updates].sort((a, b) => {
    const t = timeOf(a.createdAt) - timeOf(b.createdAt);
    if (t !== 0) return t;
    return a.id.localeCompare(b.id);
  });
}

export function dedupeById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Map<string, T>();
  for (const row of rows) seen.set(row.id, row);
  return [...seen.values()];
}

function upsertById<T extends { id: string }>(rows: T[], row: T): T[] {
  const idx = rows.findIndex((r) => r.id === row.id);
  if (idx === -1) return [...rows, row];
  const next = rows.slice();
  next[idx] = row;
  return next;
}

/* ------------------------------------------------------------------ */
/* Cap                                                                 */
/* ------------------------------------------------------------------ */

export function canRaiseSignal(state: Pick<RoomState, 'incidents'>): boolean {
  return state.incidents.length < SIGNAL_CAP;
}

export function signalsRemaining(state: Pick<RoomState, 'incidents'>): number {
  return Math.max(0, SIGNAL_CAP - state.incidents.length);
}

/* ------------------------------------------------------------------ */
/* Wire                                                                */
/* ------------------------------------------------------------------ */

export function eventEntityId(event: RoomEvent): string {
  switch (event.type) {
    case 'incidentCreated':
    case 'incidentUpdated':
      return event.incident.id;
    case 'incidentDeleted':
      return event.id;
    case 'incidentUpdateCreated':
      return event.update.id;
    case 'incidentUpdateDeleted':
      return event.id;
  }
}

/** Title for the created/updated event (falls back to the payload’s id). */
function incidentLabelFor(state: RoomState, event: RoomEvent): string {
  switch (event.type) {
    case 'incidentCreated':
    case 'incidentUpdated':
      return event.incident.title || `signal ${event.incident.id.slice(0, 6)}`;
    case 'incidentDeleted': {
      const found = state.incidents.find((i) => i.id === event.id);
      return found?.title || `signal ${event.id.slice(0, 6)}`;
    }
    case 'incidentUpdateCreated': {
      const upd = event.update;
      const incident = state.incidents.find((i) => i.id === upd.incidentId);
      const body = (upd.body || '').replace(/\s+/g, ' ').trim();
      return body ? `${incident ? `${incident.title} — ` : ''}${body.slice(0, 64)}${body.length > 64 ? '…' : ''}` : `update ${upd.id.slice(0, 6)}`;
    }
    case 'incidentUpdateDeleted': {
      const found = state.updates.find((u) => u.id === event.id);
      const incident = found ? state.incidents.find((i) => i.id === found.incidentId) : undefined;
      const body = (found?.body || '').replace(/\s+/g, ' ').trim();
      return body
        ? `${incident ? `${incident.title} — ` : ''}${body.slice(0, 64)}${body.length > 64 ? '…' : ''}`
        : `update ${event.id.slice(0, 6)}`;
    }
  }
}

/** Record version for version-aware wire matching (undefined for deletes). */
function recordVersion(event: RoomEvent): string | undefined {
  switch (event.type) {
    case 'incidentCreated':
    case 'incidentUpdated':
      return event.incident.updatedAt || event.incident.createdAt || undefined;
    case 'incidentUpdateCreated':
      return event.update.updatedAt || event.update.createdAt || undefined;
    case 'incidentDeleted':
    case 'incidentUpdateDeleted':
      return undefined;
  }
}

/**
 * Add or confirm one wire row.
 *
 *  - A local write records a pending row immediately (`local: true,
 *    confirmed: false`).
 *  - The subscription echo for the same kind + entity id flips that row to
 *    `confirmed: true` and stamps the observed latency — no duplicate row.
 *  - If the echo won the race and its row already exists when the REST
 *    response lands, the local event does not add a second row.
 *  - Any other remote event is a new confirmed row.
 */
function applyWireEvent(
  state: RoomState,
  event: RoomEvent,
  entityId: string,
  label: string,
  now: number,
): RoomState {
  const at = event.at ?? now;
  const local = event.local === true;
  const version = recordVersion(event);
  const sameEntity = (w: WireEvent) => w.kind === event.type && w.entityId === entityId;
  const sameVersion = (w: WireEvent) => !version || !w.version || w.version === version;

  if (local) {
    // Already have a pending row for this exact write (double dispatch) — or a
    // remote row for the same record version arrived before the REST response.
    const pending = state.wire.find((w) => w.local && sameEntity(w) && sameVersion(w));
    if (pending) return state;
    const remoteAlready = state.wire.find(
      (w) =>
        !w.local &&
        sameEntity(w) &&
        sameVersion(w) &&
        Math.abs(at - w.at) < (version ? 5_000 : 1_500),
    );
    if (remoteAlready) return state;

    const seq = state.seq + 1;
    const row: WireEvent = {
      seq,
      kind: event.type,
      entityId,
      at,
      local: true,
      confirmed: false,
      latencyMs: null,
      label,
      ...(version ? { version } : {}),
    };
    return {
      ...state,
      seq,
      wireTotal: state.wireTotal + 1,
      wire: [row, ...state.wire].slice(0, WIRE_LIMIT),
    };
  }

  // Remote (subscription) event: confirm the pending local row for the same
  // write if one exists (prefer an exact record-version match; fall back to
  // the oldest pending row with no known version).
  const pendingRows = state.wire
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.local && !row.confirmed && sameEntity(row) && now - row.at < 20_000);
  let match = pendingRows.find(({ row }) => version !== undefined && row.version === version);
  if (!match && version === undefined) match = pendingRows[pendingRows.length - 1];
  if (!match && pendingRows.length > 0) match = pendingRows.find(({ row }) => row.version === undefined);
  if (match) {
    const pending = match.row;
    const wire = state.wire.slice();
    wire[match.index] = {
      ...pending,
      confirmed: true,
      latencyMs: Math.max(0, now - pending.at),
    };
    return { ...state, wire };
  }

  // A repeated delete event for an entity already known to be deleted is a
  // duplicate (there is only one delete per id) — do not add a second row.
  if ((event.type === 'incidentDeleted' || event.type === 'incidentUpdateDeleted') && state.wire.some((w) => sameEntity(w) && w.confirmed)) {
    return state;
  }

  // A fresh remote event (including an echo that beat the REST response).
  const seq = state.seq + 1;
  const row: WireEvent = {
    seq,
    kind: event.type,
    entityId,
    at,
    local: false,
    confirmed: true,
    latencyMs: null,
    label,
    ...(version ? { version } : {}),
  };
  return {
    ...state,
    seq,
    wireTotal: state.wireTotal + 1,
    wire: [row, ...state.wire].slice(0, WIRE_LIMIT),
  };
}

/* ------------------------------------------------------------------ */
/* Event application                                                   */
/* ------------------------------------------------------------------ */

/**
 * Apply one room event (local REST result or remote subscription delta).
 * Upserts by id so a local write and its subscription echo collapse into a
 * single record.
 */
export function applyRoomEvent(state: RoomState, event: RoomEvent, now: number = Date.now()): RoomState {
  const label = incidentLabelFor(state, event);
  let incidents = state.incidents;
  let updates = state.updates;

  switch (event.type) {
    case 'incidentCreated':
    case 'incidentUpdated': {
      incidents = sortIncidents(upsertById(incidents, event.incident));
      break;
    }
    case 'incidentDeleted': {
      incidents = incidents.filter((i) => i.id !== event.id);
      // The timeline rows belong to the deleted signal: drop them with it.
      updates = updates.filter((u) => u.incidentId !== event.id);
      break;
    }
    case 'incidentUpdateCreated': {
      updates = sortUpdates(upsertById(updates, event.update));
      break;
    }
    case 'incidentUpdateDeleted': {
      updates = updates.filter((u) => u.id !== event.id);
      break;
    }
  }

  const withWire = applyWireEvent(
    { ...state, incidents, updates },
    event,
    eventEntityId(event),
    label,
    now,
  );
  return withWire;
}

export function applyRoomEvents(state: RoomState, events: RoomEvent[], now: number = Date.now()): RoomState {
  return events.reduce((acc, event) => applyRoomEvent(acc, event, now), state);
}

/* ------------------------------------------------------------------ */
/* Snapshot / reconnect reconciliation                                 */
/* ------------------------------------------------------------------ */

/**
 * Replace the room's records with a fresh HTTP snapshot, keyed by id.
 *
 * The snapshot is authoritative for membership: a signal (or update) that was
 * deleted while this tab was offline is dropped, while records that exist in
 * both places appear exactly once. The wire and its running total survive.
 * Buffered events received while the snapshot was in flight should be applied
 * after this (`applyRoomEvents`) so nothing that landed during the fetch is
 * lost.
 */
export function applySnapshot(state: RoomState, snapshot: RoomSnapshot): RoomState {
  return {
    ...state,
    incidents: sortIncidents(dedupeById(snapshot.incidents)),
    updates: sortUpdates(dedupeById(snapshot.updates)),
  };
}

/** Convenience for the reconnect path: snapshot first, then buffered deltas. */
export function reconcileRoom(
  state: RoomState,
  snapshot: RoomSnapshot,
  bufferedEvents: RoomEvent[] = [],
  now: number = Date.now(),
): RoomState {
  return applyRoomEvents(applySnapshot(state, snapshot), bufferedEvents, now);
}

/* ------------------------------------------------------------------ */
/* Derived views                                                       */
/* ------------------------------------------------------------------ */

export function updatesForIncident(updates: IncidentUpdate[], incidentId: string): IncidentUpdate[] {
  return updates.filter((u) => u.incidentId === incidentId);
}

export function sortWireNewestFirst(wire: WireEvent[]): WireEvent[] {
  return [...wire].sort((a, b) => b.seq - a.seq);
}
