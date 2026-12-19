<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useLoader } from '../lib/useLoader';
import {
  createSignupForShift,
  defaultHoursFor,
  fillOf,
  loadShiftDetail,
  setShiftStatus,
  syncShiftStatus,
  updateSignup,
  type RosterEntry,
  type SignupStatus,
} from '../lib/data';
import { useDb } from '../lib/db';
import { handleAuthLoss } from '../lib/session';
import { friendlyError } from '../lib/errors';
import {
  dayBlock,
  fmtDayLong,
  fmtHours,
  fmtTimeRange,
  initials,
  plural,
  shiftDurationHours,
} from '../lib/format';
import { CATEGORY_META } from '../lib/labels';
import { toastError, toastInfo, toastSuccess } from '../lib/toast';
import { downloadCsv } from '../lib/csv';
import Icon from '../components/Icon.vue';
import StatusBadge from '../components/StatusBadge.vue';
import FillBar from '../components/FillBar.vue';
import ModalDialog from '../components/ModalDialog.vue';
import ShiftFormModal from '../components/ShiftFormModal.vue';

const route = useRoute();
const router = useRouter();
const shiftId = String(route.params.id);

const detail = useLoader(() => loadShiftDetail(shiftId));
const programs = useLoader(async () => (await useDb().programs.findMany({ limit: 100, orderBy: 'name', orderDirection: 'ASC' })).items);

const d = computed(() => detail.data.value);
const shift = computed(() => d.value?.shift ?? null);
const roster = computed(() => d.value?.roster ?? []);
const fill = computed(() => (shift.value ? fillOf({ capacity: shift.value.capacity, roster: roster.value }) : null));
const duration = computed(() => (shift.value ? shiftDurationHours(shift.value.startsAt, shift.value.endsAt) : 0));
const rosterVolunteerIds = computed(() => new Set(roster.value.map((r) => r.volunteer?.id).filter(Boolean) as string[]));
const availableVolunteers = computed(() => (d.value?.volunteers ?? []).filter((v) => !rosterVolunteerIds.value.has(v.id)));
const isCancelled = computed(() => shift.value?.status === 'cancelled');
const isFull = computed(() => !!fill.value && fill.value.capacity > 0 && fill.value.filled >= fill.value.capacity);

/* ── Add signup ─────────────────────────────────────────────── */
const showAdd = ref(false);
const addSearch = ref('');
const addSelected = ref<string | null>(null);
const addNotes = ref('');
const addError = ref<string | null>(null);
const adding = ref(false);

const filteredVolunteers = computed(() => {
  const q = addSearch.value.trim().toLowerCase();
  if (!q) return availableVolunteers.value;
  return availableVolunteers.value.filter(
    (v) => v.name.toLowerCase().includes(q) || v.email.toLowerCase().includes(q) || (v.skills ?? []).some((s) => s.toLowerCase().includes(q)),
  );
});

function openAdd(): void {
  addSearch.value = '';
  addSelected.value = null;
  addNotes.value = '';
  addError.value = null;
  showAdd.value = true;
}

async function submitAdd(): Promise<void> {
  if (adding.value) return;
  if (!addSelected.value) {
    addError.value = 'Pick a volunteer from the list first.';
    return;
  }
  if (!shift.value) return;
  const vol = availableVolunteers.value.find((v) => v.id === addSelected.value);
  adding.value = true;
  addError.value = null;
  try {
    await createSignupForShift({
      shiftId: shiftId,
      volunteerId: addSelected.value,
      status: 'confirmed',
      hours: duration.value,
      notes: addNotes.value,
    });
    showAdd.value = false;
    toastSuccess(`${vol?.name ?? 'Volunteer'} is on the roster`, `${fmtHours(duration.value)} confirmed · ${shift.value.title}`);
    await refreshRoster();
  } catch (e) {
    addError.value = friendlyError(e, 'The signup could not be created.');
  } finally {
    adding.value = false;
  }
}

