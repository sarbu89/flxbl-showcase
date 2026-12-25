import { defineConfig } from 'vitest/config';

/**
 * Unit tests only cover the pure room reducer + formatters in `src/`.
 * The browser tests in `tests/*.spec.ts` are Playwright specs and must not be
 * collected by Vitest (`npm run test:e2e` runs them instead).
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
