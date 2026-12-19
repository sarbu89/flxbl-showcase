// Domain option lists for FieldLedger. Keep in sync with schema.v2.json.
export const WO_STATUSES = ['open', 'scheduled', 'in_progress', 'on_hold', 'completed'] as const;
export type WoStatus = (typeof WO_STATUSES)[number];

export const WO_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type WoPriority = (typeof WO_PRIORITIES)[number];

export const SITE_TYPES = ['office', 'retail', 'industrial', 'residential'] as const;
export type SiteType = (typeof SITE_TYPES)[number];

export const SERVICE_TIERS = ['standard', 'priority', 'vip'] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];

export const ASSET_CATEGORIES = ['HVAC', 'electrical', 'plumbing', 'fire_safety', 'other'] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export const ASSET_CONDITIONS = ['good', 'fair', 'poor', 'critical'] as const;
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];

export const TECH_ROLES = ['technician', 'lead', 'contractor'] as const;
export type TechRole = (typeof TECH_ROLES)[number];

export const SHIFTS = ['day', 'night', 'on_call'] as const;
export type Shift = (typeof SHIFTS)[number];

export const SAFETY_RISKS = ['low', 'medium', 'high'] as const;
export type SafetyRisk = (typeof SAFETY_RISKS)[number];

export const STATUS_LABEL: Record<WoStatus, string> = {
  open: 'Open',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  on_hold: 'On hold',
  completed: 'Completed',
};

export const STATUS_HINT: Record<WoStatus, string> = {
  open: 'Triaged, waiting for a slot',
  scheduled: 'Booked with a technician',
  in_progress: 'Work underway on site',
  on_hold: 'Blocked or waiting on parts',
  completed: 'Signed off and closed',
};

export const PRIORITY_LABEL: Record<WoPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const SITE_TYPE_LABEL: Record<SiteType, string> = {
  office: 'Office',
  retail: 'Retail',
  industrial: 'Industrial',
  residential: 'Residential',
};

export const SERVICE_TIER_LABEL: Record<ServiceTier, string> = {
  standard: 'Standard',
  priority: 'Priority',
  vip: 'VIP',
};

export const CATEGORY_LABEL: Record<AssetCategory, string> = {
  HVAC: 'HVAC',
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  fire_safety: 'Fire safety',
  other: 'Other',
};

export const CONDITION_LABEL: Record<AssetCondition, string> = {
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
  critical: 'Critical',
};

export const ROLE_LABEL: Record<TechRole, string> = {
  technician: 'Technician',
  lead: 'Team lead',
  contractor: 'Contractor',
};

export const SHIFT_LABEL: Record<Shift, string> = {
  day: 'Day shift',
  night: 'Night shift',
  on_call: 'On call',
};

export const SHIFT_SHORT: Record<Shift, string> = {
  day: 'Day',
  night: 'Night',
  on_call: 'On call',
};

export const RISK_LABEL: Record<SafetyRisk, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

/** Default SLA response target (hours) suggested by priority in the create form. */
export const DEFAULT_SLA_HOURS: Record<WoPriority, number> = {
  urgent: 4,
  high: 8,
  medium: 24,
  low: 48,
};

/** Default estimated labour hours suggested by priority. */
export const DEFAULT_EST_HOURS: Record<WoPriority, number> = {
  urgent: 3,
  high: 2.5,
  medium: 2,
  low: 1.5,
};

export const DEFAULT_RISK: Record<WoPriority, SafetyRisk> = {
  urgent: 'high',
  high: 'medium',
  medium: 'medium',
  low: 'low',
};
