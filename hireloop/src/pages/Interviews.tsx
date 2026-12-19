import { useMemo, useState } from 'preact/hooks';
import type { Interview, InterviewOutcome } from '../flxbl/_generated';
import { Icon } from '../components/Icon';
import { Avatar, EmptyState, OutcomeBadge, PageHeader } from '../components/ui';
import { useAppPanels } from '../components/AppPanels';
import { ScheduleInterviewModal } from '../components/modals';
import {
  clientForJob,
  jobForApp,
  candidateForApp,
  useWorkspace,
} from '../lib/store';
import {
  FORMAT_LABEL,
  OUTCOME_LABEL,
  dayLabel,
  fmtTime,
  relativeDays,
} from '../lib/format';

type Tab = 'upcoming' | 'completed' | 'all';

interface IvRow {
  interview: Interview;
  appId: string;
  candName: string;
  candId: string | undefined;
  jobTitle: string;
  jobId: string | undefined;
  clientName: string | undefined;
  when: Date;
}

export function Interviews() {
  const { data } = useWorkspace();
  const { scheduleInterview, recordOutcome, panels } = useAppPanels();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const allRows: IvRow[] = useMemo(() => {
    return data.interviews
      .map((iv): IvRow | null => {
        const appId = data.interviewApp[iv.id];
        if (!appId) return null;
        const job = jobForApp(data, appId);
        const cand = candidateForApp(data, appId);
        const client = job ? clientForJob(data, job.id) : undefined;
        return {
          interview: iv,
          appId,
          candName: cand?.name || 'Unknown candidate',
          candId: cand?.id,
          jobTitle: job?.title || 'Unassigned role',
          jobId: job?.id,
          clientName: client?.companyName,
          when: iv.scheduledAt ? new Date(iv.scheduledAt) : new Date(0),
        };
      })
      .filter((x): x is IvRow => x !== null);
  }, [data]);

  const counts = useMemo(
    () => ({
      upcoming: allRows.filter((r) => r.interview.outcome === 'pending').length,
      completed: allRows.filter((r) => r.interview.outcome !== 'pending').length,
      all: allRows.length,
    }),
    [allRows],
  );

  const rows = useMemo(() => {
    let list = allRows;
    if (tab === 'upcoming') list = allRows.filter((r) => r.interview.outcome === 'pending');
    if (tab === 'completed') list = allRows.filter((r) => r.interview.outcome !== 'pending');
    if (tab === 'upcoming') return [...list].sort((a, b) => a.when.getTime() - b.when.getTime());
    return [...list].sort((a, b) => b.when.getTime() - a.when.getTime());
  }, [allRows, tab]);

  const groups = useMemo(() => {
    const map = new Map<string, IvRow[]>();
    for (const row of rows) {
      const key = dayLabel(row.interview.scheduledAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return [...map.entries()];
  }, [rows]);

  const pastPending = allRows.filter((r) => r.interview.outcome === 'pending' && r.when.getTime() < Date.now()).length;

  return (
    <div class="interviews-page">
      <PageHeader
        eyebrow="The loop"
        title="Interviews"
        subtitle="Every conversation on the calendar — and every decision that came out of it."
        actions={
          <button type="button" class="btn btn-primary" onClick={() => setScheduleOpen(true)} data-testid="interviews-schedule">
            <Icon name="calendar" size={15} /> Schedule interview
          </button>
        }
      />

      <div class="toolbar interviews-toolbar">
        <div class="chip-tabs" role="tablist" aria-label="Filter interviews">
          <button type="button" role="tab" aria-selected={tab === 'upcoming'} class={`chip-tab${tab === 'upcoming' ? ' is-active' : ''}`} onClick={() => setTab('upcoming')} data-testid="interviews-tab-upcoming">
            Upcoming <span class="chip-tab-count">{counts.upcoming}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'completed'} class={`chip-tab${tab === 'completed' ? ' is-active' : ''}`} onClick={() => setTab('completed')} data-testid="interviews-tab-completed">
            Completed <span class="chip-tab-count">{counts.completed}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'all'} class={`chip-tab${tab === 'all' ? ' is-active' : ''}`} onClick={() => setTab('all')} data-testid="interviews-tab-all">
            All <span class="chip-tab-count">{counts.all}</span>
          </button>
        </div>
        <span class="toolbar-count" data-testid="interviews-count">{rows.length} interview{rows.length === 1 ? '' : 's'}</span>
      </div>

      {pastPending > 0 && tab === 'upcoming' && (
        <div class="notice-strip">
          <Icon name="clock" size={15} />
          <span>
            <strong>{pastPending}</strong> interview{pastPending === 1 ? ' has' : 's have'} happened but still need{pastPending === 1 ? 's' : ''} an outcome recorded. Open the card and record the debrief.
          </span>
        </div>
      )}

      {groups.length === 0 ? (
        <div class="card">
          <EmptyState
            icon="calendar"
            title={
              tab === 'upcoming'
                ? 'Nothing on the calendar'
                : tab === 'completed'
                  ? 'No completed interviews yet'
                  : 'No interviews yet'
            }
            copy={
              tab === 'upcoming'
                ? 'Schedule a screen from an application in the pipeline, or from a candidate profile.'
                : 'Once you record a passed or failed outcome, the interview will appear here with its full debrief.'
            }
            action={
              <button type="button" class="btn btn-primary btn-sm" onClick={() => setScheduleOpen(true)}>
                <Icon name="calendar" size={14} /> Schedule interview
              </button>
            }
          />
        </div>
      ) : (
        <div class="iv-groups">
          {groups.map(([label, items]) => (
            <section key={label} class="iv-group" aria-label={label}>
              <header class="iv-group-head">
                <h2 class="iv-group-title">{label}</h2>
                <span class="iv-group-count">{items.length}</span>
              </header>
              <ul class="iv-list">
                {items.map((row) => (
                  <li key={row.interview.id} class={`card iv-row${row.interview.outcome === 'pending' ? ' is-pending' : ''}`} data-testid={`interview-row-${row.interview.id}`}>
                    <div class="iv-time">
                      <span class="iv-time-main">{fmtTime(row.interview.scheduledAt)}</span>
                      <span class="iv-time-sub">
                        <Icon name={row.interview.format === 'video' ? 'video' : row.interview.format === 'phone' ? 'phone' : 'pin'} size={12} /> {FORMAT_LABEL[row.interview.format]}
                      </span>
                    </div>
                    <div class="iv-main">
                      <div class="iv-person">
                        <Avatar name={row.candName} size={36} />
                        <div class="iv-person-text">
                          {row.candId ? (
                            <a class="iv-name" href={`#/candidates/${row.candId}`}>{row.candName}</a>
                          ) : (
                            <span class="iv-name">{row.candName}</span>
                          )}
                          <span class="iv-role">
                            {row.jobId ? <a href={`#/jobs/${row.jobId}`}>{row.jobTitle}</a> : row.jobTitle}
                            {row.clientName ? ` · ${row.clientName}` : ''}
                          </span>
                        </div>
                      </div>
                      <p class="iv-meta-line">
                        <span>Interviewer: <strong>{row.interview.interviewer || 'TBD'}</strong></span>
                        <span class="dot-sep">·</span>
                        <span>{relativeDays(row.interview.scheduledAt)}</span>
                      </p>
                      {row.interview.feedback && (
                        <blockquote class="iv-feedback">“{row.interview.feedback}”</blockquote>
                      )}
                    </div>
                    <div class="iv-side">
                      <OutcomeBadge outcome={row.interview.outcome} />
                      {row.interview.outcome === 'pending' ? (
                        <button type="button" class="btn btn-sm btn-primary-soft" onClick={() => recordOutcome(row.interview)} data-testid={`record-outcome-${row.interview.id}`}>
                          Record outcome
                        </button>
                      ) : (
                        <button type="button" class="btn btn-sm btn-ghost" onClick={() => recordOutcome(row.interview)} data-testid={`edit-outcome-${row.interview.id}`}>
                          Edit debrief
                        </button>
                      )}
                      <span class="iv-side-app">
                        <button type="button" class="link-button tiny" onClick={() => scheduleInterview(row.appId)}>
                          Reschedule
                        </button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ScheduleInterviewModal open={scheduleOpen} onClose={() => setScheduleOpen(false)} />
      {panels}
    </div>
  );
}
