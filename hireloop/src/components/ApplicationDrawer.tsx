import { useEffect, useRef, useState } from 'preact/hooks';
import type { ApplicationStage, Interview } from '../flxbl/_generated';
import { errorMessage } from '../lib/auth';
import { updateApplication } from '../lib/actions';
import {
  candidateForApp,
  clientForJob,
  jobForApp,
  interviewsForApp,
  useAuth,
  useToast,
  useWorkspace,
} from '../lib/store';
import {
  FORMAT_LABEL,
  OUTCOME_LABEL,
  SOURCE_META,
  STAGE_META,
  STAGE_ORDER,
  avatarTone,
  fmtDate,
  fmtDateTime,
  formatSalary,
  initials,
  WORK_MODE_LABEL,
} from '../lib/format';
import { Icon } from './Icon';
import { Avatar, OutcomeBadge, ScoreStars, SourcePill } from './ui';
import { navigate } from '../lib/router';

export function ApplicationDrawer({
  applicationId,
  onClose,
  onSchedule,
  onRecordOutcome,
}: {
  applicationId: string | null;
  onClose: () => void;
  onSchedule: (applicationId: string) => void;
  onRecordOutcome: (interview: Interview) => void;
}) {
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const app = applicationId ? data.applications.find((a) => a.id === applicationId) : undefined;
  const cand = app ? candidateForApp(data, app.id) : undefined;
  const job = app ? jobForApp(data, app.id) : undefined;
  const client = job ? clientForJob(data, job.id) : undefined;

  const [notes, setNotes] = useState('');
  const [score, setScore] = useState<number | undefined>(undefined);
  const [stageBusy, setStageBusy] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotes, setSavedNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!app) return;
    setNotes(app.notes || '');
    setScore(app.score ?? undefined);
    setSavedNotes(false);
    setError(null);
    // Only reset when the drawer switches applications, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId]);

  useEffect(() => {
    if (!applicationId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Let an open modal above the drawer handle Escape first.
        if (document.querySelector('.modal-layer')) return;
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>('[data-drawer-close]')?.focus(), 40);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [applicationId, onClose]);

  if (!applicationId) return null;

  if (!app) {
    return (
      <div class="drawer-layer">
        <div class="drawer-scrim" onClick={onClose} aria-hidden="true" />
        <aside class="drawer" role="dialog" aria-modal="true" aria-label="Application details">
          <div class="drawer-empty">
            <p class="empty-title">That application isn’t available</p>
            <p class="empty-copy">It may have been removed, or it belongs to another workspace.</p>
            <button class="btn btn-primary" onClick={onClose}>Close</button>
          </div>
        </aside>
      </div>
    );
  }

  async function changeStage(next: ApplicationStage) {
    if (!app || next === app.stage) return;
    setStageBusy(true);
    setError(null);
    try {
      const updated = await updateApplication(db, app.id, { stage: next });
      update((w) => ({
        ...w,
        applications: w.applications.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
      }));
      toast.push(`${cand?.name || 'Application'} moved to ${STAGE_META[next].label}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStageBusy(false);
    }
  }

  async function changeScore(next: number) {
    if (!app) return;
    const prev = score;
    setScore(next);
    setError(null);
    try {
      const updated = await updateApplication(db, app.id, { score: next });
      update((w) => ({
        ...w,
        applications: w.applications.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
      }));
    } catch (err) {
      setScore(prev);
      setError(errorMessage(err));
    }
  }

  async function saveNotes() {
    if (!app) return;
    setSavingNotes(true);
    setError(null);
    try {
      const updated = await updateApplication(db, app.id, { notes: notes.trim() });
      update((w) => ({
        ...w,
        applications: w.applications.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
      }));
      setSavedNotes(true);
      toast.push('Notes saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingNotes(false);
    }
  }

  const interviews = interviewsForApp(data, app.id).sort((a, b) => {
    const at = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
    const bt = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
    return at - bt;
  });
  const source = cand?.source ? SOURCE_META[cand.source]?.label : '—';

  return (
    <div class="drawer-layer">
      <div class="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside class="drawer" role="dialog" aria-modal="true" aria-label={`Application — ${cand?.name || 'candidate'}`} ref={panelRef} data-testid="application-drawer">
        <header class="drawer-head">
          <div>
            <p class="eyebrow">Application</p>
            <p class="drawer-stage-line">
              {appliedLine(app.appliedAt)}
            </p>
          </div>
          <button type="button" class="icon-btn" aria-label="Close application details" onClick={onClose} data-drawer-close data-testid="drawer-close">
            <Icon name="close" size={18} />
          </button>
        </header>

        <div class="drawer-body">
          {error && (
            <div class="form-error" role="alert">
              <Icon name="alert" size={15} /> <span>{error}</span>
            </div>
          )}

          {/* Candidate */}
          <section class="drawer-candidate">
            <span class={`avatar avatar-${avatarTone(cand?.name)} avatar-xl`} aria-hidden="true">
              {initials(cand?.name)}
            </span>
            <div class="drawer-candidate-main">
              <button type="button" class="link-button drawer-name" onClick={() => { onClose(); navigate(`/candidates/${cand?.id || ''}`); }}>
                {cand?.name || 'Unknown candidate'}
                <Icon name="arrowUpRight" size={14} />
              </button>
              <p class="drawer-headline">{cand?.headline || 'No headline on file'}</p>
              <p class="drawer-contact">
                {cand?.location && <span><Icon name="pin" size={12} /> {cand.location}</span>}
                {cand?.email && <span><Icon name="mail" size={12} /> {cand.email}</span>}
              </p>
            </div>
          </section>

          {/* Role */}
          <section class="drawer-section">
            <p class="section-label">Role</p>
            <button type="button" class="link-button drawer-job" onClick={() => { onClose(); navigate(`/jobs/${job?.id || ''}`); }}>
              {job?.title || 'Unknown role'}
              <Icon name="arrowUpRight" size={14} />
            </button>
            <p class="drawer-company">
              {client?.companyName || 'Unassigned client'}
              {job?.location ? ` · ${job.location}` : ''}
              {job?.workMode ? ` · ${WORK_MODE_LABEL[job.workMode]}` : ''}
            </p>
            {job && (
              <div class="drawer-job-meta">
                <span class="mini-meta">{formatSalary(job.salaryMin, job.salaryMax, job.employmentType)}</span>
                {job.equityBand && <span class="mini-meta mini-meta-v2"><Icon name="spark" size={11} /> Equity {job.equityBand}</span>}
              </div>
            )}
          </section>

          {/* Stage */}
          <section class="drawer-section">
            <div class="drawer-row">
              <div>
                <p class="section-label">Stage</p>
                <p class="section-hint">{STAGE_META[app.stage].blurb}</p>
              </div>
              <div class="stage-select-wrap">
                <span class={`stage-dot stage-dot-${app.stage}`} aria-hidden="true" />
                <select
                  class="input stage-select"
                  aria-label="Move application to stage"
                  value={app.stage}
                  disabled={stageBusy}
                  onChange={(e) => void changeStage(e.currentTarget.value as ApplicationStage)}
                  data-testid="drawer-stage-select"
                >
                  {STAGE_ORDER.map((s) => (
                    <option key={s} value={s}>{STAGE_META[s].label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div class="stage-track" aria-hidden="true">
              {STAGE_ORDER.filter((s) => s !== 'rejected').map((s) => (
                <span class={`stage-track-seg stage-track-${s}${STAGE_ORDER.indexOf(app.stage) >= STAGE_ORDER.indexOf(s) && app.stage !== 'rejected' ? ' is-on' : ''}`} />
              ))}
            </div>
            {app.stage === 'rejected' && <p class="drawer-note">This application is closed. Move it back to any stage to re-open it.</p>}
          </section>

          {/* Score + notes */}
          <section class="drawer-section">
            <div class="drawer-row">
              <div>
                <p class="section-label">Recruiter score</p>
                <p class="section-hint">Click a star to update — saved instantly.</p>
              </div>
              <ScoreStars score={score} onChange={(n) => void changeScore(n)} size={19} showValue />
            </div>
            <label class="section-label field-label" for={`notes-${app.id}`}>Notes</label>
            <textarea
              id={`notes-${app.id}`}
              class="input textarea drawer-notes"
              rows={4}
              value={notes}
              onInput={(e) => { setNotes(e.currentTarget.value); setSavedNotes(false); }}
              placeholder="Interview signals, comp expectations, next steps…"
              data-testid="drawer-notes"
            />
            <div class="drawer-notes-actions">
              <span class="muted small">{savedNotes ? 'Saved ✓' : notes !== (app.notes || '') ? 'Unsaved changes' : ''}</span>
              <button type="button" class="btn btn-sm btn-outline" onClick={() => void saveNotes()} disabled={savingNotes || notes === (app.notes || '')} data-testid="drawer-save-notes">
                {savingNotes ? 'Saving…' : 'Save notes'}
              </button>
            </div>
          </section>

          {/* Interviews */}
          <section class="drawer-section">
            <div class="drawer-row">
              <div>
                <p class="section-label">Interviews</p>
                <p class="section-hint">{interviews.length === 0 ? 'Nothing booked yet' : `${interviews.length} on record`}</p>
              </div>
              <button type="button" class="btn btn-sm btn-outline" onClick={() => onSchedule(app.id)} data-testid="drawer-schedule-interview">
                <Icon name="calendar" size={13} /> Schedule
              </button>
            </div>

            {interviews.length === 0 ? (
              <div class="inline-empty">
                <p>No interviews scheduled yet. Book a screen, a panel or a final conversation from here.</p>
              </div>
            ) : (
              <ul class="interview-list">
                {interviews.map((iv) => {
                  const isPast = iv.scheduledAt ? new Date(iv.scheduledAt).getTime() < Date.now() : false;
                  return (
                    <li key={iv.id} class={`interview-card${iv.outcome === 'pending' ? ' is-pending' : ''}`} data-testid={`drawer-interview-${iv.id}`}>
                      <div class="interview-card-top">
                        <span class="interview-when">
                          <Icon name={iv.format === 'video' ? 'video' : iv.format === 'phone' ? 'phone' : 'pin'} size={14} />
                          {fmtDateTime(iv.scheduledAt)}
                        </span>
                        <OutcomeBadge outcome={iv.outcome} />
                      </div>
                      <p class="interview-meta">
                        {FORMAT_LABEL[iv.format]} · {iv.interviewer || 'Interviewer TBD'}
                        {isPast && iv.outcome === 'pending' ? ' · awaiting feedback' : ''}
                      </p>
                      {iv.feedback && <p class="interview-feedback">“{iv.feedback}”</p>}
                      {iv.outcome === 'pending' && (
                        <div class="interview-card-actions">
                          <button type="button" class="btn btn-sm btn-primary-soft" onClick={() => onRecordOutcome(iv)} data-testid={`drawer-record-outcome-${iv.id}`}>
                            Record outcome
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section class="drawer-section drawer-source">
            <div class="source-row">
              <span class="section-label">Sourced via</span>
              {cand?.source ? <SourcePill source={cand.source} /> : <span class="muted">—</span>}
              <span class="muted small">Applied {fmtDate(app.appliedAt)}</span>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

function appliedLine(iso: string | undefined): string {
  if (!iso) return 'Added to pipeline';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Added to pipeline';
  return `Added ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