/* ── Roster refresh + auto full/open status ─────────────────── */
async function refreshRoster(): Promise<void> {
  await detail.reload();
  const cur = detail.data.value;
  if (!cur) return;
  try {
    const changed = await syncShiftStatus(cur.shift, cur.roster);
    if (changed) {
      await detail.reload();
      if (changed === 'full') toastInfo('Roster is full', 'The shift was automatically marked Full.');
      else if (changed === 'open') toastInfo('A seat opened up', 'The shift is Open for signups again.');
    }
  } catch (e) {
    toastError('Could not update the shift status', friendlyError(e));
  }
}

/* ── Mark attended / quick actions ──────────────────────────── */
const busyId = ref<string | null>(null);

async function markAttended(entry: RosterEntry): Promise<void> {
  if (!shift.value || busyId.value) return;
  const hours = defaultHoursFor(shift.value, entry.signup.hours);
  busyId.value = entry.signup.id;
  try {
    await updateSignup(entry.signup.id, { status: 'attended', hours });
    toastSuccess(`${entry.volunteer?.name ?? 'Volunteer'} marked attended`, `${fmtHours(hours)} logged for this shift.`);
    await refreshRoster();
  } catch (e) {
    if (!handleAuthLoss(e)) toastError('Could not mark attended', friendlyError(e));
  } finally {
    busyId.value = null;
  }
}

/* ── Edit signup modal ──────────────────────────────────────── */
const editing = ref<RosterEntry | null>(null);
const editForm = reactive<{ status: SignupStatus; hours: number; notes: string }>({ status: 'confirmed', hours: 0, notes: '' });
const editError = ref<string | null>(null);
const editSaving = ref(false);

function openEdit(entry: RosterEntry): void {
  editing.value = entry;
  editForm.status = entry.signup.status;
  editForm.hours = entry.signup.hours ?? 0;
  editForm.notes = entry.signup.notes ?? '';
  editError.value = null;
}

async function saveEdit(): Promise<void> {
  if (!editing.value || editSaving.value) return;
  const hoursNum = Number(editForm.hours);
  if (!Number.isFinite(hoursNum) || hoursNum < 0) {
    editError.value = 'Hours must be zero or more.';
    return;
  }
  if (hoursNum > 24) {
    editError.value = 'A single shift can’t credit more than 24 hours.';
    return;
  }
  editSaving.value = true;
  editError.value = null;
  try {
    await updateSignup(editing.value.signup.id, {
      status: editForm.status,
      hours: hoursNum,
      notes: editForm.notes.trim() || null,
    });
    toastSuccess('Signup updated', `${editing.value.volunteer?.name ?? 'Volunteer'} · ${editForm.status.replace('_', '-')} · ${fmtHours(hoursNum)}`);
    editing.value = null;
    await refreshRoster();
  } catch (e) {
    editError.value = friendlyError(e, 'The signup could not be updated.');
  } finally {
    editSaving.value = false;
  }
}

/* ── Cancel / reopen shift ─────────────────────────────────── */
const confirmCancel = ref(false);
const shiftBusy = ref(false);

async function cancelShift(): Promise<void> {
  if (shiftBusy.value) return;
  shiftBusy.value = true;
  try {
    await setShiftStatus(shiftId, 'cancelled');
    confirmCancel.value = false;
    toastSuccess('Shift cancelled', 'The roster is kept on file — you can reopen the shift any time.');
    await detail.reload();
  } catch (e) {
    if (!handleAuthLoss(e)) toastError('Could not cancel the shift', friendlyError(e));
  } finally {
    shiftBusy.value = false;
  }
}

async function reopenShift(): Promise<void> {
  if (shiftBusy.value) return;
  shiftBusy.value = true;
  try {
    await setShiftStatus(shiftId, 'open');
    toastSuccess('Shift reopened', 'Volunteers can be signed up again.');
    await refreshRoster();
  } catch (e) {
    if (!handleAuthLoss(e)) toastError('Could not reopen the shift', friendlyError(e));
  } finally {
    shiftBusy.value = false;
  }
}

