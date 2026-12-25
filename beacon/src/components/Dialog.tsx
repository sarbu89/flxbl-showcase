import { useEffect, useRef, type ReactNode } from 'react';
import { IconClose } from './Icons';

interface DialogProps {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  wide?: boolean;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Small accessible modal: role=dialog + aria-modal, labelled by its heading,
 * focuses the first control on open, traps Tab, closes on Escape or backdrop
 * click, restores focus to the opener, and locks body scroll while open.
 */
export function Dialog({ title, eyebrow, onClose, children, testId, wide = false }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null && !el.hasAttribute('disabled'),
      );
    const first = focusables()[0];
    first?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const els = focusables();
      if (els.length === 0) return;
      const firstEl = els[0]!;
      const lastEl = els[els.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === firstEl || !panel.contains(active)) {
          event.preventDefault();
          lastEl.focus();
        }
      } else if (active === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="beacon-dialog-title"
        className={`dialog-panel${wide ? ' dialog-panel--wide' : ''}`}
        data-testid={testId}
      >
        <header className="dialog-head">
          <div>
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <h2 id="beacon-dialog-title" className="dialog-title">
              {title}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close dialog" onClick={onClose} data-testid="dialog-close">
            <IconClose size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
