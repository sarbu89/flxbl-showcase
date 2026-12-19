import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Candidate, Interview } from '../flxbl/_generated';
import { Icon } from '../components/Icon';
import {
  Avatar,
  EmptyState,
  OutcomeBadge,
  PageHeader,
  ScoreStars,
  SourcePill,
  StageBadge,
  VisaBadge,
} from '../components/ui';
import { useAppPanels } from '../components/AppPanels';
import { NewApplicationModal, NewCandidateModal } from '../components/modals';
import {
  appsForCandidate,
  candidateForApp,
  clientForJob,
  interviewsForApp,
  jobForApp,
  useWorkspace,
} from '../lib/store';
import {
  FORMAT_LABEL,
  SOURCE_META,
  SOURCE_ORDER,
  STAGE_META,
  avatarTone,
  fmtDate,
  fmtDateShort,
  fmtDateTime,
  initials,
  pluralize,
  relativeDays,
  titleCase,
} from '../lib/format';

const PAGE_SIZE = 9;

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function Candidates() {
  const { data } = useWorkspace();
  const [query, setQuery] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [source, setSource] = useState<string>('all');
  const [visa, setVisa] = useState<'all' | 'needs' | 'none'>('all');
  const [sort, setSort] = useState<'relevance' | 'name' | 'experience'>('relevance');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, selectedSkills, source, visa, sort]);

  const allSkills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of data.candidates) {
      for (const s of c.skills || []) {
        counts.set(s, (counts.get(s) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [data.candidates]);

  const shownSkills = useMemo(() => {
    const base = showAllSkills ? allSkills : allSkills.slice(0, 12);
    const extra = selectedSkills.filter((s) => !base.some(([x]) => x === s));
    return [...extra.map((s) => [s, allSkills.find(([x]) => x === s)?.[1] || 0] as [string, number]), ...base];
  }, [allSkills, showAllSkills, selectedSkills]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.candidates.filter((c) => {
      if (source !== 'all' && c.source !== source) return false;
      if (visa === 'needs' && !c.visaSponsorship) return false;
      if (visa === 'none' && c.visaSponsorship) return false;
      const skills = c.skills || [];
      if (selectedSkills.length > 0 && !selectedSkills.every((s) => skills.some((x) => x.toLowerCase() === s.toLowerCase()))) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.headline || '').toLowerCase().includes(q) ||
        (c.location || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        skills.some((s) => s.toLowerCase().includes(q))
      );
    });
    const activeCount = (c: Candidate) => appsForCandidate(data, c.id).length;
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'experience') list.sort((a, b) => (b.yearsExperience ?? 0) - (a.yearsExperience ?? 0));
    else {
      list.sort((a, b) => activeCount(b) - activeCount(a) || a.name.localeCompare(b.name));
    }
    return list;
  }, [data, query, selectedSkills, source, visa, sort]);

  const hasFilters = query.trim() !== '' || selectedSkills.length > 0 || source !== 'all' || visa !== 'all';

  function toggleSkill(skill: string) {
    setSelectedSkills((prev) => (prev.some((s) => s.toLowerCase() === skill.toLowerCase()) ? prev.filter((s) => s.toLowerCase() !== skill.toLowerCase()) : [...prev, skill]));
  }

  function clearFilters() {
    setQuery('');
    setSelectedSkills([]);
    setSource('all');
    setVisa('all');
  }

  return (
    <div class="candidates-page">
      <PageHeader
        eyebrow="Talent pool"
        title="Candidates"
        subtitle="The people you’ve met, the skills they bring, and where they are in the loop."
        actions={
          <button type="button" class="btn btn-primary" onClick={() => setNewOpen(true)} data-testid="candidates-new">
            <Icon name="userPlus" size={15} /> Add candidate
          </button>
        }
      />

      <div class="card filter-card">
        <div class="filter-row">
          <div class="search-wrap search-lg">
            <Icon name="search" size={16} />
            <input
              type="search"
              class="search-input"
              placeholder="Search by name, skill, headline or location…"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              aria-label="Search candidates"
              data-testid="candidate-search"
            />
            {query && (
              <button type="button" class="search-clear" aria-label="Clear search" onClick={() => setQuery('')}>
                <Icon name="close" size={13} />
              </button>
            )}
          </div>
          <label class="toolbar-select">
            <span>Source</span>
            <select class="input select-compact" value={source} onChange={(e) => setSource(e.currentTarget.value)} aria-label="Filter by source" data-testid="candidate-source-filter">
              <option value="all">Any source</option>
              {SOURCE_ORDER.map((s) => (
                <option key={s} value={s}>{SOURCE_META[s].label}</option>
              ))}
            </select>
          </label>
          <label class="toolbar-select">
            <span>Visa</span>
            <select class="input select-compact" value={visa} onChange={(e) => setVisa(e.currentTarget.value as 'all' | 'needs' | 'none')} aria-label="Filter by visa sponsorship" data-testid="candidate-visa-filter">
              <option value="all">Any visa status</option>
              <option value="needs">Needs sponsorship</option>
              <option value="none">No sponsorship needed</option>
            </select>
          </label>
          <label class="toolbar-select">
            <span>Sort</span>
            <select class="input select-compact" value={sort} onChange={(e) => setSort(e.currentTarget.value as 'relevance' | 'name' | 'experience')} aria-label="Sort candidates" data-testid="candidate-sort">
              <option value="relevance">Most applications</option>
              <option value="name">Name A–Z</option>
              <option value="experience">Most experience</option>
            </select>
          </label>
        </div>

        <div class="skill-filter-row">
          <span class="skill-filter-label"><Icon name="sliders" size={13} /> Skills</span>
          <div class="skill-chips" role="group" aria-label="Filter by skills">
            {shownSkills.map(([skill, count]) => {
              const on = selectedSkills.some((s) => s.toLowerCase() === skill.toLowerCase());
              return (
                <button
                  key={skill}
                  type="button"
                  class={`skill-chip${on ? ' is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleSkill(skill)}
                  data-testid={`skill-chip-${slug(skill)}`}
                >
                  {skill} <span class="skill-chip-count">{count}</span>
                </button>
              );
            })}
          </div>
          {allSkills.length > 12 && (
            <button type="button" class="link-button small skill-more" onClick={() => setShowAllSkills((v) => !v)}>
              {showAllSkills ? 'Show fewer' : `All ${allSkills.length} skills`}
            </button>
          )}
        </div>

        <div class="filter-foot">
          <span class="toolbar-count" data-testid="candidate-count">
            Showing <strong>{Math.min(visible, filtered.length)}</strong> of <strong>{filtered.length}</strong> candidate{filtered.length === 1 ? '' : 's'}
            {hasFilters ? ' matching your filters' : ''}
          </span>
          {selectedSkills.length > 0 && (
            <span class="active-filters">
              {selectedSkills.map((s) => (
                <button key={s} type="button" class="active-filter" onClick={() => toggleSkill(s)} aria-label={`Remove ${s} filter`}>
                  {s} <Icon name="close" size={11} />
                </button>
              ))}
            </span>
          )}
          {hasFilters && (
            <button type="button" class="link-button small" onClick={clearFilters} data-testid="candidate-clear-filters">
              Clear all filters
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div class="card">
          <EmptyState
            icon="users"
            title={data.candidates.length === 0 ? 'The talent pool is empty' : 'No candidates match those filters'}
            copy={
              data.candidates.length === 0
                ? 'Add your first candidate — or pull one in from an application.'
                : 'Try a broader skill, a different source, or clear the filters.'
            }
            action={
              data.candidates.length === 0 ? (
                <button type="button" class="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
                  <Icon name="userPlus" size={14} /> Add candidate
                </button>
              ) : (
                <button type="button" class="btn btn-outline btn-sm" onClick={clearFilters}>
                  Clear filters
                </button>
              )
            }
          />
        </div>
      ) : (
        <>
          <div class="candidate-grid" data-testid="candidate-grid">
            {filtered.slice(0, visible).map((c) => (
              <CandidateCard key={c.id} candidate={c} />
            ))}
          </div>
          {visible < filtered.length && (
            <div class="load-more">
              <button type="button" class="btn btn-outline" onClick={() => setVisible((v) => v + PAGE_SIZE)} data-testid="candidates-show-more">
                Show {Math.min(PAGE_SIZE, filtered.length - visible)} more candidates
                <Icon name="chevronDown" size={14} />
              </button>
              <span class="muted small">Showing {Math.min(visible, filtered.length)} of {filtered.length}</span>
            </div>
          )}
        </>
      )}

      <NewCandidateModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function CandidateCard({ candidate: c }: { candidate: Candidate }) {
  const { data } = useWorkspace();
  const apps = appsForCandidate(data, c.id);
  const active = apps.filter((a) => a.stage !== 'rejected' && a.stage !== 'hired').length;
  const skills = c.skills || [];
  return (
    <a class="candidate-card" href={`#/candidates/${c.id}`} data-testid={`candidate-card-${c.id}`}>
      <div class="candidate-card-top">
        <Avatar name={c.name} size={46} />
        <div class="candidate-card-id">
          <h2 class="candidate-name">{c.name}</h2>
          <p class="candidate-headline">{c.headline || 'No headline on file'}</p>
        </div>
        {c.visaSponsorship && (
          <span class="visa-dot" title="Visa sponsorship needed">
            <Icon name="flag" size={11} /> Visa
          </span>
        )}
      </div>

      <p class="candidate-loc">
        <Icon name="pin" size={13} /> {c.location || 'Location not set'}
        {c.yearsExperience != null && (
          <>
            <span class="dot-sep">·</span> {c.yearsExperience} yr{c.yearsExperience === 1 ? '' : 's'} exp
          </>
        )}
      </p>

      <div class="candidate-skills">
        {skills.slice(0, 5).map((s) => (
          <span key={s} class="skill-chip-static">{s}</span>
        ))}
        {skills.length > 5 && <span class="skill-more-static">+{skills.length - 5}</span>}
        {skills.length === 0 && <span class="muted small">No skills captured yet</span>}
      </div>

      <div class="candidate-card-foot">
        <SourcePill source={c.source} />
        <span class="candidate-apps">
          {apps.length === 0 ? (
            <span class="muted small">Not in a pipeline</span>
          ) : (
            <>
              <span class="candidate-apps-n">{active}</span> active application{active === 1 ? '' : 's'}
            </>
          )}
        </span>
        <span class="candidate-open" aria-hidden="true">
          <Icon name="arrowUpRight" size={14} />
        </span>
      </div>
    </a>
  );
}

// ---------------------------------------------------------------------------
// Candidate detail
// ---------------------------------------------------------------------------
export function CandidateDetail({ id }: { id: string }) {
  const { data } = useWorkspace();
  const { openApp, scheduleInterview, recordOutcome, panels } = useAppPanels();
  const [addOpen, setAddOpen] = useState(false);

  const cand = data.candidates.find((c) => c.id === id);
  const apps = useMemo(
    () =>
      cand
        ? [...appsForCandidate(data, cand.id)].sort(
            (a, b) => new Date(b.appliedAt || b.createdAt).getTime() - new Date(a.appliedAt || a.createdAt).getTime(),
          )
        : [],
    [data, cand],
  );

  if (!cand) {
    return (
      <div class="card">
        <EmptyState
          icon="users"
          title="We couldn’t find that candidate"
          copy="They may belong to another workspace, or the link may be out of date."
          action={
            <a class="btn btn-outline btn-sm" href="#/candidates">
              Back to candidates
            </a>
          }
        />
      </div>
    );
  }

  const upcomingCount = apps.reduce(
    (n, a) => n + interviewsForApp(data, a.id).filter((iv) => iv.outcome === 'pending').length,
    0,
  );
  const uniqueClients = new Set(apps.map((a) => { const j = jobForApp(data, a.id); return j ? clientForJob(data, j.id)?.id : undefined; }).filter(Boolean));

  return (
    <div class="candidate-detail">
      <PageHeader
        back={{ label: 'All candidates', href: '#/candidates' }}
        eyebrow="Candidate profile"
        title={cand.name}
        subtitle={cand.headline || 'No headline on file'}
        actions={
          <>
            <button type="button" class="btn btn-outline" onClick={() => scheduleInterview()} data-testid="candidate-schedule-interview">
              <Icon name="calendar" size={15} /> Schedule interview
            </button>
            <button type="button" class="btn btn-primary" onClick={() => setAddOpen(true)} data-testid="candidate-add-application">
              <Icon name="plus" size={15} /> Add application
            </button>
          </>
        }
      />

      <div class="detail-grid">
        <div class="detail-main">
          <article class="card profile-card">
            <div class="profile-head">
              <Avatar name={cand.name} size={62} />
              <div class="profile-head-main">
                <h2 class="profile-name">{cand.name}</h2>
                <p class="profile-headline">{cand.headline || '—'}</p>
                <div class="profile-chips">
                  {cand.email && (
                    <a class="meta-chip" href={`mailto:${cand.email}`}>
                      <Icon name="mail" size={13} /> {cand.email}
                    </a>
                  )}
                  <span class="meta-chip"><Icon name="pin" size={13} /> {cand.location || 'Location not set'}</span>
                  <span class="meta-chip"><Icon name="briefcase" size={13} /> {cand.yearsExperience != null ? `${cand.yearsExperience} years' experience` : 'Experience not set'}</span>
                </div>
              </div>
            </div>
            <div class="profile-grid">
              <div class="profile-block">
                <p class="section-label">Skills</p>
                <div class="candidate-skills">
                  {(cand.skills || []).map((s) => (
                    <span key={s} class="skill-chip-static">{s}</span>
                  ))}
                  {(cand.skills || []).length === 0 && <span class="muted small">No skills captured yet.</span>}
                </div>
              </div>
              <div class="profile-block">
                <p class="section-label">Sourcing</p>
                <SourcePill source={cand.source} />
                <p class="muted small profile-source-note">Added {fmtDate(cand.createdAt)} · source {SOURCE_META[cand.source]?.label || cand.source}</p>
              </div>
              <div class="profile-block">
                <p class="section-label">Visa sponsorship <span class="v2-tag">v2</span></p>
                <VisaBadge visa={cand.visaSponsorship} />
                <p class="muted small profile-source-note">
                  {cand.visaSponsorship
                    ? 'Flagged as requiring sponsorship — check role budget before progressing.'
                    : 'No sponsorship required for this candidate.'}
                </p>
              </div>
            </div>
          </article>

          <div class="apps-head">
            <div>
              <p class="eyebrow">In the loop</p>
              <h2 class="card-title">Applications &amp; interviews</h2>
            </div>
            <span class="toolbar-count">
              {pluralize(apps.length, 'application')} · {upcomingCount} pending interview{upcomingCount === 1 ? '' : 's'}
            </span>
          </div>

          {apps.length === 0 ? (
            <div class="card">
              <EmptyState
                icon="pipeline"
                title={`${cand.name.split(' ')[0]} isn’t in a pipeline yet`}
                copy="Add them to an open role — an application links this candidate to the job and its interview loop."
                action={
                  <button type="button" class="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={14} /> Add application
                  </button>
                }
              />
            </div>
          ) : (
            <div class="app-stack">
              {apps.map((app) => {
                const job = jobForApp(data, app.id);
                const client = job ? clientForJob(data, job.id) : undefined;
                const interviews: Interview[] = [...interviewsForApp(data, app.id)].sort((a, b) => {
                  const at = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
                  const bt = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
                  return at - bt;
                });
                return (
                  <article key={app.id} class="card app-card" data-testid={`candidate-app-${app.id}`}>
                    <div class="app-card-head">
                      <div class="app-card-role">
                        <span class="app-role-title">{job?.title || 'Unassigned role'}</span>
                        <span class="app-role-sub">{client?.companyName || 'Unassigned client'}{job?.location ? ` · ${job.location}` : ''}</span>
                      </div>
                      <StageBadge stage={app.stage} />
                    </div>
                    <div class="app-card-meta">
                      <span class="app-meta-item"><ScoreStars score={app.score} size={13} showValue /></span>
                      <span class="app-meta-item">Applied {fmtDateShort(app.appliedAt)} · {relativeDays(app.appliedAt)}</span>
                      {job?.equityBand && <span class="app-meta-item equity-pill"><Icon name="spark" size={11} /> {job.equityBand}</span>}
                    </div>
                    {app.notes && <p class="app-notes">{app.notes}</p>}

                    <div class="app-interviews">
                      <div class="app-interviews-head">
                        <span class="section-label">Interview loop</span>
                        <div class="app-interviews-actions">
                          <button type="button" class="link-button small" onClick={() => openApp(app.id)} data-testid={`candidate-open-app-${app.id}`}>
                            Open application <Icon name="arrowUpRight" size={12} />
                          </button>
                          <button type="button" class="btn btn-sm btn-outline" onClick={() => scheduleInterview(app.id)} data-testid={`candidate-app-schedule-${app.id}`}>
                            <Icon name="calendar" size={13} /> Schedule interview
                          </button>
                        </div>
                      </div>

                      {interviews.length === 0 ? (
                        <div class="inline-empty">
                          <p>No interviews booked for this application yet.</p>
                        </div>
                      ) : (
                        <ul class="interview-list">
                          {interviews.map((iv) => (
                            <li key={iv.id} class={`interview-card${iv.outcome === 'pending' ? ' is-pending' : ''}`} data-testid={`candidate-interview-${iv.id}`}>
                              <div class="interview-card-top">
                                <span class="interview-when">
                                  <Icon name={iv.format === 'video' ? 'video' : iv.format === 'phone' ? 'phone' : 'pin'} size={14} />
                                  {fmtDateTime(iv.scheduledAt)}
                                </span>
                                <OutcomeBadge outcome={iv.outcome} />
                              </div>
                              <p class="interview-meta">{FORMAT_LABEL[iv.format]} · {iv.interviewer || 'Interviewer TBD'}</p>
                              {iv.feedback && <p class="interview-feedback">“{iv.feedback}”</p>}
                              <div class="interview-card-actions">
                                {iv.outcome === 'pending' ? (
                                  <button type="button" class="btn btn-sm btn-primary-soft" onClick={() => recordOutcome(iv)} data-testid={`candidate-record-outcome-${iv.id}`}>
                                    Record outcome
                                  </button>
                                ) : (
                                  <button type="button" class="link-button small" onClick={() => recordOutcome(iv)}>
                                    Edit debrief
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <aside class="detail-side">
          <article class="card side-card">
            <p class="eyebrow">Snapshot</p>
            <h3 class="side-title">At a glance</h3>
            <ul class="snapshot-list">
              <li><span>Applications</span><strong>{apps.length}</strong></li>
              <li><span>Active processes</span><strong>{apps.filter((a) => a.stage !== 'rejected' && a.stage !== 'hired').length}</strong></li>
              <li><span>Clients in play</span><strong>{uniqueClients.size}</strong></li>
              <li><span>Pending interviews</span><strong>{upcomingCount}</strong></li>
              <li><span>Best score</span><strong>{apps.some((a) => a.score != null) ? Math.max(...apps.map((a) => a.score || 0)).toFixed(1) : '—'}</strong></li>
            </ul>
          </article>

          <article class="card side-card">
            <p class="eyebrow">Contact</p>
            <h3 class="side-title">Reach out</h3>
            {cand.email ? (
              <a class="btn btn-outline btn-block" href={`mailto:${cand.email}`}>
                <Icon name="mail" size={14} /> {cand.email}
              </a>
            ) : (
              <p class="muted small">No email on file for this candidate.</p>
            )}
            <p class="side-notes">
              {cand.visaSponsorship
                ? 'Visa sponsorship needed — confirm the role can support it before making an offer.'
                : 'No sponsorship needed — free to work in the role’s location.'}
            </p>
          </article>

          <article class="card side-card note-side-card">
            <p class="eyebrow">Candidate score</p>
            <div class="score-big">
              <span class="score-big-num">{apps.some((a) => a.score != null) ? Math.max(...apps.map((a) => a.score || 0)).toFixed(1) : '—'}</span>
              <span class="score-big-label">best application score</span>
            </div>
            <p class="side-notes">Scores are per application. Open any application to adjust the score or add recruiter notes.</p>
          </article>
        </aside>
      </div>

      <NewApplicationModal open={addOpen} onClose={() => setAddOpen(false)} presetCandidateId={cand.id} />
      {panels}
    </div>
  );
}
