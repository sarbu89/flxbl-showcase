import { useEffect, useRef, useState } from 'react';
import type { HookboardEvent } from '../lib/api';
import { absoluteTime, badgeKind, relativeTime, shortId, summarizeEvent } from '../lib/format';
import { CheckIcon, CopyIcon, ShieldIcon } from './Icons';

interface Props {
  event: HookboardEvent | null;
  loading: boolean;
  now: number;
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setState('copied');
      } else {
        setState('failed');
      }
    } catch {
      setState('failed');
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 1800);
  }

  return (
    <button type="button" className="copy-btn" onClick={copy} data-testid="copy-payload">
      {state === 'copied' ? <CheckIcon /> : <CopyIcon />}
      <span>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy payload'}</span>
    </button>
  );
}

export function EventDetail({ event, loading, now }: Props) {
  if (!event) {
    return (
      <aside className="detail-wrap" aria-label="Selected event detail">
        <article className="detail detail--placeholder" data-testid="event-detail-empty">
          <p className="kicker">
            <span className="kicker__bar" aria-hidden="true" />
            Event detail
          </p>
          <h2 className="section-title">Pick an event</h2>
          <p className="detail__placeholder-copy">
            {loading
              ? 'Loading the demo tenant’s event ledger…'
              : 'Select an event from the board to inspect its sanitised payload, timestamps, seenCount and the SHA-256 of the exact raw body that was verified.'}
          </p>
        </article>
      </aside>
    );
  }

  const summary = summarizeEvent(event);
  const kind = badgeKind(event.eventType);
  const payloadText = JSON.stringify(event.payload, null, 2);
  const entityIdShort = event.entityId ? shortId(event.entityId, 16, 8) : '—';

  return (
    <aside className="detail-wrap" aria-label="Selected event detail">
      <article className="detail" aria-labelledby="detail-title" data-testid="event-detail">
        <header className="detail__head">
          <div>
            <p className="kicker">
              <span className="kicker__bar" aria-hidden="true" />
              Event detail
            </p>
            <h2 id="detail-title" className="detail__title">
              {summary.title}
            </h2>
            {summary.detail && <p className="detail__subtitle">{summary.detail}</p>}
          </div>
          <span className={`badge badge--${kind} badge--lg`}>{event.eventType}</span>
        </header>

        <div className="detail__idrow">
          <code className="detail__eventid" data-testid="detail-event-id">
            {event.eventId}
          </code>
          <CopyButton text={payloadText} />
        </div>

        <div className="verify" role="note">
          <ShieldIcon className="verify__icon" />
          <p>
            <strong>Signature verified over the raw body.</strong> HMAC-SHA256 checked with{' '}
            <code>timingSafeEqual</code> before <code>JSON.parse</code>. The hash below is SHA-256 of the exact bytes that were
            accepted.
          </p>
        </div>

        <dl className="detail__grid">
          <div>
            <dt>Entity</dt>
            <dd>{event.entityName || '—'}</dd>
          </div>
          <div>
            <dt>Entity ID</dt>
            <dd className="mono" title={event.entityId || undefined}>
              {entityIdShort}
            </dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <span className={`source source--${event.source}`}>{event.source}</span>
              {event.source === 'event' ? 'webhook delivery' : event.source === 'test' ? 'synthetic test' : 'redelivery'}
            </dd>
          </div>
          <div>
            <dt>Seen count</dt>
            <dd>
              <span className="detail__seen" data-testid="detail-seen">
                {event.seenCount}×
              </span>{' '}
              <span className="detail__hint">
                {event.seenCount > 1 ? 'duplicates folded into one Event' : 'first verified delivery'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Occurred at</dt>
            <dd>
              <time dateTime={event.occurredAt}>{absoluteTime(event.occurredAt)}</time>
              <span className="detail__hint">{relativeTime(event.occurredAt, now)}</span>
            </dd>
          </div>
          <div>
            <dt>Received at</dt>
            <dd>
              <time dateTime={event.receivedAt}>{absoluteTime(event.receivedAt)}</time>
              <span className="detail__hint">{relativeTime(event.receivedAt, now)}</span>
            </dd>
          </div>
          <div className="detail__grid-full">
            <dt>Body SHA-256</dt>
            <dd>
              <code className="hash" data-testid="detail-body-sha">
                {event.bodySha256 || '—'}
              </code>
            </dd>
          </div>
        </dl>

        <div className="payload">
          <div className="payload__head">
            <h3>Sanitised payload</h3>
            <span className="payload__lang">JSON</span>
          </div>
          <pre className="payload__pre" tabIndex={0} aria-label="Sanitised event payload JSON" data-testid="detail-payload">
            <code>{payloadText}</code>
          </pre>
          <p className="payload__note">
            Public view: whitelisted documented fields only — no headers, signing secrets or tenant ids.
          </p>
        </div>
      </article>
    </aside>
  );
}
