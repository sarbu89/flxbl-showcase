<script lang="ts">
  import { onMount } from 'svelte';
  import { getClient, session, workspaceName } from '../lib/session.svelte';
  import { errText } from '../lib/api';
  import {
    OPEN_STATUSES,
    STATUS_ORDER,
    STATUS_META,
    PRIORITY_ORDER,
    PRIORITY_META,
    timeAgo,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import type { Feedback, FeedbackStatus, FeedbackPriority } from '../flxbl/_generated';

  let { onnew }: { onnew: () => void } = $props();

  interface TopOpenItem {
    id: string;
    title: string;
    voteCount: number;
    status: FeedbackStatus;
    priority: FeedbackPriority;
    targetQuarter?: string | null;
    confidence?: string | null;
  }
  interface InsightData {
    openAggregate: { count: number; _sum: { voteCount: number | null } | null; _avg: { voteCount: number | null } | null };
    plannedAggregate: { count: number; _sum: { voteCount: number | null } | null };
    topOpen: TopOpenItem[];
  }

  const INSIGHT_QUERY = `
    query RelayDeskOverviewInsight {
      openAggregate: feedbacksAggregate(where: { OR: [{ status: new }, { status: triage }, { status: planned }, { status: in_progress }] }) {
        count
        _sum { voteCount }
        _avg { voteCount }
      }
      plannedAggregate: feedbacksAggregate(where: { status: planned }) {
        count
        _sum { voteCount }
      }
      topOpen: feedbacks(
        where: { OR: [{ status: new }, { status: triage }, { status: planned }, { status: in_progress }] }
        orderBy: [{ field: "voteCount", direction: DESC }]
        limit: 5
      ) {
        id
        title
        voteCount
        status
        priority
        targetQuarter
        confidence
      }
    }
  `;

  let feedback = $state<Feedback[]>([]);
  let insight = $state<InsightData | null>(null);
  let insightError = $state<string | null>(null);
  let error = $state<string | null>(null);
  let loading = $state(true);

  async function load() {
    loading = true;
    error = null;
    insightError = null;
    try {
      const db = getClient();
      const me = session.me;
      if (!me) return;
      const [restRes, gqlRes] = await Promise.all([
        db.feedbacks.findMany({ orderBy: 'updatedAt', orderDirection: 'DESC', limit: 200, includeCount: true }),
        db.graphql<InsightData>(me.tenantId, INSIGHT_QUERY).catch((e) => ({ data: undefined as InsightData | undefined, errors: [{ message: errText(e) }] })),
      ]);
      feedback = restRes.items ?? [];
      if (gqlRes.errors?.length) {
        insightError = gqlRes.errors[0]?.message ?? 'GraphQL insight unavailable.';
        insight = null;
      } else {
        insight = gqlRes.data ?? null;
      }
    } catch (e) {
      error = errText(e);
    } finally {
      loading = false;
    }
  }

  onMount(load);

  const openItems = $derived(feedback.filter((f) => OPEN_STATUSES.includes(f.status)));
  const shippedCount = $derived(feedback.filter((f) => f.status === 'shipped').length);
  const priorityCounts = $derived.by(() => {
    const m: Record<string, number> = {};
    for (const p of PRIORITY_ORDER) m[p] = 0;
    for (const f of feedback) m[f.priority] = (m[f.priority] ?? 0) + 1;
    return m;
  });
  const statusCounts = $derived.by(() => {
    const m: Record<string, number> = {};
    for (const s of STATUS_ORDER) m[s] = 0;
    for (const f of feedback) m[f.status] = (m[f.status] ?? 0) + 1;
    return m;
  });
  const maxStatus = $derived(Math.max(1, ...STATUS_ORDER.map((s) => statusCounts[s] ?? 0)));
  const maxPriority = $derived(Math.max(1, ...PRIORITY_ORDER.map((p) => priorityCounts[p] ?? 0)));
  const recent = $derived(
    [...feedback].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 6),
  );
  const needsAttention = $derived(openItems.filter((f) => f.priority === 'urgent' || f.priority === 'high').length);
  const openVotes = $derived(openItems.reduce((sum, f) => sum + (Number(f.voteCount) || 0), 0));

  const avgOpenVotes = $derived.by(() => {
    const avg = insight?.openAggregate?._avg?.voteCount;
    if (typeof avg !== 'number') return '—';
    return avg.toFixed(1);
  });
  const topVotes = $derived((insight?.topOpen ?? []).reduce((sum, f) => sum + (Number(f.voteCount) || 0), 0));
  const topShare = $derived.by(() => {
    const total = insight?.openAggregate?._sum?.voteCount ?? 0;
    if (!total) return 0;
    return Math.round((topVotes / total) * 100);
  });

  function barPct(count: number, max: number): string {
    return `${Math.max(4, Math.round((count / max) * 100))}%`;
  }
