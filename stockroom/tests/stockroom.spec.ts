/**
 * Stockroom E2E — real browser flows against the seeded local FLXBL stack.
 *
 *  1. Cedar happy path: add product (v2 binCode/abcClass), edit, receive/issue/
 *     adjust stock, add supplier, create a PO with two ORDERS lines, edit a
 *     line quantity, send the PO, receive lines partially and fully, open the
 *     movement ledger.
 *  2. Product directory: search, category filter, low-stock filter (client-side
 *     field comparison), cursor pagination and CSV download.
 *  3. Non-transactional seam: force the Product PATCH to 500 and prove the
 *     pending Movement is rolled back (stock unchanged, no ledger entry).
 *  4. Workspace switch + cross-tenant isolation: Volt never sees Cedar data and
 *     Volt's token gets 404 for Cedar record ids (REST + GraphQL null).
 *
 * The happy-path test creates its own supplier/product/PO with a unique stamp
 * and removes them (plus their movements) in afterAll, so running the suite
 * repeatedly does not drift the seeded demo data.
 */
import { test, expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CEDAR = { email: 'stockroom.cedar@example.com', password: 'DemoPass2026!', name: 'Cedar & Co. Hardware', operator: 'Sam Rivera' };
const VOLT = { email: 'stockroom.volt@example.com', password: 'DemoPass2026!', name: 'Volt Supply', operator: 'Devon Price' };

const STAMP = Date.now().toString(36).toUpperCase();
const RUN = `E2E-${STAMP}`;
const SKU_A = `${RUN}-SKU`;
const SKU_B = `${RUN}-B`;
const SUPPLIER_NAME = `${RUN} Supply`;
const PO_REF = `PO-E2E-${STAMP}`;
const PRODUCT_A_NAME = `${RUN} Bench Vice`;

const created = { poRef: PO_REF, skus: [SKU_A, SKU_B], supplierName: SUPPLIER_NAME };

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

// Login is throttled per client IP (10/min via the pinned dev-proxy IP), so API
// setup shares one token per identity instead of logging in for every test.
const tokenCache = new Map<string, string>();

async function apiLogin(request: APIRequestContext, email: string, password: string): Promise<string> {
  const cached = tokenCache.get(email);
  if (cached) return cached;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await request.post('/api/v1/auth/login', { data: { email, password } });
    if (res.status() === 429) {
      const reset = Number(res.headers()['x-ratelimit-reset'] ?? 15);
      await new Promise((resolve) => setTimeout(resolve, Math.max(3, reset + 1) * 1000));
      continue;
    }
    expect(res.status(), `login ${email}`).toBe(200);
    const body = (await res.json()) as { access_token?: string };
    expect(body.access_token).toBeTruthy();
    tokenCache.set(email, body.access_token as string);
    return body.access_token as string;
  }
  throw new Error(`login ${email} stayed rate-limited (429)`);
}

/**
 * Click a demo-workspace card and wait for the overview. If the shared auth
 * throttle answers 429, the login screen shows a friendly message and the
 * button re-enables — wait out the window and click again.
 */
async function clickDemoAndWait(page: Page, demo: 'cedar' | 'volt'): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.getByTestId(`demo-${demo}`).click();
    try {
      await expect(page.getByTestId('overview-page')).toBeVisible({ timeout: 9000 });
      return;
    } catch {
      const errorBox = page.getByTestId('login-error');
      const text = (await errorBox.isVisible().catch(() => false)) ? await errorBox.textContent() : '';
      if (text && /too many sign-in attempts|busy/i.test(text)) {
        await page.waitForTimeout(12000);
        continue;
      }
      throw new Error(`Sign-in as ${demo} did not reach the overview. Login error: ${text || '(none)'}`);
    }
  }
  throw new Error(`Sign-in as ${demo} stayed rate-limited`);
}

async function apiQuery(request: APIRequestContext, token: string, entity: string, body: Record<string, unknown>) {
  const res = await request.post(`/api/v1/dynamic/${entity}/query`, { headers: authHeaders(token), data: body });
  expect(res.status(), `query ${entity}`).toBe(200);
  const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
  return json.data ?? [];
}

