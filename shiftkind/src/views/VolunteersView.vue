<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import { useDb } from '../lib/db';
import type { Volunteer } from '../flxbl/_generated';
import { fmtNumber, initials, plural } from '../lib/format';
import { toastInfo, toastSuccess } from '../lib/toast';
import { downloadCsv } from '../lib/csv';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import VolunteerFormModal from '../components/VolunteerFormModal.vue';

const route = useRoute();
const router = useRouter();
const vol = useLoader(async () => (await useDb().volunteers.findMany({ limit: 100, orderBy: 'name', orderDirection: 'ASC' })).items);

const search = ref('');
const skill = ref('');
const status = ref<'' | 'active' | 'inactive'>(route.query.status === 'inactive' ? 'inactive' : route.query.status === 'active' ? 'active' : '');
const showAdd = ref(route.query.new === '1');

const all = computed<Volunteer[]>(() => vol.data.value ?? []);
const skills = computed<Array<[string, number]>>(() => {
  const counts = new Map<string, number>();
  for (const v of all.value) for (const s of v.skills ?? []) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
});
const activeCount = computed(() => all.value.filter((v) => v.status === 'active').length);

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return all.value.filter((v) => {
    if (status.value && v.status !== status.value) return false;
    if (skill.value && !(v.skills ?? []).includes(skill.value)) return false;
    if (!q) return true;
    return (
      v.name.toLowerCase().includes(q) ||
      v.email.toLowerCase().includes(q) ||
      (v.phone ?? '').toLowerCase().includes(q) ||
      (v.skills ?? []).some((s) => s.toLowerCase().includes(q)) ||
      (v.availability ?? []).some((a) => a.toLowerCase().includes(q))
    );
  });
});

const hasFilters = computed(() => !!search.value.trim() || !!skill.value || !!status.value);

function clearFilters(): void {
  search.value = '';
  skill.value = '';
  status.value = '';
  if (route.query.status || route.query.new) void router.replace({ path: '/volunteers' });
}

function closeAdd(): void {
  showAdd.value = false;
  if (route.query.new) void router.replace({ path: '/volunteers' });
}

function onSaved(v: Volunteer): void {
  showAdd.value = false;
  toastSuccess('Volunteer added', `${v.name} is now in the directory${v.emergencyContact ? ' with an emergency contact on file' : ''}.`);
  if (route.query.new) void router.replace({ path: '/volunteers' });
  void vol.reload();
}

function exportDirectory(): void {
  downloadCsv(
    'shiftkind-volunteers.csv',
    ['Name', 'Email', 'Phone', 'Status', 'Skills', 'Availability', 'Emergency contact'],
    filtered.value.map((v) => [v.name, v.email, v.phone ?? '', v.status, (v.skills ?? []).join('; '), (v.availability ?? []).join('; '), v.emergencyContact ?? '']),
  );
  toastInfo('Directory exported', `${plural(filtered.value.length, 'volunteer')} written to CSV.`);
}
</script>

