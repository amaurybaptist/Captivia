import { expect, test } from '@playwright/test';

/** Adresse publique unique : ce que lisent les moteurs de recherche, sur le site tel qu'il est servi. */
const SITE = 'https://captivia.net';
const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];

for (const locale of LOCALES) {
  test(`${locale} : langue, adresse canonique et hreflang`, async ({ page }) => {
    const path = locale === 'fr' ? '/' : `/${locale}`;
    const response = await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical?.replace(/\/$/, '')).toBe(`${SITE}${locale === 'fr' ? '' : path}`);
    const alternates = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) =>
      links.map((link) => [link.getAttribute('hreflang'), new URL((link as HTMLLinkElement).href).origin]),
    );
    expect(alternates.map(([lang]) => lang).sort()).toEqual([...LOCALES, 'x-default'].sort());
    expect(new Set(alternates.map(([, origin]) => origin))).toEqual(new Set([SITE]));
    // Un en-tête Link du middleware donnerait un second jeu, à l'adresse de la requête.
    expect(response?.headers()['link'] ?? '').not.toContain('hreflang');
    expect(response?.headers()['x-robots-tag']).toBeUndefined();
  });
}

test('robots.txt, plan du site et caches des fichiers statiques', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).origin);
  expect(urls.length).toBeGreaterThan(LOCALES.length);
  expect(new Set(urls)).toEqual(new Set([SITE]));

  const cacheOf = async (file: string) => (await request.get(file)).headers()['cache-control'];
  expect(await cacheOf('/images/animals/bearded-dragon-480.webp')).toContain('max-age=604800');
  expect(await cacheOf('/icons/icon-192.png')).toContain('max-age=86400');
  expect(await cacheOf('/sw.js')).toBe('public, max-age=0, must-revalidate');
});
