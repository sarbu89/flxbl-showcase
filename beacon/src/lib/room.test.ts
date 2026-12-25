import { describe, expect, it } from 'vitest';
import type { Incident, IncidentUpdate } from '../flxbl/_generated/entities';
import {
  EMPTY_ROOM,
  SIGNAL_CAP,
  WIRE_LIMIT,
  applyRoomEvent,
  applyRoomEvents,
  applySnapshot,
  canRaiseSignal,
  dedupeById,
  reconcileRoom,
  severityOf,
  signalsRemaining,
  sortIncidents,
  sortUpdates,
  statusOf,
  updatesForIncident,
  type RoomEvent,
  type RoomState,
} from './room';

function incident(id: string, over: Partial<Incident> = {}): Incident {
  return {
    id,
    title: `Signal ${id}`,
    severity: 'SEV3',
    status: 'OPEN',
    service: 'svc',
    commander: 'Commander',
    openedAt: '2026-12-25T14:00:00.000Z',
    createdAt: '2026-12-25T14:00:00.000Z',
    updatedAt: '2026-12-25T14:00:00.000Z',
    ...over,
  };
}

function update(id: string, incidentId: string, over: Partial<IncidentUpdate> = {}): IncidentUpdate {
  return {
    id,
    incidentId,
    body: `Body ${id}`,
    author: 'Author',
    kind: 'NOTE',
    createdAt: '2026-12-25T14:05:00.000Z',
    updatedAt: '2026-12-25T14:05:00.000Z',
    ...over,
  };
}

function seedRoom(ids: string[] = ['inc-1', 'inc-2']): RoomState {
  return ids.reduce((state, id) => applyRoomEvent(state, { type: 'incidentCreated', incident: incident(id), at: 1_000 }), EMPTY_ROOM);
}

describe('room ordering', () => {
  it('sorts active signals first by severity, then newest opened; resolved last', () => {
    const list = [
      incident('resolved', { severity: 'SEV1', status: 'RESOLVED', openedAt: '2026-12-25T15:00:00.000Z' }),
      incident('sev3', { severity: 'SEV3', status: 'OPEN', openedAt: '2026-12-25T13:00:00.000Z' }),
      incident('sev1-old', { severity: 'SEV1', status: 'OPEN', openedAt: '2026-12-25T10:00:00.000Z' }),
      incident('sev1-new', { severity: 'SEV1', status: 'OPEN', openedAt: '2026-12-25T12:00:00.000Z' }),
      incident('sev2', { severity: 'SEV2', status: 'ACKNOWLEDGED', openedAt: '2026-12-25T14:00:00.000Z' }),
    ];
    expect(sortIncidents(list).map((i) => i.id)).toEqual(['sev1-new', 'sev1-old', 'sev2', 'sev3', 'resolved']);
  });

  it('sorts the timeline oldest first by createdAt, tie-broken by id', () => {
    const list = [
      update('b', 'i', { createdAt: '2026-12-25T14:05:00.000Z' }),
      update('a', 'i', { createdAt: '2026-12-25T14:05:00.000Z' }),
      update('z', 'i', { createdAt: '2026-12-25T13:00:00.000Z' }),
    ];
    expect(sortUpdates(list).map((u) => u.id)).toEqual(['z', 'a', 'b']);
  });
});

