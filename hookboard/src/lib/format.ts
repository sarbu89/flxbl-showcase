import type { HookboardEvent } from './api';

export function relativeTime(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '—';
  const diff = Math.max(0, nowMs - t);
  if (diff < 4500) return 'just now';
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZoneName: 'short',
});

export function absoluteTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '—';
  return DATE_TIME.format(new Date(t));
}

export function clockTime(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatAmount(amount: unknown): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(amount);
  } catch {
    return String(amount);
  }
}

export function shortId(value: string, head = 12, tail = 4): string {
  if (!value) return '—';
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export interface EventSummary {
  title: string;
  detail: string;
  test: boolean;
}

export function summarizeEvent(event: HookboardEvent): EventSummary {
  const data = event.payload?.data ?? {};
  const reference = typeof data.reference === 'string' ? data.reference : '';
  const customer = typeof data.customer === 'string' ? data.customer : '';
  const amount = formatAmount(data.amount);
  const stage = typeof data.stage === 'string' ? data.stage : '';
  const isTest = event.eventType === 'webhook.test' || event.source === 'test' || data.test === true;

  if (isTest) {
    return {
      title: 'Test delivery',
      detail: 'Synthetic webhook.test event — no Order behind it.',
      test: true,
    };
  }

  const record = event.entityName || 'Order';
  const label = reference || shortId(event.entityId || data.id || 'record', 10, 4);

  if (event.eventType === 'entity.created') {
    return {
      title: `${record} ${label} created`,
      detail: [customer, amount, stage].filter(Boolean).join(' · '),
      test: false,
    };
  }
  if (event.eventType === 'entity.updated') {
    return {
      title: `${record} ${label} updated`,
      detail: [customer, stage ? `stage → ${stage}` : ''].filter(Boolean).join(' · '),
      test: false,
    };
  }
  if (event.eventType === 'entity.deleted') {
    return {
      title: `${record} ${label} deleted`,
      detail: 'Record removed — the event keeps its own copy of the payload.',
      test: false,
    };
  }
  if (event.eventType === 'scheduled') {
    return { title: 'Scheduled delivery', detail: 'Cron-triggered webhook event.', test: false };
  }
  return {
    title: reference ? `${record} ${reference}` : `${record} event`,
    detail: event.eventType ? `Unclassified event type · ${event.eventType}` : 'Unclassified event type',
    test: false,
  };
}

export function badgeKind(eventType: string): 'created' | 'updated' | 'deleted' | 'test' | 'other' {
  if (eventType === 'entity.created') return 'created';
  if (eventType === 'entity.updated') return 'updated';
  if (eventType === 'entity.deleted') return 'deleted';
  if (eventType === 'webhook.test') return 'test';
  return 'other';
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Something went wrong. Try again.';
}
