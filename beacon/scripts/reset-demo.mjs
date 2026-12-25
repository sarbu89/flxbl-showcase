#!/usr/bin/env node
/**
 * Beacon operator-only reset — NOT exposed in the UI and not callable from the
 * browser. There is no reset endpoint: this runs on the operator machine with a
 * platform login for the Beacon demo workspace.
 *
 * Safety rails:
 *   - requires a 0600 state file naming the Beacon tenant (BEACON_DEMO_STATE or
 *     BEACON_SEED_STATE, e.g. phase10/qa/.beacon-demo-state.json);
 *   - logs in, calls /auth/me, and refuses to touch anything unless tenantId
 *     AND the workspace label match the state file;
 *   - deletes only IncidentUpdate (first) then Incident for that tenant's JWT —
 *     never another tenant, schema, user or API key;
 *   - verifies both counts are 0, then re-runs the idempotent seed.
 *
 * Env / args:
 *   BEACON_DEMO_STATE | BEACON_SEED_STATE   required path to the state JSON
 *   BEACON_RESET_BASE | SHOWCASE_SEED_BASE | BEACON_INSTANCE_URL   API host
 *   BEACON_SEED_EMAIL / BEACON_SEED_PASSWORD (or BEACON_SEED_TOKEN)
 *   --dry-run   count what would be deleted, write nothing
 *   --yes       confirm the destructive reset (the live harness passes it)
 *   --json      machine-readable summary on stdout
 *
 * Usage (local):  node scripts/reset-demo.mjs --yes
 * Usage (live):   BEACON_DEMO_STATE=/path/.beacon-demo-state.json \
 *                   SHOWCASE_SEED_BASE=https://api.getflxbl.com \
 *                   node scripts/reset-demo.mjs --yes
 */
import fs from 'node:fs';
import {
  login,
  maskId,
  resolveBase,
  resolveSeedAuth,
  runSeed,
  verifyTenant,
  whoami,
} from '../seed.mjs';

const CHUNK = 200;
const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const JSON_ONLY = args.has('--json');

if (args.has('--help') || args.has('-h')) {
  console.log(
    'Usage: BEACON_DEMO_STATE=<state.json> [SHOWCASE_SEED_BASE=https://api.getflxbl.com] node scripts/reset-demo.mjs --yes [--dry-run] [--json]',
  );
  process.exit(0);
}

function fail(message) {
  console.error(`✗ Beacon reset aborted: ${message}`);
  process.exit(1);
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const env = process.env;
const statePath = env.BEACON_DEMO_STATE || env.BEACON_SEED_STATE || '';
if (!statePath) {
  fail(
    'operator-only reset requires BEACON_DEMO_STATE (or BEACON_SEED_STATE) pointing at the Beacon state file. There is no visitor reset.',
  );
}
if (!fs.existsSync(statePath)) fail(`state file not found: ${statePath}`);

let state;
try {
  state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
} catch (err) {
  fail(`state file is not valid JSON: ${err.message}`);
}
if (!state || !state.tenantId) fail('state file has no tenantId — refusing to reset anything.');

const base = (env.BEACON_RESET_BASE || env.SHOWCASE_SEED_BASE || env.BEACON_INSTANCE_URL || resolveBase(env)).replace(/\/+$/, '');
const log = (...a) => {
  if (!JSON_ONLY) console.error(...a);
};

const auth = resolveSeedAuth(env);
let token = auth.token;
if (!token) {
  try {
    token = await login(base, auth.email, auth.password);
  } catch (err) {
    fail(`login failed (${err.statusCode || 'network'}): ${err.message}`);
  }
}

let me;
try {
  me = await whoami(base, token);
} catch (err) {
  fail(`/auth/me failed (${err.statusCode || 'network'}): ${err.message}`);
}

try {
  verifyTenant(me, state);
} catch (err) {
  fail(err.message);
}

const { FlxblClient } = await import('@sarbu89/client');
const db = new FlxblClient({
  instanceUrl: base,
  accessToken: token,
  retry: { maxRetries: 8, maxDelayMs: 60000 },
});
const incidentsCol = db.createCollection('Incident');
const updatesCol = db.createCollection('IncidentUpdate');

/** Page through every row of a small collection (the room is soft-capped at 24). */
async function listAll(collection) {
  const all = [];
  let offset = 0;
  for (let guard = 0; guard < 50; guard++) {
    const res = await collection.findMany({ limit: 500, offset, orderBy: 'createdAt', orderDirection: 'ASC' });
    all.push(...res.items);
    if (res.items.length < 500) break;
    offset += res.items.length;
  }
  return all;
}

let updates;
let incidents;
try {
  [updates, incidents] = await Promise.all([listAll(updatesCol), listAll(incidentsCol)]);
} catch (err) {
  fail(`could not list the room (${err.statusCode || 'network'}): ${err.message}`);
}

log(
  `Beacon reset · ${base} · tenant ${maskId(state.tenantId)}${me.tenant?.name ? ` (${me.tenant.name})` : ''} — state verified`,
);
log(`  found ${incidents.length} Incident(s), ${updates.length} IncidentUpdate(s)`);

const summary = {
  ok: true,
  base,
  tenantId: state.tenantId,
  dryRun: DRY_RUN,
  deleted: { incidents: 0, updates: 0 },
  before: { incidents: incidents.length, updates: updates.length },
  seed: null,
};

if (DRY_RUN) {
  log('  --dry-run: nothing written.');
  if (JSON_ONLY) process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  process.exit(0);
}

async function deleteAll(collection, rows, label) {
  let deleted = 0;
  for (const group of chunk(rows, CHUNK)) {
    const ids = group.map((r) => r.id);
    let res;
    try {
      res = await collection.batchDelete(ids);
    } catch (err) {
      fail(`${label} batch delete failed (${err.statusCode || 'network'}): ${err.message}`);
    }
    const okCount = res && typeof res.successCount === 'number' ? res.successCount : 0;
    const failed = res && Array.isArray(res.failed) ? res.failed.length : ids.length - okCount;
    if (okCount !== ids.length || failed !== 0) {
      fail(
        `${label} batch delete incomplete: wanted ${ids.length}, successCount ${okCount}, failed ${failed}. Stopping so nothing is left half-reset.`,
      );
    }
    deleted += okCount;
  }
  return deleted;
}

// Updates first: they carry the scalar incidentId routing key. Then incidents.
summary.deleted.updates = await deleteAll(updatesCol, updates, 'IncidentUpdate');
summary.deleted.incidents = await deleteAll(incidentsCol, incidents, 'Incident');

let remaining;
try {
  const [u, i] = await Promise.all([updatesCol.count(), incidentsCol.count()]);
  remaining = { incidents: i, updates: u };
} catch (err) {
  fail(`could not verify counts after delete (${err.statusCode || 'network'}): ${err.message}`);
}
if (remaining.incidents !== 0 || remaining.updates !== 0) {
  fail(`reset left rows behind: ${remaining.incidents} Incident, ${remaining.updates} IncidentUpdate. Not re-seeding.`);
}
log('  room emptied: 0 Incident, 0 IncidentUpdate');

try {
  summary.seed = await runSeed({
    env: { ...env, BEACON_SEED_STATE: statePath },
    base,
    auth: { ...auth, state, token },
    log,
  });
} catch (err) {
  fail(`room was emptied but re-seed failed: ${err.message}. Run \`node seed.mjs\` to finish.`);
}

if (JSON_ONLY) process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
