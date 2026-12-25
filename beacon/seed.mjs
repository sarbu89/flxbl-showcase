#!/usr/bin/env node
/**
 * Beacon seed — idempotent, single-run, tenant-scoped.
 *
 * Fictional Kestrel Systems ops data: 6 incidents across every status and
 * severity, with 13 timeline updates. Re-running never duplicates: incidents
 * are matched on their title, updates on (incidentId, body).
 *
 * Auth / instance resolution (all optional; defaults work for local dev):
 *   SHOWCASE_SEED_BASE | BEACON_INSTANCE_URL   API base (live: https://api.getflxbl.com)
 *   BEACON_SEED_STATE  | BEACON_DEMO_STATE     0600 state JSON (verifies tenantId/label before writing)
 *   BEACON_SEED_EMAIL  / BEACON_SEED_PASSWORD  platform login (defaults: provision.config.json demo account)
 *   BEACON_SEED_TOKEN                            pre-issued platform JWT (skips login)
 *   --json                                        print a machine-readable summary only
 *
 * No token, email or password is ever printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlxblClient } from '@sarbu89/client';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'provision.config.json'), 'utf8'));

export const SIGNAL_CAP = 24;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** Relative timestamps keep "opened 18m ago" honest whenever the room is seeded. */
function relative(now, msAgo) {
  return new Date(now - msAgo).toISOString();
}

/**
 * The fictional room. 6 incidents = every status (OPEN, ACKNOWLEDGED,
 * MITIGATING, RESOLVED) and every severity (SEV1..SEV4); 13 updates total.
 */
