#!/usr/bin/env node
/**
 * HireLoop seed — realistic, distinct data for BOTH demo tenants.
 *
 *   node seed.mjs          # v1 dataset (entities + relationships); idempotent
 *   node seed.mjs --v2     # after the v2 schema migration: set
 *                          #   Job.equityBand + Candidate.visaSponsorship
 *
 * The script talks to the FLXBL Dynamic REST API with each tenant's JWT from
 * .secrets/<tenant>.json (written by ../_shared/provision.mjs). No API keys are
 * used or printed. Re-running is safe: records are matched on natural keys
 * (companyName / job title / candidate email / candidate+job application) and
 * relationships are only created when missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const INSTANCE = (process.env.HIRELOOP_INSTANCE_URL || 'http://localhost:3001').replace(/\/$/, '');
const V2_ONLY = process.argv.includes('--v2');
const TENANTS = ['talentbridge', 'northstar'];
const DAY = 86400000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------
let reqCount = 0;
let lastReqAt = 0;
const MIN_GAP_MS = 750; // ~80 req/min — under the Dynamic REST tenant budget (100/min)
async function api(cred, method, apiPath, body) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const gap = MIN_GAP_MS - (Date.now() - lastReqAt);
    if (gap > 0) await sleep(gap);
    lastReqAt = Date.now();
    reqCount += 1;
    const res = await fetch(INSTANCE + apiPath, {
      method,
      headers: {
        Authorization: `Bearer ${cred.jwt}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429 && attempt < 5) {
      const retryAfter = Number(res.headers.get('retry-after')) || 30;
      await res.text();
      console.log(`  … rate limited (429), waiting ${retryAfter + 2}s before retry ${attempt + 1}`);
      await sleep((retryAfter + 2) * 1000);
      continue;
    }
    const text = await res.text();
    if (res.status === 204) return null;
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
    if (!res.ok) {
      const msg = (json && (json.message || json.error)) || text.slice(0, 300);
      throw new Error(`${method} ${apiPath} → ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    }
    return json;
  }
  throw new Error(`${method} ${apiPath} → still rate limited after retries`);
}
const listAll = async (cred, entity) => (await api(cred, 'POST', `/api/v1/dynamic/${entity}/query`, { limit: 500 })).data || [];
const create = (cred, entity, data) => api(cred, 'POST', `/api/v1/dynamic/${entity}`, data);
const update = (cred, entity, id, data) => api(cred, 'PATCH', `/api/v1/dynamic/${entity}/${id}`, data);
const relList = (cred, entity, id, rel) =>
  api(cred, 'GET', `/api/v1/dynamic/${entity}/${id}/relationships/${rel}?direction=out&limit=500`);
const relCreate = (cred, entity, id, rel, targetId) =>
  api(cred, 'POST', `/api/v1/dynamic/${entity}/${id}/relationships/${rel}`, { targetId });

function readCred(tenant) {
  const p = path.join(ROOT, '.secrets', `${tenant}.json`);
  if (!fs.existsSync(p)) throw new Error(`Missing ${p} — run ../_shared/provision.mjs first.`);
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!c.jwt || !c.tenantId) throw new Error(`Credential file ${p} has no JWT/tenantId.`);
  return c;
}

const isoDaysAgo = (days) => new Date(Date.now() - days * DAY).toISOString();
function atLocal(dayOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

// ---------------------------------------------------------------------------
// TalentBridge Search — boutique search firm for fintech, SaaS, health & climate
// ---------------------------------------------------------------------------
const TALENTBRIDGE = {
  clients: [
    { key: 'halcyon', companyName: 'Halcyon Pay', industry: 'Fintech · Payments', contactName: 'Priya Raman', contactEmail: 'priya.raman@halcyonpay.example', tier: 'strategic', notes: 'Exclusive partner for the 2026 product and risk build-out. Weekly Friday check-in with Priya; all offers need comp sign-off.' },
    { key: 'meridian', companyName: 'Meridian Health Labs', industry: 'Digital health', contactName: 'Dr. Samuel Okafor', contactEmail: 'samuel.okafor@meridianhealth.example', tier: 'preferred', notes: 'Hiring across clinical data and product design. Offers need band sign-off from finance.' },
    { key: 'loom', companyName: 'Loom & Ledger', industry: 'B2B SaaS · Accounting', contactName: 'Hannah Weiss', contactEmail: 'hannah.weiss@loomledger.example', tier: 'strategic', notes: 'Series B, 40% headcount growth planned this quarter. Fast feedback loops — debrief within 24 hours.' },
    { key: 'cobalt', companyName: 'Cobalt Freight', industry: 'Logistics technology', contactName: 'Marcus Bell', contactEmail: 'marcus.bell@cobaltfreight.example', tier: 'standard', notes: 'Regional expansion into Rotterdam; relocation support available for onsite roles.' },
    { key: 'verdant', companyName: 'Verdant Energy', industry: 'Climate tech · Grid storage', contactName: 'Nadia Farouk', contactEmail: 'nadia.farouk@verdantenergy.example', tier: 'preferred', notes: 'Mission-driven team; candidates respond well to the grid-scale storage story.' },
    { key: 'kitekin', companyName: 'Kite & Kin', industry: 'Consumer · DTC', contactName: 'Olivia Tran', contactEmail: 'olivia@kiteandkin.example', tier: 'standard', notes: 'Lean team; looking for generalist engineers with strong product sense.' },
  ],
  jobs: [
    { key: 'halcyon-product', client: 'halcyon', title: 'Senior Product Engineer', location: 'London', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 85000, salaryMax: 105000, daysAgo: 24, workMode: 'hybrid', equityBand: '0.05% – 0.12%' },
    { key: 'halcyon-payments', client: 'halcyon', title: 'Staff Backend Engineer, Payments', location: 'London', employmentType: 'full_time', seniority: 'lead', status: 'open', salaryMin: 115000, salaryMax: 140000, daysAgo: 18, workMode: 'remote', equityBand: '0.10% – 0.20%' },
    { key: 'halcyon-risk', client: 'halcyon', title: 'Risk Operations Lead', location: 'London', employmentType: 'full_time', seniority: 'senior', status: 'on_hold', salaryMin: 70000, salaryMax: 85000, daysAgo: 39, workMode: 'hybrid', equityBand: '0.02% – 0.05%' },
    { key: 'meridian-clinical', client: 'meridian', title: 'Clinical Data Engineer', location: 'Manchester', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 65000, salaryMax: 80000, daysAgo: 14, workMode: 'remote', equityBand: '0.01% – 0.03%' },
    { key: 'meridian-designer', client: 'meridian', title: 'Product Designer, Care Pathways', location: 'Manchester', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 55000, salaryMax: 70000, daysAgo: 9, workMode: 'hybrid', equityBand: '0.01% – 0.04%' },
    { key: 'loom-em', client: 'loom', title: 'Engineering Manager, Platform', location: 'Berlin', employmentType: 'full_time', seniority: 'lead', status: 'open', salaryMin: 95000, salaryMax: 120000, daysAgo: 26, workMode: 'hybrid', equityBand: '0.08% – 0.15%' },
    { key: 'loom-csm', client: 'loom', title: 'Customer Success Manager, DACH', location: 'Berlin', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 52000, salaryMax: 64000, daysAgo: 11, workMode: 'hybrid', equityBand: '0.01% – 0.02%' },
    { key: 'loom-frontend', client: 'loom', title: 'Senior Frontend Engineer (Contract)', location: 'Berlin', employmentType: 'contract', seniority: 'senior', status: 'closed', salaryMin: 600, salaryMax: 700, daysAgo: 62, workMode: 'remote', equityBand: 'None · contract' },
    { key: 'cobalt-edi', client: 'cobalt', title: 'Integration Engineer, EDI', location: 'Rotterdam', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 58000, salaryMax: 72000, daysAgo: 16, workMode: 'onsite', equityBand: '0.01% – 0.03%' },
    { key: 'cobalt-data', client: 'cobalt', title: 'Data Platform Engineer', location: 'Amsterdam', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 78000, salaryMax: 95000, daysAgo: 7, workMode: 'hybrid', equityBand: '0.04% – 0.08%' },
    { key: 'verdant-grid', client: 'verdant', title: 'Senior Grid Software Engineer', location: 'Edinburgh', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 82000, salaryMax: 98000, daysAgo: 13, workMode: 'hybrid', equityBand: '0.05% – 0.10%' },
    { key: 'verdant-ops', client: 'verdant', title: 'SCADA Systems Engineer', location: 'Edinburgh', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 68000, salaryMax: 82000, daysAgo: 5, workMode: 'onsite', equityBand: '0.03% – 0.06%' },
    { key: 'kite-fullstack', client: 'kitekin', title: 'Full-Stack Product Engineer', location: 'London', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 62000, salaryMax: 78000, daysAgo: 4, workMode: 'hybrid', equityBand: '0.03% – 0.07%' },
  ],
  candidates: [
    { key: 'amara', name: 'Amara Okafor', email: 'amara.okafor@example.com', headline: 'Senior product engineer · fintech', skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS'], location: 'London', source: 'linkedin', yearsExperience: 8, visaSponsorship: false },
    { key: 'jonas', name: 'Jonas Lindqvist', email: 'jonas.lindqvist@example.com', headline: 'Backend engineer · payments infrastructure', skills: ['Go', 'Kotlin', 'Kafka', 'PostgreSQL', 'Kubernetes'], location: 'Stockholm · remote', source: 'outbound', yearsExperience: 9, visaSponsorship: true },
    { key: 'priyanka', name: 'Priyanka Shah', email: 'priyanka.shah@example.com', headline: 'Staff backend engineer · distributed systems', skills: ['Java', 'Go', 'Kafka', 'Kubernetes', 'AWS'], location: 'London', source: 'referral', yearsExperience: 11, visaSponsorship: false },
    { key: 'tomas', name: 'Tomás Almeida', email: 'tomas.almeida@example.com', headline: 'Product-minded full-stack engineer', skills: ['TypeScript', 'React', 'Node.js', 'GraphQL', 'AWS'], location: 'Lisbon · remote', source: 'website', yearsExperience: 6, visaSponsorship: true },
    { key: 'freya', name: 'Freya Nilsen', email: 'freya.nilsen@example.com', headline: 'Engineering manager · platform teams', skills: ['Engineering Leadership', 'TypeScript', 'AWS', 'Terraform'], location: 'Berlin', source: 'linkedin', yearsExperience: 12, visaSponsorship: false },
    { key: 'marcus', name: 'Marcus Adeyemi', email: 'marcus.adeyemi@example.com', headline: 'Frontend engineer · design systems', skills: ['React', 'TypeScript', 'CSS', 'Accessibility', 'Storybook'], location: 'Manchester', source: 'event', yearsExperience: 5, visaSponsorship: false },
    { key: 'sofia', name: 'Sofia Kovacs', email: 'sofia.kovacs@example.com', headline: 'Clinical data engineer · FHIR', skills: ['Python', 'SQL', 'dbt', 'Airflow', 'FHIR'], location: 'Manchester', source: 'linkedin', yearsExperience: 6, visaSponsorship: false },
    { key: 'ravi', name: 'Ravi Chandran', email: 'ravi.chandran@example.com', headline: 'Product designer · health tech', skills: ['Figma', 'User Research', 'Prototyping', 'Design Systems'], location: 'Leeds', source: 'referral', yearsExperience: 7, visaSponsorship: false },
    { key: 'elena', name: 'Elena Rossi', email: 'elena.rossi@example.com', headline: 'Senior frontend engineer · B2B SaaS', skills: ['TypeScript', 'React', 'Next.js', 'GraphQL', 'Testing'], location: 'Berlin', source: 'linkedin', yearsExperience: 7, visaSponsorship: false },
    { key: 'noah', name: 'Noah Bergström', email: 'noah.bergstrom@example.com', headline: 'Full-stack engineer · product teams', skills: ['TypeScript', 'Node.js', 'React', 'SQL', 'Docker'], location: 'Copenhagen', source: 'website', yearsExperience: 4, visaSponsorship: true },
    { key: 'aisha', name: 'Aisha Rahman', email: 'aisha.rahman@example.com', headline: 'Customer success lead · DACH', skills: ['Customer Success', 'SaaS', 'Onboarding', 'German', 'Salesforce'], location: 'Berlin', source: 'referral', yearsExperience: 8, visaSponsorship: false },
    { key: 'lucas', name: 'Lucas Meyer', email: 'lucas.meyer@example.com', headline: 'Customer success manager · B2B', skills: ['Customer Success', 'Account Management', 'German', 'HubSpot'], location: 'Munich', source: 'outbound', yearsExperience: 5, visaSponsorship: false },
    { key: 'ingrid', name: 'Ingrid Solberg', email: 'ingrid.solberg@example.com', headline: 'Integration engineer · logistics', skills: ['Python', 'SQL', 'REST APIs', 'EDI', 'MuleSoft'], location: 'Rotterdam', source: 'event', yearsExperience: 6, visaSponsorship: false },
    { key: 'daan', name: 'Daan de Vries', email: 'daan.devries@example.com', headline: 'Data platform engineer · streaming', skills: ['Python', 'Spark', 'Airflow', 'AWS', 'Terraform'], location: 'Amsterdam', source: 'linkedin', yearsExperience: 7, visaSponsorship: false },
    { key: 'kofi', name: 'Kofi Mensah', email: 'kofi.mensah@example.com', headline: 'Senior software engineer · energy systems', skills: ['Python', 'Go', 'TimescaleDB', 'Kubernetes', 'IoT'], location: 'Edinburgh', source: 'outbound', yearsExperience: 9, visaSponsorship: true },
    { key: 'isla', name: 'Isla Fraser', email: 'isla.fraser@example.com', headline: 'Grid software engineer · real-time systems', skills: ['Python', 'C++', 'SCADA', 'Rust'], location: 'Glasgow', source: 'referral', yearsExperience: 6, visaSponsorship: false },
    { key: 'hannah', name: 'Hannah Park', email: 'hannah.park@example.com', headline: 'Product engineer · consumer apps', skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Figma'], location: 'London', source: 'website', yearsExperience: 5, visaSponsorship: false },
    { key: 'diego', name: 'Diego Navarro', email: 'diego.navarro@example.com', headline: 'Full-stack engineer · marketplaces', skills: ['TypeScript', 'React', 'Node.js', 'Stripe', 'AWS'], location: 'Barcelona · remote', source: 'linkedin', yearsExperience: 7, visaSponsorship: true },
    { key: 'yuki', name: 'Yuki Tanaka', email: 'yuki.tanaka@example.com', headline: 'Backend engineer · event-driven systems', skills: ['Go', 'Kafka', 'PostgreSQL', 'Kubernetes'], location: 'Tokyo · remote', source: 'outbound', yearsExperience: 8, visaSponsorship: true },
    { key: 'zainab', name: 'Zainab Bello', email: 'zainab.bello@example.com', headline: 'Risk operations specialist · payments', skills: ['Risk Analysis', 'SQL', 'Fraud Prevention', 'Payments', 'Compliance'], location: 'London', source: 'referral', yearsExperience: 6, visaSponsorship: false },
    { key: 'oliver', name: 'Oliver Grant', email: 'oliver.grant@example.com', headline: 'Product manager · payments', skills: ['Product Strategy', 'Payments', 'Analytics', 'SQL'], location: 'Edinburgh', source: 'event', yearsExperience: 9, visaSponsorship: false },
    { key: 'camille', name: 'Camille Laurent', email: 'camille.laurent@example.com', headline: 'UX researcher · healthcare', skills: ['Qualitative Research', 'Usability Testing', 'Figma', 'French'], location: 'Paris · remote', source: 'linkedin', yearsExperience: 6, visaSponsorship: true },
    { key: 'ben', name: 'Ben Carter', email: 'ben.carter@example.com', headline: 'Junior frontend developer', skills: ['JavaScript', 'React', 'HTML', 'CSS'], location: 'Brighton', source: 'website', yearsExperience: 2, visaSponsorship: false },
    { key: 'mei', name: 'Mei Lin', email: 'mei.lin@example.com', headline: 'Integration engineer · EDI & APIs', skills: ['Python', 'EDI', 'SQL', 'APIs', 'X12'], location: 'Rotterdam', source: 'event', yearsExperience: 4, visaSponsorship: true },
    { key: 'samira', name: 'Samira Haddad', email: 'samira.haddad@example.com', headline: 'Engineering manager · fintech', skills: ['Engineering Leadership', 'Payments', 'Java', 'Hiring'], location: 'London', source: 'referral', yearsExperience: 13, visaSponsorship: false },
    { key: 'theo', name: 'Theo Walsh', email: 'theo.walsh@example.com', headline: 'Data engineer · healthcare', skills: ['Python', 'SQL', 'dbt', 'Snowflake', 'Airflow'], location: 'Dublin', source: 'website', yearsExperience: 5, visaSponsorship: true },
    { key: 'ruth', name: 'Ruth Adekunle', email: 'ruth.adekunle@example.com', headline: 'Operations analyst · payments', skills: ['Operations', 'SQL', 'Reconciliation', 'Payments'], location: 'London', source: 'referral', yearsExperience: 4, visaSponsorship: false },
  ],
  applications: [
    ['amara', 'halcyon-product', 'interview', 4.5, 12, 'Strong product sense; take-home was excellent. Panel booked.'],
    ['jonas', 'halcyon-payments', 'offer', 5, 17, 'Outstanding payments depth. Offer drafted, comp approved.'],
    ['priyanka', 'halcyon-payments', 'interview', 4.5, 15, 'Deep Kafka and ledger design experience. Final panel stage.'],
    ['tomas', 'halcyon-product', 'screening', 4, 6, 'Good full-stack range; confirm fintech appetite on screen.'],
    ['freya', 'loom-em', 'interview', 4.5, 20, 'Clear people leader; platform re-org experience is a strong signal.'],
    ['marcus', 'kite-fullstack', 'screening', 3.5, 5, 'Strong design-system craft; limited backend exposure.'],
    ['sofia', 'meridian-clinical', 'interview', 4.5, 11, 'FHIR and dbt experience maps directly to the clinical pipeline.'],
    ['ravi', 'meridian-designer', 'offer', 4.5, 9, 'Exceptional care-pathway case study. Offer in progress.'],
    ['elena', 'loom-frontend', 'rejected', 4, 40, 'Strong frontend; role closed before final round after headcount review.'],
    ['noah', 'kite-fullstack', 'interview', 4, 8, 'Shipping quickly; solid product instincts. Onsite next.'],
    ['aisha', 'loom-csm', 'hired', 4.5, 30, 'DACH network and onboarding playbook experience. Accepted offer, starts in two weeks.'],
    ['lucas', 'loom-csm', 'rejected', 3, 19, 'Good CS fundamentals but not enough DACH enterprise depth.'],
    ['ingrid', 'cobalt-edi', 'interview', 4, 10, 'Hands-on EDI mapping; technical screen next.'],
    ['daan', 'cobalt-data', 'screening', 4, 4, 'Strong streaming background; salary expectations slightly above band.'],
    ['kofi', 'verdant-grid', 'offer', 5, 22, 'Best technical interview of the cycle. Offer approved by Nadia.'],
    ['isla', 'verdant-grid', 'interview', 4, 14, 'Real-time SCADA background; strong systems reasoning.'],
    ['hannah', 'kite-fullstack', 'screening', 4, 3, 'Nice consumer product portfolio; product round to be booked.'],
    ['diego', 'halcyon-product', 'screening', 3.5, 5, 'Strong marketplace full-stack; needs visa sponsorship — confirm budget.'],
    ['yuki', 'halcyon-payments', 'sourced', 4, 2, 'Reached out after conference talk; visa sponsorship required.'],
    ['zainab', 'halcyon-risk', 'sourced', 4, 3, 'Risk ops background fits; role currently on hold.'],
    ['oliver', 'halcyon-payments', 'rejected', 3, 21, 'PM background, not a strong fit for the staff backend role.'],
    ['camille', 'meridian-designer', 'screening', 3.5, 2, 'Strong research craft; portfolio review scheduled.'],
    ['ben', 'kite-fullstack', 'rejected', 2.5, 6, 'Too junior for the current opening; keep warm for a future junior role.'],
    ['mei', 'cobalt-edi', 'screening', 4, 3, 'X12 and EDI experience; needs visa sponsorship.'],
    ['samira', 'loom-em', 'interview', 4, 16, 'Strong fintech leadership; comparing with another process.'],
    ['theo', 'meridian-clinical', 'screening', 3.5, 4, 'Good dbt skills; limited FHIR exposure.'],
    ['amara', 'kite-fullstack', 'sourced', 4, 1, 'Re-engaged for the product engineering role.'],
    ['jonas', 'cobalt-data', 'rejected', 3, 25, 'Withdrew to stay in payments.'],
    ['ravi', 'kite-fullstack', 'sourced', 3.5, 1, 'Second track — design-led product engineering.'],
    ['diego', 'kite-fullstack', 'interview', 4, 9, 'Product round passed. Final stage with Olivia.'],
    ['elena', 'kite-fullstack', 'sourced', 4, 2, 'Frontend-heavy profile; re-engaged for the product role.'],
    ['theo', 'cobalt-data', 'sourced', 3.5, 2, 'Dbt + Airflow background; exploratory conversation.'],
    ['mei', 'cobalt-data', 'sourced', 3.5, 1, 'Adjacent data skills; keep warm.'],
    ['tomas', 'kite-fullstack', 'sourced', 4, 2, 'Product-minded full-stack; strong portfolio.'],
    ['noah', 'halcyon-product', 'sourced', 4, 2, 'Strong product instincts; sourced for the London hybrid role.'],
    ['kofi', 'verdant-ops', 'screening', 4, 4, 'Energy systems depth; SCADA exposure to validate.'],
    ['isla', 'verdant-ops', 'screening', 4, 3, 'Real-time systems background maps to SCADA.'],
    ['ruth', 'halcyon-risk', 'hired', 4.5, 45, 'Hired before the role went on hold. Strong reconciliation skills.'],
  ],
  interviews: [
    // Upcoming (pending) — within the next 7 days
    { app: ['amara', 'halcyon-product'], day: 2, hour: 14, minute: 0, format: 'video', interviewer: 'Priya Raman', outcome: 'pending' },
    { app: ['priyanka', 'halcyon-payments'], day: 1, hour: 10, minute: 30, format: 'video', interviewer: 'Priya Raman', outcome: 'pending' },
    { app: ['sofia', 'meridian-clinical'], day: 3, hour: 11, minute: 0, format: 'video', interviewer: 'Dr. Samuel Okafor', outcome: 'pending' },
    { app: ['freya', 'loom-em'], day: 2, hour: 16, minute: 0, format: 'onsite', interviewer: 'Hannah Weiss', outcome: 'pending' },
    { app: ['ingrid', 'cobalt-edi'], day: 4, hour: 9, minute: 30, format: 'phone', interviewer: 'Marcus Bell', outcome: 'pending' },
    { app: ['isla', 'verdant-grid'], day: 3, hour: 13, minute: 0, format: 'video', interviewer: 'Nadia Farouk', outcome: 'pending' },
    { app: ['diego', 'kite-fullstack'], day: 1, hour: 15, minute: 0, format: 'video', interviewer: 'Olivia Tran', outcome: 'pending' },
    { app: ['samira', 'loom-em'], day: 5, hour: 11, minute: 30, format: 'video', interviewer: 'Hannah Weiss', outcome: 'pending' },
    { app: ['noah', 'kite-fullstack'], day: 2, hour: 10, minute: 0, format: 'onsite', interviewer: 'Olivia Tran', outcome: 'pending' },
    // Completed
    { app: ['amara', 'halcyon-product'], day: -3, hour: 15, minute: 0, format: 'phone', interviewer: 'Priya Raman', outcome: 'passed', feedback: 'Strong fintech product intuition; walked through the ledger migration clearly. Recommend panel.' },
    { app: ['priyanka', 'halcyon-payments'], day: -4, hour: 11, minute: 0, format: 'video', interviewer: 'Priya Raman', outcome: 'passed', feedback: 'Excellent Kafka design depth. Move to final panel.' },
    { app: ['jonas', 'halcyon-payments'], day: -12, hour: 10, minute: 0, format: 'video', interviewer: 'Priya Raman', outcome: 'passed', feedback: 'Clearly the strongest payments infra candidate. Offer recommended.' },
    { app: ['jonas', 'halcyon-payments'], day: -8, hour: 14, minute: 0, format: 'onsite', interviewer: 'Daniel Kim · Halcyon Pay', outcome: 'passed', feedback: 'Systems design and ledger reconciliation exercise were outstanding.' },
    { app: ['freya', 'loom-em'], day: -6, hour: 13, minute: 0, format: 'video', interviewer: 'Hannah Weiss', outcome: 'passed', feedback: 'Great platform org design; move to onsite.' },
    { app: ['sofia', 'meridian-clinical'], day: -5, hour: 10, minute: 30, format: 'phone', interviewer: 'Dr. Samuel Okafor', outcome: 'passed', feedback: 'Solid FHIR knowledge. Technical round next.' },
    { app: ['ravi', 'meridian-designer'], day: -4, hour: 14, minute: 0, format: 'video', interviewer: 'Dr. Samuel Okafor', outcome: 'passed', feedback: 'Case study was thoughtful and evidence-led. Offer approved.' },
    { app: ['kofi', 'verdant-grid'], day: -9, hour: 15, minute: 0, format: 'video', interviewer: 'Nadia Farouk', outcome: 'passed', feedback: 'Outstanding energy systems depth. Offer approved.' },
    { app: ['aisha', 'loom-csm'], day: -16, hour: 11, minute: 0, format: 'video', interviewer: 'Hannah Weiss', outcome: 'passed', feedback: 'DACH enterprise experience clear. Offer extended.' },
    { app: ['aisha', 'loom-csm'], day: -13, hour: 14, minute: 0, format: 'onsite', interviewer: 'Lena Hoffmann · Loom & Ledger', outcome: 'passed', feedback: 'Great onboarding plan. Offer extended.' },
    { app: ['elena', 'loom-frontend'], day: -21, hour: 10, minute: 0, format: 'video', interviewer: 'Hannah Weiss', outcome: 'passed', feedback: 'Strong frontend. Role closed after headcount review.' },
    { app: ['lucas', 'loom-csm'], day: -10, hour: 15, minute: 0, format: 'video', interviewer: 'Hannah Weiss', outcome: 'failed', feedback: 'Good CS basics but limited DACH enterprise depth.' },
    { app: ['oliver', 'halcyon-payments'], day: -14, hour: 11, minute: 0, format: 'video', interviewer: 'Priya Raman', outcome: 'failed', feedback: 'Strong PM background, not a fit for a staff backend role.' },
    { app: ['ben', 'kite-fullstack'], day: -4, hour: 11, minute: 0, format: 'video', interviewer: 'Olivia Tran', outcome: 'failed', feedback: 'Good attitude but not enough depth for this opening.' },
    { app: ['diego', 'kite-fullstack'], day: -3, hour: 10, minute: 0, format: 'video', interviewer: 'Olivia Tran', outcome: 'passed', feedback: 'Strong product sense and marketplace experience. Final round.' },
    { app: ['isla', 'verdant-grid'], day: -5, hour: 14, minute: 0, format: 'video', interviewer: 'Nadia Farouk', outcome: 'passed', feedback: 'Strong real-time systems reasoning. Next: team panel.' },
    { app: ['ingrid', 'cobalt-edi'], day: -3, hour: 15, minute: 30, format: 'phone', interviewer: 'Marcus Bell', outcome: 'passed', feedback: 'Knows EDI mapping cold. Technical screen next.' },
    { app: ['samira', 'loom-em'], day: -4, hour: 16, minute: 0, format: 'video', interviewer: 'Hannah Weiss', outcome: 'passed', feedback: 'Strong fintech leadership; panel next.' },
    { app: ['noah', 'kite-fullstack'], day: -2, hour: 10, minute: 0, format: 'video', interviewer: 'Olivia Tran', outcome: 'passed', feedback: 'Great product instincts; onsite next.' },
  ],
};

// ---------------------------------------------------------------------------
// Northstar People — people-first talent partner for climate, education,
// community health, robotics and civic organisations
// ---------------------------------------------------------------------------
const NORTHSTAR = {
  clients: [
    { key: 'aurora', companyName: 'Aurora Climate Fund', industry: 'Climate finance · Philanthropy', contactName: 'Leah Goldberg', contactEmail: 'leah.goldberg@auroraclimate.example', tier: 'strategic', notes: 'Climate finance fund deploying £120m over five years. Values-led hiring; panel includes a lived-experience advisor.' },
    { key: 'brightline', companyName: 'Brightline Schools', industry: 'Education · Edtech', contactName: 'Andre Thompson', contactEmail: 'andre.thompson@brightlineschools.example', tier: 'preferred', notes: 'Multi-academy trust of 14 schools. Hiring for the new STEM curriculum and learning platform.' },
    { key: 'harbor', companyName: 'Harbor Health Collective', industry: 'Community health', contactName: 'Dr. Rosa Martinez', contactEmail: 'rosa.martinez@harborhealth.example', tier: 'strategic', notes: 'Community health partnership across Glasgow and the west. Programme roles are grant-funded.' },
    { key: 'terranova', companyName: 'Terra Nova Robotics', industry: 'Robotics · Deep tech', contactName: 'Kenji Watanabe', contactEmail: 'kenji.watanabe@terranovarobotics.example', tier: 'preferred', notes: 'Field robotics for agriculture. Onsite lab in Cambridge; visa sponsorship available for specialist roles.' },
    { key: 'civic', companyName: 'Civic Works Studio', industry: 'Govtech · Civic design', contactName: 'Priya Desai', contactEmail: 'priya.desai@civicworks.example', tier: 'standard', notes: 'Service design studio working with local authorities. Public-sector procurement timelines.' },
    { key: 'littlefern', companyName: 'Little Fern Foods', industry: 'Sustainable food · DTC', contactName: 'Clara Lindholm', contactEmail: 'clara@littlefernfoods.example', tier: 'standard', notes: 'B-Corp certified food brand; lean commercial team. Fast, founder-led decisions.' },
  ],
  jobs: [
    { key: 'aurora-analyst', client: 'aurora', title: 'Climate Investment Analyst', location: 'London', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 60000, salaryMax: 75000, daysAgo: 18, workMode: 'hybrid', equityBand: '0% – 0.05%' },
    { key: 'aurora-portfolio', client: 'aurora', title: 'Portfolio Manager, Nature-Based Solutions', location: 'London', employmentType: 'full_time', seniority: 'lead', status: 'open', salaryMin: 95000, salaryMax: 120000, daysAgo: 27, workMode: 'hybrid', equityBand: '0.05% – 0.10%' },
    { key: 'aurora-impact', client: 'aurora', title: 'Impact Reporting Associate', location: 'London', employmentType: 'contract', seniority: 'junior', status: 'on_hold', salaryMin: 320, salaryMax: 380, daysAgo: 36, workMode: 'remote', equityBand: 'None · contract' },
    { key: 'brightline-curriculum', client: 'brightline', title: 'Head of Curriculum, STEM', location: 'Bristol', employmentType: 'full_time', seniority: 'lead', status: 'open', salaryMin: 68000, salaryMax: 82000, daysAgo: 22, workMode: 'hybrid', equityBand: '0%' },
    { key: 'brightline-success', client: 'brightline', title: 'Teacher Success Manager', location: 'Remote · UK', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 52000, salaryMax: 62000, daysAgo: 12, workMode: 'remote', equityBand: '0%' },
    { key: 'brightline-pm', client: 'brightline', title: 'Product Manager, Learning Platform', location: 'Bristol', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 70000, salaryMax: 85000, daysAgo: 8, workMode: 'remote', equityBand: '0.01% – 0.03%' },
    { key: 'harbor-programme', client: 'harbor', title: 'Community Health Programme Lead', location: 'Glasgow', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 60000, salaryMax: 72000, daysAgo: 20, workMode: 'onsite', equityBand: '0%' },
    { key: 'harbor-partnerships', client: 'harbor', title: 'Partnerships Manager, Public Health', location: 'Glasgow', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 52000, salaryMax: 64000, daysAgo: 10, workMode: 'hybrid', equityBand: '0%' },
    { key: 'harbor-data', client: 'harbor', title: 'Data & Evaluation Analyst', location: 'Remote · UK', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 50000, salaryMax: 62000, daysAgo: 6, workMode: 'remote', equityBand: '0%' },
    { key: 'terranova-embedded', client: 'terranova', title: 'Embedded Software Engineer', location: 'Cambridge', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 78000, salaryMax: 95000, daysAgo: 16, workMode: 'onsite', equityBand: '0.08% – 0.15%' },
    { key: 'terranova-controls', client: 'terranova', title: 'Controls Engineer, Field Robotics', location: 'Cambridge', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 62000, salaryMax: 78000, daysAgo: 9, workMode: 'hybrid', equityBand: '0.04% – 0.08%' },
    { key: 'terranova-tpm', client: 'terranova', title: 'Technical Program Manager', location: 'London', employmentType: 'full_time', seniority: 'senior', status: 'closed', salaryMin: 80000, salaryMax: 95000, daysAgo: 58, workMode: 'hybrid', equityBand: '0.03% – 0.06%' },
    { key: 'civic-service', client: 'civic', title: 'Service Designer, Public Services', location: 'Manchester', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 62000, salaryMax: 74000, daysAgo: 14, workMode: 'hybrid', equityBand: '0%' },
    { key: 'civic-delivery', client: 'civic', title: 'Delivery Manager, Digital Citizenship', location: 'Manchester', employmentType: 'full_time', seniority: 'mid', status: 'open', salaryMin: 55000, salaryMax: 67000, daysAgo: 7, workMode: 'remote', equityBand: '0%' },
    { key: 'fern-partnerships', client: 'littlefern', title: 'Brand Partnerships Lead', location: 'Bristol', employmentType: 'full_time', seniority: 'senior', status: 'open', salaryMin: 58000, salaryMax: 70000, daysAgo: 11, workMode: 'hybrid', equityBand: '0.02% – 0.05%' },
    { key: 'fern-supply', client: 'littlefern', title: 'Supply Chain Coordinator', location: 'Bristol', employmentType: 'full_time', seniority: 'junior', status: 'open', salaryMin: 34000, salaryMax: 42000, daysAgo: 5, workMode: 'onsite', equityBand: '0.00% – 0.01%' },
    { key: 'fern-social', client: 'littlefern', title: 'Social Media Manager (Contract)', location: 'Remote · UK', employmentType: 'contract', seniority: 'mid', status: 'on_hold', salaryMin: 280, salaryMax: 340, daysAgo: 23, workMode: 'remote', equityBand: 'None · contract' },
  ],
  candidates: [
    { key: 'nia', name: 'Nia Thompson', email: 'nia.thompson@example.com', headline: 'Climate finance analyst · impact investing', skills: ['Financial Modelling', 'ESG', 'Impact Investing', 'Excel', 'Python'], location: 'London', source: 'linkedin', yearsExperience: 6, visaSponsorship: false },
    { key: 'kwame', name: 'Kwame Boateng', email: 'kwame.boateng@example.com', headline: 'Portfolio manager · nature-based solutions', skills: ['Portfolio Management', 'Carbon Markets', 'Due Diligence', 'Forestry'], location: 'London', source: 'referral', yearsExperience: 12, visaSponsorship: false },
    { key: 'astrid', name: 'Astrid Holm', email: 'astrid.holm@example.com', headline: 'Impact reporting specialist · sustainable finance', skills: ['Impact Measurement', 'GRI', 'Data Analysis', 'Sustainability Reporting'], location: 'Copenhagen · remote', source: 'website', yearsExperience: 5, visaSponsorship: true },
    { key: 'daniel', name: 'Daniel Osei', email: 'daniel.osei@example.com', headline: 'Curriculum leader · STEM education', skills: ['Curriculum Design', 'STEM', 'Teacher Training', 'Leadership'], location: 'Bristol', source: 'referral', yearsExperience: 11, visaSponsorship: false },
    { key: 'grace', name: 'Grace Liu', email: 'grace.liu@example.com', headline: 'Customer success leader · edtech', skills: ['Customer Success', 'Onboarding', 'SaaS', 'Data Analysis'], location: 'Remote · UK', source: 'linkedin', yearsExperience: 7, visaSponsorship: false },
    { key: 'samir', name: 'Samir Patel', email: 'samir.patel@example.com', headline: 'Edtech product manager · learning science', skills: ['Product Management', 'Learning Science', 'Discovery', 'Analytics'], location: 'Bristol', source: 'outbound', yearsExperience: 8, visaSponsorship: false },
    { key: 'fiona', name: 'Fiona MacLeod', email: 'fiona.macleod@example.com', headline: 'Community health programme manager', skills: ['Programme Management', 'Public Health', 'Community Engagement', 'Partnerships'], location: 'Glasgow', source: 'referral', yearsExperience: 9, visaSponsorship: false },
    { key: 'joel', name: 'Joel Adebayo', email: 'joel.adebayo@example.com', headline: 'Partnerships manager · public health', skills: ['Partnerships', 'Public Health', 'Stakeholder Engagement', 'Public Funding'], location: 'Glasgow', source: 'event', yearsExperience: 7, visaSponsorship: false },
    { key: 'helena', name: 'Helena Costa', email: 'helena.costa@example.com', headline: 'Monitoring & evaluation analyst', skills: ['M&E', 'R', 'SQL', 'Survey Design', 'Data Visualisation'], location: 'Lisbon · remote', source: 'linkedin', yearsExperience: 6, visaSponsorship: true },
    { key: 'tomasz', name: 'Tomasz Nowak', email: 'tomasz.nowak@example.com', headline: 'Embedded software engineer · robotics', skills: ['C', 'C++', 'Rust', 'Embedded Linux', 'RTOS'], location: 'Cambridge', source: 'linkedin', yearsExperience: 8, visaSponsorship: false },
    { key: 'aiko', name: 'Aiko Tanaka', email: 'aiko.tanaka@example.com', headline: 'Controls engineer · field robotics', skills: ['Control Systems', 'Robotics', 'MATLAB', 'Python', 'ROS'], location: 'Cambridge', source: 'event', yearsExperience: 6, visaSponsorship: true },
    { key: 'rebecca', name: 'Rebecca Stein', email: 'rebecca.stein@example.com', headline: 'Technical program manager · hardware', skills: ['Program Management', 'Hardware', 'Agile', 'Stakeholder Management'], location: 'London', source: 'outbound', yearsExperience: 10, visaSponsorship: false },
    { key: 'omar', name: 'Omar Haddad', email: 'omar.haddad@example.com', headline: 'Service designer · public services', skills: ['Service Design', 'User Research', 'Co-design', 'Prototyping'], location: 'Manchester', source: 'referral', yearsExperience: 7, visaSponsorship: false },
    { key: 'lucy', name: 'Lucy Bennett', email: 'lucy.bennett@example.com', headline: 'Delivery manager · digital public services', skills: ['Agile Delivery', 'Public Sector', 'Facilitation', 'Digital Transformation'], location: 'Manchester', source: 'website', yearsExperience: 8, visaSponsorship: false },
    { key: 'mateo', name: 'Mateo Silva', email: 'mateo.silva@example.com', headline: 'Brand partnerships lead · sustainable food', skills: ['Brand Partnerships', 'Negotiation', 'Retail', 'FMCG'], location: 'Bristol', source: 'linkedin', yearsExperience: 9, visaSponsorship: false },
    { key: 'priya', name: 'Priya Nair', email: 'priya.nair@example.com', headline: 'Supply chain coordinator · food', skills: ['Supply Chain', 'Logistics', 'Excel', 'Supplier Management'], location: 'Bristol', source: 'website', yearsExperience: 3, visaSponsorship: false },
    { key: 'chris', name: "Chris O'Donnell", email: 'chris.odonnell@example.com', headline: 'Social media manager · purpose brands', skills: ['Social Media', 'Content Strategy', 'Community Management', 'Copywriting'], location: 'Remote · UK', source: 'event', yearsExperience: 5, visaSponsorship: false },
    { key: 'wanjiru', name: 'Wanjiru Kamau', email: 'wanjiru.kamau@example.com', headline: 'Climate policy adviser · adaptation', skills: ['Climate Policy', 'Public Affairs', 'Research', 'Stakeholder Engagement'], location: 'London', source: 'referral', yearsExperience: 10, visaSponsorship: true },
    { key: 'erik', name: 'Erik Johansson', email: 'erik.johansson@example.com', headline: 'Sustainability data analyst', skills: ['Python', 'SQL', 'Emissions Accounting', 'dbt'], location: 'Stockholm · remote', source: 'outbound', yearsExperience: 5, visaSponsorship: false },
    { key: 'dana', name: 'Dana Whitfield', email: 'dana.whitfield@example.com', headline: 'Learning experience designer', skills: ['Instructional Design', 'Learning Science', 'Articulate', 'Facilitation'], location: 'Remote · UK', source: 'website', yearsExperience: 6, visaSponsorship: false },
    { key: 'mohammed', name: 'Mohammed Al-Sayed', email: 'mohammed.alsayed@example.com', headline: 'Robotics software engineer · perception', skills: ['Python', 'C++', 'ROS', 'Computer Vision', 'SLAM'], location: 'Cambridge', source: 'event', yearsExperience: 7, visaSponsorship: true },
    { key: 'charlotte', name: 'Charlotte Dubois', email: 'charlotte.dubois@example.com', headline: 'Public health evaluator', skills: ['Evaluation', 'Qualitative Research', 'Public Health', 'French'], location: 'Manchester', source: 'linkedin', yearsExperience: 8, visaSponsorship: false },
    { key: 'jack', name: 'Jack Fitzgerald', email: 'jack.fitzgerald@example.com', headline: 'Junior programme coordinator', skills: ['Programme Support', 'Administration', 'Community Engagement'], location: 'Glasgow', source: 'website', yearsExperience: 2, visaSponsorship: false },
    { key: 'elif', name: 'Elif Yilmaz', email: 'elif.yilmaz@example.com', headline: 'Impact investment associate', skills: ['Financial Analysis', 'Impact Investing', 'SQL', 'ESG'], location: 'London', source: 'linkedin', yearsExperience: 5, visaSponsorship: true },
    { key: 'noahf', name: 'Noah Feldman', email: 'noah.feldman@example.com', headline: 'Programme officer · community health', skills: ['Programme Delivery', 'Community Engagement', 'Public Health', 'Reporting'], location: 'Glasgow', source: 'referral', yearsExperience: 4, visaSponsorship: false },
  ],
  applications: [
    ['nia', 'aurora-analyst', 'interview', 4.5, 14, 'Sharp climate finance thinking. Panel booked.'],
    ['kwame', 'aurora-portfolio', 'offer', 4.5, 24, 'Deep nature-based solutions experience. Offer approved.'],
    ['astrid', 'aurora-impact', 'interview', 4, 5, 'Strong reporting background; needs visa sponsorship.'],
    ['daniel', 'brightline-curriculum', 'interview', 5, 17, 'Inspiring STEM curriculum vision. Panel booked.'],
    ['grace', 'brightline-success', 'hired', 4.5, 25, 'Strong school partnership experience. Accepted offer, starts next month.'],
    ['samir', 'brightline-pm', 'interview', 4, 12, 'Strong learning-science product sense. Panel booked.'],
    ['fiona', 'harbor-programme', 'offer', 4.5, 19, 'Deep community health programme experience. Offer recommended.'],
    ['joel', 'harbor-partnerships', 'interview', 4, 11, 'Strong public-health networks. Next round.'],
    ['helena', 'harbor-data', 'screening', 4, 4, 'Good M&E toolkit; visa sponsorship required.'],
    ['tomasz', 'terranova-embedded', 'interview', 4.5, 10, 'Excellent embedded C++ depth. Onsite next.'],
    ['aiko', 'terranova-controls', 'screening', 4, 5, 'Strong controls background; needs visa sponsorship.'],
    ['rebecca', 'terranova-tpm', 'rejected', 3.5, 33, 'Strong programme leadership; role closed after roadmap review.'],
    ['omar', 'civic-service', 'interview', 4.5, 9, 'Thoughtful co-design practice. Panel next.'],
    ['lucy', 'civic-delivery', 'offer', 4.5, 13, 'Strong public-sector delivery experience. Offer extended.'],
    ['mateo', 'fern-partnerships', 'interview', 4, 8, 'Great retail partnerships network. Next round.'],
    ['priya', 'fern-supply', 'screening', 3.5, 3, 'Good food supply chain exposure; early conversation.'],
    ['chris', 'fern-social', 'sourced', 3.5, 4, 'Solid content portfolio; role currently on hold.'],
    ['wanjiru', 'aurora-portfolio', 'screening', 4, 6, 'Strong climate policy background; investing experience to probe.'],
    ['erik', 'harbor-data', 'interview', 4, 10, 'Solid evaluation methods and SQL. Next round.'],
    ['dana', 'brightline-success', 'screening', 4, 3, 'Learning design background; teacher-facing empathy.'],
    ['mohammed', 'terranova-embedded', 'interview', 4.5, 7, 'Strong perception stack. Onsite next.'],
    ['charlotte', 'harbor-data', 'sourced', 4, 2, 'Public health evaluation background.'],
    ['jack', 'fern-supply', 'rejected', 2.5, 6, 'Good energy, limited supply chain exposure.'],
    ['elif', 'aurora-analyst', 'screening', 4, 3, 'Impact investing associate; strong analytical base.'],
    ['daniel', 'brightline-pm', 'sourced', 4.5, 2, 'Curriculum leader interested in the platform side.'],
    ['fiona', 'civic-delivery', 'sourced', 4, 1, 'Programme delivery experience; exploring civic delivery.'],
    ['nia', 'aurora-impact', 'sourced', 4.5, 1, 'Second track — reporting and impact measurement.'],
    ['omar', 'civic-delivery', 'screening', 4, 4, 'Service design strength; delivery fit to validate.'],
    ['lucy', 'civic-service', 'screening', 3.5, 2, 'Delivery leader exploring service design.'],
    ['tomasz', 'terranova-controls', 'sourced', 4, 1, 'Embedded depth adjacent to controls.'],
    ['aiko', 'terranova-embedded', 'sourced', 4, 2, 'Controls engineer with embedded C++ exposure.'],
    ['mateo', 'fern-social', 'screening', 3.5, 2, 'Brand background; contract role on hold.'],
    ['wanjiru', 'aurora-analyst', 'rejected', 4, 20, 'Strong policy background; not enough financial modelling for this role.'],
    ['erik', 'aurora-impact', 'sourced', 4, 1, 'Sustainability data skills; reporting track.'],
    ['elif', 'aurora-portfolio', 'rejected', 3.5, 18, 'Good potential, but not enough portfolio management experience yet.'],
    ['rebecca', 'terranova-embedded', 'rejected', 3, 15, 'More programme than embedded depth.'],
    ['priya', 'fern-partnerships', 'rejected', 3, 8, 'Strong operations, not enough brand partnerships experience.'],
    ['charlotte', 'harbor-programme', 'sourced', 4, 2, 'Evaluation lens; programme leadership stretch.'],
    ['dana', 'brightline-pm', 'screening', 4, 4, 'Learning design product thinking; strong user empathy.'],
    ['mohammed', 'terranova-controls', 'interview', 4.5, 8, 'Robotics all-rounder; controls interview passed.'],
    ['grace', 'brightline-pm', 'rejected', 3.5, 22, 'Success leader, not a product manager.'],
    ['fiona', 'harbor-partnerships', 'sourced', 4, 2, 'Programme leader exploring partnerships.',
    ],
    ['noahf', 'harbor-programme', 'hired', 4.5, 40, 'Hired last month after a strong programme panel.'],
  ],
  interviews: [
    { app: ['nia', 'aurora-analyst'], day: 2, hour: 11, minute: 0, format: 'video', interviewer: 'Leah Goldberg', outcome: 'pending' },
    { app: ['daniel', 'brightline-curriculum'], day: 1, hour: 14, minute: 0, format: 'video', interviewer: 'Andre Thompson', outcome: 'pending' },
    { app: ['samir', 'brightline-pm'], day: 3, hour: 10, minute: 0, format: 'video', interviewer: 'Andre Thompson', outcome: 'pending' },
    { app: ['joel', 'harbor-partnerships'], day: 2, hour: 15, minute: 0, format: 'video', interviewer: 'Dr. Rosa Martinez', outcome: 'pending' },
    { app: ['tomasz', 'terranova-embedded'], day: 4, hour: 10, minute: 0, format: 'onsite', interviewer: 'Kenji Watanabe', outcome: 'pending' },
    { app: ['omar', 'civic-service'], day: 3, hour: 13, minute: 30, format: 'video', interviewer: 'Priya Desai', outcome: 'pending' },
    { app: ['mateo', 'fern-partnerships'], day: 1, hour: 16, minute: 0, format: 'video', interviewer: 'Clara Lindholm', outcome: 'pending' },
    { app: ['erik', 'harbor-data'], day: 5, hour: 11, minute: 30, format: 'video', interviewer: 'Dr. Rosa Martinez', outcome: 'pending' },
    { app: ['mohammed', 'terranova-embedded'], day: 2, hour: 9, minute: 30, format: 'video', interviewer: 'Kenji Watanabe', outcome: 'pending' },
    { app: ['mohammed', 'terranova-controls'], day: 6, hour: 14, minute: 0, format: 'onsite', interviewer: 'Kenji Watanabe', outcome: 'pending' },
    { app: ['nia', 'aurora-analyst'], day: -4, hour: 11, minute: 0, format: 'phone', interviewer: 'Leah Goldberg', outcome: 'passed', feedback: 'Sharp climate finance thinking and a clear investment memo. Panel next.' },
    { app: ['kwame', 'aurora-portfolio'], day: -10, hour: 14, minute: 0, format: 'video', interviewer: 'Leah Goldberg', outcome: 'passed', feedback: 'Deep nature-based solutions experience. Offer approved.' },
    { app: ['kwame', 'aurora-portfolio'], day: -7, hour: 10, minute: 0, format: 'onsite', interviewer: 'Leah Goldberg', outcome: 'passed', feedback: 'Excellent portfolio walkthrough. Offer approved.' },
    { app: ['astrid', 'aurora-impact'], day: -1, hour: 11, minute: 0, format: 'video', interviewer: 'Leah Goldberg', outcome: 'failed', feedback: 'Solid reporting skills, but limited investment analysis depth.' },
    { app: ['daniel', 'brightline-curriculum'], day: -5, hour: 13, minute: 0, format: 'video', interviewer: 'Andre Thompson', outcome: 'passed', feedback: 'Inspiring STEM curriculum vision. Panel next.' },
    { app: ['grace', 'brightline-success'], day: -14, hour: 11, minute: 0, format: 'video', interviewer: 'Andre Thompson', outcome: 'passed', feedback: 'Strong school partnership experience. Offer extended.' },
    { app: ['grace', 'brightline-success'], day: -11, hour: 14, minute: 0, format: 'onsite', interviewer: 'Andre Thompson', outcome: 'passed', feedback: 'Great teacher-success playbook. Offer extended.' },
    { app: ['samir', 'brightline-pm'], day: -5, hour: 10, minute: 0, format: 'video', interviewer: 'Andre Thompson', outcome: 'passed', feedback: 'Strong learning-science product sense. Next: panel.' },
    { app: ['fiona', 'harbor-programme'], day: -8, hour: 11, minute: 0, format: 'video', interviewer: 'Dr. Rosa Martinez', outcome: 'passed', feedback: 'Deep community health programme experience. Offer recommended.' },
    { app: ['joel', 'harbor-partnerships'], day: -4, hour: 15, minute: 0, format: 'phone', interviewer: 'Dr. Rosa Martinez', outcome: 'passed', feedback: 'Strong public-health networks. Next round.' },
    { app: ['tomasz', 'terranova-embedded'], day: -5, hour: 10, minute: 0, format: 'phone', interviewer: 'Kenji Watanabe', outcome: 'passed', feedback: 'Excellent embedded C++ depth. Onsite next.' },
    { app: ['rebecca', 'terranova-tpm'], day: -20, hour: 14, minute: 0, format: 'video', interviewer: 'Kenji Watanabe', outcome: 'passed', feedback: 'Strong programme leadership. Role closed after roadmap review.' },
    { app: ['omar', 'civic-service'], day: -4, hour: 11, minute: 0, format: 'video', interviewer: 'Priya Desai', outcome: 'passed', feedback: 'Thoughtful co-design practice. Panel next.' },
    { app: ['lucy', 'civic-delivery'], day: -6, hour: 10, minute: 0, format: 'video', interviewer: 'Priya Desai', outcome: 'passed', feedback: 'Strong public-sector delivery experience. Offer extended.' },
    { app: ['mateo', 'fern-partnerships'], day: -3, hour: 14, minute: 0, format: 'video', interviewer: 'Clara Lindholm', outcome: 'passed', feedback: 'Great retail partnerships network. Next round.' },
    { app: ['erik', 'harbor-data'], day: -4, hour: 15, minute: 0, format: 'video', interviewer: 'Dr. Rosa Martinez', outcome: 'passed', feedback: 'Solid evaluation methods and SQL. Next round.' },
    { app: ['mohammed', 'terranova-embedded'], day: -3, hour: 10, minute: 0, format: 'phone', interviewer: 'Kenji Watanabe', outcome: 'passed', feedback: 'Strong perception stack. Onsite next.' },
    { app: ['mohammed', 'terranova-controls'], day: -2, hour: 11, minute: 0, format: 'video', interviewer: 'Kenji Watanabe', outcome: 'passed', feedback: 'Good ROS fundamentals. Onsite next.' },
    { app: ['wanjiru', 'aurora-analyst'], day: -12, hour: 10, minute: 0, format: 'video', interviewer: 'Leah Goldberg', outcome: 'failed', feedback: 'Strong policy background; not enough financial modelling for this role.' },
    { app: ['elif', 'aurora-portfolio'], day: -9, hour: 14, minute: 0, format: 'video', interviewer: 'Leah Goldberg', outcome: 'failed', feedback: 'Good potential, but not enough portfolio management experience yet.' },
    { app: ['rebecca', 'terranova-embedded'], day: -8, hour: 10, minute: 0, format: 'video', interviewer: 'Kenji Watanabe', outcome: 'failed', feedback: 'More programme than embedded depth.' },
    { app: ['jack', 'fern-supply'], day: -3, hour: 11, minute: 0, format: 'phone', interviewer: 'Clara Lindholm', outcome: 'failed', feedback: 'Good energy, limited supply chain exposure.' },
  ],
};

const DATASETS = { talentbridge: TALENTBRIDGE, northstar: NORTHSTAR };

// ---------------------------------------------------------------------------
// v2 patch (run after `flxbl schema migrate`)
// ---------------------------------------------------------------------------
async function applyV2(cred, data) {
  const jobs = await listAll(cred, 'Job');
  const candidates = await listAll(cred, 'Candidate');
  let jobsPatched = 0;
  let candidatesPatched = 0;
  for (const j of data.jobs) {
    if (j.equityBand === undefined) continue;
    const found = jobs.find((x) => x.title === j.title);
    if (!found) throw new Error(`[v2] job not found: ${j.title}`);
    if (found.equityBand !== j.equityBand) {
      await update(cred, 'Job', found.id, { equityBand: j.equityBand });
      jobsPatched += 1;
    }
  }
  for (const c of data.candidates) {
    if (c.visaSponsorship === undefined) continue;
    const found = candidates.find((x) => x.email === c.email || x.name === c.name);
    if (!found) throw new Error(`[v2] candidate not found: ${c.name}`);
    if (found.visaSponsorship !== c.visaSponsorship) {
      await update(cred, 'Candidate', found.id, { visaSponsorship: c.visaSponsorship });
      candidatesPatched += 1;
    }
  }
  return { jobsPatched, candidatesPatched };
}

// ---------------------------------------------------------------------------
// v1 seed — idempotent ensure
// ---------------------------------------------------------------------------
async function seedTenant(tenant, data) {
  const cred = readCred(tenant);
  console.log(`\n▸ ${tenant} (${cred.label})`);

  // --- Clients
  const existingClients = await listAll(cred, 'Client');
  const clientByKey = new Map();
  let createdClients = 0;
  for (const c of data.clients) {
    const { key, ...fields } = c;
    let row = existingClients.find((x) => x.companyName === c.companyName);
    if (!row) {
      row = await create(cred, 'Client', fields);
      createdClients += 1;
    }
    clientByKey.set(key, row);
  }
  console.log(`  clients: ${clientByKey.size} (${createdClients} new)`);

  // --- Jobs + Client HAS_JOB Job
  const existingJobs = await listAll(cred, 'Job');
  const jobByKey = new Map();
  const clientLinked = new Map(); // clientKey -> Set(jobIds)
  async function linkedJobs(clientKey) {
    if (!clientLinked.has(clientKey)) {
      const rows = await relList(cred, 'Client', clientByKey.get(clientKey).id, 'HAS_JOB');
      clientLinked.set(clientKey, new Set((rows || []).map((r) => r.target.id)));
    }
    return clientLinked.get(clientKey);
  }
  let createdJobs = 0;
  for (const j of data.jobs) {
    const { key, client, daysAgo, equityBand, ...fields } = j;
    let row = existingJobs.find((x) => x.title === j.title);
    if (!row) {
      row = await create(cred, 'Job', { ...fields, openedAt: isoDaysAgo(daysAgo) });
      createdJobs += 1;
    }
    jobByKey.set(key, row);
    const set = await linkedJobs(client);
    if (!set.has(row.id)) {
      await relCreate(cred, 'Client', clientByKey.get(client).id, 'HAS_JOB', row.id);
      set.add(row.id);
    }
  }
  console.log(`  jobs: ${jobByKey.size} (${createdJobs} new), client→job links ensured`);

  // --- Candidates
  const existingCandidates = await listAll(cred, 'Candidate');
  const candidateByKey = new Map();
  let createdCandidates = 0;
  for (const c of data.candidates) {
    const { key, visaSponsorship, ...fields } = c;
    let row = existingCandidates.find((x) => x.email === c.email);
    if (!row) {
      row = await create(cred, 'Candidate', fields);
      createdCandidates += 1;
    }
    candidateByKey.set(key, row);
  }
  console.log(`  candidates: ${candidateByKey.size} (${createdCandidates} new)`);

  // --- Applications + Job HAS_APPLICATION Application + Candidate SUBMITTED_APPLICATION Application
  const existingApps = await listAll(cred, 'Application');
  const appByKey = new Map(); // 'cand|job' -> app
  const linkMap = new Map(); // appId -> { jobId?, candidateId? }
  if (existingApps.length > 0) {
    for (const [key, job] of jobByKey) {
      const rows = await relList(cred, 'Job', job.id, 'HAS_APPLICATION');
      for (const r of rows || []) {
        const m = linkMap.get(r.target.id) || {};
        m.jobId = job.id;
        linkMap.set(r.target.id, m);
      }
    }
    for (const [key, cand] of candidateByKey) {
      const rows = await relList(cred, 'Candidate', cand.id, 'SUBMITTED_APPLICATION');
      for (const r of rows || []) {
        const m = linkMap.get(r.target.id) || {};
        m.candidateId = cand.id;
        linkMap.set(r.target.id, m);
      }
    }
    for (const app of existingApps) {
      const m = linkMap.get(app.id);
      if (!m) continue;
      const cKey = [...candidateByKey.entries()].find(([, v]) => v.id === m.candidateId)?.[0];
      const jKey = [...jobByKey.entries()].find(([, v]) => v.id === m.jobId)?.[0];
      if (cKey && jKey) appByKey.set(`${cKey}|${jKey}`, app);
    }
  }
  let createdApps = 0;
  let appLinks = 0;
  for (const [candKey, jobKey, stage, score, daysAgo, notes] of data.applications) {
    const cand = candidateByKey.get(candKey);
    const job = jobByKey.get(jobKey);
    if (!cand || !job) throw new Error(`Bad application tuple ${candKey} → ${jobKey}`);
    const appKey = `${candKey}|${jobKey}`;
    let app = appByKey.get(appKey);
    if (!app) {
      app = await create(cred, 'Application', { stage, score, notes, appliedAt: isoDaysAgo(daysAgo) });
      appByKey.set(appKey, app);
      createdApps += 1;
    }
    const links = linkedAppsFor(app.id);
    if (!links.jobId) {
      await relCreate(cred, 'Job', job.id, 'HAS_APPLICATION', app.id);
      links.jobId = job.id;
      appLinks += 1;
    }
    if (!links.candidateId) {
      await relCreate(cred, 'Candidate', cand.id, 'SUBMITTED_APPLICATION', app.id);
      links.candidateId = cand.id;
      appLinks += 1;
    }
  }
  function linkedAppsFor(appId) {
    if (!linkMap.has(appId)) linkMap.set(appId, {});
    return linkMap.get(appId);
  }
  console.log(`  applications: ${appByKey.size} (${createdApps} new), ${appLinks} new relationship edges`);

  // --- Interviews + Application HAS_INTERVIEW Interview
  // Idempotent by signature: for each application we compare the desired
  // interview multiset (interviewer, format, outcome, local time-of-day) with
  // what is linked. If they differ (first run, or a partial earlier run), that
  // application's interview loop is recreated from scratch. The date is
  // deliberately excluded from the signature so re-running the seed on another
  // day still matches; the time-of-day is fixed by the seed data.
  const desiredByApp = new Map(); // appId -> [{ it, scheduledAt }]
  for (const it of data.interviews) {
    const [candKey, jobKey] = it.app;
    const app = appByKey.get(`${candKey}|${jobKey}`);
    if (!app) throw new Error(`Interview references missing application ${candKey} → ${jobKey}`);
    if (!desiredByApp.has(app.id)) desiredByApp.set(app.id, []);
    desiredByApp.get(app.id).push({ it, scheduledAt: atLocal(it.day, it.hour, it.minute) });
  }
  const hhmm = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? '??:??'
      : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const sigOf = (x) => `${x.interviewer || ''}|${x.format || ''}|${x.outcome || ''}|${hhmm(x.scheduledAt)}`;
  let createdInterviews = 0;
  let interviewLinks = 0;
  let skippedInterviews = 0;
  let repairedApps = 0;
  for (const [appId, desired] of desiredByApp) {
    const rows = await relList(cred, 'Application', appId, 'HAS_INTERVIEW');
    const linked = (rows || []).map((r) => r.target).filter(Boolean);
    const desiredSig = desired
      .map((d) => sigOf({ interviewer: d.it.interviewer, format: d.it.format, outcome: d.it.outcome, scheduledAt: d.scheduledAt }))
      .sort();
    const existingSig = linked.map(sigOf).sort();
    if (JSON.stringify(desiredSig) === JSON.stringify(existingSig)) {
      skippedInterviews += desired.length;
      continue;
    }
    if (linked.length > 0) {
      // Repair a partial or mis-seeded loop for this application.
      repairedApps += 1;
      for (const t of linked) await api(cred, 'DELETE', `/api/v1/dynamic/Interview/${t.id}`);
    }
    for (const { it, scheduledAt } of desired) {
      const row = await create(cred, 'Interview', {
        scheduledAt,
        format: it.format,
        interviewer: it.interviewer,
        outcome: it.outcome,
        ...(it.feedback ? { feedback: it.feedback } : {}),
      });
      await relCreate(cred, 'Application', appId, 'HAS_INTERVIEW', row.id);
      createdInterviews += 1;
      interviewLinks += 1;
    }
  }
  console.log(`  interviews: ${data.interviews.length} desired (${createdInterviews} new, ${skippedInterviews} already linked, ${repairedApps} loop(s) repaired), ${interviewLinks} new relationship edges`);

  return {
    tenant,
    label: cred.label,
    clients: clientByKey.size,
    jobs: jobByKey.size,
    candidates: candidateByKey.size,
    applications: appByKey.size,
    interviews: data.interviews.length,
  };
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
const started = Date.now();
try {
  if (V2_ONLY) {
    console.log('HireLoop seed — v2 field backfill (Job.equityBand, Candidate.visaSponsorship)');
    for (const tenant of TENANTS) {
      const result = await applyV2(readCred(tenant), DATASETS[tenant]);
      console.log(`  ✓ ${tenant}: ${result.jobsPatched} job(s) + ${result.candidatesPatched} candidate(s) patched`);
    }
    console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  } else {
    console.log(`HireLoop seed — ${INSTANCE}`);
    const summary = [];
    for (const tenant of TENANTS) summary.push(await seedTenant(tenant, DATASETS[tenant]));
    console.log('\nSeed summary:');
    for (const s of summary) console.log(`  ${s.label}: ${s.clients} clients · ${s.jobs} jobs · ${s.candidates} candidates · ${s.applications} applications · ${s.interviews} interviews`);
    console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s. Re-running is idempotent. Next: apply schema v2, then \`node seed.mjs --v2\`.`);
  }
} catch (err) {
  console.error('\n✗ Seed failed:', err.message);
  process.exit(1);
}
