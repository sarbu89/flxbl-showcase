<script lang="ts">
  import { onMount } from 'svelte';
  import { getClient, session } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import { loadStructure, type WorkspaceStructure } from '../lib/structure';
  import {
    STATUS_ORDER,
    STATUS_META,
    PRIORITY_ORDER,
    PRIORITY_META,
    CONFIDENCE_META,
    timeAgo,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import type { Feedback, FeedbackStatus, Project } from '../flxbl/_generated';

  let { onnew }: { onnew: () => void } = $props();

  let items = $state<Feedback[]>([]);
  let projects = $state<Project[]>([]);
  let feedbackProject = $state<WorkspaceStructure['feedbackProject']>({});
  let loading = $state(true);
  let error = $state<string | null>(null);
  let search = $state('');
  let projectFilter = $state('');
  let priorityFilter = $state('');
  let pending = $state<Record<string, boolean>>({});

  onMount(load);

  async function load() {
    loading = true;
    error = null;
    try {
      const db = getClient();
      const me = session.me;
      if (!me) return;
      const [structure, res] = await Promise.all([
        loadStructure(db, me.tenantId),
        db.feedbacks.findMany({ orderBy: 'voteCount', orderDirection: 'DESC', limit: 200 }),
      ]);
      projects = structure.projects;
      feedbackProject = structure.feedbackProject;
      items = res.items ?? [];
    } catch (e) {
      error = errText(e);
    } finally {
      loading = false;
    }
  }

  const filtersActive = $derived(search.trim() !== '' || projectFilter !== '' || priorityFilter !== '');

  const filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return items.filter((f) => {
      if (projectFilter && feedbackProject[f.id]?.project.id !== projectFilter) return false;
      if (priorityFilter && f.priority !== priorityFilter) return false;
      if (q && !`${f.title} ${f.detail ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const columns = $derived.by(() => {
    const cols: Record<FeedbackStatus, Feedback[]> = {
      new: [],
      triage: [],
      planned: [],
      in_progress: [],
      shipped: [],
      declined: [],
    };
    for (const f of filtered) cols[f.status].push(f);
    return cols;
  });

  function clearFilters() {
    search = '';
    projectFilter = '';
    priorityFilter = '';
  }

  async function move(fb: Feedback, next: string) {
    if (next === fb.status || pending[fb.id]) return;
    const previous = fb.status;
    pending = { ...pending, [fb.id]: true };
    items = items.map((i) => (i.id === fb.id ? { ...i, status: next as FeedbackStatus } : i));
    try {
      const updated = await getClient().feedbacks.update(fb.id, { status: next as FeedbackStatus });
      items = items.map((i) => (i.id === fb.id ? updated : i));
      toast(`“${updated.title}” moved to ${STATUS_META[updated.status].label}.`);
    } catch (e) {
      items = items.map((i) => (i.id === fb.id ? { ...i, status: previous } : i));
      toast(errText(e), 'error');
    } finally {
      const rest = { ...pending };
      delete rest[fb.id];
      pending = rest;
    }
  }
</script>

<section class="page">
  <header class="page-head">
    <div>
      <p class="eyebrow"><Icon name="roadmap" size={12} /> Roadmap board</p>
      <h1 class="page-title">From signal to shipped</h1>
      <p class="page-sub">
        Every feedback item, grouped by where it stands. Move a card to a new stage and the change is written straight
        to FLXBL — no drag-and-drop required.
      </p>
    </div>
    <div class="head-actions">
      <a class="btn btn-ghost" href="#/feedback"><Icon name="feedback" size={15} /> List view</a>
      <button class="btn btn-accent" type="button" onclick={onnew} data-testid="roadmap-new-feedback">
        <Icon name="plus" size={15} /> New feedback
      </button>
    </div>
  </header>

  <div class="toolbar" role="search" aria-label="Filter roadmap">
    <div class="field field-search">
      <label for="road-search">Search roadmap</label>
      <div class="search-wrap">
        <span class="search-icon" aria-hidden="true"><Icon name="search" size={15} /></span>
        <input id="road-search" data-testid="roadmap-search" type="search" placeholder="Search headlines and details…" bind:value={search} autocomplete="off" />
      </div>
    </div>
    <div class="field">
      <label for="road-project">Project</label>
      <select id="road-project" data-testid="roadmap-project" bind:value={projectFilter}>
        <option value="">All projects</option>
        {#each projects as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </div>
    <div class="field">
      <label for="road-priority">Priority</label>
      <select id="road-priority" data-testid="roadmap-priority" bind:value={priorityFilter}>
        <option value="">All priorities</option>
        {#each PRIORITY_ORDER as p (p)}
          <option value={p}>{PRIORITY_META[p].label}</option>
        {/each}
      </select>
    </div>
    {#if filtersActive}
      <button class="toolbar-clear" type="button" onclick={clearFilters} data-testid="roadmap-clear">Clear filters</button>
    {/if}
    <div class="toolbar-end board-count" aria-live="polite">
      {#if !loading && !error}
        <strong class="tabular">{filtered.length}</strong> of {items.length} items · busiest first
      {/if}
    </div>
  </div>

  {#if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load the roadmap.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={load}>Retry</button>
    </div>
  {/if}

  {#if loading}
    <div class="board" aria-hidden="true">
      {#each Array(6) as _, i (i)}
        <div class="skeleton col-skeleton"></div>
      {/each}
    </div>
    <p class="sr-only" role="status">Loading roadmap board…</p>
  {:else if !error && items.length === 0}
    <div class="empty-state">
      <div class="empty-icon"><Icon name="roadmap" size={22} /></div>
      <h3>The roadmap is a blank canvas</h3>
      <p>Capture a first piece of feedback, then move it through stages from new to shipped right here.</p>
      <button class="btn btn-accent" type="button" onclick={onnew}><Icon name="plus" size={15} /> Capture feedback</button>
    </div>
  {:else if !error && filtered.length === 0}
    <div class="empty-state">
      <div class="empty-icon"><Icon name="search" size={20} /></div>
      <h3>No cards match these filters</h3>
      <p>Try a different project, priority or search term — or clear the filters to see the whole board.</p>
      <button class="btn btn-ghost" type="button" onclick={clearFilters}>Clear filters</button>
    </div>
  {:else if !error}
    <div class="board fade-up" data-testid="roadmap-board">
      {#each STATUS_ORDER as status (status)}
        <section class="board-col col-{status}" aria-labelledby="col-title-{status}" data-testid="roadmap-col-{status}">
          <header class="col-head">
            <div class="col-title-row">
              <span class="col-dot status-dot-{status}" aria-hidden="true"></span>
              <h2 class="col-title" id="col-title-{status}">{STATUS_META[status].label}</h2>
              <span class="col-count tabular">{columns[status].length}</span>
            </div>
            <p class="col-hint">{STATUS_META[status].hint}</p>
          </header>

          <div class="col-body">
            {#each columns[status] as fb (fb.id)}
              {@const m = feedbackProject[fb.id]}
              <article class="road-card" data-testid="roadmap-card" data-feedback-id={fb.id}>
                <div class="road-top">
                  <span class="badge badge-priority priority-{fb.priority}">{PRIORITY_META[fb.priority].label}</span>
                  {#if fb.confidence}
                    <span class="conf-tag conf-tag-{fb.confidence}" title={CONFIDENCE_META[fb.confidence].label}>
                      <span class="conf-pip" aria-hidden="true"></span>{CONFIDENCE_META[fb.confidence].label.replace(' confidence', '')}
                    </span>
                  {/if}
                  <span class="road-votes tabular" title="{fb.voteCount} votes"><Icon name="vote" size={11} /> {fb.voteCount}</span>
                </div>

                <a class="road-title" href="#/feedback/{fb.id}">{fb.title}</a>

                {#if m}
                  <p class="road-project"><Icon name="projects" size={11} /> {m.project.name}</p>
                {/if}

                <div class="road-foot">
                  {#if fb.targetQuarter}
                    <span class="road-quarter"><Icon name="calendar" size={11} /> {fb.targetQuarter}</span>
                  {:else}
                    <span class="road-quarter road-quarter-empty">No quarter set</span>
                  {/if}
                  <span class="road-age">{timeAgo(fb.updatedAt)}</span>
                </div>

                <div class="road-move">
                  <label class="sr-only" for="move-{fb.id}">Move {fb.title} to status</label>
                  <select
                    id="move-{fb.id}"
                    data-testid="move-status"
                    aria-label={`Move ${fb.title} to status`}
                    value={fb.status}
                    disabled={!!pending[fb.id]}
                    onchange={(event) => move(fb, (event.currentTarget as HTMLSelectElement).value)}
                  >
                    {#each STATUS_ORDER as s (s)}
                      <option value={s}>{STATUS_META[s].label}</option>
                    {/each}
                  </select>
                  {#if pending[fb.id]}
                    <span class="spinner move-spinner" aria-hidden="true"></span>
                  {/if}
                </div>
              </article>
            {/each}

            {#if columns[status].length === 0}
              <p class="col-empty">Nothing at this stage yet.</p>
            {/if}
          </div>
        </section>
      {/each}
    </div>
    <p class="board-footnote">
      Cards are sorted by vote count (highest first). Use the stage menu on any card to move it — the change is saved
      immediately and reflected everywhere in the workspace.
    </p>
  {/if}
</section>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .board-count {
    font-size: 11.5px;
    color: var(--muted);
    padding-bottom: 3px;
  }
  .board-count strong {
    color: var(--ink);
  }

  .board {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }

  .col-skeleton {
    height: 320px;
    border-radius: 14px;
  }

  .board-col {
    background: rgba(253, 251, 246, 0.55);
    border: 1px solid var(--line);
    border-radius: 14px;
    overflow: hidden;
    min-width: 0;
  }

  .col-head {
    padding: 12px 14px 10px;
    border-bottom: 1px solid var(--line-2);
    background: rgba(253, 251, 246, 0.82);
    border-top: 3px solid #c9c1b1;
  }
  .col-new .col-head {
    border-top-color: #5e97b3;
  }
  .col-triage .col-head {
    border-top-color: #c39a3d;
  }
  .col-planned .col-head {
    border-top-color: #8a6eb0;
  }
  .col-in_progress .col-head {
    border-top-color: #3f9283;
  }
  .col-shipped .col-head {
    border-top-color: #5c9870;
  }
  .col-declined .col-head {
    border-top-color: #a7a093;
  }

  .col-title-row {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .col-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .status-dot-new {
    background: #5e97b3;
  }
  .status-dot-triage {
    background: #c39a3d;
  }
  .status-dot-planned {
    background: #8a6eb0;
  }
  .status-dot-in_progress {
    background: #3f9283;
  }
  .status-dot-shipped {
    background: #5c9870;
  }
  .status-dot-declined {
    background: #a7a093;
  }

  .col-title {
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
    line-height: 1.2;
  }

  .col-count {
    margin-left: auto;
    min-width: 24px;
    text-align: center;
    padding: 2px 7px;
    border-radius: 999px;
    background: #eee8da;
    border: 1px solid #e0d7c6;
    font-size: 11px;
    font-weight: 700;
    color: var(--ink-2);
  }

  .col-hint {
    margin-top: 3px;
    font-size: 10.5px;
    color: var(--muted);
  }

  .col-body {
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 76px;
  }

  .col-empty {
    text-align: center;
    padding: 18px 8px;
    font-size: 11.5px;
    color: var(--faint);
    font-style: italic;
  }

  .road-card {
    background: var(--card);
    border: 1px solid #e1d8c7;
    border-radius: 11px;
    padding: 10px 11px 9px;
    box-shadow: 0 8px 18px -18px rgba(33, 44, 33, 0.5);
    display: flex;
    flex-direction: column;
    gap: 6px;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }
  .road-card:hover {
    border-color: #c9b99f;
    box-shadow: 0 14px 24px -20px rgba(33, 44, 33, 0.55);
  }

  .road-top {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .road-top .badge {
    font-size: 9.5px;
    padding: 1px 6px;
  }

  .conf-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 9.5px;
    font-weight: 600;
    color: var(--muted);
    padding: 1px 2px;
    text-transform: capitalize;
  }
  .conf-pip {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #b9b2a3;
  }
  .conf-tag-high .conf-pip {
    background: #4f9468;
  }
  .conf-tag-medium .conf-pip {
    background: #c39a3d;
  }
  .conf-tag-low .conf-pip {
    background: #c0543f;
  }

  .road-votes {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    font-weight: 700;
    color: var(--ink-2);
  }

  .road-title {
    font-family: var(--font-display);
    font-size: 15.5px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.005em;
    color: var(--ink);
    text-decoration: none;
  }
  .road-title:hover {
    color: var(--coral-2);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .road-project {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 10.5px;
    color: var(--muted);
    line-height: 1.35;
  }

  .road-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 1px;
  }

  .road-quarter {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    font-weight: 600;
    color: #4b5d40;
    background: #eff2e7;
    border: 1px solid #dbe2d0;
    border-radius: 5px;
    padding: 1px 5px;
  }
  .road-quarter-empty {
    background: transparent;
    border-color: transparent;
    color: var(--faint);
    font-weight: 500;
    padding-left: 0;
  }
  .road-age {
    font-size: 9.5px;
    color: var(--faint);
    flex: none;
  }

  .road-move {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
    padding-top: 7px;
    border-top: 1px dashed #e6ddcd;
  }
  .road-move select {
    font-size: 11px;
    padding: 4px 24px 4px 8px;
    border-radius: 7px;
    background-color: #faf6ed;
    background-position: right 7px center;
    border-color: #e0d6c4;
    min-height: 28px;
  }
  .move-spinner {
    width: 12px;
    height: 12px;
    border-width: 1.6px;
    color: var(--muted);
  }

  .board-footnote {
    margin: 16px 2px 0;
    font-size: 10.5px;
    line-height: 1.55;
    color: var(--faint);
  }

  @media (max-width: 1180px) {
    .board {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 700px) {
    .board {
      grid-template-columns: 1fr;
    }
  }
</style>