<template>
  <div class="volunteers-page" data-testid="volunteers-page">
    <div class="page-head">
      <div>
        <p class="eyebrow">People</p>
        <h1 class="page-title">Volunteers</h1>
        <p class="page-sub">The neighbours who make the work possible — search by name or skill, and see who’s ready for the next shift.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary" data-testid="export-volunteers" :disabled="filtered.length === 0" @click="exportDirectory"><Icon name="download" :size="15" /> Export CSV</button>
        <button type="button" class="btn btn-primary" data-testid="add-volunteer-btn" @click="showAdd = true"><Icon name="user-plus" :size="16" /> Add volunteer</button>
      </div>
    </div>

    <div class="vol-summary">
      <span><strong>{{ all.length }}</strong> in the directory</span><span class="dot">·</span>
      <span><strong>{{ activeCount }}</strong> active</span><span class="dot">·</span>
      <span><strong>{{ skills.length }}</strong> skills represented</span>
      <span v-if="hasFilters" class="showing">Showing <strong>{{ filtered.length }}</strong></span>
    </div>

    <div class="filter-bar card">
      <div class="search-wrap vol-search">
        <Icon name="search" :size="15" />
        <label class="sr-only" for="vol-search">Search volunteers</label>
        <input id="vol-search" v-model="search" class="input" type="search" placeholder="Search name, email, skill or availability…" data-testid="volunteer-search" />
      </div>
      <div class="filter-right">
        <label class="sr-only" for="skill-filter">Filter by skill</label>
        <select id="skill-filter" v-model="skill" class="select skill-select" data-testid="skill-filter">
          <option value="">All skills</option>
          <option v-for="[s, n] in skills" :key="s" :value="s">{{ s }} ({{ n }})</option>
        </select>
        <div class="segmented" role="group" aria-label="Filter volunteers by status">
          <button type="button" class="seg-btn" :class="{ active: status === '' }" :aria-pressed="status === ''" data-testid="vol-status-all" @click="status = ''">All</button>
          <button type="button" class="seg-btn" :class="{ active: status === 'active' }" :aria-pressed="status === 'active'" data-testid="vol-status-active" @click="status = 'active'">Active</button>
          <button type="button" class="seg-btn" :class="{ active: status === 'inactive' }" :aria-pressed="status === 'inactive'" data-testid="vol-status-inactive" @click="status = 'inactive'">Inactive</button>
        </div>
        <button v-if="hasFilters" type="button" class="btn btn-ghost btn-sm" data-testid="clear-vol-filters" @click="clearFilters"><Icon name="x" :size="13" /> Clear</button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="vol.loading.value && all.length === 0" class="vol-grid" aria-hidden="true">
      <div v-for="i in 4" :key="i" class="card card-pad">
        <div style="display: flex; gap: 12px; align-items: center"><div class="skeleton" style="width: 46px; height: 46px; border-radius: 50%"></div><div style="flex: 1"><div class="skeleton" style="width: 50%; height: 18px"></div><div class="skeleton" style="width: 70%; height: 12px; margin-top: 8px"></div></div></div>
        <div class="skeleton" style="width: 100%; height: 24px; margin-top: 16px"></div>
        <div class="skeleton" style="width: 80%; height: 12px; margin-top: 12px"></div>
      </div>
    </div>

    <div v-else-if="vol.error.value" class="card card-pad">
      <div class="error-banner" role="alert"><Icon name="warning" :size="17" /><span>We couldn’t load the directory: {{ vol.error.value }}</span><button type="button" class="btn btn-secondary btn-sm" @click="vol.reload()">Try again</button></div>
    </div>

    <div v-else-if="all.length === 0" class="card card-pad" data-testid="volunteers-empty">
      <div class="state-box">
        <span class="state-icon"><Icon name="volunteers" :size="20" /></span>
        <strong>No volunteers in the directory yet</strong>
        <p class="small">Add the first person — their skills and availability will help you match them to the right shift.</p>
        <button type="button" class="btn btn-primary btn-sm" style="margin-top: 6px" @click="showAdd = true"><Icon name="user-plus" :size="14" /> Add the first volunteer</button>
      </div>
    </div>

    <div v-else-if="filtered.length === 0" class="card card-pad" data-testid="volunteers-no-match">
      <div class="state-box">
        <span class="state-icon"><Icon name="search" :size="20" /></span>
        <strong>No volunteers match those filters</strong>
        <p class="small">Try a different skill, or clear the filters to see all {{ all.length }} volunteers.</p>
        <button type="button" class="btn btn-secondary btn-sm" style="margin-top: 6px" @click="clearFilters">Clear filters</button>
      </div>
    </div>

    <div v-else class="vol-grid" data-testid="volunteer-list">
      <RouterLink v-for="v in filtered" :key="v.id" :to="`/volunteers/${v.id}`" class="card vol-card" :class="{ inactive: v.status === 'inactive' }" data-testid="volunteer-card">
        <div class="vc-top">
          <span class="vc-avatar" aria-hidden="true">{{ initials(v.name) }}</span>
          <span class="vc-head">
            <span class="vc-name">{{ v.name }}</span>
            <span class="vc-contact"><Icon name="mail" :size="12" /> {{ v.email }}</span>
            <span class="vc-contact" v-if="v.phone"><Icon name="phone" :size="12" /> {{ v.phone }}</span>
          </span>
          <StatusBadge :status="v.status" />
        </div>
        <div class="vc-skills">
          <span v-for="s in (v.skills ?? []).slice(0, 4)" :key="s" class="chip">{{ s }}</span>
          <span v-if="(v.skills ?? []).length > 4" class="chip chip-outline">+{{ (v.skills ?? []).length - 4 }} more</span>
          <span v-if="!(v.skills ?? []).length" class="small muted">No skills listed yet</span>
        </div>
        <div class="vc-avail"><Icon name="clock" :size="13" /><span>{{ (v.availability ?? []).join(' · ') || 'Availability not set' }}</span></div>
        <div class="vc-emergency" v-if="v.emergencyContact">
          <span class="vc-em-label"><Icon name="heart" :size="12" /> Emergency contact</span>
          <span class="vc-em-val">{{ v.emergencyContact }}</span>
        </div>
        <div class="vc-foot">
          <span class="vc-open">View profile <Icon name="arrow-right" :size="14" /></span>
        </div>
      </RouterLink>
    </div>

    <VolunteerFormModal v-if="showAdd" @close="closeAdd" @saved="onSaved" />
  </div>
