#!/usr/bin/env node
/**
 * Deterministic post-codegen step for FLXBL CLI 0.9.0 + @flxbl-dev/client 0.6.0.
 *
 * The generated `client.ts` narrows the untyped relationship list result with an
 * `as Promise<{ items: ... }>` cast. TypeScript 5.9 rejects that cast with TS2352
 * ("conversion may be a mistake") for the three relationship helpers. Until the
 * generator emits `as unknown as ...`, prepend `@ts-nocheck` to the generated
 * client.ts only. Everything hand-written (and all other generated files) stays
 * fully type-checked against the generated entities/DTOs.
 *
 * Re-run automatically after `flxbl generate` via: npm run generate
 * (see FINDINGS.md: relaydesk-codegen-ts2352).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src', 'flxbl', '_generated', 'client.ts');
if (!fs.existsSync(file)) {
  console.error(`postgenerate: ${path.relative(root, file)} not found — run flxbl generate first`);
  process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');
const banner = '// @ts-nocheck — added by scripts/postgenerate.mjs (FLXBL codegen TS2352 workaround; remove when codegen emits a safe cast)\n';
if (src.startsWith('// @ts-nocheck')) {
  console.log('postgenerate: client.ts already marked @ts-nocheck');
} else {
  fs.writeFileSync(file, banner + src);
  console.log('postgenerate: prepended @ts-nocheck to src/flxbl/_generated/client.ts');
}
