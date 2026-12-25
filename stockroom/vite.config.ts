import { defineConfig } from 'vite';

/**
 * Local-dev proxy to the FLXBL backend.
 *
 * Why the X-Forwarded-For pin?
 *   FLXBL's global (200 req/min) and auth (20 req/min) throttles are keyed by
 *   client IP. All five showcase apps run on localhost and share 127.0.0.1, so
 *   their traffic collides in one bucket and legitimate logins/page loads get
 *   429s. The local backend runs with `trustProxy: true`, so this dev-server
 *   proxy gives Stockroom its own documentation-IP bucket. It is dev tooling
 *   only (never part of the browser bundle, no secrets) and is documented in
 *   README + FINDINGS. The tenant throttle (100 req/min/user) is still in
 *   force, and the app retries 429s with backoff.
 */
const STOCKROOM_DEV_CLIENT_IP = '198.51.100.161';

const apiProxy = {
  '/api': {
    target: 'http://localhost:3001',
    changeOrigin: false,
    configure: (proxy: { on: (event: string, cb: (proxyReq: { setHeader: (k: string, v: string) => void }) => void) => void }) => {
      proxy.on('proxyReq', (proxyReq) => {
        proxyReq.setHeader('x-forwarded-for', STOCKROOM_DEV_CLIENT_IP);
      });
    },
  },
};

export default defineConfig({
  server: {
    port: 5185,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 5185,
    strictPort: true,
    proxy: apiProxy,
  },
  build: {
    target: 'es2022',
    // Public showcase host CSP is `font-src 'self'` (no data:). Never inline
    // font/file assets as data: URIs (phase-6 lesson).
    assetsInlineLimit: 0,
  },
});
