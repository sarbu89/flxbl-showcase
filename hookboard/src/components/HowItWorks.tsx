import { DEMO } from '../lib/mode';

/**
 * "What this proves — and what it doesn't": the engineering story plus the
 * honest limits, rendered on every build.
 */
export function HowItWorks() {
  return (
    <section className="proof" aria-labelledby="proof-title" data-testid="how-it-works">
      <div className="proof__inner">
        <div className="proof__head">
          <p className="kicker kicker--lime">
            <span className="kicker__bar" aria-hidden="true" />
            Under the hood
          </p>
          <h2 id="proof-title" className="proof__title">
            From click to board, <em>three hops.</em>
          </h2>
        </div>

        <ol className="steps">
          <li className="step">
            <span className="step__n">01</span>
            <h3>Send</h3>
            <p>
              <code>POST /hookboard/api/demo/event</code> — the receiver generates a fictional Order (reference, customer,
              amount, stage) and creates it through a server-side scoped key. The request body is ignored.
            </p>
          </li>
          <li className="step">
            <span className="step__n">02</span>
            <h3>Verify</h3>
            <p>
              FLXBL signs <code>entity.created</code> and POSTs it to <code>/hookboard/hooks/orders</code>. The receiver
              checks HMAC-SHA256 over the exact raw bytes with <code>timingSafeEqual</code> — 401 for anything else, before{' '}
              <code>JSON.parse</code>.
            </p>
          </li>
          <li className="step">
            <span className="step__n">03</span>
            <h3>Dedupe &amp; store</h3>
            <p>
              A known <code>eventId</code> bumps <code>seenCount</code>; a new one becomes an <code>Event</code>. The FLXBL
              write must succeed before the receiver answers 200. The feed polls every 3 seconds.
            </p>
          </li>
        </ol>

        <div className="proof__cols">
          <div className="proof__col">
            <h3>Proven in this build</h3>
            <ul>
              <li>Raw-body HMAC verification before parsing; 401 for bad, missing or unknown signatures; 413 above 256 KiB.</li>
              <li>
                <code>eventId</code> dedupe with <code>seenCount</code> increment — one Event per eventId in the serialised
                write path.
              </li>
              <li>
                One server-side scoped key: <code>entity:Order:read/create</code>, <code>entity:Event:read/create/update</code>{' '}
                — no <code>*</code>, no control plane.
              </li>
              <li>Per-visitor and shared token buckets plus an Order cap, all answering 429 with Retry-After.</li>
              <li>No credentials in the browser: the page calls same-origin <code>/hookboard/api/demo/*</code> only.</li>
            </ul>
          </div>
          <div className="proof__col proof__col--limits">
            <h3>Not claimed</h3>
            <ul>
              <li>
                <strong>Exactly-once or ordering</strong> — FLXBL is at-least-once; dedupe is query-then-create, not an atomic
                unique constraint.
              </li>
              <li>
                <strong>Production-ready receiver</strong> — rate limits live in memory and reset on restart; no
                delivery-history admin API is exposed.
              </li>
              <li>
                <strong>Dedicated-instance verified</strong> — this runs on a non-Sandbox demo tenant on the shared VPS.
                Webhooks are off in Sandbox.
              </li>
              <li>
                <strong>An admin console</strong> — webhook create/test/replay/rotate, delivery attempts and triage are not part
                of this focused patch.
              </li>
              <li>
                <strong>Six stacks or a v1.1 migration</strong> — Hookboard is one tenant on a single schema, v1.0.0.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__brand">
          <p className="footer__name">Hookboard</p>
          <p className="footer__tag">Every event, on the board.</p>
        </div>
        <p className="footer__note">
          {DEMO
            ? 'Live demo on a non-Sandbox demo tenant on the shared VPS — not Dedicated-instance verified. Webhooks are off in Sandbox.'
            : 'Local console build. Fictional data only — no real customers, emails or secrets.'}
        </p>
        <nav className="footer__links" aria-label="Hookboard links">
          <a href="https://github.com/sarbu89/flxbl-showcase/tree/main/hookboard" target="_blank" rel="noreferrer noopener">
            Source ↗
          </a>
          <a href="https://showcase.getflxbl.com/" target="_blank" rel="noreferrer noopener">
            Showcase ↗
          </a>
          <a href="https://getflxbl.com/docs/#webhooks" target="_blank" rel="noreferrer noopener">
            Webhook docs ↗
          </a>
        </nav>
      </div>
    </footer>
  );
}
