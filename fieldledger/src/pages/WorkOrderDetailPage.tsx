import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFlxbl } from '../auth/AuthContext';
import { errorMessage, isNotFound } from '../flxbl/api';
import { useInvalidateTenant, useWorkOrderDetail, type AssignmentEdge } from '../data/hooks';
import {
  CATEGORY_LABEL,
  CONDITION_LABEL,
  PRIORITY_LABEL,
  RISK_LABEL,
  ROLE_LABEL,
  SHIFT_LABEL,
  STATUS_HINT,
  STATUS_LABEL,
  WO_STATUSES,
  type WoStatus,
} from '../lib/options';
import {
  assetRef,
  duePhrase,
  formatDate,
  formatDateTime,
  relativeTime,
  slaState,
  woRef,
} from '../lib/format';
import {
  Avatar,
  Button,
  ConditionPill,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  InlineNotice,
  Modal,
  PriorityPill,
  RiskPill,
  SectionCard,
  SkeletonRows,
  StatusPill,
  useToast,
} from '../components/ui';
import { AssignModal, InspectionModal } from '../components/WorkOrderModals';

export function WorkOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, db } = useFlxbl();
  const detailQ = useWorkOrderDetail(id);
  const invalidate = useInvalidateTenant();
  const toast = useToast();

  const [assignOpen, setAssignOpen] = useState(false);
  const [inspOpen, setInspOpen] = useState(false);
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [statusBusy, setStatusBusy] = useState<WoStatus | null>(null);
  const [unassignBusy, setUnassignBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = detailQ.data;
  const assignment: AssignmentEdge | null = detail?.assignments[0] ?? null;

  const sla = useMemo(() => (detail ? slaState(detail.workOrder) : null), [detail]);

  if (detailQ.isLoading) {
    return (
      <div data-testid="work-order-page">
        <Link to="/work-orders" className="back-link">
          <Icon name="arrowLeft" size={14} /> All work orders
        </Link>
        <div className="skeleton" style={{ height: 92, marginBottom: 14, borderRadius: 14 }} />
        <SkeletonRows count={4} height={110} />
      </div>
    );
  }

  if (detailQ.isError || !detail) {
    if (isNotFound(detailQ.error)) {
      return (
        <div data-testid="work-order-not-found">
          <Link to="/work-orders" className="back-link">
            <Icon name="arrowLeft" size={14} /> All work orders
          </Link>
          <EmptyState
            icon="search"
            title="Work order not found in this workspace"
            action={
              <Link to="/work-orders" className="btn btn-primary">
                <Icon name="workOrders" size={15} /> Back to work orders
              </Link>
            }
          >
            There is no work order with that reference in {session.tenantName}. It may belong to a different workspace, or it
            may have been removed. Records never cross between FLXBL tenants.
          </EmptyState>
        </div>
      );
    }
    return (
      <div data-testid="work-order-page">
        <Link to="/work-orders" className="back-link">
          <Icon name="arrowLeft" size={14} /> All work orders
        </Link>
        <ErrorState
          title="This work order could not load"
          message={errorMessage(detailQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => detailQ.refetch()}
        />
      </div>
    );
  }

  const { workOrder: wo, asset, site, inspections } = detail;
  const due = duePhrase(wo.dueAt);
  const overdue = wo.status !== 'completed' && new Date(wo.dueAt).getTime() < Date.now();
  const completed = wo.status === 'completed';

  async function moveStatus(next: WoStatus) {
    if (!id || !detail || next === detail.workOrder.status || statusBusy) return;
    setStatusBusy(next);
    setActionError(null);
    try {
      // Clearing a DATETIME in FLXBL = PATCH with null (the property is removed).
      await db.workOrders.update(id, {
        status: next,
        completedAt: (next === 'completed' ? new Date().toISOString() : null) as unknown as string,
      });
      await invalidate();
      if (next === 'completed') {
        toast.push({ tone: 'success', title: 'Work order completed', message: 'completedAt was stamped with the current time.' });
      } else if (completed) {
        toast.push({ tone: 'success', title: `Reopened · ${STATUS_LABEL[next]}`, message: 'completedAt was cleared. The job is back on the board.' });
      } else {
        toast.push({ tone: 'success', title: `Moved to ${STATUS_LABEL[next]}`, message: `${woRef(wo.id)} is now ${STATUS_LABEL[next].toLowerCase()}.` });
      }
    } catch (err) {
      setActionError(errorMessage(err, 'Could not move the work order. Please try again.'));
    } finally {
      setStatusBusy(null);
    }
  }

  async function unassign() {
    if (!id || !assignment || unassignBusy) return;
    setUnassignBusy(true);
    try {
      await db.workOrders.relationships(id).assignedTo.delete(assignment.technicianId);
      await invalidate();
      toast.push({ tone: 'success', title: 'Technician unassigned', message: `${assignment.name} was removed from ${woRef(wo.id)}.` });
      setUnassignOpen(false);
    } catch (err) {
      toast.push({ tone: 'error', title: 'Could not unassign', message: errorMessage(err) });
    } finally {
      setUnassignBusy(false);
    }
  }

  return (
    <div data-testid="work-order-page">
      <Link to="/work-orders" className="back-link">
        <Icon name="arrowLeft" size={14} /> All work orders
      </Link>

      <div className="detail-head">
        <div className="detail-title-row">
          <span className="pill pill-ink mono" style={{ letterSpacing: '0.05em' }}>
            {woRef(wo.id)}
          </span>
          <PriorityPill priority={wo.priority} />
          <StatusPill status={wo.status} large />
          {wo.safetyRisk ? <RiskPill risk={wo.safetyRisk} /> : null}
        </div>
        <h1 className="detail-title">{wo.title}</h1>
        <div className="detail-meta">
          <span className="item">
            <Icon name="assets" size={14} />
            {asset ? (
              <Link to={`/assets/${asset.id}`} className="link">
                {asset.name}
              </Link>
            ) : (
              <span>No asset linked</span>
            )}
            {site ? <span>· {site.name}</span> : null}
          </span>
          <span className="item">
            <Icon name="clock" size={14} />
            <span>
              Due <b>{formatDateTime(wo.dueAt)}</b>{' '}
              <span style={{ color: overdue ? 'var(--red)' : due.dueSoon ? 'var(--amber)' : 'var(--muted)', fontWeight: 700 }}>
                ({completed ? `closed ${relativeTime(wo.completedAt)}` : due.text})
              </span>
            </span>
          </span>
          <span className="item">
            <Icon name="wrench" size={14} />
            Est. <b>{wo.estimatedHours} h</b>
          </span>
          <span className="item">
            <Icon name="calendar" size={14} />
            Created <b>{formatDate(wo.createdAt)}</b>
          </span>
        </div>
      </div>

      <div className="detail-grid">
        {/* MAIN */}
        <div className="detail-main">
          <section className="card card-pad" aria-label="Scope of work">
            <div className="card-title" style={{ marginBottom: 8 }}>
              <Icon name="clipboard" size={16} /> Scope of work
            </div>
            <p className="desc-text">{wo.description}</p>
            <div className="detail-subgrid">
              <div>
                <div className="stat-mini-label">Estimated effort</div>
                <div className="stat-mini-value">
                  {wo.estimatedHours} h <small>estimate</small>
                </div>
              </div>
              <div>
                <div className="stat-mini-label">SLA target</div>
                <div className="stat-mini-value">
                  {wo.slaHours && wo.slaHours > 0 ? (
                    <>
                      {wo.slaHours} h <small>response</small>
                    </>
                  ) : (
                    'Not set'
                  )}
                </div>
              </div>
              <div>
                <div className="stat-mini-label">Safety risk</div>
                <div className="stat-mini-value">
                  {wo.safetyRisk ? (
                    <>
                      {RISK_LABEL[wo.safetyRisk]} <small>risk</small>
                    </>
                  ) : (
                    'Not set'
                  )}
                </div>
              </div>
            </div>
          </section>

          <SectionCard
            title={
              <>
                <Icon name="shield" size={16} /> Inspections
                <span className="pill pill-outline" style={{ marginLeft: 4 }}>
                  {inspections.length}
                </span>
              </>
            }
            subtitle="QA sign-offs recorded against this work order via HAS_INSPECTION."
            action={
              <Button variant="primary" size="sm" icon="clipboard" onClick={() => setInspOpen(true)}>
                Log inspection
              </Button>
            }
          >
            {inspections.length === 0 ? (
              <EmptyState icon="clipboard" title="No inspections logged yet" action={
                <Button variant="secondary" size="sm" icon="clipboard" onClick={() => setInspOpen(true)}>
                  Log the first inspection
                </Button>
              }>
                Once the work is checked, record what was found and whether it passed. Inspections stay attached to this
                work order for its whole history.
              </EmptyState>
            ) : (
              <div className="insp-list">
                {inspections.map((insp) => (
                  <article key={insp.id} className="insp" data-testid="inspection-item">
                    <div className="insp-top">
                      <div>
                        <div className="insp-summary">{insp.summary}</div>
                        <div className="insp-when">{formatDateTime(insp.inspectedAt)}</div>
                      </div>
                      <span className={`insp-badge ${insp.passed ? 'pass' : 'fail'}`}>
                        <Icon name={insp.passed ? 'check' : 'x'} size={11} strokeWidth={2.2} />
                        {insp.passed ? 'Passed' : 'Failed'}
                      </span>
                    </div>
                    {insp.findings ? <div className="insp-findings">{insp.findings}</div> : null}
                  </article>
                ))}
              </div>
            )}
          </SectionCard>

          <section className="card card-pad" aria-label="Ledger record">
            <div className="card-title" style={{ marginBottom: 6 }}>
              <Icon name="info" size={16} /> Ledger record
            </div>
            <div className="detail-subgrid" style={{ marginTop: 6, borderTop: 0, paddingTop: 0 }}>
              <div>
                <div className="stat-mini-label">Reference</div>
                <div className="stat-mini-value mono" style={{ fontSize: 12 }}>{woRef(wo.id)}</div>
              </div>
              <div>
                <div className="stat-mini-label">Created</div>
                <div className="stat-mini-value" style={{ fontSize: 12 }}>{formatDateTime(wo.createdAt)}</div>
              </div>
              <div>
                <div className="stat-mini-label">Last updated</div>
                <div className="stat-mini-value" style={{ fontSize: 12 }}>{formatDateTime(wo.updatedAt)}</div>
              </div>
            </div>
            <div className="divider" />
            <div className="row" style={{ gap: 10 }}>
              <span className="mono" style={{ fontSize: 9, color: 'var(--faint)', letterSpacing: '0.06em' }}>
                FLXBL ID
              </span>
              <span className="mono" style={{ fontSize: 10, color: 'var(--muted)', wordBreak: 'break-all' }}>{wo.id}</span>
            </div>
          </section>
        </div>

        {/* ASIDE */}
        <aside className="detail-aside" aria-label="Work order actions">
          {/* Assignment */}
          <section className="card card-pad" aria-label="Technician assignment">
            <div className="aside-label">
              <span>Assignment</span>
              <span className="mono" style={{ fontSize: 8.5 }}>ASSIGNED_TO edge</span>
            </div>
            {assignment ? (
              <>
                <div className="assignee">
                  <Avatar name={assignment.name} size="lg" />
                  <div className="assignee-body">
                    <div className="assignee-name">{assignment.name}</div>
                    <div className="assignee-role">
                      {ROLE_LABEL[assignment.role]}
                      {assignment.active ? '' : ' · unavailable'}
                    </div>
                  </div>
                </div>
                <div className="assignment-props">
                  <div className="assignment-prop">
                    <div className="k">Shift</div>
                    <div className="v">{SHIFT_LABEL[assignment.shift]}</div>
                  </div>
                  <div className="assignment-prop">
                    <div className="k">Planned hours</div>
                    <div className="v">{Number(assignment.plannedHours).toFixed(1)} h</div>
                  </div>
                </div>
                <div className="assignment-actions">
                  <Button variant="secondary" size="sm" icon="edit" onClick={() => setAssignOpen(true)}>
                    Edit assignment
                  </Button>
                  <Button variant="ghost" size="sm" icon="trash" onClick={() => setUnassignOpen(true)}>
                    Unassign
                  </Button>
                </div>
              </>
            ) : (
              <div className="assign-empty">
                <div className="assign-empty-icon">
                  <Icon name="userPlus" size={18} />
                </div>
                <p>No technician assigned yet. Pick someone from the crew and record their shift and planned hours.</p>
                <Button variant="primary" size="sm" icon="userPlus" onClick={() => setAssignOpen(true)}>
                  Assign technician
                </Button>
              </div>
            )}
          </section>

          {/* Status */}
          <section className="card card-pad" aria-label="Workflow status">
            <div className="aside-label">
              <span>Workflow</span>
              <span className="mono" style={{ fontSize: 8.5 }}>PATCH WorkOrder</span>
            </div>
            <div className="status-rail" role="group" aria-label="Move work order status">
              {WO_STATUSES.map((s) => {
                const current = s === wo.status;
                return (
                  <button
                    key={s}
                    type="button"
                    className={`status-opt${current ? ' current' : ''}`}
                    aria-pressed={current}
                    title={STATUS_HINT[s]}
                    disabled={statusBusy !== null || current}
                    onClick={() => moveStatus(s)}
                  >
                    <span className={`sdot ${s}`} aria-hidden="true" />
                    {STATUS_LABEL[s]}
                    <span className="status-opt-hint">{current ? 'Current' : statusBusy === s ? 'Saving…' : ''}</span>
                  </button>
                );
              })}
            </div>
            {actionError ? (
              <div className="form-error-banner" role="alert" style={{ marginTop: 8 }}>
                <Icon name="alertTriangle" size={15} style={{ flex: 'none', marginTop: 1 }} />
                <span>{actionError}</span>
              </div>
            ) : null}
            <p className="status-note">
              {completed
                ? 'Completed stamps completedAt. Choosing another status reopens the job and clears the completion time.'
                : 'Moving to Completed stamps completedAt with the current time. Every change is saved immediately.'}
            </p>
          </section>

          {/* SLA + risk */}
          <section className="card card-pad" aria-label="SLA and safety risk">
            <div className="aside-label">
              <span>SLA &amp; safety</span>
              <span className="pill pill-purple" style={{ fontSize: 8.5, padding: '2px 6px' }}>v2 fields</span>
            </div>
            {sla ? (
              <div className={`sla-box ${sla.tone}`}>
                <div className="sla-box-top">
                  <Icon
                    name={sla.tone === 'bad' ? 'alertTriangle' : sla.tone === 'warn' ? 'clock' : sla.tone === 'ok' ? 'checkCircle' : 'info'}
                    size={15}
                  />
                  {sla.label}
                </div>
                <div className="sla-box-detail">{sla.detail}</div>
              </div>
            ) : null}
            <div className="kv">
              <span className="k">SLA target</span>
              <span className="v">{wo.slaHours && wo.slaHours > 0 ? `${wo.slaHours} hours` : 'Not set'}</span>
            </div>
            <div className="kv">
              <span className="k">Safety risk</span>
              <span className="v">{wo.safetyRisk ? <RiskPill risk={wo.safetyRisk} /> : 'Not set'}</span>
            </div>
            <div className="kv">
              <span className="k">Estimated effort</span>
              <span className="v">{wo.estimatedHours} h</span>
            </div>
            <div className="kv">
              <span className="k">Planned on edge</span>
              <span className="v">{assignment ? `${Number(assignment.plannedHours).toFixed(1)} h` : '—'}</span>
            </div>
            <div className="kv">
              <span className="k">Completed at</span>
              <span className="v">{wo.completedAt ? formatDateTime(wo.completedAt) : '—'}</span>
            </div>
          </section>

          {/* Asset */}
          <section className="card card-pad" aria-label="Linked asset">
            <div className="aside-label">
              <span>Asset</span>
              {asset ? (
                <Link to={`/assets/${asset.id}`} className="link" style={{ fontSize: 11, borderBottom: 0 }}>
                  Open history <Icon name="arrowUpRight" size={11} />
                </Link>
              ) : null}
            </div>
            {asset ? (
              <>
                <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                  <span className={`cat-icon ${asset.category}`}>
                    <Icon name="assets" size={18} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="asset-card-name">{asset.name}</div>
                    <div className="asset-card-site">
                      <Icon name="mapPin" size={12} /> {site?.name ?? 'Unknown site'}
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 10 }}>
                  <div className="kv">
                    <span className="k">Category</span>
                    <span className="v">{CATEGORY_LABEL[asset.category]}</span>
                  </div>
                  <div className="kv">
                    <span className="k">Serial</span>
                    <span className="v mono">{asset.serialNumber}</span>
                  </div>
                  <div className="kv">
                    <span className="k">Condition</span>
                    <span className="v">
                      <ConditionPill condition={asset.condition} />
                    </span>
                  </div>
                  <div className="kv">
                    <span className="k">Asset ref</span>
                    <span className="v mono">{assetRef(asset.id)}</span>
                  </div>
                  {site ? (
                    <div className="kv">
                      <span className="k">Site contact</span>
                      <span className="v">
                        {site.contactName}
                        <br />
                        <span className="muted" style={{ fontWeight: 500 }}>{site.contactPhone}</span>
                      </span>
                    </div>
                  ) : null}
                </div>
                <Link to={`/assets/${asset.id}`} className="btn btn-secondary btn-sm" style={{ width: '100%', marginTop: 12 }}>
                  <Icon name="workOrders" size={14} /> View asset &amp; work-order history
                </Link>
              </>
            ) : (
              <p className="muted" style={{ fontSize: 12 }}>
                This work order is not linked to an asset yet.
              </p>
            )}
          </section>

          <InlineNotice icon="info">
            This record lives in <b>{session.tenantName}</b> only. Signed in as <span className="mono" style={{ fontSize: 10.5 }}>{session.email}</span>.
          </InlineNotice>
        </aside>
      </div>

      {/* Modals */}
      <AssignModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        workOrderId={wo.id}
        current={assignment}
        defaultHours={wo.estimatedHours}
      />
      <InspectionModal open={inspOpen} onClose={() => setInspOpen(false)} workOrderId={wo.id} />

      <ConfirmDialog
        open={unassignOpen}
        title="Unassign this technician?"
        description={
          <>
            <b>{assignment?.name}</b> will be removed from <b>{woRef(wo.id)}</b>, along with the <b>{assignment ? SHIFT_LABEL[assignment.shift] : ''}</b>{' '}
            shift and <b>{assignment ? Number(assignment.plannedHours).toFixed(1) : '0'} planned h</b> stored on the ASSIGNED_TO edge. The
            work order itself stays open and unassigned.
          </>
        }
        confirmLabel="Unassign technician"
        busy={unassignBusy}
        onConfirm={unassign}
        onCancel={() => setUnassignOpen(false)}
      />
    </div>
  );
}

export default WorkOrderDetailPage;
