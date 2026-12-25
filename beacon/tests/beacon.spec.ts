import { expect, test } from '@playwright/test';
import {
  API_BASE,
  BASE_URL,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  DESKTOP,
  MOBILE,
  apiCleanup,
  apiCreateIncident,
  apiDeleteIncidents,
  apiListIncidents,
  enterRoom,
  expectNoOverflow,
  newBeaconPage,
  readSession,
  signInWithForm,
  uniqueRun,
  waitLive,
  type PageClock,
} from './helpers';

/**
 * Beacon browser tests.
 *
 * Two real browser contexts at 1440×1000 prove the live room end to end over
 * the real local gateway (platform JWT → WebSocket /api/v1/dynamic-gql/ws):
 *  1. raise → live on the other tab ≤5s without reload; update, acknowledge,
 *     resolve, delete-update and delete-signal all propagate; wire shows the
 *     subscription events; local writes are confirmed by their echo; no
 *     console/CSP errors; no token in DOM, URL or logs.
 *  2. reconnect: a signal created while the tab is offline is caught by the
 *     snapshot refetch on reconnect exactly once; an auto-reconnect
 *     (retryable close 4000 → Reconnecting… → Live) resubscribes and refetches;
 *     the room keeps no duplicate ids.
 *  3. 4401: a bad/expired JWT clears the session, asks for the demo login
 *     again and resubscribes with the fresh token.
 *  4. the 24-signal soft cap locks "Raise a signal" at 24 (friendly message,
 *     no dialog) and frees a slot when a signal is deleted live.
 *  5. 390×844: typed-email login, list → detail → back, collapsed wire,
 *     posting an update, no horizontal overflow on any view.
 *
 * Every test uses its own `[e2e <run>]` marker and cleans up through the REST
 * API in `finally`, so the shared dev room returns to 6 signals + 13 updates.
 */

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  // Remove leftovers from an interrupted earlier run (only our own marker).
  try {
    await apiCleanup('[e2e ');
  } catch {
    /* if the backend is not up, the tests fail with a clear login error */
  }
});

