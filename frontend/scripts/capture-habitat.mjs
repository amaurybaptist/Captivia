#!/usr/bin/env node
/**
 * Vues de l'atelier d'habitat affichées sur l'accueil : la vraie scène 3D, à la taille conseillée de
 * l'espèce, photographiée une fois. L'accueil la montre ainsi sans charger Three.js.
 *
 *   npm run dev   (ou un build de production), puis
 *   node scripts/capture-habitat.mjs http://localhost:3000
 *
 * À relancer quand la scène, une espèce montrée ou sa taille change : le test
 * `src/components/landing/__tests__/habitat-captures.test.ts` signale une vue périmée.
 * Fond transparent, pour poser la même image sur le papier clair et sur le thème sombre.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'images', 'habitat');
const captures = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'components', 'landing', 'habitat-captures.json'), 'utf8'));
const base = process.argv[2] ?? 'http://localhost:3000';
const WIDTHS = [480, 960];

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--host-resolver-rules=MAP localhost 127.0.0.1'],
});
fs.mkdirSync(OUT, { recursive: true });

for (const [id, { width, depth, height }] of Object.entries(captures)) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: 'fr-FR', deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await page.goto(`${base}/habitat?espece=${id}&l=${width}&p=${depth}&h=${height}`, { waitUntil: 'load' });
  await page.waitForSelector('.habitat-studio-canvas canvas', { timeout: 60_000 });
  await page.waitForTimeout(3000);
  // Sans repères ni cotes : les valeurs sont écrites à côté de l'image, dans la langue du lecteur.
  await page.getByRole('button', { name: 'Repères' }).click();
  await page.addStyleTag({
    content: `
      *, *::before, *::after { background: transparent !important; border-color: transparent !important; box-shadow: none !important; }
      body * { visibility: hidden; }
      .habitat-studio-canvas { position: fixed !important; inset: 0 !important; z-index: 9999; width: 1200px !important; height: 900px !important; }
      .habitat-studio-canvas canvas { visibility: visible !important; }
    `,
  });
  await page.waitForTimeout(6000);
  const shot = await page.screenshot({ omitBackground: true, type: 'png' });
  const trimmed = await sharp(shot).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 6 }).toBuffer();
  const { width: w, height: h } = await sharp(trimmed).metadata();
  for (const size of WIDTHS) {
    const image = sharp(trimmed).resize({ width: size });
    await image.clone().avif({ quality: 58, effort: 6 }).toFile(path.join(OUT, `${id}-${size}.avif`));
    await image.clone().webp({ quality: 76, alphaQuality: 80, effort: 6 }).toFile(path.join(OUT, `${id}-${size}.webp`));
  }
  console.log(`${id} : ${w}×${h}, ratio ${(w / h).toFixed(4)}`);
  await page.close();
}
await browser.close();
