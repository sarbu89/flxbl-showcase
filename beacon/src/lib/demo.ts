/**
 * The published demo login — same pattern as the other FLXBL showcase apps:
 * the demo account lives in `provision.config.json` (committed on purpose so
 * the one-click demo card can sign in) and the password is the shared
 * published demo password. No API key or privileged token is ever bundled.
 *
 * These literals are kept in sync with `provision.config.json` by
 * `src/lib/config.test.ts`; importing the whole config here would drag the
 * local-dev `instanceUrl` / `maildevUrl` into the production bundle.
 * Never print these values in logs or reports.
 */
export interface DemoAccount {
  key: string;
  label: string;
  tenantName: string;
  email: string;
  fullName: string;
}

export const DEMO_ACCOUNT: DemoAccount = {
  key: 'kestrel',
  label: 'Kestrel Systems — Live Ops',
  tenantName: 'Kestrel Systems — Live Ops',
  email: 'beacon.demo@example.com',
  fullName: 'Kestrel Systems',
};

export const DEMO_EMAIL = DEMO_ACCOUNT.email;
export const DEMO_PASSWORD = 'DemoPass2026!';
export const WORKSPACE_LABEL = DEMO_ACCOUNT.label;
export const WORKSPACE_NAME = DEMO_ACCOUNT.tenantName;
