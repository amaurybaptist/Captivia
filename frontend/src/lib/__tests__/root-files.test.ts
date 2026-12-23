import { readdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT_FILES } from '../root-files';

/** Adresse publique des fichiers de métadonnées écrits en code. */
const GENERATED: Record<string, string> = { 'manifest.ts': 'manifest.webmanifest', 'robots.ts': 'robots.txt', 'sitemap.ts': 'sitemap.xml' };

const files = (dir: string) =>
  readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);

it('chaque fichier servi à la racine est connu du middleware, et aucun autre', () => {
  const metadata = files('src/app').flatMap((name) => GENERATED[name] ?? (/\.(ico|png|svg|jpg)$/.test(name) ? name : []));
  expect([...ROOT_FILES].sort()).toEqual([...new Set([...files('public'), ...metadata])].sort());
});
