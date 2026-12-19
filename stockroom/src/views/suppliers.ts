import { getSnapshot, isLowStock, type Snapshot, type Supplier } from '../lib/api.ts';
import { createSupplier, type Failure } from '../lib/stock.ts';
import {
  closeDialog, errorState, esc, failureBoxHtml, icon, money, openDialog, skeletonPage, toast,
} from '../lib/ui.ts';

function stars(rating: number): string {
  const rounded = Math.round(rating);
  return `<span class="stars" aria-hidden="true">${'★'.repeat(rounded)}<span class="stars-off">${'★'.repeat(Math.max(0, 5 - rounded))}</span></span>`;
}

/** Add-supplier modal. */
export function openSupplierDialog(onCreated: (supplier: Supplier) => void | Promise<void>): void {
  const dialog = openDialog(`
  <dialog class="modal" data-testid="supplier-modal" aria-labelledby="supplier-modal-title">
    <form id="supplier-form" class="modal-card" novalidate>
      <header class="modal-head">
        <div><p class="eyebrow">Network · new supplier</p><h2 class="modal-title" id="supplier-modal-title">Add a supplier</h2></div>
        <button type="button" class="icon-btn" data-close-dialog aria-label="Close">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">
        <div id="sf-error" class="alert alert-error" data-testid="sf-error" role="alert" hidden></div>
        <div class="form-grid">
          <div class="field span-2">
            <label for="sf-name">Supplier name <span class="req">*</span></label>
            <input id="sf-name" data-testid="sf-name" name="name" type="text" maxlength="80" autocomplete="off" autofocus placeholder="e.g. Ridgeline Timber & Millwork" />
          </div>
          <div class="field span-2">
            <label for="sf-email">Orders contact email <span class="req">*</span></label>
            <input id="sf-email" data-testid="sf-email" name="contactEmail" type="email" maxlength="120" autocomplete="off" placeholder="orders@supplier.example" spellcheck="false" />
          </div>
          <div class="field">
            <label for="sf-lead">Lead time (days) <span class="req">*</span></label>
            <input id="sf-lead" data-testid="sf-lead" name="leadTimeDays" type="number" min="0" step="1" inputmode="numeric" value="7" />
          </div>
          <div class="field">
            <label for="sf-rating">Reliability rating <span class="req">*</span></label>
            <input id="sf-rating" data-testid="sf-rating" name="rating" type="number" min="1" max="5" step="0.1" inputmode="decimal" value="4.0" />
            <p class="field-hint">1 to 5, decimals allowed.</p>
          </div>
          <div class="field span-2">
            <label for="sf-notes">Ordering notes</label>
            <textarea id="sf-notes" data-testid="sf-notes" name="notes" rows="2" maxlength="300" placeholder="Rep name, payment terms, delivery days…"></textarea>
          </div>
          <div class="field span-full">
            <label class="check-label"><input type="checkbox" id="sf-active" data-testid="sf-active" checked /> <span>Active — approved for new purchase orders</span></label>
          </div>
        </div>
      </div>
      <footer class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-dialog data-testid="sf-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="sf-submit" data-testid="sf-submit">Add supplier ${icon('arrowRight', 15)}</button>
      </footer>
    </form>
  </dialog>`);

  const form = dialog.querySelector<HTMLFormElement>('#supplier-form')!;
  const errorBox = dialog.querySelector<HTMLElement>('#sf-error')!;
  const submit = dialog.querySelector<HTMLButtonElement>('#sf-submit')!;
  const val = (id: string) => dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!.value;
  let busy = false;

  const showFailure = (failure: Failure): void => {
    errorBox.hidden = false;
    errorBox.innerHTML = `${icon('alert', 18)}${failureBoxHtml(failure)}`;
    errorBox.scrollIntoView({ block: 'nearest' });
  };
  const showMessage = (message: string): void => {
    errorBox.hidden = false;
    errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">${esc(message)}</strong></div>`;
    errorBox.scrollIntoView({ block: 'nearest' });
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    errorBox.hidden = true;
    const name = val('sf-name').trim();
    const contactEmail = val('sf-email').trim();
    const leadRaw = val('sf-lead').trim();
    const ratingRaw = val('sf-rating').trim();
    if (!name) {
      showMessage('Supplier name is required.');
      dialog.querySelector<HTMLInputElement>('#sf-name')!.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      showMessage('Enter a valid orders contact email (for example orders@supplier.example).');
      dialog.querySelector<HTMLInputElement>('#sf-email')!.focus();
      return;
    }
    const leadTimeDays = leadRaw === '' ? NaN : Number(leadRaw);
    const rating = ratingRaw === '' ? NaN : Number(ratingRaw);
    if (!Number.isInteger(leadTimeDays) || leadTimeDays < 0) {
      showMessage('Lead time must be a whole number of days (0 or more).');
      return;
    }
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      showMessage('Rating must be a number between 1 and 5.');
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Adding…';
    const outcome = await createSupplier({
      name, contactEmail, leadTimeDays, rating,
      active: dialog.querySelector<HTMLInputElement>('#sf-active')!.checked,
      notes: val('sf-notes'),
    });
    busy = false;
    submit.disabled = false;
    submit.innerHTML = `Add supplier ${icon('arrowRight', 15)}`;
    if (!outcome.ok) {
      showFailure(outcome);
      return;
    }
    closeDialog();
    toast(`${outcome.value.name} added to the supplier network`, 'success');
    await onCreated(outcome.value);
  });

}

