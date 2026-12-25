import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Beacon is hosted at https://showcase.getflxbl.com/beacon/ (Vite base
 * `/beacon/`). Local dev is http://localhost:5187/beacon/ and proxies `/api`
 * (REST + the `/api/v1/dynamic-gql/ws` WebSocket upgrade) to the local FLXBL
 * backend on :3001. No API key or token is ever baked into the bundle.
 *
 * `assetsInlineLimit: 0` is required on the live host: the showcase CSP is
 * `font-src 'self'` (no `data:`), so the @fontsource woff2 subsets must stay
 * separate same-origin files (phase-6/8 lesson).
 */
const API_TARGET = process.env.BEACON_API_TARGET ?? 'http://localhost:3001';

const apiProxy = {
  '/api': {
    target: API_TARGET,
    changeOrigin: false,
    ws: true,
  },
};

export default defineConfig({
  plugins: [react()],
  base: '/beacon/',
  server: {
    port: 5187,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 5187,
    strictPort: true,
    proxy: apiProxy,
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
});
