import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon, LoopMark, type IconName } from './Icon';
import { Avatar } from './ui';
import { NewApplicationModal } from './modals';
import { useAuth, useWorkspace } from '../lib/store';
import { navigate, type Route } from '../lib/router';
import { demoAccountForEmail } from '../lib/auth';
import { todayLong } from '../lib/format';

const TITLES: Record<string, string> = {
  overview: 'Overview',
  pipeline: 'Pipeline',
  jobs: 'Jobs',
  job: 'Job details',
  candidates: 'Candidates',
  candidate: 'Candidate profile',
  clients: 'Clients',
  interviews: 'Interviews',
  notfound: 'Not found',
};

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: IconName;
  count?: number;
  countTone?: 'plain' | 'warm';
  active: boolean;
}

export function Shell({ route, children }: { route: Route; children: ComponentChildren }) {
  const { session, switchWorkspace } = useAuth();
  const { data, reload, refreshing } = useWorkspace();
  const [addAppOpen, setAddAppOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [route.path]);

  const openJobs = useMemo(() => data.jobs.filter((j) => j.status === 'open').length, [data.jobs]);
  const activeApps = useMemo(() => data.applications.filter((a) => a.stage !== 'rejected').length, [data.applications]);
  const upcoming = useMemo(
    () => data.interviews.filter((i) => i.outcome === 'pending' && i.scheduledAt && new Date(i.scheduledAt).getTime() >= Date.now() - 3600000).length,
    [data.interviews],
  );

  const nav: NavItem[] = [
    { key: 'overview', label: 'Overview', href: '#/overview', icon: 'overview', active: route.name === 'overview' },
    { key: 'pipeline', label: 'Pipeline', href: '#/pipeline', icon: 'pipeline', count: activeApps, active: route.name === 'pipeline' },
    { key: 'jobs', label: 'Jobs', href: '#/jobs', icon: 'briefcase', count: openJobs, countTone: 'warm', active: route.name === 'jobs' || route.name === 'job' },
    { key: 'candidates', label: 'Candidates', href: '#/candidates', icon: 'users', count: data.candidates.length, active: route.name === 'candidates' || route.name === 'candidate' },
    { key: 'clients', label: 'Clients', href: '#/clients', icon: 'building', count: data.clients.length, active: route.name === 'clients' },
    { key: 'interviews', label: 'Interviews', href: '#/interviews', icon: 'calendar', count: upcoming, countTone: upcoming > 0 ? 'warm' : 'plain', active: route.name === 'interviews' },
  ];

  const demo = demoAccountForEmail(session.email);
  const workspaceMonogram = demo?.monogram || session.tenantName.slice(0, 2).toUpperCase();

  return (
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="#/overview" aria-label="HireLoop — go to overview">
          <LoopMark size={38} light />
          <span class="brand-text">
            <span class="brand-name">HireLoop</span>
            <span class="brand-tag">Talent, in motion</span>
          </span>
        </a>

        <button type="button" class="workspace-card" onClick={switchWorkspace} title="Switch workspace" aria-label={`Workspace: ${session.tenantName}. Switch workspace`}>
          <span class="workspace-mono" aria-hidden="true">{workspaceMonogram}</span>
          <span class="workspace-text">
            <span class="workspace-label">Workspace</span>
            <span class="workspace-name" data-testid="sidebar-workspace-name">{session.tenantName}</span>
          </span>
          <Icon name="chevronDown" size={15} />
        </button>

        <nav class="side-nav" aria-label="Primary">
          <p class="nav-section">Workspace</p>
          {nav.map((item) => (
            <a
              key={item.key}
              href={item.href}
              class={`nav-item${item.active ? ' is-active' : ''}`}
              aria-current={item.active ? 'page' : undefined}
              onClick={(e) => {
                // Navigating to the active detail route's parent should still work.
                if (e.metaKey || e.ctrlKey) return;
              }}
              data-testid={`nav-${item.key}`}
            >
              <Icon name={item.icon} size={17} />
              <span class="nav-label">{item.label}</span>
              {item.count !== undefined && (
                <span class={`nav-count${item.countTone === 'warm' && item.count > 0 ? ' nav-count-warm' : ''}`}>{item.count}</span>
              )}
            </a>
          ))}
        </nav>

        <div class="sidebar-spacer" />

        <div class="sidebar-quote">
          <p class="quote-mark" aria-hidden="true">“</p>
          <p>Every great hire starts with a loop that closes.</p>
          <span class="quote-by">HireLoop field note</span>
        </div>

        <div class="sidebar-user">
          <Avatar name={session.userName} size={36} tone="gold" />
          <div class="sidebar-user-text">
            <span class="sidebar-user-name">{session.userName}</span>
            <span class="sidebar-user-role">{demo?.role || 'Recruiter'} · {session.email}</span>
          </div>
        </div>
        <div class="sidebar-foot">
          <button type="button" class="sidebar-switch" onClick={switchWorkspace} data-testid="switch-workspace">
            <Icon name="logout" size={14} /> Switch workspace
          </button>
          <a class="sidebar-hub" href="http://localhost:5180/">
            Showcase hub <Icon name="external" size={12} />
          </a>
        </div>
      </aside>

      <div class="main-wrap">
        <header class="topbar">
          <div class="topbar-left">
            <span class="topbar-eyebrow">HireLoop</span>
            <span class="topbar-slash" aria-hidden="true">/</span>
            <span class="topbar-title" data-testid="topbar-title">{TITLES[route.name] || 'HireLoop'}</span>
          </div>
          <div class="topbar-right">
            <span class="topbar-date">{todayLong()}</span>
            <span class="topbar-ws" data-testid="topbar-workspace-name">
              <span class="live-dot" aria-hidden="true" />
              {session.tenantName}
            </span>
            <button
              type="button"
              class={`icon-btn topbar-refresh${refreshing ? ' is-spinning' : ''}`}
              aria-label="Refresh workspace data"
              title="Refresh workspace data"
              onClick={() => void reload()}
              data-testid="refresh-workspace"
            >
              <Icon name="refresh" size={16} />
            </button>
            <button type="button" class="btn btn-primary btn-topbar" onClick={() => setAddAppOpen(true)} data-testid="topbar-add-application">
              <Icon name="plus" size={15} /> Add application
            </button>
          </div>
        </header>

        <main class="main-scroll" ref={mainRef}>
          <div class="page">{children}</div>
        </main>
      </div>

      <NewApplicationModal open={addAppOpen} onClose={() => setAddAppOpen(false)} />
    </div>
  );
}
