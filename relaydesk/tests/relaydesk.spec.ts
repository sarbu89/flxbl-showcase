import fs from 'node:fs';
import {
  test,
  expect,
  ACCOUNTS,
  PASSWORD,
  readStoredToken,
  shot,
  cleanupCreated,
} from './fixtures';

/**
 * RelayDesk E2E — the real demo path against the running FLXBL backend.
 *
 * Design notes:
 *  - The sign-in screen is exercised for real (demo account card + manual form).
 *    Other tests would normally re-login, but the auth endpoint is throttled at
 *    10 attempts/min per IP, so the happy path runs as one continuous user journey
 *    in the same browser context.
 *  - Everything created through the UI / API is removed again in `finally` via the
 *    tenant-scoped Dynamic API, so the seeded demo data stays reviewable.
 *  - `tests/fixtures.ts` launches Chrome with
 *    chromium.launch({ channel: 'chrome', headless: true }).
 */

const stamp = 'zq' + Date.now().toString(36).replace(/[0-9]/g, (c) => 'abcdefghij'[Number(c)]);
const feedbackTitle = `E2E ${stamp} — Offline arrival notifications`;
const editedTitle = `${feedbackTitle} (edited)`;
const clientName = `E2E Client ${stamp}`;
const projectName = `E2E Portal ${stamp}`;
const commentBody = 'E2E follow-up: confirm the arrival copy with the front desk before we commit.';

