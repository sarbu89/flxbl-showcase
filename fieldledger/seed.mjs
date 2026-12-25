#!/usr/bin/env node
/**
 * FieldLedger seed — idempotent, per-tenant, distinct data for Apex Facilities
 * and Harbor Mechanical.
 *
 * Flow (schema evolution):
 *   1. node seed.mjs               # seeds v1 records (no slaHours / safetyRisk yet)
 *   2. flxbl schema migrate --file schema.v2.json --yes --json
 *   3. node seed.mjs --apply-v2    # backfills the v2 WorkOrder fields on seeded jobs
 *
 * The script uses the generated client's runtime base (`FlxblClient` from
 * @sarbu89/client) with each tenant's JWT so the payload is validated
 * against the live tenant schema. Existing records are matched on natural keys
 * (site name, asset serial, technician email, work-order title) so re-running
 * never duplicates data. No secrets are printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlxblClient } from '@sarbu89/client';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Live showcase provisioning writes its owner-only credential copies to a
// separate directory (phase8/qa/.showcase-seed-secrets/...) so the local-dev
// .secrets/ state is never overwritten. Defaults to the local-dev location.
const SECRETS_DIR = process.env.FIELDLEDGER_SECRETS_DIR || path.join(HERE, '.secrets');
const APPLY_V2 = process.argv.slice(2).includes('--apply-v2');
const now = Date.now();
const HOUR = 3600 * 1000;

/** Local datetime at a day offset from today, e.g. at(-1, 17) = yesterday 17:00. */
function at(dayOffset, hour = 17, minute = 0) {
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}
/** ISO timestamp a number of hours from now (may be negative). */
function inHours(hours) {
  return new Date(now + hours * HOUR).toISOString();
}
/** Fixed ISO datetime for install / warranty dates. */
function fixed(iso) {
  return new Date(`${iso}T12:00:00.000Z`).toISOString();
}

/* ================================================================== */
/* Seed definitions (v1 fields; v2 fields carried for the backfill)    */
/* ================================================================== */

