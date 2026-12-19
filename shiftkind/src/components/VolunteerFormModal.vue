<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import type { Volunteer } from '../flxbl/_generated';
import { createVolunteer, updateVolunteer } from '../lib/data';
import { AVAILABILITY_OPTIONS, SKILL_SUGGESTIONS } from '../lib/labels';
import { friendlyError } from '../lib/errors';
import ModalDialog from './ModalDialog.vue';
import Icon from './Icon.vue';

const props = withDefaults(defineProps<{ volunteer?: Volunteer | null }>(), { volunteer: null });
const emit = defineEmits<{ (e: 'close'): void; (e: 'saved', volunteer: Volunteer): void }>();

const editing = computed(() => !!props.volunteer);
const form = reactive({
  name: props.volunteer?.name ?? '',
  email: props.volunteer?.email ?? '',
  phone: props.volunteer?.phone ?? '',
  status: (props.volunteer?.status ?? 'active') as 'active' | 'inactive',
  emergencyContact: props.volunteer?.emergencyContact ?? '',
});
const skills = ref<string[]>([...(props.volunteer?.skills ?? [])]);
const availability = ref<string[]>([...(props.volunteer?.availability ?? [])]);
const skillDraft = ref('');
const errors = reactive<Record<string, string | undefined>>({});
const formError = ref<string | null>(null);
const saving = ref(false);

const suggestions = computed(() => SKILL_SUGGESTIONS.filter((s) => !skills.value.includes(s)).slice(0, 7));

function addSkill(raw = skillDraft.value): void {
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (!skills.value.some((s) => s.toLowerCase() === part.toLowerCase())) skills.value.push(part);
  }
  skillDraft.value = '';
}

function toggleSuggestion(s: string): void {
  if (!skills.value.includes(s)) skills.value.push(s);
}

function removeSkill(s: string): void {
  skills.value = skills.value.filter((x) => x !== s);
}

function validate(): boolean {
  for (const k of Object.keys(errors)) errors[k] = undefined;
  formError.value = null;
  if (!form.name.trim()) errors.name = 'Add the volunteer’s name.';
  if (!form.email.trim()) errors.email = 'Add a contact email.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'That doesn’t look like an email address.';
  return !Object.values(errors).some(Boolean);
}