export async function renderSuppliersView(root: HTMLElement): Promise<void> {
  const load = async (): Promise<void> => {
    root.innerHTML = skeletonPage('Loading suppliers');
    let snapshot: Snapshot;
    try {
      snapshot = await getSnapshot();
    } catch (err) {
      if (!root.isConnected) return;
      root.innerHTML = errorState(err);
      root.querySelector('[data-retry]')?.addEventListener('click', () => void load());
      return;
    }
    if (!root.isConnected) return;
    paint(snapshot);
  };

  const paint = (snapshot: Snapshot): void => {
    const suppliers = [...snapshot.suppliers].sort((a, b) => Number(b.active) - Number(a.active) || b.rating - a.rating || a.name.localeCompare(b.name));
    const active = suppliers.filter((s) => s.active);
    const productsBySupplier: Record<string, typeof snapshot.products> = {};
    for (const p of snapshot.products) {
      const sid = snapshot.supplierByProduct[p.id]?.id;
      if (!sid) continue;
      (productsBySupplier[sid] ??= []).push(p);
    }
    const posBySupplier: Record<string, typeof snapshot.purchaseOrders> = {};
    for (const po of snapshot.purchaseOrders) {
      const sid = snapshot.poSupplier[po.id]?.id;
      if (!sid) continue;
      (posBySupplier[sid] ??= []).push(po);
    }
    const sourcedSkus = snapshot.products.filter((p) => snapshot.supplierByProduct[p.id]).length;
    const avgLead = active.length ? active.reduce((n, s) => n + s.leadTimeDays, 0) / active.length : 0;

    root.innerHTML = `
    <div class="page" data-testid="suppliers-page">
      <header class="page-head">
        <div>
          <p class="eyebrow">Network</p>
          <h1 class="page-title">Suppliers</h1>
          <p class="page-sub">${suppliers.length} supplier${suppliers.length === 1 ? '' : 's'} · ${active.length} active · ${sourcedSkus} SKU${sourcedSkus === 1 ? '' : 's'} sourced · average lead time ${avgLead.toFixed(1)} days.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-primary" id="supplier-add" data-testid="supplier-add">${icon('plus', 16)} Add supplier</button>
        </div>
      </header>

      ${suppliers.length === 0
        ? `<div class="card"><div class="empty"><div class="empty-ico">${icon('truck', 26)}</div><h3>No suppliers yet</h3><p>Add the wholesalers and distributors you order from.</p><div class="empty-actions"><button type="button" class="btn btn-primary" id="suppliers-empty-add">${icon('plus', 15)} Add supplier</button></div></div></div>`
        : `<div class="supplier-grid">
          ${suppliers.map((s, idx) => {
            const products = (productsBySupplier[s.id] ?? []).sort((a, b) => a.name.localeCompare(b.name));
            const pos = (posBySupplier[s.id] ?? []).sort((a, b) => b.reference.localeCompare(a.reference));
            const lowCount = products.filter(isLowStock).length;
            const openCount = pos.filter((po) => ['draft', 'sent', 'partial'].includes(po.status)).length;
            const spend = pos.filter((po) => po.status !== 'cancelled').reduce((n, po) => n + (snapshot.linesByPo[po.id] ?? []).reduce((m, l) => m + l.quantity * l.unitCost, 0), 0);
            return `<article class="card supplier-card ${s.active ? '' : 'supplier-inactive'}" data-testid="supplier-card-${idx}" data-supplier-name="${esc(s.name)}">
              <div class="supplier-head">
                <div class="supplier-mark">${esc(s.name.charAt(0))}</div>
                <div class="supplier-title">
                  <h2 class="supplier-name">${esc(s.name)}</h2>
                  <span class="supplier-email mono">${esc(s.contactEmail)}</span>
                </div>
                <span class="badge ${s.active ? 'badge-active' : 'badge-inactive'}" data-testid="supplier-status-${idx}">${s.active ? 'Active' : 'Inactive'}</span>
              </div>
              <div class="supplier-stats">
                <div><span class="mini-label">Rating</span><span class="rating-line">${stars(s.rating)} <strong>${s.rating.toFixed(1)}</strong></span></div>
                <div><span class="mini-label">Lead time</span><strong>${s.leadTimeDays} days</strong></div>
                <div><span class="mini-label">SKUs</span><strong>${products.length}${lowCount ? ` <span class="low-inline">· ${lowCount} low</span>` : ''}</strong></div>
                <div><span class="mini-label">POs</span><strong>${pos.length}${openCount ? ` <span class="low-inline">· ${openCount} open</span>` : ''}</strong></div>
              </div>
              ${s.notes ? `<p class="supplier-notes">${esc(s.notes)}</p>` : ''}
              <div class="supplier-products">
                <span class="mini-label">Supplies</span>
                <div class="tag-list">${products.length ? products.map((p) => `<span class="product-tag ${isLowStock(p) ? 'is-low' : ''}" title="${esc(p.name)}">${esc(p.sku)}${isLowStock(p) ? ' · low' : ''}</span>`).join('') : '<span class="muted small">No products linked yet — assign one from Edit product.</span>'}</div>
              </div>
              <div class="supplier-foot">
                <span class="muted small">${pos.length ? `Last PO ${pos[0].reference} · ${money(spend)} lifetime` : 'No purchase orders yet'}</span>
                ${pos.length ? `<a class="text-link small" href="#/orders/${esc(pos[0].id)}">View last PO ${icon('arrowRight', 12)}</a>` : ''}
              </div>
            </article>`;
          }).join('')}
        </div>`}
      <p class="page-foot-note">${icon('layers', 13)} Supplier → Product links are <code>SUPPLIES</code> edges; Supplier → PurchaseOrder links are <code>HAS_PURCHASE_ORDER</code>. Counts here come from the same GraphQL snapshot that powers the dashboard.</p>
    </div>`;

    const openAdd = (): void => {
      openSupplierDialog(async () => {
        await load();
      });
    };
    root.querySelector('#supplier-add')?.addEventListener('click', openAdd);
    root.querySelector('#suppliers-empty-add')?.addEventListener('click', openAdd);
  };

  await load();
}
