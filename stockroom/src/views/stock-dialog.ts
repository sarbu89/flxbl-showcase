import type { Movement, Product } from '../lib/api.ts';
import { applyMovement, type Failure } from '../lib/stock.ts';
import { closeDialog, esc, failureBoxHtml, icon, money, openDialog, toast } from '../lib/ui.ts';

const KINDS: Array<{ value: Movement['kind']; label: string; hint: string }> = [
  { value: 'receipt', label: 'Receive', hint: 'Stock arrived — adds to on-hand.' },
  { value: 'issue', label: 'Issue', hint: 'Stock left the shelf — sale, contractor pickup or write-off.' },
  { value: 'adjustment', label: 'Adjust', hint: 'Enter the counted quantity — stock is set to this number.' },
  { value: 'return', label: 'Return', hint: 'Customer or job return — adds back to on-hand.' },
];

export interface StockDialogOptions {
  product: Product;
  initialKind?: Movement['kind'];
  reasonPlaceholder?: string;
  onDone?: () => void | Promise<void>;
}

/**
 * Receive / issue / adjust / return stock for one product.
 * On failure we keep the dialog open and render the seam's structured result
 * (rolled back vs. partial + reference) so the operator knows exactly what happened.
 */
export function openStockDialog({ product, initialKind = 'receipt', reasonPlaceholder, onDone }: StockDialogOptions): void {
  let kind: Movement['kind'] = initialKind;
  const dialog = openDialog(`
  <dialog class="modal" data-testid="stock-modal" aria-labelledby="stock-modal-title">
    <form id="stock-form" class="modal-card" novalidate>
      <header class="modal-head">
        <div>
          <p class="eyebrow">Stock ledger</p>
          <h2 class="modal-title" id="stock-modal-title">Move stock</h2>
        </div>
        <button type="button" class="icon-btn" data-close-dialog aria-label="Close">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">
        <div class="product-banner">
          <div class="pb-mark">${icon('box', 20)}</div>
          <div class="pb-main"><strong>${esc(product.name)}</strong><span class="mono">${esc(product.sku)}</span></div>
          <div class="pb-stock"><span class="mini-label">On hand</span><strong data-testid="sm-current">${product.stockOnHand}</strong><span class="muted">units</span></div>
        </div>
        <div id="sm-error" class="alert alert-error" data-testid="sm-error" role="alert" hidden></div>
        <fieldset class="seg-field">
          <legend class="mini-label">Movement type</legend>
          <div class="seg" role="radiogroup" aria-label="Movement type">
            ${KINDS.map((k) => `
              <label class="seg-option ${k.value === kind ? 'is-active' : ''}">
                <input type="radio" name="kind" value="${k.value}" data-testid="sm-kind-${k.value}" ${k.value === kind ? 'checked' : ''} />
                <span>${k.label}</span>
              </label>`).join('')}
          </div>
          <p class="field-hint" id="sm-kind-hint">${KINDS.find((k) => k.value === kind)?.hint}</p>
        </fieldset>
        <div class="form-grid">
          <div class="field">
            <label for="sm-quantity" id="sm-qty-label">Quantity</label>
            <input id="sm-quantity" data-testid="sm-quantity" name="quantity" type="number" inputmode="numeric" step="1" min="1" placeholder="e.g. 12" autocomplete="off" autofocus />
            <p class="field-hint" id="sm-qty-hint">Units received on this movement.</p>
          </div>
          <div class="field">
            <label for="sm-reason">Reason <span class="req">*</span></label>
            <input id="sm-reason" data-testid="sm-reason" name="reason" type="text" maxlength="120" placeholder="${esc(reasonPlaceholder ?? 'e.g. Counter sale — ticket 4821')}" autocomplete="off" />
          </div>
        </div>
        <p class="form-note">${icon('alert', 13)} FLXBL has no multi-record transaction. Stockroom writes the Movement first, then updates <code>stockOnHand</code>; if the stock update fails it rolls the movement back and tells you what was left behind.</p>
      </div>
      <footer class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-dialog data-testid="sm-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="sm-submit" data-testid="sm-submit">Record movement ${icon('arrowRight', 15)}</button>
      </footer>
    </form>
  </dialog>`);

  const form = dialog.querySelector<HTMLFormElement>('#stock-form')!;
  const errorBox = dialog.querySelector<HTMLElement>('#sm-error')!;
  const qtyInput = dialog.querySelector<HTMLInputElement>('#sm-quantity')!;
  const qtyLabel = dialog.querySelector<HTMLElement>('#sm-qty-label')!;
  const qtyHint = dialog.querySelector<HTMLElement>('#sm-qty-hint')!;
  const kindHint = dialog.querySelector<HTMLElement>('#sm-kind-hint')!;
  const reasonInput = dialog.querySelector<HTMLInputElement>('#sm-reason')!;
  const submit = dialog.querySelector<HTMLButtonElement>('#sm-submit')!;
  let busy = false;

  function selectKind(next: Movement['kind']): void {
    kind = next;
    for (const input of dialog.querySelectorAll<HTMLInputElement>('input[name="kind"]')) {
      input.checked = input.value === next;
      input.closest('.seg-option')?.classList.toggle('is-active', input.value === next);
    }
    kindHint.textContent = KINDS.find((k) => k.value === next)?.hint ?? '';
    if (next === 'adjustment') {
      qtyLabel.innerHTML = 'Counted quantity';
      qtyHint.textContent = `Units actually on the shelf. Current book stock: ${product.stockOnHand}. The movement records the difference.`;
      qtyInput.placeholder = String(product.stockOnHand);
    } else if (next === 'issue') {
      qtyLabel.innerHTML = 'Quantity to issue';
      qtyHint.textContent = `Units leaving the shelf. At most ${product.stockOnHand} available.`;
      qtyInput.placeholder = 'e.g. 4';
    } else {
      qtyLabel.innerHTML = 'Quantity received';
      qtyHint.textContent = 'Units to add to stock.';
      qtyInput.placeholder = 'e.g. 12';
    }
    errorBox.hidden = true;
  }

  for (const input of dialog.querySelectorAll<HTMLInputElement>('input[name="kind"]')) {
    input.addEventListener('change', () => selectKind(input.value as Movement['kind']));
  }
  selectKind(kind);

  function showFailure(failure: Failure): void {
    errorBox.hidden = false;
    errorBox.dataset.testid = 'sm-error';
    errorBox.innerHTML = `${icon('alert', 18)}${failureBoxHtml(failure)}`;
    errorBox.scrollIntoView({ block: 'nearest' });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    errorBox.hidden = true;
    const raw = qtyInput.value.trim();
    if (raw === '' || !Number.isFinite(Number(raw))) {
      errorBox.hidden = false;
      errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">Enter a quantity for this movement.</strong></div>`;
      qtyInput.focus();
      return;
    }
    const entered = Number(raw);
    if (!Number.isInteger(entered) || entered < 0) {
      errorBox.hidden = false;
      errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">Quantity must be a whole number (0 or more).</strong></div>`;
      qtyInput.focus();
      return;
    }
    let delta: number;
    if (kind === 'adjustment') {
      delta = entered - product.stockOnHand;
      if (delta === 0) {
        errorBox.hidden = false;
        errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">That matches the current book stock (${product.stockOnHand}). Change the count to record an adjustment.</strong></div>`;
        return;
      }
    } else {
      if (entered === 0) {
        errorBox.hidden = false;
        errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">Quantity must be at least 1.</strong></div>`;
        qtyInput.focus();
        return;
      }
      delta = kind === 'issue' ? -entered : entered;
    }
    const reason = reasonInput.value.trim();
    if (!reason) {
      errorBox.hidden = false;
      errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">Add a short reason — it becomes the ledger entry.</strong></div>`;
      reasonInput.focus();
      return;
    }
    if (product.stockOnHand + delta < 0) {
      errorBox.hidden = false;
      errorBox.innerHTML = `${icon('alert', 18)}<div class="fail-body"><strong class="fail-msg">That would take ${esc(product.sku)} below zero. You can issue at most ${product.stockOnHand} units.</strong></div>`;
      qtyInput.focus();
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Recording…';
    const outcome = await applyMovement(product, { kind, quantity: delta, reason, occurredAt: new Date().toISOString() });
    busy = false;
    submit.disabled = false;
    submit.innerHTML = `Record movement ${icon('arrowRight', 15)}`;

    if (!outcome.ok) {
      showFailure(outcome);
      return;
    }
    closeDialog();
    const effect = delta > 0 ? `+${delta}` : `${delta}`;
    toast(`${product.sku}: ${effect} units recorded · stock now ${outcome.value.newStock}`, 'success');
    await onDone?.();
  });

}