export function buildSeedData(now = Date.now()) {
  return [
    {
      title: 'Checkout API returning 502s across EU region',
      summary:
        'About one in four POST /v1/checkout calls fail with a 502 at the EU edge. Sessions are not being created, so carts stall at the payment step. The 14:32 UTC deploy is the leading suspect.',
      severity: 'SEV1',
      status: 'MITIGATING',
      service: 'payments-api',
      commander: 'Priya Raman',
      openedAt: relative(now, 18 * MINUTE),
      updates: [
        {
          kind: 'NOTE',
          author: 'Priya Raman',
          body: 'Paged at 14:47 UTC. Error budget burn is 11× the hourly rate; 502s are concentrated in eu-west-1 and eu-central-1. Starting with the release diff from 14:32.',
        },
        {
          kind: 'MITIGATION',
          author: 'Marco Silva',
          body: 'Draining eu-west-1 from the 14:32 release. Rollback is in progress on both regions; error rate should start falling within two minutes.',
        },
        {
          kind: 'NOTE',
          author: 'Priya Raman',
          body: 'Error rate down from 24% to 6% after the rollback. Staying on mitigation until p99 settles and the retry queue drains.',
        },
      ],
    },
    {
      title: 'Search results stale for newly indexed documents',
      summary:
        'Documents created in the last 40 minutes are not appearing in search for two of the six index shards. Writes succeed; reads lag. Ingest is not blocked.',
      severity: 'SEV2',
      status: 'OPEN',
      service: 'search-indexer',
      commander: 'Theo Lindqvist',
      openedAt: relative(now, 46 * MINUTE),
      updates: [
        {
          kind: 'NOTE',
          author: 'June Park',
          body: 'Shards 3 and 4 stopped advancing their checkpoints at 14:19 UTC. No errors in the indexer log — the consumer group is simply idle. Confirming whether the rebalance completed.',
        },
        {
          kind: 'NOTE',
          author: 'Theo Lindqvist',
          body: 'Confirmed: shards 3 and 4 were left unassigned after a broker restart. Reassigning them now; expect the backlog to replay within about ten minutes.',
        },
      ],
    },
    {
      title: 'Webhook delivery backlog in us-east-1',
      summary:
        'Deliveries to us-east-1 endpoints are queued behind a slow consumer. Retries are still inside the 30-minute window, but event latency is climbing past four minutes.',
      severity: 'SEV2',
      status: 'ACKNOWLEDGED',
      service: 'webhooks',
      commander: 'Marco Silva',
      openedAt: relative(now, 80 * MINUTE),
      updates: [
        {
          kind: 'NOTE',
          author: 'Marco Silva',
          body: 'Queue depth is 1,840 and rising about 120/min. One delivery worker is stuck on a slow TLS handshake; the rest are healthy. Acknowledged — adding capacity before the retry window closes.',
        },
        {
          kind: 'MITIGATION',
          author: 'Marco Silva',
          body: 'Scaled the delivery workers from 4 to 8 in us-east-1. Queue growth has flattened; watching whether the oldest events clear before their retry window.',
        },
      ],
    },
    {
      title: 'Elevated latency on the dashboard API',
      summary:
        'p95 for GET /v1/workspaces/:id/dashboard went from 240 ms to 2.1 s after the morning query-planner change. No errors yet; the UI is visibly slow for larger workspaces.',
      severity: 'SEV3',
      status: 'MITIGATING',
      service: 'web-gateway',
      commander: 'Theo Lindqvist',
      openedAt: relative(now, 130 * MINUTE),
      updates: [
        {
          kind: 'NOTE',
          author: 'Theo Lindqvist',
          body: 'Latency tracks workspace size — the 30-day aggregate is the suspect. The query plan shows a sequential scan that used to use the composite index. Preparing a planner hint as a stopgap.',
        },
        {
          kind: 'MITIGATION',
          author: 'Elias Brandt',
          body: 'Rolled out the planner hint to the gateway fleet. p95 back to 320 ms in staging; canary at 10% of production traffic now.',
        },
      ],
    },
    {
      title: 'Nightly schema index reconciliation missed two tenants',
      summary:
        'The 02:15 UTC reconciliation pass skipped two tenants whose schema had been activated that same evening. Reads are unaffected; new fields are not indexed for search until the next pass.',
      severity: 'SEV3',
      status: 'RESOLVED',
      service: 'schema-worker',
      commander: 'June Park',
      openedAt: relative(now, 5 * HOUR),
      updates: [
        {
          kind: 'MITIGATION',
          author: 'June Park',
          body: 'Re-queued the two tenants by hand. Index reconciliation completed for both; search now covers the new fields. No data loss.',
        },
        {
          kind: 'ROOT_CAUSE',
          author: 'June Park',
          body: 'Root cause: the pass keys off activation time with a strict `<` cutoff and the activations landed in the same second as the cutoff. Follow-up: overlap the window by one minute and add a low-watermark check.',
        },
      ],
    },
    {
      title: 'Docs search returns 503 for empty queries',
      summary:
        'Submitting the docs search box empty returns a 503 instead of an empty result list. Only the docs site is affected; the API search endpoint validates correctly.',
      severity: 'SEV4',
      status: 'RESOLVED',
      service: 'docs-site',
      commander: 'Elias Brandt',
      openedAt: relative(now, 26 * HOUR),
      updates: [
        {
          kind: 'NOTE',
          author: 'Elias Brandt',
          body: 'Reproduced: an empty `q` reaches the upstream search call without the guard that trims it. Three-line fix; adding a regression test for whitespace-only queries too.',
        },
        {
          kind: 'ROOT_CAUSE',
          author: 'Elias Brandt',
          body: 'Fixed and deployed in docs-site 2026.12.25-1. Cause: the empty-query branch was lost in the form refactor. Monitored the 503 rate for one hour — zero since deploy.',
        },
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function resolveBase(env = process.env) {
  const raw =
    env.SHOWCASE_SEED_BASE ||
    env.BEACON_INSTANCE_URL ||
    env.BEACON_SEED_BASE ||
    CONFIG.instanceUrl ||
    'http://localhost:3001';
  return raw.replace(/\/+$/, '');
}

function isRetryable(err) {
  const status = err && typeof err === 'object' ? err.statusCode : undefined;
  if (status === 429) return true;
  if (status === 502 || status === 503 || status === 504) return true;
  // A dropped connection has no statusCode; the ensure-loop re-checks the
  // natural key before trying again, so retrying can never duplicate a row.
  if (err instanceof TypeError) return true;
  return false;
}

async function waitForRetry(err, attempt) {
  let waitMs;
  if (err && err.statusCode === 429 && typeof err.retryAfter === 'number') {
    waitMs = Math.min(Math.max(err.retryAfter, 1), 60) * 1000;
  } else {
    waitMs = Math.min(1000 * 2 ** attempt, 15000);
  }
  await sleep(waitMs + Math.floor(Math.random() * 400));
}

async function rawFetchJson(url, init, { tries = 6 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < tries; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      lastErr = err;
      await sleep(Math.min(1000 * 2 ** attempt, 10000));
      continue;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (res.ok) return { status: res.status, json };
    const message =
      (json && (json.message || json.error)) ||
      `HTTP ${res.status} ${text.slice(0, 160)}`;
    const err = new Error(String(message));
    err.statusCode = res.status;
    const retryAfter = Number(res.headers.get('retry-after'));
    if (Number.isFinite(retryAfter) && retryAfter > 0) err.retryAfter = retryAfter;
    if (res.status === 429 || res.status >= 500) {
      lastErr = err;
      await sleep(
        (Number.isFinite(err.retryAfter) ? Math.min(err.retryAfter, 60) * 1000 : Math.min(1000 * 2 ** attempt, 15000)) +
          Math.floor(Math.random() * 400),
      );
      continue;
    }
    throw err;
  }
  throw lastErr || new Error(`request failed: ${url}`);
}

/**
 * Resolve credentials + optional state file. Never logs secret values.
 */
export function resolveSeedAuth(env = process.env) {
  const statePath = env.BEACON_SEED_STATE || env.BEACON_DEMO_STATE || '';
  let state = null;
  if (statePath) {
    if (!fs.existsSync(statePath)) {
      throw new Error(
        `State file not found: ${statePath} (unset BEACON_SEED_STATE/BEACON_DEMO_STATE for a state-less local seed)`,
      );
    }
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  }
  const tenant = CONFIG.tenants[0];
  const token = env.BEACON_SEED_TOKEN || '';
  const email = env.BEACON_SEED_EMAIL || state?.email || tenant.email;
  const password = env.BEACON_SEED_PASSWORD || state?.password || CONFIG.password;
  if (!token && (!email || !password)) {
    throw new Error('No seed credentials: set BEACON_SEED_TOKEN or BEACON_SEED_EMAIL/BEACON_SEED_PASSWORD.');
  }
  return { statePath, state, token, email, password };
}

export async function login(base, email, password) {
  const res = await rawFetchJson(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const token = res.json && res.json.access_token;
  if (!token) throw new Error('Login response did not include an access token.');
  return token;
}

export async function whoami(base, token) {
  const res = await rawFetchJson(`${base}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  return res.json;
}

export function maskId(id) {
  if (!id || typeof id !== 'string') return '(none)';
  return id.length <= 10 ? id : `${id.slice(0, 8)}…`;
}

/**
 * Verify the signed-in tenant is the one the operator state file names.
 * Refuses to write if tenantId (or the workspace label, when present) differs.
 */
export function verifyTenant(me, state) {
  if (!me || !me.tenantId) throw new Error('/auth/me did not return a tenantId.');
  if (!state) return { checked: false, tenantId: me.tenantId, tenantName: me.tenant?.name || null };
  if (state.tenantId && state.tenantId !== me.tenantId) {
    throw new Error(
      `Tenant mismatch: state expects ${maskId(state.tenantId)}, signed-in token belongs to ${maskId(me.tenantId)}. Refusing to write.`,
    );
  }
  const expectedLabel = state.label || state.tenantName || null;
  if (expectedLabel && me.tenant?.name && expectedLabel !== me.tenant.name) {
    throw new Error(
      `Workspace label mismatch: state expects "${expectedLabel}", tenant is "${me.tenant.name}". Refusing to write.`,
    );
  }
  return { checked: true, tenantId: me.tenantId, tenantName: me.tenant?.name || null };
}

/* ------------------------------------------------------------------ */
/* Seed runner                                                         */
/* ------------------------------------------------------------------ */

export async function runSeed(options = {}) {
  const env = options.env || process.env;
  const base = options.base || resolveBase(env);
  const auth = options.auth || resolveSeedAuth(env);
  const log = options.log || ((...a) => console.error(...a));
  const state = auth.state || null;

  let token = auth.token;
  if (!token) token = await login(base, auth.email, auth.password);
  const me = await whoami(base, token);
  const tenant = verifyTenant(me, state);

  const db = new FlxblClient({
    instanceUrl: base,
    accessToken: token,
    retry: { maxRetries: 8, maxDelayMs: 60000 },
  });
  const incidentsCol = db.createCollection('Incident');
  const updatesCol = db.createCollection('IncidentUpdate');

  const seed = buildSeedData(options.now || Date.now());
  const summary = {
    ok: true,
    base,
    tenantId: tenant.tenantId,
    tenantName: tenant.tenantName,
    stateChecked: tenant.checked,
    incidents: { created: 0, existing: 0, total: 0 },
    updates: { created: 0, existing: 0, total: 0 },
    seededAt: new Date().toISOString(),
  };

  async function ensureRecord(collection, findExisting, createData, label) {
    for (let attempt = 0; attempt < 10; attempt++) {
      let existing = null;
      try {
        existing = await findExisting();
      } catch (err) {
        if (isRetryable(err)) {
          await waitForRetry(err, attempt);
          continue;
        }
        throw err;
      }
      if (existing) return { record: existing, created: false };
      try {
        const record = await collection.create(createData);
        return { record, created: true };
      } catch (err) {
        if (isRetryable(err)) {
          await waitForRetry(err, attempt);
          continue; // re-check natural key — a dropped response must not duplicate
        }
        throw err;
      }
    }
    throw new Error(`Could not ensure ${label} after 10 attempts.`);
  }

  const updateBodiesByIncident = new Map();

  for (const inc of seed) {
    const result = await ensureRecord(
      incidentsCol,
      async () => {
        const res = await incidentsCol.findMany({
          where: { title: { $eq: inc.title } },
          limit: 1,
        });
        return res.items[0] || null;
      },
      {
        title: inc.title,
        summary: inc.summary,
        severity: inc.severity,
        status: inc.status,
        service: inc.service,
        commander: inc.commander,
        openedAt: inc.openedAt,
      },
      `incident "${inc.title}"`,
    );
    if (result.created) summary.incidents.created += 1;
    else summary.incidents.existing += 1;

    const incidentId = result.record.id;
    let existingUpdates = [];
    try {
      const res = await updatesCol.findMany({
        where: { incidentId: { $eq: incidentId } },
        limit: 200,
        orderBy: 'createdAt',
        orderDirection: 'ASC',
      });
      existingUpdates = res.items;
    } catch (err) {
      if (!isRetryable(err)) throw err;
      await waitForRetry(err, 1);
      const res = await updatesCol.findMany({
        where: { incidentId: { $eq: incidentId } },
        limit: 200,
      });
      existingUpdates = res.items;
    }
    updateBodiesByIncident.set(incidentId, new Set(existingUpdates.map((u) => u.body)));

    for (const upd of inc.updates) {
      const seen = updateBodiesByIncident.get(incidentId);
      if (seen.has(upd.body)) {
        summary.updates.existing += 1;
        continue;
      }
      const created = await ensureRecord(
        updatesCol,
        async () => {
          const res = await updatesCol.findMany({
            where: { incidentId: { $eq: incidentId } },
            limit: 200,
          });
          return res.items.find((u) => u.body === upd.body) || null;
        },
        {
          incidentId,
          body: upd.body,
          author: upd.author,
          kind: upd.kind,
        },
        `update on "${inc.title}"`,
      );
      if (created.created) {
        summary.updates.created += 1;
        seen.add(upd.body);
      } else {
        summary.updates.existing += 1;
      }
    }
  }

  // Final counts from the API (this is what the room will render on load).
  const [incCount, updCount] = await Promise.all([
    incidentsCol.count(),
    updatesCol.count(),
  ]);
  summary.incidents.total = incCount;
  summary.updates.total = updCount;
  log(
    `Beacon seed → ${base} · tenant ${maskId(summary.tenantId)}${summary.tenantName ? ` (${summary.tenantName})` : ''}`,
  );
  log(
    `  incidents: +${summary.incidents.created} created, ${summary.incidents.existing} already present → total ${summary.incidents.total}`,
  );
  log(
    `  updates:   +${summary.updates.created} created, ${summary.updates.existing} already present → total ${summary.updates.total}`,
  );
  if (summary.incidents.total > SIGNAL_CAP) {
    log(`  note: room holds ${summary.incidents.total} signals (soft cap is ${SIGNAL_CAP}).`);
  }
  return summary;
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const jsonOnly = process.argv.slice(2).includes('--json');
  runSeed({ log: jsonOnly ? () => {} : undefined })
    .then((summary) => {
      if (jsonOnly) process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    })
    .catch((err) => {
      console.error(`\n✗ Beacon seed failed: ${err && err.message ? err.message : String(err)}`);
      if (err && err.statusCode) console.error(`  status: ${err.statusCode}`);
      process.exit(1);
    });
}
