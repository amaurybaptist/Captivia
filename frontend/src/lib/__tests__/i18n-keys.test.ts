/**
 * Un texte retiré des messages mais encore appelé s'affiche sous son nom de clé (« grade.xxx »).
 * Lecture statique : chaque clé écrite en toutes lettres doit exister en français (la parité des
 * autres langues est vérifiée par `i18n-parity`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import fr from '../../../messages/fr.json';

const SRC = join(__dirname, '../..');

function has(key: string): boolean {
  let node: unknown = fr;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return true;
}

const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.tsx?$/.test(name) && !/__tests__|\.test\./.test(name))
  .map((name) => ({ path: join(SRC, name), text: readFileSync(join(SRC, name), 'utf8') }));

/** `const t = useTranslations('ns')`, `const [x, t] = …getTranslations({ namespace: 'ns' })`. */
const NAMESPACE = /(?:useTranslations|getTranslations)\((?:\s*'([\w.]+)'|[^)]*?namespace:\s*'([\w.]+)'|([^)]*))/g;
const namespacesOf = (text: string) => [...text.matchAll(NAMESPACE)].map((m) => m[1] ?? m[2] ?? '');

/** Un `t` reçu en argument vient d'un fichier voisin : on accepte les espaces de noms du dossier. */
const byFolder = new Map<string, Set<string>>();
for (const { path, text } of files) {
  const folder = byFolder.get(dirname(path)) ?? new Set<string>();
  namespacesOf(text).forEach((ns) => folder.add(ns));
  byFolder.set(dirname(path), folder);
}

it('chaque texte appelé existe', () => {
  let calls = 0;
  const missing: string[] = [];
  for (const { path, text } of files) {
    if (namespacesOf(text).length === 0) continue;
    const spaces = [...byFolder.get(dirname(path))!];
    for (const [, key] of text.matchAll(/(?<![\w.])t(?:[A-Z]\w*)?(?:\.rich|\.raw|\.markup)?\(\s*'([\w-]+(?:\.[\w-]+)*)'/g)) {
      calls += 1;
      if (!spaces.some((ns) => has(ns ? `${ns}.${key}` : key))) missing.push(`${relative(SRC, path)} : ${key}`);
    }
  }
  expect(missing).toEqual([]);
  expect(calls).toBeGreaterThan(2000);
});
