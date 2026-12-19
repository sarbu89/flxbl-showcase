<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import { fillOf, loadSnapshot, type ShiftView } from '../lib/data';
import type { Program } from '../flxbl/_generated';
import { useDb } from '../lib/db';
import { dateRangeLabel, dayBlock, fmtDay, fmtHours, fmtTimeRange, plural, relativeDay } from '../lib/format';
import { CATEGORY_META } from '../lib/labels';
import { toastSuccess } from '../lib/toast';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import FillBar from '../components/FillBar.vue';
import ShiftFormModal from '../components/ShiftFormModal.vue';

const route = useRoute();
const router = useRouter();
const programId = String(route.params.id);
const snapshot = useLoader(loadSnapshot);
const programs = useLoader(async () => (await useDb().programs.findMany({ limit: 100, orderBy: 'name', orderDirection: 'ASC' })).items);

const now = new Date();
const snap = computed(() => snapshot.data.value);
const program = computed<Program | null>(() => snap.value?.programById.get(programId) ?? null);
const shifts = computed<ShiftView[]>(() => (snap.value ? snap.value.shifts.filter((s) => s.program?.id === programId) : []));
const upcoming = computed(() =>
  shifts.value
    .filter((s) => new Date(s.startsAt).getTime() >= now.getTime() && s.status !== 'cancelled')
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
);
const past = computed(() =>
  shifts.value
    .filter((s) => new Date(s.startsAt).getTime() < now.getTime() || s.status === 'cancelled')
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()),
);

const stats = computed(() => {
  let attended = 0;
  let confirmed = 0;
  let signups = 0;
  const volIds = new Set<string>();
  for (const s of shifts.value) {
    for (const r of s.roster) {
      if (r.signup.status === 'attended') { attended += r.signup.hours ?? 0; signups++; }
      if (r.signup.status === 'confirmed') confirmed += r.signup.hours ?? 0;
      if (r.volunteer && (r.signup.status === 'confirmed' || r.signup.status === 'attended')) volIds.add(r.volunteer.id);
    }
  }
  let filled = 0;
  let capacity = 0;
  for (const s of upcoming.value) { const f = fillOf(s); filled += f.filled; capacity += f.capacity; }
  return {
    attended, confirmed, signups, volunteers: volIds.size,
    filled, capacity, ratio: capacity > 0 ? filled / capacity : 0,
    upcoming: upcoming.value.length, total: shifts.value.length,
  };
});

const showCreate = ref(false);

function closeCreate(): void { showCreate.value = false; }

function onCreated(shift: { id: string; title: string; startsAt: string }): void {
  showCreate.value = false;
  toastSuccess('Shift scheduled', `“${shift.title}” was added to ${program.value?.name ?? 'this program'}.`);
  void router.push(`/shifts/${shift.id}`);
}
</script>

