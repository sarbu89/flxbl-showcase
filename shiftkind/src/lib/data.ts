import type { QueryOptions } from '@sarbu89/client';
import type { Program, Shift, Volunteer, Signup } from '../flxbl/_generated';
import { useDb, currentTenantId } from './db';
import { friendlyError } from './errors';
import { shiftDurationHours } from './format';

export type SignupStatus = Signup['status'];
export type ProgramCategory = Program['category'];
export type ProgramStatus = Program['status'];
export type ShiftStatus = Shift['status'];

export interface RosterEntry {
  signup: Signup;
  volunteer: Volunteer | null;
}

export interface ShiftView extends Shift {
  program: Program | null;
  roster: RosterEntry[];
}

export interface Snapshot {
  programs: Program[];
  shifts: ShiftView[];
  volunteers: Volunteer[];
  signups: Array<Signup & { shiftId: string; volunteerId: string | null }>;
  programById: Map<string, Program>;
  shiftById: Map<string, ShiftView>;
  volunteerById: Map<string, Volunteer>;
}

/** The FLXBL relationship list spreads `_relationship` onto each target node; strip it for entity typing. */
function nodeOf<T>(item: unknown): T {
  const { _relationship: _ignored, ...rest } = item as Record<string, unknown>;
  return rest as unknown as T;
}

export function isActiveSignup(status: SignupStatus): boolean {
  return status === 'confirmed' || status === 'attended';
}

export interface Fill {
  confirmed: number;
  attended: number;
  noShow: number;
  cancelled: number;
  filled: number;
  capacity: number;
  ratio: number;
  open: number;
}

export function fillOf(shift: { capacity: number; roster: RosterEntry[] }): Fill {
  let confirmed = 0;
  let attended = 0;
  let noShow = 0;
  let cancelled = 0;
  for (const r of shift.roster) {
    if (r.signup.status === 'confirmed') confirmed++;
    else if (r.signup.status === 'attended') attended++;
    else if (r.signup.status === 'no_show') noShow++;
    else cancelled++;
  }
  const filled = confirmed + attended;
  const capacity = Math.max(0, shift.capacity ?? 0);
  return {
    confirmed,
    attended,
    noShow,
    cancelled,
    filled,
    capacity,
    ratio: capacity > 0 ? Math.min(1, filled / capacity) : 0,
    open: Math.max(0, capacity - filled),
  };
}

export function hoursOf(roster: RosterEntry[]): { attended: number; confirmed: number } {
  let attended = 0;
  let confirmed = 0;
  for (const r of roster) {
    const h = r.signup.hours ?? 0;
    if (r.signup.status === 'attended') attended += h;
    else if (r.signup.status === 'confirmed') confirmed += h;
  }
  return { attended, confirmed };
}

/** Overall fill rate across a set of shifts (cancelled shifts excluded). */
export function aggregateFill(shifts: ShiftView[]): { filled: number; capacity: number; ratio: number } {
  let filled = 0;
  let capacity = 0;
  for (const s of shifts) {
    if (s.status === 'cancelled') continue;
    const f = fillOf(s);
    filled += f.filled;
    capacity += f.capacity;
  }
  return { filled, capacity, ratio: capacity > 0 ? Math.min(1, filled / capacity) : 0 };
}

export function upcomingShiftViews(shifts: ShiftView[], now = new Date()): ShiftView[] {
  return shifts
    .filter((s) => new Date(s.startsAt).getTime() >= now.getTime() && s.status !== 'cancelled')
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
}

export function pastShiftViews(shifts: ShiftView[], now = new Date()): ShiftView[] {
  return shifts
    .filter((s) => new Date(s.startsAt).getTime() < now.getTime())
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
}

/**
 * Loads the whole workspace graph in ONE GraphQL traversal:
 * programs → shifts → signups, plus volunteers → signups (for the
 * signup → volunteer attribution). Dataset sizes in ShiftKind are small
 * (tens per tenant), so a single snapshot keeps dashboard, program and roster
 * pages coherent — and, critically, stays far below the 100 requests/min
 * per-tenant Dynamic API throttle (the earlier REST-per-relationship loader
 * issued ~114 requests for one dashboard render and tripped 429s).
 */
