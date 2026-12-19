<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { errorText, session, signIn } from '../lib/session';
import { toastSuccess } from '../lib/toast';
import Icon from '../components/Icon.vue';

interface DemoAccount {
  key: string;
  org: string;
  person: string;
  email: string;
  blurb: string;
  tone: 'green' | 'gold';
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: 'riverside',
    org: 'Riverside Mutual Aid',
    person: 'Nora Ellis',
    email: 'shiftkind.riverside@example.com',
    blurb: 'Food pantry, winter shelter, reading circles & river cleanups on the east bank.',
    tone: 'green',
  },
  {
    key: 'brightpaths',
    org: 'BrightPaths Foundation',
    person: 'Priya Shah',
    email: 'shiftkind.brightpaths@example.com',
    blurb: 'Tutoring, family literacy, green corridors & neighbourhood wellness.',
    tone: 'gold',
  },
];

const DEMO_PASSWORD = 'DemoPass2026!';
const route = useRoute();
const router = useRouter();

const form = reactive({ email: '', password: '' });
const errors = reactive<{ email?: string; password?: string }>({});
const formError = ref<string | null>(null);
const submitting = ref(false);
const pendingKey = ref<string | null>(null);
const switchedNotice = ref(false);

onMounted(() => {
  switchedNotice.value = route.query.switched === '1';
});

function validate(): boolean {
  errors.email = undefined;
  errors.password = undefined;
  const email = form.email.trim();
  if (!email) errors.email = 'Enter your workspace email.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'That doesn’t look like an email address.';
  if (!form.password) errors.password = 'Enter your password.';
  return !errors.email && !errors.password;
}

async function doSignIn(email: string, password: string, demoKey: string | null = null): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  pendingKey.value = demoKey;
  formError.value = null;
  try {
    await signIn(email, password);
    const workspace = session.me?.tenant?.name ?? 'your workspace';
    toastSuccess(`Welcome to ${workspace}`, 'Signed in through FLXBL JWT auth.');
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/overview';
    await router.replace(redirect);
  } catch (e) {
    formError.value = errorText(e);
  } finally {
    submitting.value = false;
    pendingKey.value = null;
  }
}

async function submit(): Promise<void> {
  formError.value = null;
  if (!validate()) return;
  await doSignIn(form.email.trim(), form.password);
}

async function signInDemo(account: DemoAccount): Promise<void> {
  form.email = account.email;
  form.password = DEMO_PASSWORD;
  errors.email = undefined;
  errors.password = undefined;
  switchedNotice.value = false;
  await doSignIn(account.email, DEMO_PASSWORD, account.key);
}

function clearNotice(): void {
  switchedNotice.value = false;
  session.notice = null;
}
</script>

