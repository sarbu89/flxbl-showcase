#!/usr/bin/env node
/**
 * Stockroom seed — idempotent demo data for both tenants.
 *
 *   node seed.mjs                 # seed both tenants
 *   node seed.mjs --tenant volt   # one tenant only
 *
 * How it stays idempotent
 *   - Suppliers are matched by `name`, products by `sku`, purchase orders by
 *     `reference`; only missing records are created.
 *   - SUPPLIES / HAS_PURCHASE_ORDER / ORDERS / HAS_MOVEMENT edges are listed
 *     first and only missing edges are created.
 *   - Seeded movements are matched by (product, kind, quantity, occurredAt).
 *   - Existing stockOnHand values are never overwritten, so re-running the
 *     seed never undoes stock changes made in the app.
 *
 * v1 -> v2 aware
 *   The script is safe to run against the v1 schema (before the migration):
 *   Product.binCode / Product.abcClass are only sent when the ACTIVE schema
 *   exposes them. Re-run after the v2 migration to backfill those fields.
 *
 * Local-dev note: POST /api/v1/auth/login is throttled per client IP. The
 * showcase runs five apps from one localhost IP, so if login returns 429 set
 * SEED_FORWARDED_FOR to a dedicated documentation IP (the local backend trusts
 * X-Forwarded-For) or simply re-run after the throttle window.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlxblClient } from '@sarbu89/client';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'provision.config.json'), 'utf8'));
// Live showcase seeding points at the public showcase origin (same-origin /api
// proxy) without editing the committed local-dev provision config.
const INSTANCE = (process.env.STOCKROOM_INSTANCE_URL || config.instanceUrl || 'http://localhost:3001').replace(/\/$/, '');
const PASSWORD = config.password || 'DemoPass2026!';
const argv = process.argv.slice(2);
const onlyTenant = argv.includes('--tenant') ? argv[argv.indexOf('--tenant') + 1] : null;
const verbose = argv.includes('--verbose');
const XFF = process.env.SEED_FORWARDED_FOR || '';

// ─────────────────────────────────────────────────────────────────────────────
// Seed data — two genuinely different retailers
// ─────────────────────────────────────────────────────────────────────────────

const CEDAR_SUPPLIERS = [
  { name: 'Northgate Fastener Co.', contactEmail: 'orders@northgatefastener.example', leadTimeDays: 4, rating: 4.6, active: true, notes: 'Net 30 · rep Dana Whitfield · price breaks at 500 pcs.' },
  { name: 'Harborline Tool Works', contactEmail: 'sales@harborlinetools.example', leadTimeDays: 9, rating: 4.2, active: true, notes: 'Freight prepaid over $600. RMA required for returns.' },
  { name: 'Cascade Electrical Supply', contactEmail: 'counter@cascadeelectrical.example', leadTimeDays: 6, rating: 4.8, active: true, notes: 'Weekly Thursday truck. Will-call pickup before 3pm.' },
  { name: 'Ironwood Safety Supply', contactEmail: 'service@ironwoodsafety.example', leadTimeDays: 7, rating: 3.9, active: true, notes: 'Confirm glove sizes before promising dates — backorders happen.' },
  { name: 'Alder & Sons Plumbing', contactEmail: 'orders@aldersonsplumbing.example', leadTimeDays: 5, rating: 4.4, active: true, notes: 'Family-run. Closes at 2pm on Fridays.' },
  { name: 'Summit Industrial Liquidators', contactEmail: 'surplus@summitindustrial.example', leadTimeDays: 12, rating: 2.8, active: false, notes: 'Paused — inconsistent packing slips. Revisit in Q1.' }
];

const CEDAR_PRODUCTS = [
  // Fasteners — Northgate
  { sku: 'CF-1001', name: '3 in. Deck Screw — 1 lb Tub', category: 'fasteners', unitCost: 6.40, unitPrice: 12.99, reorderPoint: 8, stockOnHand: 26, active: true, supplier: 'Northgate Fastener Co.', binCode: 'A1-03', abcClass: 'A' },
  { sku: 'CF-1015', name: '1/4 in. × 2 in. Hex Bolt (25 pk)', category: 'fasteners', unitCost: 5.10, unitPrice: 10.49, reorderPoint: 10, stockOnHand: 6, active: true, supplier: 'Northgate Fastener Co.', binCode: 'A1-07', abcClass: 'B' },
  { sku: 'CF-1044', name: 'Galvanized Joist Hanger Nail — 1 lb', category: 'fasteners', unitCost: 4.25, unitPrice: 8.99, reorderPoint: 6, stockOnHand: 19, active: true, supplier: 'Northgate Fastener Co.', binCode: 'A2-01', abcClass: 'C' },
  { sku: 'CF-1088', name: 'Zinc Flat Washer Assortment (120 pc)', category: 'fasteners', unitCost: 7.80, unitPrice: 15.99, reorderPoint: 5, stockOnHand: 4, active: true, supplier: 'Northgate Fastener Co.', binCode: 'A2-04', abcClass: 'C' },
  // Tools — Harborline
  { sku: 'HT-2100', name: '16 oz Fiberglass Claw Hammer', category: 'tools', unitCost: 11.20, unitPrice: 22.99, reorderPoint: 6, stockOnHand: 14, active: true, supplier: 'Harborline Tool Works', binCode: 'B1-02', abcClass: 'A' },
  { sku: 'HT-2145', name: '25 ft Tape Measure — Magnetic Hook', category: 'tools', unitCost: 7.35, unitPrice: 14.99, reorderPoint: 8, stockOnHand: 21, active: true, supplier: 'Harborline Tool Works', binCode: 'B1-05', abcClass: 'A' },
  { sku: 'HT-2202', name: 'Cordless Drill Driver 20V — Tool Only', category: 'tools', unitCost: 58.00, unitPrice: 109.00, reorderPoint: 3, stockOnHand: 2, active: true, supplier: 'Harborline Tool Works', binCode: 'B2-01', abcClass: 'A' },
  { sku: 'HT-2260', name: '5 in. Random Orbital Sander', category: 'tools', unitCost: 41.50, unitPrice: 79.99, reorderPoint: 3, stockOnHand: 7, active: true, supplier: 'Harborline Tool Works', binCode: 'B2-03', abcClass: 'B' },
  { sku: 'HT-2310', name: 'Utility Knife — Retractable', category: 'tools', unitCost: 3.10, unitPrice: 6.99, reorderPoint: 12, stockOnHand: 9, active: true, supplier: 'Harborline Tool Works', binCode: 'B1-08', abcClass: 'C' },
  { sku: 'HT-2990', name: '18V NiCd Drill Kit — Clearance', category: 'tools', unitCost: 34.00, unitPrice: 69.99, reorderPoint: 2, stockOnHand: 2, active: false, supplier: 'Harborline Tool Works', binCode: 'B2-09', abcClass: 'C' },
  // Electrical — Cascade
  { sku: 'CE-3001', name: '15A Duplex Outlet — Tamper Resistant (10 pk)', category: 'electrical', unitCost: 12.40, unitPrice: 24.99, reorderPoint: 6, stockOnHand: 11, active: true, supplier: 'Cascade Electrical Supply', binCode: 'C1-01', abcClass: 'A' },
  { sku: 'CE-3027', name: '12/2 NM-B Wire — 25 ft', category: 'electrical', unitCost: 33.80, unitPrice: 59.99, reorderPoint: 4, stockOnHand: 6, active: true, supplier: 'Cascade Electrical Supply', binCode: 'C1-04', abcClass: 'A' },
  { sku: 'CE-3055', name: 'LED A19 Bulb — 60W Equivalent (4 pk)', category: 'electrical', unitCost: 5.60, unitPrice: 11.99, reorderPoint: 10, stockOnHand: 8, active: true, supplier: 'Cascade Electrical Supply', binCode: 'C2-02', abcClass: 'B' },
  { sku: 'CE-3101', name: 'GFCI Outlet 20A — Weather Resistant', category: 'electrical', unitCost: 14.20, unitPrice: 27.99, reorderPoint: 4, stockOnHand: 5, active: true, supplier: 'Cascade Electrical Supply', binCode: 'C1-08', abcClass: 'B' },
  { sku: 'CE-3140', name: 'Voltage Tester Pen — Non-Contact', category: 'electrical', unitCost: 9.80, unitPrice: 19.99, reorderPoint: 6, stockOnHand: 2, active: true, supplier: 'Cascade Electrical Supply', binCode: 'C2-05', abcClass: 'C' },
  // Safety — Ironwood
  { sku: 'SF-4005', name: 'Nitrile Coated Work Gloves — Large', category: 'safety', unitCost: 4.90, unitPrice: 9.99, reorderPoint: 12, stockOnHand: 24, active: true, supplier: 'Ironwood Safety Supply', binCode: 'D1-01', abcClass: 'A' },
  { sku: 'SF-4020', name: 'Clear Safety Glasses — Anti-Fog (3 pk)', category: 'safety', unitCost: 6.25, unitPrice: 12.99, reorderPoint: 8, stockOnHand: 7, active: true, supplier: 'Ironwood Safety Supply', binCode: 'D1-04', abcClass: 'B' },
  { sku: 'SF-4088', name: 'N95 Respirator Masks (10 pk)', category: 'safety', unitCost: 11.50, unitPrice: 21.99, reorderPoint: 6, stockOnHand: 18, active: true, supplier: 'Ironwood Safety Supply', binCode: 'D1-07', abcClass: 'A' },
  { sku: 'SF-4120', name: 'Knee Pads — Gel Flex', category: 'safety', unitCost: 13.90, unitPrice: 26.99, reorderPoint: 4, stockOnHand: 5, active: true, supplier: 'Ironwood Safety Supply', binCode: 'D2-02', abcClass: 'C' },
  // Plumbing — Alder
  { sku: 'PL-5002', name: '1/2 in. PEX Crimp Ring (25 pk)', category: 'plumbing', unitCost: 6.70, unitPrice: 13.49, reorderPoint: 6, stockOnHand: 12, active: true, supplier: 'Alder & Sons Plumbing', binCode: 'E1-02', abcClass: 'B' },
  { sku: 'PL-5050', name: 'Braided Supply Line — 16 in.', category: 'plumbing', unitCost: 4.40, unitPrice: 9.49, reorderPoint: 10, stockOnHand: 5, active: true, supplier: 'Alder & Sons Plumbing', binCode: 'E1-05', abcClass: 'C' },
  { sku: 'PL-5090', name: 'Replacement Toilet Flapper — 2 in.', category: 'plumbing', unitCost: 3.30, unitPrice: 7.49, reorderPoint: 8, stockOnHand: 16, active: true, supplier: 'Alder & Sons Plumbing', binCode: 'E1-08', abcClass: 'B' },
  // Other — paused supplier
  { sku: 'OT-6001', name: 'Shop Rags — 50 Count Box', category: 'other', unitCost: 9.20, unitPrice: 18.99, reorderPoint: 4, stockOnHand: 9, active: true, supplier: 'Summit Industrial Liquidators', binCode: 'F1-01', abcClass: 'C' }
];

const CEDAR_POS = [
  {
    reference: 'PO-2026-0142', supplier: 'Harborline Tool Works', status: 'received',
    expectedAt: '2026-12-05T12:00:00.000Z', notes: 'Monthly tool restock. Counted in at the back door.',
    lines: [
      { sku: 'HT-2100', quantity: 12, unitCost: 11.20, receivedQuantity: 12 },
      { sku: 'HT-2145', quantity: 15, unitCost: 7.35, receivedQuantity: 15 },
      { sku: 'HT-2310', quantity: 36, unitCost: 3.10, receivedQuantity: 36 }
    ]
  },
  {
    reference: 'PO-2026-0145', supplier: 'Alder & Sons Plumbing', status: 'received',
    expectedAt: '2026-12-11T12:00:00.000Z', notes: 'Winter plumbing top-up. Two cartons, all present.',
    lines: [
      { sku: 'PL-5002', quantity: 18, unitCost: 6.70, receivedQuantity: 18 },
      { sku: 'PL-5050', quantity: 24, unitCost: 4.40, receivedQuantity: 24 }
    ]
  },
  {
    reference: 'PO-2026-0147', supplier: 'Northgate Fastener Co.', status: 'partial',
    expectedAt: '2026-12-18T12:00:00.000Z', notes: 'Split delivery: washer assortment still on backorder — chase Dana on 22nd.',
    lines: [
      { sku: 'CF-1001', quantity: 40, unitCost: 6.40, receivedQuantity: 40 },
      { sku: 'CF-1015', quantity: 30, unitCost: 5.10, receivedQuantity: 12 },
      { sku: 'CF-1088', quantity: 24, unitCost: 7.80, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0148', supplier: 'Cascade Electrical Supply', status: 'sent',
    expectedAt: '2026-12-22T12:00:00.000Z', notes: 'Thursday truck — will-call if it lands earlier.',
    lines: [
      { sku: 'CE-3055', quantity: 24, unitCost: 5.45, receivedQuantity: 0 },
      { sku: 'CE-3140', quantity: 18, unitCost: 9.80, receivedQuantity: 0 },
      { sku: 'CE-3001', quantity: 20, unitCost: 12.40, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0149', supplier: 'Ironwood Safety Supply', status: 'draft',
    expectedAt: '2026-12-27T12:00:00.000Z', notes: 'Hold until the rep confirms lens stock.',
    lines: [
      { sku: 'SF-4020', quantity: 24, unitCost: 6.25, receivedQuantity: 0 },
      { sku: 'SF-4120', quantity: 12, unitCost: 13.90, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0150', supplier: 'Harborline Tool Works', status: 'cancelled',
    expectedAt: '2026-12-15T12:00:00.000Z', notes: 'Duplicate of PO-2026-0142 — cancelled before dispatch.',
    lines: [
      { sku: 'HT-2202', quantity: 6, unitCost: 58.00, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0151', supplier: 'Northgate Fastener Co.', status: 'sent',
    expectedAt: '2026-12-23T12:00:00.000Z', notes: 'Rebalance washer and bolt shelves ahead of the holiday weekend.',
    lines: [
      { sku: 'CF-1015', quantity: 25, unitCost: 5.10, receivedQuantity: 0 },
      { sku: 'CF-1088', quantity: 20, unitCost: 7.80, receivedQuantity: 0 }
    ]
  }
];

const CEDAR_MOVEMENTS = [
  // Receipts tied to the received / partially received POs
  { sku: 'HT-2100', kind: 'receipt', quantity: 12, reason: 'PO-2026-0142 · goods received and checked', occurredAt: '2026-12-05T10:20:00.000Z' },
  { sku: 'HT-2145', kind: 'receipt', quantity: 15, reason: 'PO-2026-0142 · goods received and checked', occurredAt: '2026-12-05T10:25:00.000Z' },
  { sku: 'HT-2310', kind: 'receipt', quantity: 36, reason: 'PO-2026-0142 · goods received and checked', occurredAt: '2026-12-05T10:30:00.000Z' },
  { sku: 'PL-5002', kind: 'receipt', quantity: 18, reason: 'PO-2026-0145 · cartons counted in', occurredAt: '2026-12-11T09:10:00.000Z' },
  { sku: 'PL-5050', kind: 'receipt', quantity: 24, reason: 'PO-2026-0145 · cartons counted in', occurredAt: '2026-12-11T09:15:00.000Z' },
  { sku: 'CF-1001', kind: 'receipt', quantity: 40, reason: 'PO-2026-0147 · partial delivery, deck screws only', occurredAt: '2026-12-18T08:45:00.000Z' },
  { sku: 'CF-1015', kind: 'receipt', quantity: 12, reason: 'PO-2026-0147 · partial delivery, bolts short-shipped', occurredAt: '2026-12-18T08:50:00.000Z' },
  // Counter sales, contractor pickups, cycle counts, returns
  { sku: 'CF-1001', kind: 'issue', quantity: -6, reason: 'Counter sale — deck rebuild (ticket 4821)', occurredAt: '2026-12-18T15:10:00.000Z' },
  { sku: 'CF-1001', kind: 'issue', quantity: -4, reason: 'Contractor pickup — Hartley Builders', occurredAt: '2026-12-16T11:40:00.000Z' },
  { sku: 'CF-1001', kind: 'return', quantity: 2, reason: 'Unopened tub returned and restocked', occurredAt: '2026-12-17T13:20:00.000Z' },
  { sku: 'CF-1015', kind: 'issue', quantity: -8, reason: 'Counter sale — fence repair', occurredAt: '2026-12-15T10:05:00.000Z' },
  { sku: 'CF-1044', kind: 'issue', quantity: -5, reason: 'Counter sale (ticket 4790)', occurredAt: '2026-12-12T14:15:00.000Z' },
  { sku: 'CF-1088', kind: 'adjustment', quantity: -3, reason: 'Cycle count — missing washer packs written off', occurredAt: '2026-12-14T16:40:00.000Z' },
  { sku: 'HT-2100', kind: 'issue', quantity: -2, reason: 'Counter sale — Hartley Builders', occurredAt: '2026-12-09T12:30:00.000Z' },
  { sku: 'HT-2145', kind: 'issue', quantity: -4, reason: 'Counter sale (ticket 4802)', occurredAt: '2026-12-13T09:50:00.000Z' },
  { sku: 'HT-2202', kind: 'issue', quantity: -1, reason: 'Counter sale — retired contractor', occurredAt: '2026-12-16T16:20:00.000Z' },
  { sku: 'HT-2260', kind: 'issue', quantity: -1, reason: 'Rental fleet — damaged unit replaced', occurredAt: '2026-12-10T15:05:00.000Z' },
  { sku: 'HT-2310', kind: 'issue', quantity: -12, reason: 'Counter sale — volunteer workday', occurredAt: '2026-12-18T12:10:00.000Z' },
  { sku: 'HT-2990', kind: 'adjustment', quantity: -1, reason: 'Discontinued — damaged display stock written off', occurredAt: '2026-12-09T17:00:00.000Z' },
  { sku: 'CE-3001', kind: 'issue', quantity: -4, reason: 'Contractor pickup — Bright Lantern Electric', occurredAt: '2026-12-11T13:55:00.000Z' },
  { sku: 'CE-3027', kind: 'issue', quantity: -2, reason: 'Counter sale — basement remodel', occurredAt: '2026-12-17T09:05:00.000Z' },
  { sku: 'CE-3055', kind: 'issue', quantity: -6, reason: 'Counter sale — holiday string-light installs', occurredAt: '2026-12-15T16:00:00.000Z' },
  { sku: 'CE-3101', kind: 'adjustment', quantity: 1, reason: 'Cycle count — one unit found in the returns bin', occurredAt: '2026-12-13T17:20:00.000Z' },
  { sku: 'SF-4005', kind: 'issue', quantity: -10, reason: 'Will-call pickup — City Park crew', occurredAt: '2026-12-16T08:50:00.000Z' },
  { sku: 'SF-4020', kind: 'issue', quantity: -3, reason: 'Counter sale — shop class', occurredAt: '2026-12-10T11:35:00.000Z' },
  { sku: 'SF-4088', kind: 'receipt', quantity: 20, reason: 'Opening stock — safety cabinet count', occurredAt: '2026-12-07T10:15:00.000Z' },
  { sku: 'SF-4120', kind: 'issue', quantity: -2, reason: 'Counter sale — roofing job', occurredAt: '2026-12-12T13:05:00.000Z' },
  { sku: 'PL-5002', kind: 'issue', quantity: -6, reason: 'Will-call pickup — Alder plumbing subcontractor', occurredAt: '2026-12-13T10:25:00.000Z' },
  { sku: 'PL-5050', kind: 'issue', quantity: -9, reason: 'Counter sale — bathroom refresh', occurredAt: '2026-12-16T14:35:00.000Z' },
  { sku: 'PL-5090', kind: 'issue', quantity: -4, reason: 'Counter sale (ticket 4797)', occurredAt: '2026-12-14T11:15:00.000Z' },
  { sku: 'OT-6001', kind: 'issue', quantity: -2, reason: 'Shop use — paint bay', occurredAt: '2026-12-11T10:45:00.000Z' }
];

const VOLT_SUPPLIERS = [
  { name: 'Meridian Wire & Cable', contactEmail: 'orders@meridianwire.example', leadTimeDays: 5, rating: 4.7, active: true, notes: 'Cut lengths to order. 48-hour will-call.' },
  { name: 'BrightPath Lighting Co.', contactEmail: 'accounts@brightpathlighting.example', leadTimeDays: 8, rating: 4.1, active: true, notes: 'Freight included on orders over $900. Rep: Priya N.' },
  { name: 'Keystone Conduit & Fittings', contactEmail: 'sales@keystoneconduit.example', leadTimeDays: 4, rating: 4.5, active: true, notes: 'Pallet pricing on strut and EMT. Delivery Tuesdays.' },
  { name: 'Redline Tools & Test', contactEmail: 'orders@redlinetest.example', leadTimeDays: 10, rating: 3.8, active: true, notes: 'Test equipment ships from Reno; allow an extra 2 days.' },
  { name: 'Sentinel PPE Group', contactEmail: 'team@sentinelppe.example', leadTimeDays: 6, rating: 4.3, active: true, notes: 'Arc-rated sizing runs large — size up on FR shirts.' },
  { name: 'Apex Surplus Supply', contactEmail: 'clearance@apexsurplus.example', leadTimeDays: 14, rating: 2.6, active: false, notes: 'Inactive — lot quality has been unpredictable.' }
];

const VOLT_PRODUCTS = [
  // Wire & cable — Meridian
  { sku: 'VS-EW-1202', name: 'THHN Copper 12 AWG — 500 ft Spool (Black)', category: 'electrical', unitCost: 96.50, unitPrice: 149.00, reorderPoint: 4, stockOnHand: 9, active: true, supplier: 'Meridian Wire & Cable', binCode: 'W1-01', abcClass: 'A' },
  { sku: 'VS-EW-1210', name: 'THHN Copper 10 AWG — 500 ft Spool (Red)', category: 'electrical', unitCost: 142.00, unitPrice: 219.00, reorderPoint: 3, stockOnHand: 2, active: true, supplier: 'Meridian Wire & Cable', binCode: 'W1-02', abcClass: 'A' },
  // Conduit & fittings — Keystone
  { sku: 'VS-EM-4401', name: 'EMT Conduit 3/4 in. × 10 ft', category: 'electrical', unitCost: 7.80, unitPrice: 13.50, reorderPoint: 20, stockOnHand: 34, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'W1-05', abcClass: 'A' },
  { sku: 'VS-EM-4418', name: 'Steel Set-Screw Connector 3/4 in. (25 pk)', category: 'electrical', unitCost: 14.25, unitPrice: 24.99, reorderPoint: 6, stockOnHand: 5, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'W2-01', abcClass: 'B' },
  { sku: 'VS-EM-4430', name: 'Junction Box 4 in. Square — Drawn (10 pk)', category: 'electrical', unitCost: 18.90, unitPrice: 32.50, reorderPoint: 5, stockOnHand: 12, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'W2-03', abcClass: 'B' },
  { sku: 'VS-FT-9004', name: 'Cable Ties 8 in. — UV Black (100 pk)', category: 'electrical', unitCost: 5.20, unitPrice: 10.99, reorderPoint: 12, stockOnHand: 9, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'W3-01', abcClass: 'C' },
  { sku: 'VS-FT-9020', name: 'Strut Channel 1-5/8 in. × 10 ft', category: 'electrical', unitCost: 21.00, unitPrice: 36.00, reorderPoint: 10, stockOnHand: 22, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'W3-03', abcClass: 'C' },
  // Wiring devices
  { sku: 'VS-BR-5010', name: '20A Single Receptacle — Industrial Grade (10 pk)', category: 'electrical', unitCost: 19.40, unitPrice: 34.00, reorderPoint: 4, stockOnHand: 8, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'B1-02', abcClass: 'B' },
  { sku: 'VS-BR-5044', name: 'Weatherproof GFCI Cover — Vertical', category: 'electrical', unitCost: 6.90, unitPrice: 12.99, reorderPoint: 10, stockOnHand: 7, active: true, supplier: 'Keystone Conduit & Fittings', binCode: 'B1-05', abcClass: 'C' },
  // Lighting — BrightPath
  { sku: 'VS-LT-6120', name: 'LED High Bay 150W — 5000K', category: 'electrical', unitCost: 54.00, unitPrice: 94.00, reorderPoint: 6, stockOnHand: 11, active: true, supplier: 'BrightPath Lighting Co.', binCode: 'L1-01', abcClass: 'A' },
  { sku: 'VS-LT-6155', name: 'LED Shop Light 4 ft — Linkable (4 pk)', category: 'electrical', unitCost: 42.50, unitPrice: 74.99, reorderPoint: 4, stockOnHand: 3, active: true, supplier: 'BrightPath Lighting Co.', binCode: 'L1-04', abcClass: 'A' },
  { sku: 'VS-LT-6190', name: 'LED Temporary Work Light — 100W', category: 'electrical', unitCost: 36.00, unitPrice: 64.00, reorderPoint: 4, stockOnHand: 9, active: true, supplier: 'BrightPath Lighting Co.', binCode: 'L1-06', abcClass: 'B' },
  { sku: 'VS-LT-6001', name: 'T8 Fluorescent Tube — 4 ft (Case of 25)', category: 'electrical', unitCost: 28.00, unitPrice: 44.00, reorderPoint: 1, stockOnHand: 3, active: false, supplier: 'BrightPath Lighting Co.', binCode: 'L2-09', abcClass: 'C' },
  // Tools & test — Redline
  { sku: 'VS-DT-7001', name: 'Clamp Meter 600A AC/DC', category: 'tools', unitCost: 68.00, unitPrice: 119.00, reorderPoint: 3, stockOnHand: 1, active: true, supplier: 'Redline Tools & Test', binCode: 'T1-01', abcClass: 'A' },
  { sku: 'VS-DT-7044', name: 'Non-Contact Voltage Tester 1000V', category: 'tools', unitCost: 21.50, unitPrice: 38.99, reorderPoint: 5, stockOnHand: 14, active: true, supplier: 'Redline Tools & Test', binCode: 'T1-03', abcClass: 'B' },
  { sku: 'VS-DT-7080', name: 'Insulated Screwdriver Set — 7 pc', category: 'tools', unitCost: 17.20, unitPrice: 32.00, reorderPoint: 5, stockOnHand: 6, active: true, supplier: 'Redline Tools & Test', binCode: 'T1-05', abcClass: 'B' },
  { sku: 'VS-DT-7125', name: 'Digital Multimeter — True RMS', category: 'tools', unitCost: 59.00, unitPrice: 104.00, reorderPoint: 3, stockOnHand: 4, active: true, supplier: 'Redline Tools & Test', binCode: 'T1-08', abcClass: 'A' },
  { sku: 'VS-SP-1400', name: 'Cordless Hydraulic Crimper — 12T', category: 'tools', unitCost: 585.00, unitPrice: 899.00, reorderPoint: 1, stockOnHand: 2, active: true, supplier: 'Redline Tools & Test', binCode: 'S1-01', abcClass: 'B' },
  // PPE — Sentinel
  { sku: 'VS-PPE-8010', name: 'Arc-Rated FR Long Sleeve Shirt — Large', category: 'safety', unitCost: 78.00, unitPrice: 129.00, reorderPoint: 4, stockOnHand: 6, active: true, supplier: 'Sentinel PPE Group', binCode: 'P1-01', abcClass: 'B' },
  { sku: 'VS-PPE-8015', name: 'Arc-Rated FR Long Sleeve Shirt — XL', category: 'safety', unitCost: 78.00, unitPrice: 129.00, reorderPoint: 4, stockOnHand: 2, active: true, supplier: 'Sentinel PPE Group', binCode: 'P1-02', abcClass: 'B' },
  { sku: 'VS-PPE-8040', name: 'Cut-Resistant Gloves — Level A4 (12 pr)', category: 'safety', unitCost: 34.00, unitPrice: 58.00, reorderPoint: 5, stockOnHand: 13, active: true, supplier: 'Sentinel PPE Group', binCode: 'P1-05', abcClass: 'A' },
  { sku: 'VS-PPE-8077', name: 'Hard Hat — Type II Class E (Vented)', category: 'safety', unitCost: 22.50, unitPrice: 39.00, reorderPoint: 6, stockOnHand: 15, active: true, supplier: 'Sentinel PPE Group', binCode: 'P1-08', abcClass: 'C' },
  { sku: 'VS-PPE-8090', name: 'Safety Glasses — Clear Anti-Fog (12 pk)', category: 'safety', unitCost: 28.00, unitPrice: 49.00, reorderPoint: 4, stockOnHand: 10, active: true, supplier: 'Sentinel PPE Group', binCode: 'P2-01', abcClass: 'B' }
];

const VOLT_POS = [
  {
    reference: 'PO-2026-0312', supplier: 'Redline Tools & Test', status: 'received',
    expectedAt: '2026-12-08T12:00:00.000Z', notes: 'Test kit replenishment. Invoices matched against packing list.',
    lines: [
      { sku: 'VS-DT-7044', quantity: 10, unitCost: 21.50, receivedQuantity: 10 },
      { sku: 'VS-DT-7080', quantity: 8, unitCost: 17.20, receivedQuantity: 8 }
    ]
  },
  {
    reference: 'PO-2026-0316', supplier: 'Keystone Conduit & Fittings', status: 'received',
    expectedAt: '2026-12-12T12:00:00.000Z', notes: 'Pallet delivery — forklift booked for 2pm.',
    lines: [
      { sku: 'VS-EM-4401', quantity: 20, unitCost: 7.80, receivedQuantity: 20 },
      { sku: 'VS-EM-4418', quantity: 15, unitCost: 14.25, receivedQuantity: 15 }
    ]
  },
  {
    reference: 'PO-2026-0318', supplier: 'BrightPath Lighting Co.', status: 'cancelled',
    expectedAt: '2026-12-16T12:00:00.000Z', notes: 'Cancelled after tariff repricing — will reissue in January.',
    lines: [
      { sku: 'VS-LT-6190', quantity: 6, unitCost: 36.00, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0321', supplier: 'Meridian Wire & Cable', status: 'partial',
    expectedAt: '2026-12-18T12:00:00.000Z', notes: '10 AWG red is backordered — split shipment agreed with the rep.',
    lines: [
      { sku: 'VS-EW-1202', quantity: 5, unitCost: 96.50, receivedQuantity: 5 },
      { sku: 'VS-EW-1210', quantity: 6, unitCost: 142.00, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0324', supplier: 'BrightPath Lighting Co.', status: 'sent',
    expectedAt: '2026-12-23T12:00:00.000Z', notes: 'Shop-light promo ends 31 Dec — confirm ship date.',
    lines: [
      { sku: 'VS-LT-6155', quantity: 12, unitCost: 42.50, receivedQuantity: 0 },
      { sku: 'VS-LT-6120', quantity: 10, unitCost: 54.00, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0325', supplier: 'Sentinel PPE Group', status: 'draft',
    expectedAt: '2026-12-29T12:00:00.000Z', notes: 'Confirm size split with the substation crew before sending.',
    lines: [
      { sku: 'VS-PPE-8015', quantity: 12, unitCost: 78.00, receivedQuantity: 0 },
      { sku: 'VS-PPE-8090', quantity: 8, unitCost: 28.00, receivedQuantity: 0 }
    ]
  },
  {
    reference: 'PO-2026-0326', supplier: 'Keystone Conduit & Fittings', status: 'sent',
    expectedAt: '2026-12-24T12:00:00.000Z', notes: 'Regular Tuesday run — add cable ties if the shelf is still thin.',
    lines: [
      { sku: 'VS-FT-9004', quantity: 30, unitCost: 5.20, receivedQuantity: 0 },
      { sku: 'VS-EM-4418', quantity: 12, unitCost: 14.25, receivedQuantity: 0 }
    ]
  }
];

const VOLT_MOVEMENTS = [
  { sku: 'VS-DT-7044', kind: 'receipt', quantity: 10, reason: 'PO-2026-0312 · goods received and checked', occurredAt: '2026-12-08T11:05:00.000Z' },
  { sku: 'VS-DT-7080', kind: 'receipt', quantity: 8, reason: 'PO-2026-0312 · goods received and checked', occurredAt: '2026-12-08T11:08:00.000Z' },
  { sku: 'VS-EM-4401', kind: 'receipt', quantity: 20, reason: 'PO-2026-0316 · pallet received', occurredAt: '2026-12-12T14:30:00.000Z' },
  { sku: 'VS-EM-4418', kind: 'receipt', quantity: 15, reason: 'PO-2026-0316 · pallet received', occurredAt: '2026-12-12T14:35:00.000Z' },
  { sku: 'VS-EW-1202', kind: 'receipt', quantity: 5, reason: 'PO-2026-0321 · partial delivery, red wire still backordered', occurredAt: '2026-12-18T09:15:00.000Z' },
  { sku: 'VS-EW-1202', kind: 'issue', quantity: -3, reason: 'Contractor pickup — Rivera Electric job #2214', occurredAt: '2026-12-18T15:40:00.000Z' },
  { sku: 'VS-EW-1210', kind: 'issue', quantity: -1, reason: 'Will-call — Northside Electric', occurredAt: '2026-12-15T10:20:00.000Z' },
  { sku: 'VS-EW-1210', kind: 'receipt', quantity: 4, reason: 'Leftover spool returned from the Eastside job', occurredAt: '2026-12-05T10:10:00.000Z' },
  { sku: 'VS-EM-4401', kind: 'issue', quantity: -8, reason: 'Delivery — Meridian Mechanical rough-in', occurredAt: '2026-12-16T07:55:00.000Z' },
  { sku: 'VS-EM-4418', kind: 'issue', quantity: -4, reason: 'Delivery — Meridian Mechanical rough-in', occurredAt: '2026-12-16T07:58:00.000Z' },
  { sku: 'VS-EM-4430', kind: 'issue', quantity: -3, reason: 'Counter sale — Renner Electric', occurredAt: '2026-12-11T12:10:00.000Z' },
  { sku: 'VS-BR-5010', kind: 'issue', quantity: -2, reason: 'Will-call — facilities team, Harbor Lofts', occurredAt: '2026-12-10T14:30:00.000Z' },
  { sku: 'VS-BR-5044', kind: 'issue', quantity: -3, reason: 'Contractor pickup — weatherproofing job', occurredAt: '2026-12-14T09:20:00.000Z' },
  { sku: 'VS-LT-6120', kind: 'issue', quantity: -4, reason: 'Project shipment — Arrow Warehousing', occurredAt: '2026-12-15T11:45:00.000Z' },
  { sku: 'VS-LT-6155', kind: 'issue', quantity: -5, reason: 'Counter sale — workshop upgrade', occurredAt: '2026-12-17T13:15:00.000Z' },
  { sku: 'VS-LT-6190', kind: 'return', quantity: 1, reason: 'Customer return — unopened box restocked', occurredAt: '2026-12-12T16:05:00.000Z' },
  { sku: 'VS-LT-6001', kind: 'adjustment', quantity: -1, reason: 'Discontinued — broken tube written off', occurredAt: '2026-12-08T16:00:00.000Z' },
  { sku: 'VS-DT-7001', kind: 'issue', quantity: -1, reason: 'Counter sale — Rodriguez HVAC', occurredAt: '2026-12-18T10:10:00.000Z' },
  { sku: 'VS-DT-7044', kind: 'issue', quantity: -2, reason: 'Contractor pickup — Volt field crew', occurredAt: '2026-12-11T09:40:00.000Z' },
  { sku: 'VS-DT-7125', kind: 'adjustment', quantity: -1, reason: 'Cycle count — damaged display unit written off', occurredAt: '2026-12-13T15:25:00.000Z' },
  { sku: 'VS-SP-1400', kind: 'adjustment', quantity: 1, reason: 'Cycle count — found in service cage', occurredAt: '2026-12-09T17:10:00.000Z' },
  { sku: 'VS-PPE-8010', kind: 'issue', quantity: -2, reason: 'Will-call — substation crew', occurredAt: '2026-12-16T08:15:00.000Z' },
  { sku: 'VS-PPE-8015', kind: 'issue', quantity: -3, reason: 'Will-call — substation crew', occurredAt: '2026-12-17T08:15:00.000Z' },
  { sku: 'VS-PPE-8040', kind: 'issue', quantity: -6, reason: 'Delivery — Northline Construction', occurredAt: '2026-12-15T13:30:00.000Z' },
  { sku: 'VS-PPE-8077', kind: 'issue', quantity: -4, reason: 'Will-call — Northline Construction', occurredAt: '2026-12-10T10:25:00.000Z' },
  { sku: 'VS-PPE-8090', kind: 'issue', quantity: -2, reason: 'Counter sale — safety orientation', occurredAt: '2026-12-12T09:55:00.000Z' },
  { sku: 'VS-FT-9004', kind: 'issue', quantity: -8, reason: 'Delivery — cellular cabinet install', occurredAt: '2026-12-14T16:10:00.000Z' },
  { sku: 'VS-FT-9020', kind: 'issue', quantity: -3, reason: 'Delivery — Arrow Warehousing', occurredAt: '2026-12-11T15:05:00.000Z' }
];

const SEEDS = {
  cedar: { suppliers: CEDAR_SUPPLIERS, products: CEDAR_PRODUCTS, purchaseOrders: CEDAR_POS, movements: CEDAR_MOVEMENTS },
  volt: { suppliers: VOLT_SUPPLIERS, products: VOLT_PRODUCTS, purchaseOrders: VOLT_POS, movements: VOLT_MOVEMENTS }
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

// Optional dedicated-IP header for local dev (see header comment). Forward it on
// data-plane calls too: the default throttle bucket is keyed by client IP, and
// five showcase apps on localhost otherwise share one bucket.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seedFetch = async (input, init = {}) => {
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers(init.headers || {});
    if (XFF) headers.set('X-Forwarded-For', XFF);
    const res = await fetch(input, { ...init, headers });
    if (res.status !== 429 || attempt >= 6) return res;
    // The tenant throttle is a sliding-window bucket (100 req/min/user by
    // default). A fresh seed legitimately exceeds it, so wait out the window
    // reported by the response and continue.
    const resetHeader = res.headers.get('x-ratelimit-reset-tenant') || res.headers.get('x-ratelimit-reset');
    const waitMs = Math.min(Math.max(Number(resetHeader || 5) * 1000 + 400, 1200), 65000);
    console.log(`  … rate limited (429), waiting ${Math.ceil(waitMs / 1000)}s for the window to reset`);
    await sleep(waitMs);
  }
};

async function login(email) {
  const res = await seedFetch(`${INSTANCE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`login failed for ${email}: HTTP ${res.status} ${body.message || ''}${res.status === 429 ? ' — throttle window active; retry shortly or set SEED_FORWARDED_FOR' : ''}`);
  }
  return body.access_token;
}

async function queryAll(client, entity, limit = 1000) {
  const res = await client.request('POST', `/api/v1/dynamic/${entity}/query`, { limit });
  return res.data ?? res.items ?? [];
}

async function activeSchema(token) {
  const res = await fetch(`${INSTANCE}/api/v1/schemas`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`GET /schemas failed: HTTP ${res.status}`);
  const list = await res.json();
  return (Array.isArray(list) ? list : list.items || list.data || []).find((s) => s.status === 'ACTIVE' || s.isActive) || null;
}

function productPayload(raw, supportsV2) {
  const p = {
    sku: raw.sku, name: raw.name, category: raw.category,
    unitCost: raw.unitCost, unitPrice: raw.unitPrice,
    reorderPoint: raw.reorderPoint, stockOnHand: raw.stockOnHand, active: raw.active
  };
  if (supportsV2) {
    p.binCode = raw.binCode;
    p.abcClass = raw.abcClass;
  }
  return p;
}

async function seedTenant(tenantKey) {
  const data = SEEDS[tenantKey];
  const tenantCfg = config.tenants.find((t) => t.key === tenantKey);
  if (!data || !tenantCfg) throw new Error(`unknown tenant: ${tenantKey}`);

  const token = await login(tenantCfg.email);
  // The tenant throttle is 100 req/min; fresh seeds legitimately hit 429 and
  // seedFetch waits out the window (up to ~65s per retry). The client's default
  // 30s timeout would abort during that wait, so allow a longer per-call budget.
  const client = new FlxblClient({
    instanceUrl: INSTANCE,
    accessToken: token,
    fetch: seedFetch,
    timeoutMs: Number(process.env.STOCKROOM_SEED_TIMEOUT_MS || 300000),
  });
  const meRes = await fetch(`${INSTANCE}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  const me = await meRes.json();
  const schema = await activeSchema(token);
  const productEntity = schema?.entities?.find?.((e) => e.name === 'Product');
  const hasField = (name) => (productEntity?.fields || []).some((f) => f.name === name);
  const supportsV2 = hasField('binCode') && hasField('abcClass');

  const counts = { suppliers: 0, products: 0, edges: 0, orders: 0, orderEdges: 0, movements: 0, backfilled: 0 };

  // 1 ── Suppliers (match by name)
  const existingSuppliers = await queryAll(client, 'Supplier');
  const supplierByName = new Map(existingSuppliers.map((s) => [s.name, s]));
  for (const s of data.suppliers) {
    if (supplierByName.has(s.name)) continue;
    const created = await client.request('POST', '/api/v1/dynamic/Supplier', s);
    supplierByName.set(s.name, created);
    counts.suppliers++;
    if (verbose) console.log(`  + supplier ${s.name}`);
  }

  // 2 ── Products (match by sku) + SUPPLIES edges
  const existingProducts = await queryAll(client, 'Product');
  const productBySku = new Map(existingProducts.map((p) => [p.sku, p]));
  for (const p of data.products) {
    const payload = productPayload(p, supportsV2);
    let node = productBySku.get(p.sku);
    if (!node) {
      node = await client.request('POST', '/api/v1/dynamic/Product', payload);
      productBySku.set(p.sku, node);
      counts.products++;
      if (verbose) console.log(`  + product ${p.sku}`);
    } else if (supportsV2 && (node.binCode == null || node.binCode === '' || node.abcClass == null)) {
      // Backfill the v2 fields on a product created before the migration.
      // Note: after a migration, an added STRING field reads back as '' while
      // an added ENUM reads back as null/undefined — treat both as missing.
      const patch = {};
      if (node.binCode == null || node.binCode === '') patch.binCode = p.binCode;
      if (node.abcClass == null) patch.abcClass = p.abcClass;
      if (Object.keys(patch).length) {
        node = await client.request('PATCH', `/api/v1/dynamic/Product/${node.id}`, patch);
        productBySku.set(p.sku, node);
        counts.backfilled++;
        if (verbose) console.log(`  ~ backfilled v2 fields on ${p.sku}`);
      }
    }
  }

  // Map productId -> current supplier via SUPPLIES edges (only used to avoid duplicates)
  const suppliedBy = new Map();
  for (const s of supplierByName.values()) {
    const rels = await client.relationships('Supplier', s.id).list('SUPPLIES', { direction: 'out', limit: 500 });
    for (const item of rels.items) suppliedBy.set(item.id, s.name);
  }
  for (const p of data.products) {
    const node = productBySku.get(p.sku);
    if (!node) continue;
    if (!suppliedBy.has(node.id)) {
      const supplier = supplierByName.get(p.supplier);
      if (supplier) {
        await client.relationships('Supplier', supplier.id).create('SUPPLIES', node.id);
        suppliedBy.set(node.id, supplier.name);
        counts.edges++;
      }
    }
  }

  // 3 ── Purchase orders (match by reference) + edges
  const existingPos = await queryAll(client, 'PurchaseOrder');
  const poByRef = new Map(existingPos.map((po) => [po.reference, po]));
  for (const po of data.purchaseOrders) {
    let node = poByRef.get(po.reference);
    let isNew = false;
    if (!node) {
      node = await client.request('POST', '/api/v1/dynamic/PurchaseOrder', {
        reference: po.reference, status: po.status, expectedAt: po.expectedAt, notes: po.notes
      });
      poByRef.set(po.reference, node);
      isNew = true;
      counts.orders++;
      if (verbose) console.log(`  + PO ${po.reference}`);
    }
    // Supplier link (idempotent)
    if (isNew) {
      const supplier = supplierByName.get(po.supplier);
      if (!supplier) throw new Error(`unknown supplier ${po.supplier}`);
      await client.relationships('Supplier', supplier.id).create('HAS_PURCHASE_ORDER', node.id);
    }
    // ORDERS line edges — only add lines that do not exist yet.
    const existingLines = isNew
      ? { items: [] }
      : await client.relationships('PurchaseOrder', node.id).list('ORDERS', { direction: 'out', limit: 200 });
    const lineByProduct = new Map(existingLines.items.map((it) => [it.id, it]));
    for (const line of po.lines) {
      const product = productBySku.get(line.sku);
      if (!product) throw new Error(`unknown product ${line.sku}`);
      if (lineByProduct.has(product.id)) continue;
      await client.relationships('PurchaseOrder', node.id).create('ORDERS', product.id, {
        quantity: line.quantity, unitCost: line.unitCost, receivedQuantity: line.receivedQuantity
      });
      counts.orderEdges++;
    }
  }

  // 4 ── Movements (match by signature inside the product's HAS_MOVEMENT list)
  const seenMovements = new Map(); // productId -> Set(signature)
  for (const p of data.products) {
    const node = productBySku.get(p.sku);
    if (!node) continue;
    const rels = await client.relationships('Product', node.id).list('HAS_MOVEMENT', { direction: 'out', limit: 500 });
    seenMovements.set(node.id, new Set(rels.items.map((m) => `${m.kind}|${m.quantity}|${m.occurredAt}|${m.reason}`)));
  }
  for (const m of data.movements) {
    const product = productBySku.get(m.sku);
    if (!product) throw new Error(`movement references unknown product ${m.sku}`);
    const signature = `${m.kind}|${m.quantity}|${m.occurredAt}|${m.reason}`;
    const seen = seenMovements.get(product.id);
    if (seen.has(signature)) continue;
    const node = await client.request('POST', '/api/v1/dynamic/Movement', {
      kind: m.kind, quantity: m.quantity, reason: m.reason, occurredAt: m.occurredAt
    });
    await client.relationships('Product', product.id).create('HAS_MOVEMENT', node.id);
    seen.add(signature);
    counts.movements++;
  }

  const activeProducts = data.products.filter((p) => p.active);
  const low = activeProducts.filter((p) => p.stockOnHand <= p.reorderPoint);
  const stockValue = activeProducts.reduce((n, p) => n + p.stockOnHand * p.unitCost, 0);
  console.log(`✓ ${tenantKey} (${me.tenant?.name || tenantCfg.label}) · schema ${schema?.version || '?'}${supportsV2 ? ' (v2 fields)' : ' (v1 — v2 fields pending migration)'}`);
  console.log(`  created: ${counts.suppliers} suppliers, ${counts.products} products, ${counts.orders} POs, ${counts.orderEdges} PO lines, ${counts.movements} movements, ${counts.edges} SUPPLIES links${counts.backfilled ? `, ${counts.backfilled} v2 backfills` : ''}`);
  console.log(`  snapshot (seed definitions): ${activeProducts.length} active SKUs, ${low.length} low-stock, $${stockValue.toFixed(2)} stock value at cost`);
}

for (const key of onlyTenant ? [onlyTenant] : ['cedar', 'volt']) {
  await seedTenant(key);
}
console.log('Seed complete.');
