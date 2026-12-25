#!/usr/bin/env node
/**
 * Budget de poids par page, lu dans la sortie de `next build` (sans navigateur). Pour chaque page
 * suivie : scripts du premier chargement (gzip), HTML pré-rendu en français (gzip) et polices
 * préchargées. Échec (code 1) si un plafond est dépassé ou si une page suivie n'est plus produite.
 *
 * Usage : npm run budget:check [-- --dir <dossier .next>]   (après `npm run build`)
 * Les plafonds sont un peu au-dessus des mesures du moment (docs/CI.md). Relever un plafond est
 * un choix : le dire dans la demande de fusion, avec ce que la page gagne en échange.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** En Ko (1024 octets). `html` absent : page rendue à la demande, sans HTML produit au build. */
export const BUDGETS = {
  '/[locale]': { js: 267, html: 37, fonts: 165 },
  '/[locale]/mes-animaux': { js: 411, html: 52, fonts: 165 },
  '/[locale]/agenda': { js: 342, html: 52, fonts: 165 },
  '/[locale]/mes-animaux/[id]': { js: 334, fonts: 165 },
  '/[locale]/species/[id]': { js: 358, fonts: 165 },
  '/[locale]/habitat': { js: 368, html: 62, fonts: 165 },
  '/[locale]/dangers': { js: 336, html: 86, fonts: 165 },
  '/[locale]/especes': { js: 319, html: 62, fonts: 165 },
  '/[locale]/cgu': { js: 246, html: 21.5, fonts: 165 },
  '/[locale]/garde': { js: 277, html: 12, fonts: 165 },
};

const kb = (bytes) => bytes / 1024;
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function measure(dir, routes) {
  const project = path.dirname(dir);
  const stats = readJson(path.join(dir, 'diagnostics/route-bundle-stats.json'));
  const fonts = readJson(path.join(dir, 'server/next-font-manifest.json')).app;
  const gzipped = new Map();
  const gzipKb = (file) => {
    if (!gzipped.has(file)) gzipped.set(file, kb(gzipSync(readFileSync(file)).length));
    return gzipped.get(file);
  };
  const result = {};
  for (const route of routes) {
    const entry = stats.find((item) => item.route === route);
    if (!entry) continue;
    const chunks = entry.firstLoadChunkPaths.map((chunk) => path.resolve(project, chunk.replace(/^\.next/, path.basename(dir))));
    // Une page est rangée sous son groupe de routes : `[project]/src/app/[locale]/(app)/agenda/page`.
    const fontKey = Object.keys(fonts).find((key) => key.replace(/\/\([^)]*\)/g, '') === `[project]/src/app${route}/page`);
    const html = path.join(dir, 'server/app', `${route.replace('/[locale]', '/fr')}.html`);
    result[route] = {
      js: chunks.reduce((sum, chunk) => sum + gzipKb(chunk), 0),
      html: existsSync(html) ? gzipKb(html) : null,
      fonts: (fontKey ? fonts[fontKey] : []).reduce((sum, font) => sum + kb(readFileSync(path.join(dir, font)).length), 0),
    };
  }
  return result;
}

export function overruns(measures, budgets) {
  const problems = [];
  for (const [route, limits] of Object.entries(budgets)) {
    const found = measures[route];
    if (!found) {
      problems.push(`${route} : page absente du build (renommée ? mettre à jour BUDGETS)`);
      continue;
    }
    for (const [kind, limit] of Object.entries(limits)) {
      if (found[kind] === null) problems.push(`${route} : ${kind} introuvable`);
      else if (found[kind] > limit) problems.push(`${route} : ${kind} ${found[kind].toFixed(1)} Ko, plafond ${limit} Ko`);
    }
  }
  return problems;
}

function main() {
  const at = process.argv.indexOf('--dir');
  const dir = path.resolve(at > 0 ? process.argv[at + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../.next'));
  const budgetsAt = process.argv.indexOf('--budgets');
  const budgets = budgetsAt > 0 ? readJson(process.argv[budgetsAt + 1]) : BUDGETS;
  if (!existsSync(path.join(dir, 'diagnostics/route-bundle-stats.json'))) {
    console.error(`Build introuvable dans ${dir} : lancer d'abord \`npm run build\`.`);
    process.exit(1);
  }
  const measures = measure(dir, Object.keys(budgets));
  console.log('page'.padEnd(30), 'scripts', '  HTML', 'polices  (Ko)');
  for (const [route, found] of Object.entries(measures)) {
    console.log(route.padEnd(30), ...[found.js, found.html, found.fonts].map((value) => (value === null ? '—' : String(Math.round(value))).padStart(6)));
  }
  const problems = overruns(measures, budgets);
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log('Budgets respectés.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
