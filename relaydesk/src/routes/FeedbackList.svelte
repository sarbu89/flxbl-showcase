<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { getClient, session } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import { downloadCsv, toCsv } from '../lib/csv';
  import { loadStructure, type ProjectWithFeedbackIds, type WorkspaceStructure } from '../lib/structure';
  import {
    STATUS_ORDER,
    STATUS_META,
    PRIORITY_ORDER,
    PRIORITY_META,
    SORT_OPTIONS,
    sortSpec,
    IMPACT_META,
    SOURCE_META,
    CONFIDENCE_META,
    timeAgo,
    truncate,
    plural,
    type SortKey,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import type { Feedback, FeedbackPriority, FeedbackStatus, Project, Client } from '../flxbl/_generated';

  let {
    initialProject = '',
    initialStatus = '',
    initialPriority = '',
    initialSearch = '',
    onnew,
  }: {
    initialProject?: string;
    initialStatus?: string;
    initialPriority?: string;
    initialSearch?: string;
    onnew: () => void;
  } = $props();

  const PAGE_SIZE = 6;

  let searchInput = $state(untrack(() => initialSearch));
  let priority = $state(untrack(() => initialPriority));
  let status = $state(untrack(() => initialStatus));
  let projectId = $state(untrack(() => initialProject));
  let sortKey = $state<SortKey>('votes');

  let projects = $state<ProjectWithFeedbackIds[]>([]);
  let feedbackProject = $state<WorkspaceStructure['feedbackProject']>({});
  let items = $state<Feedback[]>([]);
  let pageInfo = $state<{ hasNextPage: boolean; endCursor: string | null }>({ hasNextPage: false, endCursor: null });
  let totalCount = $state<number | null>(null);
  let loading = $state(true);
  let loadingMore = $state(false);
  let exporting = $state(false);
  let error = $state<string | null>(null);
  let votingIds = $state<Record<string, boolean>>({});
  let requestSeq = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let searchFocused = $state(false);

  const filtersActive = $derived(
    searchInput.trim() !== '' || priority !== '' || status !== '' || projectId !== '' || sortKey !== 'votes',
  );
  const searchActive = $derived(searchInput.trim() !== '');

  onDestroy(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });

  onMount(async () => {
    const db = getClient();
    const me = session.me;
    if (!me) return;
    try {
      const structure = await loadStructure(db, me.tenantId);
      projects = structure.projects;
      feedbackProject = structure.feedbackProject;
    } catch {
      /* structure is enriching UI only — the feedback list still loads */
    }
    // If a deep-linked project filter no longer exists, drop it.
    if (projectId && projects.length > 0 && !projects.some((p) => p.id === projectId)) projectId = '';
    await loadFirst();
  });

  /** Resolve the REST where clause; null means "the project filter matches nothing". */
  async function resolveWhere(): Promise<Record<string, unknown> | null> {
    const where: Record<string, unknown> = {};
    if (priority) where.priority = priority;
    if (status) where.status = status;
    if (projectId) {
      let ids: string[] = projects.find((p) => p.id === projectId)?.feedbackIds ?? [];
      if (ids.length === 0) {
        try {
          const rel = await getClient().projects.relationships(projectId).hasFeedback.list({ direction: 'out', limit: 200 });
          ids = rel.items.map((f) => f.id);
        } catch {
          ids = [];
        }
      }
      if (ids.length === 0) return null;
      where.id = { $in: ids };
    }
    return where;
  }

  async function loadFirst() {
    const seq = ++requestSeq;
    loading = true;
    loadingMore = false;
    error = null;
    try {
      const db = getClient();
      const where = await resolveWhere();
      if (seq !== requestSeq) return;
      if (where === null) {
        items = [];
        pageInfo = { hasNextPage: false, endCursor: null };
        totalCount = 0;
        return;
      }
      const spec = sortSpec(sortKey);
      const q = searchInput.trim() || undefined;
      const res = await db.feedbacks.findMany({
        where,
        search: q,
        first: PAGE_SIZE,
        orderBy: spec.orderBy,
        orderDirection: spec.direction,
      });
      if (seq !== requestSeq) return;
      items = (res.edges ?? []).map((e) => e.node);
      pageInfo = { hasNextPage: !!res.pageInfo?.hasNextPage, endCursor: res.pageInfo?.endCursor ?? null };
      if (q) {
        totalCount = null;
      } else {
        try {
          const c = await db.feedbacks.count(where);
          if (seq === requestSeq) totalCount = c;
        } catch {
          totalCount = null;
        }
      }
    } catch (e) {
      if (seq === requestSeq) {
        error = errText(e);
        items = [];
        pageInfo = { hasNextPage: false, endCursor: null };
      }
    } finally {
      if (seq === requestSeq) loading = false;
    }
  }

  async function loadMore() {
    if (loading || loadingMore || !pageInfo.hasNextPage || !pageInfo.endCursor) return;
    const seq = requestSeq;
    const cursor = pageInfo.endCursor;
    loadingMore = true;
    error = null;
    try {
      const db = getClient();
      const where = await resolveWhere();
      if (seq !== requestSeq) return;
      if (where === null) return;
      const spec = sortSpec(sortKey);
      const q = searchInput.trim() || undefined;
      const res = await db.feedbacks.findMany({
        where,
        search: q,
        first: PAGE_SIZE,
        after: cursor,
        orderBy: spec.orderBy,
        orderDirection: spec.direction,
      });
      if (seq !== requestSeq) return;
      const seen = new Set(items.map((i) => i.id));
      const next = (res.edges ?? []).map((e) => e.node).filter((n) => !seen.has(n.id));
      items = [...items, ...next];
      pageInfo = { hasNextPage: !!res.pageInfo?.hasNextPage, endCursor: res.pageInfo?.endCursor ?? null };
    } catch (e) {
      if (seq === requestSeq) error = errText(e);
    } finally {
      if (seq === requestSeq) loadingMore = false;
    }
  }

  function scheduleSearch() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void loadFirst(), 320);
  }

  function onSearchInput(event: Event) {
    searchInput = (event.currentTarget as HTMLInputElement).value;
    scheduleSearch();
  }

  function clearSearch() {
    if (searchTimer) clearTimeout(searchTimer);
    searchInput = '';
    void loadFirst();
  }

  function clearFilters() {
    if (searchTimer) clearTimeout(searchTimer);
    searchInput = '';
    priority = '';
    status = '';
    projectId = '';
    sortKey = 'votes';
    void loadFirst();
  }

  function applyPriority(event: Event) {
    priority = (event.currentTarget as HTMLSelectElement).value;
    void loadFirst();
  }
  function applyStatus(event: Event) {
    status = (event.currentTarget as HTMLSelectElement).value;
    void loadFirst();
  }
  function applyProject(event: Event) {
    projectId = (event.currentTarget as HTMLSelectElement).value;
    void loadFirst();
  }
  function applySort(event: Event) {
    sortKey = (event.currentTarget as HTMLSelectElement).value as SortKey;
    void loadFirst();
  }

  function filterByProject(id: string) {
    projectId = id;
    void loadFirst();
  }

  function metaFor(id: string): { project: Project; client: Client | null } | null {
    return feedbackProject[id] ?? null;
  }

  async function vote(f: Feedback) {
    if (votingIds[f.id]) return;
    votingIds = { ...votingIds, [f.id]: true };
    try {
      const updated = await getClient().feedbacks.update(f.id, { voteCount: (Number(f.voteCount) || 0) + 1 });
      items = items.map((i) => (i.id === f.id ? { ...i, voteCount: updated.voteCount, updatedAt: updated.updatedAt } : i));
      toast(`Vote added — “${updated.title}” now has ${updated.voteCount} votes.`);
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      const next = { ...votingIds };
      delete next[f.id];
      votingIds = next;
    }
  }

  async function exportCsv() {
    if (exporting) return;
    exporting = true;
    try {
      const db = getClient();
      const where = await resolveWhere();
      const spec = sortSpec(sortKey);
      const q = searchInput.trim() || undefined;
      let rowsOut: Feedback[] = [];
      if (where !== null) {
        const res = await db.feedbacks.findMany({
          where: where as never,
          search: q,
          limit: 500,
          orderBy: spec.orderBy,
          orderDirection: spec.direction,
        });
        rowsOut = res.items ?? [];
      }
      const rows: unknown[][] = [
        ['id', 'title', 'status', 'priority', 'impact', 'source', 'votes', 'targetQuarter', 'confidence', 'project', 'client', 'detail', 'createdAt', 'updatedAt'],
      ];
      for (const f of rowsOut) {
        const m = metaFor(f.id);
        rows.push([
          f.id,
          f.title,
          f.status,
          f.priority,
          f.impact,
          f.source,
          f.voteCount,
          f.targetQuarter ?? '',
          f.confidence ?? '',
          m?.project.name ?? '',
          m?.client?.name ?? '',
          f.detail ?? '',
          f.createdAt,
          f.updatedAt,
        ]);
      }
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(`relaydesk-feedback-${stamp}.csv`, toCsv(rows));
      toast(`Exported ${rowsOut.length} ${plural(rowsOut.length, 'feedback item')} to CSV.`);
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      exporting = false;
    }
  }
