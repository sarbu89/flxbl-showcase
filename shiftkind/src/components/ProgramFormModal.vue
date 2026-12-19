<script setup lang="ts">
import { reactive, ref } from 'vue';
import type { Program } from '../flxbl/_generated';
import { createProgram, type ProgramCategory, type ProgramStatus } from '../lib/data';
import { CATEGORY_OPTIONS, CATEGORY_META } from '../lib/labels';
import { friendlyError } from '../lib/errors';
import ModalDialog from './ModalDialog.vue';
import Icon from './Icon.vue';

const emit = defineEmits<{ (e: 'close'): void; (e: 'created', program: Program): void }>();

function todayInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const form = reactive({
  name: '',
  category: 'education' as ProgramCategory,
  status: 'active' as ProgramStatus,
  startDate: todayInput(),
  endDate: '',
  summary: '',
});
const errors = reactive<Record<string, string | undefined>>({});
const formError = ref<string | null>(null);
const saving = ref(false);

function validate(): boolean {
  for (const k of Object.keys(errors)) errors[k] = undefined;
  formError.value = null;
  if (!form.name.trim()) errors.name = 'Give the program a name.';
  else if (form.name.trim().length < 3) errors.name = 'Use at least 3 characters.';
  if (!form.startDate) errors.startDate = 'Pick a start date.';
  if (form.endDate && form.startDate && form.endDate < form.startDate) errors.endDate = 'The end date must be on or after the start date.';
  return !Object.values(errors).some(Boolean);
}

async function submit(): Promise<void> {
  if (saving.value) return;
  if (!validate()) return;
  saving.value = true;
  try {
    const program = await createProgram({
      name: form.name,
      category: form.category,
      status: form.status,
      startDate: new Date(`${form.startDate}T12:00:00`).toISOString(),
      endDate: form.endDate ? new Date(`${form.endDate}T12:00:00`).toISOString() : null,
      summary: form.summary,
    });
    emit('created', program);
  } catch (e) {
    formError.value = friendlyError(e, 'The program could not be created.');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <ModalDialog
    title="Create a program"
    subtitle="Programs are the home for a stream of shifts — a pantry, a tutoring lab, a clean-up crew."
    size="md"
    @close="emit('close')"
  >
    <form class="form-stack" novalidate @submit.prevent="submit">
      <div v-if="formError" class="error-banner" role="alert" data-testid="program-form-error"><Icon name="warning" :size="16" /><span>{{ formError }}</span></div>
      <div class="field">
        <label class="label" for="program-name">Program name <span class="req">*</span></label>
        <input id="program-name" v-model="form.name" class="input" type="text" placeholder="e.g. BrightPaths Tutoring" data-testid="program-name" data-autofocus :aria-invalid="errors.name ? 'true' : undefined" />
        <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label" for="program-category">Category</label>
          <select id="program-category" v-model="form.category" class="select" data-testid="program-category">
            <option v-for="c in CATEGORY_OPTIONS" :key="c" :value="c">{{ CATEGORY_META[c].label }}</option>
          </select>
        </div>
        <div class="field">
          <label class="label" for="program-status">Status</label>
          <select id="program-status" v-model="form.status" class="select" data-testid="program-status">
            <option value="active">Active</option>
            <option value="upcoming">Upcoming</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label" for="program-start">Starts <span class="req">*</span></label>
          <input id="program-start" v-model="form.startDate" class="input" type="date" data-testid="program-start" :aria-invalid="errors.startDate ? 'true' : undefined" />
          <p v-if="errors.startDate" class="field-error">{{ errors.startDate }}</p>
        </div>
        <div class="field">
          <label class="label" for="program-end">Ends <span class="muted">(optional)</span></label>
          <input id="program-end" v-model="form.endDate" class="input" type="date" data-testid="program-end" :aria-invalid="errors.endDate ? 'true' : undefined" />
          <p v-if="errors.endDate" class="field-error">{{ errors.endDate }}</p>
          <p v-else class="field-hint">Leave blank for an ongoing program.</p>
        </div>
      </div>
      <div class="field">
        <label class="label" for="program-summary">Short summary</label>
        <textarea id="program-summary" v-model="form.summary" class="textarea" placeholder="One or two warm sentences about what this program does." data-testid="program-summary"></textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="saving" data-testid="program-submit">
          <span v-if="saving" class="spinner spinner-light" aria-hidden="true"></span>{{ saving ? 'Saving…' : 'Create program' }}
        </button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.form-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 4px; }
.spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(248, 241, 222, 0.4); border-top-color: #f8f1de; animation: spin 0.8s linear infinite; display: inline-block; }
</style>
