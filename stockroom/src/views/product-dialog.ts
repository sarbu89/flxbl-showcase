import type { Product, Snapshot } from '../lib/api.ts';
import { saveProduct, type Failure, type ProductFormInput } from '../lib/stock.ts';
import { CATEGORY_LABELS, closeDialog, esc, failureBoxHtml, icon, openDialog, toast } from '../lib/ui.ts';

export interface ProductDialogOptions {
  product?: Product;
  snapshot: Snapshot;
  presetSupplierId?: string;
  onSaved: (product: Product) => void | Promise<void>;
}

/** Add or edit a product, including the v2 binCode / abcClass fields and its SUPPLIES link. */
export function openProductDialog({ product, snapshot, presetSupplierId, onSaved }: ProductDialogOptions): void {
  const existing = product;
  const currentSupplierId = existing ? snapshot.supplierByProduct[existing.id]?.id ?? '' : presetSupplierId ?? '';
  const suppliers = [...snapshot.suppliers].sort((a, b) => a.name.localeCompare(b.name));
  const categories = Object.entries(CATEGORY_LABELS);

  const dialog = openDialog(`
  <dialog class="modal modal-wide" data-testid="product-modal" aria-labelledby="product-modal-title">
    <form id="product-form" class="modal-card" novalidate>
      <header class="modal-head">
        <div>
          <p class="eyebrow">Catalogue ${existing ? '· edit SKU' : '· new SKU'}</p>
          <h2 class="modal-title" id="product-modal-title">${existing ? `Edit ${esc(existing.sku)}` : 'Add a product'}</h2>
        </div>
        <button type="button" class="icon-btn" data-close-dialog aria-label="Close">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">
        <div id="pf-error" class="alert alert-error" data-testid="pf-error" role="alert" hidden></div>
        <div class="form-grid">
          <div class="field">
            <label for="pf-sku">SKU <span class="req">*</span></label>
            <input id="pf-sku" data-testid="pf-sku" name="sku" type="text" maxlength="40" autocomplete="off" autofocus placeholder="e.g. CF-1024" value="${esc(existing?.sku ?? '')}" />
          </div>
          <div class="field span-2">
            <label for="pf-name">Product name <span class="req">*</span></label>
            <input id="pf-name" data-testid="pf-name" name="name" type="text" maxlength="120" autocomplete="off" placeholder="e.g. 3 in. Deck Screw — 1 lb Tub" value="${esc(existing?.name ?? '')}" />
          </div>
          <div class="field">
            <label for="pf-category">Category <span class="req">*</span></label>
            <select id="pf-category" data-testid="pf-category" name="category">
              ${categories.map(([value, label]) => `<option value="${esc(value)}" ${((existing?.category ?? 'tools') === value) ? 'selected' : ''}>${esc(label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pf-supplier">Supplier <span class="muted">(SUPPLIES link)</span></label>
            <select id="pf-supplier" data-testid="pf-supplier" name="supplierId">
              <option value="">No supplier</option>
              ${suppliers.map((s) => `<option value="${esc(s.id)}" ${currentSupplierId === s.id ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (inactive)'}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="pf-unitCost">Unit cost <span class="req">*</span></label>
            <div class="input-prefix"><span>$</span><input id="pf-unitCost" data-testid="pf-unitCost" name="unitCost" type="number" step="0.01" min="0" inputmode="decimal" value="${existing ? existing.unitCost : ''}" placeholder="0.00" /></div>
          </div>
          <div class="field">
            <label for="pf-unitPrice">Unit price <span class="req">*</span></label>
            <div class="input-prefix"><span>$</span><input id="pf-unitPrice" data-testid="pf-unitPrice" name="unitPrice" type="number" step="0.01" min="0" inputmode="decimal" value="${existing ? existing.unitPrice : ''}" placeholder="0.00" /></div>
          </div>
          <div class="field">
            <label for="pf-reorderPoint">Reorder point <span class="req">*</span></label>
            <input id="pf-reorderPoint" data-testid="pf-reorderPoint" name="reorderPoint" type="number" step="1" min="0" inputmode="numeric" value="${existing ? existing.reorderPoint : ''}" placeholder="e.g. 8" />
            <p class="field-hint">At or below this count the SKU joins the low-stock watchlist.</p>
          </div>
          <div class="field">
            <label for="pf-stockOnHand">Stock on hand ${existing ? '' : '<span class="req">*</span>'}</label>
            <input id="pf-stockOnHand" data-testid="pf-stockOnHand" name="stockOnHand" type="number" step="1" min="0" inputmode="numeric" value="${existing ? existing.stockOnHand : ''}" placeholder="e.g. 24" ${existing ? 'disabled aria-describedby="pf-stock-locked"' : ''} />
            ${existing ? '<p class="field-hint" id="pf-stock-locked">Locked — change stock with “Move stock” so a Movement is recorded.</p>' : '<p class="field-hint">Opening count. Later changes go through the stock ledger.</p>'}
          </div>
          <div class="field">
            <label for="pf-binCode">Bin code <span class="v2-tag" title="Added in schema v1.1">v2</span></label>
            <input id="pf-binCode" data-testid="pf-binCode" name="binCode" type="text" maxlength="24" autocomplete="off" placeholder="e.g. A1-03" value="${esc(existing?.binCode ?? '')}" />
          </div>
          <div class="field">
            <label for="pf-abcClass">ABC class <span class="v2-tag" title="Added in schema v1.1">v2</span></label>
            <select id="pf-abcClass" data-testid="pf-abcClass" name="abcClass">
              <option value="" ${!existing?.abcClass ? 'selected' : ''}>Not classified</option>
              ${(['A', 'B', 'C'] as const).map((c) => `<option value="${c}" ${existing?.abcClass === c ? 'selected' : ''}>${c} — ${c === 'A' ? 'fast mover' : c === 'B' ? 'steady' : 'slow'}</option>`).join('')}
            </select>
          </div>
          <div class="field span-full">
            <label class="check-label"><input type="checkbox" id="pf-active" data-testid="pf-active" name="active" ${existing ? (existing.active ? 'checked' : '') : 'checked'} /> <span>Active — stocked, reorderable and counted in low-stock</span></label>
          </div>
        </div>
        <p class="form-note">${icon('layers', 13)} <strong>Bin code</strong> and <strong>ABC class</strong> were added to the Product entity in schema v1.1 (a non-breaking migration). Products created before the migration keep every v1 field and were backfilled by <code>seed.mjs</code>.</p>
      </div>
      <footer class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-dialog data-testid="pf-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="pf-submit" data-testid="pf-submit">${existing ? 'Save changes' : 'Add product'} ${icon('arrowRight', 15)}</button>
      </footer>
    </form>
  </dialog>`);

  const form = dialog.querySelector<HTMLFormElement>('#product-form')!;
  const errorBox = dialog.querySelector<HTMLElement>('#pf-error')!;
  const submit = dialog.querySelector<HTMLButtonElement>('#pf-submit')!;
  const val = (id: string) => dialog.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!.value;
  const numOrNaN = (id: string) => {
    const raw = val(id).trim();
    return raw === '' ? NaN : Number(raw);
  };
  let busy = false;

  const showFailure = (failure: Failure) => {
    errorBox.hidden = false;
    errorBox.innerHTML = `${icon('alert', 18)}${failureBoxHtml(failure)}`;
    errorBox.scrollIntoView({ block: 'nearest' });
  };
  const showMessage = (message: string) => {
    errorBox.hidden = false;
    errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">${esc(message)}</strong></div>`;
    errorBox.scrollIntoView({ block: 'nearest' });
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    errorBox.hidden = true;

    const sku = val('pf-sku').trim();
    const name = val('pf-name').trim();
    if (!sku) {
      showMessage('SKU is required.');
      dialog.querySelector<HTMLInputElement>('#pf-sku')!.focus();
      return;
    }
    if (!name) {
      showMessage('Product name is required.');
      dialog.querySelector<HTMLInputElement>('#pf-name')!.focus();
      return;
    }
    const clash = snapshot.products.find((p) => p.id !== existing?.id && p.sku.toLowerCase() === sku.toLowerCase());
    if (clash) {
      showMessage(`${sku} is already used by “${clash.name}” in this workspace. SKUs must be unique.`);
      dialog.querySelector<HTMLInputElement>('#pf-sku')!.focus();
      return;
    }
    const unitCost = numOrNaN('pf-unitCost');
    const unitPrice = numOrNaN('pf-unitPrice');
    const reorderPoint = numOrNaN('pf-reorderPoint');
    const stockOnHand = existing ? existing.stockOnHand : numOrNaN('pf-stockOnHand');
    if (Number.isNaN(unitCost) || Number.isNaN(unitPrice) || Number.isNaN(reorderPoint) || Number.isNaN(stockOnHand)) {
      showMessage('Fill in unit cost, unit price, reorder point and stock on hand as numbers.');
      return;
    }

    const input: ProductFormInput = {
      sku,
      name,
      category: val('pf-category') as Product['category'],
      unitCost,
      unitPrice,
      reorderPoint,
      stockOnHand,
      active: dialog.querySelector<HTMLInputElement>('#pf-active')!.checked,
      binCode: val('pf-binCode'),
      abcClass: val('pf-abcClass') as ProductFormInput['abcClass'],
      supplierId: val('pf-supplier'),
    };

    busy = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Saving…';
    const outcome = await saveProduct(input, existing, currentSupplierId || undefined);

    if (!outcome.ok) {
      busy = false;
      submit.disabled = false;
      submit.innerHTML = `${existing ? 'Save changes' : 'Add product'} ${icon('arrowRight', 15)}`;
      showFailure(outcome);
      return;
    }
    // Keep the modal (and its busy state) up until the caller's post-save refresh has
    // settled: onSaved clears the search box and reloads the list, so closing first let
    // that reset race a user (or E2E) already typing the next search in the directory.
    await onSaved(outcome.value);
    busy = false;
    submit.disabled = false;
    submit.innerHTML = `${existing ? 'Save changes' : 'Add product'} ${icon('arrowRight', 15)}`;
    closeDialog();
    toast(existing ? `Saved ${outcome.value.sku}` : `${outcome.value.sku} added to the catalogue`, 'success');
  });

}
