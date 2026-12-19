<script lang="ts">
  import { getClient } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import {
    CLIENT_STATUS_ORDER,
    CLIENT_STATUS_META,
  } from '../lib/domain';
  import Icon from './Icon.svelte';
  import type { Client } from '../flxbl/_generated';

  let {
    open = false,
    onclose,
    oncreated,
  }: {
    open?: boolean;
    onclose: () => void;
    oncreated?: (client: Client) => void;
  } = $props();

  let form = $state({ name: '', industry: '', contactEmail: '', status: 'active', notes: '' });
  let errors = $state<Record<string, string>>({});
  let submitError = $state<string | null>(null);
  let busy = $state(false);
  let wasOpen = $state(false);

  $effect(() => {
    if (open && !wasOpen) {
      form = { name: '', industry: '', contactEmail: '', status: 'active', notes: '' };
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
    if (form.name.trim().length < 2) next.name = 'Enter the client organisation name.';
    if (form.industry.trim().length < 2) next.industry = 'Enter an industry or sector.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) next.contactEmail = 'Enter a valid contact email address.';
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
      const created = await db.clients.create({
        name: form.name.trim(),
        industry: form.industry.trim(),
        contactEmail: form.contactEmail.trim(),
        status: form.status as Client['status'],
        notes: form.notes.trim() || undefined,
      });
      toast(`${created.name} added to your clients.`);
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
    <div class="modal-card modal-narrow" role="dialog" aria-modal="true" aria-labelledby="client-form-heading" data-testid="client-modal">
      <header class="modal-head">
        <div>
          <p class="eyebrow">New account</p>
          <h2 id="client-form-heading">Add a client</h2>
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
          <div class="field">
            <label for="client-name">Organisation name <span class="req">*</span></label>
            <input id="client-name" data-testid="client-name" type="text" placeholder="e.g. Harbor & Pine Hospitality" bind:value={form.name} aria-invalid={errors.name ? 'true' : undefined} />
            {#if errors.name}<p class="field-error">{errors.name}</p>{/if}
          </div>
          <div class="form-row">
            <div class="field">
              <label for="client-industry">Industry <span class="req">*</span></label>
              <input id="client-industry" data-testid="client-industry" type="text" placeholder="e.g. Hospitality" bind:value={form.industry} aria-invalid={errors.industry ? 'true' : undefined} />
              {#if errors.industry}<p class="field-error">{errors.industry}</p>{/if}
            </div>
            <div class="field">
              <label for="client-status">Status</label>
              <select id="client-status" data-testid="client-status" bind:value={form.status}>
                {#each CLIENT_STATUS_ORDER as s (s)}
                  <option value={s}>{CLIENT_STATUS_META[s].label}</option>
                {/each}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="client-email">Contact email <span class="req">*</span></label>
            <input id="client-email" data-testid="client-email" type="email" placeholder="contact@client.example" bind:value={form.contactEmail} aria-invalid={errors.contactEmail ? 'true' : undefined} />
            {#if errors.contactEmail}<p class="field-error">{errors.contactEmail}</p>{/if}
          </div>
          <div class="field">
            <label for="client-notes">Account notes <span class="optional">optional</span></label>
            <textarea id="client-notes" data-testid="client-notes" rows="3" placeholder="Relationship context, key contacts, renewal dates…" bind:value={form.notes}></textarea>
          </div>
        </div>
        <footer class="modal-foot">
          <button class="btn btn-ghost" type="button" onclick={close} disabled={busy}>Cancel</button>
          <button class="btn btn-primary" type="submit" disabled={busy} data-testid="client-submit">
            {#if busy}<span class="spinner" aria-hidden="true"></span> Saving…{:else}<Icon name="plus" size={15} /> Add client{/if}
          </button>
        </footer>
      </form>
    </div>
  </div>
{/if}

<style>
  .modal-narrow {
    max-width: 540px;
  }
  .optional {
    font-weight: 500;
    letter-spacing: 0.02em;
    text-transform: none;
    font-size: 10px;
    color: var(--faint);
  }
</style>
