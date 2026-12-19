import { useState } from 'preact/hooks';
import { Icon, LoopMark } from '../components/Icon';
import { Spinner } from '../components/ui';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, errorMessage, signIn, type DemoAccount, type Session } from '../lib/auth';

export function Login({
  onSignedIn,
  notice,
}: {
  onSignedIn: (session: Session) => void;
  notice?: string | null;
}) {
  const [selectedKey, setSelectedKey] = useState<string>('talentbridge');
  const [email, setEmail] = useState(DEMO_ACCOUNTS[0].email);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function selectAccount(acct: DemoAccount) {
    setSelectedKey(acct.key);
    setEmail(acct.email);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

  async function attempt(which: string, e: string, p: string) {
    setBusy(which);
    setError(null);
    try {
      const session = await signIn(e, p);
      onSignedIn(session);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  function quickSignIn(acct: DemoAccount) {
    selectAccount(acct);
    void attempt(acct.key, acct.email, DEMO_PASSWORD);
  }

  function manualSubmit(ev: Event) {
    ev.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Enter your work email to sign in.');
      return;
    }
    if (!password) {
      setError('Enter your password to sign in.');
      return;
    }
    void attempt('form', trimmed, password);
  }

  return (
    <div class="login-screen">
      <section class="login-hero" aria-label="About HireLoop">
        <div class="hero-grain" aria-hidden="true" />
        <div class="hero-top">
          <div class="hero-brand">
            <LoopMark size={40} light />
            <span class="hero-wordmark">HireLoop</span>
          </div>
          <span class="hero-badge">Applicant tracking, thoughtfully made</span>
        </div>

        <div class="hero-body">
          <p class="eyebrow eyebrow-light">Recruitment, without the busywork</p>
          <h1 class="hero-title">
            Talent,
            <br />
            <em>in motion.</em>
          </h1>
          <p class="hero-copy">
            One calm workspace for the whole hiring loop — from the first sourcing touch to the offer
            you’re proud to send.
          </p>

          <ul class="hero-points">
            <li>
              <span class="hero-point-icon"><Icon name="pipeline" size={16} /></span>
              <span><strong>A pipeline that moves.</strong> Drag-free stage moves, interview loops and decisions in one place.</span>
            </li>
            <li>
              <span class="hero-point-icon"><Icon name="users" size={16} /></span>
              <span><strong>A talent pool you actually use.</strong> Search by skill, source and visa needs.</span>
            </li>
            <li>
              <span class="hero-point-icon"><Icon name="trend" size={16} /></span>
              <span><strong>Signals, not spreadsheets.</strong> Stage funnel and source mix, answered by GraphQL.</span>
            </li>
          </ul>
        </div>

        <div class="hero-foot">
          <div class="hero-loop" aria-hidden="true">
            <span>Sourced</span><i />
            <span>Screening</span><i />
            <span>Interview</span><i />
            <span>Offer</span><i />
            <span class="hero-loop-end">Hired</span>
          </div>
          <p class="hero-note">A FLXBL showcase · two independent recruiting firms on one schema, dynamic REST &amp; GraphQL</p>
        </div>
      </section>

      <section class="login-panel">
        <div class="login-box">
          <div class="login-mobile-brand">
            <LoopMark size={32} />
            <span>HireLoop</span>
          </div>
          <p class="eyebrow">Welcome back</p>
          <h2 class="login-title">Sign in to your workspace</h2>
          <p class="login-sub">Pick a demo workspace to fill the form — or sign straight in. Both use the same demo password below.</p>

          {notice && (
            <div class="login-notice" role="status">
              <Icon name="check" size={14} /> {notice}
            </div>
          )}
          {error && (
            <div class="login-error" role="alert" data-testid="login-error">
              <Icon name="alert" size={15} /> <span>{error}</span>
            </div>
          )}

          <div class="demo-accounts" role="group" aria-label="Demo workspaces">
            {DEMO_ACCOUNTS.map((acct) => {
              const selected = selectedKey === acct.key;
              return (
                <div
                  key={acct.key}
                  class={`demo-card${selected ? ' is-selected' : ''}`}
                  onClick={() => selectAccount(acct)}
                  data-testid={`demo-card-${acct.key}`}
                >
                  <div class="demo-card-top">
                    <span class="demo-mono" aria-hidden="true">{acct.monogram}</span>
                    <div class="demo-card-text">
                      <p class="demo-tenant">{acct.tenantName}</p>
                      <p class="demo-user">{acct.userName} · {acct.role}</p>
                    </div>
                    <span class="demo-radio" aria-hidden="true">{selected && <span />}</span>
                  </div>
                  <p class="demo-focus">{acct.focus}</p>
                  <div class="demo-card-row">
                    <span class="demo-email" title={acct.email}>{acct.email}</span>
                    <button
                      type="button"
                      class="btn btn-dark btn-sm demo-signin"
                      disabled={busy !== null}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        quickSignIn(acct);
                      }}
                      data-testid={`signin-${acct.key}`}
                      aria-label={`Sign in as ${acct.tenantName}`}
                    >
                      {busy === acct.key ? <Spinner size={13} /> : null}
                      {busy === acct.key ? 'Signing in…' : 'Sign in →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div class="login-divider"><span>or sign in with credentials</span></div>

          <form class="login-form" onSubmit={manualSubmit} noValidate>
            <div class="field">
              <label class="field-label" for="login-email">Work email</label>
              <input
                id="login-email"
                type="email"
                class="input"
                autoComplete="username"
                placeholder="you@firm.com"
                value={email}
                onInput={(e) => {
                  setEmail(e.currentTarget.value);
                  setSelectedKey('');
                }}
                data-testid="login-email"
              />
            </div>
            <div class="field">
              <label class="field-label" for="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                class="input"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onInput={(e) => {
                  setPassword(e.currentTarget.value);
                }}
                data-testid="login-password"
              />
            </div>
            <button type="submit" class="btn btn-primary btn-block login-submit" disabled={busy !== null} data-testid="login-submit">
              {busy === 'form' ? <Spinner /> : null}
              {busy === 'form' ? 'Signing in…' : 'Sign in to workspace'}
            </button>
          </form>

          <p class="login-hint">
            Demo password for both workspaces: <code>DemoPass2026!</code>
          </p>
        </div>

        <p class="login-foot">
          Protected by FLXBL auth · JWT kept in this browser only ·{' '}
          <a href="http://localhost:5180/">Showcase hub ↗</a>
        </p>
      </section>
    </div>
  );
}
