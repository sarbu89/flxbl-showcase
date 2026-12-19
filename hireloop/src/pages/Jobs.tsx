import { useMemo, useState } from 'preact/hooks';
import type { Job, JobStatus } from '../flxbl/_generated';
import { Icon } from '../components/Icon';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  JobStatusBadge,
  PageHeader,
  ScoreStars,
  SourcePill,
  StageBadge,
  TierBadge,
} from '../components/ui';
import { useAppPanels } from '../components/AppPanels';
import { NewApplicationModal, NewJobModal } from '../components/modals';
import { errorMessage } from '../lib/auth';
import { updateJobStatus } from '../lib/actions';
import {
  appsForJob,
  candidateForApp,
  clientForJob,
  useAuth,
  useToast,
  useWorkspace,
} from '../lib/store';
import {
  EMPLOYMENT_LABEL,
  JOB_STATUS_LABEL,
  SENIORITY_LABEL,
  SOURCE_META,
  STAGE_ORDER,
  WORK_MODE_LABEL,
  fmtDate,
  fmtDateShort,
  formatSalary,
  relativeDays,
} from '../lib/format';

const STATUS_FILTERS: Array<{ value: 'all' | JobStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'closed', label: 'Closed' },
];

export function Jobs() {
  const { data } = useWorkspace();
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all');
  const [query, setQuery] = useState('');
  const [newOpen, setNewOpen] = useState(false);

  const counts = useMemo(
    () => ({
      all: data.jobs.length,
      open: data.jobs.filter((j) => j.status === 'open').length,
      on_hold: data.jobs.filter((j) => j.status === 'on_hold').length,
      closed: data.jobs.filter((j) => j.status === 'closed').length,
    }),
    [data.jobs],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.jobs
      .filter((j) => (statusFilter === 'all' ? true : j.status === statusFilter))
      .filter((j) => {
        if (!q) return true;
        const client = clientForJob(data, j.id);
        return (
          j.title.toLowerCase().includes(q) ||
          (j.location || '').toLowerCase().includes(q) ||
          (client?.companyName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.openedAt || b.createdAt).getTime() - new Date(a.openedAt || a.createdAt).getTime());
  }, [data, statusFilter, query]);

  return (
    <div class="jobs-page">
      <PageHeader
        eyebrow="Requisitions"
        title="Jobs"
        subtitle="Open roles, live pipelines and the briefs behind them."
        actions={
          <button type="button" class="btn btn-primary" onClick={() => setNewOpen(true)} data-testid="jobs-new">
            <Icon name="plus" size={15} /> New job
          </button>
        }
      />

      <div class="toolbar jobs-toolbar">
        <div class="chip-tabs" role="tablist" aria-label="Filter jobs by status">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === f.value}
              class={`chip-tab${statusFilter === f.value ? ' is-active' : ''}`}
              onClick={() => setStatusFilter(f.value)}
              data-testid={`jobs-filter-${f.value}`}
            >
              {f.label} <span class="chip-tab-count">{counts[f.value]}</span>
            </button>
          ))}
        </div>
        <div class="search-wrap">
          <Icon name="search" size={15} />
          <input
            type="search"
            class="search-input"
            placeholder="Search roles, clients or locations…"
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
            aria-label="Search jobs"
            data-testid="jobs-search"
          />
        </div>
        <span class="toolbar-count" data-testid="jobs-count">{filtered.length} role{filtered.length === 1 ? '' : 's'}</span>
      </div>

      {filtered.length === 0 ? (
        <div class="card">
          <EmptyState
            icon="briefcase"
            title={data.jobs.length === 0 ? 'No roles yet' : 'No roles match those filters'}
            copy={
              data.jobs.length === 0
                ? 'Open your first role against a client and start building a pipeline.'
                : 'Try another status or clear the search.'
            }
            action={
              data.jobs.length === 0 ? (
                <button type="button" class="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
                  <Icon name="plus" size={14} /> New job
                </button>
              ) : (
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  onClick={() => {
                    setStatusFilter('all');
                    setQuery('');
                  }}
                >
                  Clear filters
                </button>
              )
            }
          />
        </div>
      ) : (
        <div class="job-grid" data-testid="jobs-grid">
          {filtered.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      )}

      <NewJobModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function JobCard({ job }: { job: Job }) {
  const { data } = useWorkspace();
  const client = clientForJob(data, job.id);
  const apps = appsForJob(data, job.id);
  const active = apps.filter((a) => a.stage !== 'rejected' && a.stage !== 'hired').length;
  const hired = apps.filter((a) => a.stage === 'hired').length;
  return (
    <a class={`job-card job-card-${job.status}`} href={`#/jobs/${job.id}`} data-testid={`job-card-${job.id}`}>
      <div class="job-card-top">
        <span class="client-mark" aria-hidden="true">{(client?.companyName || '??').slice(0, 2).toUpperCase()}</span>
        <div class="job-card-client">
          <span class="job-card-company">{client?.companyName || 'Unassigned client'}</span>
          <span class="job-card-industry">{client?.industry || '—'}</span>
        </div>
        <JobStatusBadge status={job.status} />
      </div>

      <h2 class="job-card-title">{job.title}</h2>

      <div class="job-card-meta">
        <span><Icon name="pin" size={13} /> {job.location || 'Location TBD'}</span>
        <span><Icon name="briefcase" size={13} /> {WORK_MODE_LABEL[job.workMode]} · {EMPLOYMENT_LABEL[job.employmentType]}</span>
        <span><Icon name="users" size={13} /> {SENIORITY_LABEL[job.seniority]}</span>
      </div>

      <div class="job-card-pay">
        <span class="pay-range">{formatSalary(job.salaryMin, job.salaryMax, job.employmentType)}</span>
        {job.equityBand && (
          <span class="equity-pill" title="Equity band (schema v2)"><Icon name="spark" size={11} /> {job.equityBand}</span>
        )}
      </div>

      <div class="job-card-foot">
        <div class="job-card-apps">
          <span class="job-apps-num">{apps.length}</span>
          <span class="job-apps-label">applicant{apps.length === 1 ? '' : 's'}</span>
          <span class="job-card-apps-sub">
            {active} active{hired > 0 ? ` · ${hired} hired` : ''}
          </span>
        </div>
        <span class="job-card-open">
          View role <Icon name="arrowRight" size={14} />
        </span>
      </div>
    </a>
  );
}

// ---------------------------------------------------------------------------
// Job detail
// ---------------------------------------------------------------------------
export function JobDetail({ id }: { id: string }) {
  const { data, update } = useWorkspace();
  const { db } = useAuth();
  const toast = useToast();
  const { openApp, panels } = useAppPanels();
  const [addOpen, setAddOpen] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const job = data.jobs.find((j) => j.id === id);
  const apps = useMemo(() => (job ? appsForJob(data, job.id) : []), [data, job]);
  const client = job ? clientForJob(data, job.id) : undefined;

  if (!job) {
    return (
      <div class="card">
        <EmptyState
          icon="briefcase"
          title="We couldn’t find that role"
          copy="It may belong to another workspace, or it may no longer exist."
          action={
            <a class="btn btn-outline btn-sm" href="#/jobs">
              Back to jobs
            </a>
          }
        />
      </div>
    );
  }

  const sorted = [...apps].sort((a, b) => new Date(b.appliedAt || b.createdAt).getTime() - new Date(a.appliedAt || a.createdAt).getTime());
  const inInterview = apps.filter((a) => a.stage === 'interview').length;
  const offers = apps.filter((a) => a.stage === 'offer').length;
  const hired = apps.filter((a) => a.stage === 'hired').length;
  const avgScore = apps.filter((a) => a.score != null).reduce((sum, a) => sum + (a.score || 0), 0) / Math.max(1, apps.filter((a) => a.score != null).length);
  const stageCounts = STAGE_ORDER.map((s) => ({ stage: s, count: apps.filter((a) => a.stage === s).length }));
  const activeCount = apps.filter((a) => a.stage !== 'rejected').length;

  async function changeStatus(next: JobStatus) {
    if (!job || next === job.status) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      const updated = await updateJobStatus(db, job.id, { status: next });
      update((w) => ({ ...w, jobs: w.jobs.map((j) => (j.id === updated.id ? { ...j, ...updated } : j)) }));
      toast.push(`${job.title} is now ${JOB_STATUS_LABEL[next].toLowerCase()}.`);
    } catch (err) {
      setStatusError(errorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <div class="job-detail">
      <PageHeader
        back={{ label: 'All jobs', href: '#/jobs' }}
        eyebrow={client?.companyName || 'Role'}
        title={job.title}
        subtitle={`${job.location || 'Location TBD'} · ${WORK_MODE_LABEL[job.workMode]} · ${EMPLOYMENT_LABEL[job.employmentType]} · ${SENIORITY_LABEL[job.seniority]}`}
        actions={
          <button type="button" class="btn btn-primary" onClick={() => setAddOpen(true)} data-testid="job-add-application">
            <Icon name="plus" size={15} /> Add application
          </button>
        }
      />

      {statusError && <ErrorBanner message={statusError} />}

      <section class="kpi-grid job-stats" aria-label="Role metrics">
        <div class="card mini-stat">
          <span class="mini-stat-label">Applications</span>
          <span class="mini-stat-value" data-testid="job-stat-applications">{apps.length}</span>
          <span class="mini-stat-sub">{activeCount} active · {apps.filter((a) => a.stage === 'rejected').length} closed</span>
        </div>
        <div class="card mini-stat">
          <span class="mini-stat-label">In interview</span>
          <span class="mini-stat-value">{inInterview}</span>
          <span class="mini-stat-sub">Panel and final stages</span>
        </div>
        <div class="card mini-stat">
          <span class="mini-stat-label">Offers & hires</span>
          <span class="mini-stat-value">{offers + hired}</span>
          <span class="mini-stat-sub">{offers} open offer{offers === 1 ? '' : 's'} · {hired} hired</span>
        </div>
        <div class="card mini-stat">
          <span class="mini-stat-label">Average score</span>
          <span class="mini-stat-value">{apps.some((a) => a.score != null) ? avgScore.toFixed(1) : '—'}</span>
          <span class="mini-stat-sub">Across {apps.filter((a) => a.score != null).length} scored application{apps.filter((a) => a.score != null).length === 1 ? '' : 's'}</span>
        </div>
      </section>

      <div class="detail-grid">
        <div class="detail-main">
          <article class="card">
            <div class="card-head">
              <div>
                <p class="eyebrow">Pipeline for this role</p>
                <h2 class="card-title">Applications</h2>
              </div>
              <div class="stage-mini-summary" aria-label="Applications by stage">
                {stageCounts.map((s) => (
                  <span key={s.stage} class="stage-mini" title={`${s.count} ${s.stage}`}>
                    <span class={`stage-dot stage-dot-${s.stage}`} aria-hidden="true" /> {s.count}
                  </span>
                ))}
              </div>
            </div>

            {sorted.length === 0 ? (
              <EmptyState
                icon="users"
                title="No applications for this role yet"
                copy="Add a candidate from the talent pool, or create a brand-new one from the candidate directory."
                action={
                  <button type="button" class="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={14} /> Add application
                  </button>
                }
              />
            ) : (
              <div class="table-scroll">
                <table class="data-table" data-testid="job-applications-table">
                  <thead>
                    <tr>
                      <th scope="col">Candidate</th>
                      <th scope="col">Stage</th>
                      <th scope="col">Score</th>
                      <th scope="col">Source</th>
                      <th scope="col">Applied</th>
                      <th scope="col"><span class="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map((app) => {
                      const cand = candidateForApp(data, app.id);
                      return (
                        <tr key={app.id} data-testid={`job-app-${app.id}`}>
                          <td>
                            <button type="button" class="table-person" onClick={() => openApp(app.id)}>
                              <Avatar name={cand?.name} size={32} />
                              <span>
                                <span class="table-person-name">{cand?.name || 'Unknown candidate'}</span>
                                <span class="table-person-sub">{cand?.headline || '—'}</span>
                              </span>
                            </button>
                          </td>
                          <td><StageBadge stage={app.stage} /></td>
                          <td><ScoreStars score={app.score} size={12} showValue /></td>
                          <td>{cand ? <SourcePill source={cand.source} /> : '—'}</td>
                          <td class="table-date">{fmtDateShort(app.appliedAt)}</td>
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
            )}
          </article>

          <article class="card role-brief-card">
            <div class="card-head">
              <div>
                <p class="eyebrow">The brief</p>
                <h2 class="card-title">Role details</h2>
              </div>
              <JobStatusBadge status={job.status} />
            </div>
            <dl class="fact-grid">
              <div class="fact">
                <dt>Location</dt>
                <dd>{job.location || '—'}</dd>
              </div>
              <div class="fact">
                <dt>Work mode</dt>
                <dd>{WORK_MODE_LABEL[job.workMode]}</dd>
              </div>
              <div class="fact">
                <dt>Employment</dt>
                <dd>{EMPLOYMENT_LABEL[job.employmentType]}</dd>
              </div>
              <div class="fact">
                <dt>Seniority</dt>
                <dd>{SENIORITY_LABEL[job.seniority]}</dd>
              </div>
              <div class="fact">
                <dt>Compensation</dt>
                <dd>{formatSalary(job.salaryMin, job.salaryMax, job.employmentType)}{job.employmentType !== 'contract' ? ' / year' : ''}</dd>
              </div>
              <div class="fact">
                <dt>Equity band <span class="v2-tag">v2</span></dt>
                <dd>{job.equityBand || 'Not set'}</dd>
              </div>
              <div class="fact">
                <dt>Opened</dt>
                <dd>{fmtDate(job.openedAt)}{job.openedAt ? ` · ${relativeDays(job.openedAt)}` : ''}</dd>
              </div>
              <div class="fact">
                <dt>Client account</dt>
                <dd>{client?.companyName || '—'} {client && <TierBadge tier={client.tier} />}</dd>
              </div>
            </dl>
          </article>
        </div>

        <aside class="detail-side">
          <article class="card side-card">
            <p class="eyebrow">Role status</p>
            <label class="field-label" for="job-status-select">Availability</label>
            <select
              id="job-status-select"
              class="input"
              value={job.status}
              disabled={statusBusy}
              onChange={(e) => void changeStatus(e.currentTarget.value as JobStatus)}
              data-testid="job-status-select"
            >
              {(['open', 'on_hold', 'closed'] as JobStatus[]).map((s) => (
                <option key={s} value={s}>{JOB_STATUS_LABEL[s]}</option>
              ))}
            </select>
            <p class="field-hint">
              {job.status === 'open'
                ? 'Visible as an open role on the dashboard; new applications land in Sourced.'
                : job.status === 'on_hold'
                  ? 'Kept in the list but flagged on hold — pipeline stays intact.'
                  : 'Closed roles keep their history; reopen any time.'}
            </p>
          </article>

          <article class="card side-card client-side-card">
            <p class="eyebrow">Client</p>
            <h3 class="side-title">{client?.companyName || 'Unassigned client'}</h3>
            <p class="side-sub">{client?.industry || '—'}</p>
            {client && <div class="client-side-tier"><TierBadge tier={client.tier} /></div>}
            <div class="contact-block">
              <span class="contact-name">{client?.contactName || 'No contact on file'}</span>
              {client?.contactEmail && (
                <a class="contact-email" href={`mailto:${client.contactEmail}`}>
                  <Icon name="mail" size={13} /> {client.contactEmail}
                </a>
              )}
            </div>
            {client?.notes && <p class="side-notes">{client.notes}</p>}
            <a class="link-button small" href="#/clients">
              All clients <Icon name="arrowRight" size={12} />
            </a>
          </article>

          <article class="card side-card activity-side">
            <p class="eyebrow">Source mix</p>
            <h3 class="side-title">Where applicants came from</h3>
            {sorted.length === 0 ? (
              <p class="muted small">No applications yet.</p>
            ) : (
              <ul class="side-bars">
                {(['linkedin', 'referral', 'website', 'event', 'outbound'] as const).map((s) => {
                  const n = sorted.filter((a) => candidateForApp(data, a.id)?.source === s).length;
                  if (n === 0) return null;
                  return (
                    <li key={s}>
                      <span class="side-bar-label"><SourcePill source={s} /></span>
                      <span class="side-bar-track"><span class={`side-bar-fill source-fill-${s}`} style={{ width: `${Math.round((n / sorted.length) * 100)}%` }} /></span>
                      <span class="side-bar-n">{n}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        </aside>
      </div>

      <NewApplicationModal open={addOpen} onClose={() => setAddOpen(false)} presetJobId={job.id} />
      {panels}
    </div>
  );
}
