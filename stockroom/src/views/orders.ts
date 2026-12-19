import {
  getSnapshot, isLowStock,
  type PoLine, type PurchaseOrder, type Snapshot,
} from '../lib/api.ts';
import type { RouteInfo } from '../lib/nav.ts';
import {
  removePoLine, receivePoLine, updatePoLine, updatePoStatus,
  type Failure,
} from '../lib/stock.ts';
import {
  categoryChip, errorState, esc, failureBoxHtml, fmtDate, icon, money, skeletonPage, toast,
} from '../lib/ui.ts';
import { nextPoReference, openCreatePoDialog } from './order-dialogs.ts';
import { confirmAction } from './stock-dialog.ts';

const STATUSES: PurchaseOrder['status'][] = ['draft', 'sent', 'partial', 'received', 'cancelled'];
const OPEN_STATUSES: PurchaseOrder['status'][] = ['draft', 'sent', 'partial'];

function statusPill(status: string): string {
  return `<span class="pill pill-${esc(status)}">${esc(status)}</span>`;
}

function linesSummary(lines: PoLine[]): { qty: number; received: number; total: number } {
  return {
    qty: lines.reduce((n, l) => n + l.quantity, 0),
    received: lines.reduce((n, l) => n + Math.min(l.receivedQuantity, l.quantity), 0),
    total: lines.reduce((n, l) => n + l.quantity * l.unitCost, 0),
  };
}

function overdueFor(po: PurchaseOrder): boolean {
  return OPEN_STATUSES.includes(po.status) && new Date(po.expectedAt).getTime() < Date.now();
}

