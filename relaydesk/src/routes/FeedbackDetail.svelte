<script lang="ts">
  import { onMount } from 'svelte';
  import { getClient, session } from '../lib/session.svelte';
  import { errText, isNotFound } from '../lib/api';
  import { toast } from '../lib/toast.svelte';
  import {
    STATUS_ORDER,
    STATUS_META,
    PRIORITY_META,
    IMPACT_META,
    SOURCE_META,
    CONFIDENCE_META,
    PROJECT_STATUS_META,
    displayNameFor,
    initials,
    formatDate,
    timeAgo,
  } from '../lib/domain';
  import Icon from '../components/Icon.svelte';
  import FeedbackFormModal from '../components/FeedbackFormModal.svelte';
  import type { Feedback, Comment, Project, Client } from '../flxbl/_generated';

  let { id }: { id: string } = $props();

  let feedback = $state<Feedback | null>(null);
  let project = $state<Project | null>(null);
  let client = $state<Client | null>(null);
  let comments = $state<Comment[]>([]);
  let loading = $state(true);
  let notFound = $state(false);
  let error = $state<string | null>(null);

  let voting = $state(false);
  let voted = $state(false);
  let moving = $state(false);
  let editOpen = $state(false);

  let commentAuthor = $state('');
  let commentBody = $state('');
  let commentInternal = $state(false);
  let commentError = $state<string | null>(null);
  let commentBusy = $state(false);

  async function load() {
    loading = true;
    notFound = false;
    error = null;
    try {
      const db = getClient();
      const fb = await db.feedbacks.findById(id);
      feedback = fb;
      if (!commentAuthor) commentAuthor = displayNameFor(session.me?.email);

      const rel = await db.feedbacks.relationships(id).hasComment.list({
        direction: 'out',
        limit: 100,
        orderBy: 'createdAt',
        orderDirection: 'ASC',
      });
      comments = rel.items;

      // Parent project + client come from the graph via direction:"in" relationship lists.
      try {
        const prel = await db.relationships('Feedback', id).list('HAS_FEEDBACK', { direction: 'in', limit: 5 });
        const rawP = prel.items[0] as unknown as { target?: Project } | undefined;
        const p = rawP?.target ?? (prel.items[0] as unknown as Project | undefined) ?? null;
        project = p ?? null;
        if (project) {
          const crel = await db.relationships('Project', project.id).list('HAS_PROJECT', { direction: 'in', limit: 5 });
          const rawC = crel.items[0] as unknown as { target?: Client } | undefined;
          client = rawC?.target ?? (crel.items[0] as unknown as Client | undefined) ?? null;
        }
      } catch {
        /* project/client context is optional enrichment */
      }
    } catch (e) {
      if (isNotFound(e)) notFound = true;
      else error = errText(e);
    } finally {
      loading = false;
    }
  }

  onMount(load);

  async function vote() {
    if (!feedback || voting || voted) return;
    voting = true;
    try {
      const next = (Number(feedback.voteCount) || 0) + 1;
      const updated = await getClient().feedbacks.update(id, { voteCount: next });
      feedback = updated;
      voted = true;
      toast(`Vote added — “${updated.title}” now has ${updated.voteCount} votes.`);
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      voting = false;
    }
  }

  async function moveStatus(next: string) {
    if (!feedback || moving || next === feedback.status) return;
    moving = true;
    const previous = feedback;
    feedback = { ...feedback, status: next as Feedback['status'] };
    try {
      const updated = await getClient().feedbacks.update(id, { status: next as Feedback['status'] });
      feedback = updated;
      toast(`Moved to ${STATUS_META[updated.status].label}.`);
    } catch (e) {
      feedback = previous;
      toast(errText(e), 'error');
    } finally {
      moving = false;
    }
  }

  async function addComment(event: SubmitEvent) {
    event.preventDefault();
    if (commentBusy) return;
    commentError = null;
    if (commentAuthor.trim().length < 2) {
      commentError = 'Add your name so the team knows who commented.';
      return;
    }
    if (commentBody.trim().length < 2) {
      commentError = 'Write a comment before posting.';
      return;
    }
    commentBusy = true;
    try {
      const db = getClient();
      const created = await db.comments.create({
        author: commentAuthor.trim(),
        body: commentBody.trim(),
        isInternal: commentInternal,
      });
      try {
        await db.feedbacks.relationships(id).hasComment.create(created.id);
      } catch {
        try {
          await db.comments.delete(created.id);
        } catch {
          /* best-effort rollback */
        }
        throw new Error('The comment could not be attached to this feedback, so it was rolled back. Please try again.');
      }
      comments = [...comments, created];
      commentBody = '';
      commentInternal = false;
      toast('Comment added.');
    } catch (e) {
      commentError = errText(e);
    } finally {
      commentBusy = false;
    }
  }
