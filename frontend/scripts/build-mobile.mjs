#!/usr/bin/env node
/**
 * Build de l'app mobile (W6-02, D-11) : export statique Next.js dans `out/`, embarqué par Capacitor.
 *
 *   npm run build:mobile && npx cap sync
 *
 * Étapes (voir docs/MOBILE.md) :
 *  1. Écarte temporairement les fichiers serveur incompatibles avec `output: 'export'`
 *     (route API, middleware next-intl, 404 du site, images de partage, layout SEO de species/[id]).
 *  2. Copie les overlays de `mobile/app/**` dans `src/app/**` (routes à query `detail?id=`,
 *     paramètres factices des routes dynamiques).
 *  3. `next build` avec MOBILE_BUILD=1 (next.config.ts → output: 'export', trailingSlash…).
 *  4. Restaure TOUJOURS l'arborescence (finally + signaux ; journal de reprise si le process est tué).
 *  5. Post-traitement de `out/` : `index.html` racine (amorce : redirection vers la locale, repli SPA
 *     de Capacitor), CSP en <meta> (MOB-16, W4-08 : hachages des scripts inline de CHAQUE page, sans
 *     'unsafe-inline' ni 'unsafe-eval') et normalisation d'URL injectées dans chaque page.
 *
 *   node scripts/build-mobile.mjs --restore   # restaure après un build interrompu (kill -9…)
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { APP_HOME, bootstrapScript } from './mobile-bootstrap.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out');
const OVERLAY_DIR = path.join(ROOT, 'mobile', 'app');
const APP_DIR = path.join(ROOT, 'src', 'app');
const JOURNAL = path.join(ROOT, 'mobile', '.build-journal.json');
/**
 * Sauvegarde des fichiers écartés : dans le dépôt (gitignoré), pas dans os.tmpdir() que le
 * système peut purger pendant un long build ou entre un kill -9 et la reprise.
 */
const STASH = path.join(ROOT, 'mobile', '.build-stash');

/** Fichiers web écartés le temps du build mobile (chemins relatifs à frontend/). */
const EXCLUDED = [
  'src/proxy.ts', // middleware next-intl : aucun serveur dans l'app (localePrefix 'always' + amorce)
  'src/app/.well-known', // fichiers d'association Universal Links / App Links : servis par le site, pas par l'app
  'src/app/global-not-found.tsx', // 404 du site : lit la langue dans les en-têtes, donc un serveur
  'src/app/[locale]/(app)/species/[id]/layout.tsx', // métadonnées SEO via l'API → remplacé par l'overlay
  'src/app/[locale]/(app)/mes-animaux/[id]/layout.tsx', // textes de la fiche, sans objet ici → remplacé par l'overlay
  'src/app/[locale]/(marketing)/page.tsx', // page d'accueil commerciale → l'overlay renvoie vers « Aujourd'hui »
  'src/app/[locale]/(marketing)/animal-public/[slug]/layout.tsx', // aperçu de lien du site → remplacé par l'overlay
  // Routes de métadonnées web (SEO) : sans objet dans l'app, et refusées par l'export
  // tant qu'elles ne déclarent pas `dynamic = 'force-static'`.
  'src/app/robots.ts',
  'src/app/sitemap.ts',
  'src/app/[locale]/IntlProvider.tsx', // textes recopiés dans chaque page → un fichier par langue (overlay)
  // Images de partage (next/og, composées au build) : l'app partage des liens vers le site.
  'src/app/[locale]/og.jpg',
  'src/app/og',
];

const PLACEHOLDER_SEGMENT = '/_/';

const log = (msg) => console.log(`[build:mobile] ${msg}`);

function readLocales() {
  const src = fs.readFileSync(path.join(ROOT, 'i18n', 'routing.ts'), 'utf8');
  const locales = [...(src.match(/locales:\s*\[([^\]]+)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
  const defaultLocale = src.match(/defaultLocale:\s*'([a-z-]+)'/)?.[1];
  if (!locales.length || !defaultLocale) throw new Error('Locales introuvables dans i18n/routing.ts');
  return { locales, defaultLocale };
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full) : [full];
  });
}

// --- 1/2/4 : préparation et restauration de l'arborescence -------------------------------------

function writeJournal(journal) {
  fs.writeFileSync(JOURNAL, JSON.stringify(journal, null, 2));
}

