import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Incident, IncidentUpdate } from '../flxbl/_generated/entities';
import { createBeaconClient, fetchSnapshot } from '../flxbl/api';
import {
  EMPTY_ROOM,
  SIGNAL_CAP,
  applyRoomEvent,
  applyRoomEvents,
  canRaiseSignal,
  reconcileRoom,
  severityOf,
  statusOf,
  updatesForIncident,
  type RoomEvent,
  type RoomState,
  type Status,
  type UpdateKind,
} from '../lib/room';
import { createBeaconLive, type RealtimeStatus } from '../lib/live';
import {
  errorMessage,
  errorStatus,
  getStoredToken,
  readAuthor,
  writeAuthor,
  type Session,
} from '../lib/session';
import {
  SEVERITIES,
  UPDATE_KINDS,
  clockTime,
  excerpt,
  fullTime,
  initials,
  kindLabel,
  severityLabel,
  shortId,
  statusDescription,
  statusLabel,
  timeAgo,
} from '../lib/format';
import { WORKSPACE_LABEL } from '../lib/demo';
import { LiveWire } from './LiveWire';
import { REALTIME_DOCS_URL, SdkSnippet } from './SdkSnippet';
import { RaiseSignalDialog, type RaiseSignalValues } from './RaiseSignalDialog';
import { ConfirmDialog } from './ConfirmDialog';
import {
  BeaconMark,
  IconArrowLeft,
  IconArrowUpRight,
  IconClose,
  IconInfo,
  IconPlus,
  IconRefresh,
  IconSend,
  IconSignOut,
  IconTrash,
  IconWifi,
} from './Icons';

interface RoomProps {
  session: Session;
  onSignOut: () => void;
  onAuthLost: () => void;
}

interface Flash {
  kind: 'info' | 'error';
  text: string;
}

type DialogState =
  | { type: 'raise' }
  | { type: 'delete-incident'; id: string }
  | { type: 'delete-update'; id: string };

type LoadState = 'loading' | 'ready' | 'error';

const CONNECTION_COPY: Record<RealtimeStatus, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
};

function ConnectionPill({ status }: { status: RealtimeStatus }) {
  return (
    <span
      className={`conn-pill conn-pill--${status}`}
      data-testid="connection-pill"
      data-state={status}
      role="status"
      aria-live="polite"
      aria-label={`Live connection: ${CONNECTION_COPY[status]}`}
    >
      <span className="conn-dot" aria-hidden="true" />
      {CONNECTION_COPY[status]}
    </span>
  );
}

function RoomSkeleton() {
  return (
    <div className="room-main" data-testid="room-loading" aria-busy="true" aria-live="polite">
      <div className="room-grid room-grid--skeleton">
        <div className="signals-col">
          <div className="skeleton-line skeleton-line--title" />
          <div className="skeleton-block" />
          <div className="skeleton-block skeleton-block--tall" />
          <div className="skeleton-block skeleton-block--tall" />
        </div>
        <div className="detail-col">
          <div className="skeleton-line skeleton-line--eyebrow" />
          <div className="skeleton-line skeleton-line--hero" />
          <div className="skeleton-line skeleton-line--hero skeleton-line--short" />
          <div className="skeleton-block skeleton-block--tall" />
          <div className="skeleton-block skeleton-block--tall" />
        </div>
        <div className="wire-col">
          <div className="skeleton-line skeleton-line--title" />
          <div className="skeleton-block" />
        </div>
      </div>
      <p className="skeleton-caption">
        <span className="conn-dot conn-dot--pulse" aria-hidden="true" /> Loading the room from FLXBL…
      </p>
    </div>
  );
}

/**
 * The room. One orchestration component owns:
 *  - the initial snapshot fetch + every reconnect refetch (buffered deltas →
 *    snapshot → buffered deltas applied on top, deduped by id);
 *  - the realtime adapter lifecycle (5 subscriptions, connection status,
 *    4401 → re-login, debug hook);
 *  - local writes (raise signal, status changes, post update, deletes) which
 *    update the UI immediately and are confirmed in place by the subscription
 *    echo — so a local write and its event never produce a duplicate.
 */