async function apiProductBySku(request: APIRequestContext, token: string, sku: string) {
  const rows = await apiQuery(request, token, 'Product', { where: { sku }, limit: 5 });
  expect(rows.length, `product ${sku} should exist`).toBeGreaterThan(0);
  return rows[0] as { id: string; sku: string; stockOnHand: number; reorderPoint: number; binCode?: string; abcClass?: string };
}

async function signInCedar(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('login-page')).toBeVisible();
  await clickDemoAndWait(page, 'cedar');
  await expect(page.getByTestId('workspace-name')).toHaveText(CEDAR.name);
}

async function openProducts(page: Page): Promise<void> {
  await page.getByTestId('nav-products').click();
  await expect(page.getByTestId('products-page')).toBeVisible();
  await expect(page.getByTestId('products-results')).not.toContainText('Loading');
}

async function createProductViaUi(page: Page, sku: string, name: string, fields: { bin: string; abc: string; reorder: string; stock: string; cost: string; price: string }): Promise<void> {
  await page.getByTestId('product-add').click();
  await expect(page.getByTestId('product-modal')).toBeVisible();
  await page.getByTestId('pf-sku').fill(sku);
  await page.getByTestId('pf-name').fill(name);
  await page.getByTestId('pf-category').selectOption('tools');
  await page.getByTestId('pf-supplier').selectOption({ label: 'Harborline Tool Works' });
  await page.getByTestId('pf-unitCost').fill(fields.cost);
  await page.getByTestId('pf-unitPrice').fill(fields.price);
  await page.getByTestId('pf-reorderPoint').fill(fields.reorder);
  await page.getByTestId('pf-stockOnHand').fill(fields.stock);
  await page.getByTestId('pf-binCode').fill(fields.bin);
  await page.getByTestId('pf-abcClass').selectOption(fields.abc);
  await page.getByTestId('pf-submit').click();
  await expect(page.getByTestId('product-modal')).toBeHidden();
  await page.getByTestId('product-search').fill(sku);
  await expect(page.getByTestId(`product-row-${sku}`)).toBeVisible();
}

