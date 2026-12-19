<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import { fillOf, loadSnapshot } from '../lib/data';
import type { Program } from '../flxbl/_generated';
import { useDb } from '../lib/db';
import { dateRangeLabel, fmtHours, fmtNumber, plural } from '../lib/format';
import { CATEGORY_META } from '../lib/labels';
import { toastSuccess } from '../lib/toast';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import FillBar from '../components/FillBar.vue';
import ProgramFormModal from '../components/ProgramFormModal.vue';

const route = useRoute();
const router = useRouter();
const snapshot = useLoader(loadSnapshot);
const showCreate = ref(route.query.new === '1');

const now = new Date();
const snap = computed(() => snapshot.data.value);

interface ProgramStats {
  shifts: number;
  upcoming: number;
  filled: number;
  capacity: number;
  ratio: number;
  attendedHours: number;
  volunteers: number;
}

const stats = computed<Map<string, ProgramStats>>(() => {
  const map = new Map<string, ProgramStats>();
  if (!snap.value) return map;
  for (const p of snap.value.programs) {
    const shifts = snap.value.shifts.filter((s) => s.program?.id === p.id);
    const upcoming = shifts.filter((s) => new Date(s.startsAt).getTime() >= now.getTime() && s.status !== 'cancelled');
    let filled = 0;
    let capacity = 0;
    for (const s of upcoming) {
      const f = fillOf(s);
      filled += f.filled;
      capacity += f.capacity;
    }
    let attendedHours = 0;
    const volIds = new Set<string>();
    for (const s of shifts) {
      for (const r of s.roster) {
        if (r.signup.status === 'attended') attendedHours += r.signup.hours ?? 0;
        if (r.volunteer && (r.signup.status === 'confirmed' || r.signup.status === 'attended')) volIds.add(r.volunteer.id);
      }
    }
    map.set(p.id, {
      shifts: shifts.length,
      upcoming: upcoming.length,
      filled,
      capacity,
      ratio: capacity > 0 ? filled / capacity : 0,
      attendedHours,
      volunteers: volIds.size,
    });
  }
  return map;
});

const totals = computed(() => {
  const s = snap.value;
  if (!s) return { programs: 0, active: 0, upcoming: 0, hours: 0 };
  const upcoming = s.shifts.filter((x) => new Date(x.startsAt).getTime() >= now.getTime() && x.status !== 'cancelled').length;
  let hours = 0;
  for (const sg of s.signups) if (sg.status === 'attended') hours += sg.hours ?? 0;
  return { programs: s.programs.length, active: s.programs.filter((p) => p.status === 'active').length, upcoming, hours };
});

function closeCreate(): void {
  showCreate.value = false;
  if (route.query.new) void router.replace({ path: '/programs' });
}

function onCreated(p: Program): void {
  showCreate.value = false;
  toastSuccess('Program created', `“${p.name}” is ready for its first shift.`);
  void router.push(`/programs/${p.id}`);
}
</script>