export function Room({ session, onSignOut, onAuthLost }: RoomProps) {
  const db = useMemo(() => createBeaconClient(session.accessToken), [session.accessToken]);

  const [room, setRoom] = useState<RoomState>(EMPTY_ROOM);
  const roomRef = useRef(room);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const loadStateRef = useRef<LoadState>('loading');
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [connection, setConnection] = useState<RealtimeStatus>('connecting');
  const connectionRef = useRef<RealtimeStatus>('connecting');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches,
  );
  const [wireOpen, setWireOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [announce, setAnnounce] = useState('');
  const [refetching, setRefetching] = useState(false);
  const [updateBody, setUpdateBody] = useState('');
  const [updateKind, setUpdateKind] = useState<UpdateKind>('NOTE');
  const [author, setAuthor] = useState(() => readAuthor());
  const [postError, setPostError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const liveRef = useRef<ReturnType<typeof createBeaconLive> | null>(null);
  const bufferRef = useRef<{ active: boolean; events: RoomEvent[] }>({ active: false, events: [] });
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const loadRoomRef = useRef<(mode: 'initial' | 'replace') => Promise<boolean>>(async () => false);
  const refresh = useCallback(() => {
    void loadRoomRef.current('replace');
  }, []);

  const showFlash = useCallback((kind: Flash['kind'], text: string) => {
    setFlash({ kind, text });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    if (kind === 'info') {
      flashTimer.current = setTimeout(() => setFlash(null), 6000);
    }
  }, []);

  // ---- snapshot fetch: initial load + reconnect refetch -------------------
  const loadRoom = useCallback(
    async (mode: 'initial' | 'replace'): Promise<boolean> => {
      if (bufferRef.current.active) return false;
      bufferRef.current = { active: true, events: [] };
      if (mode === 'initial') {
        loadStateRef.current = 'loading';
        setLoadState('loading');
      } else {
        setRefetching(true);
      }
      try {
        const snapshot = await fetchSnapshot(db);
        const buffered = bufferRef.current.events;
        bufferRef.current = { active: false, events: [] };
        // Snapshot is authoritative for membership; deltas that landed while
        // the request was in flight are re-applied on top, deduped by id.
        setRoom((prev) => reconcileRoom(prev, snapshot, buffered, Date.now()));
        setLoadError('');
        loadStateRef.current = 'ready';
        setLoadState('ready');
        return true;
      } catch (err) {
        const buffered = bufferRef.current.events;
        bufferRef.current = { active: false, events: [] };
        if (buffered.length) setRoom((prev) => applyRoomEvents(prev, buffered, Date.now()));
        if (errorStatus(err) === 401) {
          onAuthLost();
          return false;
        }
        if (mode === 'initial') {
          loadStateRef.current = 'error';
          setLoadState('error');
          setLoadError(errorMessage(err, 'Could not load the room.'));
        } else {
          showFlash('error', 'Could not refresh the room after reconnecting. Events still arrive live — press Resync to retry.');
        }
        return false;
      } finally {
        if (mode !== 'initial') setRefetching(false);
      }
    },
    [db, onAuthLost, showFlash],
  );
  loadRoomRef.current = loadRoom;

  useEffect(() => {
    void loadRoom('initial');
  }, [loadRoom, reloadKey]);

  // ---- refs kept in sync for the debug hook + event handlers --------------
  useEffect(() => {
    roomRef.current = room;
  }, [room]);
  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);
  useEffect(() => {
    if (flashTimer.current) {
      // keep the timer alive across renders; cleared on unmount below
    }
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, []);

  // ---- responsive -----------------------------------------------------------
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // ---- subscription events → room reducer ----------------------------------
  const handleRoomEvent = useCallback((event: RoomEvent) => {
    if (bufferRef.current.active) {
      bufferRef.current.events.push(event);
      return;
    }
    setRoom((prev) => applyRoomEvent(prev, event, Date.now()));
    if (event.type === 'incidentCreated') {
      setAnnounce(`New signal: ${event.incident.title}`);
    } else if (event.type === 'incidentDeleted') {
      setSelectedId((prev) => (prev === event.id ? null : prev));
    }
  }, []);

  const handleStatus = useCallback((next: RealtimeStatus) => {
    setConnection(next);
    if (next === 'live') {
      setLiveError(null);
    }
  }, []);

  const handleSubscriptionError = useCallback((_kind: string, message: string) => {
    setLiveError(message);
  }, []);

  // ---- realtime lifecycle ---------------------------------------------------
  useEffect(() => {
    if (loadState !== 'ready') return;
    const live = createBeaconLive({
      getAccessToken: getStoredToken,
      handlers: {
        onEvent: handleRoomEvent,
        onStatus: handleStatus,
        onAuthLost,
        onRefetch: refresh,
        onSubscriptionError: handleSubscriptionError,
      },
    });
    liveRef.current = live;
    live.start();
    return () => {
      live.stop();
      if (liveRef.current === live) liveRef.current = null;
    };
  }, [loadState, handleRoomEvent, handleStatus, onAuthLost, refresh, handleSubscriptionError]);

  // Browser connectivity: a real offline gap pauses the socket; coming back
  // online creates a fresh client and resyncs on its first connected event.
  useEffect(() => {
    if (loadState !== 'ready') return;
    const onOffline = () => liveRef.current?.pause();
    const onOnline = () => liveRef.current?.resume();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [loadState]);

  // ---- derived --------------------------------------------------------------
  const incidents = room.incidents;
  const selectedIncident = incidents.find((i) => i.id === selectedId) ?? incidents[0] ?? null;
  const effectiveId = selectedIncident?.id ?? null;
  const timeline = effectiveId ? updatesForIncident(room.updates, effectiveId) : [];
  const atCap = !canRaiseSignal(room);
  const remaining = Math.max(0, SIGNAL_CAP - incidents.length);
  const updateCountByIncident = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of room.updates) counts.set(u.incidentId, (counts.get(u.incidentId) ?? 0) + 1);
    return counts;
  }, [room.updates]);

  const effectiveIdRef = useRef<string | null>(effectiveId);
  useEffect(() => {
    effectiveIdRef.current = effectiveId;
  }, [effectiveId]);

  // Debug surface used by the showcase smoke tests + README. Read-only except
  // the socket controls; carries no secrets and exposes no data beyond counts.
  useEffect(() => {
    const w = window as unknown as { __beaconDebug?: unknown };
    w.__beaconDebug = {
      forceDisconnect: () => liveRef.current?.forceDisconnect(),
      pause: () => liveRef.current?.pause(),
      resume: () => liveRef.current?.resume(),
      reconnect: () => liveRef.current?.restart(),
      status: () => connectionRef.current,
      state: () => ({
        connection: connectionRef.current,
        loadState: loadStateRef.current,
        incidents: roomRef.current.incidents.length,
        updates: roomRef.current.updates.length,
        wireTotal: roomRef.current.wireTotal,
        selectedId: effectiveIdRef.current,
        wire: roomRef.current.wire.map((w) => ({
          seq: w.seq,
          kind: w.kind,
          entityId: w.entityId,
          local: w.local,
          confirmed: w.confirmed,
          latencyMs: w.latencyMs,
          at: w.at,
          version: w.version ?? null,
        })),
      }),
    };
    return () => {
      delete w.__beaconDebug;
    };
  }, []);

  // ---- local writes ---------------------------------------------------------
  const dispatchLocal = useCallback((event: RoomEvent) => {
    // Every event dispatched here is this tab's own REST result: mark it local
    // so the wire shows a pending row that the subscription echo confirms in
    // place (and an echo that won the race never produces a second row).
    const localEvent = { ...event, local: true } as RoomEvent;
    if (bufferRef.current.active) {
      bufferRef.current.events.push(localEvent);
      return;
    }
    setRoom((prev) => applyRoomEvent(prev, localEvent, Date.now()));
  }, []);

  const raiseSignal = async (values: RaiseSignalValues): Promise<void> => {
    if (!canRaiseSignal(roomRef.current)) {
      throw new Error(`The room is full — ${SIGNAL_CAP} signals. Resolve or delete a signal to raise another.`);
    }
    let created: Incident;
    try {
      created = await db.incidents.create({
        title: values.title,
        ...(values.summary ? { summary: values.summary } : {}),
        severity: values.severity,
        status: 'OPEN',
        ...(values.service ? { service: values.service } : {}),
        ...(values.commander ? { commander: values.commander } : {}),
        openedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (errorStatus(err) === 401) onAuthLost();
      throw err;
    }
    dispatchLocal({ type: 'incidentCreated', incident: created });
    setSelectedId(created.id);
    setMobileDetail(true);
    setDialog(null);
    setPostError(null);
    setAnnounce(`Signal raised: ${created.title}`);
    showFlash('info', `Signal raised — ${created.title}. It is on its way to every tab.`);
  };

  const changeStatus = async (incident: Incident, next: Status): Promise<void> => {
    if (busyRef.current) return;
    const key = `status:${incident.id}:${next}`;
    busyRef.current = key;
    setBusy(key);
    try {
      let updated: Incident;
      try {
        updated = await db.incidents.update(incident.id, { status: next });
      } catch (err) {
        if (errorStatus(err) === 401) {
          onAuthLost();
          return;
        }
        if (errorStatus(err) === 404) {
          dispatchLocal({ type: 'incidentDeleted', id: incident.id });
          showFlash('info', 'That signal was already deleted in another tab — removed it from your list.');
          return;
        }
        throw err;
      }
      dispatchLocal({ type: 'incidentUpdated', incident: updated });
      setAnnounce(`Signal is now ${statusLabel(next)}`);
    } catch (err) {
      showFlash('error', errorMessage(err, 'Could not change the signal status. Try again.'));
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  };

  const postUpdate = async (): Promise<void> => {
    if (!selectedIncident || busyRef.current) return;
    const body = updateBody.trim();
    if (!body) {
      setPostError('Write an update before posting.');
      composerRef.current?.focus();
      return;
    }
    const key = `update:${selectedIncident.id}`;
    busyRef.current = key;
    setBusy(key);
    setPostError(null);
    try {
      let created: IncidentUpdate;
      try {
        created = await db.incidentUpdates.create({
          incidentId: selectedIncident.id,
          body,
          ...(author.trim() ? { author: author.trim() } : {}),
          kind: updateKind,
        });
      } catch (err) {
        if (errorStatus(err) === 401) {
          onAuthLost();
          return;
        }
        throw err;
      }
      writeAuthor(author);
      dispatchLocal({ type: 'incidentUpdateCreated', update: created });
      setUpdateBody('');
      setAnnounce('Update posted to the timeline');
      composerRef.current?.focus();
    } catch (err) {
      setPostError(errorMessage(err, 'The update could not be posted. Try again.'));
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  };

  const performDeleteIncident = async (incident: Incident): Promise<void> => {
    try {
      await db.incidents.delete(incident.id);
    } catch (err) {
      if (errorStatus(err) === 401) onAuthLost();
      throw err;
    }
    dispatchLocal({ type: 'incidentDeleted', id: incident.id });
    setDialog(null);
    setSelectedId((prev) => (prev === incident.id ? null : prev));
    setMobileDetail(false);
    setAnnounce('Signal deleted');
    showFlash('info', 'Signal deleted — it is being removed from every open tab.');
  };

  const performDeleteUpdate = async (update: IncidentUpdate): Promise<void> => {
    try {
      await db.incidentUpdates.delete(update.id);
    } catch (err) {
      if (errorStatus(err) === 401) onAuthLost();
      throw err;
    }
    dispatchLocal({ type: 'incidentUpdateDeleted', id: update.id });
    setDialog(null);
    setAnnounce('Update deleted');
    showFlash('info', 'Timeline update deleted.');
  };

  const selectIncident = (id: string) => {
    setSelectedId(id);
    setMobileDetail(true);
    setPostError(null);
  };

  const deleteIncidentTarget =
    dialog?.type === 'delete-incident' ? incidents.find((i) => i.id === dialog.id) ?? null : null;
  const deleteUpdateTarget =
    dialog?.type === 'delete-update' ? room.updates.find((u) => u.id === dialog.id) ?? null : null;

  const sev = selectedIncident ? severityOf(selectedIncident) : null;
  const st = selectedIncident ? statusOf(selectedIncident) : null;

  return (
    <div className="room-shell" data-testid="room-shell">
      <a className="skip-link" href="#incident-detail-anchor">
        Skip to the selected signal
      </a>

      <header className="topbar">
        <div className="topbar-left">
          <a className="brand" href={import.meta.env.BASE_URL} aria-label="Beacon — back to the room">
            <BeaconMark size={30} />
            <span className="brand-word">Beacon</span>
          </a>
          <span className="topbar-rule" aria-hidden="true" />
          <span className="topbar-kicker">Live incident room</span>
          <span className="topbar-workspace" title="Shared demo workspace">
            <span className="workspace-dot" aria-hidden="true" />
            {WORKSPACE_LABEL}
          </span>
        </div>
        <div className="topbar-right">
          <ConnectionPill status={connection} />
          <button
            type="button"
            className="btn btn-ghost btn-sm topbar-action"
            onClick={() => window.open(window.location.href, '_blank', 'noopener')}
            data-testid="open-second-tab"
          >
            Open a second tab <IconArrowUpRight size={13} />
          </button>
          <a className="btn btn-ghost btn-sm topbar-action" href="#under-the-hood" data-testid="how-it-works-link">
            How it works
          </a>
          <button
            type="button"
            className="icon-btn"
            onClick={onSignOut}
            aria-label="Sign out of the demo room"
            title="Sign out"
            data-testid="sign-out-button"
          >
            <IconSignOut size={16} />
          </button>
        </div>
      </header>

      <div className="room-banner" data-testid="room-banner" role="note">
        <div className="room-banner-left">
          <span className="banner-tag">Shared demo room</span>
          <span className="banner-text">
            Fictional Kestrel Systems data. Anyone with the published demo login can read and change this room — don’t
            enter anything real. Nothing is replayed after a disconnect.
          </span>
        </div>
        <div className="room-banner-right">
          <span
            className="signal-count"
            data-testid="signal-count"
            data-count={incidents.length}
            data-cap={SIGNAL_CAP}
            aria-label={`${incidents.length} of ${SIGNAL_CAP} signals`}
          >
            <strong>{incidents.length}</strong> / {SIGNAL_CAP} signals
          </span>
          <span className="cap-bar" aria-hidden="true">
            <span
              className="cap-bar-fill"
              style={{ width: `${Math.min(100, (incidents.length / SIGNAL_CAP) * 100)}%` }}
            />
          </span>
        </div>
      </div>

      {connection === 'reconnecting' ? (
        <div className="live-banner live-banner--reconnecting" role="status" data-testid="live-banner">
          <IconRefresh size={14} className="spin" aria-hidden="true" />
          <span>
            Live updates paused — reconnecting… Changes you make now are still saved; the room resyncs with a fresh
            snapshot when the socket returns.
          </span>
        </div>
      ) : connection === 'offline' ? (
        <div className="live-banner live-banner--offline" role="alert" data-testid="live-banner">
          <IconWifi size={14} aria-hidden="true" />
          <span>Offline — live updates are paused. Reconnect to resync the room.</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => liveRef.current?.restart()}
            data-testid="reconnect-button"
          >
            Reconnect
          </button>
        </div>
      ) : null}

      {liveError ? (
        <div className="live-banner live-banner--error" role="alert" data-testid="live-error-banner">
          <IconInfo size={14} aria-hidden="true" />
          <span>Live updates reported an error: {liveError}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setLiveError(null);
              liveRef.current?.restart();
            }}
            data-testid="live-error-reconnect"
          >
            Reconnect live
          </button>
        </div>
      ) : null}

      {flash ? (
        <div
          className={`flash flash--${flash.kind}`}
          role={flash.kind === 'error' ? 'alert' : 'status'}
          data-testid="room-flash"
        >
          <span>{flash.text}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss message" onClick={() => setFlash(null)}>
            <IconClose size={14} />
          </button>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="live-announcer">
        {announce}
      </div>

      {loadState === 'loading' ? (
        <RoomSkeleton />
      ) : loadState === 'error' ? (
        <div className="room-fatal" data-testid="room-error" role="alert">
          <p className="eyebrow">Couldn’t open the room</p>
          <h1 className="room-fatal-title">The room didn’t answer.</h1>
          <p className="room-fatal-body">{loadError}</p>
          <div className="room-fatal-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadKey((k) => k + 1)}
              data-testid="room-retry"
            >
              <IconRefresh size={14} /> Try again
            </button>
            <button type="button" className="btn btn-ghost" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <main className="room-main" data-testid="room" data-ready="true">
          <div
            className="room-grid"
            data-view={mobileDetail ? 'detail' : 'list'}
            data-testid="room-grid"
            data-narrow={narrow ? 'true' : 'false'}
          >
            {/* ------------------------------ Signals ------------------------------ */}
            <section className="signals-col" aria-labelledby="signals-title">
              <div className="col-head">
                <h2 id="signals-title" className="col-title">
                  Signals <span className="count-badge" data-testid="signal-list-count">{incidents.length}</span>
                </h2>
                <span className="col-sub">active first</span>
              </div>

              <div className="raise-wrap">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => setDialog({ type: 'raise' })}
                  disabled={atCap || loadState !== 'ready'}
                  data-testid="raise-signal-button"
                  aria-describedby={atCap ? 'signal-cap-message' : undefined}
                >
                  <IconPlus size={15} /> Raise a signal
                </button>
                {atCap ? (
                  <p className="cap-message" id="signal-cap-message" data-testid="signal-cap-message" role="status">
                    <IconInfo size={13} aria-hidden="true" /> Room full — {SIGNAL_CAP} signals. Resolve or delete a
                    signal to raise another.
                  </p>
                ) : null}
              </div>

              {incidents.length === 0 ? (
                <div className="signals-empty" data-testid="signals-empty">
                  <p className="empty-title">The room is quiet.</p>
                  <p>
                    No signals yet. Raise the first one — it will appear in every open tab the moment it lands.
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setDialog({ type: 'raise' })}
                    disabled={atCap}
                  >
                    <IconPlus size={14} /> Raise the first signal
                  </button>
                </div>
              ) : (
                <ul className="incident-list" data-testid="incident-list" role="list" aria-label="Signals">
                  {incidents.map((incident) => {
                    const itemSev = severityOf(incident);
                    const itemStatus = statusOf(incident);
                    const active = effectiveId === incident.id;
                    const count = updateCountByIncident.get(incident.id) ?? 0;
                    return (
                      <li key={incident.id}>
                        <button
                          type="button"
                          className={`incident-card${active ? ' is-selected' : ''}`}
                          data-testid="incident-item"
                          data-incident-id={incident.id}
                          data-status={itemStatus}
                          data-severity={itemSev}
                          data-selected={active ? 'true' : 'false'}
                          aria-current={active ? 'true' : undefined}
                          onClick={() => selectIncident(incident.id)}
                        >
                          <span className="incident-card-top">
                            <span className={`chip chip--sev sev-${itemSev.toLowerCase()}`}>{itemSev}</span>
                            <span className={`chip chip--status st-${itemStatus.toLowerCase()}`}>
                              <span className="chip-dot" aria-hidden="true" />
                              {statusLabel(itemStatus)}
                            </span>
                            <span className="incident-age" title={fullTime(incident.openedAt ?? incident.createdAt)}>
                              {timeAgo(incident.openedAt ?? incident.createdAt, now)}
                            </span>
                          </span>
                          <span className="incident-title">{incident.title}</span>
                          <span className="incident-card-bottom">
                            <span className="incident-service">{incident.service || 'service unset'}</span>
                            <span className="incident-updates">
                              {count} {count === 1 ? 'update' : 'updates'}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <p className="col-foot">
                One signal = one Incident. A <strong>{SIGNAL_CAP}-signal soft cap</strong> is enforced in this UI only —{' '}
                {remaining > 0 ? `${remaining} slot${remaining === 1 ? '' : 's'} left.` : 'the room is at its cap.'} Timeline
                updates don’t count.
              </p>
            </section>

            {/* ------------------------------ Detail ------------------------------- */}
            <section className="detail-col" aria-labelledby={selectedIncident ? 'incident-detail-title' : 'detail-empty-title'}>
              <span id="incident-detail-anchor" tabIndex={-1} />
              {selectedIncident ? (
                <article
                  className="incident-detail"
                  data-testid="incident-detail"
                  data-incident-id={selectedIncident.id}
                  data-status={st ?? 'OPEN'}
                  data-severity={sev ?? 'SEV4'}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm mobile-back"
                    onClick={() => setMobileDetail(false)}
                    data-testid="mobile-back-button"
                  >
                    <IconArrowLeft size={14} /> All signals
                  </button>

                  <header className="detail-head">
                    <div className="detail-chips">
                      <span
                        className={`chip chip--sev chip--lg sev-${(sev ?? 'SEV4').toLowerCase()}`}
                        data-testid="incident-detail-severity"
                      >
                        {sev}
                      </span>
                      <span className={`chip chip--status chip--lg st-${(st ?? 'OPEN').toLowerCase()}`}>
                        <span className="chip-dot" aria-hidden="true" />
                        {statusLabel(st ?? undefined)}
                      </span>
                      <span className="detail-id" title={`Incident id ${selectedIncident.id}`}>
                        #{shortId(selectedIncident.id)}
                      </span>
                      {refetching ? (
                        <span className="refetching" data-testid="refetching-indicator">
                          <IconRefresh size={12} className="spin" aria-hidden="true" /> resyncing…
                        </span>
                      ) : null}
                    </div>

                    <h1 className="detail-title" id="incident-detail-title" data-testid="incident-detail-title">
                      {selectedIncident.title}
                    </h1>

                    <dl className="detail-meta">
                      <div>
                        <dt>Service</dt>
                        <dd data-testid="incident-detail-service">{selectedIncident.service || '—'}</dd>
                      </div>
                      <div>
                        <dt>Commander</dt>
                        <dd data-testid="incident-detail-commander">{selectedIncident.commander || 'Unassigned'}</dd>
                      </div>
                      <div>
                        <dt>Opened</dt>
                        <dd data-testid="incident-detail-opened" title={fullTime(selectedIncident.openedAt)}>
                          {selectedIncident.openedAt ? timeAgo(selectedIncident.openedAt, now) : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd data-testid="incident-detail-status">{statusLabel(st ?? undefined)}</dd>
                      </div>
                    </dl>

                    {selectedIncident.summary ? (
                      <p className="detail-summary" data-testid="incident-detail-summary">
                        {selectedIncident.summary}
                      </p>
                    ) : null}

                    <div className="detail-actions" role="group" aria-label="Signal status actions">
                      {st === 'OPEN' ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void changeStatus(selectedIncident, 'ACKNOWLEDGED')}
                          disabled={busy !== null}
                          data-testid="acknowledge-button"
                        >
                          Acknowledge
                        </button>
                      ) : null}
                      {st === 'OPEN' || st === 'ACKNOWLEDGED' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void changeStatus(selectedIncident, 'MITIGATING')}
                          disabled={busy !== null}
                          data-testid="mitigate-button"
                        >
                          Start mitigating
                        </button>
                      ) : null}
                      {st !== 'RESOLVED' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void changeStatus(selectedIncident, 'RESOLVED')}
                          disabled={busy !== null}
                          data-testid="resolve-button"
                        >
                          Resolve
                        </button>
                      ) : null}
                      {st === 'RESOLVED' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void changeStatus(selectedIncident, 'OPEN')}
                          disabled={busy !== null}
                          data-testid="reopen-button"
                        >
                          Reopen
                        </button>
                      ) : null}
                      <span className="detail-actions-spacer" />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-danger-quiet"
                        onClick={() => setDialog({ type: 'delete-incident', id: selectedIncident.id })}
                        disabled={busy !== null}
                        data-testid="delete-incident-button"
                      >
                        <IconTrash size={13} /> Delete signal
                      </button>
                    </div>
                    <p className="status-help">{statusDescription(st ?? undefined)}</p>
                  </header>

                  <section className="timeline" aria-labelledby="timeline-title">
                    <div className="timeline-head">
                      <h2 id="timeline-title" className="col-title">
                        Timeline{' '}
                        <span className="count-badge" data-testid="update-count">
                          {timeline.length}
                        </span>
                      </h2>
                      <span className="col-sub">oldest → newest</span>
                    </div>

                    {timeline.length === 0 ? (
                      <div className="timeline-empty" data-testid="updates-empty">
                        <p>No updates yet. Post the first one — it lands in every open tab’s timeline.</p>
                      </div>
                    ) : (
                      <ol className="update-list" data-testid="update-list" role="list" aria-label="Timeline updates">
                        {timeline.map((update) => {
                          const kind = update.kind ?? 'NOTE';
                          const who = update.author || 'Anonymous responder';
                          return (
                            <li
                              key={update.id}
                              className="update-item"
                              data-testid="update-item"
                              data-update-id={update.id}
                              data-kind={kind}
                            >
                              <div className="update-head">
                                <span className={`chip chip--kind kind-${kind.toLowerCase()}`}>{kindLabel(kind)}</span>
                                <span className="update-initials" aria-hidden="true">
                                  {initials(who)}
                                </span>
                                <span className="update-author">{who}</span>
                                <time
                                  className="update-time"
                                  dateTime={update.createdAt}
                                  title={fullTime(update.createdAt)}
                                >
                                  {clockTime(update.createdAt)}
                                </time>
                                <button
                                  type="button"
                                  className="icon-btn icon-btn--danger update-delete"
                                  aria-label={`Delete update by ${who}`}
                                  title="Delete update"
                                  onClick={() => setDialog({ type: 'delete-update', id: update.id })}
                                  disabled={busy !== null}
                                  data-testid="update-delete-button"
                                >
                                  <IconTrash size={14} />
                                </button>
                              </div>
                              <p className="update-body">{update.body}</p>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </section>

                  <form
                    className="composer"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void postUpdate();
                    }}
                    aria-label="Post an update"
                    data-testid="update-composer"
                  >
                    <div className="composer-head">
                      <h2 className="col-title">Post an update</h2>
                      <span className="col-sub">note · mitigation · root cause</span>
                    </div>
                    <label className="sr-only" htmlFor="update-body-input">
                      Update body
                    </label>
                    <textarea
                      ref={composerRef}
                      id="update-body-input"
                      className="input textarea composer-body"
                      data-testid="update-body"
                      placeholder="What changed? Add context for the next responder…"
                      rows={3}
                      maxLength={1000}
                      value={updateBody}
                      onChange={(event) => setUpdateBody(event.target.value)}
                      onKeyDown={(event) => {
                        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                          event.preventDefault();
                          void postUpdate();
                        }
                      }}
                    />
                    <div className="composer-row">
                      <label className="sr-only" htmlFor="update-author-input">
                        Your name
                      </label>
                      <input
                        id="update-author-input"
                        className="input composer-author"
                        data-testid="update-author"
                        type="text"
                        placeholder="Your name (optional)"
                        maxLength={60}
                        autoComplete="off"
                        value={author}
                        onChange={(event) => setAuthor(event.target.value)}
                      />
                      <label className="sr-only" htmlFor="update-kind-select">
                        Update kind
                      </label>
                      <select
                        id="update-kind-select"
                        className="input select composer-kind"
                        data-testid="update-kind"
                        value={updateKind}
                        onChange={(event) => setUpdateKind(event.target.value as UpdateKind)}
                      >
                        {UPDATE_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {kindLabel(k)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="btn btn-primary composer-submit"
                        data-testid="post-update-button"
                        disabled={busy !== null || !updateBody.trim()}
                      >
                        <IconSend size={14} />
                        {busy === `update:${selectedIncident.id}` ? 'Posting…' : 'Post update'}
                      </button>
                    </div>
                    {postError ? (
                      <p className="form-error" role="alert" data-testid="update-error">
                        {postError}
                      </p>
                    ) : null}
                    <p className="composer-hint">⌘/Ctrl + Enter to post. Timeline updates are shared and immediately visible to everyone in the room.</p>
                  </form>
                </article>
              ) : (
                <div className="detail-empty" data-testid="detail-empty">
                  <p className="eyebrow">No signal selected</p>
                  <h1 className="detail-empty-title" id="detail-empty-title">
                    The room is quiet.
                  </h1>
                  <p>
                    There are no signals in this workspace yet. Raise the first one and it will appear in every open tab
                    the moment the subscription event lands.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setDialog({ type: 'raise' })}
                    disabled={atCap}
                    data-testid="detail-empty-raise"
                  >
                    <IconPlus size={15} /> Raise a signal
                  </button>
                </div>
              )}
            </section>

            {/* ------------------------------ Live wire ---------------------------- */}
            <aside className="wire-col" aria-label="Live wire">
              <LiveWire
                wire={room.wire}
                wireTotal={room.wireTotal}
                narrow={narrow}
                open={wireOpen}
                onToggle={setWireOpen}
              />
              <div className="wire-aside-card" data-testid="second-tab-card">
                <p className="eyebrow">Try it in two tabs</p>
                <p>
                  Open this room in a second tab (or another browser). Raise a signal, post an update, resolve or
                  delete it in one — the other tab follows within a second, without a reload.
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-block"
                  onClick={() => window.open(window.location.href, '_blank', 'noopener')}
                >
                  Open a second tab <IconArrowUpRight size={13} />
                </button>
              </div>
            </aside>
          </div>

          <SdkSnippet />

          <footer className="room-foot">
            <span>
              Beacon — a FLXBL showcase · React 19 · Vite · <code>@sarbu89/client/realtime</code> +{' '}
              <code>graphql-ws</code>
            </span>
            <span className="room-foot-right">
              {WORKSPACE_LABEL} · shared demo workspace ·{' '}
              <a href={REALTIME_DOCS_URL} target="_blank" rel="noopener noreferrer">
                Realtime docs <span aria-hidden="true">#realtime</span> <IconArrowUpRight size={12} />
              </a>
            </span>
          </footer>
        </main>
      )}

      {/* ------------------------------ Dialogs -------------------------------- */}
      {dialog?.type === 'raise' ? (
        <RaiseSignalDialog
          onClose={() => setDialog(null)}
          onSubmit={raiseSignal}
          defaultCommander={author.trim()}
          used={incidents.length}
          cap={SIGNAL_CAP}
        />
      ) : null}

      {dialog?.type === 'delete-incident' && deleteIncidentTarget ? (
        <ConfirmDialog
          title="Delete this signal?"
          body={`“${excerpt(deleteIncidentTarget.title, 90)}” and its ${updateCountByIncident.get(deleteIncidentTarget.id) ?? 0} timeline update(s) will be removed from the shared room for everyone. This cannot be undone.`}
          confirmLabel="Delete signal"
          busyLabel="Deleting signal…"
          onClose={() => setDialog(null)}
          onConfirm={() => performDeleteIncident(deleteIncidentTarget)}
        />
      ) : null}

      {dialog?.type === 'delete-update' && deleteUpdateTarget ? (
        <ConfirmDialog
          title="Delete this update?"
          body={`“${excerpt(deleteUpdateTarget.body, 100)}” will be removed from the timeline for everyone in the room. This cannot be undone.`}
          confirmLabel="Delete update"
          busyLabel="Deleting update…"
          onClose={() => setDialog(null)}
          onConfirm={() => performDeleteUpdate(deleteUpdateTarget)}
        />
      ) : null}
    </div>
  );
}
