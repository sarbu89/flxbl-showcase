import { useMemo, useState } from 'preact/hooks';
import type { Client, ClientTier } from '../flxbl/_generated';
import { Icon } from '../components/Icon';
import { EmptyState, JobStatusBadge, PageHeader, TierBadge } from '../components/ui';
import { NewClientModal } from '../components/modals';
import { appsForJob, jobsForClient, useWorkspace } from '../lib/store';
import { JOB_STATUS_LABEL, fmtDate, formatSalary } from '../lib/format';

const TIERS: Array<{ value: 'all' | ClientTier; label: string }> = [
  { value: 'all', label: 'All accounts' },
  { value: 'strategic', label: 'Strategic' },
  { value: 'preferred', label: 'Preferred' },
  { value: 'standard', label: 'Standard' },
];

export function Clients() {
  const { data } = useWorkspace();
  const [tier, setTier] = useState<'all' | ClientTier>('all');
  const [newOpen, setNewOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: data.clients.length,
      strategic: data.clients.filter((c) => c.tier === 'strategic').length,
      preferred: data.clients.filter((c) => c.tier === 'preferred').length,
      standard: data.clients.filter((c) => c.tier === 'standard').length,
    }),
    [data.clients],
  );

  const filtered = useMemo(
    () =>
      [...data.clients]
        .filter((c) => (tier === 'all' ? true : c.tier === tier))
        .sort((a, b) => a.companyName.localeCompare(b.companyName)),
    [data.clients, tier],
  );

  const openRoles = data.jobs.filter((j) => j.status === 'open').length;

  return (
    <div class="clients-page">
      <PageHeader
        eyebrow="Accounts"
        title="Clients"
        subtitle="The hiring teams you partner with — their briefs, contacts and live roles."
        actions={
          <button type="button" class="btn btn-primary" onClick={() => setNewOpen(true)} data-testid="clients-new">
            <Icon name="plus" size={15} /> New client
          </button>
        }
      />

      <div class="toolbar clients-toolbar">
        <div class="chip-tabs" role="tablist" aria-label="Filter clients by tier">
          {TIERS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tier === t.value}
              class={`chip-tab${tier === t.value ? ' is-active' : ''}`}
              onClick={() => setTier(t.value)}
              data-testid={`clients-filter-${t.value}`}
            >
              {t.label} <span class="chip-tab-count">{counts[t.value]}</span>
            </button>
          ))}
        </div>
        <span class="toolbar-count" data-testid="clients-count">{filtered.length} account{filtered.length === 1 ? '' : 's'} · {openRoles} open role{openRoles === 1 ? '' : 's'} across all clients</span>
      </div>

      {filtered.length === 0 ? (
        <div class="card">
          <EmptyState
            icon="building"
            title={data.clients.length === 0 ? 'No clients yet' : 'No clients at this tier'}
            copy={
              data.clients.length === 0
                ? 'Add the companies you recruit for — every job hangs off a client account.'
                : 'Try another tier, or add a new client account.'
            }
            action={
              <button type="button" class="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
                <Icon name="plus" size={14} /> New client
              </button>
            }
          />
        </div>
      ) : (
        <div class="client-grid" data-testid="client-grid">
          {filtered.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              expanded={expanded === client.id}
              onToggle={() => setExpanded((prev) => (prev === client.id ? null : client.id))}
            />
          ))}
        </div>
      )}

      <NewClientModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function ClientCard({ client, expanded, onToggle }: { client: Client; expanded: boolean; onToggle: () => void }) {
  const { data } = useWorkspace();
  const jobs = jobsForClient(data, client.id).sort((a, b) => a.title.localeCompare(b.title));
  const open = jobs.filter((j) => j.status === 'open');
  const apps = jobs.reduce((n, j) => n + appsForJob(data, j.id).length, 0);
  return (
    <article class={`card client-card${expanded ? ' is-expanded' : ''}`} data-testid={`client-card-${client.id}`}>
      <div class="client-card-top">
        <span class="client-mark client-mark-lg" aria-hidden="true">{client.companyName.slice(0, 2).toUpperCase()}</span>
        <div class="client-card-id">
          <h2 class="client-name">{client.companyName}</h2>
          <p class="client-industry">{client.industry || 'Industry not set'}</p>
        </div>
        <TierBadge tier={client.tier} />
      </div>

      <div class="client-contact">
        <div class="contact-line">
          <span class="contact-name">{client.contactName || 'No contact on file'}</span>
          {client.contactEmail && (
            <a class="contact-email" href={`mailto:${client.contactEmail}`}>
              <Icon name="mail" size={13} /> {client.contactEmail}
            </a>
          )}
        </div>
      </div>

      {client.notes && <p class="client-notes">{client.notes}</p>}

      <div class="client-stats">
        <div class="client-stat">
          <span class="client-stat-num">{open.length}</span>
          <span class="client-stat-label">open role{open.length === 1 ? '' : 's'}</span>
        </div>
        <div class="client-stat">
          <span class="client-stat-num">{jobs.length}</span>
          <span class="client-stat-label">total role{jobs.length === 1 ? '' : 's'}</span>
        </div>
        <div class="client-stat">
          <span class="client-stat-num">{apps}</span>
          <span class="client-stat-label">application{apps === 1 ? '' : 's'}</span>
        </div>
        <button
          type="button"
          class="btn btn-sm btn-outline client-roles-toggle"
          onClick={onToggle}
          aria-expanded={expanded}
          data-testid={`client-roles-toggle-${client.id}`}
        >
          {expanded ? 'Hide roles' : `View roles (${jobs.length})`}
          <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={13} />
        </button>
      </div>

      {expanded && (
        <div class="client-jobs">
          {jobs.length === 0 ? (
            <p class="muted small">No roles opened for this client yet.</p>
          ) : (
            <ul>
              {jobs.map((j) => (
                <li key={j.id}>
                  <a class="client-job-row" href={`#/jobs/${j.id}`} data-testid={`client-job-${j.id}`}>
                    <span class="client-job-main">
                      <span class="client-job-title">{j.title}</span>
                      <span class="client-job-sub">
                        {j.location || 'Location TBD'} · {formatSalary(j.salaryMin, j.salaryMax, j.employmentType)} · {appsForJob(data, j.id).length} applicant{appsForJob(data, j.id).length === 1 ? '' : 's'}
                      </span>
                    </span>
                    <JobStatusBadge status={j.status} />
                    <Icon name="arrowRight" size={14} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}
