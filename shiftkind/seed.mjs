#!/usr/bin/env node
/**
 * ShiftKind seed — realistic, idempotent data for both demo tenants.
 *
 *   node seed.mjs --stage v1     # core Program/Shift/Volunteer/Signup data on a v1 schema
 *   node seed.mjs --stage v2     # populate v2 fields (Shift.transportNeeded, Volunteer.emergencyContact)
 *   node seed.mjs                # both stages (use on the canonical v2 schema)
 *   node seed.mjs --tenant riverside
 *
 * Idempotent: records are matched by natural keys (program name, volunteer email,
 * shift title, signup ↔ shift + volunteer). Dates are anchored to the day the
 * seed first runs; re-running reuses existing records instead of duplicating.
 * Auth: logs in with the demo accounts in .secrets/<tenant>.json (never printed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function firstArg(name) {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
// Deliberately NOT FLXBL_INSTANCE_URL: developer shells often export the hosted
// default (https://api.flxbl.dev). ShiftKind's seed targets the local stack unless
// SHIFTKIND_INSTANCE_URL or --instance is given explicitly.
const INSTANCE = (firstArg('instance') || process.env.SHIFTKIND_INSTANCE_URL || 'http://localhost:3001').replace(/\/$/, '');
function argValue(name) {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
const STAGE = (argValue('stage') || 'all').toLowerCase();
const ONLY = argValue('tenant');
if (!['v1', 'v2', 'all'].includes(STAGE)) {
  console.error('--stage must be v1, v2 or all');
  process.exit(2);
}

/* ── Date helpers: all seed dates are relative to "today" ─────────────── */
const NOW = new Date();
const MIDNIGHT = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate());

function at(dayOffset, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(MIDNIGHT.getFullYear(), MIDNIGHT.getMonth(), MIDNIGHT.getDate() + dayOffset, h, m, 0, 0);
  return d.toISOString();
}
function dayOnly(dayOffset) {
  const d = new Date(MIDNIGHT.getFullYear(), MIDNIGHT.getMonth(), MIDNIGHT.getDate() + dayOffset, 12, 0, 0, 0);
  return d.toISOString();
}
function hoursBetween(a, b) {
  return Math.round(((new Date(b).getTime() - new Date(a).getTime()) / 3_600_000) * 100) / 100;
}