export async function renderOrdersView(root: HTMLElement, route: RouteInfo): Promise<void> {
  let snapshot: Snapshot | null = null;
  let statusFilter: string = route.query.status && ['draft', 'sent', 'partial', 'received', 'cancelled'].includes(route.query.status) ? route.query.status : 'all';
  let openedFromQuery = false;

  const load = async (): Promise<void> => {
    root.innerHTML = skeletonPage('Loading purchase orders');
    try {
      snapshot = await getSnapshot();
    } catch (err) {
      if (!root.isConnected) return;
      root.innerHTML = errorState(err);
      root.querySelector('[data-retry]')?.addEventListener('click', () => void load());
      return;
    }
    if (!root.isConnected || !snapshot) return;
    paint();
  };

  const paint = (): void => {
    if (!snapshot) return;
    const snap = snapshot;
    const all = snap.purchaseOrders;
    const counts: Record<string, number> = { all: all.length };
    for (const s of STATUSES) counts[s] = all.filter((po) => po.status === s).length;
    const filtered = statusFilter === 'all' ? all : all.filter((po) => po.status === statusFilter);
    const openPos = all.filter((po) => OPEN_STATUSES.includes(po.status));

    root.innerHTML = `
    <div class="page" data-testid="orders-page">
      <header class="page-head">
        <div>
          <p class="eyebrow">Purchasing</p>
          <h1 class="page-title">Purchase orders</h1>
          <p class="page-sub">${openPos.length} open of ${all.length} orders · receive a line to move stock and the ledger together.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-primary" id="order-add" data-testid="order-add">${icon('plus', 16)} New purchase order</button>
        </div>
      </header>

      <div class="filter-chips" role="tablist" aria-label="Filter purchase orders by status">
        ${['all', ...STATUSES].map((s) => `<button type="button" role="tab" aria-selected="${statusFilter === s}" class="filter-chip ${statusFilter === s ? 'is-active' : ''}" data-status-filter="${s}" data-testid="order-filter-${s}">${s === 'all' ? 'All orders' : s.charAt(0).toUpperCase() + s.slice(1)} <span class="chip-count">${counts[s] ?? 0}</span></button>`).join('')}
      </div>

      ${filtered.length === 0
        ? `<div class="card"><div class="empty" data-testid="orders-empty"><div class="empty-ico">${icon('orders', 26)}</div><h3>${statusFilter === 'all' ? 'No purchase orders yet' : `No ${statusFilter} purchase orders`}</h3><p>${statusFilter === 'all' ? 'Raise a draft purchase order and send it to a supplier to get stock moving.' : 'Try another status filter, or start a new purchase order.'}</p><div class="empty-actions"><button type="button" class="btn btn-primary" id="orders-empty-add" data-testid="orders-empty-add">${icon('plus', 15)} New purchase order</button></div></div></div>`
        : `<div class="card table-card">
          <div class="table-wrap"><table class="table orders-table" data-testid="orders-table">
            <thead><tr><th>Reference</th><th>Supplier</th><th>Status</th><th>Expected</th><th>Lines · receipts</th><th>Lines</th><th class="num">Order value</th><th><span class="sr-only">Open</span></th></tr></thead>
            <tbody>
              ${filtered.map((po) => {
                const lines = snap.linesByPo[po.id] ?? [];
                const s = linesSummary(lines);
                const pct = s.qty > 0 ? Math.round((s.received / s.qty) * 100) : 0;
                const overdue = overdueFor(po);
                return `<tr data-testid="order-row-${esc(po.reference)}">
                  <td><a href="#/orders/${esc(po.id)}" class="ref-link mono" data-testid="order-link-${esc(po.reference)}">${esc(po.reference)}</a>${po.notes ? `<span class="cell-sub note-preview">${esc(po.notes)}</span>` : ''}</td>
                  <td>${esc(snap.poSupplier[po.id]?.name ?? '—')}</td>
                  <td>${statusPill(po.status)}</td>
                  <td><span class="${overdue ? 'overdue-text' : ''}">${esc(fmtDate(po.expectedAt))}</span>${overdue ? '<span class="cell-sub overdue-text">overdue</span>' : ''}</td>
                  <td><div class="mini-progress"><span class="mini-bar"><i style="width:${pct}%"></i></span><span class="mini-num">${s.received} / ${s.qty} units</span></div></td>
                  <td>${lines.length} line${lines.length === 1 ? '' : 's'}</td>
                  <td class="num mono">${money(s.total)}</td>
                  <td class="cell-action"><a class="icon-link" href="#/orders/${esc(po.id)}" aria-label="Open ${esc(po.reference)}" data-testid="order-open-${esc(po.reference)}">${icon('chevronRight', 16)}</a></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table></div>
          <div class="pager"><span class="pager-info">${filtered.length} order${filtered.length === 1 ? '' : 's'}${statusFilter === 'all' ? '' : ` · ${statusFilter}`}</span><span class="muted small">${icon('layers', 13)} Loaded via GraphQL snapshot (nested ORDERS edge properties)</span></div>
        </div>`}
    </div>`;

    const openCreate = (): void => {
      openCreatePoDialog(snap, (po) => {
        location.hash = `#/orders/${po.id}`;
      });
    };
    root.querySelector('#order-add')?.addEventListener('click', openCreate);
    root.querySelector('#orders-empty-add')?.addEventListener('click', openCreate);
    for (const chip of root.querySelectorAll<HTMLButtonElement>('[data-status-filter]')) {
      chip.addEventListener('click', () => {
        statusFilter = chip.dataset.statusFilter || 'all';
        paint();
      });
    }
    if (route.query.new === '1' && !openedFromQuery) {
      openedFromQuery = true;
      history.replaceState(null, '', '#/orders');
      openCreate();
    }
  };

  await load();
}

