import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useFlxbl } from '../auth/AuthContext';
import { errorMessage } from '../flxbl/api';
import { useGraph, useInvalidateTenant } from '../data/hooks';
import {
  SERVICE_TIERS,
  SERVICE_TIER_LABEL,
  SITE_TYPES,
  SITE_TYPE_LABEL,
  type ServiceTier,
  type SiteType,
} from '../lib/options';
import { isOverdue, pluralize } from '../lib/format';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  Icon,
  Modal,
  SkeletonRows,
  useToast,
} from '../components/ui';
import type { Site } from '../flxbl/_generated';

export function SitesPage() {
  const graphQ = useGraph();
  const [createOpen, setCreateOpen] = useState(false);
  const graph = graphQ.data;

  const rows = useMemo(() => {
    if (!graph) return [];
    return graph.sites
      .map((site) => {
        const assets = graph.assetsBySite[site.id] ?? [];
        const ids = new Set(assets.map((a) => a.id));
        const wos = graph.workOrders.filter((w) => ids.has(graph.workOrderAsset[w.id] ?? ''));
        return {
          site,
          assets: assets.length,
          open: wos.filter((w) => w.status !== 'completed').length,
          overdue: wos.filter((w) => isOverdue(w)).length,
          atRisk: assets.filter((a) => a.condition === 'poor' || a.condition === 'critical').length,
        };
      })
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.site.name.localeCompare(b.site.name));
  }, [graph]);

  const activeSites = graph ? graph.sites.length : 0;
  const totalAssets = graph ? graph.assets.length : 0;

  return (
    <div data-testid="sites-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Service coverage</div>
          <h1 className="page-title">Sites</h1>
          <p className="page-sub">
            {graph ? (
              <>
                <strong>{pluralize(activeSites, 'service site')}</strong> and <strong>{pluralize(totalAssets, 'installed asset')}</strong> under
                contract. Each site owns its assets through Site → HAS_ASSET → Asset.
              </>
            ) : (
              'Loading service sites…'
            )}
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            New site
          </Button>
        </div>
      </div>

      {graphQ.isLoading ? (
        <SkeletonRows count={4} height={190} />
      ) : graphQ.isError || !graph ? (
        <ErrorState
          title="Sites could not load"
          message={errorMessage(graphQ.error, 'The FLXBL data plane did not answer.')}
          onRetry={() => graphQ.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="sites"
          title="No service sites yet"
          action={
            <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
              Add your first site
            </Button>
          }
        >
          Add a site to give your assets and work orders a physical home.
        </EmptyState>
      ) : (
        <>
          <div className="list-meta">
            <span>
              Sorted by overdue work, then open work · <b>{activeSites}</b> sites
            </span>
            <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em' }}>
              {graph.sites.filter((s) => s.serviceTier === 'vip').length} VIP · {graph.sites.filter((s) => s.serviceTier === 'priority').length} priority tier
            </span>
          </div>
          <div className="site-grid" data-testid="site-grid">
            {rows.map(({ site, assets, open, overdue, atRisk }) => (
              <article className="site-card" key={site.id} data-testid="site-card">
                <div className="site-card-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="site-name">{site.name}</div>
                    <div className="site-addr">
                      {site.address} · {site.city}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 5, flexWrap: 'nowrap', flex: 'none' }}>
                    <span
                      className={`pill ${
                        site.serviceTier === 'vip' ? 'pill-ink' : site.serviceTier === 'priority' ? 'pill-orange' : 'pill-slate'
                      }`}
                    >
                      {SERVICE_TIER_LABEL[site.serviceTier]}
                    </span>
                    <span className="pill pill-outline">{SITE_TYPE_LABEL[site.siteType]}</span>
                  </div>
                </div>

                <div className="site-contact">
                  <span>
                    <Icon name="user" size={13} /> {site.contactName}
                  </span>
                  <span>
                    <Icon name="phone" size={13} /> {site.contactPhone}
                  </span>
                </div>

                <div className="site-stats">
                  <div className="site-stat">
                    <b>{assets}</b>
                    <span>Assets</span>
                  </div>
                  <div className="site-stat">
                    <b>{open}</b>
                    <span>Open jobs</span>
                  </div>
                  <div className="site-stat">
                    <b className={overdue > 0 ? 'bad' : undefined}>{overdue}</b>
                    <span>Past due</span>
                  </div>
                  <div className="site-stat">
                    <b className={atRisk > 0 ? 'bad' : undefined}>{atRisk}</b>
                    <span>Poor / critical</span>
                  </div>
                </div>

                <div className="site-card-foot">
                  <Link to={`/assets?site=${site.id}`} className="btn btn-secondary btn-sm">
                    <Icon name="assets" size={14} /> View assets <Icon name="arrowRight" size={13} />
                  </Link>
                  <span className="mono" style={{ fontSize: 9, color: 'var(--faint)' }}>
                    {overdue > 0 ? `${overdue} overdue` : open > 0 ? `${open} open` : 'All clear'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <CreateSiteModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

/* ================================================================== */
/* Create site                                                        */
/* ================================================================== */

function CreateSiteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db } = useFlxbl();
  const invalidate = useInvalidateTenant();
  const toast = useToast();

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [siteType, setSiteType] = useState<SiteType>('office');
  const [serviceTier, setServiceTier] = useState<ServiceTier>('standard');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setAddress('');
      setCity('');
      setContactName('');
      setContactPhone('');
      setSiteType('office');
      setServiceTier('standard');
      setErrors({});
      setFormError(null);
      setBusy(false);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Give the site a name (at least 2 characters).';
    if (address.trim().length < 4) errs.address = 'Enter the street address.';
    if (city.trim().length < 2) errs.city = 'Enter the city and state.';
    if (contactName.trim().length < 2) errs.contactName = 'Who should the crew ask for on site?';
    if (contactPhone.replace(/\D/g, '').length < 7) errs.contactPhone = 'Enter a reachable phone number for the site contact.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Check the highlighted fields before adding the site.');
      return;
    }
    setFormError(null);
    setBusy(true);
    try {
      const created: Site = await db.sites.create({
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        siteType,
        serviceTier,
      });
      await invalidate();
      toast.push({ tone: 'success', title: 'Site added', message: `${created.name} is ready for assets and work orders.` });
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, 'Could not add the site. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="New site"
      subtitle="Add a customer facility. Sites hold assets, and assets hold work orders."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="plus" type="submit" form="create-site-form" loading={busy}>
            Add site
          </Button>
        </>
      }
    >
      <form className="modal-body" id="create-site-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Site name" htmlFor="site-name" required error={errors.name} className="span-2">
            <input
              id="site-name"
              name="name"
              className="input"
              data-autofocus
              placeholder="e.g. Eastside Distribution Center"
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

          <Field label="Street address" htmlFor="site-address" required error={errors.address}>
            <input
              id="site-address"
              name="address"
              className="input"
              placeholder="e.g. 4100 Eastside Avenue"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (errors.address) setErrors((x) => ({ ...x, address: '' }));
              }}
              aria-invalid={errors.address ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="City / state" htmlFor="site-city" required error={errors.city}>
            <input
              id="site-city"
              name="city"
              className="input"
              placeholder="e.g. Baltimore, MD"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                if (errors.city) setErrors((x) => ({ ...x, city: '' }));
              }}
              aria-invalid={errors.city ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Site contact" htmlFor="site-contact" required error={errors.contactName}>
            <input
              id="site-contact"
              name="contactName"
              className="input"
              placeholder="Full name"
              value={contactName}
              onChange={(e) => {
                setContactName(e.target.value);
                if (errors.contactName) setErrors((x) => ({ ...x, contactName: '' }));
              }}
              aria-invalid={errors.contactName ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Contact phone" htmlFor="site-phone" required error={errors.contactPhone}>
            <input
              id="site-phone"
              name="contactPhone"
              className="input"
              placeholder="(410) 555-0100"
              value={contactPhone}
              onChange={(e) => {
                setContactPhone(e.target.value);
                if (errors.contactPhone) setErrors((x) => ({ ...x, contactPhone: '' }));
              }}
              aria-invalid={errors.contactPhone ? 'true' : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Site type" htmlFor="site-type" required>
            <select id="site-type" name="siteType" className="select" value={siteType} onChange={(e) => setSiteType(e.target.value as SiteType)} disabled={busy}>
              {SITE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SITE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Service tier" htmlFor="site-tier" required hint="VIP and Priority sites surface first in escalations.">
            <select id="site-tier" name="serviceTier" className="select" value={serviceTier} onChange={(e) => setServiceTier(e.target.value as ServiceTier)} disabled={busy}>
              {SERVICE_TIERS.map((t) => (
                <option key={t} value={t}>
                  {SERVICE_TIER_LABEL[t]}
                </option>
              ))}
            </select>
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