const APEX = {
  key: 'apex',
  label: 'Apex Facilities',
  sites: [
    { key: 'apex-tower', name: 'Apex Tower', address: '1200 Harborview Plaza', city: 'Baltimore, MD', contactName: 'Renee Caldwell', contactPhone: '(410) 555-0142', siteType: 'office', serviceTier: 'vip' },
    { key: 'harbor-point', name: 'Harbor Point Retail Center', address: '880 Bayfront Avenue', city: 'Baltimore, MD', contactName: 'Devon Marsh', contactPhone: '(410) 555-0177', siteType: 'retail', serviceTier: 'priority' },
    { key: 'canton-cold', name: 'Canton Cold Storage', address: '3400 O’Donnell Street', city: 'Baltimore, MD', contactName: 'Priya Raman', contactPhone: '(410) 555-0193', siteType: 'industrial', serviceTier: 'priority' },
    { key: 'maplewood', name: 'Maplewood Residences', address: '45 Maplewood Court', city: 'Towson, MD', contactName: 'Gregory Hale', contactPhone: '(410) 555-0121', siteType: 'residential', serviceTier: 'standard' },
    { key: 'columbia-med', name: 'Columbia Medical Pavilion', address: '6100 Merriweather Drive', city: 'Columbia, MD', contactName: 'Alicia Torres', contactPhone: '(443) 555-0109', siteType: 'office', serviceTier: 'vip' },
    { key: 'glen-burnie', name: 'Glen Burnie Logistics Hub', address: '7700 Ritchie Highway', city: 'Glen Burnie, MD', contactName: 'Marcus Chen', contactPhone: '(410) 555-0165', siteType: 'industrial', serviceTier: 'standard' },
  ],
  assets: [
    { key: 'rtu1', site: 'apex-tower', name: 'Rooftop RTU-1', category: 'HVAC', serialNumber: 'APX-RTU-1101', installedAt: fixed('2021-04-12'), warrantyUntil: fixed('2027-04-12'), condition: 'fair', notes: 'Lobby roof, access via freight elevator. Isolate power at panel B before opening the service panel.' },
    { key: 'chiller1', site: 'apex-tower', name: 'Machine Room Chiller', category: 'HVAC', serialNumber: 'APX-CHL-2208', installedAt: fixed('2019-09-03'), warrantyUntil: fixed('2026-09-03'), condition: 'good', notes: 'Water-cooled chiller in the B2 machine room. Log head pressure on every visit.' },
    { key: 'gen1', site: 'apex-tower', name: 'Emergency Generator 400 kW', category: 'electrical', serialNumber: 'APX-GEN-4001', installedAt: fixed('2022-01-20'), warrantyUntil: fixed('2028-01-20'), condition: 'good', notes: 'Diesel day tank on the loading dock. Fuel polishing vendor to be coordinated with building security.' },
    { key: 'ef3', site: 'harbor-point', name: 'Food Court Exhaust Fan EF-3', category: 'HVAC', serialNumber: 'HPR-EF-3032', installedAt: fixed('2020-06-15'), warrantyUntil: fixed('2026-06-15'), condition: 'fair', notes: 'Roof-mounted. Lock out the rooftop disconnect; unit is interlocked with the kitchen hood suppression system.' },
    { key: 'dockdoor', site: 'harbor-point', name: 'Loading Dock Roll-Up Door', category: 'electrical', serialNumber: 'HPR-DR-1187', installedAt: fixed('2018-03-21'), warrantyUntil: fixed('2026-03-21'), condition: 'poor', notes: 'Motor intermittently trips at full travel. Dock is currently out of service.' },
    { key: 'firepanel', site: 'harbor-point', name: 'Fire Alarm Control Panel', category: 'fire_safety', serialNumber: 'HPR-FACP-0912', installedAt: fixed('2022-11-05'), warrantyUntil: fixed('2027-11-05'), condition: 'good', notes: 'Located in the management office. Coordinate silent test windows with the building engineer.' },
    { key: 'compressor', site: 'canton-cold', name: 'Ammonia Compressor C-1', category: 'HVAC', serialNumber: 'CCS-AMP-5540', installedAt: fixed('2017-08-30'), warrantyUntil: fixed('2026-08-30'), condition: 'critical', notes: 'Bearing noise reported on night shift. Monitor oil pressure hourly until the bearing is replaced.' },
    { key: 'glycolpump', site: 'canton-cold', name: 'Backup Glycol Pump P-2', category: 'plumbing', serialNumber: 'CCS-GLY-7712', installedAt: fixed('2021-02-18'), warrantyUntil: fixed('2027-02-18'), condition: 'fair', notes: 'Duty pump is P-1. P-2 is the standby; it can be isolated without affecting the cold store.' },
    { key: 'doorheater', site: 'canton-cold', name: 'Cold Room Door Heater', category: 'electrical', serialNumber: 'CCS-DH-3087', installedAt: fixed('2023-01-09'), warrantyUntil: fixed('2028-01-09'), condition: 'good', notes: '240 V door-frame heater. Replacement element stock is kept in the site spares cage.' },
    { key: 'boiler', site: 'maplewood', name: 'Boiler B-2', category: 'plumbing', serialNumber: 'MWR-BLR-1204', installedAt: fixed('2016-10-01'), warrantyUntil: fixed('2026-10-01'), condition: 'poor', notes: 'Basement plant room. Building management reports uneven heat on floors 2–4.' },
    { key: 'mau', site: 'maplewood', name: 'Corridor Make-Up Air Unit', category: 'HVAC', serialNumber: 'MWR-MAU-3188', installedAt: fixed('2020-05-14'), warrantyUntil: fixed('2026-05-14'), condition: 'fair', notes: 'Roof access through the stairwell; filters use 20×20×2 pre-filters and bag filters.' },
    { key: 'ahu4', site: 'columbia-med', name: 'Surgical Suite Air Handler AHU-4', category: 'HVAC', serialNumber: 'CMP-AHU-4401', installedAt: fixed('2022-07-19'), warrantyUntil: fixed('2028-07-19'), condition: 'good', notes: 'Certified quarterly for surgical suite pressure cascades. Coordinate a 07:00 start with facilities.' },
    { key: 'isopanel', site: 'columbia-med', name: 'Isolation Panel X-ray', category: 'electrical', serialNumber: 'CMP-ISO-5120', installedAt: fixed('2023-03-08'), warrantyUntil: fixed('2028-03-08'), condition: 'good', notes: 'Radiology corridor panel. Update the inspection tag after every test.' },
    { key: 'leveler', site: 'glen-burnie', name: 'Dock Leveler 3', category: 'other', serialNumber: 'GBL-DL-2203', installedAt: fixed('2019-12-02'), warrantyUntil: fixed('2026-12-02'), condition: 'fair', notes: 'Hydraulic leveler at door 3. Hydraulic fluid is pooling under the pit.' },
    { key: 'yardlight', site: 'glen-burnie', name: 'Yard Light Circuit 2', category: 'electrical', serialNumber: 'GBL-YL-1902', installedAt: fixed('2018-07-23'), warrantyUntil: fixed('2026-07-23'), condition: 'poor', notes: 'Five pole lights on circuit 2 are dark. Contactor and photocell are in the exterior electrical cabinet.' },
  ],
  technicians: [
    { key: 'ellery', name: 'Marcus Ellery', role: 'lead', phone: '(410) 555-0201', email: 'marcus.ellery@apex-facilities.example', active: true },
    { key: 'boone', name: 'Tasha Boone', role: 'technician', phone: '(410) 555-0202', email: 'tasha.boone@apex-facilities.example', active: true },
    { key: 'petrov', name: 'Ivan Petrov', role: 'technician', phone: '(410) 555-0203', email: 'ivan.petrov@apex-facilities.example', active: true },
    { key: 'okafor', name: 'Renee Okafor', role: 'technician', phone: '(410) 555-0204', email: 'renee.okafor@apex-facilities.example', active: true },
    { key: 'lam', name: 'Curtis Lam', role: 'contractor', phone: '(410) 555-0205', email: 'curtis.lam@apex-facilities.example', active: true },
    { key: 'freeman', name: 'Nadia Freeman', role: 'technician', phone: '(410) 555-0206', email: 'nadia.freeman@apex-facilities.example', active: false },
  ],
  workOrders: [
    {
      key: 'rtu-short-cycle', asset: 'rtu1', title: 'RTU-1 short-cycling on heating call',
      description: 'Unit fires then drops out after roughly 90 seconds. The lobby has been cold since 06:30. Check the flame sensor, pressure switch and thermostat staging before replacing any parts.',
      priority: 'urgent', status: 'open', dueAt: at(-1, 17), estimatedHours: 3.5,
      slaHours: 4, safetyRisk: 'medium', assign: { tech: 'ellery', shift: 'day', plannedHours: 4 },
    },
    {
      key: 'gen-load-bank', asset: 'gen1', title: 'Generator monthly load-bank test',
      description: 'Run the 400 kW generator under the load bank for 30 minutes and record voltage, frequency and exhaust temperature. Top up coolant if it sits below the cold line.',
      priority: 'medium', status: 'scheduled', dueAt: at(2, 9), estimatedHours: 1.5,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'boone', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'chiller-coil-clean', asset: 'chiller1', title: 'Chiller condenser coil cleaning',
      description: 'Quarterly condenser coil clean on the machine-room chiller. Photograph the coil before and after, then log head pressure at start-up.',
      priority: 'low', status: 'open', dueAt: at(9, 17), estimatedHours: 2,
      slaHours: 48, safetyRisk: 'low', assign: null,
    },
    {
      key: 'ef3-belt', asset: 'ef3', title: 'Food court exhaust fan belt replacement',
      description: 'EF-3 squeals at start-up and belt tension is below spec. Replace the belt, check pulley alignment and confirm amp draw after 15 minutes of run time.',
      priority: 'high', status: 'in_progress', dueAt: inHours(6), estimatedHours: 2.5,
      slaHours: 8, safetyRisk: 'medium', assign: { tech: 'petrov', shift: 'day', plannedHours: 3 },
    },
    {
      key: 'dock-door-motor', asset: 'dockdoor', title: 'Dock door motor tripping at full travel',
      description: 'Motor draws over-current and trips when the roll-up door reaches the top limit. The dock is flagged out of service. Replace the limit switch and inspect the chain drive.',
      priority: 'urgent', status: 'on_hold', dueAt: at(-2, 17), estimatedHours: 4,
      slaHours: 4, safetyRisk: 'high', assign: { tech: 'lam', shift: 'on_call', plannedHours: 4 },
    },
    {
      key: 'fire-panel-cert', asset: 'firepanel', title: 'Annual fire panel certification',
      description: 'Annual functional test and certification of the addressable fire alarm control panel. Coordinate a silent test window with the building engineer before 10:00.',
      priority: 'medium', status: 'scheduled', dueAt: at(5, 10), estimatedHours: 3,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'boone', shift: 'day', plannedHours: 3 },
    },
    {
      key: 'ammonia-bearing', asset: 'compressor', title: 'Ammonia compressor C-1 bearing inspection',
      description: 'Night shift reported rhythmic bearing noise and rising oil temperature. Take vibration readings, pull an oil sample and inspect the outboard bearing housing.',
      priority: 'urgent', status: 'in_progress', dueAt: inHours(-4), estimatedHours: 6,
      slaHours: 4, safetyRisk: 'high', assign: { tech: 'ellery', shift: 'night', plannedHours: 6 },
    },
    {
      key: 'glycol-seal', asset: 'glycolpump', title: 'Glycol pump P-2 seal replacement',
      description: 'Slow drip from the mechanical seal on the backup glycol pump. Replace the seal kit and run a 20-minute circulation test before handing back to the site.',
      priority: 'medium', status: 'open', dueAt: at(4, 17), estimatedHours: 2,
      slaHours: 24, safetyRisk: 'medium', assign: null,
    },
    {
      key: 'cold-door-heater', asset: 'doorheater', title: 'Cold room door heater element replacement',
      description: 'Door heater has failed and frost is forming along the frame of the cold-room door. Replace the 240 V element and verify the door seal.',
      priority: 'low', status: 'completed', dueAt: at(-3, 15), completedAt: at(-3, 10), estimatedHours: 1,
      slaHours: 48, safetyRisk: 'low', assign: { tech: 'okafor', shift: 'day', plannedHours: 1 },
    },
    {
      key: 'boiler-tuneup', asset: 'boiler', title: 'Boiler B-2 annual tune-up',
      description: 'Annual combustion check and tune-up on boiler B-2. Residents report uneven heat on floors 2–4; check the circulator and expansion tank while on site.',
      priority: 'high', status: 'open', dueAt: at(1, 17), estimatedHours: 3,
      slaHours: 8, safetyRisk: 'medium', assign: { tech: 'petrov', shift: 'day', plannedHours: 3 },
    },
    {
      key: 'mau-filters', asset: 'mau', title: 'Make-up air unit filter change',
      description: 'Replace the pre-filters and bag filters on the corridor make-up air unit. Record differential pressure before and after the change.',
      priority: 'low', status: 'completed', dueAt: at(-5, 17), completedAt: at(-5, 14), estimatedHours: 1,
      slaHours: 48, safetyRisk: 'low', assign: { tech: 'boone', shift: 'day', plannedHours: 1 },
    },
    {
      key: 'ahu-cert', asset: 'ahu4', title: 'Surgical AHU-4 quarterly certification',
      description: 'Quarterly airflow and pressure certification for surgical suite AHU-4. Coordinate a 07:00 start with facilities so the suite is back in service before the first case.',
      priority: 'high', status: 'scheduled', dueAt: at(3, 9), estimatedHours: 4,
      slaHours: 8, safetyRisk: 'high', assign: { tech: 'ellery', shift: 'day', plannedHours: 4 },
    },
    {
      key: 'iso-panel', asset: 'isopanel', title: 'Isolation panel preventive inspection',
      description: 'Inspect the X-ray isolation panel for proper grounding, insulation resistance and labelling. Update the inspection tag in the radiology corridor.',
      priority: 'medium', status: 'completed', dueAt: at(-1, 17), completedAt: at(-2, 16), estimatedHours: 2,
      slaHours: 24, safetyRisk: 'medium', assign: { tech: 'okafor', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'dock-leveler-leak', asset: 'leveler', title: 'Dock leveler 3 hydraulic leak',
      description: 'Hydraulic fluid is pooling under dock leveler 3. Inspect the cylinder seals and hoses, top up fluid and test through ten full cycles.',
      priority: 'high', status: 'open', dueAt: inHours(12), estimatedHours: 2.5,
      slaHours: 8, safetyRisk: 'medium', assign: null,
    },
    {
      key: 'yard-light-fault', asset: 'yardlight', title: 'Yard light circuit 2 fault finding',
      description: 'Five pole lights on circuit 2 are dark. Check the timer, contactor and breaker; replace any failed photocell or lamp head.',
      priority: 'medium', status: 'in_progress', dueAt: at(1, 17), estimatedHours: 3,
      slaHours: 24, safetyRisk: 'medium', assign: { tech: 'lam', shift: 'night', plannedHours: 3 },
    },
    {
      key: 'rtu-filters', asset: 'rtu1', title: 'RTU-1 filter and coil cleaning',
      description: 'Replace RTU-1 return-air filters and clean the evaporator coil. Note any fin damage and check condensate drain flow.',
      priority: 'low', status: 'completed', dueAt: at(-7, 17), completedAt: at(-7, 12, 30), estimatedHours: 1.5,
      slaHours: 48, safetyRisk: 'low', assign: { tech: 'boone', shift: 'day', plannedHours: 1.5 },
    },
    {
      key: 'gen-fuel-polish', asset: 'gen1', title: 'Emergency generator fuel polishing',
      description: 'Fuel sampling showed elevated water content in the day tank. Schedule fuel polishing and replace both fuel filters once the vendor quote is approved.',
      priority: 'medium', status: 'on_hold', dueAt: at(7, 17), estimatedHours: 5,
      slaHours: 24, safetyRisk: 'low', assign: null,
    },
    {
      key: 'fire-ext-audit', asset: 'firepanel', title: 'Fire extinguisher audit — retail common areas',
      description: 'Audit every extinguisher in the retail common areas and food court: inspection tags, pressure gauges, mounting and accessibility.',
      priority: 'medium', status: 'completed', dueAt: at(-8, 17), completedAt: at(-6, 16), estimatedHours: 2,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'okafor', shift: 'day', plannedHours: 2 },
    },
  ],
  inspections: [
    { wo: 'cold-door-heater', summary: 'Door heater replaced, seal and temperature verified', passed: true, findings: 'Old 240 V element was open circuit. Fitted the replacement, door seal intact, frame temperature 5 °C after 30 minutes.', inspectedAt: at(-3, 10, 20) },
    { wo: 'mau-filters', summary: 'Filters replaced, airflow within spec', passed: true, findings: 'Pre-filters and bag filters changed. Differential pressure dropped from 0.62 to 0.31 in. w.g.', inspectedAt: at(-5, 14, 15) },
    { wo: 'iso-panel', summary: 'Isolation panel insulation and grounding test passed', passed: true, findings: 'Insulation resistance 220 MΩ at 500 V. Ground continuity 0.08 Ω; labels replaced in the radiology corridor.', inspectedAt: at(-2, 15, 30) },
    { wo: 'rtu-filters', summary: 'Coil cleaned; minor fin damage noted', passed: true, findings: 'Return filters replaced and evaporator coil cleaned. Minor fin damage on the lower right corner; fin comb applied. Monitor performance next quarter.', inspectedAt: at(-7, 12, 10) },
    { wo: 'fire-ext-audit', summary: '41 of 42 extinguishers in service — one failed', passed: false, findings: 'Unit E-17 in the food court has a low pressure gauge and an expired inspection tag. Tagged out and replacement requested with the site contact.', inspectedAt: at(-8, 11, 30) },
    { wo: 'ammonia-bearing', summary: 'Initial bearing inspection — vibration above threshold', passed: false, findings: 'Outboard bearing vibration 7.8 mm/s against a 4.5 mm/s limit. Oil sample sent to the lab; replacement bearing on order. Compressor held on reduced load.', inspectedAt: at(-1, 5, 40) },
    { wo: 'ef3-belt', summary: 'Belt replaced, amp draw normal at start-up', passed: true, findings: 'New B-section belt fitted and tensioned. Pulley alignment within 0.5 mm; running amps 6.2 A against a 7.5 A nameplate.', inspectedAt: at(0, 9, 15) },
  ],
};

