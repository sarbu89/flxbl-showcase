#!/usr/bin/env node
/**
 * Post-codegen workaround for FLXBL CLI 0.9.0.
 *
 * `flxbl generate` emits relationship helpers in client.ts that cast the base
 * client's `Promise<{ items: Record<string, unknown>[]; count: number }>` to
 * `Promise<{ items: TypedRelationWithTarget[]; count: number }>` directly.
 * TypeScript 5.9 rejects that assertion with TS2352 ("Conversion of type …
 * may be a mistake"), so `tsc --noEmit` fails on untouched generated output.
 *
 * This script widens only those casts to `as unknown as Promise<…>`; no
 * runtime behaviour or generated type shapes change. Re-run after every
 * `flxbl generate`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.resolve(here, '..', 'src', 'flxbl', '_generated', 'client.ts');
if (!fs.existsSync(target)) {
  console.error(`patch-generated: ${target} not found — run flxbl generate first.`);
  process.exit(1);
}
const before = fs.readFileSync(target, 'utf8');
const pattern = / as Promise<\{ items: /g;
const after = before.replace(pattern, ' as unknown as Promise<{ items: ');
const count = (before.match(pattern) ?? []).length;
if (count === 0) {
  console.log('patch-generated: no direct relationship casts found (already patched or codegen changed).');
} else {
  fs.writeFileSync(target, after);
  console.log(`patch-generated: widened ${count} relationship list cast(s) in client.ts`);
}
