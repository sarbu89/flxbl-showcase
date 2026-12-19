<script lang="ts">
  import { onMount } from 'svelte';
  import { getClient, session } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { loadStructure, type WorkspaceStructure } from '../lib/structure';
  import {
    CLIENT_STATUS_META,
    PROJECT_STATUS_META,
    formatDate,
    plural,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import ClientFormModal from '../components/ClientFormModal.svelte';
  import ProjectFormModal from '../components/ProjectFormModal.svelte';
  import type { Client, Project } from '../flxbl/_generated';

  let clients = $state<Client[]>([]);
  let projects = $state<Project[]>([]);
  let projectsByClient = $state<WorkspaceStructure['projectsByClient']>({});
  let loading = $state(true);
  let error = $state<string | null>(null);
  let clientModalOpen = $state(false);
  let projectModalOpen = $state(false);
  let projectClientId = $state('');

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
      projectsByClient = s.projectsByClient;
    } catch (e) {
      error = errText(e);
    } finally {
      loading = false;
    }
  }

  function addProject(clientId: string) {
    projectClientId = clientId;
    projectModalOpen = true;
  }

  function openNewProject() {
    projectClientId = clients[0]?.id ?? '';
    projectModalOpen = true;
  }

  const activeClients = $derived(clients.filter((c) => c.status === 'active').length);
  const prospects = $derived(clients.filter((c) => c.status === 'prospect').length);
</script>

