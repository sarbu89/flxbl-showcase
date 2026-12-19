import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import type {
  Application,
  ApplicationStage,
  Candidate,
  CandidateSource,
  Client,
  ClientTier,
  Interview,
  InterviewFormat,
  InterviewOutcome,
  Job,
  JobEmploymentType,
  JobSeniority,
  JobStatus,
  JobWorkMode,
} from '../flxbl/_generated';
import { errorMessage } from '../lib/auth';
import {
  createApplication,
  createCandidate,
  createClient,
  createJob,
  recordInterviewOutcome,
  scheduleInterview,
} from '../lib/actions';
import {
  candidateForApp,
  jobForApp,
  useAuth,
  useToast,
  useWorkspace,
  type Workspace,
} from '../lib/store';
import {
  EMPLOYMENT_LABEL,
  FORMAT_LABEL,
  JOB_STATUS_LABEL,
  OUTCOME_LABEL,
  SENIORITY_LABEL,
  SOURCE_ORDER,
  SOURCE_META,
  STAGE_META,
  STAGE_ORDER,
  TIER_META,
  WORK_MODE_LABEL,
  fmtDateTime,
  localDateTimeToIso,
  toDateInput,
} from '../lib/format';
import { Field, FormError, Modal, Spinner, inputClass } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseSkills(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const s = part.trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= 24) break;
  }
  return out;
}

function tomorrowInput(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateInput(d.toISOString());
}

