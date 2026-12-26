// Fills in the file list and version in sw.js from the files themselves.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export function stamped() {
  const files = ['index.html', 'styles.css', 'manifest.webmanifest',
    ...['js', 'vendor', 'icons'].flatMap((d) => readdirSync(new URL(d, root)).filter((f) => /\.(js|png)$/.test(f)).sort().map((f) => `${d}/${f}`))];
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
  const src = readFileSync(new URL('sw.js', root), 'utf8');
  return src.replace(/const VERSION = .*;/, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
    .replace(/const FILES = \[[\s\S]*?\];/, `const FILES = [\n  './',\n${files.filter((f) => f !== 'index.html').map((f) => `  '${f}',`).join('\n')}\n];`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('sw.js', root), stamped());
