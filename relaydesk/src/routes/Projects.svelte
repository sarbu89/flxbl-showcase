<script lang="ts">
  import { onMount } from 'svelte';
  import { getClient, session } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { loadStructure, type ProjectWithFeedbackIds } from '../lib/structure';
  import {
    PROJECT_STATUS_META,
    PROJECT_STATUS_ORDER,
    formatDate,
    plural,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import ProjectFormModal from '../components/ProjectFormModal.svelte';
  import type { Client } from '../flxbl/_generated';

  let clients = $state<Client[]>([]);
  let projects = $state<ProjectWithFeedbackIds[]>([]);
  let clientByProject = $state<Record<string, Client>>({});
  let loading = $state(true);
  let error = $state<string | null>(null);
  let modalOpen = $state(false);
  let clientFilter = $state('');
  let phaseFilter = $state('');

  onMount(() => void load());

  async function load(quiet = false) {
    if (!quiet) loading = true;
    error = null;
    try {
      const db = getClient();
      const me = session.me;
      if (!me) return;
      const s = await loadStructure(db, me.tenantId);
      clients = s.clients;
      projects = s.projects;
      clientByProject = s.clientByProject;
    } catch (e) {
      error = errText(e);
    } finally {
      loading = false;
    }
  }

  const filtered = $derived(
    projects.filter((p) => {
      if (clientFilter && clientByProject[p.id]?.id !== clientFilter) return false;
      if (phaseFilter && p.status !== phaseFilter) return false;
      return true;
    }),
  );
  const filtersActive = $derived(clientFilter !== '' || phaseFilter !== '');
  const totalFeedback = $derived(projects.reduce((sum, p) => sum + p.feedbackIds.length, 0));

  function clearFilters() {
    clientFilter = '';
    phaseFilter = '';
  }
</script>

<section class="page">
  <header class="page-head">
    <div>
      <p class="eyebrow"><Icon name="projects" size={12} /> Engagements</p>
      <h1 class="page-title">Projects</h1>
      <p class="page-sub">
        Every engagement in the workspace, the client it belongs to, and how much feedback it has collected. Open a
        project to see its feedback inbox.
      </p>
    </div>
    <div class="head-actions">
      <button class="btn btn-accent" type="button" onclick={() => (modalOpen = true)} disabled={clients.length === 0} data-testid="new-project">
        <Icon name="plus" size={15} /> New project
      </button>
    </div>
  </header>

  {#if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load projects.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={() => load()}>Retry</button>
    </div>
  {/if}

  {#if loading}
    <div class="proj-grid" aria-hidden="true">
      {#each Array(4) as _, i (i)}
        <div class="skeleton proj-skeleton"></div>
      {/each}
    </div>
    <p class="sr-only" role="status">Loading projects…</p>
  {:else if !error && projects.length === 0}
    <div class="empty-state">
      <div class="empty-icon"><Icon name="projects" size={22} /></div>
      <h3>No projects yet</h3>
      {#if clients.length === 0}
        <p>Projects belong to a client. Add a client account first, then come back to create the engagement.</p>
        <a class="btn btn-primary" href="#/clients">Go to clients</a>
      {:else}
        <p>Create the first engagement so feedback has a home. Each project is linked to one of your clients.</p>
        <button class="btn btn-accent" type="button" onclick={() => (modalOpen = true)}><Icon name="plus" size={15} /> Add a project</button>
      {/if}
    </div>
  {:else if !error}
    <div class="proj-summary">
      <span><strong class="tabular">{projects.length}</strong> {plural(projects.length, 'project')}</span>
      <span class="sep" aria-hidden="true">·</span>
      <span><strong class="tabular">{totalFeedback}</strong> {plural(totalFeedback, 'feedback item')} linked</span>
      <span class="sep" aria-hidden="true">·</span>
      <span><strong class="tabular">{clients.length}</strong> {plural(clients.length, 'client')}</span>
    </div>

    <div class="toolbar proj-toolbar" role="search" aria-label="Filter projects">
      <div class="field">
        <label for="proj-client-filter">Client</label>
        <select id="proj-client-filter" data-testid="projects-filter-client" bind:value={clientFilter}>
          <option value="">All clients</option>
          {#each clients as c (c.id)}
            <option value={c.id}>{c.name}</option>
          {/each}
        </select>
      </div>
      <div class="field">
        <label for="proj-phase-filter">Phase</label>
        <select id="proj-phase-filter" data-testid="projects-filter-phase" bind:value={phaseFilter}>
          <option value="">All phases</option>
          {#each PROJECT_STATUS_ORDER as s (s)}
            <option value={s}>{PROJECT_STATUS_META[s].label}</option>
          {/each}
        </select>
      </div>
      {#if filtersActive}
        <button class="toolbar-clear" type="button" onclick={clearFilters}>Clear filters</button>
      {/if}
      <div class="toolbar-end proj-count" aria-live="polite">Showing <strong class="tabular">{filtered.length}</strong> of {projects.length}</div>
    </div>

    {#if filtered.length === 0}
      <div class="empty-state">
        <div class="empty-icon"><Icon name="search" size={20} /></div>
        <h3>No projects match these filters</h3>
        <p>Try another client or phase, or clear the filters to see all {projects.length} projects.</p>
        <button class="btn btn-ghost" type="button" onclick={clearFilters}>Clear filters</button>
      </div>
    {:else}
      <div class="proj-grid fade-up">
        {#each filtered as p (p.id)}
          {@const client = clientByProject[p.id]}
          <article class="card proj-card" data-testid="project-card" data-project-id={p.id}>
            <div class="proj-top">
              <span class="badge badge-pstatus pstatus-{p.status}"><span class="dot" aria-hidden="true"></span>{PROJECT_STATUS_META[p.status].label}</span>
              {#if p.targetDate}
                <span class="proj-date"><Icon name="calendar" size={12} /> {formatDate(p.targetDate)}</span>
              {/if}
            </div>

            <div class="proj-title-row">
              <h2 class="proj-name">{p.name}</h2>
            </div>

            {#if client}
              <a class="proj-client" href="#/clients"><Icon name="clients" size={13} /> {client.name}</a>
            {/if}

            {#if p.summary}
              <p class="proj-summary-text">{p.summary}</p>
            {/if}

            <div class="proj-owner">
              <span class="avatar avatar-sm avatar-dark" aria-hidden="true">{p.ownerName.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
              <div class="owner-text">
                <strong>{p.ownerName}</strong>
                <span>Delivery owner</span>
              </div>
            </div>

            <div class="proj-foot">
              <a class="proj-feedback-link" href="#/feedback?project={p.id}">
                <span class="feedback-count tabular">{p.feedbackIds.length}</span>
                <span>{plural(p.feedbackIds.length, 'feedback item')}</span>
                <Icon name="arrowRight" size={14} />
              </a>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  {/if}
</section>

<ProjectFormModal
  open={modalOpen}
  clients={clients}
  onclose={() => (modalOpen = false)}
  oncreated={() => void load(true)}
/>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .proj-summary {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: -4px 2px 14px;
    font-size: 12px;
    color: var(--muted);
  }
  .proj-summary strong {
    color: var(--ink);
  }
  .sep {
    color: #b7ad9a;
  }

  .proj-toolbar {
    margin-bottom: 14px;
  }
  .proj-count {
    font-size: 11.5px;
    color: var(--muted);
    padding-bottom: 4px;
  }
  .proj-count strong {
    color: var(--ink);
  }

  .proj-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: stretch;
  }

  .proj-skeleton {
    height: 260px;
    border-radius: 14px;
  }

  .proj-card {
    padding: 17px 19px 14px;
    display: flex;
    flex-direction: column;
    gap: 7px;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }
  .proj-card:hover {
    border-color: #cfc2ab;
    box-shadow: 0 18px 36px -28px rgba(33, 44, 33, 0.55);
  }

  .proj-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 3px;
  }
  .proj-top .badge {
    font-size: 10px;
  }
  .proj-date {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10.5px;
    color: var(--muted);
  }

  .proj-name {
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.012em;
    line-height: 1.18;
    color: var(--ink);
  }

  .proj-client {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    align-self: flex-start;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--ink-2);
    text-decoration: none;
  }
  .proj-client:hover {
    color: var(--coral-2);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .proj-summary-text {
    font-size: 12.5px;
    line-height: 1.55;
    color: #56645c;
    margin-top: 1px;
    flex: 1;
  }

  .proj-owner {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 5px;
  }
  .avatar-sm {
    width: 28px;
    height: 28px;
    font-size: 9.5px;
  }
  .owner-text strong {
    display: block;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--ink);
    line-height: 1.3;
  }
  .owner-text span {
    display: block;
    font-size: 9.5px;
    color: var(--faint);
    letter-spacing: 0.02em;
  }

  .proj-foot {
    margin-top: 9px;
    padding-top: 10px;
    border-top: 1px solid var(--line-2);
  }
  .proj-feedback-link {
    display: flex;
    align-items: center;
    gap: 7px;
    text-decoration: none;
    color: var(--ink-2);
    font-size: 12px;
    font-weight: 600;
    border-radius: 8px;
    padding: 4px 6px;
    margin: 0 -6px;
    transition: background 0.12s ease;
  }
  .proj-feedback-link:hover {
    background: #f4eee2;
    color: var(--coral-2);
  }
  .feedback-count {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 22px;
    padding: 0 6px;
    border-radius: 6px;
    background: #efe8da;
    border: 1px solid #e2d9c8;
    font-family: var(--font-display);
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
  }

  @media (max-width: 1080px) {
    .proj-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