const HARBOR = {
  key: 'harbor',
  label: 'Harbor Mechanical',
  sites: [
    { key: 'pier48', name: 'Pier 48 Fish Processing Plant', address: '2500 Alaskan Way', city: 'Seattle, WA', contactName: 'Sonja Berg', contactPhone: '(206) 555-0114', siteType: 'industrial', serviceTier: 'vip' },
    { key: 'cascade-ferry', name: 'Cascade Ferry Terminal', address: '801 Alaskan Way', city: 'Seattle, WA', contactName: 'Trevor Nguyen', contactPhone: '(206) 555-0182', siteType: 'industrial', serviceTier: 'priority' },
    { key: 'ballard-marina', name: 'Ballard Marina Boathouse', address: '3001 NW Market Street', city: 'Seattle, WA', contactName: 'Eileen Park', contactPhone: '(206) 555-0139', siteType: 'industrial', serviceTier: 'standard' },
    { key: 'tacoma-cold', name: 'Tacoma Cold Chain Warehouse', address: '1901 Port of Tacoma Road', city: 'Tacoma, WA', contactName: 'Darnell Price', contactPhone: '(253) 555-0107', siteType: 'industrial', serviceTier: 'priority' },
    { key: 'belltown', name: 'Belltown Lofts', address: '2210 3rd Avenue', city: 'Seattle, WA', contactName: 'Hannah Lee', contactPhone: '(206) 555-0150', siteType: 'residential', serviceTier: 'standard' },
    { key: 'everett', name: 'Everett Marine Supply', address: '3200 Marine View Drive', city: 'Everett, WA', contactName: 'Boyd Hicks', contactPhone: '(425) 555-0166', siteType: 'retail', serviceTier: 'standard' },
  ],
  assets: [
    { key: 'rack', site: 'pier48', name: 'Ammonia Refrigeration Rack A', category: 'HVAC', serialNumber: 'HBM-REF-8801', installedAt: fixed('2018-05-22'), warrantyUntil: fixed('2027-05-22'), condition: 'fair', notes: 'Machine room at the north end of the plant. Four leak detectors on the rack; BMS alarm goes to the plant office.' },
    { key: 'platefreezer', site: 'pier48', name: 'Plate Freezer PF-2', category: 'HVAC', serialNumber: 'HBM-PF-5542', installedAt: fixed('2020-02-11'), warrantyUntil: fixed('2027-02-11'), condition: 'good', notes: 'Door gasket is hardening at the hinge. Warm-air leak reported by the night crew.' },
    { key: 'liftpump', site: 'pier48', name: 'Wastewater Lift Pump LP-4', category: 'plumbing', serialNumber: 'HBM-WW-4104', installedAt: fixed('2019-10-08'), warrantyUntil: fixed('2026-10-08'), condition: 'poor', notes: 'Wet well in the basement. Lead pump LP-3 is on auto; LP-4 is weeping at the seal.' },
    { key: 'ramp', site: 'cascade-ferry', name: 'Passenger Boarding Ramp Hydraulics', category: 'other', serialNumber: 'HBM-RAMP-2207', installedAt: fixed('2021-06-30'), warrantyUntil: fixed('2028-06-30'), condition: 'good', notes: 'Rod seal seeping on the upper cylinder. Reseal kit is in the ferry maintenance store.' },
    { key: 'inverter', site: 'cascade-ferry', name: 'Terminal Emergency Lighting Inverter', category: 'electrical', serialNumber: 'HBM-INV-3301', installedAt: fixed('2020-09-17'), warrantyUntil: fixed('2027-09-17'), condition: 'fair', notes: '90-minute discharge test required each quarter. Battery string in the electrical room.' },
    { key: 'deluge', site: 'cascade-ferry', name: 'Fire Suppression Deluge Valve', category: 'fire_safety', serialNumber: 'HBM-DV-0918', installedAt: fixed('2022-04-26'), warrantyUntil: fixed('2029-04-26'), condition: 'good', notes: 'Annual trip test requires a fire watch on standby and coordination with the terminal supervisor.' },
    { key: 'lift', site: 'ballard-marina', name: 'Marine Travel Lift Hoist', category: 'other', serialNumber: 'HBM-LIFT-7180', installedAt: fixed('2017-12-04'), warrantyUntil: fixed('2026-12-04'), condition: 'poor', notes: '60-ton travel lift. Hoist is locked out until the wire rope survey is cleared.' },
    { key: 'waterheater', site: 'ballard-marina', name: 'Dock Deicing Water Heater', category: 'plumbing', serialNumber: 'HBM-HTR-2066', installedAt: fixed('2019-11-19'), warrantyUntil: fixed('2026-11-19'), condition: 'fair', notes: 'Wash-down water runs cold. Thermostat and aquastat are in the boathouse utility room.' },
    { key: 'evap', site: 'tacoma-cold', name: 'Blast Freezer Evaporator B-3', category: 'HVAC', serialNumber: 'HBM-EVAP-9033', installedAt: fixed('2019-03-14'), warrantyUntil: fixed('2026-03-14'), condition: 'critical', notes: 'Icing between defrost cycles. Defrost termination sensor is reading about 8 °C low.' },
    { key: 'colddoor', site: 'tacoma-cold', name: 'Dock Refrigeration Door D-2', category: 'electrical', serialNumber: 'HBM-DOOR-5112', installedAt: fixed('2022-08-01'), warrantyUntil: fixed('2028-08-01'), condition: 'good', notes: 'Door closer needs adjustment; latch does not always catch on the first attempt.' },
    { key: 'hbgenerator', site: 'tacoma-cold', name: 'Standby Diesel Generator 500 kW', category: 'electrical', serialNumber: 'HBM-GEN-5002', installedAt: fixed('2021-01-25'), warrantyUntil: fixed('2028-01-25'), condition: 'fair', notes: 'Generator sits outside the east wall. Monthly load test and coolant check are due.' },
    { key: 'dhwboiler', site: 'belltown', name: 'Domestic Hot Water Boiler DHW-1', category: 'plumbing', serialNumber: 'HBM-DHW-1010', installedAt: fixed('2018-09-12'), warrantyUntil: fixed('2026-09-12'), condition: 'fair', notes: 'Roof plant room. Residents report inconsistent hot water; run a combustion analysis.' },
    { key: 'gvfan', site: 'belltown', name: 'Garage Ventilation Fan GV-2', category: 'HVAC', serialNumber: 'HBM-GV-4412', installedAt: fixed('2020-12-03'), warrantyUntil: fixed('2027-12-03'), condition: 'good', notes: 'Basement garage fan. Interlocked with the CO sensors; grease bearings and inspect belts.' },
    { key: 'paintbooth', site: 'everett', name: 'Paint Booth Exhaust System', category: 'HVAC', serialNumber: 'HBM-PB-8809', installedAt: fixed('2019-07-15'), warrantyUntil: fixed('2026-07-15'), condition: 'fair', notes: 'Annual airflow certification is separate from the filter change. Coordinate with the site safety officer.' },
    { key: 'eyewash', site: 'pier48', name: 'Emergency Eyewash Station EW-2', category: 'other', serialNumber: 'HBM-EW-2210', installedAt: fixed('2022-02-14'), warrantyUntil: fixed('2027-02-14'), condition: 'good', notes: 'Ammonia machine room. Annual flush and tag; tepid water must be 16–38 °C.' },
  ],
  technicians: [
    { key: 'maya', name: 'Maya Lindqvist', role: 'lead', phone: '(206) 555-0212', email: 'maya.lindqvist@harbor-mechanical.example', active: true },
    { key: 'desmond', name: 'Desmond Okafor', role: 'technician', phone: '(206) 555-0224', email: 'desmond.okafor@harbor-mechanical.example', active: true },
    { key: 'priya', name: 'Priya Natarajan', role: 'technician', phone: '(206) 555-0231', email: 'priya.natarajan@harbor-mechanical.example', active: true },
    { key: 'cody', name: 'Cody Brennan', role: 'contractor', phone: '(206) 555-0246', email: 'cody.brennan@harbor-mechanical.example', active: true },
    { key: 'lena', name: 'Lena Voss', role: 'technician', phone: '(206) 555-0258', email: 'lena.voss@harbor-mechanical.example', active: false },
  ],
  workOrders: [
    {
      key: 'evap-defrost', asset: 'evap', title: 'Evaporator B-3 defrost failure — night load',
      description: 'Blast freezer B-3 is icing between defrost cycles and losing temperature on the night load. Check the termination sensor and defrost heater contactor.',
      priority: 'urgent', status: 'in_progress', dueAt: inHours(-3), estimatedHours: 5,
      slaHours: 4, safetyRisk: 'high', assign: { tech: 'maya', shift: 'night', plannedHours: 5 },
    },
    {
      key: 'lp4-seal', asset: 'liftpump', title: 'Wastewater lift pump LP-4 seal leak',
      description: 'Wet well level is rising faster than the lead pump can clear. Inspect the LP-4 mechanical seal and float switches; replace the seal if it is weeping.',
      priority: 'high', status: 'open', dueAt: at(1, 17), estimatedHours: 3,
      slaHours: 8, safetyRisk: 'medium', assign: null,
    },
    {
      key: 'rack-a-oil', asset: 'rack', title: 'Ammonia rack A oil charge and filter change',
      description: 'Top up the oil charge on rack A, replace the oil filter and record suction and discharge pressures after 30 minutes of settled run time.',
      priority: 'medium', status: 'scheduled', dueAt: at(4, 17), estimatedHours: 3,
      slaHours: 24, safetyRisk: 'medium', assign: { tech: 'desmond', shift: 'day', plannedHours: 3 },
    },
    {
      key: 'pf2-gasket', asset: 'platefreezer', title: 'Plate freezer PF-2 door gasket replacement',
      description: 'The PF-2 door gasket is hardening and leaking warm air at the hinge. Replace the gasket and check door alignment.',
      priority: 'low', status: 'open', dueAt: at(8, 17), estimatedHours: 1.5,
      slaHours: 48, safetyRisk: 'low', assign: null,
    },
    {
      key: 'ramp-cylinder', asset: 'ramp', title: 'Boarding ramp hydraulic cylinder reseal',
      description: 'Passenger ramp cylinder is seeping at the rod seal. Reseal with the spare kit and cycle the ramp twenty times under load before signing off.',
      priority: 'high', status: 'scheduled', dueAt: at(2, 17), estimatedHours: 6,
      slaHours: 8, safetyRisk: 'high', assign: { tech: 'cody', shift: 'day', plannedHours: 6 },
    },
    {
      key: 'inverter-battery', asset: 'inverter', title: 'Emergency lighting inverter battery test',
      description: 'Run the 90-minute discharge test on the terminal emergency lighting inverter and log battery string voltages.',
      priority: 'medium', status: 'completed', dueAt: at(-2, 17), completedAt: at(-2, 14), estimatedHours: 1.5,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'priya', shift: 'day', plannedHours: 1.5 },
    },
    {
      key: 'deluge-trip', asset: 'deluge', title: 'Deluge valve annual trip test',
      description: 'Annual trip test of the deluge valve with the fire watch on standby. Verify the flow switch alarm and reset the trim.',
      priority: 'medium', status: 'scheduled', dueAt: at(6, 9), estimatedHours: 2,
      slaHours: 24, safetyRisk: 'medium', assign: { tech: 'desmond', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'lift-rope', asset: 'lift', title: 'Travel lift hoist wire rope inspection',
      description: 'Annual wire rope inspection on the 60-ton travel lift hoist. Check for broken wires, wear and lubrication; tag out if it fails the discard criteria.',
      priority: 'urgent', status: 'on_hold', dueAt: at(-1, 17), estimatedHours: 4,
      slaHours: 4, safetyRisk: 'high', assign: { tech: 'maya', shift: 'day', plannedHours: 4 },
    },
    {
      key: 'heater-thermostat', asset: 'waterheater', title: 'Dock water heater thermostat replacement',
      description: 'Dock wash-down water is running cold. Replace the thermostat, flush the tank and verify 60 °C at the tap.',
      priority: 'medium', status: 'open', dueAt: at(2, 17), estimatedHours: 1.5,
      slaHours: 24, safetyRisk: 'low', assign: null,
    },
    {
      key: 'dock-door-closer', asset: 'colddoor', title: 'Dock door D-2 closer adjustment',
      description: 'Dock door D-2 is not latching on the first attempt. Adjust the closer and check the gasket seal.',
      priority: 'low', status: 'completed', dueAt: at(-4, 17), completedAt: at(-4, 15), estimatedHours: 1,
      slaHours: 48, safetyRisk: 'low', assign: { tech: 'priya', shift: 'day', plannedHours: 1 },
    },
    {
      key: 'gen-load-test', asset: 'hbgenerator', title: 'Generator 500 kW load test and coolant top-up',
      description: 'Monthly load test on the standby generator. Log voltage and frequency, top up coolant and check for leaks after shutdown.',
      priority: 'medium', status: 'in_progress', dueAt: at(1, 17), estimatedHours: 2.5,
      slaHours: 24, safetyRisk: 'medium', assign: { tech: 'cody', shift: 'day', plannedHours: 2.5 },
    },
    {
      key: 'boiler-combustion', asset: 'dhwboiler', title: 'Boiler DHW-1 combustion analysis',
      description: 'Residents report inconsistent hot water. Run a combustion analysis on DHW-1 and check the burner and aquastat settings.',
      priority: 'high', status: 'open', dueAt: inHours(-2), estimatedHours: 2,
      slaHours: 8, safetyRisk: 'medium', assign: { tech: 'desmond', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'garage-fan', asset: 'gvfan', title: 'Garage vent fan GV-2 belt and bearing service',
      description: 'Quarterly service on garage ventilation fan GV-2: replace belts, grease bearings and check the CO sensor interlock.',
      priority: 'low', status: 'scheduled', dueAt: at(5, 17), estimatedHours: 2,
      slaHours: 48, safetyRisk: 'low', assign: { tech: 'priya', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'paint-filters', asset: 'paintbooth', title: 'Paint booth exhaust filter change',
      description: 'Replace the intake and exhaust filters on the paint booth and record the differential pressure.',
      priority: 'medium', status: 'completed', dueAt: at(-6, 17), completedAt: at(-6, 13), estimatedHours: 1.5,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'priya', shift: 'day', plannedHours: 1.5 },
    },
    {
      key: 'paint-cert', asset: 'paintbooth', title: 'Paint booth airflow certification',
      description: 'Annual airflow and face-velocity certification for the paint booth. Arrange the test with the site safety officer.',
      priority: 'high', status: 'open', dueAt: at(3, 17), estimatedHours: 3,
      slaHours: 8, safetyRisk: 'medium', assign: null,
    },
    {
      key: 'leak-calibration', asset: 'rack', title: 'Pier 48 ammonia leak detector calibration',
      description: 'Calibrate the four ammonia leak detectors on the rack A machine room and verify the alarm to the BMS.',
      priority: 'high', status: 'scheduled', dueAt: inHours(12), estimatedHours: 2,
      slaHours: 8, safetyRisk: 'high', assign: { tech: 'maya', shift: 'day', plannedHours: 2 },
    },
    {
      key: 'eyewash-flush', asset: 'eyewash', title: 'Eyewash station annual flush and tag',
      description: 'Annual flush, flow test and inspection tag for eyewash station EW-2 in the ammonia machine room. Confirm tepid water at 16–38 °C.',
      priority: 'medium', status: 'completed', dueAt: at(-5, 17), completedAt: at(-3, 10), estimatedHours: 1.5,
      slaHours: 24, safetyRisk: 'low', assign: { tech: 'priya', shift: 'day', plannedHours: 1.5 },
    },
  ],
  inspections: [
    { wo: 'evap-defrost', summary: 'Defrost termination sensor drift confirmed', passed: false, findings: 'Sensor reads −8 °C at a 0 °C coil. Manual 4-hour defrost schedule in place until the replacement probe arrives; product temperatures holding.', inspectedAt: inHours(-6) },
    { wo: 'lift-rope', summary: 'Wire rope survey — discard criteria exceeded in section 4', passed: false, findings: 'Seven broken wires in one lay length within section 4. Hoist locked out and tagged; specialist replacement quote requested.', inspectedAt: at(-1, 14, 20) },
    { wo: 'inverter-battery', summary: 'Battery string capacity test passed at 94% of rated', passed: true, findings: 'All 24 cells above 2.05 V under load after 90 minutes. Terminal labels refreshed.', inspectedAt: at(-2, 13, 40) },
    { wo: 'dock-door-closer', summary: 'Closer adjusted, latch engages first time', passed: true, findings: 'Closer spring tension adjusted, gasket seal good, door closes and latches cleanly.', inspectedAt: at(-4, 14, 30) },
    { wo: 'paint-filters', summary: 'Filters replaced, differential pressure 0.4 in. w.g.', passed: true, findings: 'Intake and exhaust filters replaced. Face velocity spot-check 58 fpm; certification booked separately.', inspectedAt: at(-6, 12, 20) },
    { wo: 'boiler-combustion', summary: 'Combustion readings out of CO spec at high fire', passed: false, findings: 'CO 180 ppm at high fire against a 100 ppm limit. Burner needs adjustment; part on order.', inspectedAt: inHours(-20) },
    { wo: 'eyewash-flush', summary: 'Eyewash flushed, flow and tepid water verified', passed: true, findings: 'Flushed for 3 minutes, flow 12 L/min, water 24 °C. Tag updated; next annual due in 12 months.', inspectedAt: at(-3, 10, 15) },
  ],
};

const TENANTS = [APEX, HARBOR];

/* ================================================================== */
/* Seed engine                                                        */
/* ================================================================== */

const log = (...args) => console.log(...args);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retry FLXBL rate-limit responses (HTTP 429) with exponential backoff.
 * The local stack enforces a tenant-scoped requests-per-minute budget, so a
 * full seed can legitimately brush against it when other work runs in parallel.
 * The SDK's FlxblApiError does not expose response headers, so back off from 4s
 * up to a 65s cap (7 attempts).
 */
async function retry(fn, label) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      const status = err && typeof err === 'object' ? (err.statusCode ?? err.status) : undefined;
      if (status === 429 && attempt < 7) {
        const waitMs = Math.min(65_000, 4_000 * 2 ** attempt);
        log(`   … throttled (429) on ${label} — waiting ${Math.round(waitMs / 1000)}s (retry ${attempt + 1}/7)`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

// Small retrying wrappers around the data-plane calls used by the seed.
const q = (collection, options, label) => retry(() => collection.findMany(options), label);
const ins = (collection, data, label) => retry(() => collection.create(data), label);
const upd = (collection, id, data, label) => retry(() => collection.update(id, data), label);
const relList = (db, entity, id, rel, options, label) => retry(() => db.relationships(entity, id).list(rel, options), label);
const relCreate = (db, entity, id, rel, targetId, props, label) =>
  retry(() => db.relationships(entity, id).create(rel, targetId, props), label);

function fail(msg, err) {
  console.error(`\n✗ ${msg}`);
  if (err) {
    const text = err instanceof Error ? err.message : String(err);
    console.error(text.slice(0, 1200));
    if (err && typeof err === 'object' && 'statusCode' in err) console.error('status:', err.statusCode);
  }
  process.exit(1);
}

function readCredentials(key) {
  const file = path.join(SECRETS_DIR, `${key}.json`);
  if (!fs.existsSync(file)) fail(`Missing ${path.relative(HERE, file)}. Provision the tenant first.`);
  const cred = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!cred.tenantId || !cred.jwt) fail(`Credential file for ${key} is incomplete.`);
  return cred;
}

async function ensureEntity(collection, where, data, label) {
  const existing = await q(collection, { where, limit: 1 }, `${label} lookup`);
  if (existing.items.length > 0) return { record: existing.items[0], created: false, label };
  const record = await ins(collection, data, `${label} create`);
  return { record, created: true, label };
}

async function ensureRelationship(db, sourceEntity, sourceId, rel, targetId, properties) {
  const current = await relList(db, sourceEntity, sourceId, rel, { direction: 'out', limit: 200 }, `${rel} list`);
  if (current.items.some((item) => item.id === targetId)) return false;
  await relCreate(db, sourceEntity, sourceId, rel, targetId, properties, `${rel} create`);
  return true;
}

async function seedTenant(tenant, cred) {
  const db = new FlxblClient({ instanceUrl: cred.instanceUrl || 'http://localhost:3001', accessToken: cred.jwt });
  const counts = {
    sites: 0, assets: 0, technicians: 0, workOrders: 0, inspections: 0,
    siteRels: 0, assetRels: 0, assignments: 0, inspectionRels: 0,
  };

  // 1. Sites
  const siteIds = {};
  for (const s of tenant.sites) {
    const { record, created } = await ensureEntity(
      db.createCollection('Site'),
      { name: s.name },
      { name: s.name, address: s.address, city: s.city, contactName: s.contactName, contactPhone: s.contactPhone, siteType: s.siteType, serviceTier: s.serviceTier },
      s.name,
    );
    siteIds[s.key] = record.id;
    if (created) counts.sites += 1;
  }
  // (HAS_ASSET links are created below once assets exist.)

  // 2. Assets
  const assetIds = {};
  for (const a of tenant.assets) {
    const { record, created } = await ensureEntity(
      db.createCollection('Asset'),
      { serialNumber: a.serialNumber },
      {
        name: a.name, category: a.category, serialNumber: a.serialNumber,
        installedAt: a.installedAt, warrantyUntil: a.warrantyUntil, condition: a.condition,
        ...(a.notes ? { notes: a.notes } : {}),
      },
      a.name,
    );
    assetIds[a.key] = record.id;
    if (created) counts.assets += 1;
    const siteId = siteIds[a.site];
    if (await ensureRelationship(db, 'Site', siteId, 'HAS_ASSET', record.id)) counts.siteRels += 1;
  }

  // 3. Technicians
  const techIds = {};
  for (const t of tenant.technicians) {
    const { record, created } = await ensureEntity(
      db.createCollection('Technician'),
      { email: t.email },
      { name: t.name, role: t.role, phone: t.phone, email: t.email, active: t.active },
      t.name,
    );
    techIds[t.key] = record.id;
    if (created) counts.technicians += 1;
  }

  // 4. Work orders (+ HAS_WORKORDER link + ASSIGNED_TO edge with properties)
  const woIds = {};
  for (const w of tenant.workOrders) {
    const woCollection = db.createCollection('WorkOrder');
    const existing = await q(woCollection, { where: { title: w.title }, limit: 1 }, 'WorkOrder lookup');
    let record = existing.items[0] ?? null;
    if (!record) {
      record = await ins(woCollection, {
        title: w.title,
        description: w.description,
        priority: w.priority,
        status: w.status,
        dueAt: w.dueAt,
        estimatedHours: w.estimatedHours,
        ...(w.completedAt ? { completedAt: w.completedAt } : {}),
      });
      counts.workOrders += 1;
    }
    woIds[w.key] = record.id;

    const assetId = assetIds[w.asset];
    if (await ensureRelationship(db, 'Asset', assetId, 'HAS_WORKORDER', record.id)) counts.assetRels += 1;

    // Only seed an assignment when the work order has no assignment yet, so a
    // reviewer's reassignment is never duplicated or overwritten by a re-seed.
    const currentAssignments = await relList(db, 'WorkOrder', record.id, 'ASSIGNED_TO', { direction: 'out', limit: 20 }, 'ASSIGNED_TO list');
    if (w.assign && currentAssignments.items.length === 0) {
      await relCreate(db, 'WorkOrder', record.id, 'ASSIGNED_TO', techIds[w.assign.tech], {
        shift: w.assign.shift,
        plannedHours: w.assign.plannedHours,
      }, 'ASSIGNED_TO create');
      counts.assignments += 1;
    }
  }

  // 5. Inspections (+ HAS_INSPECTION link)
  for (const insp of tenant.inspections) {
    const inspCollection = db.createCollection('Inspection');
    const existing = await q(inspCollection, { where: { summary: insp.summary }, limit: 1 }, 'Inspection lookup');
    let record = existing.items[0] ?? null;
    if (!record) {
      record = await ins(inspCollection, {
        summary: insp.summary,
        passed: insp.passed,
        ...(insp.findings ? { findings: insp.findings } : {}),
        inspectedAt: insp.inspectedAt,
      });
      counts.inspections += 1;
    }
    const woId = woIds[insp.wo];
    if (await ensureRelationship(db, 'WorkOrder', woId, 'HAS_INSPECTION', record.id)) counts.inspectionRels += 1;
  }

  // 6. v2 backfill: only after the migration is ACTIVE.
  let v2Updated = 0;
  let v2Skipped = 0;
  if (false) {
    for (const w of tenant.workOrders) {
      const woId = woIds[w.key];
      const woCollection = db.createCollection('WorkOrder');
      const list = await q(woCollection, { where: { id: woId }, limit: 1 }, 'WorkOrder v2 lookup');
      const rec = list.items[0];
      if (!rec) continue;
      if (rec.slaHours === undefined || rec.slaHours === null || rec.safetyRisk === undefined || rec.safetyRisk === null) {
        await upd(woCollection, woId, { slaHours: w.slaHours, safetyRisk: w.safetyRisk }, 'WorkOrder v2 backfill');
        v2Updated += 1;
      } else {
        v2Skipped += 1;
      }
    }
  }

  log(`\n━━ ${tenant.label} (${cred.tenantId.slice(0, 8)}…)`);
  log(`   sites +${counts.sites} · assets +${counts.assets} · technicians +${counts.technicians} · work orders +${counts.workOrders} · inspections +${counts.inspections}`);
  log(`   links: HAS_ASSET +${counts.siteRels} · HAS_WORKORDER +${counts.assetRels} · ASSIGNED_TO +${counts.assignments} · HAS_INSPECTION +${counts.inspectionRels}`);
  if (APPLY_V2) log(`   v2 backfill: ${v2Updated} updated with slaHours + safetyRisk, ${v2Skipped} already set`);

  // Verify totals are readable.
  const finalWos = await q(db.createCollection('WorkOrder'), { limit: 300 }, 'WorkOrder totals');
  log(`   totals now: ${finalWos.items.length} work orders in the tenant`);
}

/**
 * v2 backfill: the migration's ADD_FIELD default for the new nullable NUMBER
 * field is 0 and the ENUM defaults to null, so "unset" means slaHours <= 0 or a
 * missing safetyRisk. Only touch seeded work orders that are still unset.
 */
async function backfillV2(tenant, cred) {
  const db = new FlxblClient({ instanceUrl: cred.instanceUrl || 'http://localhost:3001', accessToken: cred.jwt });
  const woCollection = db.createCollection('WorkOrder');
  const res = await q(woCollection, { limit: 300, orderBy: 'dueAt', orderDirection: 'ASC' }, 'WorkOrder list');
  const byTitle = new Map(res.items.map((w) => [w.title, w]));
  let updated = 0;
  let skipped = 0;
  let missing = 0;
  for (const w of tenant.workOrders) {
    const rec = byTitle.get(w.title);
    if (!rec) {
      missing += 1;
      continue;
    }
    const slaUnset = !(Number(rec.slaHours) > 0);
    const riskUnset = rec.safetyRisk === undefined || rec.safetyRisk === null || rec.safetyRisk === '';
    if (slaUnset || riskUnset) {
      await upd(woCollection, rec.id, { slaHours: w.slaHours, safetyRisk: w.safetyRisk }, `v2 ${w.key}`);
      updated += 1;
    } else {
      skipped += 1;
    }
  }
  log(`\n━━ ${tenant.label} (${cred.tenantId.slice(0, 8)}…) · v2 backfill`);
  log(`   slaHours + safetyRisk: ${updated} updated · ${skipped} already set · ${missing} not found`);
}

async function main() {
  if (!fs.existsSync(path.join(SECRETS_DIR, 'tenants.json'))) {
    fail('No .secrets/tenants.json. Run provisioning first.');
  }
  log(`FieldLedger seed — ${APPLY_V2 ? 'v2 backfill mode' : 'v1 base mode'}`);
  for (const tenant of TENANTS) {
    const cred = readCredentials(tenant.key);
    if (APPLY_V2) await backfillV2(tenant, cred);
    else await seedTenant(tenant, cred);
  }
  log('\n✓ Seed complete (idempotent).');
}

main().catch((err) => fail('Seed failed', err));
