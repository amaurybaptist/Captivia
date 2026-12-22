import { API_ORIGIN } from '../support/mock-api';
import { expect, runAxe, test } from '../support/test';

/** Page remontée d'abord : axe compte comme trop petit un bouton à demi passé sous la barre collante. */
const serious = async (page: import('@playwright/test').Page) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  return (await runAxe(page)).filter(({ impact }) => impact === 'critical' || impact === 'serious');
};

test('« Dangereux ou pas ? » se joue au clavier jusqu’au bilan, sans rien envoyer', async ({ page, api }) => {
  await page.goto('/jeu/dangers');
  await page.getByLabel('Pour quel animal ?').selectOption('cat');
  await page.getByRole('button', { name: 'Commencer', exact: true }).click();
  for (let position = 1; position <= 10; position++) {
    await expect(page.getByText(`Carte ${position} sur 10`)).toBeVisible();
    await page.keyboard.press('1');
    await expect(page.getByRole('link', { name: /^Source/ })).toBeVisible();
    if (position === 1) expect(await serious(page)).toEqual([]);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: 'À retenir pour le chat' })).toBeVisible();
  expect(await serious(page)).toEqual([]);
  expect(api.calls.filter(({ method }) => method !== 'GET')).toEqual([]);
});

test.describe('sans réseau', () => {
  test.use({ serviceWorkers: 'allow' });

  test('les deux jeux s’ouvrent et se jouent après une première visite', async ({ page, context }) => {
    test.slow();
    await page.goto('/jeu/dangers');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.getByRole('button', { name: 'Commencer', exact: true }).click();
    await expect(page.getByText('Carte 1 sur 10')).toBeVisible();
    await page.goto('/jeu/qui-suis-je?partie=jour');
    await expect(page.locator('[data-clue]')).toHaveCount(1);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const held: string[] = [];
          for (const name of await caches.keys())
            if (name.startsWith('captivia-pages-')) held.push(...(await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname));
          return ['/jeu/dangers', '/jeu/qui-suis-je'].filter((path) => !held.includes(path));
        }),
      )
      .toEqual([]);

    await page.route(`${API_ORIGIN}/**`, (route) => route.abort('internetdisconnected'));
    await context.setOffline(true);
    await page.goto('/jeu/dangers');
    await page.getByRole('button', { name: 'Reprendre' }).click();
    await page.keyboard.press('1');
    await expect(page.getByRole('button', { name: 'Carte suivante' })).toBeVisible();
    await page.goto('/jeu/qui-suis-je?partie=jour');
    await page.getByRole('button', { name: 'Voir l’indice suivant' }).click();
    await expect(page.locator('[data-clue]')).toHaveCount(2);
  });
});
