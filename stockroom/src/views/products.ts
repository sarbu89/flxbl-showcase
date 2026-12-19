import {
  fetchLowStockProducts, fetchProductPage, getSnapshot, isLowStock,
  type PageInfo, type Product, type ProductFilters, type Snapshot,
} from '../lib/api.ts';
import { downloadCsv } from '../lib/csv.ts';
import type { RouteInfo } from '../lib/nav.ts';
import {
  CATEGORY_LABELS, categoryChip, esc, errorMessage, errorState, icon, money,
  skeletonPage, stockMeter, toast,
} from '../lib/ui.ts';
import { openProductDialog } from './product-dialog.ts';
import { openStockDialog } from './stock-dialog.ts';

const PAGE_SIZE = 8;

function matchesFilters(p: Product, f: ProductFilters): boolean {
  if (f.category && p.category !== f.category) return false;
  if (f.active === 'active' && !p.active) return false;
  if (f.active === 'inactive' && p.active) return false;
  if (f.lowOnly && !isLowStock(p)) return false;
  const q = (f.search ?? '').trim().toLowerCase();
  if (q && !`${p.sku} ${p.name} ${p.category} ${p.binCode ?? ''}`.toLowerCase().includes(q)) return false;
  return true;
}

function productCsv(products: Product[], snapshot: Snapshot, lowOnly: boolean): void {
  downloadCsv(`stockroom-${lowOnly ? 'low-stock' : 'products'}-${new Date().toISOString().slice(0, 10)}.csv`, [
    ['SKU', 'Product', 'Category', 'Active', 'On hand', 'Reorder point', 'Low stock', 'Unit cost', 'Unit price', 'Stock value at cost', 'Bin code', 'ABC class', 'Supplier'],
    ...products.map((p) => [
      p.sku, p.name, p.category, p.active ? 'yes' : 'no', p.stockOnHand, p.reorderPoint, isLowStock(p) ? 'yes' : 'no',
      p.unitCost, p.unitPrice, (p.stockOnHand * p.unitCost).toFixed(2), p.binCode ?? '', p.abcClass ?? '',
      snapshot.supplierByProduct[p.id]?.name ?? '',
    ]),
  ]);
}