/** Move stock through the dialog. `kind` is receipt | issue | adjustment | return. */
async function moveStockViaUi(page: Page, sku: string, kind: 'receipt' | 'issue' | 'adjustment' | 'return', quantity: number, reason: string): Promise<void> {
  await page.getByTestId(`product-stock-${sku}`).click();
  await expect(page.getByTestId('stock-modal')).toBeVisible();
  if (kind !== 'receipt') {
    const label = kind === 'issue' ? 'Issue' : kind === 'adjustment' ? 'Adjust' : 'Return';
    await page.locator('.seg-option', { hasText: label }).click();
  }
  await page.getByTestId('sm-quantity').fill(String(quantity));
  await page.getByTestId('sm-reason').fill(reason);
  await page.getByTestId('sm-submit').click();
  await expect(page.getByTestId('stock-modal')).toBeHidden();
  await expect(page.getByTestId(`product-row-${sku}`)).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('Cedar happy path — v2 product, stock moves, supplier, PO with ORDERS lines, partial + full receipts, ledger', async ({ page, request }) => {
  const token = await apiLogin(request, CEDAR.email, CEDAR.password);

  // Setup product B through the generated REST path (line 2 of the PO); product A is created in the UI below.
  const seedB = await request.post('/api/v1/dynamic/Product', {
    headers: authHeaders(token),
    data: { sku: SKU_B, name: `${RUN} Spare Blade`, category: 'tools', unitCost: 7.25, unitPrice: 14, reorderPoint: 3, stockOnHand: 6, active: true, binCode: 'B3-08', abcClass: 'C' },
  });
  expect(seedB.status()).toBe(201);

  await signInCedar(page);
  // Dashboard sanity: KPIs + GraphQL insight are live.
  await expect(page.getByTestId('kpi-skus')).toContainText('Active SKUs');
  await expect(page.getByTestId('gql-insight')).toBeVisible();
  await expect(page.getByTestId('gql-insight')).toContainText('productsAggregate');
  const lowBefore = Number((await page.getByTestId('kpi-low-stock').locator('.kpi-value').textContent())?.trim());

  // ── Products: create with v2 fields ───────────────────────────────────────
  await openProducts(page);
  await createProductViaUi(page, SKU_A, PRODUCT_A_NAME, { bin: 'B3-07', abc: 'B', reorder: '5', stock: '2', cost: '18.50', price: '36.00' });
  const rowA = page.getByTestId(`product-row-${SKU_A}`);
  await expect(rowA).toContainText(PRODUCT_A_NAME);
  await expect(page.getByTestId(`product-bin-${SKU_A}`)).toHaveText('B3-07');
  await expect(rowA.locator('.abc')).toHaveText('B');
  await expect(page.getByTestId(`low-badge-${SKU_A}`)).toBeVisible();
  await expect(rowA).toContainText('Harborline Tool Works');

  // Edit → v2 binCode is prefilled and can be changed.
  await page.getByTestId(`product-edit-${SKU_A}`).click();
  await expect(page.getByTestId('product-modal')).toBeVisible();
  await expect(page.getByTestId('pf-binCode')).toHaveValue('B3-07');
  await expect(page.getByTestId('pf-abcClass')).toHaveValue('B');
  await expect(page.getByTestId('pf-stockOnHand')).toBeDisabled();
  await page.getByTestId('pf-binCode').fill('B3-09');
  await page.getByTestId('pf-unitPrice').fill('37.50');
  await page.getByTestId('pf-submit').click();
  await expect(page.getByTestId('product-modal')).toBeHidden();
  await expect(page.getByTestId(`product-bin-${SKU_A}`)).toHaveText('B3-09');

  // ── Stock: receipt 10 (2→12), issue 2 (12→10), adjustment to counted 4 ───
  await moveStockViaUi(page, SKU_A, 'receipt', 10, `E2E opening stock ${STAMP}`);
  await expect(page.getByTestId(`low-badge-${SKU_A}`)).toHaveCount(0);
  await expect(rowA.locator('.stock-num')).toContainText('12');
  await moveStockViaUi(page, SKU_A, 'issue', 2, `E2E issue ${STAMP}`);
  await expect(rowA.locator('.stock-num')).toContainText('10');
  await moveStockViaUi(page, SKU_A, 'adjustment', 4, `E2E cycle count ${STAMP}`);
  await expect(page.getByTestId(`low-badge-${SKU_A}`)).toBeVisible();
  await expect(rowA.locator('.stock-num')).toContainText('4');

  // ── Supplier: list + create ───────────────────────────────────────────────
  await page.getByTestId('nav-suppliers').click();
  await expect(page.getByTestId('suppliers-page')).toBeVisible();
  await expect(page.locator('.supplier-card').first()).toBeVisible();
  await page.getByTestId('supplier-add').click();
  await expect(page.getByTestId('supplier-modal')).toBeVisible();
  await page.getByTestId('sf-name').fill(SUPPLIER_NAME);
  await page.getByTestId('sf-email').fill(`orders+${STAMP.toLowerCase()}@e2e-supply.example`);
  await page.getByTestId('sf-lead').fill('3');
  await page.getByTestId('sf-rating').fill('4.5');
  await page.getByTestId('sf-notes').fill('Created by the Playwright happy-path test.');
  await page.getByTestId('sf-submit').click();
  await expect(page.getByTestId('supplier-modal')).toBeHidden();
  const newSupplierCard = page.locator(`[data-supplier-name="${SUPPLIER_NAME}"]`);
  await expect(newSupplierCard).toBeVisible();
  await expect(newSupplierCard).toContainText('4.5');

  // ── Purchase order: two ORDERS lines, qty edit, send, partial + full receipt
  await page.getByTestId('nav-orders').click();
  await expect(page.getByTestId('orders-page')).toBeVisible();
  await page.getByTestId('order-add').click();
  await expect(page.getByTestId('po-create-modal')).toBeVisible();
  await page.getByTestId('poc-supplier').selectOption({ label: SUPPLIER_NAME });
  await page.getByTestId('poc-reference').fill(PO_REF);
  // Expected date is prefilled (today + 9 days) — keep it.
  await page.getByTestId('poc-notes').fill('Raised by Playwright — delivered in two drops.');

  // Line 1 — product A (its supplier is Harborline, so it lives under "Other products").
  await page.getByTestId('poc-line-product').nth(0).selectOption({ label: `${SKU_A} — ${PRODUCT_A_NAME}` });
  await page.getByTestId('poc-line-qty').nth(0).fill('5');
  await expect(page.getByTestId('poc-line-cost').nth(0)).toHaveValue('18.5');
  // Line 2 — product B.
  await page.getByTestId('poc-add-line').click();
  await expect(page.getByTestId('poc-line-product')).toHaveCount(2);
  await page.getByTestId('poc-line-product').nth(1).selectOption({ label: `${SKU_B} — ${RUN} Spare Blade` });
  await page.getByTestId('poc-line-qty').nth(1).fill('2');
  await expect(page.getByTestId('poc-line-cost').nth(1)).toHaveValue('7.25');
  await expect(page.getByTestId('poc-total')).toHaveText('$107.00');
  await page.getByTestId('poc-submit').click();
  await expect(page.getByTestId('po-create-modal')).toBeHidden();

  // Lands on the new PO's detail view.
  await expect(page.getByTestId('po-detail')).toBeVisible();
  await expect(page.getByTestId('po-reference')).toHaveText(PO_REF);
  await expect(page.getByTestId('po-status-badge')).toHaveText('draft');
  await expect(page.getByTestId(`po-line-${SKU_A}`)).toBeVisible();
  await expect(page.getByTestId(`po-line-${SKU_B}`)).toBeVisible();
  await expect(page.getByTestId(`po-line-received-${SKU_A}`)).toHaveText('0 / 5');
  await expect(page.getByTestId(`po-line-received-${SKU_B}`)).toHaveText('0 / 2');
  await expect(page.getByTestId('po-totals')).toContainText('$107.00');
  // A draft cannot receive yet.
  await expect(page.getByTestId(`po-line-receive-${SKU_A}`)).toHaveCount(0);
  await expect(page.getByTestId('po-mark-sent')).toBeVisible();

  // Update line quantity 5 → 6 and save (ORDERS edge property).
  await page.getByTestId(`po-line-qty-${SKU_A}`).fill('6');
  await page.getByTestId(`po-line-save-${SKU_A}`).click();
  await expect(page.getByTestId(`po-line-received-${SKU_A}`)).toHaveText('0 / 6');
  await expect(page.getByTestId('po-totals')).toContainText('$125.50');

  // Draft → sent.
  await page.getByTestId('po-mark-sent').click();
  await expect(page.getByTestId('po-status-badge')).toHaveText('sent');
  await expect(page.getByTestId(`po-line-receive-${SKU_A}`)).toBeVisible();

  // Partial receipt on line A: 2 of 6 → status partial, stock +2.
  await page.getByTestId(`po-line-receive-qty-${SKU_A}`).fill('2');
  await page.getByTestId(`po-line-receive-${SKU_A}`).click();
  await expect(page.getByTestId('po-status-badge')).toHaveText('partial');
  await expect(page.getByTestId(`po-line-received-${SKU_A}`)).toHaveText('2 / 6');

  // Receive the remaining 4 on line A → A is closed, PO still partial because B is outstanding.
  await expect(page.getByTestId(`po-line-receive-qty-${SKU_A}`)).toHaveValue('4');
  await page.getByTestId(`po-line-receive-${SKU_A}`).click();
  await expect(page.getByTestId(`po-line-done-${SKU_A}`)).toBeVisible();
  await expect(page.getByTestId('po-status-badge')).toHaveText('partial');

  // Receive line B (2 of 2) → PO becomes received.
  await page.getByTestId(`po-line-receive-${SKU_B}`).click();
  await expect(page.getByTestId('po-status-badge')).toHaveText('received');
  await expect(page.getByTestId(`po-line-done-${SKU_B}`)).toBeVisible();
  // Closed: no receive or qty buttons remain, line inputs are disabled.
  await expect(page.getByTestId(`po-line-receive-${SKU_A}`)).toHaveCount(0);
  await expect(page.getByTestId(`po-line-qty-${SKU_A}`)).toBeDisabled();

  // Stock reflects the receipts: A was 4 at PO time → 4+6=10; B was 6 → 8.
  const productA = await apiProductBySku(request, token, SKU_A);
  const productB = await apiProductBySku(request, token, SKU_B);
  expect(productA.stockOnHand).toBe(10);
  expect(productB.stockOnHand).toBe(8);

  // ── Ledger: the movement page lists the new signed entries ────────────────
  await page.getByTestId('nav-movements').click();
  await expect(page.getByTestId('movements-page')).toBeVisible();
  await expect(page.getByTestId('movements-table')).toBeVisible();
  await expect(page.getByTestId('movements-table')).toContainText(SKU_A);
  await expect(page.getByTestId('movements-table')).toContainText(SKU_B);
  const rowsForA = page.locator('[data-testid^="movement-row-"]').filter({ hasText: SKU_A });
  await expect(rowsForA).toHaveCount(5); // receipt 10, issue 2, adjustment −6, PO receipt 2, PO receipt 4
  await expect(rowsForA.filter({ hasText: `E2E issue ${STAMP}` })).toContainText('-2');
  await expect(page.locator('[data-testid^="movement-row-"]').filter({ hasText: SKU_B })).toHaveCount(1);

  // ── Back to the dashboard: SKU count went up by our two E2E SKUs ──────────
  await page.getByTestId('nav-overview').click();
  await expect(page.getByTestId('overview-page')).toBeVisible();
  await expect(page.getByTestId('kpi-skus').locator('.kpi-value')).toHaveText(/^\d+$/);
  // Active SKU count now includes SKU_A + SKU_B; low-stock count is unchanged
  // (A landed at 10 > 5 and B at 8 > 3) → low count equals the pre-test count.
  await expect(page.getByTestId('kpi-low-stock').locator('.kpi-value')).toHaveText(String(lowBefore));
  void RUN;
});

test('product directory — search, category, low-stock filter, cursor pagination and CSV export', async ({ page, request }) => {
  const token = await apiLogin(request, CEDAR.email, CEDAR.password);
  const all = await apiQuery(request, token, 'Product', { limit: 500 });
  const expectedLow = all.filter((p) => p.active && Number(p.stockOnHand) <= Number(p.reorderPoint)).length;
  const total = all.length;

  await signInCedar(page);
  await openProducts(page);
  await expect(page.getByTestId('product-page-info')).toHaveText(new RegExp(`Showing 1–8 of ${total} SKUs`));
  await expect(page.locator('[data-testid^="product-row-"]')).toHaveCount(8);

  // Cursor pagination: next → 9–16 of N; prev → back to 1–8.
  await page.getByTestId('product-next').click();
  await expect(page.getByTestId('product-page-info')).toContainText('Showing 9–16 of');
  await expect(page.getByTestId('product-page-num')).toHaveText('Page 2');
  await page.getByTestId('product-prev').click();
  await expect(page.getByTestId('product-page-info')).toContainText('Showing 1–8 of');
  await expect(page.getByTestId('product-page-num')).toHaveText('Page 1');

  // Search (server-side `search` + cursor reset).
  await page.getByTestId('product-search').fill('Deck Screw');
  await expect(page.getByTestId('product-row-CF-1001')).toBeVisible();
  await expect(page.getByTestId('products-results')).toContainText('Search “Deck Screw”');
  await expect(page.locator('[data-testid^="product-row-"]')).toHaveCount(1);

  // Empty state + clear.
  await page.getByTestId('product-search').fill('zzqxjv9f3a');
  await expect(page.getByTestId('products-empty')).toBeVisible();
  await page.getByTestId('products-empty-clear').click();
  await expect(page.getByTestId('product-row-CF-1001')).toBeVisible();

  // Category filter (safety → 4 seeded SKUs).
  await page.getByTestId('category-filter').selectOption('safety');
  await expect(page.locator('[data-testid^="product-row-"]')).toHaveCount(4);
  await expect(page.getByTestId('product-row-SF-4005')).toBeVisible();
  await expect(page.getByTestId('product-row-CF-1001')).toHaveCount(0);

  // Low-stock only (client-side comparison stockOnHand ≤ reorderPoint).
  await page.getByTestId('clear-filters').click();
  await page.getByTestId('low-stock-filter').check();
  await expect(page.locator('[data-testid^="product-row-"]')).toHaveCount(expectedLow);
  await expect(page.locator('[data-testid^="low-badge-"]')).toHaveCount(expectedLow);
  await expect(page.getByTestId('low-badge-CF-1015')).toBeVisible();
  await expect(page.getByTestId('product-row-CF-1001')).toHaveCount(0);

  // Combine low-stock + category → electrical low SKUs only.
  await page.getByTestId('category-filter').selectOption('electrical');
  await expect(page.getByTestId('product-row-CE-3140')).toBeVisible();
  await expect(page.getByTestId('product-row-CE-3055')).toBeVisible();
  const electricalLowRows = await page.locator('[data-testid^="product-row-"]').count();
  expect(electricalLowRows).toBe(2);
  await expect(page.getByTestId('product-row-CF-1015')).toHaveCount(0);

  // CSV export follows the active filters and is a real downloadable file.
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('products-export').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^stockroom-low-stock-\d{4}-\d{2}-\d{2}\.csv$/);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const csv = fs.readFileSync(filePath as string, 'utf8');
  expect(csv).toContain('SKU,Product,Category');
  expect(csv).toContain('CE-3140');
  expect(csv).toContain('CE-3055');
  expect(csv).not.toContain('CF-1001');
  expect(csv.trim().split(/\r?\n/)).toHaveLength(3); // header + 2 rows

  // Ledger cursor pagination + kind filter.
  await page.getByTestId('nav-movements').click();
  await expect(page.getByTestId('movements-page')).toBeVisible();
  await expect(page.getByTestId('movements-table')).toBeVisible();
  await expect(page.locator('[data-testid^="movement-row-"]')).toHaveCount(12);
  await page.getByTestId('movements-next').click();
  await expect(page.getByTestId('movements-page-num')).toHaveText('Page 2');
  await expect(page.getByTestId('movements-page-info')).toContainText('Showing 13–');
  await page.getByTestId('movement-kind-filter').selectOption('adjustment');
  await expect(page.getByTestId('movements-page-num')).toHaveText('Page 1');
  await expect(page.getByTestId('movements-table')).toContainText('Adjustment');
  const kinds = await page.locator('[data-testid^="movement-row-"] .kind-pill').allTextContents();
  expect(kinds.length).toBeGreaterThan(0);
  for (const k of kinds) expect(k.toLowerCase()).toContain('adjustment');
});

