/**
 * Stockroom data layer.
 *
 *  - sign-in / session / workspace switching against FLXBL auth
 *  - the generated typed client for all reads + writes
 *  - one GraphQL "snapshot" query for the shell views (keeps request volume low,
 *    which matters because the local tenant throttle is 100 req/min/user)
 *  - cursor-paginated REST queries for the product directory + stock ledger
 */
import { createFlxblClient, type TypedFlxblClient } from '../flxbl/_generated';
import type { Movement, Product, PurchaseOrder, Supplier } from '../flxbl/_generated';
import { errorStatus } from './ui.ts';

export type { Movement, Product, PurchaseOrder, Supplier };
export type ProductCategory = Product['category'];

export interface DemoAccount {
  key: string;
  name: string;
  email: string;
  operator: string;
  blurb: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: 'cedar',
    name: 'Cedar & Co. Hardware',
    email: 'stockroom.cedar@example.com',
    operator: 'Sam Rivera',
    blurb: 'Neighbourhood hardware store · fasteners, tools, electrical, safety, plumbing',
  },
  {
    key: 'volt',
    name: 'Volt Supply',
    email: 'stockroom.volt@example.com',
    operator: 'Devon Price',
    blurb: 'Electrical & industrial supply · wire, conduit, lighting, test gear, PPE',
  },
];

export const DEMO_PASSWORD = 'DemoPass2026!';

export interface Session {
  accessToken: string;
  email: string;
  fullName: string;
  userId: string;
  tenantId: string;
  tenantName: string;
}

const SESSION_KEY = 'stockroom.session.v1';

let session: Session | null = null;
let db: TypedFlxblClient | null = null;

export function currentSession(): Session | null {
  return session;
}

export function getDb(): TypedFlxblClient {
  if (!db) throw new Error('Not signed in');
  return db;
}

function persist(s: Session | null): void {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
}

function activate(s: Session): Session {
  session = s;
  db = createFlxblClient({
    instanceUrl: window.location.origin,
    accessToken: s.accessToken,
    // @sarbu89/client 0.6.0 stores `globalThis.fetch` detached and calls it as
    // `this.fetchFn(...)`, which throws "Illegal invocation" in browsers. Bind it.
    fetch: (input, init) => window.fetch(input, init),
  });
  persist(s);
  snapshotCache = null;
  return s;
}

export function clearSession(): void {
  session = null;
  db = null;
  snapshotCache = null;
  persist(null);
}

interface ProfileResponse {
  id: string;
  email: string;
  tenantId?: string;
  tenant?: { id?: string; name?: string };
}

async function profileFor(token: string, fallbackEmail: string, knownName?: string): Promise<Session> {
  const res = await fetch('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!res.ok) {
    if (res.status === 429) throw new Error('The sign-in service is busy right now. Wait a few seconds and try again.');
    if (res.status === 401 || res.status === 403) throw new Error('This session is no longer valid. Please sign in again.');
    throw new Error(`Could not verify the session (HTTP ${res.status}).`);
  }
  const me = (await res.json()) as ProfileResponse;
  const email = me.email || fallbackEmail;
  const known = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.toLowerCase());
  return {
    accessToken: token,
    email,
    fullName: known?.operator || knownName || email.split('@')[0],
    userId: me.id,
    tenantId: me.tenantId || me.tenant?.id || '',
    tenantName: me.tenant?.name || 'Workspace',
  };
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