const SNAPSHOT_QUERY = `
  query ShiftKindSnapshot {
    programs(limit: 100, orderBy: [{ field: "name", direction: ASC }]) {
      id
      name
      category
      summary
      status
      startDate
      endDate
      createdAt
      updatedAt
      shifts(limit: 100, orderBy: [{ field: "startsAt", direction: ASC }]) {
        id
        title
        startsAt
        endsAt
        location
        capacity
        notes
        status
        transportNeeded
        createdAt
        updatedAt
        signups(limit: 100) {
          id
          status
          hours
          notes
          createdAt
          updatedAt
        }
      }
    }
    volunteers(limit: 100, orderBy: [{ field: "name", direction: ASC }]) {
      id
      name
      email
      phone
      skills
      availability
      status
      emergencyContact
      createdAt
      updatedAt
      signups(limit: 100) { id }
    }
  }
`;

interface GqlSnapshotProgram extends Program {
  shifts: Array<Shift & { signups: Signup[] }>;
}
interface GqlSnapshotVolunteer extends Volunteer {
  signups: Array<{ id: string }>;
}
interface GqlSnapshot {
  programs: GqlSnapshotProgram[];
  volunteers: GqlSnapshotVolunteer[];
}

export async function loadSnapshot(): Promise<Snapshot> {
  const db = useDb();
  const res = await db.graphql<GqlSnapshot>(currentTenantId(), SNAPSHOT_QUERY);
  if (res.errors?.length) throw new Error(res.errors.map((e) => e.message).join('; '));
  const gqlPrograms = res.data?.programs ?? [];
  const gqlVolunteers = res.data?.volunteers ?? [];

  const volunteers: Volunteer[] = gqlVolunteers.map(({ signups: _signups, ...v }) => v);
  const volunteerBySignup = new Map<string, Volunteer>();
  gqlVolunteers.forEach((v, i) => {
    for (const sg of v.signups ?? []) volunteerBySignup.set(sg.id, volunteers[i]);
  });

  const shifts: ShiftView[] = [];
  const signupRows: Snapshot['signups'] = [];
  for (const p of gqlPrograms) {
    const program: Program = { ...p, shifts: undefined } as unknown as Program;
    for (const s of p.shifts ?? []) {
      const roster: RosterEntry[] = (s.signups ?? []).map((signup) => ({
        signup,
        volunteer: volunteerBySignup.get(signup.id) ?? null,
      }));
      shifts.push({ ...s, program, roster });
      for (const r of roster) {
        signupRows.push({ ...r.signup, shiftId: s.id, volunteerId: r.volunteer?.id ?? null });
      }
    }
  }
  shifts.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  return {
    programs: gqlPrograms as unknown as Program[],
    shifts,
    volunteers,
    signups: signupRows,
    programById: new Map(gqlPrograms.map((p) => [p.id, p as unknown as Program])),
    shiftById: new Map(shifts.map((s) => [s.id, s])),
    volunteerById: new Map(volunteers.map((v) => [v.id, v])),
  };
}

export interface ShiftDetail {
  shift: Shift;
  program: Program | null;
  roster: RosterEntry[];
  volunteers: Volunteer[];
}

/** Shift roster with linked volunteers, plus the active directory for the add-signup picker. */
export async function loadShiftDetail(id: string): Promise<ShiftDetail> {
  const snap = await loadSnapshot();
  const shiftView = snap.shiftById.get(id);
  if (!shiftView) {
    const err = new Error('We couldn’t find that shift in this workspace — it may belong to another workspace, or no longer exist.');
    err.name = 'NotFoundError';
    throw err;
  }
  const { program, roster, ...shift } = shiftView;
  return {
    shift: shift as Shift,
    program,
    roster,
    volunteers: snap.volunteers.filter((v) => v.status === 'active'),
  };
}

export interface ShiftFilters {
  status?: ShiftStatus | '';
  date?: 'all' | 'upcoming' | 'past';
  search?: string;
}

export interface ShiftsPage {
  shifts: ShiftView[];
  hasMore: boolean;
  endCursor: string | null;
}

