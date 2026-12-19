import type {
  ApplicationStage,
  CandidateSource,
  ClientTier,
  InterviewFormat,
  InterviewOutcome,
  JobEmploymentType,
  JobSeniority,
  JobStatus,
  JobWorkMode,
} from '../flxbl/_generated';

// Pipeline columns in order. `rejected` is a terminal stage kept at the end.
export const STAGE_ORDER: ApplicationStage[] = [
  'sourced',
  'screening',
  'interview',
  'offer',
  'hired',
  'rejected',
];

export const STAGE_META: Record<ApplicationStage, { label: string; blurb: string }> = {
  sourced: { label: 'Sourced', blurb: 'Identified, not yet contacted' },
  screening: { label: 'Screening', blurb: 'Intro call or review' },
  interview: { label: 'Interview', blurb: 'In active interview loops' },
  offer: { label: 'Offer', blurb: 'Offer out or in negotiation' },
  hired: { label: 'Hired', blurb: 'Accepted — welcome aboard' },
  rejected: { label: 'Closed', blurb: 'Not moving forward' },
};

export const SOURCE_META: Record<CandidateSource, { label: string; color: string }> = {
  linkedin: { label: 'LinkedIn', color: '#3f6f8f' },
  referral: { label: 'Referral', color: '#d95f3b' },
  website: { label: 'Website', color: '#5b7f5f' },
  event: { label: 'Event', color: '#c0913b' },
  outbound: { label: 'Outbound', color: '#7a63a8' },
};

export const SOURCE_ORDER: CandidateSource[] = ['linkedin', 'referral', 'website', 'event', 'outbound'];

export const TIER_META: Record<ClientTier, { label: string }> = {
  standard: { label: 'Standard' },
  preferred: { label: 'Preferred' },
  strategic: { label: 'Strategic' },
};

export const EMPLOYMENT_LABEL: Record<JobEmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
};

export const SENIORITY_LABEL: Record<JobSeniority, string> = {
  junior: 'Junior',
  mid: 'Mid-level',
  senior: 'Senior',
  lead: 'Lead',
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  open: 'Open',
  on_hold: 'On hold',
  closed: 'Closed',
};

export const WORK_MODE_LABEL: Record<JobWorkMode, string> = {
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};

export const FORMAT_LABEL: Record<InterviewFormat, string> = {
  video: 'Video call',
  phone: 'Phone',
  onsite: 'On-site',
};

export const OUTCOME_LABEL: Record<InterviewOutcome, string> = {
  pending: 'Pending',
  passed: 'Passed',
  failed: 'Not progressed',
};

export function titleCase(value: string): string {
  return value
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function initials(name: string | undefined | null): string {
  if (!name) return '?';
  return name
    .replace(/[^\p{L}\p{N}\s'-]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

// Deterministic avatar tone so the same person always gets the same colour.
const AVATAR_TONES = ['pine', 'ember', 'sky', 'plum', 'moss', 'gold'] as const;
export function avatarTone(seed: string | undefined | null): string {
  if (!seed) return 'pine';
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

const DAY = 86400000;

export function parseDate(iso: string | undefined | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDateShort(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function fmtTime(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDateTime(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(iso)}`;
}

export function fmtLongDate(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function relativeDays(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  const diff = d.getTime() - Date.now();
  const days = Math.round(diff / DAY);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 0) return `in ${days} day${days === 1 ? '' : 's'}`;
  return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ago`;
}

export function dayLabel(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '—';
  const today = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const delta = Math.round((startOf(d) - startOf(today)) / DAY);
  if (delta === 0) return `Today · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  if (delta === 1) return `Tomorrow · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  if (delta === -1) return `Yesterday · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** "mm:ss" → Date on the given yyyy-mm-dd local day; returns ISO or null. */
export function localDateTimeToIso(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function toDateInput(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toTimeInput(iso: string | undefined | null): string {
  const d = parseDate(iso);
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatSalary(
  min: number | undefined | null,
  max: number | undefined | null,
  employmentType?: JobEmploymentType,
): string {
  const isContract = employmentType === 'contract';
  const fmt = (n: number) => (isContract ? `£${Math.round(n)}` : `£${Math.round(n / 1000)}k`);
  if (min != null && max != null) return isContract ? `${fmt(min)}–${fmt(max)}/day` : `${fmt(min)}–${fmt(max)}`;
  if (min != null) return `From ${fmt(min)}${isContract ? '/day' : ''}`;
  if (max != null) return `Up to ${fmt(max)}${isContract ? '/day' : ''}`;
  return 'Salary not set';
}

export function pluralize(n: number, one: string, many?: string): string {
  return `${n} ${n === 1 ? one : many || `${one}s`}`;
}

export function weekRangeLabel(): string {
  const now = new Date();
  const monday = new Date(now);
  const dow = (now.getDay() + 6) % 7; // Mon = 0
  monday.setDate(now.getDate() - dow);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const left = monday.toLocaleDateString('en-GB', { day: 'numeric', month: sameMonth ? undefined : 'short' });
  const right = sunday.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `${left} – ${right}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function todayLong(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function startOfWeekMs(now = Date.now()): number {
  const d = new Date(now);
  const dow = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function stageIndex(stage: ApplicationStage): number {
  return STAGE_ORDER.indexOf(stage);
}