/** POST /api/v1/auth/login → JWT → validate with GET /api/v1/auth/me → session. */
export async function signIn(email: string, password: string): Promise<Session> {
  const res = await fetch('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (res.status === 429) {
    throw new AuthError('Too many sign-in attempts from this machine right now. Wait about a minute, then try again.', 429);
  }
  if (!res.ok) {
    let msg = 'Email or password is incorrect.';
    try {
      const body = (await res.json()) as { message?: string | string[] };
      const raw = Array.isArray(body.message) ? body.message.join(' ') : body.message;
      if (raw && !/invalid|unauthor/i.test(raw)) msg = raw;
    } catch {
      /* keep generic message */
    }
    throw new AuthError(msg, res.status);
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new AuthError('Sign-in response did not include an access token.', 500);
  return activate(await profileFor(body.access_token, email.trim()));
}

/** Restore a stored JWT after reload and re-validate it via /auth/me. */
export async function restoreSession(): Promise<Session | null> {
  let saved: Partial<Session> | null = null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    saved = raw ? (JSON.parse(raw) as Partial<Session>) : null;
  } catch {
    saved = null;
  }
  if (!saved?.accessToken || !saved.email) {
    persist(null);
    return null;
  }
  try {
    const res = await fetch('/api/v1/auth/me', { headers: { Authorization: `Bearer ${saved.accessToken}`, Accept: 'application/json' } });
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      clearSession();
      return null;
    }
    if (!res.ok) throw new Error(res.status === 429 ? 'The sign-in service is busy right now.' : `Could not verify the session (HTTP ${res.status}).`);
    const me = (await res.json()) as ProfileResponse;
    const email = me.email || saved.email;
    const known = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.toLowerCase());
    return activate({
      accessToken: saved.accessToken,
      email,
      fullName: known?.operator || saved.fullName || email.split('@')[0],
      userId: me.id || saved.userId || '',
      tenantId: me.tenantId || me.tenant?.id || saved.tenantId || '',
      tenantName: me.tenant?.name || saved.tenantName || 'Workspace',
    });
  } catch (e) {
    if (errorStatus(e) === 401) {
      clearSession();
      return null;
    }
    throw e;
  }
}

// ── Retry for 429 (tenant throttle is a sliding window) ─────────────────────

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (errorStatus(err) !== 429 || i === attempts - 1) throw err;
      await sleep(1100 + i * 1000);
    }
  }
  throw lastError;
}

// ── GraphQL snapshot ────────────────────────────────────────────────────────

export interface ProductAggregate {
  count: number;
  sumStockOnHand: number;
  sumUnitCost: number;
  sumUnitPrice: number;
  sumReorderPoint: number;
}

export interface PoLine {
  edgeId: string;
  quantity: number;
  unitCost: number;
  receivedQuantity: number;
  product: Product;
}

export interface MovementRow extends Movement {
  productId: string;
}

