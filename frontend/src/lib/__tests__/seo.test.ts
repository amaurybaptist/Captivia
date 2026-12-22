import { existsSync } from 'node:fs';
import path from 'node:path';
import { buildPageMetadata, defaultShareImage } from '../seo';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

jest.mock('next-intl/server', () => ({ getTranslations: jest.fn() }));
jest.mock('next-intl', () => ({ hasLocale: () => true }));
jest.mock('next-intl/routing', () => ({ defineRouting: (routing: unknown) => routing }));

// Plan du site relu comme au build : sans API, les pages du site seules.
beforeAll(() => {
  process.env.NEXT_PHASE = 'phase-production-build';
});
afterAll(() => {
  delete process.env.NEXT_PHASE;
});

describe('buildPageMetadata', () => {
  it('sans adresse, n’annonce ni canonical ni hreflang : surtout pas ceux de l’accueil', () => {
    const metadata = buildPageMetadata({ locale: 'fr', title: 'Réglages' });
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph).not.toHaveProperty('url');
  });

  it('avec une adresse, canonical et hreflang sont ceux de la page', () => {
    const metadata = buildPageMetadata({ locale: 'de', path: '/jeu' });
    expect(metadata.alternates?.canonical).toBe('/de/jeu');
    expect(metadata.alternates?.languages).toMatchObject({ fr: '/jeu', en: '/en/jeu', 'x-default': '/jeu' });
  });

  it('toute page a une image de partage, la sienne ou celle du site', () => {
    const byDefault = buildPageMetadata({ locale: 'it', path: '/jeu' });
    expect(byDefault.openGraph?.images).toEqual([expect.objectContaining({ url: '/it/og.jpg', width: 1200, height: 630 })]);
    expect(byDefault.twitter).toMatchObject({ card: 'summary_large_image' });

    const own = buildPageMetadata({ locale: 'it', path: '/species/1', image: { url: '/og/especes/boa.jpg', alt: 'Boa' } });
    expect(own.openGraph?.images).toEqual([expect.objectContaining({ url: '/og/especes/boa.jpg', alt: 'Boa' })]);
    expect(defaultShareImage('es').url).toBe('/es/og.jpg');
  });
});

describe('robots et sitemap', () => {
  it('seule l’API est fermée : une page noindex doit rester lisible pour être retirée', () => {
    expect(robots().rules).toEqual({ userAgent: '*', allow: '/', disallow: ['/api/'] });
  });

  it('chaque adresse est unique et mène à une page du dépôt', async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    const french = urls.map((url) => new URL(url).pathname).filter((pathname) => !/^\/(en|es|de|it|pt)(\/|$)/.test(pathname));
    expect(french).toEqual(expect.arrayContaining(['/', '/habitat', '/jeu', '/accessibilite']));
    const root = path.join(process.cwd(), 'src', 'app', '[locale]');
    for (const pathname of french) {
      expect(['(app)', '(marketing)'].some((group) => existsSync(path.join(root, group, pathname, 'page.tsx')))).toBe(true);
    }
  });
});
