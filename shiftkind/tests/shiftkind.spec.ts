import {
  test,
  expect,
  chromium,
  request,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

/**
 * ShiftKind E2E — runs against the local dev server on :5183 and the FLXBL stack on :3001.
 * Launch is explicit: chromium.launch({ channel: 'chrome', headless: true }) (system Chrome).
 */

const BASE = process.env.SHIFTKIND_BASE_URL || 'http://localhost:5183';
const DEMO = {
  riverside: { email: 'shiftkind.riverside@example.com', org: 'Riverside Mutual Aid' },
  brightpaths: { email: 'shiftkind.brightpaths@example.com', org: 'BrightPaths Foundation' },
} as const;
type TenantKey = keyof typeof DEMO;

let browser: Browser;

test.beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
});

test.afterAll(async () => {
  // A pending download can keep Chromium's close handshake open; never let teardown
  // turn an otherwise passing suite into an afterAll timeout.
  if (!browser) return;
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 10_000))]);
});

async function openApp(): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 980 } });
  const page = await context.newPage();
  return { page, context };
}

async function signInDemo(page: Page, key: TenantKey): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByTestId(`demo-${key}`)).toBeVisible();
  await page.getByTestId(`demo-${key}`).click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('workspace-pill')).toContainText(DEMO[key].org);
  await expect(page.getByTestId('dashboard')).toBeVisible();
}

function localInput(daysFromNow: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, minute, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

test('sign-in lists both demo tenants → validation → one-click demo sign-in → dashboard with GraphQL insight & v2 badges → reload keeps session', async () => {
  const { page, context } = await openApp();

  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole('heading', { name: 'Sign in to ShiftKind' })).toBeVisible();

  // Both demo accounts are visibly listed with their emails.
  await expect(page.getByTestId('demo-riverside')).toContainText('Riverside Mutual Aid');
  await expect(page.getByTestId('demo-riverside')).toContainText('shiftkind.riverside@example.com');
  await expect(page.getByTestId('demo-brightpaths')).toContainText('BrightPaths Foundation');
  await expect(page.getByTestId('demo-brightpaths')).toContainText('shiftkind.brightpaths@example.com');

  // Manual form validation state.
  await page.getByTestId('login-submit').click();
  await expect(page.getByText('Enter your workspace email.')).toBeVisible();
  await expect(page.getByText('Enter your password.')).toBeVisible();
  await expect(page.getByTestId('signin-error')).toHaveCount(0);

  // One-click demo sign-in: fills the form + calls FLXBL login + validates /auth/me.
  await page.getByTestId('demo-riverside').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('workspace-name')).toHaveText('Riverside Mutual Aid');
  await expect(page.getByTestId('workspace-pill')).toContainText('Riverside Mutual Aid');
  await expect(page.getByTestId('workspace-name')).toBeVisible();

  // Dashboard stats and the GraphQL hours-by-program insight.
  await expect(page.getByTestId('stat-upcoming')).toBeVisible();
  await expect(page.getByTestId('stat-volunteers')).toContainText('Active volunteers');
  await expect(page.getByTestId('hours-chart')).toContainText('GraphQL insight');
  await expect(page.getByTestId('hours-chart')).toContainText('Riverside Food Pantry');
  await expect(page.getByTestId('hours-chart')).toContainText('Attended');
  await expect(page.getByTestId('hours-chart')).toContainText('programs → shifts → signups');

  // Upcoming shifts with a v2 transport-needed badge.
  await expect(page.getByTestId('upcoming-row').first()).toBeVisible();
  await expect(page.getByTestId('transport-badge').first()).toBeVisible();

  // JWT lives in localStorage (three-part JWT) — never print it.
  const token = await page.evaluate(() => localStorage.getItem('shiftkind.token.v1'));
  expect(token, 'JWT stored in localStorage').toBeTruthy();
  expect(token!.split('.')).toHaveLength(3);

  // Reload validates the stored JWT via /api/v1/auth/me and keeps the workspace.
  await page.reload();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('workspace-pill')).toContainText('Riverside Mutual Aid');
  await expect(page.getByTestId('dashboard')).toBeVisible();

  await context.close();
});

