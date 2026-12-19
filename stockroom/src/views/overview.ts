import {
  currentSession, fetchLowStockInsight, getSnapshot, isLowStock, stockValue,
  type LowStockInsight, type MovementRow, type Product, type Snapshot,
} from '../lib/api.ts';
import { downloadCsv } from '../lib/csv.ts';
import { CATEGORY_LABELS, categoryChip, errorState, esc, fmtDate, fmtDateTime, icon, money, num, skeletonPage, stockMeter, toast } from '../lib/ui.ts';
import { openStockDialog } from './stock-dialog.ts';

function movementIcon(kind: MovementRow['kind']): string {
  return kind === 'receipt' ? 'plus' : kind === 'issue' ? 'minus' : kind === 'adjustment' ? 'edit' : 'refresh';
}

function lowStockCsv(rows: Product[], snapshot: Snapshot): void {
  downloadCsv(`stockroom-low-stock-${new Date().toISOString().slice(0, 10)}.csv`, [
    ['SKU', 'Product', 'Category', 'On hand', 'Reorder point', 'Suggested order', 'Bin code', 'ABC class', 'Supplier'],
    ...rows.map((p) => [
      p.sku, p.name, p.category, p.stockOnHand, p.reorderPoint,
      Math.max(0, p.reorderPoint * 2 - p.stockOnHand), p.binCode ?? '', p.abcClass ?? '',
      snapshot.supplierByProduct[p.id]?.name ?? '',
    ]),
  ]);
}

