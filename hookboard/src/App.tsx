import { useCallback, useEffect, useMemo, useState } from 'react';
import { DemoApiError, getFeed, getHealth, sendDemoEvent, type HookboardEvent } from './lib/api';
import { errorMessage } from './lib/format';
import type { SendState } from './lib/sendState';
import { DEMO } from './lib/mode';
import { useNow } from './hooks/useNow';
import { DemoBanner } from './components/DemoBanner';
import { BrandMark } from './components/Icons';
import { EventDetail } from './components/EventDetail';
import { EventFeed } from './components/EventFeed';
import { HowItWorks, SiteFooter } from './components/HowItWorks';
import { LocalSetup } from './components/LocalSetup';
import { SendDemoEvent } from './components/SendDemoEvent';

const POLL_MS = 3000;
const DELIVERY_TIMEOUT_MS = 20_000;

type Health = 'checking' | 'ok' | 'down';

interface FeedState {
  status: 'loading' | 'ok' | 'error';
  events: HookboardEvent[];
  error: string | null;
  lastUpdated: number | null;
  pollMs: number;
}

export default function App() {
  const [health, setHealth] = useState<Health>('checking');
  const [feed, setFeed] = useState<FeedState>({
    status: 'loading',
    events: [],
    error: null,
    lastUpdated: null,
    pollMs: POLL_MS,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [send, setSend] = useState<SendState>({ status: 'idle' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const now = useNow(1000);

  /* ---- Feed polling: every ~3 s, paused while the tab is hidden ---- */
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | null = null;

    const poll = async () => {
      if (stopped) return;
      if (document.hidden) {
        timer = window.setTimeout(poll, 1500);
        return;
      }
      controller?.abort();
      controller = new AbortController();
      try {
        const data = await getFeed(controller.signal);
        if (stopped) return;
        setFeed({
          status: 'ok',
          events: data.events,
          error: null,
          lastUpdated: Date.now(),
          pollMs: data.pollMs,
        });
        setHealth('ok');
      } catch (err) {
        if (stopped || (err instanceof DOMException && err.name === 'AbortError')) return;
        setFeed((prev) => ({
          ...prev,
          // Keep showing a loaded board (with a stale-feed warning) when a later poll fails.
          status: prev.events.length > 0 ? 'ok' : 'error',
          error: errorMessage(err),
        }));
      } finally {
        if (!stopped) timer = window.setTimeout(poll, POLL_MS);
      }
    };

    void poll();
    const onVisible = () => {
      if (!document.hidden) {
        if (timer) window.clearTimeout(timer);
        void poll();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reloadNonce]);

  /* ---- Health probe every 10 s (liveness of the receiver/BFF) ---- */
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      try {
        const result = await getHealth();
        if (!stopped) setHealth(result.ok ? 'ok' : 'down');
      } catch {
        if (!stopped) setHealth('down');
      }
    };
    void check();
    const id = window.setInterval(check, 10_000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, []);

  /* ---- Keep a valid selection as the feed changes (never steal it for new events) ---- */
  useEffect(() => {
    if (feed.events.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !feed.events.some((event) => event.eventId === selectedId)) {
      setSelectedId(feed.events[0].eventId);
    }
  }, [feed.events, selectedId]);

  /* ---- Detect the signed delivery that answers a Send demo event ---- */
  useEffect(() => {
    if (send.status !== 'queued') return;
    const match = feed.events.find((event) => event.payload?.data?.reference === send.reference);
    if (match) {
      setSelectedId(match.eventId);
      setSend({ status: 'delivered', reference: send.reference, eventId: match.eventId });
    }
  }, [feed.events, send]);

  /* ---- If the delivery never shows up, stop saying "waiting" ---- */
  useEffect(() => {
    if (send.status !== 'queued') return;
    const reference = send.reference;
    const id = window.setTimeout(() => {
      setSend((current) =>
        current.status === 'queued' && current.reference === reference ? { status: 'timeout', reference } : current,
      );
    }, DELIVERY_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [send]);

  const remainingSec = send.status === 'rate_limited' ? Math.max(0, Math.ceil((send.retryUntil - now) / 1000)) : 0;

  /* ---- Cooldown is over: return the button to idle ---- */
  useEffect(() => {
    if (send.status === 'rate_limited' && now >= send.retryUntil) {
      setSend({ status: 'idle' });
    }
  }, [now, send]);

  const handleSend = useCallback(async () => {
    if (send.status === 'sending' || send.status === 'queued') return;
    if (send.status === 'rate_limited' && Date.now() < send.retryUntil) return;
    setSend({ status: 'sending' });
    try {
      const result = await sendDemoEvent();
      setSend({ status: 'queued', reference: result.reference, orderId: result.orderId });
    } catch (err) {
      if (err instanceof DemoApiError && err.status === 429) {
        const retryAfter = err.retryAfter && err.retryAfter > 0 ? err.retryAfter : 10;
        setSend({
          status: 'rate_limited',
          message: err.message,
          scope: err.scope,
          retryUntil: Date.now() + retryAfter * 1000,
          retryAfter,
        });
      } else {
        setSend({ status: 'error', message: errorMessage(err) });
      }
    }
  }, [send]);

  const selectedEvent = useMemo(() => {
    const exact = feed.events.find((event) => event.eventId === selectedId);
    return exact ?? feed.events[0] ?? null;
  }, [feed.events, selectedId]);

  const loading = feed.status === 'loading' && feed.events.length === 0;
  const hasData = feed.events.length > 0 || feed.status === 'ok';
  const deliveries = feed.events.reduce(
    (sum, event) => sum + (Number.isFinite(event.seenCount) ? Math.max(0, event.seenCount) : 0),
    0,
  );
  const sendDisabled =
    send.status === 'sending' ||
    send.status === 'queued' ||
    (send.status === 'rate_limited' && remainingSec > 0);

  const retryFeed = () => {
    setFeed((prev) => ({ ...prev, status: prev.events.length > 0 ? prev.status : 'loading', error: null }));
    setReloadNonce((value) => value + 1);
  };

  return (
    <div className="page" data-mode={DEMO ? 'demo' : 'local'}>
      <a className="skip-link" href="#feed">
        Skip to the live event feed
      </a>

      <header className="masthead">
        <div className="masthead__inner">
          <a className="brand" href="#top" aria-label="Hookboard — back to top">
            <BrandMark className="brand__mark" />
            <span className="brand__name">Hookboard</span>
          </a>
          <div className="masthead__right">
            <span className="masthead__tag">
              FLXBL showcase <span aria-hidden="true">·</span> {DEMO ? 'live webhook inbox' : 'local console'}
            </span>
            <span
              className={`live-pill live-pill--${health}`}
              role="status"
              aria-live="polite"
              data-testid="health-pill"
              data-health={health}
            >
              <span className="live-pill__dot" aria-hidden="true" />
              {health === 'ok' ? 'Live' : health === 'checking' ? 'Connecting…' : 'Reconnecting…'}
            </span>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero__copy">
            <p className="kicker">
              <span className="kicker__bar" aria-hidden="true" />
              Webhook inbox &amp; delivery console
            </p>
            <h1 id="hero-title" className="hero__title">
              Every event,
              <br />
              <em>on the board.</em>
            </h1>
            <p className="hero__lede">
              Hookboard is the receiving end of FLXBL webhooks: a zero-dependency Node receiver verifies every delivery as
              HMAC-SHA256 over the <strong>exact raw bytes</strong>, dedupes on <code>eventId</code>, and writes the event
              ledger back into FLXBL. Watch the board fill up live.
            </p>
            <dl className="stats" aria-label="Live board numbers">
              <div className="stat">
                <dt>Events on board</dt>
                <dd data-testid="stat-events">{hasData ? String(feed.events.length).padStart(2, '0') : '—'}</dd>
              </div>
              <div className="stat">
                <dt>Deliveries seen</dt>
                <dd data-testid="stat-deliveries">{hasData ? String(deliveries).padStart(2, '0') : '—'}</dd>
              </div>
              <div className="stat">
                <dt>Raw-body signature</dt>
                <dd className="stat__text">HMAC-SHA256</dd>
              </div>
              <div className="stat">
                <dt>Credentials in browser</dt>
                <dd>0</dd>
              </div>
            </dl>
          </div>

          <SendDemoEvent
            send={send}
            remainingSec={remainingSec}
            disabled={sendDisabled}
            onSend={() => void handleSend()}
          />
        </section>

        <DemoBanner />

        {!DEMO && <LocalSetup />}

        <div className="board">
          <EventFeed
            status={feed.status}
            events={feed.events}
            selectedId={selectedEvent?.eventId ?? null}
            onSelect={setSelectedId}
            onRetry={retryFeed}
            onSend={() => void handleSend()}
            sendDisabled={sendDisabled}
            now={now}
            lastUpdated={feed.lastUpdated}
            pollMs={feed.pollMs}
            error={feed.error}
          />
          <EventDetail event={selectedEvent} loading={loading} now={now} />
        </div>
      </main>

      <HowItWorks />
      <SiteFooter />
    </div>
  );
}