<template>
  <div class="program-detail" data-testid="program-detail">
    <RouterLink to="/programs" class="back-link"><Icon name="arrow-left" :size="14" /> All programs</RouterLink>

    <template v-if="snapshot.loading.value && !snap">
      <div class="card card-pad" style="margin-bottom: 18px"><div class="skeleton" style="width: 36%; height: 34px"></div><div class="skeleton" style="width: 62%; height: 14px; margin-top: 14px"></div></div>
      <div class="card card-pad"><div class="skeleton" style="width: 28%; height: 22px"></div><div v-for="i in 3" :key="i" class="skeleton" style="height: 56px; margin-top: 12px"></div></div>
    </template>

    <div v-else-if="snapshot.error.value" class="card card-pad">
      <div class="error-banner" role="alert"><Icon name="warning" :size="17" /><span>{{ snapshot.error.value }}</span><button type="button" class="btn btn-secondary btn-sm" @click="snapshot.reload()">Try again</button></div>
    </div>

    <div v-else-if="snap && !program" class="card card-pad" data-testid="program-missing">
      <div class="state-box">
        <span class="state-icon"><Icon name="warning" :size="20" /></span>
        <strong>We couldn’t find that program</strong>
        <p class="small">It may belong to another workspace, or it may have been removed.</p>
        <RouterLink to="/programs" class="btn btn-secondary btn-sm" style="margin-top: 6px"><Icon name="arrow-left" :size="14" /> Back to programs</RouterLink>
      </div>
    </div>

    <template v-else-if="program">
      <section class="card prog-hero" :class="`cat-${program.category}`">
        <div class="ph-main">
          <div class="ph-tags">
            <span class="chip"><Icon :name="CATEGORY_META[program.category]?.icon ?? 'spark'" :size="12" /> {{ CATEGORY_META[program.category]?.label }}</span>
            <StatusBadge :status="program.status" />
          </div>
          <h1 class="page-title">{{ program.name }}</h1>
          <p class="ph-summary">{{ program.summary || 'No summary yet.' }}</p>
          <p class="ph-dates"><Icon name="calendar" :size="14" /> {{ dateRangeLabel(program.startDate, program.endDate) }}</p>
        </div>
        <div class="ph-side">
          <div class="ph-stats">
            <div class="ph-stat"><span class="ph-stat-val">{{ stats.total }}</span><span class="ph-stat-label">shifts total</span></div>
            <div class="ph-stat"><span class="ph-stat-val">{{ stats.upcoming }}</span><span class="ph-stat-label">upcoming</span></div>
            <div class="ph-stat"><span class="ph-stat-val">{{ fmtHours(stats.attended) }}</span><span class="ph-stat-label">hours served</span></div>
            <div class="ph-stat"><span class="ph-stat-val">{{ stats.volunteers }}</span><span class="ph-stat-label">volunteers</span></div>
          </div>
          <div class="ph-fill">
            <div class="ph-fill-top"><span class="eyebrow">Upcoming fill rate</span><span class="ph-fill-pct">{{ Math.round(stats.ratio * 100) }}%</span></div>
            <FillBar :filled="stats.filled" :capacity="stats.capacity" show-label />
          </div>
          <button type="button" class="btn btn-primary" data-testid="program-new-shift" @click="showCreate = true"><Icon name="plus" :size="16" /> Schedule a shift here</button>
        </div>
      </section>

      <section class="card roster-card" aria-labelledby="prog-shifts-title">
        <div class="roster-head">
          <div>
            <h2 id="prog-shifts-title" class="card-title">Shifts in this program</h2>
            <p class="card-sub">{{ plural(stats.upcoming, 'upcoming shift') }} · {{ plural(past.length, 'past or cancelled shift') }}</p>
          </div>
          <RouterLink to="/shifts" class="btn-link">All shifts <Icon name="arrow-right" :size="14" /></RouterLink>
        </div>

        <div v-if="shifts.length === 0" class="state-box">
          <span class="state-icon"><Icon name="calendar" :size="20" /></span>
          <strong>No shifts in this program yet</strong>
          <p class="small">Add the first one and it will show up here — and on the dashboard.</p>
          <button type="button" class="btn btn-primary btn-sm" style="margin-top: 6px" @click="showCreate = true"><Icon name="plus" :size="14" /> Schedule the first shift</button>
        </div>

        <template v-else>
          <div class="ps-list">
            <RouterLink v-for="s in [...upcoming, ...past]" :key="s.id" :to="`/shifts/${s.id}`" class="ps-row" :class="{ cancelled: s.status === 'cancelled' }" data-testid="program-shift-row">
              <span class="ps-date" aria-hidden="true"><span class="ps-mon">{{ dayBlock(s.startsAt).month }}</span><span class="ps-day">{{ dayBlock(s.startsAt).day }}</span><span class="ps-wd">{{ dayBlock(s.startsAt).weekday }}</span></span>
              <span class="ps-main">
                <span class="ps-title-line">
                  <span class="ps-title">{{ s.title }}</span>
                  <StatusBadge :status="s.status" />
                  <span v-if="s.transportNeeded" class="chip chip-info"><Icon name="van" :size="12" /> Transport needed</span>
                </span>
                <span class="ps-meta">{{ fmtDay(s.startsAt) }} · {{ fmtTimeRange(s.startsAt, s.endsAt) }} · {{ s.location }}</span>
              </span>
              <span class="ps-fill">
                <FillBar :confirmed="fillOf(s).confirmed" :attended="fillOf(s).attended" :capacity="s.capacity" show-label />
                <span class="ps-rel">{{ relativeDay(s.startsAt) }}</span>
              </span>
              <span class="ps-go" aria-hidden="true"><Icon name="chevron-right" :size="16" /></span>
            </RouterLink>
          </div>
        </template>
      </section>
    </template>

    <ShiftFormModal
      v-if="showCreate && programs.data.value && program"
      :programs="programs.data.value"
      :default-program-id="program.id"
      @close="closeCreate"
      @created="onCreated"
    />
  </div>
