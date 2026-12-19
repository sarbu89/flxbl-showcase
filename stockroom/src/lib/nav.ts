export interface RouteInfo {
  name: 'overview' | 'products' | 'orders' | 'order-detail' | 'suppliers' | 'movements' | 'login' | 'unknown';
  id?: string;
  query: Record<string, string>;
}

/** Parse `#/orders/<id>?new=1` style hashes into a small route object. */
export function parseRoute(hash = window.location.hash): RouteInfo {
  const raw = (hash || '').replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const query: Record<string, string> = {};
  for (const pair of queryPart.split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    try {
      query[decodeURIComponent(k)] = decodeURIComponent(v);
    } catch {
      query[k] = v;
    }
  }
  const parts = pathPart.split('/').filter(Boolean);
  const head = parts[0] || 'overview';
  if (head === 'login') return { name: 'login', query };
  if (head === 'overview' || head === '') return { name: 'overview', query };
  if (head === 'products') return { name: 'products', query };
  if (head === 'suppliers') return { name: 'suppliers', query };
  if (head === 'movements') return { name: 'movements', query };
  if (head === 'orders') {
    if (parts[1]) return { name: 'order-detail', id: decodeURIComponent(parts[1]), query };
    return { name: 'orders', query };
  }
  return { name: 'unknown', query };
}

export function navigate(hash: string): void {
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = hash;
  }
}