test('tenant switch works and cross-tenant isolation holds (UI + B token getById → 404)', async () => {
  const { page, context } = await openApp();
  await signInDemo(page, 'riverside');

  // Capture a real Riverside shift id + title from the UI.
  await page.goto('/shifts');
  const firstRow = page.getByTestId('shift-row').first();
  await expect(firstRow).toBeVisible();
  await firstRow.click();
  await expect(page).toHaveURL(/\/shifts\/node_/);
  const riversideShiftUrl = page.url();
  const riversideShiftId = riversideShiftUrl.split('/').pop() as string;
  const riversideTitle = (await page.locator('.hero-title').innerText()).trim();
  expect(riversideTitle.length).toBeGreaterThan(3);

  // Switch workspace → sign-in screen lists both accounts again with a notice.
  await page.getByTestId('switch-workspace').click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByTestId('signin-notice')).toContainText('left your workspace');
  await expect(page.getByTestId('demo-brightpaths')).toBeVisible();
  const cleared = await page.evaluate(() => localStorage.getItem('shiftkind.token.v1'));
  expect(cleared).toBeNull();

  // Sign in to BrightPaths.
  await page.getByTestId('demo-brightpaths').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('workspace-pill')).toContainText('BrightPaths Foundation');
  await expect(page.getByTestId('hours-chart')).toContainText('BrightPaths Tutoring');
  const bDashboardText = await page.locator('body').innerText();
  expect(bDashboardText).not.toContain('Riverside Food Pantry');
  expect(bDashboardText).not.toContain(riversideTitle);

  // BrightPaths lists only its own shifts.
  await page.goto('/shifts');
  await expect(page.getByTestId('shift-row').first()).toBeVisible();
  await expect(page.getByTestId('shift-list')).toContainText('Homework lab');
  const bShiftsText = await page.getByTestId('shift-list').innerText();
  expect(bShiftsText).not.toContain(riversideTitle);
  expect(bShiftsText).not.toContain('Riverside Food Pantry');

  // Navigating straight to Riverside's record in the BrightPaths workspace shows a not-found state, not data.
  await page.goto(riversideShiftUrl);
  await expect(page.getByTestId('shift-error')).toBeVisible();
  const errorText = await page.locator('body').innerText();
  expect(errorText).toContain('We couldn’t open that shift');
  expect(errorText).not.toContain(riversideTitle);

  // Direct API check with BrightPaths' JWT asking for a Riverside record → 404 (no enumeration).
  const bToken = await page.evaluate(() => localStorage.getItem('shiftkind.token.v1'));
  expect(bToken).toBeTruthy();
  const api = await request.newContext({ baseURL: BASE });
  const res = await api.get(`/api/v1/dynamic/Shift/${riversideShiftId}`, {
    headers: { Authorization: `Bearer ${bToken}` },
  });
  expect(res.status()).toBe(404);
  const resBody = await res.text();
  expect(resBody).not.toContain(riversideTitle);

  // And BrightPaths' token can still read its own data (sanity — not a blanket failure).
  const bShiftsApi = await api.post('/api/v1/dynamic/Shift/query', {
    headers: { Authorization: `Bearer ${bToken}`, 'Content-Type': 'application/json' },
    data: { limit: 3 },
  });
  expect(bShiftsApi.status()).toBe(200);
  const bListJson = (await bShiftsApi.json()) as { data: Array<{ id: string; title: string }> };
  expect(bListJson.data.length).toBeGreaterThan(0);
  expect(bListJson.data.map((s) => s.title).join(' ')).not.toContain(riversideTitle);
  await api.dispose();

  await context.close();
});