test('a failed stock update rolls back the pending movement — the non-transactional seam is explicit', async ({ page, request }) => {
  const token = await apiLogin(request, CEDAR.email, CEDAR.password);
  const before = await apiProductBySku(request, token, 'SF-4005');
  const reason = `E2E rollback probe ${STAMP}`;

  await signInCedar(page);
  await openProducts(page);
  await page.getByTestId('product-search').fill('SF-4005');
  await expect(page.getByTestId('product-row-SF-4005')).toBeVisible();

  // Force only the stockOnHand PATCH to fail; everything else passes through.
  let patchAttempts = 0;
  const routePattern = '**/api/v1/dynamic/Product/*';
  await page.route(routePattern, async (route, req) => {
    if (req.method() === 'PATCH') {
      patchAttempts += 1;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 500, message: 'Simulated stock update failure (E2E)' }),
      });
    } else {
      await route.continue();
    }
  });

  await page.getByTestId('product-stock-SF-4005').click();
  await expect(page.getByTestId('stock-modal')).toBeVisible();
  await expect(page.getByTestId('sm-current')).toHaveText(String(before.stockOnHand));
  await page.getByTestId('sm-quantity').fill('5');
  await page.getByTestId('sm-reason').fill(reason);
  await page.getByTestId('sm-submit').click();

  // Dialog stays open with the structured failure: rolled back, stock unchanged.
  const errorBox = page.getByTestId('sm-error');
  await expect(errorBox).toBeVisible();
  await expect(errorBox).toContainText('rolled back');
  await expect(errorBox).toContainText('Simulated stock update failure (E2E)');
  await expect(errorBox).toContainText('unchanged');
  await expect(page.getByTestId('stock-modal')).toBeVisible();
  expect(patchAttempts).toBe(1);

  // Server state: stockOnHand unchanged and no movement with this reason exists.
  const after = await apiProductBySku(request, token, 'SF-4005');
  expect(after.stockOnHand).toBe(before.stockOnHand);
  const leftover = await apiQuery(request, token, 'Movement', { where: { reason }, limit: 5 });
  expect(leftover).toHaveLength(0);

  await page.unroute(routePattern);
  await page.getByTestId('sm-cancel').click();
  await expect(page.getByTestId('stock-modal')).toBeHidden();

  // The page's row still shows the pre-attempt stock.
  await expect(page.getByTestId('product-row-SF-4005').locator('.stock-num')).toContainText(String(before.stockOnHand));
});