export interface Snapshot {
  products: Product[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  linesByPo: Record<string, PoLine[]>;
  poSupplier: Record<string, Supplier>;
  supplierByProduct: Record<string, Supplier>;
  movements: MovementRow[];
  movementsByProduct: Record<string, Movement[]>;
  aggregate: ProductAggregate;
  loadedAt: number;
}

interface GqlProduct extends Product {
  movements?: Movement[];
}
interface GqlSupplier extends Supplier {
  products?: Array<{ id: string }>;
  purchaseOrders?: Array<{ id: string }>;
}
interface GqlPo extends PurchaseOrder {
  productsConnection?: {
    edges?: Array<{ id: string; quantity: number; unitCost: number; receivedQuantity: number; node: Product }>;
  };
}
interface GqlSnapshotData {
  productsAggregate?: { count?: number; _sum?: { stockOnHand?: number; unitCost?: number; unitPrice?: number; reorderPoint?: number } | null };
  suppliers?: GqlSupplier[];
  products?: GqlProduct[];
  purchaseOrders?: GqlPo[];
}

const SNAPSHOT_QUERY = `
query StockroomSnapshot {
  productsAggregate { count _sum { stockOnHand unitCost unitPrice reorderPoint } }
  suppliers(limit: 200) {
    id name contactEmail leadTimeDays rating active notes createdAt updatedAt
    products(limit: 200) { id }
    purchaseOrders(limit: 200) { id }
  }
  products(limit: 200) {
    id sku name category unitCost unitPrice reorderPoint stockOnHand active binCode abcClass createdAt updatedAt
    movements(limit: 300) { id kind quantity reason occurredAt createdAt updatedAt }
  }
  purchaseOrders(limit: 200) {
    id reference status expectedAt notes createdAt updatedAt
    productsConnection(limit: 100) {
      edges {
        id quantity unitCost receivedQuantity
        node { id sku name category unitCost unitPrice reorderPoint stockOnHand active binCode abcClass createdAt updatedAt }
      }
    }
  }
}`;

let snapshotCache: Snapshot | null = null;
const SNAPSHOT_TTL_MS = 4000;

export function invalidateSnapshot(): void {
  snapshotCache = null;
}

export async function getSnapshot(force = false): Promise<Snapshot> {
  if (!force && snapshotCache && Date.now() - snapshotCache.loadedAt < SNAPSHOT_TTL_MS) return snapshotCache;
  const s = currentSession();
  if (!s) throw new Error('Not signed in');
  const response = await withRetry(() => getDb().graphql<GqlSnapshotData>(s.tenantId, SNAPSHOT_QUERY));
  if (response.errors?.length) throw new Error(response.errors.map((e) => e.message).join('; '));
  const data = response.data;
  if (!data) throw new Error('The GraphQL snapshot returned no data.');

  const rawSuppliers = data.suppliers ?? [];
  const rawProducts = data.products ?? [];
  const rawPos = data.purchaseOrders ?? [];

  const supplierByProduct: Record<string, Supplier> = {};
  const poSupplier: Record<string, Supplier> = {};
  const suppliers: Supplier[] = rawSuppliers.map((sup) => {
    const base: Supplier = {
      id: sup.id, name: sup.name, contactEmail: sup.contactEmail, leadTimeDays: Number(sup.leadTimeDays),
      rating: Number(sup.rating), active: Boolean(sup.active), notes: sup.notes ?? undefined,
      createdAt: sup.createdAt, updatedAt: sup.updatedAt,
    };
    for (const p of sup.products ?? []) supplierByProduct[p.id] = base;
    for (const po of sup.purchaseOrders ?? []) poSupplier[po.id] = base;
    return base;
  });

  const movements: MovementRow[] = [];
  const movementsByProduct: Record<string, Movement[]> = {};
  const products: Product[] = rawProducts.map((p) => {
    const ms: Movement[] = (p.movements ?? []).map((m) => ({
      id: m.id, kind: m.kind, quantity: Number(m.quantity), reason: m.reason, occurredAt: m.occurredAt,
      createdAt: m.createdAt, updatedAt: m.updatedAt,
    }));
    movementsByProduct[p.id] = ms;
    for (const m of ms) movements.push({ ...m, productId: p.id });
    return {
      id: p.id, sku: p.sku, name: p.name, category: p.category,
      unitCost: Number(p.unitCost), unitPrice: Number(p.unitPrice),
      reorderPoint: Number(p.reorderPoint), stockOnHand: Number(p.stockOnHand), active: Boolean(p.active),
      binCode: p.binCode ?? '', abcClass: p.abcClass ?? undefined,
      createdAt: p.createdAt, updatedAt: p.updatedAt,
    };
  });
  movements.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

  const linesByPo: Record<string, PoLine[]> = {};
  const purchaseOrders: PurchaseOrder[] = rawPos.map((po) => {
    const edges = po.productsConnection?.edges ?? [];
    linesByPo[po.id] = edges
      .map((e) => ({
        edgeId: e.id,
        quantity: Number(e.quantity),
        unitCost: Number(e.unitCost),
        receivedQuantity: Number(e.receivedQuantity ?? 0),
        product: {
          id: e.node.id, sku: e.node.sku, name: e.node.name, category: e.node.category,
          unitCost: Number(e.node.unitCost), unitPrice: Number(e.node.unitPrice),
          reorderPoint: Number(e.node.reorderPoint), stockOnHand: Number(e.node.stockOnHand),
          active: Boolean(e.node.active), binCode: e.node.binCode ?? '', abcClass: e.node.abcClass ?? undefined,
          createdAt: e.node.createdAt, updatedAt: e.node.updatedAt,
        },
      }))
      .sort((a, b) => a.product.sku.localeCompare(b.product.sku));
    return {
      id: po.id, reference: po.reference, status: po.status, expectedAt: po.expectedAt,
      notes: po.notes ?? undefined, createdAt: po.createdAt, updatedAt: po.updatedAt,
    };
  });
  purchaseOrders.sort((a, b) => b.reference.localeCompare(a.reference));

  const a = data.productsAggregate;
  const snapshot: Snapshot = {
    products,
    suppliers,
    purchaseOrders,
    linesByPo,
    poSupplier,
    supplierByProduct,
    movements,
    movementsByProduct,
    aggregate: {
      count: Number(a?.count ?? 0),
      sumStockOnHand: Number(a?._sum?.stockOnHand ?? 0),
      sumUnitCost: Number(a?._sum?.unitCost ?? 0),
      sumUnitPrice: Number(a?._sum?.unitPrice ?? 0),
      sumReorderPoint: Number(a?._sum?.reorderPoint ?? 0),
    },
    loadedAt: Date.now(),
  };
  snapshotCache = snapshot;
  return snapshot;
}

export function isLowStock(p: Pick<Product, 'stockOnHand' | 'reorderPoint' | 'active'>): boolean {
  return p.active && p.stockOnHand <= p.reorderPoint;
}

export function stockValue(products: Product[]): number {
  return products.reduce((sum, p) => sum + p.stockOnHand * p.unitCost, 0);
}

// ── GraphQL low-stock insight (dedicated query for the dashboard) ───────────

export interface InsightCategory {
  category: string;
  total: number;
  low: number;
}

export interface LowStockInsight {
  aggregateCount: number;
  aggregateUnits: number;
  activeSkus: number;
  lowCount: number;
  lowUnits: number;
  categories: InsightCategory[];
}

interface GqlInsightData {
  productsAggregate?: { count?: number; _sum?: { stockOnHand?: number } | null };
  products?: Array<{ id: string; sku: string; category: string; stockOnHand: number; reorderPoint: number; active: boolean }>;
}

export async function fetchLowStockInsight(): Promise<LowStockInsight> {
  const s = currentSession();
  if (!s) throw new Error('Not signed in');
  const query = `
    query LowStockInsight {
      productsAggregate { count _sum { stockOnHand } }
      products(limit: 200) { id sku category stockOnHand reorderPoint active }
    }`;
  const res = await withRetry(() => getDb().graphql<GqlInsightData>(s.tenantId, query));
  if (res.errors?.length) throw new Error(res.errors.map((e) => e.message).join('; '));
  const rows = res.data?.products ?? [];
  const active = rows.filter((p) => p.active);
  const low = active.filter((p) => p.stockOnHand <= p.reorderPoint);
  const order = ['fasteners', 'tools', 'electrical', 'safety', 'plumbing', 'other'];
  const byCat = new Map<string, InsightCategory>();
  for (const p of active) {
    const entry = byCat.get(p.category) ?? { category: p.category, total: 0, low: 0 };
    entry.total += 1;
    if (p.stockOnHand <= p.reorderPoint) entry.low += 1;
    byCat.set(p.category, entry);
  }
  const categories = [...byCat.values()].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  return {
    aggregateCount: Number(res.data?.productsAggregate?.count ?? 0),
    aggregateUnits: Number(res.data?.productsAggregate?._sum?.stockOnHand ?? 0),
    activeSkus: active.length,
    lowCount: low.length,
    lowUnits: low.reduce((n, p) => n + Math.max(0, p.reorderPoint - p.stockOnHand), 0),
    categories,
  };
}

// ── Cursor-paginated REST queries ───────────────────────────────────────────

export interface PageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

export interface ProductFilters {
  search?: string;
  category?: string;
  active?: 'all' | 'active' | 'inactive';
  lowOnly?: boolean;
}

export interface ProductPage {
  items: Product[];
  totalCount: number | null;
  pageInfo: PageInfo;
}

const EMPTY_PAGE_INFO: PageInfo = { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null };

export async function fetchProductPage(opts: { first: number; after?: string | null; filters: ProductFilters }): Promise<ProductPage> {
  const where: Record<string, unknown> = {};
  if (opts.filters.category) where.category = opts.filters.category;
  if (opts.filters.active === 'active') where.active = true;
  if (opts.filters.active === 'inactive') where.active = false;
  const search = opts.filters.search?.trim();
  // Full-text `search` is OR-tokenised: searching "VS-EW-1202" in Volt matched the
  // shared "VS" token and returned all 23 SKUs. SKU/name/bin lookup wants substring
  // matching, so use REST `$contains` filters instead (case-insensitive, verified).
  if (search) {
    where.$or = [
      { sku: { $contains: search } },
      { name: { $contains: search } },
      { binCode: { $contains: search } },
    ];
  }
  const options = {
    first: opts.first,
    ...(opts.after ? { after: opts.after } : {}),
    ...(Object.keys(where).length ? { where } : {}),
    orderBy: 'name' as const,
    orderDirection: 'ASC' as const,
    includeCount: true,
  };
  const res = await withRetry(() => getDb().products.findMany(options as never));
  const conn = res as unknown as { edges?: Array<{ node: Product }>; pageInfo?: PageInfo; totalCount?: number; count?: number };
  if (!conn.edges) {
    // Defensive: an offset-style payload came back instead of a connection.
    const items = ((res as unknown as { items?: Product[] }).items ?? []).map(normalizeProduct);
    return { items, totalCount: (res as unknown as { count?: number }).count ?? items.length, pageInfo: EMPTY_PAGE_INFO };
  }
  return {
    items: conn.edges.map((e) => normalizeProduct(e.node)),
    totalCount: typeof conn.totalCount === 'number' ? conn.totalCount : typeof conn.count === 'number' ? conn.count : null,
    pageInfo: conn.pageInfo ?? EMPTY_PAGE_INFO,
  };
}

/** Low-stock is `stockOnHand <= reorderPoint`, a field-to-field comparison FLXBL filters can't express; filter client-side. */
export async function fetchLowStockProducts(filters: ProductFilters, limit = 200): Promise<{ items: Product[]; scanned: number }> {
  const where: Record<string, unknown> = {};
  if (filters.category) where.category = filters.category;
  if (filters.active === 'active') where.active = true;
  if (filters.active === 'inactive') where.active = false;
  const search = filters.search?.trim();
  if (search) {
    where.$or = [
      { sku: { $contains: search } },
      { name: { $contains: search } },
      { binCode: { $contains: search } },
    ];
  }
  const res = await withRetry(() => getDb().products.findMany({
    ...(Object.keys(where).length ? { where } : {}),
    orderBy: 'name' as const,
    orderDirection: 'ASC' as const,
    limit,
  } as never));
  const items = ((res as unknown as { items?: Product[] }).items ?? []).map(normalizeProduct).filter(isLowStock);
  return { items, scanned: (res as unknown as { items?: Product[] }).items?.length ?? items.length };
}

function normalizeProduct(p: Product): Product {
  return {
    ...p,
    unitCost: Number(p.unitCost), unitPrice: Number(p.unitPrice), reorderPoint: Number(p.reorderPoint),
    stockOnHand: Number(p.stockOnHand), active: Boolean(p.active), binCode: p.binCode ?? '', abcClass: p.abcClass ?? undefined,
  };
}

export interface MovementPage {
  items: Movement[];
  totalCount: number | null;
  pageInfo: PageInfo;
}

export async function fetchMovementPage(opts: { first: number; after?: string | null; kind?: string }): Promise<MovementPage> {
  const options = {
    first: opts.first,
    ...(opts.after ? { after: opts.after } : {}),
    ...(opts.kind ? { where: { kind: opts.kind } } : {}),
    orderBy: 'occurredAt' as const,
    orderDirection: 'DESC' as const,
    includeCount: true,
  };
  const res = await withRetry(() => getDb().movements.findMany(options as never));
  const conn = res as unknown as { edges?: Array<{ node: Movement }>; pageInfo?: PageInfo; totalCount?: number; count?: number };
  return {
    items: (conn.edges ?? []).map((e) => ({ ...e.node, quantity: Number(e.node.quantity) })),
    totalCount: typeof conn.totalCount === 'number' ? conn.totalCount : typeof conn.count === 'number' ? conn.count : null,
    pageInfo: conn.pageInfo ?? EMPTY_PAGE_INFO,
  };
}
