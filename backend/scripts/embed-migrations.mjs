// Écrit dist/migrations.json : la liste des migrations attendues par ce build, comparée à la base
// au démarrage (src/config/migrations-guard.ts).
import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const names = readdirSync(join(root, 'prisma', 'migrations'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
writeFileSync(join(root, 'dist', 'migrations.json'), `${JSON.stringify(names)}\n`);
console.log(`dist/migrations.json : ${names.length} migrations`);
