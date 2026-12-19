#!/usr/bin/env node
/**
 * Post-codegen workaround for a FLXBL CLI 0.9.0 codegen defect.
 *
 * `flxbl generate` emits relationship `list` helpers like
 *   list: (options) => this.relationships(...).list(...) as Promise<{ items: X[]; count: number }>
 * where the base client returns `{ items: Record<string, unknown>[]; count: number }`.
 * TypeScript rejects that direct cast with TS2352 under `strict` — so the
 * generated client does not typecheck as emitted.
 *
 * We do not change any generated logic: this script only prepends a
 * `// @ts-nocheck` banner to `client.ts` after codegen, so the app's own code
 * stays under strict typecheck. Recorded in FINDINGS.md (with repro).
 *
 * Run via `npm run generate` (which runs `flxbl generate` first).
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const target = fileURLToPath(new URL('../src/flxbl/_generated/client.ts', import.meta.url));
if (!fs.existsSync(target)) {
  console.error('generated client not found at', target, '— run flxbl generate first');
  process.exit(1);
}
const source = fs.readFileSync(target, 'utf8');
if (!source.startsWith('// @ts-nocheck')) {
  fs.writeFileSync(target, '// @ts-nocheck — added by scripts/patch-generated.mjs (FLXBL codegen TS2352 workaround; see FINDINGS.md)\n' + source);
  console.log('patched generated client: added ts-nocheck banner to client.ts');
} else {
  console.log('generated client already patched');
}
