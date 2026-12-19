/**
 * Stockroom write seams.
 *
 * FLXBL's Dynamic REST has no multi-record transaction endpoint. Every workflow
 * that touches more than one record (a movement + stockOnHand, a PO + its
 * supplier link + ORDERS edges, a PO receipt + edge + status) is therefore an
 * explicit saga in this file:
 *
 *   1. perform the steps in a deliberate order (ledger first, then stock);
 *   2. if a later step fails, attempt a compensating rollback;
 *   3. report precisely what happened — `partial` / `ref` tell the operator
 *      what was left behind and what to reconcile.
 *
 * The UI renders these outcomes verbatim (see views/modals), and
 * tests/stockroom.spec.ts forces the stock PATCH to fail to prove the rollback
 * path end-to-end. README → "The non-transactional seam" explains the design.
 */
import type { Movement, Product, PurchaseOrder, Supplier } from './api.ts';
import { getDb, invalidateSnapshot } from './api.ts';
import { errorMessage } from './ui.ts';

export interface Failure {
  ok: false;
  message: string;
  detail?: string;
  /** true when a step succeeded that could not be compensated — operator action needed */
  partial?: boolean;
  /** true when the compensating rollback fully succeeded — nothing was left behind */
  rollbackOk?: boolean;
  /** id/reference to quote when something was left behind */
  ref?: string;
}

export type Outcome<T = undefined> = { ok: true; value: T } | Failure;

function fail(message: string, extra: Partial<Failure> = {}): Failure {
  return { ok: false, message, ...extra };
}

// ── Stock movements ─────────────────────────────────────────────────────────

export interface MovementInput {
  kind: Movement['kind'];
  /** Signed change to stockOnHand: receipts/returns positive, issues negative, adjustments signed. */
  quantity: number;
  reason: string;
  occurredAt: string;
}

export interface MovementApplied {
  movement: Movement;
  newStock: number;
}

/**
 * Receive / issue / adjust / return stock.
 *
 * Order of operations: Movement → HAS_MOVEMENT edge → Product.stockOnHand.
 * If the stock PATCH fails we compensate by deleting the edge and the movement,
 * so the ledger and stock stay aligned. If compensation itself fails we leave
 * the movement in place and say so (`partial: true`, `ref: <movementId>`).
 */
