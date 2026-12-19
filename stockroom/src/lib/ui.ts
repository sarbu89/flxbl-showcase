/** Tiny presentation helpers: escaping, money/date formatting, icons, toasts, dialogs. */

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

export function money(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number.isFinite(value) ? value : 0);
}

export function moneyWhole(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value || 0);
}

export function num(value: number): string {
  return new Intl.NumberFormat('en-US').format(value ?? 0);
}

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DAY_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const TIME_FMT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return DATE_FMT.format(d);
}

export function fmtDay(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return DAY_FMT.format(d);
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${DAY_FMT.format(d)} · ${TIME_FMT.format(d)}`;
}

export function isoDateInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function titleCase(value: string): string {
  return value.replace(/(^|[\s_-])([a-z])/g, (_m, sep: string, ch: string) => `${sep === '_' ? ' ' : sep}${ch.toUpperCase()}`);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

// ── Inline icons (feather-ish, 24×24 stroke) ────────────────────────────────

const ICON_PATHS: Record<string, string> = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3.3 8.3L12 13l8.7-4.7"/><path d="M12 13v8"/>',
  orders: '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/><path d="M8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2"/><path d="M8 12h8M8 16h5"/>',
  truck: '<path d="M3 6h11v10H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18.4" r="1.8"/><circle cx="17.5" cy="18.4" r="1.8"/>',
  movements: '<path d="M4 7h14"/><path d="M14 3l4 4-4 4"/><path d="M20 17H6"/><path d="M10 13l-4 4 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  alert: '<path d="M12 3l9.6 17H2.4L12 3z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17.2" r=".7" fill="currentColor" stroke="none"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  switch: '<path d="M4 8h13"/><path d="M13 4l4 4-4 4"/><path d="M20 16H7"/><path d="M11 12l-4 4 4 4"/>',
  edit: '<path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4L10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
};

export function icon(name: string, size = 18, className = ''): string {
  const body = ICON_PATHS[name] ?? ICON_PATHS.box;
  return `<svg class="ico ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const logoSvg = (size = 38): string => `
<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 44 44" role="img" aria-label="Stockroom logo">
  <rect x="1.5" y="1.5" width="41" height="41" rx="11" fill="#1d4a3b" stroke="rgba(255,255,255,.22)"/>
  <path d="M10 13.5h24" stroke="#f0b45f" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="11" y="17" width="8" height="8" rx="1.6" fill="rgba(244,240,230,.92)"/>
  <rect x="21.5" y="19" width="5" height="6" rx="1.4" fill="rgba(244,240,230,.55)"/>
  <rect x="28.5" y="17" width="4.5" height="8" rx="1.4" fill="rgba(244,240,230,.32)"/>
  <path d="M10 29h24" stroke="#f0b45f" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="11" y="32" width="13" height="3" rx="1.5" fill="rgba(240,180,95,.75)"/>
  <rect x="26" y="32" width="7" height="3" rx="1.5" fill="rgba(244,240,230,.35)"/>
</svg>`;

// ── Toasts ──────────────────────────────────────────────────────────────────

export type ToastTone = 'success' | 'error' | 'info';

export function toast(message: string, tone: ToastTone = 'info'): void {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.dataset.testid = 'toast';
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const ico = tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'layers';
  el.innerHTML = `${icon(ico, 18)}<span>${esc(message)}</span><button type="button" class="toast-x" aria-label="Dismiss notification">${icon('x', 14)}</button>`;
  el.querySelector('button')?.addEventListener('click', () => el.remove());
  root.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('toast-leaving');
    window.setTimeout(() => el.remove(), 320);
  }, 5200);
}

// ── Dialog (native <dialog>, top layer, Esc to dismiss) ─────────────────────

let activeDialog: HTMLDialogElement | null = null;

export function openDialog(html: string, options: { dismissable?: boolean } = {}): HTMLDialogElement {
  closeDialog();
  const root = document.getElementById('modal-root');
  if (!root) throw new Error('modal root missing');
  root.innerHTML = html;
  const dialog = root.querySelector('dialog');
  if (!dialog) throw new Error('dialog missing from template');
  if (options.dismissable) dialog.dataset.dismissable = 'true';
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDialog();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && dialog.dataset.dismissable === 'true') closeDialog();
  });
  dialog.querySelectorAll<HTMLElement>('[data-close-dialog]').forEach((el) => el.addEventListener('click', () => closeDialog()));
  dialog.showModal();
  activeDialog = dialog;
  return dialog;
}

export function closeDialog(): void {
  if (activeDialog?.open) activeDialog.close();
  activeDialog = null;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { statusCode?: number; message?: string; details?: { message?: string } };
    const base = e.message || e.details?.message || 'Something went wrong';
    if (e.statusCode === 429) return 'The data service is rate-limiting this workspace — try again in a few seconds.';
    if (e.statusCode === 401) return 'Your session has expired. Switch workspace and sign in again.';
    if (e.statusCode === 404) return 'That record is no longer available in this workspace.';
    return base;
  }
  return String(error ?? 'Something went wrong');
}

export function errorStatus(error: unknown): number | null {
  if (error && typeof error === 'object' && 'statusCode' in error) {
    const code = (error as { statusCode?: unknown }).statusCode;
    return typeof code === 'number' ? code : null;
  }
  return null;
}

// ── Shared small fragments ──────────────────────────────────────────────────

export const CATEGORY_LABELS: Record<string, string> = {
  fasteners: 'Fasteners',
  tools: 'Tools',
  electrical: 'Electrical',
  safety: 'Safety',
  plumbing: 'Plumbing',
  other: 'Other',
};

export function categoryChip(category: string): string {
  return `<span class="cat-chip cat-${esc(category)}"><span class="cat-dot"></span>${esc(CATEGORY_LABELS[category] ?? category)}</span>`;
}

export function stockMeter(product: { stockOnHand: number; reorderPoint: number; active?: boolean }): string {
  const low = product.active !== false && product.stockOnHand <= product.reorderPoint;
  const ratio = product.reorderPoint > 0 ? Math.min(1, product.stockOnHand / (product.reorderPoint * 2)) : 1;
  const width = Math.max(4, Math.round(ratio * 100));
  return `<div class="stock-cell">
    <div class="stock-num ${low ? 'low' : ''}">${num(product.stockOnHand)}<span class="stock-of"> / ${num(product.reorderPoint)}</span></div>
    <div class="meter" role="img" aria-label="${low ? 'At or below reorder point' : 'Above reorder point'}"><span class="meter-fill ${low ? 'low' : ''}" style="width:${width}%"></span></div>
  </div>`;
}

export function skeletonPage(label = 'Loading workspace…'): string {
  return `<div class="page" data-testid="loading">
    <div class="skeleton skeleton-line" style="width:180px;height:12px"></div>
    <div class="skeleton skeleton-line" style="width:340px;height:40px;margin-top:14px"></div>
    <div class="skeleton-grid">${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-card"></div>').join('')}</div>
    <div class="skeleton skeleton-block"></div>
    <span class="sr-only">${esc(label)}</span>
  </div>`;
}

export function errorState(error: unknown, retryLabel = 'Try again'): string {
  return `<div class="state-card error-state" role="alert" data-testid="error-state">
    <div class="state-ico">${icon('alert', 26)}</div>
    <h2>We couldn't load this view</h2>
    <p>${esc(errorMessage(error))}</p>
    <button type="button" class="btn btn-primary" data-retry>${icon('refresh', 16)} ${esc(retryLabel)}</button>
  </div>`;
}

/** Renders a structured failure from the write seams (message + detail + reference). */
export interface FailureInfo {
  message: string;
  detail?: string;
  ref?: string;
  partial?: boolean;
  rollbackOk?: boolean;
}

export function failureBoxHtml(f: FailureInfo): string {
  const tag = f.partial ? 'Partial — action needed' : f.rollbackOk ? 'Rolled back — nothing changed' : '';
  return `<div class="fail-body">
    <strong class="fail-msg">${esc(f.message)}</strong>
    ${f.detail ? `<span class="fail-detail">Service said: ${esc(f.detail)}</span>` : ''}
    ${f.ref ? `<span class="fail-ref">Reference <code>${esc(f.ref)}</code></span>` : ''}
    ${tag ? `<span class="fail-tag ${f.partial ? 'is-partial' : 'is-rolled-back'}">${esc(tag)}</span>` : ''}
  </div>`;
}
