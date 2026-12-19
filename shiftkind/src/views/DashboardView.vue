<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import {
  aggregateFill,
  fillOf,
  loadHoursByProgram,
  loadSnapshot,
  upcomingShiftViews,
  type ShiftView,
} from '../lib/data';
import { session } from '../lib/session';
import { CATEGORY_META, coordinatorFirstName, greeting } from '../lib/labels';
import {
  dayBlock,
  fmtDay,
  fmtHours,
  fmtPercent,
  fmtTimeRange,
  initials,
  plural,
  relativeDay,
} from '../lib/format';
import Icon from '../components/Icon.vue';
import FillBar from '../components/FillBar.vue';

const snap = useLoader(loadSnapshot);
const insight = useLoader(loadHoursByProgram);

const now = new Date();
const data = computed(() => snap.data.value);
const upcoming = computed(() => (data.value ? upcomingShiftViews(data.value.shifts, now) : []));
const nextShift = computed(() => upcoming.value[0] ?? null);
const activeVolunteers = computed(() => data.value?.volunteers.filter((v) => v.status === 'active').length ?? 0);
const directoryCount = computed(() => data.value?.volunteers.length ?? 0);
const totals = computed(() => {
  let attended = 0;
  let confirmed = 0;
  for (const s of data.value?.signups ?? []) {
    if (s.status === 'attended') attended += s.hours ?? 0;
    else if (s.status === 'confirmed') confirmed += s.hours ?? 0;
  }
  return { attended, confirmed };
});
const fill = computed(() => aggregateFill(upcoming.value));
const gaps = computed(() => upcoming.value.filter((s) => fillOf(s).ratio < 0.6).slice(0, 3));
const recentVolunteers = computed(() =>
  [...(data.value?.volunteers ?? [])]
    .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
    .slice(0, 4),
);
const isEmptyWorkspace = computed(() => !!data.value && data.value.programs.length === 0 && data.value.shifts.length === 0);

const chartRows = computed(() => {
  const rows = insight.data.value ?? [];
  return [...rows].sort((a, b) => b.attendedHours + b.confirmedHours - (a.attendedHours + a.confirmedHours));
});
const chartMax = computed(() => Math.max(1, ...chartRows.value.map((r) => r.attendedHours + r.confirmedHours)));
const chartTotals = computed(() =>
  chartRows.value.reduce((acc, r) => ({ attended: acc.attended + r.attendedHours, confirmed: acc.confirmed + r.confirmedHours }), { attended: 0, confirmed: 0 }),
);

function barWidth(hours: number): string {
  if (hours <= 0) return '0%';
  return `${Math.max(2, Math.round((hours / chartMax.value) * 100))}%`;
}

function catIcon(s: ShiftView): string {
  return s.program ? CATEGORY_META[s.program.category]?.icon ?? 'spark' : 'spark';
}

const firstName = computed(() => coordinatorFirstName(session.me?.email));
const workspaceName = computed(() => session.me?.tenant?.name ?? 'your workspace');
const todayHeadline = computed(() => `${greeting(now)}, ${firstName.value}`);
</script>

