import type { SafetyRisk, WoPriority, WoStatus } from './options';

const DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const DATE_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const TIME_FMT = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return DATE_FMT.format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return DATE_TIME_FMT.format(d);
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return TIME_FMT.format(d);
}

/** Compact "2d ago" / "in 6h" style relative text. */
export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '—';
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return '—';
  const diff = t - now;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return diff >= 0 ? 'in a moment' : 'just now';
  if (mins < 60) return diff > 0 ? `in ${mins}m` : `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return diff > 0 ? `in ${hours}h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return diff > 0 ? `in ${days}d` : `${days}d ago`;
  const months = Math.round(days / 30);
  return diff > 0 ? `in ${months}mo` : `${months}mo ago`;
}

/** Human duration until/since a date, e.g. "Overdue by 2d 4h" or "Due in 6h". */
export function duePhrase(dueAt: string, now = Date.now()): { text: string; overdue: boolean; dueSoon: boolean } {
  const t = new Date(dueAt).getTime();
  const diff = t - now;
  const overdue = diff < 0;
  const abs = Math.abs(diff);
  const totalMinutes = Math.floor(abs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  let span: string;
  if (days > 0) span = `${days}d${hours > 0 ? ` ${hours}h` : ''}`;
  else if (hours > 0) span = `${hours}h${mins > 0 ? ` ${mins}m` : ''}`;
  else span = `${Math.max(mins, 1)}m`;
  return {
    text: overdue ? `Overdue by ${span}` : `Due in ${span}`,
    overdue,
    dueSoon: !overdue && diff < 24 * 3600 * 1000,
  };
}

export type SlaTone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SlaState {
  label: string;
  tone: SlaTone;
  detail: string;
}

/** SLA state derived from the due date, completion time and the v2 slaHours target. */
export function slaState(
  wo: { status: WoStatus; dueAt: string; completedAt?: string | null; slaHours?: number | null },
  now = Date.now(),
): SlaState {
  const due = new Date(wo.dueAt).getTime();
  const target =
    wo.slaHours !== undefined && wo.slaHours !== null ? ` · ${wo.slaHours}h target` : '';
  if (wo.status === 'completed') {
    if (!wo.completedAt) return { label: 'Closed', tone: 'neutral', detail: `No completion time recorded${target}` };
    const completed = new Date(wo.completedAt).getTime();
    if (completed <= due) {
      return { label: 'Closed on time', tone: 'ok', detail: `Signed off ${formatDateTime(wo.completedAt)}${target}` };
    }
    const late = duePhrase(wo.dueAt, completed);
    return { label: 'Closed late', tone: 'bad', detail: `${late.text.replace('Overdue by', 'Signed off')} after due date${target}` };
  }
  const diff = due - now;
  if (diff < 0) {
    const late = duePhrase(wo.dueAt, now);
    return { label: 'SLA breached', tone: 'bad', detail: `${late.text}${target}` };
  }
  if (diff < 24 * 3600 * 1000) {
    const left = duePhrase(wo.dueAt, now);
    return { label: 'SLA at risk', tone: 'warn', detail: `${left.text}${target}` };
  }
  return { label: 'On track', tone: 'ok', detail: `Due ${formatDateTime(wo.dueAt)}${target}` };
}

export function isOverdue(wo: { status: WoStatus; dueAt: string }, now = Date.now()): boolean {
  return wo.status !== 'completed' && new Date(wo.dueAt).getTime() < now;
}

/** Short, stable work-order reference derived from the FLXBL node id. */
export function woRef(id: string): string {
  const raw = id.replace(/^node_/, '').replace(/[^a-zA-Z0-9]/g, '');
  return `WO-${raw.slice(-5).toUpperCase().padStart(5, '0')}`;
}

export function assetRef(id: string): string {
  const raw = id.replace(/^node_/, '').replace(/[^a-zA-Z0-9]/g, '');
  return `AST-${raw.slice(-4).toUpperCase().padStart(4, '0')}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_TONES = ['plum', 'teal', 'amber', 'blue', 'rose', 'moss'];
export function avatarTone(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Value for <input type="date"> in local time. */
export function toDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function dateInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function shortId(id: string): string {
  return id.replace(/^node_/, '').slice(0, 8);
}

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function riskTone(risk: SafetyRisk | null | undefined): SlaTone {
  if (risk === 'high') return 'bad';
  if (risk === 'medium') return 'warn';
  if (risk === 'low') return 'ok';
  return 'neutral';
}

export function priorityTone(p: WoPriority): string {
  switch (p) {
    case 'urgent':
      return 'urgent';
    case 'high':
      return 'high';
    case 'medium':
      return 'medium';
    case 'low':
      return 'low';
  }
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
