import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { WorkOrder } from '../flxbl/_generated';
import { errorMessage } from '../flxbl/api';
import { useFlxbl } from '../auth/AuthContext';
import type { AssignmentEdge } from '../data/hooks';
import { useGraph, useInvalidateTenant } from '../data/hooks';
import {
  DEFAULT_RISK,
  DEFAULT_SLA_HOURS,
  PRIORITY_LABEL,
  RISK_LABEL,
  SHIFTS,
  SHIFT_LABEL,
  WO_PRIORITIES,
  type Shift,
  type SafetyRisk,
  type WoPriority,
} from '../lib/options';
import {
  formatDate,
  localInputToIso,
  toLocalInput,
} from '../lib/format';
import { Button, Field, Icon, Modal, useToast } from './ui';

/* ================================================================== */
/* Create work order                                                  */
/* ================================================================== */

function defaultDueLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  d.setHours(17, 0, 0, 0);
  return toLocalInput(d);
}

const CREATE_DEFAULTS = () => ({
  title: '',
  assetId: '',
  description: '',
  priority: 'medium' as WoPriority,
  status: 'open' as 'open' | 'scheduled',
  dueLocal: defaultDueLocal(),
  estHours: '2',
  slaHours: String(DEFAULT_SLA_HOURS.medium),
  risk: DEFAULT_RISK.medium as SafetyRisk,
});