<template>
  <div class="programs-page" data-testid="programs-page">
    <div class="page-head">
      <div>
        <p class="eyebrow">Programs</p>
        <h1 class="page-title">Programs</h1>
        <p class="page-sub">The ongoing streams of work your organization runs — each one a home for its own shifts, roster and hours.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" data-testid="new-program-btn" @click="showCreate = true"><Icon name="plus" :size="16" /> Create program</button>
      </div>
    </div>

    <div v-if="snapshot.loading.value && !snap" class="prog-grid">
      <div v-for="i in 4" :key="i" class="card card-pad"><div class="skeleton" style="width: 44px; height: 44px; border-radius: 13px"></div><div class="skeleton" style="width: 62%; height: 24px; margin-top: 16px"></div><div class="skeleton" style="width: 92%; height: 13px; margin-top: 12px"></div><div class="skeleton" style="width: 80%; height: 13px; margin-top: 6px"></div><div class="skeleton" style="width: 100%; height: 36px; margin-top: 20px"></div></div>
    </div>

    <div v-else-if="snapshot.error.value" class="card card-pad">
      <div class="error-banner" role="alert">
        <Icon name="warning" :size="17" /><span>We couldn’t load programs: {{ snapshot.error.value }}</span>
        <button type="button" class="btn btn-secondary btn-sm" @click="snapshot.reload()">Try again</button>
      </div>
    </div>

    <template v-else-if="snap">
      <div class="prog-summary">
        <span><strong>{{ totals.programs }}</strong> programs</span>
        <span class="dot">·</span>
        <span><strong>{{ totals.active }}</strong> active</span>
        <span class="dot">·</span>
        <span><strong>{{ totals.upcoming }}</strong> upcoming shifts</span>
        <span class="dot">·</span>
        <span><strong>{{ fmtHours(totals.hours) }}</strong> served this season</span>
      </div>

      <div v-if="snap.programs.length === 0" class="card card-pad">
        <div class="state-box">
          <span class="state-icon"><Icon name="programs" :size="20" /></span>
          <strong>No programs yet</strong>
          <p class="small">Start with a program — a food pantry, a tutoring lab, a clean-up crew — then add shifts to it.</p>
          <button type="button" class="btn btn-primary btn-sm" style="margin-top: 6px" @click="showCreate = true"><Icon name="plus" :size="14" /> Create your first program</button>
        </div>
      </div>

      <div v-else class="prog-grid" data-testid="program-list">
        <RouterLink v-for="p in snap.programs" :key="p.id" :to="`/programs/${p.id}`" class="card prog-card" :class="`cat-${p.category}`" data-testid="program-card">
          <div class="pc-top">
            <span class="pc-icon"><Icon :name="CATEGORY_META[p.category]?.icon ?? 'spark'" :size="21" /></span>
            <span class="pc-top-right">
              <span class="pc-cat">{{ CATEGORY_META[p.category]?.label ?? p.category }}</span>
              <StatusBadge :status="p.status" />
            </span>
          </div>
          <h2 class="pc-name">{{ p.name }}</h2>
          <p class="pc-summary">{{ p.summary || 'No summary yet — add a sentence so volunteers know what this program is about.' }}</p>
          <p class="pc-dates"><Icon name="calendar" :size="13" /> {{ dateRangeLabel(p.startDate, p.endDate) }}</p>
          <div class="pc-stats">
            <div class="pc-stat"><span class="pc-stat-val">{{ stats.get(p.id)?.shifts ?? 0 }}</span><span class="pc-stat-label">shifts</span></div>
            <div class="pc-stat"><span class="pc-stat-val">{{ stats.get(p.id)?.upcoming ?? 0 }}</span><span class="pc-stat-label">upcoming</span></div>
            <div class="pc-stat"><span class="pc-stat-val">{{ fmtHours(stats.get(p.id)?.attendedHours ?? 0) }}</span><span class="pc-stat-label">hours served</span></div>
            <div class="pc-stat"><span class="pc-stat-val">{{ fmtNumber(stats.get(p.id)?.volunteers ?? 0) }}</span><span class="pc-stat-label">volunteers</span></div>
          </div>
          <div class="pc-fill" v-if="(stats.get(p.id)?.capacity ?? 0) > 0">
            <div class="pc-fill-top"><span class="eyebrow">Upcoming fill</span><span class="pc-fill-val">{{ Math.round((stats.get(p.id)?.ratio ?? 0) * 100) }}%</span></div>
            <FillBar :filled="stats.get(p.id)?.filled ?? 0" :capacity="stats.get(p.id)?.capacity ?? 0" />
          </div>
          <div class="pc-foot">
            <span class="pc-foot-note" v-if="(stats.get(p.id)?.upcoming ?? 0) > 0">{{ plural(stats.get(p.id)?.upcoming ?? 0, 'upcoming shift') }}</span>
            <span class="pc-foot-note muted" v-else>No upcoming shifts</span>
            <span class="pc-open">Open program <Icon name="arrow-right" :size="14" /></span>
          </div>
        </RouterLink>
      </div>
    </template>

    <ProgramFormModal v-if="showCreate" @close="closeCreate" @created="onCreated" />
  </div>
</template>

<style scoped>
.prog-summary { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 12.5px; color: var(--muted); margin-bottom: 16px; padding: 0 3px; }
.prog-summary strong { color: var(--ink); font-weight: 650; }
.prog-summary .dot { opacity: 0.5; }
.prog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.prog-card { display: flex; flex-direction: column; padding: 20px 22px 16px; transition: transform 0.15s ease, box-shadow 0.18s ease; overflow: hidden; }
.prog-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--sage-deep); }
.prog-card.cat-food::before, .prog-card.cat-health::before { background: var(--clay); }
.prog-card.cat-education::before { background: var(--info); }
.prog-card.cat-environment::before { background: var(--forest-3); }
.prog-card.cat-housing::before { background: var(--gold); }
.prog-card:hover { transform: translateY(-2px); box-shadow: 0 14px 34px rgba(28, 42, 33, 0.11); }
.pc-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.pc-icon { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; background: var(--paper); color: var(--ink-2); border: 1px solid var(--line); }
.pc-top-right { display: flex; align-items: center; gap: 8px; }
.pc-cat { font-size: 10px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
.pc-name { font-size: 24px; letter-spacing: -0.018em; line-height: 1.12; }
.pc-summary { font-size: 13px; color: var(--ink-2); line-height: 1.55; margin-top: 7px; min-height: 40px; }
.pc-dates { display: flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--muted); margin-top: 10px; }
.pc-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; border-top: 1px solid var(--line); margin-top: 14px; padding-top: 12px; }
.pc-stat { display: flex; flex-direction: column; gap: 1px; }
.pc-stat-val { font-family: var(--font-display); font-size: 20px; font-weight: 600; line-height: 1.1; }
.pc-stat-label { font-size: 9.5px; color: var(--muted); letter-spacing: 0.03em; }
.pc-fill { margin-top: 12px; }
.pc-fill-top { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 5px; }
.pc-fill-val { font-family: var(--font-display); font-size: 14px; font-weight: 600; }
.pc-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 14px; padding-top: 11px; border-top: 1px solid var(--line); }
.pc-foot-note { font-size: 11.5px; color: var(--ink-2); font-weight: 550; }
.pc-open { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--forest-2); }
.prog-card:hover .pc-open { gap: 7px; }
@media (max-width: 860px) { .prog-grid { grid-template-columns: 1fr; } }
</style>
