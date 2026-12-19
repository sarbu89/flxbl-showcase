export type RouteName = 'overview' | 'roadmap' | 'feedback' | 'feedback-detail' | 'clients' | 'projects';

export interface Route {
  name: RouteName;
  id?: string;
  query: Record<string, string>;
  raw: string;
}

function parseHash(hash: string): Route {
  const raw = (hash || '').replace(/^#/, '') || '/overview';
  const [pathPart, qs = ''] = raw.split('?');
  const segs = pathPart.split('/').filter(Boolean);
  const query: Record<string, string> = {};
  const params = new URLSearchParams(qs);
  params.forEach((v, k) => (query[k] = v));

  let name: RouteName = 'overview';
  let id: string | undefined;
  if (segs[0] === 'roadmap') name = 'roadmap';
  else if (segs[0] === 'clients') name = 'clients';
  else if (segs[0] === 'projects') name = 'projects';
  else if (segs[0] === 'feedback') {
    if (segs[1]) {
      name = 'feedback-detail';
      id = decodeURIComponent(segs[1]);
    } else {
      name = 'feedback';
    }
  }
  return { name, id, query, raw };
}

export const router = $state<{ current: Route }>({
  current: parseHash(typeof window === 'undefined' ? '' : window.location.hash),
});

let started = false;

export function initRouter(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const sync = () => {
    router.current = parseHash(window.location.hash);
  };
  window.addEventListener('hashchange', sync);
  sync();
}

export function go(path: string): void {
  const target = '#' + (path.startsWith('/') ? path : '/' + path);
  if (window.location.hash === target) {
    router.current = parseHash(target);
  } else {
    window.location.hash = target;
  }
}

/** Navigate to the feedback list, optionally pre-filtered to one project. */
export function goFeedbackForProject(projectId: string): void {
  go(`/feedback?project=${encodeURIComponent(projectId)}`);
}
