<script lang="ts">
  import { getClient, session } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import {
    PROJECT_STATUS_ORDER,
    PROJECT_STATUS_META,
    displayNameFor,
  } from '../lib/domain';
  import Icon from './Icon.svelte';
  import type { Client, Project } from '../flxbl/_generated';

  let {
    open = false,
    clients = [],
    preselectedClientId = '',
    onclose,
    oncreated,
  }: {
    open?: boolean;
    clients?: Client[];
    preselectedClientId?: string;
    onclose: () => void;
    oncreated?: (project: Project) => void;
  } = $props();

  let form = $state({ clientId: '', name: '', summary: '', ownerName: '', status: 'discovery', targetDate: '' });
  let errors = $state<Record<string, string>>({});
  let submitError = $state<string | null>(null);
  let busy = $state(false);
  let wasOpen = $state(false);

  $effect(() => {
    if (open && !wasOpen) {
      form = {
        clientId: preselectedClientId || clients[0]?.id || '',
        name: '',
        summary: '',
        ownerName: displayNameFor(session.me?.email),
        status: 'discovery',
        targetDate: '',
      };
      errors = {};
      submitError = null;
    }
    wasOpen = open;
  });

  function close() {
    if (!busy) onclose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (open && event.key === 'Escape' && !busy) onclose();
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.clientId) next.clientId = 'Choose the client this project belongs to.';
    if (form.name.trim().length < 2) next.name = 'Give the project a name.';
    if (form.ownerName.trim().length < 2) next.ownerName = 'Enter the delivery owner.';
    errors = next;
    return Object.keys(next).length === 0;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    submitError = null;
    if (!validate()) return;
    busy = true;
    try {
      const db = getClient();
      const created = await db.projects.create({
        name: form.name.trim(),
        summary: form.summary.trim() || undefined,
        ownerName: form.ownerName.trim(),
        status: form.status as Project['status'],
        targetDate: form.targetDate ? new Date(`${form.targetDate}T09:00:00.000Z`).toISOString() : undefined,
      });
      try {
        await db.clients.relationships(form.clientId).hasProject.create(created.id);
      } catch (linkErr) {
        try {
          await db.projects.delete(created.id);
        } catch {
          /* best-effort rollback */
        }
        const reason = errText(linkErr);
        if (reason.includes('Too many requests')) {
          throw new Error('FLXBL is rate-limiting writes right now (100 requests per minute per tenant). The project was rolled back — wait a few seconds and try again.');
        }
        throw new Error(`The project could not be attached to its client, so the save was rolled back. ${reason}`);
      }
      toast(`${created.name} added to the roadmap.`);
      onclose();
      oncreated?.(created);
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
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="project-form-heading" data-testid="project-modal">
      <header class="modal-head">
        <div>
          <p class="eyebrow">New engagement</p>
          <h2 id="project-form-heading">Add a project</h2>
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
          <div class="form-row">
            <div class="field">
              <label for="project-client">Client <span class="req">*</span></label>
              <select id="project-client" data-testid="project-client" bind:value={form.clientId} aria-invalid={errors.clientId ? 'true' : undefined}>
                {#if clients.length === 0}
                  <option value="">No clients yet — add a client first</option>
                {:else}
                  {#each clients as c (c.id)}
                    <option value={c.id}>{c.name}</option>
                  {/each}
                {/if}
              </select>
              {#if errors.clientId}<p class="field-error">{errors.clientId}</p>{/if}
            </div>
            <div class="field">
              <label for="project-status">Phase</label>
              <select id="project-status" data-testid="project-status" bind:value={form.status}>
                {#each PROJECT_STATUS_ORDER as s (s)}
                  <option value={s}>{PROJECT_STATUS_META[s].label}</option>
                {/each}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="project-name">Project name <span class="req">*</span></label>
            <input id="project-name" data-testid="project-name" type="text" placeholder="e.g. Guest Journey Portal" bind:value={form.name} aria-invalid={errors.name ? 'true' : undefined} />
            {#if errors.name}<p class="field-error">{errors.name}</p>{/if}
          </div>
          <div class="field">
            <label for="project-summary">Summary <span class="optional">optional</span></label>
            <textarea id="project-summary" data-testid="project-summary" rows="2" placeholder="What is this engagement delivering?" bind:value={form.summary}></textarea>
          </div>
          <div class="form-row">
            <div class="field">
              <label for="project-owner">Delivery owner <span class="req">*</span></label>
              <input id="project-owner" data-testid="project-owner" type="text" bind:value={form.ownerName} aria-invalid={errors.ownerName ? 'true' : undefined} />
              {#if errors.ownerName}<p class="field-error">{errors.ownerName}</p>{/if}
            </div>
            <div class="field">
              <label for="project-date">Target launch <span class="optional">optional</span></label>
              <input id="project-date" data-testid="project-date" type="date" bind:value={form.targetDate} />
            </div>
          </div>
        </div>
        <footer class="modal-foot">
          <button class="btn btn-ghost" type="button" onclick={close} disabled={busy}>Cancel</button>
          <button class="btn btn-primary" type="submit" disabled={busy} data-testid="project-submit">
            {#if busy}<span class="spinner" aria-hidden="true"></span> Saving…{:else}<Icon name="plus" size={15} /> Add project{/if}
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
