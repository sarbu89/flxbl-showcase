import { useEffect, useRef, useState } from 'react';
import { IconArrowUpRight, IconCheck, IconCopy } from './Icons';

export const REALTIME_DOCS_URL = 'https://getflxbl.com/docs/#realtime';

/** The real SDK calls behind Beacon's live layer (trimmed; source in src/lib/live.ts). */
export const SDK_SNIPPET = `import { createRealtimeClient } from '@sarbu89/client/realtime';

const rt = createRealtimeClient({
  instanceUrl: window.location.origin,     // derives ws(s)://<origin>/api/v1/dynamic-gql/ws
  getAccessToken: () => session.token,     // connection_init.payload only — never the URL
  keepAlive: 30_000,                       // the gateway sends no server ping
});

rt.on('connected', ({ wasRetry }) => {
  if (wasRetry) refetchRoom();             // no replay: refetch the snapshot, then dedupe by id
});
rt.on('closed', ({ code }) => {
  if (code === 4401) signInAgain();        // bad / expired JWT → re-login → resubscribe
});

rt.subscribe({ query: SUBSCRIPTIONS.incidentCreated }, {
  next: ({ incidentCreated }) => upsertIncident(incidentCreated),
});
rt.subscribe({ query: SUBSCRIPTIONS.incidentUpdated }, {
  next: ({ incidentUpdated }) => upsertIncident(incidentUpdated),
});
rt.subscribe({ query: SUBSCRIPTIONS.incidentDeleted }, {
  next: ({ incidentDeleted }) => removeIncident(incidentDeleted),
});
rt.subscribe({ query: SUBSCRIPTIONS.incidentUpdateCreated }, {
  next: ({ incidentUpdateCreated }) => upsertUpdate(incidentUpdateCreated),
});
rt.subscribe({ query: SUBSCRIPTIONS.incidentUpdateDeleted }, {
  next: ({ incidentUpdateDeleted }) => removeUpdate(incidentUpdateDeleted),
});`;

const LIMITS: Array<{ title: string; body: string }> = [
  {
    title: 'Entity events only',
    body: 'Created / updated / deleted for Incident and IncidentUpdate. No where filters, no relationship events — relationship writes emit nothing, which is why incidentId is a plain scalar routing key.',
  },
  {
    title: 'No replay, no ordering promise',
    body: 'Events are ephemeral. A tab that missed them refetches the snapshot on connected({ wasRetry: true }) and merges by id. Delivery and cross-channel ordering are not guaranteed.',
  },
  {
    title: 'Platform JWT only',
    body: 'API keys and end-user tokens cannot subscribe. The token travels in the connection_init payload (never the URL); a 4401 close means re-login, then resubscribe.',
  },
  {
    title: 'Events, not people',
    body: 'There is no presence, typing or “who is online”. The wire shows what changed, not who is watching.',
  },
  {
    title: 'A soft cap in the UI',
    body: 'One signal = one Incident. At 24 signals the Raise button locks with a friendly message; the server does not enforce it, and timeline updates do not count toward it.',
  },
  {
    title: 'Shared, operator-reset only',
    body: 'Anyone with the published demo login can read and change this room. There is no visitor reset button — only the operator script scripts/reset-demo.mjs can wipe and re-seed it.',
  },
];

export function SdkSnippet() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SDK_SNIPPET);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the snippet is still selectable */
    }
  };

  return (
    <section id="under-the-hood" className="under-the-hood" aria-labelledby="under-the-hood-title" data-testid="sdk-snippet">
      <div className="uh-head">
        <div>
          <p className="eyebrow">Under the hood</p>
          <h2 id="under-the-hood-title" className="uh-title">
            Five subscriptions, <em>one</em> room.
          </h2>
          <p className="uh-lead">
            Every list row, timeline entry and wire event on this page comes from the first-party{' '}
            <code>@sarbu89/client/realtime</code> SDK over <code>graphql-transport-ws</code>. No polling, no custom
            transport, no socket code in the app — the queries below are the whole live layer.
          </p>
          <div className="uh-links">
            <a
              className="text-link"
              href={REALTIME_DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="realtime-docs-link"
            >
              Realtime docs <span aria-hidden="true">#realtime</span> <IconArrowUpRight size={13} />
            </a>
            <a
              className="text-link"
              href="https://getflxbl.com/showcase/"
              target="_blank"
              rel="noopener noreferrer"
            >
              More FLXBL showcase apps <IconArrowUpRight size={13} />
            </a>
          </div>
        </div>

        <div className="uh-code-wrap">
          <div className="uh-code-bar">
            <span className="uh-code-file">src/lib/live.ts · trimmed</span>
            <button type="button" className="btn btn-code" onClick={() => void copy()} data-testid="copy-sdk-snippet">
              {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="uh-code" tabIndex={0} aria-label="Beacon realtime SDK snippet">
            <code>{SDK_SNIPPET}</code>
          </pre>
        </div>
      </div>

      <div className="uh-limits" aria-label="Honest limits">
        <p className="eyebrow">What this is — and is not</p>
        <ul className="limits-list">
          {LIMITS.map((item) => (
            <li key={item.title}>
              <strong>{item.title}</strong>
              <span>{item.body}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
