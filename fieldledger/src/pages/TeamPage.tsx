import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useFlxbl } from '../auth/AuthContext';
import { errorMessage } from '../flxbl/api';
import { useGraph, useInvalidateTenant } from '../data/hooks';
import {
  ROLE_LABEL,
  SHIFT_LABEL,
  TECH_ROLES,
  type Shift,
  type TechRole,
} from '../lib/options';
import { pluralize } from '../lib/format';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Icon,
  Modal,
  SkeletonRows,
  useToast,
} from '../components/ui';
import type { Technician } from '../flxbl/_generated';

export function TeamPage() {
  const graphQ = useGraph();
  const [createOpen, setCreateOpen] = useState(false);
  const graph = graphQ.data;

  const rows = useMemo(() => {
    if (!graph) return [];
    const openWos = new Map(graph.workOrders.filter((w) => w.status !== 'completed').map((w) => [w.id, w]));
    return graph.technicians
      .map((tech) => {
        let jobs = 0;
        let hours = 0;
        const shifts: Record<string, number> = {};
        for (const [woId, edges] of Object.entries(graph.assignments)) {
          if (!openWos.has(woId)) continue;
          for (const edge of edges) {
            if (edge.technicianId !== tech.id) continue;
            jobs += 1;
            hours += edge.plannedHours;
            shifts[edge.shift] = (shifts[edge.shift] ?? 0) + 1;
          }
        }
        return { tech, jobs, hours, shifts };
      })
      .sort((a, b) => Number(b.tech.active) - Number(a.tech.active) || b.hours - a.hours || a.tech.name.localeCompare(b.tech.name));
  }, [graph]);

  const maxHours = Math.max(1, ...rows.map((r) => r.hours));
  const activeCount = rows.filter((r) => r.tech.active).length;
  const totalHours = rows.reduce((sum, r) => sum + r.hours, 0);

  return (
    <div data-testid="team-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Crew roster</div>
          <h1 className="page-title">Team</h1>
          <p className="page-sub">
            {graph ? (
              <>
                <strong>{pluralize(rows.length, 'technician')}</strong> · {activeCount} available ·{' '}
                <strong>{totalHours.toFixed(1)} h</strong> planned across open work orders. Workload is computed from the{' '}
                ASSIGNED_TO edge (shift, plannedHours) returned by our GraphQL query.
              </>
            ) : (
              'Loading the crew roster…'
            )}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" icon="userPlus" onClick={() => setCreateOpen(true)}>
            Add technician
          </Button>
        </div>
      </div>

      {graphQ.isLoading ? (
        <SkeletonRows count={4} height={200} />
      ) : graphQ.isError || !graph ? (
        <ErrorState
          title="The team could not load"
          message={errorMessage(graphQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => graphQ.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="team"
          title="No technicians on the roster yet"
          action={
            <Button variant="primary" icon="userPlus" onClick={() => setCreateOpen(true)}>
              Add the first technician
            </Button>
          }
        >
          Add the people who carry the pager. They can then be assigned to work orders with a shift and planned hours.
        </EmptyState>
      ) : (
        <>
          <div className="list-meta">
            <span>
              Available technicians first · workload from open work orders
            </span>
            <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em' }}>
              {rows.filter((r) => !r.tech.active).length} unavailable · {graph.technicians.filter((t) => t.role === 'lead').length} team leads ·{' '}
              {graph.technicians.filter((t) => t.role === 'contractor').length} contractors
            </span>
          </div>
          <div className="team-grid" data-testid="team-grid">
            {rows.map(({ tech, jobs, hours, shifts }) => {
              const shiftEntries = Object.entries(shifts);
              return (
                <article key={tech.id} className="team-card" data-testid="team-card" style={tech.active ? undefined : { opacity: 0.72 }}>
                  <div className="team-top">
                    <Avatar name={tech.name} size="lg" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="team-name">{tech.name}</div>
                      <div className="team-role">
                        {ROLE_LABEL[tech.role]}
                        {tech.active ? (
                          <span className="pill pill-green">Available</span>
                        ) : (
                          <span className="pill pill-slate">Unavailable</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="team-contact">
                    <span>
                      <Icon name="phone" size={13} /> {tech.phone}
                    </span>
                    <span>
                      <Icon name="mail" size={13} /> {tech.email}
                    </span>
                  </div>

                  <div className="team-load">
                    <div className="team-load-line">
                      <span>Open assignments</span>
                      <b>
                        {jobs} {jobs === 1 ? 'job' : 'jobs'} · {hours.toFixed(1)} h
                      </b>
                    </div>
                    <div className="crew-track" role="presentation" title={`${hours.toFixed(1)} planned hours on open jobs`}>
                      <div
                        className={`crew-fill${hours > 32 ? ' over' : hours >= 20 ? ' hot' : ''}`}
                        style={{ width: `${Math.max(hours > 0 ? 4 : 0, Math.round((hours / maxHours) * 100))}%` }}
                      />
                    </div>
                    <div className="row" style={{ gap: 4, marginTop: 8, minHeight: 22 }}>
                      {shiftEntries.length === 0 ? (
                        <span className="pill pill-outline">{tech.active ? 'No open assignments' : 'Not taking assignments'}</span>
                      ) : (
                        shiftEntries.map(([shift, count]) => (
                          <span key={shift} className="pill pill-slate">
                            {SHIFT_LABEL[shift as Shift] ?? shift} · {count}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <CreateTechnicianModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

/* ================================================================== */
/* Add technician                                                     */
/* ================================================================== */

function CreateTechnicianModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db } = useFlxbl();
  const invalidate = useInvalidateTenant();
  const toast = useToast();

  const [name, setName] = useState('');
  const [role, setRole] = useState<TechRole>('technician');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setRole('technician');
      setPhone('');
      setEmail('');
      setActive(true);
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Enter the technician’s full name.';
    if (phone.replace(/\D/g, '').length < 7) errs.phone = 'Enter a mobile number they can be reached on.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid work email address.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Check the highlighted fields before adding the technician.');
      return;
    }
    setFormError(null);
    setBusy(true);
    try {
      const created: Technician = await db.technicians.create({
        name: name.trim(),
        role,
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        active,
      });
      await invalidate();
      toast.push({ tone: 'success', title: 'Technician added', message: `${created.name} is on the roster${created.active ? '' : ' (marked unavailable)'}.` });
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not add the technician. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Add technician"
      subtitle="Add someone to the crew roster. Inactive technicians keep their history but cannot be newly assigned."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="userPlus" type="submit" form="create-tech-form" loading={busy}>
            Add technician
          </Button>
        </>
      }
    >
      <form className="modal-body" id="create-tech-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Full name" htmlFor="tech-name" required error={errors.name} className="span-2">
            <input
              id="tech-name"
              name="name"
              className="input"
              data-autofocus
              placeholder="e.g. Jordan Alvarez"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((x) => ({ ...x, name: '' }));
              }}
              aria-invalid={errors.name ? 'true' : undefined}
              maxLength={100}
              disabled={busy}
            />
          </Field>

          <Field label="Role" htmlFor="tech-role" required>
            <select id="tech-role" name="role" className="select" value={role} onChange={(e) => setRole(e.target.value as TechRole)} disabled={busy}>
              {TECH_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Phone" htmlFor="tech-phone" required error={errors.phone}>
            <input
              id="tech-phone"
              name="phone"
              className="input"
              placeholder="(410) 555-0199"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (errors.phone) setErrors((x) => ({ ...x, phone: '' }));
              }}
              aria-invalid={errors.phone ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Work email" htmlFor="tech-email" required error={errors.email} hint="Used for dispatch notifications.">
            <input
              id="tech-email"
              name="email"
              type="email"
              className="input"
              placeholder="name@company.example"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((x) => ({ ...x, email: '' }));
              }}
              aria-invalid={errors.email ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Availability" htmlFor="tech-active">
            <div className="check-row">
              <input id="tech-active" name="active" type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={busy} />
              <label htmlFor="tech-active">
                Available for new assignments
                <span className="field-hint" style={{ display: 'block', fontWeight: 500 }}>
                  Uncheck for leave or inactive contractors — history stays intact.
                </span>
              </label>
            </div>
          </Field>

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