</script>

<section class="page">
  <header class="page-head">
    <div>
      <p class="eyebrow"><Icon name="sparkle" size={12} /> Workspace overview</p>
      <h1 class="page-title">{workspaceName()}’s client signal</h1>
      <p class="page-sub">
        Everything clients and their projects are telling you, in one place — what is landing, what is loud, and what
        needs a decision next.
      </p>
    </div>
    <div class="head-actions">
      <a class="btn btn-ghost" href="#/roadmap"><Icon name="roadmap" size={15} /> Open roadmap</a>
      <button class="btn btn-accent" type="button" onclick={onnew} data-testid="overview-new-feedback">
        <Icon name="plus" size={15} /> New feedback
      </button>
    </div>
  </header>

  {#if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load the overview.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={load}>Retry</button>
    </div>
  {/if}

  {#if loading}
    <div class="stat-grid" aria-hidden="true">
      {#each Array(4) as _, i (i)}
        <div class="skeleton stat-skeleton"></div>
      {/each}
    </div>
    <div class="dash-grid" aria-hidden="true">
      <div class="skeleton card-skeleton"></div>
      <div class="skeleton card-skeleton"></div>
    </div>
    <p class="sr-only" role="status">Loading workspace overview…</p>
  {:else if !error && feedback.length === 0}
    <div class="empty-state">
      <div class="empty-icon"><Icon name="inbox" size={22} /></div>
      <h3>Your desk is clear</h3>
      <p>No feedback has been captured in this workspace yet. Start by recording the first client request.</p>
      <button class="btn btn-accent" type="button" onclick={onnew}><Icon name="plus" size={15} /> Capture the first feedback</button>
    </div>
  {:else if !error}
    <div class="stat-grid fade-up">
      <article class="stat-card stat-open">
        <div class="stat-top"><span class="stat-label">Open items</span><span class="stat-icon"><Icon name="inbox" size={16} /></span></div>
        <div class="stat-value tabular">{openItems.length}</div>
        <div class="stat-foot">Across {feedback.length} total feedback items</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </article>
      <article class="stat-card stat-attention">
        <div class="stat-top"><span class="stat-label">Needs attention</span><span class="stat-icon"><Icon name="flag" size={16} /></span></div>
        <div class="stat-value tabular">{needsAttention}</div>
        <div class="stat-foot">Open items at high or urgent priority</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </article>
      <article class="stat-card stat-votes">
        <div class="stat-top"><span class="stat-label">Votes on open items</span><span class="stat-icon"><Icon name="vote" size={16} /></span></div>
        <div class="stat-value tabular">{openVotes}</div>
        <div class="stat-foot">Stakeholder demand behind open work</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </article>
      <article class="stat-card stat-shipped">
        <div class="stat-top"><span class="stat-label">Shipped</span><span class="stat-icon"><Icon name="check" size={16} /></span></div>
        <div class="stat-value tabular">{shippedCount}</div>
        <div class="stat-foot">Delivered and closed the loop</div>
        <span class="stat-rule" aria-hidden="true"></span>
      </article>
    </div>

    <div class="dash-grid">
      <section class="card insight-card fade-up" aria-labelledby="insight-title">
        <header class="insight-head">
          <div>
            <p class="card-kicker"><Icon name="sparkle" size={13} /> GraphQL insight</p>
            <h2 class="card-title" id="insight-title">What the votes are saying</h2>
          </div>
          <span class="chip chip-outline graphql-chip">client.graphql(tenantId)</span>
        </header>

        {#if insightError}
          <div class="error-banner insight-error" role="alert">
            <Icon name="info" size={16} />
            <span><strong>GraphQL insight failed.</strong> {insightError}</span>
            <button class="btn btn-sm btn-ghost" type="button" onclick={load}>Retry</button>
          </div>
        {:else if insight}
          <div class="insight-figures">
            <div class="figure">
              <strong class="tabular">{insight.openAggregate.count}</strong>
              <span>open items</span>
            </div>
            <div class="figure">
              <strong class="tabular">{insight.openAggregate._sum?.voteCount ?? 0}</strong>
              <span>votes behind them</span>
            </div>
            <div class="figure">
              <strong class="tabular">{avgOpenVotes}</strong>
              <span>avg votes per item</span>
            </div>
          </div>
          <p class="insight-line">
            {insight.openAggregate.count} open items carry {insight.openAggregate._sum?.voteCount ?? 0} votes. The top
            {insight.topOpen.length} below account for <strong>{topShare}%</strong> of that demand — start there.
            {#if insight.plannedAggregate.count > 0}
              {insight.plannedAggregate.count} planned items already hold {insight.plannedAggregate._sum?.voteCount ?? 0} votes.
            {/if}
          </p>
          <ol class="top-list">
            {#each insight.topOpen as item, i (item.id)}
              <li class="top-row">
                <span class="rank" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <a class="top-title" href="#/feedback/{item.id}">{item.title}</a>
                <span class="badge badge-status status-{item.status}">{STATUS_META[item.status].label}</span>
                <span class="top-priority priority-text-{item.priority}">{PRIORITY_META[item.priority].label}</span>
                <span class="top-votes tabular"><Icon name="vote" size={12} /> {item.voteCount}</span>
              </li>
            {/each}
          </ol>
          <p class="insight-source">
            Ranked and aggregated on the FLXBL GraphQL endpoint with a filtered, ordered <code>feedbacks</code> query and
            <code>feedbacksAggregate</code>.
          </p>
        {:else}
          <div class="loading-block"><span class="spinner"></span> Asking GraphQL…</div>
        {/if}
      </section>

      <section class="card card-pad pipeline-card fade-up" aria-labelledby="pipeline-title">
        <p class="card-kicker">Pipeline</p>
        <h2 class="card-title" id="pipeline-title">Feedback by status</h2>
        <ul class="bar-list">
          {#each STATUS_ORDER as s (s)}
            <li>
              <a class="bar-row" href="#/feedback?status={s}" title="View {STATUS_META[s].label} feedback">
                <span class="bar-label"><span class="dot status-dot-{s}" aria-hidden="true"></span>{STATUS_META[s].label}</span>
                <span class="bar-track" aria-hidden="true"><span class="bar-fill bar-fill-{s}" style="width: {barPct(statusCounts[s] ?? 0, maxStatus)}"></span></span>
                <span class="bar-count tabular">{statusCounts[s] ?? 0}</span>
              </a>
            </li>
          {/each}
        </ul>
        <p class="card-note">Each column on the roadmap maps to one of these stages. Click a stage to see its items.</p>
      </section>

      <section class="card card-pad mix-card fade-up" aria-labelledby="mix-title">
        <p class="card-kicker">Triage lens</p>
        <h2 class="card-title" id="mix-title">Priority mix</h2>
        <ul class="bar-list">
          {#each PRIORITY_ORDER as p (p)}
            <li>
              <div class="bar-row bar-row-static">
                <span class="bar-label"><span class="dot priority-dot-{p}" aria-hidden="true"></span>{PRIORITY_META[p].label}</span>
                <span class="bar-track" aria-hidden="true"><span class="bar-fill pbar-fill-{p}" style="width: {barPct(priorityCounts[p] ?? 0, maxPriority)}"></span></span>
                <span class="bar-count tabular">{priorityCounts[p] ?? 0}</span>
              </div>
            </li>
          {/each}
        </ul>
        <div class="mix-foot">
          <span class="mix-strong">{needsAttention}</span>
          <span>of your {openItems.length} open items are high or urgent. Triage the rest before the next client review.</span>
        </div>
      </section>

      <section class="card card-pad activity-card fade-up" aria-labelledby="activity-title">
        <div class="activity-head">
          <div>
            <p class="card-kicker">Latest movement</p>
            <h2 class="card-title" id="activity-title">Recent activity</h2>
          </div>
          <a class="link small-link" href="#/feedback">All feedback <Icon name="arrowRight" size={13} /></a>
        </div>
        <ul class="activity-list">
          {#each recent as f (f.id)}
            <li class="activity-row">
              <span class="activity-dot status-dot-{f.status}" aria-hidden="true"></span>
              <div class="activity-main">
                <a href="#/feedback/{f.id}" class="activity-title">{f.title}</a>
                <div class="activity-meta">
                  <span class="badge badge-status status-{f.status}">{STATUS_META[f.status].label}</span>
                  <span class="badge badge-priority priority-{f.priority}">{PRIORITY_META[f.priority].label}</span>
                  <span>Updated {timeAgo(f.updatedAt)}</span>
                </div>
              </div>
              <span class="activity-votes tabular"><Icon name="vote" size={12} /> {f.voteCount}</span>
            </li>
          {/each}
        </ul>
        <p class="card-note">Most recently updated feedback first. Open an item to read the thread or change its stage.</p>
      </section>
    </div>
  {/if}
</section>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .stat-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
    margin-bottom: 16px;
  }

  .stat-card {
    position: relative;
    overflow: hidden;
    padding: 16px 18px 14px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow-card);
  }

  .stat-skeleton {
    height: 122px;
  }

  .stat-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .stat-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .stat-icon {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    background: #f0e9dc;
    color: var(--ink-2);
  }

  .stat-value {
    margin: 6px 0 2px;
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 38px;
    line-height: 1.05;
    letter-spacing: -0.02em;
    color: var(--ink);
  }

  .stat-foot {
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.35;
  }

  .stat-rule {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: #d8cdb9;
  }
  .stat-open .stat-rule {
    background: #4a86a2;
  }
  .stat-attention .stat-rule {
    background: var(--coral);
  }
  .stat-votes .stat-rule {
    background: #b98a2d;
  }
  .stat-shipped .stat-rule {
    background: #4a8862;
  }
  .stat-attention .stat-icon {
    background: #f8e3d8;
    color: var(--coral-2);
  }
  .stat-shipped .stat-icon {
    background: #deeee1;
    color: #2c5e3d;
  }

  .dash-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.82fr);
    gap: 16px;
    align-items: start;
  }

  .insight-card {
    padding: 20px 22px 18px;
  }

  .insight-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
    flex-wrap: wrap;
  }

  .graphql-chip {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    font-weight: 500;
    background: #f5efe3;
    color: #5d5141;
    padding: 4px 8px;
  }

  .insight-figures {
    display: flex;
    gap: 0;
    border: 1px solid var(--line-2);
    border-radius: 11px;
    background: #faf6ed;
    margin-bottom: 13px;
  }

  .figure {
    flex: 1;
    padding: 11px 14px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    border-right: 1px solid var(--line-2);
  }
  .figure:last-child {
    border-right: 0;
  }
  .figure strong {
    font-family: var(--font-display);
    font-size: 25px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--ink);
  }
  .figure span {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .insight-line {
    font-size: 13px;
    line-height: 1.55;
    color: var(--ink-2);
    margin-bottom: 12px;
  }
  .insight-line strong {
    color: var(--coral-2);
  }

  .top-list {
    list-style: none;
    margin: 0 0 12px;
    padding: 0;
    border-top: 1px solid var(--line-2);
  }

  .top-row {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px 0;
    border-bottom: 1px solid var(--line-2);
    font-size: 12.5px;
  }

  .rank {
    font-family: var(--font-display);
    font-style: italic;
    font-size: 12px;
    color: #a3927a;
    width: 20px;
    flex: none;
  }

  .top-title {
    flex: 1;
    min-width: 0;
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
    line-height: 1.35;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .top-title:hover {
    color: var(--coral-2);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .top-priority {
    flex: none;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .priority-text-urgent {
    color: #9f2a1d;
  }
  .priority-text-high {
    color: #a24c1c;
  }
  .priority-text-medium {
    color: #7e5c12;
  }
  .priority-text-low {
    color: #5a6a75;
  }

  .top-votes {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 34px;
    justify-content: flex-end;
    font-weight: 700;
    color: var(--ink-2);
    font-size: 12px;
  }

  .insight-source {
    font-size: 10.5px;
    line-height: 1.5;
    color: var(--faint);
  }
  .insight-source code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    background: #f1ebde;
    padding: 1px 4px;
    border-radius: 4px;
  }

  .insight-error {
    margin-bottom: 0;
  }

  .bar-list {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .bar-row {
    display: grid;
    grid-template-columns: 112px 1fr 28px;
    align-items: center;
    gap: 9px;
    padding: 6px 4px;
    border-radius: 7px;
    text-decoration: none;
    color: var(--ink-2);
    font-size: 12px;
  }
  a.bar-row:hover {
    background: #f4eee2;
  }
  .bar-row-static {
    cursor: default;
  }
  .bar-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .bar-track {
    height: 7px;
    border-radius: 99px;
    background: #ece6d8;
    overflow: hidden;
  }
  .bar-fill {
    display: block;
    height: 100%;
    border-radius: 99px;
    background: #a5a094;
  }
  .bar-fill-new {
    background: #5e97b3;
  }
  .bar-fill-triage {
    background: #c39a3d;
  }
  .bar-fill-planned {
    background: #8a6eb0;
  }
  .bar-fill-in_progress {
    background: #3f9283;
  }
  .bar-fill-shipped {
    background: #5c9870;
  }
  .bar-fill-declined {
    background: #a7a093;
  }
  .pbar-fill-urgent {
    background: #c0543f;
  }
  .pbar-fill-high {
    background: #cf7a4b;
  }
  .pbar-fill-medium {
    background: #c9a54b;
  }
  .pbar-fill-low {
    background: #7c97a8;
  }
  .bar-count {
    text-align: right;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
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
  .priority-dot-urgent {
    background: #c0543f;
  }
  .priority-dot-high {
    background: #cf7a4b;
  }
  .priority-dot-medium {
    background: #c9a54b;
  }
  .priority-dot-low {
    background: #7c97a8;
  }

  .card-note {
    margin-top: 12px;
    font-size: 10.5px;
    line-height: 1.5;
    color: var(--faint);
  }

  .mix-foot {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-top: 13px;
    padding-top: 11px;
    border-top: 1px solid var(--line-2);
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--muted);
  }
  .mix-strong {
    font-family: var(--font-display);
    font-size: 22px;
    font-weight: 600;
    color: var(--coral-2);
    line-height: 1;
  }

  .activity-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 8px;
  }
  .small-link {
    font-size: 11.5px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
    padding-top: 3px;
  }

  .activity-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .activity-row {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 9px 0;
    border-bottom: 1px solid var(--line-2);
  }
  .activity-row:last-child {
    border-bottom: 0;
  }

  .activity-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
    margin-top: 5px;
  }

  .activity-main {
    flex: 1;
    min-width: 0;
  }

  .activity-title {
    display: block;
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.35;
    color: var(--ink);
    text-decoration: none;
    margin-bottom: 4px;
  }
  .activity-title:hover {
    color: var(--coral-2);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .activity-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 10.5px;
    color: var(--muted);
  }
  .activity-meta .badge {
    font-size: 9.5px;
    padding: 1px 6px;
  }

  .activity-votes {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    padding-top: 2px;
  }

  .card-skeleton {
    height: 300px;
  }

  @media (max-width: 1180px) {
    .stat-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .dash-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 620px) {
    .stat-grid {
      grid-template-columns: 1fr;
    }
    .bar-row {
      grid-template-columns: 100px 1fr 24px;
    }
  }
</style>
