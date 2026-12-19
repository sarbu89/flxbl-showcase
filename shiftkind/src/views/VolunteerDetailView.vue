<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import { loadVolunteerDetail } from '../lib/data';
import type { Volunteer } from '../flxbl/_generated';
import { dayBlock, fmtDay, fmtHours, fmtTimeRange, initials, plural } from '../lib/format';
import { toastSuccess } from '../lib/toast';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import VolunteerFormModal from '../components/VolunteerFormModal.vue';

const route = useRoute();
const volunteerId = String(route.params.id);
const detail = useLoader(() => loadVolunteerDetail(volunteerId));
const showEdit = ref(false);

const d = computed(() => detail.data.value);
const v = computed(() => d.value?.volunteer ?? null);
const attendedCount = computed(() => (d.value?.signups ?? []).filter((s) => s.signup.status === 'attended').length);

function onSaved(saved: Volunteer): void {
  showEdit.value = false;
  toastSuccess('Volunteer updated', `${saved.name}’s details are saved.`);
  void detail.reload();
}
</script>

<template>
  <div class="vol-detail" data-testid="volunteer-detail">
    <RouterLink to="/volunteers" class="back-link"><Icon name="arrow-left" :size="14" /> All volunteers</RouterLink>

    <template v-if="detail.loading.value && !d">
      <div class="card card-pad" style="margin-bottom: 18px"><div class="skeleton" style="width: 34%; height: 36px"></div><div class="skeleton" style="width: 56%; height: 14px; margin-top: 16px"></div></div>
      <div class="card card-pad"><div class="skeleton" style="width: 26%; height: 22px"></div><div v-for="i in 3" :key="i" class="skeleton" style="height: 54px; margin-top: 12px"></div></div>
    </template>

    <div v-else-if="detail.error.value" class="card card-pad" data-testid="volunteer-error">
      <div class="state-box">
        <span class="state-icon"><Icon name="warning" :size="20" /></span>
        <strong>We couldn’t open that volunteer</strong>
        <p class="small">{{ detail.error.value }}</p>
        <p class="small muted">If you followed a link from another workspace, that record is not part of this workspace’s data.</p>
        <div style="display: flex; gap: 8px; margin-top: 6px">
          <button type="button" class="btn btn-secondary btn-sm" @click="detail.reload()">Try again</button>
          <RouterLink to="/volunteers" class="btn btn-primary btn-sm"><Icon name="arrow-left" :size="14" /> Back to directory</RouterLink>
        </div>
      </div>
    </div>

    <template v-else-if="d && v">
      <section class="card vd-hero">
        <div class="vd-id">
          <span class="vd-avatar" aria-hidden="true">{{ initials(v.name) }}</span>
          <div class="vd-info">
            <div class="vd-tags"><StatusBadge :status="v.status" /><span class="chip">Volunteer</span></div>
            <h1 class="page-title">{{ v.name }}</h1>
            <div class="vd-contacts">
              <a :href="`mailto:${v.email}`" class="vd-contact"><Icon name="mail" :size="14" /> {{ v.email }}</a>
              <a v-if="v.phone" :href="`tel:${v.phone}`" class="vd-contact"><Icon name="phone" :size="14" /> {{ v.phone }}</a>
            </div>
          </div>
          <button type="button" class="btn btn-secondary" data-testid="edit-volunteer-btn" @click="showEdit = true"><Icon name="edit" :size="15" /> Edit volunteer</button>
        </div>

        <div class="vd-stats">
          <div class="vd-stat"><span class="vd-stat-val">{{ fmtHours(d.hoursAttended) }}</span><span class="vd-stat-label">hours served</span></div>
          <div class="vd-stat"><span class="vd-stat-val">{{ fmtHours(d.hoursConfirmed) }}</span><span class="vd-stat-label">confirmed ahead</span></div>
          <div class="vd-stat"><span class="vd-stat-val">{{ attendedCount }}</span><span class="vd-stat-label">shifts attended</span></div>
          <div class="vd-stat"><span class="vd-stat-val">{{ d.signups.length }}</span><span class="vd-stat-label">signups all-time</span></div>
        </div>

        <div class="vd-fields">
          <div class="vd-block">
            <p class="eyebrow">Skills</p>
            <div class="vd-chips">
              <span v-for="s in v.skills ?? []" :key="s" class="chip chip-sage">{{ s }}</span>
              <span v-if="!(v.skills ?? []).length" class="small muted">No skills listed yet — edit the profile to add some.</span>
            </div>
          </div>
          <div class="vd-block">
            <p class="eyebrow">Availability</p>
            <div class="vd-chips">
              <span v-for="a in v.availability ?? []" :key="a" class="chip"><Icon name="clock" :size="12" /> {{ a }}</span>
              <span v-if="!(v.availability ?? []).length" class="small muted">No availability set.</span>
            </div>
          </div>
          <div class="vd-block vd-emergency" :class="{ empty: !v.emergencyContact }">
            <p class="eyebrow"><Icon name="heart" :size="12" /> Emergency contact <span class="v2-tag">schema v2</span></p>
            <p class="vd-em-val" data-testid="emergency-contact">{{ v.emergencyContact || 'Not on file yet — add one when you edit the profile.' }}</p>
            <p class="vd-em-note">Added with the v2 schema migration; older records stay valid until updated.</p>
          </div>
        </div>
      </section>

      <section class="card hist-card" aria-labelledby="hist-title">
        <div class="hist-head">
          <div>
            <h2 id="hist-title" class="card-title">Signup history</h2>
            <p class="card-sub">{{ plural(d.signups.length, 'signup') }} across every program</p>
          </div>
          <RouterLink to="/shifts" class="btn-link">Find a shift <Icon name="arrow-right" :size="14" /></RouterLink>
        </div>

        <div v-if="d.signups.length === 0" class="state-box">
          <span class="state-icon"><Icon name="calendar" :size="20" /></span>
          <strong>No signups yet</strong>
          <p class="small">Head to a shift roster and add {{ v.name.split(' ')[0] }} — the signup will appear here.</p>
          <RouterLink to="/shifts" class="btn btn-primary btn-sm" style="margin-top: 6px">Browse shifts</RouterLink>
        </div>

        <div v-else class="hist-list">
          <div v-for="row in d.signups" :key="row.signup.id" class="hist-row" :class="{ dim: row.signup.status === 'cancelled' || row.signup.status === 'no_show' }" data-testid="signup-history-row">
            <span class="hist-date" aria-hidden="true">
              <span class="hd-mon">{{ row.shift ? dayBlock(row.shift.startsAt).month : '—' }}</span>
              <span class="hd-day">{{ row.shift ? dayBlock(row.shift.startsAt).day : '–' }}</span>
            </span>
            <span class="hist-main">
              <RouterLink v-if="row.shift" :to="`/shifts/${row.shift.id}`" class="hist-title">{{ row.shift.title }}</RouterLink>
              <span v-else class="hist-title">Shift no longer linked</span>
              <span class="hist-meta">
                <template v-if="row.shift">{{ fmtDay(row.shift.startsAt) }} · {{ fmtTimeRange(row.shift.startsAt, row.shift.endsAt) }}</template>
                <template v-if="row.program"> · {{ row.program.name }}</template>
              </span>
              <span v-if="row.signup.notes" class="hist-note"><Icon name="edit" :size="11" /> {{ row.signup.notes }}</span>
            </span>
            <span class="hist-status"><StatusBadge :status="row.signup.status" /></span>
            <span class="hist-hours">{{ row.signup.hours != null ? fmtHours(row.signup.hours) : '—' }}</span>
          </div>
        </div>
      </section>
    </template>

    <VolunteerFormModal v-if="showEdit && v" :volunteer="v" @close="showEdit = false" @saved="onSaved" />
  </div>
