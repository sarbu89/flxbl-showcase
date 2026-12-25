/**
 * Small presentation helpers (pure, unit-testable).
 */

export function timeOf(iso: string | undefined | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

/** "just now" · "42s ago" · "12m ago" · "3h ago" · "2d ago" */
export function timeAgo(iso: string | undefined | null, now: number = Date.now()): string {
  const t = timeOf(iso);
  if (!t) return 'time unknown';
  const diff = Math.max(0, now - t);
  if (diff < 10_000) return 'just now';
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

/** Local clock with seconds — "14:47:03". Used by the live wire + timeline stamps. */
export function clockTime(value: number | string | undefined | null): string {
  if (value === undefined || value === null) return '—';
  const ms = typeof value === 'number' ? value : timeOf(value);
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Absolute date/time for tooltips: "25 Dec, 14:47:03". */
export function fullTime(value: number | string | undefined | null): string {
  if (value === undefined || value === null) return '';
  const ms = typeof value === 'number' ? value : timeOf(value);
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

/**
 * Short id for chips/labels. Record ids look like `node_1798216134284_q9gc5p7yl`
 * (or a UUID) — the tail is the distinctive part, so show the last 6 chars.
 */
export function shortId(id: string): string {
  if (!id) return '—';
  return id.length <= 8 ? id : id.slice(-6);
}

export function excerpt(text: string, max = 72): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** "Nadia Okafor" → "NO"; "guest" → "GU". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export const SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const;
export const STATUSES = ['OPEN', 'ACKNOWLEDGED', 'MITIGATING', 'RESOLVED'] as const;
export const UPDATE_KINDS = ['NOTE', 'MITIGATION', 'ROOT_CAUSE'] as const;

export function severityLabel(severity: string | undefined): string {
  switch (severity) {
    case 'SEV1':
      return 'SEV1 · Critical';
    case 'SEV2':
      return 'SEV2 · High';
    case 'SEV3':
      return 'SEV3 · Moderate';
    case 'SEV4':
      return 'SEV4 · Low';
    default:
      return 'SEV? · Unspecified';
  }
}

export function statusLabel(status: string | undefined): string {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'ACKNOWLEDGED':
      return 'Acknowledged';
    case 'MITIGATING':
      return 'Mitigating';
    case 'RESOLVED':
      return 'Resolved';
    default:
      return 'Open';
  }
}

export function kindLabel(kind: string | undefined): string {
  switch (kind) {
    case 'MITIGATION':
      return 'Mitigation';
    case 'ROOT_CAUSE':
      return 'Root cause';
    case 'NOTE':
      return 'Note';
    default:
      return 'Note';
  }
}

export function wireKindLabel(kind: string): string {
  switch (kind) {
    case 'incidentCreated':
      return 'incidentCreated';
    case 'incidentUpdated':
      return 'incidentUpdated';
    case 'incidentDeleted':
      return 'incidentDeleted';
    case 'incidentUpdateCreated':
      return 'incidentUpdateCreated';
    case 'incidentUpdateDeleted':
      return 'incidentUpdateDeleted';
    default:
      return kind;
  }
}

export function statusDescription(status: string | undefined): string {
  switch (status) {
    case 'OPEN':
      return 'Raised — nobody has acknowledged it yet.';
    case 'ACKNOWLEDGED':
      return 'A responder has seen it and owns the next step.';
    case 'MITIGATING':
      return 'A fix or mitigation is in progress.';
    case 'RESOLVED':
      return 'The signal is closed. Reopen it if it comes back.';
    default:
      return '';
  }
}