<template>
  <div class="dash" data-testid="dashboard">
    <div class="page-head">
      <div>
        <p class="eyebrow">Overview</p>
        <h1 class="page-title">{{ todayHeadline }}</h1>
        <p class="page-sub">
          Here’s the shape of the week across <strong>{{ workspaceName }}</strong> — who’s showing up, where the
          gaps are, and how many hours are landing in the community.
        </p>
      </div>
      <div class="page-actions">
        <RouterLink to="/volunteers?new=1" class="btn btn-secondary"><Icon name="user-plus" :size="16" /> Add volunteer</RouterLink>
        <RouterLink to="/shifts?new=1" class="btn btn-primary" data-testid="dashboard-new-shift"><Icon name="plus" :size="16" /> New shift</RouterLink>
      </div>
    </div>

    <!-- Loading -->
    <template v-if="snap.loading.value && !data">
      <div class="stats-grid">
        <div v-for="i in 4" :key="i" class="card stat-card"><div class="skeleton" style="width: 42%; height: 11px"></div><div class="skeleton" style="width: 34%; height: 38px; margin-top: 14px"></div><div class="skeleton" style="width: 62%; height: 11px; margin-top: 12px"></div></div>
      </div>
      <div class="dash-grid">
        <div class="card card-pad"><div class="skeleton" style="width: 30%; height: 20px"></div><div v-for="i in 4" :key="i" class="skeleton" style="height: 62px; margin-top: 14px"></div></div>
        <div class="card card-pad"><div class="skeleton" style="width: 45%; height: 20px"></div><div v-for="i in 5" :key="i" class="skeleton" style="height: 34px; margin-top: 14px"></div></div>
      </div>
    </template>

    <!-- Error -->
    <div v-else-if="snap.error.value" class="card card-pad">
      <div class="error-banner" role="alert">
        <Icon name="warning" :size="17" />
        <span>We couldn’t load this workspace: {{ snap.error.value }}</span>
        <button type="button" class="btn btn-secondary btn-sm" @click="snap.reload()">Try again</button>
      </div>
    </div>

    <template v-else-if="data">
      <!-- Onboarding empty state -->
      <div v-if="isEmptyWorkspace" class="card card-pad onboarding">
        <span class="onboarding-ico"><Icon name="spark" :size="22" /></span>
        <h2>Your workspace is a blank page — the good kind.</h2>
        <p>Start by creating a program, then schedule the first shift and invite volunteers to sign up. Everything you enter here is stored in your FLXBL tenant graph.</p>
        <div class="onboarding-actions">
          <RouterLink to="/programs?new=1" class="btn btn-primary"><Icon name="plus" :size="16" /> Create a program</RouterLink>
          <RouterLink to="/volunteers?new=1" class="btn btn-secondary"><Icon name="user-plus" :size="16" /> Add a volunteer</RouterLink>
        </div>
      </div>

      <template v-else>
        <!-- Stat cards -->
        <div class="stats-grid">
          <div class="card stat-card accent-sage" data-testid="stat-upcoming">
            <div class="stat-top"><span class="eyebrow">Upcoming shifts</span><span class="stat-ico ico-sage"><Icon name="calendar" :size="17" /></span></div>
            <p class="stat-value">{{ upcoming.length }}</p>
            <p class="stat-note" v-if="nextShift">Next {{ relativeDay(nextShift.startsAt).toLowerCase() }} · {{ fmtDay(nextShift.startsAt) }}</p>
            <p class="stat-note" v-else>Nothing on the calendar right now</p>
          </div>
          <div class="card stat-card accent-gold" data-testid="stat-volunteers">
            <div class="stat-top"><span class="eyebrow">Active volunteers</span><span class="stat-ico ico-gold"><Icon name="volunteers" :size="17" /></span></div>
            <p class="stat-value">{{ activeVolunteers }}</p>
            <p class="stat-note">{{ directoryCount }} people in the directory</p>
          </div>
          <div class="card stat-card accent-clay" data-testid="stat-attended">
            <div class="stat-top"><span class="eyebrow">Hours served</span><span class="stat-ico ico-clay"><Icon name="clock" :size="17" /></span></div>
            <p class="stat-value">{{ fmtHours(totals.attended).replace(' h', '') }}<span class="stat-unit">h</span></p>
            <p class="stat-note">+ {{ fmtHours(totals.confirmed) }} confirmed on the books</p>
          </div>
          <div class="card stat-card accent-forest" data-testid="stat-fill">
            <div class="stat-top"><span class="eyebrow">Upcoming fill rate</span><span class="stat-ico ico-forest"><Icon name="spark" :size="17" /></span></div>
            <p class="stat-value">{{ fmtPercent(fill.ratio) }}</p>
            <p class="stat-note">{{ fill.filled }} of {{ fill.capacity }} seats filled</p>
          </div>
        </div>

        <div class="dash-grid">
          <!-- Next up -->
          <section class="card card-pad nextup" aria-labelledby="nextup-title">
            <div class="card-head">
              <div>
                <h2 id="nextup-title" class="card-title">Next up</h2>
                <p class="card-sub">The next {{ Math.min(5, upcoming.length) }} shifts that need good people.</p>
              </div>
              <RouterLink to="/shifts" class="btn-link">All shifts <Icon name="arrow-right" :size="14" /></RouterLink>
            </div>
            <div v-if="upcoming.length === 0" class="state-box">
              <span class="state-icon"><Icon name="calendar" :size="20" /></span>
              <strong>Nothing scheduled yet</strong>
              <p class="small">Create a shift to give volunteers something to show up for.</p>
              <RouterLink to="/shifts?new=1" class="btn btn-primary btn-sm" style="margin-top: 6px"><Icon name="plus" :size="14" /> New shift</RouterLink>
            </div>
            <div v-else class="up-list" data-testid="upcoming-list">
              <RouterLink v-for="s in upcoming.slice(0, 5)" :key="s.id" :to="`/shifts/${s.id}`" class="up-row" data-testid="upcoming-row">
                <span class="up-date" aria-hidden="true">
                  <span class="up-month">{{ dayBlock(s.startsAt).month }}</span>
                  <span class="up-day">{{ dayBlock(s.startsAt).day }}</span>
                  <span class="up-wd">{{ dayBlock(s.startsAt).weekday }}</span>
                </span>
                <span class="up-main">
                  <span class="up-title-line">
                    <span class="up-title">{{ s.title }}</span>
                    <span v-if="s.transportNeeded" class="chip chip-info" data-testid="transport-badge"><Icon name="van" :size="12" /> Transport needed</span>
                  </span>
                  <span class="up-meta">
                    <span class="up-program"><Icon :name="catIcon(s)" :size="13" /> {{ s.program?.name ?? 'Unassigned program' }}</span>
                    <span class="up-sep">·</span>
                    <span>{{ fmtTimeRange(s.startsAt, s.endsAt) }}</span>
                    <span class="up-sep">·</span>
                    <span class="up-loc">{{ s.location }}</span>
                  </span>
                  <span class="up-fill">
                    <FillBar :confirmed="fillOf(s).confirmed" :attended="fillOf(s).attended" :capacity="s.capacity" show-label />
                    <span class="up-rel">{{ relativeDay(s.startsAt) }}</span>
                  </span>
                </span>
                <span class="up-go" aria-hidden="true"><Icon name="arrow-right" :size="16" /></span>
              </RouterLink>
            </div>
          </section>

          <!-- GraphQL insight -->
          <section class="card card-pad chart" aria-labelledby="chart-title" data-testid="hours-chart">
            <div class="card-head">
              <div>
                <h2 id="chart-title" class="card-title">Hours by program</h2>
                <p class="card-sub">Where volunteer time is landing this season.</p>
              </div>
              <span class="gql-chip" title="Fetched live with client.graphql(tenantId, …)"><Icon name="spark" :size="12" /> GraphQL insight</span>
            </div>

            <template v-if="insight.loading.value">
              <div v-for="i in 5" :key="i" style="margin-top: 14px">
                <div class="skeleton" style="width: 40%; height: 12px"></div>
                <div class="skeleton" style="width: 100%; height: 12px; margin-top: 8px"></div>
              </div>
            </template>
            <div v-else-if="insight.error.value" class="error-banner" role="alert">
              <Icon name="warning" :size="16" />
              <span>The GraphQL insight didn’t load: {{ insight.error.value }}</span>
              <button type="button" class="btn btn-secondary btn-sm" @click="insight.reload()">Retry</button>
            </div>
            <div v-else-if="chartRows.length === 0" class="state-box">
              <span class="state-icon"><Icon name="spark" :size="20" /></span>
              <strong>No programs to chart yet</strong>
              <p class="small">Once you add programs and log some hours, they’ll show up here.</p>
            </div>
            <template v-else>
              <div class="hbars">
                <div v-for="row in chartRows" :key="row.id" class="hbar">
                  <div class="hbar-top">
                    <span class="hbar-name"><span class="hbar-cat"><Icon :name="CATEGORY_META[row.category as keyof typeof CATEGORY_META]?.icon ?? 'spark'" :size="13" /></span>{{ row.name }}</span>
                    <span class="hbar-val">{{ fmtHours(row.attendedHours + row.confirmedHours) }}</span>
                  </div>
                  <div class="hbar-track" role="img" :aria-label="`${row.name}: ${fmtHours(row.attendedHours)} attended, ${fmtHours(row.confirmedHours)} confirmed`">
                    <span class="hbar-att" :style="{ width: barWidth(row.attendedHours) }"></span>
                    <span class="hbar-conf" :style="{ width: barWidth(row.confirmedHours) }"></span>
                  </div>
                  <p class="hbar-sub">
                    <span>{{ row.attendedCount }} attended</span><span>{{ row.confirmedCount }} confirmed</span><span>{{ plural(row.shiftCount, 'shift') }}</span>
                  </p>
                </div>
              </div>
              <div class="chart-legend">
                <span><i class="lg-att"></i>Attended · {{ fmtHours(chartTotals.attended) }}</span>
                <span><i class="lg-conf"></i>Confirmed · {{ fmtHours(chartTotals.confirmed) }}</span>
              </div>
              <p class="chart-foot">
                <Icon name="spark" :size="12" /> One GraphQL traversal: <code>programs → shifts → signups</code>
              </p>
            </template>
          </section>
        </div>

        <div class="dash-grid lower">
          <!-- Roster gaps -->
          <section class="card card-pad" aria-labelledby="gaps-title">
            <div class="card-head">
              <div>
                <h2 id="gaps-title" class="card-title">Roster gaps</h2>
                <p class="card-sub">Upcoming shifts under 60% filled — a nudge here goes a long way.</p>
              </div>
              <RouterLink to="/shifts" class="btn-link">Browse shifts <Icon name="arrow-right" :size="14" /></RouterLink>
            </div>
            <div v-if="gaps.length === 0" class="state-box good">
              <span class="state-icon"><Icon name="check" :size="20" /></span>
              <strong>Every upcoming shift is well staffed</strong>
              <p class="small">Nothing under 60% — enjoy the quiet, or invite a few more hands anyway.</p>
            </div>
            <div v-else class="gap-list">
              <RouterLink v-for="s in gaps" :key="s.id" :to="`/shifts/${s.id}`" class="gap-row">
                <span class="gap-date"><span class="gap-day">{{ dayBlock(s.startsAt).day }}</span><span class="gap-mon">{{ dayBlock(s.startsAt).month }}</span></span>
                <span class="gap-main">
                  <span class="gap-title">{{ s.title }}</span>
                  <span class="gap-meta">{{ s.program?.name ?? 'Unassigned program' }} · {{ fmtDay(s.startsAt) }} · {{ fmtTimeRange(s.startsAt, s.endsAt) }}</span>
                  <FillBar :confirmed="fillOf(s).confirmed" :attended="fillOf(s).attended" :capacity="s.capacity" compact />
                </span>
                <span class="gap-open">
                  <span class="gap-num">{{ fillOf(s).open }}</span>
                  <span class="gap-open-label">{{ fillOf(s).open === 1 ? 'seat open' : 'seats open' }}</span>
                  <span class="btn btn-secondary btn-sm">Fill it <Icon name="arrow-right" :size="13" /></span>
                </span>
              </RouterLink>
            </div>
          </section>

          <!-- Newest volunteers -->
          <section class="card card-pad" aria-labelledby="newvol-title">
            <div class="card-head">
              <div>
                <h2 id="newvol-title" class="card-title">Newest volunteers</h2>
                <p class="card-sub">Fresh skills and willing hands in the directory.</p>
              </div>
              <RouterLink to="/volunteers" class="btn-link">Directory <Icon name="arrow-right" :size="14" /></RouterLink>
            </div>
            <div v-if="recentVolunteers.length === 0" class="state-box">
              <span class="state-icon"><Icon name="volunteers" :size="20" /></span>
              <strong>No volunteers yet</strong>
              <RouterLink to="/volunteers?new=1" class="btn btn-primary btn-sm" style="margin-top: 6px"><Icon name="user-plus" :size="14" /> Add the first volunteer</RouterLink>
            </div>
            <div v-else class="vol-list">
              <RouterLink v-for="v in recentVolunteers" :key="v.id" :to="`/volunteers/${v.id}`" class="vol-row">
                <span class="vol-avatar" aria-hidden="true">{{ initials(v.name) }}</span>
                <span class="vol-main">
                  <span class="vol-name">{{ v.name }}</span>
                  <span class="vol-skills">
                    <span v-for="sk in (v.skills ?? []).slice(0, 3)" :key="sk" class="chip">{{ sk }}</span>
                    <span v-if="(v.skills ?? []).length > 3" class="chip chip-outline">+{{ (v.skills ?? []).length - 3 }}</span>
                  </span>
                </span>
                <span class="vol-go" aria-hidden="true"><Icon name="chevron-right" :size="15" /></span>
              </RouterLink>
            </div>
          </section>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 18px; }
