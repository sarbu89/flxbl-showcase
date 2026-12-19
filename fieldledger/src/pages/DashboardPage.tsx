import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useFlxbl, DEMO_ACCOUNTS } from '../auth/AuthContext';
import { useCrewWorkload, useGraph, computeDashboardStats, crewStats } from '../data/hooks';
import type { Inspection } from '../flxbl/_generated';
import {
  ASSET_CONDITIONS,
  CONDITION_LABEL,
  SERVICE_TIER_LABEL,
  STATUS_LABEL,
  WO_STATUSES,
  type AssetCondition,
  type WoStatus,
} from '../lib/options';
import {
  duePhrase,
  formatDate,
  formatDateTime,
  greeting,
  isOverdue,
  pluralize,
  relativeTime,
  slaState,
} from '../lib/format';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PriorityPill,
  SectionCard,
  SkeletonRows,
  StatusPill,
} from '../components/ui';
import { errorMessage } from '../flxbl/api';

const STATUS_COLOR: Record<WoStatus, string> = {
  open: '#8e9a9d',
  scheduled: '#5b8bd0',
  in_progress: '#e0a02e',
  on_hold: '#9370bd',
  completed: '#3d9c80',
};

export function DashboardPage() {
  const { session } = useFlxbl();
  const graphQ = useGraph();
  const crewQ = useCrewWorkload();

  const graph = graphQ.data;
  const stats = useMemo(() => (graph ? computeDashboardStats(graph.workOrders) : null), [graph]);
  const recentInspections = useMemo(() => {
    if (!graph) return [] as Array<{ inspection: Inspection; workOrderId: string; workOrderTitle: string }>;
    const rows: Array<{ inspection: Inspection; workOrderId: string; workOrderTitle: string }> = [];
    for (const wo of graph.workOrders) {
      for (const insp of graph.inspections[wo.id] ?? []) {
        rows.push({ inspection: insp, workOrderId: wo.id, workOrderTitle: wo.title });
      }
    }
    rows.sort((a, b) => new Date(b.inspection.inspectedAt).getTime() - new Date(a.inspection.inspectedAt).getTime());
    return rows.slice(0, 5);
  }, [graph]);
  const crew = crewQ.data;
  const techStats = useMemo(() => crewStats(crew, graph?.workOrders), [crew, graph]);

  const person = DEMO_ACCOUNTS.find((a) => a.email === session.email)?.person ?? session.email.split('@')[0];
  const firstName = person.split(' ')[0];

  if (graphQ.isLoading) {
    return (
      <div data-testid="dashboard">
        <div className="page-head">
          <div>
            <div className="eyebrow">Operations overview</div>
            <h1 className="page-title">{greeting()}, {firstName}</h1>
            <p className="page-sub">Loading the ledger for {session.tenantName}…</p>
          </div>
        </div>
        <div className="kpi-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton sk-card" />
          ))}
        </div>
        <SkeletonRows count={3} height={120} />
      </div>
    );
  }

  if (graphQ.isError || !graph || !stats) {
    return (
      <div data-testid="dashboard">
        <div className="page-head">
          <div>
            <div className="eyebrow">Operations overview</div>
            <h1 className="page-title">{greeting()}, {firstName}</h1>
          </div>
        </div>
        <ErrorState
          title="The dashboard could not load"
          message={errorMessage(graphQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => graphQ.refetch()}
        />
      </div>
    );
  }

  const siteLookup = new Map(graph.sites.map((s) => [s.id, s]));
  const assetLookup = new Map(graph.assets.map((a) => [a.id, a]));
  const techLookup = new Map(graph.technicians.map((t) => [t.id, t]));

  const highOpen = graph.workOrders.filter((w) => w.status !== 'completed' && w.priority === 'high').length;
  const worstOverdue = stats.overdueList[0];

  // Needs attention: overdue first, then urgent not-yet-overdue.
  const attention = [
    ...stats.overdueList,
    ...graph.workOrders
      .filter((w) => w.status !== 'completed' && w.priority === 'urgent' && !isOverdue(w))
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()),
  ].slice(0, 6);

  // Site mini table
  const siteRows = graph.sites
    .map((site) => {
      const assets = graph.assetsBySite[site.id] ?? [];
      const assetIds = new Set(assets.map((a) => a.id));
      const wos = graph.workOrders.filter((w) => {
        const assetId = graph.workOrderAsset[w.id];
        return assetId ? assetIds.has(assetId) : false;
      });
      return {
        site,
        assets: assets.length,
        open: wos.filter((w) => w.status !== 'completed').length,
        overdue: wos.filter((w) => isOverdue(w)).length,
      };
    })
    .sort((a, b) => b.open - a.open || b.overdue - a.overdue);

  const maxStatus = Math.max(1, ...WO_STATUSES.map((s) => stats.byStatus[s]));
  const maxHours = Math.max(1, ...techStats.map((t) => t.plannedHours));

  const activeTechs = crew?.technicians.filter((t) => t.active) ?? graph.technicians.filter((t) => t.active);
  const crewRows = activeTechs
    .map((tech) => {
      const s = techStats.find((x) => x.technicianId === tech.id);
      return {
        tech,
        hours: s?.plannedHours ?? 0,
        jobs: s?.openJobs ?? 0,
        shifts: s?.shifts ?? {},
      };
    })
    .sort((a, b) => b.hours - a.hours || a.tech.name.localeCompare(b.tech.name));

  // Risk + condition breakdowns
  const openWos = graph.workOrders.filter((w) => w.status !== 'completed');
  const riskCounts = { high: 0, medium: 0, low: 0, unset: 0 };
  for (const w of openWos) {
    if (w.safetyRisk === 'high') riskCounts.high += 1;
    else if (w.safetyRisk === 'medium') riskCounts.medium += 1;
    else if (w.safetyRisk === 'low') riskCounts.low += 1;
    else riskCounts.unset += 1;
  }
  const conditionCounts: Record<AssetCondition, number> = { good: 0, fair: 0, poor: 0, critical: 0 };
  for (const a of graph.assets) conditionCounts[a.condition] = (conditionCounts[a.condition] ?? 0) + 1;
  const atRiskAssets = conditionCounts.critical + conditionCounts.poor;

  return (
    <div data-testid="dashboard">
      <div className="page-head">
        <div>
          <div className="eyebrow">Operations overview</div>
          <h1 className="page-title">
            {greeting()}, {firstName}
          </h1>
          <p className="page-sub">
            <strong>{session.tenantName}</strong> · {pluralize(graph.sites.length, 'site')}, {pluralize(graph.assets.length, 'asset')} and{' '}
            {pluralize(graph.workOrders.length, 'work order')} in the ledger.{' '}
            {stats.overdue > 0 ? (
              <>
                <strong style={{ color: 'var(--red)' }}>{stats.overdue} past due</strong> need a decision today.
              </>
            ) : (
              'Nothing is past due right now.'
            )}
          </p>
        </div>
        <div className="page-actions">
          <Link to="/work-orders" className="btn btn-secondary">
            <Icon name="workOrders" size={15} /> Open work orders <Icon name="arrowRight" size={14} />
          </Link>
        </div>
      </div>

      {/* KPI cards */}
      <div className="kpi-grid">
        <div className="kpi kpi-orange" data-testid="kpi-open">
          <div className="kpi-top">
            <span className="kpi-label">Open work orders</span>
            <span className="kpi-icon"><Icon name="workOrders" size={16} /></span>
          </div>
          <div className="kpi-value">
            {stats.open}
            <small>of {stats.total}</small>
          </div>
          <div className="kpi-meta">
            <b>{stats.inProgress}</b> in progress · <b>{stats.scheduled}</b> scheduled · <b>{stats.onHold}</b> on hold
          </div>
        </div>

        <div className={`kpi ${stats.urgentOpen > 0 ? 'kpi-red' : ''}`} data-testid="kpi-urgent">
          <div className="kpi-top">
            <span className="kpi-label">Urgent &amp; open</span>
            <span className="kpi-icon"><Icon name="zap" size={16} /></span>
          </div>
          <div className="kpi-value">
            {stats.urgentOpen}
            <small>on the board</small>
          </div>
          <div className="kpi-meta">
            {stats.urgentOpen > 0 ? (
              <>
                plus <b>{highOpen}</b> high-priority open jobs
              </>
            ) : (
              'No open urgent jobs — nice.'
            )}
          </div>
        </div>

        <div className={`kpi ${stats.overdue > 0 ? 'kpi-red' : 'kpi-green'}`} data-testid="kpi-overdue">
          <div className="kpi-top">
            <span className="kpi-label">Past due</span>
            <span className="kpi-icon"><Icon name="clock" size={16} /></span>
          </div>
          <div className="kpi-value">
            {stats.overdue}
            <small>{stats.overdue === 1 ? 'work order' : 'work orders'}</small>
          </div>
          <div className="kpi-meta">
            {worstOverdue ? (
              <>
                <span className="bad">{duePhrase(worstOverdue.dueAt).text}</span> on “{worstOverdue.title}”
              </>
            ) : (
              <span className="ok">Every open job is inside its due date.</span>
            )}
          </div>
        </div>

        <div className="kpi kpi-green" data-testid="kpi-completion">
          <div className="kpi-top">
            <span className="kpi-label">Completion rate</span>
            <span className="kpi-icon"><Icon name="checkCircle" size={16} /></span>
          </div>
          <div className="kpi-value">
            {stats.completionRate}
            <small>%</small>
          </div>
          <div className="kpi-meta">
            <b>{stats.completed}</b> of <b>{stats.total}</b> closed · <b>{stats.completedThisWeek}</b> this week
          </div>
        </div>
      </div>

      <div className="dash-grid">
        {/* LEFT */}
        <div className="dash-col">
          <SectionCard
            title="Work order pipeline"
            subtitle="Every work order in this workspace, grouped by current status."
            action={
              <Link to="/work-orders" className="btn btn-ghost btn-sm">
                View all <Icon name="chevronRight" size={13} />
              </Link>
            }
          >
            <div className="pipeline">
              {WO_STATUSES.map((s) => (
                <div className="pipeline-row" key={s}>
                  <span className="pipeline-name">
                    <span className="dot" style={{ background: STATUS_COLOR[s] }} aria-hidden="true" />
                    {STATUS_LABEL[s]}
                  </span>
                  <div className="pipeline-track" role="presentation">
                    <div
                      className="pipeline-fill"
                      style={{ width: `${Math.round((stats.byStatus[s] / maxStatus) * 100)}%`, background: STATUS_COLOR[s] }}
                    />
                  </div>
                  <span className="pipeline-count">{stats.byStatus[s]}</span>
                </div>
              ))}
            </div>
            <div className="divider" />
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="row" style={{ gap: 6 }}>
                <span className="kpi-label" style={{ marginRight: 2 }}>Open by priority</span>
                {(['urgent', 'high', 'medium', 'low'] as const).map((p) => (
                  <span key={p} className="row" style={{ gap: 4 }}>
                    <PriorityPill priority={p} />
                    <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                      {graph.workOrders.filter((w) => w.status !== 'completed' && w.priority === p).length}
                    </span>
                  </span>
                ))}
              </div>
              <span className="mono" style={{ fontSize: 9.5, color: 'var(--faint)', letterSpacing: '0.04em' }}>
                {atRiskAssets} assets in poor/critical condition
              </span>
            </div>
          </SectionCard>

          <SectionCard
            title="Needs attention"
            subtitle="Overdue jobs first, then urgent work that is still inside its due date."
            action={
              <Link to="/work-orders?overdue=1" className="btn btn-ghost btn-sm">
                Overdue only <Icon name="chevronRight" size={13} />
              </Link>
            }
          >
            {attention.length === 0 ? (
              <EmptyState icon="checkCircle" title="All clear on the board">
                No overdue or urgent open work orders. Keep an eye on the due-soon jobs in the pipeline.
              </EmptyState>
            ) : (
              <div className="attn-list">
                {attention.map((wo) => {
                  const overdue = isOverdue(wo);
                  const asset = assetLookup.get(graph.workOrderAsset[wo.id] ?? '');
                  const site = asset ? siteLookup.get(graph.assetSite[asset.id]) : undefined;
                  const children: React.ReactNode = (
                    <>
                      <span className={`attn-mark ${overdue ? 'red' : 'amber'}`}>
                        <Icon name={overdue ? 'clock' : 'zap'} size={14} />
                      </span>
                      <span className="attn-body">
                        <span className="attn-title" style={{ display: 'block' }}>
                          {wo.title}
                        </span>
                        <span className="attn-meta">
                          <PriorityPill priority={wo.priority} />
                          <StatusPill status={wo.status} />
                          <span>
                            {asset?.name ?? 'Unknown asset'}
                            {site ? ` · ${site.name}` : ''}
                          </span>
                        </span>
                      </span>
                      <span className="attn-when" style={overdue ? undefined : { color: 'var(--amber)' }}>
                        {overdue ? duePhrase(wo.dueAt).text : duePhrase(wo.dueAt).text}
                      </span>
                    </>
                  );
                  return (
                    <Link key={wo.id} to={`/work-orders/${wo.id}`} className="attn-item">
                      {children}
                    </Link>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Sites at a glance"
            subtitle="Where the open work is sitting right now."
            action={
              <Link to="/sites" className="btn btn-ghost btn-sm">
                All sites <Icon name="chevronRight" size={13} />
              </Link>
            }
          >
            {siteRows.length === 0 ? (
              <EmptyState icon="sites" title="No sites yet">
                Create a service site to start tracking its assets and work orders.
              </EmptyState>
            ) : (
              <div>
                {siteRows.slice(0, 6).map(({ site, assets, open, overdue }) => (
                  <Link key={site.id} to={`/assets?site=${site.id}`} className="site-mini">
                    <div style={{ minWidth: 0 }}>
                      <div className="site-mini-name">{site.name}</div>
                      <div className="site-mini-sub">
                        {site.city} · {SERVICE_TIER_LABEL[site.serviceTier]} tier
                      </div>
                    </div>
                    <span className="pill pill-outline">{assets} assets</span>
                    <span className="site-mini-stat">
                      {overdue > 0 ? (
                        <span style={{ color: 'var(--red)', fontWeight: 700 }}>{overdue} overdue · </span>
                      ) : null}
                      {open} open
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {/* RIGHT */}
        <div className="dash-col">
          <SectionCard
            title={
              <>
                Crew workload
                <span className="gql-tag" title="Fetched with client.graphql(tenantId, …) in a single request">
                  GraphQL
                </span>
              </>
            }
            subtitle={
              crew
                ? `${activeTechs.length} active technicians · ${techStats.reduce((sum, t) => sum + t.plannedHours, 0).toFixed(1)} planned h on open jobs`
                : 'Planned hours and open jobs per technician.'
            }
            action={
              <Link to="/team" className="btn btn-ghost btn-sm">
                Team <Icon name="chevronRight" size={13} />
              </Link>
            }
          >
            {crewQ.isLoading ? (
              <SkeletonRows count={4} height={34} />
            ) : crewQ.isError ? (
              <ErrorState
                title="Crew insight unavailable"
                message={errorMessage(crewQ.error, 'The GraphQL query did not complete.')}
                onRetry={() => crewQ.refetch()}
              />
            ) : crewRows.length === 0 ? (
              <EmptyState icon="team" title="No active technicians">
                Add a technician to start planning crew workload.
              </EmptyState>
            ) : (
              <>
                <div className="crew-list">
                  {crewRows.map(({ tech, hours, jobs, shifts }) => {
                    const shiftBits = Object.entries(shifts)
                      .map(([k, n]) => `${n} ${k.replace('_', ' ')}`)
                      .join(' · ');
                    return (
                      <div className="crew-row" key={tech.id}>
                        <Avatar name={tech.name} size="md" />
                        <div className="crew-main">
                          <div className="crew-name-line">
                            <span className="crew-name">
                              {tech.name}
                              {shiftBits ? <span className="crew-shift">{shiftBits}</span> : null}
                            </span>
                            <span className="crew-role">{tech.role === 'lead' ? 'Lead' : tech.role}</span>
                          </div>
                          <div className="crew-track" role="presentation">
                            <div
                              className={`crew-fill${hours > 32 ? ' over' : hours >= 20 ? ' hot' : ''}`}
                              style={{ width: `${Math.max(hours > 0 ? 4 : 0, Math.round((hours / maxHours) * 100))}%` }}
                            />
                          </div>
                        </div>
                        <div className="crew-stat">
                          <b>{hours.toFixed(1)} h</b>
                          {jobs} open {jobs === 1 ? 'job' : 'jobs'}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="divider" />
                <div className="row-between">
                  <span className="mono" style={{ fontSize: 9.5, color: 'var(--faint)', letterSpacing: '0.04em' }}>
                    workOrders → techniciansConnection · edge props shift, plannedHours
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => crewQ.refetch()}
                    aria-label="Refresh crew workload"
                    title="Refresh crew workload"
                  >
                    <Icon name="refresh" size={13} />
                  </button>
                </div>
                {crew?.error ? (
                  <p className="field-hint" style={{ marginTop: 6 }}>
                    GraphQL returned an error ({crew.error}) — showing the REST relationship fallback.
                  </p>
                ) : null}
              </>
            )}
          </SectionCard>

          <SectionCard
            title="SLA &amp; safety"
            subtitle="v2 fields in action: slaHours targets and safetyRisk on every open job."
          >
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="kpi-label">SLA adherence · closed jobs</span>
              <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>
                {stats.slaAdherence === null ? '—' : `${stats.slaAdherence}%`}
              </span>
            </div>
            <div className="crew-track" style={{ height: 8 }} role="presentation">
              <div
                className="crew-fill"
                style={{
                  width: `${stats.slaAdherence ?? 0}%`,
                  background: (stats.slaAdherence ?? 100) >= 80 ? 'var(--green)' : 'var(--amber)',
                }}
              />
            </div>
            <p className="field-hint" style={{ marginTop: 6 }}>
              {stats.slaClosedTotal === 0
                ? 'No completed work orders with a completion time yet.'
                : `${stats.slaClosedOnTime} of ${stats.slaClosedTotal} closed jobs were signed off on or before their due date.`}
            </p>
            <div className="divider" />
            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <span className="kpi-label" style={{ marginRight: 2 }}>Open safety risk</span>
              <span className="pill pill-red">{riskCounts.high} high</span>
              <span className="pill pill-amber">{riskCounts.medium} medium</span>
              <span className="pill pill-green">{riskCounts.low} low</span>
              {riskCounts.unset > 0 ? <span className="pill pill-slate">{riskCounts.unset} unset</span> : null}
            </div>
            <p className="field-hint">
              {riskCounts.high > 0
                ? `${riskCounts.high} open ${riskCounts.high === 1 ? 'job carries' : 'jobs carry'} a high safety risk — brief the crew before dispatch.`
                : 'No open jobs are flagged high safety risk.'}
            </p>
            <div className="divider" />
            <div className="row" style={{ gap: 6 }}>
              <span className="kpi-label" style={{ marginRight: 2 }}>Asset condition</span>
              {ASSET_CONDITIONS.map((c) => (
                <span
                  key={c}
                  className={`pill pill-${c === 'good' ? 'green' : c === 'fair' ? 'amber' : c === 'poor' ? 'orange' : 'red'}`}
                >
                  {CONDITION_LABEL[c]} {conditionCounts[c]}
                </span>
              ))}
            </div>
          </SectionCard>

          <SectionCard
            title="Recent inspections"
            subtitle="Latest sign-offs across all work orders."
            action={
              recentInspections.length > 0 ? (
                <span className="mono" style={{ fontSize: 9.5, color: 'var(--faint)' }}>
                  {recentInspections.length} latest
                </span>
              ) : undefined
            }
          >
            {recentInspections.length === 0 ? (
              <EmptyState icon="clipboard" title="No inspections logged yet">
                Open a work order and use “Log inspection” to record the first sign-off.
              </EmptyState>
            ) : (
              <div className="feed">
                {recentInspections.map(({ inspection, workOrderId, workOrderTitle }) => (
                  <Link key={inspection.id} to={`/work-orders/${workOrderId}`} className="feed-item">
                    <span className={`feed-icon ${inspection.passed ? 'pass' : 'fail'}`}>
                      <Icon name={inspection.passed ? 'check' : 'x'} size={14} />
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span className="feed-title" style={{ display: 'block' }}>
                        {inspection.summary}
                      </span>
                      <span className="feed-meta">
                        <span>
                          {workOrderTitle.slice(0, 42)}
                          {workOrderTitle.length > 42 ? '…' : ''}
                        </span>
                        <span>·</span>
                        <span>{formatDateTime(inspection.inspectedAt)}</span>
                        <span>·</span>
                        <span style={{ color: inspection.passed ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
                          {inspection.passed ? 'Passed' : 'Failed'}
                        </span>
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
