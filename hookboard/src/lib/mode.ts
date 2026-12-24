/**
 * Build-time mode flag. `VITE_HOOKBOARD_DEMO_MODE=1` builds the public live
 * demo; anything else is the local console build. Vite replaces the env read
 * with a literal at build time so the unused branch is tree-shaken away.
 */
export const DEMO =
  import.meta.env.VITE_HOOKBOARD_DEMO_MODE === '1' || import.meta.env.VITE_HOOKBOARD_DEMO_MODE === 'true';
