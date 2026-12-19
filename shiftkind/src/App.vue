<script setup lang="ts">
import { watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import { restoreSession, session, switchWorkspace } from './lib/session';
import Toasts from './components/Toasts.vue';
import Icon from './components/Icon.vue';

const route = useRoute();
const router = useRouter();

// If any data-plane call reports 401, session.ts clears the session → land on sign-in.
watch(
  () => session.status,
  (status) => {
    if (status === 'anon' && route.meta.requiresAuth) {
      void router.replace({ name: 'sign-in' });
    }
  },
);

async function retryBoot(): Promise<void> {
  session.status = 'booting';
  await restoreSession();
  const next = session.status as string;
  if (next === 'authed') void router.replace('/overview');
}

function resetBoot(): void {
  switchWorkspace();
  void router.replace({ name: 'sign-in' });
}
</script>

<template>
  <div v-if="session.status === 'booting'" class="boot" role="status" aria-live="polite">
    <div class="boot-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="54" height="54" fill="none">
        <rect width="48" height="48" rx="13" fill="#e3b04a" />
        <circle cx="24" cy="19" r="7.5" fill="#1f3d2b" />
        <path d="M8 33c4-1.5 6.8-2.2 9.5-2.2 4.4 0 8 3.2 12.5 3.2 2.7 0 5.2-.6 8.4-2" stroke="#1f3d2b" stroke-width="3" stroke-linecap="round" />
      </svg>
    </div>
    <p class="boot-title">ShiftKind</p>
    <p class="boot-sub">Opening your workspace…</p>
    <span class="spinner" aria-hidden="true"></span>
  </div>

  <div v-else-if="session.status === 'error'" class="boot" role="alert">
    <div class="boot-error card card-pad">
      <span class="state-icon"><Icon name="warning" :size="20" /></span>
      <h1>We couldn't open your workspace</h1>
      <p>{{ session.bootError || 'The FLXBL backend did not respond while validating your session.' }}</p>
      <p class="small muted">Your token is still in this browser. Retry once the local stack is reachable.</p>
      <div class="boot-actions">
        <button type="button" class="btn btn-primary" @click="retryBoot">Try again</button>
        <button type="button" class="btn btn-ghost" @click="resetBoot">Back to sign in</button>
      </div>
    </div>
  </div>

  <RouterView v-else />
  <Toasts />
</template>

<style scoped>
.boot { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 24px; position: relative; z-index: 1; }
.boot-mark { margin-bottom: 10px; filter: drop-shadow(0 8px 18px rgba(31, 61, 43, 0.22)); }
.boot-title { font-family: var(--font-display); font-size: 30px; font-weight: 600; letter-spacing: -0.015em; }
.boot-sub { color: var(--muted); font-size: 13px; margin-bottom: 16px; }
.spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(31, 61, 43, 0.2); border-top-color: var(--forest); animation: spin 0.8s linear infinite; }
.boot-error { max-width: 460px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; }
.boot-error h1 { font-size: 24px; }
.boot-error p { color: var(--ink-2); font-size: 13.5px; }
.boot-error .state-icon { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--danger-soft); color: var(--danger); margin-bottom: 4px; }
.boot-actions { display: flex; gap: 8px; margin-top: 10px; }
</style>