describe('applyRoomEvent — merge and dedupe by id', () => {
  it('adds a created incident once and replaces it when the echo repeats the same id', () => {
    const created: RoomEvent = { type: 'incidentCreated', incident: incident('i1'), at: 100 };
    const echo: RoomEvent = { type: 'incidentCreated', incident: incident('i1'), at: 101 };
    let state = applyRoomEvent(EMPTY_ROOM, created, 100);
    expect(state.incidents).toHaveLength(1);
    state = applyRoomEvent(state, echo, 101);
    expect(state.incidents).toHaveLength(1);
    expect(state.incidents[0]!.id).toBe('i1');
  });

  it('upserts updates in place instead of duplicating them', () => {
    let state = seedRoom(['i1']);
    state = applyRoomEvent(
      state,
      { type: 'incidentUpdateCreated', update: update('u1', 'i1', { body: 'first' }), at: 200 },
      200,
    );
    state = applyRoomEvent(
      state,
      { type: 'incidentUpdateCreated', update: update('u1', 'i1', { body: 'edited' }), at: 201 },
      201,
    );
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]!.body).toBe('edited');
  });

  it('a local create + its subscription echo collapse to one incident, one timeline update row, and one confirmed wire row', () => {
    let state = seedRoom(['i1']);
    // (the seed already put one incidentCreated row on the wire)
    const wireBefore = state.wire.length;
    // local REST write lands first
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 1_000, local: true }, 1_000);
    expect(state.updates).toHaveLength(1);
    expect(state.wire[0]).toMatchObject({ kind: 'incidentUpdateCreated', entityId: 'u1', local: true, confirmed: false });
    expect(state.wireTotal).toBe(wireBefore + 1);

    // the subscription echo arrives 312 ms later
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 1_312 }, 1_312);
    expect(state.updates).toHaveLength(1);
    expect(state.wire).toHaveLength(wireBefore + 1);
    expect(state.wireTotal).toBe(wireBefore + 1);
    expect(state.wire[0]).toMatchObject({ local: true, confirmed: true, latencyMs: 312 });
  });

  it('handles the echo winning the race: the later local event never adds a second wire row', () => {
    let state = seedRoom(['i1']);
    const wireBefore = state.wire.length;
    // echo first
    state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident('i2'), at: 2_000 }, 2_000);
    expect(state.wire[0]).toMatchObject({ kind: 'incidentCreated', entityId: 'i2', local: false, confirmed: true });
    // REST response lands after
    state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident('i2'), at: 1_990, local: true }, 2_010);
    expect(state.incidents.filter((i) => i.id === 'i2')).toHaveLength(1);
    expect(state.wire.filter((w) => w.entityId === 'i2')).toHaveLength(1);
    expect(state.wireTotal).toBe(wireBefore + 1);
  });

  it('confirms the matching pending local row even when another event arrived in between', () => {
    let state = seedRoom(['i1']);
    state = applyRoomEvent(state, { type: 'incidentUpdated', incident: incident('i1', { status: 'ACKNOWLEDGED' }), at: 1_000, local: true }, 1_000);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 1_100 }, 1_100);
    state = applyRoomEvent(state, { type: 'incidentUpdated', incident: incident('i1', { status: 'ACKNOWLEDGED' }), at: 1_250 }, 1_250);
    // seed row + confirmed local update + remote update-created = 3
    expect(state.wire).toHaveLength(3);
    expect(state.wireTotal).toBe(3);
    const confirmed = state.wire.find((w) => w.kind === 'incidentUpdated')!;
    expect(confirmed).toMatchObject({ local: true, confirmed: true, latencyMs: 250 });
    expect(state.wire.find((w) => w.kind === 'incidentUpdateCreated')).toMatchObject({ local: false, confirmed: true });
  });

  it('does not let a stale local pending row confirm against an unrelated later event', () => {
    let state = seedRoom(['i1']);
    state = applyRoomEvent(state, { type: 'incidentUpdated', incident: incident('i1'), at: 1_000, local: true }, 1_000);
    // 20 s later a remote update to the same incident must be its own row, not a confirmation
    state = applyRoomEvent(state, { type: 'incidentUpdated', incident: incident('i1'), at: 21_000 }, 21_000);
    // seed row + pending local + new remote row = 3; the stale pending row is not confirmed
    expect(state.wire).toHaveLength(3);
    expect(state.wire[0]).toMatchObject({ local: false, confirmed: true });
    expect(state.wire[1]).toMatchObject({ local: true, confirmed: false });
    expect(state.wire[2]).toMatchObject({ kind: 'incidentCreated', local: false });
  });
});

