import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConnectionResult } from '@sarbu89/client';
import { useFlxbl } from '../auth/AuthContext';
import type { Asset, Inspection, Site, Technician, WorkOrder } from '../flxbl/_generated';
import type { SafetyRisk, Shift, TechRole, WoPriority, WoStatus } from '../lib/options';

/* ------------------------------------------------------------------ */
/* Shared helpers                                                     */
/* ------------------------------------------------------------------ */

/** Invalidate every cached query scoped to the signed-in tenant. */
export function useInvalidateTenant() {
  const queryClient = useQueryClient();
  const { session } = useFlxbl();
  return () => queryClient.invalidateQueries({ predicate: (q) => q.queryKey[1] === session.tenantId });
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

function relOf(item: Record<string, unknown>): { id?: string; properties: Record<string, unknown> } {
  const rel = (item as { _relationship?: { id?: string; properties?: Record<string, unknown> } })._relationship;
  return { id: rel?.id, properties: rel?.properties ?? {} };
}

/* ------------------------------------------------------------------ */
/* Workspace graph (REST): everything needed for lookups & dashboard  */
/* ------------------------------------------------------------------ */

export interface GraphData {
  sites: Site[];
  assets: Asset[];
  workOrders: WorkOrder[];
  technicians: Technician[];
  /** assetId -> siteId */
  assetSite: Record<string, string>;
  /** workOrderId -> assetId */
  workOrderAsset: Record<string, string>;
  assetsBySite: Record<string, Asset[]>;
  /** workOrderId -> assignment edges (ASSIGNED_TO properties + technician) */
  assignments: Record<string, AssignmentEdge[]>;
  /** workOrderId -> inspections (newest first) */
  inspections: Record<string, Inspection[]>;
  /** Which transport produced this snapshot ('graphql' is the primary path). */
  source: 'graphql' | 'rest';
  fallbackReason?: string;
  fetchedAt: number;
}

/**
 * One GraphQL request walks the entire operational graph:
 * Site → HAS_ASSET → Asset → HAS_WORKORDER → WorkOrder → ASSIGNED_TO edge
 * properties + Technician, plus WorkOrder → HAS_INSPECTION → Inspection and
 * the technician roster. This replaces dozens of per-record REST round trips.
 */
const WORKSPACE_GRAPH_QUERY = `query WorkspaceGraph {
  sites(limit: 100) {
    id name address city contactName contactPhone siteType serviceTier createdAt updatedAt
    assets(limit: 200) {
      id name category serialNumber installedAt warrantyUntil condition notes createdAt updatedAt
      workOrders(limit: 200) {
        id title description priority status dueAt estimatedHours completedAt slaHours safetyRisk createdAt updatedAt
        techniciansConnection { edges { shift plannedHours node { id name role active } } }
        inspections { id summary passed findings inspectedAt createdAt updatedAt }
      }
    }
  }
  technicians(limit: 100) { id name role phone email active createdAt updatedAt }
}`;

interface GqlEdge {
  shift?: Shift | null;
  plannedHours?: number | null;
  node?: { id: string; name: string; role: TechRole; active: boolean } | null;
}

interface GqlInspection {
  id: string;
  summary: string;
  passed: boolean;
  findings?: string | null;
  inspectedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

interface GqlWorkOrder {
  id: string;
  title: string;
  description: string;
  priority: WoPriority;
  status: WoStatus;
  dueAt: string;
  estimatedHours: number;
  completedAt?: string | null;
  slaHours?: number | null;
  safetyRisk?: SafetyRisk | null;
  createdAt?: string;
  updatedAt?: string;
  techniciansConnection?: { edges?: GqlEdge[] | null } | null;
  inspections?: GqlInspection[] | null;
}

interface GqlAsset {
  id: string;
  name: string;
  category: Asset['category'];
  serialNumber: string;
  installedAt: string;
  warrantyUntil: string;
  condition: Asset['condition'];
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  workOrders?: GqlWorkOrder[] | null;
}

interface GqlSite {
  id: string;
  name: string;
  address: string;
  city: string;
  contactName: string;
  contactPhone: string;
  siteType: Site['siteType'];
  serviceTier: Site['serviceTier'];
  createdAt?: string;
  updatedAt?: string;
  assets?: GqlAsset[] | null;
}

interface GqlGraph {
  sites?: GqlSite[] | null;
  technicians?: Technician[] | null;
}

function graphFromGql(raw: unknown): GraphData {
  const envelope = raw as { data?: GqlGraph; errors?: Array<{ message?: string }> } | null;
  if (envelope && Array.isArray(envelope.errors) && envelope.errors.length > 0) {
    throw new Error(envelope.errors.map((e) => e.message || 'GraphQL error').join(' · '));
  }
  const data = (envelope?.data ?? envelope) as GqlGraph | null;
  if (!data || !Array.isArray(data.sites) || !Array.isArray(data.technicians)) {
    throw new Error('GraphQL response was missing sites/technicians');
  }

  const sites: Site[] = [];
  const assets: Asset[] = [];
  const workOrders: WorkOrder[] = [];
  const assetSite: Record<string, string> = {};
  const workOrderAsset: Record<string, string> = {};
  const assetsBySite: Record<string, Asset[]> = {};
  const assignments: Record<string, AssignmentEdge[]> = {};
  const inspections: Record<string, Inspection[]> = {};

  for (const rawSite of data.sites) {
    const site: Site = {
      id: rawSite.id,
      name: rawSite.name,
      address: rawSite.address,
      city: rawSite.city,
      contactName: rawSite.contactName,
      contactPhone: rawSite.contactPhone,
      siteType: rawSite.siteType,
      serviceTier: rawSite.serviceTier,
      createdAt: rawSite.createdAt ?? '',
      updatedAt: rawSite.updatedAt ?? '',
    };
    sites.push(site);
    assetsBySite[site.id] = [];

    for (const rawAsset of rawSite.assets ?? []) {
      const asset: Asset = {
        id: rawAsset.id,
        name: rawAsset.name,
        category: rawAsset.category,
        serialNumber: rawAsset.serialNumber,
        installedAt: rawAsset.installedAt,
        warrantyUntil: rawAsset.warrantyUntil,
        condition: rawAsset.condition,
        ...(rawAsset.notes ? { notes: rawAsset.notes } : {}),
        createdAt: rawAsset.createdAt ?? '',
        updatedAt: rawAsset.updatedAt ?? '',
      };
      assets.push(asset);
      assetsBySite[site.id].push(asset);
      assetSite[asset.id] = site.id;

      for (const rawWo of rawAsset.workOrders ?? []) {
        const wo: WorkOrder = {
          id: rawWo.id,
          title: rawWo.title,
          description: rawWo.description,
          priority: rawWo.priority,
          status: rawWo.status,
          dueAt: rawWo.dueAt,
          estimatedHours: rawWo.estimatedHours,
          ...(rawWo.completedAt ? { completedAt: rawWo.completedAt } : {}),
          ...(rawWo.slaHours !== undefined && rawWo.slaHours !== null ? { slaHours: rawWo.slaHours } : {}),
          ...(rawWo.safetyRisk ? { safetyRisk: rawWo.safetyRisk } : {}),
          createdAt: rawWo.createdAt ?? '',
          updatedAt: rawWo.updatedAt ?? '',
        } as WorkOrder;
        workOrders.push(wo);
        workOrderAsset[wo.id] = asset.id;

        const edges: AssignmentEdge[] = [];
        for (const edge of rawWo.techniciansConnection?.edges ?? []) {
          const node = edge.node;
          if (!node) continue;
          edges.push({
            workOrderId: wo.id,
            technicianId: node.id,
            name: node.name,
            role: node.role,
            active: node.active,
            shift: (edge.shift as Shift) ?? 'day',
            plannedHours: Number(edge.plannedHours ?? 0),
          });
        }
        assignments[wo.id] = edges;

        inspections[wo.id] = (rawWo.inspections ?? [])
          .map((i) => ({
            id: i.id,
            summary: i.summary,
            passed: i.passed,
            ...(i.findings ? { findings: i.findings } : {}),
            inspectedAt: i.inspectedAt,
            createdAt: i.createdAt ?? '',
            updatedAt: i.updatedAt ?? '',
          } as Inspection))
          .sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime());
      }
    }
  }

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  sites.sort(byName);
  assets.sort(byName);
  workOrders.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  for (const key of Object.keys(assetsBySite)) assetsBySite[key].sort(byName);

  return {
    sites,
    assets,
    workOrders,
    technicians: data.technicians,
    assetSite,
    workOrderAsset,
    assetsBySite,
    assignments,
    inspections,
    source: 'graphql',
    fetchedAt: Date.now(),
  };
}

/** Fallback used only if the GraphQL endpoint fails: rebuild the same snapshot over REST. */
async function graphFromRest(db: ReturnType<typeof useFlxbl>['db']): Promise<GraphData> {
  const [sitesRes, assetsRes, wosRes, techsRes, inspRes] = await Promise.all([
    db.sites.findMany({ limit: 200, orderBy: 'name', orderDirection: 'ASC' }),
    db.assets.findMany({ limit: 200, orderBy: 'name', orderDirection: 'ASC' }),
    db.workOrders.findMany({ limit: 300, orderBy: 'dueAt', orderDirection: 'ASC' }),
    db.technicians.findMany({ limit: 200, orderBy: 'name', orderDirection: 'ASC' }),
    db.inspections.findMany({ limit: 500, orderBy: 'inspectedAt', orderDirection: 'DESC' }),
  ]);

  const siteAssetLists = await Promise.all(
    sitesRes.items.map((s) => db.relationships('Site', s.id).list('HAS_ASSET', { direction: 'out', limit: 200 })),
  );
  const assetWorkLists = await Promise.all(
    assetsRes.items.map((a) => db.relationships('Asset', a.id).list('HAS_WORKORDER', { direction: 'out', limit: 200 })),
  );

  const assetSite: Record<string, string> = {};
  const assetsBySite: Record<string, Asset[]> = {};
  sitesRes.items.forEach((site, i) => {
    assetsBySite[site.id] = [];
    for (const raw of siteAssetLists[i].items) {
      assetSite[String(raw.id)] = site.id;
      const asset = assetsRes.items.find((a) => a.id === raw.id);
      if (asset) assetsBySite[site.id].push(asset);
    }
  });

  const workOrderAsset: Record<string, string> = {};
  assetsRes.items.forEach((asset, i) => {
    for (const raw of assetWorkLists[i].items) workOrderAsset[String(raw.id)] = asset.id;
  });

  const assignments: Record<string, AssignmentEdge[]> = {};
  const assignmentLists = await Promise.all(
    wosRes.items.map((wo) => db.workOrders.relationships(wo.id).assignedTo.list({ direction: 'out', limit: 20 })),
  );
  wosRes.items.forEach((wo, i) => {
    assignments[wo.id] = assignmentLists[i].items.map((item) => {
      const { properties } = relOf(item as unknown as Record<string, unknown>);
      const tech = item as unknown as Technician;
      return {
        workOrderId: wo.id,
        technicianId: tech.id,
        name: tech.name,
        role: tech.role,
        active: tech.active,
        shift: (properties.shift as Shift) ?? 'day',
        plannedHours: Number(properties.plannedHours ?? 0),
      } satisfies AssignmentEdge;
    });
  });

  const inspections: Record<string, Inspection[]> = {};
  const parentLists = await Promise.all(
    inspRes.items.map((insp) => db.relationships('Inspection', insp.id).list('HAS_INSPECTION', { direction: 'in', limit: 3 })),
  );
  inspRes.items.forEach((insp, i) => {
    const parentId = parentLists[i].items[0]?.id;
    if (parentId) {
      const key = String(parentId);
      inspections[key] = [...(inspections[key] ?? []), insp];
    }
  });

  return {
    sites: sitesRes.items,
    assets: assetsRes.items,
    workOrders: wosRes.items,
    technicians: techsRes.items,
    assetSite,
    workOrderAsset,
    assetsBySite,
    assignments,
    inspections,
    source: 'rest',
    fetchedAt: Date.now(),
  };
}

export function useGraph() {
  const { db, session } = useFlxbl();
  return useQuery<GraphData>({
    queryKey: ['graph', session.tenantId],
    queryFn: async () => {
      try {
        const raw = await db.graphql(session.tenantId, WORKSPACE_GRAPH_QUERY);
        return graphFromGql(raw);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const fallback = await graphFromRest(db);
        return { ...fallback, fallbackReason: reason };
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* GraphQL insight: technician workload (with REST fallback)           */
/* ------------------------------------------------------------------ */

export interface AssignmentEdge {
  workOrderId: string;
  technicianId: string;
  name: string;
  role: TechRole;
  active: boolean;
  shift: Shift;
  plannedHours: number;
}

export interface CrewWorkload {
  source: 'graphql' | 'rest';
  /** workOrderId -> assignment edges */
  assignments: Record<string, AssignmentEdge[]>;
  technicians: Array<Pick<Technician, 'id' | 'name' | 'role' | 'phone' | 'email' | 'active'>>;
  totalPlannedHours: number;
  error?: string;
}

/**
 * The dashboard's crew-workload insight is fetched through
 * `client.graphql(tenantId, …)` — one round trip that walks WorkOrder →
 * ASSIGNED_TO edge properties (shift, plannedHours) → Technician.
 */
export const CREW_WORKLOAD_QUERY = `query CrewWorkload {
  workOrders(limit: 200) {
    id
    status
    priority
    dueAt
    techniciansConnection {
      edges {
        shift
        plannedHours
        node { id name role active }
      }
    }
  }
  technicians(limit: 100) {
    id
    name
    role
    phone
    email
    active
  }
}`;

interface GqlCrewResponse {
  workOrders?: Array<{
    id: string;
    status: WoStatus;
    priority: WoPriority;
    dueAt: string;
    techniciansConnection?: {
      edges?: Array<{
        shift?: Shift;
        plannedHours?: number;
        node?: { id: string; name: string; role: TechRole; active: boolean };
      }>;
    };
  }>;
  technicians?: Array<Pick<Technician, 'id' | 'name' | 'role' | 'phone' | 'email' | 'active'>>;
}

export function normalizeCrewResponse(raw: unknown): GqlCrewResponse {
  // The client returns the parsed GraphQL envelope ({ data, errors }) or data directly.
  const obj = raw as { data?: GqlCrewResponse; errors?: Array<{ message?: string }> } | null;
  if (obj && Array.isArray(obj.errors) && obj.errors.length > 0) {
    throw new Error(obj.errors.map((e) => e.message || 'GraphQL error').join(' · '));
  }
  const data = (obj?.data ?? obj) as GqlCrewResponse;
  return data ?? {};
}

async function restCrewWorkload(db: ReturnType<typeof useFlxbl>['db']): Promise<CrewWorkload> {
  const [wosRes, techsRes] = await Promise.all([
    db.workOrders.findMany({ limit: 300, orderBy: 'dueAt', orderDirection: 'ASC' }),
    db.technicians.findMany({ limit: 200, orderBy: 'name', orderDirection: 'ASC' }),
  ]);
  const assignments: Record<string, AssignmentEdge[]> = {};
  let totalPlannedHours = 0;
  const techList: Array<Pick<Technician, 'id' | 'name' | 'role' | 'phone' | 'email' | 'active'>> = techsRes.items.map(
    (t) => ({ id: t.id, name: t.name, role: t.role, phone: t.phone, email: t.email, active: t.active }),
  );
  for (const wo of wosRes.items) {
    const res = await db.workOrders.relationships(wo.id).assignedTo.list({ direction: 'out', limit: 20 });
    const edges: AssignmentEdge[] = [];
    for (const item of res.items) {
      const { properties } = relOf(item as unknown as Record<string, unknown>);
      const tech = item as unknown as Technician;
      const hours = Number(properties.plannedHours ?? 0);
      edges.push({
        workOrderId: wo.id,
        technicianId: tech.id,
        name: tech.name,
        role: tech.role,
        active: tech.active,
        shift: (properties.shift as Shift) ?? 'day',
        plannedHours: Number.isFinite(hours) ? hours : 0,
      });
      totalPlannedHours += Number.isFinite(hours) ? hours : 0;
    }
    assignments[wo.id] = edges;
  }
  return { source: 'rest', assignments, technicians: techList, totalPlannedHours };
}

export function useCrewWorkload() {
  const { db, session } = useFlxbl();
  return useQuery<CrewWorkload>({
    queryKey: ['crew', session.tenantId],
    queryFn: async () => {
      let gqlError = '';
      try {
        const raw = await db.graphql(session.tenantId, CREW_WORKLOAD_QUERY);
        const data = normalizeCrewResponse(raw);
        if (!Array.isArray(data.workOrders) || !Array.isArray(data.technicians)) {
          throw new Error('GraphQL response was missing workOrders/technicians');
        }
        const assignments: Record<string, AssignmentEdge[]> = {};
        let totalPlannedHours = 0;
        for (const wo of data.workOrders) {
          const edges = (wo.techniciansConnection?.edges ?? []).map((edge) => {
            const node = edge.node!;
            const hours = Number(edge.plannedHours ?? 0);
            totalPlannedHours += Number.isFinite(hours) ? hours : 0;
            return {
              workOrderId: wo.id,
              technicianId: node.id,
              name: node.name,
              role: node.role,
              active: node.active,
              shift: (edge.shift as Shift) ?? 'day',
              plannedHours: Number.isFinite(hours) ? hours : 0,
            } satisfies AssignmentEdge;
          });
          assignments[wo.id] = edges;
        }
        return {
          source: 'graphql',
          assignments,
          technicians: data.technicians,
          totalPlannedHours,
        } satisfies CrewWorkload;
      } catch (err) {
        gqlError = err instanceof Error ? err.message : String(err);
      }
      // Graceful fallback so the ops console still works if GraphQL is unavailable.
      const fallback = await restCrewWorkload(db);
      return { ...fallback, error: gqlError };
    },
    retry: false,
  });
}

/** Aggregate assignment edges per technician, using open work orders only. */
export function crewStats(
  crew: CrewWorkload | undefined,
  workOrders: WorkOrder[] | undefined,
): Array<{ technicianId: string; openJobs: number; plannedHours: number; shifts: Record<string, number> }> {
  const openIds = new Set((workOrders ?? []).filter((w) => w.status !== 'completed').map((w) => w.id));
  const map = new Map<string, { openJobs: number; plannedHours: number; shifts: Record<string, number> }>();
  if (!crew) return [];
  for (const edges of Object.values(crew.assignments)) {
    for (const edge of edges) {
      const entry = map.get(edge.technicianId) ?? { openJobs: 0, plannedHours: 0, shifts: {} };
      if (openIds.has(edge.workOrderId)) {
        entry.openJobs += 1;
        entry.plannedHours += edge.plannedHours;
        entry.shifts[edge.shift] = (entry.shifts[edge.shift] ?? 0) + 1;
      }
      map.set(edge.technicianId, entry);
    }
  }
  return Array.from(map.entries()).map(([technicianId, v]) => ({ technicianId, ...v }));
}

/* ------------------------------------------------------------------ */
/* Work order list: cursor pagination + filters                       */
/* ------------------------------------------------------------------ */

export const WO_PAGE_SIZE = 8;

export interface WoFilters {
  status: WoStatus | 'all';
  priority: WoPriority | 'all';
  q: string;
  overdueOnly: boolean;
  sortDir: 'ASC' | 'DESC';
}

export function buildWoWhere(f: WoFilters): Record<string, unknown> | undefined {
  const clauses: Array<Record<string, unknown>> = [];
  if (f.status !== 'all') clauses.push({ status: f.status });
  if (f.priority !== 'all') clauses.push({ priority: f.priority });
  if (f.overdueOnly) {
    clauses.push({ dueAt: { $lt: new Date().toISOString() } });
    clauses.push({ status: { $neq: 'completed' } });
  }
  if (clauses.length === 0) return undefined;
  if (clauses.length === 1) return clauses[0];
  return { $and: clauses };
}

/** Relay-style cursor connection: first/after → edges + pageInfo (+ totalCount). */
export function useWorkOrderInfinite(f: WoFilters, enabled = true) {
  const { db, session } = useFlxbl();
  const where = buildWoWhere(f);
  return useInfiniteQuery<ConnectionResult<WorkOrder>, Error, { pages: ConnectionResult<WorkOrder>[]; pageParams: unknown[] }, readonly unknown[], string | undefined>({
    queryKey: ['workorders', session.tenantId, 'list', f.status, f.priority, f.q, f.overdueOnly, f.sortDir],
    enabled,
    initialPageParam: undefined,
    queryFn: async ({ pageParam }) => {
      // @sarbu89/client 0.7.0 returns a normalized QueryResult: `edges`/`pageInfo` are
      // optional and the connection's totalCount arrives as `count`.
      const res = (await db.workOrders.findMany({
        where: where as never,
        search: f.q.trim() || undefined,
        orderBy: 'dueAt',
        orderDirection: f.sortDir,
        first: WO_PAGE_SIZE,
        after: pageParam,
        includeCount: true,
      })) as unknown as Partial<ConnectionResult<WorkOrder>> & { count?: number };
      return {
        edges: res.edges ?? [],
        pageInfo: res.pageInfo ?? { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        totalCount: res.totalCount ?? res.count,
      } satisfies ConnectionResult<WorkOrder>;
    },
    getNextPageParam: (last) => (last.pageInfo.hasNextPage ? (last.pageInfo.endCursor ?? undefined) : undefined),
  });
}

/** Board view: one offset query for up to 200 matching work orders. */
export function useWorkOrderBoard(f: WoFilters, enabled = true) {
  const { db, session } = useFlxbl();
  const where = buildWoWhere(f);
  return useQuery<WorkOrder[]>({
    queryKey: ['workorders', session.tenantId, 'board', f.status, f.priority, f.q, f.overdueOnly, f.sortDir],
    enabled,
    queryFn: async () => {
      const res = await db.workOrders.findMany({
        where: where as never,
        search: f.q.trim() || undefined,
        orderBy: 'dueAt',
        orderDirection: f.sortDir,
        limit: 200,
      });
      return res.items;
    },
  });
}

/* ------------------------------------------------------------------ */
/* Detail bundles                                                     */
/* ------------------------------------------------------------------ */

export interface WoDetail {
  workOrder: WorkOrder;
  asset: Asset | null;
  site: Site | null;
  assignments: AssignmentEdge[];
  inspections: Inspection[];
}

export function useWorkOrderDetail(id: string | undefined) {
  const { db, session } = useFlxbl();
  return useQuery<WoDetail>({
    queryKey: ['workorder', session.tenantId, id],
    enabled: Boolean(id),
    retry: false,
    queryFn: async () => {
      const workOrder = await db.workOrders.findById(id as string);
      const [assignRes, inspRes, assetRes] = await Promise.all([
        db.workOrders.relationships(id as string).assignedTo.list({ direction: 'out', limit: 20 }),
        db.workOrders.relationships(id as string).hasInspection.list({
          direction: 'out',
          limit: 100,
          orderBy: 'inspectedAt',
          orderDirection: 'DESC',
        }),
        db.relationships('WorkOrder', id as string).list('HAS_WORKORDER', { direction: 'in', limit: 10 }),
      ]);

      const assignments: AssignmentEdge[] = [];
      for (const item of assignRes.items) {
        const { properties } = relOf(item as unknown as Record<string, unknown>);
        const tech = item as unknown as Technician;
        assignments.push({
          workOrderId: workOrder.id,
          technicianId: tech.id,
          name: tech.name,
          role: tech.role,
          active: tech.active,
          shift: (properties.shift as Shift) ?? 'day',
          plannedHours: Number(properties.plannedHours ?? 0),
        });
      }

      const inspections = [...inspRes.items].sort(
        (a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime(),
      );

      let asset: Asset | null = null;
      let site: Site | null = null;
      if (assetRes.items.length > 0) {
        asset = assetRes.items[0] as unknown as Asset;
        const siteRes = await db.relationships('Asset', asset.id).list('HAS_ASSET', { direction: 'in', limit: 10 });
        if (siteRes.items.length > 0) site = siteRes.items[0] as unknown as Site;
      }
      return { workOrder, asset, site, assignments, inspections };
    },
  });
}

export interface AssetDetail {
  asset: Asset;
  site: Site | null;
  workOrders: WorkOrder[];
  openCount: number;
  completedCount: number;
}

export function useAssetDetail(id: string | undefined) {
  const { db, session } = useFlxbl();
  return useQuery<AssetDetail>({
    queryKey: ['asset', session.tenantId, id],
    enabled: Boolean(id),
    retry: false,
    queryFn: async () => {
      const asset = await db.assets.findById(id as string);
      const [siteRes, woRes] = await Promise.all([
        db.relationships('Asset', id as string).list('HAS_ASSET', { direction: 'in', limit: 10 }),
        db.relationships('Asset', id as string).list('HAS_WORKORDER', { direction: 'out', limit: 200, orderBy: 'dueAt', orderDirection: 'DESC' }),
      ]);
      const site = siteRes.items.length > 0 ? (siteRes.items[0] as unknown as Site) : null;
      const workOrders = (woRes.items as unknown as WorkOrder[])
        .slice()
        .sort((a, b) => new Date(b.dueAt).getTime() - new Date(a.dueAt).getTime());
      return {
        asset,
        site,
        workOrders,
        openCount: workOrders.filter((w) => w.status !== 'completed').length,
        completedCount: workOrders.filter((w) => w.status === 'completed').length,
      };
    },
  });
}

/* ------------------------------------------------------------------ */
/* Derived dashboard metrics                                          */
/* ------------------------------------------------------------------ */

export interface DashboardStats {
  total: number;
  open: number;
  urgentOpen: number;
  overdue: number;
  completed: number;
  completionRate: number;
  inProgress: number;
  onHold: number;
  scheduled: number;
  openUnassigned: number;
  slaAdherence: number | null;
  slaClosedOnTime: number;
  slaClosedTotal: number;
  byStatus: Record<WoStatus, number>;
  byPriority: Record<WoPriority, number>;
  overdueList: WorkOrder[];
  completedThisWeek: number;
}

export function computeDashboardStats(workOrders: WorkOrder[], now = Date.now()): DashboardStats {
  const byStatus: Record<WoStatus, number> = { open: 0, scheduled: 0, in_progress: 0, on_hold: 0, completed: 0 };
  const byPriority: Record<WoPriority, number> = { low: 0, medium: 0, high: 0, urgent: 0 };
  let overdue = 0;
  let urgentOpen = 0;
  let inProgress = 0;
  let onHold = 0;
  let scheduled = 0;
  let slaClosedOnTime = 0;
  let completedThisWeek = 0;
  const weekAgo = now - 7 * 24 * 3600 * 1000;
  const overdueList: WorkOrder[] = [];

  for (const wo of workOrders) {
    byStatus[wo.status] += 1;
    byPriority[wo.priority] += 1;
    if (wo.status === 'in_progress') inProgress += 1;
    if (wo.status === 'on_hold') onHold += 1;
    if (wo.status === 'scheduled') scheduled += 1;
    if (wo.status !== 'completed') {
      if (wo.priority === 'urgent') urgentOpen += 1;
      if (new Date(wo.dueAt).getTime() < now) {
        overdue += 1;
        overdueList.push(wo);
      }
    } else {
      if (wo.completedAt && new Date(wo.completedAt).getTime() <= new Date(wo.dueAt).getTime()) slaClosedOnTime += 1;
      if (wo.completedAt && new Date(wo.completedAt).getTime() >= weekAgo) completedThisWeek += 1;
    }
  }
  overdueList.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  const total = workOrders.length;
  const completed = byStatus.completed;
  const open = total - completed;
  const closed = workOrders.filter((w) => w.status === 'completed' && w.completedAt).length;
  return {
    total,
    open,
    urgentOpen,
    overdue,
    completed,
    completionRate: total === 0 ? 0 : Math.round((completed / total) * 100),
    inProgress,
    onHold,
    scheduled,
    openUnassigned: 0,
    slaAdherence: closed === 0 ? null : Math.round((slaClosedOnTime / closed) * 100),
    slaClosedOnTime,
    slaClosedTotal: closed,
    byStatus,
    byPriority,
    overdueList,
    completedThisWeek,
  };
}

/* ------------------------------------------------------------------ */
/* Dashboard: recent inspections feed                                 */
/* ------------------------------------------------------------------ */

export interface RecentInspection {
  inspection: Inspection;
  workOrderId: string | null;
  workOrderTitle: string | null;
}

export function useRecentInspections(limit = 5) {
  const { db, session } = useFlxbl();
  return useQuery<RecentInspection[]>({
    queryKey: ['inspections', session.tenantId, limit],
    queryFn: async () => {
      const res = await db.inspections.findMany({ limit, orderBy: 'inspectedAt', orderDirection: 'DESC' });
      const parents = await Promise.all(
        res.items.map((i) =>
          db.relationships('Inspection', i.id).list('HAS_INSPECTION', { direction: 'in', limit: 5 }),
        ),
      );
      return res.items.map((inspection, idx) => {
        const parent = parents[idx]?.items?.[0] as unknown as WorkOrder | undefined;
        return {
          inspection,
          workOrderId: parent?.id ?? null,
          workOrderTitle: parent?.title ?? null,
        };
      });
    },
  });
}