</template>

<style scoped>
.back-link { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 14px; }
.back-link:hover { color: var(--forest); }
.vd-hero { padding: 24px 26px 20px; margin-bottom: 18px; }
.vd-id { display: flex; align-items: flex-start; gap: 16px; }
.vd-avatar { flex: none; width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; background: var(--sage); color: #2c4936; font-family: var(--font-display); font-size: 24px; font-weight: 650; }
.vd-info { flex: 1; min-width: 0; }
.vd-tags { display: flex; gap: 6px; align-items: center; margin-bottom: 6px; }
.vd-contacts { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 8px; }
.vd-contact { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; color: var(--ink-2); }
.vd-contact:hover { color: var(--forest); text-decoration: underline; }
.vd-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); }
.vd-stat { display: flex; flex-direction: column; }
.vd-stat-val { font-family: var(--font-display); font-size: 26px; font-weight: 600; line-height: 1.1; }
.vd-stat-label { font-size: 10px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 650; }
.vd-fields { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 18px; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
.vd-block .eyebrow { display: flex; align-items: center; gap: 4px; margin-bottom: 7px; }
.vd-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.vd-emergency { background: var(--gold-soft); border-radius: 12px; padding: 11px 13px; }
.vd-emergency .eyebrow { color: #6d4d10; }
.vd-emergency.empty { background: var(--surface-2); border: 1px dashed var(--line-strong); }
.vd-em-val { font-size: 13.5px; font-weight: 600; color: #40300c; }
.vd-emergency.empty .vd-em-val { color: var(--muted); font-weight: 500; }
.vd-em-note { font-size: 10.5px; color: #7a5c22; margin-top: 4px; }
.v2-tag { font-size: 8.5px; background: rgba(28, 42, 33, 0.1); padding: 1px 5px; border-radius: 999px; letter-spacing: 0.04em; color: #6d4d10; }
.hist-card { padding: 20px 22px 12px; }
.hist-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.hist-list { display: flex; flex-direction: column; margin: 0 -8px; }
.hist-row { display: flex; align-items: center; gap: 13px; padding: 11px 8px; border-radius: 12px; }
.hist-row + .hist-row { border-top: 1px solid #f0eadb; }
.hist-row:hover { background: var(--surface-2); }
.hist-row.dim .hist-title { color: var(--muted); }
.hist-date { flex: none; width: 44px; height: 48px; border-radius: 11px; background: var(--paper); border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; }
.hd-mon { font-size: 8px; font-weight: 800; letter-spacing: 0.1em; color: var(--clay); }
.hd-day { font-family: var(--font-display); font-size: 19px; font-weight: 600; line-height: 1.05; }
.hist-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hist-title { font-family: var(--font-display); font-size: 16.5px; font-weight: 600; color: var(--ink); }
a.hist-title:hover { color: var(--forest-2); text-decoration: underline; text-underline-offset: 3px; }
.hist-meta { font-size: 11.5px; color: var(--muted); }
.hist-note { display: inline-flex; align-items: flex-start; gap: 4px; font-size: 11px; color: var(--ink-2); font-style: italic; margin-top: 2px; }
.hist-note :deep(svg) { flex: none; margin-top: 2px; }
.hist-status { flex: none; }
.hist-hours { flex: none; width: 54px; text-align: right; font-family: var(--font-display); font-size: 15px; font-weight: 600; }
@media (max-width: 900px) { .vd-fields { grid-template-columns: 1fr; } .vd-id { flex-wrap: wrap; } }
@media (max-width: 600px) { .vd-stats { grid-template-columns: 1fr 1fr; } }
</style>
