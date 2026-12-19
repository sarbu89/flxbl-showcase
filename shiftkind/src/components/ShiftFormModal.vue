<script setup lang="ts">
import { reactive, ref } from 'vue';
import type { Program, Shift } from '../flxbl/_generated';
import { createShift, type ShiftStatus } from '../lib/data';
import { friendlyError } from '../lib/errors';
import { fromLocalInputValue, toLocalInputValue } from '../lib/format';
import ModalDialog from './ModalDialog.vue';
import Icon from './Icon.vue';

const props = withDefaults(
  defineProps<{
    programs: Program[];
    source?: Shift | null;
    defaultProgramId?: string;
    mode?: 'create' | 'copy';
  }>(),
  { source: null, defaultProgramId: '', mode: 'create' },
);
const emit = defineEmits<{ (e: 'close'): void; (e: 'created', shift: Shift): void }>();

function shiftIso(iso: string): string {
  return new Date(new Date(iso).getTime() + 7 * 86_400_000).toISOString();
}

const isCopy = props.mode === 'copy' && !!props.source;
const form = reactive({
  programId: props.defaultProgramId || props.source?.id ? props.defaultProgramId || '' : '',
  title: isCopy && props.source ? props.source.title : '',
  startsAt: isCopy && props.source ? toLocalInputValue(shiftIso(props.source.startsAt)) : '',
  endsAt: isCopy && props.source ? toLocalInputValue(shiftIso(props.source.endsAt)) : '',
  location: isCopy && props.source ? props.source.location : '',
  capacity: isCopy && props.source ? props.source.capacity : 8,
  status: (isCopy ? 'open' : 'open') as ShiftStatus,
  transportNeeded: isCopy && props.source ? !!props.source.transportNeeded : false,
  notes: isCopy && props.source ? props.source.notes ?? '' : '',
});

// A copied shift is always attached to the source's program (default to first program otherwise).
if (isCopy && props.source && props.programs.length) {
  const sourceProg = props.programs.find((p) => p.id === props.defaultProgramId);
  form.programId = sourceProg ? sourceProg.id : props.defaultProgramId || props.programs[0].id;
}

const errors = reactive<Record<string, string | undefined>>({});
const formError = ref<string | null>(null);
const saving = ref(false);

function validate(): boolean {
  for (const k of Object.keys(errors)) errors[k] = undefined;
  formError.value = null;
  if (!form.programId) errors.programId = 'Choose the program this shift belongs to.';
  if (!form.title.trim()) errors.title = 'Give the shift a clear title.';
  if (!form.location.trim()) errors.location = 'Where should volunteers meet?';
  const starts = fromLocalInputValue(form.startsAt);
  const ends = fromLocalInputValue(form.endsAt);
  if (!starts) errors.startsAt = 'Pick a start date and time.';
  if (!ends) errors.endsAt = 'Pick an end date and time.';
  if (starts && ends && new Date(ends).getTime() <= new Date(starts).getTime()) {
    errors.endsAt = 'The end time must be after the start time.';
  }
  if (!Number.isFinite(Number(form.capacity)) || Number(form.capacity) < 1) {
    errors.capacity = 'Capacity must be at least 1 volunteer.';
  } else if (!Number.isInteger(Number(form.capacity))) {
    errors.capacity = 'Capacity must be a whole number.';
  }
  return !Object.values(errors).some(Boolean);
}