export async function renderProductsView(root: HTMLElement, route: RouteInfo): Promise<void> {
  root.innerHTML = skeletonPage('Loading the product directory');
  let snapshot: Snapshot;
  try {
    snapshot = await getSnapshot();
  } catch (err) {
    if (!root.isConnected) return;
    root.innerHTML = errorState(err);
    root.querySelector('[data-retry]')?.addEventListener('click', () => void renderProductsView(root, route));
    return;
  }
  if (!root.isConnected) return;

  const filters: ProductFilters = {
    search: '',
    category: route.query.category ?? '',
    active: 'all',
    lowOnly: route.query.low === '1',
  };
  let afterStack: Array<string | null> = [null];
  let pageIndex = 0;
  let lastPageInfo: PageInfo | null = null;
  let loadSeq = 0;

  const activeProducts = snapshot.products.filter((p) => p.active);
  const lowCount = activeProducts.filter(isLowStock).length;

  root.innerHTML = `
  <div class="page" data-testid="products-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Catalogue</p>
        <h1 class="page-title">Products</h1>
        <p class="page-sub">${activeProducts.length} active SKUs · ${lowCount} at or below reorder point · every row carries its v2 bin location and ABC class.</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-secondary" id="products-export" data-testid="products-export">${icon('download', 16)} Export CSV</button>
        <button type="button" class="btn btn-primary" id="product-add" data-testid="product-add">${icon('plus', 16)} Add product</button>
      </div>
    </header>

    <div class="toolbar card" role="search">
      <div class="search-box">
        <span class="search-ico">${icon('search', 17)}</span>
        <input id="product-search" data-testid="product-search" type="search" placeholder="Search SKU, product name, bin…" aria-label="Search products" autocomplete="off" spellcheck="false" />
      </div>
      <label class="select-wrap"><span class="sr-only">Category</span>
        <select id="category-filter" data-testid="category-filter">
          <option value="">All categories</option>
          ${Object.entries(CATEGORY_LABELS).map(([v, l]) => `<option value="${esc(v)}" ${filters.category === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select>
      </label>
      <label class="select-wrap"><span class="sr-only">Status</span>
        <select id="active-filter" data-testid="active-filter">
          <option value="all">Active &amp; inactive</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
      </label>
      <label class="check-label toggle-check"><input type="checkbox" id="low-stock-filter" data-testid="low-stock-filter" ${filters.lowOnly ? 'checked' : ''} /> <span>Low stock only</span></label>
      <span class="toolbar-spacer"></span>
      <button type="button" class="btn btn-ghost btn-sm" id="clear-filters" data-testid="clear-filters">${icon('refresh', 14)} Clear</button>
    </div>

    <div id="products-results" data-testid="products-results" aria-live="polite"></div>
  </div>`;

  const results = root.querySelector<HTMLElement>('#products-results')!;
  const searchInput = root.querySelector<HTMLInputElement>('#product-search')!;
  const categorySelect = root.querySelector<HTMLSelectElement>('#category-filter')!;
  const activeSelect = root.querySelector<HTMLSelectElement>('#active-filter')!;
  const lowCheck = root.querySelector<HTMLInputElement>('#low-stock-filter')!;
  const clearButton = root.querySelector<HTMLButtonElement>('#clear-filters')!;

  function readFilters(): void {
    filters.search = searchInput.value;
    filters.category = categorySelect.value;
    filters.active = activeSelect.value as ProductFilters['active'];
    filters.lowOnly = lowCheck.checked;
  }

  function resetPaging(): void {
    afterStack = [null];
    pageIndex = 0;
  }

  function renderLoading(): void {
    results.innerHTML = `<div class="card table-card"><div class="loading-rows" aria-label="Loading products">${Array.from({ length: 5 }, () => `<div class="loading-row"><span class="skeleton skeleton-line" style="width:26%"></span><span class="skeleton skeleton-line" style="width:10%"></span><span class="skeleton skeleton-line" style="width:12%"></span><span class="skeleton skeleton-line" style="width:18%"></span></div>`).join('')}</div></div>`;
  }

  function rowHtml(p: Product): string {
    const low = isLowStock(p);
    const supplier = snapshot.supplierByProduct[p.id]?.name ?? '—';
    const abc = p.abcClass ? `<span class="abc abc-${esc(p.abcClass)}" title="ABC class (schema v1.1)">${esc(p.abcClass)}</span>` : `<span class="muted">—</span>`;
    return `<tr data-testid="product-row-${esc(p.sku)}" class="${low ? 'row-low' : ''}${p.active ? '' : ' row-inactive'}">
      <td>
        <div class="cell-main">
          <span class="cell-name">${esc(p.name)}</span>
          <span class="cell-sub"><span class="mono">${esc(p.sku)}</span>${p.active ? '' : ' <span class="badge badge-inactive">Inactive</span>'}</span>
        </div>
      </td>
      <td>${categoryChip(p.category)}</td>
      <td><span class="bin-code mono" data-testid="product-bin-${esc(p.sku)}">${esc(p.binCode || '—')}</span> ${abc}</td>
      <td>${stockMeter(p)}${low ? ` <span class="badge-low" data-testid="low-badge-${esc(p.sku)}">Low stock</span>` : ''}</td>
      <td class="money-cell"><span class="mono">${money(p.unitCost)}</span><span class="cell-sub muted">retail ${money(p.unitPrice)}</span></td>
      <td class="supplier-cell">${esc(supplier)}</td>
      <td class="row-actions">
        <button type="button" class="btn btn-xs btn-secondary" data-action="stock" data-id="${esc(p.id)}" data-testid="product-stock-${esc(p.sku)}">${icon('movements', 13)} Move stock</button>
        <button type="button" class="btn btn-xs btn-ghost" data-action="edit" data-id="${esc(p.id)}" data-testid="product-edit-${esc(p.sku)}" aria-label="Edit ${esc(p.sku)}">${icon('edit', 13)} Edit</button>
      </td>
    </tr>`;
  }

  function pagerHtml(totalNote: string, showPager: boolean): string {
    if (!showPager) {
      return `<div class="pager"><span class="pager-info" data-testid="product-page-info">${totalNote}</span></div>`;
    }
    const hasNext = Boolean(lastPageInfo?.hasNextPage);
    return `<div class="pager">
      <span class="pager-info" data-testid="product-page-info">${totalNote}</span>
      <div class="pager-btns">
        <button type="button" class="btn btn-sm btn-secondary" data-page="prev" data-testid="product-prev" ${pageIndex === 0 ? 'disabled' : ''}>${icon('chevronLeft', 14)} Previous</button>
        <span class="pager-page" data-testid="product-page-num">Page ${pageIndex + 1}</span>
        <button type="button" class="btn btn-sm btn-secondary" data-page="next" data-testid="product-next" ${hasNext ? '' : 'disabled'}>Next ${icon('chevronRight', 14)}</button>
      </div>
    </div>`;
  }

  function emptyHtml(): string {
    const hasFilter = Boolean((filters.search ?? '').trim() || filters.category || filters.active !== 'all' || filters.lowOnly);
    return `<div class="card table-card"><div class="empty" data-testid="products-empty">
      <div class="empty-ico">${icon('search', 26)}</div>
      <h3>No SKUs match those filters</h3>
      <p>${hasFilter ? 'Try a different search or clear the filters to see the whole catalogue.' : 'This catalogue is empty. Add your first product to get started.'}</p>
      <div class="empty-actions">
        ${hasFilter ? `<button type="button" class="btn btn-secondary" data-action="clear" data-testid="products-empty-clear">${icon('refresh', 15)} Clear filters</button>` : ''}
        <button type="button" class="btn btn-primary" data-action="add" data-testid="products-empty-add">${icon('plus', 15)} Add product</button>
      </div>
    </div></div>`;
  }

  const pageActions = async (action: string): Promise<void> => { /* attached below via delegation */ void action; };

  function attachResultsHandlers(): void {
    results.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'clear') {
          void clearFilters();
          return;
        }
        if (action === 'add') {
          openAdd();
          return;
        }
        const product = snapshot.products.find((p) => p.id === btn.dataset.id);
        if (!product) return;
        if (action === 'stock') openStock(product);
        if (action === 'edit') openEdit(product);
      });
    });
    results.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.page === 'prev') {
          pageIndex = Math.max(0, pageIndex - 1);
          void load();
        } else if (btn.dataset.page === 'next' && lastPageInfo?.endCursor) {
          afterStack[pageIndex + 1] = lastPageInfo.endCursor;
          pageIndex += 1;
          void load();
        }
      });
    });
    results.querySelector('[data-retry-products]')?.addEventListener('click', () => void load());
  }

  async function load(): Promise<void> {
    const seq = ++loadSeq;
    readFilters();
    renderLoading();
    try {
      if (filters.lowOnly) {
        const { items, scanned } = await fetchLowStockProducts(filters);
        if (seq !== loadSeq || !root.isConnected) return;
        lastPageInfo = null;
        if (items.length === 0) {
          results.innerHTML = emptyHtml();
          attachResultsHandlers();
          return;
        }
        results.innerHTML = `
          <div class="result-summary" data-testid="products-summary"><span>Showing <strong>${items.length}</strong> low-stock SKU${items.length === 1 ? '' : 's'}</span><span class="summary-note">${icon('alert', 13)} <code>stockOnHand ≤ reorderPoint</code> is a field-to-field comparison, so FLXBL filters can't express it — low-stock rows are filtered in the browser from ${scanned} matching SKUs.</span></div>
          <div class="card table-card"><div class="table-wrap"><table class="table products-table">
            <thead><tr><th>Product</th><th>Category</th><th>Bin · ABC</th><th>Stock / reorder</th><th>Unit cost</th><th>Supplier</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody data-testid="product-rows">${items.map(rowHtml).join('')}</tbody>
          </table></div>
          ${pagerHtml(`<strong>${items.length}</strong> low-stock SKU${items.length === 1 ? '' : 's'} · filtered client-side`, false)}
          </div>`;
        attachResultsHandlers();
        return;
      }

      const page = await fetchProductPage({ first: PAGE_SIZE, after: afterStack[pageIndex] ?? null, filters });
      if (seq !== loadSeq || !root.isConnected) return;
      lastPageInfo = page.pageInfo;
      if (page.items.length === 0 && pageIndex > 0) {
        // A stale cursor after a data change — fall back to the first page.
        resetPaging();
        void load();
        return;
      }
      if (page.items.length === 0) {
        results.innerHTML = emptyHtml();
        attachResultsHandlers();
        return;
      }
      const total = page.totalCount;
      const from = pageIndex * PAGE_SIZE + 1;
      const to = from + page.items.length - 1;
      const info = total != null
        ? `Showing <strong>${from}–${to}</strong> of <strong>${total}</strong> SKU${total === 1 ? '' : 's'}`
        : `Showing <strong>${page.items.length}</strong> SKU${page.items.length === 1 ? '' : 's'} on this page`;
      results.innerHTML = `
        <div class="result-summary" data-testid="products-summary"><span>${(filters.search ?? '').trim() ? `Search “${esc((filters.search ?? '').trim())}” · ` : ''}${info}</span><span class="summary-note">${icon('layers', 13)} Cursor pagination · <code>first: ${PAGE_SIZE}</code>, <code>after</code> from the previous page</span></div>
        <div class="card table-card"><div class="table-wrap"><table class="table products-table">
          <thead><tr><th>Product</th><th>Category</th><th>Bin · ABC</th><th>Stock / reorder</th><th>Unit cost</th><th>Supplier</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody data-testid="product-rows">${page.items.map(rowHtml).join('')}</tbody>
        </table></div>
        ${pagerHtml(info, true)}
        </div>`;
      attachResultsHandlers();
    } catch (err) {
      if (seq !== loadSeq || !root.isConnected) return;
      const isRate = (err as { statusCode?: number })?.statusCode === 429;
      results.innerHTML = `<div class="state-card error-state" role="alert" data-testid="products-error">
        <div class="state-ico">${icon('alert', 26)}</div>
        <h2>${isRate ? 'The data service is busy' : "We couldn't load products"}</h2>
        <p>${esc(isRate ? 'The workspace rate limit was reached. Give it a few seconds, then retry.' : errorMessage(err))}</p>
        <button type="button" class="btn btn-primary" data-retry-products>${icon('refresh', 15)} Try again</button>
      </div>`;
      attachResultsHandlers();
    }
  }

  async function refreshSnapshot(): Promise<void> {
    try {
      snapshot = await getSnapshot(true);
    } catch {
      /* keep the previous snapshot; the next load will surface the error */
    }
  }

  function openAdd(): void {
    openProductDialog({
      snapshot,
      presetSupplierId: '',
      onSaved: async () => {
        await refreshSnapshot();
        // Show the new product even if it wouldn't match the current filters.
        searchInput.value = '';
        categorySelect.value = '';
        activeSelect.value = 'all';
        lowCheck.checked = false;
        resetPaging();
        await load();
      },
    });
  }

  function openEdit(product: Product): void {
    openProductDialog({
      product,
      snapshot,
      onSaved: async () => {
        await refreshSnapshot();
        resetPaging();
        await load();
      },
    });
  }

  function openStock(product: Product): void {
    openStockDialog({
      product,
      initialKind: 'receipt',
      onDone: async () => {
        await refreshSnapshot();
        await load();
      },
    });
  }

  async function clearFilters(): Promise<void> {
    searchInput.value = '';
    categorySelect.value = '';
    activeSelect.value = 'all';
    lowCheck.checked = false;
    resetPaging();
    await load();
  }

  let searchTimer: number | undefined;
  searchInput.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      resetPaging();
      void load();
    }, 260);
  });
  categorySelect.addEventListener('change', () => {
    resetPaging();
    void load();
  });
  activeSelect.addEventListener('change', () => {
    resetPaging();
    void load();
  });
  lowCheck.addEventListener('change', () => {
    resetPaging();
    void load();
  });
  clearButton.addEventListener('click', () => void clearFilters());

  root.querySelector('#product-add')?.addEventListener('click', () => openAdd());
  root.querySelector('#products-export')?.addEventListener('click', () => {
    readFilters();
    const rows = snapshot.products.filter((p) => matchesFilters(p, filters));
    productCsv(rows, snapshot, Boolean(filters.lowOnly));
    toast(`Exported ${rows.length} SKU${rows.length === 1 ? '' : 's'} to CSV`, 'success');
  });

  await load();

  if (route.query.new === '1') {
    history.replaceState(null, '', '#/products');
    openAdd();
  }
}
