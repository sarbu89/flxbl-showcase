<script lang="ts">
  import { getClient } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import {
    STATUS_ORDER,
    STATUS_META,
    PRIORITY_ORDER,
    PRIORITY_META,
    IMPACT_ORDER,
    IMPACT_META,
    SOURCE_ORDER,
    SOURCE_META,
    CONFIDENCE_ORDER,
    CONFIDENCE_META,
    QUARTER_SUGGESTIONS,
  } from '../lib/domain';
  import Icon from './Icon.svelte';
  import type { Feedback, Project } from '../flxbl/_generated';

  let {
    open = false,
    mode = 'create',
    feedback = null,
    onclose,
    oncreated,
    onsaved,
  }: {
    open?: boolean;
    mode?: 'create' | 'edit';
    feedback?: Feedback | null;
    onclose: () => void;
    oncreated?: (fb: Feedback) => void;
    onsaved?: (fb: Feedback) => void;
  } = $props();

  interface FormState {
    title: string;
    detail: string;
    projectId: string;
    status: string;
    priority: string;
    impact: string;
    source: string;
    voteCount: string;
    targetQuarter: string;
    confidence: string;
  }

  const emptyForm = (): FormState => ({
    title: '',
    detail: '',
    projectId: '',
    status: 'new',
    priority: 'medium',
    impact: 'medium',
    source: 'client',
    voteCount: '0',
    targetQuarter: '',
    confidence: '',
  });

  let form = $state<FormState>(emptyForm());
  let errors = $state<Record<string, string>>({});
  let submitError = $state<string | null>(null);
  let projects = $state<Project[]>([]);
  let projectsLoading = $state(false);
  let projectsError = $state<string | null>(null);
  let busy = $state(false);
  let wasOpen = $state(false);

  $effect(() => {
    const isOpen = open;
    if (isOpen && !wasOpen) {
      submitError = null;
      errors = {};
      projectsError = null;
      if (mode === 'edit' && feedback) {
        form = {
          title: feedback.title,
          detail: feedback.detail ?? '',
          projectId: '',
          status: feedback.status,
          priority: feedback.priority,
          impact: feedback.impact,
          source: feedback.source,
          voteCount: String(feedback.voteCount ?? 0),
          targetQuarter: feedback.targetQuarter ?? '',
          confidence: feedback.confidence ?? '',
        };
      } else {
        form = emptyForm();
        void loadProjects();
      }
    }
    wasOpen = isOpen;
  });

  async function loadProjects() {
    projectsLoading = true;
    projectsError = null;
    try {
      const db = getClient();
      const res = await db.projects.findMany({ orderBy: 'name', orderDirection: 'ASC', limit: 100 });
      projects = res.items ?? [];
      if (!form.projectId && projects.length) form.projectId = projects[0].id;
    } catch (e) {
      projectsError = errText(e);
    } finally {
      projectsLoading = false;
    }
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (form.title.trim().length < 3) next.title = 'Give the feedback a short headline (at least 3 characters).';
    if (mode === 'create' && !form.projectId) next.projectId = 'Choose the project this feedback belongs to.';
    const votes = Number(form.voteCount);
    if (form.voteCount.trim() === '' || !Number.isInteger(votes) || votes < 0) next.voteCount = 'Votes must be a whole number, 0 or more.';
    const quarter = form.targetQuarter.trim();
    if (quarter && !/^\d{4} Q[1-4]$/.test(quarter)) next.targetQuarter = 'Use the format 2027 Q1.';
    errors = next;
    return Object.keys(next).length === 0;
  }

  function close() {
    if (!busy) onclose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (open && event.key === 'Escape' && !busy) onclose();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    submitError = null;
    if (!validate()) return;
    busy = true;
    const db = getClient();
    const payload = {
      title: form.title.trim(),
      detail: form.detail.trim() || undefined,
      status: form.status as Feedback['status'],
      priority: form.priority as Feedback['priority'],
      impact: form.impact as Feedback['impact'],
      source: form.source as Feedback['source'],
      voteCount: Number(form.voteCount),
      targetQuarter: form.targetQuarter.trim() || undefined,
      confidence: (form.confidence || undefined) as Feedback['confidence'],
    };
    try {
      if (mode === 'edit' && feedback) {
        const updated = await db.feedbacks.update(feedback.id, payload);
        toast('Feedback updated.');
        onclose();
        onsaved?.(updated);
      } else {
        const created = await db.feedbacks.create(payload);
        try {
          await db.projects.relationships(form.projectId).hasFeedback.create(created.id);
        } catch (linkErr) {
          // Fail fast: remove the freshly created orphan if linking fails.
          try {
            await db.feedbacks.delete(created.id);
          } catch {
            /* best-effort rollback */
          }
          const reason = errText(linkErr);
          if (reason.includes('Too many requests')) {
            throw new Error('FLXBL is rate-limiting writes right now (100 requests per minute per tenant). The feedback was rolled back — wait a few seconds and try again.');
          }
          throw new Error(`The feedback could not be attached to its project, so the save was rolled back. ${reason}`);
        }
        toast('Feedback created.');
        onclose();
        oncreated?.(created);
      }
    } catch (e) {
      submitError = errText(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={(event) => {
      if (event.target === event.currentTarget) close();
    }}
  >
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="fb-form-heading" data-testid="feedback-modal">
      <header class="modal-head">
        <div>
          <p class="eyebrow">{mode === 'create' ? 'New signal' : 'Edit feedback'}</p>
          <h2 id="fb-form-heading">{mode === 'create' ? 'Capture feedback' : 'Refine this feedback'}</h2>
        </div>
        <button class="icon-btn" type="button" aria-label="Close dialog" onclick={close} disabled={busy}>
          <Icon name="close" size={18} />
        </button>
      </header>

      <form onsubmit={submit} novalidate>
        <div class="modal-body">
          {#if submitError}
            <div class="error-banner" role="alert">
              <Icon name="info" size={16} />
              <span><strong>Could not save.</strong> {submitError}</span>
            </div>
          {/if}
          {#if projectsError}
            <div class="error-banner" role="alert">
              <Icon name="info" size={16} />
              <span><strong>Projects could not be loaded.</strong> {projectsError}</span>
            </div>
          {/if}

          <div class="field">
            <label for="fb-title">Headline <span class="req">*</span></label>
            <input
              id="fb-title"
              data-testid="fb-title"
              type="text"
              placeholder="e.g. Let guests choose an arrival window"
              bind:value={form.title}
              aria-invalid={errors.title ? 'true' : undefined}
              aria-describedby={errors.title ? 'fb-title-error' : undefined}
            />
            {#if errors.title}<p class="field-error" id="fb-title-error">{errors.title}</p>{/if}
          </div>

          <div class="field">
            <label for="fb-detail">Details <span class="optional">optional</span></label>
            <textarea
              id="fb-detail"
              data-testid="fb-detail"
              rows="3"
              placeholder="What is the client asking for, and what would a good outcome look like?"
              bind:value={form.detail}
            ></textarea>
          </div>

          {#if mode === 'create'}
            <div class="form-row">
              <div class="field">
                <label for="fb-project">Project <span class="req">*</span></label>
                <select
                  id="fb-project"
                  data-testid="fb-project"
                  bind:value={form.projectId}
                  aria-invalid={errors.projectId ? 'true' : undefined}
                  disabled={projectsLoading}
                >
                  {#if projectsLoading}
                    <option value="">Loading projects…</option>
                  {:else if projects.length === 0}
                    <option value="">No projects yet — create one first</option>
                  {:else}
                    {#each projects as p (p.id)}
                      <option value={p.id}>{p.name}</option>
                    {/each}
                  {/if}
                </select>
                {#if errors.projectId}<p class="field-error">{errors.projectId}</p>{/if}
              </div>
              <div class="field">
                <label for="fb-status">Status</label>
                <select id="fb-status" data-testid="fb-status" bind:value={form.status}>
                  {#each STATUS_ORDER as s (s)}
                    <option value={s}>{STATUS_META[s].label}</option>
                  {/each}
                </select>
              </div>
            </div>
          {:else}
            <div class="field">
              <label for="fb-status">Status</label>
              <select id="fb-status" data-testid="fb-status" bind:value={form.status}>
                {#each STATUS_ORDER as s (s)}
                  <option value={s}>{STATUS_META[s].label}</option>
                {/each}
              </select>
            </div>
          {/if}

          <div class="form-row-3">
            <div class="field">
              <label for="fb-priority">Priority</label>
              <select id="fb-priority" data-testid="fb-priority" bind:value={form.priority}>
                {#each PRIORITY_ORDER as p (p)}
                  <option value={p}>{PRIORITY_META[p].label}</option>
                {/each}
              </select>
            </div>
            <div class="field">
              <label for="fb-impact">Impact</label>
              <select id="fb-impact" data-testid="fb-impact" bind:value={form.impact}>
                {#each IMPACT_ORDER as i (i)}
                  <option value={i}>{IMPACT_META[i].label}</option>
                {/each}
              </select>
            </div>
            <div class="field">
              <label for="fb-source">Source</label>
              <select id="fb-source" data-testid="fb-source" bind:value={form.source}>
                {#each SOURCE_ORDER as s (s)}
                  <option value={s}>{SOURCE_META[s].label}</option>
                {/each}
              </select>
            </div>
          </div>

          <div class="form-row-3">
            <div class="field">
              <label for="fb-votes">Votes <span class="req">*</span></label>
              <input
                id="fb-votes"
                data-testid="fb-votes"
                type="number"
                min="0"
                step="1"
                value={form.voteCount}
                oninput={(event) => (form.voteCount = (event.currentTarget as HTMLInputElement).value)}
                aria-invalid={errors.voteCount ? 'true' : undefined}
              />
              {#if errors.voteCount}<p class="field-error">{errors.voteCount}</p>{/if}
            </div>
            <div class="field">
              <label for="fb-quarter">Target quarter <span class="optional">v2</span></label>
              <input
                id="fb-quarter"
                data-testid="fb-quarter"
                type="text"
                list="quarter-options"
                placeholder="e.g. 2027 Q1"
                bind:value={form.targetQuarter}
                aria-invalid={errors.targetQuarter ? 'true' : undefined}
              />
              {#if errors.targetQuarter}<p class="field-error">{errors.targetQuarter}</p>{/if}
            </div>
            <div class="field">
              <label for="fb-confidence">Confidence <span class="optional">v2</span></label>
              <select id="fb-confidence" data-testid="fb-confidence" bind:value={form.confidence}>
                <option value="">Not set</option>
                {#each CONFIDENCE_ORDER as c (c)}
                  <option value={c}>{CONFIDENCE_META[c].label}</option>
                {/each}
              </select>
            </div>
          </div>
          <datalist id="quarter-options">
            {#each QUARTER_SUGGESTIONS as q (q)}
              <option value={q}></option>
            {/each}
          </datalist>
        </div>

        <footer class="modal-foot">
          <p class="foot-note">
            {mode === 'create'
              ? 'New feedback starts in the chosen status and is linked to the selected project.'
              : 'Changes are saved straight to FLXBL. Target quarter and confidence are optional v2 fields.'}
          </p>
          <button class="btn btn-ghost" type="button" onclick={close} disabled={busy} data-testid="fb-cancel">Cancel</button>
          <button class="btn btn-primary" type="submit" disabled={busy} data-testid="fb-submit">
            {#if busy}
              <span class="spinner" aria-hidden="true"></span> Saving…
            {:else}
              <Icon name={mode === 'create' ? 'plus' : 'check'} size={15} />
              {mode === 'create' ? 'Create feedback' : 'Save changes'}
            {/if}
          </button>
        </footer>
      </form>
    </div>
  </div>
{/if}

<style>
  .optional {
    font-weight: 500;
    letter-spacing: 0.02em;
    text-transform: none;
    font-size: 10px;
    color: var(--faint);
  }
</style>