async function submit(): Promise<void> {
  if (saving.value) return;
  if (!validate()) return;
  const startsAt = fromLocalInputValue(form.startsAt);
  const endsAt = fromLocalInputValue(form.endsAt);
  if (!startsAt || !endsAt) return;
  saving.value = true;
  try {
    const shift = await createShift({
      programId: form.programId,
      title: form.title,
      startsAt,
      endsAt,
      location: form.location,
      capacity: Number(form.capacity),
      notes: form.notes,
      status: form.status,
      transportNeeded: form.transportNeeded,
    });
    emit('created', shift);
  } catch (e) {
    formError.value = friendlyError(e, 'The shift could not be created.');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <ModalDialog
    :title="isCopy ? 'Repeat this shift next week' : 'Schedule a new shift'"
    :subtitle="isCopy ? 'Same program, place and capacity — dates moved forward one week. Signups are not copied.' : 'Give volunteers something to show up for. You can add the roster after it is created.'"
    size="lg"
    @close="emit('close')"
  >
    <form class="form-stack" novalidate @submit.prevent="submit">
      <div v-if="formError" class="error-banner" role="alert" data-testid="shift-form-error">
        <Icon name="warning" :size="16" /><span>{{ formError }}</span>
      </div>

      <div class="field">
        <label class="label" for="shift-program">Program <span class="req">*</span></label>
        <select id="shift-program" v-model="form.programId" class="select" data-testid="shift-program" :aria-invalid="errors.programId ? 'true' : undefined" aria-describedby="shift-program-err">
          <option value="" disabled>Choose a program…</option>
          <option v-for="p in programs" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
        <p v-if="errors.programId" id="shift-program-err" class="field-error">{{ errors.programId }}</p>
        <p v-else-if="programs.length === 0" class="field-hint">No programs yet — create a program first, then add shifts to it.</p>
      </div>

      <div class="field">
        <label class="label" for="shift-title">Shift title <span class="req">*</span></label>
        <input id="shift-title" v-model="form.title" class="input" type="text" placeholder="e.g. Saturday pantry distribution" data-testid="shift-title" :aria-invalid="errors.title ? 'true' : undefined" data-autofocus />
        <p v-if="errors.title" class="field-error">{{ errors.title }}</p>
      </div>

      <div class="form-row">
        <div class="field">
          <label class="label" for="shift-starts">Starts <span class="req">*</span></label>
          <input id="shift-starts" v-model="form.startsAt" class="input" type="datetime-local" data-testid="shift-starts" :aria-invalid="errors.startsAt ? 'true' : undefined" />
          <p v-if="errors.startsAt" class="field-error">{{ errors.startsAt }}</p>
        </div>
        <div class="field">
          <label class="label" for="shift-ends">Ends <span class="req">*</span></label>
          <input id="shift-ends" v-model="form.endsAt" class="input" type="datetime-local" data-testid="shift-ends" :aria-invalid="errors.endsAt ? 'true' : undefined" />
          <p v-if="errors.endsAt" class="field-error">{{ errors.endsAt }}</p>
        </div>
      </div>

      <div class="form-row">
        <div class="field">
          <label class="label" for="shift-location">Meeting place <span class="req">*</span></label>
          <input id="shift-location" v-model="form.location" class="input" type="text" placeholder="e.g. Riverside Community Hall, 214 Mill St" data-testid="shift-location" :aria-invalid="errors.location ? 'true' : undefined" />
          <p v-if="errors.location" class="field-error">{{ errors.location }}</p>
        </div>
        <div class="field">
          <label class="label" for="shift-capacity">Volunteer capacity <span class="req">*</span></label>
          <input id="shift-capacity" v-model.number="form.capacity" class="input" type="number" min="1" step="1" inputmode="numeric" data-testid="shift-capacity" :aria-invalid="errors.capacity ? 'true' : undefined" />
          <p v-if="errors.capacity" class="field-error">{{ errors.capacity }}</p>
        </div>
      </div>

      <div class="form-row">
        <div class="field">
          <label class="label" for="shift-status">Status</label>
          <select id="shift-status" v-model="form.status" class="select" data-testid="shift-status">
            <option value="open">Open — taking signups</option>
            <option value="full">Full — roster is complete</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <p class="field-hint">Open shifts flip to “Full” automatically when the roster fills.</p>
        </div>
        <div class="field">
          <span class="label">Transport</span>
          <label class="check-row" for="shift-transport">
            <input id="shift-transport" v-model="form.transportNeeded" type="checkbox" data-testid="shift-transport" />
            <span class="check-box" aria-hidden="true"><Icon name="check" :size="12" /></span>
            <span class="check-text"><span class="check-title"><Icon name="van" :size="14" /> Transport needed</span><span class="check-sub">Show a badge so drivers and riders spot it.</span></span>
          </label>
        </div>
      </div>

      <div class="field">
        <label class="label" for="shift-notes">Notes for volunteers</label>
        <textarea id="shift-notes" v-model="form.notes" class="textarea" placeholder="Where to check in, what to bring, anything that helps a first-timer feel ready." data-testid="shift-notes"></textarea>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" :disabled="saving" data-testid="shift-cancel" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="saving" data-testid="shift-submit">
          <span v-if="saving" class="spinner spinner-light" aria-hidden="true"></span>
          {{ saving ? 'Saving…' : isCopy ? 'Create the repeat' : 'Create shift' }}
        </button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.form-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 4px; }
.spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(248, 241, 222, 0.4); border-top-color: #f8f1de; animation: spin 0.8s linear infinite; display: inline-block; }
.check-row { display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface); cursor: pointer; }
.check-row input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.check-box { flex: none; width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--line-strong); display: grid; place-items: center; color: transparent; margin-top: 1px; background: #fff; transition: all 0.12s ease; }
.check-row input:checked + .check-box { background: var(--forest); border-color: var(--forest); color: #f7f1df; }
.check-row input:focus-visible + .check-box { outline: 2.5px solid var(--clay); outline-offset: 2px; }
.check-text { display: flex; flex-direction: column; gap: 1px; }
.check-title { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; }
.check-sub { font-size: 11px; color: var(--muted); }
</style>