test.describe('RelayDesk E2E — Northwind happy path', () => {
  test('sign in → GraphQL dashboard → create feedback (v2) → vote/comment/edit/move → list search/filter/sort/pagination/CSV → roadmap move → create client & project', async ({
    app,
    api,
  }) => {
    const created: Array<{ entity: 'Feedback' | 'Project' | 'Client'; id: string }> = [];
    let token = '';

    try {
      // ---------------------------------------------------------------- sign in
      await app.goto('/');
      await expect(app.getByTestId('demo-northwind')).toContainText('Northwind Digital');
      await expect(app.getByTestId('demo-bluepeak')).toContainText('Bluepeak Studio');
      await expect(app.locator('.login-foot')).toContainText(PASSWORD);
      await expect(app.getByTestId('login-email')).toBeVisible();
      await expect(app.getByTestId('login-password')).toBeVisible();
      await shot(app, 'playwright-01-login.png', false);

      await app.getByTestId('demo-northwind').click();
      await app.waitForFunction(() => window.location.hash === '#/overview');
      await expect(app.getByTestId('workspace-name')).toContainText('Northwind Digital');
      await expect(app.locator('.page-title')).toContainText('Northwind Digital');
      token = await readStoredToken(app);
      expect(token.length).toBeGreaterThan(20);

      // ------------------------------------------------------- dashboard insight
      await expect(app.locator('.stat-card')).toHaveCount(4);
      await expect(app.locator('.stat-card .stat-value').first()).not.toHaveText('0');
      await expect(app.locator('.insight-card')).toContainText('GraphQL insight');
      await expect(app.locator('.insight-card .top-list li')).toHaveCount(5);
      await expect(app.locator('.insight-card .insight-figures .figure')).toHaveCount(3);
      await expect(app.locator('.graphql-chip')).toContainText('client.graphql');
      await expect(app.locator('.pipeline-card .bar-list li')).toHaveCount(6);
      await expect(app.locator('.mix-card .bar-list li')).toHaveCount(4);
      await expect(app.locator('.activity-list .activity-row').first()).toBeVisible();
      await shot(app, 'playwright-02-overview.png');

      // ------------------------------------------ create feedback with v2 fields
      await app.getByTestId('new-feedback').click();
      const modal = app.getByTestId('feedback-modal');
      await expect(modal).toBeVisible();
      // client-side validation: empty headline must be rejected
      await modal.getByTestId('fb-submit').click();
      await expect(modal.locator('.field-error').first()).toContainText('short headline');

      await modal.getByTestId('fb-title').fill(feedbackTitle);
      await modal.getByTestId('fb-detail').fill('Guests should get a nudge before their arrival window opens.');
      await modal.getByTestId('fb-project').selectOption({ label: 'Guest Journey Portal' });
      await modal.getByTestId('fb-status').selectOption('triage');
      await modal.getByTestId('fb-priority').selectOption('high');
      await modal.getByTestId('fb-impact').selectOption('large');
      await modal.getByTestId('fb-source').selectOption('client');
      await modal.getByTestId('fb-votes').fill('2');
      await modal.getByTestId('fb-quarter').fill('2027 Q2');
      await modal.getByTestId('fb-confidence').selectOption('medium');
      await shot(app, 'playwright-08-new-feedback-modal.png', false);
      await modal.getByTestId('fb-submit').click();

      await app.waitForFunction(() => /^#\/feedback\/node_/.test(window.location.hash), null, { timeout: 30000 });
      await expect(modal).toBeHidden();
      await expect(app.locator('.detail-title')).toHaveText(feedbackTitle);
      const feedbackId = await app.evaluate(() => window.location.hash.split('/').pop() as string);
      expect(feedbackId.startsWith('node_')).toBe(true);
      created.push({ entity: 'Feedback', id: feedbackId });

      // linked project + client came back via the graph
      await expect(app.locator('.detail-meta')).toContainText('Guest Journey Portal');
      await expect(app.locator('.detail-meta')).toContainText('Harbor & Pine Hospitality');
      // v2 fields
      await expect(app.getByTestId('routing-facts')).toContainText('2027 Q2');
      await expect(app.getByTestId('routing-facts')).toContainText('Medium confidence');

      // ------------------------------------------------------------------- vote
      const voteBtn = app.getByTestId('vote-button');
      await expect(voteBtn).toContainText('Vote · 2');
      await voteBtn.click();
      await expect(voteBtn).toContainText('Voted · 3');

      // ---------------------------------------------------------------- comment
      await app.getByTestId('comment-body').fill(commentBody);
      await app.getByTestId('comment-internal').check();
      await app.getByTestId('comment-submit').click();
      const comment = app.locator('.comment').filter({ hasText: 'confirm the arrival copy' });
      await expect(comment).toHaveCount(1);
      await expect(comment).toContainText('Internal note');
      await expect(comment).toContainText('Maya Chen');
      await expect(app.locator('#comments-title .count-pill')).toHaveText('1');

      // ------------------------------------------------- edit incl. v2 fields
      await app.getByTestId('edit-feedback').click();
      const editModal = app.getByTestId('feedback-modal');
      await expect(editModal).toBeVisible();
      await expect(editModal.getByTestId('fb-title')).toHaveValue(feedbackTitle);
      await editModal.getByTestId('fb-title').fill(editedTitle);
      await editModal.getByTestId('fb-quarter').fill('2027 Q3');
      await editModal.getByTestId('fb-confidence').selectOption('high');
      await editModal.getByTestId('fb-priority').selectOption('urgent');
      await editModal.getByTestId('fb-submit').click();
      await expect(editModal).toBeHidden();
      await expect(app.locator('.detail-title')).toHaveText(editedTitle);
      await expect(app.getByTestId('routing-facts')).toContainText('2027 Q3');
      await expect(app.getByTestId('routing-facts')).toContainText('High confidence');
      await expect(app.locator('.detail-badges')).toContainText('Urgent priority');

      // ----------------------------------------------- move status on detail
      await app.getByTestId('detail-status').selectOption('planned');
      await expect(app.locator('.detail-badges .badge-status')).toContainText('Planned');
      await expect(app.locator('.detail-badges .badge-status')).toHaveClass(/status-planned/);
      await shot(app, 'playwright-03-feedback-detail.png');

      // ------------------------------------- everything persisted after reload
      await app.reload();
      await expect(app.locator('.detail-title')).toHaveText(editedTitle);
      await expect(app.getByTestId('routing-facts')).toContainText('2027 Q3');
      await expect(app.getByTestId('routing-facts')).toContainText('High confidence');
      await expect(app.locator('.comment').filter({ hasText: 'confirm the arrival copy' })).toHaveCount(1);

      // -------------------------------------------------- list: cursor paging
      await app.getByTestId('nav-feedback').click();
      const cards = app.locator('[data-testid="feedback-card"]');
      await expect(cards).toHaveCount(6);
      const votesPage1 = (await cards.locator('.vote-n').allInnerTexts()).map(Number);
      expect(votesPage1).toEqual([...votesPage1].sort((a, b) => b - a));
      const firstPageTitles = (await cards.locator('.fb-title').allInnerTexts()).map((t) => t.trim());
      await expect(app.getByTestId('load-more')).toBeVisible();
      await shot(app, 'playwright-04-feedback-list.png');
      await app.getByTestId('load-more').click();
      await expect(cards).toHaveCount(12);
      const loadedTitles = (await cards.locator('.fb-title').allInnerTexts()).map((t) => t.trim());
      expect(loadedTitles.slice(0, 6)).toEqual(firstPageTitles);
      expect(new Set(loadedTitles).size).toBe(12);

      // ------------------------------------- fulltext search + empty state
      await app.getByTestId('feedback-search').fill(stamp);
      await expect(cards).toHaveCount(1);
      await expect(cards.first().locator('.fb-title')).toHaveText(editedTitle);

      await app.getByTestId('feedback-search').fill('arrival');
      await expect
        .poll(async () => {
          const texts = await cards.allInnerTexts();
          return texts.length > 0 && texts.every((t) => /arrival/i.test(t));
        })
        .toBe(true);

      await app.getByTestId('feedback-search').fill('zzzznosuchfeedbackterm');
      await expect(app.getByTestId('feedback-empty')).toBeVisible();
      await expect(app.getByTestId('feedback-empty')).toContainText('No feedback matches these filters');
      await app.getByTestId('feedback-search').fill('');
      await expect(cards).toHaveCount(6);

      // ---------------------------------------------- priority + project filter
      await app.getByTestId('filter-priority').selectOption('urgent');
      await expect
        .poll(async () => {
          const badges = await cards.locator('.badge-priority').allInnerTexts();
          return badges.length > 0 && badges.every((b) => b.trim() === 'Urgent');
        })
        .toBe(true);
      await app.getByTestId('clear-filters').click();
      await expect(cards).toHaveCount(6);

      await app.getByTestId('filter-project').selectOption({ label: 'Guest Journey Portal' });
      await expect
        .poll(async () => {
          const chips = await cards.locator('.chip-btn').allInnerTexts();
          return chips.length > 0 && chips.every((c) => c.includes('Guest Journey Portal'));
        })
        .toBe(true);
      await expect(cards.filter({ hasText: stamp })).toHaveCount(1);
      await app.getByTestId('clear-filters').click();
      await expect(cards).toHaveCount(6);

      // ---------------------------------------------------------------- sorting
      await app.getByTestId('filter-sort').selectOption('newest');
      await expect(cards.first().locator('.fb-title')).toHaveText(editedTitle);
      await app.getByTestId('filter-sort').selectOption('updated');
      await expect(cards.first().locator('.fb-title')).toHaveText(editedTitle);
      await app.getByTestId('clear-filters').click();
      await expect(cards).toHaveCount(6);

      // ------------------------------------------------------------- CSV export
      await app.getByTestId('feedback-search').fill(stamp);
      await expect(cards).toHaveCount(1);
      const [download] = await Promise.all([
        app.waitForEvent('download'),
        app.getByTestId('export-csv').click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/^relaydesk-feedback-\d{4}-\d{2}-\d{2}\.csv$/);
      const csvPath = await download.path();
      expect(csvPath).toBeTruthy();
      const csv = fs.readFileSync(csvPath as string, 'utf8');
      expect(csv).toContain('targetQuarter,confidence,project,client');
      expect(csv).toContain(editedTitle);
      expect(csv).toContain('2027 Q3');
      expect(csv).toContain('Guest Journey Portal');
      expect(csv).toContain('Harbor & Pine Hospitality');
      await app.getByTestId('feedback-search').fill('');
      await expect(cards).toHaveCount(6);

      // ------------------------------------------------------- roadmap: move card
      await app.getByTestId('nav-roadmap').click();
      const board = app.getByTestId('roadmap-board');
      await expect(board).toBeVisible();
      await expect(app.locator('.board-col')).toHaveCount(6);
      const plannedCard = app.getByTestId('roadmap-col-planned').locator('.road-card').filter({ hasText: editedTitle });
      await expect(plannedCard).toHaveCount(1);

      await app.getByTestId('roadmap-search').fill(stamp);
      await expect(app.locator('.road-card')).toHaveCount(1);
      await app.getByTestId('roadmap-clear').click();
      await expect(app.locator('.road-card').filter({ hasText: editedTitle })).toHaveCount(1);

      await app.getByTestId('roadmap-priority').selectOption('urgent');
      await expect
        .poll(async () => {
          const badges = await app.locator('.road-card .badge-priority').allInnerTexts();
          return badges.length > 0 && badges.every((b) => b.trim() === 'Urgent');
        })
        .toBe(true);
      await app.getByTestId('roadmap-clear').click();

      const cardToMove = app.locator('.road-card').filter({ hasText: editedTitle });
      await cardToMove.locator('[data-testid="move-status"]').selectOption('in_progress');
      await expect(
        app.getByTestId('roadmap-col-in_progress').locator('.road-card').filter({ hasText: editedTitle }),
      ).toHaveCount(1);
      await expect(
        app.getByTestId('roadmap-col-planned').locator('.road-card').filter({ hasText: editedTitle }),
      ).toHaveCount(0);
      await shot(app, 'playwright-05-roadmap.png');
      await app.reload();
      await expect(app.getByTestId('roadmap-board')).toBeVisible();
      await expect(
        app.getByTestId('roadmap-col-in_progress').locator('.road-card').filter({ hasText: editedTitle }),
      ).toHaveCount(1);

      // -------------------------------------------------- create client + project
      await app.getByTestId('nav-clients').click();
      await expect(app.locator('[data-testid="client-card"]').first()).toBeVisible();
      await app.getByTestId('new-client').click();
      const clientModal = app.getByTestId('client-modal');
      await expect(clientModal).toBeVisible();
      await clientModal.getByTestId('client-submit').click();
      await expect(clientModal.locator('.field-error').first()).toBeVisible();
      await clientModal.getByTestId('client-name').fill(clientName);
      await clientModal.getByTestId('client-industry').fill('Robotics');
      await clientModal.getByTestId('client-email').fill(`e2e-${stamp}@example.com`);
      await clientModal.getByTestId('client-notes').fill('Created by the Playwright happy-path test.');
      await clientModal.getByTestId('client-submit').click();
      await expect(clientModal).toBeHidden();

      let clientCard = app.locator('[data-testid="client-card"]').filter({ hasText: clientName });
      await expect(clientCard).toHaveCount(1);
      const clientId = await clientCard.getAttribute('data-client-id');
      expect(clientId).toBeTruthy();
      created.push({ entity: 'Client', id: clientId as string });

      await clientCard.getByTestId('client-add-project').click();
      const projectModal = app.getByTestId('project-modal');
      await expect(projectModal).toBeVisible();
      await projectModal.getByTestId('project-name').fill(projectName);
      await projectModal.getByTestId('project-summary').fill('A test engagement created by the E2E run.');
      await projectModal.getByTestId('project-owner').fill('Maya Chen');
      await projectModal.getByTestId('project-status').selectOption('active');
      await projectModal.getByTestId('project-date').fill('2027-06-30');
      await projectModal.getByTestId('project-submit').click();
      await expect(projectModal).toBeHidden();

      clientCard = app.locator('[data-testid="client-card"]').filter({ hasText: clientName });
      await expect(clientCard).toContainText(projectName);
      await expect(clientCard).toContainText('30 Jun 2027');
      await shot(app, 'playwright-06-clients.png');

      await app.getByTestId('nav-projects').click();
      const projectCard = app.locator('[data-testid="project-card"]').filter({ hasText: projectName });
      await expect(projectCard).toHaveCount(1);
      const projectId = await projectCard.getAttribute('data-project-id');
      expect(projectId).toBeTruthy();
      created.push({ entity: 'Project', id: projectId as string });
      await expect(projectCard).toContainText(clientName);
      await shot(app, 'playwright-07-projects.png');

      await projectCard.locator('.proj-feedback-link').click();
      await expect(app.locator('.page-title')).toHaveText('Every signal, in one list');
      await expect(app.getByTestId('feedback-empty')).toBeVisible();
      await expect(app.getByTestId('filter-project')).toHaveValue(projectId as string);
      await app.getByTestId('clear-filters').click();
      await expect(app.locator('[data-testid="feedback-card"]').first()).toBeVisible();
    } finally {
      if (token) await cleanupCreated(api, token, created);
    }
  });
});

test.describe('RelayDesk E2E — manual sign-in, workspace switch, tenant isolation', () => {
  test('wrong password is rejected, manual sign-in persists across reload, switch workspace clears the session, and tenants cannot read each other', async ({
    app,
    api,
  }) => {
    await app.goto('/');
    await expect(app.getByTestId('demo-northwind')).toBeVisible();

    // ----- manual sign-in form: wrong password -> friendly error, no session
    await app.getByTestId('login-email').fill(ACCOUNTS.northwind.email);
    await app.getByTestId('login-password').fill('definitely-not-the-password');
    await app.getByTestId('login-submit').click();
    await expect(app.locator('.login-error')).toBeVisible();
    await expect(app.locator('.login-error')).toContainText('do not match');
    expect(await readStoredToken(app)).toBe('');

    await app.getByTestId('login-password').fill(PASSWORD);
    await app.getByTestId('login-submit').click();
    await app.waitForFunction(() => window.location.hash === '#/overview');
    await expect(app.getByTestId('workspace-name')).toContainText('Northwind Digital');
    await expect(app.locator('.page-title')).toContainText('Northwind Digital');
    const tokenA = await readStoredToken(app);
    expect(tokenA.length).toBeGreaterThan(20);

    // reload validates the stored JWT via /api/v1/auth/me and keeps the session
    await app.reload();
    await expect(app.getByTestId('workspace-name')).toContainText('Northwind Digital');
    await expect(app.locator('.stat-card').first()).toBeVisible();

    // open a Northwind feedback record (capture its id + headline)
    await app.getByTestId('nav-feedback').click();
    const firstCard = app.locator('[data-testid="feedback-card"]').first();
    await expect(firstCard).toBeVisible();
    const northwindTitle = (await firstCard.locator('.fb-title').innerText()).trim();
    const northwindId = (await firstCard.getAttribute('data-feedback-id')) as string;
    expect(northwindId.length).toBeGreaterThan(10);
    await firstCard.locator('.fb-title').click();
    await expect(app.locator('.detail-title')).toHaveText(northwindTitle);

    // ----- switch workspace: session cleared, sign-in screen lists both demos
    await app.getByTestId('switch-workspace').click();
    await expect(app.getByTestId('demo-northwind')).toBeVisible();
    await expect(app.getByTestId('demo-bluepeak')).toBeVisible();
    await expect(app.getByTestId('workspace-name')).toHaveCount(0);
    expect(await app.evaluate(() => localStorage.getItem('relaydesk.auth.v1'))).toBeNull();

    // ----- sign in to the other tenant from its demo card
    await app.getByTestId('demo-bluepeak').click();
    await app.waitForFunction(() => window.location.hash === '#/overview');
    await expect(app.getByTestId('workspace-name')).toContainText('Bluepeak Studio');
    await expect(app.locator('.page-title')).toContainText('Bluepeak Studio');
    const tokenB = await readStoredToken(app);
    expect(tokenB.length).toBeGreaterThan(20);
    expect(tokenB).not.toBe(tokenA);
    await shot(app, 'playwright-09-bluepeak-overview.png');

    // Bluepeak's inbox never shows Northwind records
    await app.getByTestId('nav-feedback').click();
    await expect(app.locator('[data-testid="feedback-card"]').first()).toBeVisible();
    const blueFirst = app.locator('[data-testid="feedback-card"]').first();
    const blueFeedbackId = (await blueFirst.getAttribute('data-feedback-id')) as string;
    expect(blueFeedbackId).not.toBe(northwindId);
    const blueTitles = (await app.locator('[data-testid="feedback-card"] .fb-title').allInnerTexts()).map((t) => t.trim());
    expect(blueTitles).not.toContain(northwindTitle);

    // fulltext search for the Northwind headline never returns the Northwind record
    // (search may match shared words like "intake" against Bluepeak's own feedback)
    await app.getByTestId('feedback-search').fill(northwindTitle);
    await expect(app.locator('.result-line')).toContainText('matching');
    await expect(app.locator('.result-line')).toContainText('Showing');
    const searchIds = await app
      .locator('[data-testid="feedback-card"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-feedback-id')));
    expect(searchIds).not.toContain(northwindId);
    expect(searchIds.length).toBeLessThanOrEqual(6);

    // pasting a Northwind record id into a Bluepeak session renders "not found"
    await app.evaluate((id) => {
      window.location.hash = `#/feedback/${id}`;
    }, northwindId);
    await expect(app.getByTestId('feedback-not-found')).toBeVisible();
    await expect(app.getByTestId('feedback-not-found')).toContainText('Bluepeak Studio');
    await shot(app, 'playwright-10-cross-tenant-not-found.png', false);

    // ----- API isolation, both directions (using the real browser-issued JWTs)
    const crossB = await api.get(`/api/v1/dynamic/Feedback/${northwindId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossB.status()).toBe(404);

    const crossA = await api.get(`/api/v1/dynamic/Feedback/${blueFeedbackId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(crossA.status()).toBe(404);

    // controls: each token can read its own tenant's record
    const ownA = await api.get(`/api/v1/dynamic/Feedback/${northwindId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(ownA.status()).toBe(200);

    const ownB = await api.get(`/api/v1/dynamic/Feedback/${blueFeedbackId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(ownB.status()).toBe(200);

    // cross-tenant REST query: Bluepeak's list must not contain the Northwind id
    const blueListRes = await api.post('/api/v1/dynamic/Feedback/query', {
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      data: { limit: 100 },
    });
    expect(blueListRes.status()).toBe(200);
    const blueList = (await blueListRes.json()) as { data: Array<{ id: string }> };
    expect(blueList.data.length).toBeGreaterThan(0);
    expect(blueList.data.some((f) => f.id === northwindId)).toBe(false);
  });
});
