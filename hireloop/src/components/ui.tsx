import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { Icon, type IconName } from './Icon';
import {
  avatarTone,
  initials,
  OUTCOME_LABEL,
  SOURCE_META,
  STAGE_META,
  TIER_META,
  JOB_STATUS_LABEL,
} from '../lib/format';
import type {
  ApplicationStage,
  CandidateSource,
  ClientTier,
  InterviewOutcome,
  JobStatus,
} from '../flxbl/_generated';

// ---------------------------------------------------------------------------
// Avatars & badges
// ---------------------------------------------------------------------------
export function Avatar({
  name,
  size = 38,
  tone,
  class: className,
}: {
  name: string | undefined | null;
  size?: number;
  tone?: string;
  class?: string;
}) {
  const t = tone || avatarTone(name);
  return (
    <span
      class={`avatar avatar-${t}${className ? ` ${className}` : ''}`}
      style={{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.max(10, Math.round(size * 0.34))}px` }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function StageBadge({ stage }: { stage: ApplicationStage }) {
  return (
    <span class={`badge stage-badge stage-${stage}`} data-stage={stage}>
      <span class="badge-dot" aria-hidden="true" />
      {STAGE_META[stage]?.label || stage}
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: InterviewOutcome }) {
  return (
    <span class={`badge outcome-badge outcome-${outcome}`}>
      {outcome === 'passed' ? '✓ ' : outcome === 'failed' ? '× ' : '◷ '}
      {OUTCOME_LABEL[outcome] || outcome}
    </span>
  );
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <span class={`badge status-badge status-${status}`}>
      <span class="badge-dot" aria-hidden="true" />
      {JOB_STATUS_LABEL[status] || status}
    </span>
  );
}

export function TierBadge({ tier }: { tier: ClientTier }) {
  return <span class={`badge tier-badge tier-${tier}`}>{TIER_META[tier]?.label || tier}</span>;
}

export function SourcePill({ source }: { source: CandidateSource }) {
  const meta = SOURCE_META[source] || { label: source, color: '#6c7770' };
  return (
    <span class="source-pill">
      <span class="source-dot" style={{ background: meta.color }} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function VisaBadge({ visa }: { visa?: boolean }) {
  if (visa === undefined || visa === null) {
    return <span class="visa-badge visa-unknown">Visa status not set</span>;
  }
  return visa ? (
    <span class="visa-badge visa-yes" title="This candidate would need visa sponsorship">
      <Icon name="flag" size={12} /> Visa sponsorship needed
    </span>
  ) : (
    <span class="visa-badge visa-no" title="No sponsorship required">
      <Icon name="check" size={12} /> No sponsorship needed
    </span>
  );
}

export function ScoreStars({
  score,
  onChange,
  size = 14,
  showValue = false,
}: {
  score?: number | null;
  onChange?: (score: number) => void;
  size?: number;
  showValue?: boolean;
}) {
  const value = score ?? 0;
  return (
    <span class={`stars${onChange ? ' stars-interactive' : ''}`} title={score != null ? `Score ${score} / 5` : 'Not scored'}>
      {onChange ? (
        [1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            class={`star-btn${n <= Math.round(value) ? ' star-on' : ''}`}
            aria-label={`Rate ${n} out of 5`}
            aria-pressed={n <= Math.round(value)}
            onClick={() => onChange(n)}
          >
            <Icon name="star" size={size} strokeWidth={1.7} />
          </button>
        ))
      ) : (
        [1, 2, 3, 4, 5].map((n) => (
          <span key={n} class={`star${n <= Math.round(value) ? ' star-on' : ''}`}>
            <Icon name="star" size={size} strokeWidth={1.7} />
          </span>
        ))
      )}
      {showValue && <span class="stars-value">{score != null ? score.toFixed(1) : '—'}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  back,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ComponentChildren;
  back?: { label: string; href: string };
}) {
  return (
    <header class="page-header">
      <div class="page-header-main">
        {back && (
          <a class="back-link" href={back.href}>
            <Icon name="chevronLeft" size={14} /> {back.label}
          </a>
        )}
        {eyebrow && <p class="eyebrow">{eyebrow}</p>}
        <h1 class="page-title">{title}</h1>
        {subtitle && <p class="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div class="page-header-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon = 'spark',
  title,
  copy,
  action,
}: {
  icon?: IconName;
  title: string;
  copy?: string;
  action?: ComponentChildren;
}) {
  return (
    <div class="empty-state">
      <span class="empty-icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <p class="empty-title">{title}</p>
      {copy && <p class="empty-copy">{copy}</p>}
      {action && <div class="empty-action">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div class="error-banner" role="alert">
      <span class="error-banner-icon" aria-hidden="true">
        <Icon name="alert" size={17} />
      </span>
      <div class="error-banner-body">
        <strong>Something didn’t load.</strong>
        <span>{message}</span>
      </div>
      {onRetry && (
        <button class="btn btn-sm btn-outline" onClick={onRetry}>
          <Icon name="refresh" size={13} /> Retry
        </button>
      )}
    </div>
  );
}

export function Skeleton({ w, h = 14, r = 7, class: className }: { w?: string; h?: number; r?: number; class?: string }) {
  return (
    <span
      class={`skeleton${className ? ` ${className}` : ''}`}
      style={{ width: w || '100%', height: `${h}px`, borderRadius: `${r}px` }}
      aria-hidden="true"
    />
  );
}

// ---------------------------------------------------------------------------
// Form primitives
// ---------------------------------------------------------------------------
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  class: className,
  optional,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  optional?: boolean;
  children: ComponentChildren;
  class?: string;
}) {
  return (
    <div class={`field${error ? ' field-error' : ''}${className ? ` ${className}` : ''}`}>
      <label class="field-label" for={htmlFor}>
        {label}
        {required && <span class="req" aria-hidden="true"> *</span>}
        {optional && <span class="optional">optional</span>}
      </label>
      {children}
      {error ? (
        <p class="field-error-text" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p class="field-hint">{hint}</p>
      ) : null}
    </div>
  );
}

export const inputClass = (hasError?: boolean) => `input${hasError ? ' input-error' : ''}`;

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------
export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  subtitle,
  children,
  size = 'md',
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  subtitle?: string;
  children: ComponentChildren;
  size?: 'sm' | 'md' | 'lg';
  testId?: string;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const target =
        panel.querySelector<HTMLElement>('[data-autofocus]') ||
        panel.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
      target?.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
      restoreRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div class="modal-layer">
      <div class="modal-scrim" onClick={onClose} aria-hidden="true" />
      <div
        class={`modal-panel modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={panelRef}
        data-testid={testId}
      >
        <header class="modal-head">
          <div>
            {eyebrow && <p class="eyebrow">{eyebrow}</p>}
            <h2 class="modal-title" id={titleId}>
              {title}
            </h2>
            {subtitle && <p class="modal-sub">{subtitle}</p>}
          </div>
          <button type="button" class="icon-btn modal-close" aria-label="Close dialog" onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </header>
        <div class="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div class="form-error" role="alert">
      <Icon name="alert" size={16} /> <span>{message}</span>
    </div>
  );
}

export function Spinner({ size = 15 }: { size?: number }) {
  return <Icon name="spinner" size={size} class="spinner" />;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<{ value: T; label: string; icon?: IconName; testId?: string }>;
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div class="segmented" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          class={`segmented-btn${value === o.value ? ' is-active' : ''}`}
          data-testid={o.testId}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={14} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
