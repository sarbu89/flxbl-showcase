<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import { session, switchWorkspace } from '../lib/session';
import { initials, todayLabel } from '../lib/format';
import Icon from './Icon.vue';

const route = useRoute();
const router = useRouter();

const NAV = [
  { to: '/overview', label: 'Overview', icon: 'overview', match: '/overview' },
  { to: '/shifts', label: 'Shifts', icon: 'calendar', match: '/shifts' },
  { to: '/programs', label: 'Programs', icon: 'programs', match: '/programs' },
  { to: '/volunteers', label: 'Volunteers', icon: 'volunteers', match: '/volunteers' },
];

const tenantName = computed(() => session.me?.tenant?.name || 'Workspace');
const userEmail = computed(() => session.me?.email || '');
const userName = computed(() => session.me?.fullName || session.me?.email?.split('@')[0] || 'Coordinator');
const userInitials = computed(() => initials(session.me?.fullName || session.me?.email || 'Coordinator'));

function isActive(match: string): boolean {
  return route.path === match || route.path.startsWith(`${match}/`);
}

function onSwitchWorkspace(): void {
  switchWorkspace();
  router.replace({ name: 'sign-in', query: { switched: '1' } });
}
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <RouterLink to="/overview" class="brand" aria-label="ShiftKind overview">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="38" height="38" fill="none">
            <rect width="48" height="48" rx="13" fill="#e3b04a" />
            <circle cx="24" cy="19" r="7.5" fill="#1f3d2b" />
            <path d="M8 33c4-1.5 6.8-2.2 9.5-2.2 4.4 0 8 3.2 12.5 3.2 2.7 0 5.2-.6 8.4-2" stroke="#1f3d2b" stroke-width="3" stroke-linecap="round" />
            <path d="M11 39.5c4-1.2 6.6-1.8 9-1.8 4.2 0 7.4 2.8 11.4 2.8 2.6 0 5-.5 7.6-1.6" stroke="#1f3d2b" stroke-width="2.4" stroke-linecap="round" opacity=".55" />
          </svg>
        </span>
        <span class="brand-text">
          <span class="brand-name">ShiftKind</span>
          <span class="brand-tag">Volunteer coordination</span>
        </span>
      </RouterLink>

      <p class="nav-label">Workspace</p>
      <nav class="nav" aria-label="Primary">
        <RouterLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: isActive(item.match) }"
          :aria-current="isActive(item.match) ? 'page' : undefined"
        >
          <Icon :name="item.icon" :size="18" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-spacer"></div>

      <div class="sidebar-live">
        <span class="live-dot" aria-hidden="true"></span>
        <span>Live schema <strong>v2</strong> · transport &amp; emergency contacts</span>
      </div>

      <div class="workspace-card">
        <p class="eyebrow">Signed in workspace</p>
        <p class="ws-name" data-testid="workspace-name">{{ tenantName }}</p>
        <p class="ws-email truncate">{{ userEmail }}</p>
        <button type="button" class="ws-switch" data-testid="switch-workspace" @click="onSwitchWorkspace">
          <Icon name="switch" :size="15" />
          Switch workspace
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="workspace-pill" data-testid="workspace-pill">
            <span class="ws-dot" aria-hidden="true"></span>
            {{ tenantName }}
          </span>
          <span class="topbar-date">{{ todayLabel() }}</span>
        </div>
        <div class="topbar-right">
          <span class="topbar-user">{{ userName }}</span>
          <span class="avatar" aria-hidden="true">{{ userInitials }}</span>
        </div>
      </header>
      <main class="content">
        <RouterView :key="route.fullPath" />
      </main>
    </div>
  </div>
</template>

<style scoped>
.shell { display: grid; grid-template-columns: 256px minmax(0, 1fr); min-height: 100vh; position: relative; z-index: 1; }