export function CreateWorkOrderModal({
  open,
  onClose,
  defaultAssetId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  defaultAssetId?: string;
  onCreated?: (wo: WorkOrder) => void;
}) {
  const { db } = useFlxbl();
  const invalidate = useInvalidateTenant();
  const toast = useToast();
  const { data: graph, isLoading: graphLoading, isError: graphError, refetch: refetchGraph } = useGraph();

  const [form, setForm] = useState(CREATE_DEFAULTS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const estTouched = useRef(false);

  useEffect(() => {
    if (open) {
      const d = CREATE_DEFAULTS();
      setForm({ ...d, assetId: defaultAssetId ?? '' });
      setErrors({});
      setFormError(null);
      setBusy(false);
      estTouched.current = false;
    }
  }, [open, defaultAssetId]);

  const assets = useMemo(() => {
    if (!graph) return [];
    return graph.assets.map((a) => {
      const site = graph.sites.find((s) => s.id === graph.assetSite[a.id]);
      return { id: a.id, name: a.name, serial: a.serialNumber, category: a.category, siteName: site?.name ?? 'No site' };
    });
  }, [graph]);

  const selectedAsset = assets.find((a) => a.id === form.assetId);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key as string]) setErrors((e) => ({ ...e, [key as string]: '' }));
  };

  const onPriority = (p: WoPriority) => {
    setForm((f) => ({
      ...f,
      priority: p,
      slaHours: String(DEFAULT_SLA_HOURS[p]),
      risk: DEFAULT_RISK[p],
      estHours: estTouched.current ? f.estHours : String(Math.max(0.5, DEFAULT_SLA_HOURS[p] >= 24 ? 2 : 2.5)),
    }));
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (form.title.trim().length < 4) e.title = 'Give this job a specific title (at least 4 characters).';
    if (!form.assetId) e.assetId = 'Choose the asset this work order is for.';
    if (form.description.trim().length < 10) e.description = 'Describe the scope of work (at least 10 characters).';
    const dueIso = localInputToIso(form.dueLocal);
    if (!dueIso) e.dueAt = 'Choose a due date and time.';
    else if (new Date(dueIso).getTime() < Date.now() - 60_000) e.dueAt = 'The due date needs to be in the future.';
    const est = Number(form.estHours);
    if (form.estHours.trim() === '' || !Number.isFinite(est) || est <= 0 || est > 200) e.estimatedHours = 'Enter estimated hours between 0.5 and 200.';
    const sla = Number(form.slaHours);
    if (form.slaHours.trim() === '' || !Number.isInteger(sla) || sla < 1 || sla > 720) e.slaHours = 'SLA target must be a whole number of hours (1–720).';
    return e;
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Check the highlighted fields before creating the work order.');
      return;
    }
    setFormError(null);
    setBusy(true);
    const dueIso = localInputToIso(form.dueLocal) as string;
    let created: WorkOrder | null = null;
    try {
      created = await db.workOrders.create({
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority,
        status: form.status,
        dueAt: dueIso,
        estimatedHours: Number(form.estHours),
        slaHours: Number(form.slaHours),
        safetyRisk: form.risk,
      });
      try {
        await db.assets.relationships(form.assetId).hasWorkorder.create(created.id);
      } catch (relErr) {
        // Keep the graph consistent: if the link fails, remove the orphan work order.
        try {
          await db.workOrders.delete(created.id);
        } catch {
          /* best-effort cleanup */
        }
        throw relErr;
      }
      await invalidate();
      toast.push({
        tone: 'success',
        title: 'Work order created',
        message: `${form.title.trim()} is now ${form.status} and linked to ${selectedAsset?.name ?? 'its asset'}.`,
      });
      onCreated?.(created);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not create the work order. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Create work order"
      subtitle="Raise a job against an installed asset. It is linked through Asset → HAS_WORKORDER → WorkOrder, then scheduled with your crew."
      size="lg"
      footer={
        <>
          <span className="field-hint" style={{ marginRight: 'auto' }}>
            Saved to the <b>{'current'}</b> FLXBL workspace only.
          </span>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="plus" type="submit" form="create-wo-form" loading={busy}>
            Create work order
          </Button>
        </>
      }
    >
      <form className="modal-body" id="create-wo-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Work order title" htmlFor="wo-title" required error={errors.title} className="span-2">
            <input
              id="wo-title"
              name="title"
              className="input"
              data-autofocus
              placeholder="e.g. Rooftop unit RTU-1 short-cycling on heating call"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              aria-invalid={errors.title ? 'true' : undefined}
              maxLength={140}
              disabled={busy}
            />
          </Field>

          <Field
            label="Asset"
            htmlFor="wo-asset"
            required
            error={errors.assetId}
            hint={
              graphError ? (
                <button type="button" className="link" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => refetchGraph()}>
                  Could not load assets — retry
                </button>
              ) : selectedAsset ? (
                <>
                  {selectedAsset.siteName} · {selectedAsset.category} · serial <span className="mono">{selectedAsset.serial}</span>
                </>
              ) : (
                'The work order will be linked to this asset’s history.'
              )
            }
          >
            <select
              id="wo-asset"
              name="asset"
              className="select"
              value={form.assetId}
              onChange={(e) => set('assetId', e.target.value)}
              aria-invalid={errors.assetId ? 'true' : undefined}
              disabled={busy || graphLoading}
            >
              <option value="">{graphLoading ? 'Loading assets…' : 'Select an asset…'}</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.siteName}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Priority" htmlFor="wo-priority" required>
            <select
              id="wo-priority"
              name="priority"
              className="select"
              value={form.priority}
              onChange={(e) => onPriority(e.target.value as WoPriority)}
              disabled={busy}
            >
              {WO_PRIORITIES.slice()
                .reverse()
                .map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
            </select>
          </Field>

          <Field label="Scope of work" htmlFor="wo-description" required error={errors.description} className="span-2">
            <textarea
              id="wo-description"
              name="description"
              className="textarea"
              placeholder="What needs doing, what to check first, and any site access notes…"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              aria-invalid={errors.description ? 'true' : undefined}
              rows={3}
              disabled={busy}
            />
          </Field>

          <Field label="Initial status" htmlFor="wo-status" required hint="You can move it along the workflow from the work-order page.">
            <select
              id="wo-status"
              name="status"
              className="select"
              value={form.status}
              onChange={(e) => set('status', e.target.value as 'open' | 'scheduled')}
              disabled={busy}
            >
              <option value="open">Open — needs triage</option>
              <option value="scheduled">Scheduled — crew booked</option>
            </select>
          </Field>

          <Field label="Due date & time" htmlFor="wo-due" required error={errors.dueAt}>
            <input
              id="wo-due"
              name="dueAt"
              type="datetime-local"
              className="input"
              value={form.dueLocal}
              onChange={(e) => set('dueLocal', e.target.value)}
              aria-invalid={errors.dueAt ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field
            label="Estimated hours"
            htmlFor="wo-est"
            required
            error={errors.estimatedHours}
            hint="Used for crew capacity planning."
          >
            <input
              id="wo-est"
              name="estimatedHours"
              type="number"
              className="input"
              min={0.5}
              max={200}
              step={0.5}
              value={form.estHours}
              onChange={(e) => {
                estTouched.current = true;
                set('estHours', e.target.value);
              }}
              aria-invalid={errors.estimatedHours ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field
            label="SLA target (hours)"
            htmlFor="wo-sla"
            required
            error={errors.slaHours}
            hint="v2 field · response target from creation."
          >
            <input
              id="wo-sla"
              name="slaHours"
              type="number"
              className="input"
              min={1}
              max={720}
              step={1}
              value={form.slaHours}
              onChange={(e) => set('slaHours', e.target.value)}
              aria-invalid={errors.slaHours ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Safety risk" htmlFor="wo-risk" required hint="v2 field · drives risk badges on the list and detail.">
            <select
              id="wo-risk"
              name="safetyRisk"
              className="select"
              value={form.risk}
              onChange={(e) => set('risk', e.target.value as SafetyRisk)}
              disabled={busy}
            >
              {(['low', 'medium', 'high'] as SafetyRisk[]).map((r) => (
                <option key={r} value={r}>
                  {RISK_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>

          <div className="form-note">
            <Icon name="info" size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            <span>
              Priority picks sensible defaults for SLA and safety risk — adjust them if this job is different. Due{' '}
              <b>{form.dueLocal ? formatDate(localInputToIso(form.dueLocal) ?? undefined) : '—'}</b>.
            </span>
          </div>

          {formError ? (
            <div className="form-error-banner" role="alert">
              <Icon name="alertTriangle" size={15} style={{ flex: 'none', marginTop: 1 }} />
              <span>{formError}</span>
            </div>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================== */
/* Assign / edit assignment (edge properties)                         */
/* ================================================================== */

export function AssignModal({
  open,
  onClose,
  workOrderId,
  current,
  defaultHours,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  workOrderId: string;
  current: AssignmentEdge | null;
  defaultHours?: number;
  onSaved?: () => void;
}) {
  const { db } = useFlxbl();
  const invalidate = useInvalidateTenant();
  const toast = useToast();
  const { data: graph, isLoading: graphLoading } = useGraph();

  const [techId, setTechId] = useState('');
  const [shift, setShift] = useState<Shift>('day');
  const [hours, setHours] = useState('2');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTechId(current?.technicianId ?? '');
      setShift(current?.shift ?? 'day');
      setHours(String(current?.plannedHours ?? defaultHours ?? 2));
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [open, current, defaultHours]);

  const techs = graph?.technicians ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (!techId) errs.techId = 'Choose a technician for this job.';
    const h = Number(hours);
    if (hours.trim() === '' || !Number.isFinite(h) || h <= 0 || h > 200) errs.hours = 'Planned hours must be between 0.5 and 200.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setFormError(null);
    setBusy(true);
    try {
      const props = { shift, plannedHours: Number(hours) };
      const rels = db.workOrders.relationships(workOrderId).assignedTo;
      const chosen = techs.find((t) => t.id === techId);
      if (current && current.technicianId === techId) {
        await rels.update(techId, props);
      } else if (!current) {
        await rels.create(techId, props);
      } else {
        // Reassign: create the new edge first, then remove the old one; roll back on failure.
        await rels.create(techId, props);
        try {
          await rels.delete(current.technicianId);
        } catch (delErr) {
          try {
            await rels.delete(techId);
          } catch {
            /* best effort */
          }
          throw delErr;
        }
      }
      await invalidate();
      toast.push({
        tone: 'success',
        title: current ? (current.technicianId === techId ? 'Assignment updated' : 'Technician reassigned') : 'Technician assigned',
        message: `${chosen?.name ?? 'Technician'} · ${SHIFT_LABEL[shift]} · ${Number(hours)} planned h`,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not save the assignment. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={current ? 'Edit assignment' : 'Assign technician'}
      subtitle="Shift and planned hours are stored as properties on the ASSIGNED_TO edge in FLXBL — not on the work order itself."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="assign-form" loading={busy} icon="wrench">
            {current ? 'Save assignment' : 'Assign technician'}
          </Button>
        </>
      }
    >
      <form className="modal-body" id="assign-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field
            label="Technician"
            htmlFor="assign-tech"
            required
            error={errors.techId}
            hint={graphLoading ? 'Loading crew…' : 'Only active technicians can be newly assigned.'}
            className="span-2"
          >
            <select
              id="assign-tech"
              name="technician"
              className="select"
              data-autofocus
              value={techId}
              onChange={(e) => {
                setTechId(e.target.value);
                if (errors.techId) setErrors((x) => ({ ...x, techId: '' }));
              }}
              aria-invalid={errors.techId ? 'true' : undefined}
              disabled={busy || graphLoading}
            >
              <option value="">Select a technician…</option>
              {techs.map((t) => (
                <option key={t.id} value={t.id} disabled={!t.active && t.id !== current?.technicianId}>
                  {t.name} — {t.role === 'lead' ? 'Team lead' : t.role === 'contractor' ? 'Contractor' : 'Technician'}
                  {t.active ? '' : ' (unavailable)'}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Shift" htmlFor="assign-shift" required hint="Edge property · day / night / on_call">
            <select
              id="assign-shift"
              name="shift"
              className="select"
              value={shift}
              onChange={(e) => setShift(e.target.value as Shift)}
              disabled={busy}
            >
              {SHIFTS.map((s) => (
                <option key={s} value={s}>
                  {SHIFT_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Planned hours" htmlFor="assign-hours" required error={errors.hours} hint="Edge property · FLOAT">
            <input
              id="assign-hours"
              name="plannedHours"
              type="number"
              className="input"
              min={0.5}
              max={200}
              step={0.5}
              value={hours}
              onChange={(e) => {
                setHours(e.target.value);
                if (errors.hours) setErrors((x) => ({ ...x, hours: '' }));
              }}
              aria-invalid={errors.hours ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <div className="form-note">
            <Icon name="info" size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            {current
              ? 'Saving updates the existing ASSIGNED_TO edge properties (relationships(...).update).'
              : 'Saving creates a new ASSIGNED_TO edge with these properties (relationships(...).create).'}
          </div>

          {formError ? (
            <div className="form-error-banner" role="alert">
              <Icon name="alertTriangle" size={15} style={{ flex: 'none', marginTop: 1 }} />
              <span>{formError}</span>
            </div>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================== */
/* Log inspection                                                     */
/* ================================================================== */

export function InspectionModal({
  open,
  onClose,
  workOrderId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  workOrderId: string;
  onSaved?: () => void;
}) {
  const { db } = useFlxbl();
  const invalidate = useInvalidateTenant();
  const toast = useToast();

  const [summary, setSummary] = useState('');
  const [passed, setPassed] = useState(true);
  const [findings, setFindings] = useState('');
  const [inspectedLocal, setInspectedLocal] = useState(toLocalInput(new Date()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSummary('');
      setPassed(true);
      setFindings('');
      setInspectedLocal(toLocalInput(new Date()));
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (summary.trim().length < 4) errs.summary = 'Add a short summary (at least 4 characters).';
    const iso = localInputToIso(inspectedLocal);
    if (!iso) errs.inspectedAt = 'Choose when the inspection took place.';
    else if (new Date(iso).getTime() > Date.now() + 15 * 60_000) errs.inspectedAt = 'Inspection time cannot be in the future.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setFormError(null);
    setBusy(true);
    let createdId: string | null = null;
    try {
      const inspection = await db.inspections.create({
        summary: summary.trim(),
        passed,
        findings: findings.trim() ? findings.trim() : undefined,
        inspectedAt: iso as string,
      });
      createdId = inspection.id;
      try {
        await db.workOrders.relationships(workOrderId).hasInspection.create(inspection.id);
      } catch (relErr) {
        try {
          await db.inspections.delete(inspection.id);
        } catch {
          /* best-effort cleanup */
        }
        throw relErr;
      }
      await invalidate();
      toast.push({
        tone: 'success',
        title: passed ? 'Inspection logged — passed' : 'Inspection logged — failed',
        message: `${summary.trim()} is attached to this work order via HAS_INSPECTION.`,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, `Could not log the inspection${createdId ? '' : ''}. Please try again.`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Log inspection"
      subtitle="Record what was checked and whether it passed. Saved as an Inspection node linked by WorkOrder → HAS_INSPECTION → Inspection."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="inspection-form" loading={busy} icon="clipboard">
            Log inspection
          </Button>
        </>
      }
    >
      <form className="modal-body" id="inspection-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Summary" htmlFor="insp-summary" required error={errors.summary} className="span-2">
            <input
              id="insp-summary"
              name="summary"
              className="input"
              data-autofocus
              placeholder="e.g. Replaced belt, verified amperage draw within spec"
              value={summary}
              onChange={(e) => {
                setSummary(e.target.value);
                if (errors.summary) setErrors((x) => ({ ...x, summary: '' }));
              }}
              aria-invalid={errors.summary ? 'true' : undefined}
              maxLength={160}
              disabled={busy}
            />
          </Field>

          <Field label="Result" htmlFor="insp-passed" className="span-2">
            <div className="check-row">
              <input
                id="insp-passed"
                name="passed"
                type="checkbox"
                checked={passed}
                onChange={(e) => setPassed(e.target.checked)}
                disabled={busy}
              />
              <label htmlFor="insp-passed">
                Inspection passed — the work meets spec and the asset is safe to return to service
                <span className="field-hint" style={{ display: 'block', fontWeight: 500 }}>
                  Uncheck to record a failed inspection. Failed inspections are flagged in red on the work order.
                </span>
              </label>
            </div>
          </Field>

          <Field label="Findings" htmlFor="insp-findings" hint="Optional · notes, readings, follow-up work, parts used." className="span-2">
            <textarea
              id="insp-findings"
              name="findings"
              className="textarea"
              placeholder="What you found, measurements, parts replaced, and anything the next visit should know…"
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              rows={3}
              disabled={busy}
            />
          </Field>

          <Field label="Inspected at" htmlFor="insp-at" required error={errors.inspectedAt}>
            <input
              id="insp-at"
              name="inspectedAt"
              type="datetime-local"
              className="input"
              value={inspectedLocal}
              onChange={(e) => {
                setInspectedLocal(e.target.value);
                if (errors.inspectedAt) setErrors((x) => ({ ...x, inspectedAt: '' }));
              }}
              aria-invalid={errors.inspectedAt ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <div className="form-note" style={{ alignSelf: 'end' }}>
            {passed ? (
              <>
                <Icon name="checkCircle" size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                This inspection will be marked <b>Passed</b>.
              </>
            ) : (
              <>
                <Icon name="alertTriangle" size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                This inspection will be marked <b>Failed</b> and shown in red.
              </>
            )}
          </div>

          {formError ? (
            <div className="form-error-banner" role="alert">
              <Icon name="alertTriangle" size={15} style={{ flex: 'none', marginTop: 1 }} />
              <span>{formError}</span>
            </div>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
