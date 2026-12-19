import type { ProgramCategory } from './data';

export const CATEGORY_META: Record<ProgramCategory, { label: string; icon: string; tone: string }> = {
  food: { label: 'Food', icon: 'bowl', tone: 'clay' },
  housing: { label: 'Housing', icon: 'home', tone: 'gold' },
  education: { label: 'Education', icon: 'book', tone: 'info' },
  environment: { label: 'Environment', icon: 'leaf', tone: 'sage' },
  health: { label: 'Health', icon: 'pulse', tone: 'clay' },
};

export const CATEGORY_OPTIONS: ProgramCategory[] = ['food', 'housing', 'education', 'environment', 'health'];

export const AVAILABILITY_OPTIONS = [
  'Weekday mornings',
  'Weekday afternoons',
  'Weekday evenings',
  'Saturday mornings',
  'Saturday afternoons',
  'Sunday',
  'Flexible',
];

export const SKILL_SUGGESTIONS = [
  'Food handling',
  'Cooking',
  'Tutoring',
  'Reading support',
  'Gardening',
  'First aid',
  'CPR certified',
  'Driving',
  'Spanish',
  'Translation',
  'Heavy lifting',
  'Event setup',
  'Mentoring',
  'Photography',
  'Data entry',
  'Kitchen prep',
];

export const AVAILABILITY_SHORT: Record<string, string> = {
  'Weekday mornings': 'Weekday AM',
  'Weekday afternoons': 'Weekday PM',
  'Weekday evenings': 'Weekday eve',
  'Saturday mornings': 'Sat AM',
  'Saturday afternoons': 'Sat PM',
  Sunday: 'Sunday',
  Flexible: 'Flexible',
};

const COORDINATOR_FIRST_NAMES: Record<string, string> = {
  'shiftkind.riverside@example.com': 'Nora',
  'shiftkind.brightpaths@example.com': 'Priya',
};

/** Coordinator first name for greetings; falls back to the email local part. */
export function coordinatorFirstName(email?: string | null): string {
  if (!email) return 'there';
  const key = email.toLowerCase();
  if (COORDINATOR_FIRST_NAMES[key]) return COORDINATOR_FIRST_NAMES[key];
  const local = email.split('@')[0]?.split(/[._-]/)[0] ?? '';
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : 'there';
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
