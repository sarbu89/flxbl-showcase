import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The public live demo is served at https://showcase.getflxbl.com/hookboard/
// (built with `VITE_HOOKBOARD_DEMO_MODE=1 npm run build`). Locally the Vite dev
// server / preview server proxies the same-origin `/hookboard/api/*` and
// `/hookboard/hooks/*` paths to the receiver on 127.0.0.1:5196.
const receiver = process.env.HOOKBOARD_RECEIVER_URL ?? 'http://127.0.0.1:5196';

const proxy = {
  '/hookboard/api': { target: receiver, changeOrigin: false },
  '/hookboard/hooks': { target: receiver, changeOrigin: false },
};

export default defineConfig({
  plugins: [react()],
  base: '/hookboard/',
  server: { port: 5186, strictPort: true, proxy },
  preview: { port: 5186, strictPort: true, proxy },
  // Keep every font as a self-hosted file: the live CSP sets font-src 'self' and
  // blocks data: fonts, so never let Vite inline a small subset as a data URI.
  build: { outDir: 'dist', target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
});
