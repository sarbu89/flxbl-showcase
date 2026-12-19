import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Same-origin `/api` proxy to the local FLXBL backend. The browser never holds
// an API key: it sends the user's JWT from localStorage as a Bearer token.
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5183,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  preview: { port: 5183, strictPort: true },
  build: { sourcemap: false },
});
