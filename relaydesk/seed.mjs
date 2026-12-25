#!/usr/bin/env node
/**
 * RelayDesk demo data seeder.
 *
 * Usage:
 *   node seed.mjs                 # seed both tenants (v1-safe: strips v2-only fields)
 *   node seed.mjs --tenant northwind
 *   node seed.mjs --backfill-v2   # after the v2 schema migration: PATCH targetQuarter + confidence
 *
 * Idempotency: for each target tenant the seeder first deletes that tenant's own
 * Comment, Feedback, Project and Client records through the tenant-scoped Dynamic API
 * (using the tenant admin JWT from .secrets/<tenant>.json) and then recreates the full
 * dataset, including HAS_PROJECT / HAS_FEEDBACK / HAS_COMMENT relationships.
 * No other tenant's data is touched. Never prints tokens.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const INSTANCE = (process.env.RELAYDESK_INSTANCE_URL || 'http://localhost:3001').replace(/\/$/, '');
// Live showcase provisioning writes its owner-only credential copies to a
// separate directory (phase8/qa/.showcase-seed-secrets/...) so the local-dev
// .secrets/ state is never overwritten. Defaults to the local-dev location.
const SECRETS_DIR = process.env.RELAYDESK_SECRETS_DIR || path.join(DIR, '.secrets');
const args = process.argv.slice(2);
const onlyTenant = args.includes('--tenant') ? args[args.indexOf('--tenant') + 1] : null;
const backfillV2 = args.includes('--backfill-v2');
const force = args.includes('--force');

const V2_FIELDS = ['targetQuarter', 'confidence'];

// ---------------------------------------------------------------------------
// Seed data. Keys are local to this file; real IDs are assigned by FLXBL.
// ---------------------------------------------------------------------------

const TENANTS = {};

TENANTS.northwind = {
  clients: [
    { key: 'harbor', name: 'Harbor & Pine Hospitality', industry: 'Hospitality', contactEmail: 'dana.whitfield@harborpine.example', status: 'active', notes: 'Boutique hotel group across the Pacific Northwest. Rollout spans six properties; Dana owns the guest communications programme.' },
    { key: 'lumen', name: 'Lumen Health Group', industry: 'Healthcare', contactEmail: 'dr.ellis@lumenhealth.example', status: 'active', notes: 'Multi-clinic primary care network. Intake and referral tracking are the two priorities for the next fiscal year.' },
    { key: 'cedarline', name: 'Cedarline Logistics', industry: 'Logistics', contactEmail: 'marcus.oyelaran@cedarline.example', status: 'active', notes: 'Regional freight operator. Dispatch leads need offline-friendly tooling for three depots.' },
    { key: 'mosaic', name: 'Mosaic Arts Collective', industry: 'Nonprofit', contactEmail: 'ines.duarte@mosaicarts.example', status: 'prospect', notes: 'Community arts nonprofit evaluating a member ticketing platform ahead of the spring season.' },
    { key: 'tidewater', name: 'Tidewater Realty', industry: 'Real Estate', contactEmail: 'ops@tidewaterrealty.example', status: 'archived', notes: 'Legacy account. The Owner Reporting Suite launched in August and is now in maintenance.' },
  ],
  projects: [
    { key: 'guest-portal', client: 'harbor', name: 'Guest Journey Portal', summary: 'A unified pre-arrival, in-stay and post-stay hub for guests across all six properties.', ownerName: 'Maya Chen', status: 'active', targetDate: '2027-03-15' },
    { key: 'direct-booking', client: 'harbor', name: 'Direct Booking Refresh', summary: 'Rework the booking funnel and loyalty perks to reduce dependence on third-party channels.', ownerName: 'Elias Park', status: 'discovery', targetDate: '2027-05-01' },
    { key: 'intake-concierge', client: 'lumen', name: 'Patient Intake Concierge', summary: 'Digital check-in that pre-fills intake forms and routes triage notes to the nursing team.', ownerName: 'Maya Chen', status: 'active', targetDate: '2027-01-20' },
    { key: 'referral-tracker', client: 'lumen', name: 'Referral Tracking Dashboard', summary: 'Closed-loop referral visibility for clinic coordinators and referring GPs.', ownerName: 'Priya Nair', status: 'paused', targetDate: '2027-04-10' },
    { key: 'fleet-console', client: 'cedarline', name: 'Fleet Visibility Console', summary: 'Live vehicle status and exception alerts for dispatch teams across three depots.', ownerName: 'Elias Park', status: 'discovery', targetDate: '2027-06-01' },
    { key: 'depot-scheduling', client: 'cedarline', name: 'Depot Scheduling Rollout', summary: 'Shift bidding and dock slot booking for depot supervisors and drivers.', ownerName: 'Priya Nair', status: 'launched', targetDate: '2026-11-30' },
    { key: 'member-ticketing', client: 'mosaic', name: 'Member Ticketing Site', summary: 'Season passes, seat holds and a simple member portal for the spring programme.', ownerName: 'Maya Chen', status: 'discovery', targetDate: '2027-02-14' },
    { key: 'owner-reporting', client: 'tidewater', name: 'Owner Reporting Suite', summary: 'Monthly owner statements and portfolio dashboards for property managers.', ownerName: 'Priya Nair', status: 'launched', targetDate: '2026-08-15' },
  ],
  feedback: [
    { key: 'arrival-window', project: 'guest-portal', title: 'Let guests choose an arrival window before check-in', detail: 'Guests arriving before 3pm currently call the front desk to ask whether a room is ready. Surface 30-minute arrival windows at booking and give the front desk one list of the day\u2019s expected arrivals.', status: 'planned', priority: 'high', impact: 'large', source: 'client', voteCount: 24, targetQuarter: '2027 Q1', confidence: 'high', comments: [
      { author: 'Dana Whitfield', body: 'This came up in four separate owner calls last month. Even a rough window would cut down on lobby wait times.', isInternal: false },
      { author: 'Maya Chen', body: 'Design already has a slot picker in the calendar component. Let\u2019s validate it with the front desk team before we commit to 30-minute increments.', isInternal: true },
    ] },
    { key: 'concierge-dietary', project: 'guest-portal', title: 'Add dietary notes to the in-stay concierge chat', detail: 'Guests with allergies repeat themselves to every shift. Let a guest save dietary notes once and show them to whoever is on concierge duty.', status: 'new', priority: 'medium', impact: 'medium', source: 'client', voteCount: 11, comments: [
      { author: 'Dana Whitfield', body: 'Guests with allergies keep repeating themselves to every shift. A note saved at check-in would be enough.', isInternal: false },
    ] },
    { key: 'welcome-guide-offline', project: 'guest-portal', title: 'Welcome guide should open without Wi-Fi', detail: 'Two of the older properties have weak in-room signal. Cache the welcome guide on the device after first load so it still opens from the QR code.', status: 'new', priority: 'low', impact: 'small', source: 'internal', voteCount: 4 },
    { key: 'loyalty-perks-checkout', project: 'direct-booking', title: 'Show loyalty tier perks before checkout', detail: 'Guests only discover the free breakfast perk after they have paid. Show the perks unlocked by the current tier on the room selection step.', status: 'triage', priority: 'high', impact: 'large', source: 'client', voteCount: 19, targetQuarter: '2027 Q2', confidence: 'medium', comments: [
      { author: 'Dana Whitfield', body: 'Guests only discover the free breakfast perk after they\u2019ve paid. That feels backwards.', isInternal: false },
      { author: 'Maya Chen', body: 'Needs loyalty tier data from the booking engine; their API access is still pending.', isInternal: true },
    ] },
    { key: 'draft-booking', project: 'direct-booking', title: 'Save a booking as a draft and resume on another device', detail: 'Let guests keep a booking for 24 hours and finish it from another device.', status: 'declined', priority: 'low', impact: 'small', source: 'research', voteCount: 3, comments: [
      { author: 'Maya Chen', body: 'Declined for now: sessions already last 72 hours and drop-off after step two is low. Revisit if that changes.', isInternal: true },
    ] },
    { key: 'book-again', project: 'direct-booking', title: 'Add a one-tap \u201cbook again\u201d shortcut for repeat guests', detail: 'Repeat guests re-enter the same details every stay. Add a shortcut on the account page that pre-fills the last booking.', status: 'planned', priority: 'medium', impact: 'medium', source: 'client', voteCount: 9, targetQuarter: '2027 Q1', confidence: 'medium' },
    { key: 'prefill-intake', project: 'intake-concierge', title: 'Pre-fill intake from previous visit history', detail: 'Returning patients re-enter the same demographics and medication list at every visit. Pre-fill from the three most recent visits while keeping every field editable.', status: 'in_progress', priority: 'urgent', impact: 'large', source: 'client', voteCount: 31, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Priya Nair', body: 'Prior-visit prefill is scoped to the three most recent visits. We will not copy allergy or medication fields automatically.', isInternal: true },
      { author: 'Dr. Amara Ellis', body: 'Please keep the clinical summary editable \u2014 the prefill is a starting point, not the record.', isInternal: false },
    ] },
    { key: 'scan-insurance', project: 'intake-concierge', title: 'Let front-desk staff upload a scanned insurance card during check-in', detail: 'Reception takes photos of insurance cards all day and retypes the member ID. Let staff attach the scan to the patient record during check-in.', status: 'planned', priority: 'high', impact: 'medium', source: 'client', voteCount: 17, targetQuarter: '2027 Q1', confidence: 'medium', comments: [
      { author: 'Dr. Amara Ellis', body: 'Our reception team takes photos of cards all day; this would stop the double entry and the typos.', isInternal: false },
    ] },
    { key: 'translated-intake', project: 'intake-concierge', title: 'Translate intake questions into Spanish and Vietnamese', detail: 'Two of the clinics serve large Spanish- and Vietnamese-speaking communities. Offer translated question text with a visible language switch.', status: 'planned', priority: 'medium', impact: 'large', source: 'research', voteCount: 14, targetQuarter: '2027 Q2', confidence: 'low' },
    { key: 'reminders-48h', project: 'intake-concierge', title: 'Send appointment reminders 48 hours ahead', detail: 'Send an SMS and email reminder two days before each appointment with the clinic address and a reschedule link.', status: 'shipped', priority: 'high', impact: 'medium', source: 'client', voteCount: 22, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Maya Chen', body: 'Live in all three clinics since 4 December. Delivery rate is 97% so far.', isInternal: true },
    ] },
    { key: 'minor-consent', project: 'intake-concierge', title: 'Support minors\u2019 consent forms without a separate portal', detail: 'Parents currently print and sign a paper consent form for patients under 18. Support a guardian consent step inside the existing intake flow.', status: 'new', priority: 'high', impact: 'medium', source: 'internal', voteCount: 8 },
    { key: 'referral-no-followup', project: 'referral-tracker', title: 'Flag referrals closed without a follow-up appointment', detail: 'Coordinators only notice a missed follow-up when the patient calls back. Highlight referrals that were closed without an attended follow-up visit.', status: 'triage', priority: 'high', impact: 'medium', source: 'client', voteCount: 13, comments: [
      { author: 'Dr. Amara Ellis', body: 'Coordinators only notice a missed follow-up when the patient calls back. A weekly flag would be enough to start.', isInternal: false },
    ] },
    { key: 'referral-csv', project: 'referral-tracker', title: 'Export the referral ledger to CSV for weekly huddles', detail: 'Coordinator leads review referrals in a Monday huddle and need a CSV of the current filtered ledger.', status: 'shipped', priority: 'medium', impact: 'small', source: 'internal', voteCount: 7, targetQuarter: '2026 Q4', confidence: 'high' },
    { key: 'referral-patient-summary', project: 'referral-tracker', title: 'Show referral status on the patient summary', detail: 'Surface the open referral and its current stage at the top of the patient summary so clinicians do not need a separate tab.', status: 'new', priority: 'medium', impact: 'medium', source: 'client', voteCount: 10 },
    { key: 'offline-20min', project: 'fleet-console', title: 'Alert dispatch when a vehicle goes offline for more than 20 minutes', detail: 'Alert the dispatch desk when a vehicle stops reporting for more than 20 minutes, with the last known position and driver.', status: 'planned', priority: 'urgent', impact: 'large', source: 'client', voteCount: 27, targetQuarter: '2027 Q1', confidence: 'medium', comments: [
      { author: 'Marcus Oyelaran', body: 'Last week a trailer was dark for two hours before anyone noticed. Twenty minutes should be the threshold.', isInternal: false },
      { author: 'Elias Park', body: 'The telematics webhook is the blocker \u2014 it has no last-known-state field yet. Waiting on the vendor.', isInternal: true },
    ] },
    { key: 'status-colourblind', project: 'fleet-console', title: 'Use colour-blind-safe status tokens on the fleet map', detail: 'Red/green alone is hard to read for colour-blind dispatchers. Pair colour with icon and label on the map tokens.', status: 'triage', priority: 'medium', impact: 'small', source: 'research', voteCount: 6 },
    { key: 'driver-delay-sms', project: 'fleet-console', title: 'Let drivers mark a stop as delayed by SMS reply', detail: 'Drivers often cannot open the app while loading. Let them reply DELAY to the dispatch text and update the stop status.', status: 'new', priority: 'high', impact: 'medium', source: 'client', voteCount: 15, targetQuarter: '2027 Q2', confidence: 'low' },
    { key: 'tablet-depot', project: 'fleet-console', title: 'Give depot supervisors a tablet layout', detail: 'Supervisor desks use shared tablets in landscape. The console needs a touch-friendly layout that does not compress the alerts feed.', status: 'new', priority: 'low', impact: 'small', source: 'internal', voteCount: 2 },
    { key: 'dock-slots', project: 'depot-scheduling', title: 'Book dock slots in 30-minute increments', detail: 'Replace the free-text dock booking time with half-hour slot selection per depot.', status: 'shipped', priority: 'high', impact: 'large', source: 'client', voteCount: 20, targetQuarter: '2026 Q4', confidence: 'high' },
    { key: 'shift-swap', project: 'depot-scheduling', title: 'Allow shift swaps after the bidding window closes', detail: 'Drivers should be able to request a swap with another driver, subject to supervisor approval, once bidding has closed.', status: 'in_progress', priority: 'high', impact: 'medium', source: 'internal', voteCount: 12, targetQuarter: '2027 Q1', confidence: 'medium', comments: [
      { author: 'Priya Nair', body: 'Policy still says swaps need a supervisor. Building the approval step now.', isInternal: true },
    ] },
    { key: 'seat-hold', project: 'member-ticketing', title: 'Let members hold seats for 20 minutes before paying', detail: 'Members lose their chosen seats while looking for a card. Hold the seats for 20 minutes once they reach checkout.', status: 'new', priority: 'high', impact: 'large', source: 'client', voteCount: 10, comments: [
      { author: 'Ines Duarte', body: 'Members abandon the queue when their card is upstairs. A hold would help a lot.', isInternal: false },
    ] },
    { key: 'pay-what-you-can', project: 'member-ticketing', title: 'Offer a pay-what-you-can ticket tier', detail: 'Let members choose from three suggested price points at checkout, with a floor of $5 per ticket.', status: 'triage', priority: 'medium', impact: 'large', source: 'client', voteCount: 16, targetQuarter: '2027 Q2', confidence: 'low', comments: [
      { author: 'Ines Duarte', body: 'Our funders asked us to make at least 10% of seats accessible at a lower price.', isInternal: false },
    ] },
    { key: 'owner-statements', project: 'owner-reporting', title: 'Send owner statements on the first business day of the month', detail: 'Schedule the monthly owner statement to go out automatically on the first business day.', status: 'shipped', priority: 'medium', impact: 'medium', source: 'internal', voteCount: 5, targetQuarter: '2026 Q3', confidence: 'high' },
    { key: 'yoy-income', project: 'owner-reporting', title: 'Show year-over-year net income by property', detail: 'Add a year-over-year comparison to the property dashboard using the existing statement lines.', status: 'new', priority: 'low', impact: 'medium', source: 'client', voteCount: 4 },
  ],
};

TENANTS.bluepeak = {
  clients: [
    { key: 'fjord', name: 'Fjord & Field Outfitters', industry: 'Retail', contactEmail: 'ingrid@fjordandfield.example', status: 'active', notes: 'Outdoor apparel retailer with 14 stores. The Trail Club loyalty launch is the headline engagement this winter.' },
    { key: 'polaris', name: 'Polaris Dental Partners', industry: 'Healthcare', contactEmail: 'dr.osei@polarisdental.example', status: 'active', notes: 'Six-location dental group focused on reducing no-shows and digitising new-patient intake.' },
    { key: 'brightline', name: 'Brightline Learning', industry: 'Education', contactEmail: 'rhea.kapoor@brightlinelearning.example', status: 'active', notes: 'Online tutoring marketplace. Catalog and instructor scheduling rebuild underway for the spring term.' },
    { key: 'kestrel', name: 'Kestrel Property Group', industry: 'Real Estate', contactEmail: 'tomasz.nowak@kestrelproperty.example', status: 'active', notes: 'Residential property manager. Maintenance portal pilot running at two buildings.' },
    { key: 'solace', name: 'Solace Coffee Roasters', industry: 'Food & Beverage', contactEmail: 'hello@solacecoffee.example', status: 'prospect', notes: 'Subscription coffee club. Site refresh proposal is under review with the founders.' },
  ],
  projects: [
    { key: 'trail-club', client: 'fjord', name: 'Trail Club Loyalty App', summary: 'Points, trail challenges and member rewards in one app for Fjord & Field regulars.', ownerName: 'Jonas Berg', status: 'active', targetDate: '2027-04-01' },
    { key: 'storefront-checkout', client: 'fjord', name: 'Storefront Checkout Rework', summary: 'Single-page checkout with wallet payments, gift cards and a clearer delivery promise.', ownerName: 'Sofia Lindqvist', status: 'active', targetDate: '2027-02-10' },
    { key: 'winter-campaign', client: 'fjord', name: 'Winter Campaign Landing Pages', summary: 'Reusable landing page blocks for seasonal product drops.', ownerName: 'Sofia Lindqvist', status: 'launched', targetDate: '2026-11-15' },
    { key: 'reminder-hub', client: 'polaris', name: 'Appointment Reminder Hub', summary: 'Multi-channel reminders with rescheduling links for six dental clinics.', ownerName: 'Anders Holt', status: 'active', targetDate: '2027-02-28' },
    { key: 'intake-flow', client: 'polaris', name: 'New Patient Intake Flow', summary: 'Mobile intake forms with e-signature and a guardian consent step.', ownerName: 'Jonas Berg', status: 'discovery', targetDate: '2027-05-20' },
    { key: 'catalog-rebuild', client: 'brightline', name: 'Course Catalog Rebuild', summary: 'A searchable catalog with filters for age, subject and learning format.', ownerName: 'Sofia Lindqvist', status: 'active', targetDate: '2027-01-30' },
    { key: 'office-hours', client: 'brightline', name: 'Instructor Office Hours Scheduler', summary: 'Timezone-aware booking for tutoring sessions across three continents.', ownerName: 'Anders Holt', status: 'paused', targetDate: '2027-03-25' },
    { key: 'maintenance-portal', client: 'kestrel', name: 'Tenant Maintenance Portal', summary: 'Report issues, track technician visits and confirm completion from a phone.', ownerName: 'Ingrid Solberg', status: 'active', targetDate: '2027-03-05' },
    { key: 'subscription-club', client: 'solace', name: 'Subscription Club Site', summary: 'Build-your-own subscription flow with roast profiles and flexible delivery.', ownerName: 'Jonas Berg', status: 'discovery', targetDate: '2027-06-15' },
  ],
  feedback: [
    { key: 'offline-runs', project: 'trail-club', title: 'Log a trail run offline and sync points when back online', detail: 'Members run in places with no signal. Record the run locally and upload it once the phone reconnects, without losing points.', status: 'in_progress', priority: 'high', impact: 'large', source: 'client', voteCount: 29, targetQuarter: '2027 Q1', confidence: 'high', comments: [
      { author: 'Ingrid Halvorsen', body: 'Our members run in places with no signal \u2014 losing a run loses the points. This is the one thing they keep asking for.', isInternal: false },
      { author: 'Jonas Berg', body: 'Offline queue works for runs; we still need conflict handling for duplicate uploads before rollout.', isInternal: true },
    ] },
    { key: 'points-widget', project: 'trail-club', title: 'Show the points balance on a lock-screen widget', detail: 'A small home-screen widget showing the current points balance and streak.', status: 'new', priority: 'medium', impact: 'medium', source: 'internal', voteCount: 8, comments: [
      { author: 'Jonas Berg', body: 'Nice-to-have after the offline work lands. Needs native shell support, so not a quick web win.', isInternal: true },
    ] },
    { key: 'early-access-drops', project: 'trail-club', title: 'Let members redeem points for early access to product drops', detail: 'Members spend points to unlock a 24-hour early access window on new seasonal drops.', status: 'planned', priority: 'high', impact: 'large', source: 'client', voteCount: 21, targetQuarter: '2027 Q1', confidence: 'medium', comments: [
      { author: 'Ingrid Halvorsen', body: 'Early access is the perk our members ask about most. The points need somewhere exciting to go.', isInternal: false },
    ] },
    { key: 'friends-leaderboard', project: 'trail-club', title: 'Add a friends leaderboard for the monthly challenge', detail: 'Let members opt in to a private leaderboard with friends for each monthly challenge.', status: 'new', priority: 'low', impact: 'small', source: 'research', voteCount: 5 },
    { key: 'wallet-payments', project: 'storefront-checkout', title: 'Offer Klarna and Apple Pay at checkout', detail: 'Add Apple Pay and Klarna to the checkout payment step alongside cards and gift cards.', status: 'in_progress', priority: 'urgent', impact: 'large', source: 'client', voteCount: 33, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Ingrid Halvorsen', body: 'Checkout abandonment is 31% on mobile and most of it is payment friction.', isInternal: false },
      { author: 'Sofia Lindqvist', body: 'Apple Pay is working in staging. Klarna sandbox approval is the remaining dependency.', isInternal: true },
    ] },
    { key: 'gift-card-promo', project: 'storefront-checkout', title: 'Let shoppers apply a gift card alongside a promo code', detail: 'Today the checkout only accepts one code at a time. Allow a gift card and one promo code together.', status: 'planned', priority: 'high', impact: 'medium', source: 'client', voteCount: 18, targetQuarter: '2027 Q1', confidence: 'medium' },
    { key: 'guest-checkout-cookies', project: 'storefront-checkout', title: 'Guest checkout fails when the browser blocks third-party cookies', detail: 'With third-party cookies blocked, the cart token is not stored and the payment step returns to an empty cart. Store the token on our own origin.', status: 'new', priority: 'urgent', impact: 'large', source: 'internal', voteCount: 12, comments: [
      { author: 'Sofia Lindqvist', body: 'Reproduced in Chrome with cookies blocked \u2014 the cart token is set by the payment iframe. Needs a first-party token before launch.', isInternal: true },
    ] },
    { key: 'delivery-estimate', project: 'storefront-checkout', title: 'Show a delivery estimate on the product page', detail: 'Display the estimated delivery date on the product page based on the shopper\u2019s postcode.', status: 'triage', priority: 'medium', impact: 'medium', source: 'research', voteCount: 9 },
    { key: 'auto-loyalty-reward', project: 'storefront-checkout', title: 'Auto-apply the best available loyalty reward', detail: 'Pick the highest-value loyalty reward automatically at checkout instead of asking the shopper.', status: 'declined', priority: 'low', impact: 'medium', source: 'internal', voteCount: 4, comments: [
      { author: 'Jonas Berg', body: 'Declined: points redemption is deliberately a member choice at checkout. Revisit if conversion data says otherwise.', isInternal: true },
    ] },
    { key: 'duplicate-landing', project: 'winter-campaign', title: 'Duplicate a landing page as the starting point for a new drop', detail: 'Let the marketing team duplicate an existing campaign page, then swap the copy and imagery.', status: 'shipped', priority: 'medium', impact: 'small', source: 'internal', voteCount: 6, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Sofia Lindqvist', body: 'Shipped. The team already reused the same blocks for the January sale.', isInternal: true },
    ] },
    { key: 'countdown-tz', project: 'winter-campaign', title: 'Countdown timer block that respects the viewer\u2019s timezone', detail: 'The countdown block should end at midnight in the viewer\u2019s local timezone.', status: 'declined', priority: 'low', impact: 'small', source: 'research', voteCount: 3 },
    { key: 'reschedule-sms', project: 'reminder-hub', title: 'Let patients reschedule from the reminder SMS', detail: 'Include a signed link in the reminder text so patients can move their appointment to another open slot without calling.', status: 'planned', priority: 'urgent', impact: 'large', source: 'client', voteCount: 26, targetQuarter: '2027 Q1', confidence: 'high', comments: [
      { author: 'Dr. Kwame Osei', body: 'Half of our no-shows would be solved if patients could move the slot right from the text.', isInternal: false },
      { author: 'Anders Holt', body: 'Reschedule links need a signed token per appointment. We will scope it to one reschedule per reminder to start.', isInternal: true },
    ] },
    { key: 'reminders-norwegian', project: 'reminder-hub', title: 'Send reminders in Norwegian and English', detail: 'Let each clinic pick the reminder language per patient record, starting with Norwegian and English.', status: 'in_progress', priority: 'high', impact: 'medium', source: 'client', voteCount: 15, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Anders Holt', body: 'Translations are in; clinic names need a glossary pass before we switch them on.', isInternal: true },
    ] },
    { key: 'quiet-hours', project: 'reminder-hub', title: 'Quiet-hours setting per clinic location', detail: 'Do not send reminders outside configured quiet hours for each clinic location.', status: 'new', priority: 'medium', impact: 'medium', source: 'internal', voteCount: 7 },
    { key: 'whatsapp-reminders', project: 'reminder-hub', title: 'Confirm appointments over WhatsApp', detail: 'Add WhatsApp as a reminder channel with a confirm/cancel reply.', status: 'triage', priority: 'medium', impact: 'large', source: 'research', voteCount: 11 },
    { key: 'esign-consent', project: 'intake-flow', title: 'E-sign consent forms on a phone', detail: 'Replace the printed consent packet with an in-flow signature pad sized for a phone.', status: 'new', priority: 'high', impact: 'large', source: 'client', voteCount: 14, targetQuarter: '2027 Q2', confidence: 'medium' },
    { key: 'partial-intake', project: 'intake-flow', title: 'Save a partially completed intake form', detail: 'Let a new patient stop halfway through intake and finish it later from the same link.', status: 'new', priority: 'medium', impact: 'medium', source: 'client', voteCount: 9, comments: [
      { author: 'Anders Holt', body: 'Needs a draft state that does not count as a submitted form. Straightforward once the intake endpoint lands.', isInternal: true },
    ] },
    { key: 'catalog-filters', project: 'catalog-rebuild', title: 'Filter courses by age group and format', detail: 'Add filter chips for age group and live vs self-paced format to the course catalog.', status: 'in_progress', priority: 'high', impact: 'large', source: 'client', voteCount: 23, targetQuarter: '2027 Q1', confidence: 'high', comments: [
      { author: 'Rhea Kapoor', body: 'Parents want to filter by age and live vs self-paced before they browse. Right now it is one long list.', isInternal: false },
      { author: 'Sofia Lindqvist', body: 'Filter chips are in. We are finishing the mobile sheet for age ranges this week.', isInternal: true },
    ] },
    { key: 'fuzzy-search', project: 'catalog-rebuild', title: 'Search should tolerate misspellings', detail: 'A search for \u201ccalclus\u201d should still find calculus courses. Add fuzzy matching to catalog search.', status: 'triage', priority: 'medium', impact: 'medium', source: 'research', voteCount: 10, comments: [
      { author: 'Sofia Lindqvist', body: 'Needs a search index setting we do not have yet. Research spike scheduled for January.', isInternal: true },
    ] },
    { key: 'instructor-availability', project: 'catalog-rebuild', title: 'Show instructor availability on the course card', detail: 'Surface the next open office-hours slot directly on each course card.', status: 'planned', priority: 'medium', impact: 'medium', source: 'client', voteCount: 13, targetQuarter: '2027 Q1', confidence: 'medium' },
    { key: 'tz-booking', project: 'office-hours', title: 'Book a session across time zones without double-booking', detail: 'Display every slot in the viewer\u2019s timezone and lock a slot atomically so two parents cannot book the same time.', status: 'planned', priority: 'urgent', impact: 'large', source: 'client', voteCount: 20, targetQuarter: '2027 Q2', confidence: 'medium', comments: [
      { author: 'Rhea Kapoor', body: 'Two parents booked the same 4pm slot last week because of the timezone display.', isInternal: false },
    ] },
    { key: 'office-hours-waitlist', project: 'office-hours', title: 'Add a waitlist for fully booked office hours', detail: 'Let parents join a waitlist and get notified when a slot opens up.', status: 'new', priority: 'low', impact: 'small', source: 'client', voteCount: 5 },
    { key: 'maintenance-photo', project: 'maintenance-portal', title: 'Attach a photo to a maintenance request', detail: 'Let tenants snap a photo of the issue when submitting a maintenance request.', status: 'in_progress', priority: 'high', impact: 'medium', source: 'client', voteCount: 19, targetQuarter: '2026 Q4', confidence: 'high', comments: [
      { author: 'Tomasz Nowak', body: 'A photo saves the technician a second visit when the problem is obvious.', isInternal: false },
    ] },
    { key: 'tech-on-the-way', project: 'maintenance-portal', title: 'Notify tenants when a technician is on the way', detail: 'Send a push or SMS when the assigned technician starts the trip to the building.', status: 'planned', priority: 'medium', impact: 'medium', source: 'client', voteCount: 12, targetQuarter: '2027 Q1', confidence: 'medium' },
    { key: 'status-timeline', project: 'maintenance-portal', title: 'Show a status timeline for each request', detail: 'Display submitted, scheduled, in progress and completed steps with timestamps on the request page.', status: 'new', priority: 'medium', impact: 'small', source: 'client', voteCount: 8 },
    { key: 'skip-pause-delivery', project: 'subscription-club', title: 'Let subscribers skip or pause a delivery', detail: 'Subscribers should be able to skip the next delivery or pause for up to eight weeks from their account.', status: 'new', priority: 'high', impact: 'large', source: 'client', voteCount: 16, comments: [
      { author: 'Jonas Berg', body: 'Scope for v1: one skip per delivery cycle. Pause needs billing proration, so that is a later phase.', isInternal: true },
    ] },
    { key: 'roast-quiz', project: 'subscription-club', title: 'Recommend a roast from a three-question quiz', detail: 'A short taste quiz that recommends a roast profile at the end of the subscription builder.', status: 'triage', priority: 'low', impact: 'small', source: 'research', voteCount: 4 },
  ],
};

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Api {
  constructor(jwt) { this.jwt = jwt; }
  async req(method, urlPath, body) {
    const headers = { Accept: 'application/json', Authorization: `Bearer ${this.jwt}` };
    const init = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      let res;
      try {
        res = await fetch(INSTANCE + urlPath, init);
      } catch (err) {
        if (attempt === 5) throw new Error(`${method} ${urlPath} network error: ${err.message}`);
        await sleep(400);
        continue;
      }
      const text = await res.text();
      let json;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      if (res.status === 429) {
        // Dynamic API tenant throttle: default 100 requests / 60s per tenant
        // (TENANT_THROTTLE_LIMIT / TENANT_THROTTLE_TTL). Wait out the window.
        const retryAfter = Number(json?.retryAfter ?? res.headers.get('retry-after') ?? 60);
        const waitMs = Math.min(Math.max(retryAfter, 1), 90) * 1000 + 400;
        console.warn(`    rate-limited (429) on ${method} ${urlPath} — waiting ${Math.round(waitMs / 1000)}s for the tenant throttle window`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) {
        const msg = typeof json === 'string' ? json.slice(0, 300) : JSON.stringify(json).slice(0, 500);
        throw new Error(`${method} ${urlPath} -> HTTP ${res.status}: ${msg}`);
      }
      return json;
    }
    throw new Error(`${method} ${urlPath} -> gave up after repeated throttling`);
  }
  post(p, b) { return this.req('POST', p, b); }
  patch(p, b) { return this.req('PATCH', p, b); }
  del(p, b) { return this.req('DELETE', p, b); }
  get(p) { return this.req('GET', p); }
}

async function listAll(api, entity) {
  const out = [];
  const limit = 200;
  for (let offset = 0; offset < 5000; offset += limit) {
    const r = await api.post(`/api/v1/dynamic/${entity}/query`, { limit, offset, orderBy: 'createdAt', orderDirection: 'ASC' });
    const items = r.data ?? [];
    out.push(...items);
    if (items.length < limit) break;
  }
  return out;
}

async function clearTenant(api) {
  const cleared = {};
  for (const entity of ['Comment', 'Feedback', 'Project', 'Client']) {
    const items = await listAll(api, entity);
    const ids = items.map((i) => i.id);
    if (ids.length) {
      const res = await api.del(`/api/v1/dynamic/${entity}/batch`, { ids });
      if (res.failureCount > 0) throw new Error(`Failed to clear ${entity}: ${JSON.stringify(res.failed).slice(0, 400)}`);
    }
    cleared[entity] = ids.length;
  }
  return cleared;
}

/** Batch-create entities (one request per type) and return nodes keyed by a field. */
async function batchCreate(api, entity, items, keyField) {
  if (!items.length) return new Map();
  const res = await api.post(`/api/v1/dynamic/${entity}/batch`, { items });
  if (res.failureCount > 0 || res.successCount !== items.length) {
    throw new Error(`Batch create ${entity} failed: ${JSON.stringify(res.failed || res).slice(0, 500)}`);
  }
  const nodes = res.successful || res.items || [];
  if (nodes.length !== items.length) throw new Error(`Batch create ${entity}: expected ${items.length} nodes, got ${nodes.length}`);
  const map = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const value = node?.[keyField] ?? node?.properties?.[keyField] ?? items[i][keyField];
    map.set(value, node.id);
  }
  return map;
}