<section class="page">
  <header class="page-head">
    <div>
      <p class="eyebrow"><Icon name="clients" size={12} /> Accounts</p>
      <h1 class="page-title">Clients &amp; accounts</h1>
      <p class="page-sub">
        The organisations behind every signal. Each client owns its projects; each project collects the feedback that
        shapes the roadmap.
      </p>
    </div>
    <div class="head-actions">
      <button class="btn btn-ghost" type="button" onclick={openNewProject} disabled={clients.length === 0} data-testid="clients-new-project">
        <Icon name="projects" size={15} /> New project
      </button>
      <button class="btn btn-accent" type="button" onclick={() => (clientModalOpen = true)} data-testid="new-client">
        <Icon name="plus" size={15} /> New client
      </button>
    </div>
  </header>

  {#if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load clients.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={() => load()}>Retry</button>
    </div>
  {/if}

  {#if loading}
    <div class="client-grid" aria-hidden="true">
      {#each Array(4) as _, i (i)}
        <div class="skeleton client-skeleton"></div>
      {/each}
    </div>
    <p class="sr-only" role="status">Loading clients…</p>
  {:else if !error && clients.length === 0}
    <div class="empty-state">
      <div class="empty-icon"><Icon name="clients" size={22} /></div>
      <h3>No clients yet</h3>
      <p>Add the first client account, then attach a project so feedback has somewhere to land.</p>
      <button class="btn btn-accent" type="button" onclick={() => (clientModalOpen = true)}><Icon name="plus" size={15} /> Add your first client</button>
    </div>
  {:else if !error}
    <div class="client-summary" aria-live="polite">
      <span><strong class="tabular">{clients.length}</strong> {plural(clients.length, 'client')}</span>
      <span class="sep" aria-hidden="true">·</span>
      <span><strong class="tabular">{activeClients}</strong> active</span>
      <span class="sep" aria-hidden="true">·</span>
      <span><strong class="tabular">{prospects}</strong> {plural(prospects, 'prospect')}</span>
      <span class="sep" aria-hidden="true">·</span>
      <span><strong class="tabular">{projects.length}</strong> {plural(projects.length, 'project')}</span>
    </div>

    <div class="client-grid fade-up">
      {#each clients as c (c.id)}
        {@const cProjects = projectsByClient[c.id] ?? []}
        <article class="card client-card" data-testid="client-card" data-client-id={c.id}>
          <header class="client-head">
            <div class="client-head-main">
              <div class="client-title-row">
                <h2 class="client-name">{c.name}</h2>
                <span class="badge badge-cstatus cstatus-{c.status}">{CLIENT_STATUS_META[c.status].label}</span>
              </div>
              <div class="client-tags">
                <span class="chip">{c.industry}</span>
                <a class="contact-mail" href="mailto:{c.contactEmail}"><Icon name="clients" size={11} /> {c.contactEmail}</a>
              </div>
            </div>
            <span class="client-monogram" aria-hidden="true">{c.name.slice(0, 1)}</span>
          </header>

          {#if c.notes}
            <p class="client-notes">{c.notes}</p>
          {/if}

          <div class="client-projects">
            <div class="projects-head">
              <span class="projects-label">Projects <span class="projects-count">{cProjects.length}</span></span>
              <button class="tiny-add" type="button" onclick={() => addProject(c.id)} aria-label="Add a project for {c.name}" data-testid="client-add-project">
                <Icon name="plus" size={12} /> Add project
              </button>
            </div>

            {#if cProjects.length === 0}
              <p class="no-projects">No projects yet for this client. Add one to start collecting feedback.</p>
            {:else}
              <ul class="project-list">
                {#each cProjects as p (p.id)}
                  <li class="project-row">
                    <div class="project-row-main">
                      <a class="project-name" href="#/feedback?project={p.id}">{p.name}</a>
                      <span class="project-sub">{p.ownerName} · {p.targetDate ? `target ${formatDate(p.targetDate)}` : 'no target date'}</span>
                    </div>
                    <span class="badge badge-pstatus pstatus-{p.status}">{PROJECT_STATUS_META[p.status].label}</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<ClientFormModal open={clientModalOpen} onclose={() => (clientModalOpen = false)} oncreated={() => void load(true)} />
<ProjectFormModal
  open={projectModalOpen}
  clients={clients}
  preselectedClientId={projectClientId}
  onclose={() => (projectModalOpen = false)}
  oncreated={() => void load(true)}
/>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .client-summary {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: -4px 2px 16px;
    font-size: 12px;
    color: var(--muted);
  }
  .client-summary strong {
    color: var(--ink);
  }
  .sep {
    color: #b7ad9a;
  }

  .client-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }

  .client-skeleton {
    height: 300px;
    border-radius: 14px;
  }

  .client-card {
    padding: 18px 20px 16px;
    display: flex;
    flex-direction: column;
    gap: 11px;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }
  .client-card:hover {
    border-color: #cfc2ab;
    box-shadow: 0 18px 36px -28px rgba(33, 44, 33, 0.55);
  }

  .client-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .client-head-main {
    min-width: 0;
    flex: 1;
  }
  .client-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 5px;
  }
  .client-name {
    font-family: var(--font-display);
    font-size: 21px;
    font-weight: 600;
    letter-spacing: -0.012em;
    line-height: 1.2;
    color: var(--ink);
  }
  .client-tags {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
  }
  .contact-mail {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: var(--muted);
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .contact-mail:hover {
    color: var(--coral-2);
    text-decoration: underline;
  }
  .client-monogram {
    width: 40px;
    height: 40px;
    flex: none;
    border-radius: 11px;
    display: grid;
    place-items: center;
    background: #efe8da;
    border: 1px solid #e2d9c8;
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 600;
    color: #7a6a52;
  }

  .client-notes {
    font-size: 12.5px;
    line-height: 1.55;
    color: #56645c;
  }

  .client-projects {
    border-top: 1px solid var(--line-2);
    padding-top: 10px;
  }

  .projects-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .projects-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .projects-count {
    display: inline-block;
    margin-left: 3px;
    padding: 0 5px;
    border-radius: 99px;
    background: #efe8da;
    color: var(--ink-2);
    font-size: 10px;
  }
  .tiny-add {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    background: transparent;
    border: 0;
    padding: 3px 4px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 600;
    color: var(--forest-2);
    cursor: pointer;
  }
  .tiny-add:hover {
    background: #f0e9db;
  }

  .project-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .project-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 7px;
    margin: 0 -7px;
    border-radius: 8px;
    transition: background 0.12s ease;
  }
  .project-row:hover {
    background: #f8f3e9;
  }
  .project-row-main {
    min-width: 0;
  }
  .project-name {
    display: block;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
    line-height: 1.35;
  }
  .project-name:hover {
    color: var(--coral-2);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .project-sub {
    display: block;
    font-size: 10.5px;
    color: var(--faint);
    line-height: 1.4;
  }
  .project-row .badge {
    flex: none;
    font-size: 9.5px;
    padding: 1px 6px;
  }

  .no-projects {
    font-size: 11.5px;
    color: var(--faint);
    font-style: italic;
    padding: 5px 0 2px;
  }

  @media (max-width: 1080px) {
    .client-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
