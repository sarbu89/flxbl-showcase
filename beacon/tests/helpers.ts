import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

// Playwright's loader does not accept a bare JSON import attribute, so read the
// published demo config from disk (same file the app's demo card mirrors).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const provision = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'provision.config.json'), 'utf8')) as {
  password: string;
  tenants: Array<{ key: string; label: string; tenantName: string; email: string; fullName: string }>;
};

export const BASE_URL = process.env.BEACON_BASE_URL ?? 'http://localhost:5187/beacon/';
export const API_BASE = (process.env.BEACON_API_BASE ?? 'http://localhost:3001').replace(/\/+$/, '');
export const DEMO_TENANT = provision.tenants[0]!;
export const DEMO_EMAIL = DEMO_TENANT.email;
export const DEMO_PASSWORD = provision.password;

export const DESKTOP = { width: 1440, height: 1000 };
export const MOBILE = { width: 390, height: 844 };

export interface BeaconDebug {
  pause(): void;
  resume(): void;
  reconnect(): void;
  forceDisconnect(): void;
  status(): string;
  state(): {
    connection: string;
    loadState: string;
    incidents: number;
    updates: number;
    wireTotal: number;
    selectedId: string | null;
  };
}

declare global {
  interface Window {
    __beaconDebug?: BeaconDebug;
  }
}

/** A page plus every console message / page error it emitted. */
export interface PageClock {
  page: Page;
  context: BrowserContext;
  errors: string[];
  all: string[];
}

export async function newBeaconPage(browser: Browser, viewport = DESKTOP): Promise<PageClock> {
  const context = await browser.newContext({
    viewport,
    baseURL: BASE_URL,
    // The room stores only a platform JWT in localStorage; nothing is preloaded.
    storageState: undefined,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const all: string[] = [];
  page.on('console', (msg) => {
    const line = `[${msg.type()}] ${msg.text()}`;
    all.push(line);
    if (msg.type() === 'error') errors.push(line);
  });
  page.on('pageerror', (err) => {
    const line = `[pageerror] ${err.message}`;
    all.push(line);
    errors.push(line);
  });
  return { page, context, errors, all };
}

/** Wait until the connection pill reports `live`. */
export async function waitLive(page: Page, timeout = 25_000): Promise<void> {
  await page.waitForFunction(
    () => document.querySelector('[data-testid="connection-pill"]')?.getAttribute('data-state') === 'live',
    undefined,
    { timeout },
  );
}

/** Sign in with the published demo card and wait for the seeded room to be live. */
export async function enterRoom(page: Page): Promise<void> {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('login-screen').waitFor({ timeout: 20_000 });
  await page.getByTestId('login-demo-card').click();
  await page.getByTestId('room').waitFor({ timeout: 30_000 });
  await waitLive(page);
  await page.getByTestId('incident-item').first().waitFor({ timeout: 15_000 });
}

export async function signInWithForm(page: Page, email = DEMO_EMAIL, password = DEMO_PASSWORD): Promise<void> {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('login-screen').waitFor({ timeout: 20_000 });
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await page.getByTestId('room').waitFor({ timeout: 30_000 });
  await waitLive(page);
}

export async function readSession(page: Page): Promise<{ accessToken?: string; tenantId?: string; userId?: string } | null> {
  return page.evaluate(() => {
    try {
      const raw = localStorage.getItem('beacon.session.v1');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
}

/** Assert the document is not wider than the viewport (390px) at this moment. */
export async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(m.doc, `${label}: document scrollWidth ${m.doc} > viewport ${m.inner}`).toBeLessThanOrEqual(m.inner + 1);
  expect(m.body, `${label}: body scrollWidth ${m.body} > viewport ${m.inner}`).toBeLessThanOrEqual(m.inner + 1);
}

export function uniqueRun(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/* -------------------------------------------------------------------------- */
/* REST helpers (run in Node against the local backend, not the browser)      */
/* -------------------------------------------------------------------------- */

interface IncidentRow {
  id: string;
  title: string;
  [key: string]: unknown;
}

interface UpdateRow {
  id: string;
  incidentId: string;
  body: string;
  [key: string]: unknown;
}

let cachedToken: string | null = null;

export async function apiToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
  });
  const json = (await res.json().catch(() => null)) as { access_token?: string; message?: string } | null;
  if (!res.ok || !json?.access_token) {
    throw new Error(`apiToken: login failed (HTTP ${res.status}). Is the local backend running on :3001?`);
  }
  cachedToken = json.access_token;
  return cachedToken;
}

async function apiJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await apiToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    throw new Error(`apiJson ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return json as T;
}

export async function apiListIncidents(): Promise<IncidentRow[]> {
  const r = await apiJson<{ data?: IncidentRow[] }>('POST', '/api/v1/dynamic/Incident/query', { limit: 200 });
  return r.data ?? [];
}

export async function apiListUpdates(): Promise<UpdateRow[]> {
  const r = await apiJson<{ data?: UpdateRow[] }>('POST', '/api/v1/dynamic/IncidentUpdate/query', { limit: 500 });
  return r.data ?? [];
}

export async function apiCreateIncident(fields: {
  title: string;
  summary?: string;
  severity?: 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
  status?: 'OPEN' | 'ACKNOWLEDGED' | 'MITIGATING' | 'RESOLVED';
  service?: string;
  commander?: string;
}): Promise<IncidentRow> {
  const payload: Record<string, unknown> = {
    title: fields.title,
    severity: fields.severity ?? 'SEV3',
    status: fields.status ?? 'OPEN',
    service: fields.service ?? 'payments-api',
    commander: fields.commander ?? 'E2E API',
    openedAt: new Date().toISOString(),
  };
  if (fields.summary) payload.summary = fields.summary;
  return apiJson<IncidentRow>('POST', '/api/v1/dynamic/Incident', payload);
}

export async function apiCreateUpdate(incidentId: string, body: string, author = 'E2E API'): Promise<UpdateRow> {
  return apiJson<UpdateRow>('POST', '/api/v1/dynamic/IncidentUpdate', {
    incidentId,
    body,
    author,
    kind: 'NOTE',
  });
}

export async function apiDeleteIncidents(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  for (let i = 0; i < ids.length; i += 200) {
    await apiJson<unknown>('DELETE', '/api/v1/dynamic/Incident/batch', { ids: ids.slice(i, i + 200) });
  }
}

export async function apiDeleteUpdates(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  for (let i = 0; i < ids.length; i += 200) {
    await apiJson<unknown>('DELETE', '/api/v1/dynamic/IncidentUpdate/batch', { ids: ids.slice(i, i + 200) });
  }
}

/**
 * Remove every Incident whose title contains `marker` plus every
 * IncidentUpdate that belongs to one of them or whose body contains `marker`.
 * Used in `finally` so the shared dev room returns to the 6 seeded signals and
 * 13 seeded updates after every test.
 */
export async function apiCleanup(marker: string): Promise<{ incidents: number; updates: number }> {
  const incidents = (await apiListIncidents()).filter((i) => i.title.includes(marker));
  const ids = new Set(incidents.map((i) => i.id));
  const updates = (await apiListUpdates()).filter((u) => ids.has(u.incidentId) || u.body.includes(marker));
  // Updates first: they reference the incident by scalar incidentId, so there
  // is no cascade when the incident goes.
  await apiDeleteUpdates(updates.map((u) => u.id));
  await apiDeleteIncidents([...ids]);
  return { incidents: incidents.length, updates: updates.length };
}
