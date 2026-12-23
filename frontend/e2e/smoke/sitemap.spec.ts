import { expect, test } from '../support/test';

/**
 * Ce que reçoit un moteur de recherche ou un aperçu de lien : le document servi, sans JavaScript.
 * Rien ici ne dépend de la taille de l'écran : le projet mobile n'apporterait rien.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'smoke', 'indépendant de la taille de l’écran');
});

const pick = (html: string, pattern: RegExp) => html.match(pattern)?.[1];

test('chaque adresse du sitemap : 200, canonical égal à elle-même, titre unique, image de partage', async ({ playwright, request, baseURL }) => {
  test.setTimeout(120_000);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  expect(urls.length).toBeGreaterThan(60);

  const titles = new Map<string, string>();
  for (const url of urls) {
    const { pathname } = new URL(url);
    // Un visiteur neuf par adresse, comme un robot : le cookie de langue posé par /pt redirigerait /especes.
    const visitor = await playwright.request.newContext({ baseURL });
    const response = await visitor.get(pathname, { maxRedirects: 0 });
    expect(response.status(), pathname).toBe(200);
    const html = await response.text();
    await visitor.dispose();
    expect(pick(html, /<link rel="canonical" href="([^"]+)"/)?.replace(/\/$/, ''), pathname).toBe(url.replace(/\/$/, ''));
    expect(pick(html, /<meta property="og:image" content="([^"]+)"/), pathname).toMatch(/\.jpg(\?|$)/);

    const title = pick(html, /<title>([^<]+)<\/title>/) ?? '';
    expect(title, pathname).toMatch(/Captivia/);
    // Deux langues peuvent partager un mot (« Quiz ») : l'unicité se juge langue par langue.
    const key = `${pick(html, /<html[^>]* lang="([^"]+)"/) ?? pathname} ${title}`;
    expect(titles.get(key), `${pathname} porte le même titre que ${titles.get(key)}`).toBeUndefined();
    titles.set(key, pathname);
  }
});

test('images de partage : JPEG léger, dans chaque langue et pour une fiche', async ({ request }) => {
  for (const path of ['/fr/og.jpg', '/de/og.jpg', '/og/especes/eublepharis-macularius.jpg']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['content-type']).toBe('image/jpeg');
    // Au-delà d'environ 300 Ko, plusieurs messageries n'affichent plus d'aperçu.
    expect((await response.body()).length, path).toBeLessThan(300_000);
  }
});

test('accueil : éditeur, site et application en données structurées, sans app annoncée', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const graph = JSON.parse(pick(html, /<script type="application\/ld\+json">([^<]+)<\/script>/) ?? '{}')['@graph'] as Record<string, unknown>[];
  expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebSite', 'SoftwareApplication']);
  expect(graph[2].operatingSystem).toBe('Web');
});

test('l’ancienne adresse /guide mène à l’atelier, dans la même langue', async ({ request }) => {
  const response = await request.get('/de/guide', { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(response.headers().location).toBe('/de/habitat');
});

for (const { path, lang, heading } of [
  { path: '/adresse-inconnue', lang: 'fr', heading: 'Page introuvable' },
  { path: '/de/unbekannt/seite', lang: 'de', heading: 'Seite nicht gefunden' },
]) {
  test.describe(`404 sans JavaScript : ${path}`, () => {
    test.use({ javaScriptEnabled: false });

    test('statut, langue, titre et contenu servis, sans canonical', async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page).toHaveTitle(`${heading} · Captivia`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('contentinfo')).toBeVisible();
      await expect(page.locator('link[rel="canonical"], link[hreflang]')).toHaveCount(0);
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
    });
  });
}

test('adresse inconnue avec une extension : la vraie page 404, sans JavaScript', async ({ request }) => {
  for (const path of ['/fichier-inconnu.png', '/wp-login.php']) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    const html = await response.text();
    expect(html).toContain('<html lang="fr"');
    expect(html).toContain('<title>Page introuvable');
    expect(html).toMatch(/<h1[^>]*>Page introuvable/);
  }
  for (const path of ['/icon.png', '/favicon.ico', '/sw.js', '/theme-init.js', '/robots.txt', '/manifest-fr.webmanifest']) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test('404 : la langue de l’adresse voyage aussi dans l’en-tête, que l’hébergeur transmet', async ({ request }) => {
  for (const [path, language] of [['/adresse-inconnue', 'fr'], ['/de/xx', 'de'], ['/pt/guide/x', 'pt']]) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(response.headers()['content-language']).toBe(language);
    expect(await response.text()).toContain(`<html lang="${language}"`);
  }
});

test('404 d’un fichier inconnu sous une langue : dans cette langue', async ({ request }) => {
  const response = await request.get('/en/x.png');
  expect(response.status()).toBe(404);
  expect(await response.text()).toContain('<html lang="en"');
});