.sidebar {
  position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column;
  padding: 26px 18px 18px; color: #f1ecd9;
  background:
    radial-gradient(420px 280px at 110% -6%, rgba(227, 176, 74, 0.2), transparent 70%),
    linear-gradient(178deg, #20412e 0%, #183023 62%, #162b20 100%);
  overflow-y: auto;
}
.brand { display: flex; align-items: center; gap: 11px; padding: 2px 6px 24px; }
.brand:hover .brand-name { color: #fff6dd; }
.brand-mark { display: block; line-height: 0; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.25)); }
.brand-text { display: flex; flex-direction: column; gap: 1px; }
.brand-name { font-family: var(--font-display); font-size: 25px; font-weight: 600; letter-spacing: -0.015em; color: #fbf5e4; line-height: 1.05; }
.brand-tag { font-size: 9.5px; letter-spacing: 0.13em; text-transform: uppercase; color: rgba(241, 236, 217, 0.55); font-weight: 650; }

.nav-label { padding: 0 12px 8px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.15em; text-transform: uppercase; color: rgba(241, 236, 217, 0.42); }
.nav { display: flex; flex-direction: column; gap: 3px; }
.nav-item {
  display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 11px;
  color: rgba(241, 236, 217, 0.78); font-size: 13.5px; font-weight: 550; position: relative;
  transition: background 0.15s ease, color 0.15s ease;
}
.nav-item:hover { background: rgba(255, 255, 255, 0.06); color: #fff8e6; }
.nav-item.active { background: rgba(227, 176, 74, 0.16); color: #fdf3d8; font-weight: 650; }
.nav-item.active::before {
  content: ''; position: absolute; left: -18px; top: 50%; transform: translateY(-50%);
  width: 4px; height: 22px; border-radius: 0 4px 4px 0; background: var(--gold);
}
.sidebar-spacer { flex: 1; min-height: 26px; }
.sidebar-live {
  display: flex; align-items: flex-start; gap: 8px; font-size: 10.5px; line-height: 1.45;
  color: rgba(241, 236, 217, 0.6); padding: 10px 11px; margin-bottom: 12px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.045); border: 1px solid rgba(255, 255, 255, 0.06);
}
.sidebar-live strong { color: var(--gold); font-weight: 700; }
.live-dot { width: 7px; height: 7px; border-radius: 50%; background: #8fd19b; margin-top: 4px; flex: none; box-shadow: 0 0 0 3px rgba(143, 209, 155, 0.16); }

.workspace-card { background: rgba(255, 255, 255, 0.055); border: 1px solid rgba(255, 255, 255, 0.09); border-radius: 14px; padding: 13px 13px 11px; }
.workspace-card .eyebrow { color: rgba(241, 236, 217, 0.45); font-size: 9px; }
.ws-name { font-family: var(--font-display); font-size: 17.5px; color: #fdf7e7; margin-top: 4px; line-height: 1.2; }
.ws-email { font-size: 11px; color: rgba(241, 236, 217, 0.55); margin-top: 3px; }
.ws-switch {
  display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; margin-top: 11px;
  padding: 7px 10px; border-radius: 9px; background: rgba(227, 176, 74, 0.16); color: #f7e6bb;
  border: 1px solid rgba(227, 176, 74, 0.28); font-size: 12px; font-weight: 600;
}
.ws-switch:hover { background: rgba(227, 176, 74, 0.26); }

.main { min-width: 0; display: flex; flex-direction: column; }
.topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 16px 36px; border-bottom: 1px solid var(--line);
  background: rgba(246, 241, 230, 0.82); backdrop-filter: blur(10px);
  position: sticky; top: 0; z-index: 20;
}
.topbar-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.workspace-pill {
  display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 650; color: var(--ink);
  background: var(--surface); border: 1px solid var(--line-strong); padding: 5px 12px 5px 9px; border-radius: 999px;
  white-space: nowrap; box-shadow: 0 1px 0 rgba(28, 42, 33, 0.04);
}
.ws-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold); box-shadow: 0 0 0 2.5px rgba(227, 176, 74, 0.22); }
.topbar-date { font-size: 12px; color: var(--muted); }
.topbar-right { display: flex; align-items: center; gap: 10px; }
.topbar-user { font-size: 12.5px; color: var(--ink-2); font-weight: 550; }
.avatar {
  width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
  background: var(--clay); color: #fff5ea; font-size: 11px; font-weight: 700; letter-spacing: 0.02em;
  border: 2px solid var(--surface); box-shadow: 0 0 0 1px var(--line-strong);
}
.content { padding: 30px 36px 56px; width: 100%; max-width: 1320px; margin: 0 auto; }

@media (max-width: 980px) {
  .shell { grid-template-columns: 1fr; }
  .sidebar { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 16px; }
  .brand { padding: 0 8px 0 0; }
  .brand-tag, .nav-label, .sidebar-live, .sidebar-spacer { display: none; }
  .nav { flex-direction: row; flex-wrap: wrap; }
  .nav-item.active::before { display: none; }
  .workspace-card { margin-left: auto; padding: 8px 10px; display: flex; align-items: center; gap: 8px; }
  .workspace-card .eyebrow, .ws-email { display: none; }
  .ws-name { font-size: 13px; margin: 0; }
  .ws-switch { margin-top: 0; width: auto; }
  .topbar { padding: 12px 18px; }
  .content { padding: 22px 18px 44px; }
}
@media (max-width: 640px) {
  .topbar-date, .topbar-user { display: none; }
}
</style>
