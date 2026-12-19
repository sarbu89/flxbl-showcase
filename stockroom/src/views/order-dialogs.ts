import type { PurchaseOrder, Snapshot } from '../lib/api.ts';
import { createPurchaseOrder, type Failure } from '../lib/stock.ts';
import { addDays, closeDialog, esc, failureBoxHtml, icon, money, openDialog, toast } from '../lib/ui.ts';

/** Suggest the next PO reference from the workspace's existing references. */
export function nextPoReference(snapshot: Snapshot): string {
  const year = new Date().getFullYear();
  let max = 0;
  for (const po of snapshot.purchaseOrders) {
    const m = /^PO-\d{4}-(\d+)$/.exec(po.reference);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  let candidate = `PO-${year}-${String(n).padStart(4, '0')}`;
  while (snapshot.purchaseOrders.some((po) => po.reference.toLowerCase() === candidate.toLowerCase())) {
    n += 1;
    candidate = `PO-${year}-${String(n).padStart(4, '0')}`;
  }
  return candidate;
}

interface LineRowState { el: HTMLDivElement }

/** Create a draft PO with line items (one ORDERS edge per line) and a supplier link. */
export function openCreatePoDialog(snapshot: Snapshot, onCreated: (po: PurchaseOrder) => void | Promise<void>): void {
  const products = snapshot.products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name));
  const suppliers = [...snapshot.suppliers].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const productById = new Map(products.map((p) => [p.id, p]));
  const supplierIdOfProduct = (id: string): string => snapshot.supplierByProduct[id]?.id ?? '';

  const dialog = openDialog(`
  <dialog class="modal modal-wide" data-testid="po-create-modal" aria-labelledby="poc-title">
    <form id="po-create-form" class="modal-card" novalidate>
      <header class="modal-head">
        <div><p class="eyebrow">Purchasing · new order</p><h2 class="modal-title" id="poc-title">New purchase order</h2></div>
        <button type="button" class="icon-btn" data-close-dialog aria-label="Close">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">
        <div id="poc-error" class="alert alert-error" data-testid="poc-error" role="alert" hidden></div>
        <div class="form-grid">
          <div class="field">
            <label for="poc-supplier">Supplier <span class="req">*</span></label>
            <select id="poc-supplier" data-testid="poc-supplier" name="supplierId" autofocus>
              <option value="">Choose a supplier…</option>
              ${suppliers.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.active ? '' : ' (inactive)'}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="poc-reference">Reference <span class="req">*</span></label>
            <input id="poc-reference" data-testid="poc-reference" name="reference" type="text" maxlength="40" autocomplete="off" value="${esc(nextPoReference(snapshot))}" />
          </div>
          <div class="field">
            <label for="poc-expected">Expected delivery <span class="req">*</span></label>
            <input id="poc-expected" data-testid="poc-expected" name="expectedAt" type="date" value="${addDays(9)}" />
          </div>
          <div class="field span-2">
            <label for="poc-notes">Notes</label>
            <textarea id="poc-notes" data-testid="poc-notes" name="notes" rows="2" maxlength="280" placeholder="Delivery instructions, rep name, payment terms…"></textarea>
          </div>
        </div>

        <div class="lines-head">
          <div><p class="mini-label">Line items</p><p class="field-hint">Each line becomes an <code>ORDERS</code> edge with <code>quantity</code>, <code>unitCost</code> and <code>receivedQuantity</code>.</p></div>
          <button type="button" class="btn btn-sm btn-secondary" id="poc-add-line" data-testid="poc-add-line">${icon('plus', 14)} Add line</button>
        </div>
        <div id="poc-lines" class="poc-lines" data-testid="poc-lines"></div>
        <div class="poc-total-row"><span class="muted">Order total</span><strong id="poc-total" data-testid="poc-total">$0.00</strong></div>
        <p class="form-note">${icon('orders', 13)} The PO is created as a <strong>draft</strong> — no stock moves until you receive a line. If a line fails to save, Stockroom removes the draft again and reports the outcome.</p>
      </div>
      <footer class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-dialog data-testid="poc-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="poc-submit" data-testid="poc-submit">Create draft PO ${icon('arrowRight', 15)}</button>
      </footer>
    </form>
  </dialog>`);

  const form = dialog.querySelector<HTMLFormElement>('#po-create-form')!;
  const errorBox = dialog.querySelector<HTMLElement>('#poc-error')!;
  const supplierSelect = dialog.querySelector<HTMLSelectElement>('#poc-supplier')!;
  const referenceInput = dialog.querySelector<HTMLInputElement>('#poc-reference')!;
  const expectedInput = dialog.querySelector<HTMLInputElement>('#poc-expected')!;
  const notesInput = dialog.querySelector<HTMLTextAreaElement>('#poc-notes')!;
  const linesEl = dialog.querySelector<HTMLElement>('#poc-lines')!;
  const totalEl = dialog.querySelector<HTMLElement>('#poc-total')!;
  const addLineBtn = dialog.querySelector<HTMLButtonElement>('#poc-add-line')!;
  const submit = dialog.querySelector<HTMLButtonElement>('#poc-submit')!;
  const rows: LineRowState[] = [];
  let lineCounter = 0;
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

  const chosenProductIds = (): Set<string> => new Set(rows.map((r) => r.el.querySelector<HTMLSelectElement>('[data-poc="product"]')!.value).filter(Boolean));

  function defaultProductForSupplier(supplierId: string): string {
    const chosen = chosenProductIds();
    const preferred = products.filter((p) => supplierIdOfProduct(p.id) === supplierId && !chosen.has(p.id));
    if (preferred.length) return preferred[0].id;
    const any = products.find((p) => !chosen.has(p.id));
    return any?.id ?? '';
  }

  function productOptions(supplierId: string, selectedId: string): string {
    if (products.length === 0) return `<option value="">No active products</option>`;
    const inSupplier = products.filter((p) => supplierId && supplierIdOfProduct(p.id) === supplierId);
    const others = products.filter((p) => !(supplierId && supplierIdOfProduct(p.id) === supplierId));
    const opt = (p: { id: string; sku: string; name: string }) => `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.sku)} — ${esc(p.name)}</option>`;
    if (supplierId && inSupplier.length) {
      return `${inSupplier.map(opt).join('')}${others.length ? `<optgroup label="Other products">${others.map(opt).join('')}</optgroup>` : ''}`;
    }
    return others.map(opt).join('');
  }

  function recalc(): void {
    let total = 0;
    for (const row of rows) {
      const qty = Number(row.el.querySelector<HTMLInputElement>('[data-poc="qty"]')!.value) || 0;
      const cost = Number(row.el.querySelector<HTMLInputElement>('[data-poc="cost"]')!.value) || 0;
      const lineTotal = qty * cost;
      total += lineTotal;
      row.el.querySelector<HTMLElement>('[data-poc="total"]')!.textContent = money(lineTotal);
    }
    totalEl.textContent = money(total);
  }

  function wireRow(row: LineRowState): void {
    const select = row.el.querySelector<HTMLSelectElement>('[data-poc="product"]')!;
    const qty = row.el.querySelector<HTMLInputElement>('[data-poc="qty"]')!;
    const cost = row.el.querySelector<HTMLInputElement>('[data-poc="cost"]')!;
    const remove = row.el.querySelector<HTMLButtonElement>('[data-poc="remove"]')!;
    select.addEventListener('change', () => {
      const p = productById.get(select.value);
      if (p) cost.value = String(p.unitCost);
      recalc();
    });
    qty.addEventListener('input', recalc);
    cost.addEventListener('input', recalc);
    remove.addEventListener('click', () => {
      if (rows.length <= 1) {
        showMessage('A purchase order needs at least one line. Use Cancel to abandon this draft.');
        return;
      }
      row.el.remove();
      const idx = rows.indexOf(row);
      if (idx >= 0) rows.splice(idx, 1);
      recalc();
    });
  }

  function addRow(selectedId?: string): void {
    lineCounter += 1;
    const supplierId = supplierSelect.value;
    const productId = selectedId ?? defaultProductForSupplier(supplierId);
    const product = productById.get(productId);
    const el = document.createElement('div');
    el.className = 'poc-line';
    el.dataset.testid = 'poc-line';
    el.innerHTML = `
      <div class="poc-field poc-product">
        <label class="mini-label" for="poc-product-${lineCounter}">Product</label>
        <select id="poc-product-${lineCounter}" data-poc="product" data-testid="poc-line-product" aria-label="Product for line ${lineCounter}">${productOptions(supplierId, productId)}</select>
      </div>
      <div class="poc-field poc-num">
        <label class="mini-label" for="poc-qty-${lineCounter}">Qty</label>
        <input id="poc-qty-${lineCounter}" data-poc="qty" data-testid="poc-line-qty" type="number" min="1" step="1" inputmode="numeric" value="10" aria-label="Quantity for line ${lineCounter}" />
      </div>
      <div class="poc-field poc-num">
        <label class="mini-label" for="poc-cost-${lineCounter}">Unit cost $</label>
        <input id="poc-cost-${lineCounter}" data-poc="cost" data-testid="poc-line-cost" type="number" min="0" step="0.01" inputmode="decimal" value="${product ? product.unitCost : 0}" aria-label="Unit cost for line ${lineCounter}" />
      </div>
      <div class="poc-field poc-line-total"><span class="mini-label">Line total</span><strong data-poc="total">$0.00</strong></div>
      <button type="button" class="icon-btn poc-remove" data-poc="remove" data-testid="poc-line-remove" aria-label="Remove line ${lineCounter}">${icon('trash', 16)}</button>`;
    linesEl.appendChild(el);
    const row: LineRowState = { el };
    rows.push(row);
    wireRow(row);
    recalc();
  }

  supplierSelect.addEventListener('change', () => {
    const supplierId = supplierSelect.value;
    for (const row of rows) {
      const select = row.el.querySelector<HTMLSelectElement>('[data-poc="product"]')!;
      const currentSupplier = supplierIdOfProduct(select.value);
      if (!supplierId || currentSupplier === supplierId || !currentSupplier) {
        select.innerHTML = productOptions(supplierId, select.value);
      } else {
        const chosen = new Set(rows.map((r) => r.el.querySelector<HTMLSelectElement>('[data-poc="product"]')!.value));
        chosen.delete(select.value);
        const replacement = products.find((p) => supplierIdOfProduct(p.id) === supplierId && !chosen.has(p.id));
        const nextId = replacement?.id ?? select.value;
        select.innerHTML = productOptions(supplierId, nextId);
        const p = productById.get(nextId);
        if (p) row.el.querySelector<HTMLInputElement>('[data-poc="cost"]')!.value = String(p.unitCost);
      }
    }
    recalc();
  });
  addLineBtn.addEventListener('click', () => {
    if (rows.length >= 12) {
      showMessage('That is a lot of lines for a hand-keyed PO — split it into two orders (12 lines max here).');
      return;
    }
    addRow();
  });

  addRow();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    errorBox.hidden = true;
    const supplierId = supplierSelect.value;
    const reference = referenceInput.value.trim();
    const expectedAt = expectedInput.value;
    if (!supplierId) {
      showMessage('Choose the supplier this order is going to.');
      supplierSelect.focus();
      return;
    }
    if (!reference) {
      showMessage('Give this purchase order a reference.');
      referenceInput.focus();
      return;
    }
    if (snapshot.purchaseOrders.some((po) => po.reference.toLowerCase() === reference.toLowerCase())) {
      showMessage(`Reference ${reference} is already used in this workspace. Try ${nextPoReference(snapshot)}.`);
      referenceInput.focus();
      return;
    }
    if (!expectedAt || Number.isNaN(new Date(expectedAt).getTime())) {
      showMessage('Choose an expected delivery date.');
      expectedInput.focus();
      return;
    }
    if (rows.length === 0) {
      showMessage('Add at least one product line.');
      return;
    }
    const seen = new Set<string>();
    const lines: Array<{ productId: string; quantity: number; unitCost: number }> = [];
    for (let i = 0; i < rows.length; i++) {
      const el = rows[i].el;
      const productId = el.querySelector<HTMLSelectElement>('[data-poc="product"]')!.value;
      const qtyRaw = el.querySelector<HTMLInputElement>('[data-poc="qty"]')!.value.trim();
      const costRaw = el.querySelector<HTMLInputElement>('[data-poc="cost"]')!.value.trim();
      const quantity = Number(qtyRaw);
      const unitCost = Number(costRaw);
      if (!productId) {
        showMessage(`Line ${i + 1} needs a product.`);
        return;
      }
      if (seen.has(productId)) {
        showMessage('The same product appears on two lines. ORDERS has one edge per product per PO — combine them into one line or remove the duplicate.');
        return;
      }
      seen.add(productId);
      if (!Number.isInteger(quantity) || quantity < 1) {
        showMessage(`Line ${i + 1}: quantity must be a whole number of at least 1.`);
        return;
      }
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        showMessage(`Line ${i + 1}: unit cost must be zero or more.`);
        return;
      }
      lines.push({ productId, quantity, unitCost });
    }

    busy = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Creating draft…';
    const outcome = await createPurchaseOrder({
      supplierId, reference, expectedAt: new Date(`${expectedAt}T12:00:00`).toISOString(),
      notes: notesInput.value, lines,
    });
    busy = false;
    submit.disabled = false;
    submit.innerHTML = `Create draft PO ${icon('arrowRight', 15)}`;
    if (!outcome.ok) {
      showFailure(outcome);
      return;
    }
    closeDialog();
    toast(`Draft ${outcome.value.reference} created — ${lines.length} line${lines.length === 1 ? '' : 's'}`, 'success');
    await onCreated(outcome.value);
  });

}