export async function renderOrderDetailView(root: HTMLElement, route: RouteInfo): Promise<void> {
  let snapshot: Snapshot | null = null;
  let pageError: Failure | null = null;
  let busy = false;

  const load = async (keepError: boolean): Promise<void> => {
    if (!keepError) pageError = null;
    if (!root.querySelector('[data-testid="po-detail"]')) root.innerHTML = skeletonPage('Loading purchase order');
    try {
      snapshot = await getSnapshot();
    } catch (err) {
      if (!root.isConnected) return;
      root.innerHTML = errorState(err);
      root.querySelector('[data-retry]')?.addEventListener('click', () => void load(keepError));
      return;
    }
    if (!root.isConnected || !snapshot) return;
    const po = snapshot.purchaseOrders.find((p) => p.id === route.id);
    if (!po) {
      root.innerHTML = `<div class="page"><div class="state-card" data-testid="po-not-found">
        <div class="state-ico">${icon('orders', 26)}</div>
        <h2>Purchase order not found</h2>
        <p>That order does not exist in this workspace. If you followed a link from another store, remember each workspace only sees its own data.</p>
        <a class="btn btn-primary" href="#/orders" data-testid="po-not-found-back">${icon('arrowLeft', 15)} Back to purchase orders</a>
      </div></div>`;
      return;
    }
    paint(po);
  };

  const paint = (po: PurchaseOrder): void => {
    const snap = snapshot!;
    const lines = snap.linesByPo[po.id] ?? [];
    const supplier = snap.poSupplier[po.id];
    const sums = linesSummary(lines);
    const pct = sums.qty > 0 ? Math.round((sums.received / sums.qty) * 100) : 0;
    const receivedValue = lines.reduce((n, l) => n + Math.min(l.receivedQuantity, l.quantity) * l.unitCost, 0);
    const locked = po.status === 'received' || po.status === 'cancelled';
    const overdue = overdueFor(po);
    const days = Math.ceil((new Date(po.expectedAt).getTime() - Date.now()) / 86_400_000);
    const dueText = overdue
      ? `${Math.max(1, -days)} day${Math.abs(days) === 1 ? '' : 's'} past the expected date`
      : days <= 0 ? 'Expected today' : `Due in ${days} day${days === 1 ? '' : 's'}`;

    const lineHtml = (line: PoLine): string => {
      const p = line.product;
      const remaining = Math.max(0, line.quantity - line.receivedQuantity);
      const linePct = line.quantity > 0 ? Math.min(100, Math.round((line.receivedQuantity / line.quantity) * 100)) : 0;
      const canReceive = (po.status === 'sent' || po.status === 'partial') && remaining > 0;
      const canRemove = line.receivedQuantity === 0 && (po.status === 'draft' || po.status === 'sent');
      const abc = p.abcClass ? `<span class="abc abc-${esc(p.abcClass)}" title="ABC class (v2)">${esc(p.abcClass)}</span>` : '';
      return `<div class="po-line ${locked ? 'is-locked' : ''}" data-testid="po-line-${esc(p.sku)}">
        <div class="po-line-info">
          <div class="po-line-name">${esc(p.name)}${p.active ? '' : ' <span class="badge badge-inactive">Inactive</span>'}</div>
          <div class="po-line-meta"><span class="mono">${esc(p.sku)}</span>${p.binCode ? ` · bin <span class="mono">${esc(p.binCode)}</span>` : ''} ${abc} ${categoryChip(p.category)} <span class="muted">· currently ${p.stockOnHand} on hand${isLowStock(p) ? ' · low' : ''}</span></div>
        </div>
        <div class="po-line-progress">
          <div class="rcv-line"><span class="mini-label">Received</span><strong data-testid="po-line-received-${esc(p.sku)}">${line.receivedQuantity} / ${line.quantity}</strong></div>
          <div class="progress-line"><span style="width:${linePct}%"></span></div>
          <span class="line-total muted">Line total ${money(line.quantity * line.unitCost)}</span>
        </div>
        <div class="po-line-controls">
          <div class="control-group edit-group">
            <label class="mini-field"><span>Qty ordered</span><input type="number" step="1" min="${Math.max(1, line.receivedQuantity)}" value="${line.quantity}" data-field="qty" data-testid="po-line-qty-${esc(p.sku)}" ${locked ? 'disabled' : ''} /></label>
            <label class="mini-field"><span>Unit cost $</span><input type="number" step="0.01" min="0" value="${line.unitCost}" data-field="cost" data-testid="po-line-cost-${esc(p.sku)}" ${locked ? 'disabled' : ''} /></label>
            <button type="button" class="btn btn-sm btn-secondary" data-po-act="save-line" data-sku="${esc(p.sku)}" data-testid="po-line-save-${esc(p.sku)}" ${locked ? 'disabled' : ''}>${icon('check', 13)} Save line</button>
          </div>
          <div class="control-group receive-group">
            ${canReceive
              ? `<label class="mini-field"><span>Receive qty</span><input type="number" step="1" min="1" max="${remaining}" value="${remaining}" data-field="receive" data-testid="po-line-receive-qty-${esc(p.sku)}" aria-label="Quantity to receive for ${esc(p.sku)}" /></label>
                 <button type="button" class="btn btn-sm btn-primary" data-po-act="receive" data-sku="${esc(p.sku)}" data-testid="po-line-receive-${esc(p.sku)}">${icon('plus', 13)} Receive into stock</button>`
              : remaining <= 0
                ? `<span class="ok-inline" data-testid="po-line-done-${esc(p.sku)}">${icon('check', 14)} Fully received</span>`
                : po.status === 'draft'
                  ? `<span class="locked-hint">${icon('orders', 13)} Mark the PO as sent before receiving goods.</span>`
                  : po.status === 'cancelled'
                    ? `<span class="locked-hint">Order cancelled — receiving is closed.</span>`
                    : po.status === 'received'
                      ? `<span class="locked-hint">Order closed as received.</span>`
                      : ''}
            ${canRemove ? `<button type="button" class="btn btn-sm btn-ghost danger-text" data-po-act="remove-line" data-sku="${esc(p.sku)}" data-testid="po-line-remove-${esc(p.sku)}" aria-label="Remove ${esc(p.sku)} from this order">${icon('trash', 14)} Remove</button>` : ''}
          </div>
        </div>
      </div>`;
    };

    const errInfo = pageError ? failureBoxHtml(pageError) : '';

    root.innerHTML = `
    <div class="page po-page" data-testid="po-detail" data-po-id="${esc(po.id)}">
      <a class="back-link" href="#/orders" data-testid="po-back">${icon('arrowLeft', 14)} All purchase orders</a>
      <header class="page-head po-head">
        <div>
          <p class="eyebrow">Purchase order · ${esc(supplier?.name ?? 'Unknown supplier')}</p>
          <div class="po-title-row">
            <h1 class="page-title mono-title" data-testid="po-reference">${esc(po.reference)}</h1>
            <span class="pill pill-${esc(po.status)} pill-lg" data-testid="po-status-badge">${esc(po.status)}</span>
          </div>
          <p class="page-sub">Raised ${esc(fmtDate(po.createdAt))} · ${lines.length} line${lines.length === 1 ? '' : 's'} · ${sums.qty} units ordered · ${sums.received} received</p>
        </div>
        <div class="head-actions">
          ${po.status === 'draft' ? `<button type="button" class="btn btn-primary" data-po-act="sent" data-testid="po-mark-sent">${icon('check', 15)} Mark as sent</button>` : ''}
          ${po.status === 'cancelled' ? `<button type="button" class="btn btn-secondary" data-po-act="draft" data-testid="po-reopen">${icon('refresh', 15)} Reopen as draft</button>` : ''}
          ${OPEN_STATUSES.includes(po.status) ? `<button type="button" class="btn btn-secondary danger-text" data-po-act="cancel" data-testid="po-cancel">${icon('x', 15)} Cancel order</button>` : ''}
        </div>
      </header>

      ${pageError ? `<div class="alert alert-error po-error" role="alert" data-testid="po-error">${icon('alert', 19)}${errInfo}</div>` : ''}

      <div class="po-meta-grid">
        <section class="card po-meta">
          <p class="mini-label">Supplier</p>
          <a class="po-supplier-name" href="#/suppliers" data-testid="po-supplier-link">${esc(supplier?.name ?? '—')}</a>
          <span class="muted">${esc(supplier?.contactEmail ?? '')}</span>
          <span class="muted">Lead time ${supplier?.leadTimeDays ?? '—'} days · rating ${supplier?.rating ?? '—'} / 5</span>
        </section>
        <section class="card po-meta">
          <p class="mini-label">Expected delivery</p>
          <strong class="po-meta-big ${overdue ? 'overdue-text' : ''}">${esc(fmtDate(po.expectedAt))}</strong>
          <span class="muted">${esc(dueText)}</span>
        </section>
        <section class="card po-meta">
          <p class="mini-label">Goods received</p>
          <strong class="po-meta-big">${sums.received} <span class="muted">of ${sums.qty} units</span></strong>
          <div class="progress-line"><span style="width:${pct}%"></span></div>
          <span class="muted">${pct}% complete · ${lines.filter((l) => l.receivedQuantity >= l.quantity && l.quantity > 0).length} of ${lines.length} lines closed</span>
        </section>
        <section class="card po-meta">
          <p class="mini-label">Buyer notes</p>
          <p class="po-notes">${po.notes ? esc(po.notes) : '<span class="muted">No notes on this order.</span>'}</p>
        </section>
      </div>

      <section class="card po-lines-card">
        <div class="card-head">
          <div><p class="card-kicker">Line items</p><h2 class="card-title">What's on this order</h2></div>
          <div class="card-head-actions"><span class="muted small">Ordered ${money(sums.total)} · received ${money(receivedValue)}</span></div>
        </div>
        <div class="po-lines" data-testid="po-lines">
          ${lines.length === 0 ? `<div class="empty"><div class="empty-ico">${icon('box', 26)}</div><h3>No lines on this order</h3><p>This PO has no ORDERS edges. Cancel it and raise a new order with line items.</p></div>` : lines.map(lineHtml).join('')}
        </div>
      </section>

      <div class="po-bottom-grid">
        <section class="card po-status-card">
          <p class="card-kicker">Manual override</p>
          <h2 class="card-title">Correct the PO status</h2>
          <p class="card-sub">Normal flow: draft → sent → partial → received. Use this only if a status is stuck (for example after a partial write failure).</p>
          <div class="status-control">
            <label class="sr-only" for="po-status-select">Purchase order status</label>
            <select id="po-status-select" data-testid="po-status-select">
              ${STATUSES.map((s) => `<option value="${s}" ${s === po.status ? 'selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-secondary btn-sm" data-po-act="status" data-testid="po-status-apply">Apply status</button>
          </div>
        </section>
        <section class="card po-totals-card" data-testid="po-totals">
          <div class="total-row"><span>Ordered subtotal</span><span class="mono">${money(sums.total)}</span></div>
          <div class="total-row"><span>Received to date</span><span class="mono">${money(receivedValue)}</span></div>
          <div class="total-row total-grand"><span>Outstanding</span><span class="mono">${money(Math.max(0, sums.total - receivedValue))}</span></div>
        </section>
      </div>
      <p class="page-foot-note">${icon('layers', 13)} Receiving writes a Movement + updates <code>stockOnHand</code>, then books the receipt on the <code>ORDERS</code> edge and moves the PO status. These are separate FLXBL calls — any partial outcome is reported above with a reference.</p>
    </div>`;

    const getLine = (sku: string): PoLine | undefined => lines.find((l) => l.product.sku === sku);
    const act = async (fn: () => Promise<void>): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        await fn();
      } finally {
        busy = false;
      }
    };

    const afterStatus = async (outcome: { ok: boolean } & Partial<Failure>): Promise<void> => {
      if (outcome.ok) {
        pageError = null;
        toast(`Status updated`, 'success');
        await load(true);
      } else {
        pageError = outcome as Failure;
        await load(true);
      }
    };

    async function handleAction(actName: string, btn: HTMLElement): Promise<void> {
      const sku = btn.dataset.sku || '';
      const line = sku ? getLine(sku) : undefined;

      if (actName === 'sent' || actName === 'draft') {
        await act(async () => {
          const outcome = await updatePoStatus(po, actName);
          if (outcome.ok) {
            pageError = null;
            toast(actName === 'sent' ? `${po.reference} marked as sent` : `${po.reference} reopened as draft`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
        return;
      }
      if (actName === 'cancel') {
        const ok = await confirmAction({
          title: `Cancel ${po.reference}?`,
          body: 'No new receipts can be posted against a cancelled order. The lines and stock ledger stay for audit — you can reopen it as a draft later.',
          confirmLabel: 'Cancel this order',
          tone: 'danger',
        });
        if (!ok) return;
        await act(async () => {
          const outcome = await updatePoStatus(po, 'cancelled');
          if (outcome.ok) {
            pageError = null;
            toast(`${po.reference} cancelled`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
        return;
      }
      if (actName === 'status') {
        const select = root.querySelector<HTMLSelectElement>('#po-status-select')!;
        const next = select.value as PurchaseOrder['status'];
        if (next === po.status) {
          toast('That is already the current status.', 'info');
          return;
        }
        if (next === 'cancelled') {
          const ok = await confirmAction({
            title: `Cancel ${po.reference}?`,
            body: 'No new receipts can be posted against a cancelled order. You can reopen it as a draft later.',
            confirmLabel: 'Cancel this order',
            tone: 'danger',
          });
          if (!ok) return;
        }
        await act(async () => {
          const outcome = await updatePoStatus(po, next);
          if (outcome.ok) {
            pageError = null;
            toast(`${po.reference} status set to ${next}`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
        return;
      }
      if (!line) return;

      if (actName === 'save-line') {
        const qtyEl = root.querySelector<HTMLInputElement>(`[data-testid="po-line-qty-${CSS.escape(sku)}"]`);
        const costEl = root.querySelector<HTMLInputElement>(`[data-testid="po-line-cost-${CSS.escape(sku)}"]`);
        if (!qtyEl || !costEl) return;
        const quantity = Number(qtyEl.value);
        const unitCost = Number(costEl.value);
        await act(async () => {
          const outcome = await updatePoLine(po, { edgeId: line.edgeId, receivedQuantity: line.receivedQuantity, product: { sku } }, { quantity, unitCost });
          if (outcome.ok) {
            pageError = null;
            toast(`${sku} line updated`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
        return;
      }
      if (actName === 'remove-line') {
        const ok = await confirmAction({
          title: `Remove ${sku} from ${po.reference}?`,
          body: 'The ORDERS edge for this line is deleted. This cannot be undone — add the product again if you change your mind.',
          confirmLabel: 'Remove this line',
          tone: 'danger',
        });
        if (!ok) return;
        await act(async () => {
          const outcome = await removePoLine(po, { edgeId: line.edgeId, receivedQuantity: line.receivedQuantity, product: { sku } });
          if (outcome.ok) {
            pageError = null;
            toast(`${sku} removed from ${po.reference}`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
        return;
      }
      if (actName === 'receive') {
        const qtyEl = root.querySelector<HTMLInputElement>(`[data-testid="po-line-receive-qty-${CSS.escape(sku)}"]`);
        const quantity = qtyEl ? Number(qtyEl.value) : NaN;
        await act(async () => {
          const outcome = await receivePoLine(po, lines, line, quantity);
          if (outcome.ok) {
            pageError = null;
            toast(`Received ${quantity} × ${sku} into stock · PO is now ${outcome.value.newStatus}`, 'success');
            await load(true);
          } else {
            pageError = outcome;
            await load(true);
          }
        });
      }
    }

    // Assign (not addEventListener): each paint replaces the handler so stale
    // closures never fire after a re-render.
    root.onclick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const btn = target?.closest<HTMLElement>('[data-po-act]');
      if (!btn) return;
      event.preventDefault();
      void handleAction(btn.dataset.poAct || '', btn);
    };
  };

  await load(false);
}