.stat-card { padding: 17px 18px 15px; overflow: hidden; }
.stat-card::after { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; opacity: 0.85; }
.accent-sage::after { background: var(--sage-deep); }
.accent-gold::after { background: var(--gold); }
.accent-clay::after { background: var(--clay); }
.accent-forest::after { background: var(--forest); }
.stat-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.stat-ico { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; }
.ico-sage { background: var(--sage); color: #2f4a38; }
.ico-gold { background: var(--gold-soft); color: #7a5713; }
.ico-clay { background: var(--clay-soft); color: #8a3a17; }
.ico-forest { background: #dbe6da; color: var(--forest); }
.stat-value { font-family: var(--font-display); font-size: 42px; font-weight: 600; line-height: 1; letter-spacing: -0.03em; margin-top: 13px; color: var(--ink); }
.stat-unit { font-size: 20px; font-weight: 500; margin-left: 2px; color: var(--muted); letter-spacing: 0; }
.stat-note { font-size: 11.5px; color: var(--muted); margin-top: 7px; }

.dash-grid { display: grid; grid-template-columns: minmax(0, 1.52fr) minmax(0, 1fr); gap: 18px; align-items: start; margin-bottom: 18px; }
.dash-grid.lower { margin-bottom: 0; }

.up-list { display: flex; flex-direction: column; margin: 0 -10px; }
.up-row { display: flex; align-items: center; gap: 14px; padding: 12px 10px; border-radius: 13px; transition: background 0.15s ease; }
.up-row + .up-row { border-top: 1px solid #f0eadb; }
.up-row:hover { background: var(--surface-2); }
.up-date { flex: none; width: 50px; height: 56px; border-radius: 12px; background: var(--paper); border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; }
.up-month { font-size: 8.5px; font-weight: 800; letter-spacing: 0.1em; color: var(--clay); }
.up-day { font-family: var(--font-display); font-size: 22px; font-weight: 600; line-height: 1.05; color: var(--ink); }
.up-wd { font-size: 8.5px; color: var(--muted); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.up-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.up-title-line { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.up-title { font-family: var(--font-display); font-size: 17.5px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.2; }
.up-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 11.5px; color: var(--muted); }
.up-program { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-2); font-weight: 550; }
.up-sep { opacity: 0.5; }
.up-loc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px; }
.up-fill { display: flex; align-items: center; gap: 10px; margin-top: 4px; max-width: 320px; }
.up-fill :deep(.fill) { flex: 1; }
.up-rel { font-size: 10.5px; font-weight: 650; color: var(--forest-2); white-space: nowrap; background: var(--sage); padding: 2px 7px; border-radius: 999px; }
.up-go { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; color: var(--muted); }
.up-row:hover .up-go { background: var(--forest); color: #f8f1de; }

.gql-chip { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #6d4d10; background: var(--gold-soft); padding: 4px 9px; border-radius: 999px; white-space: nowrap; }
.hbars { display: flex; flex-direction: column; gap: 15px; }
.hbar-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
.hbar-name { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: var(--ink); min-width: 0; }
.hbar-cat { width: 22px; height: 22px; border-radius: 7px; background: var(--paper-2); display: grid; place-items: center; color: var(--ink-2); flex: none; }
.hbar-val { font-family: var(--font-display); font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; }
.hbar-track { height: 11px; border-radius: 999px; background: var(--paper-2); display: flex; overflow: hidden; gap: 2px; }
.hbar-att { height: 100%; background: var(--forest); border-radius: 999px 0 0 999px; transition: width 0.5s ease; min-width: 0; }
.hbar-conf { height: 100%; background: var(--gold); border-radius: 0 999px 999px 0; transition: width 0.5s ease; min-width: 0; }
.hbar-att + .hbar-conf { border-radius: 0 999px 999px 0; }
.hbar-sub { display: flex; gap: 9px; flex-wrap: wrap; margin-top: 5px; font-size: 10.5px; color: var(--muted); }
.hbar-sub span + span::before { content: '·'; margin-right: 9px; opacity: 0.6; }
.chart-legend { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 11.5px; color: var(--ink-2); font-weight: 550; }
.chart-legend span { display: inline-flex; align-items: center; gap: 6px; }
.chart-legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.lg-att { background: var(--forest); }
.lg-conf { background: var(--gold); }
.chart-foot { display: flex; align-items: center; gap: 5px; margin-top: 11px; font-size: 10.5px; color: var(--muted); }
.chart-foot code { font-family: var(--font-mono); font-size: 10px; background: var(--paper-2); border-radius: 5px; padding: 1px 5px; color: var(--ink-2); }

.gap-list { display: flex; flex-direction: column; gap: 4px; margin: 0 -8px; }
.gap-row { display: flex; align-items: center; gap: 13px; padding: 10px 8px; border-radius: 12px; transition: background 0.15s ease; }
.gap-row:hover { background: var(--surface-2); }
.gap-row + .gap-row { border-top: 1px solid #f0eadb; }
.gap-date { flex: none; width: 42px; height: 44px; border-radius: 10px; background: var(--clay-soft); color: #7f3515; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.gap-day { font-family: var(--font-display); font-size: 19px; font-weight: 650; line-height: 1; }
.gap-mon { font-size: 8px; font-weight: 750; letter-spacing: 0.08em; }
.gap-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.gap-title { font-family: var(--font-display); font-size: 16px; font-weight: 600; }
.gap-meta { font-size: 11px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gap-open { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; }
.gap-num { font-family: var(--font-display); font-size: 19px; font-weight: 650; color: var(--clay); line-height: 1; }
.gap-open-label { font-size: 9.5px; color: var(--muted); margin-bottom: 5px; }
.gap-open .btn { pointer-events: none; }

.vol-list { display: flex; flex-direction: column; margin: 0 -8px; }
.vol-row { display: flex; align-items: center; gap: 11px; padding: 9px 8px; border-radius: 11px; }
.vol-row:hover { background: var(--surface-2); }
.vol-row + .vol-row { border-top: 1px solid #f0eadb; }
.vol-avatar { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--sage); color: #2c4936; font-size: 11.5px; font-weight: 700; font-family: var(--font-display); }
.vol-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.vol-name { font-size: 13.5px; font-weight: 600; }
.vol-skills { display: flex; flex-wrap: wrap; gap: 4px; }
.vol-skills .chip { font-size: 10px; padding: 2px 7px; }
.vol-go { color: var(--muted); }
.state-box.good { border-color: #b9cfbf; background: rgba(219, 230, 211, 0.35); }
.state-box.good .state-icon { background: var(--sage); color: var(--forest); }
.onboarding { text-align: center; padding: 46px 30px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.onboarding-ico { width: 52px; height: 52px; border-radius: 16px; background: var(--gold-soft); color: #7a5713; display: grid; place-items: center; margin-bottom: 6px; }
.onboarding h2 { font-size: 28px; }
.onboarding p { color: var(--muted); max-width: 54ch; font-size: 13.5px; }
.onboarding-actions { display: flex; gap: 9px; margin-top: 12px; flex-wrap: wrap; justify-content: center; }

@media (max-width: 1180px) {
  .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .stats-grid { grid-template-columns: 1fr; }
  .up-loc { display: none; }
}
</style>