describe('deletes', () => {
  it('deleting an incident removes it and its timeline updates, leaving other incidents intact', () => {
    let state = seedRoom(['i1', 'i2']);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 10 }, 10);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u2', 'i2'), at: 11 }, 11);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u3', 'i1'), at: 12 }, 12);
    state = applyRoomEvent(state, { type: 'incidentDeleted', id: 'i1', at: 20 }, 20);
    expect(state.incidents.map((i) => i.id)).toEqual(['i2']);
    expect(state.updates.map((u) => u.id)).toEqual(['u2']);
    expect(state.wire[0]).toMatchObject({ kind: 'incidentDeleted', entityId: 'i1' });
  });

  it('deleting one update leaves the rest of the timeline alone', () => {
    let state = seedRoom(['i1']);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 10 }, 10);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u2', 'i1'), at: 11 }, 11);
    state = applyRoomEvent(state, { type: 'incidentUpdateDeleted', id: 'u1', at: 20 }, 20);
    expect(state.updates.map((u) => u.id)).toEqual(['u2']);
    expect(state.wire[0]).toMatchObject({ kind: 'incidentUpdateDeleted', entityId: 'u1' });
  });

  it('is idempotent: a delete event for an already removed incident keeps state stable', () => {
    const state = applyRoomEvent(seedRoom(['i1']), { type: 'incidentDeleted', id: 'i1', at: 20 }, 20);
    const again = applyRoomEvent(state, { type: 'incidentDeleted', id: 'i1', at: 21 }, 21);
    expect(again.incidents).toEqual([]);
    expect(again.wire).toHaveLength(2);
  });
});

describe('wire', () => {
  it('keeps the newest 20 rows, newest first, while wireTotal keeps counting', () => {
    let state = seedRoom(['i1']);
    for (let n = 0; n < 25; n++) {
      state = applyRoomEvent(
        state,
        { type: 'incidentUpdated', incident: incident('i1', { status: n % 2 ? 'OPEN' : 'ACKNOWLEDGED' }), at: 100 + n },
        100 + n,
      );
    }
    expect(state.wire).toHaveLength(WIRE_LIMIT);
    // 1 seed row + 25 updates; the oldest rows fall off the capped wire
    expect(state.wireTotal).toBe(26);
    // newest first: seq descends
    expect(state.wire[0]!.seq).toBeGreaterThan(state.wire[1]!.seq);
    expect(state.wire[0]!.at).toBe(124);
    expect(state.wire[19]!.at).toBe(105);
  });

  it('a remote created event is confirmed and labelled with the incident title', () => {
    const state = applyRoomEvent(EMPTY_ROOM, { type: 'incidentCreated', incident: incident('i1', { title: 'Checkout 502s' }), at: 1_000 }, 1_000);
    expect(state.wire[0]).toMatchObject({
      kind: 'incidentCreated',
      entityId: 'i1',
      local: false,
      confirmed: true,
      latencyMs: null,
      label: 'Checkout 502s',
    });
  });
});

describe('reconnect / snapshot reconciliation', () => {
  it('replaces membership with the snapshot (drops rows deleted while offline) and keeps the wire', () => {
    let state = seedRoom(['i1', 'i2']);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 10 }, 10);
    const wireBefore = state.wire.length;

    const snapshot = {
      incidents: [incident('i2'), incident('i3')], // i1 deleted while offline, i3 created while offline
      updates: [update('u1', 'i1'), update('u2', 'i3')], // u1 orphaned by the delete stays only if incident exists? snapshot is authoritative
    };
    const next = reconcileRoom(state, snapshot, [], 50);
    expect(next.incidents.map((i) => i.id)).toEqual(['i2', 'i3']);
    expect(next.updates.map((u) => u.id)).toEqual(['u1', 'u2']);
    expect(next.wire).toHaveLength(wireBefore);
    expect(next.wireTotal).toBe(state.wireTotal);
  });

  it('re-applies events buffered during the snapshot fetch on top of it, deduped by id', () => {
    let state = seedRoom(['i1']);
    const snapshot = { incidents: [incident('i1'), incident('i2')], updates: [update('u1', 'i2')] };
    const buffered: RoomEvent[] = [
      // an event that is also in the snapshot → upsert, not duplicate
      { type: 'incidentCreated', incident: incident('i2'), at: 30 },
      // an event that landed after the snapshot was read
      { type: 'incidentUpdateCreated', update: update('u2', 'i2'), at: 40 },
      { type: 'incidentUpdated', incident: incident('i1', { status: 'MITIGATING' }), at: 45 },
    ];
    const next = reconcileRoom(state, snapshot, buffered, 50);
    // severity-first sort: i2 (OPEN) before i1 (MITIGATING) — and no duplicates
    expect(next.incidents.map((i) => i.id)).toEqual(['i2', 'i1']);
    expect(next.incidents).toHaveLength(2);
    expect(next.incidents.find((i) => i.id === 'i1')!.status).toBe('MITIGATING');
    expect(next.updates.map((u) => u.id)).toEqual(['u1', 'u2']);
  });

  it('a refetch after reconnect never duplicates records that are in both the old state and the snapshot', () => {
    const state = applyRoomEvents(seedRoom(['i1', 'i2']), [
      { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 10 },
    ]);
    const snapshot = {
      incidents: [incident('i1'), incident('i2')].reverse(),
      updates: [update('u1', 'i1')],
    };
    const next = applySnapshot(state, snapshot);
    expect(next.incidents).toHaveLength(2);
    expect(next.updates).toHaveLength(1);
    expect(dedupeById(next.incidents)).toHaveLength(2);
  });
});