<template>
  <div class="signin">
    <section class="story" aria-label="About ShiftKind">
      <div class="story-top">
        <span class="story-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="40" height="40" fill="none">
            <rect width="48" height="48" rx="13" fill="#e3b04a" />
            <circle cx="24" cy="19" r="7.5" fill="#1f3d2b" />
            <path d="M8 33c4-1.5 6.8-2.2 9.5-2.2 4.4 0 8 3.2 12.5 3.2 2.7 0 5.2-.6 8.4-2" stroke="#1f3d2b" stroke-width="3" stroke-linecap="round" />
            <path d="M11 39.5c4-1.2 6.6-1.8 9-1.8 4.2 0 7.4 2.8 11.4 2.8 2.6 0 5-.5 7.6-1.6" stroke="#1f3d2b" stroke-width="2.4" stroke-linecap="round" opacity=".55" />
          </svg>
        </span>
        <span class="story-wordmark">ShiftKind</span>
        <span class="story-badge">Volunteer coordination</span>
      </div>

      <div class="story-copy">
        <p class="story-kicker">For the people who hold neighborhoods together</p>
        <h1 class="story-title">Good people.<br />Good shifts.<br /><em>Good days.</em></h1>
        <p class="story-lede">
          ShiftKind is the calm home for your programs, rosters and hours — so coordinators spend less
          time chasing spreadsheets and more time cheering on the people who show up.
        </p>
        <ul class="story-points">
          <li><span class="pt-ico"><Icon name="programs" :size="15" /></span>Programs → shifts → signups ← volunteers, all connected</li>
          <li><span class="pt-ico"><Icon name="clock" :size="15" /></span>Fill bars, attendance and hours you can actually read</li>
          <li><span class="pt-ico"><Icon name="van" :size="15" /></span>Transport flags &amp; emergency contacts, live from schema v2</li>
        </ul>
      </div>

      <blockquote class="story-quote">
        <p>“A shift is a small promise. We just make it easy to keep.”</p>
        <footer>— the ShiftKind field guide</footer>
      </blockquote>

      <svg class="story-art" viewBox="0 0 640 320" preserveAspectRatio="none" aria-hidden="true">
        <circle cx="492" cy="86" r="98" fill="#e3b04a" opacity="0.94" />
        <path d="M0 252 C118 176 214 168 330 226 C438 280 540 216 640 182 V320 H0 Z" fill="#2b5139" />
        <path d="M0 284 C142 222 258 250 372 280 C470 306 560 268 640 258 V320 H0 Z" fill="#183023" />
        <path d="M446 320c8-70 36-118 82-154" stroke="#f6e4b8" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.5" />
      </svg>
    </section>

    <section class="panel">
      <div class="signin-card">
        <p class="eyebrow">Welcome back</p>
        <h2 class="signin-title">Sign in to ShiftKind</h2>
        <p class="signin-sub">Pick a demo workspace to step straight in, or enter your credentials manually.</p>

        <div v-if="switchedNotice" class="info-banner signin-banner" role="status" data-testid="signin-notice">
          <Icon name="info" :size="16" />
          <span>You’ve left your workspace. Choose a demo account below to sign in to the other organization.</span>
          <button type="button" class="btn-link" @click="clearNotice">Dismiss</button>
        </div>
        <div v-else-if="session.notice" class="info-banner signin-banner" role="status" data-testid="signin-notice">
          <Icon name="info" :size="16" />
          <span>{{ session.notice }}</span>
        </div>

        <div v-if="formError" class="error-banner signin-banner" role="alert" data-testid="signin-error">
          <Icon name="warning" :size="16" />
          <span>{{ formError }}</span>
        </div>

        <div class="demo-list">
          <button
            v-for="acct in DEMO_ACCOUNTS"
            :key="acct.key"
            type="button"
            class="demo-card"
            :class="`tone-${acct.tone}`"
            :data-testid="`demo-${acct.key}`"
            :disabled="submitting"
            :aria-label="`Sign in to ${acct.org} as ${acct.person} (demo account)`"
            @click="signInDemo(acct)"
          >
            <span class="demo-avatar" aria-hidden="true">{{ acct.tone === 'green' ? 'RM' : 'BP' }}</span>
            <span class="demo-info">
              <span class="demo-org">{{ acct.org }}</span>
              <span class="demo-person">{{ acct.person }} · {{ acct.email }}</span>
              <span class="demo-blurb">{{ acct.blurb }}</span>
            </span>
            <span class="demo-go" aria-hidden="true">
              <span v-if="pendingKey === acct.key" class="spinner"></span>
              <Icon v-else name="arrow-right" :size="17" />
            </span>
          </button>
        </div>
        <p class="demo-hint">
          One click fills the form and signs in. Demo password for both: <code>DemoPass2026!</code>
        </p>

        <div class="or"><span>or sign in manually</span></div>

        <form class="form-stack" novalidate @submit.prevent="submit">
          <div class="field">
            <label class="label" for="signin-email">Email</label>
            <input
              id="signin-email"
              v-model="form.email"
              class="input"
              type="email"
              name="email"
              autocomplete="username"
              placeholder="you@organization.org"
              data-testid="login-email"
              :aria-invalid="errors.email ? 'true' : undefined"
              aria-describedby="signin-email-error"
            />
            <p v-if="errors.email" id="signin-email-error" class="field-error">{{ errors.email }}</p>
          </div>
          <div class="field">
            <label class="label" for="signin-password">Password</label>
            <input
              id="signin-password"
              v-model="form.password"
              class="input"
              type="password"
              name="password"
              autocomplete="current-password"
              placeholder="••••••••••"
              data-testid="login-password"
              :aria-invalid="errors.password ? 'true' : undefined"
              aria-describedby="signin-password-error"
            />
            <p v-if="errors.password" id="signin-password-error" class="field-error">{{ errors.password }}</p>
          </div>
          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="submitting" data-testid="login-submit">
            <span v-if="submitting && !pendingKey" class="spinner spinner-light" aria-hidden="true"></span>
            {{ submitting ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>

        <p class="signin-foot">
          <Icon name="check" :size="13" />
          <span>Authenticated by FLXBL · JWT kept in this browser only. No API keys in the bundle.</span>
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.signin { display: grid; grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr); min-height: 100vh; position: relative; z-index: 1; }

.story {
  position: relative; overflow: hidden; display: flex; flex-direction: column;
  padding: 34px 44px 30px; color: #f3eedc;
  background:
    radial-gradient(680px 420px at 108% -4%, rgba(227, 176, 74, 0.22), transparent 70%),
    linear-gradient(165deg, #22452f 0%, #1b3526 48%, #13261c 100%);
}
.story-top { display: flex; align-items: center; gap: 11px; position: relative; z-index: 2; }
.story-mark { line-height: 0; }
.story-wordmark { font-family: var(--font-display); font-size: 27px; font-weight: 600; letter-spacing: -0.015em; color: #fcf6e5; }
.story-badge {
  margin-left: 4px; font-size: 9px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;
  padding: 4px 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); color: rgba(243, 238, 220, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.story-copy { position: relative; z-index: 2; margin: auto 0; padding: 44px 0 26px; max-width: 500px; }
.story-kicker { font-size: 10.5px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--gold); margin-bottom: 18px; }
.story-title { font-family: var(--font-display); font-weight: 500; font-size: clamp(46px, 5.2vw, 74px); line-height: 0.99; letter-spacing: -0.025em; color: #fbf5e2; }
.story-title em { font-style: italic; color: var(--gold); }
.story-lede { margin-top: 22px; font-size: 15px; line-height: 1.65; color: rgba(243, 238, 220, 0.78); max-width: 44ch; }
.story-points { list-style: none; margin: 28px 0 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.story-points li { display: flex; align-items: flex-start; gap: 10px; font-size: 13px; color: rgba(243, 238, 220, 0.86); line-height: 1.45; }
.pt-ico { flex: none; width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: rgba(227, 176, 74, 0.16); color: var(--gold); margin-top: -3px; }
.story-quote { position: relative; z-index: 2; border-left: 2px solid rgba(227, 176, 74, 0.5); padding-left: 14px; max-width: 360px; }
.story-quote p { font-family: var(--font-display); font-size: 16px; font-style: italic; line-height: 1.4; color: rgba(251, 245, 226, 0.88); }
.story-quote footer { margin-top: 6px; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: rgba(243, 238, 220, 0.45); }
.story-art { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 46%; z-index: 0; opacity: 0.92; }

.panel { display: flex; align-items: center; justify-content: center; padding: 38px 40px; background: var(--paper); }
.signin-card { width: 100%; max-width: 470px; }
.signin-title { font-size: clamp(30px, 3vw, 38px); margin-top: 6px; letter-spacing: -0.02em; }
.signin-sub { color: var(--muted); font-size: 13.5px; margin-top: 8px; margin-bottom: 20px; }
.signin-banner { margin-bottom: 12px; align-items: center; }
.signin-banner .btn-link { margin-left: auto; flex: none; }

.demo-list { display: flex; flex-direction: column; gap: 9px; }
.demo-card {
  display: flex; align-items: center; gap: 13px; text-align: left; width: 100%;
  padding: 13px 14px; border-radius: 15px; border: 1px solid var(--line-strong); background: var(--surface);
  box-shadow: 0 1px 2px rgba(28, 42, 33, 0.04); transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
  position: relative; overflow: hidden;
}
.demo-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--forest-3); }
.demo-card.tone-gold::before { background: var(--gold); }
.demo-card:hover:not(:disabled) { border-color: var(--forest-3); box-shadow: 0 8px 22px rgba(28, 42, 33, 0.1); transform: translateY(-1px); }
.demo-card:disabled { opacity: 0.65; cursor: progress; }
.demo-avatar {
  flex: none; width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center;
  font-family: var(--font-display); font-size: 15px; font-weight: 650; color: #f5eedb; background: var(--forest);
  letter-spacing: 0.02em;
}
.demo-card.tone-gold .demo-avatar { background: #b98a2c; color: #2b210e; }
.demo-info { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.demo-org { font-family: var(--font-display); font-size: 17.5px; font-weight: 600; color: var(--ink); line-height: 1.2; }
.demo-person { font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.demo-blurb { font-size: 11.5px; color: var(--ink-2); margin-top: 3px; line-height: 1.4; }
.demo-go { flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--paper-2); color: var(--forest); }
.demo-card:hover:not(:disabled) .demo-go { background: var(--forest); color: #f8f1de; }
.demo-hint { font-size: 11.5px; color: var(--muted); margin-top: 9px; padding-left: 2px; }
.demo-hint code { font-family: var(--font-mono); font-size: 11px; background: var(--paper-2); padding: 1px 5px; border-radius: 5px; color: var(--ink-2); }

.or { display: flex; align-items: center; gap: 12px; margin: 20px 0 16px; color: var(--muted); font-size: 10px; letter-spacing: 0.11em; text-transform: uppercase; font-weight: 650; }
.or::before, .or::after { content: ''; height: 1px; background: var(--line); flex: 1; }

.spinner { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(31, 61, 43, 0.22); border-top-color: var(--forest); animation: spin 0.8s linear infinite; display: inline-block; }
.spinner-light { border-color: rgba(248, 241, 222, 0.35); border-top-color: #f8f1de; }

.signin-foot { display: flex; align-items: flex-start; gap: 6px; margin-top: 18px; font-size: 11px; color: var(--muted); line-height: 1.45; }
.signin-foot :deep(svg) { flex: none; margin-top: 2px; color: var(--forest-3); }

@media (max-width: 980px) {
  .signin { grid-template-columns: 1fr; }
  .story { padding: 24px 24px 30px; min-height: auto; }
  .story-copy { padding: 26px 0 8px; }
  .story-title { font-size: 44px; }
  .story-quote, .story-points { display: none; }
  .panel { padding: 26px 20px 40px; }
}
</style>
