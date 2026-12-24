import type { HookboardEvent } from '../lib/api';
import { absoluteTime, badgeKind, clockTime, relativeTime, shortId, summarizeEvent } from '../lib/format';
import { ArrowRightIcon, RefreshIcon } from './Icons';

interface Props {
  status: 'loading' | 'ok' | 'error';
  events: HookboardEvent[];
  selectedId: string | null;
  onSelect: (eventId: string) => void;
  onRetry: () => void;
  onSend: () => void;
  sendDisabled: boolean;
  now: number;
  lastUpdated: number | null;
  pollMs: number;
  error: string | null;
}

export function EventFeed({
  status,
  events,
  selectedId,
  onSelect,
  onRetry,
  onSend,
  sendDisabled,
  now,
  lastUpdated,
  pollMs,
  error,
}: Props) {
  const loading = status === 'loading' && events.length === 0;
  const errored = status === 'error' && events.length === 0;
  const pollSec = Math.max(1, Math.round(pollMs / 1000));

  return (
    <section className="feed" id="feed" aria-labelledby="feed-title" data-testid="feed">
      <div className="feed__head">
        <div>
          <p className="kicker">
            <span className="kicker__bar" aria-hidden="true" />
            Live event feed
          </p>
          <h2 id="feed-title" className="section-title">
            On the board
          </h2>
        </div>
        <div className="feed__meta" aria-label="Feed status">
          <span>
            <strong>{events.length}</strong> event{events.length === 1 ? '' : 's'}
          </span>
          <span className="feed__dot" aria-hidden="true">
            ·
          </span>
          <span>polled every {pollSec}s</span>
          <span className="feed__dot" aria-hidden="true">
            ·
          </span>
          <span data-testid="feed-updated">updated {clockTime(lastUpdated)}</span>
        </div>
      </div>

      {error && events.length > 0 && (
        <p className="feed__warn" role="status">
          Connection interrupted — showing the last feed. Retrying… <span className="feed__warn-err">({error})</span>
        </p>
      )}

      {loading && (
        <ul className="feed__list feed__list--skeleton" aria-hidden="true" data-testid="feed-loading">
          {[0, 1, 2].map((i) => (
            <li key={i} className="skeleton-row">
              <span className="skeleton skeleton--badge" />
              <span className="skeleton skeleton--title" />
              <span className="skeleton skeleton--detail" />
              <span className="skeleton skeleton--meta" />
            </li>
          ))}
        </ul>
      )}

      {errored && (
        <div className="feed__state feed__state--error" role="alert" data-testid="feed-error">
          <p className="feed__state-kicker">Feed unavailable</p>
          <h3>The board is off the air.</h3>
          <p>{error ?? 'The demo feed could not be loaded.'}</p>
          <button type="button" className="btn btn--ink" onClick={onRetry}>
            <RefreshIcon /> Retry the feed
          </button>
        </div>
      )}

      {status === 'ok' && events.length === 0 && (
        <div className="feed__state feed__state--empty" data-testid="feed-empty">
          <p className="feed__state-kicker">No events yet</p>
          <h3>An empty board — for now.</h3>
          <p>
            Send the first demo event. The server creates a fictional Order, FLXBL signs it, the receiver verifies it, and it
            lands here within a few seconds of delivery.
          </p>
          <button type="button" className="btn btn--ink" onClick={onSend} disabled={sendDisabled}>
            Send demo event <ArrowRightIcon />
          </button>
        </div>
      )}

      {events.length > 0 && (
        <>
          <ul className="feed__list" aria-label="Events on the board, newest first" data-testid="event-list">
            {events.map((event) => {
              const summary = summarizeEvent(event);
              const selected = selectedId === event.eventId;
              const kind = badgeKind(event.eventType);
              return (
                <li key={event.eventId}>
                  <button
                    type="button"
                    className={`event-row${selected ? ' is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => onSelect(event.eventId)}
                    data-testid="event-row"
                    data-event-id={event.eventId}
                    data-event-type={event.eventType}
                  >
                    <span className="event-row__top">
                      <span className={`badge badge--${kind}`}>{event.eventType}</span>
                      <span className="event-row__time">
                        <time dateTime={event.receivedAt} title={absoluteTime(event.receivedAt)}>
                          {relativeTime(event.receivedAt, now)}
                        </time>
                      </span>
                    </span>
                    <span className="event-row__title">{summary.title}</span>
                    {summary.detail && <span className="event-row__detail">{summary.detail}</span>}
                    <span className="event-row__meta">
                      <span className="event-row__id" title={event.eventId}>
                        {shortId(event.eventId, 16, 6)}
                      </span>
                      <span className="event-row__seen" title={`seenCount ${event.seenCount}`}>
                        seen ×{event.seenCount}
                      </span>
                      <span className="event-row__hmac">
                        <span aria-hidden="true">✓</span> HMAC-SHA256
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="feed__foot">
            Newest first · the newest {events.length >= 50 ? '50' : events.length} Event records from the demo tenant, sanitised
            for public view.
          </p>
        </>
      )}
    </section>
  );
}
