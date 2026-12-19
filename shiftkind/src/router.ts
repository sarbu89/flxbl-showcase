import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { session } from './lib/session';
import AppShell from './components/AppShell.vue';
import SignInView from './views/SignInView.vue';
import DashboardView from './views/DashboardView.vue';
import ShiftsView from './views/ShiftsView.vue';
import ShiftDetailView from './views/ShiftDetailView.vue';
import ProgramsView from './views/ProgramsView.vue';
import ProgramDetailView from './views/ProgramDetailView.vue';
import VolunteersView from './views/VolunteersView.vue';
import VolunteerDetailView from './views/VolunteerDetailView.vue';

const routes: RouteRecordRaw[] = [
  { path: '/sign-in', name: 'sign-in', component: SignInView, meta: { public: true } },
  {
    path: '/',
    component: AppShell,
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/overview' },
      { path: 'overview', name: 'overview', component: DashboardView, meta: { requiresAuth: true } },
      { path: 'shifts', name: 'shifts', component: ShiftsView, meta: { requiresAuth: true } },
      { path: 'shifts/:id', name: 'shift-detail', component: ShiftDetailView, props: true, meta: { requiresAuth: true } },
      { path: 'programs', name: 'programs', component: ProgramsView, meta: { requiresAuth: true } },
      { path: 'programs/:id', name: 'program-detail', component: ProgramDetailView, props: true, meta: { requiresAuth: true } },
      { path: 'volunteers', name: 'volunteers', component: VolunteersView, meta: { requiresAuth: true } },
      { path: 'volunteers/:id', name: 'volunteer-detail', component: VolunteerDetailView, props: true, meta: { requiresAuth: true } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/overview' },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(_to, _from, saved) {
    return saved ?? { top: 0 };
  },
});

router.beforeEach((to) => {
  const needsAuth = to.matched.some((r) => r.meta.requiresAuth);
  if (needsAuth && (session.status === 'anon' || session.status === 'booting')) {
    return { name: 'sign-in' };
  }
  if (to.name === 'sign-in' && session.status === 'authed') {
    return { name: 'overview' };
  }
  return true;
});
