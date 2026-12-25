import type { WireEvent } from '../lib/room';
import { clockTime, fullTime, shortId } from '../lib/format';
import { IconChevronDown } from './Icons';

interface LiveWireProps {
  wire: WireEvent[];
  wireTotal: number;
  narrow: boolean;
  open: boolean;
  onToggle: (open: boolean) => void;
}

const TONE: Record<string, string> = {
  incidentCreated: 'created',
  incidentUpdated: 'updated',
  incidentDeleted: 'deleted',
  incidentUpdateCreated: 'created',
  incidentUpdateDeleted: 'deleted',
};

/**
 * The live wire — the last 20 subscription events this tab received, newest
 * first. A local write shows a "sending…" row that is confirmed in place by
 * the matching echo (with the observed latency), so the wire is also the
 * proof that the write round-tripped through the gateway.
 *
 * On narrow screens the wire collapses into a native <details>; on desktop it
 * is always open.
 */
export function LiveWire({ wire, wireTotal, narrow, open, onToggle }: LiveWireProps) {
  return (
    <details
      className="wire-details"
      data-testid="live-wire"
      open={narrow ? open : true}
      onToggle={(event) => {
        if (!narrow) return;
        onToggle((event.currentTarget as HTMLDetailsElement).open);
      }}
    >
      <summary className="wire-summary" data-testid="wire-toggle">
        <span className="wire-summary-title">
          <span className="wire-pulse" aria-hidden="true" />
          Live wire
        </span>
        <span className="wire-summary-count" data-testid="wire-count">
          {wireTotal} {wireTotal === 1 ? 'event' : 'events'}
        </span>
        <IconChevronDown size={14} className="wire-chevron" />
      </summary>

      <div className="wire-body">
        <div className="wire-head">
          <div>
            <p className="eyebrow">Subscription events · this tab</p>
            <p className="wire-head-note">
              Newest first. Last 20 kept · <span data-testid="wire-count-head">{wireTotal}</span> seen since you entered.
            </p>
          </div>
        </div>

        {wire.length === 0 ? (
          <div className="wire-empty" data-testid="wire-empty">
            <p className="wire-empty-title">No events yet.</p>
            <p>
              Raise a signal or open a second tab — every <code>created</code>, <code>updated</code> and{' '}
              <code>deleted</code> event lands here as it arrives.
            </p>
          </div>
        ) : (
          <ol className="wire-list" role="log" aria-label="Live wire events" aria-live="off" data-testid="wire-list">
            {wire.map((event) => (
              <li
                key={event.seq}
                className={`wire-row wire-row--${TONE[event.kind] ?? 'updated'}`}
                data-testid="wire-item"
                data-event={event.kind}
                data-entity-id={event.entityId}
                data-local={event.local ? 'true' : 'false'}
                data-confirmed={event.confirmed ? 'true' : 'false'}
              >
                <span className="wire-row-dot" aria-hidden="true" />
                <div className="wire-row-main">
                  <div className="wire-row-top">
                    <code className="wire-kind">{event.kind}</code>
                    <span className="wire-id">#{shortId(event.entityId)}</span>
                  </div>
                  <p className="wire-label">{event.label}</p>
                  <div className="wire-meta">
                    <time dateTime={new Date(event.at).toISOString()} title={fullTime(event.at)}>
                      {clockTime(event.at)}
                    </time>
                    {event.local && !event.confirmed ? (
                      <span className="wire-latency wire-latency--pending">sending…</span>
                    ) : event.local && event.confirmed && event.latencyMs !== null ? (
                      <span className="wire-latency">echo +{event.latencyMs} ms</span>
                    ) : (
                      <span className="wire-origin">{event.local ? 'this tab' : 'remote'}</span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="wire-foot">
          Events are ephemeral: nothing is stored or replayed. A tab that missed them refetches on reconnect.
        </p>
      </div>
    </details>
  );
}