async function submit(): Promise<void> {
  if (saving.value) return;
  if (skillDraft.value.trim()) addSkill();
  if (!validate()) return;
  saving.value = true;
  try {
    const payload = {
      name: form.name,
      email: form.email,
      phone: form.phone,
      skills: [...skills.value],
      availability: [...availability.value],
      status: form.status,
      emergencyContact: form.emergencyContact,
    };
    const saved = props.volunteer ? await updateVolunteer(props.volunteer.id, payload) : await createVolunteer(payload);
    emit('saved', saved);
  } catch (e) {
    formError.value = friendlyError(e, 'The volunteer could not be saved.');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <ModalDialog
    :title="editing ? 'Edit volunteer' : 'Add a volunteer'"
    :subtitle="editing ? 'Keep skills, availability and the emergency contact up to date.' : 'Add someone to the directory now — you can sign them up to a shift straight after.'"
    size="lg"
    @close="emit('close')"
  >
    <form class="form-stack" novalidate @submit.prevent="submit">
      <div v-if="formError" class="error-banner" role="alert" data-testid="volunteer-form-error"><Icon name="warning" :size="16" /><span>{{ formError }}</span></div>

      <div class="form-row">
        <div class="field">
          <label class="label" for="vol-name">Full name <span class="req">*</span></label>
          <input id="vol-name" v-model="form.name" class="input" type="text" placeholder="e.g. Aisha Bello" data-testid="volunteer-name" data-autofocus :aria-invalid="errors.name ? 'true' : undefined" />
          <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
        </div>
        <div class="field">
          <label class="label" for="vol-email">Email <span class="req">*</span></label>
          <input id="vol-email" v-model="form.email" class="input" type="email" placeholder="name@example.org" data-testid="volunteer-email" :aria-invalid="errors.email ? 'true' : undefined" />
          <p v-if="errors.email" class="field-error">{{ errors.email }}</p>
        </div>
      </div>

      <div class="form-row">
        <div class="field">
          <label class="label" for="vol-phone">Phone</label>
          <input id="vol-phone" v-model="form.phone" class="input" type="tel" placeholder="(555) 014-0000" data-testid="volunteer-phone" />
        </div>
        <div class="field">
          <label class="label" for="vol-status">Directory status</label>
          <select id="vol-status" v-model="form.status" class="select" data-testid="volunteer-status">
            <option value="active">Active — can be signed up</option>
            <option value="inactive">Inactive — keep on file</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label class="label" for="vol-skills">Skills</label>
        <div class="tag-editor" data-testid="volunteer-skills">
          <span v-for="s in skills" :key="s" class="tag-chip">
            {{ s }}
            <button type="button" :aria-label="`Remove skill ${s}`" @click="removeSkill(s)"><Icon name="x" :size="11" /></button>
          </span>
          <input
            id="vol-skills"
            v-model="skillDraft"
            class="tag-input"
            type="text"
            placeholder="Type a skill and press Enter…"
            data-testid="volunteer-skill-input"
            @keydown.enter.prevent="addSkill()"
            @keydown.,.prevent="addSkill()"
            @blur="skillDraft.trim() && addSkill()"
          />
        </div>
        <p class="field-hint">Separate several with commas. Pick from the suggestions or add your own.</p>
        <div v-if="suggestions.length" class="suggestions">
          <button v-for="s in suggestions" :key="s" type="button" class="suggestion" @click="toggleSuggestion(s)">+ {{ s }}</button>
        </div>
      </div>

      <div class="field">
        <span class="label">Availability</span>
        <div class="avail-grid">
          <label v-for="opt in AVAILABILITY_OPTIONS" :key="opt" class="avail-opt" :class="{ on: availability.includes(opt) }">
            <input v-model="availability" type="checkbox" :value="opt" :data-testid="`availability-${opt.toLowerCase().replace(/[^a-z]+/g, '-')}`" />
            <span class="avail-box" aria-hidden="true"><Icon name="check" :size="11" /></span>
            <span>{{ opt }}</span>
          </label>
        </div>
      </div>

      <div class="field">
        <label class="label" for="vol-emergency">Emergency contact <span class="chip chip-gold" style="margin-left: 4px">schema v2</span></label>
        <input id="vol-emergency" v-model="form.emergencyContact" class="input" type="text" placeholder="Name · phone (e.g. Dana Okafor · (555) 014-2288)" data-testid="volunteer-emergency" />
        <p class="field-hint">Shown to coordinators on the volunteer’s profile. Optional, stored on the new <code>Volunteer.emergencyContact</code> field.</p>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="saving" data-testid="volunteer-submit">
          <span v-if="saving" class="spinner spinner-light" aria-hidden="true"></span>{{ saving ? 'Saving…' : editing ? 'Save changes' : 'Add volunteer' }}
        </button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.form-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 4px; }
.spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(248, 241, 222, 0.4); border-top-color: #f8f1de; animation: spin 0.8s linear infinite; display: inline-block; }
.tag-editor { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; padding: 6px 8px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface); }
.tag-editor:focus-within { border-color: var(--forest-3); box-shadow: 0 0 0 3px rgba(60, 106, 75, 0.16); }
.tag-chip { display: inline-flex; align-items: center; gap: 3px; padding: 3px 4px 3px 9px; border-radius: 999px; background: var(--sage); color: #2e4e38; font-size: 12px; font-weight: 600; }
.tag-chip button { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; border: none; background: transparent; color: inherit; opacity: 0.65; }
.tag-chip button:hover { background: rgba(28, 42, 33, 0.12); opacity: 1; }
.tag-input { flex: 1; min-width: 170px; border: none; outline: none; background: transparent; padding: 4px 4px; font-size: 13.5px; }
.suggestions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
.suggestion { border: 1px dashed var(--line-strong); background: transparent; border-radius: 999px; padding: 3px 9px; font-size: 11.5px; color: var(--ink-2); font-weight: 550; }
.suggestion:hover { border-color: var(--forest-3); background: var(--surface); }
.avail-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.avail-opt { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; font-weight: 550; cursor: pointer; background: var(--surface); }
.avail-opt input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.avail-box { width: 15px; height: 15px; border-radius: 4px; border: 1.5px solid var(--line-strong); display: grid; place-items: center; color: transparent; background: #fff; }
.avail-opt.on { border-color: var(--forest-3); background: var(--sage); color: #284431; }
.avail-opt.on .avail-box { background: var(--forest); border-color: var(--forest); color: #f7f1df; }
.avail-opt input:focus-visible + .avail-box { outline: 2.5px solid var(--clay); outline-offset: 2px; }
.field code { font-family: var(--font-mono); font-size: 10.5px; background: var(--paper-2); padding: 0 4px; border-radius: 4px; }
</style>
