import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Avatar, EmptyState, ErrorBanner, OutcomeBadge, Skeleton, SourcePill, StageBadge } from '../components/ui';
import { useAppPanels } from '../components/AppPanels';
import {
  candidateForApp,
  clientForJob,
  jobForApp,
  useAuth,
  useWorkspace,
  type Workspace,
} from '../lib/store';
import {
  FORMAT_LABEL,
  SOURCE_META,
  SOURCE_ORDER,
  STAGE_META,
  STAGE_ORDER,
  fmtDateTime,
  fmtTime,
  greeting,
  relativeDays,
  startOfWeekMs,
  weekRangeLabel,
} from '../lib/format';
import type { Application, ApplicationStage, Candidate, Client, Interview, Job } from '../flxbl/_generated';
import { navigate } from '../lib/router';

interface FunnelData {
  total: number;
  sourced: number;
  screening: number;
  interview: number;
  offer: number;
  hired: number;
  rejected: number;
  appsAggregate?: { count?: number; _avg?: { score?: number | null } | null } | null;
}

const FUNNEL_QUERY = `query StageFunnel {
  total: applicationsCount
  sourced: applicationsCount(where: { stage: sourced })
  screening: applicationsCount(where: { stage: screening })
  interview: applicationsCount(where: { stage: interview })
  offer: applicationsCount(where: { stage: offer })
  hired: applicationsCount(where: { stage: hired })
  rejected: applicationsCount(where: { stage: rejected })
  appsAggregate: applicationsAggregate { count _avg { score } }
}`;

const FUNNEL_STAGES: ApplicationStage[] = ['sourced', 'screening', 'interview', 'offer', 'hired'];

