import { useCallback, useEffect, useState } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { Room } from './components/Room';
import { BeaconMark } from './components/Icons';
import {
  clearSession,
  fetchMe,
  readSession,
  sessionFromProfile,
  writeSession,
  type Session,
} from './lib/session';

type BootState = 'loading' | 'anon' | 'authed';

function BootSplash() {
  return (
    <div className="boot-splash" data-testid="boot-splash" role="status" aria-live="polite">
      <BeaconMark size={40} />
      <span>Opening the incident room…</span>
    </div>
  );
}

export default function App() {
  const [boot, setBoot] = useState<BootState>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Restore a stored session only after /auth/me confirms it is still valid.
  useEffect(() => {
    let cancelled = false;
    const stored = readSession();
    if (!stored) {
      setBoot('anon');
      return;
    }
    fetchMe(stored.accessToken)
      .then((me) => {
        if (cancelled) return;
        const next = sessionFromProfile(stored.accessToken, stored.email, me);
        writeSession(next);
        setSession(next);
        setBoot('authed');
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
        setBoot('anon');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthed = useCallback((next: Session) => {
    setSession(next);
    setBoot('authed');
    setNotice(null);
  }, []);

  // A 401 from REST, or a 4401/4005 close from the realtime socket: the
  // platform JWT is no longer usable. Clear it, ask for a fresh demo login,
  // and the next Room mount opens a new realtime client with the new token.
  const handleAuthLost = useCallback(() => {
    clearSession();
    setSession(null);
    setBoot('anon');
    setNotice('Your demo session expired. Sign in again and the room will resubscribe.');
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setSession(null);
    setBoot('anon');
    setNotice(null);
  }, []);

  if (boot === 'loading') return <BootSplash />;
  if (boot === 'anon' || !session) {
    return <LoginScreen notice={notice} onAuthed={handleAuthed} />;
  }
  return <Room session={session} onSignOut={handleSignOut} onAuthLost={handleAuthLost} />;
}
