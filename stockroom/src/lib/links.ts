/**
 * The showcase hub / gallery URL.
 * - local dev: the static gallery served by `gallery/serve-gallery.mjs` on :5180
 * - subpath deploy (built with --base=/stockroom/): the gallery at the origin root
 * Override at build time with VITE_SHOWCASE_HUB_URL when the gallery lives elsewhere.
 */
export const SHOWCASE_HUB_URL: string =
  (import.meta.env.VITE_SHOWCASE_HUB_URL as string | undefined) ||
  (import.meta.env.DEV ? 'http://localhost:5180/' : '/');
