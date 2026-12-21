import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');

async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    await fs.copyFile(path.join(src, entry.name), path.join(dst, entry.name));
  }
}

await copyDir(path.join(repoRoot, 'config'), path.join(webRoot, 'public', 'config'));
await copyDir(path.join(repoRoot, 'data'), path.join(webRoot, 'public', 'data'));
console.log('Dados e configs sincronizados em web/public/');
