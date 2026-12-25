import { useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { errorMessage } from '../lib/session';
import { SEVERITIES, severityLabel } from '../lib/format';
import type { Severity } from '../lib/room';

export interface RaiseSignalValues {
  title: string;
  summary: string;
  severity: Severity;
  service: string;
  commander: string;
}

interface RaiseSignalDialogProps {
  onSubmit: (values: RaiseSignalValues) => Promise<void>;
  onClose: () => void;
  defaultCommander?: string;
  used: number;
  cap: number;
}

/** "Raise a signal" — creates an Incident with status OPEN in the shared room. */
export function RaiseSignalDialog({ onSubmit, onClose, defaultCommander = '', used, cap }: RaiseSignalDialogProps) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [severity, setSeverity] = useState<Severity>('SEV3');
  const [service, setService] = useState('');
  const [commander, setCommander] = useState(defaultCommander);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (busy) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give the signal a short headline first.');
      titleRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        title: cleanTitle,
        summary: summary.trim(),
        severity,
        service: service.trim(),
        commander: commander.trim(),
      });
      // Parent closes the dialog on success; keep busy so it cannot double-submit.
    } catch (err) {
      setError(errorMessage(err, 'The signal could not be raised. Try again.'));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Raise a signal" eyebrow={`Shared room · ${cap - used} of ${cap} signal slots left`} onClose={onClose} testId="raise-signal-dialog" wide>
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor="signal-title">
            Headline <span className="req">required</span>
          </label>
          <input
            ref={titleRef}
            id="signal-title"
            data-testid="signal-title"
            className="input"
            type="text"
            maxLength={140}
            placeholder="e.g. Checkout API returning 502s across EU region"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            autoComplete="off"
            required
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="signal-summary">
            Summary
          </label>
          <textarea
            id="signal-summary"
            data-testid="signal-summary"
            className="input textarea"
            rows={3}
            maxLength={600}
            placeholder="What is affected, and what should the next responder know first?"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
          />
        </div>

        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="signal-severity">
              Severity
            </label>
            <select
              id="signal-severity"
              data-testid="signal-severity"
              className="input select"
              value={severity}
              onChange={(event) => setSeverity(event.target.value as Severity)}
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {severityLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="signal-service">
              Service
            </label>
            <input
              id="signal-service"
              data-testid="signal-service"
              className="input"
              type="text"
              maxLength={80}
              placeholder="payments-api"
              value={service}
              onChange={(event) => setService(event.target.value)}
              autoComplete="off"
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="signal-commander">
            Commander
          </label>
          <input
            id="signal-commander"
            data-testid="signal-commander"
            className="input"
            type="text"
            maxLength={80}
            placeholder="Who is commanding this signal?"
            value={commander}
            onChange={(event) => setCommander(event.target.value)}
            autoComplete="off"
          />
        </div>

        <p className="form-hint">
          The signal starts as <strong>Open</strong> and is shared with every tab in the room. Fictional data only — the
          room is public and writable.
        </p>

        {error ? (
          <p className="form-error" role="alert" data-testid="raise-signal-error">
            {error}
          </p>
        ) : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy} data-testid="raise-signal-cancel">
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="raise-signal-submit">
            {busy ? 'Raising…' : 'Raise signal'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
