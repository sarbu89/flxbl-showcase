/**
 * Rendered only by the normal (non-demo) build. The public live-demo build has
 * no local setup panel, no login page and no admin console.
 */
export function LocalSetup() {
  return (
    <section className="local-setup" aria-labelledby="local-title" data-testid="local-setup">
      <div className="local-setup__head">
        <p className="kicker">
          <span className="kicker__bar" aria-hidden="true" />
          Local runbook
        </p>
        <h2 id="local-title" className="section-title">
          Run Hookboard <em>on your machine.</em>
        </h2>
        <p className="local-setup__lede">
          The same app and receiver run locally against the local FLXBL dev stack. The receiver is zero-dependency Node 24;
          the browser still only talks to <code>/hookboard/api/demo/*</code>.
        </p>
      </div>
      <div className="local-setup__grid">
        <div className="local-setup__steps">
          <ol>
            <li>
              <strong>Install &amp; provision the local demo tenant</strong>
              <pre>
                <code>{`cd hookboard && npm ci
node ../_shared/provision.mjs provision.config.json`}</code>
              </pre>
              <p>Creates the local <code>Hookboard Demo</code> tenant with the single schema <code>Hookboard</code> v1.0.0.</p>
            </li>
            <li>
              <strong>Create the webhook &amp; server-side signing secret</strong>
              <pre>
                <code>{`node seed.mjs provision`}</code>
              </pre>
              <p>
                Uses the operator admin JWT from <code>.secrets/demo.json</code> to create the webhook and writes the secret to
                the gitignored <code>.secrets/receiver/&lt;webhookId&gt;</code> (0600) plus <code>.env.local</code> (0600).
              </p>
            </li>
            <li>
              <strong>Start the receiver, then seed real deliveries</strong>
              <pre>
                <code>{`npm run receiver          # terminal 1 — 127.0.0.1:5196
node seed.mjs seed        # terminal 2 — Orders → signed deliveries`}</code>
              </pre>
              <p>
                <code>seed</code> needs a non-Sandbox local tenant and the dev-only{' '}
                <code>ALLOW_INSECURE_WEBHOOK_TARGETS=true</code> bypass on the local backend (never in production). If the shared
                local backend keeps strict targets, run <code>node seed.mjs fixtures</code> instead for synthetic preview
                Events.
              </p>
            </li>
            <li>
              <strong>Open the console</strong>
              <pre>
                <code>{`npm run dev               # http://localhost:5186/hookboard/
npm run build:demo        # public live build → dist/ (base /hookboard/)`}</code>
              </pre>
            </li>
          </ol>
        </div>
        <aside className="local-setup__note">
          <h3>What this focused build is</h3>
          <p>
            A live event feed, sanitised event detail and a rate-limited “Send demo event” action on top of a real
            HMAC-verifying receiver. The full webhook admin console (create/test/replay/rotate, delivery attempts, triage) is
            intentionally not built for this patch — the operator scripts above cover provisioning.
          </p>
          <h3>Honest limits</h3>
          <ul>
            <li>Query-then-create dedupe is not atomic across processes.</li>
            <li>Rate limits are in-memory and reset when the receiver restarts.</li>
            <li>No delivery-history admin API is exposed on the live surface.</li>
            <li>Demo-grade receiver — not production-ready.</li>
          </ul>
          <p className="local-setup__fine">Full details: <code>hookboard/README.md</code>.</p>
        </aside>
      </div>
    </section>
  );
}