</script>

<section class="page detail-page">
  <a class="back-link" href="#/feedback"><Icon name="back" size={14} /> All feedback</a>

  {#if loading}
    <div class="loading-block"><span class="spinner spinner-lg" aria-hidden="true"></span> Loading feedback…</div>
  {:else if notFound}
    <div class="empty-state" data-testid="feedback-not-found">
      <div class="empty-icon"><Icon name="info" size={22} /></div>
      <h3>Feedback not found</h3>
      <p>
        This item does not exist in <strong>{session.me?.tenant?.name ?? 'this workspace'}</strong>. It may belong to
        another workspace, or it may have been removed.
      </p>
      <a class="btn btn-primary" href="#/feedback">Back to feedback</a>
    </div>
  {:else if error}
    <div class="error-banner" role="alert">
      <Icon name="info" size={16} />
      <span><strong>Could not load this feedback.</strong> {error}</span>
      <button class="btn btn-sm btn-ghost retry-btn" type="button" onclick={load}>Retry</button>
    </div>
  {:else if feedback}
    <header class="detail-head fade-up">
      <div class="detail-head-main">
        <div class="detail-badges">
          <span class="badge badge-status status-{feedback.status}"><span class="dot" aria-hidden="true"></span>{STATUS_META[feedback.status].label}</span>
          <span class="badge badge-priority priority-{feedback.priority}">{PRIORITY_META[feedback.priority].label} priority</span>
          <span class="badge badge-neutral">{IMPACT_META[feedback.impact].label} impact</span>
        </div>
        <h1 class="detail-title">{feedback.title}</h1>
        <div class="detail-meta">
          {#if project}
            <a class="chip chip-link" href="#/feedback?project={project.id}" title="See all feedback for this project">
              <Icon name="projects" size={12} /> {project.name}
            </a>
          {/if}
          {#if client}
            <span class="chip"><Icon name="clients" size={12} /> {client.name}</span>
          {/if}
          <span class="detail-date">Opened {formatDate(feedback.createdAt)} · updated {timeAgo(feedback.updatedAt)}</span>
        </div>
      </div>
      <div class="detail-actions">
        <button
          class="btn vote-btn"
          class:voted
          type="button"
          onclick={vote}
          disabled={voting || voted}
          data-testid="vote-button"
          aria-label={voted ? `Voted — ${feedback.voteCount} votes` : `Vote for this feedback — ${feedback.voteCount} votes`}
        >
          {#if voting}
            <span class="spinner" aria-hidden="true"></span> Voting…
          {:else if voted}
            <Icon name="check" size={16} /> Voted · {feedback.voteCount}
          {:else}
            <Icon name="vote" size={16} /> Vote · {feedback.voteCount}
          {/if}
        </button>
        <button class="btn btn-ghost" type="button" onclick={() => (editOpen = true)} data-testid="edit-feedback">
          <Icon name="edit" size={15} /> Edit feedback
        </button>
      </div>
    </header>

    <div class="detail-grid fade-up">
      <div class="detail-main">
        <section class="card card-pad detail-panel" aria-labelledby="ask-title">
          <p class="card-kicker">The ask</p>
          <h2 class="card-title" id="ask-title">What the client needs</h2>
          {#if feedback.detail}
            <p class="detail-body">{feedback.detail}</p>
          {:else}
            <p class="detail-body muted">No extra detail was added to this item yet. Use “Edit feedback” to add context.</p>
          {/if}
        </section>

        <section class="card card-pad comments-panel" aria-labelledby="comments-title">
          <div class="comments-head">
            <div>
              <p class="card-kicker">Conversation</p>
              <h2 class="card-title" id="comments-title">
                Comments <span class="count-pill">{comments.length}</span>
              </h2>
            </div>
            <span class="comments-note">Internal notes stay with the agency team.</span>
          </div>

          {#if comments.length === 0}
            <div class="comments-empty">
              <Icon name="feedback" size={18} />
              <p>No comments yet. Add the first note to start the thread on this feedback.</p>
            </div>
          {:else}
            <ul class="comment-list">
              {#each comments as c (c.id)}
                <li class="comment" class:internal={c.isInternal}>
                  <span class="avatar {c.isInternal ? 'avatar-dark' : ''}" aria-hidden="true">{initials(c.author)}</span>
                  <div class="comment-main">
                    <div class="comment-head">
                      <strong>{c.author}</strong>
                      {#if c.isInternal}
                        <span class="badge badge-neutral internal-badge">Internal note</span>
                      {/if}
                      <span class="comment-time">{timeAgo(c.createdAt)}</span>
                    </div>
                    <p class="comment-body">{c.body}</p>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}

          <form class="comment-form" onsubmit={addComment} novalidate>
            <h3 class="comment-form-title">Add a comment</h3>
            {#if commentError}
              <div class="error-banner comment-error" role="alert">
                <Icon name="info" size={15} />
                <span>{commentError}</span>
              </div>
            {/if}
            <div class="comment-form-top">
              <div class="field">
                <label for="comment-author">Your name</label>
                <input id="comment-author" data-testid="comment-author" type="text" bind:value={commentAuthor} placeholder="e.g. Maya Chen" />
              </div>
              <label class="checkbox-line internal-check">
                <input type="checkbox" data-testid="comment-internal" bind:checked={commentInternal} />
                <span>
                  <strong>Internal note</strong>
                  <span class="internal-hint">Only the agency team should see this — flag it for clients.</span>
                </span>
              </label>
            </div>
            <div class="field">
              <label for="comment-body">Comment</label>
              <textarea
                id="comment-body"
                data-testid="comment-body"
                rows="3"
                placeholder="Share context, a decision, or what happens next…"
                bind:value={commentBody}
              ></textarea>
            </div>
            <div class="comment-actions">
              <span class="comment-hint">Posted to this feedback via <code>HAS_COMMENT</code>.</span>
              <button class="btn btn-primary" type="submit" disabled={commentBusy} data-testid="comment-submit">
                {#if commentBusy}<span class="spinner" aria-hidden="true"></span> Posting…{:else}<Icon name="plus" size={15} /> Post comment{/if}
              </button>
            </div>
          </form>
        </section>
      </div>

      <aside class="detail-side">
        <section class="card card-pad side-panel" aria-labelledby="routing-title">
          <p class="card-kicker">Routing</p>
          <h2 class="card-title" id="routing-title">Status & triage</h2>

          <div class="field stage-field">
            <label for="detail-status">Stage</label>
            <select
              id="detail-status"
              data-testid="detail-status"
              value={feedback.status}
              onchange={(event) => moveStatus((event.currentTarget as HTMLSelectElement).value)}
              disabled={moving}
              aria-label="Move feedback to another stage"
            >
              {#each STATUS_ORDER as s (s)}
                <option value={s}>{STATUS_META[s].label}</option>
              {/each}
            </select>
            <p class="field-hint">
              {#if moving}Moving…{:else}Moving the stage saves immediately to FLXBL.{/if}
            </p>
          </div>

          <dl class="facts" data-testid="routing-facts">
            <div>
              <dt>Priority</dt>
              <dd><span class="badge badge-priority priority-{feedback.priority}">{PRIORITY_META[feedback.priority].label}</span></dd>
            </div>
            <div>
              <dt>Impact</dt>
              <dd>{IMPACT_META[feedback.impact].label}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{SOURCE_META[feedback.source].label}</dd>
            </div>
            <div>
              <dt>Votes</dt>
              <dd class="tabular">{feedback.voteCount}</dd>
            </div>
            <div>
              <dt>Target quarter <span class="v2-tag">v2</span></dt>
              <dd>
                {#if feedback.targetQuarter}
                  <span class="quarter-value"><Icon name="calendar" size={12} /> {feedback.targetQuarter}</span>
                {:else}
                  <span class="unset">Not set</span>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Confidence <span class="v2-tag">v2</span></dt>
              <dd>
                {#if feedback.confidence}
                  <span class="badge badge-conf conf-{feedback.confidence}">{CONFIDENCE_META[feedback.confidence].label}</span>
                {:else}
                  <span class="unset">Not set</span>
                {/if}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(feedback.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{timeAgo(feedback.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        {#if project}
          <section class="card card-pad side-panel" aria-labelledby="project-title">
            <p class="card-kicker">Where it lives</p>
            <h2 class="card-title" id="project-title">Project</h2>
            <a class="project-link" href="#/feedback?project={project.id}">
              <span>{project.name}</span>
              <Icon name="arrowRight" size={14} />
            </a>
            {#if project.summary}
              <p class="project-summary">{project.summary}</p>
            {/if}
            <dl class="facts" data-testid="project-facts">
              <div>
                <dt>Client</dt>
                <dd>{client?.name ?? '—'}</dd>
              </div>
              <div>
                <dt>Phase</dt>
                <dd><span class="badge badge-pstatus pstatus-{project.status}">{PROJECT_STATUS_META[project.status].label}</span></dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>{project.ownerName}</dd>
              </div>
              <div>
                <dt>Target launch</dt>
                <dd>{formatDate(project.targetDate)}</dd>
              </div>
            </dl>
            {#if client}
              <p class="client-contact">
                <span class="card-kicker contact-kicker">Client contact</span>
                <a href="mailto:{client.contactEmail}">{client.contactEmail}</a>
              </p>
            {/if}
          </section>
        {/if}
      </aside>
    </div>

    <FeedbackFormModal
      open={editOpen}
      mode="edit"
      feedback={feedback}
      onclose={() => (editOpen = false)}
      onsaved={(fb) => {
        feedback = fb;
      }}
    />
  {/if}
</section>

<style>
  .retry-btn {
    margin-left: auto;
    flex: none;
  }

  .detail-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 22px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }

  .detail-head-main {
    flex: 1 1 420px;
    min-width: 0;
  }

  .detail-badges {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }

  .detail-title {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: clamp(28px, 3.2vw, 40px);
    line-height: 1.1;
    letter-spacing: -0.02em;
    color: var(--ink);
    max-width: 850px;
    text-wrap: balance;
  }

  .detail-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 12px;
  }
  .chip-link {
    background: #f3eddf;
    border: 1px solid #e2d9c7;
    text-decoration: none;
    color: #445148;
  }
  .chip-link:hover {
    border-color: #c5b79e;
    background: #f1e9d8;
  }
  .detail-date {
    font-size: 11.5px;
    color: var(--faint);
    margin-left: 4px;
  }

  .detail-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
    padding-top: 2px;
    flex-wrap: wrap;
  }

  .vote-btn {
    background: #fffdf8;
    border: 1px solid #cfc2ab;
    color: var(--ink);
    padding: 9px 15px;
    font-size: 13px;
    border-radius: 10px;
    box-shadow: 0 8px 18px -16px rgba(33, 44, 33, 0.45);
  }
  .vote-btn:hover:not(:disabled) {
    border-color: #c48b67;
    background: #fbeee3;
    color: var(--coral-2);
  }
  .vote-btn.voted {
    background: #fbeee3;
    border-color: #d9a98c;
    color: var(--coral-2);
  }

  .detail-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 332px;
    gap: 16px;
    align-items: start;
  }

  .detail-main {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .detail-panel .card-title {
    margin-bottom: 10px;
  }

  .detail-body {
    font-size: 14px;
    line-height: 1.68;
    color: #34433b;
    white-space: pre-wrap;
    max-width: 760px;
  }

  .comments-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }

  .count-pill {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    margin-left: 4px;
    border-radius: 999px;
    background: #efe8da;
    border: 1px solid #e3d9c6;
    font-family: var(--font-body);
    font-size: 11px;
    font-weight: 700;
    color: var(--ink-2);
    vertical-align: middle;
  }

  .comments-note {
    font-size: 10.5px;
    color: var(--faint);
    max-width: 190px;
    text-align: right;
    line-height: 1.4;
    padding-top: 4px;
  }

  .comments-empty {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 10px 0 4px;
    padding: 13px 14px;
    border: 1px dashed #d6cbB7;
    border-radius: 10px;
    background: #faf6ed;
    color: var(--muted);
    font-size: 12.5px;
  }

  .comment-list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }

  .comment {
    display: flex;
    gap: 10px;
    padding: 13px 0;
    border-bottom: 1px solid var(--line-2);
  }
  .comment:last-child {
    border-bottom-color: transparent;
  }

  .comment .avatar {
    width: 32px;
    height: 32px;
    font-size: 10.5px;
    margin-top: 1px;
  }

  .comment-main {
    flex: 1;
    min-width: 0;
  }

  .comment-head {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
    margin-bottom: 3px;
  }
  .comment-head strong {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
  }
  .internal-badge {
    font-size: 9px;
    padding: 1px 6px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .comment-time {
    font-size: 10.5px;
    color: var(--faint);
  }
  .comment-body {
    font-size: 13px;
    line-height: 1.58;
    color: #3c4b43;
    white-space: pre-wrap;
  }

  .comment-form {
    margin-top: 16px;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: #faf6ed;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .comment-form-title {
    font-family: var(--font-display);
    font-size: 17px;
    font-weight: 600;
    color: var(--ink);
  }
  .comment-error {
    margin-bottom: 0;
  }
  .comment-form-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 14px;
    align-items: end;
  }
  .internal-check {
    padding-bottom: 8px;
  }
  .internal-check strong {
    display: block;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink-2);
  }
  .internal-hint {
    display: block;
    font-size: 10.5px;
    color: var(--muted);
    line-height: 1.4;
    margin-top: 1px;
  }
  .comment-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .comment-hint {
    font-size: 10.5px;
    color: var(--faint);
  }
  .comment-hint code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    background: #eee7d9;
    padding: 1px 4px;
    border-radius: 4px;
  }

  .detail-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .side-panel .card-title {
    margin-bottom: 12px;
  }

  .stage-field {
    padding-bottom: 13px;
    margin-bottom: 4px;
    border-bottom: 1px solid var(--line-2);
  }

  .facts {
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .facts > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 0;
    border-bottom: 1px solid var(--line-2);
    min-height: 36px;
  }
  .facts > div:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }
  .facts dt {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.035em;
    color: var(--muted);
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .facts dd {
    margin: 0;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--ink);
    text-align: right;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    min-width: 0;
    flex-wrap: wrap;
  }

  .v2-tag {
    display: inline-block;
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 0 4px;
    border-radius: 4px;
    background: #e9efe2;
    border: 1px solid #d3dfc9;
    color: #43603a;
    line-height: 1.5;
  }
  .unset {
    color: var(--faint);
    font-weight: 400;
    font-style: italic;
  }
  .quarter-value {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--ink);
  }

  .project-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 11px;
    margin-bottom: 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: #faf6ed;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
    transition:
      border-color 0.15s ease,
      background 0.15s ease;
  }
  .project-link:hover {
    border-color: #c9b89c;
    background: #f7f1e5;
    color: var(--coral-2);
  }
  .project-summary {
    font-size: 12px;
    line-height: 1.55;
    color: var(--muted);
    margin-bottom: 9px;
  }
  .client-contact {
    margin-top: 12px;
    padding-top: 11px;
    border-top: 1px solid var(--line-2);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .contact-kicker {
    margin-bottom: 3px;
  }
  .client-contact a {
    color: var(--forest-2);
    font-weight: 500;
  }

  @media (max-width: 1080px) {
    .detail-grid {
      grid-template-columns: 1fr;
    }
    .detail-side {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      align-items: start;
    }
  }

  @media (max-width: 640px) {
    .comment-form-top {
      grid-template-columns: 1fr;
    }
  }
</style>
