import { SHOWCASE_HUB_URL } from '../lib/links';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, signIn, type DemoAccount, type Session } from '../lib/api.ts';
import { esc, icon, logoSvg } from '../lib/ui.ts';

let onSignedInCb: ((session: Session) => void) | null = null;

function demoCard(account: DemoAccount, index: number): string {
  const letter = account.name.charAt(0);
  return `<button type="button" class="demo-card demo-${esc(account.key)}" data-demo="${esc(account.key)}" data-testid="demo-${esc(account.key)}" style="--i:${index}">
    <span class="demo-avatar">${esc(letter)}</span>
    <span class="demo-body">
      <span class="demo-name serif">${esc(account.name)}</span>
      <span class="demo-blurb">${esc(account.blurb)}</span>
      <span class="demo-email mono">${esc(account.email)}</span>
    </span>
    <span class="demo-go">Enter ${icon('arrowRight', 15)}</span>
  </button>`;
}

/** Sign-in screen: two one-click demo workspaces + a normal email/password form. */
export function renderLoginView(onSignedIn: (session: Session) => void): void {
  onSignedInCb = onSignedIn;
  const app = document.getElementById('app');
  if (!app) return;

  app.innerHTML = `
  <div class="login" data-testid="login-page">
    <section class="login-art" aria-label="About Stockroom">
      <div class="login-art-top">
        <div class="brand brand-on-dark">
          ${logoSvg(40)}
          <div><div class="brand-name">Stockroom</div><div class="brand-sub">Inventory &amp; purchasing</div></div>
        </div>
        <span class="art-badge">FLXBL showcase</span>
      </div>
      <div class="login-art-copy">
        <p class="eyebrow eyebrow-light">For independent retailers</p>
        <h1 class="login-h1">Every shelf,<br/><em>accounted for.</em></h1>
        <p class="login-lede">Stockroom keeps the shelf count, the purchase order and the stock ledger in one calm place — so the next reorder is a decision, not a guess.</p>
        <div class="shelf-illustration" aria-hidden="true">
          <div class="shelf-row">
            <span class="shelf-box b1"><i></i><i></i></span>
            <span class="shelf-box b2"><i></i></span>
            <span class="shelf-box b3"><i></i><i></i><i></i></span>
            <span class="shelf-tag">A1 · fasteners</span>
          </div>
          <div class="shelf-plank"></div>
          <div class="shelf-row">
            <span class="shelf-box b4"><i></i><i></i></span>
            <span class="shelf-box b5"><i></i></span>
            <span class="shelf-box b6"><i></i><i></i></span>
            <span class="shelf-tag">B2 · tools</span>
          </div>
          <div class="shelf-plank"></div>
        </div>
        <dl class="art-stats">
          <div><dt>22</dt><dd>active SKUs per store</dd></div>
          <div><dt>4</dt><dd>connected entity types</dd></div>
          <div><dt>2</dt><dd>isolated workspaces</dd></div>
        </dl>
      </div>
      <div class="login-art-foot">
        <span>${icon('layers', 14)} Powered by FLXBL — Dynamic REST, GraphQL &amp; schema evolution</span>
        <span class="art-mono">v1.1 · bin &amp; ABC</span>
      </div>
    </section>

    <section class="login-panel">
      <div class="login-card">
        <p class="eyebrow">Demo workspaces</p>
        <h2 class="login-title serif">Open a store</h2>
        <p class="login-sub">Two independent retailers share the same Stockroom schema. Each workspace has its own products, suppliers, purchase orders and stock ledger — and cannot see the other's.</p>

        <div class="demo-list" aria-label="Demo accounts">
          ${DEMO_ACCOUNTS.map(demoCard).join('')}
        </div>
        <p class="demo-hint">${icon('check', 13)} One click signs you in as that store's admin. Demo password: <code>${esc(DEMO_PASSWORD)}</code></p>

        <div class="login-divider"><span>or sign in with email</span></div>

        <form class="login-form" id="login-form" novalidate data-testid="login-form">
          <div class="field">
            <label for="login-email">Email</label>
            <input id="login-email" data-testid="login-email" name="email" type="email" autocomplete="username" placeholder="you@retailer.example" spellcheck="false" />
          </div>
          <div class="field">
            <label for="login-password">Password</label>
            <input id="login-password" data-testid="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••••" />
          </div>
          <div id="login-error" class="alert alert-error" data-testid="login-error" role="alert" hidden></div>
          <button type="submit" id="login-submit" data-testid="login-submit" class="btn btn-primary btn-lg btn-block">Sign in ${icon('arrowRight', 16)}</button>
        </form>

        <p class="login-foot">
          ${icon('clock', 13)} Sessions are stored as a JWT in this browser and re-validated against <code>/api/v1/auth/me</code> on reload.
          <a href="${SHOWCASE_HUB_URL}" class="text-link">Back to showcase hub ${icon('external', 12)}</a>
        </p>
      </div>
      <p class="login-copyright">Stockroom · a FLXBL showcase · Cedar &amp; Co. Hardware and Volt Supply are fictional demo retailers.</p>
    </section>
  </div>`;

  const form = app.querySelector<HTMLFormElement>('#login-form')!;
  const emailInput = app.querySelector<HTMLInputElement>('#login-email')!;
  const passwordInput = app.querySelector<HTMLInputElement>('#login-password')!;
  const errorBox = app.querySelector<HTMLElement>('#login-error')!;
  const submitBtn = app.querySelector<HTMLButtonElement>('#login-submit')!;
  const demoButtons = [...app.querySelectorAll<HTMLButtonElement>('[data-demo]')];
  let busy = false;

  function setBusy(next: boolean, label = 'Sign in'): void {
    busy = next;
    submitBtn.disabled = next;
    demoButtons.forEach((b) => (b.disabled = next));
    submitBtn.innerHTML = next ? `<span class="spinner"></span> Signing in…` : `${label} ${icon('arrowRight', 16)}`;
  }

  function showError(message: string): void {
    errorBox.hidden = false;
    errorBox.innerHTML = `${icon('alert', 17)}<span>${esc(message)}</span>`;
  }
  function clearError(): void {
    errorBox.hidden = true;
    errorBox.innerHTML = '';
  }

  async function attempt(accountEmail: string, password: string): Promise<void> {
    if (busy) return;
    clearError();
    if (!accountEmail.trim() || !password) {
      showError('Enter your email and password to sign in.');
      (!accountEmail.trim() ? emailInput : passwordInput).focus();
      return;
    }
    setBusy(true);
    try {
      const session = await signIn(accountEmail, password);
      onSignedInCb?.(session);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      setBusy(false);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void attempt(emailInput.value, passwordInput.value);
  });

  for (const btn of demoButtons) {
    btn.addEventListener('click', () => {
      const account = DEMO_ACCOUNTS.find((a) => a.key === btn.dataset.demo);
      if (!account) return;
      emailInput.value = account.email;
      passwordInput.value = DEMO_PASSWORD;
      void attempt(account.email, DEMO_PASSWORD);
    });
  }
}