test('shift list: cursor pagination (Load more), date/status filters and search', async () => {
  const { page, context } = await openApp();
  await signInDemo(page, 'riverside');
  await page.goto('/shifts');

  const rows = page.getByTestId('shift-row');
  await expect(rows.first()).toBeVisible();
  await expect(rows).toHaveCount(6); // one cursor page (PAGE_SIZE = 6)
  await expect(page.getByTestId('load-more')).toBeVisible();

  // Cursor page 2: rows are appended, cursor advances.
  await page.getByTestId('load-more').click();
  await expect.poll(async () => rows.count(), { timeout: 20_000 }).toBeGreaterThan(6);

  // Keep paging to the end of the schedule.
  for (let i = 0; i < 6; i++) {
    if ((await page.getByTestId('load-more').count()) === 0) break;
    await page.getByTestId('load-more').click();
    await page.waitForTimeout(600);
  }
  await expect(page.getByTestId('list-end')).toBeVisible({ timeout: 20_000 });
  const totalUpcoming = await rows.count();
  expect(totalUpcoming).toBeGreaterThanOrEqual(10);

  // Date filter: Past shows only past shifts.
  await page.getByTestId('date-filter-past').click();
  await expect(page.getByTestId('shift-list')).toContainText('Saturday pantry distribution');
  await expect(page.getByTestId('shift-list')).not.toContainText('Evening meal service — holiday week');
  await expect(page.getByTestId('shifts-count')).toBeVisible();

  // Status filter: cancelled across all dates → the two cancelled Riverside shifts.
  await page.getByTestId('date-filter-all').click();
  await page.getByTestId('status-filter').selectOption('cancelled');
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('shift-list')).toContainText('Library book repair morning');
  await expect(page.getByTestId('shift-list')).toContainText('Wellness check & warm line');

  // Clear filters + full-text search.
  await page.getByTestId('clear-filters').click();
  await expect(rows).toHaveCount(6);
  await page.getByTestId('shift-search').fill('cleanup');
  await expect(page.getByTestId('shift-list')).toContainText('Riverfront cleanup: Mill Street bend');
  await expect(page.getByTestId('shift-list')).not.toContainText('Saturday pantry distribution');

  await context.close();
});