test.describe('Beacon live room — two contexts at 1440×1000', () => {
  test('A raises a signal → B sees it live ≤5s; update, ack, resolve and delete propagate; wire is confirmed', async ({
    browser,
  }) => {
    const runId = uniqueRun('live');
    const A = await newBeaconPage(browser, DESKTOP);
    const B = await newBeaconPage(browser, DESKTOP);
    try {
      await enterRoom(A.page);
      await enterRoom(B.page);

      const initialCount = await A.page.getByTestId('incident-item').count();
      expect(initialCount).toBeGreaterThanOrEqual(6);
      expect(initialCount).toBeLessThan(24);

      // --- A raises a signal ------------------------------------------------
      const title = `[e2e ${runId}] Checkout latency spike`;
      const summary = 'p99 checkout latency is 4× baseline in eu-west-1. Card authorisations are slow but succeeding.';
      await A.page.getByTestId('raise-signal-button').click();
      await expect(A.page.getByTestId('raise-signal-dialog')).toBeVisible();
      await A.page.getByTestId('signal-title').fill(title);
      await A.page.getByTestId('signal-summary').fill(summary);
      await A.page.getByTestId('signal-severity').selectOption('SEV2');
      await A.page.getByTestId('signal-service').fill('payments-api');
      await A.page.getByTestId('signal-commander').fill('E2E Commander');
      await A.page.getByTestId('raise-signal-submit').click();

      await expect(A.page.getByTestId('incident-detail-title')).toHaveText(title);
      await expect(A.page.getByTestId('raise-signal-dialog')).toHaveCount(0);
      // The local write is on the wire immediately and is confirmed in place
      // by the matching subscription echo (no second row).
      const confirmedLocal = A.page.locator(
        '[data-testid="wire-item"][data-event="incidentCreated"][data-local="true"][data-confirmed="true"]',
      );
      await expect(confirmedLocal).toHaveCount(1, { timeout: 10_000 });
      await expect(
        A.page.locator('[data-testid="wire-item"][data-event="incidentCreated"][data-entity-id]').filter({ hasText: title }),
      ).toHaveCount(1);

      const raisedAt = Date.now();
      // --- B sees it without a reload, within 5s ---------------------------
      const bItem = B.page.getByTestId('incident-item').filter({ hasText: title });
      await expect(bItem).toBeVisible({ timeout: 5_000 });
      expect(Date.now() - raisedAt).toBeLessThan(5_000);
      await expect(B.page.getByTestId('incident-item')).toHaveCount(initialCount + 1);
      await expect(B.page.getByTestId('incident-detail-title')).not.toHaveText(title);

      // --- B opens it and posts a timeline update --------------------------
      await bItem.click();
      await expect(B.page.getByTestId('incident-detail-title')).toHaveText(title);
      const updateBody = `Update from tab B ${runId}`;
      await B.page.getByTestId('update-body').fill(updateBody);
      await B.page.getByTestId('update-author').fill('B Responder');
      await B.page.getByTestId('update-kind').selectOption('MITIGATION');
      await B.page.getByTestId('post-update-button').click();
      await expect(B.page.getByTestId('update-item').filter({ hasText: updateBody })).toHaveCount(1, {
        timeout: 10_000,
      });
      // A (still on the new signal) gets the update through incidentUpdateCreated
      await expect(A.page.getByTestId('update-item').filter({ hasText: updateBody })).toHaveCount(1, {
        timeout: 5_000,
      });
      await expect(A.page.getByTestId('update-count')).toHaveText('1');

      // --- B acknowledges → A's status chip follows ------------------------
      await B.page.getByTestId('acknowledge-button').click();
      await expect(B.page.getByTestId('incident-detail-status')).toHaveText('Acknowledged', { timeout: 10_000 });
      await expect(A.page.getByTestId('incident-detail-status')).toHaveText('Acknowledged', { timeout: 5_000 });

      // --- A resolves → B's status follows ---------------------------------
      await expect(A.page.getByTestId('resolve-button')).toBeVisible();
      await A.page.getByTestId('resolve-button').click();
      await expect(A.page.getByTestId('incident-detail-status')).toHaveText('Resolved', { timeout: 10_000 });
      await expect(B.page.getByTestId('incident-detail-status')).toHaveText('Resolved', { timeout: 5_000 });
      await expect(B.page.getByTestId('reopen-button')).toBeVisible();

      // --- B deletes the update → disappears on A --------------------------
      await B.page.getByTestId('update-delete-button').first().click();
      await expect(B.page.getByTestId('confirm-dialog')).toBeVisible();
      await B.page.getByTestId('confirm-delete').click();
      await expect(B.page.getByTestId('update-item')).toHaveCount(0, { timeout: 10_000 });
      await expect(A.page.getByTestId('update-item')).toHaveCount(0, { timeout: 5_000 });
      await expect(A.page.getByTestId('updates-empty')).toBeVisible();

      // --- B deletes the signal → gone on A, room back to its initial count -
      await B.page.getByTestId('delete-incident-button').click();
      await expect(B.page.getByTestId('confirm-dialog')).toBeVisible();
      await B.page.getByTestId('confirm-delete').click();
      await expect(B.page.getByTestId('incident-item').filter({ hasText: title })).toHaveCount(0, { timeout: 10_000 });
      await expect(A.page.getByTestId('incident-item').filter({ hasText: title })).toHaveCount(0, { timeout: 5_000 });
      await expect(A.page.getByTestId('incident-item')).toHaveCount(initialCount, { timeout: 10_000 });
      await expect(B.page.getByTestId('incident-item')).toHaveCount(initialCount, { timeout: 10_000 });

      // --- the wire on B shows the whole subscription lifecycle --------------
      for (const kind of [
        'incidentCreated',
        'incidentUpdateCreated',
        'incidentUpdated',
        'incidentUpdateDeleted',
        'incidentDeleted',
      ]) {
        await expect(B.page.locator(`[data-testid="wire-item"][data-event="${kind}"]`).first()).toBeAttached();
      }
      // B's own writes are local rows confirmed by their echoes (not duplicated)
      await expect(
        B.page.locator('[data-testid="wire-item"][data-local="true"][data-confirmed="true"]').first(),
      ).toBeAttached();
      expect(await B.page.locator('[data-testid="wire-item"][data-entity-id]').count()).toBeGreaterThanOrEqual(6);

      // --- no console / CSP errors, and no token in DOM / URL / logs --------
      expect(A.errors, `A console errors:\n${A.errors.join('\n')}`).toEqual([]);
      expect(B.errors, `B console errors:\n${B.errors.join('\n')}`).toEqual([]);

      const session = await readSession(A.page);
      expect(session?.accessToken, 'platform JWT is stored in localStorage').toBeTruthy();
      const token = session!.accessToken!;
      const html = await A.page.content();
      expect(html).not.toContain(token);
      expect(html).not.toMatch(/eyJ[A-Za-z0-9_-]{16,}/);
      expect(A.page.url()).not.toContain(token);
      expect(A.page.url()).not.toContain('token=');
      expect(JSON.stringify(A.all)).not.toContain(token);
      expect(JSON.stringify(B.all)).not.toContain(token);
    } finally {
      await A.context.close();
      await B.context.close();
      await apiCleanup(runId);
    }
  });

  test('reconnect: an event missed offline is caught by refetch once; auto-reconnect resubscribes without duplicates', async ({
    browser,
  }) => {
    const runId = uniqueRun('reconnect');
    const A = await newBeaconPage(browser, DESKTOP);
    try {
      await enterRoom(A.page);
      const initial = await A.page.getByTestId('incident-item').count();
      expect(initial).toBeGreaterThanOrEqual(6);
      expect(initial).toBeLessThan(20);

      const pill = A.page.getByTestId('connection-pill');
      const items = A.page.getByTestId('incident-item');

      // ---- deterministic offline gap: pause the realtime client ----------
      await A.page.evaluate(() => window.__beaconDebug!.pause());
      await expect(pill).toHaveAttribute('data-state', 'offline', { timeout: 5_000 });
      await expect(A.page.getByTestId('live-banner')).toContainText('Offline');

      const missedTitle = `[e2e ${runId}] Missed while offline`;
      const missed = await apiCreateIncident({ title: missedTitle, severity: 'SEV3', service: 'payments-api' });
      await A.page.waitForTimeout(700);
      // The socket is down and nothing polls: the new signal is NOT in the room yet.
      expect(await items.filter({ hasText: missedTitle }).count()).toBe(0);

      // Resume → first connected has needsResync → snapshot refetch catches it, exactly once.
      await A.page.evaluate(() => window.__beaconDebug!.resume());
      await waitLive(A.page);
      await expect(items.filter({ hasText: missedTitle })).toHaveCount(1, { timeout: 10_000 });
      await expect(items).toHaveCount(initial + 1, { timeout: 10_000 });
      await expect(A.page.getByTestId('refetching-indicator')).toHaveCount(0);

      // The resubscribed socket is live: a REST create now arrives as an event (and is not duplicated).
      const liveTitle = `[e2e ${runId}] After resubscribe`;
      const liveRec = await apiCreateIncident({ title: liveTitle, severity: 'SEV4', service: 'web-gateway' });
      await expect(items.filter({ hasText: liveTitle })).toHaveCount(1, { timeout: 5_000 });
      await expect(
        A.page.locator(
          `[data-testid="wire-item"][data-event="incidentCreated"][data-entity-id="${liveRec.id}"]`,
        ),
      ).toHaveCount(1, { timeout: 5_000 });
      await expect(items).toHaveCount(initial + 2, { timeout: 5_000 });

      // ---- auto-reconnect: close the socket with a retryable 4000 ---------
      await A.page.evaluate(() => window.__beaconDebug!.forceDisconnect());
      await expect(pill).toHaveAttribute('data-state', 'reconnecting', { timeout: 5_000 });
      await expect(A.page.getByTestId('live-banner')).toContainText('Live updates paused — reconnecting');

      // A signal created in the reconnect gap must appear exactly once after the
      // wasRetry refetch (or via the live event — whichever wins).
      const gapTitle = `[e2e ${runId}] During reconnect gap`;
      const gapRec = await apiCreateIncident({ title: gapTitle, severity: 'SEV4', service: 'web-gateway' });
      await waitLive(A.page, 20_000);
      await expect(items.filter({ hasText: gapTitle })).toHaveCount(1, { timeout: 10_000 });
      await expect(items).toHaveCount(initial + 3, { timeout: 10_000 });
      await expect(A.page.getByTestId('live-banner')).toHaveCount(0);

      // A fresh subscription event still lands after the reconnect.
      const postTitle = `[e2e ${runId}] After auto reconnect`;
      const postRec = await apiCreateIncident({ title: postTitle, severity: 'SEV4', service: 'web-gateway' });
      await expect(items.filter({ hasText: postTitle })).toHaveCount(1, { timeout: 5_000 });
      await expect(
        A.page.locator(
          `[data-testid="wire-item"][data-event="incidentCreated"][data-entity-id="${postRec.id}"]`,
        ),
      ).toHaveCount(1, { timeout: 5_000 });
      await expect(items).toHaveCount(initial + 4, { timeout: 5_000 });

      // Dedupe by id: every rendered signal id is unique.
      const ids = await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-incident-id')));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(missed.id);
      expect(ids).toContain(gapRec.id);

      expect(A.errors, `console errors:\n${A.errors.join('\n')}`).toEqual([]);
    } finally {
      await A.context.close();
      await apiCleanup(runId);
    }
  });

  test('4401: an invalid JWT clears the session → demo re-login → room resubscribes', async ({ browser }) => {
    const runId = uniqueRun('auth');
    const A = await newBeaconPage(browser, DESKTOP);
    try {
      await enterRoom(A.page);
      const before = await A.page.getByTestId('incident-item').count();

      // Corrupt the stored platform JWT, then force a real reconnect so the
      // gateway answers connection_init with 4401 (unauthorized).
      await A.page.evaluate(() => {
        const key = 'beacon.session.v1';
        const raw = localStorage.getItem(key);
        if (!raw) throw new Error('no stored session');
        const session = JSON.parse(raw) as { accessToken: string };
        session.accessToken = 'not.a.valid.platform.jwt';
        localStorage.setItem(key, JSON.stringify(session));
      });
      await A.page.evaluate(() => window.__beaconDebug!.forceDisconnect());

      // The app clears the session and asks for the demo login again.
      await A.page.getByTestId('login-screen').waitFor({ timeout: 20_000 });
      await expect(A.page.getByTestId('login-notice')).toContainText(/session expired/i);
      expect(await readSession(A.page)).toBeNull();
      expect(await A.page.evaluate(() => localStorage.getItem('beacon.session.v1'))).toBeNull();

      // One-click demo login → new realtime client with the fresh token → resubscribed.
      await A.page.getByTestId('login-demo-card').click();
      await A.page.getByTestId('room').waitFor({ timeout: 30_000 });
      await waitLive(A.page);
      await expect(A.page.getByTestId('incident-item')).toHaveCount(before);

      const freshTitle = `[e2e ${runId}] After re-login`;
      const fresh = await apiCreateIncident({ title: freshTitle, severity: 'SEV4', service: 'web-gateway' });
      await expect(A.page.getByTestId('incident-item').filter({ hasText: freshTitle })).toHaveCount(1, {
        timeout: 5_000,
      });
      await expect(
        A.page.locator(
          `[data-testid="wire-item"][data-event="incidentCreated"][data-entity-id="${fresh.id}"]`,
        ),
      ).toHaveCount(1, { timeout: 5_000 });
      await expect(A.page.getByTestId('connection-pill')).toHaveAttribute('data-state', 'live');

      // The only console noise allowed is the browser's own note about the
      // rejected WebSocket auth attempt (if Chrome logs one) — never an app error.
      const unexpected = A.errors.filter((line) => !/WebSocket|4401|401/i.test(line));
      expect(unexpected, `unexpected console errors:\n${unexpected.join('\n')}`).toEqual([]);
    } finally {
      await A.context.close();
      await apiCleanup(runId);
    }
  });

  test('24-signal soft cap: Raise locks at 24 with a friendly message and frees a slot on a live delete', async ({
    browser,
  }) => {
    const runId = uniqueRun('cap');
    const A = await newBeaconPage(browser, DESKTOP);
    try {
      await enterRoom(A.page);
      const initial = await A.page.getByTestId('incident-item').count();
      expect(initial).toBeLessThan(24);
      expect(await A.page.getByTestId('raise-signal-button').isEnabled()).toBe(true);

      // Fill the room to exactly 24 signals through the real REST API; each
      // create arrives live and updates the list + counter.
      const createdIds: string[] = [];
      for (let i = 0; i < 24 - initial; i++) {
        const rec = await apiCreateIncident({
          title: `[e2e ${runId}] cap fill ${i}`,
          severity: 'SEV4',
          service: 'load-test',
          commander: 'Cap Tester',
        });
        createdIds.push(rec.id);
      }
      await expect(A.page.getByTestId('incident-item')).toHaveCount(24, { timeout: 20_000 });
      await expect(A.page.getByTestId('signal-count')).toContainText('24 / 24 signals');
      await expect(A.page.getByTestId('raise-signal-button')).toBeDisabled();
      await expect(A.page.getByTestId('signal-cap-message')).toContainText('Room full');
      await expect(A.page.getByTestId('signal-cap-message')).toContainText('24 signals');

      // Delete one signal → the live incidentDeleted frees a slot and unlocks Raise.
      await apiDeleteIncidents([createdIds[0]!]);
      await expect(A.page.getByTestId('incident-item')).toHaveCount(23, { timeout: 10_000 });
      await expect(A.page.getByTestId('raise-signal-button')).toBeEnabled({ timeout: 10_000 });
      await expect(A.page.getByTestId('signal-cap-message')).toHaveCount(0);
      await expect(A.page.getByTestId('signal-count')).toContainText('23 / 24 signals');

      expect(A.errors, `console errors:\n${A.errors.join('\n')}`).toEqual([]);
    } finally {
      await A.context.close();
      await apiCleanup(runId);
    }
  });
});

