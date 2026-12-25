import { useRef, useState, type FormEvent } from 'react';
import { BeaconMark, IconArrowUpRight } from './Icons';
import { DEMO_EMAIL, DEMO_PASSWORD, WORKSPACE_LABEL } from '../lib/demo';
import {
  AuthRequestError,
  errorMessage,
  fetchMe,
  loginRequest,
  sessionFromProfile,
  writeSession,
  type Session,
} from '../lib/session';
import { REALTIME_DOCS_URL } from './SdkSnippet';

interface LoginScreenProps {
  notice: string | null;
  onAuthed: (session: Session) => void;
}

/**
 * The way into the shared room. Two paths, same platform login:
 *  - the published demo account (one click), or
 *  - the same demo email/password typed by hand.
 * No API key, no privileged token, nothing secret in the bundle.
 */
export function LoginScreen({ notice, onAuthed }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const finish = (token: string, fallbackEmail: string, me: Awaited<ReturnType<typeof fetchMe>>) => {
    const session = sessionFromProfile(token, fallbackEmail, me);
    writeSession(session);
    onAuthed(session);
  };

  const signIn = async (loginEmail: string, loginPassword: string, mode: 'form' | 'demo') => {
    if (busy) return;
    setError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setError('Enter the demo email and password — or use the one-click demo login below.');
      emailRef.current?.focus();
      return;
    }
    setBusy(mode);
    try {
      const { accessToken } = await loginRequest(loginEmail, loginPassword);
      const me = await fetchMe(accessToken);
      finish(accessToken, loginEmail, me);
    } catch (err) {
      if (err instanceof AuthRequestError) setError(err.message);
      else setError(errorMessage(err, 'Sign-in failed. Try the one-click demo login.'));
      setBusy(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void signIn(email, password, 'form');
  };

  return (
    <div className="login-screen" data-testid="login-screen">
      <div className="login-glow" aria-hidden="true" />
      <div className="login-grid-bg" aria-hidden="true" />

      <header className="login-top">
        <div className="brand">
          <BeaconMark size={30} />
          <span className="brand-word">Beacon</span>
          <span className="brand-by">a FLXBL showcase</span>
        </div>
        <span className="top-kicker">Live incident room · shared demo workspace</span>
      </header>

      <main className="login-main">
        <section className="login-pitch" aria-labelledby="login-title">
          <p className="eyebrow">FLXBL showcase · GraphQL subscriptions</p>
          <h1 id="login-title" className="login-h1" data-testid="login-heading">
            Beacon
          </h1>
          <p className="login-tagline">
            Signals, <em>while they happen.</em>
          </p>
          <p className="login-desc">
            A shared on-call incident room for Kestrel Systems. Raise a signal, post an update, acknowledge or resolve
            it — every open tab sees the change land over a live subscription. No reload. No polling.
          </p>

          <ul className="login-points">
            <li>
              <span className="pt-num">01</span>
              <div>
                <strong>Five subscriptions, one room.</strong>
                <span>
                  <code>incidentCreated</code> · <code>incidentUpdated</code> · <code>incidentDeleted</code> ·{' '}
                  <code>incidentUpdateCreated</code> · <code>incidentUpdateDeleted</code>
                </span>
              </div>
            </li>
            <li>
              <span className="pt-num">02</span>
              <div>
                <strong>Reconnect → refetch → dedupe.</strong>
                <span>
                  No replay: a tab that drops resyncs its snapshot on <code>connected({'{ wasRetry: true }'})</code> and
                  merges by id.
                </span>
              </div>
            </li>
            <li>
              <span className="pt-num">03</span>
              <div>
                <strong>A live wire.</strong>
                <span>Every subscription event appears as it arrives — plus the real SDK snippet behind it.</span>
              </div>
            </li>
          </ul>

          <div className="login-facts" aria-label="Workspace facts">
            <div>
              <span className="fact-num">2</span>
              <span className="fact-label">entities</span>
            </div>
            <div>
              <span className="fact-num">0</span>
              <span className="fact-label">relationships</span>
            </div>
            <div>
              <span className="fact-num">5</span>
              <span className="fact-label">subscriptions</span>
            </div>
            <div>
              <span className="fact-num">{WORKSPACE_LABEL.split(' — ')[0]}</span>
              <span className="fact-label">fictional ops team</span>
            </div>
          </div>
        </section>

        <section className="login-card" aria-labelledby="login-card-title">
          <p className="eyebrow">Shared demo workspace</p>
          <h2 id="login-card-title" className="login-card-title">
            Enter the room
          </h2>

          {notice ? (
            <p className="login-notice" role="status" data-testid="login-notice">
              {notice}
            </p>
          ) : null}

          <form className="login-form" onSubmit={submit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="login-email">
                Email
              </label>
              <input
                ref={emailRef}
                id="login-email"
                data-testid="login-email"
                className="input"
                type="email"
                name="email"
                autoComplete="username"
                spellCheck={false}
                placeholder="demo email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                data-testid="login-password"
                className="input"
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="demo password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy !== null} data-testid="login-submit">
              {busy === 'form' ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {error ? (
            <p className="form-error login-error" role="alert" data-testid="login-error">
              {error}
            </p>
          ) : null}

          <div className="login-or" aria-hidden="true">
            <span>or use the published demo login</span>
          </div>

          <button
            type="button"
            className="demo-card"
            onClick={() => void signIn(DEMO_EMAIL, DEMO_PASSWORD, 'demo')}
            disabled={busy !== null}
            data-testid="login-demo-card"
          >
            <span className="demo-card-main">
              <span className="demo-eyebrow">One-click demo login</span>
              <span className="demo-name">{WORKSPACE_LABEL}</span>
              <span className="demo-email">{DEMO_EMAIL}</span>
            </span>
            <span className="demo-arrow" aria-hidden="true">
              {busy === 'demo' ? 'Entering…' : 'Enter'}
              <IconArrowUpRight size={15} />
            </span>
          </button>

          <p className="login-fine">
            Published demo credentials from <code>provision.config.json</code>. This is a shared, writable room with
            fictional data — don’t enter anything real. Your platform session JWT is kept in this browser’s
            localStorage and sent in the WebSocket <code>connection_init</code> payload; no API key or token is bundled.
          </p>
        </section>
      </main>

      <footer className="login-foot">
        <span>Beacon — a FLXBL showcase · React 19 · Vite · GraphQL subscriptions</span>
        <a href={REALTIME_DOCS_URL} target="_blank" rel="noopener noreferrer">
          Realtime docs <span aria-hidden="true">#realtime</span> <IconArrowUpRight size={12} />
        </a>
      </footer>
    </div>
  );
}
