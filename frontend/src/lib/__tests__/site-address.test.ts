import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { STATIC_CACHE, isPreviewDeploy } from '@/lib/http-headers';
import { buildPageMetadata } from '@/lib/seo';
import { webPageUrl } from '@/lib/site-url';
import { routing } from '../../../i18n/routing';

const SITE = 'https://captivia.net';
const netlify = readFileSync(path.resolve(__dirname, '../../../../netlify.toml'), 'utf8');

/** Valeur de Cache-Control déclarée dans netlify.toml pour un chemin. */
function netlifyCache(folder: string): string | undefined {
  const block = netlify.split('[[headers]]').find((part) => part.includes(`for = "${folder}"`));
  return block?.match(/Cache-Control = "([^"]+)"/)?.[1];
}

// Plan du site relu comme au build : sans API, les pages du site seules.
beforeAll(() => {
  process.env.NEXT_PHASE = 'phase-production-build';
});
afterAll(() => {
  delete process.env.NEXT_PHASE;
});

describe('adresse publique unique du site', () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  beforeEach(() => delete process.env.NEXT_PUBLIC_SITE_URL);
  afterAll(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  });

  it('robots.txt et le sitemap annoncent captivia.net', async () => {
    const rules = robots();
    expect(rules.sitemap).toBe(`${SITE}/sitemap.xml`);
    expect(rules.host).toBe(SITE);

    const entries = await sitemap();
    expect(entries.length).toBeGreaterThan(routing.locales.length);
    for (const entry of entries) {
      expect(new URL(entry.url).origin).toBe(SITE);
      for (const href of Object.values(entry.alternates?.languages ?? {})) {
        expect(new URL(href as string).origin).toBe(SITE);
      }
    }
  });

  it('canonical et OpenGraph se résolvent sur captivia.net', () => {
    const { alternates, openGraph } = buildPageMetadata({ locale: 'en', path: '/magasin' });
    expect(new URL(String(alternates?.canonical), SITE).href).toBe(`${SITE}/en/magasin`);
    expect(new URL(String(openGraph?.url), SITE).href).toBe(`${SITE}/en/magasin`);
  });

  it('les liens ouverts depuis l’app mobile aussi', () => {
    expect(webPageUrl('de', '/cgu')).toBe(`${SITE}/de/cgu`);
  });

  it('le middleware ne publie pas un second jeu de hreflang avec l’hôte de la requête', () => {
    expect(routing.alternateLinks).toBe(false);
  });

  it('netlify.toml construit avec captivia.net et y renvoie l’ancienne adresse', () => {
    expect(netlify).toContain(`NEXT_PUBLIC_SITE_URL = "${SITE}"`);
    const redirect = netlify.split('[[redirects]]')[1];
    expect(redirect).toContain('from = "https://captivia-app.netlify.app/*"');
    expect(redirect).toContain(`to = "${SITE}/:splat"`);
    expect(redirect).toContain('status = 301');
    expect(redirect).toContain('force = true');
  });
});

describe('aperçus de PR', () => {
  it.each([
    ['deploy-preview', true],
    ['branch-deploy', true],
    ['production', false],
    // Docker, développement, e2e : pas de contexte Netlify.
    [undefined, false],
    ['', false],
  ])('contexte %s : hors des moteurs = %s', (context, expected) => {
    expect(isPreviewDeploy(context)).toBe(expected);
  });
});

describe('cache des fichiers de public/', () => {
  it.each(Object.entries(STATIC_CACHE))('%s : même durée dans netlify.toml', (folder, value) => {
    expect(netlifyCache(folder)).toBe(value);
  });

  it('seul un nom à empreinte est conservé sans relecture', () => {
    const immutable = Object.entries(STATIC_CACHE)
      .filter(([, value]) => value.includes('immutable'))
      .map(([folder]) => folder);
    expect(immutable).toEqual(['/quiz/images/*']);
  });

  it('chaque image du quiz porte l’empreinte de son contenu : changer l’image change son nom', () => {
    const folder = path.resolve(__dirname, '../../../public/quiz/images');
    const files = existsSync(folder) ? readdirSync(folder) : [];
    expect(files.filter((name) => !/-[0-9a-f]{10}\.(avif|jpe?g|png|webp)$/.test(name))).toEqual([]);
  });

  it('le service worker est relu à chaque visite', () => {
    expect(netlifyCache('/sw.js')).toBe('public, max-age=0, must-revalidate');
  });
});
