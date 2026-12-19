#!/usr/bin/env node
/**
 * Post-codegen normalization for FLXBL CLI 0.9.0 output.
 *
 * The generated `client.ts` casts relationship list results with
 *   `... as Promise<{ items: HAS_SHIFTWithShift[]; count: number }>`
 * which TypeScript 5.9 rejects with TS2352 ("Conversion of type ... may be a
 * mistake") under strict mode. Inserting `unknown` in the cast is the minimal,
 * semantics-preserving fix so `vue-tsc` can typecheck the generated client.
 *
 * Run after every `flxbl generate --output src/flxbl/_generated`:
 *   node scripts/postgenerate.mjs
 * See FINDINGS.md — "Generated relationship casts fail strict typecheck".
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src/flxbl/_generated/client.ts');
if (!fs.existsSync(file)) {
  console.error(`postgenerate: ${path.relative(root, file)} not found — run flxbl generate first`);
  process.exit(1);
}
const before = fs.readFileSync(file, 'utf8');
const after = before.replaceAll(') as Promise<{ items:', ') as unknown as Promise<{ items:');
if (after !== before) {
  fs.writeFileSync(file, after);
  const n = (after.match(/as unknown as Promise<\{ items:/g) ?? []).length;
  console.log(`postgenerate: normalized ${n} relationship-list cast(s) in src/flxbl/_generated/client.ts`);
} else {
  console.log('postgenerate: generated client.ts already normalized');
}