export function Overview() {
  const { session, db } = useAuth();
  const { data, revision } = useWorkspace();
  const { openApp, panels } = useAppPanels();
  const [funnel, setFunnel] = useState<FunnelData | null>(null);
  const [funnelError, setFunnelError] = useState<string | null>(null);
  const [funnelLoading, setFunnelLoading] = useState(true);
  const [funnelTick, setFunnelTick] = useState(0);
  const requestRef = useRef(0);

  useEffect(() => {
    const reqId = (requestRef.current += 1);
    setFunnelLoading(true);
    setFunnelError(null);
    db.graphql<FunnelData>(session.tenantId, FUNNEL_QUERY)
      .then((res) => {
        if (reqId !== requestRef.current) return;
        if (res.errors && res.errors.length > 0) throw new Error(res.errors[0]?.message || 'GraphQL query failed');
        if (!res.data) throw new Error('GraphQL returned no data');
        setFunnel(res.data);
      })
      .catch((err) => {
        if (reqId !== requestRef.current) return;
        setFunnelError(err instanceof Error ? err.message : 'GraphQL insight failed to load');
      })
      .finally(() => {
        if (reqId === requestRef.current) setFunnelLoading(false);
      });
  }, [db, session.tenantId, revision, funnelTick]);

  const derived = useMemo(() => deriveOverview(data), [data]);

  return (
    <div class="overview">
      <header class="page-header overview-head">
        <div class="page-header-main">
          <p class="eyebrow">{weekRangeLabel()} · {session.tenantName}</p>
          <h1 class="page-title" data-testid="overview-greeting">
            {greeting()}, {session.userName.split(' ')[0]}.
          </h1>
          <p class="page-subtitle">
            Here’s how your hiring loop is moving at {session.tenantName} this week — {derived.openJobs} open roles,{' '}
            {derived.upcoming.length} interviews on the calendar.
          </p>
        </div>
        <div class="page-header-actions">
          <a class="btn btn-outline" href="#/pipeline" data-testid="overview-open-pipeline">
            Open pipeline <Icon name="arrowRight" size={14} />
          </a>
        </div>
      </header>

      <section class="kpi-grid" aria-label="Key hiring metrics">
        <KpiCard
          label="Open roles"
          value={derived.openJobs}
          icon="briefcase"
          tone="pine"
          foot={
            <>
              <strong>{derived.appsOnOpenJobs}</strong> applications across open roles
            </>
          }
          sub={`${derived.onHold} on hold · ${derived.closed} closed`}
          testId="kpi-open-jobs"
        />
        <KpiCard
          label="In the pipeline"
          value={derived.activeApps}
          icon="pipeline"
          tone="ember"
          foot={
            <>
              <strong>{derived.inInterview}</strong> in interview · <strong>{derived.offers}</strong> at offer
            </>
          }
          sub={`${derived.newThisWeek} added this week`}
          testId="kpi-pipeline"
        />
        <KpiCard
          label="Interviews this week"
          value={derived.upcoming.length}
          icon="calendar"
          tone="gold"
          foot={
            <>
              next 7 days · <strong>{derived.upcomingPending}</strong> awaiting outcome
            </>
          }
          sub={derived.nextInterview ? `Next: ${derived.nextInterview}` : 'Nothing on the calendar yet'}
          testId="kpi-interviews"
        />
        <KpiCard
          label="Offers & hires"
          value={derived.offers + derived.hired}
          icon="spark"
          tone="moss"
          foot={
            <>
              <strong>{derived.offers}</strong> open offers · <strong>{derived.hired}</strong> hired
            </>
          }
          sub={derived.hiredThisQuarter > 0 ? `${derived.hiredThisQuarter} hired this quarter` : 'Offer stage and beyond'}
          testId="kpi-offers"
        />
      </section>

      <section class="overview-grid overview-grid-top">
        {/* Stage funnel — GraphQL */}
        <article class="card funnel-card" data-testid="funnel-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">Pipeline insight</p>
              <h2 class="card-title">Stage funnel</h2>
              <p class="card-sub">Live counts from the tenant GraphQL API.</p>
            </div>
            <span class="chip-gql" title="This query ran against /api/v1/dynamic-gql/{tenantId}">
              <span class="gql-dot" aria-hidden="true" /> GraphQL
            </span>
          </div>

          {funnelLoading && !funnel && (
            <div class="funnel-skeleton" aria-busy="true" aria-label="Loading stage funnel">
              {FUNNEL_STAGES.map((s) => (
                <div class="funnel-row" key={s}>
                  <Skeleton w="72px" h={13} />
                  <Skeleton w="100%" h={22} r={8} />
                  <Skeleton w="34px" h={20} />
                </div>
              ))}
            </div>
          )}

          {funnelError && !funnel && (
            <ErrorBanner message={`Stage funnel: ${funnelError}`} onRetry={() => setFunnelTick((t) => t + 1)} />
          )}

          {funnel && (
            <>
              <div class="funnel-body">
                {FUNNEL_STAGES.map((stage) => {
                  const count = funnel[stage] ?? 0;
                  const base = funnel.sourced || funnel.total || 1;
                  const pctOfSourced = Math.round((count / base) * 100);
                  const width = Math.max(count > 0 ? 4 : 0, Math.round((count / base) * 100));
                  return (
                    <div class="funnel-row" key={stage} data-testid={`funnel-row-${stage}`}>
                      <span class="funnel-label">
                        <span class={`stage-dot stage-dot-${stage}`} aria-hidden="true" />
                        {STAGE_META[stage].label}
                      </span>
                      <div class="funnel-track">
                        <div class={`funnel-bar funnel-bar-${stage}`} style={{ width: `${width}%` }} />
                      </div>
                      <span class="funnel-count" data-testid={`funnel-count-${stage}`}>{count}</span>
                      <span class="funnel-conv" title={`${pctOfSourced}% of sourced`}>{pctOfSourced}%</span>
                    </div>
                  );
                })}
              </div>
              <div class="funnel-foot">
                <span class="funnel-total"><strong>{funnel.total}</strong> applications tracked</span>
                <span class="funnel-closed"><span class="stage-dot stage-dot-rejected" aria-hidden="true" /> {funnel.rejected} closed / rejected</span>
                {funnel.appsAggregate?._avg?.score != null && (
                  <span class="funnel-avg">Avg. score <strong>{Number(funnel.appsAggregate._avg.score).toFixed(1)}</strong> / 5</span>
                )}
                {funnelError && (
                  <button class="link-button tiny" onClick={() => setFunnelTick((t) => t + 1)}>
                    Refresh failed — retry
                  </button>
                )}
              </div>
            </>
          )}
        </article>

        {/* Source mix */}
        <article class="card source-card" data-testid="source-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">Where they come from</p>
              <h2 class="card-title">Source mix</h2>
              <p class="card-sub">Candidates in the pipeline, by how they were found.</p>
            </div>
          </div>
          <div class="source-body">
            <Donut sources={derived.sources} total={derived.sourceTotal} />
            <ul class="legend" aria-label="Applications by source">
              {derived.sources.map((s) => (
                <li class="legend-row" key={s.key}>
                  <span class="legend-dot" style={{ background: s.color }} aria-hidden="true" />
                  <span class="legend-label">{s.label}</span>
                  <span class="legend-count">{s.count}</span>
                  <span class="legend-pct">{s.pct}%</span>
                </li>
              ))}
              {derived.sources.length === 0 && (
                <li class="legend-empty">No sourced candidates yet.</li>
              )}
            </ul>
          </div>
          <p class="card-footnote">
            <Icon name="spark" size={12} /> Referrals convert best when the brief is sharp — keep source honest on every candidate.
          </p>
        </article>
      </section>

      <section class="overview-grid overview-grid-mid">
        {/* Upcoming interviews */}
        <article class="card upcoming-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">On the calendar</p>
              <h2 class="card-title">Upcoming interviews</h2>
            </div>
            <a class="link-button small" href="#/interviews">All interviews <Icon name="arrowRight" size={12} /></a>
          </div>
          {derived.upcoming.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="No interviews in the next seven days"
              copy="Open an application from the pipeline and schedule the next conversation."
              action={<a class="btn btn-sm btn-outline" href="#/pipeline">Go to pipeline</a>}
            />
          ) : (
            <ul class="upcoming-list">
              {derived.upcoming.slice(0, 4).map((row) => (
                <li key={row.interview.id}>
                  <button type="button" class="upcoming-row" onClick={() => openApp(row.app.id)} data-testid={`upcoming-interview-${row.app.id}`}>
                    <span class="date-tile" aria-hidden="true">
                      <span class="date-tile-dow">{row.when.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                      <span class="date-tile-day">{row.when.getDate()}</span>
                      <span class="date-tile-mon">{row.when.toLocaleDateString('en-GB', { month: 'short' })}</span>
                    </span>
                    <span class="upcoming-main">
                      <span class="upcoming-name">{row.cand?.name || 'Candidate'}</span>
                      <span class="upcoming-role">{row.job?.title || 'Role'}{row.client ? ` · ${row.client.companyName}` : ''}</span>
                      <span class="upcoming-meta">
                        <span><Icon name={row.interview.format === 'phone' ? 'phone' : row.interview.format === 'onsite' ? 'pin' : 'video'} size={12} /> {FORMAT_LABEL[row.interview.format]}</span>
                        <span>{fmtTime(row.interview.scheduledAt)} · {row.interview.interviewer || 'Interviewer TBD'}</span>
                      </span>
                    </span>
                    <span class="upcoming-side">
                      <span class="upcoming-rel">{relativeDays(row.interview.scheduledAt)}</span>
                      <OutcomeBadge outcome={row.interview.outcome} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Open roles */}
        <article class="card roles-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">Roles in play</p>
              <h2 class="card-title">Open roles</h2>
            </div>
            <a class="link-button small" href="#/jobs">All jobs <Icon name="arrowRight" size={12} /></a>
          </div>
          {derived.openRoles.length === 0 ? (
            <EmptyState icon="briefcase" title="No open roles" copy="Open a new role against one of your clients to start a pipeline." action={<a class="btn btn-sm btn-outline" href="#/jobs">Go to jobs</a>} />
          ) : (
            <ul class="role-list">
              {derived.openRoles.slice(0, 5).map((row) => (
                <li key={row.job.id}>
                  <a class="role-row" href={`#/jobs/${row.job.id}`} data-testid={`overview-role-${row.job.id}`}>
                    <span class={`role-mark role-mark-${row.clientTone}`} aria-hidden="true">{row.clientInitials}</span>
                    <span class="role-main">
                      <span class="role-title">{row.job.title}</span>
                      <span class="role-sub">{row.client?.companyName || 'Unassigned'} · {row.job.location || 'Location TBD'} · {row.job.workMode}</span>
                    </span>
                    <span class="role-side">
                      <span class="role-apps" title={`${row.apps} application${row.apps === 1 ? '' : 's'}`}>{row.apps}</span>
                      <span class="role-apps-label">apps</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      <section class="overview-grid overview-grid-bottom">
        <article class="card recent-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">Latest movement</p>
              <h2 class="card-title">Recent applications</h2>
            </div>
            <a class="link-button small" href="#/pipeline">Pipeline <Icon name="arrowRight" size={12} /></a>
          </div>
          {derived.recent.length === 0 ? (
            <EmptyState icon="users" title="No applications yet" copy="Add your first candidate to a role to start the loop." />
          ) : (
            <ul class="recent-list">
              {derived.recent.map((row) => (
                <li key={row.app.id}>
                  <button type="button" class="recent-row" onClick={() => openApp(row.app.id)}>
                    <Avatar name={row.cand?.name} size={34} />
                    <span class="recent-main">
                      <span class="recent-line">
                        <strong>{row.cand?.name || 'Candidate'}</strong> applied to <em>{row.job?.title || 'a role'}</em>
                      </span>
                      <span class="recent-sub">{row.client?.companyName || 'Unassigned client'} · via {row.cand ? SOURCE_META[row.cand.source]?.label : '—'}</span>
                    </span>
                    <StageBadge stage={row.app.stage} />
                    <span class="recent-time">{relativeDays(row.app.appliedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article class="card note-card">
          <p class="eyebrow">Recruiter’s desk</p>
          <h2 class="card-title">Today at a glance</h2>
          <div class="desk-list">
            <div class="desk-item">
              <span class="desk-num">{derived.awaitingOutcome}</span>
              <span><strong>Awaiting feedback</strong><small>Interviews whose outcome is still pending</small></span>
            </div>
            <div class="desk-item">
              <span class="desk-num">{derived.needsScreening}</span>
              <span><strong>Need a first look</strong><small>Applications sitting in Screening</small></span>
            </div>
            <div class="desk-item">
              <span class="desk-num">{derived.visaNeeds}</span>
              <span><strong>Visa sponsorship needed</strong><small>From Candidate.visaSponsorship (schema v2)</small></span>
            </div>
            <div class="desk-item">
              <span class="desk-num">{derived.equityRoles}</span>
              <span><strong>Open roles with equity</strong><small>From Job.equityBand (schema v2)</small></span>
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-block" onClick={() => navigate('/pipeline')}>
            <Icon name="pipeline" size={15} /> Review the pipeline
          </button>
        </article>
      </section>

      {panels}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  tone,
  foot,
  sub,
  testId,
}: {
  label: string;
  value: number;
  icon: 'briefcase' | 'pipeline' | 'calendar' | 'spark';
  tone: string;
  foot: preact.JSX.Element | string;
  sub: string;
  testId?: string;
}) {
  return (
    <article class={`card kpi-card kpi-${tone}`} data-testid={testId}>
      <div class="kpi-top">
        <span class="kpi-label">{label}</span>
        <span class="kpi-icon" aria-hidden="true">
          <Icon name={icon} size={17} />
        </span>
      </div>
      <div class="kpi-value" data-testid={testId ? `${testId}-value` : undefined}>{value}</div>
      <p class="kpi-foot">{foot}</p>
      <p class="kpi-sub">{sub}</p>
    </article>
  );
}

const DONUT_COLORS: Record<string, string> = Object.fromEntries(SOURCE_ORDER.map((s) => [s, SOURCE_META[s].color]));
const CLIENT_TONES = ['pine', 'ember', 'sky', 'plum', 'moss', 'gold'] as const;

function clientTone(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return CLIENT_TONES[h % CLIENT_TONES.length];
}

function Donut({ sources, total }: { sources: Array<{ key: string; label: string; color: string; count: number; pct: number }>; total: number }) {
  const R = 50;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div class="donut-wrap">
      <svg viewBox="0 0 140 140" class="donut" role="img" aria-label={`Applications by source, ${total} total`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="#efeadf" stroke-width="16" />
        {sources.map((s) => {
          const len = total > 0 ? (s.count / total) * C : 0;
          const seg = Math.max(len - 2.5, 0);
          const el = (
            <circle
              key={s.key}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={s.color}
              stroke-width="16"
              stroke-dasharray={`${seg} ${C - seg}`}
              stroke-dashoffset={-offset}
              transform="rotate(-90 70 70)"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div class="donut-center">
        <span class="donut-num">{total}</span>
        <span class="donut-label">applications</span>
      </div>
    </div>
  );
}

interface UpcomingRow {
  interview: Interview;
  app: Application;
  cand: Candidate | undefined;
  job: Job | undefined;
  client: Client | undefined;
  when: Date;
}

function deriveOverview(data: Workspace) {
  const now = Date.now();
  const weekStart = startOfWeekMs(now);
  const weekEnd = now + 7 * 86400000;
  const openRoles = data.jobs
    .filter((j) => j.status === 'open')
    .map((j) => {
      const client = clientForJob(data, j.id);
      return {
        job: j,
        client,
        clientInitials: (client?.companyName || '??').slice(0, 2).toUpperCase(),
        clientTone: clientTone(client?.companyName || j.id),
        apps: data.applications.filter((a) => data.jobOf[a.id] === j.id).length,
      };
    })
    .sort((a, b) => b.apps - a.apps || a.job.title.localeCompare(b.job.title));

  const openJobIds = new Set(openRoles.map((r) => r.job.id));
  const activeApps = data.applications.filter((a) => a.stage !== 'rejected');
  const inInterview = data.applications.filter((a) => a.stage === 'interview').length;
  const offers = data.applications.filter((a) => a.stage === 'offer').length;
  const hired = data.applications.filter((a) => a.stage === 'hired').length;
  const newThisWeek = data.applications.filter((a) => a.appliedAt && new Date(a.appliedAt).getTime() >= weekStart).length;

  const upcoming: UpcomingRow[] = data.interviews
    .filter((iv) => iv.scheduledAt && new Date(iv.scheduledAt).getTime() >= now - 3600000 && new Date(iv.scheduledAt).getTime() <= weekEnd)
    .map((iv) => {
      const appId = data.interviewApp[iv.id];
      const app = data.applications.find((a) => a.id === appId);
      if (!app) return null;
      return {
        interview: iv,
        app,
        cand: candidateForApp(data, app.id),
        job: jobForApp(data, app.id),
        client: (() => {
          const job = jobForApp(data, app.id);
          return job ? clientForJob(data, job.id) : undefined;
        })(),
        when: new Date(iv.scheduledAt as string),
      };
    })
    .filter((x): x is UpcomingRow => x !== null)
    .sort((a, b) => a.when.getTime() - b.when.getTime());

  const sourcesMap: Record<string, number> = {};
  for (const a of data.applications) {
    const cand = candidateForApp(data, a.id);
    if (!cand) continue;
    sourcesMap[cand.source] = (sourcesMap[cand.source] || 0) + 1;
  }
  const sourceTotal = Object.values(sourcesMap).reduce((n, v) => n + v, 0);
  const sources = SOURCE_ORDER.filter((s) => (sourcesMap[s] || 0) > 0).map((s) => ({
    key: s,
    label: SOURCE_META[s].label,
    color: DONUT_COLORS[s],
    count: sourcesMap[s] || 0,
    pct: sourceTotal ? Math.round(((sourcesMap[s] || 0) / sourceTotal) * 100) : 0,
  }));

  const recent = [...data.applications]
    .sort((a, b) => new Date(b.appliedAt || b.createdAt).getTime() - new Date(a.appliedAt || a.createdAt).getTime())
    .slice(0, 5)
    .map((app) => {
      const job = jobForApp(data, app.id);
      return {
        app,
        cand: candidateForApp(data, app.id),
        job,
        client: job ? clientForJob(data, job.id) : undefined,
      };
    });

  const upcomingPending = upcoming.filter((r) => r.interview.outcome === 'pending' && r.when.getTime() <= weekEnd).length;
  const next = upcoming.find((r) => r.interview.outcome === 'pending');
  const quarterStart = new Date(new Date().getFullYear(), Math.floor(new Date().getMonth() / 3) * 3, 1).getTime();
  const hiredThisQuarter = data.applications.filter(
    (a) => a.stage === 'hired' && new Date(a.updatedAt || a.createdAt).getTime() >= quarterStart,
  ).length;

  // Candidate-level v2 signal for the desk card.
  const candidateSource = new Map<string, boolean>();
  for (const c of data.candidates) candidateSource.set(c.id, !!c.visaSponsorship);
  const visaNeeds = activeApps.filter((a) => candidateSource.get(data.candidateOf[a.id] || '')).length;

  return {
    openJobs: openRoles.length,
    onHold: data.jobs.filter((j) => j.status === 'on_hold').length,
    closed: data.jobs.filter((j) => j.status === 'closed').length,
    appsOnOpenJobs: data.applications.filter((a) => openJobIds.has(data.jobOf[a.id] || '')).length,
    activeApps: activeApps.length,
    inInterview,
    offers,
    hired,
    newThisWeek,
    upcoming,
    upcomingPending,
    nextInterview: next ? `${next.cand?.name || 'Candidate'} · ${fmtDateTime(next.interview.scheduledAt)}` : null,
    hiredThisQuarter,
    openRoles,
    sources,
    sourceTotal,
    recent,
    awaitingOutcome: data.interviews.filter((i) => i.outcome === 'pending').length,
    needsScreening: data.applications.filter((a) => a.stage === 'screening').length,
    visaNeeds,
    equityRoles: data.jobs.filter((j) => j.status === 'open' && j.equityBand && /[1-9]/.test(j.equityBand)).length,
  };
}