</script>

<section class="page">
  <header class="page-head">
    <div>
      <p class="eyebrow"><Icon name="feedback" size={12} /> Feedback inbox</p>
      <h1 class="page-title">Every signal, in one list</h1>
      <p class="page-sub">
        Search across headlines and details, filter by priority, project or stage, and sort by what matters. Loads in
        pages straight from FLXBL cursor pagination.
      </p>
    </div>
    <div class="head-actions">
      <button class="btn btn-ghost" type="button" onclick={exportCsv} disabled={exporting || loading} data-testid="export-csv">
        {#if exporting}<span class="spinner" aria-hidden="true"></span> Exporting…{:else}<Icon name="download" size={15} /> Export CSV{/if}
      </button>
      <button class="btn btn-accent" type="button" onclick={onnew} data-testid="list-new-feedback">
        <Icon name="plus" size={15} /> New feedback
      </button>
    </div>
  </header>

  <div class="toolbar" role="search" aria-label="Filter feedback">
    <div class="field field-search">
      <label for="fb-search">Search feedback</label>
      <div class="search-wrap">
        <span class="search-icon" aria-hidden="true"><Icon name="search" size={15} /></span>
        <input
          id="fb-search"
          data-testid="feedback-search"
          type="search"
          placeholder="Search titles and details…"
          value={searchInput}
          oninput={onSearchInput}
          onfocus={() => (searchFocused = true)}
          onblur={() => (searchFocused = false)}
          autocomplete="off"
        />
      </div>
    </div>

    <div class="field">
      <label for="fb-filter-priority">Priority</label>
      <select id="fb-filter-priority" data-testid="filter-priority" value={priority} onchange={applyPriority}>
        <option value="">All priorities</option>
        {#each PRIORITY_ORDER as p (p)}
          <option value={p}>{PRIORITY_META[p].label}</option>
        {/each}
      </select>
    </div>

    <div class="field">
      <label for="fb-filter-project">Project</label>
      <select id="fb-filter-project" data-testid="filter-project" value={projectId} onchange={applyProject}>
        <option value="">All projects</option>
        {#each projects as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </div>

    <div class="field">
      <label for="fb-filter-status">Status</label>
      <select id="fb-filter-status" data-testid="filter-status" value={status} onchange={applyStatus}>
        <option value="">All statuses</option>
        {#each STATUS_ORDER as s (s)}
          <option value={s}>{STATUS_META[s].label}</option>
        {/each}
      </select>
    </div>

    <div class="field">
      <label for="fb-filter-sort">Sort by</label>
      <select id="fb-filter-sort" data-testid="filter-sort" value={sortKey} onchange={applySort}>
        {#each SORT_OPTIONS as o (o.key)}
          <option value={o.key}>{o.label}</option>
        {/each}
      </select>
    </div>

    {#if filtersActive}
      <button class="toolbar-clear" type="button" onclick={clearFilters} data-testid="clear-filters">Clear filters</button>
    {/if}
  </div>

  <div class="result-line" aria-live="polite">
    <span>
      {#if loading}
        Loading feedback…
      {:else if error}
        Could not load feedback
      {:else}
        Showing <strong class="tabular">{items.length}</strong>
        {#if totalCount !== null}of <strong class="tabular">{totalCount}</strong>{/if}
        {plural(totalCount ?? items.length, 'feedback item')}
        {#if searchActive} matching “{searchInput.trim()}”{/if}
        {#if filtersActive && !searchActive}· filtered{/if}
      {/if}
    </span>
    <span class="result-sort">{#if !loading && !error}{sortSpec(sortKey).label}{/if}</span>
  </div>

  {#if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load feedback.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={loadFirst}>Retry</button>
    </div>
  {/if}

  {#if loading}
    <div class="fb-list" aria-hidden="true">
      {#each Array(3) as _, i (i)}
        <div class="skeleton fb-skeleton"></div>
      {/each}
    </div>
    <p class="sr-only" role="status">Loading feedback…</p>
  {:else if !error && items.length === 0}
    <div class="empty-state" data-testid="feedback-empty">
      <div class="empty-icon"><Icon name="inbox" size={22} /></div>
      {#if filtersActive}
        <h3>No feedback matches these filters</h3>
        <p>Try a different priority, project or stage — or clear the filters to see the whole inbox.</p>
        <button class="btn btn-ghost" type="button" onclick={clearFilters}>Clear filters</button>
      {:else}
        <h3>No feedback yet</h3>
        <p>Once you capture the first client request it will show up here, ready to triage, vote on and route.</p>
        <button class="btn btn-accent" type="button" onclick={onnew}><Icon name="plus" size={15} /> Capture feedback</button>
      {/if}
    </div>
  {:else if !error}
    <div class="fb-list fade-up">
      {#each items as f (f.id)}
        {@const m = metaFor(f.id)}
        <article class="card fb-card" data-testid="feedback-card" data-feedback-id={f.id}>
          <button
            class="vote-block"
            type="button"
            onclick={() => vote(f)}
            disabled={!!votingIds[f.id]}
            aria-label={`Vote for ${f.title} (${f.voteCount} votes)`}
            title="Add your vote"
          >
            <span class="vote-n">{f.voteCount}</span>
            <span class="vote-label">votes</span>
            <Icon name="vote" size={11} />
          </button>

          <div class="fb-main">
            <div class="fb-top">
              <a class="fb-title" href="#/feedback/{f.id}">{f.title}</a>
              <div class="fb-badges">
                <span class="badge badge-status status-{f.status}"><span class="dot" aria-hidden="true"></span>{STATUS_META[f.status].label}</span>
                <span class="badge badge-priority priority-{f.priority}">{PRIORITY_META[f.priority].label}</span>
              </div>
            </div>
            {#if f.detail}
              <p class="fb-detail">{truncate(f.detail, 190)}</p>
            {/if}
            <div class="fb-meta">
              {#if m}
                <button class="chip chip-btn" type="button" onclick={() => filterByProject(m.project.id)} title="Filter by this project">
                  <Icon name="projects" size={11} /> {m.project.name}
                </button>
                {#if m.client}
                  <span class="chip chip-client"><Icon name="clients" size={11} /> {m.client.name}</span>
                {/if}
              {/if}
              {#if f.targetQuarter}
                <span class="chip chip-quarter"><Icon name="calendar" size={11} /> {f.targetQuarter}</span>
              {/if}
              {#if f.confidence}
                <span class="badge badge-conf conf-{f.confidence}">{CONFIDENCE_META[f.confidence].label}</span>
              {/if}
              <span class="chip">{IMPACT_META[f.impact].label} impact</span>
              <span class="chip">{SOURCE_META[f.source].label} source</span>
              <span class="fb-updated">Updated {timeAgo(f.updatedAt)}</span>
            </div>
          </div>
        </article>
      {/each}
    </div>

    {#if pageInfo.hasNextPage}
      <div class="load-more-wrap">
        <button class="btn btn-primary btn-lg" type="button" onclick={loadMore} disabled={loadingMore} data-testid="load-more">
          {#if loadingMore}<span class="spinner" aria-hidden="true"></span> Loading next page…{:else}Load more feedback{/if}
        </button>
        <span class="load-hint">Cursor pagination · first {PAGE_SIZE} · after <code>endCursor</code></span>
      </div>
    {:else}
      <div class="end-note"><span class="end-line"></span> You’ve reached the end · {items.length} loaded <span class="end-line"></span></div>
    {/if}
  {/if}
</section>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .result-line strong {
    color: var(--ink);
    font-weight: 700;
  }
  .result-sort {
    flex: none;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--faint);
  }

  .fb-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .fb-skeleton {
    height: 122px;
  }

  .fb-card {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 14px 16px 14px 14px;
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }
  .fb-card:hover {
    border-color: #cec1a9;
    box-shadow: 0 18px 34px -26px rgba(33, 44, 33, 0.5);
  }

  .fb-card .vote-block {
    width: 56px;
    padding: 8px 4px 9px;
    margin-top: 1px;
  }

  .fb-main {
    flex: 1;
    min-width: 0;
  }

  .fb-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 5px;
  }

  .fb-title {
    font-family: var(--font-display);
    font-size: 18.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.25;
    color: var(--ink);
    text-decoration: none;
    flex: 1 1 300px;
    min-width: 0;
  }
  .fb-title:hover {
    color: var(--coral-2);
  }

  .fb-badges {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    flex: none;
  }

  .fb-detail {
    margin: 0 0 9px;
    font-size: 12.5px;
    line-height: 1.5;
    color: #56655d;
    max-width: 820px;
  }

  .fb-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .chip-btn {
    border: 1px solid #e0d7c6;
    background: #f5f0e4;
    cursor: pointer;
    font-family: inherit;
    transition:
      border-color 0.15s ease,
      background 0.15s ease;
  }
  .chip-btn:hover {
    border-color: #c5b79e;
    background: #f1e9d8;
  }
  .chip-client {
    background: #f7f2e7;
    border: 1px solid #e5dccb;
    color: #5e675f;
    font-weight: 500;
  }
  .chip-quarter {
    background: #eef2e7;
    border: 1px solid #d6dfca;
    color: #42583a;
  }
  .fb-updated {
    margin-left: 2px;
    font-size: 10.5px;
    color: var(--faint);
  }

  .load-more-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 22px 0 6px;
  }
  .load-hint {
    font-size: 10.5px;
    color: var(--faint);
    letter-spacing: 0.01em;
  }
  .load-hint code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    background: #ebe4d5;
    border-radius: 4px;
    padding: 1px 4px;
  }

  .end-note {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 20px auto 0;
    max-width: 460px;
    font-size: 10.5px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--faint);
    font-weight: 600;
    white-space: nowrap;
  }
  .end-line {
    flex: 1;
    height: 1px;
    background: var(--line);
  }

  @media (max-width: 760px) {
    .fb-card {
      gap: 10px;
      padding: 12px;
    }
    .fb-card .vote-block {
      width: 48px;
    }
    .fb-title {
      font-size: 17px;
    }
    .toolbar .field,
    .toolbar .field-search {
      flex: 1 1 140px;
    }
  }
</style>
