import { useEffect, useState } from 'preact/hooks';

export type RouteName =
  | 'overview'
  | 'pipeline'
  | 'jobs'
  | 'job'
  | 'candidates'
  | 'candidate'
  | 'clients'
  | 'interviews'
  | 'notfound';

export interface Route {
  name: RouteName;
  id?: string;
  path: string;
}

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '').replace(/^\/+/, '');
  const [rawPath] = clean.split('?');
  const path = rawPath.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  const [head, id] = parts;
  switch (head) {
    case undefined:
    case '':
    case 'overview':
      return { name: 'overview', path: '/overview' };
    case 'pipeline':
      return { name: 'pipeline', path: '/pipeline' };
    case 'jobs':
      return id ? { name: 'job', id, path: `/jobs/${id}` } : { name: 'jobs', path: '/jobs' };
    case 'candidates':
      return id ? { name: 'candidate', id, path: `/candidates/${id}` } : { name: 'candidates', path: '/candidates' };
    case 'clients':
      return { name: 'clients', path: '/clients' };
    case 'interviews':
      return { name: 'interviews', path: '/interviews' };
    default:
      return { name: 'notfound', path: `/${path}` };
  }
}

export function navigate(to: string, opts?: { replace?: boolean }): void {
  const target = '#' + (to.startsWith('/') ? to : `/${to}`);
  if (location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  if (opts?.replace) {
    history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = target;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
