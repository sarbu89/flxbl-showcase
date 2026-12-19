<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import { loadShiftsPage, fillOf, type ShiftStatus, type ShiftView } from '../lib/data';
import { useDb } from '../lib/db';
import { handleAuthLoss } from '../lib/session';
import { friendlyError } from '../lib/errors';
import { dayBlock, fmtDay, fmtTimeRange, plural, relativeDay, truncate } from '../lib/format';
import { CATEGORY_META } from '../lib/labels';
import { toastSuccess } from '../lib/toast';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import FillBar from '../components/FillBar.vue';
import ShiftFormModal from '../components/ShiftFormModal.vue';

const PAGE_SIZE = 6;
const route = useRoute();
const router = useRouter();

const programs = useLoader(async () => (await useDb().programs.findMany({ limit: 100, orderBy: 'name', orderDirection: 'ASC' })).items);

const dateOptions: Array<{ value: 'upcoming' | 'past' | 'all'; label: string }> = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All dates' },
];

const filters = reactive<{ date: 'upcoming' | 'past' | 'all'; status: '' | ShiftStatus; search: string }>({
  date: 'upcoming',
  status: '',
  search: '',
});
const appliedSearch = ref('');
const shifts = ref<ShiftView[]>([]);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref<string | null>(null);
const hasMore = ref(false);
const endCursor = ref<string | null>(null);
const showCreate = ref(route.query.new === '1');
const reloadTick = ref(0);

let seq = 0;
let searchTimer: number | null = null;

async function loadPage(reset: boolean): Promise<void> {
  const mine = ++seq;
  if (reset) {
    loading.value = true;
    error.value = null;
  } else {
    loadingMore.value = true;
  }
  try {
    const res = await loadShiftsPage({
      filters: { date: filters.date, status: filters.status || undefined, search: appliedSearch.value || undefined },
      first: PAGE_SIZE,
      after: reset ? null : endCursor.value,
    });
    if (mine !== seq) return;
    shifts.value = reset ? res.shifts : [...shifts.value, ...res.shifts];
    hasMore.value = res.hasMore;
    endCursor.value = res.endCursor;
  } catch (e) {
    if (mine === seq && !handleAuthLoss(e)) error.value = friendlyError(e, 'Could not load shifts.');
  } finally {
    if (mine === seq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

onMounted(() => {
  void loadPage(true);
});

watch(
  () => [filters.date, filters.status],
  () => {
    void loadPage(true);
  },
);

watch(
  () => filters.search,
  () => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      appliedSearch.value = filters.search.trim();
      void loadPage(true);
    }, 320);
  },
);

onBeforeUnmount(() => {
  if (searchTimer) window.clearTimeout(searchTimer);
  seq++;
});

const hasActiveFilters = computed(() => filters.date !== 'upcoming' || !!filters.status || !!filters.search.trim());

function clearFilters(): void {
  filters.date = 'upcoming';
  filters.status = '';
  filters.search = '';
  if (searchTimer) window.clearTimeout(searchTimer);
  appliedSearch.value = '';
  void loadPage(true);
}

function retry(): void {
  reloadTick.value++;
  void loadPage(true);
}

function closeCreate(): void {
  showCreate.value = false;
  if (route.query.new) void router.replace({ path: '/shifts' });
}

function onCreated(shift: { id: string; title: string }): void {
  showCreate.value = false;
  toastSuccess('Shift scheduled', `“${truncate(shift.title, 42)}” is on the calendar.`);
  void router.push(`/shifts/${shift.id}`);
}

function conflict(s: ShiftView): boolean {
  return s.status === 'cancelled';
}
</script>

