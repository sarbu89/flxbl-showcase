#!/usr/bin/env node
/**
 * Workaround for a FLXBL CLI 0.9.0 codegen defect.
 *
 * `flxbl generate` emits relationship helpers like:
 *   list: (options) => this.relationships("Client", id).list("HAS_JOB", options)
 *     as Promise<{ items: HAS_JOBWithJob[]; count: number }>,
 * where the underlying return type is `Promise<{ items: Record<string, unknown>[]; count: number }>`.
 * Under TypeScript strict mode that direct assertion fails with TS2352
 * ("Conversion of type ... may be a mistake"), so a freshly generated client
 * does not typecheck. Widening the assertion through `unknown` is behaviour-
 * neutral and deterministic. Run this after every `flxbl generate`.
 *
 * Re-run `flxbl generate` for schema changes, then: node scripts/patch-generated.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src/flxbl/_generated/client.ts');
if (!fs.existsSync(file)) {
  console.error(`patch-generated: ${file} not found — run \`flxbl generate\` first.`);
  process.exit(1);
}
const before = fs.readFileSync(file, 'utf8');
const after = before.replace(
  /\.list\(("[A-Z_]+"), options\) as Promise<\{ items:/g,
  '.list($1, options) as unknown as Promise<{ items:',
);
const count = (before.match(/\.list\("[A-Z_]+", options\) as Promise<\{/g) || []).length;
if (after === before) {
  console.log('patch-generated: nothing to patch (already clean, or codegen output changed shape).');
  process.exit(0);
}
fs.writeFileSync(file, after);
console.log(`patch-generated: widened ${count} relationship list assertion(s) in src/flxbl/_generated/client.ts`);
