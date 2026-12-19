import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, useAuth, type DemoAccount } from '../auth/AuthContext';
import { errorMessage } from '../flxbl/api';
import { BrandMark, Button, Icon, PageLoader } from '../components/ui';

function personForEmail(email: string): string {
  const match = DEMO_ACCOUNTS.find((a) => a.email === email);
  return match?.person ?? email.split('@')[0];
}

export function LoginPage() {
  const { status, signIn, session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    if (status === 'authed' && session) navigate(from, { replace: true });
  }, [status, session, from, navigate]);

  if (status === 'loading') return <PageLoader label="Checking your session" />;

  async function runSignIn(account?: DemoAccount, e?: FormEvent) {
    e?.preventDefault();
    if (pending) return;
    const mail = account ? account.email : email.trim();
    const pass = account ? DEMO_PASSWORD : password;
    if (!account) {
      const errs: { email?: string; password?: string } = {};
      if (!mail) errs.email = 'Enter the email for your workspace account.';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) errs.email = 'That does not look like a valid email address.';
      if (!pass) errs.password = 'Enter your password.';
      setFieldErrors(errs);
      if (Object.keys(errs).length > 0) return;
    } else {
      setFieldErrors({});
      setEmail(account.email);
      setPassword(DEMO_PASSWORD);
    }
    setPending(account?.key ?? 'form');
    setError(null);
    try {
      await signIn(mail, pass);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed. Please try again.'));
      setPending(null);
    }
  }

  return (
    <div className="login">
      <section className="login-hero" aria-label="About FieldLedger">
        <a className="login-brand" href="/login" onClick={(e) => e.preventDefault()} aria-label="FieldLedger home">
          <span className="brand-mark">
            <BrandMark size={22} />
          </span>
          <span className="brand-word">
            <span className="brand-name">
              Field<em>Ledger</em>
            </span>
            <span className="brand-sub">Field service operations</span>
          </span>
        </a>

        <div className="login-hero-body">
          <div className="hero-eyebrow">Run the day from one ledger</div>
          <h1>
            Every asset.
            <br />
            Every ticket.
            <br />
            <span className="accent">On the record.</span>
          </h1>
          <p>
            Dispatch work orders, keep crews loaded, log inspections and watch SLA risk across every site — without
            losing the thread between a rooftop unit and the ticket that fixed it.
          </p>
          <div className="hero-chain" aria-label="FieldLedger data model">
            <span>Site</span>
            <i aria-hidden="true">→</i>
            <span>Asset</span>
            <i aria-hidden="true">→</i>
            <span>Work order</span>
            <i aria-hidden="true">→</i>
            <span>Technician</span>
            <i aria-hidden="true">→</i>
            <span>Inspection</span>
          </div>
        </div>

        <div className="login-hero-foot">
          <span>Powered by FLXBL · Dynamic REST + GraphQL</span>
          <span>Two live tenant workspaces</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="eyebrow">Workspace sign-in</div>
          <h2>Pick up the ledger.</h2>
          <p className="login-lead">
            Step into a demo workspace with one click, or sign in with your own workspace email and password.
          </p>

          <div className="demo-label">
            <Icon name="spark" size={12} /> Demo workspaces · one-click sign in
          </div>
          <div className="demo-cards">
            {DEMO_ACCOUNTS.map((account) => {
              const busy = pending === account.key;
              return (
                <button
                  key={account.key}
                  type="button"
                  className="demo-card"
                  onClick={() => runSignIn(account)}
                  disabled={pending !== null}
                  aria-label={`Sign in to ${account.name}`}
                >
                  <span className={`demo-glyph ${account.accent}`} aria-hidden="true">
                    {account.name
                      .split(' ')
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <span className="demo-card-body">
                    <span className="demo-card-name" style={{ display: 'flex' }}>
                      {account.name}
                      <span className="pill pill-outline">Demo</span>
                    </span>
                    <span className="demo-card-meta" style={{ display: 'block' }}>
                      {account.person} · {account.email}
                    </span>
                  </span>
                  <span className="demo-card-go">
                    {busy ? (
                      <>
                        <span className="spinner" style={{ width: 12, height: 12 }} aria-hidden="true" /> Signing in
                      </>
                    ) : (
                      <>
                        Sign in <Icon name="arrowRight" size={13} />
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="login-divider">or sign in with email</div>

          <form className="login-form" onSubmit={(e) => runSignIn(undefined, e)} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="login-email">
                Email <span className="req" aria-hidden="true">*</span>
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                className="input"
                autoComplete="username"
                placeholder="you@workspace.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                aria-invalid={fieldErrors.email ? 'true' : undefined}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                disabled={pending !== null}
              />
              {fieldErrors.email ? (
                <p className="field-error" id="login-email-error" role="alert">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="login-password">
                Password <span className="req" aria-hidden="true">*</span>
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                className="input"
                autoComplete="current-password"
                placeholder="Your workspace password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                aria-invalid={fieldErrors.password ? 'true' : undefined}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                disabled={pending !== null}
              />
              {fieldErrors.password ? (
                <p className="field-error" id="login-password-error" role="alert">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            {error ? (
              <div className="login-error" role="alert">
                <Icon name="alertCircle" size={15} />
                <span>{error}</span>
              </div>
            ) : null}

            <Button type="submit" variant="primary" size="lg" loading={pending === 'form'} disabled={pending !== null} iconRight="arrowRight">
              Sign in to workspace
            </Button>
          </form>

          <div className="demo-password-note">
            Both demo workspaces use the password <code>{DEMO_PASSWORD}</code>. Each is a separate FLXBL tenant — sites,
            assets and work orders never cross between Apex Facilities and Harbor Mechanical.
          </div>
          <p className="login-footnote">
            Sign-in uses your workspace email and password through FLXBL’s auth API. Your session token is kept in this
            browser only, re-validated against the API on reload, and cleared by “Switch workspace”. No API key is
            embedded in the app.
          </p>
        </div>
      </section>
    </div>
  );
}

export { personForEmail };
