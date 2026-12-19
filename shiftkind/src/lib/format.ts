const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function asDate(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDay(iso?: string | null): string {
  const d = asDate(iso);
  if (!d) return '—';
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

export function fmtDayLong(iso?: string | null): string {
  const d = asDate(iso);
  if (!d) return '—';
  return `${WEEKDAYS_LONG[d.getDay()]}, ${MONTHS_LONG[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function fmtDate(iso?: string | null): string {
  const d = asDate(iso);
  if (!d) return '—';
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function fmtTime(iso?: string | null): string {
  const d = asDate(iso);
  if (!d) return '—';
  const h = d.getHours();
  const m = d.getMinutes();
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function fmtTimeRange(startIso?: string | null, endIso?: string | null): string {
  if (!startIso || !endIso) return '—';
  return `${fmtTime(startIso)} – ${fmtTime(endIso)}`;
}

export interface DayBlock { month: string; day: string; weekday: string }

export function dayBlock(iso?: string | null): DayBlock {
  const d = asDate(iso);
  if (!d) return { month: '—', day: '–', weekday: '' };
  return { month: MONTHS_SHORT[d.getMonth()].toUpperCase(), day: String(d.getDate()), weekday: WEEKDAYS_SHORT[d.getDay()] };
}

export function shiftDurationHours(startsAt: string, endsAt: string): number {
  const a = asDate(startsAt);
  const b = asDate(endsAt);
  if (!a || !b) return 0;
  const hours = (b.getTime() - a.getTime()) / 3_600_000;
  return Math.max(0, Math.round(hours * 100) / 100);
}

export function fmtHours(value?: number | null): string {
  if (value == null || Number.isNaN(value)) return '0 h';
  const rounded = Math.round(value * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1).replace(/\.0$/, '')} h`;
}

export function fmtNumber(value?: number | null): string {
  return new Intl.NumberFormat('en-US').format(value ?? 0);
}

export function fmtPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function relativeDay(iso?: string | null, now: Date = new Date()): string {
  const d = asDate(iso);
  if (!d) return '';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfThat = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfThat - startOfToday) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days > 1 && days < 14) return `In ${days} days`;
  if (days < -1 && days > -14) return `${Math.abs(days)} days ago`;
  return fmtDay(iso);
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return `${fmtNumber(count)} ${count === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

export function dateRangeLabel(startIso?: string | null, endIso?: string | null): string {
  if (!startIso) return '—';
  if (!endIso) return `${fmtDate(startIso)} – ongoing`;
  return `${fmtDate(startIso)} – ${fmtDate(endIso)}`;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export function todayLabel(now: Date = new Date()): string {
  return fmtDayLong(now.toISOString());
}

export function toLocalInputValue(iso?: string | null): string {
  const d = asDate(iso);
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function shiftTerm(startsAt?: string | null): 'upcoming' | 'past' | 'cancelled' | 'today' {
  const d = asDate(startsAt);
  if (!d) return 'past';
  return d.getTime() >= Date.now() ? 'upcoming' : 'past';
}
