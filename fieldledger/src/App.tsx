import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { EmptyState, Icon, PageLoader, ToastProvider } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { WorkOrdersPage } from './pages/WorkOrdersPage';
import { WorkOrderDetailPage } from './pages/WorkOrderDetailPage';
import { AssetsPage } from './pages/AssetsPage';
import { AssetDetailPage } from './pages/AssetDetailPage';
import { SitesPage } from './pages/SitesPage';
import { TeamPage } from './pages/TeamPage';

function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <PageLoader label="Restoring your session" />;
  if (status === 'anon') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

function NotFoundPage() {
  return (
    <div data-testid="not-found-page">
      <EmptyState
        icon="search"
        title="That page isn’t part of the ledger"
        action={
          <Link to="/" className="btn btn-primary">
            <Icon name="overview" size={15} /> Back to overview
          </Link>
        }
      >
        The address you followed doesn’t match a view in this workspace. Head back to the operations overview or open the
        work-order board.
      </EmptyState>
    </div>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FieldLedger UI error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page-loading" role="alert" style={{ padding: 24 }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)', textTransform: 'none' }}>
            Something went wrong on this screen
          </span>
          <p style={{ maxWidth: 480, textAlign: 'center', textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--font-body)', fontSize: 13, lineHeight: 1.55 }}>
            The console hit an unexpected UI error. Your data is safe in FLXBL — reload to pick the ledger back up.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            <Icon name="refresh" size={15} /> Reload FieldLedger
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Built with `--base=/fieldledger/` for the public showcase deploy; `/` in local dev.
const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter basename={routerBase}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/work-orders" element={<WorkOrdersPage />} />
                  <Route path="/work-orders/:id" element={<WorkOrderDetailPage />} />
                  <Route path="/assets" element={<AssetsPage />} />
                  <Route path="/assets/:id" element={<AssetDetailPage />} />
                  <Route path="/sites" element={<SitesPage />} />
                  <Route path="/team" element={<TeamPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