/* ── Riverside Mutual Aid — a neighbourhood mutual-aid collective ───────── */
const RIVERSIDE = {
  key: 'riverside',
  programs: [
    { name: 'Riverside Food Pantry', category: 'food', status: 'active', startDay: -120, endDay: 300, summary: 'Weekly grocery distribution and home delivery for neighbours facing food insecurity.' },
    { name: 'Winter Warmth Shelter', category: 'housing', status: 'active', startDay: -45, endDay: 75, summary: 'Overnight shelter, warm meals and a safe bed through the cold season.' },
    { name: 'Reading Buddies', category: 'education', status: 'active', startDay: -60, endDay: 120, summary: 'After-school reading circles for elementary students at the community hall.' },
    { name: 'Riverfront Cleanup Crew', category: 'environment', status: 'upcoming', startDay: 5, endDay: 200, summary: 'Monthly riverside cleanups and invasive-species pulls along the east bank.' },
    { name: 'Community Wellness Clinic', category: 'health', status: 'active', startDay: -30, endDay: 150, summary: 'Free blood-pressure checks and wellness support at the community hall.' },
  ],
  volunteers: [
    { slug: 'maya', name: 'Maya Okafor', email: 'maya.okafor@example.org', phone: '(555) 014-2201', skills: ['Food handling', 'Cooking', 'Spanish'], availability: ['Weekday mornings', 'Saturday mornings'], status: 'active', emergencyContact: 'Dana Okafor · (555) 014-2288' },
    { slug: 'tomas', name: 'Tomás Rivera', email: 'tomas.rivera@example.org', phone: '(555) 014-2202', skills: ['Heavy lifting', 'Driving', 'Event setup'], availability: ['Weekday afternoons', 'Saturday mornings'], status: 'active', emergencyContact: 'Elena Rivera · (555) 014-2289' },
    { slug: 'joanne', name: 'Joanne Park', email: 'joanne.park@example.org', phone: '(555) 014-2203', skills: ['Tutoring', 'Reading support', 'Mentoring'], availability: ['Weekday afternoons', 'Sunday'], status: 'active', emergencyContact: 'David Park · (555) 014-2290' },
    { slug: 'desmond', name: 'Desmond Bell', email: 'desmond.bell@example.org', phone: '(555) 014-2204', skills: ['Cooking', 'Kitchen prep', 'Food handling'], availability: ['Weekday evenings', 'Saturday afternoons'], status: 'active', emergencyContact: 'Rita Bell · (555) 014-2291' },
    { slug: 'ivy', name: 'Ivy Chen', email: 'ivy.chen@example.org', phone: '(555) 014-2205', skills: ['Photography', 'Data entry', 'Event setup'], availability: ['Weekday mornings', 'Saturday mornings'], status: 'active', emergencyContact: 'Wei Chen · (555) 014-2292' },
    { slug: 'marcus', name: 'Marcus Webb', email: 'marcus.webb@example.org', phone: '(555) 014-2206', skills: ['Heavy lifting', 'Driving', 'Gardening'], availability: ['Weekday mornings', 'Saturday afternoons'], status: 'active', emergencyContact: 'Lena Webb · (555) 014-2293' },
    { slug: 'sofia', name: 'Sofia Alvarez', email: 'sofia.alvarez@example.org', phone: '(555) 014-2207', skills: ['Spanish', 'Translation', 'Tutoring'], availability: ['Weekday afternoons', 'Weekday evenings'], status: 'active', emergencyContact: 'Mateo Alvarez · (555) 014-2294' },
    { slug: 'ruth', name: 'Ruth Bannerman', email: 'ruth.bannerman@example.org', phone: '(555) 014-2208', skills: ['First aid', 'CPR certified', 'Mentoring'], availability: ['Weekday mornings', 'Sunday'], status: 'active', emergencyContact: 'George Bannerman · (555) 014-2295' },
    { slug: 'owen', name: 'Owen Fitzgerald', email: 'owen.fitzgerald@example.org', phone: '(555) 014-2209', skills: ['Gardening', 'Heavy lifting', 'Event setup'], availability: ['Saturday mornings', 'Saturday afternoons'], status: 'active', emergencyContact: 'Fiona Fitzgerald · (555) 014-2296' },
    { slug: 'priya', name: 'Priya Raman', email: 'priya.raman@example.org', phone: '(555) 014-2210', skills: ['Data entry', 'Photography', 'Translation'], availability: ['Weekday evenings', 'Sunday'], status: 'active', emergencyContact: 'Arjun Raman · (555) 014-2297' },
    { slug: 'hannah', name: 'Hannah Weiss', email: 'hannah.weiss@example.org', phone: '(555) 014-2211', skills: ['Cooking', 'Kitchen prep', 'Event setup'], availability: ['Weekday afternoons', 'Saturday mornings'], status: 'active', emergencyContact: 'Lukas Weiss · (555) 014-2298' },
    { slug: 'luis', name: 'Luis Ortega', email: 'luis.ortega@example.org', phone: '(555) 014-2212', skills: ['Driving', 'Heavy lifting', 'Spanish'], availability: ['Weekday mornings', 'Weekday afternoons'], status: 'inactive', emergencyContact: 'Carmen Ortega · (555) 014-2299' },
    { slug: 'amara', name: 'Amara Nwosu', email: 'amara.nwosu@example.org', phone: '(555) 014-2213', skills: ['Mentoring', 'Reading support', 'Tutoring'], availability: ['Weekday afternoons', 'Saturday mornings'], status: 'active', emergencyContact: 'Chidi Nwosu · (555) 014-2300' },
    { slug: 'ben', name: 'Ben Kowalski', email: 'ben.kowalski@example.org', phone: '(555) 014-2214', skills: ['First aid', 'Event setup', 'Heavy lifting'], availability: ['Saturday afternoons', 'Sunday'], status: 'active', emergencyContact: 'Talia Kowalski · (555) 014-2301' },
    { slug: 'elena', name: 'Elena Petrova', email: 'elena.petrova@example.org', phone: '(555) 014-2215', skills: ['Data entry', 'Photography', 'Event setup'], availability: ['Weekday mornings', 'Sunday'], status: 'active', emergencyContact: 'Mikhail Petrov · (555) 014-2302' },
    { slug: 'sam', name: 'Sam Tilden', email: 'sam.tilden@example.org', phone: '(555) 014-2216', skills: ['Gardening', 'Driving', 'Cooking'], availability: ['Flexible'], status: 'active', emergencyContact: 'Jordan Tilden · (555) 014-2303' },
  ],
  shifts: [
    { slug: 'pantry-sort-past', program: 'Riverside Food Pantry', title: 'Pantry sorting & bag packing', day: -9, start: '09:00', end: '12:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 8, status: 'open', notes: 'Please use the loading-dock entrance on Alder Lane.', transportNeeded: false },
    { slug: 'pantry-dist-past', program: 'Riverside Food Pantry', title: 'Saturday pantry distribution', day: -2, start: '08:00', end: '11:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 10, status: 'open', notes: 'Volunteers meet at the front table for a five-minute huddle at 7:45.', transportNeeded: false },
    { slug: 'shelter-intake-past', program: 'Winter Warmth Shelter', title: 'Overnight shelter intake', day: -3, start: '20:00', end: '23:00', location: "St. Anne's Parish Hall, 41 Water St", capacity: 4, status: 'full', notes: 'Bring a warm layer — the hall gets drafty after 10.', transportNeeded: true },
    { slug: 'reading-g12-past', program: 'Reading Buddies', title: 'Reading circle — Grades 1–2', day: -5, start: '15:30', end: '17:00', location: 'Eastside Library, Maple Room', capacity: 6, status: 'open', notes: 'Books and activity sheets are in the blue bin by the door.', transportNeeded: false },
    { slug: 'clinic-bp-past', program: 'Community Wellness Clinic', title: 'Blood pressure clinic', day: -1, start: '10:00', end: '13:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 5, status: 'open', notes: 'Training for the cuff stations happens on arrival — no experience needed.', transportNeeded: false },
    { slug: 'shelter-meal-past', program: 'Winter Warmth Shelter', title: 'Evening meal service', day: -6, start: '17:30', end: '20:30', location: "St. Anne's Parish Hall, 41 Water St", capacity: 8, status: 'open', notes: 'Kitchen doors open at 5:00 PM; meal is served at 6:00 PM sharp.', transportNeeded: false },
    { slug: 'shelter-meal-up', program: 'Winter Warmth Shelter', title: 'Evening meal service — holiday week', day: 1, start: '17:30', end: '20:30', location: "St. Anne's Parish Hall, 41 Water St", capacity: 8, status: 'open', notes: 'Doors open at 5:15 PM — check in with the kitchen lead.', transportNeeded: false },
    { slug: 'pantry-restock', program: 'Riverside Food Pantry', title: 'Tuesday pantry restock', day: 2, start: '10:00', end: '13:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 6, status: 'open', notes: 'Unload the delivery truck and rotate shelves by expiry date.', transportNeeded: false },
    { slug: 'reading-g35', program: 'Reading Buddies', title: 'Reading circle — Grades 3–5', day: 3, start: '15:30', end: '17:00', location: 'Eastside Library, Maple Room', capacity: 6, status: 'open', notes: 'We are starting a new chapter book — short prep notes are emailed the day before.', transportNeeded: false },
    { slug: 'cleanup-mill', program: 'Riverfront Cleanup Crew', title: 'Riverfront cleanup: Mill Street bend', day: 4, start: '09:00', end: '12:00', location: 'Mill Street boat ramp, north gate', capacity: 20, status: 'open', notes: 'Gloves, bags and pickers are provided. Wear boots — the bank is muddy.', transportNeeded: true },
    { slug: 'pantry-senior-boxes', program: 'Riverside Food Pantry', title: 'Senior box assembly', day: 5, start: '14:00', end: '16:30', location: 'Riverside Community Hall, 214 Mill St', capacity: 8, status: 'open', notes: 'We pack 60 boxes for our home-delivery neighbours. Light lifting only.', transportNeeded: true },
    { slug: 'shelter-coat', program: 'Winter Warmth Shelter', title: 'Winter coat give-away', day: 6, start: '10:00', end: '14:00', location: "St. Anne's Parish Hall, 41 Water St", capacity: 12, status: 'full', notes: 'Sorting, sizing and welcoming guests. Hot drinks provided for the crew.', transportNeeded: false },
    { slug: 'reading-repair', program: 'Reading Buddies', title: 'Library book repair morning', day: 7, start: '10:00', end: '12:00', location: 'Eastside Library, Maple Room', capacity: 4, status: 'cancelled', notes: 'Postponed — the librarian is out sick. We will reschedule for the new year.', transportNeeded: false },
    { slug: 'shelter-reset', program: 'Winter Warmth Shelter', title: 'Morning shelter reset', day: 8, start: '07:00', end: '09:00', location: "St. Anne's Parish Hall, 41 Water St", capacity: 5, status: 'open', notes: 'Strip beds, run laundry and set the hall back up for evening intake.', transportNeeded: false },
    { slug: 'pantry-baskets', program: 'Riverside Food Pantry', title: 'Holiday food basket packing', day: 9, start: '09:00', end: '12:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 14, status: 'open', notes: 'A big all-hands morning — bring a friend if you can. Music provided.', transportNeeded: false },
    { slug: 'clinic-flu', program: 'Community Wellness Clinic', title: 'Wellness check & warm line', day: 10, start: '09:00', end: '13:00', location: 'Riverside Community Hall, 214 Mill St', capacity: 6, status: 'cancelled', notes: 'Nurse schedule changed; a new date will be announced soon.', transportNeeded: false },
    { slug: 'cleanup-planting', program: 'Riverfront Cleanup Crew', title: 'Planting day at the riverside garden', day: 11, start: '10:00', end: '13:00', location: 'Riverside Community Garden, Alder Lane', capacity: 15, status: 'open', notes: 'We will plant 30 native shrubs along the path. Tools and gloves provided.', transportNeeded: true },
    { slug: 'reading-winter', program: 'Reading Buddies', title: 'Winter story hour', day: 13, start: '16:00', end: '17:30', location: 'Eastside Library, Maple Room', capacity: 8, status: 'open', notes: 'Volunteers read aloud in pairs — festive jumpers very welcome.', transportNeeded: false },
  ],
  signups: [
    // ——— past: pantry sorting
    { shift: 'pantry-sort-past', volunteer: 'maya', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'desmond', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'ivy', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'tomas', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'hannah', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'ruth', status: 'attended' },
    { shift: 'pantry-sort-past', volunteer: 'luis', status: 'attended' },
    // ——— past: Saturday distribution
    { shift: 'pantry-dist-past', volunteer: 'maya', status: 'attended', notes: 'Stayed late to help with the final boxes.' },
    { shift: 'pantry-dist-past', volunteer: 'desmond', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'ivy', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'hannah', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'sofia', status: 'attended', hours: 2.5, notes: 'Left a little early for a family commitment — logged 2.5 h.' },
    { shift: 'pantry-dist-past', volunteer: 'ben', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'amara', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'sam', status: 'attended' },
    { shift: 'pantry-dist-past', volunteer: 'priya', status: 'cancelled', notes: 'Cancelled the night before — a spot opened up.' },
    // ——— past: overnight shelter intake (full)
    { shift: 'shelter-intake-past', volunteer: 'ruth', status: 'attended' },
    { shift: 'shelter-intake-past', volunteer: 'ben', status: 'attended' },
    { shift: 'shelter-intake-past', volunteer: 'tomas', status: 'attended' },
    { shift: 'shelter-intake-past', volunteer: 'desmond', status: 'attended' },
    // ——— past: reading circle grades 1–2
    { shift: 'reading-g12-past', volunteer: 'joanne', status: 'attended' },
    { shift: 'reading-g12-past', volunteer: 'amara', status: 'attended' },
    { shift: 'reading-g12-past', volunteer: 'sofia', status: 'attended' },
    { shift: 'reading-g12-past', volunteer: 'priya', status: 'no_show', notes: 'Did not arrive; follow up before the next circle.' },
    // ——— past: blood pressure clinic (one attended still to confirm)
    { shift: 'clinic-bp-past', volunteer: 'ruth', status: 'attended', notes: 'Brought the spare cuff for the back room.' },
    { shift: 'clinic-bp-past', volunteer: 'priya', status: 'attended' },
    { shift: 'clinic-bp-past', volunteer: 'ben', status: 'confirmed' },
    // ——— past: evening meal service
    { shift: 'shelter-meal-past', volunteer: 'desmond', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'hannah', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'maya', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'tomas', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'sam', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'luis', status: 'attended' },
    { shift: 'shelter-meal-past', volunteer: 'joanne', status: 'confirmed' },
    // ——— upcoming: evening meal service — holiday week
    { shift: 'shelter-meal-up', volunteer: 'desmond', status: 'confirmed' },
    { shift: 'shelter-meal-up', volunteer: 'hannah', status: 'confirmed' },
    { shift: 'shelter-meal-up', volunteer: 'maya', status: 'confirmed' },
    { shift: 'shelter-meal-up', volunteer: 'tomas', status: 'confirmed' },
    { shift: 'shelter-meal-up', volunteer: 'sam', status: 'confirmed' },
    // ——— upcoming: pantry restock
    { shift: 'pantry-restock', volunteer: 'maya', status: 'confirmed' },
    { shift: 'pantry-restock', volunteer: 'tomas', status: 'confirmed' },
    { shift: 'pantry-restock', volunteer: 'ivy', status: 'confirmed' },
    { shift: 'pantry-restock', volunteer: 'hannah', status: 'confirmed' },
    // ——— upcoming: reading circle grades 3–5
    { shift: 'reading-g35', volunteer: 'joanne', status: 'confirmed' },
    { shift: 'reading-g35', volunteer: 'amara', status: 'confirmed' },
    { shift: 'reading-g35', volunteer: 'sofia', status: 'confirmed' },
    // ——— upcoming: riverfront cleanup (9 / 20)
    { shift: 'cleanup-mill', volunteer: 'owen', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'marcus', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'ben', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'sam', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'ivy', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'tomas', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'ruth', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'hannah', status: 'confirmed' },
    { shift: 'cleanup-mill', volunteer: 'elena', status: 'confirmed' },
    // ——— upcoming: senior box assembly (6 / 8)
    { shift: 'pantry-senior-boxes', volunteer: 'maya', status: 'confirmed' },
    { shift: 'pantry-senior-boxes', volunteer: 'desmond', status: 'confirmed' },
    { shift: 'pantry-senior-boxes', volunteer: 'hannah', status: 'confirmed' },
    { shift: 'pantry-senior-boxes', volunteer: 'ivy', status: 'confirmed' },
    { shift: 'pantry-senior-boxes', volunteer: 'ben', status: 'confirmed' },
    { shift: 'pantry-senior-boxes', volunteer: 'elena', status: 'confirmed' },
    // ——— upcoming: winter coat give-away (12 / 12 — full)
    { shift: 'shelter-coat', volunteer: 'maya', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'tomas', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'joanne', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'desmond', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'ivy', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'marcus', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'sofia', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'ruth', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'owen', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'amara', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'ben', status: 'confirmed' },
    { shift: 'shelter-coat', volunteer: 'hannah', status: 'confirmed' },
    // ——— upcoming: morning shelter reset (2 / 5)
    { shift: 'shelter-reset', volunteer: 'ben', status: 'confirmed' },
    { shift: 'shelter-reset', volunteer: 'sam', status: 'confirmed' },
    // ——— upcoming: holiday food basket packing (7 / 14)
    { shift: 'pantry-baskets', volunteer: 'maya', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'desmond', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'tomas', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'hannah', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'ivy', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'ruth', status: 'confirmed' },
    { shift: 'pantry-baskets', volunteer: 'marcus', status: 'confirmed' },
    // ——— upcoming: planting day (4 / 15)
    { shift: 'cleanup-planting', volunteer: 'owen', status: 'confirmed' },
    { shift: 'cleanup-planting', volunteer: 'marcus', status: 'confirmed' },
    { shift: 'cleanup-planting', volunteer: 'sam', status: 'confirmed' },
    { shift: 'cleanup-planting', volunteer: 'amara', status: 'confirmed' },
    // ——— upcoming: winter story hour (2 / 8)
    { shift: 'reading-winter', volunteer: 'joanne', status: 'confirmed' },
    { shift: 'reading-winter', volunteer: 'sofia', status: 'confirmed' },
  ],
};

/* ── BrightPaths Foundation — learning, nature & wellbeing ─────────────── */
const BRIGHTPATHS = {
  key: 'brightpaths',
  programs: [
    { name: 'BrightPaths Tutoring', category: 'education', status: 'active', startDay: -90, endDay: 180, summary: 'One-to-one tutoring and homework help for students in grades 4–8.' },
    { name: 'Family Literacy Nights', category: 'education', status: 'active', startDay: -50, endDay: 140, summary: 'Monthly reading nights for families and caregivers at Hillview Library.' },
    { name: 'Green Corridors', category: 'environment', status: 'active', startDay: -30, endDay: 240, summary: 'Tree planting, trail care and pollinator gardens along the east greenway.' },
    { name: 'Community Health Ambassadors', category: 'health', status: 'active', startDay: -20, endDay: 160, summary: 'Neighbourhood health walks, screening days and wellness check-ins.' },
  ],
  volunteers: [
    { slug: 'alice', name: 'Alice Monroe', email: 'alice.monroe@example.org', phone: '(555) 014-3101', skills: ['Tutoring', 'Reading support', 'Mentoring'], availability: ['Weekday afternoons', 'Saturday mornings'], status: 'active', emergencyContact: 'Paul Monroe · (555) 014-3180' },
    { slug: 'kwame', name: 'Kwame Adeyemi', email: 'kwame.adeyemi@example.org', phone: '(555) 014-3102', skills: ['Tutoring', 'Mentoring', 'Data entry'], availability: ['Weekday afternoons', 'Weekday evenings'], status: 'active', emergencyContact: 'Abena Adeyemi · (555) 014-3181' },
    { slug: 'jenna', name: 'Jenna Park', email: 'jenna.park@example.org', phone: '(555) 014-3103', skills: ['Reading support', 'Photography', 'Event setup'], availability: ['Weekday mornings', 'Saturday afternoons'], status: 'active', emergencyContact: 'Min Park · (555) 014-3182' },
    { slug: 'rafael', name: 'Rafael Santos', email: 'rafael.santos@example.org', phone: '(555) 014-3104', skills: ['Gardening', 'Heavy lifting', 'Driving'], availability: ['Saturday mornings', 'Saturday afternoons'], status: 'active', emergencyContact: 'Luz Santos · (555) 014-3183' },
    { slug: 'mira', name: 'Mira Patel', email: 'mira.patel@example.org', phone: '(555) 014-3105', skills: ['First aid', 'CPR certified', 'Translation'], availability: ['Weekday mornings', 'Sunday'], status: 'active', emergencyContact: 'Dev Patel · (555) 014-3184' },
    { slug: 'theo', name: 'Theo Lindqvist', email: 'theo.lindqvist@example.org', phone: '(555) 014-3106', skills: ['Gardening', 'Photography', 'Event setup'], availability: ['Flexible'], status: 'active', emergencyContact: 'Ingrid Lindqvist · (555) 014-3185' },
    { slug: 'grace', name: 'Grace Osei', email: 'grace.osei@example.org', phone: '(555) 014-3107', skills: ['Tutoring', 'Reading support', 'Spanish'], availability: ['Weekday afternoons', 'Sunday'], status: 'active', emergencyContact: 'Kofi Osei · (555) 014-3186' },
    { slug: 'daniel', name: 'Daniel Cho', email: 'daniel.cho@example.org', phone: '(555) 014-3108', skills: ['Data entry', 'Translation', 'Photography'], availability: ['Weekday evenings', 'Saturday mornings'], status: 'active', emergencyContact: 'Jina Cho · (555) 014-3187' },
    { slug: 'leila', name: 'Leila Haddad', email: 'leila.haddad@example.org', phone: '(555) 014-3109', skills: ['Translation', 'Mentoring', 'First aid'], availability: ['Weekday mornings', 'Weekday afternoons'], status: 'active', emergencyContact: 'Samir Haddad · (555) 014-3188' },
    { slug: 'noah', name: 'Noah Bergman', email: 'noah.bergman@example.org', phone: '(555) 014-3110', skills: ['Gardening', 'Heavy lifting', 'Driving'], availability: ['Saturday mornings', 'Sunday'], status: 'active', emergencyContact: 'Ava Bergman · (555) 014-3189' },
    { slug: 'tessa', name: 'Tessa Whitfield', email: 'tessa.whitfield@example.org', phone: '(555) 014-3111', skills: ['Event setup', 'Photography', 'Data entry'], availability: ['Weekday afternoons', 'Saturday mornings'], status: 'active', emergencyContact: 'Miles Whitfield · (555) 014-3190' },
    { slug: 'ibrahim', name: 'Ibrahim Saleh', email: 'ibrahim.saleh@example.org', phone: '(555) 014-3112', skills: ['Mentoring', 'Tutoring', 'First aid'], availability: ['Weekday evenings', 'Sunday'], status: 'active', emergencyContact: 'Nadia Saleh · (555) 014-3191' },
    { slug: 'chloe', name: 'Chloe Tran', email: 'chloe.tran@example.org', phone: '(555) 014-3113', skills: ['Reading support', 'Tutoring', 'Translation'], availability: ['Weekday afternoons', 'Saturday afternoons'], status: 'active', emergencyContact: 'Minh Tran · (555) 014-3192' },
    { slug: 'wes', name: 'Wes Carter', email: 'wes.carter@example.org', phone: '(555) 014-3114', skills: ['Gardening', 'Heavy lifting', 'Event setup'], availability: ['Weekday mornings', 'Saturday mornings'], status: 'inactive', emergencyContact: 'June Carter · (555) 014-3193' },
  ],
  shifts: [
    { slug: 'tutor-past', program: 'BrightPaths Tutoring', title: 'Homework lab — Tuesday session', day: -8, start: '15:30', end: '17:30', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 8, status: 'open', notes: 'Pair up with a student for the full session; prep notes are on the clipboard.', transportNeeded: false },
    { slug: 'literacy-past', program: 'Family Literacy Nights', title: 'Family Literacy Night: stories from around the world', day: -6, start: '18:00', end: '20:00', location: 'Hillview Library, Maple Room', capacity: 10, status: 'open', notes: 'Volunteers welcome families at the door and run a reading table.', transportNeeded: false },
    { slug: 'green-plant-past', program: 'Green Corridors', title: 'Tree planting: east greenway', day: -4, start: '09:00', end: '12:00', location: 'East Greenway trailhead, Gate 2', capacity: 15, status: 'open', notes: 'Shovels and saplings are delivered to Gate 2. Bring a water bottle.', transportNeeded: false },
    { slug: 'health-walk-past', program: 'Community Health Ambassadors', title: 'Saturday wellness walk', day: -2, start: '09:00', end: '10:30', location: 'Hillview Park, north steps', capacity: 8, status: 'full', notes: 'A gentle 3 km loop — we walk at the pace of the slowest pair.', transportNeeded: false },
    { slug: 'tutor-past2', program: 'BrightPaths Tutoring', title: 'Homework lab — Thursday session', day: -1, start: '15:30', end: '17:30', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 8, status: 'open', notes: 'Focus this week: fractions and reading comprehension.', transportNeeded: false },
    { slug: 'tutor-wed', program: 'BrightPaths Tutoring', title: 'Homework lab — Wednesday session', day: 1, start: '15:30', end: '17:30', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 8, status: 'open', notes: 'Van pick-up from Hillview Middle School at 3:00 PM — let us know if you can drive.', transportNeeded: true },
    { slug: 'literacy-next', program: 'Family Literacy Nights', title: 'Family Literacy Night: winter tales', day: 3, start: '18:00', end: '20:00', location: 'Hillview Library, Maple Room', capacity: 10, status: 'open', notes: 'Warm drinks and a cosy reading corner; helpers set up from 5:30 PM.', transportNeeded: false },
    { slug: 'green-garden', program: 'Green Corridors', title: 'Pollinator garden workday', day: 4, start: '09:00', end: '12:00', location: 'East Greenway trailhead, Gate 2', capacity: 12, status: 'open', notes: 'Mulching and seed sowing. We finish with soup at the trail hut.', transportNeeded: true },
    { slug: 'health-screening', program: 'Community Health Ambassadors', title: 'Community screening day', day: 5, start: '10:00', end: '14:00', location: 'Hillview Community Hall, 6 Station Rd', capacity: 10, status: 'open', notes: 'Volunteers greet guests, manage sign-in and hand out water. Training at 9:45.', transportNeeded: false },
    { slug: 'tutor-fri', program: 'BrightPaths Tutoring', title: 'Homework lab — Friday session', day: 6, start: '15:30', end: '17:00', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 6, status: 'open', notes: 'A shorter end-of-week session — games and reading aloud welcome.', transportNeeded: false },
    { slug: 'green-trail', program: 'Green Corridors', title: 'Trail care morning', day: 7, start: '08:30', end: '11:30', location: 'East Greenway trailhead, Gate 2', capacity: 12, status: 'full', notes: 'Clearing the boardwalk and re-marking the route. All 12 spots filled — thank you!', transportNeeded: false },
    { slug: 'literacy-cancel', program: 'Family Literacy Nights', title: 'Family Literacy Night: poetry slam', day: 8, start: '18:00', end: '20:00', location: 'Hillview Library, Maple Room', capacity: 10, status: 'cancelled', notes: 'Rescheduled to January — the venue had a double booking.', transportNeeded: false },
    { slug: 'health-walk-next', program: 'Community Health Ambassadors', title: 'Thursday lunchtime wellness walk', day: 9, start: '12:00', end: '13:00', location: 'Hillview Park, north steps', capacity: 10, status: 'open', notes: 'A 45-minute lunchtime loop around the pond — all paces welcome.', transportNeeded: false },
    { slug: 'tutor-sat', program: 'BrightPaths Tutoring', title: 'Saturday study skills workshop', day: 10, start: '10:00', end: '12:30', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 10, status: 'open', notes: 'A hands-on workshop on note-taking and exam prep for grades 6–8.', transportNeeded: true },
    { slug: 'green-planting2', program: 'Green Corridors', title: 'Winter tree planting: north loop', day: 12, start: '09:00', end: '12:00', location: 'East Greenway trailhead, Gate 2', capacity: 15, status: 'open', notes: 'The last planting day of the year — 20 bare-root trees to get in the ground.', transportNeeded: true },
    { slug: 'health-firstaid', program: 'Community Health Ambassadors', title: 'First aid refresher for volunteers', day: 13, start: '13:00', end: '16:00', location: 'Hillview Community Hall, 6 Station Rd', capacity: 12, status: 'open', notes: 'A certified trainer walks through CPR and common first-aid scenarios.', transportNeeded: false },
    { slug: 'tutor-winter', program: 'BrightPaths Tutoring', title: 'Holiday reading buddies party', day: 15, start: '15:30', end: '17:00', location: 'BrightPaths Learning Centre, 18 Alder Ave', capacity: 8, status: 'open', notes: 'A relaxed session with hot chocolate, board games and a book swap.', transportNeeded: false },
  ],
  signups: [
    // ——— past: Tuesday homework lab
    { shift: 'tutor-past', volunteer: 'alice', status: 'attended', notes: 'Worked on fractions with two students — they nailed the worksheet.' },
    { shift: 'tutor-past', volunteer: 'kwame', status: 'attended' },
    { shift: 'tutor-past', volunteer: 'grace', status: 'attended' },
    { shift: 'tutor-past', volunteer: 'chloe', status: 'attended' },
    { shift: 'tutor-past', volunteer: 'daniel', status: 'attended' },
    { shift: 'tutor-past', volunteer: 'leila', status: 'attended' },
    { shift: 'tutor-past', volunteer: 'tessa', status: 'no_show', notes: 'No sign of Tessa — we will check in before the next lab.' },
    // ——— past: family literacy night
    { shift: 'literacy-past', volunteer: 'jenna', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'alice', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'grace', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'chloe', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'tessa', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'daniel', status: 'attended' },
    { shift: 'literacy-past', volunteer: 'ibrahim', status: 'attended' },
    // ——— past: tree planting
    { shift: 'green-plant-past', volunteer: 'rafael', status: 'attended', notes: 'Brought the extra saplings from the nursery.' },
    { shift: 'green-plant-past', volunteer: 'theo', status: 'attended' },
    { shift: 'green-plant-past', volunteer: 'noah', status: 'attended' },
    { shift: 'green-plant-past', volunteer: 'wes', status: 'attended' },
    { shift: 'green-plant-past', volunteer: 'mira', status: 'attended' },
    { shift: 'green-plant-past', volunteer: 'tessa', status: 'attended' },
    // ——— past: Saturday wellness walk (8 / 8 — full)
    { shift: 'health-walk-past', volunteer: 'mira', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'leila', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'ibrahim', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'grace', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'alice', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'theo', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'daniel', status: 'attended' },
    { shift: 'health-walk-past', volunteer: 'kwame', status: 'attended' },
    // ——— past: Thursday homework lab (5 attended, 1 awaiting attendance)
    { shift: 'tutor-past2', volunteer: 'alice', status: 'attended' },
    { shift: 'tutor-past2', volunteer: 'kwame', status: 'attended' },
    { shift: 'tutor-past2', volunteer: 'chloe', status: 'attended' },
    { shift: 'tutor-past2', volunteer: 'leila', status: 'attended' },
    { shift: 'tutor-past2', volunteer: 'ibrahim', status: 'attended' },
    { shift: 'tutor-past2', volunteer: 'noah', status: 'confirmed' },
    // ——— upcoming: Wednesday homework lab (5 / 8)
    { shift: 'tutor-wed', volunteer: 'alice', status: 'confirmed' },
    { shift: 'tutor-wed', volunteer: 'kwame', status: 'confirmed' },
    { shift: 'tutor-wed', volunteer: 'grace', status: 'confirmed' },
    { shift: 'tutor-wed', volunteer: 'chloe', status: 'confirmed' },
    { shift: 'tutor-wed', volunteer: 'ibrahim', status: 'confirmed' },
    // ——— upcoming: winter tales (6 / 10)
    { shift: 'literacy-next', volunteer: 'jenna', status: 'confirmed' },
    { shift: 'literacy-next', volunteer: 'alice', status: 'confirmed' },
    { shift: 'literacy-next', volunteer: 'grace', status: 'confirmed' },
    { shift: 'literacy-next', volunteer: 'tessa', status: 'confirmed' },
    { shift: 'literacy-next', volunteer: 'ibrahim', status: 'confirmed' },
    { shift: 'literacy-next', volunteer: 'leila', status: 'confirmed' },
    // ——— upcoming: pollinator garden (4 / 12)
    { shift: 'green-garden', volunteer: 'rafael', status: 'confirmed' },
    { shift: 'green-garden', volunteer: 'theo', status: 'confirmed' },
    { shift: 'green-garden', volunteer: 'noah', status: 'confirmed' },
    { shift: 'green-garden', volunteer: 'mira', status: 'confirmed' },
    // ——— upcoming: screening day (8 / 10)
    { shift: 'health-screening', volunteer: 'mira', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'leila', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'ibrahim', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'grace', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'alice', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'daniel', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'kwame', status: 'confirmed' },
    { shift: 'health-screening', volunteer: 'jenna', status: 'confirmed' },
    // ——— upcoming: Friday homework lab (2 / 6)
    { shift: 'tutor-fri', volunteer: 'chloe', status: 'confirmed' },
    { shift: 'tutor-fri', volunteer: 'grace', status: 'confirmed' },
    // ——— upcoming: trail care morning (12 / 12 — full)
    { shift: 'green-trail', volunteer: 'rafael', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'theo', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'noah', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'mira', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'jenna', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'tessa', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'alice', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'kwame', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'grace', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'daniel', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'leila', status: 'confirmed' },
    { shift: 'green-trail', volunteer: 'chloe', status: 'confirmed' },
    // ——— upcoming: lunchtime walk (3 / 10)
    { shift: 'health-walk-next', volunteer: 'mira', status: 'confirmed' },
    { shift: 'health-walk-next', volunteer: 'leila', status: 'confirmed' },
    { shift: 'health-walk-next', volunteer: 'tessa', status: 'confirmed' },
    // ——— upcoming: Saturday study skills (7 / 10)
    { shift: 'tutor-sat', volunteer: 'alice', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'kwame', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'grace', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'ibrahim', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'chloe', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'daniel', status: 'confirmed' },
    { shift: 'tutor-sat', volunteer: 'leila', status: 'confirmed' },
    // ——— upcoming: winter tree planting (6 / 15)
    { shift: 'green-planting2', volunteer: 'noah', status: 'confirmed' },
    { shift: 'green-planting2', volunteer: 'rafael', status: 'confirmed' },
    { shift: 'green-planting2', volunteer: 'theo', status: 'confirmed' },
    { shift: 'green-planting2', volunteer: 'mira', status: 'confirmed' },
    { shift: 'green-planting2', volunteer: 'jenna', status: 'confirmed' },
    { shift: 'green-planting2', volunteer: 'tessa', status: 'confirmed' },
    // ——— upcoming: first aid refresher (4 / 12)
    { shift: 'health-firstaid', volunteer: 'mira', status: 'confirmed' },
    { shift: 'health-firstaid', volunteer: 'leila', status: 'confirmed' },
    { shift: 'health-firstaid', volunteer: 'ibrahim', status: 'confirmed' },
    { shift: 'health-firstaid', volunteer: 'grace', status: 'confirmed' },
    // ——— upcoming: holiday reading buddies party (3 / 8)
    { shift: 'tutor-winter', volunteer: 'alice', status: 'confirmed' },
    { shift: 'tutor-winter', volunteer: 'grace', status: 'confirmed' },
    { shift: 'tutor-winter', volunteer: 'chloe', status: 'confirmed' },
  ],
};

const TENANTS = { riverside: RIVERSIDE, brightpaths: BRIGHTPATHS };

/* ── API helpers ─────────────────────────────────────────────────────── */
class SeedError extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The local stack's global throttle is 200 requests / 60 s per handler + IP
// (THROTTLE_LIMIT in .env.development) and is shared with other showcase
// builders on 127.0.0.1. Pace requests and back off on 429 instead of hammering.
const REQUEST_INTERVAL_MS = Number(process.env.SEED_REQUEST_INTERVAL_MS || 360);
let nextSlot = 0;
async function pace() {
  const now = Date.now();
  if (nextSlot > now) await sleep(nextSlot - now);
  nextSlot = Math.max(Date.now(), nextSlot) + REQUEST_INTERVAL_MS;
}

async function call(method, p, { body, token } = {}) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await pace();
    let res;
    try {
      res = await fetch(INSTANCE + p, {
        method,
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      if (attempt < 4) { await sleep(1000 * (attempt + 1)); continue; }
      throw new SeedError(`${method} ${p} → network error: ${e.message}`);
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 500) }; }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') || 30);
      const waitMs = Math.min(65_000, Math.max(12, retryAfter) * 1000 + 800);
      console.warn(`  …429 on ${method} ${p.split('?')[0]} — waiting ${Math.round(waitMs / 1000)}s (attempt ${attempt + 1}/10)`);
      await sleep(waitMs);
      continue;
    }
    if (!res.ok) {
      const msg = typeof json?.message === 'string' ? json.message : JSON.stringify(json).slice(0, 400);
      throw new SeedError(`${method} ${p} → ${res.status}: ${msg}`);
    }
    return json;
  }
  throw new SeedError(`${method} ${p} → still rate-limited after 10 attempts`);
}

async function loginTenant(cred) {
  const res = await call('POST', '/api/v1/auth/login', { body: { email: cred.email, password: cred.password } });
  const token = res?.access_token;
  if (!token) throw new SeedError(`Login for ${cred.email} returned no access_token`);
  const me = await call('GET', '/api/v1/auth/me', { token });
  if (me.tenantId !== cred.tenantId) throw new SeedError(`Tenant mismatch for ${cred.key}: ${me.tenantId} != ${cred.tenantId}`);
  return { token, me };
}

async function queryAll(entity, token) {
  const out = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const res = await call('POST', `/api/v1/dynamic/${entity}/query`, { body: { limit: 100, offset, orderBy: 'createdAt', orderDirection: 'ASC' }, token });
    const rows = Array.isArray(res) ? res : (res?.data ?? []);
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

async function listRel(source, id, rel, token) {
  const res = await call('GET', `/api/v1/dynamic/${source}/${id}/relationships/${rel}?direction=out&limit=100`, { token });
  const arr = Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  return arr.map((x) => String(x?.target?.id ?? x?.targetId ?? x?.target_id ?? x?.id ?? '')).filter(Boolean);
}

async function createEntity(entity, data, token) {
  return call('POST', `/api/v1/dynamic/${entity}`, { body: data, token });
}
async function patchEntity(entity, id, data, token) {
  return call('PATCH', `/api/v1/dynamic/${entity}/${id}`, { body: data, token });
}
async function deleteEntity(entity, id, token) {
  try { await call('DELETE', `/api/v1/dynamic/${entity}/${id}`, { token }); } catch { /* best effort */ }
}
async function createRel(source, sourceId, rel, targetId, token) {
  return call('POST', `/api/v1/dynamic/${source}/${sourceId}/relationships/${rel}`, { body: { targetId }, token });
}
async function deleteRel(source, sourceId, rel, targetId, token) {
  try { await call('DELETE', `/api/v1/dynamic/${source}/${sourceId}/relationships/${rel}/${targetId}`, { token }); } catch { /* best effort */ }
}

/* ── Validate seed fixtures before touching the API ───────────────────── */
function validateFixture(tenant) {
  const problems = [];
  const shiftBySlug = new Map(tenant.shifts.map((s) => [s.slug, s]));
  const programNames = new Set(tenant.programs.map((p) => p.name));
  const volBySlug = new Map(tenant.volunteers.map((v) => [v.slug, v]));
  const titles = new Set();
  for (const s of tenant.shifts) {
    if (!programNames.has(s.program)) problems.push(`shift ${s.slug}: unknown program ${s.program}`);
    if (titles.has(s.title)) problems.push(`duplicate shift title: ${s.title}`);
    titles.add(s.title);
    if (s.capacity < 1) problems.push(`shift ${s.slug}: capacity must be >= 1`);
  }
  const emailSet = new Set();
  for (const v of tenant.volunteers) {
    if (emailSet.has(v.email)) problems.push(`duplicate volunteer email ${v.email}`);
    emailSet.add(v.email);
  }
  const pairSeen = new Set();
  const counts = new Map();
  for (const s of tenant.shifts) counts.set(s.slug, { confirmed: 0, attended: 0, other: 0 });
  for (const sg of tenant.signups) {
    const sh = shiftBySlug.get(sg.shift);
    if (!sh) { problems.push(`signup references unknown shift ${sg.shift}`); continue; }
    if (!volBySlug.has(sg.volunteer)) problems.push(`signup references unknown volunteer ${sg.volunteer}`);
    const pair = `${sg.shift}::${sg.volunteer}`;
    if (pairSeen.has(pair)) problems.push(`duplicate signup ${pair}`);
    pairSeen.add(pair);
    const c = counts.get(sg.shift);
    if (sg.status === 'confirmed') c.confirmed++;
    else if (sg.status === 'attended') c.attended++;
    else c.other++;
  }
  for (const sh of tenant.shifts) {
    const c = counts.get(sh.slug);
    const filled = c.confirmed + c.attended;
    if (sh.status === 'full' && filled !== sh.capacity) problems.push(`shift ${sh.slug} marked full but ${filled}/${sh.capacity} filled`);
    if (sh.status === 'open' && filled >= sh.capacity) problems.push(`shift ${sh.slug} marked open but ${filled}/${sh.capacity} filled`);
    if (sh.status === 'cancelled' && filled > 0) problems.push(`shift ${sh.slug} cancelled but has ${filled} active signups`);
  }
  return { problems, counts, shiftBySlug };
}

/* ── Existing tenant state: one GraphQL traversal instead of dozens of REST lists ── */
const SEED_STATE_QUERY = `query ShiftKindSeedState {
  programs(limit: 100) {
    id
    name
    shifts(limit: 100) { id title signups(limit: 100) { id } }
  }
  volunteers(limit: 100) { id email signups(limit: 100) { id } }
  signups(limit: 100) { id }
}`;

async function loadSeedState(cred, token) {
  const res = await call('POST', `/api/v1/dynamic-gql/${cred.tenantId}`, { body: { query: SEED_STATE_QUERY }, token });
  if (res?.errors?.length) throw new SeedError('Seed-state GraphQL query failed: ' + res.errors.map((e) => e.message).join('; '));
  const programs = res?.data?.programs ?? [];
  const volunteers = res?.data?.volunteers ?? [];
  const shifts = [];
  const shiftsByProgram = new Map();
  const signupsByShift = new Map();
  const signupsByVolunteer = new Map();
  const signupToVolunteer = new Map();
  const linkedSignups = new Set();

  for (const p of programs) {
    const shiftIds = new Set();
    for (const s of p.shifts ?? []) {
      shifts.push({ id: s.id, title: s.title, programId: p.id });
      shiftIds.add(s.id);
      const sgIds = new Set((s.signups ?? []).map((x) => x.id));
      signupsByShift.set(s.id, sgIds);
      for (const id of sgIds) linkedSignups.add(id);
    }
    shiftsByProgram.set(p.id, shiftIds);
  }
  for (const v of volunteers) {
    const sgIds = new Set((v.signups ?? []).map((x) => x.id));
    signupsByVolunteer.set(v.id, sgIds);
    for (const id of sgIds) { linkedSignups.add(id); signupToVolunteer.set(id, v.id); }
  }
  return {
    programs, volunteers, shifts,
    allSignupNodes: (res?.data?.signups ?? []).map((x) => x.id),
    linkedSignups, shiftsByProgram, signupsByShift, signupsByVolunteer, signupToVolunteer,
  };
}

/* ── Stage v1: core records ───────────────────────────────────────────── */
async function seedV1(tenant, cred) {
  const { token } = await loginTenant(cred);
  const { problems } = validateFixture(tenant);
  if (problems.length) throw new SeedError(`Seed fixture invalid for ${tenant.key}:\n  - ${problems.join('\n  - ')}`);

  const state = await loadSeedState(cred, token);

  // Clean up Signup nodes orphaned by an interrupted run (no shift link, no volunteer link).
  const orphans = state.allSignupNodes.filter((id) => !state.linkedSignups.has(id));
  let orphansRemoved = 0;
  for (const id of orphans) {
    await deleteEntity('Signup', id, token);
    orphansRemoved++;
  }
  if (orphansRemoved) console.log(`  removed ${orphansRemoved} orphan Signup node(s) from an interrupted run`);

  const programByName = new Map(state.programs.map((p) => [p.name, p]));
  const shiftByTitle = new Map(state.shifts.map((s) => [s.title, s]));
  const volByEmail = new Map(state.volunteers.map((v) => [v.email, v]));

  // 1) Programs
  const programs = {};
  let createdPrograms = 0;
  for (const p of tenant.programs) {
    let row = programByName.get(p.name);
    if (!row) {
      row = await createEntity('Program', {
        name: p.name, category: p.category, status: p.status, summary: p.summary,
        startDate: dayOnly(p.startDay), endDate: dayOnly(p.endDay),
      }, token);
      createdPrograms++;
    }
    programs[p.name] = row;
    if (!state.shiftsByProgram.has(row.id)) state.shiftsByProgram.set(row.id, new Set());
  }

  // 2) Volunteers (v1 fields only — v2 fields come in stage v2)
  const volunteers = {};
  let createdVolunteers = 0;
  for (const v of tenant.volunteers) {
    let row = volByEmail.get(v.email);
    if (!row) {
      row = await createEntity('Volunteer', {
        name: v.name, email: v.email, phone: v.phone, skills: v.skills, availability: v.availability, status: v.status,
      }, token);
      createdVolunteers++;
    }
    volunteers[v.slug] = row;
    if (!state.signupsByVolunteer.has(row.id)) state.signupsByVolunteer.set(row.id, new Set());
  }

  // 3) Shifts
  const shifts = {};
  let createdShifts = 0;
  for (const s of tenant.shifts) {
    let row = shiftByTitle.get(s.title);
    if (!row) {
      row = await createEntity('Shift', {
        title: s.title, startsAt: at(s.day, s.start), endsAt: at(s.day, s.end), location: s.location,
        capacity: s.capacity, notes: s.notes, status: s.status,
      }, token);
      createdShifts++;
    }
    shifts[s.slug] = row;
    if (!state.signupsByShift.has(row.id)) state.signupsByShift.set(row.id, new Set());
  }

  // 4) Program HAS_SHIFT links
  let linksCreated = 0;
  for (const s of tenant.shifts) {
    const progId = programs[s.program].id;
    const shiftId = shifts[s.slug].id;
    const set = state.shiftsByProgram.get(progId);
    if (!set.has(shiftId)) {
      await createRel('Program', progId, 'HAS_SHIFT', shiftId, token);
      set.add(shiftId);
      linksCreated++;
    }
  }

  // 5) Signups + both links (Shift HAS_SIGNUP, Volunteer MADE_SIGNUP)
  let createdSignups = 0;
  for (const sg of tenant.signups) {
    const shift = tenant.shifts.find((s) => s.slug === sg.shift);
    const shiftId = shifts[sg.shift].id;
    const volId = volunteers[sg.volunteer].id;
    const shiftSignups = state.signupsByShift.get(shiftId);
    const volSignups = state.signupsByVolunteer.get(volId);

    // natural key: a Signup linked to both this shift and this volunteer
    let signupId = null;
    for (const sid of shiftSignups) {
      if (state.signupToVolunteer.get(sid) === volId) { signupId = sid; break; }
    }

    if (!signupId) {
      const duration = hoursBetween(at(shift.day, shift.start), at(shift.day, shift.end));
      const hours = sg.hours != null ? sg.hours : (sg.status === 'attended' || sg.status === 'confirmed' ? duration : undefined);
      const notes = sg.notes ?? undefined;
      let created = null;
      try {
        created = await createEntity('Signup', { status: sg.status, ...(hours != null ? { hours } : {}), ...(notes ? { notes } : {}) }, token);
        signupId = created.id;
        await createRel('Shift', shiftId, 'HAS_SIGNUP', signupId, token);
        shiftSignups.add(signupId);
        await createRel('Volunteer', volId, 'MADE_SIGNUP', signupId, token);
        volSignups.add(signupId);
        state.signupToVolunteer.set(signupId, volId);
        createdSignups++;
      } catch (e) {
        // Never leave a half-linked Signup behind.
        if (created?.id) {
          await deleteRel('Shift', shiftId, 'HAS_SIGNUP', created.id, token);
          await deleteEntity('Signup', created.id, token);
        }
        throw new SeedError(`Failed creating signup ${sg.shift} / ${sg.volunteer}: ${e.message}`);
      }
    } else {
      // Repair any missing link on an existing signup.
      if (!shiftSignups.has(signupId)) {
        await createRel('Shift', shiftId, 'HAS_SIGNUP', signupId, token);
        shiftSignups.add(signupId);
        linksCreated++;
      }
      if (!volSignups.has(signupId)) {
        await createRel('Volunteer', volId, 'MADE_SIGNUP', signupId, token);
        volSignups.add(signupId);
        linksCreated++;
      }
    }
  }

  console.log(`  v1 ${tenant.key}: programs ${createdPrograms} new / ${tenant.programs.length} · volunteers ${createdVolunteers} new / ${tenant.volunteers.length} · shifts ${createdShifts} new / ${tenant.shifts.length} · signups ${createdSignups} new / ${tenant.signups.length} · links ${linksCreated}`);
  return { token, programs, volunteers, shifts };
}

/* ── Stage v2: exercise the new fields on existing records ─────────────── */
const V2_STATE_QUERY = `query ShiftKindV2State {
  shifts(limit: 100) { id title transportNeeded }
  volunteers(limit: 100) { id email emergencyContact }
}`;

async function seedV2(tenant, cred) {
  const { token } = await loginTenant(cred);
  const res = await call('POST', `/api/v1/dynamic-gql/${cred.tenantId}`, { body: { query: V2_STATE_QUERY }, token });
  if (res?.errors?.length) throw new SeedError('v2 GraphQL state query failed: ' + res.errors.map((e) => e.message).join('; ') + ' — is the v2 schema active?');
  const shiftByTitle = new Map((res.data?.shifts ?? []).map((s) => [s.title, s]));
  const volByEmail = new Map((res.data?.volunteers ?? []).map((v) => [v.email, v]));

  let shiftsPatched = 0;
  for (const s of tenant.shifts) {
    const row = shiftByTitle.get(s.title);
    if (!row) throw new SeedError(`v2: shift "${s.title}" not found — run --stage v1 first`);
    if ((row.transportNeeded ?? null) !== !!s.transportNeeded) {
      await patchEntity('Shift', row.id, { transportNeeded: !!s.transportNeeded }, token);
      shiftsPatched++;
    }
  }
  let volsPatched = 0;
  for (const v of tenant.volunteers) {
    const row = volByEmail.get(v.email);
    if (!row) throw new SeedError(`v2: volunteer ${v.email} not found — run --stage v1 first`);
    if ((row.emergencyContact ?? null) !== v.emergencyContact) {
      await patchEntity('Volunteer', row.id, { emergencyContact: v.emergencyContact }, token);
      volsPatched++;
    }
  }
  const transportTrue = tenant.shifts.filter((s) => s.transportNeeded).length;
  console.log(`  v2 ${tenant.key}: transportNeeded patched on ${shiftsPatched} shift(s) (${transportTrue} flagged) · emergencyContact patched on ${volsPatched} volunteer(s)`);
}

/* ── Main ─────────────────────────────────────────────────────────────── */
async function main() {
  console.log(`ShiftKind seed → ${INSTANCE} · stage=${STAGE} · anchor=${MIDNIGHT.toISOString().slice(0, 10)}`);
  const keys = Object.keys(TENANTS).filter((k) => !ONLY || k === ONLY);
  if (keys.length === 0) throw new SeedError(`Unknown tenant "${ONLY}" — expected riverside or brightpaths`);
  if (STAGE !== 'v2') {
    for (const key of keys) {
      const cred = JSON.parse(fs.readFileSync(path.join(DIR, '.secrets', `${key}.json`), 'utf8'));
      await seedV1(TENANTS[key], cred);
      if (STAGE === 'all') await seedV2(TENANTS[key], cred);
    }
  } else {
    for (const key of keys) {
      const cred = JSON.parse(fs.readFileSync(path.join(DIR, '.secrets', `${key}.json`), 'utf8'));
      await seedV2(TENANTS[key], cred);
    }
  }
  console.log('Seed complete ✓  (re-running is safe — records are matched by natural keys)');
}

main().catch((e) => {
  console.error('Seed failed:', e instanceof SeedError ? e.message : e);
  process.exit(1);
});
