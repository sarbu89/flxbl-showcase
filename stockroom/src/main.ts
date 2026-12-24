import { SHOWCASE_HUB_URL } from './lib/links';
import './styles.css';
import { currentSession, clearSession, restoreSession, type Session } from './lib/api.ts';
import { parseRoute, type RouteInfo } from './lib/nav.ts';
import { closeDialog, errorState, esc, icon, initials, logoSvg } from './lib/ui.ts';
import { renderLoginView } from './views/login.ts';
import { renderOverview } from './views/overview.ts';
import { renderProductsView } from './views/products.ts';
import { renderOrderDetailView, renderOrdersView } from './views/orders.ts';
import { renderSuppliersView } from './views/suppliers.ts';
import { renderMovementsView } from './views/movements.ts';

const app = document.getElementById('app');
if (!app) throw new Error('#app root missing');

const CRUMBS: Record<string, string> = {
  overview: 'Overview',
  products: 'Products',
  orders: 'Purchase orders',
  'order-detail': 'Purchase order',
  suppliers: 'Suppliers',
  movements: 'Movements',
};

let routeSeq = 0;

function showLogin(): void {
  closeDialog();
  document.title = 'Sign in · Stockroom';
  renderLoginView((session: Session) => {
    void enterApp(session);
  });
}

function dateLine(): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
}

function ensureShell(session: Session): void {
  if (document.getElementById('app-shell')) return;
  app!.innerHTML = `
  <div class="shell" id="app-shell" data-testid="app-shell">
    <aside class="sidebar" aria-label="Stockroom navigation">
      <a class="brand brand-on-dark" href="#/overview" aria-label="Stockroom — overview">
        ${logoSvg(40)}
        <span class="brand-text"><span class="brand-name">Stockroom</span><span class="brand-sub">Inventory &amp; purchasing</span></span>
      </a>

      <div class="workspace-card">
        <div class="ws-label">${icon('layers', 12)} Workspace</div>
        <div class="ws-name serif" data-testid="workspace-name">${esc(session.tenantName)}</div>
        <div class="ws-email mono">${esc(session.email)}</div>
        <div class="ws-live"><span class="live-dot"></span> FLXBL tenant · schema v1.1</div>
      </div>

      <nav class="nav" aria-label="Primary">
        <p class="nav-label">Operate</p>
        <a class="nav-link" href="#/overview" data-nav="overview" data-testid="nav-overview">${icon('overview', 18)}<span>Overview</span></a>
        <a class="nav-link" href="#/products" data-nav="products" data-testid="nav-products">${icon('box', 18)}<span>Products</span></a>
        <a class="nav-link" href="#/orders" data-nav="orders" data-testid="nav-orders">${icon('orders', 18)}<span>Purchase orders</span></a>
        <a class="nav-link" href="#/suppliers" data-nav="suppliers" data-testid="nav-suppliers">${icon('truck', 18)}<span>Suppliers</span></a>
        <a class="nav-link" href="#/movements" data-nav="movements" data-testid="nav-movements">${icon('movements', 18)}<span>Movements</span></a>
      </nav>

      <div class="sidebar-spacer"></div>

      <div class="side-note">
        <p class="side-note-title">${icon('layers', 14)} One schema, two stores</p>
        <p>Cedar &amp; Co. Hardware and Volt Supply share this schema but never see each other's data.</p>
      </div>

      <div class="side-foot">
        <div class="user-chip">
          <span class="avatar" aria-hidden="true">${esc(initials(session.fullName))}</span>
          <span class="user-meta">
            <span class="user-name" data-testid="user-name">${esc(session.fullName)}</span>
            <span class="user-role">Workspace admin</span>
          </span>
        </div>
        <button type="button" class="btn btn-side" id="switch-workspace" data-testid="switch-workspace">${icon('switch', 15)} Switch workspace</button>
        <a class="hub-link" href="${SHOWCASE_HUB_URL}">Showcase hub ${icon('external', 12)}</a>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="crumbs">
          <span class="crumb-root">${esc(session.tenantName)}</span>
          <span class="crumb-sep">/</span>
          <span class="crumb-current" id="crumb-current">Overview</span>
        </div>
        <div class="topbar-right">
          <span class="topbar-date">${esc(dateLine())}</span>
          <span class="topbar-live"><span class="live-dot"></span> Live tenant data</span>
        </div>
      </header>
      <main id="view-root" class="view-root" tabindex="-1"></main>
    </div>
  </div>`;

  document.getElementById('switch-workspace')?.addEventListener('click', switchWorkspace);
}

