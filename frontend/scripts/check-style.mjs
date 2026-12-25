#!/usr/bin/env node
/**
 * Garde-fou du système visuel (docs/DESIGN.md § 9), depuis frontend/ :
 *
 *   npm run style:check                    src/ et mobile/, hors tests
 *   npm run style:check -- <fichier>…      ces fichiers seulement
 *
 * Refuse les restes de l'ancien style : variante sombre, couleurs Tailwind brutes, dégradés, grands
 * rayons, ombres floues, verre dépoli, capitales espacées, anciennes variables. Seule liste de ces motifs : la CI et `npm run check` lancent ce fichier.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROPERTIES = 'bg|text|border|ring|outline|fill|stroke|from|via|to|divide|decoration|placeholder|shadow';
const COLORS =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

const FORBIDDEN = new RegExp(
  [
    'dark:',
    String.raw`\b(${PROPERTIES})-(${COLORS})-[0-9]{2,3}\b`,
    String.raw`\b(bg|text|border)-(white|black)\b`,
    'bg-gradient-',
    String.raw`\brounded-(lg|xl|2xl|3xl)\b`,
    String.raw`\bshadow-(sm|md|lg|xl|2xl)\b`,
    'backdrop-blur',
    String.raw`\buppercase\b`,
    'tracking-(wider|widest)',
    String.raw`var\(--captivia-`,
  ].join('|'),
);

/** Lignes fautives d'un texte : `[{ line, match }]`. */
function forbiddenStyles(text) {
  return text.split('\n').flatMap((content, index) => {
    const match = content.match(FORBIDDEN)?.[0];
    return match ? [{ line: index + 1, match }] : [];
  });
}

/** Fichiers à lire : suivis par git ou nouveaux, jamais les copies produites par un build. */
function sources(root) {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', 'src', 'mobile'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((file) => /\.(ts|tsx|css)$/.test(file) && !/(^|\/)__tests__\/|\.test\./.test(file) && existsSync(path.join(root, file)));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const named = process.argv.slice(2);
const files = named.length > 0 ? named : sources(root);
if (files.length === 0) throw new Error('Aucun fichier à contrôler : lancer la commande dans le dépôt git.');
const found = files.flatMap((file) =>
  forbiddenStyles(readFileSync(path.resolve(root, file), 'utf8')).map(({ line, match }) => `${file}:${line} : « ${match} »`),
);
if (found.length > 0) {
  console.error(found.join('\n'));
  console.error(`${found.length} motif(s) hors système visuel : voir frontend/docs/DESIGN.md § 9.`);
  process.exitCode = 1;
} else {
  console.log(`Aucun motif interdit (${files.length} fichiers).`);
}