function restore() {
  if (!fs.existsSync(JOURNAL)) return false;
  const journal = JSON.parse(fs.readFileSync(JOURNAL, 'utf8'));
  for (const rel of [...journal.added].reverse()) {
    fs.rmSync(path.join(ROOT, rel), { recursive: true, force: true });
    // Supprime les dossiers devenus vides créés pour l'overlay.
    let dir = path.dirname(path.join(ROOT, rel));
    while (dir.startsWith(APP_DIR) && dir !== APP_DIR && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
      dir = path.dirname(dir);
    }
  }
  const stash = journal.stash ?? STASH;
  const missing = [];
  for (const rel of journal.moved) {
    const backup = path.join(stash, rel);
    const target = path.join(ROOT, rel);
    if (!fs.existsSync(backup)) {
      // Déjà restauré (reprise après un arrêt en fin de restauration) : rien à faire.
      if (!fs.existsSync(target)) missing.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(backup, target, { recursive: true });
  }
  if (missing.length > 0) {
    // Échec bruyant : le journal et la sauvegarde restent en place pour une reprise manuelle.
    throw new Error(
      `[build:mobile] restauration impossible, sauvegarde absente pour : ${missing.join(', ')} ` +
        `(sauvegarde attendue dans ${path.relative(ROOT, stash)} ; récupérez ces fichiers avec git avant de relancer)`,
    );
  }
  // Journal d'abord : une sauvegarde orpheline (sans journal) est sans risque et purgée au build suivant.
  fs.rmSync(JOURNAL, { force: true });
  fs.rmSync(stash, { recursive: true, force: true });
  log('arborescence web restaurée');
  return true;
}

function prepare() {
  // Sans journal, une sauvegarde restante vient d'une restauration terminée : on la purge.
  fs.rmSync(STASH, { recursive: true, force: true });
  fs.mkdirSync(STASH, { recursive: true });
  const stash = STASH;
  const journal = { stash, moved: [], added: [] };
  writeJournal(journal);

  for (const rel of EXCLUDED) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    fs.cpSync(abs, path.join(stash, rel), { recursive: true });
    journal.moved.push(rel);
    writeJournal(journal); // journal à jour AVANT la suppression
    fs.rmSync(abs, { recursive: true, force: true });
  }

  for (const file of listFiles(OVERLAY_DIR)) {
    const rel = path.relative(ROOT, path.join(APP_DIR, path.relative(OVERLAY_DIR, file)));
    const target = path.join(ROOT, rel);
    if (fs.existsSync(target)) {
      throw new Error(`L'overlay ${rel} existe déjà dans src/app : ajoutez-le à EXCLUDED ou renommez-le.`);
    }
    journal.added.push(rel);
    writeJournal(journal);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }
  log(`${journal.moved.length} fichier(s) écarté(s), ${journal.added.length} overlay(s) ajouté(s)`);
}

// --- 5 : post-traitement de out/ ---------------------------------------------------------------

/**
 * Charge le module pur src/lib/csp.ts (source unique de la CSP, partagée avec next.config.ts et
 * testée) : transpilé à la volée par TypeScript, sans dépendre du support .ts de Node.
 */
async function loadCspModule() {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'csp.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

/** Hachage CSP (`sha256-…`) du contenu exact d'un script inline. */
function scriptHash(content) {
  return `sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}`;
}

/** Types de <script> exécutés par le navigateur (les blocs de données, ex. JSON-LD, ne le sont pas). */
const EXECUTABLE_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);

/** Hachages de tous les scripts inline exécutables d'une page (charge RSC `self.__next_f`…). */
function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const [, attrs, content] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? '').toLowerCase();
    if (!EXECUTABLE_SCRIPT_TYPES.has(type)) continue;
    hashes.add(scriptHash(content));
  }
  return [...hashes];
}

/**
 * CSP de l'app (MOB-16, W4-08) : mêmes directives que l'en-tête du site (src/lib/csp.ts, cible
 * `mobile` : origines Capacitor, pas de frame-ancestors, sans effet en <meta>), mais script-src
 * sans 'unsafe-inline' — chaque page reçoit les hachages de SES scripts inline, calculés ici
 * puisque l'export est entièrement statique.
 */
function cspFactory({ buildCsp, apiOrigin }) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  const mediaBaseUrl = process.env.NEXT_PUBLIC_MEDIA_BASE_URL;
  if (!apiOrigin(apiUrl)) log('AVERTISSEMENT : NEXT_PUBLIC_API_URL absent ou invalide, connect-src limité à self');
  return (scriptHashes) => buildCsp({ target: 'mobile', apiUrl, sentryDsn, mediaBaseUrl, scriptHashes });
}

/**
 * Injecté en tête de chaque page : Capacitor sert `index.html` racine pour toute URL sans extension,
 * l'amorce recharge donc `/<locale>/<page>/index.html` ; on rétablit l'URL canonique
 * (`/<locale>/<page>/`) AVANT l'hydratation du routeur Next, et on mémorise la locale.
 */
const PAGE_SHIM =
  "(function(){try{var l=location,p=l.pathname;if(/\\/index\\.html$/.test(p)){p=p.slice(0,-10)||'/';" +
  "history.replaceState(history.state,'',p+l.search+l.hash)}var m=/^\\/([a-z]{2})(\\/|$)/.exec(p);" +
  "if(m)localStorage.setItem('captivia.locale',m[1])}catch(e){}})();";

export function bootstrapHtml({ locales, defaultLocale, routes, cspFor }) {
  const script = bootstrapScript({ locales, defaultLocale, routes });
  return `<!DOCTYPE html>
<html lang="${defaultLocale}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${cspFor([scriptHash(script)])}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Captivia</title>
<style>html,body{margin:0;min-height:100%;background:#ffffff}html[data-theme=natural],html[data-theme=natural] body{background:#f6f3ec}html[data-theme=dark],html[data-theme=dark] body{background:#121714}</style>
<!-- Amorce de l'app (scripts/build-mobile.mjs) : / → /<locale>/mes-animaux/, routes dynamiques → routes à query. -->
<script>${script}</script>
</head>
<body></body>
</html>
`;
}