function switchWorkspace(): void {
  closeDialog();
  clearSession();
  if (window.location.hash !== '#/login') {
    window.location.hash = '#/login';
    // hashchange -> handleRoute -> showLogin
  } else {
    showLogin();
  }
}

function updateShell(route: RouteInfo): void {
  const navKey = route.name === 'order-detail' ? 'orders' : route.name;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.nav-link')) {
    const active = link.dataset.nav === navKey;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const crumb = document.getElementById('crumb-current');
  if (crumb) crumb.textContent = CRUMBS[route.name] ?? 'Stockroom';
  document.title = `${CRUMBS[route.name] ?? 'Stockroom'} · ${currentSession()?.tenantName ?? 'Stockroom'}`;
}

function notFoundHtml(): string {
  return `<div class="page"><div class="state-card">
    <div class="state-ico">${icon('search', 26)}</div>
    <h2>That page isn't on the shelf</h2>
    <p>The link you followed doesn't match a Stockroom view. Head back to the overview to keep going.</p>
    <a class="btn btn-primary" href="#/overview">${icon('overview', 15)} Back to overview</a>
  </div></div>`;
}

async function handleRoute(): Promise<void> {
  const seq = ++routeSeq;
  const route = parseRoute();
  const session = currentSession();
  if (!session) {
    if (route.name !== 'login' && window.location.hash && window.location.hash !== '#/') {
      history.replaceState(null, '', '#/login');
    }
    showLogin();
    return;
  }
  if (route.name === 'login') {
    window.location.hash = '#/overview';
    return;
  }

  ensureShell(session);
  updateShell(route);

  const viewRoot = document.getElementById('view-root');
  if (!viewRoot) return;
  const page = document.createElement('div');
  page.className = 'view';
  viewRoot.replaceChildren(page);
  if (seq === routeSeq) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

  switch (route.name) {
    case 'overview':
      await renderOverview(page);
      break;
    case 'products':
      await renderProductsView(page, route);
      break;
    case 'orders':
      await renderOrdersView(page, route);
      break;
    case 'order-detail':
      await renderOrderDetailView(page, route);
      break;
    case 'suppliers':
      await renderSuppliersView(page);
      break;
    case 'movements':
      await renderMovementsView(page, route);
      break;
    default:
      page.innerHTML = notFoundHtml();
      page.querySelector('.state-card a')?.addEventListener('click', () => void handleRoute());
  }
}

async function enterApp(_session: Session): Promise<void> {
  const route = parseRoute();
  if (!window.location.hash || window.location.hash === '#/' || route.name === 'login' || route.name === 'unknown') {
    if (window.location.hash === '#/overview') {
      await handleRoute();
    } else {
      window.location.hash = '#/overview'; // triggers hashchange -> handleRoute
    }
    return;
  }
  await handleRoute();
}

window.addEventListener('hashchange', () => {
  void handleRoute();
});

async function boot(): Promise<void> {
  app!.innerHTML = `<div class="boot" data-testid="boot-screen">
    <div class="boot-mark">${logoSvg(58)}</div>
    <p class="boot-title serif">Stockroom</p>
    <p class="boot-sub">Opening the workspace…</p>
  </div>`;
  try {
    const session = await restoreSession();
    if (session) await enterApp(session);
    else showLogin();
  } catch (err) {
    app!.innerHTML = `<div class="boot boot-error">
      <div class="boot-card">${errorState(err, 'Retry')}</div>
    </div>`;
    app!.querySelector('[data-retry]')?.addEventListener('click', () => void boot());
  }
}

void boot();