test('workspace switch + cross-tenant isolation — Volt cannot see or fetch Cedar records', async ({ page, request }) => {
  const cedarToken = await apiLogin(request, CEDAR.email, CEDAR.password);
  const cedarProduct = await apiProductBySku(request, cedarToken, 'CF-1001');
  const cedarPos = await apiQuery(request, cedarToken, 'PurchaseOrder', { where: { reference: 'PO-2026-0147' }, limit: 5 });
  expect(cedarPos.length).toBeGreaterThan(0);
  const cedarPo = cedarPos[0] as { id: string; reference: string };

  await signInCedar(page);
  await expect(page.getByTestId('user-name')).toHaveText(CEDAR.operator);
  await openProducts(page);
  await page.getByTestId('product-search').fill('CF-1001');
  await expect(page.getByTestId('product-row-CF-1001')).toBeVisible();
  await expect(page.getByTestId('product-row-CF-1001')).toContainText('3 in. Deck Screw');

  // Switch workspace from the sidebar → login screen → Volt Supply.
  await page.getByTestId('switch-workspace').click();
  await expect(page.getByTestId('login-page')).toBeVisible();
  await expect(page.getByTestId('demo-cedar')).toBeVisible();
  await expect(page.getByTestId('demo-volt')).toBeVisible();
  await clickDemoAndWait(page, 'volt');
  await expect(page.getByTestId('workspace-name')).toHaveText(VOLT.name);
  await expect(page.getByTestId('user-name')).toHaveText(VOLT.operator);

  // Volt's product directory never shows Cedar's SKU; it shows Volt's own catalogue instead.
  await page.getByTestId('nav-products').click();
  await expect(page.getByTestId('products-page')).toBeVisible();
  await expect(page.locator('[data-testid^="product-row-"]').first()).toBeVisible();
  await expect(page.getByTestId('product-page-info')).toContainText('of 23 SKUs');
  await page.getByTestId('product-search').fill('CF-1001');
  await expect(page.getByTestId('products-empty')).toBeVisible();
  await expect(page.getByTestId('product-row-CF-1001')).toHaveCount(0);
  await page.getByTestId('product-search').fill('VS-EW-1202');
  await expect(page.getByTestId('product-row-VS-EW-1202')).toBeVisible();
  await expect(page.getByTestId('product-row-VS-EW-1202')).toContainText('THHN Copper 12 AWG');

  // API-level isolation: Volt's JWT for a Cedar record id → 404, list filter empty, GraphQL null.
  const voltToken = await apiLogin(request, VOLT.email, VOLT.password);
  const voltHeaders = authHeaders(voltToken);
  const getProduct = await request.get(`/api/v1/dynamic/Product/${cedarProduct.id}`, { headers: voltHeaders });
  expect(getProduct.status()).toBe(404);
  const getPo = await request.get(`/api/v1/dynamic/PurchaseOrder/${cedarPo.id}`, { headers: voltHeaders });
  expect(getPo.status()).toBe(404);
  const crossList = await apiQuery(request, voltToken, 'Product', { where: { sku: 'CF-1001' }, limit: 5 });
  expect(crossList).toHaveLength(0);

  const meRes = await request.get('/api/v1/auth/me', { headers: voltHeaders });
  expect(meRes.status()).toBe(200);
  const me = (await meRes.json()) as { tenantId: string; tenant?: { name?: string } };
  expect(me.tenant?.name).toBe(VOLT.name);
  const gqlRes = await request.post(`/api/v1/dynamic-gql/${me.tenantId}`, {
    headers: voltHeaders,
    data: { query: 'query CedarProbe($id: ID!) { product(id: $id) { id sku } }', variables: { id: cedarProduct.id } },
  });
  expect(gqlRes.status()).toBe(200);
  const gqlBody = (await gqlRes.json()) as { data?: { product?: unknown }; errors?: unknown[] };
  expect(gqlBody.errors ?? []).toHaveLength(0);
  expect(gqlBody.data?.product ?? null).toBeNull();

  // Evidence artifact for the README.
  const evidence = {
    capturedAt: new Date().toISOString(),
    cedar: { tenantName: CEDAR.name, productSku: 'CF-1001', productId: cedarProduct.id, poReference: cedarPo.reference, poId: cedarPo.id },
    volt: { tenantName: VOLT.name, tenantId: me.tenantId },
    checks: {
      voltUiSearchForCedarSku: 'empty state (no rows)',
      voltGetCedarProduct: getProduct.status(),
      voltGetCedarPurchaseOrder: getPo.status(),
      voltListWhereSkuCedar: crossList.length,
      voltGraphqlProductById: gqlBody.data?.product ?? null,
    },
    result: 'PASS — tenant B cannot see or fetch tenant A records',
  };
  fs.mkdirSync(path.resolve(process.cwd(), 'verification'), { recursive: true });
  fs.writeFileSync(path.resolve(process.cwd(), 'verification/isolation-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');

  // Switch back to Cedar → the original workspace is intact.
  await page.getByTestId('switch-workspace').click();
  await expect(page.getByTestId('login-page')).toBeVisible();
  await clickDemoAndWait(page, 'cedar');
  await expect(page.getByTestId('workspace-name')).toHaveText(CEDAR.name);
  await openProducts(page);
  await page.getByTestId('product-search').fill('CF-1001');
  await expect(page.getByTestId('product-row-CF-1001')).toBeVisible();
});

// Best-effort cleanup of the happy-path records so repeat runs don't drift the seed.
// Uses plain Node fetch (not Playwright's `request` fixture): DELETE calls via the
// APIRequestContext in afterAll were observed to hang runner teardown.
const ORIGIN = 'http://localhost:5185';

async function rawApi(method: string, apiPath: string, token?: string, body?: unknown): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${ORIGIN}/api/v1${apiPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      /* non-JSON body */
    }
  }
  return { status: res.status, json };
}