</template>

<style scoped>
.back-link { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 14px; }
.back-link:hover { color: var(--forest); }
.prog-hero { display: flex; gap: 28px; justify-content: space-between; padding: 26px 26px 24px; margin-bottom: 18px; overflow: hidden; }
.prog-hero::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--forest-3); }
.ph-main { flex: 1; min-width: 0; }
.ph-tags { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.ph-summary { font-size: 14px; color: var(--ink-2); line-height: 1.6; margin-top: 10px; max-width: 60ch; }
.ph-dates { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--muted); margin-top: 12px; }
.ph-side { flex: none; width: 300px; display: flex; flex-direction: column; gap: 12px; }
.ph-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; background: var(--paper); border: 1px solid var(--line); border-radius: 13px; padding: 12px 14px; }
.ph-stat { display: flex; flex-direction: column; }
.ph-stat-val { font-family: var(--font-display); font-size: 24px; font-weight: 600; line-height: 1.1; }
.ph-stat-label { font-size: 9.5px; color: var(--muted); letter-spacing: 0.04em; text-transform: uppercase; font-weight: 650; }
.ph-fill-top { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 5px; }
.ph-fill-pct { font-family: var(--font-display); font-size: 15px; font-weight: 600; }
.roster-card { padding: 20px 22px 12px; }
.roster-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.ps-list { display: flex; flex-direction: column; margin: 0 -8px; }
.ps-row { display: flex; align-items: center; gap: 13px; padding: 11px 8px; border-radius: 12px; }
.ps-row + .ps-row { border-top: 1px solid #f0eadb; }
.ps-row:hover { background: var(--surface-2); }
.ps-row.cancelled .ps-title { color: var(--muted); text-decoration: line-through; }
.ps-date { flex: none; width: 46px; height: 52px; border-radius: 11px; background: var(--paper); border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ps-mon { font-size: 8px; font-weight: 800; letter-spacing: 0.1em; color: var(--clay); }
.ps-day { font-family: var(--font-display); font-size: 20px; font-weight: 600; line-height: 1.05; }
.ps-wd { font-size: 8px; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
.ps-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.ps-title-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ps-title { font-family: var(--font-display); font-size: 17px; font-weight: 600; }
.ps-meta { font-size: 11.5px; color: var(--muted); }
.ps-fill { flex: none; width: 170px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.ps-fill :deep(.fill) { width: 100%; }
.ps-fill :deep(.fill-label) { font-size: 10.5px; }
.ps-rel { font-size: 10px; color: var(--muted); }
.ps-go { color: var(--muted); flex: none; }
.ps-row:hover .ps-go { color: var(--forest); }
@media (max-width: 1080px) { .prog-hero { flex-direction: column; } .ph-side { width: 100%; } }
@media (max-width: 700px) { .ps-fill { display: none; } }
</style>
