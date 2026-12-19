import type { Feedback, FeedbackStatus, FeedbackPriority, FeedbackImpact, FeedbackSource } from '../flxbl/_generated';

export interface DemoAccount {
  key: string;
  tenantName: string;
  email: string;
  password: string;
  adminName: string;
  role: string;
  blurb: string;
}

/** Demo workspaces shown on the sign-in screen. These are local demo credentials, not secrets. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: 'northwind',
    tenantName: 'Northwind Digital',
    email: 'relaydesk.northwind@example.com',
    password: 'DemoPass2026!',
    adminName: 'Maya Chen',
    role: 'Delivery Director',
    blurb: 'Boutique studio for hospitality, healthcare and logistics brands across the Pacific Northwest.',
  },
  {
    key: 'bluepeak',
    tenantName: 'Bluepeak Studio',
    email: 'relaydesk.bluepeak@example.com',
    password: 'DemoPass2026!',
    adminName: 'Jonas Berg',
    role: 'Founder & Product Lead',
    blurb: 'Nordic product studio for retail, dental and education brands building customer-facing platforms.',
  },
];

export const STATUS_ORDER: FeedbackStatus[] = ['new', 'triage', 'planned', 'in_progress', 'shipped', 'declined'];
export const OPEN_STATUSES: FeedbackStatus[] = ['new', 'triage', 'planned', 'in_progress'];

export const STATUS_META: Record<FeedbackStatus, { label: string; hint: string; tone: string }> = {
  new: { label: 'New', hint: 'Just landed', tone: 'new' },
  triage: { label: 'Triage', hint: 'Needs a decision', tone: 'triage' },
  planned: { label: 'Planned', hint: 'Committed to a quarter', tone: 'planned' },
  in_progress: { label: 'In progress', hint: 'Being built now', tone: 'in_progress' },
  shipped: { label: 'Shipped', hint: 'Delivered to the client', tone: 'shipped' },
  declined: { label: 'Declined', hint: 'Not now — kept on record', tone: 'declined' },
};

export const PRIORITY_ORDER: FeedbackPriority[] = ['urgent', 'high', 'medium', 'low'];
export const PRIORITY_META: Record<FeedbackPriority, { label: string; tone: string; rank: number }> = {
  urgent: { label: 'Urgent', tone: 'urgent', rank: 0 },
  high: { label: 'High', tone: 'high', rank: 1 },
  medium: { label: 'Medium', tone: 'medium', rank: 2 },
  low: { label: 'Low', tone: 'low', rank: 3 },
};

export const IMPACT_ORDER: FeedbackImpact[] = ['small', 'medium', 'large'];
export const IMPACT_META: Record<FeedbackImpact, { label: string }> = {
  small: { label: 'Small' },
  medium: { label: 'Medium' },
  large: { label: 'Large' },
};

export const SOURCE_ORDER: FeedbackSource[] = ['client', 'internal', 'research'];
export const SOURCE_META: Record<FeedbackSource, { label: string }> = {
  client: { label: 'Client' },
  internal: { label: 'Internal' },
  research: { label: 'Research' },
};

export type Confidence = 'low' | 'medium' | 'high';
export const CONFIDENCE_ORDER: Confidence[] = ['low', 'medium', 'high'];
export const CONFIDENCE_META: Record<Confidence, { label: string; tone: string }> = {
  low: { label: 'Low confidence', tone: 'low' },
  medium: { label: 'Medium confidence', tone: 'medium' },
  high: { label: 'High confidence', tone: 'high' },
};

export const QUARTER_SUGGESTIONS = ['2026 Q4', '2027 Q1', '2027 Q2', '2027 Q3', '2027 Q4'];

export type ProjectStatus = 'discovery' | 'active' | 'paused' | 'launched';
export const PROJECT_STATUS_ORDER: ProjectStatus[] = ['discovery', 'active', 'paused', 'launched'];
export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; tone: string }> = {
  discovery: { label: 'Discovery', tone: 'discovery' },
  active: { label: 'Active', tone: 'active' },
  paused: { label: 'Paused', tone: 'paused' },
  launched: { label: 'Launched', tone: 'launched' },
};

export type ClientStatus = 'active' | 'prospect' | 'archived';
export const CLIENT_STATUS_ORDER: ClientStatus[] = ['active', 'prospect', 'archived'];
export const CLIENT_STATUS_META: Record<ClientStatus, { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'active' },
  prospect: { label: 'Prospect', tone: 'prospect' },
  archived: { label: 'Archived', tone: 'archived' },
};

export type SortKey = 'votes' | 'newest' | 'updated';
export const SORT_OPTIONS: Array<{ key: SortKey; label: string; orderBy: keyof Feedback; direction: 'DESC' | 'ASC' }> = [
  { key: 'votes', label: 'Most voted', orderBy: 'voteCount', direction: 'DESC' },
  { key: 'newest', label: 'Newest first', orderBy: 'createdAt', direction: 'DESC' },
  { key: 'updated', label: 'Recently updated', orderBy: 'updatedAt', direction: 'DESC' },
];

export function sortSpec(key: SortKey) {
  return SORT_OPTIONS.find((o) => o.key === key) ?? SORT_OPTIONS[0];
}

export function displayNameFor(email: string | null | undefined): string {
  if (!email) return 'Workspace member';
  const known = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.toLowerCase());
  if (known) return known.adminName;
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function formatDateShort(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(d);
}

export function toDateInputValue(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '—';
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return '—';
  const diff = Math.max(0, Date.now() - t);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n} ${n === 1 ? singular : (pluralForm ?? singular + 's')}`;
}

export function truncate(text: string, max = 150): string {
  if (text.length <= max) return text;
  return text.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}
