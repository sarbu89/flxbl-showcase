import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthRequestError, createClient, fetchMe, loginRequest, type MeProfile } from '../flxbl/api';
import type { TypedFlxblClient } from '../flxbl/_generated';

const STORAGE_KEY = 'fieldledger.session.v1';

export interface Session {
  accessToken: string;
  email: string;
  userId: string;
  tenantId: string;
  tenantName: string;
}

export interface DemoAccount {
  key: 'apex' | 'harbor';
  name: string;
  email: string;
  person: string;
  blurb: string;
  region: string;
  accent: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: 'apex',
    name: 'Apex Facilities',
    email: 'fieldledger.apex@example.com',
    person: 'Dana Whitfield',
    blurb: 'Commercial facilities · offices, retail & cold storage',
    region: 'Baltimore · Columbia · Towson, MD',
    accent: 'amber',
  },
  {
    key: 'harbor',
    name: 'Harbor Mechanical',
    email: 'fieldledger.harbor@example.com',
    person: 'Luis Ortega',
    blurb: 'Industrial & marine mechanical systems',
    region: 'Seattle · Tacoma · Everett, WA',
    accent: 'teal',
  },
];

export const DEMO_PASSWORD = 'DemoPass2026!';

interface AuthState {
  status: 'loading' | 'anon' | 'authed';
  session: Session | null;
}

interface AuthValue extends AuthState {
  db: TypedFlxblClient | null;
  signIn: (email: string, password: string) => Promise<Session>;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function sessionFromProfile(token: string, fallbackEmail: string, me: MeProfile): Session {
  return {
    accessToken: token,
    email: me.email || fallbackEmail,
    userId: me.id,
    tenantId: me.tenantId,
    tenantName: me.tenant?.name || 'Workspace',
  };
}

function readStored(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (!parsed.accessToken || !parsed.tenantId || !parsed.email) return null;
    return parsed as Session;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading', session: null });

  // Validate a stored JWT against /auth/me on load.
  useEffect(() => {
    let cancelled = false;
    const stored = readStored();
    if (!stored) {
      setState({ status: 'anon', session: null });
      return;
    }
    fetchMe(stored.accessToken)
      .then((me) => {
        if (cancelled) return;
        const next = sessionFromProfile(stored.accessToken, stored.email, me);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setState({ status: 'authed', session: next });
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem(STORAGE_KEY);
        setState({ status: 'anon', session: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A 401 from any data-plane call ends the session and returns to sign-in.
  useEffect(() => {
    const onUnauthorized = () => {
      localStorage.removeItem(STORAGE_KEY);
      queryClient.clear();
      setState({ status: 'anon', session: null });
    };
    window.addEventListener('fieldledger:unauthorized', onUnauthorized);
    return () => window.removeEventListener('fieldledger:unauthorized', onUnauthorized);
  }, [queryClient]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<Session> => {
      const { accessToken } = await loginRequest(email, password);
      let me: MeProfile;
      try {
        me = await fetchMe(accessToken);
      } catch (err) {
        if (err instanceof AuthRequestError && err.status === 401) {
          throw new AuthRequestError('Sign-in succeeded but the session could not be validated. Please try again.', 401);
        }
        throw err;
      }
      const session = sessionFromProfile(accessToken, email.trim().toLowerCase(), me);
      queryClient.clear();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      setState({ status: 'authed', session });
      return session;
    },
    [queryClient],
  );

  const signOut = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    queryClient.clear();
    setState({ status: 'anon', session: null });
  }, [queryClient]);

  const db = useMemo(
    () => (state.status === 'authed' && state.session ? createClient(state.session.accessToken) : null),
    [state.status, state.session],
  );

  const value = useMemo<AuthValue>(
    () => ({ ...state, db, signIn, signOut }),
    [state, db, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For authenticated pages: returns the session and a typed FLXBL client (never null there). */
export function useFlxbl(): { session: Session; db: TypedFlxblClient } {
  const { session, db } = useAuth();
  if (!session || !db) throw new Error('useFlxbl must be used inside an authenticated route');
  return { session, db };
}
