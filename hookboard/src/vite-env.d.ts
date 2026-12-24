/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" builds the public live-demo surface (no local setup panel, live-demo label). */
  readonly VITE_HOOKBOARD_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