describe('the 24-signal soft cap', () => {
  it('counts Incident rows only (updates do not count)', () => {
    let state = EMPTY_ROOM;
    for (let n = 0; n < SIGNAL_CAP; n++) {
      state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident(`i${n}`), at: n }, n);
      state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update(`u${n}`, `i${n}`), at: n }, n);
    }
    expect(state.incidents).toHaveLength(SIGNAL_CAP);
    expect(state.updates).toHaveLength(SIGNAL_CAP);
    expect(canRaiseSignal(state)).toBe(false);
    expect(signalsRemaining(state)).toBe(0);
  });

  it('allows raises up to 23 signals and locks at 24', () => {
    let state = EMPTY_ROOM;
    for (let n = 0; n < SIGNAL_CAP - 1; n++) {
      state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident(`i${n}`), at: n }, n);
    }
    expect(canRaiseSignal(state)).toBe(true);
    expect(signalsRemaining(state)).toBe(1);
    state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident('last'), at: 50 }, 50);
    expect(state.incidents).toHaveLength(SIGNAL_CAP);
    expect(canRaiseSignal(state)).toBe(false);
  });

  it('frees a slot again after a delete (and is not a server-side cap: an extra row still renders)', () => {
    let state = EMPTY_ROOM;
    for (let n = 0; n < SIGNAL_CAP; n++) {
      state = applyRoomEvent(state, { type: 'incidentCreated', incident: incident(`i${n}`), at: n }, n);
    }
    const afterDelete = applyRoomEvent(state, { type: 'incidentDeleted', id: 'i0', at: 99 }, 99);
    expect(canRaiseSignal(afterDelete)).toBe(true);
    expect(signalsRemaining(afterDelete)).toBe(1);

    // Two tabs raising at 23 can push the room over the UI cap; it still renders.
    const over = applyRoomEvent(afterDelete, { type: 'incidentCreated', incident: incident('over-1'), at: 100 }, 100);
    expect(over.incidents).toHaveLength(SIGNAL_CAP);
    const over2 = applyRoomEvent(over, { type: 'incidentCreated', incident: incident('over-2'), at: 101 }, 101);
    expect(over2.incidents).toHaveLength(SIGNAL_CAP + 1);
    expect(canRaiseSignal(over2)).toBe(false);
    expect(signalsRemaining(over2)).toBe(0);
  });
});

describe('defensive field accessors', () => {
  it('falls back gracefully for missing severity/status', () => {
    expect(severityOf(incident('x', { severity: undefined }))).toBe('SEV4');
    expect(statusOf(incident('x', { status: undefined }))).toBe('OPEN');
    expect(severityOf(incident('x', { severity: 'SEV1' }))).toBe('SEV1');
    expect(statusOf(incident('x', { status: 'RESOLVED' }))).toBe('RESOLVED');
  });

  it('scopes timeline updates by the scalar incidentId', () => {
    let state = seedRoom(['i1', 'i2']);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u1', 'i1'), at: 1 }, 1);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u2', 'i2'), at: 2 }, 2);
    state = applyRoomEvent(state, { type: 'incidentUpdateCreated', update: update('u3', 'i1'), at: 3 }, 3);
    expect(updatesForIncident(state.updates, 'i1').map((u) => u.id)).toEqual(['u1', 'u3']);
    expect(updatesForIncident(state.updates, 'i2').map((u) => u.id)).toEqual(['u2']);
    expect(updatesForIncident(state.updates, 'missing')).toEqual([]);
  });
});
