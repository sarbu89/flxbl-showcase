import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FlxblAuthError } from '@flxbl-dev/client';
import {
  createFlxblClient,
  type Application,
  type Candidate,
  type Client,
  type Interview,
  type Job,
  type TypedFlxblClient,
} from '../flxbl/_generated';
import { errorMessage, isAuthFailure, type Session } from './auth';
import { avatarTone, STAGE_ORDER } from './format';

// ---------------------------------------------------------------------------
// Auth / client context
// ---------------------------------------------------------------------------
export interface AuthContextValue {
  session: Session;
  db: TypedFlxblClient;
  switchWorkspace: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthContext');
  return ctx;
}

export function makeClient(accessToken: string): TypedFlxblClient {
  // Same-origin /api is proxied to the local FLXBL API by Vite. The JWT is the
  // only credential in the browser bundle — never a data-plane API key.
  //
  // Workaround for @flxbl-dev/client 0.6.0: it stores `globalThis.fetch` and
  // then invokes it as `this.fetchFn(...)`, which throws "Illegal invocation"
  // in browsers. Passing a bound fetch keeps the SDK usable in the browser.
  const boundFetch: typeof fetch = window.fetch.bind(window);
  return createFlxblClient({ instanceUrl: window.location.origin, accessToken, fetch: boundFetch });
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  push: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

let toastSeq = 0;

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);
  const push = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = (toastSeq += 1);
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => remove(id), 4200);
    },
    [remove],
  );
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div class="toast-stack" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} class={`toast toast-${t.tone}`} data-testid="toast">
            <span class="toast-dot" aria-hidden="true" />
            <span class="toast-msg">{t.message}</span>
            <button class="toast-close" aria-label="Dismiss notification" onClick={() => remove(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Workspace data: all five entities + relationship maps, loaded with the
// generated client's Dynamic REST collections. Links come from one GraphQL
// traversal so the whole workspace loads in 6 requests (not N+1 relationship
// calls).
// ---------------------------------------------------------------------------
export interface Workspace {
  clients: Client[];
  jobs: Job[];
  candidates: Candidate[];
  applications: Application[];
  interviews: Interview[];
  /** jobId → clientId */
  clientOf: Record<string, string>;
  /** applicationId → jobId */
  jobOf: Record<string, string>;
  /** applicationId → candidateId */
  candidateOf: Record<string, string>;
  /** interviewId → applicationId */
  interviewApp: Record<string, string>;
}

interface LinkClient {
  id: string;
  jobs?: Array<{ id: string }> | null;
}
interface LinkJob {
  id: string;
  applications?: Array<{ id: string; interviews?: Array<{ id: string }> | null }> | null;
}
interface LinkCandidate {
  id: string;
  applications?: Array<{ id: string }> | null;
}
interface LinksResponse {
  clients?: LinkClient[] | null;
  jobs?: LinkJob[] | null;
  candidates?: LinkCandidate[] | null;
}

const LINKS_QUERY = `query WorkspaceLinks {
  clients(limit: 500) { id jobs(limit: 500) { id } }
  jobs(limit: 500) { id applications(limit: 500) { id interviews(limit: 500) { id } } }
  candidates(limit: 500) { id applications(limit: 500) { id } }
}`;

export function buildWorkspace(
  clients: Client[],
  jobs: Job[],
  candidates: Candidate[],
  applications: Application[],
  interviews: Interview[],
  links: LinksResponse,
): Workspace {
  const clientOf: Record<string, string> = {};
  const jobOf: Record<string, string> = {};
  const candidateOf: Record<string, string> = {};
  const interviewApp: Record<string, string> = {};
  for (const c of links.clients || []) {
    for (const j of c.jobs || []) clientOf[j.id] = c.id;
  }
  for (const j of links.jobs || []) {
    for (const a of j.applications || []) {
      jobOf[a.id] = j.id;
      for (const iv of a.interviews || []) interviewApp[iv.id] = a.id;
    }
  }
  for (const c of links.candidates || []) {
    for (const a of c.applications || []) candidateOf[a.id] = c.id;
  }
  return { clients, jobs, candidates, applications, interviews, clientOf, jobOf, candidateOf, interviewApp };
}

export interface WorkspaceContextValue {
  data: Workspace;
  revision: number;
  reload: () => Promise<void>;
  refreshing: boolean;
  update: (fn: (w: Workspace) => Workspace) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

export function WorkspaceProvider({
  db,
  tenantId,
  onUnauthorized,
  children,
}: {
  db: TypedFlxblClient;
  tenantId: string;
  onUnauthorized: () => void;
  children: ComponentChildren;
}) {
  const [data, setData] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const requestRef = useRef(0);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  const load = useCallback(
    async (silent = false) => {
      const reqId = (requestRef.current += 1);
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [clientsRes, jobsRes, candidatesRes, appsRes, interviewsRes, linkRes] = await Promise.all([
          db.clients.findMany({ limit: 200, orderBy: 'companyName', orderDirection: 'ASC' }),
          db.jobs.findMany({ limit: 200 }),
          db.candidates.findMany({ limit: 200 }),
          db.applications.findMany({ limit: 200 }),
          db.interviews.findMany({ limit: 200 }),
          db.graphql<LinksResponse>(tenantId, LINKS_QUERY),
        ]);
        if (reqId !== requestRef.current) return;
        if (linkRes.errors && linkRes.errors.length > 0) {
          throw new Error(linkRes.errors[0]?.message || 'Could not load workspace relationships.');
        }
        const next = buildWorkspace(
          clientsRes.items,
          jobsRes.items,
          candidatesRes.items,
          appsRes.items,
          interviewsRes.items,
          linkRes.data || {},
        );
        setData(next);
      } catch (err) {
        if (reqId !== requestRef.current) return;
        if (isAuthFailure(err) || err instanceof FlxblAuthError) {
          onUnauthorizedRef.current();
          return;
        }
        setError(errorMessage(err));
      } finally {
        if (reqId === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [db, tenantId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const update = useCallback((fn: (w: Workspace) => Workspace) => {
    setData((prev) => (prev ? fn(prev) : prev));
    setRevision((r) => r + 1);
  }, []);

  const reload = useCallback(async () => {
    await load(true);
  }, [load]);

  const value = useMemo<WorkspaceContextValue | null>(
    () => (data ? { data, revision, reload, refreshing, update } : null),
    [data, revision, reload, refreshing, update],
  );

  if (!data) {
    if (error) {
      return (
        <div class="boot-screen">
          <div class="boot-card" role="alert">
            <div class="boot-mark">
              <span class="boot-mark-dot" />
            </div>
            <h1 class="boot-title">We couldn’t load this workspace</h1>
            <p class="boot-copy">{error}</p>
            <div class="boot-actions">
              <button class="btn btn-primary" onClick={() => void load()}>
                Try again
              </button>
              <button class="btn btn-ghost" onClick={onUnauthorized}>
                Switch workspace
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <BootLoading />;
  }

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function BootLoading() {
  return (
    <div class="boot-screen" aria-busy="true" aria-live="polite">
      <div class="boot-inner">
        <div class="boot-orbit" aria-hidden="true">
          <span class="boot-orbit-core" />
        </div>
        <p class="boot-eyebrow">HireLoop</p>
        <p class="boot-copy">Opening your workspace…</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small derived-data helpers shared by pages
// ---------------------------------------------------------------------------
export function jobForApp(w: Workspace, appId: string): Job | undefined {
  const id = w.jobOf[appId];
  return id ? w.jobs.find((j) => j.id === id) : undefined;
}
export function candidateForApp(w: Workspace, appId: string): Candidate | undefined {
  const id = w.candidateOf[appId];
  return id ? w.candidates.find((c) => c.id === id) : undefined;
}
export function clientForJob(w: Workspace, jobId: string): Client | undefined {
  const id = w.clientOf[jobId];
  return id ? w.clients.find((c) => c.id === id) : undefined;
}
export function interviewForApp(w: Workspace, appId: string): Interview | undefined {
  const id = Object.keys(w.interviewApp).find((k) => w.interviewApp[k] === appId);
  return id ? w.interviews.find((i) => i.id === id) : undefined;
}
export function appsForJob(w: Workspace, jobId: string): Application[] {
  return w.applications.filter((a) => w.jobOf[a.id] === jobId);
}
export function appsForCandidate(w: Workspace, candidateId: string): Application[] {
  return w.applications.filter((a) => w.candidateOf[a.id] === candidateId);
}
export function interviewsForApp(w: Workspace, appId: string): Interview[] {
  return w.interviews.filter((i) => w.interviewApp[i.id] === appId);
}
export function jobsForClient(w: Workspace, clientId: string): Job[] {
  return w.jobs.filter((j) => w.clientOf[j.id] === clientId);
}
export function appForInterview(w: Workspace, interviewId: string): Application | undefined {
  const id = w.interviewApp[interviewId];
  return id ? w.applications.find((a) => a.id === id) : undefined;
}

export const AVATAR = avatarTone;
export const STAGES = STAGE_ORDER;