test.describe('Beacon accessibility & focus', () => {
  test('dialogs trap focus, close on Escape and restore focus; every button has an accessible name', async ({
    browser,
  }) => {
    const A = await newBeaconPage(browser, DESKTOP);
    try {
      await enterRoom(A.page);
      const page = A.page;

      // Every visible button exposes a non-empty accessible name (text or aria-label).
      const unnamed = await page.locator('button').evaluateAll((els) =>
        els
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({
            name: (el.getAttribute('aria-label') || el.textContent || '').trim(),
            cls: el.className,
          }))
          .filter((b) => b.name.length === 0),
      );
      expect(unnamed, `buttons without an accessible name: ${JSON.stringify(unnamed)}`).toEqual([]);

      // Open "Raise a signal": focus moves into the dialog and Tab is trapped.
      const raiseBtn = page.getByTestId('raise-signal-button');
      await raiseBtn.click();
      const dialog = page.getByTestId('raise-signal-dialog');
      await expect(dialog).toBeVisible();
      const activeInside = () => page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest('[role="dialog"]')));
      expect(await activeInside()).toBe(true);
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        expect(await activeInside(), `focus escaped the dialog after ${i + 1} Tab presses`).toBe(true);
      }
      await page.keyboard.press('Shift+Tab');
      expect(await activeInside()).toBe(true);

      // Escape closes the dialog and restores focus to the opener.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(raiseBtn).toBeFocused();

      // Delete-signal confirmation: same trap/Escape/restore behaviour, and nothing is deleted.
      const titleBefore = await page.getByTestId('incident-detail-title').innerText();
      const countBefore = await page.getByTestId('incident-item').count();
      const delBtn = page.getByTestId('delete-incident-button');
      await delBtn.click();
      await expect(page.getByTestId('confirm-dialog')).toBeVisible();
      expect(await activeInside()).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
      await expect(delBtn).toBeFocused();
      await expect(page.getByTestId('incident-detail-title')).toHaveText(titleBefore);
      await expect(page.getByTestId('incident-item')).toHaveCount(countBefore);

      expect(A.errors, `console errors:\n${A.errors.join('\n')}`).toEqual([]);
    } finally {
      await A.context.close();
    }
  });
});

