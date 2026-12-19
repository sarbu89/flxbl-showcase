import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useFlxbl } from '../auth/AuthContext';
import { errorMessage } from '../flxbl/api';
import { useGraph, useInvalidateTenant } from '../data/hooks';
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  CATEGORY_LABEL,
  CONDITION_LABEL,
  type AssetCategory,
  type AssetCondition,
} from '../lib/options';
import { assetRef, dateInputToIso, formatDate, toDateInput } from '../lib/format';
import {
  Button,
  ConditionPill,
  EmptyState,
  ErrorState,
  Field,
  Icon,
  Modal,
  SkeletonRows,
  useToast,
} from '../components/ui';
import type { Asset } from '../flxbl/_generated';

export function AssetsPage() {
  const graphQ = useGraph();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [condition, setCondition] = useState<AssetCondition | 'all'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const graph = graphQ.data;
  const siteFilter = params.get('site') ?? 'all';

  const siteOptions = graph?.sites ?? [];
  const filtered = useMemo(() => {
    if (!graph) return [] as Asset[];
    const needle = search.trim().toLowerCase();
    return graph.assets.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (condition !== 'all' && a.condition !== condition) return false;
      if (siteFilter !== 'all' && graph.assetSite[a.id] !== siteFilter) return false;
      if (needle) {
        const site = graph.sites.find((s) => s.id === graph.assetSite[a.id]);
        const hay = `${a.name} ${a.serialNumber} ${CATEGORY_LABEL[a.category]} ${site?.name ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [graph, search, category, condition, siteFilter]);

  const filterActive = search.trim() !== '' || category !== 'all' || condition !== 'all' || siteFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setCategory('all');
    setCondition('all');
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('site');
      return next;
    }, { replace: true });
  };

  const woCount = (assetId: string) => graph?.workOrders.filter((w) => graph.workOrderAsset[w.id] === assetId).length ?? 0;
  const openWoCount = (assetId: string) =>
    graph?.workOrders.filter((w) => graph.workOrderAsset[w.id] === assetId && w.status !== 'completed').length ?? 0;

  const siteName = (assetId: string) => graph?.sites.find((s) => s.id === graph?.assetSite[assetId])?.name ?? 'No site';
  const activeSite = siteOptions.find((s) => s.id === siteFilter);

  const atRisk = graph ? graph.assets.filter((a) => a.condition === 'poor' || a.condition === 'critical').length : 0;

  return (
    <div data-testid="assets-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Installed base</div>
          <h1 className="page-title">Assets</h1>
          <p className="page-sub">
            {graph ? (
              <>
                <strong>{graph.assets.length} assets</strong> across {graph.sites.length} sites ·{' '}
                <strong style={{ color: atRisk > 0 ? 'var(--red)' : 'var(--green)' }}>{atRisk} in poor or critical condition</strong>
                {activeSite ? (
                  <>
                    {' '}· filtered to <strong>{activeSite.name}</strong>
                  </>
                ) : null}
              </>
            ) : (
              'Loading the installed base…'
            )}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            New asset
          </Button>
        </div>
      </div>

      <div className="filter-bar" role="search" aria-label="Filter assets">
        <div className="search-wrap">
          <span className="search-icon">
            <Icon name="search" size={15} />
          </span>
          <input
            type="search"
            className="input"
            aria-label="Search assets"
            placeholder="Search name, serial or site…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
          {search ? (
            <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setSearch('')}>
              <Icon name="x" size={13} />
            </button>
          ) : null}
        </div>
        <select
          className="select select-sm"
          aria-label="Filter by site"
          value={siteFilter}
          onChange={(e) => {
            const next = new URLSearchParams(params);
            if (e.target.value === 'all') next.delete('site');
            else next.set('site', e.target.value);
            setParams(next, { replace: true });
          }}
        >
          <option value="all">All sites</option>
          {siteOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className="select select-sm"
          aria-label="Filter by category"
          value={category}
          onChange={(e) => setCategory(e.target.value as AssetCategory | 'all')}
        >
          <option value="all">All categories</option>
          {ASSET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select
          className="select select-sm"
          aria-label="Filter by condition"
          value={condition}
          onChange={(e) => setCondition(e.target.value as AssetCondition | 'all')}
        >
          <option value="all">All conditions</option>
          {ASSET_CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {CONDITION_LABEL[c]}
            </option>
          ))}
        </select>
        <span className="filter-spacer" />
        {filterActive ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
            <Icon name="x" size={13} /> Clear filters
          </button>
        ) : null}
      </div>

      {graphQ.isLoading ? (
        <SkeletonRows count={6} height={130} />
      ) : graphQ.isError || !graph ? (
        <ErrorState
          title="Assets could not load"
          message={errorMessage(graphQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => graphQ.refetch()}
        />
      ) : graph.assets.length === 0 ? (
        <EmptyState
          icon="assets"
          title="No assets yet"
          action={
            <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
              Add the first asset
            </Button>
          }
        >
          Register an installed asset against one of your service sites to start raising work orders against it.
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="filter"
          title="No assets match these filters"
          action={
            <Button variant="secondary" size="sm" icon="x" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        >
          Try another site, category or condition — or clear the search.
        </EmptyState>
      ) : (
        <>
          <div className="list-meta">
            <span>
              Showing <b>{filtered.length}</b> of <b>{graph.assets.length}</b> assets
            </span>
            <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em' }}>
              Select an asset to view its work-order history
            </span>
          </div>
          <div className="asset-grid" data-testid="asset-grid">
            {filtered.map((a) => {
              const total = woCount(a.id);
              const open = openWoCount(a.id);
              const warranty = new Date(a.warrantyUntil).getTime() > Date.now();
              return (
                <Link key={a.id} to={`/assets/${a.id}`} className="asset-card" data-testid="asset-card">
                  <div className="asset-card-top">
                    <span className={`cat-icon ${a.category}`}>
                      <Icon name="assets" size={18} />
                    </span>
                    <ConditionPill condition={a.condition} />
                  </div>
                  <div>
                    <div className="asset-card-name">{a.name}</div>
                    <div className="asset-card-site">
                      <Icon name="mapPin" size={12} /> {siteName(a.id)}
                    </div>
                  </div>
                  <div className="asset-card-meta">
                    <span className="pill pill-outline">{CATEGORY_LABEL[a.category]}</span>
                    <span className="mono" style={{ fontSize: 9.5, color: 'var(--faint)' }}>
                      {a.serialNumber}
                    </span>
                  </div>
                  <div className="asset-card-foot">
                    <span>
                      {total} {total === 1 ? 'work order' : 'work orders'}
                      {open > 0 ? ` · ${open} open` : ''}
                    </span>
                    <span style={{ color: warranty ? 'var(--green)' : 'var(--muted)' }}>
                      {warranty ? `Warranty to ${formatDate(a.warrantyUntil)}` : 'Warranty expired'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <CreateAssetModal open={createOpen} onClose={() => setCreateOpen(false)} defaultSiteId={siteFilter !== 'all' ? siteFilter : undefined} />
    </div>
  );
}

/* ================================================================== */
/* Create asset                                                       */
/* ================================================================== */

function defaultWarranty(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 2);
  return toDateInput(d);
}

function CreateAssetModal({ open, onClose, defaultSiteId }: { open: boolean; onClose: () => void; defaultSiteId?: string }) {
  const { db } = useFlxbl();
  const graphQ = useGraph();
  const invalidate = useInvalidateTenant();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [siteId, setSiteId] = useState('');
  const [category, setCategory] = useState<AssetCategory>('HVAC');
  const [serialNumber, setSerialNumber] = useState('');
  const [installedAt, setInstalledAt] = useState(() => toDateInput(new Date()));
  const [warrantyUntil, setWarrantyUntil] = useState(defaultWarranty);
  const [condition, setCondition] = useState<AssetCondition>('good');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setSiteId(defaultSiteId ?? '');
      setCategory('HVAC');
      setSerialNumber('');
      setInstalledAt(toDateInput(new Date()));
      setWarrantyUntil(defaultWarranty());
      setCondition('good');
      setNotes('');
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [open, defaultSiteId]);

  const sites = graphQ.data?.sites ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Give the asset a recognisable name (at least 2 characters).';
    if (!siteId) errs.siteId = 'Choose the site where this asset is installed.';
    if (serialNumber.trim().length < 3) errs.serialNumber = 'Enter the manufacturer serial number (at least 3 characters).';
    const installedIso = dateInputToIso(installedAt);
    const warrantyIso = dateInputToIso(warrantyUntil);
    if (!installedIso) errs.installedAt = 'Choose an installation date.';
    else if (installedIso && new Date(installedIso).getTime() > Date.now()) errs.installedAt = 'Installation date cannot be in the future.';
    if (!warrantyIso) errs.warrantyUntil = 'Choose a warranty end date.';
    else if (installedIso && warrantyIso && new Date(warrantyIso).getTime() <= new Date(installedIso).getTime()) errs.warrantyUntil = 'Warranty must end after the installation date.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Check the highlighted fields before adding the asset.');
      return;
    }
    setFormError(null);
    setBusy(true);
    let created: Asset | null = null;
    try {
      created = await db.assets.create({
        name: name.trim(),
        category,
        serialNumber: serialNumber.trim(),
        installedAt: installedIso as string,
        warrantyUntil: warrantyIso as string,
        condition,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      try {
        await db.sites.relationships(siteId).hasAsset.create(created.id);
      } catch (relErr) {
        try {
          await db.assets.delete(created.id);
        } catch {
          /* best-effort cleanup */
        }
        throw relErr;
      }
      await invalidate();
      toast.push({ tone: 'success', title: 'Asset added', message: `${created.name} is now linked to its site.` });
      onClose();
      navigate(`/assets/${created.id}`);
    } catch (err) {
      setFormError(errorMessage(err, 'Could not add the asset. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="New asset"
      subtitle="Register a piece of installed equipment and link it to its service site (Site → HAS_ASSET → Asset)."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="plus" type="submit" form="create-asset-form" loading={busy}>
            Add asset
          </Button>
        </>
      }
    >
      <form className="modal-body" id="create-asset-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Asset name" htmlFor="asset-name" required error={errors.name} className="span-2">
            <input
              id="asset-name"
              name="name"
              className="input"
              data-autofocus
              placeholder="e.g. Rooftop RTU-2"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((x) => ({ ...x, name: '' }));
              }}
              aria-invalid={errors.name ? 'true' : undefined}
              maxLength={120}
              disabled={busy}
            />
          </Field>

          <Field label="Site" htmlFor="asset-site" required error={errors.siteId} hint="Where the equipment is installed.">
            <select
              id="asset-site"
              name="siteId"
              className="select"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                if (errors.siteId) setErrors((x) => ({ ...x, siteId: '' }));
              }}
              aria-invalid={errors.siteId ? 'true' : undefined}
              disabled={busy || graphQ.isLoading}
            >
              <option value="">{graphQ.isLoading ? 'Loading sites…' : 'Select a site…'}</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.city}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Category" htmlFor="asset-category" required>
            <select id="asset-category" name="category" className="select" value={category} onChange={(e) => setCategory(e.target.value as AssetCategory)} disabled={busy}>
              {ASSET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Serial number" htmlFor="asset-serial" required error={errors.serialNumber}>
            <input
              id="asset-serial"
              name="serialNumber"
              className="input mono"
              placeholder="e.g. APX-RTU-2204"
              value={serialNumber}
              onChange={(e) => {
                setSerialNumber(e.target.value);
                if (errors.serialNumber) setErrors((x) => ({ ...x, serialNumber: '' }));
              }}
              aria-invalid={errors.serialNumber ? 'true' : undefined}
              maxLength={60}
              disabled={busy}
            />
          </Field>

          <Field label="Condition" htmlFor="asset-condition" required>
            <select id="asset-condition" name="condition" className="select" value={condition} onChange={(e) => setCondition(e.target.value as AssetCondition)} disabled={busy}>
              {ASSET_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {CONDITION_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Installed on" htmlFor="asset-installed" required error={errors.installedAt}>
            <input
              id="asset-installed"
              name="installedAt"
              type="date"
              className="input"
              value={installedAt}
              onChange={(e) => {
                setInstalledAt(e.target.value);
                if (errors.installedAt) setErrors((x) => ({ ...x, installedAt: '' }));
              }}
              aria-invalid={errors.installedAt ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Warranty until" htmlFor="asset-warranty" required error={errors.warrantyUntil}>
            <input
              id="asset-warranty"
              name="warrantyUntil"
              type="date"
              className="input"
              value={warrantyUntil}
              onChange={(e) => {
                setWarrantyUntil(e.target.value);
                if (errors.warrantyUntil) setErrors((x) => ({ ...x, warrantyUntil: '' }));
              }}
              aria-invalid={errors.warrantyUntil ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Notes" htmlFor="asset-notes" hint="Optional · access instructions, known issues, spares location." className="span-2">
            <textarea
              id="asset-notes"
              name="notes"
              className="textarea"
              placeholder="Access notes, known faults, parts on order…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              disabled={busy}
            />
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