<template>
  <div class="shifts-page" data-testid="shifts-page">
    <div class="page-head">
      <div>
        <p class="eyebrow">Roster &amp; schedule</p>
        <h1 class="page-title">Shifts</h1>
        <p class="page-sub">Every shift across your programs — who’s signed up, how full the roster is, and where a few more hands would help.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" data-testid="new-shift-btn" @click="showCreate = true">
          <Icon name="plus" :size="16" /> New shift
        </button>
      </div>
    </div>

    <div class="filter-bar card">
      <div class="segmented" role="group" aria-label="Filter shifts by date">
        <button
          v-for="opt in dateOptions"
          :key="opt.value"
          type="button"
          class="seg-btn"
          :class="{ active: filters.date === opt.value }"
          :aria-pressed="filters.date === opt.value"
          :data-testid="`date-filter-${opt.value}`"
          @click="filters.date = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
      <div class="filter-right">
        <div class="search-wrap filter-search">
          <Icon name="search" :size="15" />
          <label class="sr-only" for="shift-search">Search shifts</label>
          <input id="shift-search" v-model="filters.search" class="input" type="search" placeholder="Search title or place…" data-testid="shift-search" />
        </div>
        <label class="sr-only" for="shift-status-filter">Filter by status</label>
        <select id="shift-status-filter" v-model="filters.status" class="select filter-status" data-testid="status-filter">
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="full">Full</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button v-if="hasActiveFilters" type="button" class="btn btn-ghost btn-sm" data-testid="clear-filters" @click="clearFilters">
          <Icon name="x" :size="13" /> Clear
        </button>
      </div>
    </div>

    <div class="list-meta">
      <span v-if="!loading && !error" data-testid="shifts-count">
        {{ shifts.length }} {{ shifts.length === 1 ? 'shift' : 'shifts' }} loaded
        <span v-if="hasMore" class="muted"> · more available</span>
      </span>
      <span v-else-if="loading" class="muted">Loading shifts…</span>
    </div>

    <!-- Loading -->
    <div v-if="loading && shifts.length === 0" class="shift-list" aria-hidden="true">
      <div v-for="i in 3" :key="i" class="card shift-row skeleton-row">
        <div class="skeleton" style="width: 54px; height: 58px; border-radius: 12px"></div>
        <div style="flex: 1">
          <div class="skeleton" style="width: 32%; height: 12px"></div>
          <div class="skeleton" style="width: 52%; height: 22px; margin-top: 10px"></div>
          <div class="skeleton" style="width: 70%; height: 12px; margin-top: 10px"></div>
        </div>
        <div class="skeleton" style="width: 150px; height: 12px"></div>
      </div>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="card card-pad">
      <div class="error-banner" role="alert">
        <Icon name="warning" :size="17" />
        <span>We couldn’t load shifts: {{ error }}</span>
        <button type="button" class="btn btn-secondary btn-sm" @click="retry">Try again</button>
      </div>
    </div>

    <!-- Empty -->
    <div v-else-if="shifts.length === 0" class="card card-pad empty-wrap">
      <div class="state-box" data-testid="shifts-empty">
        <span class="state-icon"><Icon name="calendar" :size="20" /></span>
        <strong>No shifts match these filters</strong>
        <p class="small" v-if="hasActiveFilters">Try a wider date range or clear the search to see everything on the schedule.</p>
        <p class="small" v-else>Your schedule is empty. Create the first shift and watch the roster fill up.</p>
        <div class="empty-actions">
          <button v-if="hasActiveFilters" type="button" class="btn btn-secondary btn-sm" @click="clearFilters">Clear filters</button>
          <button type="button" class="btn btn-primary btn-sm" @click="showCreate = true"><Icon name="plus" :size="14" /> New shift</button>
        </div>
      </div>
    </div>

    <!-- List -->
    <template v-else>
      <div class="shift-list" data-testid="shift-list">
        <RouterLink
          v-for="s in shifts"
          :key="s.id"
          :to="`/shifts/${s.id}`"
          class="card shift-row"
          :class="{ cancelled: conflict(s) }"
          data-testid="shift-row"
        >
          <span class="sr-date" aria-hidden="true">
            <span class="sr-month">{{ dayBlock(s.startsAt).month }}</span>
            <span class="sr-day">{{ dayBlock(s.startsAt).day }}</span>
            <span class="sr-wd">{{ dayBlock(s.startsAt).weekday }}</span>
          </span>
          <span class="sr-main">
            <span class="sr-tags">
              <StatusBadge :status="s.status" />
              <span v-if="s.transportNeeded" class="chip chip-info" data-testid="transport-badge"><Icon name="van" :size="12" /> Transport needed</span>
              <span v-if="s.program" class="chip"><Icon :name="CATEGORY_META[s.program.category]?.icon ?? 'spark'" :size="12" /> {{ s.program.name }}</span>
            </span>
            <span class="sr-title">{{ s.title }}</span>
            <span class="sr-meta">
              <span class="sr-meta-item"><Icon name="clock" :size="13" /> {{ fmtDay(s.startsAt) }} · {{ fmtTimeRange(s.startsAt, s.endsAt) }}</span>
              <span class="sr-meta-item"><Icon name="pin" :size="13" /> {{ s.location }}</span>
            </span>
            <span v-if="s.notes" class="sr-notes">{{ truncate(s.notes, 100) }}</span>
          </span>
          <span class="sr-fill">
            <FillBar :confirmed="fillOf(s).confirmed" :attended="fillOf(s).attended" :capacity="s.capacity" show-label />
            <span class="sr-fill-note">
              {{ relativeDay(s.startsAt) }} ·
              {{ fillOf(s).noShow ? `${fillOf(s).noShow} no-show` : fillOf(s).open === 0 ? 'Roster is full' : `${fillOf(s).open} ${fillOf(s).open === 1 ? 'seat' : 'seats'} open` }}
            </span>
          </span>
          <span class="sr-go" aria-hidden="true"><Icon name="chevron-right" :size="17" /></span>
        </RouterLink>
      </div>

      <div class="list-foot">
        <button
          v-if="hasMore"
          type="button"
          class="btn btn-secondary load-more"
          :disabled="loadingMore"
          data-testid="load-more"
          @click="loadPage(false)"
        >
          <span v-if="loadingMore" class="spinner" aria-hidden="true"></span>
          <Icon v-else name="chevron-down" :size="15" />
          {{ loadingMore ? 'Loading more…' : 'Load more shifts' }}
        </button>
        <p v-else class="list-end" data-testid="list-end"><Icon name="check" :size="13" /> You’ve reached the end of the schedule</p>
      </div>
    </template>

    <ShiftFormModal
      v-if="showCreate && programs.data.value"
      :programs="programs.data.value"
      @close="closeCreate"
      @created="onCreated"
    />
  </div>
