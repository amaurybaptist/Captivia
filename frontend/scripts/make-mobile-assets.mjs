#!/usr/bin/env node
/**
 * Sources graphiques des applications mobiles (W6-10, MOB-02) — LOGO MAÎTRE (décision D-15).
 *
 * Produit, de façon reproductible, les fichiers attendus par `@capacitor/assets` :
 *   mobile/assets/icon-only.png        1024², opaque, plein cadre (icône iOS, Play Store)
 *   mobile/assets/icon-foreground.png  1024², transparent, motif dans la zone sûre (adaptatif Android)
 *   mobile/assets/icon-background.png  1024², fond ivoire (adaptatif Android)
 *   mobile/assets/splash.png           2732², papier clair
 *   mobile/assets/splash-dark.png      2732², encre sombre
 *   mobile/assets/store/play-icon-512.png   512², icône haute résolution de la Play Console
 * et l'icône de notification Android (silhouette blanche, fond transparent) :
 *   mobile/android/app/src/main/res/drawable-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_stat_captivia.png
 *
 * Le motif vectoriel retenu figure dans src/components/ui/brand-mark.json. Il conserve
 * ses couleurs sur les fonds clair et sombre, et reste dans la zone sûre Android.
 *
 * Usage (depuis frontend/) :
 *   npm run assets:mobile:sources     # écrit les PNG ci-dessus
 *   npm run assets:mobile             # puis, APRÈS `npx cap add android|ios` : génère les ressources natives
 *
 * Dépendance : `sharp` (déjà présent dans node_modules, installé par Next.js).
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOKEN, mark, notificationMark, svg } from './brand-mark.mjs';

let sharp;
try {
  ({ default: sharp } = await import('sharp'));
} catch {
  console.error('[assets] `sharp` est introuvable : lancez `npm ci` (ou `npm i -D sharp`) dans frontend/.');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = path.join(root, 'mobile', 'assets');
const resDir = path.join(root, 'mobile', 'android', 'app', 'src', 'main', 'res');

const png = (buffer) => sharp(buffer).png({ compressionLevel: 9 });

async function write(file, pipeline) {
  mkdirSync(path.dirname(file), { recursive: true });
  await pipeline.toFile(file);
  console.log(`[assets] ${path.relative(root, file)}`);
}

// --- Icônes -----------------------------------------------------------------------------------

// iOS refuse la transparence : plein cadre, sans coins arrondis (iOS les applique).
const iconOnly = svg(
  1024,
  `<rect width="1024" height="1024" fill="${TOKEN.brandBg}"/>` +
    mark(),
);
await write(path.join(assetsDir, 'icon-only.png'), png(iconOnly).flatten({ background: TOKEN.brandBg }).removeAlpha());

// Android adaptatif : 108 dp dont 72 dp visibles (zone sûre = cercle de 66 %) → motif réduit à 78 %.
await write(
  path.join(assetsDir, 'icon-foreground.png'),
  png(svg(1024, mark({ scale: 0.78 }))),
);
await write(
  path.join(assetsDir, 'icon-background.png'),
  png(svg(1024, `<rect width="1024" height="1024" fill="${TOKEN.brandBg}"/>`)).removeAlpha(),
);

await write(
  path.join(assetsDir, 'store', 'play-icon-512.png'),
  sharp(path.join(assetsDir, 'icon-only.png')).resize(512, 512).png({ compressionLevel: 9 }),
);

// --- Écrans de lancement (2732², motif centré dans la zone sûre de ~1200 px) ------------------------

const splash = (bg) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
       <rect width="2732" height="2732" fill="${bg}"/>
       <g transform="translate(1366 1366) scale(1.5) translate(-512 -512)">
         ${mark()}
       </g>
     </svg>`,
  );
await write(path.join(assetsDir, 'splash.png'), png(splash(TOKEN.paper)).removeAlpha());
await write(
  path.join(assetsDir, 'splash-dark.png'),
  png(splash(TOKEN.inkDark)).removeAlpha(),
);

// --- Icône de notification Android : silhouette blanche, nervures évidées, fond transparent -------------
// (Android ne garde que le canal alpha et teinte l'icône avec `iconColor` de capacitor.config.ts.)

const statSource = await sharp(svg(1024, notificationMark)).png().toBuffer();
const sizes = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 };
for (const [bucket, px] of Object.entries(sizes)) {
  await write(
    path.join(resDir, `drawable-${bucket}`, 'ic_stat_captivia.png'),
    sharp(statSource).resize(px, px, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }),
  );
}

// Ressources Android versionnées : les variantes adaptative, classique et ronde.
const launcherSizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const foreground = svg(1024, mark({ scale: 0.78 }));
const legacy = svg(1024, `<rect width="1024" height="1024" rx="224" fill="${TOKEN.brandBg}"/>${mark()}`);
const round = svg(1024, `<circle cx="512" cy="512" r="512" fill="${TOKEN.brandBg}"/>${mark()}`);
for (const [bucket, px] of Object.entries(launcherSizes)) {
  const folder = path.join(resDir, `mipmap-${bucket}`);
  await write(path.join(folder, 'ic_launcher.png'), sharp(legacy).resize(px, px).png({ compressionLevel: 9 }));
  await write(path.join(folder, 'ic_launcher_round.png'), sharp(round).resize(px, px).png({ compressionLevel: 9 }));
  await write(path.join(folder, 'ic_launcher_foreground.png'), sharp(foreground).resize(px * 2.25, px * 2.25).png({ compressionLevel: 9 }));
  await write(path.join(folder, 'ic_launcher_monochrome.png'), sharp(svg(1024, `<g transform="translate(512 512) scale(.72) translate(-512 -512)">${notificationMark}</g>`)).resize(px * 2.25, px * 2.25).png({ compressionLevel: 9 }));
}

console.log('[assets] terminé.');
