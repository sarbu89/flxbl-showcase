import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Application, ApplicationStage } from '../flxbl/_generated';
import { Icon } from '../components/Icon';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  PageHeader,
  ScoreStars,
  Segmented,
  Skeleton,
  SourcePill,
  StageBadge,
} from '../components/ui';
import { useAppPanels } from '../components/AppPanels';
import { NewApplicationModal } from '../components/modals';
import { errorMessage } from '../lib/auth';
import { updateApplication } from '../lib/actions';
import {
  candidateForApp,
  clientForJob,
  jobForApp,
  useAuth,
  useToast,
  useWorkspace,
} from '../lib/store';
import {
  SOURCE_META,
  STAGE_META,
  STAGE_ORDER,
  fmtDateShort,
  relativeDays,
} from '../lib/format';

const PAGE_SIZE = 8;
const VIEW_KEY = 'hireloop.pipeline.view';

type View = 'board' | 'list';

interface PageData {
  apps: Application[];
  endCursor: string | null;
  hasNext: boolean;
}

export function Pipeline() {
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const { openApp, panels } = useAppPanels();

  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'board';
    } catch {
      return 'board';
    }
  });
  const [jobFilter, setJobFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [moving, setMoving] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Cursor pagination for the list view (real REST `first` + `after` cursors).
  const [pages, setPages] = useState<Array<PageData | undefined>>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [listTick, setListTick] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* ignore */
    }
  }, [view]);

  useEffect(() => {
    if (view !== 'list') return;
    if (pages[pageIndex]) return;
    let alive = true;
    setListLoading(true);
    setListError(null);
    const after = pageIndex > 0 ? pages[pageIndex - 1]?.endCursor || undefined : undefined;
    db.applications
      .findMany({
        first: PAGE_SIZE,
        ...(after ? { after } : {}),
        orderBy: 'appliedAt',
        orderDirection: 'DESC',
        includeCount: true,
      })
      .then((res) => {
        if (!alive) return;
        if (!('edges' in res)) throw new Error('The API returned an unexpected pagination shape.');
        setPages((prev) => {
          const next = [...prev];
          next[pageIndex] = {
            apps: (res.edges ?? []).map((e) => e.node),
            endCursor: res.pageInfo?.endCursor ?? null,
            hasNext: !!res.pageInfo?.hasNextPage,
          };
          return next;
        });
        // @sarbu89/client 0.7.0 exposes the cursor connection's totalCount as `count`.
        if (typeof res.count === 'number') setTotal(res.count);
      })
      .catch((err) => {
        if (!alive) return;
        setListError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setListLoading(false);
      });
    return () => {
      alive = false;
    };
    // pages is intentionally read via closure; adding it would refetch on every page write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, pageIndex, listTick, db]);

  const jobsSorted = useMemo(() => {
    const order: Record<string, number> = { open: 0, on_hold: 1, closed: 2 };
    return [...data.jobs].sort(
      (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.title.localeCompare(b.title),
    );
  }, [data.jobs]);

  const boardApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.applications.filter((app) => {
      if (jobFilter !== 'all' && data.jobOf[app.id] !== jobFilter) return false;
      if (!q) return true;
      const cand = candidateForApp(data, app.id);
      const job = jobForApp(data, app.id);
      return (
        (cand?.name || '').toLowerCase().includes(q) ||
        (cand?.headline || '').toLowerCase().includes(q) ||
        (job?.title || '').toLowerCase().includes(q) ||
        (cand?.skills || []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [data, jobFilter, query]);

  const byStage = useMemo(() => {
    const map: Record<ApplicationStage, Application[]> = {
      sourced: [],
      screening: [],
      interview: [],
      offer: [],
      hired: [],
      rejected: [],
    };
    for (const app of boardApps) map[app.stage].push(app);
    for (const s of STAGE_ORDER) {
      map[s].sort(
        (a, b) =>
          (b.score ?? 0) - (a.score ?? 0) ||
          new Date(b.appliedAt || b.createdAt).getTime() - new Date(a.appliedAt || a.createdAt).getTime(),
      );
    }
    return map;
  }, [boardApps]);

  async function moveStage(app: Application, next: ApplicationStage) {
    if (next === app.stage) return;
    setMoving(app.id);
    setActionError(null);
    try {
      const updated = await updateApplication(db, app.id, { stage: next });
      update((w) => ({
        ...w,
        applications: w.applications.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
      }));
      setPages((prev) => prev.map((p) => (p ? { ...p, apps: p.apps.map((a) => (a.id === updated.id ? updated : a)) } : p)));
      const cand = candidateForApp(data, app.id);
      toast.push(`${cand?.name || 'Application'} moved to ${STAGE_META[next].label}.`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setMoving(null);
    }
  }

  const boardTotal = boardApps.length;
  const currentPage = pages[pageIndex];
  const pageCount = total != null ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : null;

  return (
    <div class="pipeline-page">
      <PageHeader
        eyebrow="Flow"
        title="Pipeline"
        subtitle="Every candidate in play, by stage. Move things forward — one decision at a time."
        actions={
          <>
            <Segmented<View>
              ariaLabel="Pipeline view"
              value={view}
              onChange={(v) => setView(v)}
              options={[
                { value: 'board', label: 'Board', icon: 'pipeline', testId: 'view-board' },
                { value: 'list', label: 'List', icon: 'note', testId: 'view-list' },
              ]}
            />
            <button type="button" class="btn btn-primary" onClick={() => setAddOpen(true)} data-testid="pipeline-add-application">
              <Icon name="plus" size={15} /> Add application
            </button>
          </>
        }
      />

      {actionError && <ErrorBanner message={actionError} />}

      {view === 'board' ? (
        <>
          <div class="toolbar board-toolbar">
            <div class="search-wrap">
              <Icon name="search" size={15} />
              <input
                type="search"
                class="search-input"
                placeholder="Search candidates, skills or roles…"
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
                aria-label="Search pipeline"
                data-testid="pipeline-search"
              />
            </div>
            <label class="toolbar-select">
              <span>Role</span>
              <select
                class="input select-compact"
                value={jobFilter}
                onChange={(e) => setJobFilter(e.currentTarget.value)}
                aria-label="Filter pipeline by role"
                data-testid="pipeline-job-filter"
              >
                <option value="all">All roles ({data.jobs.length})</option>
                {jobsSorted.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} · {data.clients.find((c) => c.id === data.clientOf[j.id])?.companyName || 'Client'}
                  </option>
                ))}
              </select>
            </label>
            <span class="toolbar-count" data-testid="pipeline-count">
              {boardTotal} application{boardTotal === 1 ? '' : 's'}
              {jobFilter !== 'all' ? ' in this role' : ' across all roles'}
            </span>
            {(jobFilter !== 'all' || query.trim() !== '') && (
              <button
                type="button"
                class="link-button small"
                onClick={() => {
                  setJobFilter('all');
                  setQuery('');
                }}
              >
                Clear filters
              </button>
            )}
          </div>

          {boardTotal === 0 && (jobFilter !== 'all' || query.trim() !== '') ? (
            <div class="card">
              <EmptyState
                icon="filter"
                title="Nothing matches those filters"
                copy="Try a different role, or clear the search to see the whole pipeline."
                action={
                  <button
                    type="button"
                    class="btn btn-outline btn-sm"
                    onClick={() => {
                      setJobFilter('all');
                      setQuery('');
                    }}
                  >
                    Clear filters
                  </button>
                }
              />
            </div>
          ) : boardTotal === 0 ? (
            <div class="card">
              <EmptyState
                icon="pipeline"
                title="Your pipeline is empty"
                copy="Add a candidate to an open role and they’ll appear in the Sourced column."
                action={
                  <button type="button" class="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={14} /> Add application
                  </button>
                }
              />
            </div>
          ) : (
            <div class="kanban" role="list" aria-label="Pipeline board">
              {STAGE_ORDER.map((stage) => (
                <section
                  key={stage}
                  class={`kanban-col kanban-col-${stage}`}
                  role="listitem"
                  aria-label={`${STAGE_META[stage].label}: ${byStage[stage].length} applications`}
                  data-testid={`kanban-col-${stage}`}
                >
                  <header class="kanban-col-head">
                    <span class="kanban-col-title">
                      <span class={`stage-dot stage-dot-${stage}`} aria-hidden="true" />
                      {STAGE_META[stage].label}
                    </span>
                    <span class="kanban-col-count" data-testid={`kanban-count-${stage}`}>{byStage[stage].length}</span>
                  </header>
                  <p class="kanban-col-blurb">{STAGE_META[stage].blurb}</p>
                  <div class="kanban-cards">
                    {byStage[stage].map((app) => {
                      const cand = candidateForApp(data, app.id);
                      const job = jobForApp(data, app.id);
                      const client = job ? clientForJob(data, job.id) : undefined;
                      const busy = moving === app.id;
                      return (
                        <article
                          key={app.id}
                          class={`kanban-card${busy ? ' is-busy' : ''}`}
                          data-testid={`kanban-card-${app.id}`}
                        >
                          <button
                            type="button"
                            class="kanban-card-main"
                            onClick={() => openApp(app.id)}
                            aria-label={`Open application: ${cand?.name || 'candidate'} for ${job?.title || 'role'}`}
                            data-testid={`kanban-open-${app.id}`}
                          >
                            <div class="kanban-top">
                              <Avatar name={cand?.name} size={32} />
                              <div class="kanban-who">
                                <span class="kanban-name">{cand?.name || 'Unknown candidate'}</span>
                                <span class="kanban-role">{job?.title || 'Unassigned role'}</span>
                              </div>
                            </div>
                            <div class="kanban-sub">
                              <span>{client?.companyName || 'Unassigned client'}</span>
                              <span>{fmtDateShort(app.appliedAt)}{app.appliedAt ? ` · ${relativeDays(app.appliedAt)}` : ''}</span>
                            </div>
                            <div class="kanban-tags">
                              {cand?.source && <SourcePill source={cand.source} />}
                              {cand?.visaSponsorship && (
                                <span class="visa-dot" title="Visa sponsorship needed">
                                  <Icon name="flag" size={11} /> Visa
                                </span>
                              )}
                              {(cand?.skills || []).slice(0, 2).map((s) => (
                                <span key={s} class="skill-mini">{s}</span>
                              ))}
                            </div>
                          </button>
                          <footer class="kanban-foot">
                            <ScoreStars score={app.score} size={12} />
                            <select
                              class="mini-stage-select"
                              aria-label={`Move ${cand?.name || 'candidate'} to stage`}
                              value={app.stage}
                              disabled={busy}
                              onChange={(e) => void moveStage(app, e.currentTarget.value as ApplicationStage)}
                              data-testid={`stage-select-${app.id}`}
                            >
                              {STAGE_ORDER.map((s) => (
                                <option key={s} value={s}>Move to {STAGE_META[s].label}</option>
                              ))}
                            </select>
                          </footer>
                        </article>
                      );
                    })}
                    {byStage[stage].length === 0 && (
                      <div class="kanban-empty">
                        <span>Nothing here</span>
                      </div>
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      ) : (
        <div class="pipeline-list">
          <div class="toolbar list-toolbar">
            <span class="toolbar-count">
              All roles · newest applications first · page {pageIndex + 1}
              {pageCount ? ` of ${pageCount}` : ''}
            </span>
            <span class="toolbar-note">
              <Icon name="note" size={13} /> Cursor pagination — “Next” passes the previous page’s <code>endCursor</code> back as <code>after</code>.
            </span>
          </div>

          {listError && !currentPage && (
            <ErrorBanner message={listError} onRetry={() => setListTick((t) => t + 1)} />
          )}

          {!currentPage && listLoading && (
            <div class="card table-card" aria-busy="true" aria-label="Loading applications">
              <div class="list-skeleton">
                {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                  <div class="list-skeleton-row" key={i}>
                    <Skeleton w="34px" h={34} r={17} />
                    <Skeleton w="30%" h={13} />
                    <Skeleton w="22%" h={13} />
                    <Skeleton w="80px" h={20} r={20} />
                    <Skeleton w="60px" h={13} />
                    <Skeleton w="58px" h={13} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentPage && (
            <div class="card table-card">
              <div class="table-scroll">
                <table class="data-table pipeline-table" data-testid="pipeline-table">
                  <thead>
                    <tr>
                      <th scope="col">Candidate</th>
                      <th scope="col">Role</th>
                      <th scope="col">Stage</th>
                      <th scope="col">Score</th>
                      <th scope="col">Applied</th>
                      <th scope="col">Source</th>
                      <th scope="col"><span class="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentPage.apps.map((app) => {
                      const cand = candidateForApp(data, app.id);
                      const job = jobForApp(data, app.id);
                      const client = job ? clientForJob(data, job.id) : undefined;
                      return (
                        <tr key={app.id} data-testid={`pipeline-row-${app.id}`}>
                          <td>
                            <button type="button" class="table-person" onClick={() => openApp(app.id)}>
                              <Avatar name={cand?.name} size={32} />
                              <span>
                                <span class="table-person-name">{cand?.name || 'Unknown candidate'}</span>
                                <span class="table-person-sub">{cand?.headline || '—'}</span>
                              </span>
                            </button>
                          </td>
                          <td>
                            <span class="table-role">{job?.title || '—'}</span>
                            <span class="table-sub">{client?.companyName || 'Unassigned'}</span>
                          </td>
                          <td><StageBadge stage={app.stage} /></td>
                          <td><ScoreStars score={app.score} size={12} showValue /></td>
                          <td class="table-date">{fmtDateShort(app.appliedAt)}</td>
                          <td>{cand ? <SourcePill source={cand.source} /> : '—'}</td>
                          <td class="table-action">
                            <button type="button" class="link-button small" onClick={() => openApp(app.id)}>
                              Open <Icon name="arrowRight" size={12} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer class="pager">
                <span class="pager-info" data-testid="pipeline-pager-info">
                  Showing <strong>{(pageIndex * PAGE_SIZE) + 1}–{pageIndex * PAGE_SIZE + currentPage.apps.length}</strong> of{' '}
                  <strong>{total ?? '—'}</strong> applications
                </span>
                <div class="pager-buttons">
                  <button
                    type="button"
                    class="btn btn-sm btn-outline"
                    disabled={pageIndex === 0 || listLoading}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    data-testid="pipeline-prev"
                  >
                    <Icon name="chevronLeft" size={13} /> Previous
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    disabled={!currentPage.hasNext || listLoading}
                    onClick={() => setPageIndex((p) => p + 1)}
                    data-testid="pipeline-next"
                  >
                    Next page <Icon name="chevronRight" size={13} />
                  </button>
                </div>
              </footer>
            </div>
          )}
        </div>
      )}

      <NewApplicationModal open={addOpen} onClose={() => setAddOpen(false)} />
      {panels}
    </div>
  );
}
