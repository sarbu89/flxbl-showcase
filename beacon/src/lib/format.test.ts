import { describe, expect, it } from 'vitest';
import { clockTime, excerpt, initials, kindLabel, severityLabel, shortId, statusLabel, timeAgo } from './format';
import { DEMO_ACCOUNT, DEMO_EMAIL, DEMO_PASSWORD, WORKSPACE_LABEL } from './demo';
import provision from '../../provision.config.json';

describe('timeAgo', () => {
  const now = Date.parse('2026-12-25T15:00:00.000Z');
  it('formats seconds, minutes, hours and days', () => {
    expect(timeAgo('2026-12-25T14:59:56.000Z', now)).toBe('just now');
    expect(timeAgo('2026-12-25T14:59:20.000Z', now)).toBe('40s ago');
    expect(timeAgo('2026-12-25T14:48:00.000Z', now)).toBe('12m ago');
    expect(timeAgo('2026-12-25T12:00:00.000Z', now)).toBe('3h ago');
    expect(timeAgo('2026-12-23T12:00:00.000Z', now)).toBe('2d ago');
  });
  it('handles missing/invalid timestamps', () => {
    expect(timeAgo(undefined, now)).toBe('time unknown');
    expect(timeAgo('not-a-date', now)).toBe('time unknown');
    expect(timeAgo('2099-01-01T00:00:00.000Z', now)).toBe('just now');
  });
});

describe('small formatters', () => {
  it('clockTime zero-pads local hours/minutes/seconds', () => {
    const d = new Date(2026, 11, 25, 9, 4, 7);
    expect(clockTime(d.getTime())).toBe('09:04:07');
    expect(clockTime(undefined)).toBe('—');
  });
  it('shortId uses the distinctive tail of a record id', () => {
    expect(shortId('node_1798216134284_q9gc5p7yl')).toBe('c5p7yl');
    expect(shortId('abcdefghijkl')).toBe('ghijkl');
    expect(shortId('abc')).toBe('abc');
    expect(shortId('')).toBe('—');
  });
  it('excerpt normalises whitespace and clamps length', () => {
    expect(excerpt('  hello \n world  ')).toBe('hello world');
    expect(excerpt('abcdefghij', 5)).toBe('abcd…');
  });
  it('initials take first + last name', () => {
    expect(initials('Nadia Okafor')).toBe('NO');
    expect(initials('guest')).toBe('GU');
    expect(initials('  ')).toBe('??');
  });
  it('labels are human readable', () => {
    expect(severityLabel('SEV1')).toContain('Critical');
    expect(severityLabel(undefined)).toContain('Unspecified');
    expect(statusLabel('MITIGATING')).toBe('Mitigating');
    expect(statusLabel(undefined)).toBe('Open');
    expect(kindLabel('ROOT_CAUSE')).toBe('Root cause');
    expect(kindLabel(undefined)).toBe('Note');
  });
});

describe('published demo login stays in sync with provision.config.json', () => {
  it('matches the single Kestrel workspace in the provision config', () => {
    expect(provision.tenants).toHaveLength(1);
    expect(provision.project).toBe('beacon');
    expect(provision.tenants[0]!.key).toBe(DEMO_ACCOUNT.key);
    expect(provision.tenants[0]!.label).toBe(DEMO_ACCOUNT.label);
    expect(provision.tenants[0]!.tenantName).toBe(DEMO_ACCOUNT.tenantName);
    expect(provision.tenants[0]!.email).toBe(DEMO_EMAIL);
    expect(provision.tenants[0]!.fullName).toBe(DEMO_ACCOUNT.fullName);
    expect(provision.password).toBe(DEMO_PASSWORD);
    expect(WORKSPACE_LABEL).toBe('Kestrel Systems — Live Ops');
    expect(DEMO_ACCOUNT.email).toContain('@example.com');
  });
});
