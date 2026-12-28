/**
 * Manifestes de l'app installable, générés par scripts/make-web-app.mjs. Un échec après un changement
 * de textes ou de logo : `npm run assets:web`.
 */
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const locales = ['fr', 'en', 'es', 'de', 'it', 'pt'];
const PUBLIC = join(process.cwd(), 'public');
const load = (locale: string) => JSON.parse(readFileSync(join(PUBLIC, `manifest-${locale}.webmanifest`), 'utf8'));

/** Dimensions lues dans l'en-tête PNG. */
const pngSize = (file: string) => {
  const data = readFileSync(join(PUBLIC, file));
  return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
};

it.each(locales)('%s : le fichier publié suit les textes traduits', (locale) => {
  const script = `import('${join(process.cwd(), 'scripts/make-web-app.mjs')}').then(async ({ manifestFor }) => {
    const { existsSync } = await import('node:fs');
    process.stdout.write(JSON.stringify(manifestFor('${locale}', { hasScreenshot: (src) => existsSync('${PUBLIC}' + src) })));
  })`;
  expect(load(locale)).toEqual(JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' })));
});

it.each(locales)('%s : démarre sur « Aujourd’hui » dans sa langue, avec des fichiers qui existent', (locale) => {
  const manifest = load(locale);
  const prefix = locale === 'fr' ? '' : `/${locale}`;
  expect(manifest).toMatchObject({ id: '/', scope: '/', lang: locale, display: 'standalone', background_color: '#FFFFFF', theme_color: '#FFFFFF', start_url: `${prefix}/mes-animaux` });
  expect(manifest.icons.every((icon: { src: string }) => icon.src.endsWith('?v=14'))).toBe(true);
  expect(manifest.icons.map((icon: { purpose: string }) => icon.purpose).sort()).toEqual(['any', 'any', 'maskable', 'maskable']);
  const icons = [...manifest.icons, ...manifest.shortcuts.flatMap((shortcut: { icons: object[] }) => shortcut.icons)];
  for (const icon of icons) expect(pngSize(icon.src.split('?')[0])).toBe(icon.sizes);
  for (const shortcut of manifest.shortcuts) expect(shortcut.url.startsWith(`${prefix}/`)).toBe(true);
  for (const shot of manifest.screenshots) expect(existsSync(join(PUBLIC, shot.src))).toBe(true);
  // Fenêtre d'installation enrichie : une capture de téléphone et une d'ordinateur au moins.
  expect(new Set(manifest.screenshots.map((shot: { form_factor: string }) => shot.form_factor))).toEqual(new Set(['narrow', 'wide']));
});
