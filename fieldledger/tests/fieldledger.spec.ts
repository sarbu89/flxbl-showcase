import { expect, test } from '@playwright/test';

/**
 * FieldLedger E2E — runs against the local showcase stack:
 *   Vite app on http://localhost:5182 (proxying /api → http://localhost:3001)
 *   seeded Apex Facilities + Harbor Mechanical tenants.
 *
 * Uses the system Chrome channel in headless mode (see playwright.config.ts:
 * project `chrome`, channel 'chrome', headless true).
 */

const APEX = 'Apex Facilities';
const HARBOR = 'Harbor Mechanical';

test.describe('FieldLedger', () => {
  test('happy path: sign in → dashboard insight → create, assign, edit edge, move status, inspect → asset history → filters + cursor', async ({ page }) => {
    // ---- sign-in screen lists both demo tenants and one-click signs in ----
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Pick up the ledger.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in to Apex Facilities' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in to Harbor Mechanical' })).toBeVisible();
    await expect(page.getByText('DemoPass2026!').first()).toBeVisible();

    await page.getByRole('button', { name: 'Sign in to Apex Facilities' }).click();
    await expect(page.getByTestId('dashboard')).toBeVisible();
    await expect(page.getByTestId('workspace-name')).toHaveText(APEX);
    await expect(page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Dana/ })).toBeVisible();

    // ---- dashboard KPIs ----
    await expect(page.getByTestId('kpi-open')).toContainText('Open work orders');
    const kpiOpenText = await page.getByTestId('kpi-open').innerText();
    const totalMatch = kpiOpenText.match(/of\s+(\d+)/);
    expect(totalMatch, 'KPI shows "of N" total').toBeTruthy();
    const initialTotal = Number(totalMatch![1]);
    expect(initialTotal).toBeGreaterThan(8);
    await expect(page.getByTestId('kpi-urgent')).toContainText('Urgent & open');
    await expect(page.getByTestId('kpi-overdue')).toContainText('Past due');
    await expect(page.getByTestId('kpi-completion')).toContainText('Completion rate');
    await expect(page.getByTestId('kpi-completion')).toContainText('%');

    // ---- GraphQL insight: crew workload (workOrders → techniciansConnection edge props) ----
    const crewCard = page.locator('section.card', { hasText: 'Crew workload' }).first();
    await expect(crewCard.getByText('GraphQL', { exact: true })).toBeVisible();
    await expect(crewCard.getByText('Marcus Ellery')).toBeVisible();
    await expect(crewCard.locator('.crew-row')).toHaveCount(5);
    await expect(crewCard).toContainText('planned h on open jobs');

    // ---- work orders list: cursor pagination + filters + sort ----
    await page.locator('nav.nav').getByRole('link', { name: /^Work orders/ }).click();
    await expect(page.getByTestId('work-orders-page')).toBeVisible();
    await expect(page.getByTestId('wo-row')).toHaveCount(8); // first cursor page
    await expect(page.getByTestId('load-more')).toBeVisible();
    // Total comes from the list header, so reruns after this test created a work order stay valid.
    const listMeta = await page.locator('.list-meta').first().innerText();
    const totalMatch2 = listMeta.match(/of\s+(\d+)/);
    expect(totalMatch2, 'list meta shows "Showing X of N"').toBeTruthy();
    const total = Number(totalMatch2![1]);
    expect(total).toBe(initialTotal);
    let expectedRows = 8;
    for (let i = 0; i < 12 && (await page.getByTestId('load-more').count()) > 0; i++) {
      await page.getByTestId('load-more').click();
      expectedRows = Math.min(total, expectedRows + 8);
      await expect(page.getByTestId('wo-row')).toHaveCount(expectedRows, { timeout: 20_000 });
    }
    await expect(page.getByTestId('wo-row')).toHaveCount(total);
    await expect(page.getByText(`All ${total} matching work orders are loaded.`)).toBeVisible();

    // priority filter
    await page.getByLabel('Filter by priority').selectOption('urgent');
    await expect(page.getByTestId('wo-row').first()).toContainText('Urgent', { timeout: 15_000 });
    for (const row of await page.getByTestId('wo-row').all()) {
      await expect(row).toContainText('Urgent');
    }
    // status filter on top of priority
    await page.getByRole('button', { name: /^Open \d+$/ }).click();
    await expect(page.getByTestId('wo-row')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('wo-row').first()).toContainText('RTU-1 short-cycling on heating call');

    // clear filters, then search
    await page.getByRole('button', { name: 'Clear filters' }).click();
    // The "all filters" cursor query was loaded to every page earlier; React Query restores that cached pagination.
    await expect(page.getByTestId('wo-row')).toHaveCount(total, { timeout: 15_000 });
    await page.getByLabel('Search work orders').fill('compressor');
    await expect(page.getByTestId('wo-row')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('wo-row').first()).toContainText('Ammonia compressor C-1 bearing inspection');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.getByTestId('wo-row')).toHaveCount(total, { timeout: 15_000 });

    // sort toggle (due date ascending → descending)
    await expect(page.getByRole('button', { name: /Sort by due date, currently earliest first/ })).toBeVisible();
    await page.getByRole('button', { name: /Sort by due date/ }).click();
    await expect(page.getByRole('button', { name: /Sort by due date, currently latest first/ })).toBeVisible();
    await expect(page.getByTestId('wo-row').first()).not.toContainText('RTU-1 short-cycling', { timeout: 15_000 });
    await page.getByRole('button', { name: /Sort by due date/ }).click();

    // board view
    await page.getByRole('button', { name: 'Board' }).click();
    await expect(page.getByTestId('wo-board')).toBeVisible();
    await expect(page.getByTestId('board-card')).toHaveCount(total, { timeout: 15_000 });
    await expect(page.getByRole('region', { name: 'In progress column' })).toBeVisible();
    await page.getByRole('button', { name: 'List' }).click();
    await expect(page.getByTestId('wo-row').first()).toBeVisible({ timeout: 15_000 });

    // ---- create a work order linked to an asset (v2 fields) ----
    const suffix = Date.now().toString(36).slice(-5).toUpperCase();
    const title = `E2E heating fault — RTU-1 ${suffix}`;
    await page.getByRole('button', { name: 'New work order' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Create work order' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel('Work order title').fill(title);
    await createDialog.getByLabel('Asset').selectOption({ label: 'Rooftop RTU-1 — Apex Tower' });
    await createDialog.getByLabel('Priority').selectOption('high');
    await createDialog.getByLabel('Scope of work').fill('E2E scope: heating call short-cycles after 90 seconds. Check flame sensor and pressure switch.');
    await expect(createDialog.getByLabel('SLA target (hours)')).toHaveValue('8');
    await expect(createDialog.getByLabel('Safety risk')).toHaveValue('medium');
    // required validation state: title is filled, so the form should submit
    await createDialog.getByRole('button', { name: 'Create work order' }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/work-orders\/node_/);
    const woUrl = page.url();
    await expect(page.getByTestId('work-order-page')).toContainText('8 hours');
    await expect(page.getByTestId('work-order-page')).toContainText('Medium risk');

    // ---- assign technician with edge properties ----
    await page.getByRole('button', { name: 'Assign technician' }).click();
    let dialog = page.getByRole('dialog', { name: 'Assign technician' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Technician').selectOption({ label: 'Tasha Boone — Technician' });
    await dialog.getByLabel('Shift').selectOption('night');
    await dialog.getByLabel('Planned hours').fill('3.5');
    await dialog.getByRole('button', { name: 'Assign technician' }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole('region', { name: 'Technician assignment' }).or(page.locator('section[aria-label="Technician assignment"]'))).toContainText('Tasha Boone');
    const assignmentCard = page.locator('section[aria-label="Technician assignment"]');
    await expect(assignmentCard).toContainText('Night shift');
    await expect(assignmentCard).toContainText('3.5 h');

    // ---- edit the ASSIGNED_TO edge properties ----
    await page.getByRole('button', { name: 'Edit assignment' }).click();
    dialog = page.getByRole('dialog', { name: 'Edit assignment' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Technician')).toHaveValue(/.+/);
    await dialog.getByLabel('Shift').selectOption('on_call');
    await dialog.getByLabel('Planned hours').fill('5');
    await dialog.getByRole('button', { name: 'Save assignment' }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    await expect(assignmentCard).toContainText('On call');
    await expect(assignmentCard).toContainText('5.0 h');
    await expect(assignmentCard).toContainText('Tasha Boone');

    // ---- move status: Open → In progress ----
    const rail = page.getByRole('group', { name: 'Move work order status' });
    await rail.getByRole('button', { name: /^In progress/ }).click();
    await expect(rail.getByRole('button', { name: /^In progress/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });

    // ---- log an inspection ----
    await page.getByRole('button', { name: 'Log inspection' }).first().click();
    const inspDialog = page.getByRole('dialog', { name: 'Log inspection' });
    await expect(inspDialog).toBeVisible();
    await inspDialog.getByLabel('Summary').fill(`E2E verified: belt replaced, amps in spec`);
    await inspDialog.getByLabel('Findings').fill('Running amps 6.1 A against 7.5 A nameplate. No unusual vibration after 15 minutes.');
    await inspDialog.getByRole('button', { name: 'Log inspection' }).click();
    await expect(inspDialog).toBeHidden({ timeout: 20_000 });
    await expect(page.getByTestId('inspection-item')).toHaveCount(1);
    await expect(page.getByTestId('inspection-item').first()).toContainText('E2E verified: belt replaced, amps in spec');
    await expect(page.getByTestId('inspection-item').first()).toContainText('Passed');

    // ---- completion: stamp completedAt, then reopen clears it ----
    await rail.getByRole('button', { name: /^Completed/ }).click();
    await expect(rail.getByRole('button', { name: /^Completed/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
    await expect(page.locator('section[aria-label="SLA and safety risk"]')).toContainText('Closed on time');
    await rail.getByRole('button', { name: /^In progress/ }).click();
    await expect(rail.getByRole('button', { name: /^In progress/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });

    // ---- asset detail with related work-order history ----
    await page.locator('.detail-meta').getByRole('link', { name: 'Rooftop RTU-1' }).click();
    await expect(page.getByTestId('asset-page')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Rooftop RTU-1' })).toBeVisible();
    await expect(page.getByTestId('asset-wo-history')).toContainText(title);
    // keep URL for debugging
    expect(woUrl).toContain('/work-orders/');
  });

  test('tenant switch + cross-tenant isolation (Harbor token gets 404 for an Apex work order)', async ({ page, request }) => {
    // sign in as Apex and capture one of its work orders
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in to Apex Facilities' }).click();
    await expect(page.getByTestId('workspace-name')).toHaveText(APEX);
    await page.locator('nav.nav').getByRole('link', { name: /^Work orders/ }).click();
    await expect(page.getByTestId('wo-row')).toHaveCount(8);
    const apexRow = page.getByTestId('wo-row').filter({ hasText: 'RTU-1 short-cycling on heating call' });
    await expect(apexRow).toBeVisible();
    const apexHref = await apexRow.getAttribute('href');
    expect(apexHref).toMatch(/^\/work-orders\/node_/);
    const apexWoId = apexHref!.split('/').pop()!;

    // switch workspace
    await page.getByRole('button', { name: 'Switch workspace' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Sign in to Harbor Mechanical' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in to Harbor Mechanical' }).click();
    await expect(page.getByTestId('workspace-name')).toHaveText(HARBOR);
    // Switching workspace keeps the current route (/work-orders); go to Overview to assert Harbor's dashboard.
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    await expect(page.getByTestId('dashboard')).toContainText('Harbor Mechanical');
    await expect(page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Luis/ })).toBeVisible();

    // Harbor's dashboard is its own data
    const crewCard = page.locator('section.card', { hasText: 'Crew workload' }).first();
    await expect(crewCard.getByText('Maya Lindqvist')).toBeVisible();
    await expect(crewCard.getByText('Marcus Ellery')).toHaveCount(0);

    // Harbor's list never shows Apex records
    await page.locator('nav.nav').getByRole('link', { name: /^Work orders/ }).click();
    await expect(page.getByTestId('wo-row').first()).toBeVisible();
    await expect(page.getByTestId('wo-row')).toHaveCount(8);
    await expect(page.getByText('RTU-1 short-cycling on heating call')).toHaveCount(0);
    await expect(page.getByText('Evaporator B-3 defrost failure — night load')).toBeVisible();

    // navigating directly to the Apex work-order URL in Harbor shows a not-found state (no data leak)
    await page.goto(`/work-orders/${apexWoId}`);
    await expect(page.getByTestId('work-order-not-found')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('work-order-not-found')).toContainText('Work order not found in this workspace');
    await expect(page.getByText('RTU-1 short-cycling on heating call')).toHaveCount(0);

    // Harbor's JWT gets 404 from the FLXBL data plane for the Apex record id
    const harborToken = await page.evaluate(() => {
      const raw = localStorage.getItem('fieldledger.session.v1');
      return raw ? (JSON.parse(raw) as { accessToken: string }).accessToken : '';
    });
    expect(harborToken.length).toBeGreaterThan(20);
    const auth = { Authorization: `Bearer ${harborToken}` };

    const getRes = await request.get(`/api/v1/dynamic/WorkOrder/${apexWoId}`, { headers: auth });
    expect(getRes.status()).toBe(404);

    const patchRes = await request.patch(`/api/v1/dynamic/WorkOrder/${apexWoId}`, {
      headers: auth,
      data: { status: 'completed' },
    });
    expect([403, 404]).toContain(patchRes.status());

    // and a filtered list query with Harbor's token returns none of Apex's title
    const queryRes = await request.post('/api/v1/dynamic/WorkOrder/query', {
      headers: auth,
      data: { where: { title: 'RTU-1 short-cycling on heating call' }, limit: 20 },
    });
    expect(queryRes.status()).toBe(200);
    const body = (await queryRes.json()) as { items?: Array<{ title: string }>; data?: Array<{ title: string }> };
    const items = body.items ?? body.data ?? [];
    expect(items.filter((w) => w.title === 'RTU-1 short-cycling on heating call')).toHaveLength(0);

    // Harbor's own data is still reachable (isolation, not a broken token)
    const ownRes = await request.post('/api/v1/dynamic/WorkOrder/query', {
      headers: auth,
      data: { where: { title: 'Evaporator B-3 defrost failure — night load' }, limit: 5 },
    });
    expect(ownRes.status()).toBe(200);
    const ownBody = (await ownRes.json()) as { items?: Array<{ title: string }>; data?: Array<{ title: string }> };
    const ownItems = ownBody.items ?? ownBody.data ?? [];
    expect(ownItems.some((w) => w.title === 'Evaporator B-3 defrost failure — night load')).toBe(true);

    void request;
  });
});