async function link(api, fromEntity, fromId, rel, toId) {
  return api.post(`/api/v1/dynamic/${fromEntity}/${fromId}/relationships/${rel}`, { targetId: toId });
}

async function backfillV2Fields(api, tenantKey, data) {
  const existing = await listAll(api, 'Feedback');
  const items = [];
  for (const fb of data.feedback) {
    const target = existing.find((e) => e.title === fb.title);
    if (!target || !fb.targetQuarter) continue;
    const patch = { targetQuarter: fb.targetQuarter };
    if (fb.confidence) patch.confidence = fb.confidence;
    items.push({ id: target.id, data: patch });
  }
  if (items.length) {
    const res = await api.patch('/api/v1/dynamic/Feedback/batch', { items });
    if (res.failureCount > 0) throw new Error(`v2 backfill failed: ${JSON.stringify(res.failed).slice(0, 400)}`);
  }
  console.log(`  ${tenantKey}: backfilled v2 fields (targetQuarter, confidence) on ${items.length} feedback items`);
  return { tenant: tenantKey, mode: 'backfill-v2', patched: items.length };
}

async function seedTenant(tenantKey) {
  const credPath = path.join(SECRETS_DIR, `${tenantKey}.json`);
  if (!fs.existsSync(credPath)) {
    throw new Error(`Missing credential file for ${tenantKey}. Run: node ../_shared/provision.mjs provision.config.json`);
  }
  const cred = JSON.parse(fs.readFileSync(credPath, 'utf8'));
  const data = TENANTS[tenantKey];
  if (!data) throw new Error(`Unknown tenant key: ${tenantKey}`);
  const api = new Api(cred.jwt);

  if (backfillV2) return backfillV2Fields(api, tenantKey, data);

  // Idempotent default: only create when the tenant has no RelayDesk records.
  // --force clears this tenant's own records and recreates the dataset.
  const existingFeedback = await api.post('/api/v1/dynamic/Feedback/query', { limit: 1, includeCount: true });
  const existingClients = await api.post('/api/v1/dynamic/Client/query', { limit: 1, includeCount: true });
  const existingCount = (existingFeedback.totalCount || 0) + (existingClients.totalCount || 0);
  if (existingCount > 0 && !force) {
    console.log(`  ${tenantKey}: already seeded (${existingCount} records) — skipping. Use --force to clear and recreate.`);
    return { tenant: tenantKey, mode: 'skipped-existing', existingCount };
  }

  const cleared = force ? await clearTenant(api) : { Comment: 0, Feedback: 0, Project: 0, Client: 0 };

  // Batch creates keep the seed well under the 100 req/min tenant throttle.
  const clientItems = data.clients.map(({ key: _k, ...payload }) => payload);
  const clientIdsByName = await batchCreate(api, 'Client', clientItems, 'name');
  const clientIds = new Map(data.clients.map((c) => [c.key, clientIdsByName.get(c.name)]));
  const projectItems = data.projects.map((p) => {
    const payload = { name: p.name, summary: p.summary, ownerName: p.ownerName, status: p.status };
    if (p.targetDate) payload.targetDate = new Date(`${p.targetDate}T09:00:00.000Z`).toISOString();
    return payload;
  });
  const projectIdsByName = await batchCreate(api, 'Project', projectItems, 'name');
  const projectIds = new Map(data.projects.map((p) => [p.key, projectIdsByName.get(p.name)]));
  // v1 first: v2-only fields are deliberately omitted; use --backfill-v2 after migration.
  const feedbackItems = data.feedback.map((f) => ({ title: f.title, detail: f.detail, status: f.status, priority: f.priority, impact: f.impact, source: f.source, voteCount: f.voteCount }));
  const feedbackIdsByTitle = await batchCreate(api, 'Feedback', feedbackItems, 'title');
  const feedbackIds = new Map(data.feedback.map((f) => [f.key, feedbackIdsByTitle.get(f.title)]));
  const commentItems = [];
  for (const f of data.feedback) for (const cm of f.comments || []) commentItems.push({ author: cm.author, body: cm.body, isInternal: cm.isInternal });
  const commentIds = await batchCreate(api, 'Comment', commentItems, 'body');

  for (const p of data.projects) await link(api, 'Client', clientIds.get(p.client), 'HAS_PROJECT', projectIds.get(p.key));
  for (const f of data.feedback) await link(api, 'Project', projectIds.get(f.project), 'HAS_FEEDBACK', feedbackIds.get(f.key));
  for (const f of data.feedback) for (const cm of f.comments || []) await link(api, 'Feedback', feedbackIds.get(f.key), 'HAS_COMMENT', commentIds.get(cm.body));

  const byStatus = {};
  const byPriority = {};
  for (const f of data.feedback) { byStatus[f.status] = (byStatus[f.status] || 0) + 1; byPriority[f.priority] = (byPriority[f.priority] || 0) + 1; }
  const summary = { tenant: tenantKey, mode: 'seed', cleared, clients: data.clients.length, projects: data.projects.length, feedback: data.feedback.length, comments: commentItems.length, byStatus, byPriority };
  console.log(`  ${tenantKey}: cleared ${Object.values(cleared).reduce((x, y) => x + y, 0)} old records -> created ${summary.clients} clients, ${summary.projects} projects, ${summary.feedback} feedback, ${commentItems.length} comments`);
  console.log(`    status: ${Object.entries(byStatus).map(([k, v]) => `${k}=${v}`).join(' ')} | priority: ${Object.entries(byPriority).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  return summary;
}

async function main() {
  const keys = Object.keys(TENANTS).filter((k) => !onlyTenant || k === onlyTenant);
  if (!keys.length) throw new Error(`Unknown tenant '${onlyTenant}'. Use one of: ${Object.keys(TENANTS).join(', ')}`);
  console.log(`RelayDesk seed -> ${INSTANCE} (${keys.join(', ')}) ${backfillV2 ? '[backfill v2 fields]' : force ? '[force reset + v1-safe seed]' : '[seed if empty]'}`);
  const results = [];
  for (const k of keys) results.push(await seedTenant(k));
  console.log('Seed complete.');
}

main().catch((err) => { console.error('SEED FAILED: ' + err.message); process.exitCode = 1; });