</template>

<style scoped>
.vol-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; font-size: 12.5px; color: var(--muted); margin-bottom: 12px; padding: 0 3px; }
.vol-summary strong { color: var(--ink); font-weight: 650; }
.vol-summary .dot { opacity: 0.5; }
.vol-summary .showing { margin-left: auto; color: var(--ink-2); }
.filter-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 11px 13px; margin-bottom: 16px; }
.vol-search { flex: 1; min-width: 240px; max-width: 440px; }
.filter-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.skill-select { width: 190px; border-radius: 999px; padding-top: 8px; padding-bottom: 8px; }
.segmented { display: inline-flex; background: var(--paper); border: 1px solid var(--line); border-radius: 999px; padding: 3px; gap: 2px; }
.seg-btn { border: none; background: transparent; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--muted); }
.seg-btn:hover { color: var(--ink); }
.seg-btn.active { background: var(--forest); color: #f7f1df; }
.vol-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.vol-card { display: flex; flex-direction: column; padding: 18px 18px 12px; gap: 10px; transition: transform 0.14s ease, box-shadow 0.16s ease; }
.vol-card:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(28, 42, 33, 0.1); }
.vol-card.inactive { background: var(--surface-2); }
.vol-card.inactive .vc-avatar { background: var(--paper-2); color: var(--muted); }
.vc-top { display: flex; align-items: flex-start; gap: 11px; }
.vc-avatar { flex: none; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--sage); color: #2c4936; font-family: var(--font-display); font-size: 14px; font-weight: 700; }
.vc-head { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.vc-name { font-family: var(--font-display); font-size: 20px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; }
.vc-contact { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vc-skills { display: flex; flex-wrap: wrap; gap: 4px; min-height: 22px; }
.vc-skills .chip { font-size: 10.5px; padding: 2px 8px; }
.vc-avail { display: flex; align-items: flex-start; gap: 5px; font-size: 11.5px; color: var(--ink-2); }
.vc-avail :deep(svg) { flex: none; margin-top: 1px; color: var(--muted); }
.vc-emergency { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; background: var(--gold-soft); border-radius: 9px; padding: 6px 9px; font-size: 11.5px; }
.vc-em-label { display: inline-flex; align-items: center; gap: 4px; font-size: 9px; font-weight: 750; letter-spacing: 0.07em; text-transform: uppercase; color: #6d4d10; }
.vc-em-val { color: #4c3710; font-weight: 550; }
.vc-foot { display: flex; justify-content: flex-end; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--line); }
.vc-open { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--forest-2); }
.vol-card:hover .vc-open { gap: 7px; }
@media (max-width: 900px) { .vol-grid { grid-template-columns: 1fr; } }
</style>