/* ── Repeat next week ───────────────────────────────────────── */
const showCopy = ref(false);

function onCopied(newShift: { id: string; title: string }): void {
  showCopy.value = false;
  toastSuccess('Shift repeated next week', 'A fresh copy with no signups yet.');
  void router.push(`/shifts/${newShift.id}`);
}

/* ── CSV export ─────────────────────────────────────────────── */
function exportRoster(): void {
  if (!shift.value) return;
  const stamp = shift.value.startsAt.slice(0, 10);
  downloadCsv(
    `shiftkind-roster-${stamp}.csv`,
    ['Volunteer', 'Email', 'Phone', 'Signup status', 'Hours', 'Notes'],
    roster.value.map((r) => [
      r.volunteer?.name ?? '(unknown volunteer)',
      r.volunteer?.email ?? '',
      r.volunteer?.phone ?? '',
      r.signup.status,
      r.signup.hours ?? '',
      r.signup.notes ?? '',
    ]),
  );
  toastInfo('Roster exported', `${plural(roster.value.length, 'signup')} written to CSV.`);
}
</script>

<template>
  <div class="shift-detail" data-testid="shift-detail">
    <RouterLink to="/shifts" class="back-link"><Icon name="arrow-left" :size="14" /> All shifts</RouterLink>

    <!-- Loading -->
    <template v-if="detail.loading.value && !d">
      <div class="card card-pad" style="margin-bottom: 18px">
        <div class="skeleton" style="width: 30%; height: 12px"></div>
        <div class="skeleton" style="width: 62%; height: 34px; margin-top: 14px"></div>
        <div class="skeleton" style="width: 46%; height: 14px; margin-top: 14px"></div>
      </div>
      <div class="card card-pad">
        <div class="skeleton" style="width: 24%; height: 22px"></div>
        <div v-for="i in 4" :key="i" class="skeleton" style="height: 52px; margin-top: 12px"></div>
      </div>
    </template>

    <!-- Error / not found -->
    <div v-else-if="detail.error.value" class="card card-pad" data-testid="shift-error">
      <div class="state-box">
        <span class="state-icon"><Icon name="warning" :size="20" /></span>
        <strong>We couldn’t open that shift</strong>
        <p class="small">{{ detail.error.value }}</p>
        <p class="small muted">If you followed a link from another workspace, that record is not part of this workspace’s data.</p>
        <div class="notfound-actions">
          <button type="button" class="btn btn-secondary btn-sm" @click="detail.reload()">Try again</button>
          <RouterLink to="/shifts" class="btn btn-primary btn-sm"><Icon name="arrow-left" :size="14" /> Back to shifts</RouterLink>
        </div>
      </div>
    </div>

    <template v-else-if="d && shift && fill">
      <!-- Hero -->
      <section class="hero card">
        <div class="hero-main">
          <div class="hero-tags">
            <StatusBadge :status="shift.status" />
            <RouterLink v-if="d.program" :to="`/programs/${d.program.id}`" class="chip chip-link">
              <Icon :name="CATEGORY_META[d.program.category]?.icon ?? 'spark'" :size="12" /> {{ d.program.name }}
            </RouterLink>
            <span v-if="shift.transportNeeded" class="chip chip-info" data-testid="transport-badge"><Icon name="van" :size="12" /> Transport needed</span>
            <span v-if="isFull" class="chip chip-gold"><Icon name="users" :size="12" /> Roster full</span>
            <span v-if="isCancelled" class="chip chip-danger"><Icon name="warning" :size="12" /> Cancelled shift</span>
          </div>
          <h1 class="hero-title">{{ shift.title }}</h1>
          <div class="hero-meta">
            <span class="hero-meta-item"><span class="hm-ico"><Icon name="calendar" :size="15" /></span>{{ fmtDayLong(shift.startsAt) }}</span>
            <span class="hero-meta-item"><span class="hm-ico"><Icon name="clock" :size="15" /></span>{{ fmtTimeRange(shift.startsAt, shift.endsAt) }} <span class="hm-soft">· {{ fmtHours(duration) }}</span></span>
            <span class="hero-meta-item"><span class="hm-ico"><Icon name="pin" :size="15" /></span>{{ shift.location }}</span>
          </div>
          <p v-if="shift.notes" class="hero-notes"><Icon name="info" :size="15" /><span>{{ shift.notes }}</span></p>
        </div>
        <div class="hero-side">
          <div class="fill-card">
            <div class="fill-card-top">
              <span class="eyebrow">Roster fill</span>
              <span class="fill-pct" :class="{ full: fill.filled >= fill.capacity }">{{ fill.ratio * 100 >= 100 ? 100 : Math.round(fill.ratio * 100) }}%</span>
            </div>
            <p class="fill-big"><strong>{{ fill.filled }}</strong><span> / {{ fill.capacity }} seats</span></p>
            <FillBar :confirmed="fill.confirmed" :attended="fill.attended" :capacity="fill.capacity" />
            <div class="fill-split">
              <span><i class="sp-dot confirmed"></i>{{ fill.confirmed }} confirmed</span>
              <span><i class="sp-dot attended"></i>{{ fill.attended }} attended</span>
              <span v-if="fill.noShow"><i class="sp-dot noshow"></i>{{ fill.noShow }} no-show</span>
              <span v-if="fill.cancelled"><i class="sp-dot cancelled"></i>{{ fill.cancelled }} cancelled</span>
            </div>
            <p class="fill-remaining" v-if="!isCancelled">
              <template v-if="fill.open > 0">{{ fill.open }} {{ fill.open === 1 ? 'seat' : 'seats' }} still open</template>
              <template v-else>Every seat is taken</template>
            </p>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary" data-testid="add-volunteer-btn" :disabled="isCancelled" @click="openAdd">
              <Icon name="user-plus" :size="16" /> Add volunteer
            </button>
            <button type="button" class="btn btn-secondary" data-testid="repeat-shift-btn" @click="showCopy = true">
              <Icon name="repeat" :size="15" /> Repeat next week
            </button>
            <button type="button" class="btn btn-ghost btn-sm danger-text" data-testid="cancel-shift-btn" @click="confirmCancel = true">
              <Icon name="x" :size="13" /> Cancel shift
            </button>
          </div>
          <p v-if="isCancelled" class="cancelled-note">
            <Icon name="warning" :size="14" /> This shift is cancelled. The roster is kept below for reference.
            <button type="button" class="btn-link" :disabled="shiftBusy" @click="reopenShift">Reopen shift</button>
          </p>
        </div>
      </section>

      <!-- Roster -->
      <section class="card roster-card" aria-labelledby="roster-title">
        <div class="roster-head">
          <div>
            <h2 id="roster-title" class="card-title">Roster</h2>
            <p class="card-sub">{{ plural(roster.length, 'signup') }} on this shift · {{ fill.open }} {{ fill.open === 1 ? 'seat' : 'seats' }} open</p>
          </div>
          <div class="roster-tools">
            <button type="button" class="btn btn-secondary btn-sm" data-testid="export-roster" :disabled="roster.length === 0" @click="exportRoster">
              <Icon name="download" :size="14" /> Export CSV
            </button>
            <button type="button" class="btn btn-primary btn-sm" :disabled="isCancelled" @click="openAdd">
              <Icon name="plus" :size="14" /> Add volunteer
            </button>
          </div>
        </div>

        <div v-if="roster.length === 0" class="state-box roster-empty" data-testid="roster-empty">
          <span class="state-icon"><Icon name="volunteers" :size="20" /></span>
          <strong>No one has signed up yet</strong>
          <p class="small">Be the first to fill this roster — pick a volunteer from the directory and they’re on the list.</p>
          <button type="button" class="btn btn-primary btn-sm" style="margin-top: 6px" :disabled="isCancelled" @click="openAdd"><Icon name="user-plus" :size="14" /> Add the first volunteer</button>
        </div>

        <div v-else class="roster-list" data-testid="roster-list">
          <div v-for="r in roster" :key="r.signup.id" class="roster-row" :class="{ muted: r.signup.status === 'cancelled' || r.signup.status === 'no_show' }" data-testid="roster-row">
            <span class="r-avatar" aria-hidden="true">{{ initials(r.volunteer?.name ?? '?') }}</span>
            <span class="r-person">
              <RouterLink v-if="r.volunteer" :to="`/volunteers/${r.volunteer.id}`" class="r-name">{{ r.volunteer.name }}</RouterLink>
              <span v-else class="r-name">Unknown volunteer</span>
              <span class="r-contact">{{ r.volunteer?.email ?? 'No email on file' }}</span>
              <span v-if="r.signup.notes" class="r-note"><Icon name="edit" :size="11" /> {{ r.signup.notes }}</span>
            </span>
            <span class="r-status"><StatusBadge :status="r.signup.status" /></span>
            <span class="r-hours">
              <span class="r-hours-val">{{ r.signup.hours != null ? fmtHours(r.signup.hours) : '—' }}</span>
              <span class="r-hours-label">credited</span>
            </span>
            <span class="r-actions">
              <button
                v-if="r.signup.status === 'confirmed'"
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="busyId === r.signup.id"
                data-testid="mark-attended"
                @click="markAttended(r)"
              >
                <span v-if="busyId === r.signup.id" class="spinner" aria-hidden="true"></span>
                <Icon v-else name="check" :size="13" /> Mark attended
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-testid="edit-signup" @click="openEdit(r)">
                <Icon name="edit" :size="13" /> Edit
              </button>
            </span>
          </div>
        </div>
        <p class="roster-foot">
          <Icon name="spark" :size="12" /> Confirmed signups carry the shift’s scheduled hours; marking someone attended confirms the hours they served.
        </p>
      </section>
    </template>

    <!-- Add volunteer modal -->
    <ModalDialog
      v-if="showAdd && d"
      title="Sign a volunteer up"
      :subtitle="`${shift?.title} · ${fmtDayLong(shift?.startsAt)}`"
      size="md"
      @close="showAdd = false"
    >
      <form class="form-stack" novalidate @submit.prevent="submitAdd">
        <div v-if="addError" class="error-banner" role="alert" data-testid="signup-error"><Icon name="warning" :size="16" /><span>{{ addError }}</span></div>
        <div class="field">
          <label class="label" for="signup-search">Choose a volunteer <span class="req">*</span></label>
          <div class="search-wrap">
            <Icon name="search" :size="15" />
            <input id="signup-search" v-model="addSearch" class="input" type="search" placeholder="Search name, email or skill…" data-testid="signup-search" data-autofocus />
          </div>
        </div>
        <div v-if="d.volunteers.length === 0" class="state-box">
          <strong>No active volunteers yet</strong>
          <p class="small">Add someone to the directory first, then come back to sign them up.</p>
          <RouterLink to="/volunteers?new=1" class="btn btn-primary btn-sm" style="margin-top: 6px">Go to the directory</RouterLink>
        </div>
        <div v-else-if="filteredVolunteers.length === 0" class="state-box">
          <strong>No matches</strong>
          <p class="small">{{ addSearch.trim() ? 'Nobody in the active directory matches that search.' : 'Everyone in the active directory is already on this roster.' }}</p>
        </div>
        <div v-else class="pick-list" role="radiogroup" aria-label="Volunteers not yet on this roster" data-testid="signup-volunteer-list">
          <button
            v-for="v in filteredVolunteers"
            :key="v.id"
            type="button"
            role="radio"
            :aria-checked="addSelected === v.id"
            class="pick-row"
            :class="{ selected: addSelected === v.id }"
            data-testid="volunteer-option"
            @click="addSelected = v.id"
          >
            <span class="pick-avatar" aria-hidden="true">{{ initials(v.name) }}</span>
            <span class="pick-main">
              <span class="pick-name">{{ v.name }}</span>
              <span class="pick-sub">{{ v.email }}</span>
              <span class="pick-skills"><span v-for="s in (v.skills ?? []).slice(0, 3)" :key="s" class="chip">{{ s }}</span></span>
            </span>
            <span class="pick-radio" aria-hidden="true"><Icon v-if="addSelected === v.id" name="check" :size="13" /></span>
          </button>
        </div>
        <div class="field">
          <label class="label" for="signup-notes">Coordinator note <span class="muted">(optional)</span></label>
          <input id="signup-notes" v-model="addNotes" class="input" type="text" placeholder="e.g. Driving the van, arriving at 8:45" data-testid="signup-notes" />
          <p class="field-hint">Creates a Signup node with a confirmed status and {{ fmtHours(duration) }} on the books, linked to both this shift and the volunteer.</p>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" :disabled="adding" @click="showAdd = false">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="adding || filteredVolunteers.length === 0" data-testid="signup-submit">
            <span v-if="adding" class="spinner spinner-light" aria-hidden="true"></span>
            {{ adding ? 'Adding to roster…' : 'Add to roster' }}
          </button>
        </div>
      </form>
    </ModalDialog>

    <!-- Edit signup modal -->
    <ModalDialog
      v-if="editing"
      title="Update signup"
      :subtitle="`${editing.volunteer?.name ?? 'Volunteer'} · ${shift?.title ?? ''}`"
      size="sm"
      @close="editing = null"
    >
      <form class="form-stack" novalidate @submit.prevent="saveEdit">
        <div v-if="editError" class="error-banner" role="alert" data-testid="edit-signup-error"><Icon name="warning" :size="16" /><span>{{ editError }}</span></div>
        <div class="field">
          <label class="label" for="edit-signup-status">Status</label>
          <select id="edit-signup-status" v-model="editForm.status" class="select" data-testid="edit-signup-status">
            <option value="confirmed">Confirmed — expected to attend</option>
            <option value="attended">Attended — hours credited</option>
            <option value="no_show">No-show — did not arrive</option>
            <option value="cancelled">Cancelled — gave notice</option>
          </select>
        </div>
        <div class="field">
          <label class="label" for="edit-signup-hours">Hours credited</label>
          <input id="edit-signup-hours" v-model.number="editForm.hours" class="input" type="number" min="0" max="24" step="0.25" inputmode="decimal" data-testid="edit-signup-hours" />
          <p class="field-hint">Scheduled length of this shift: {{ fmtHours(duration) }}. Marking attended without hours fills that in for you.</p>
        </div>
        <div class="field">
          <label class="label" for="edit-signup-notes">Coordinator note</label>
          <textarea id="edit-signup-notes" v-model="editForm.notes" class="textarea" placeholder="Anything worth remembering about this signup…" data-testid="edit-signup-notes"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" :disabled="editSaving" @click="editing = null">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="editSaving" data-testid="edit-signup-save">
            <span v-if="editSaving" class="spinner spinner-light" aria-hidden="true"></span>{{ editSaving ? 'Saving…' : 'Save signup' }}
          </button>
        </div>
      </form>
    </ModalDialog>

    <!-- Cancel shift confirm -->
    <ModalDialog
      v-if="confirmCancel && shift"
      title="Cancel this shift?"
      subtitle="Volunteers will still be listed on the roster for reference, and you can reopen the shift at any time."
      size="sm"
      @close="confirmCancel = false"
    >
      <div class="confirm-body">
        <p><strong>{{ shift.title }}</strong></p>
        <p class="small muted">{{ fmtDayLong(shift.startsAt) }} · {{ fmtTimeRange(shift.startsAt, shift.endsAt) }}</p>
        <p class="small" style="margin-top: 10px">The shift status becomes <strong>Cancelled</strong>. {{ fill?.filled ?? 0 }} active {{ (fill?.filled ?? 0) === 1 ? 'signup stays' : 'signups stay' }} on the roster.</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="shiftBusy" data-testid="cancel-shift-keep" @click="confirmCancel = false">Keep the shift</button>
        <button type="button" class="btn btn-danger" :disabled="shiftBusy" data-testid="cancel-shift-confirm" @click="cancelShift">
          <span v-if="shiftBusy" class="spinner spinner-light" aria-hidden="true"></span> Yes, cancel shift
        </button>
      </template>
    </ModalDialog>

    <!-- Repeat next week -->
    <ShiftFormModal
      v-if="showCopy && shift && programs.data.value"
      :programs="programs.data.value"
      :source="shift"
      :default-program-id="d?.program?.id ?? ''"
      mode="copy"
      @close="showCopy = false"
      @created="onCopied"
    />
  </div>
