import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useGraph } from '../data/hooks';
import { isOverdue } from '../lib/format';
import { Avatar, BrandMark, Button, Icon } from './ui';
import { CreateWorkOrderModal } from './WorkOrderModals';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  match: (path: string) => boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: 'overview', match: (p) => p === '/' },
  { to: '/work-orders', label: 'Work orders', icon: 'workOrders', match: (p) => p.startsWith('/work-orders') },
  { to: '/assets', label: 'Assets', icon: 'assets', match: (p) => p.startsWith('/assets') },
  { to: '/sites', label: 'Sites', icon: 'sites', match: (p) => p.startsWith('/sites') },
  { to: '/team', label: 'Team', icon: 'team', match: (p) => p.startsWith('/team') },
];

function crumbFor(path: string): { section: string; leaf: string } {
  if (path === '/') return { section: 'Operate', leaf: 'Overview' };
  if (path.startsWith('/work-orders/')) return { section: 'Work orders', leaf: 'Detail' };
  if (path.startsWith('/work-orders')) return { section: 'Operate', leaf: 'Work orders' };
  if (path.startsWith('/assets/')) return { section: 'Assets', leaf: 'Detail' };
  if (path.startsWith('/assets')) return { section: 'Operate', leaf: 'Assets' };
  if (path.startsWith('/sites')) return { section: 'Operate', leaf: 'Sites' };
  if (path.startsWith('/team')) return { section: 'Operate', leaf: 'Team' };
  return { section: 'Operations', leaf: 'Console' };
}

export function AppShell() {
  const { session, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: graph } = useGraph();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newWoOpen, setNewWoOpen] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const openCount = useMemo(
    () => (graph ? graph.workOrders.filter((w) => w.status !== 'completed').length : null),
    [graph],
  );
  const overdueCount = useMemo(
    () => (graph ? graph.workOrders.filter((w) => isOverdue(w)).length : 0),
    [graph],
  );
  const crumb = crumbFor(location.pathname);
  const displayName = useMemo(() => {
    const email = session?.email ?? '';
    const local = email.split('@')[0] ?? '';
    if (local === 'fieldledger.apex') return 'Dana Whitfield';
    if (local === 'fieldledger.harbor') return 'Luis Ortega';
    return local || 'Workspace user';
  }, [session?.email]);

  const handleSwitch = () => {
    signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="shell">
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`} aria-label="Primary navigation">
        <Link to="/" className="brand" aria-label="FieldLedger overview">
          <span className="brand-mark">
            <BrandMark size={22} />
          </span>
          <span className="brand-word">
            <span className="brand-name">
              Field<em>Ledger</em>
            </span>
            <span className="brand-sub">Field service ops</span>
          </span>
        </Link>

        <div className="ws-card">
          <div className="ws-kicker">
            <span className="live-dot" aria-hidden="true" /> Workspace
          </div>
          <div className="ws-name" data-testid="workspace-name">
            {session?.tenantName ?? 'Workspace'}
          </div>
          <div className="ws-meta">FLXBL tenant · schema v2</div>
        </div>

        <div className="nav-label">Operate</div>
        <nav className="nav">
          {NAV.map((item) => {
            const active = item.match(location.pathname);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`nav-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon name={item.icon} size={17} />
                {item.label}
                {item.to === '/work-orders' && openCount !== null ? (
                  <span className={`nav-badge${overdueCount > 0 ? ' warn' : ''}`} title={`${openCount} open work orders`}>
                    {openCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-foot">
          <div className="user-chip">
            <Avatar name={displayName} size="md" />
            <div style={{ minWidth: 0 }}>
              <div className="user-chip-name">{displayName}</div>
              <div className="user-chip-role">Workspace admin</div>
            </div>
          </div>
          <button type="button" className="switch-btn" onClick={handleSwitch}>
            <Icon name="switch" size={14} /> Switch workspace
          </button>
        </div>
      </aside>

      {sidebarOpen ? (
        <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
      ) : null}

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-btn"
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((v) => !v)}
            >
              <Icon name="menu" size={18} />
            </button>
            <div className="topbar-crumb" aria-label="Breadcrumb">
              <span>{crumb.section}</span>
              <span className="sep" aria-hidden="true">
                /
              </span>
              <b>{crumb.leaf}</b>
            </div>
          </div>
          <div className="topbar-actions">
            <span className="live-chip" title="Live data from the local FLXBL instance">
              <span className="live-dot" aria-hidden="true" /> FLXBL live · REST + GraphQL
            </span>
            <Button variant="primary" icon="plus" onClick={() => setNewWoOpen(true)}>
              <span className="btn-label-extra">New work order</span>
            </Button>
          </div>
        </header>
        <div className="page">
          <Outlet />
        </div>
      </main>

      <CreateWorkOrderModal
        open={newWoOpen}
        onClose={() => setNewWoOpen(false)}
        onCreated={(wo) => {
          setNewWoOpen(false);
          navigate(`/work-orders/${wo.id}`);
        }}
      />
    </div>
  );
}
