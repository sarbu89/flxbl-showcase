import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * HireLoop E2E — real browser (system Chrome, headless) against the dev server
 * on http://localhost:5184 and the local FLXBL API on http://localhost:3001.
 *
 * Coverage:
 *   1. Happy path: sign-in → dashboard (GraphQL funnel) → v2 job fields →
 *      skill search/filter → create candidate → create application → move
 *      stages on the kanban → schedule interview → record outcome →
 *      candidate profile → cursor-paginated list (Next/Previous).
 *   2. Tenant switch: Northstar People sees only its own data; switching back
 *      restores TalentBridge Search.
 *   3. Cross-tenant isolation at the API: Northstar's JWT gets 404 for
 *      TalentBridge records, list results are disjoint and GraphQL returns null.
 *   4. Wrong password shows a clear validation error and stays signed out.
 */

const API = process.env.FLXBL_API_URL || 'http://localhost:3001';
const PASSWORD = 'DemoPass2026!';
const TALENTBRIDGE = 'hireloop.talentbridge@example.com';
const NORTHSTAR = 'hireloop.northstar@example.com';

async function apiLogin(request: APIRequestContext, email: string): Promise<string> {
  // The local stack's auth throttle is shared per IP across all showcase apps;
  // retry once after the advertised window instead of flaking the suite.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await request.post(`${API}/api/v1/auth/login`, {
      data: { email, password: PASSWORD },
      headers: { Accept: 'application/json' },
    });
    if (res.status() === 429) {
      const retryAfter = Number(res.headers()['retry-after']) || 30;
      await new Promise((r) => setTimeout(r, (retryAfter + 2) * 1000));
      continue;
    }
    expect(res.status(), `login ${email}`).toBe(200);
    const json = (await res.json()) as { access_token?: string };
    expect(json.access_token, 'access_token present').toBeTruthy();
    return json.access_token as string;
  }
  throw new Error(`login ${email} still rate-limited after retries`);
}

