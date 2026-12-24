/**
 * The honesty label. Demo mode says exactly what the live surface is (and is
 * not); local mode says this is the local console, not the public demo.
 */
import { DEMO } from '../lib/mode';

export function DemoBanner() {
  if (DEMO) {
    return (
      <section className="honest honest--live" aria-label="Live demo disclosure" data-testid="demo-banner">
        <div className="honest__inner">
          <span className="honest__tag">
            <span className="honest__dot" aria-hidden="true" />
            Live demo
          </span>
          <p className="honest__text">
            <strong>Live demo on a non-Sandbox demo tenant on the shared VPS — not Dedicated-instance verified.</strong>{' '}
            Webhooks are off in Sandbox. This surface is read + “Send demo event” only: no login, no admin console, no
            credentials in your browser.
          </p>
        </div>
      </section>
    );
  }
  return (
    <section className="honest honest--local" aria-label="Local console disclosure" data-testid="demo-banner">
      <div className="honest__inner">
        <span className="honest__tag honest__tag--local">
          <span className="honest__dot" aria-hidden="true" />
          Local console
        </span>
        <p className="honest__text">
          <strong>This is the local console build — not the public live demo.</strong> It talks to your own receiver on{' '}
          <code>127.0.0.1:5196</code>. Real deliveries need a non-Sandbox local tenant and the dev-only{' '}
          <code>ALLOW_INSECURE_WEBHOOK_TARGETS=true</code> bypass; production keeps strict SSRF and Sandbox webhooks stay off.
        </p>
      </div>
    </section>
  );
}