</template>

<style scoped>
.back-link { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 14px; }
.back-link:hover { color: var(--forest); }
.hero { display: flex; gap: 26px; justify-content: space-between; padding: 24px 26px; margin-bottom: 18px; align-items: stretch; }
.hero-main { flex: 1; min-width: 0; }
.hero-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 12px; }
.chip-link { background: var(--paper); border: 1px solid var(--line); }
.chip-link:hover { border-color: var(--forest-3); }
.hero-title { font-size: clamp(28px, 3vw, 40px); letter-spacing: -0.022em; line-height: 1.08; }
.hero-meta { display: flex; flex-direction: column; gap: 7px; margin-top: 14px; }
.hero-meta-item { display: flex; align-items: center; gap: 9px; font-size: 13.5px; color: var(--ink-2); }
.hm-ico { width: 26px; height: 26px; border-radius: 8px; background: var(--paper); display: grid; place-items: center; color: var(--forest-2); flex: none; }
.hm-soft { color: var(--muted); }
.hero-notes { display: flex; align-items: flex-start; gap: 8px; margin-top: 14px; padding: 10px 12px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 11px; font-size: 12.5px; color: var(--ink-2); line-height: 1.5; }
.hero-notes :deep(svg) { flex: none; margin-top: 1px; color: var(--gold-deep); }
.hero-side { flex: none; width: 300px; display: flex; flex-direction: column; gap: 11px; }
.fill-card { background: var(--paper); border: 1px solid var(--line); border-radius: 14px; padding: 13px 14px; }
.fill-card-top { display: flex; align-items: baseline; justify-content: space-between; }
.fill-pct { font-family: var(--font-display); font-size: 15px; font-weight: 600; color: var(--muted); }
.fill-pct.full { color: var(--forest); }
.fill-big { font-family: var(--font-display); margin: 2px 0 8px; }
.fill-big strong { font-size: 32px; font-weight: 600; letter-spacing: -0.02em; }
.fill-big span { font-size: 13px; color: var(--muted); }
.fill-split { display: flex; flex-wrap: wrap; gap: 4px 11px; margin-top: 9px; font-size: 10.5px; color: var(--muted); }
.fill-split span { display: inline-flex; align-items: center; gap: 4px; }
.sp-dot { width: 7px; height: 7px; border-radius: 2px; display: inline-block; }
.sp-dot.confirmed { background: var(--gold); }
.sp-dot.attended { background: var(--forest); }
.sp-dot.noshow { background: var(--danger); }
.sp-dot.cancelled { background: var(--line-strong); }
.fill-remaining { margin-top: 8px; font-size: 11px; font-weight: 600; color: var(--ink-2); }
.hero-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.hero-actions .btn-primary { flex: 1 1 100%; }
.hero-actions .btn-secondary { flex: 1 1 auto; }
.danger-text { color: var(--danger); }
.cancelled-note { font-size: 11.5px; color: #7c241c; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; background: var(--danger-soft); padding: 8px 10px; border-radius: 9px; }

.roster-card { padding: 20px 22px 14px; }
.roster-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 12px; }
.roster-tools { display: flex; gap: 7px; flex-wrap: wrap; }
.roster-empty { margin: 6px 0 10px; }
.roster-list { display: flex; flex-direction: column; margin: 0 -8px; }
.roster-row { display: flex; align-items: center; gap: 13px; padding: 12px 8px; border-radius: 12px; }
.roster-row + .roster-row { border-top: 1px solid #f0eadb; }
.roster-row:hover { background: var(--surface-2); }
.roster-row.muted .r-avatar { background: var(--paper-2); color: var(--muted); }
.r-avatar { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: var(--sage); color: #2c4936; font-size: 12px; font-weight: 700; font-family: var(--font-display); }
.r-person { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.r-name { font-size: 14px; font-weight: 650; color: var(--ink); }
a.r-name:hover { color: var(--forest-2); text-decoration: underline; text-underline-offset: 3px; }
.r-contact { font-size: 11.5px; color: var(--muted); }
.r-note { font-size: 11px; color: var(--ink-2); display: inline-flex; align-items: flex-start; gap: 4px; margin-top: 3px; font-style: italic; }
.r-note :deep(svg) { flex: none; margin-top: 2px; color: var(--muted); }
.r-status { flex: none; }
.r-hours { flex: none; width: 66px; display: flex; flex-direction: column; align-items: flex-end; }
.r-hours-val { font-family: var(--font-display); font-size: 16px; font-weight: 600; }
.r-hours-label { font-size: 9.5px; color: var(--muted); }
.r-actions { flex: none; display: flex; align-items: center; gap: 4px; justify-content: flex-end; min-width: 178px; }
.spinner { width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(31, 61, 43, 0.2); border-top-color: var(--forest); animation: spin 0.8s linear infinite; display: inline-block; }
.spinner-light { border-color: rgba(248, 241, 222, 0.4); border-top-color: #f8f1de; }
.roster-foot { display: flex; align-items: center; gap: 5px; margin-top: 10px; padding-top: 11px; border-top: 1px solid var(--line); font-size: 10.5px; color: var(--muted); }

.pick-list { display: flex; flex-direction: column; gap: 5px; max-height: 300px; overflow-y: auto; padding: 2px; }
.pick-row { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 9px 10px; border-radius: 11px; border: 1px solid var(--line); background: var(--surface); }
.pick-row:hover { border-color: var(--line-strong); background: var(--surface-2); }
.pick-row.selected { border-color: var(--forest-3); background: var(--sage); box-shadow: 0 0 0 1px var(--forest-3); }
.pick-avatar { flex: none; width: 32px; height: 32px; border-radius: 50%; background: var(--paper); display: grid; place-items: center; font-family: var(--font-display); font-size: 11px; font-weight: 650; color: var(--ink-2); }
.pick-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pick-name { font-size: 13px; font-weight: 650; }
.pick-sub { font-size: 11px; color: var(--muted); }
.pick-skills { display: flex; gap: 3px; flex-wrap: wrap; margin-top: 2px; }
.pick-skills .chip { font-size: 9.5px; padding: 1px 6px; }
.pick-radio { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid var(--line-strong); display: grid; place-items: center; color: #f7f1df; background: #fff; }
.pick-row.selected .pick-radio { background: var(--forest); border-color: var(--forest); }
.form-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 4px; }
.confirm-body { font-size: 13.5px; }
.notfound-actions { display: flex; gap: 8px; margin-top: 8px; }

@media (max-width: 1080px) {
  .hero { flex-direction: column; }
  .hero-side { width: 100%; }
}
@media (max-width: 760px) {
  .roster-row { flex-wrap: wrap; }
  .r-actions { width: 100%; justify-content: flex-start; padding-left: 51px; min-width: 0; }
  .r-hours { align-items: flex-start; }
}
</style>
