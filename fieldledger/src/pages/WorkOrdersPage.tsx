import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  PRIORITY_LABEL,
  RISK_LABEL,
  STATUS_LABEL,
  WO_PRIORITIES,
  WO_STATUSES,
  type WoPriority,
  type WoStatus,
} from '../lib/options';
import {
  duePhrase,
  downloadCsv,
  formatDateTime,
  isOverdue,
  slaState,
  woRef,
} from '../lib/format';
import { useDebouncedValue, useGraph, useWorkOrderBoard, useWorkOrderInfinite, type GraphData, type WoFilters } from '../data/hooks';
import { errorMessage } from '../flxbl/api';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PriorityPill,
  SlaInline,
  SkeletonRows,
  StatusPill,
  useToast,
} from '../components/ui';
import type { WorkOrder } from '../flxbl/_generated';

const PAGE_SIZE_LABEL = '8';

function buildCsv(graph: GraphData, rows: WorkOrder[], tenantName: string): void {
  const headers = [
    'Reference', 'Title', 'Status', 'Priority', 'Asset', 'Site', 'Technician', 'Shift', 'Planned hours',
    'Due at', 'Estimated hours', 'SLA hours', 'Safety risk', 'Completed at', 'Description',
  ];
  const csvRows = rows.map((wo) => {
    const asset = graph.assets.find((a) => a.id === graph.workOrderAsset[wo.id]);
    const site = asset ? graph.sites.find((s) => s.id === graph.assetSite[asset.id]) : undefined;
    const edge = (graph.assignments[wo.id] ?? [])[0];
    return [
      woRef(wo.id), wo.title, wo.status, wo.priority, asset?.name ?? '', site?.name ?? '',
      edge?.name ?? '', edge?.shift ?? '', edge?.plannedHours ?? '',
      wo.dueAt, wo.estimatedHours, wo.slaHours ?? '', wo.safetyRisk ?? '', wo.completedAt ?? '', wo.description,
    ];
  });
  downloadCsv(`fieldledger-work-orders-${tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, headers, csvRows);
}

export function WorkOrdersPage() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const graphQ = useGraph();

  const statusRaw = params.get('status');
  const status: WoStatus | 'all' = (WO_STATUSES as readonly string[]).includes(statusRaw ?? '') ? (statusRaw as WoStatus) : 'all';
  const priorityRaw = params.get('priority');
  const priority: WoPriority | 'all' = (WO_PRIORITIES as readonly string[]).includes(priorityRaw ?? '')
    ? (priorityRaw as WoPriority)
    : 'all';
  const q = params.get('q') ?? '';
  const overdueOnly = params.get('overdue') === '1';
  const view = params.get('view') === 'board' ? 'board' : 'list';
  const sortDir = params.get('sort') === 'desc' ? 'DESC' : 'ASC';

  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  const setParam = (key: string, value: string | null) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null || value === '' || value === 'all') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    const next = debouncedSearch.trim();
    if (next !== q) setParam('q', next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Keep the input in step if the URL is cleared via "Clear filters".
  useEffect(() => {
    if (q === '' && searchInput !== '') setSearchInput('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const filters: WoFilters = {
    status,
    priority,
    q: q.trim(),
    overdueOnly,
    sortDir,
  };

  const listQ = useWorkOrderInfinite(filters, view === 'list');
  const boardQ = useWorkOrderBoard(filters, view === 'board');
  const graph = graphQ.data;

  const edges = useMemo(() => listQ.data?.pages.flatMap((p) => p.edges) ?? [], [listQ.data]);
  const totalCount = listQ.data?.pages[0]?.totalCount ?? null;
  const hasNext = listQ.data?.pages[listQ.data.pages.length - 1]?.pageInfo.hasNextPage ?? false;
  const boardItems = boardQ.data ?? [];

  const filterActive = filters.status !== 'all' || filters.priority !== 'all' || filters.q !== '' || filters.overdueOnly;

  const clearFilters = () => {
    setSearchInput('');
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      ['status', 'priority', 'q', 'overdue'].forEach((k) => next.delete(k));
      return next;
    }, { replace: true });
  };

  // Client-side counts for the status chips (ignores the status filter itself).
  const chipCounts = useMemo(() => {
    const counts: Record<WoStatus | 'all', number> = { all: 0, open: 0, scheduled: 0, in_progress: 0, on_hold: 0, completed: 0 };
    if (!graph) return counts;
    const needle = filters.q.toLowerCase();
    for (const wo of graph.workOrders) {
      if (filters.priority !== 'all' && wo.priority !== filters.priority) continue;
      if (filters.overdueOnly && !isOverdue(wo)) continue;
      if (needle) {
        const hay = `${wo.title} ${wo.description} ${woRef(wo.id)}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      counts.all += 1;
      counts[wo.status] += 1;
    }
    return counts;
  }, [graph, filters.priority, filters.overdueOnly, filters.q]);

  const overdueCount = useMemo(
    () => (graph ? graph.workOrders.filter((w) => isOverdue(w)).length : 0),
    [graph],
  );

  const activeFilters = graph
    ? graph.workOrders.filter((wo) => {
        if (filters.status !== 'all' && wo.status !== filters.status) return false;
        if (filters.priority !== 'all' && wo.priority !== filters.priority) return false;
        if (filters.overdueOnly && !isOverdue(wo)) return false;
        if (filters.q) {
          const hay = `${wo.title} ${wo.description} ${woRef(wo.id)}`.toLowerCase();
          if (!hay.includes(filters.q.toLowerCase())) return false;
        }
        return true;
      })
    : [];

  const handleExport = () => {
    if (!graph) return;
    // Export everything that matches the active filters (not just the loaded page).
    const rows = activeFilters.slice().sort((a, b) => {
      const d = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
      return sortDir === 'ASC' ? d : -d;
    });
    if (rows.length === 0) {
      toast.push({ tone: 'info', title: 'Nothing to export', message: 'No work orders match the current filters.' });
      return;
    }
    buildCsv(graph, rows, graph.sites.length ? 'workspace' : 'workspace');
    toast.push({ tone: 'success', title: `Exported ${rows.length} work orders`, message: 'CSV downloaded with filters, SLA and risk fields.' });
  };

  const sortToggle = () => setParam('sort', sortDir === 'ASC' ? 'desc' : 'asc');

  return (
    <div data-testid="work-orders-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Field operations</div>
          <h1 className="page-title">Work orders</h1>
          <p className="page-sub">
            {graph ? (
              <>
                <strong>{graph.workOrders.length} work orders</strong> across {graph.sites.length} sites ·{' '}
                {overdueCount > 0 ? (
                  <strong style={{ color: 'var(--red)' }}>{overdueCount} past due</strong>
                ) : (
                  'nothing past due'
                )}{' '}
                · sorted by due date, {sortDir === 'ASC' ? 'earliest first' : 'latest first'}.
              </>
            ) : (
              'Loading work orders…'
            )}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon="download" onClick={handleExport} disabled={!graph}>
            Export CSV
          </Button>
        </div>
      </div>

      <div className="filter-bar" role="search" aria-label="Filter work orders">
        <div className="search-wrap">
          <span className="search-icon">
            <Icon name="search" size={15} />
          </span>
          <input
            type="search"
            className="input"
            aria-label="Search work orders"
            placeholder="Search title or description…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            autoComplete="off"
          />
          {searchInput ? (
            <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setSearchInput('')}>
              <Icon name="x" size={13} />
            </button>
          ) : null}
        </div>

        <select
          className="select select-sm"
          aria-label="Filter by priority"
          value={filters.priority}
          onChange={(e) => setParam('priority', e.target.value)}
        >
          <option value="all">All priorities</option>
          {WO_PRIORITIES.slice()
            .reverse()
            .map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]} priority
              </option>
            ))}
        </select>

        <button
          type="button"
          className={`chip${filters.overdueOnly ? ' active' : ''}`}
          aria-pressed={filters.overdueOnly}
          onClick={() => setParam('overdue', filters.overdueOnly ? null : '1')}
        >
          <Icon name="clock" size={12} /> Overdue only <span className="chip-count">{overdueCount}</span>
        </button>

        <span className="filter-spacer" />

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={sortToggle}
          aria-label={`Sort by due date, currently ${sortDir === 'ASC' ? 'earliest first' : 'latest first'}`}
          title="Toggle due-date sort"
        >
          <Icon name="arrowUpDown" size={14} /> Due date {sortDir === 'ASC' ? '↑ earliest' : '↓ latest'}
        </button>

        <div className="seg" role="group" aria-label="View mode">
          <button
            type="button"
            className={view === 'list' ? 'active' : ''}
            aria-pressed={view === 'list'}
            onClick={() => setParam('view', null)}
          >
            <Icon name="list" size={13} /> List
          </button>
          <button
            type="button"
            className={view === 'board' ? 'active' : ''}
            aria-pressed={view === 'board'}
            onClick={() => setParam('view', 'board')}
          >
            <Icon name="board" size={13} /> Board
          </button>
        </div>
      </div>

      <div className="row-between" style={{ marginBottom: 12, alignItems: 'center' }}>
        <div className="chips" role="group" aria-label="Filter by status">
          <button
            type="button"
            className={`chip${filters.status === 'all' ? ' active' : ''}`}
            aria-pressed={filters.status === 'all'}
            onClick={() => setParam('status', null)}
          >
            All statuses <span className="chip-count">{chipCounts.all}</span>
          </button>
          {WO_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              className={`chip${filters.status === s ? ' active' : ''}`}
              aria-pressed={filters.status === s}
              onClick={() => setParam('status', filters.status === s ? null : s)}
            >
              {STATUS_LABEL[s]} <span className="chip-count">{chipCounts[s]}</span>
            </button>
          ))}
        </div>
        {filterActive ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
            <Icon name="x" size={13} /> Clear filters
          </button>
        ) : null}
      </div>

      {view === 'list' ? (
        <>
          {graphQ.isLoading || listQ.isLoading ? (
            <SkeletonRows count={6} height={64} />
          ) : listQ.isError ? (
            <ErrorState
              title="Work orders could not load"
              message={errorMessage(listQ.error, 'The FLXBL data plane did not answer.')}
              onRetry={() => listQ.refetch()}
            />
          ) : edges.length === 0 ? (
            <EmptyState
              icon="filter"
              title="No work orders match these filters"
              action={
                <Button variant="secondary" size="sm" icon="x" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            >
              Try a different status, priority or search term — or raise a new work order from the top bar.
            </EmptyState>
          ) : (
            <>
              <div className="list-meta">
                <span>
                  Showing <b>{edges.length}</b>
                  {totalCount !== null ? (
                    <>
                      {' '}of <b>{totalCount}</b>
                    </>
                  ) : null}{' '}
                  work orders · {sortDir === 'ASC' ? 'soonest due first' : 'latest due first'}
                </span>
                <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em' }}>
                  Cursor pagination · {PAGE_SIZE_LABEL} per page
                </span>
              </div>
              <div className="wo-head" aria-hidden="true">
                <span>Work order</span>
                <span>Priority</span>
                <span>Status</span>
                <span>SLA · safety risk</span>
                <span className="wo-assignee-head">Technician</span>
                <span>Due date</span>
                <span />
              </div>
              <div className="wo-list" data-testid="wo-list">
                {edges.map(({ node: wo }) => (
                  <WorkOrderRow key={wo.id} wo={wo} graph={graph} />
                ))}
              </div>
              <div className="load-more">
                {hasNext ? (
                  <>
                    <Button variant="secondary" icon="chevronDown" onClick={() => listQ.fetchNextPage()} loading={listQ.isFetchingNextPage} data-testid="load-more">
                      Load more work orders
                    </Button>
                    <span className="load-more-note">
                      {totalCount !== null ? `${Math.max(totalCount - edges.length, 0)} remaining · ` : ''}cursor-based, no page numbers
                    </span>
                  </>
                ) : (
                  <span className="load-more-note">
                    All {totalCount ?? edges.length} matching work orders are loaded.
                  </span>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          {boardQ.isLoading ? (
            <SkeletonRows count={3} height={160} />
          ) : boardQ.isError ? (
            <ErrorState
              title="The board could not load"
              message={errorMessage(boardQ.error, 'The FLXBL data plane did not answer.')}
              onRetry={() => boardQ.refetch()}
            />
          ) : (
            <>
              <div className="list-meta">
                <span>
                  Board view · <b>{boardItems.length}</b> work orders in the current filter
                </span>
                <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em' }}>
                  Move status from the work-order page
                </span>
              </div>
              <div className="board" data-testid="wo-board">
                {WO_STATUSES.map((s) => {
                  const col = boardItems
                    .filter((w) => w.status === s)
                    .slice()
                    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
                  const dot = { open: '#8e9a9d', scheduled: '#5b8bd0', in_progress: '#e0a02e', on_hold: '#9370bd', completed: '#3d9c80' }[s];
                  return (
                    <section className="board-col" key={s} aria-label={`${STATUS_LABEL[s]} column`}>
                      <div className="board-col-head">
                        <span className="dot" style={{ background: dot }} aria-hidden="true" />
                        <span className="board-col-title">{STATUS_LABEL[s]}</span>
                        <span className="board-count">{col.length}</span>
                      </div>
                      {col.length === 0 ? (
                        <div className="board-empty">No work orders</div>
                      ) : (
                        col.map((wo) => {
                          const asset = graph?.assets.find((a) => a.id === graph.workOrderAsset[wo.id]);
                          const edge = graph?.assignments[wo.id]?.[0];
                          const due = duePhrase(wo.dueAt);
                          return (
                            <Link
                              key={wo.id}
                              to={`/work-orders/${wo.id}`}
                              className={`board-card prio-${wo.priority}`}
                              data-testid="board-card"
                            >
                              <div className="board-card-top">
                                <span className="board-ref">{woRef(wo.id)}</span>
                                <PriorityPill priority={wo.priority} />
                              </div>
                              <div className="board-card-title">{wo.title}</div>
                              <div className="board-card-asset">
                                <Icon name="assets" size={11} /> {asset?.name ?? 'No asset'}
                              </div>
                              <div className="board-card-foot">
                                {edge ? (
                                  <span className="wo-assignee" style={{ display: 'inline-flex', fontSize: 10 }}>
                                    <Avatar name={edge.name} size="sm" /> {edge.name.split(' ')[0]}
                                  </span>
                                ) : (
                                  <span className="muted">Unassigned</span>
                                )}
                                <span className={`due${due.overdue ? ' bad' : ''}`}>
                                  {due.overdue ? due.text : formatDateTime(wo.dueAt).replace(/^\w+ /, '')}
                                </span>
                              </div>
                            </Link>
                          );
                        })
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function WorkOrderRow({ wo, graph }: { wo: WorkOrder; graph: GraphData | undefined }) {
  const asset = graph?.assets.find((a) => a.id === graph.workOrderAsset[wo.id]);
  const site = asset ? graph?.sites.find((s) => s.id === graph.assetSite[asset.id]) : undefined;
  const edge = graph?.assignments[wo.id]?.[0];
  const overdue = isOverdue(wo);
  const due = duePhrase(wo.dueAt);
  const sla = slaState(wo);
  return (
    <Link
      to={`/work-orders/${wo.id}`}
      className={`wo-row${overdue ? ' is-overdue' : ''}`}
      data-testid="wo-row"
      aria-label={`Open work order ${wo.title}`}
    >
      <div className="wo-main">
        <div className="wo-title">{wo.title}</div>
        <div className="wo-meta">
          <span className="ref">{woRef(wo.id)}</span>
          <span className="sep" aria-hidden="true">·</span>
          <span className="asset-name">{asset?.name ?? 'No asset'}</span>
          <span className="sep" aria-hidden="true">·</span>
          <span>{site?.name ?? 'No site'}</span>
        </div>
      </div>
      <div className="wo-cell wo-prio-cell">
        <PriorityPill priority={wo.priority} />
      </div>
      <div className="wo-cell wo-status-cell">
        <StatusPill status={wo.status} />
      </div>
      <div className="wo-cell wo-sla-cell">
        <div className="sla-cell">
          <SlaInline label={sla.label} tone={sla.tone} />
          <span className="wo-cell-sub">
            {wo.slaHours && wo.slaHours > 0 ? `SLA ${wo.slaHours}h` : 'SLA —'}
            {' · '}
            {wo.safetyRisk ? `${RISK_LABEL[wo.safetyRisk]} risk` : 'risk —'}
          </span>
        </div>
      </div>
      <div className="wo-assignee">
        {edge ? (
          <>
            <Avatar name={edge.name} size="sm" />
            <span className="name">{edge.name}</span>
          </>
        ) : (
          <span className="wo-assignee unassigned">
            <Icon name="user" size={12} /> Unassigned
          </span>
        )}
      </div>
      <div className="wo-cell wo-due-cell">
        <div>
          <div className="wo-due-main">{formatDateTime(wo.dueAt)}</div>
          <div className={`wo-due-relative ${overdue ? 'bad' : due.dueSoon ? 'warn' : ''}`}>
            {overdue ? due.text : due.text}
          </div>
        </div>
      </div>
      <div className="wo-chevron" aria-hidden="true">
        <Icon name="chevronRight" size={16} />
      </div>
    </Link>
  );
}