export async function applyMovement(product: Product, input: MovementInput): Promise<Outcome<MovementApplied>> {
  const db = getDb();
  if (!Number.isFinite(input.quantity) || input.quantity === 0) {
    return fail('Enter a quantity that changes stock.');
  }
  if (!Number.isInteger(input.quantity)) return fail('Quantity must be a whole number of units.');
  const reason = input.reason.trim();
  if (!reason) return fail('Add a short reason — it becomes the ledger entry.');
  const newStock = product.stockOnHand + input.quantity;
  if (newStock < 0) {
    return fail(`That would take ${product.sku} to ${newStock} units. You cannot issue more than is on hand (${product.stockOnHand}).`);
  }

  // Step 1 — write the ledger entry.
  let movement: Movement;
  try {
    movement = await db.movements.create({
      kind: input.kind, quantity: input.quantity, reason, occurredAt: input.occurredAt,
    });
  } catch (e) {
    return fail(`Could not record the stock movement — nothing was changed. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }

  // Step 2 — attach it to the product.
  try {
    await db.products.relationships(product.id).hasMovement.create(movement.id);
  } catch (e) {
    let rollbackOk = false;
    try {
      await db.movements.delete(movement.id);
      rollbackOk = true;
    } catch {
      /* leave it for the operator */
    }
    invalidateSnapshot();
    return fail(
      rollbackOk
        ? `The movement could not be attached to ${product.sku}, so it was rolled back. Stock is unchanged.`
        : `Partial failure: movement ${movement.id} was created but is not attached to ${product.sku}. Stock is unchanged — quote this id to reconcile.`,
      { rollbackOk, partial: !rollbackOk, ref: rollbackOk ? undefined : movement.id, detail: errorMessage(e) },
    );
  }

  // Step 3 — apply the change to stockOnHand.
  try {
    await db.products.update(product.id, { stockOnHand: newStock });
  } catch (e) {
    let rollbackOk = false;
    try {
      await db.products.relationships(product.id).hasMovement.delete(movement.id);
      await db.movements.delete(movement.id);
      rollbackOk = true;
    } catch {
      /* compensation failed — keep the movement reference visible to the user */
    }
    invalidateSnapshot();
    return fail(
      rollbackOk
        ? `Stock update failed. The pending movement was rolled back — ${product.sku} is unchanged at ${product.stockOnHand}.`
        : `Partial failure: movement ${movement.id} was recorded but ${product.sku} still shows ${product.stockOnHand}. Quote the reference to reconcile.`,
      { rollbackOk, partial: !rollbackOk, ref: rollbackOk ? undefined : movement.id, detail: errorMessage(e) },
    );
  }

  invalidateSnapshot();
  return { ok: true, value: { movement, newStock } };
}

// ── Purchase orders ─────────────────────────────────────────────────────────

export interface NewPoLine {
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface NewPoInput {
  supplierId: string;
  reference: string;
  expectedAt: string;
  notes?: string;
  lines: NewPoLine[];
}

async function rollbackPo(po: PurchaseOrder, supplierId: string, createdProductIds: string[]): Promise<boolean> {
  const db = getDb();
  let clean = true;
  for (const productId of createdProductIds) {
    try {
      await db.relationships('PurchaseOrder', po.id).delete('ORDERS', productId);
    } catch {
      clean = false;
    }
  }
  try {
    await db.relationships('Supplier', supplierId).delete('HAS_PURCHASE_ORDER', po.id);
  } catch {
    clean = false;
  }
  try {
    await db.purchaseOrders.delete(po.id);
  } catch {
    clean = false;
  }
  return clean;
}

/**
 * Create a draft PO with its supplier link and ORDERS line edges.
 * If a line edge fails, the PO, its supplier link and any lines already added
 * are deleted again (best effort) and the outcome says whether that worked.
 */
export async function createPurchaseOrder(input: NewPoInput): Promise<Outcome<PurchaseOrder>> {
  const db = getDb();
  if (!input.supplierId) return fail('Choose a supplier for this purchase order.');
  if (!input.reference.trim()) return fail('A purchase order reference is required.');
  if (!input.expectedAt) return fail('Choose an expected delivery date.');
  if (input.lines.length === 0) return fail('Add at least one product line.');
  for (const line of input.lines) {
    if (!line.productId) return fail('Every line needs a product.');
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) return fail('Line quantities must be whole numbers above zero.');
    if (!Number.isFinite(line.unitCost) || line.unitCost < 0) return fail('Line unit costs must be zero or more.');
  }
  const reference = input.reference.trim();

  let po: PurchaseOrder;
  try {
    po = await db.purchaseOrders.create({
      reference, status: 'draft', expectedAt: new Date(input.expectedAt).toISOString(),
      notes: input.notes?.trim() || undefined,
    });
  } catch (e) {
    return fail(`Could not create the purchase order — nothing was saved. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }

  // Supplier link
  try {
    await db.relationships('Supplier', input.supplierId).create('HAS_PURCHASE_ORDER', po.id);
  } catch (e) {
    let rolledBack = false;
    try {
      await db.purchaseOrders.delete(po.id);
      rolledBack = true;
    } catch {
      /* leave for operator */
    }
    invalidateSnapshot();
    return fail(
      rolledBack
        ? `The PO could not be linked to its supplier, so the draft was rolled back. Nothing was saved.`
        : `Partial failure: draft PO ${reference} (${po.id}) was created but has no supplier link. Delete or link it before using it.`,
      { rollbackOk: rolledBack, partial: !rolledBack, ref: rolledBack ? undefined : reference, detail: errorMessage(e) },
    );
  }

  // ORDERS line edges
  const created: string[] = [];
  for (const line of input.lines) {
    try {
      await db.relationships('PurchaseOrder', po.id).create('ORDERS', line.productId, {
        quantity: line.quantity, unitCost: line.unitCost, receivedQuantity: 0,
      });
      created.push(line.productId);
    } catch (e) {
      const rolledBack = await rollbackPo(po, input.supplierId, created);
      invalidateSnapshot();
      return fail(
        rolledBack
          ? `A line could not be added to ${reference}. The draft PO was rolled back — nothing was saved.`
          : `Partial failure: ${reference} (${po.id}) exists but one or more lines are missing. Check it in Purchase orders before retrying.`,
        { rollbackOk: rolledBack, partial: !rolledBack, ref: rolledBack ? undefined : reference, detail: errorMessage(e) },
      );
    }
  }
  invalidateSnapshot();
  return { ok: true, value: po };
}

/** Update a line's ordered quantity / agreed unit cost. */
export async function updatePoLine(
  po: PurchaseOrder,
  line: { edgeId: string; receivedQuantity: number; product: { sku: string } },
  next: { quantity: number; unitCost: number },
): Promise<Outcome> {
  const db = getDb();
  if (!Number.isInteger(next.quantity) || next.quantity < 1) return fail('Ordered quantity must be a whole number of at least 1.');
  if (next.quantity < line.receivedQuantity) {
    return fail(`Quantity cannot be lower than the ${line.receivedQuantity} already received on ${line.product.sku}.`);
  }
  if (!Number.isFinite(next.unitCost) || next.unitCost < 0) return fail('Unit cost must be zero or more.');
  try {
    await db.purchaseOrders.relationships(po.id).orders.updateById(line.edgeId, { quantity: next.quantity, unitCost: next.unitCost });
  } catch (e) {
    return fail(`Could not update the line — it is unchanged. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }
  invalidateSnapshot();
  return { ok: true, value: undefined };
}

/** Remove a line that has no receipts against it. */
export async function removePoLine(
  po: PurchaseOrder,
  line: { edgeId: string; receivedQuantity: number; product: { sku: string } },
): Promise<Outcome> {
  const db = getDb();
  if (line.receivedQuantity > 0) {
    return fail(`${line.product.sku} already has receipts against it — that line cannot be removed.`);
  }
  try {
    await db.purchaseOrders.relationships(po.id).orders.deleteById(line.edgeId);
  } catch (e) {
    return fail(`Could not remove the line — it is unchanged. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }
  invalidateSnapshot();
  return { ok: true, value: undefined };
}

/** Manual PO status override (the UI confirms destructive transitions). */
export async function updatePoStatus(po: PurchaseOrder, status: PurchaseOrder['status']): Promise<Outcome> {
  if (status === po.status) return { ok: true, value: undefined };
  try {
    await getDb().purchaseOrders.update(po.id, { status });
  } catch (e) {
    return fail(`Could not update the PO status — it is unchanged. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }
  invalidateSnapshot();
  return { ok: true, value: undefined };
}

/**
 * Receive part or all of a PO line.
 *
 * Seam: the physical receipt is applied first (Movement → edge → stockOnHand via
 * applyMovement). Only then is the ORDERS edge's receivedQuantity and the PO
 * status updated. If that second half fails, stock has already moved: we do NOT
 * try to un-receive physical goods. The failure is reported as partial with the
 * movement id so the operator can refresh and correct the PO line by hand.
 */
export async function receivePoLine(
  po: PurchaseOrder,
  allLines: Array<{ edgeId: string; quantity: number; receivedQuantity: number; product: { id: string; sku: string } }>,
  line: { edgeId: string; quantity: number; receivedQuantity: number; product: Product },
  quantity: number,
): Promise<Outcome<{ movementId: string; newStatus: PurchaseOrder['status'] }>> {
  const db = getDb();
  const remaining = line.quantity - line.receivedQuantity;
  if (!Number.isInteger(quantity) || quantity <= 0) return fail('Enter a whole number of units to receive.');
  if (remaining <= 0) return fail(`${line.product.sku} is already fully received on this order.`);
  if (quantity > remaining) return fail(`Only ${remaining} unit${remaining === 1 ? '' : 's'} remain on ${line.product.sku}.`);

  const applied = await applyMovement(line.product, {
    kind: 'receipt',
    quantity,
    reason: `PO-${po.reference} · receipt for ${line.product.sku}`,
    occurredAt: new Date().toISOString(),
  });
  if (!applied.ok) {
    return fail(`Receipt not recorded — nothing changed. ${applied.message}`, { detail: applied.detail, rollbackOk: applied.rollbackOk, partial: applied.partial, ref: applied.ref });
  }
  const movementId = applied.value.movement.id;

  // Second half — book the receipt against the PO line.
  const newReceived = line.receivedQuantity + quantity;
  try {
    await db.purchaseOrders.relationships(po.id).orders.updateById(line.edgeId, { receivedQuantity: newReceived });
  } catch (e) {
    invalidateSnapshot();
    return fail(
      `Stock moved: ${quantity} × ${line.product.sku} was received and stock is now ${applied.value.newStock}. But the PO line could not be updated (${errorMessage(e)}). Refresh — the PO under-counts this receipt; correct the line before receiving again.`,
      { partial: true, ref: movementId, detail: errorMessage(e) },
    );
  }

  // Derive the new PO status from all lines (using the freshly updated line value).
  const updated = allLines.map((l) => (l.edgeId === line.edgeId ? { ...l, receivedQuantity: newReceived } : l));
  const allReceived = updated.every((l) => l.receivedQuantity >= l.quantity);
  const anyReceived = updated.some((l) => l.receivedQuantity > 0);
  const newStatus: PurchaseOrder['status'] = allReceived ? 'received' : anyReceived ? 'partial' : 'sent';
  if (newStatus !== po.status) {
    try {
      await db.purchaseOrders.update(po.id, { status: newStatus });
    } catch (e) {
      invalidateSnapshot();
      return fail(
        `Stock moved: ${quantity} × ${line.product.sku} was received and the line is marked received. The PO status could not be moved to "${newStatus}" (${errorMessage(e)}). Refresh and set the status from the PO detail page.`,
        { partial: true, ref: movementId, detail: errorMessage(e) },
      );
    }
  }
  invalidateSnapshot();
  return { ok: true, value: { movementId, newStatus } };
}

// ── Product + supplier link ─────────────────────────────────────────────────

export interface ProductFormInput {
  sku: string;
  name: string;
  category: Product['category'];
  unitCost: number;
  unitPrice: number;
  reorderPoint: number;
  stockOnHand: number;
  active: boolean;
  binCode: string;
  abcClass: '' | 'A' | 'B' | 'C';
  supplierId: string;
}

function productWritePayload(input: ProductFormInput) {
  return {
    sku: input.sku.trim(),
    name: input.name.trim(),
    category: input.category,
    unitCost: input.unitCost,
    unitPrice: input.unitPrice,
    reorderPoint: input.reorderPoint,
    stockOnHand: input.stockOnHand,
    active: input.active,
    binCode: input.binCode.trim(),
    ...(input.abcClass ? { abcClass: input.abcClass } : {}),
  };
}

/**
 * Create or edit a product and keep its SUPPLIES link in sync.
 * (FLXBL has no nested "create product with supplier" call — the relationship is
 * a separate write, so both paths include a compensating cleanup or a clear
 * "details saved, link not updated" message.)
 */
export async function saveProduct(input: ProductFormInput, existing?: Product, currentSupplierId?: string): Promise<Outcome<Product>> {
  const db = getDb();
  if (!input.sku.trim()) return fail('SKU is required.');
  if (!input.name.trim()) return fail('Product name is required.');
  if (!Number.isFinite(input.unitCost) || input.unitCost < 0) return fail('Unit cost must be zero or more.');
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) return fail('Unit price must be zero or more.');
  if (!Number.isInteger(input.reorderPoint) || input.reorderPoint < 0) return fail('Reorder point must be a whole number of zero or more.');
  if (existing && (!Number.isInteger(input.stockOnHand) || input.stockOnHand < 0)) return fail('On-hand stock must be a whole number of zero or more.');
  const payload = productWritePayload(input);

  if (!existing) {
    if (!Number.isInteger(input.stockOnHand) || input.stockOnHand < 0) return fail('On-hand stock must be a whole number of zero or more.');
    let product: Product;
    try {
      product = await db.products.create(payload);
    } catch (e) {
      return fail(`Could not create the product — nothing was saved. ${errorMessage(e)}`, { detail: errorMessage(e) });
    }
    if (input.supplierId) {
      try {
        await db.relationships('Supplier', input.supplierId).create('SUPPLIES', product.id);
      } catch (e) {
        let rolledBack = false;
        try {
          await db.products.delete(product.id);
          rolledBack = true;
        } catch {
          /* leave it */
        }
        invalidateSnapshot();
        return fail(
          rolledBack
            ? 'The supplier link could not be created, so the new product was rolled back. Nothing was saved.'
            : `Partial failure: product ${payload.sku} (${product.id}) exists without a supplier link. Link it from Edit product.`,
          { rollbackOk: rolledBack, partial: !rolledBack, ref: rolledBack ? undefined : product.id, detail: errorMessage(e) },
        );
      }
    }
    invalidateSnapshot();
    return { ok: true, value: product };
  }

  // Edit path — product fields first.
  let updated: Product;
  try {
    updated = await db.products.update(existing.id, payload);
  } catch (e) {
    return fail(`Could not save the product — no changes were made. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }

  // Then reconcile the SUPPLIES edge if the supplier picker changed.
  const wanted = input.supplierId || '';
  const current = currentSupplierId || '';
  if (wanted !== current) {
    try {
      if (current) {
        await db.relationships('Supplier', current).delete('SUPPLIES', existing.id);
      }
      if (wanted) {
        await db.relationships('Supplier', wanted).create('SUPPLIES', existing.id);
      }
    } catch (e) {
      invalidateSnapshot();
      return fail(
        'Product details were saved, but the supplier link could not be changed. Reopen the product and set the supplier again (or check Suppliers for a duplicate link).',
        { partial: true, ref: existing.id, detail: errorMessage(e) },
      );
    }
  }
  invalidateSnapshot();
  return { ok: true, value: updated };
}

export interface SupplierFormInput {
  name: string;
  contactEmail: string;
  leadTimeDays: number;
  rating: number;
  active: boolean;
  notes: string;
}

export async function createSupplier(input: SupplierFormInput): Promise<Outcome<Supplier>> {
  const db = getDb();
  if (!input.name.trim()) return fail('Supplier name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim())) return fail('Enter a valid contact email.');
  if (!Number.isInteger(input.leadTimeDays) || input.leadTimeDays < 0) return fail('Lead time must be a whole number of days.');
  if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) return fail('Rating must be between 1 and 5.');
  try {
    const created = await db.suppliers.create({
      name: input.name.trim(), contactEmail: input.contactEmail.trim(), leadTimeDays: input.leadTimeDays,
      rating: input.rating, active: input.active, notes: input.notes.trim() || undefined,
    });
    invalidateSnapshot();
    return { ok: true, value: created };
  } catch (e) {
    return fail(`Could not create the supplier — nothing was saved. ${errorMessage(e)}`, { detail: errorMessage(e) });
  }
}