test('happy path: create program → volunteer (v2 contact + skills) → shift (v2 transport) → sign up → mark attended → edit hours', async () => {
  const { page, context } = await openApp();
  const suffix = String(Date.now()).slice(-6);
  const programName = `E2E Community Kitchen ${suffix}`;
  const volunteerName = `E2E Volunteer ${suffix}`;
  const volunteerEmail = `e2e.volunteer.${suffix}@example.org`;
  const shiftTitle = `E2E Community Lunch ${suffix}`;
  const emergency = 'E2E Contact · (555) 000-1111';

  await signInDemo(page, 'riverside');

  /* 1) Create a program through the modal (with validation). */
  await page.goto('/programs');
  await page.getByTestId('new-program-btn').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByTestId('program-submit').click();
  await expect(page.getByText('Give the program a name.')).toBeVisible();
  await page.getByTestId('program-name').fill(programName);
  await page.getByTestId('program-category').selectOption('food');
  await page.getByTestId('program-summary').fill('A pop-up community lunch run by neighbours, for neighbours.');
  await page.getByTestId('program-submit').click();
  await expect(page).toHaveURL(/\/programs\/node_/);
  await expect(page.locator('.page-title')).toHaveText(programName);
  await expect(page.getByTestId('program-detail')).toContainText('No shifts in this program yet');

  /* 2) Schedule a shift in that program, with the v2 transport flag. */
  await page.getByTestId('program-new-shift').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByTestId('shift-submit').click();
  await expect(page.getByText('Give the shift a clear title.')).toBeVisible();
  await page.getByTestId('shift-title').fill(shiftTitle);
  await page.getByTestId('shift-starts').fill(localInput(3, 11, 0));
  await page.getByTestId('shift-ends').fill(localInput(3, 13, 0));
  await page.getByTestId('shift-location').fill('E2E Community Hall, 1 Test Lane');
  await page.getByTestId('shift-capacity').fill('2');
  await dialog.locator('label.check-row').click(); // transport needed
  await page.getByTestId('shift-notes').fill('Meet at the side entrance; aprons provided.');
  await page.getByTestId('shift-submit').click();
  await expect(page).toHaveURL(/\/shifts\/node_/);
  await expect(page.locator('.hero-title')).toHaveText(shiftTitle);
  await expect(page.getByTestId('transport-badge')).toBeVisible();
  await expect(page.getByTestId('roster-empty')).toBeVisible();
  const shiftUrl = page.url();

  /* 3) Add a volunteer with skills, availability and a v2 emergency contact. */
  await page.goto('/volunteers?new=1');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByTestId('volunteer-submit').click();
  await expect(page.getByText('Add the volunteer’s name.')).toBeVisible();
  await page.getByTestId('volunteer-name').fill(volunteerName);
  await page.getByTestId('volunteer-email').fill(volunteerEmail);
  await page.getByTestId('volunteer-phone').fill('(555) 014-9999');
  await page.getByTestId('volunteer-skill-input').fill('Cooking');
  await page.getByTestId('volunteer-skill-input').press('Enter');
  await page.getByTestId('volunteer-skill-input').fill('Event setup');
  await page.getByTestId('volunteer-skill-input').press('Enter');
  await page.getByRole('dialog').getByText('Saturday mornings', { exact: true }).click();
  await page.getByTestId('volunteer-emergency').fill(emergency);
  await page.getByTestId('volunteer-submit').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Volunteer added' })).toBeVisible();
  await expect(page).toHaveURL(/\/volunteers$/);

  // Directory search + skill filter + v2 emergency contact on the card.
  await page.getByTestId('volunteer-search').fill(suffix);
  await expect(page.getByTestId('volunteer-card')).toHaveCount(1);
  await expect(page.getByTestId('volunteer-card')).toContainText(volunteerName);
  await expect(page.getByTestId('volunteer-card')).toContainText('Cooking');
  await expect(page.getByTestId('volunteer-card')).toContainText(emergency);
  await page.getByTestId('clear-vol-filters').click();
  await page.getByTestId('skill-filter').selectOption('Cooking');
  await expect(page.getByTestId('volunteer-card').filter({ hasText: volunteerName })).toBeVisible();
  await page.getByTestId('clear-vol-filters').click();
  await page.getByTestId('volunteer-search').fill(volunteerName);
  await page.getByTestId('volunteer-card').click();
  await expect(page.getByTestId('volunteer-detail')).toBeVisible();
  await expect(page.getByTestId('emergency-contact')).toHaveText(emergency);
  await expect(page.getByTestId('volunteer-detail')).toContainText('Cooking');

  /* 4) Sign the volunteer up from the shift roster: Signup + both relationships. */
  await page.goto(shiftUrl);
  await expect(page.locator('.hero-title')).toHaveText(shiftTitle);
  await page.getByTestId('add-volunteer-btn').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByTestId('signup-search').fill(volunteerName);
  await expect(page.getByTestId('volunteer-option')).toHaveCount(1);
  await page.getByTestId('volunteer-option').click();
  await page.getByTestId('signup-notes').fill('Signed up by the E2E coordinator.');
  await page.getByTestId('signup-submit').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('roster-row')).toHaveCount(1);
  await expect(page.getByTestId('roster-row')).toContainText(volunteerName);
  await expect(page.getByTestId('roster-row')).toContainText('Confirmed');
  await expect(page.getByTestId('roster-row')).toContainText('2 h');
  await expect(page.getByTestId('roster-row')).toContainText('Signed up by the E2E coordinator.');

  /* 5) Mark attended — seconds become hours credited. */
  await page.getByTestId('mark-attended').click();
  await expect(page.getByTestId('roster-row')).toContainText('Attended');
  await expect(page.getByTestId('roster-row')).toContainText('2 h');

  /* 6) Edit signup: hours + note + status persisted. */
  await page.getByTestId('edit-signup').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByTestId('edit-signup-hours').fill('2.5');
  await page.getByTestId('edit-signup-notes').fill('Stayed to help with the washing up.');
  await page.getByTestId('edit-signup-save').click();
  await expect(page.getByTestId('roster-row')).toContainText('2.5 h');
  await expect(page.getByTestId('roster-row')).toContainText('Stayed to help with the washing up.');

  /* 7) Everything survives a reload (round-tripped through FLXBL). */
  await page.reload();
  await expect(page.getByTestId('roster-row')).toContainText(volunteerName);
  await expect(page.getByTestId('roster-row')).toContainText('2.5 h');
  await expect(page.getByTestId('roster-row')).toContainText('Attended');

  await context.close();
});