async function apiMe(request: APIRequestContext, token: string) {
  const res = await request.get(`${API}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status(), '/auth/me').toBe(200);
  return (await res.json()) as { id: string; tenantId: string; email: string };
}

async function apiList(
  request: APIRequestContext,
  token: string,
  entity: string,
  limit = 200,
): Promise<Array<Record<string, unknown>>> {
  const res = await request.post(`${API}/api/v1/dynamic/${entity}/query`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { limit },
  });
  expect(res.status(), `list ${entity}`).toBe(200);
  const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
  return json.data || [];
}

async function clickDemoSignIn(page: Page, tenant: 'talentbridge' | 'northstar') {
  // Login is throttled per IP on the local stack (shared by the parallel
  // showcase apps); if we hit 429, wait out the window and click again.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.getByTestId(`signin-${tenant}`).click();
    try {
      await page.waitForURL(/#\/overview/, { timeout: 8000 });
      return;
    } catch {
      const err = page.getByTestId('login-error');
      if ((await err.count()) > 0 && /Too many/i.test(await err.innerText())) {
        await page.waitForTimeout(32_000);
        continue;
      }
      const text = (await err.count()) > 0 ? await err.innerText() : 'no error shown';
      throw new Error(`Demo sign-in did not reach the overview (${text})`);
    }
  }
  throw new Error('Demo sign-in still rate-limited after retries');
}

async function signInWithDemo(page: Page, tenant: 'talentbridge' | 'northstar') {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
  await clickDemoSignIn(page, tenant);
  await expect(page.getByTestId('funnel-card')).toBeVisible();
}

test.describe('HireLoop', () => {
  test('happy path — sign in, GraphQL insight, directory filters, create candidate + application, move stages, interview loop, pagination', async ({ page }) => {
    const suffix = Date.now().toString(36).slice(-5);
    const candidateName = `Maya E2E ${suffix}`;

    // --- Sign-in screen lists both demo workspaces -------------------------
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
    await expect(page.getByTestId('demo-card-talentbridge')).toContainText('TalentBridge Search');
    await expect(page.getByTestId('demo-card-northstar')).toContainText('Northstar People');
    await expect(page.getByTestId('demo-card-talentbridge')).toContainText('Alex Morgan');
    await expect(page.getByTestId('demo-card-northstar')).toContainText('Riley Chen');
    await page.screenshot({ path: 'screenshots/e2e-01-login.png' });

    // --- One-click demo sign-in + workspace visible in the shell -----------
    await clickDemoSignIn(page, 'talentbridge');
    await expect(page.getByTestId('topbar-workspace-name')).toHaveText('TalentBridge Search');
    await expect(page.getByTestId('sidebar-workspace-name')).toHaveText('TalentBridge Search');
    await expect(page.getByTestId('overview-greeting')).toContainText('Alex');

    // --- Dashboard KPIs + GraphQL stage funnel ------------------------------
    await expect(page.getByTestId('kpi-open-jobs-value')).toHaveText('11');
    await expect(page.getByTestId('funnel-card')).toContainText('GraphQL');
    await expect(page.getByTestId('funnel-count-hired')).not.toHaveText('');
    const hired = Number((await page.getByTestId('funnel-count-hired').textContent())?.trim());
    const sourced = Number((await page.getByTestId('funnel-count-sourced').textContent())?.trim());
    expect(hired).toBeGreaterThanOrEqual(2);
    expect(sourced).toBeGreaterThanOrEqual(5);
    await expect(page.getByTestId('funnel-card')).toContainText('applications tracked');
    await expect(page.getByTestId('source-card')).toContainText('LinkedIn');
    await expect(page.locator('[data-testid^="upcoming-interview-"]').first()).toBeVisible();

    // --- Schema v2: Job.equityBand on the job detail ------------------------
    await page.getByTestId('nav-jobs').click();
    await expect(page.getByTestId('jobs-grid')).toBeVisible();
    await page
      .locator('[data-testid^="job-card-"]')
      .filter({ hasText: 'Senior Product Engineer' })
      .first()
      .click();
    await page.waitForURL(/#\/jobs\/node_/);
    await expect(page.getByTestId('job-applications-table')).toBeVisible();
    await expect(page.locator('.fact').filter({ hasText: 'Equity band' })).toContainText('0.05%');
    await expect(page.locator('.fact').filter({ hasText: 'Equity band' })).toContainText('v2');

    // --- Candidate directory: skills search + skill chip filter ------------
    await page.getByTestId('nav-candidates').click();
    await expect(page.getByTestId('candidate-grid')).toBeVisible();
    await page.getByTestId('candidate-search').fill('Kafka');
    await expect(page.getByTestId('candidate-count')).toContainText('3 of 3 candidates');
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Priyanka Shah' })).toBeVisible();
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Yuki Tanaka' })).toBeVisible();
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Jonas Lindqvist' })).toBeVisible();
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Amara Okafor' })).toHaveCount(0);
    await page.getByTestId('candidate-search').fill('');
    // With a larger talent pool Figma may be beyond the default top-12 chip list; expand it if needed.
    if ((await page.getByTestId('skill-chip-figma').count()) === 0) {
      await page.getByRole('button', { name: /^All \d+ skills$/ }).click();
    }
    await page.getByTestId('skill-chip-figma').click();
    await expect(page.getByTestId('candidate-count')).toContainText('Showing 3 of 3 candidates');
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Ravi Chandran' })).toBeVisible();
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Camille Laurent' })).toBeVisible();
    await page.getByTestId('candidate-clear-filters').click();
    await expect(page.getByTestId('candidate-count')).toContainText(/Showing \d+ of \d+ candidates/);

    // --- Create a candidate (schema v2: visaSponsorship) --------------------
    await page.getByTestId('candidates-new').click();
    await expect(page.getByTestId('new-candidate-modal')).toBeVisible();
    await page.getByTestId('candidate-submit').click(); // empty → validation
    await expect(page.getByTestId('new-candidate-modal')).toContainText('Add the candidate’s full name.');
    await page.getByTestId('candidate-name').fill(candidateName);
    await page.getByTestId('candidate-email').fill(`maya.${suffix}@example.com`);
    await page.getByTestId('candidate-headline').fill('Full-stack engineer · product-minded');
    await page.getByTestId('candidate-location').fill('London');
    await page.getByTestId('candidate-skills').fill('TypeScript, React, Playwright');
    await page.getByTestId('candidate-visa').check();
    await page.getByTestId('candidate-submit').click();
    await expect(page.getByTestId('new-candidate-modal')).toBeHidden();
    await page.getByTestId('candidate-search').fill(candidateName);
    const createdCard = page.locator('[data-testid^="candidate-card-"]').filter({ hasText: candidateName });
    await expect(createdCard).toBeVisible();
    await expect(createdCard).toContainText('Visa');
    await createdCard.click();
    await page.waitForURL(/#\/candidates\/node_/);
    await expect(page.getByRole('heading', { level: 1, name: candidateName })).toBeVisible();
    await expect(page.locator('.visa-badge').first()).toContainText('Visa sponsorship needed');
    await expect(page.getByText('isn’t in a pipeline yet')).toBeVisible();

    // --- Create an application for the new candidate -------------------------
    await page.getByTestId('candidate-add-application').click();
    await expect(page.getByTestId('new-application-modal')).toBeVisible();
    // Candidate is preset from the profile; choose the role explicitly.
    const jobSelect = page.getByTestId('app-job');
    // Let the modal's open-effect settle its defaults before overriding the role (avoids a reset race).
    await expect(jobSelect).not.toHaveValue('');
    const jobValue = await jobSelect.locator('option', { hasText: 'Full-Stack Product Engineer' }).first().getAttribute('value');
    expect(jobValue).toBeTruthy();
    await jobSelect.selectOption(jobValue as string);
    await expect(jobSelect).toHaveValue(jobValue as string);
    await page.getByTestId('app-stage').selectOption('sourced');
    await page.getByTestId('app-score').selectOption('4');
    await page.getByTestId('app-notes').fill('E2E application — strong product instincts.');
    await page.getByTestId('app-submit').click();
    await expect(page.getByTestId('new-application-modal')).toBeHidden();
    await expect(page.locator('[data-testid^="candidate-app-"]').first()).toContainText('Full-Stack Product Engineer');

    // --- Pipeline kanban: find the card and move stage twice ---------------
    await page.getByTestId('nav-pipeline').click();
    await expect(page.getByTestId('kanban-col-sourced')).toBeVisible();
    await page.getByTestId('pipeline-search').fill(candidateName);
    const inSourced = page.getByTestId('kanban-col-sourced').locator('[data-testid^="kanban-card-"]').filter({ hasText: candidateName });
    await expect(inSourced).toBeVisible();
    await expect(page.getByTestId('pipeline-count')).toContainText('1 application');

    await inSourced.locator('select').selectOption('screening');
    await expect(page.getByTestId('toast').filter({ hasText: 'moved to Screening' })).toBeVisible();
    const inScreening = page.getByTestId('kanban-col-screening').locator('[data-testid^="kanban-card-"]').filter({ hasText: candidateName });
    await expect(inScreening).toBeVisible();

    await inScreening.locator('select').selectOption('interview');
    await expect(page.getByTestId('toast').filter({ hasText: 'moved to Interview' })).toBeVisible();
    const inInterview = page.getByTestId('kanban-col-interview').locator('[data-testid^="kanban-card-"]').filter({ hasText: candidateName });
    await expect(inInterview).toBeVisible();
    await page.screenshot({ path: 'screenshots/e2e-02-pipeline.png' });

    // --- Application drawer → schedule interview → record outcome ----------
    await inInterview.locator('.kanban-card-main').click();
    await expect(page.getByTestId('application-drawer')).toBeVisible();
    await expect(page.getByTestId('application-drawer')).toContainText(candidateName);
    await page.getByTestId('drawer-schedule-interview').click();
    await expect(page.getByTestId('schedule-interview-modal')).toBeVisible();
    await page.getByTestId('schedule-interviewer').fill('Alex Morgan');
    await page.getByTestId('schedule-format').selectOption('video');
    await page.getByTestId('schedule-submit').click();
    await expect(page.getByTestId('schedule-interview-modal')).toBeHidden();
    await expect(page.getByTestId('application-drawer')).toBeVisible();
    const recordBtn = page.locator('[data-testid^="drawer-record-outcome-"]').first();
    await expect(recordBtn).toBeVisible();
    await expect(page.locator('[data-testid^="drawer-interview-"]').first()).toContainText('Pending');
    await recordBtn.click();
    await expect(page.getByTestId('record-outcome-modal')).toBeVisible();
    await page.getByTestId('outcome-feedback').fill(''); // validation: feedback required
    await page.getByTestId('outcome-select').selectOption('passed');
    await page.getByTestId('outcome-submit').click();
    await expect(page.getByTestId('record-outcome-modal')).toContainText('Add a short debrief');
    await page.getByTestId('outcome-feedback').fill('Strong product thinking and clean code. Move to final.');
    await page.getByTestId('outcome-submit').click();
    await expect(page.getByTestId('record-outcome-modal')).toBeHidden();
    await expect(page.getByTestId('application-drawer')).toContainText('Passed');
    await expect(page.getByTestId('application-drawer')).toContainText('Strong product thinking and clean code');

    // --- Candidate profile shows application + interview loop --------------
    await page.locator('.drawer-name').click();
    await page.waitForURL(/#\/candidates\/node_/);
    await expect(page.locator('[data-testid^="candidate-app-"]').first()).toContainText('Full-Stack Product Engineer');
    await expect(page.locator('[data-testid^="candidate-interview-"]').first()).toContainText('Passed');
    await expect(page.locator('[data-testid^="candidate-interview-"]').first()).toContainText('Strong product thinking');
    await page.screenshot({ path: 'screenshots/e2e-03-candidate-profile.png' });

    // --- Cursor pagination: pipeline list Next → Previous -------------------
    await page.getByTestId('nav-pipeline').click();
    await page.getByTestId('view-list').click();
    await expect(page.getByTestId('pipeline-table')).toBeVisible();
    await expect(page.getByTestId('pipeline-pager-info')).toContainText('1–8');
    const firstOnPage1 = await page.locator('[data-testid^="pipeline-row-"]').first().locator('.table-person-name').innerText();
    await page.getByTestId('pipeline-next').click();
    await expect(page.getByTestId('pipeline-pager-info')).toContainText('9–16');
    const firstOnPage2 = await page.locator('[data-testid^="pipeline-row-"]').first().locator('.table-person-name').innerText();
    expect(firstOnPage2).not.toBe(firstOnPage1);
    await page.getByTestId('pipeline-prev').click();
    await expect(page.getByTestId('pipeline-pager-info')).toContainText('1–8');
    await expect(page.getByTestId('pipeline-prev')).toBeDisabled();
    // back to the board for any later inspection
    await page.getByTestId('view-board').click();
    await expect(page.getByTestId('kanban-col-interview')).toBeVisible();
  });

  test('tenant switch — Northstar sees only its own data, switching back restores TalentBridge', async ({ page }) => {
    await signInWithDemo(page, 'northstar');
    await expect(page.getByTestId('topbar-workspace-name')).toHaveText('Northstar People');
    await expect(page.getByTestId('sidebar-workspace-name')).toHaveText('Northstar People');
    await expect(page.getByTestId('kpi-open-jobs-value')).toHaveText('14');
    await expect(page.getByTestId('overview-greeting')).toContainText('Riley');

    // Northstar clients are present; TalentBridge clients are not.
    await page.getByTestId('nav-clients').click();
    await expect(page.getByTestId('client-grid')).toBeVisible();
    await expect(page.locator('[data-testid^="client-card-"]').filter({ hasText: 'Aurora Climate Fund' })).toBeVisible();
    await expect(page.locator('[data-testid^="client-card-"]').filter({ hasText: 'Terra Nova Robotics' })).toBeVisible();
    await expect(page.locator('[data-testid^="client-card-"]').filter({ hasText: 'Halcyon Pay' })).toHaveCount(0);
    await expect(page.locator('[data-testid^="client-card-"]').filter({ hasText: 'Loom & Ledger' })).toHaveCount(0);
    await page.locator('[data-testid^="client-roles-toggle-"]').first().click();
    await expect(page.locator('.client-jobs').first()).toBeVisible();
    await page.screenshot({ path: 'screenshots/e2e-04-northstar-clients.png' });

    // Candidate search is tenant-scoped.
    await page.getByTestId('nav-candidates').click();
    await page.getByTestId('candidate-search').fill('Nia Thompson');
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Nia Thompson' })).toBeVisible();
    await page.getByTestId('candidate-search').fill('Amara Okafor');
    await expect(page.getByText('No candidates match those filters')).toBeVisible();
    await expect(page.locator('[data-testid^="candidate-card-"]')).toHaveCount(0);

    // Jobs are tenant-scoped: Northstar's job list never shows TalentBridge's role.
    await page.getByTestId('nav-jobs').click();
    await expect(page.getByTestId('jobs-grid')).toBeVisible();
    await expect(page.locator('[data-testid^="job-card-"]').filter({ hasText: 'Senior Product Engineer' })).toHaveCount(0);
    await expect(page.locator('[data-testid^="job-card-"]').filter({ hasText: 'Head of Curriculum, STEM' })).toBeVisible();

    // Switch workspace → login screen → TalentBridge.
    await page.getByTestId('switch-workspace').click();
    await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
    await expect(page.locator('.login-notice')).toContainText('Signed out');
    // No JWT remains in localStorage after switching.
    const storageKeys = await page.evaluate(() => Object.keys(localStorage));
    expect(storageKeys).not.toContain('hireloop.session.v1');

    await clickDemoSignIn(page, 'talentbridge');
    await expect(page.getByTestId('topbar-workspace-name')).toHaveText('TalentBridge Search');
    await page.getByTestId('nav-candidates').click();
    await page.getByTestId('candidate-search').fill('Amara Okafor');
    await expect(page.locator('[data-testid^="candidate-card-"]').filter({ hasText: 'Amara Okafor' })).toBeVisible();
    await page.getByTestId('candidate-search').fill('Nia Thompson');
    await expect(page.getByText('No candidates match those filters')).toBeVisible();
  });

  test('cross-tenant isolation — tenant B JWT gets 404 for tenant A records', async ({ request }) => {
    const tokenA = await apiLogin(request, TALENTBRIDGE);
    const tokenB = await apiLogin(request, NORTHSTAR);
    const meA = await apiMe(request, tokenA);
    const meB = await apiMe(request, tokenB);
    expect(meA.tenantId).not.toBe(meB.tenantId);

    const jobsA = await apiList(request, tokenA, 'Job');
    const jobsB = await apiList(request, tokenB, 'Job');
    expect(jobsA.length).toBeGreaterThan(0);
    expect(jobsB.length).toBeGreaterThan(0);

    // Tenant A's ids never appear in tenant B's list; job titles are distinct.
    const idsA = new Set(jobsA.map((j) => j.id as string));
    expect(jobsB.some((j) => idsA.has(j.id as string))).toBe(false);
    expect(jobsB.some((j) => j.title === 'Senior Product Engineer')).toBe(false);
    expect(jobsA.some((j) => j.title === 'Head of Curriculum, STEM')).toBe(false);

    // B's token asking for A's records by id → 404 (no resource enumeration).
    const targetJob = jobsA[0];
    const foreignJob = await request.get(`${API}/api/v1/dynamic/Job/${targetJob.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(foreignJob.status()).toBe(404);

    const appsA = await apiList(request, tokenA, 'Application');
    const candsA = await apiList(request, tokenA, 'Candidate');
    const foreignApp = await request.get(`${API}/api/v1/dynamic/Application/${appsA[0].id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(foreignApp.status()).toBe(404);
    const foreignCand = await request.get(`${API}/api/v1/dynamic/Candidate/${candsA[0].id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(foreignCand.status()).toBe(404);

    // B can read its own record — the 404s above are isolation, not a broken token.
    const ownJob = await request.get(`${API}/api/v1/dynamic/Job/${jobsB[0].id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(ownJob.status()).toBe(200);
    const ownJobBody = (await ownJob.json()) as { id: string };
    expect(ownJobBody.id).toBe(jobsB[0].id);

    // GraphQL: B's tenant context resolves A's job id to null.
    const gqlB = await request.post(`${API}/api/v1/dynamic-gql/${meB.tenantId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { query: `query { job(id: "${targetJob.id}") { id title } }` },
    });
    const gqlBJson = (await gqlB.json()) as { data?: { job?: unknown }; errors?: Array<{ message: string }> };
    expect(gqlBJson.data?.job ?? null).toBeNull();

    // A's token pointed at B's tenant path must not leak B's data either.
    const crossTenant = await request.post(`${API}/api/v1/dynamic-gql/${meB.tenantId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { query: `query { job(id: "${jobsB[0].id}") { id title } }` },
    });
    if (crossTenant.status() === 200) {
      const body = (await crossTenant.json()) as { data?: { job?: unknown } };
      expect(body.data?.job ?? null).toBeNull();
    } else {
      expect([401, 403, 404]).toContain(crossTenant.status());
    }
  });

  test('sign-in rejects a wrong password with a clear error and stays signed out', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
    await page.getByTestId('login-email').fill(TALENTBRIDGE);
    await page.getByTestId('login-password').fill('DefinitelyNotThePassword!');
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-error')).toContainText('don’t match a workspace');
    await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
    expect(page.url()).not.toContain('#/overview');
    const storageKeys = await page.evaluate(() => Object.keys(localStorage));
    expect(storageKeys).not.toContain('hireloop.session.v1');
  });
});