// ---------------------------------------------------------------------------
// New client
// ---------------------------------------------------------------------------
export function NewClientModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (c: Client) => void;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { update } = useWorkspace();
  const toast = useToast();
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [tier, setTier] = useState<ClientTier>('standard');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCompanyName('');
    setIndustry('');
    setContactName('');
    setContactEmail('');
    setTier('standard');
    setNotes('');
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open]);

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!companyName.trim()) errs.companyName = 'Add the client’s company name.';
    if (contactEmail.trim() && !EMAIL_RE.test(contactEmail.trim())) errs.contactEmail = 'Enter a valid email address.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const created = await createClient(db, {
        companyName: companyName.trim(),
        industry: industry.trim() || undefined,
        contactName: contactName.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        tier,
        notes: notes.trim() || undefined,
      });
      update((w) => ({ ...w, clients: [...w.clients, created] }));
      toast.push(`${created.companyName} added as a client.`);
      onCreated?.(created);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Accounts" title="Add a client" subtitle="A hiring company you’ll open roles for." testId="new-client-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          <Field label="Company name" htmlFor={`${uid}-company`} error={errors.companyName} required class="span-2">
            <input id={`${uid}-company`} class={inputClass(!!errors.companyName)} value={companyName} onInput={(e) => setCompanyName(e.currentTarget.value)} placeholder="e.g. Northwind Labs" data-autofocus data-testid="client-name" />
          </Field>
          <Field label="Industry" htmlFor={`${uid}-industry`} optional>
            <input id={`${uid}-industry`} class="input" value={industry} onInput={(e) => setIndustry(e.currentTarget.value)} placeholder="e.g. Fintech · Payments" data-testid="client-industry" />
          </Field>
          <Field label="Account tier" htmlFor={`${uid}-tier`}>
            <select id={`${uid}-tier`} class="input" value={tier} onChange={(e) => setTier(e.currentTarget.value as ClientTier)} data-testid="client-tier">
              {(['standard', 'preferred', 'strategic'] as ClientTier[]).map((t) => (
                <option key={t} value={t}>{TIER_META[t].label}</option>
              ))}
            </select>
          </Field>
          <Field label="Primary contact" htmlFor={`${uid}-contact`} optional>
            <input id={`${uid}-contact`} class="input" value={contactName} onInput={(e) => setContactName(e.currentTarget.value)} placeholder="Full name" data-testid="client-contact" />
          </Field>
          <Field label="Contact email" htmlFor={`${uid}-email`} error={errors.contactEmail} optional>
            <input id={`${uid}-email`} type="email" class={inputClass(!!errors.contactEmail)} value={contactEmail} onInput={(e) => setContactEmail(e.currentTarget.value)} placeholder="name@company.com" data-testid="client-email" />
          </Field>
          <Field label="Account notes" htmlFor={`${uid}-notes`} optional class="span-2">
            <textarea id={`${uid}-notes`} class="input textarea" rows={3} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} placeholder="Check-ins, billing details, hiring context…" data-testid="client-notes" />
          </Field>
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="client-submit">
            {busy && <Spinner />} Add client
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// New job
// ---------------------------------------------------------------------------
export function NewJobModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (j: Job) => void;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const clients = useMemo(() => [...data.clients].sort((a, b) => a.companyName.localeCompare(b.companyName)), [data.clients]);
  const [clientId, setClientId] = useState('');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [employmentType, setEmploymentType] = useState<JobEmploymentType>('full_time');
  const [seniority, setSeniority] = useState<JobSeniority>('mid');
  const [status, setStatus] = useState<JobStatus>('open');
  const [workMode, setWorkMode] = useState<JobWorkMode>('hybrid');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [equityBand, setEquityBand] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setClientId(clients[0]?.id || '');
    setTitle('');
    setLocation('');
    setEmploymentType('full_time');
    setSeniority('mid');
    setStatus('open');
    setWorkMode('hybrid');
    setSalaryMin('');
    setSalaryMax('');
    setEquityBand('');
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open, clients]);

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Give the role a title.';
    if (!clientId) errs.clientId = 'Choose which client this role belongs to.';
    const min = salaryMin.trim() === '' ? undefined : Number(salaryMin);
    const max = salaryMax.trim() === '' ? undefined : Number(salaryMax);
    if (min !== undefined && (Number.isNaN(min) || min < 0)) errs.salaryMin = 'Enter a positive number.';
    if (max !== undefined && (Number.isNaN(max) || max < 0)) errs.salaryMax = 'Enter a positive number.';
    if (min !== undefined && max !== undefined && min > max) errs.salaryMax = 'Maximum should be at least the minimum.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const created = await createJob(db, {
        clientId,
        title: title.trim(),
        location: location.trim() || undefined,
        employmentType,
        seniority,
        status,
        workMode,
        salaryMin: min,
        salaryMax: max,
        openedAt: new Date().toISOString(),
        equityBand: equityBand.trim() || undefined,
      });
      update((w) => ({
        ...w,
        jobs: [...w.jobs, created],
        clientOf: { ...w.clientOf, [created.id]: clientId },
      }));
      toast.push(`${created.title} is now ${JOB_STATUS_LABEL[created.status].toLowerCase()}.`);
      onCreated?.(created);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Requisition" title="Open a new role" subtitle="Define the brief once — applications and interviews hang off it." size="lg" testId="new-job-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          <Field label="Role title" htmlFor={`${uid}-title`} error={errors.title} required class="span-2">
            <input id={`${uid}-title`} class={inputClass(!!errors.title)} value={title} onInput={(e) => setTitle(e.currentTarget.value)} placeholder="e.g. Senior Product Engineer" data-autofocus data-testid="job-title" />
          </Field>
          <Field label="Client" htmlFor={`${uid}-client`} error={errors.clientId} required>
            <select id={`${uid}-client`} class={inputClass(!!errors.clientId)} value={clientId} onChange={(e) => setClientId(e.currentTarget.value)} data-testid="job-client">
              {clients.length === 0 && <option value="">No clients yet — add a client first</option>}
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.companyName}</option>
              ))}
            </select>
          </Field>
          <Field label="Location" htmlFor={`${uid}-location`} optional>
            <input id={`${uid}-location`} class="input" value={location} onInput={(e) => setLocation(e.currentTarget.value)} placeholder="e.g. London" data-testid="job-location" />
          </Field>
          <Field label="Employment type" htmlFor={`${uid}-type`}>
            <select id={`${uid}-type`} class="input" value={employmentType} onChange={(e) => setEmploymentType(e.currentTarget.value as JobEmploymentType)} data-testid="job-type">
              {(['full_time', 'part_time', 'contract'] as JobEmploymentType[]).map((t) => (
                <option key={t} value={t}>{EMPLOYMENT_LABEL[t]}</option>
              ))}
            </select>
          </Field>
          <Field label="Seniority" htmlFor={`${uid}-seniority`}>
            <select id={`${uid}-seniority`} class="input" value={seniority} onChange={(e) => setSeniority(e.currentTarget.value as JobSeniority)} data-testid="job-seniority">
              {(['junior', 'mid', 'senior', 'lead'] as JobSeniority[]).map((s) => (
                <option key={s} value={s}>{SENIORITY_LABEL[s]}</option>
              ))}
            </select>
          </Field>
          <Field label="Work mode" htmlFor={`${uid}-mode`}>
            <select id={`${uid}-mode`} class="input" value={workMode} onChange={(e) => setWorkMode(e.currentTarget.value as JobWorkMode)} data-testid="job-mode">
              {(['onsite', 'hybrid', 'remote'] as JobWorkMode[]).map((m) => (
                <option key={m} value={m}>{WORK_MODE_LABEL[m]}</option>
              ))}
            </select>
          </Field>
          <Field label="Status" htmlFor={`${uid}-status`}>
            <select id={`${uid}-status`} class="input" value={status} onChange={(e) => setStatus(e.currentTarget.value as JobStatus)} data-testid="job-status">
              {(['open', 'on_hold', 'closed'] as JobStatus[]).map((s) => (
                <option key={s} value={s}>{JOB_STATUS_LABEL[s]}</option>
              ))}
            </select>
          </Field>
          <Field label={employmentType === 'contract' ? 'Day rate min (£)' : 'Salary min (£)'} htmlFor={`${uid}-min`} error={errors.salaryMin} optional>
            <input id={`${uid}-min`} type="number" min="0" step="1000" class={inputClass(!!errors.salaryMin)} value={salaryMin} onInput={(e) => setSalaryMin(e.currentTarget.value)} placeholder={employmentType === 'contract' ? '600' : '80000'} data-testid="job-salary-min" />
          </Field>
          <Field label={employmentType === 'contract' ? 'Day rate max (£)' : 'Salary max (£)'} htmlFor={`${uid}-max`} error={errors.salaryMax} optional>
            <input id={`${uid}-max`} type="number" min="0" step="1000" class={inputClass(!!errors.salaryMax)} value={salaryMax} onInput={(e) => setSalaryMax(e.currentTarget.value)} placeholder={employmentType === 'contract' ? '700' : '100000'} data-testid="job-salary-max" />
          </Field>
          <Field label="Equity band" htmlFor={`${uid}-equity`} optional hint="New in schema v2 — shown on the job card and detail." class="span-2">
            <input id={`${uid}-equity`} class="input" value={equityBand} onInput={(e) => setEquityBand(e.currentTarget.value)} placeholder="e.g. 0.05% – 0.12%" data-testid="job-equity" />
          </Field>
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="job-submit">
            {busy && <Spinner />} Create role
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// New candidate
// ---------------------------------------------------------------------------
export function NewCandidateModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (c: Candidate) => void;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { update } = useWorkspace();
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [headline, setHeadline] = useState('');
  const [location, setLocation] = useState('');
  const [source, setSource] = useState<CandidateSource>('linkedin');
  const [years, setYears] = useState('');
  const [skills, setSkills] = useState('');
  const [visa, setVisa] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setEmail('');
    setHeadline('');
    setLocation('');
    setSource('linkedin');
    setYears('');
    setSkills('');
    setVisa(false);
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open]);

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Add the candidate’s full name.';
    if (email.trim() && !EMAIL_RE.test(email.trim())) errs.email = 'Enter a valid email address.';
    if (years.trim() !== '' && (Number.isNaN(Number(years)) || Number(years) < 0 || Number(years) > 60)) {
      errs.years = 'Years of experience should be between 0 and 60.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const created = await createCandidate(db, {
        name: name.trim(),
        email: email.trim() || undefined,
        headline: headline.trim() || undefined,
        location: location.trim() || undefined,
        source,
        yearsExperience: years.trim() === '' ? undefined : Number(years),
        skills: parseSkills(skills),
        visaSponsorship: visa,
      });
      update((w) => ({ ...w, candidates: [...w.candidates, created] }));
      toast.push(`${created.name} added to the talent pool.`);
      onCreated?.(created);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Talent pool" title="Add a candidate" subtitle="Capture the essentials now — you can attach them to roles next." testId="new-candidate-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          <Field label="Full name" htmlFor={`${uid}-name`} error={errors.name} required class="span-2">
            <input id={`${uid}-name`} class={inputClass(!!errors.name)} value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="e.g. Maya Lindholm" data-autofocus data-testid="candidate-name" />
          </Field>
          <Field label="Email" htmlFor={`${uid}-email`} error={errors.email} optional>
            <input id={`${uid}-email`} type="email" class={inputClass(!!errors.email)} value={email} onInput={(e) => setEmail(e.currentTarget.value)} placeholder="name@example.com" data-testid="candidate-email" />
          </Field>
          <Field label="Location" htmlFor={`${uid}-location`} optional>
            <input id={`${uid}-location`} class="input" value={location} onInput={(e) => setLocation(e.currentTarget.value)} placeholder="e.g. London" data-testid="candidate-location" />
          </Field>
          <Field label="Headline" htmlFor={`${uid}-headline`} optional class="span-2">
            <input id={`${uid}-headline`} class="input" value={headline} onInput={(e) => setHeadline(e.currentTarget.value)} placeholder="e.g. Senior backend engineer · payments" data-testid="candidate-headline" />
          </Field>
          <Field label="Source" htmlFor={`${uid}-source`}>
            <select id={`${uid}-source`} class="input" value={source} onChange={(e) => setSource(e.currentTarget.value as CandidateSource)} data-testid="candidate-source">
              {SOURCE_ORDER.map((s) => (
                <option key={s} value={s}>{SOURCE_META[s].label}</option>
              ))}
            </select>
          </Field>
          <Field label="Years of experience" htmlFor={`${uid}-years`} error={errors.years} optional>
            <input id={`${uid}-years`} type="number" min="0" max="60" class={inputClass(!!errors.years)} value={years} onInput={(e) => setYears(e.currentTarget.value)} placeholder="e.g. 7" data-testid="candidate-years" />
          </Field>
          <Field label="Skills" htmlFor={`${uid}-skills`} hint="Comma separated — e.g. TypeScript, React, PostgreSQL" optional class="span-2">
            <input id={`${uid}-skills`} class="input" value={skills} onInput={(e) => setSkills(e.currentTarget.value)} placeholder="TypeScript, React, PostgreSQL" data-testid="candidate-skills" />
          </Field>
          <label class="check-row span-2" for={`${uid}-visa`}>
            <input id={`${uid}-visa`} type="checkbox" checked={visa} onChange={(e) => setVisa(e.currentTarget.checked)} data-testid="candidate-visa" />
            <span>
              <strong>Needs visa sponsorship</strong>
              <small>Stored in Candidate.visaSponsorship (schema v2) and shown on their profile.</small>
            </span>
          </label>
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="candidate-submit">
            {busy && <Spinner />} Add candidate
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// New application
// ---------------------------------------------------------------------------
export function NewApplicationModal({
  open,
  onClose,
  presetJobId,
  presetCandidateId,
}: {
  open: boolean;
  onClose: () => void;
  presetJobId?: string;
  presetCandidateId?: string;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const candidates = useMemo(
    () => [...data.candidates].sort((a, b) => a.name.localeCompare(b.name)),
    [data.candidates],
  );
  const jobs = useMemo(() => {
    const order: Record<string, number> = { open: 0, on_hold: 1, closed: 2 };
    return [...data.jobs].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.title.localeCompare(b.title));
  }, [data.jobs]);
  const [candidateId, setCandidateId] = useState('');
  const [jobId, setJobId] = useState('');
  const [stage, setStage] = useState<ApplicationStage>('sourced');
  const [score, setScore] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Keep the latest job list in a ref: initialising the form must only happen
  // when the modal opens (or its presets change), never when workspace data
  // re-renders — otherwise a late init could overwrite the user's choice.
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  useEffect(() => {
    if (!open) return;
    const currentJobs = jobsRef.current;
    setCandidateId(presetCandidateId || '');
    setJobId(presetJobId || currentJobs.find((j) => j.status === 'open')?.id || currentJobs[0]?.id || '');
    setStage('sourced');
    setScore('');
    setNotes('');
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open, presetCandidateId, presetJobId]);

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!candidateId) errs.candidateId = 'Choose a candidate.';
    if (!jobId) errs.jobId = 'Choose a role.';
    const duplicate =
      candidateId && jobId && data.applications.some((a) => data.candidateOf[a.id] === candidateId && data.jobOf[a.id] === jobId);
    if (duplicate) errs.jobId = 'This candidate already has an application for that role — open it from the pipeline.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const created = await createApplication(db, {
        candidateId,
        jobId,
        stage,
        score: score === '' ? undefined : Number(score),
        notes: notes.trim() || undefined,
        appliedAt: new Date().toISOString(),
      });
      update((w) => ({
        ...w,
        applications: [...w.applications, created],
        jobOf: { ...w.jobOf, [created.id]: jobId },
        candidateOf: { ...w.candidateOf, [created.id]: candidateId },
      }));
      const cand = data.candidates.find((c) => c.id === candidateId);
      const job = data.jobs.find((j) => j.id === jobId);
      toast.push(`${cand?.name || 'Candidate'} added to ${job?.title || 'the role'}.`);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Pipeline" title="Add an application" subtitle="Link a candidate to a role and drop them into the right stage." testId="new-application-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          <Field label="Candidate" htmlFor={`${uid}-candidate`} error={errors.candidateId} required class="span-2">
            <select id={`${uid}-candidate`} class={inputClass(!!errors.candidateId)} value={candidateId} onChange={(e) => setCandidateId(e.currentTarget.value)} data-autofocus data-testid="app-candidate">
              <option value="">Choose a candidate…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.headline ? ` — ${c.headline}` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Role" htmlFor={`${uid}-job`} error={errors.jobId} required class="span-2">
            <select id={`${uid}-job`} class={inputClass(!!errors.jobId)} value={jobId} onChange={(e) => setJobId(e.currentTarget.value)} data-testid="app-job">
              <option value="">Choose a role…</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} · {data.clients.find((c) => c.id === data.clientOf[j.id])?.companyName || 'Client'} ({JOB_STATUS_LABEL[j.status]})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Starting stage" htmlFor={`${uid}-stage`}>
            <select id={`${uid}-stage`} class="input" value={stage} onChange={(e) => setStage(e.currentTarget.value as ApplicationStage)} data-testid="app-stage">
              {STAGE_ORDER.map((s) => (
                <option key={s} value={s}>{STAGE_META[s].label}</option>
              ))}
            </select>
          </Field>
          <Field label="Score" htmlFor={`${uid}-score`} optional>
            <select id={`${uid}-score`} class="input" value={score} onChange={(e) => setScore(e.currentTarget.value)} data-testid="app-score">
              <option value="">Not scored yet</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n} / 5</option>
              ))}
            </select>
          </Field>
          <Field label="Recruiter notes" htmlFor={`${uid}-notes`} optional class="span-2">
            <textarea id={`${uid}-notes`} class="input textarea" rows={3} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} placeholder="Why this person, why this role…" data-testid="app-notes" />
          </Field>
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="app-submit">
            {busy && <Spinner />} Add to pipeline
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Schedule interview
// ---------------------------------------------------------------------------
function applicationLabel(w: Workspace, app: Application): string {
  const cand = candidateForApp(w, app.id);
  const job = jobForApp(w, app.id);
  return `${cand?.name || 'Unknown candidate'} — ${job?.title || 'Unknown role'}`;
}

