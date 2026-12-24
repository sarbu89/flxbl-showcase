import { AlertIcon, ArrowRightIcon, CheckIcon, SpinnerIcon } from './Icons';
import type { SendState } from '../lib/sendState';
import { DEMO } from '../lib/mode';
import { shortId } from '../lib/format';

interface Props {
  send: SendState;
  remainingSec: number;
  disabled: boolean;
  onSend: () => void;
}

function buttonLabel(send: SendState, remainingSec: number): string {
  switch (send.status) {
    case 'sending':
      return 'Creating demo order…';
    case 'queued':
      return 'Waiting for delivery…';
    case 'rate_limited':
      return remainingSec > 0 ? `Rate limited — retry in ${remainingSec}s` : 'Send demo event';
    case 'delivered':
      return 'Send another demo event';
    default:
      return 'Send demo event';
  }
}

export function SendDemoEvent({ send, remainingSec, disabled, onSend }: Props) {
  const busy = send.status === 'sending' || send.status === 'queued';
  return (
    <section className="send" aria-labelledby="send-title" data-testid="send-card">
      <p className="kicker kicker--onink">
        <span className="kicker__bar" aria-hidden="true" />
        {DEMO ? 'Try it live' : 'Try it locally'}
      </p>
      <h2 id="send-title" className="send__title">
        Put an event <em>on the board.</em>
      </h2>
      <p className="send__copy">
        One click creates a fictional <code>Order</code> in the demo tenant through a server-side scoped key. FLXBL signs{' '}
        <code>entity.created</code> and delivers it to the receiver — the verified event lands in the feed a moment later.
      </p>

      <button
        type="button"
        className={`send__btn${send.status === 'rate_limited' ? ' is-limited' : ''}`}
        onClick={onSend}
        disabled={disabled}
        data-testid="send-demo-event"
        aria-describedby="send-status"
      >
        <span className="send__btn-label">{buttonLabel(send, remainingSec)}</span>
        {busy ? <SpinnerIcon className="send__btn-icon" /> : <ArrowRightIcon className="send__btn-icon" />}
      </button>

      <div
        id="send-status"
        className={`send__status send__status--${statusTone(send, remainingSec)}`}
        role="status"
        aria-live="polite"
        data-testid="send-status"
        data-send-state={send.status}
      >
        {renderStatus(send, remainingSec)}
      </div>

      <p className="send__fine">
        No request body is trusted. Per-visitor and shared rate limits return <code>429</code> with <code>Retry-After</code>.
        No API key or token ever reaches your browser.
      </p>
    </section>
  );
}

function statusTone(send: SendState, remainingSec: number): string {
  switch (send.status) {
    case 'sending':
    case 'queued':
      return 'busy';
    case 'delivered':
      return 'ok';
    case 'rate_limited':
      return remainingSec > 0 ? 'warn' : 'ok';
    case 'timeout':
    case 'error':
      return 'error';
    default:
      return 'idle';
  }
}

function renderStatus(send: SendState, remainingSec: number) {
  switch (send.status) {
    case 'sending':
      return (
        <>
          <SpinnerIcon className="send__inline-icon" />
          <span>Creating the Order with the server-side scoped key…</span>
        </>
      );
    case 'queued':
      return (
        <>
          <SpinnerIcon className="send__inline-icon" />
          <span>
            Order <strong>{send.reference}</strong> created. Waiting for the signed <code>entity.created</code> delivery…
          </span>
        </>
      );
    case 'delivered':
      return (
        <>
          <CheckIcon className="send__inline-icon" />
          <span>
            Delivered — <strong>{send.reference}</strong> arrived as a signed event{' '}
            <span className="send__mono">({shortId(send.eventId, 12, 4)})</span>.
          </span>
        </>
      );
    case 'rate_limited':
      return (
        <>
          <AlertIcon className="send__inline-icon" />
          <span>
            {remainingSec > 0 ? (
              <>
                <strong>429 · Rate limited.</strong> {send.scope === 'global' ? 'The shared demo is busy right now.' : 'You are sending demo events too quickly.'}{' '}
                Try again in <strong>{remainingSec}s</strong>. <span className="send__mono">Retry-After: {send.retryAfter}s</span>
              </>
            ) : (
              <>The cooldown is over — you can send another demo event.</>
            )}
          </span>
        </>
      );
    case 'timeout':
      return (
        <>
          <AlertIcon className="send__inline-icon" />
          <span>
            Order <strong>{send.reference}</strong> was created, but no delivery has appeared yet. The feed keeps polling every
            3 seconds — check the board in a moment.
          </span>
        </>
      );
    case 'error':
      return (
        <>
          <AlertIcon className="send__inline-icon" />
          <span>{send.message}</span>
        </>
      );
    default:
      return (
        <span>
          Idle. The button sends one POST to <code>/hookboard/api/demo/event</code> — the server chooses the order fields.
        </span>
      );
  }
}