test('roster extras: auto-full, repeat next week, CSV export, cancel confirmation + reopen', async () => {
  const { page, context } = await openApp();
  const suffix = String(Date.now()).slice(-6);
  const shiftTitle = `E2E Extra Shift ${suffix}`;
  await signInDemo(page, 'riverside');

  // Fresh shift in an existing program.
  await page.goto('/programs');
  await expect(page.getByTestId('program-card').first()).toBeVisible();
  await page.getByTestId('program-card').first().click();
  await expect(page).toHaveURL(/\/programs\/node_/);
  await page.getByTestId('program-new-shift').click();
  await page.getByTestId('shift-title').fill(shiftTitle);
  await page.getByTestId('shift-starts').fill(localInput(4, 9, 0));
  await page.getByTestId('shift-ends').fill(localInput(4, 10, 0));
  await page.getByTestId('shift-location').fill('E2E Depot, 9 Test Way');
  await page.getByTestId('shift-capacity').fill('2');
  await page.getByTestId('shift-submit').click();
  await expect(page).toHaveURL(/\/shifts\/node_/);
  await expect(page.locator('.hero-title')).toHaveText(shiftTitle);

  // Fill both seats → the shift flips from Open to Full automatically.
  for (const name of ['Maya Okafor', 'Joanne Park']) {
    await page.getByTestId('add-volunteer-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByTestId('signup-search').fill(name);
    await expect(page.getByTestId('volunteer-option')).toHaveCount(1);
    await page.getByTestId('volunteer-option').click();
    await page.getByTestId('signup-submit').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await expect(page.getByTestId('roster-row')).toHaveCount(2);
  await expect(page.locator('.hero-tags')).toContainText('Roster full');
  await expect(page.locator('.hero-tags .badge-full')).toBeVisible();

  // CSV export of the roster.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-roster').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^shiftkind-roster-\d{4}-\d{2}-\d{2}\.csv$/);
  await download.path().catch(() => null); // let the blob download finish before closing the context

  // Repeat next week → a fresh shift with the same title, one week later, and no signups.
  const originalUrl = page.url();
  await page.getByTestId('repeat-shift-btn').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByTestId('shift-title')).toHaveValue(shiftTitle);
  await page.getByTestId('shift-submit').click();
  await expect(page).not.toHaveURL(originalUrl);
  await expect(page.locator('.hero-title')).toHaveText(shiftTitle);
  await expect(page.getByTestId('roster-empty')).toBeVisible();
  await expect(page.getByTestId('transport-badge')).toHaveCount(0);

  // Cancel requires confirmation; "Keep the shift" leaves it open.
  await page.getByTestId('cancel-shift-btn').click();
  await expect(page.getByRole('dialog')).toContainText('Cancel this shift?');
  await page.getByTestId('cancel-shift-keep').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.hero-tags')).not.toContainText('Cancelled');

  await page.getByTestId('cancel-shift-btn').click();
  await page.getByTestId('cancel-shift-confirm').click();
  await expect(page.locator('.hero-tags')).toContainText('Cancelled');
  await expect(page.getByTestId('add-volunteer-btn')).toBeDisabled();
  await expect(page.locator('.cancelled-note')).toBeVisible();

  // Reopen brings it back to Open.
  await page.locator('.cancelled-note .btn-link').click();
  await expect(page.locator('.hero-tags')).not.toContainText('Cancelled');
  await expect(page.getByTestId('add-volunteer-btn')).toBeEnabled();

  await context.close();
});
