import { useState } from 'react';
import { Dialog } from './Dialog';
import { errorMessage } from '../lib/session';

interface ConfirmDialogProps {
  title: string;
  body: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  busyLabel?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/**
 * Confirmation used by both destructive actions (delete a signal, delete a
 * timeline update). One dialog at a time; the button shows a pending label
 * and stays disabled while the REST delete is in flight.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  tone = 'danger',
  busyLabel = 'Deleting…',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(errorMessage(err, 'That action did not complete. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog title={title} eyebrow="Confirm" onClose={busy ? () => {} : onClose} testId="confirm-dialog">
      <p className="dialog-body">{body}</p>
      {error ? (
        <p className="form-error" role="alert" data-testid="confirm-error">
          {error}
        </p>
      ) : null}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy} data-testid="confirm-cancel">
          Cancel
        </button>
        <button
          type="button"
          className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => void confirm()}
          disabled={busy}
          data-testid="confirm-delete"
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