/** Cursor-paginated shift list (Relay `first`/`after` via the generated client). */
export async function loadShiftsPage(opts: {
  filters: ShiftFilters;
  first: number;
  after?: string | null;
}): Promise<ShiftsPage> {
  const db = useDb();
  const where: Record<string, unknown> = {};
  if (opts.filters.status) where.status = opts.filters.status;
  if (opts.filters.date === 'upcoming') where.startsAt = { $gte: new Date().toISOString() };
  if (opts.filters.date === 'past') where.startsAt = { $lt: new Date().toISOString() };

  // With `first`, the SDK returns a Relay-style ConnectionResult (edges + pageInfo).
  const res = await db.shifts.findMany({
    where: (Object.keys(where).length ? where : undefined) as QueryOptions<Shift>['where'],
    search: opts.filters.search?.trim() || undefined,
    orderBy: 'startsAt',
    orderDirection: opts.filters.date === 'past' ? 'DESC' : 'ASC',
    first: opts.first,
    after: opts.after || undefined,
  });
  const pageNodes = (res.edges ?? []).map((edge) => edge.node);

  // One GraphQL snapshot enriches the page with program attribution + rosters
  // without fanning out REST relationship calls. If the insight query fails we
  // still show the page with plain rows (fill = 0 until retry).
  let snap: Snapshot | null = null;
  try {
    snap = await loadSnapshot();
  } catch {
    snap = null;
  }
  const shifts: ShiftView[] = pageNodes.map(
    (node) => snap?.shiftById.get(node.id) ?? { ...node, program: null, roster: [] },
  );

  const endCursor = res.pageInfo?.endCursor ?? res.edges?.[res.edges.length - 1]?.cursor ?? null;
  const hasMore = res.pageInfo?.hasNextPage ?? false;
  return { shifts, hasMore, endCursor };
}

export interface VolunteerDetail {
  volunteer: Volunteer;
  signups: Array<{ signup: Signup; shift: Shift | null; program: Program | null }>;
  hoursAttended: number;
  hoursConfirmed: number;
}

export async function loadVolunteerDetail(id: string): Promise<VolunteerDetail> {
  const snap = await loadSnapshot();
  const volunteer = snap.volunteerById.get(id);
  if (!volunteer) {
    const err = new Error('We couldn’t find that volunteer in this workspace — they may belong to another workspace, or no longer exist.');
    err.name = 'NotFoundError';
    throw err;
  }
  const rows = snap.signups
    .filter((row) => row.volunteerId === id)
    .map((row) => {
      const { shiftId: _s, volunteerId: _v, ...signup } = row;
      const shiftView = snap.shiftById.get(row.shiftId);
      let shift: Shift | null = null;
      if (shiftView) {
        const { program: _p, roster: _r, ...rest } = shiftView;
        shift = rest as Shift;
      }
      return { signup, shift, program: shiftView?.program ?? null };
    })
    .sort((a, b) => {
      const ta = a.shift ? new Date(a.shift.startsAt).getTime() : 0;
      const tb = b.shift ? new Date(b.shift.startsAt).getTime() : 0;
      return tb - ta;
    });

  let hoursAttended = 0;
  let hoursConfirmed = 0;
  for (const r of rows) {
    if (r.signup.status === 'attended') hoursAttended += r.signup.hours ?? 0;
    else if (r.signup.status === 'confirmed') hoursConfirmed += r.signup.hours ?? 0;
  }
  return { volunteer, signups: rows, hoursAttended, hoursConfirmed };
}

/* ── GraphQL insight: hours by program ───────────────────────────────── */

const HOURS_BY_PROGRAM_QUERY = `
  query ShiftKindHoursByProgram {
    programs(orderBy: [{ field: "name", direction: ASC }], limit: 50) {
      id
      name
      category
      shifts(limit: 100) {
        id
        capacity
        startsAt
        signups(limit: 100) {
          id
          status
          hours
        }
      }
    }
  }
`;

interface GqlHoursByProgram {
  programs: Array<{
    id: string;
    name: string;
    category: string;
    shifts: Array<{
      id: string;
      capacity: number;
      startsAt: string;
      signups: Array<{ id: string; status: string; hours: number | null }>;
    }>;
  }>;
}

