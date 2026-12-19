import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Login } from './pages/Login';
import { Overview } from './pages/Overview';
import { Pipeline } from './pages/Pipeline';
import { Jobs, JobDetail } from './pages/Jobs';
import { Candidates, CandidateDetail } from './pages/Candidates';
import { Clients } from './pages/Clients';
import { Interviews } from './pages/Interviews';
import { Shell } from './components/Shell';
import { EmptyState } from './components/ui';
import {
  AuthContext,
  BootLoading,
  ToastProvider,
  WorkspaceProvider,
  makeClient,
  type AuthContextValue,
} from './lib/store';
import {
  clearStoredSession,
  readStoredSession,
  validateSession,
  type Session,
} from './lib/auth';
import { navigate, useRoute } from './lib/router';

type BootState = 'checking' | 'anon' | 'authed';

const ROUTE_TITLES: Record<string, string> = {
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

export function App() {
  const [boot, setBoot] = useState<BootState>('checking');
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Validate a stored JWT against /api/v1/auth/me before showing the shell.
  useEffect(() => {
    let alive = true;
    const stored = readStoredSession();
    if (!stored) {
      setBoot('anon');
      return;
    }
    void validateSession(stored).then((valid) => {
      if (!alive) return;
      if (valid) {
        setSession(valid);
        setBoot('authed');
      } else {
        clearStoredSession();
        setNotice('Your session has expired — sign in again to pick up where you left off.');
        setBoot('anon');
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleSignedIn = useCallback((s: Session) => {
    setSession(s);
    setNotice(null);
    setBoot('authed');
    navigate('/overview', { replace: true });
  }, []);

  const switchWorkspace = useCallback(() => {
    clearStoredSession();
    setSession(null);
    setBoot('anon');
    setNotice('Signed out. Choose a workspace to sign in.');
    history.replaceState(null, '', location.pathname + location.search);
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearStoredSession();
    setSession(null);
    setBoot('anon');
    setNotice('Your session has expired — sign in again to continue.');
  }, []);

  if (boot === 'checking') {
    return <BootLoading />;
  }

  if (boot === 'anon' || !session) {
    return <Login onSignedIn={handleSignedIn} notice={notice} />;
  }

  return <AuthedApp session={session} onSwitchWorkspace={switchWorkspace} onUnauthorized={handleUnauthorized} />;
}

function AuthedApp({
  session,
  onSwitchWorkspace,
  onUnauthorized,
}: {
  session: Session;
  onSwitchWorkspace: () => void;
  onUnauthorized: () => void;
}) {
  const db = useMemo(() => makeClient(session.accessToken), [session.accessToken]);
  const auth = useMemo<AuthContextValue>(
    () => ({ session, db, switchWorkspace: onSwitchWorkspace }),
    [session, db, onSwitchWorkspace],
  );

  return (
    <AuthContext.Provider value={auth}>
      <ToastProvider>
        <WorkspaceProvider db={db} tenantId={session.tenantId} onUnauthorized={onUnauthorized}>
          <Routed />
        </WorkspaceProvider>
      </ToastProvider>
    </AuthContext.Provider>
  );
}

function Routed() {
  const route = useRoute();

  useEffect(() => {
    const title = ROUTE_TITLES[route.name] || 'HireLoop';
    document.title = `${title} · HireLoop`;
  }, [route.name]);

  let page: ComponentChildren;
  switch (route.name) {
    case 'overview':
      page = <Overview />;
      break;
    case 'pipeline':
      page = <Pipeline />;
      break;
    case 'jobs':
      page = <Jobs />;
      break;
    case 'job':
      page = <JobDetail id={route.id || ''} />;
      break;
    case 'candidates':
      page = <Candidates />;
      break;
    case 'candidate':
      page = <CandidateDetail id={route.id || ''} />;
      break;
    case 'clients':
      page = <Clients />;
      break;
    case 'interviews':
      page = <Interviews />;
      break;
    default:
      page = (
        <div class="card">
          <EmptyState
            icon="search"
            title="We couldn’t find that page"
            copy="The link may be out of date. Head back to the overview to find your way around."
            action={
              <a class="btn btn-primary btn-sm" href="#/overview">
                Back to overview
              </a>
            }
          />
        </div>
      );
  }

  return <Shell route={route}>{page}</Shell>;
}