test.describe('Beacon at 390×844', () => {
  test('typed-email login → list → detail → post update → back; wire collapsed; no horizontal overflow', async ({
    browser,
  }) => {
    const runId = uniqueRun('mobile');
    const M = await newBeaconPage(browser, MOBILE);
    try {
      await M.page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await M.page.getByTestId('login-screen').waitFor({ timeout: 20_000 });
      await expect(M.page.getByTestId('login-heading')).toHaveText('Beacon');
      await expectNoOverflow(M.page, 'mobile login screen');

      // Sign in with the published demo credentials typed into the form.
      await M.page.getByTestId('login-email').fill(DEMO_EMAIL);
      await M.page.getByTestId('login-password').fill(DEMO_PASSWORD);
      await M.page.getByTestId('login-submit').click();
      await M.page.getByTestId('room').waitFor({ timeout: 30_000 });
      await waitLive(M.page);
      await expect(M.page.getByTestId('incident-item').first()).toBeVisible({ timeout: 15_000 });
      await expectNoOverflow(M.page, 'mobile signal list');

      // List view: detail + wire are not shown; the list fills the width.
      await expect(M.page.getByTestId('incident-detail')).toBeHidden();
      await expect(M.page.getByTestId('live-wire')).toBeHidden();
      const initial = await M.page.getByTestId('incident-item').count();
      expect(initial).toBeGreaterThanOrEqual(6);

      // Open the first signal → detail view with a back button.
      await M.page.getByTestId('incident-item').first().click();
      await expect(M.page.getByTestId('incident-detail')).toBeVisible();
      await expect(M.page.getByTestId('incident-detail-title')).toBeVisible();
      await expect(M.page.getByTestId('mobile-back-button')).toBeVisible();
      await expect(M.page.getByTestId('incident-list')).toBeHidden();
      await expectNoOverflow(M.page, 'mobile signal detail');

      // The wire is a collapsed <details> at 390; opening it shows the wire body.
      const wire = M.page.getByTestId('live-wire');
      expect(await wire.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
      await expect(M.page.getByTestId('wire-item').first()).toBeHidden();
      await M.page.getByTestId('wire-toggle').click();
      expect(await wire.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(true);
      await expect(M.page.getByTestId('wire-empty').or(M.page.getByTestId('wire-list'))).toBeVisible();
      await expectNoOverflow(M.page, 'mobile wire open');

      // Post an update from the sticky composer.
      const body = `Mobile update ${runId}`;
      await M.page.getByTestId('update-body').fill(body);
      await M.page.getByTestId('post-update-button').click();
      await expect(M.page.getByTestId('update-item').filter({ hasText: body })).toHaveCount(1, { timeout: 10_000 });
      await expect(M.page.getByTestId('update-body')).toHaveValue('');
      await expectNoOverflow(M.page, 'mobile after posting');

      // Back to the list.
      await M.page.getByTestId('mobile-back-button').click();
      await expect(M.page.getByTestId('incident-list')).toBeVisible();
      await expect(M.page.getByTestId('incident-detail')).toBeHidden();
      await expect(M.page.getByTestId('incident-item')).toHaveCount(initial);
      await expectNoOverflow(M.page, 'mobile back on the list');

      expect(M.errors, `console errors:\n${M.errors.join('\n')}`).toEqual([]);
    } finally {
      await M.context.close();
      await apiCleanup(runId);
    }
  });
});

// Keep a small sanity check that the helper module's API base is reachable —
// if this fails, every other failure is environmental (backend down).
test('API under test is the local Beacon workspace', async () => {
  const all = await apiListIncidents();
  expect(all.length).toBeGreaterThanOrEqual(6);
  expect(new URL(API_BASE).hostname).toBe('localhost');
});