/** Confirmation dialog used for destructive actions (cancel PO, remove a line). */
export function confirmAction(opts: { title: string; body: string; confirmLabel: string; tone?: 'danger' | 'primary' }): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      closeDialog();
      resolve(value);
    };
    const dialog = openDialog(`
      <dialog class="modal modal-sm" data-testid="confirm-modal" aria-labelledby="confirm-title">
        <div class="modal-card">
          <header class="modal-head">
            <div><p class="eyebrow">Please confirm</p><h2 class="modal-title" id="confirm-title">${esc(opts.title)}</h2></div>
            <button type="button" class="icon-btn" data-confirm-cancel aria-label="Close">${icon('x', 18)}</button>
          </header>
          <div class="modal-body"><p class="confirm-body">${esc(opts.body)}</p></div>
          <footer class="modal-foot">
            <button type="button" class="btn btn-ghost" data-confirm-cancel data-testid="confirm-cancel">Keep it</button>
            <button type="button" class="btn ${opts.tone === 'danger' ? 'btn-danger' : 'btn-primary'}" data-confirm-ok data-testid="confirm-ok">${esc(opts.confirmLabel)}</button>
          </footer>
        </div>
      </dialog>`);
    dialog.addEventListener('close', () => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    });
    dialog.querySelectorAll('[data-confirm-cancel]').forEach((el) => el.addEventListener('click', () => finish(false)));
    dialog.querySelector('[data-confirm-ok]')?.addEventListener('click', () => finish(true));
  });
}
