import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFlxbl } from '../auth/AuthContext';
import { errorMessage, isNotFound } from '../flxbl/api';
import { useAssetDetail, useGraph } from '../data/hooks';
import {
  CATEGORY_LABEL,
  CONDITION_LABEL,
  ROLE_LABEL,
  SERVICE_TIER_LABEL,
  SITE_TYPE_LABEL,
} from '../lib/options';
import {
  assetRef,
  duePhrase,
  formatDate,
  formatDateTime,
  isOverdue,
  slaState,
  woRef,
} from '../lib/format';
import {
  Avatar,
  Button,
  ConditionPill,
  EmptyState,
  ErrorState,
  Icon,
  PriorityPill,
  SlaInline,
  SkeletonRows,
  StatusPill,
} from '../components/ui';
import { CreateWorkOrderModal } from '../components/WorkOrderModals';
import type { WorkOrder } from '../flxbl/_generated';

export function AssetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const detailQ = useAssetDetail(id);
  const graphQ = useGraph();
  const [newWoOpen, setNewWoOpen] = useState(false);

  const detail = detailQ.data;
  const graph = graphQ.data;

  const assetInspections = useMemo(() => {
    if (!detail || !graph) return [];
    const rows: Array<{ id: string; summary: string; passed: boolean; inspectedAt: string; workOrderId: string; workOrderTitle: string }> = [];
    for (const wo of detail.workOrders) {
      for (const insp of graph.inspections[wo.id] ?? []) {
        rows.push({ id: insp.id, summary: insp.summary, passed: insp.passed, inspectedAt: insp.inspectedAt, workOrderId: wo.id, workOrderTitle: wo.title });
      }
    }
    rows.sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime());
    return rows;
  }, [detail, graph]);

  if (detailQ.isLoading) {
    return (
      <div data-testid="asset-page">
        <Link to="/assets" className="back-link">
          <Icon name="arrowLeft" size={14} /> All assets
        </Link>
        <div className="skeleton" style={{ height: 92, marginBottom: 14, borderRadius: 14 }} />
        <SkeletonRows count={4} height={110} />
      </div>
    );
  }

  if (detailQ.isError || !detail) {
    if (isNotFound(detailQ.error)) {
      return (
        <div data-testid="asset-not-found">
          <Link to="/assets" className="back-link">
            <Icon name="arrowLeft" size={14} /> All assets
          </Link>
          <EmptyState
            icon="search"
            title="Asset not found in this workspace"
            action={
              <Link to="/assets" className="btn btn-primary">
                <Icon name="assets" size={15} /> Back to assets
              </Link>
            }
          >
            There is no asset with that id in this FLXBL tenant. It may belong to another workspace or may have been removed.
          </EmptyState>
        </div>
      );
    }
    return (
      <div data-testid="asset-page">
        <Link to="/assets" className="back-link">
          <Icon name="arrowLeft" size={14} /> All assets
        </Link>
        <ErrorState
          title="This asset could not load"
          message={errorMessage(detailQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => detailQ.refetch()}
        />
      </div>
    );
  }

  const { asset, site, workOrders, openCount, completedCount } = detail;
  const warrantyActive = new Date(asset.warrantyUntil).getTime() > Date.now();
  const passedCount = assetInspections.filter((i) => i.passed).length;
  const failedCount = assetInspections.filter((i) => !i.passed).length;
  const assignedTo = (woId: string) => graph?.assignments[woId]?.[0] ?? null;

  return (
    <div data-testid="asset-page">
      <Link to="/assets" className="back-link">
        <Icon name="arrowLeft" size={14} /> All assets
      </Link>

      <div className="detail-head">
        <div className="detail-title-row">
          <span className={`cat-icon ${asset.category}`}>
            <Icon name="assets" size={18} />
          </span>
          <span className="pill pill-outline">{CATEGORY_LABEL[asset.category]}</span>
          <ConditionPill condition={asset.condition} />
          {warrantyActive ? (
            <span className="pill pill-green">In warranty</span>
          ) : (
            <span className="pill pill-slate">Warranty expired</span>
          )}
          <span className="pill pill-ink mono" style={{ letterSpacing: '0.05em' }}>
            {assetRef(asset.id)}
          </span>
        </div>
        <h1 className="detail-title">{asset.name}</h1>
        <div className="detail-meta">
          <span className="item">
            <Icon name="mapPin" size={14} />
            {site ? (
              <Link to={`/assets?site=${site.id}`} className="link">
                {site.name}
              </Link>
            ) : (
              <span>No site linked</span>
            )}
            {site ? <span>· {site.city}</span> : null}
          </span>
          <span className="item">
            <Icon name="info" size={14} />
            Serial <b className="mono" style={{ fontSize: 11.5 }}>{asset.serialNumber}</b>
          </span>
          <span className="item">
            <Icon name="shield" size={14} />
            Warranty to <b>{formatDate(asset.warrantyUntil)}</b>
          </span>
          <span className="item">
            <Icon name="calendar" size={14} />
            Installed <b>{formatDate(asset.installedAt)}</b>
          </span>
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <section className="card card-pad" aria-label="Asset summary">
            <div className="row-between" style={{ alignItems: 'flex-start', gap: 14 }}>
              <div>
                <div className="card-title" style={{ marginBottom: 6 }}>
                  <Icon name="activity" size={16} /> Service snapshot
                </div>
                <p className="card-sub" style={{ maxWidth: 520 }}>
                  Everything raised against this asset, in one history. New work orders created here are linked with
                  Asset → HAS_WORKORDER → WorkOrder.
                </p>
              </div>
              <Button variant="primary" icon="plus" onClick={() => setNewWoOpen(true)}>
                New work order for this asset
              </Button>
            </div>
            <div className="detail-subgrid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginTop: 16 }}>
              <div>
                <div className="stat-mini-label">Work orders</div>
                <div className="stat-mini-value">{workOrders.length}</div>
              </div>
              <div>
                <div className="stat-mini-label">Open</div>
                <div className="stat-mini-value" style={{ color: openCount > 0 ? 'var(--accent-ink)' : undefined }}>
                  {openCount}
                </div>
              </div>
              <div>
                <div className="stat-mini-label">Completed</div>
                <div className="stat-mini-value">{completedCount}</div>
              </div>
              <div>
                <div className="stat-mini-label">Inspections</div>
                <div className="stat-mini-value">
                  {assetInspections.length}
                  {assetInspections.length > 0 ? (
                    <small style={{ color: failedCount > 0 ? 'var(--red)' : 'var(--green)' }}>
                      {' '}· {passedCount} passed{failedCount > 0 ? `, ${failedCount} failed` : ''}
                    </small>
                  ) : null}
                </div>
              </div>
            </div>
            {asset.notes ? (
              <>
                <div className="divider" style={{ marginTop: 14 }} />
                <div className="stat-mini-label" style={{ marginBottom: 5 }}>Service notes</div>
                <p className="desc-text" style={{ fontSize: 13 }}>{asset.notes}</p>
              </>
            ) : null}
          </section>

          <section className="card" aria-label="Work-order history">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="workOrders" size={16} /> Work-order history
                  <span className="pill pill-outline" style={{ marginLeft: 4 }}>{workOrders.length}</span>
                </div>
                <div className="card-sub">Every job raised against {asset.name}, newest due date first.</div>
              </div>
              <Button variant="secondary" size="sm" icon="plus" onClick={() => setNewWoOpen(true)}>
                Raise work order
              </Button>
            </div>
            <div className="card-body">
              {workOrders.length === 0 ? (
                <EmptyState
                  icon="workOrders"
                  title="No work orders for this asset yet"
                  action={
                    <Button variant="primary" size="sm" icon="plus" onClick={() => setNewWoOpen(true)}>
                      Raise the first work order
                    </Button>
                  }
                >
                  When something needs attention on this equipment, raise a work order here and it will stay linked to this
                  asset’s history.
                </EmptyState>
              ) : (
                <div className="wo-list" data-testid="asset-wo-history">
                  {workOrders.map((wo: WorkOrder) => {
                    const edge = assignedTo(wo.id);
                    const overdue = isOverdue(wo);
                    const due = duePhrase(wo.dueAt);
                    const sla = slaState(wo);
                    return (
                      <Link
                        key={wo.id}
                        to={`/work-orders/${wo.id}`}
                        className={`wo-row${overdue ? ' is-overdue' : ''}`}
                        aria-label={`Open work order ${wo.title}`}
                      >
                        <div className="wo-main">
                          <div className="wo-title">{wo.title}</div>
                          <div className="wo-meta">
                            <span className="ref">{woRef(wo.id)}</span>
                            <span className="sep" aria-hidden="true">·</span>
                            <span>{PRIORITY_LABEL_SHORT[wo.priority]} priority</span>
                            <span className="sep" aria-hidden="true">·</span>
                            <span>{wo.estimatedHours} h est.</span>
                          </div>
                        </div>
                        <div className="wo-cell wo-prio-cell">
                          <PriorityPill priority={wo.priority} />
                        </div>
                        <div className="wo-cell wo-status-cell">
                          <StatusPill status={wo.status} />
                        </div>
                        <div className="wo-cell wo-sla-cell">
                          <div className="sla-cell">
                            <SlaInline label={sla.label} tone={sla.tone} />
                            <span className="wo-cell-sub">
                              {wo.slaHours && wo.slaHours > 0 ? `SLA ${wo.slaHours}h` : 'SLA —'}
                              {' · '}
                              {wo.safetyRisk ? `${wo.safetyRisk} risk` : 'risk —'}
                            </span>
                          </div>
                        </div>
                        <div className="wo-assignee">
                          {edge ? (
                            <>
                              <Avatar name={edge.name} size="sm" />
                              <span className="name">{edge.name}</span>
                            </>
                          ) : (
                            <span className="wo-assignee unassigned">
                              <Icon name="user" size={12} /> Unassigned
                            </span>
                          )}
                        </div>
                        <div className="wo-cell wo-due-cell">
                          <div>
                            <div className="wo-due-main">{formatDateTime(wo.dueAt)}</div>
                            <div className={`wo-due-relative ${overdue ? 'bad' : due.dueSoon ? 'warn' : ''}`}>{due.text}</div>
                          </div>
                        </div>
                        <div className="wo-chevron" aria-hidden="true">
                          <Icon name="chevronRight" size={16} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="detail-aside" aria-label="Asset details">
          <section className="card card-pad" aria-label="Asset facts">
            <div className="aside-label">
              <span>Asset facts</span>
              <span className="mono" style={{ fontSize: 8.5 }}>Asset</span>
            </div>
            <div className="kv">
              <span className="k">Category</span>
              <span className="v">{CATEGORY_LABEL[asset.category]}</span>
            </div>
            <div className="kv">
              <span className="k">Condition</span>
              <span className="v">{CONDITION_LABEL[asset.condition]}</span>
            </div>
            <div className="kv">
              <span className="k">Serial number</span>
              <span className="v mono">{asset.serialNumber}</span>
            </div>
            <div className="kv">
              <span className="k">Installed</span>
              <span className="v">{formatDate(asset.installedAt)}</span>
            </div>
            <div className="kv">
              <span className="k">Warranty until</span>
              <span className="v">
                {formatDate(asset.warrantyUntil)}{' '}
                <span style={{ color: warrantyActive ? 'var(--green)' : 'var(--muted)', fontWeight: 600, fontSize: 11 }}>
                  ({warrantyActive ? 'active' : 'expired'})
                </span>
              </span>
            </div>
            <div className="kv">
              <span className="k">Asset ref</span>
              <span className="v mono">{assetRef(asset.id)}</span>
            </div>
            <div className="kv">
              <span className="k">FLXBL id</span>
              <span className="v mono" style={{ fontSize: 9.5, wordBreak: 'break-all' }}>{asset.id}</span>
            </div>
          </section>

          <section className="card card-pad" aria-label="Site">
            <div className="aside-label">
              <span>Site</span>
              {site ? (
                <Link to={`/assets?site=${site.id}`} className="link" style={{ fontSize: 11, borderBottom: 0 }}>
                  View site assets <Icon name="arrowUpRight" size={11} />
                </Link>
              ) : null}
            </div>
            {site ? (
              <>
                <div className="row" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <span className="cat-icon" style={{ background: 'var(--panel-3)', color: 'var(--ink-2)' }}>
                    <Icon name="sites" size={18} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="asset-card-name">{site.name}</div>
                    <div className="asset-card-site">
                      <Icon name="mapPin" size={12} /> {site.address}, {site.city}
                    </div>
                  </div>
                </div>
                <div className="row" style={{ gap: 6, marginTop: 10 }}>
                  <span className="pill pill-outline">{SITE_TYPE_LABEL[site.siteType]}</span>
                  <span className={`pill ${site.serviceTier === 'vip' ? 'pill-ink' : site.serviceTier === 'priority' ? 'pill-orange' : 'pill-slate'}`}>
                    {SERVICE_TIER_LABEL[site.serviceTier]} tier
                  </span>
                </div>
                <div style={{ marginTop: 9 }}>
                  <div className="kv">
                    <span className="k">Contact</span>
                    <span className="v">{site.contactName}</span>
                  </div>
                  <div className="kv">
                    <span className="k">Phone</span>
                    <span className="v">
                      <a className="link" href={`tel:${site.contactPhone.replace(/[^\d+]/g, '')}`} style={{ borderBottom: 0 }}>
                        {site.contactPhone}
                      </a>
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <p className="muted" style={{ fontSize: 12 }}>This asset is not linked to a site.</p>
            )}
          </section>

          <section className="card card-pad" aria-label="Asset inspections">
            <div className="aside-label">
              <span>Inspections on this asset</span>
              <span className="mono" style={{ fontSize: 8.5 }}>{assetInspections.length}</span>
            </div>
            {assetInspections.length === 0 ? (
              <p className="muted" style={{ fontSize: 12 }}>
                No inspections recorded on this asset’s work orders yet.
              </p>
            ) : (
              <div className="feed">
                {assetInspections.slice(0, 3).map((insp) => (
                  <Link key={insp.id} to={`/work-orders/${insp.workOrderId}`} className="feed-item">
                    <span className={`feed-icon ${insp.passed ? 'pass' : 'fail'}`}>
                      <Icon name={insp.passed ? 'check' : 'x'} size={13} />
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span className="feed-title" style={{ display: 'block' }}>{insp.summary}</span>
                      <span className="feed-meta">
                        <span>{formatDate(insp.inspectedAt)}</span>
                        <span>·</span>
                        <span style={{ color: insp.passed ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
                          {insp.passed ? 'Passed' : 'Failed'}
                        </span>
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <div className="note-box">
            <Icon name="info" size={14} />
            <div>
              History is read from Asset → HAS_WORKORDER → WorkOrder relationships in FLXBL, so it stays accurate as new
              work orders are raised and completed.
            </div>
          </div>
        </aside>
      </div>

      <CreateWorkOrderModal
        open={newWoOpen}
        onClose={() => setNewWoOpen(false)}
        defaultAssetId={asset.id}
        onCreated={(wo) => {
          setNewWoOpen(false);
          navigate(`/work-orders/${wo.id}`);
        }}
      />
    </div>
  );
}

const PRIORITY_LABEL_SHORT: Record<WorkOrder['priority'], string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export default AssetDetailPage;
