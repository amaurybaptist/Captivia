import type { Page } from '@playwright/test';
import { ANNA, installAccounts, openSession } from '../support/accounts';
import { expect, test } from '../support/flaky-site';

/**
 * Vie du service worker (docs/OFFLINE.md § 4) : première visite, publication pendant l'usage, retour
 * en arrière, coupures, stockage plein ou refusé, arrêt d'urgence. Jamais d'écran blanc, jamais de
 * vieille version qui reste.
 */
test.use({ serviceWorkers: 'allow' });

test.beforeEach(async ({ page }) => {
  test.slow();
  await installAccounts(page);
  await openSession(page, ANNA);
});

const today = (page: Page) => page.getByRole('heading', { level: 1, name: "Aujourd'hui" });
const keptPages = (page: Page) =>
  page.evaluate(async () => {
    const pages: string[] = [];
    for (const name of await caches.keys()) {
      if (name.startsWith('captivia-pages-')) pages.push(...(await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname));
    }
    return pages;
  });
const controlled = (page: Page) => expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 30_000 }).toBe(true);
/** Ouvre « Aujourd'hui » et attend que le service worker ait gardé les écrans principaux. */
async function openAndKeep(page: Page) {
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await expect.poll(() => keptPages(page), { timeout: 40_000 }).toEqual(expect.arrayContaining(['/mes-animaux', '/agenda', '/especes', '/hors-ligne']));
}
/** Nouvelle publication : le titre de la page change, comme son service worker. */
function publish(site: { rewrite: Map<string, (body: string) => string> }, version: string) {
  site.rewrite.set('/sw.js', (body) => `// publication ${version}\n${body}`);
  site.rewrite.set('/mes-animaux', (body) => body.replace('<head>', `<head><meta name="publication" content="${version}">`));
}
const publication = (page: Page) => page.evaluate(() => document.querySelector('meta[name="publication"]')?.getAttribute('content') ?? null);

test('première visite : page complète, puis réseau coupé sans écran blanc', async ({ page, context }) => {
  await openAndKeep(page);
  await context.setOffline(true);
  await page.goto('/agenda');
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /light|dark/);
});

test('publication pendant l’usage : la page ouverte continue, la suivante est la nouvelle', async ({ page, site }) => {
  await openAndKeep(page);
  publish(site, 'deux');
  await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.update()));
  await page.getByRole('link', { name: 'Agenda' }).locator('visible=true').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  expect(await publication(page)).toBe('deux');
});

test('retour en arrière du serveur : l’ancienne publication s’affiche, sans reste de la nouvelle', async ({ page, site, context }) => {
  publish(site, 'deux');
  await openAndKeep(page);
  expect(await publication(page)).toBe('deux');
  publish(site, 'une');
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  expect(await publication(page)).toBe('une');
  await expect.poll(() => page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const held = await (await caches.open(name)).match('/mes-animaux', { ignoreVary: true });
      if (held) return /name="publication" content="(\w+)"/.exec(await held.text())?.[1];
    }
    return null;
  })).toBe('une');
  await context.setOffline(true);
  await page.reload();
  await expect(today(page)).toBeVisible();
  expect(await publication(page)).toBe('une');
});

test('morceau disparu du serveur : la copie déjà gardée sert, rien ne casse', async ({ page, site }) => {
  await openAndKeep(page);
  site.missing = (path) => path.startsWith('/_next/static/');
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await expect(page.getByText(ANNA.care).first()).toBeVisible();
});

test('réseau qui ne répond plus : la copie s’affiche, puis la nouvelle version la remplace', async ({ page, site }) => {
  await openAndKeep(page);
  publish(site, 'deux');
  site.hang = () => true;
  await page.goto('/mes-animaux', { waitUntil: 'commit' });
  await expect(today(page)).toBeVisible({ timeout: 12_000 });
  site.wake();
  await page.goto('/mes-animaux');
  expect(await publication(page)).toBe('deux');
});

test('page arrivée après l’affichage de la copie : elle devient la copie suivante', async ({ page, site, context }) => {
  await openAndKeep(page);
  // Réponse à six secondes : la copie s'affiche à quatre, la nouvelle page arrive ensuite.
  publish(site, 'deux');
  await context.route('**/mes-animaux', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 6_000));
    await route.continue();
  });
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const held = await (await caches.open(name)).match('/mes-animaux', { ignoreVary: true });
      if (held) return (await held.text()).includes('content="deux"');
    }
    return false;
  }), { timeout: 20_000 }).toBe(true);
});

test('coupure au milieu d’un fichier : l’ancienne copie, complète, reste en place', async ({ page, site, context }) => {
  await openAndKeep(page);
  // La nouvelle page cite un fichier qui n'arrive jamais en entier.
  publish(site, 'deux');
  const plain = site.rewrite.get('/mes-animaux')!;
  site.rewrite.set('/mes-animaux', (body) => plain(body).replace('</body>', '<script async src="/_next/static/chunks/nouveau.js"></script></body>'));
  site.cut = (path) => path.endsWith('/nouveau.js');
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await page.waitForTimeout(2_000);
  await context.setOffline(true);
  await page.reload();
  await expect(today(page)).toBeVisible();
  expect(await publication(page)).toBeNull();
});

test('stockage refusé (navigation privée) : le site marche en ligne, même lent', async ({ page, site }) => {
  const refused = "Object.defineProperty(self, 'caches', { value: new Proxy({}, { get: () => () => Promise.reject(new DOMException('refusé', 'SecurityError')) }) });\n";
  site.rewrite.set('/sw.js', (body) => refused + body);
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('refusé', 'SecurityError');
    };
  });
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await controlled(page);
  await page.goto('/agenda');
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  await page.goto('/mes-animaux');
  await expect(page.getByText(ANNA.care).first()).toBeVisible();
});

test('stockage plein : le site marche en ligne', async ({ page, context, site }) => {
  const client = await context.newCDPSession(page);
  await client.send('Storage.overrideQuotaForOrigin', { origin: site.url, quotaSize: 20_000 });
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await controlled(page);
  await page.waitForTimeout(5_000);
  await page.goto('/agenda');
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
  await page.goto('/mes-animaux');
  await expect(page.getByText(ANNA.care).first()).toBeVisible();
});

test('arrêt d’urgence : pages effacées, plus rien d’intercepté, puis reprise', async ({ page, site }) => {
  await openAndKeep(page);
  site.rewrite.set('/sw.js', (body) => body.replace('OFFLINE_ENABLED = true', 'OFFLINE_ENABLED = false'));
  await page.goto('/agenda');
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('captivia-'))), { timeout: 30_000 }).toEqual([]);
  await page.goto('/mes-animaux');
  await expect(today(page)).toBeVisible();
  await page.waitForTimeout(4_000);
  expect(await keptPages(page)).toEqual([]);
  site.rewrite.clear();
  await openAndKeep(page);
});