test.afterAll(async () => {
  let token: string | undefined = tokenCache.get(CEDAR.email);
  for (let attempt = 0; !token && attempt < 3; attempt++) {
    const res = await rawApi('POST', '/auth/login', undefined, { email: CEDAR.email, password: CEDAR.password }).catch(() => null);
    if (res?.status === 200 && res.json?.access_token) token = res.json.access_token as string;
    else await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  if (!token) {
    console.warn('cleanup skipped — no API token');
    return;
  }
  const log = (what: string, status: number) => console.log(`cleanup ${what}: HTTP ${status}`);
  try {
    const posRes = await rawApi('POST', '/dynamic/PurchaseOrder/query', token, { where: { reference: created.poRef }, limit: 5 });
    for (const po of (posRes.json?.data ?? []) as Array<{ id: string }>) {
      log(`PO ${created.poRef}`, (await rawApi('DELETE', `/dynamic/PurchaseOrder/${po.id}`, token)).status);
    }
    for (const sku of created.skus) {
      const prodRes = await rawApi('POST', '/dynamic/Product/query', token, { where: { sku }, limit: 5 });
      for (const product of (prodRes.json?.data ?? []) as Array<{ id: string }>) {
        // Delete the movements linked to this product first so no orphan ledger rows remain.
        const rel = await rawApi('GET', `/dynamic/Product/${product.id}/relationships/HAS_MOVEMENT?direction=out&limit=500`, token);
        const items = Array.isArray(rel.json) ? (rel.json as Array<{ target?: { id?: string } }>) : [];
        for (const item of items) {
          const mid = item.target?.id;
          if (mid) {
            const del = await rawApi('DELETE', `/dynamic/Movement/${mid}`, token);
            if (del.status >= 400) log(`movement ${mid}`, del.status);
          }
        }
        log(`product ${sku}`, (await rawApi('DELETE', `/dynamic/Product/${product.id}`, token)).status);
      }
    }
    const supRes = await rawApi('POST', '/dynamic/Supplier/query', token, { where: { name: created.supplierName }, limit: 5 });
    for (const supplier of (supRes.json?.data ?? []) as Array<{ id: string }>) {
      log(`supplier ${created.supplierName}`, (await rawApi('DELETE', `/dynamic/Supplier/${supplier.id}`, token)).status);
    }
  } catch (err) {
    console.warn('cleanup encountered an error:', (err as Error).message);
  }
});