export interface ProgramHoursRow {
  id: string;
  name: string;
  category: string;
  attendedHours: number;
  confirmedHours: number;
  attendedCount: number;
  confirmedCount: number;
  shiftCount: number;
  capacity: number;
  filled: number;
}

/** Dashboard chart: one GraphQL round-trip traverses programs → shifts → signups and aggregates hours. */
export async function loadHoursByProgram(): Promise<ProgramHoursRow[]> {
  const db = useDb();
  const res = await db.graphql<GqlHoursByProgram>(currentTenantId(), HOURS_BY_PROGRAM_QUERY);
  if (res.errors?.length) throw new Error(res.errors.map((e) => e.message).join('; '));
  const programs = res.data?.programs ?? [];
  return programs.map((p) => {
    let attendedHours = 0;
    let confirmedHours = 0;
    let attendedCount = 0;
    let confirmedCount = 0;
    let capacity = 0;
    let filled = 0;
    for (const s of p.shifts ?? []) {
      capacity += s.capacity ?? 0;
      for (const sg of s.signups ?? []) {
        if (sg.status === 'attended') {
          attendedCount++;
          filled++;
          attendedHours += sg.hours ?? 0;
        } else if (sg.status === 'confirmed') {
          confirmedCount++;
          filled++;
          confirmedHours += sg.hours ?? 0;
        }
      }
    }
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      attendedHours,
      confirmedHours,
      attendedCount,
      confirmedCount,
      shiftCount: p.shifts?.length ?? 0,
      capacity,
      filled,
    };
  });
}

/* ── Mutations ───────────────────────────────────────────────────────── */

export interface NewProgramInput {
  name: string;
  category: ProgramCategory;
  status: ProgramStatus;
  startDate: string;
  endDate?: string | null;
  summary?: string;
}

export async function createProgram(input: NewProgramInput): Promise<Program> {
  const db = useDb();
  return db.programs.create({
    name: input.name.trim(),
    category: input.category,
    status: input.status,
    startDate: input.startDate,
    endDate: input.endDate ?? undefined,
    summary: input.summary?.trim() || undefined,
  });
}

export interface NewShiftInput {
  programId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  capacity: number;
  notes?: string;
  status: ShiftStatus;
  transportNeeded?: boolean;
}

/** Create a Shift and attach it to its Program (fail-fast with cleanup). */
export async function createShift(input: NewShiftInput): Promise<Shift> {
  const db = useDb();
  const { programId, ...fields } = input;
  const shift = await db.shifts.create({
    title: fields.title.trim(),
    startsAt: fields.startsAt,
    endsAt: fields.endsAt,
    location: fields.location.trim(),
    capacity: fields.capacity,
    notes: fields.notes?.trim() || undefined,
    status: fields.status,
    transportNeeded: fields.transportNeeded ?? false,
  });
  try {
    await db.relationships('Program', programId).create('HAS_SHIFT', shift.id);
  } catch (e) {
    try {
      await db.shifts.delete(shift.id);
    } catch {
      /* best-effort rollback */
    }
    throw new Error('Could not attach the new shift to its program — the shift was rolled back. ' + friendlyError(e));
  }
  return shift;
}

export interface NewVolunteerInput {
  name: string;
  email: string;
  phone?: string;
  skills: string[];
  availability: string[];
  status: Volunteer['status'];
  emergencyContact?: string;
}

export async function createVolunteer(input: NewVolunteerInput): Promise<Volunteer> {
  const db = useDb();
  return db.volunteers.create({
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim() || undefined,
    skills: input.skills,
    availability: input.availability,
    status: input.status,
    emergencyContact: input.emergencyContact?.trim() || undefined,
  });
}

export async function updateVolunteer(id: string, patch: Partial<NewVolunteerInput>): Promise<Volunteer> {
  const db = useDb();
  const data: Record<string, unknown> = {};
  if (patch.name !== undefined) data.name = patch.name.trim();
  if (patch.email !== undefined) data.email = patch.email.trim().toLowerCase();
  if (patch.phone !== undefined) data.phone = patch.phone.trim();
  if (patch.skills !== undefined) data.skills = patch.skills;
  if (patch.availability !== undefined) data.availability = patch.availability;
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.emergencyContact !== undefined) data.emergencyContact = patch.emergencyContact.trim();
  return db.volunteers.update(id, data as never);
}

