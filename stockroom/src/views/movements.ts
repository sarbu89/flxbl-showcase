import {
  fetchMovementPage, getSnapshot, type Movement, type PageInfo, type Product, type Snapshot,
} from '../lib/api.ts';
import { downloadCsv } from '../lib/csv.ts';
import type { RouteInfo } from '../lib/nav.ts';
import {
  errorState, esc, fmtDateTime, icon, num, skeletonPage, titleCase, toast,
} from '../lib/ui.ts';

const KINDS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All kinds' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'issue', label: 'Issue' },
  { value: 'adjustment', label: 'Adjustment' },
  { value: 'return', label: 'Return' },
];
const PAGE_SIZE = 12;

function kindIcon(kind: string): string {
  return kind === 'receipt' ? 'plus' : kind === 'issue' ? 'minus' : kind === 'adjustment' ? 'edit' : 'refresh';
}

export async function renderMovementsView(root: HTMLElement, route: RouteInfo): Promise<void> {
  root.innerHTML = skeletonPage('Loading the stock ledger');
  let snapshot: Snapshot;
  try {
    snapshot = await getSnapshot();
  } catch (err) {
    if (!root.isConnected) return;
    root.innerHTML = errorState(err);
    root.querySelector('[data-retry]')?.addEventListener('click', () => void renderMovementsView(root, route));
    return;
  }
  if (!root.isConnected) return;

  let kind = KINDS.some((k) => k.value === route.query.kind) ? route.query.kind : '';
  let afterStack: Array<string | null> = [null];
  let pageIndex = 0;
  let lastPageInfo: PageInfo | null = null;
  let loadSeq = 0;
  const productById = new Map(snapshot.products.map((p) => [p.id, p]));
  const movementProduct = new Map<string, Product>();
  for (const m of snapshot.movements) {
    const p = productById.get(m.productId);
    if (p) movementProduct.set(m.id, p);
  }

  const inCount = snapshot.movements.filter((m) => m.kind === 'receipt').length;
  const outCount = snapshot.movements.filter((m) => m.kind === 'issue').length;
  const adjCount = snapshot.movements.filter((m) => m.kind === 'adjustment').length;

  root.innerHTML = `
  <div class="page" data-testid="movements-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Stock ledger</p>
        <h1 class="page-title">Movements</h1>
        <p class="page-sub">Every receipt, issue, adjustment and return — signed, timestamped and tied to a product. ${snapshot.movements.length} entries in the ledger · ${inCount} receipts · ${outCount} issues · ${adjCount} adjustments.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-secondary" id="movements-export" data-testid="movements-export">${icon('download', 16)} Export CSV</button>
        <a class="btn btn-primary" href="#/products" data-testid="movements-to-products">${icon('box', 16)} Move stock</a>
      </div>
    </header>

    <div class="toolbar card">
      <label class="select-wrap"><span class="mini-label toolbar-label">Kind</span>
        <select id="movement-kind-filter" data-testid="movement-kind-filter" aria-label="Filter movements by kind">
          ${KINDS.map((k) => `<option value="${esc(k.value)}" ${kind === k.value ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}
        </select>
      </label>
      <span class="summary-note move-note">${icon('layers', 13)} Cursor pagination on <code>occurredAt</code> · <code>first: ${PAGE_SIZE}</code>, <code>after</code> = previous <code>endCursor</code></span>
    </div>

    <div id="mv-results" data-testid="mv-results" aria-live="polite"></div>
  </div>`;

  const results = root.querySelector<HTMLElement>('#mv-results')!;
  const kindSelect = root.querySelector<HTMLSelectElement>('#movement-kind-filter')!;

  const rowHtml = (m: Movement): string => {
    const p = movementProduct.get(m.id);
    const positive = m.quantity > 0;
    return `<tr data-testid="movement-row-${esc(m.id)}">
      <td class="nowrap"><span class="mono date-cell">${esc(fmtDateTime(m.occurredAt))}</span></td>
      <td><span class="kind-pill kind-${esc(m.kind)}">${icon(kindIcon(m.kind), 13)} ${esc(titleCase(m.kind))}</span></td>
      <td>${p ? `<div class="cell-main"><span class="cell-name">${esc(p.name)}</span><span class="cell-sub mono">${esc(p.sku)}</span></div>` : '<span class="muted">Unknown product</span>'}</td>
      <td class="num"><span class="mv-qty ${positive ? 'pos' : 'neg'}">${positive ? '+' : ''}${num(m.quantity)}</span></td>
      <td class="reason-cell">${esc(m.reason)}</td>
    </tr>`;
  };

  function renderLoading(): void {
    results.innerHTML = `<div class="card table-card"><div class="loading-rows" aria-label="Loading movements">${Array.from({ length: 6 }, () => `<div class="loading-row"><span class="skeleton skeleton-line" style="width:14%"></span><span class="skeleton skeleton-line" style="width:10%"></span><span class="skeleton skeleton-line" style="width:26%"></span><span class="skeleton skeleton-line" style="width:30%"></span></div>`).join('')}</div></div>`;
  }

  function errorHtml(err: unknown): string {
    const rate = (err as { statusCode?: number })?.statusCode === 429;
    return `<div class="state-card error-state" role="alert" data-testid="movements-error">
      <div class="state-ico">${icon('alert', 26)}</div>
      <h2>${rate ? 'The data service is busy' : "We couldn't load the ledger"}</h2>
      <p>${esc(rate ? 'The workspace rate limit was reached. Give it a few seconds, then retry.' : err instanceof Error ? err.message : 'Unknown error')}</p>
      <button type="button" class="btn btn-primary" data-retry-movements>${icon('refresh', 15)} Try again</button>
    </div>`;
  }

  async function load(): Promise<void> {
    const seq = ++loadSeq;
    renderLoading();
    try {
      const page = await fetchMovementPage({ first: PAGE_SIZE, after: afterStack[pageIndex] ?? null, kind });
      if (seq !== loadSeq || !root.isConnected) return;
      lastPageInfo = page.pageInfo;
      if (page.items.length === 0 && pageIndex > 0) {
        afterStack = [null];
        pageIndex = 0;
        void load();
        return;
      }
      if (page.items.length === 0) {
        results.innerHTML = `<div class="card"><div class="empty" data-testid="movements-empty"><div class="empty-ico">${icon('movements', 26)}</div><h3>No ${kind ? `${esc(kind)} ` : ''}movements yet</h3><p>${kind ? 'Try another kind, or move some stock to add a ledger entry.' : 'Receive, issue or adjust stock from a product and the movement will appear here.'}</p>${kind ? '<div class="empty-actions"><button type="button" class="btn btn-secondary" data-mv-clear>Show all kinds</button></div>' : ''}</div></div>`;
        results.querySelector('[data-mv-clear]')?.addEventListener('click', () => {
          kind = '';
          kindSelect.value = '';
          afterStack = [null];
          pageIndex = 0;
          void load();
        });
        return;
      }
      const total = page.totalCount;
      const from = pageIndex * PAGE_SIZE + 1;
      const to = from + page.items.length - 1;
      const info = total != null
        ? `Showing <strong>${from}–${to}</strong> of <strong>${total}</strong> movement${total === 1 ? '' : 's'}${kind ? ` · ${esc(kind)}` : ''}`
        : `Showing <strong>${page.items.length}</strong> movement${page.items.length === 1 ? '' : 's'} on this page`;
      results.innerHTML = `
        <div class="result-summary" data-testid="movements-summary"><span>${info}</span><span class="summary-note">${icon('movements', 13)} Quantity is the signed change to <code>stockOnHand</code></span></div>
        <div class="card table-card">
          <div class="table-wrap"><table class="table movements-table" data-testid="movements-table">
            <thead><tr><th>When</th><th>Kind</th><th>Product</th><th class="num">Qty</th><th>Reason</th></tr></thead>
            <tbody>${page.items.map(rowHtml).join('')}</tbody>
          </table></div>
          <div class="pager">
            <span class="pager-info" data-testid="movements-page-info">${info}</span>
            <div class="pager-btns">
              <button type="button" class="btn btn-sm btn-secondary" data-mv-page="prev" data-testid="movements-prev" ${pageIndex === 0 ? 'disabled' : ''}>${icon('chevronLeft', 14)} Previous</button>
              <span class="pager-page" data-testid="movements-page-num">Page ${pageIndex + 1}</span>
              <button type="button" class="btn btn-sm btn-secondary" data-mv-page="next" data-testid="movements-next" ${lastPageInfo?.hasNextPage ? '' : 'disabled'}>Next ${icon('chevronRight', 14)}</button>
            </div>
          </div>
        </div>`;
      results.querySelectorAll<HTMLButtonElement>('[data-mv-page]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.mvPage === 'prev') {
            pageIndex = Math.max(0, pageIndex - 1);
            void load();
          } else if (lastPageInfo?.endCursor) {
            afterStack[pageIndex + 1] = lastPageInfo.endCursor;
            pageIndex += 1;
            void load();
          }
        });
      });
    } catch (err) {
      if (seq !== loadSeq || !root.isConnected) return;
      results.innerHTML = errorHtml(err);
      results.querySelector('[data-retry-movements]')?.addEventListener('click', () => void load());
    }
  }

  kindSelect.addEventListener('change', () => {
    kind = kindSelect.value;
    afterStack = [null];
    pageIndex = 0;
    void load();
  });

  root.querySelector('#movements-export')?.addEventListener('click', () => {
    const rows = snapshot.movements.filter((m) => !kind || m.kind === kind);
    downloadCsv(`stockroom-movements-${kind || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Occurred at', 'Kind', 'SKU', 'Product', 'Quantity', 'Reason', 'Movement ID'],
      ...rows.map((m) => {
        const p = productById.get(m.productId);
        return [m.occurredAt, m.kind, p?.sku ?? '', p?.name ?? '', m.quantity, m.reason, m.id];
      }),
    ]);
    toast(`Exported ${rows.length} ledger entr${rows.length === 1 ? 'y' : 'ies'} to CSV`, 'success');
  });

  await load();
}