export function ScheduleInterviewModal({
  open,
  onClose,
  applicationId,
}: {
  open: boolean;
  onClose: () => void;
  applicationId?: string;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const appOptions = useMemo(
    () =>
      [...data.applications].sort((a, b) => applicationLabel(data, a).localeCompare(applicationLabel(data, b))),
    [data],
  );
  const [chosenApp, setChosenApp] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [format, setFormat] = useState<InterviewFormat>('video');
  const [interviewer, setInterviewer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [advance, setAdvance] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChosenApp(applicationId || '');
    setDate(tomorrowInput());
    setTime('10:00');
    setFormat('video');
    setInterviewer('');
    setFeedback('');
    setAdvance(true);
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open, applicationId]);

  const fixedApp = applicationId ? data.applications.find((a) => a.id === applicationId) : undefined;
  const target = fixedApp || data.applications.find((a) => a.id === chosenApp);

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!chosenApp && !applicationId) errs.chosenApp = 'Choose which application this interview is for.';
    const iso = localDateTimeToIso(date, time);
    if (!date) errs.date = 'Pick a date.';
    else if (!iso) errs.date = 'Use a valid date.';
    if (!time) errs.time = 'Pick a start time.';
    if (!interviewer.trim()) errs.interviewer = 'Who is conducting the interview?';
    setErrors(errs);
    if (Object.keys(errs).length || !iso) return;
    const appId = applicationId || chosenApp;
    const app = data.applications.find((a) => a.id === appId);
    setBusy(true);
    setFormError(null);
    try {
      const result = await scheduleInterview(db, {
        applicationId: appId,
        scheduledAt: iso,
        format,
        interviewer: interviewer.trim(),
        feedback: feedback.trim() || undefined,
        outcome: 'pending',
        advanceStage: advance,
        applicationStage: app?.stage,
      });
      update((w) => ({
        ...w,
        interviews: [...w.interviews, result.interview],
        interviewApp: { ...w.interviewApp, [result.interview.id]: appId },
        applications: result.application
          ? w.applications.map((a) => (a.id === result.application!.id ? result.application! : a))
          : w.applications,
      }));
      toast.push(`Interview scheduled for ${fmtDateTime(result.interview.scheduledAt)}.`);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Interview" title="Schedule an interview" subtitle="Pick a time, a format and who’s on the panel." testId="schedule-interview-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          {fixedApp ? (
            <div class="fixed-app span-2">
              <span class="eyebrow">Application</span>
              <strong>{applicationLabel(data, fixedApp)}</strong>
              <span class="muted">Current stage: {STAGE_META[fixedApp.stage].label}</span>
            </div>
          ) : (
            <Field label="Application" htmlFor={`${uid}-app`} error={errors.chosenApp} required class="span-2">
              <select id={`${uid}-app`} class={inputClass(!!errors.chosenApp)} value={chosenApp} onChange={(e) => setChosenApp(e.currentTarget.value)} data-autofocus data-testid="schedule-application">
                <option value="">Choose an application…</option>
                {appOptions.map((a) => (
                  <option key={a.id} value={a.id}>{applicationLabel(data, a)}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Date" htmlFor={`${uid}-date`} error={errors.date} required>
            <input id={`${uid}-date`} type="date" class={inputClass(!!errors.date)} value={date} onInput={(e) => setDate(e.currentTarget.value)} data-testid="schedule-date" />
          </Field>
          <Field label="Start time" htmlFor={`${uid}-time`} error={errors.time} required>
            <input id={`${uid}-time`} type="time" class={inputClass(!!errors.time)} value={time} onInput={(e) => setTime(e.currentTarget.value)} data-testid="schedule-time" />
          </Field>
          <Field label="Format" htmlFor={`${uid}-format`}>
            <select id={`${uid}-format`} class="input" value={format} onChange={(e) => setFormat(e.currentTarget.value as InterviewFormat)} data-testid="schedule-format">
              {(['video', 'phone', 'onsite'] as InterviewFormat[]).map((f) => (
                <option key={f} value={f}>{FORMAT_LABEL[f]}</option>
              ))}
            </select>
          </Field>
          <Field label="Interviewer" htmlFor={`${uid}-int`} error={errors.interviewer} required>
            <input id={`${uid}-int`} class={inputClass(!!errors.interviewer)} value={interviewer} onInput={(e) => setInterviewer(e.currentTarget.value)} placeholder="e.g. Priya Raman" data-testid="schedule-interviewer" />
          </Field>
          <Field label="Prep notes / focus areas" htmlFor={`${uid}-prep`} optional class="span-2">
            <textarea id={`${uid}-prep`} class="input textarea" rows={2} value={feedback} onInput={(e) => setFeedback(e.currentTarget.value)} placeholder="What should the interviewer probe?" data-testid="schedule-notes" />
          </Field>
          {target && (target.stage === 'sourced' || target.stage === 'screening') && (
            <label class="check-row span-2" for={`${uid}-advance`}>
              <input id={`${uid}-advance`} type="checkbox" checked={advance} onChange={(e) => setAdvance(e.currentTarget.checked)} data-testid="schedule-advance" />
              <span>
                <strong>Move to Interview stage</strong>
                <small>{STAGE_META[target.stage].label} → Interview when this interview is booked.</small>
              </span>
            </label>
          )}
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="schedule-submit">
            {busy && <Spinner />} Schedule interview
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Record interview outcome
// ---------------------------------------------------------------------------
export function RecordOutcomeModal({
  open,
  onClose,
  interview,
  application,
}: {
  open: boolean;
  onClose: () => void;
  interview: Interview | null;
  application?: Application;
}) {
  const uid = useId();
  const { db } = useAuth();
  const { data, update } = useWorkspace();
  const toast = useToast();
  const [outcome, setOutcome] = useState<InterviewOutcome>('passed');
  const [feedback, setFeedback] = useState('');
  const [interviewer, setInterviewer] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !interview) return;
    setOutcome(interview.outcome === 'pending' ? 'passed' : interview.outcome);
    setFeedback(interview.feedback || '');
    setInterviewer(interview.interviewer || '');
    setErrors({});
    setFormError(null);
    setBusy(false);
  }, [open, interview]);

  if (!interview) return null;
  const app = application || data.applications.find((a) => a.id === data.interviewApp[interview.id]);
  const cand = app ? candidateForApp(data, app.id) : undefined;
  const job = app ? jobForApp(data, app.id) : undefined;

  async function submit(e: Event) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (outcome !== 'passed' && outcome !== 'failed') errs.outcome = 'Choose passed or not progressed.';
    if (!feedback.trim()) errs.feedback = 'Add a short debrief so the decision is on record.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const updated = await recordInterviewOutcome(db, interview!.id, {
        outcome,
        feedback: feedback.trim(),
        interviewer: interviewer.trim() || undefined,
      });
      update((w) => ({
        ...w,
        interviews: w.interviews.map((i) => (i.id === updated.id ? updated : i)),
      }));
      toast.push(outcome === 'passed' ? 'Interview recorded as passed.' : 'Interview recorded as not progressed.');
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} eyebrow="Interview debrief" title="Record the outcome" subtitle={cand && job ? `${cand.name} · ${job.title}` : 'Capture the decision and feedback.'} testId="record-outcome-modal">
      <form onSubmit={submit} noValidate>
        <div class="form-grid">
          <Field label="Outcome" htmlFor={`${uid}-outcome`} error={errors.outcome} required>
            <select id={`${uid}-outcome`} class={inputClass(!!errors.outcome)} value={outcome} onChange={(e) => setOutcome(e.currentTarget.value as InterviewOutcome)} data-testid="outcome-select">
              <option value="passed">Passed — move forward</option>
              <option value="failed">Not progressed</option>
            </select>
          </Field>
          <Field label="Interviewer" htmlFor={`${uid}-int`} optional>
            <input id={`${uid}-int`} class="input" value={interviewer} onInput={(e) => setInterviewer(e.currentTarget.value)} data-testid="outcome-interviewer" />
          </Field>
          <Field label="Feedback" htmlFor={`${uid}-feedback`} error={errors.feedback} required class="span-2">
            <textarea id={`${uid}-feedback`} class={inputClass(!!errors.feedback)} rows={4} value={feedback} onInput={(e) => setFeedback(e.currentTarget.value)} placeholder="Strengths, concerns, and what happens next…" data-autofocus data-testid="outcome-feedback" />
          </Field>
        </div>
        <FormError message={formError} />
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn-primary" disabled={busy} data-testid="outcome-submit">
            {busy && <Spinner />} Save outcome
          </button>
        </div>
      </form>
    </Modal>
  );
}