export interface NewSignupInput {
  shiftId: string;
  volunteerId: string;
  status: SignupStatus;
  hours?: number | null;
  notes?: string;
}

/**
 * Create a Signup node, then link it from both the Shift (HAS_SIGNUP) and the
 * Volunteer (MADE_SIGNUP). FLXBL has no multi-node transaction API, so on any
 * link failure we roll back the link and delete the orphan Signup node.
 */
export async function createSignupForShift(input: NewSignupInput): Promise<Signup> {
  const db = useDb();
  const signup = await db.signups.create({
    status: input.status,
    hours: input.hours ?? undefined,
    notes: input.notes?.trim() || undefined,
  });
  let shiftLinked = false;
  try {
    await db.relationships('Shift', input.shiftId).create('HAS_SIGNUP', signup.id);
    shiftLinked = true;
    await db.relationships('Volunteer', input.volunteerId).create('MADE_SIGNUP', signup.id);
  } catch (e) {
    try {
      if (shiftLinked) await db.relationships('Shift', input.shiftId).delete('HAS_SIGNUP', signup.id);
    } catch {
      /* best-effort rollback */
    }
    try {
      await db.signups.delete(signup.id);
    } catch {
      /* best-effort rollback */
    }
    throw new Error('Could not link the signup to both the shift and the volunteer — nothing was saved. ' + friendlyError(e));
  }
  return signup;
}

export async function updateSignup(
  id: string,
  patch: { status?: SignupStatus; hours?: number | null; notes?: string | null },
): Promise<Signup> {
  const db = useDb();
  const data: Record<string, unknown> = {};
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.hours !== undefined) data.hours = patch.hours;
  if (patch.notes !== undefined) data.notes = patch.notes ?? '';
  return db.signups.update(id, data as never);
}

/** Compute the capacity-consistent shift status ('open' ↔ 'full'); 'cancelled' is never overridden. */
export function desiredShiftStatus(current: ShiftStatus, filled: number, capacity: number): ShiftStatus {
  if (current === 'cancelled') return 'cancelled';
  if (capacity > 0 && filled >= capacity) return 'full';
  if (current === 'full' && filled < capacity) return 'open';
  return current;
}

/** Persist the auto open/full status after a roster change. Returns the new status or null when unchanged. */
export async function syncShiftStatus(shift: Shift, roster: RosterEntry[]): Promise<ShiftStatus | null> {
  const f = fillOf({ capacity: shift.capacity, roster });
  const target = desiredShiftStatus(shift.status, f.filled, shift.capacity);
  if (target === shift.status) return null;
  await useDb().shifts.update(shift.id, { status: target });
  return target;
}

export async function setShiftStatus(id: string, status: ShiftStatus): Promise<Shift> {
  return useDb().shifts.update(id, { status });
}

/** Stretch: repeat a shift one week later (same program, place, capacity & notes; no signups copied). */
export async function copyShiftToNextWeek(shift: Shift, program: Program | null): Promise<Shift> {
  if (!program) throw new Error('This shift is not linked to a program yet, so it cannot be repeated.');
  const addWeek = (iso: string) => new Date(new Date(iso).getTime() + 7 * 86_400_000).toISOString();
  return createShift({
    programId: program.id,
    title: shift.title,
    startsAt: addWeek(shift.startsAt),
    endsAt: addWeek(shift.endsAt),
    location: shift.location,
    capacity: shift.capacity,
    notes: shift.notes,
    status: 'open',
    transportNeeded: shift.transportNeeded ?? false,
  });
}

/** Hours a signup should carry when marked attended: explicit hours, else the shift's scheduled duration. */
export function defaultHoursFor(shift: Shift, currentHours?: number | null): number {
  if (currentHours != null && currentHours > 0) return currentHours;
  return shiftDurationHours(shift.startsAt, shift.endsAt);
}
