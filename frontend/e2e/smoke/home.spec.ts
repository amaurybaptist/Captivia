import { expect, test } from '../support/test';
import type { Page } from '@playwright/test';

test.describe('Accueil et langue', () => {
  test('accueil FR : titre, hero et langue du document', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/Captivia/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vous les aimez.');
    await expect(page.getByRole('searchbox', { name: 'Rechercher une espèce' })).toBeVisible();
    // Appel à l'action principal : l'entrée de l'app (qui propose l'essai sans compte).
    await expect(page.getByRole('link', { name: 'Commencer gratuitement' }).first()).toHaveAttribute('href', '/mes-animaux');
    await expect(page.getByRole('link', { name: 'J’ai déjà un compte' }).first()).toHaveAttribute('href', '/login');
  });

  test('accueil EN : contenu anglais sous /en', async ({ page }) => {
    await page.goto('/en');

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('You love them.');
    await expect(page.getByRole('searchbox', { name: 'Search for a species' })).toBeVisible();
  });

  // Le changement de langue recharge la page (cookie NEXT_LOCALE + navigation pleine page) : on
  // attend la fin du chargement avant d'interagir, sinon le <select> n'est pas encore hydraté
  // (onChange inactif) ou les deux sélecteurs (bureau / mobile) sont visibles avant le CSS.
  async function settled(page: Page) {
    await page.waitForLoadState('load');
    await page.waitForLoadState('networkidle');
  }

  test('changement de langue : le sélecteur bascule vers /en en anglais', async ({ page }) => {
    await page.goto('/');
    await settled(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vous les aimez.');

    await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
    await page.waitForURL(/\/en\/?$/);
    await settled(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('You love them.');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  });

  test('retour à la langue par défaut : EN → FR réaffiche le contenu français', async ({ page }) => {
    await page.goto('/');
    await settled(page);
    await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
    await page.waitForURL(/\/en\/?$/);
    await settled(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('You love them.');

    await page.getByRole('combobox', { name: 'Language' }).selectOption('fr');
    await page.waitForURL((url) => !/^\/en(\/|$)/.test(url.pathname));
    await settled(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vous les aimez.');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

    // La préférence persiste : un rechargement reste en français.
    await page.reload();
    await settled(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vous les aimez.');
  });

  test('recherche : la requête part vers l’API et les résultats s’affichent', async ({ page, api }) => {
    await page.goto('/');

    const search = page.getByRole('searchbox', { name: 'Rechercher une espèce' });
    await search.fill('boa');
    await search.press('Enter');

    const results = page.getByTestId('species-result');
    await expect(results).toHaveCount(2);
    await expect(results.first()).toContainText('Boa constricteur');
    await expect(results.first()).toContainText('Boa constrictor');
    await expect(results.first()).not.toContainText('Linnaeus');

    const queries = api.callsTo('GET', '/species/search').map((c) => c.query.get('q'));
    expect(queries).toContain('boa');
  });

  test('recherche : les suggestions sont comptées, Échap les ferme sans vider le champ', async ({ page }) => {
    await page.goto('/');
    await settled(page);

    const search = page.getByRole('searchbox', { name: 'Rechercher une espèce' });
    const suggestions = page.getByRole('list', { name: 'Suggestions' });
    await search.pressSequentially('boa');
    await expect(suggestions).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '2 suggestions' })).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(suggestions).toBeHidden();
    await expect(search).toHaveValue('boa');
    await expect(search).toBeFocused();

    // Le clic sur une suggestion fonctionne ; quitter la recherche la referme.
    await search.press('End');
    await search.pressSequentially(' c');
    await expect(suggestions).toBeVisible();
    await page.getByRole('heading', { name: 'Une espèce en tête ?' }).click();
    await expect(suggestions).toBeHidden();
  });

  test('l’atelier d’habitat s’ouvre depuis sa vue, sur la même espèce', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Gecko léopard/ }).click();
    await expect(page).toHaveURL(/\/habitat\?espece=leopard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Atelier d’habitat');
  });

  for (const [path, width] of [['/', 390], ['/', 320], ['/de', 320], ['/pt', 320]] as const) {
    test(`rien ne dépasse de l’écran : ${path} à ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      const outside = await page.evaluate((limit) => {
        // Sections hors écran comprises, que le navigateur ne met pas en page d'emblée.
        document.head.insertAdjacentHTML('beforeend', '<style>*{content-visibility:visible!important}</style>');
        return [...document.querySelectorAll('header *, main *, footer *')]
          .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > limit + 1)
          .map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`);
      }, width);
      expect(outside).toEqual([]);
      // Les boutons de l'en-tête gardent une marge : la largeur du texte change d'un appareil à l'autre.
      const last = await page.locator('.site-menu-button').boundingBox();
      expect(width - (last!.x + last!.width)).toBeGreaterThanOrEqual(12);
    });
  }

  test('la page n’embarque que ses propres textes', async ({ request }) => {
    const html = await (await request.get('/')).text();
    // Repères : un texte de l'atelier et un de la communauté, jamais affichés par l'accueil.
    expect(html).not.toContain('habitatStudio');
    expect(html).not.toContain('premiumLock');
    expect(html.length).toBeLessThan(260_000);
  });
});