export async function renderOverview(root: HTMLElement): Promise<void> {
  const load = async (): Promise<void> => {
    root.innerHTML = skeletonPage('Loading the store overview');
    let snapshot: Snapshot;
    let insight: LowStockInsight;
    try {
      [snapshot, insight] = await Promise.all([getSnapshot(), fetchLowStockInsight()]);
    } catch (err) {
      if (!root.isConnected) return;
      root.innerHTML = errorState(err);
      root.querySelector('[data-retry]')?.addEventListener('click', () => void load());
      return;
    }
    if (!root.isConnected) return;
    paint(snapshot, insight);
  };

  const paint = (snapshot: Snapshot, insight: LowStockInsight): void => {
    const session = currentSession();
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const firstName = (session?.fullName ?? 'there').split(' ')[0];

    const active = snapshot.products.filter((p) => p.active);
    const low = active
      .filter(isLowStock)
      .sort((a, b) => (a.stockOnHand - a.reorderPoint) - (b.stockOnHand - b.reorderPoint) || a.name.localeCompare(b.name));
    const lowUnits = low.reduce((n, p) => n + Math.max(0, p.reorderPoint - p.stockOnHand), 0);
    const valueAtCost = stockValue(active);
    const valueAtRetail = active.reduce((n, p) => n + p.stockOnHand * p.unitPrice, 0);
    const units = active.reduce((n, p) => n + p.stockOnHand, 0);
    const openPos = snapshot.purchaseOrders.filter((po) => ['draft', 'sent', 'partial'].includes(po.status));
    const drafts = openPos.filter((po) => po.status === 'draft').length;
    const sent = openPos.filter((po) => po.status === 'sent').length;
    const partial = openPos.filter((po) => po.status === 'partial').length;
    const inbound = openPos.reduce(
      (n, po) => n + (snapshot.linesByPo[po.id] ?? []).reduce((m, l) => m + Math.max(0, l.quantity - l.receivedQuantity), 0),
      0,
    );
    const productById = new Map(snapshot.products.map((p) => [p.id, p]));
    const recent = snapshot.movements.slice(0, 7);
    const maxTotal = Math.max(1, ...insight.categories.map((c) => c.total));
    const watch = low.slice(0, 6);

    root.innerHTML = `
    <div class="page" data-testid="overview-page">
      <header class="page-head">
        <div>
          <p class="eyebrow">Overview · ${esc(fmtDate(new Date().toISOString()))}</p>
          <h1 class="page-title">${esc(greeting)}, ${esc(firstName)}.</h1>
          <p class="page-sub">${low.length > 0
            ? `<strong>${low.length} SKU${low.length === 1 ? '' : 's'}</strong> at or below reorder point and <strong>${openPos.length} open purchase order${openPos.length === 1 ? '' : 's'}</strong> on the board.`
            : `Everything is above its reorder point. <strong>${openPos.length} open purchase order${openPos.length === 1 ? '' : 's'}</strong> on the board.`}</p>
        </div>
        <div class="head-actions">
          <a class="btn btn-secondary" href="#/products" data-testid="overview-products">${icon('box', 16)} Browse products</a>
          <a class="btn btn-primary" href="#/orders?new=1" data-testid="overview-new-po">${icon('plus', 16)} New purchase order</a>
        </div>
      </header>

      <section class="kpi-grid" aria-label="Store at a glance">
        <article class="kpi kpi-dark" data-testid="kpi-stock-value">
          <div class="kpi-top"><span class="kpi-label">Stock value at cost</span><span class="kpi-ico">${icon('layers', 19)}</span></div>
          <div class="kpi-value" data-testid="kpi-stock-value-number">${money(valueAtCost)}</div>
          <div class="kpi-meta"><span>${esc(money(valueAtRetail))} at retail</span><span class="dot">·</span><span>${num(units)} units on the shelf</span></div>
        </article>
        <article class="kpi" data-testid="kpi-skus">
          <div class="kpi-top"><span class="kpi-label">Active SKUs</span><span class="kpi-ico">${icon('box', 19)}</span></div>
          <div class="kpi-value">${num(active.length)}</div>
          <div class="kpi-meta"><span>${num(snapshot.products.length)} SKUs in the catalogue</span><span class="dot">·</span><span>${num(snapshot.products.length - active.length)} inactive</span></div>
        </article>
        <article class="kpi kpi-warn" data-testid="kpi-low-stock">
          <div class="kpi-top"><span class="kpi-label">Low-stock SKUs</span><span class="kpi-ico">${icon('alert', 19)}</span></div>
          <div class="kpi-value">${num(low.length)}</div>
          <div class="kpi-meta"><span>at or below reorder point</span><span class="dot">·</span><span>${num(lowUnits)} units short to top up</span></div>
        </article>
        <article class="kpi" data-testid="kpi-open-pos">
          <div class="kpi-top"><span class="kpi-label">Open purchase orders</span><span class="kpi-ico">${icon('orders', 19)}</span></div>
          <div class="kpi-value">${num(openPos.length)}</div>
          <div class="kpi-meta"><span>${drafts} draft · ${sent} sent · ${partial} partial</span><span class="dot">·</span><span>${num(inbound)} units inbound</span></div>
        </article>
      </section>

      <div class="overview-grid">
        <div class="overview-main">
          <section class="card" data-testid="low-stock-card">
            <div class="card-head">
              <div>
                <p class="card-kicker">Reorder watchlist</p>
                <h2 class="card-title">Running low</h2>
                <p class="card-sub">Active SKUs at or below their reorder point, shortest first.</p>
              </div>
              <div class="card-head-actions">
                ${low.length > 0 ? `<button type="button" class="btn btn-ghost btn-sm" id="low-export" data-testid="low-export">${icon('download', 15)} Export CSV</button>` : ''}
                <a class="btn btn-ghost btn-sm" href="#/products" data-testid="low-view-all">All products ${icon('arrowRight', 14)}</a>
              </div>
            </div>
            ${watch.length === 0
              ? `<div class="empty"><div class="empty-ico">${icon('check', 26)}</div><h3>Nothing needs reordering</h3><p>Every active SKU is above its reorder point. Nice shelf.</p></div>`
              : `<div class="table-wrap">
                <table class="table low-table" data-testid="low-stock-list">
                  <thead><tr><th>Product</th><th>Category</th><th>On hand / reorder</th><th>Suggested order</th><th>Supplier</th><th><span class="sr-only">Action</span></th></tr></thead>
                  <tbody>
                    ${watch.map((p) => {
                      const short = Math.max(0, p.reorderPoint - p.stockOnHand);
                      const suggest = Math.max(short, p.reorderPoint * 2 - p.stockOnHand);
                      return `<tr data-testid="low-stock-row-${esc(p.sku)}">
                        <td><div class="cell-main"><span class="cell-name">${esc(p.name)}</span><span class="cell-sub mono">${esc(p.sku)}${p.binCode ? ` · ${esc(p.binCode)}` : ''}</span></div></td>
                        <td>${categoryChip(p.category)}</td>
                        <td>${stockMeter(p)}</td>
                        <td><span class="need-pill">${suggest} units</span><span class="need-sub">${short} short</span></td>
                        <td class="supplier-cell">${esc(snapshot.supplierByProduct[p.id]?.name ?? '—')}</td>
                        <td class="cell-action"><button type="button" class="btn btn-xs btn-secondary" data-receive="${esc(p.id)}" data-testid="low-receive-${esc(p.sku)}">${icon('plus', 13)} Receive</button></td>
                      </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
              ${low.length > watch.length ? `<div class="card-foot"><span class="muted">Showing the ${watch.length} most urgent of ${low.length} low-stock SKUs.</span><a class="text-link" href="#/products?low=1" data-testid="low-show-all">See all ${low.length} ${icon('arrowRight', 12)}</a></div>` : ''}
              `}
          </section>

          <section class="card" data-testid="open-pos-card">
            <div class="card-head">
              <div><p class="card-kicker">Inbound</p><h2 class="card-title">Open purchase orders</h2></div>
              <a class="btn btn-ghost btn-sm" href="#/orders" data-testid="open-pos-all">All purchase orders ${icon('arrowRight', 14)}</a>
            </div>
            ${openPos.length === 0
              ? `<div class="empty"><div class="empty-ico">${icon('orders', 26)}</div><h3>No open purchase orders</h3><p>Draft or send a PO to see it here until it is received.</p></div>`
              : `<div class="table-wrap"><table class="table" data-testid="open-pos-list"><thead><tr><th>Reference</th><th>Supplier</th><th>Status</th><th>Expected</th><th>Received</th><th class="num">Total</th></tr></thead><tbody>
                ${openPos.slice(0, 6).map((po) => {
                  const lines = snapshot.linesByPo[po.id] ?? [];
                  const qty = lines.reduce((n, l) => n + l.quantity, 0);
                  const rcv = lines.reduce((n, l) => n + Math.min(l.receivedQuantity, l.quantity), 0);
                  const pct = qty > 0 ? Math.round((rcv / qty) * 100) : 0;
                  const total = lines.reduce((n, l) => n + l.quantity * l.unitCost, 0);
                  return `<tr>
                    <td><a class="ref-link mono" href="#/orders/${esc(po.id)}" data-testid="open-po-${esc(po.reference)}">${esc(po.reference)}</a></td>
                    <td>${esc(snapshot.poSupplier[po.id]?.name ?? '—')}</td>
                    <td><span class="pill pill-${esc(po.status)}">${esc(po.status)}</span></td>
                    <td>${esc(fmtDate(po.expectedAt))}</td>
                    <td><div class="mini-progress"><span class="mini-bar"><i style="width:${pct}%"></i></span><span class="mini-num">${rcv}/${qty}</span></div></td>
                    <td class="num mono">${money(total)}</td>
                  </tr>`;
                }).join('')}
              </tbody></table></div>`}
          </section>
        </div>

        <aside class="overview-side">
          <section class="card insight-card" data-testid="gql-insight">
            <div class="card-head">
              <div>
                <p class="card-kicker">GraphQL insight</p>
                <h2 class="card-title">Low stock by category</h2>
              </div>
              <span class="gql-badge" title="Fetched with client.graphql(tenantId, …)">GraphQL</span>
            </div>
            <p class="card-sub">Active SKUs at or below reorder point, grouped by category.</p>
            <div class="insight-rows">
              ${insight.categories.map((c) => {
                const pct = Math.round((c.low / Math.max(1, c.total)) * 100);
                return `<div class="insight-row" data-testid="insight-row-${esc(c.category)}">
                  <div class="insight-top"><span class="insight-label">${esc(CATEGORY_LABELS[c.category] ?? c.category)}</span><span class="insight-val"><strong>${c.low}</strong> of ${c.total} low</span></div>
                  <div class="insight-bar" role="img" aria-label="${c.low} of ${c.total} ${esc(c.category)} SKUs low"><span class="ib-total" style="width:${Math.max(18, Math.round((c.total / maxTotal) * 100))}%"><i style="width:${pct}%"></i></span></div>
                </div>`;
              }).join('')}
            </div>
            <div class="insight-summary">
              <div><span class="mini-label">Low-stock SKUs</span><strong>${insight.lowCount} of ${insight.activeSkus} active</strong></div>
              <div><span class="mini-label">Units short</span><strong>${num(insight.lowUnits)}</strong></div>
            </div>
            <div class="insight-foot">
              <span class="gql-line mono">productsAggregate → ${insight.aggregateCount} SKUs · ${num(insight.aggregateUnits)} units</span>
              <span class="muted">client.graphql(tenantId, …)</span>
            </div>
          </section>

          <section class="card" data-testid="recent-movements-card">
            <div class="card-head">
              <div><p class="card-kicker">Stock ledger</p><h2 class="card-title">Latest movements</h2></div>
              <a class="btn btn-ghost btn-sm" href="#/movements" data-testid="recent-movements-all">Ledger ${icon('arrowRight', 14)}</a>
            </div>
            ${recent.length === 0
              ? `<div class="empty"><div class="empty-ico">${icon('movements', 26)}</div><h3>No stock movements yet</h3><p>Receive or issue stock from any product to start the ledger.</p></div>`
              : `<ul class="recent-list" data-testid="recent-movements">${recent.map((mv) => {
                  const product = productById.get(mv.productId);
                  const positive = mv.quantity > 0;
                  return `<li class="recent-mv">
                    <span class="mv-dot mv-${esc(mv.kind)}">${icon(movementIcon(mv.kind), 14)}</span>
                    <div class="rmv-main"><span class="rmv-name">${esc(product?.name ?? 'Unknown product')}</span><span class="rmv-reason">${esc(mv.reason)}</span></div>
                    <div class="rmv-side"><span class="mv-qty ${positive ? 'pos' : 'neg'}">${positive ? '+' : ''}${num(mv.quantity)}</span><span class="rmv-time">${esc(fmtDateTime(mv.occurredAt))}</span></div>
                  </li>`;
                }).join('')}</ul>`}
          </section>

          <section class="card tip-card" data-testid="seam-note">
            <div class="tip-ico">${icon('layers', 18)}</div>
            <div><h3 class="tip-title">No hidden writes</h3><p>Every stock move writes a Movement and updates <code>stockOnHand</code>. If the second write fails, Stockroom rolls the first one back and tells you exactly what was left behind.</p></div>
          </section>
        </aside>
      </div>
    </div>`;

    root.querySelector('#low-export')?.addEventListener('click', () => {
      lowStockCsv(low, snapshot);
      toast(`Exported ${low.length} low-stock SKUs to CSV`, 'success');
    });
    for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-receive]')) {
      btn.addEventListener('click', () => {
        const product = productById.get(btn.dataset.receive || '');
        if (!product) return;
        openStockDialog({
          product,
          initialKind: 'receipt',
          reasonPlaceholder: 'e.g. Top-up delivery — invoice 8841',
          onDone: async () => {
            await load();
          },
        });
      });
    }
  };

  await load();
}
