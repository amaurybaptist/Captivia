#!/usr/bin/env node
/**
 * App installable depuis le navigateur : `npm run assets:web` (depuis frontend/).
 *
 *  - icônes du site, dessinées à partir du logo (scripts/brand-mark.mjs) : favicon, icônes `any` et
 *    `maskable`, icône iOS, pictogrammes des raccourcis, logo source `public/brand/captivia-mark.svg` ;
 *  - un manifeste par langue, `public/manifest-<locale>.webmanifest`, traduit depuis `messages/`.
 *
 * À relancer après un changement du logo ou des textes `pwa`, `nav` et `seo` cités ci-dessous
 * (src/lib/__tests__/web-app-manifest.test.ts échoue sinon). Les captures du manifeste viennent de
 * `npm run screenshots:pwa`.
 *
 *   node scripts/make-web-app.mjs --manifests   # manifestes seulement
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOT, LEAF_PATH, TOKEN, VEIN_MIDRIB, VEIN_SIDES, mark, svg } from './brand-mark.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
const DEFAULT_LOCALE = 'fr';

// --- Manifestes -------------------------------------------------------------------------------------

const SCREENSHOTS = [
  { name: 'aujourdhui', form: 'narrow', sizes: '780x1688', label: 'shotToday' },
  { name: 'agenda', form: 'narrow', sizes: '780x1688', label: 'shotAgenda' },
  { name: 'animal', form: 'narrow', sizes: '780x1688', label: 'shotRecord' },
  { name: 'aujourdhui', form: 'wide', sizes: '1280x800', label: 'shotToday' },
];

export function manifestFor(locale, { hasScreenshot = () => true } = {}) {
  const messages = JSON.parse(readFileSync(path.join(root, 'messages', `${locale}.json`), 'utf8'));
  const { pwa, nav, seo, common } = messages;
  const at = (page) => `${locale === DEFAULT_LOCALE ? '' : `/${locale}`}${page}`;
  const shortcut = (name, page, icon) => ({
    name,
    url: at(page),
    icons: [{ src: `/icons/shortcut-${icon}.png`, sizes: '192x192', type: 'image/png' }],
  });
  return {
    name: pwa.name,
    short_name: 'Captivia',
    description: pwa.description,
    lang: locale,
    dir: 'ltr',
    // Identité historique de l'app installée (ancien `start_url`) : la changer créerait une seconde app.
    id: '/',
    start_url: at('/mes-animaux'),
    scope: '/',
    display: 'standalone',
    background_color: TOKEN.paper,
    theme_color: TOKEN.paper,
    categories: ['lifestyle', 'health', 'utilities'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      shortcut(nav.agenda, '/agenda', 'agenda'),
      shortcut(common.myAnimals, '/mes-animaux/liste', 'animals'),
      shortcut(seo.speciesSearchTitle, '/especes', 'species'),
    ],
    screenshots: SCREENSHOTS.map((shot) => ({ ...shot, src: `/images/pwa/${shot.name}-${shot.form}-${locale}.webp` }))
      .filter(({ src }) => hasScreenshot(src))
      .map(({ src, sizes, form, label }) => ({ src, sizes, type: 'image/webp', form_factor: form, label: pwa[label] })),
  };
}

function writeManifests() {
  for (const locale of LOCALES) {
    const manifest = manifestFor(locale, { hasScreenshot: (src) => existsSync(path.join(publicDir, src)) });
    const file = path.join(publicDir, `manifest-${locale}.webmanifest`);
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`[app web] ${path.relative(root, file)}`);
  }
}

// --- Icônes ----------------------------------------------------------------------------------------

/** Pictogrammes des raccourcis, ceux de la navigation (lucide, licence ISC), viewBox 24. */
const GLYPHS = {
  agenda:
    '<path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/><rect width="18" height="18" x="3" y="4" rx="2"/>',
  animals:
    '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
  species:
    '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
};

/** Feuille seule, sans nervures latérales ni pastille : seule lisible à 16 et 32 px. */
const smallMark = `<rect width="1024" height="1024" rx="224" fill="${TOKEN.accent}"/>
  <g transform="translate(512 512) scale(1.32) translate(-512 -512)">
    <path d="${LEAF_PATH}" fill="${TOKEN.paper}"/>
    <path d="M512 400V790" stroke="${TOKEN.accent}" stroke-width="64" stroke-linecap="round" fill="none"/>
  </g>`;

/** Conteneur ICO d'images PNG (accepté par tous les navigateurs actuels). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

async function writeIcons() {
  const { default: sharp } = await import('sharp');
  const colors = { leaf: TOKEN.paper, vein: TOKEN.accent, dot: TOKEN.amber };
  const plain = `<rect width="1024" height="1024" fill="${TOKEN.accent}"/>`;
  const rounded = svg(1024, `<rect width="1024" height="1024" rx="224" fill="${TOKEN.accent}"/>${mark(colors)}`);
  const square = svg(1024, plain + mark(colors));
  // Zone sûre des icônes masquées : disque de 80 %.
  const maskable = svg(1024, plain + mark({ ...colors, scale: 0.78 }));
  const shortcut = (glyph) =>
    svg(
      1024,
      `<rect width="1024" height="1024" rx="512" fill="${TOKEN.paper}"/>
       <g transform="translate(512 512) scale(22) translate(-12 -12)" fill="none" stroke="${TOKEN.accent}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>`,
    );
  const render = (source, size) => sharp(source).resize(size, size, { kernel: 'lanczos3' }).png({ compressionLevel: 9 });
  const write = async (file, source, size, { opaque = false } = {}) => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    const image = render(source, size);
    await (opaque ? image.flatten({ background: TOKEN.accent }).removeAlpha() : image).toFile(target);
    console.log(`[app web] ${file}`);
  };

  await write('public/icons/icon-192.png', rounded, 192);
  await write('public/icons/icon-512.png', rounded, 512);
  await write('public/icons/maskable-192.png', maskable, 192, { opaque: true });
  await write('public/icons/maskable-512.png', maskable, 512, { opaque: true });
  for (const [name, glyph] of Object.entries(GLYPHS)) await write(`public/icons/shortcut-${name}.png`, shortcut(glyph), 192);
  // iOS arrondit lui-même : plein cadre, sans transparence.
  await write('src/app/apple-icon.png', square, 180, { opaque: true });
  await write('public/apple-touch-icon.png', square, 180, { opaque: true });
  await write('src/app/icon.png', rounded, 512);
  // Anciennes adresses, encore envoyées par une API qui n'a pas été republiée.
  await write('public/icon.png', rounded, 192);
  await write('public/icon-512.png', rounded, 512);

  const small = svg(1024, smallMark);
  const images = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await render(small, size).toBuffer() })));
  writeFileSync(path.join(root, 'src/app/favicon.ico'), ico(images));
  console.log('[app web] src/app/favicon.ico');

  writeFileSync(
    path.join(publicDir, 'brand', 'captivia-mark.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="Captivia">
  <rect width="1024" height="1024" fill="${TOKEN.accent}"/>
  <path d="${LEAF_PATH}" fill="${TOKEN.paper}"/>
  <path d="${VEIN_MIDRIB}" stroke="${TOKEN.accent}" stroke-width="34" stroke-linecap="round" fill="none"/>
  <path d="${VEIN_SIDES}" stroke="${TOKEN.accent}" stroke-width="26" stroke-linecap="round" fill="none"/>
  <circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="${TOKEN.amber}"/>
</svg>
`,
  );
  console.log('[app web] public/brand/captivia-mark.svg');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--manifests')) await writeIcons();
  writeManifests();
}