</template>

<style scoped>
.filter-bar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; padding: 11px 13px; margin-bottom: 12px; }
.segmented { display: inline-flex; background: var(--paper); border: 1px solid var(--line); border-radius: 999px; padding: 3px; gap: 2px; }
.seg-btn { border: none; background: transparent; padding: 6px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--muted); transition: all 0.14s ease; }
.seg-btn:hover { color: var(--ink); }
.seg-btn.active { background: var(--forest); color: #f7f1df; box-shadow: 0 1px 2px rgba(28, 42, 33, 0.2); }
.filter-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.filter-search { width: 230px; }
.filter-search .input { padding-top: 8px; padding-bottom: 8px; border-radius: 999px; }
.filter-status { width: 148px; border-radius: 999px; padding-top: 8px; padding-bottom: 8px; }
.list-meta { font-size: 12px; color: var(--ink-2); font-weight: 550; margin-bottom: 9px; padding: 0 3px; min-height: 18px; }
.shift-list { display: flex; flex-direction: column; gap: 10px; }
.shift-row { display: flex; align-items: center; gap: 16px; padding: 15px 16px; transition: transform 0.14s ease, box-shadow 0.16s ease, border-color 0.16s ease; color: inherit; }
.shift-row:hover { transform: translateY(-1px); box-shadow: 0 10px 26px rgba(28, 42, 33, 0.09); border-color: var(--line-strong); }
.shift-row.cancelled { background: repeating-linear-gradient(135deg, #fbf8f0, #fbf8f0 12px, #f7f3e9 12px, #f7f3e9 24px); }
.shift-row.cancelled .sr-title { color: var(--muted); text-decoration: line-through; text-decoration-color: rgba(109, 115, 100, 0.45); }
.skeleton-row { pointer-events: none; }
.sr-date { flex: none; width: 58px; height: 64px; border-radius: 13px; background: var(--paper); border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; }
.sr-month { font-size: 9px; font-weight: 800; letter-spacing: 0.1em; color: var(--clay); }
.sr-day { font-family: var(--font-display); font-size: 25px; font-weight: 600; line-height: 1.05; }
.sr-wd { font-size: 9px; color: var(--muted); font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; }
.sr-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.sr-tags { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.sr-tags .chip { font-size: 10.5px; padding: 2px 8px; }
.sr-title { font-family: var(--font-display); font-size: 21px; font-weight: 600; letter-spacing: -0.012em; line-height: 1.2; }
.sr-meta { display: flex; align-items: center; gap: 5px 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); }
.sr-meta-item { display: inline-flex; align-items: center; gap: 4px; }
.sr-notes { font-size: 11.5px; color: var(--muted); font-style: italic; }
.sr-fill { flex: none; width: 168px; display: flex; flex-direction: column; gap: 6px; }
.sr-fill :deep(.fill-label) { font-size: 11px; }
.sr-fill-note { font-size: 10.5px; color: var(--muted); }
.sr-go { flex: none; color: var(--muted); width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; }
.shift-row:hover .sr-go { background: var(--forest); color: #f8f1de; }
.list-foot { display: flex; justify-content: center; margin-top: 18px; }
.load-more { min-width: 220px; }
.spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(31, 61, 43, 0.2); border-top-color: var(--forest); animation: spin 0.8s linear infinite; }
.list-end { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--muted); }
.empty-wrap { padding: 26px; }
.empty-actions { display: flex; gap: 8px; margin-top: 8px; }
@media (max-width: 900px) {
  .sr-fill { width: 120px; }
  .sr-notes { display: none; }
}
@media (max-width: 700px) {
  .shift-row { flex-wrap: wrap; }
  .sr-fill { width: 100%; order: 4; padding-left: 70px; }
  .sr-go { display: none; }
  .filter-search { width: 100%; }
}
</style>