/**
 * Fichiers de `public/` sans usage dans l'app : service worker du Web Push (remplacé par les rappels et
 * le push natifs), manifestes et captures de l'installation web, textes rédigés pour le dépôt, et images AVIF. L'app n'utilise que les WebP
 * (`src/content/photos.ts`), lus par toutes les WebViews visées, iOS 14 et 15 compris.
 */
function pruneOut() {
  let bytes = 0;
  for (const file of listFiles(OUT)) {
    const rel = path.relative(OUT, file).split(path.sep).join('/');
    if (rel !== 'sw.js' && !/\.(avif|md|webmanifest)$|^images\/pwa\//.test(rel)) continue;
    bytes += fs.statSync(file).size;
    fs.rmSync(file);
  }
  log(`${(bytes / 1e6).toFixed(1)} Mo de fichiers propres au site retirés`);
}

/** Poids de l'export par dossier, du plus lourd au plus léger (Google Play refuse plus de 200 Mo). */
function reportWeight() {
  const sizes = new Map();
  for (const file of listFiles(OUT)) {
    const [top] = path.relative(OUT, file).split(path.sep);
    sizes.set(top, (sizes.get(top) ?? 0) + fs.statSync(file).size);
  }
  const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} Mo`;
  const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
  const top = [...sizes].sort((a, b) => b[1] - a[1]).slice(0, 12);
  log(`poids de out/ : ${mb(total)} (${top.map(([name, size]) => `${name} ${mb(size)}`).join(', ')})`);
}

async function postProcess() {
  const { locales, defaultLocale } = readLocales();
  const missing = locales.filter((l) => !fs.existsSync(path.join(OUT, l, 'index.html')));
  if (missing.length) throw new Error(`Export incomplet : out/<locale>/index.html manquant pour ${missing.join(', ')}`);
  if (fs.existsSync(path.join(OUT, 'index.html'))) throw new Error('out/index.html existe déjà (route racine inattendue)');

  pruneOut();

  const cspFor = cspFactory(await loadCspModule());
  const shimHash = scriptHash(PAGE_SHIM);
  const htmlFiles = listFiles(OUT).filter((f) => f.endsWith('.html'));
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const csp = cspFor([shimHash, ...inlineScriptHashes(html)]);
    const head = `<meta http-equiv="Content-Security-Policy" content="${csp}"/><script>${PAGE_SHIM}</script>`;
    // Après la déclaration de charset (qui doit rester dans les 1 024 premiers octets), sinon après <head>.
    const anchor = html.match(/<meta charset="utf-8"\s*\/?>/i) ?? html.match(/<head>/i);
    if (!anchor) throw new Error(`<head> introuvable dans ${path.relative(ROOT, file)}`);
    const at = anchor.index + anchor[0].length;
    fs.writeFileSync(file, html.slice(0, at) + head + html.slice(at));
  }

  const localeRoot = path.join(OUT, defaultLocale);
  const routes = listFiles(localeRoot)
    .filter((f) => path.basename(f) === 'index.html')
    .map((f) => `/${path.relative(localeRoot, path.dirname(f)).split(path.sep).join('/')}/`.replace(/^\/\/$/, '/'))
    .filter((r) => !r.includes(PLACEHOLDER_SEGMENT))
    .sort();
  if (!routes.includes(APP_HOME)) throw new Error(`Écran d'arrivée absent de l'export : ${APP_HOME}`);
  fs.writeFileSync(path.join(OUT, 'index.html'), bootstrapHtml({ locales, defaultLocale, routes, cspFor }));
  log(`${htmlFiles.length} page(s) HTML traitées, ${routes.length} route(s) par locale, amorce out/index.html écrite`);
  reportWeight();
}

// --- main ----------------------------------------------------------------------------------------

async function main() {
  if (process.argv.includes('--restore')) {
    if (!restore()) log('rien à restaurer');
    return;
  }
  if (restore()) log('build précédent interrompu : restauration effectuée avant de reprendre');

  const onSignal = (sig) => {
    try {
      restore();
    } finally {
      process.exit(sig === 'SIGINT' ? 130 : 143);
    }
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  let status = 1;
  try {
    prepare();
    fs.rmSync(OUT, { recursive: true, force: true });
    const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
    const res = spawnSync(process.execPath, [nextBin, 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, MOBILE_BUILD: '1', NEXT_PUBLIC_MOBILE_BUILD: '1' },
    });
    status = res.status ?? 1;
  } finally {
    restore();
  }
  if (status !== 0) {
    console.error(`[build:mobile] échec de next build (code ${status})`);
    process.exit(status);
  }
  await postProcess();
  log('terminé : lancez `npx cap sync` pour copier out/ dans les projets natifs');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
