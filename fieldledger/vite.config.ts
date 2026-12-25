import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.FLXBL_BACKEND_URL ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5182,
    strictPort: true,
    proxy: {
      '/api': { target: backend, changeOrigin: false },
    },
  },
  preview: {
    port: 5182,
    strictPort: true,
    proxy: {
      '/api': { target: backend, changeOrigin: false },
    },
  },
  build: {
    // The public showcase host serves CSP `font-src 'self'` (no data:). Vite's
    // default asset inline limit would turn the small @fontsource woff2 subsets
    // into data:font/woff2 URIs, which the live CSP blocks (phase-6 lesson).
    // Emit every font/file asset instead so the live page loads them same-origin.
    assetsInlineLimit: 0,
  },
});
