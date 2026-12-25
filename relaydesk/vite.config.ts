import { defineConfig, type ProxyOptions } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

/**
 * Local dev only. The FLXBL auth throttle is keyed by client IP and every showcase
 * app/tool shares 127.0.0.1, so sign-in attempts collide across apps and tests
 * (429 "Too many sign-in attempts" after 10/min from any app). Give this dev server's
 * proxied API calls a dedicated forwarded IP so RelayDesk has its own auth bucket.
 * The dynamic API throttles per tenant (not IP), so data traffic is unaffected.
 * Production deployments should NOT rely on a spoofable X-Forwarded-For value.
 */
const apiProxy: Record<string, ProxyOptions> = {
  '/api': {
    target: 'http://localhost:3001',
    changeOrigin: true,
    headers: { 'X-Forwarded-For': '10.77.0.1' },
  },
};

export default defineConfig({
  plugins: [svelte()],
  server: { port: 5181, strictPort: true, proxy: apiProxy },
  preview: { port: 5181, strictPort: true, proxy: apiProxy },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    // Public showcase host CSP is `font-src 'self'` (no data:). Never inline
    // font/file assets as data: URIs (phase-6 lesson).
    assetsInlineLimit: 0,
  },
});
