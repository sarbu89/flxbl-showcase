<script lang="ts">
  import { DEMO_ACCOUNTS, initials, type DemoAccount } from '../lib/domain';
  import { session, signIn } from '../lib/session.svelte';
  import { go } from '../lib/router.svelte';
  import Icon from '../components/Icon.svelte';

  let email = $state('');
  let password = $state('');
  let busy = $state<string | null>(null);
  let error = $state<string | null>(null);
  let showPassword = $state(false);

  async function doSignIn(who: string, e: string, p: string) {
    if (busy) return;
    error = null;
    busy = who;
    const err = await signIn(e, p);
    busy = null;
    if (err) {
      error = err;
      return;
    }
    go('/overview');
  }

  async function onManualSubmit(event: SubmitEvent) {
    event.preventDefault();
    await doSignIn('form', email, password);
  }

  async function signInAsDemo(account: DemoAccount) {
    email = account.email;
    password = account.password;
    await doSignIn(account.key, account.email, account.password);
  }
</script>

<div class="login-screen">
  <section class="login-story" aria-label="About RelayDesk">
    <div class="story-top">
      <a class="story-brand" href="#/overview" aria-label="RelayDesk">
        <span class="brand-mark" aria-hidden="true">R<span class="brand-dot"></span></span>
        <span class="brand-word">Relay<span>Desk</span></span>
      </a>
      <p class="story-kicker">Client feedback, relayed with care</p>
      <h1>Every client signal,<br />relayed to the <em>right next step.</em></h1>
      <p class="story-lede">
        RelayDesk is the client feedback desk for modern agencies: gather requests from every account,
        let stakeholders vote on what matters, and turn the loudest signals into a roadmap you can defend.
      </p>
      <ul class="story-points">
        <li>
          <span class="point-no">01</span>
          <div>
            <strong>One desk for every voice</strong>
            <span>Feedback, votes and threaded comments tied to the client and project it came from.</span>
          </div>
        </li>
        <li>
          <span class="point-no">02</span>
          <div>
            <strong>A roadmap that answers back</strong>
            <span>Move items from triage to shipped, commit a quarter and show the confidence behind it.</span>
          </div>
        </li>
        <li>
          <span class="point-no">03</span>
          <div>
            <strong>Two workspaces, one schema</strong>
            <span>Each agency gets its own isolated FLXBL tenant — the same model, its own clients and data.</span>
          </div>
        </li>
      </ul>
    </div>
    <div class="story-foot">
      <span class="story-pill"><span class="pulse" aria-hidden="true"></span> Live demo · Multi-tenant FLXBL workspace</span>
      <span class="story-tech">Dynamic REST · GraphQL · schema evolution</span>
    </div>
    <div class="story-orbit orbit-a" aria-hidden="true"></div>
    <div class="story-orbit orbit-b" aria-hidden="true"></div>
  </section>

  <section class="login-panel">
    <div class="login-card fade-up">
      <p class="eyebrow">Workspace sign in</p>
      <h2 class="login-title">Welcome back to the desk.</h2>
      <p class="login-sub">Choose a demo workspace to step straight in, or sign in with the account details below.</p>

      {#if session.notice}
        <div class="login-notice" role="status">
          <Icon name="info" size={16} />
          <span>{session.notice}</span>
        </div>
      {/if}
      {#if error}
        <div class="error-banner login-error" role="alert">
          <Icon name="info" size={16} />
          <span><strong>Sign in failed.</strong> {error}</span>
        </div>
      {/if}

      <div class="demo-list" aria-label="Demo workspaces">
        {#each DEMO_ACCOUNTS as account (account.key)}
          <button
            type="button"
            class="demo-card"
            class:demo-busy={busy === account.key}
            data-testid="demo-{account.key}"
            onclick={() => signInAsDemo(account)}
            disabled={busy !== null}
          >
            <span class="demo-accent demo-accent-{account.key}" aria-hidden="true"></span>
            <span class="demo-main">
              <span class="demo-headrow">
                <span class="demo-name">{account.tenantName}</span>
                <span class="demo-enter">
                  {#if busy === account.key}
                    <span class="spinner" aria-hidden="true"></span> Signing in…
                  {:else}
                    Sign in <Icon name="arrowRight" size={14} />
                  {/if}
                </span>
              </span>
              <span class="demo-blurb">{account.blurb}</span>
              <span class="demo-meta">
                <span class="demo-avatar" aria-hidden="true">{initials(account.adminName)}</span>
                <span><strong>{account.adminName}</strong> · {account.role}</span>
                <span class="demo-email">{account.email}</span>
              </span>
            </span>
          </button>
        {/each}
      </div>

      <div class="or-divider"><span>or sign in with your account</span></div>

      <form class="login-form" onsubmit={onManualSubmit} novalidate>
        <div class="field">
          <label for="login-email">Work email</label>
          <input
            id="login-email"
            data-testid="login-email"
            type="email"
            autocomplete="username"
            placeholder="you@agency.example"
            bind:value={email}
            disabled={busy !== null}
            required
          />
        </div>
        <div class="field">
          <div class="field-label-row">
            <label for="login-password">Password</label>
            <button
              type="button"
              class="reveal-btn"
              onclick={() => (showPassword = !showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <input
            id="login-password"
            data-testid="login-password"
            type={showPassword ? 'text' : 'password'}
            autocomplete="current-password"
            placeholder="Enter your password"
            bind:value={password}
            disabled={busy !== null}
            required
          />
        </div>
        <button class="btn btn-primary btn-lg login-submit" type="submit" data-testid="login-submit" disabled={busy !== null}>
          {#if busy === 'form'}
            <span class="spinner" aria-hidden="true"></span> Signing in…
          {:else}
            Sign in <Icon name="arrowRight" size={15} />
          {/if}
        </button>
      </form>

      <p class="login-foot">
        Both demo workspaces use the password <code>DemoPass2026!</code>. Each is a separate FLXBL tenant —
        signing in to one never shows the other's records.
      </p>
    </div>
  </section>
</div>

<style>
  .login-screen {
    min-height: 100vh;
    display: grid;
    grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
  }

  .login-story {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 36px;
    padding: 38px 48px 30px;
    color: #f2ecdd;
    background:
      radial-gradient(620px 480px at 88% 8%, rgba(236, 148, 96, 0.22), transparent 65%),
      radial-gradient(600px 500px at 4% 100%, rgba(92, 152, 124, 0.22), transparent 65%),
      linear-gradient(160deg, #173c30 0%, #102c24 55%, #0c241d 100%);
  }

  .story-orbit {
    position: absolute;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.07);
    pointer-events: none;
  }
  .orbit-a {
    width: 520px;
    height: 520px;
    right: -220px;
    top: 90px;
  }
  .orbit-b {
    width: 760px;
    height: 760px;
    right: -340px;
    top: -20px;
  }

  .story-top {
    position: relative;
    z-index: 1;
  }

  .story-brand {
    display: flex;
    width: fit-content;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    margin-bottom: 34px;
  }
  .story-brand .brand-word {
    font-size: 23px;
  }

  .story-kicker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #eaa67f;
    margin-bottom: 18px;
  }
  .story-kicker::before {
    content: '';
    width: 22px;
    height: 1px;
    background: #eaa67f;
    display: inline-block;
  }

  .login-story h1 {
    font-family: var(--font-display);
    font-weight: 500;
    font-size: clamp(36px, 4.1vw, 58px);
    line-height: 1.03;
    letter-spacing: -0.025em;
    color: #fbf7ec;
    margin-bottom: 22px;
  }
  .login-story h1 em {
    font-style: italic;
    font-weight: 400;
    color: #f2b48d;
  }

  .story-lede {
    max-width: 470px;
    font-size: 14px;
    line-height: 1.62;
    color: #b9cbbf;
    margin-bottom: 34px;
  }

  .story-points {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 470px;
  }
  .story-points li {
    display: flex;
    gap: 13px;
    align-items: flex-start;
    padding-top: 14px;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
  }
  .point-no {
    font-family: var(--font-display);
    font-size: 13px;
    font-style: italic;
    color: #e9a37f;
    flex: none;
    width: 22px;
    padding-top: 1px;
  }
  .story-points strong {
    display: block;
    font-family: var(--font-display);
    font-size: 17px;
    font-weight: 500;
    letter-spacing: 0.005em;
    color: #f7f2e6;
    margin-bottom: 2px;
  }
  .story-points span {
    display: block;
    font-size: 12px;
    line-height: 1.5;
    color: #a5b9ac;
  }

  .story-foot {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    font-size: 11px;
    color: #93aa9d;
  }
  .story-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 10px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 999px;
    color: #cddbd2;
    font-weight: 500;
  }
  .pulse {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #8bd6a8;
    box-shadow: 0 0 0 3px rgba(139, 214, 168, 0.16);
  }
  .story-tech {
    letter-spacing: 0.03em;
  }

  .login-panel {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 36px 32px;
    background:
      radial-gradient(700px 480px at 100% 0%, rgba(230, 185, 136, 0.25), transparent 65%),
      var(--paper);
  }

  .login-card {
    width: 100%;
    max-width: 500px;
  }

  .login-title {
    font-family: var(--font-display);
    font-size: 33px;
    font-weight: 600;
    letter-spacing: -0.018em;
    line-height: 1.1;
    color: var(--ink);
  }
  .login-sub {
    margin: 8px 0 18px;
    font-size: 13px;
    line-height: 1.55;
    color: var(--muted);
    max-width: 430px;
  }

  .login-notice {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 9px 12px;
    margin-bottom: 12px;
    border-radius: 9px;
    border: 1px solid #cfdfd6;
    background: #eaf3ee;
    color: #2a5745;
    font-size: 12.5px;
    line-height: 1.45;
  }
  .login-error {
    margin-bottom: 12px;
  }

  .demo-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 16px;
  }

  .demo-card {
    position: relative;
    display: flex;
    align-items: stretch;
    gap: 0;
    width: 100%;
    text-align: left;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 13px;
    background: var(--card);
    box-shadow: 0 8px 20px -18px rgba(25, 39, 31, 0.5);
    cursor: pointer;
    overflow: hidden;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease,
      transform 0.12s ease;
    font-family: var(--font-body);
  }
  .demo-card:hover:not(:disabled) {
    border-color: #b9a98c;
    box-shadow: 0 14px 28px -20px rgba(25, 39, 31, 0.55);
    transform: translateY(-1px);
  }
  .demo-card:disabled {
    cursor: default;
    opacity: 0.85;
  }
  .demo-busy {
    border-color: #b9a98c;
    background: #fbf7ef;
  }

  .demo-accent {
    width: 5px;
    flex: none;
    background: #2f6a4e;
  }
  .demo-accent-bluepeak {
    background: #b5633a;
  }

  .demo-main {
    flex: 1;
    min-width: 0;
    padding: 12px 14px 11px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .demo-headrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .demo-name {
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
    line-height: 1.2;
  }
  .demo-enter {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    padding: 4px 9px;
    border-radius: 999px;
    background: var(--forest);
    color: #f8f4e9;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .demo-card:hover:not(:disabled) .demo-enter {
    background: #1f4a3b;
  }

  .demo-blurb {
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
    max-width: 400px;
  }

  .demo-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 3px;
    font-size: 11px;
    color: var(--muted);
  }
  .demo-meta strong {
    color: var(--ink-2);
    font-weight: 600;
  }
  .demo-avatar {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #e9d2b8;
    color: #4b301e;
    display: inline-grid;
    place-items: center;
    font-size: 8px;
    font-weight: 700;
    flex: none;
  }
  .demo-email {
    color: #8a948d;
    font-size: 10.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }

  .or-divider {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 4px 0 14px;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #8b948c;
  }
  .or-divider::before,
  .or-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }

  .login-form {
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .reveal-btn {
    background: transparent;
    border: 0;
    padding: 0;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--forest-2);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .login-submit {
    margin-top: 3px;
    width: 100%;
  }

  .login-foot {
    margin-top: 16px;
    font-size: 11.5px;
    line-height: 1.55;
    color: #7b867f;
  }
  .login-foot code {
    background: #ece5d7;
    border: 1px solid #dfd6c3;
    border-radius: 4px;
    padding: 1px 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    color: #4a4034;
  }

  @media (max-width: 980px) {
    .login-screen {
      grid-template-columns: 1fr;
    }
    .login-story {
      padding: 26px 26px 22px;
      gap: 20px;
    }
    .story-brand {
      margin-bottom: 22px;
    }
    .login-story h1 {
      font-size: 34px;
      margin-bottom: 12px;
    }
    .story-lede {
      margin-bottom: 0;
      font-size: 13px;
    }
    .story-points {
      display: none;
    }
    .login-panel {
      padding: 26px 20px 40px;
    }
  }
</style>
