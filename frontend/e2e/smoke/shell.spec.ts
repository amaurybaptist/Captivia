import type { Page } from '@playwright/test';
import { expect, fixture, signIn, test, type MockAnimal } from '../support/test';

/**
 * Coquille de l'app : éléments collants, déconnexion atteignable, aucun débordement à droite dans
 * les langues longues, zones tactiles d'au moins 44 px.
 */
const LONG_EMAIL = 'une.adresse.assez.longue.pour.deborder@captivia.test';

/** `signIn`, avec une adresse longue dans la session et dans le profil relu au démarrage. */
async function signInWithLongEmail(page: Page) {
  await signIn(page);
  const user = JSON.stringify({ ...fixture<object>('user'), email: LONG_EMAIL });
  await page.addInitScript((value) => localStorage.setItem('user', value), user);
}

/** Éléments visibles qui dépassent le bord droit, hors zones qui défilent d'elles-mêmes. */
const overflowing = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrolls = (node: Element | null): boolean =>
      node !== null && node !== document.body && (/(auto|scroll|hidden|clip)/.test(getComputedStyle(node).overflowX) || scrolls(node.parentElement));
    return [...document.querySelectorAll('main *, header *, nav *')]
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && box.right > width + 1 && !scrolls(node.parentElement);
      })
      .map((node) => `${node.tagName.toLowerCase()}.${String(node.getAttribute('class')).slice(0, 60)} → ${Math.round(node.getBoundingClientRect().right)} px`)
      .slice(0, 5);
  });

/** Boutons et liens de moins de 44 px, zone étendue par pseudo-élément comprise ; les liens au fil d'une phrase sont exclus. */
const smallTargets = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main a[href], main button, header a[href], header button, nav a[href]')]
      .filter((node) => {
        const box = node.getBoundingClientRect();
        if (box.width < 2 || box.height < 2 || getComputedStyle(node).visibility === 'hidden' || node.closest('[inert]')) return false;
        // Contenu d'un `<details>` refermé : il a des dimensions, mais rien n'est à l'écran.
        if (!node.checkVisibility()) return false;
        if (node.closest('p, dd, li > span, figcaption, summary, footer')) return false;
        const after = getComputedStyle(node, '::after');
        const height = after.content !== 'none' && after.position === 'absolute' ? Math.max(box.height, parseFloat(after.height) || 0) : box.height;
        return height < 43.5;
      })
      .map((node) => `${node.textContent?.trim().slice(0, 40) || node.getAttribute('aria-label')} : ${Math.round(node.getBoundingClientRect().height)} px`),
  );

test.describe('Coquille de l’app', () => {
  test.beforeEach(async ({ page, api }) => {
    await signInWithLongEmail(page);
    api.animals = [{ ...fixture<MockAnimal>('animal'), speciesName: 'Boa constrictor' }];
  });

  test('le logo couleur choisi est visible dans la navigation connectée', async ({ page, isMobile }) => {
    await page.goto('/mes-animaux');
    const bar = page.locator(isMobile ? '.app-shell__topbar' : '.app-shell__rail');
    const mark = bar.locator('.site-brand__mark');
    await expect(mark).toBeVisible();
    await expect(mark.locator('path[fill="#F85B50"]')).toHaveCount(1);
    await expect(mark.locator('path[fill="#00666C"]')).toHaveCount(1);
    await expect(mark.locator('path[fill="#70B722"]')).toHaveCount(1);
    expect(await overflowing(page)).toEqual([]);
  });

  test('la navigation reste à l’écran quand la page défile', async ({ page, isMobile }) => {
    await page.goto('/parametres');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.addStyleTag({ content: 'main{min-height:300vh}' });
    await page.evaluate(() => window.scrollTo(0, 900));
    const bar = page.locator(isMobile ? '.app-shell__topbar' : '.app-shell__rail');
    await expect.poll(async () => Math.round((await bar.boundingBox())!.y)).toBe(0);
    if (isMobile) {
      const tabs = (await page.locator('.app-shell__tabbar').boundingBox())!;
      expect(Math.round(tabs.y + tabs.height)).toBe(page.viewportSize()!.height);
    }
  });

  test('les destinations de l’app, le magasin compris', async ({ page }) => {
    await page.goto('/mes-animaux');
    const nav = page.getByRole('navigation', { name: /^Navigation (principale|mobile)$/ }).locator('visible=true').first();
    await expect(nav.getByRole('link', { name: 'Aujourd’hui' })).toHaveAttribute('aria-current', 'page');
    for (const name of ['Agenda', 'Espèces', 'Magasin', 'Compte']) await expect(nav.getByRole('link', { name })).toBeVisible();
    await expect(page).toHaveTitle("Aujourd'hui · Captivia");
  });

  test('menu et loupe accessibles après connexion, recherche des fonctions et des espèces', async ({ page, isMobile }) => {
    await page.goto('/mes-animaux');
    // Le compte et son animal doivent être hydratés avant de cliquer les contrôles client.
    await expect(page.getByRole('link', { name: 'Kaa' }).first()).toBeVisible();
    const controls = page.locator(isMobile ? '.app-shell__topbar' : '.app-shell__rail');
    await expect(controls.getByRole('button', { name: 'Ouvrir le menu' })).toBeVisible();
    await controls.getByRole('button', { name: 'Ouvrir le menu' }).click();
    const menu = page.getByRole('dialog');
    await expect(menu.getByRole('link', { name: 'Atelier d’habitat' })).toBeVisible();
    await expect(menu.getByText('Communauté', { exact: true })).toBeVisible();
    await expect(menu.getByText('Messages privés', { exact: true })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Communauté' })).toHaveCount(0);
    await expect(menu.getByRole('link', { name: 'Messages privés' })).toHaveCount(0);
    await menu.getByRole('link', { name: 'Agenda' }).click();
    await expect(page).toHaveURL(/\/agenda$/);
    await controls.getByRole('button', { name: 'Rechercher dans Captivia' }).click();
    const search = page.getByRole('dialog');
    await search.getByRole('searchbox').fill('habitat');
    await expect(search.getByRole('link', { name: 'Atelier d’habitat' })).toBeVisible();
    await search.getByRole('searchbox').fill('boa');
    await expect(search.getByRole('link', { name: /Boa constrictor/ }).first()).toBeVisible();
    await expect(search.getByRole('link', { name: 'Voir tous les résultats d’espèces' })).toHaveAttribute('href', '/especes?q=boa');
    await page.keyboard.press('Escape');
    await expect(search).not.toBeVisible();
  });

  test('communauté ouverte : accès direct aux messages depuis le hamburger', async ({ page, api, isMobile }) => {
    api.community.enabled = true;
    await page.goto('/mes-animaux');
    await expect(page.getByRole('link', { name: 'Kaa' }).first()).toBeVisible();
    const controls = page.locator(isMobile ? '.app-shell__topbar' : '.app-shell__rail');
    await controls.getByRole('button', { name: 'Ouvrir le menu' }).click();
    const menu = page.getByRole('dialog');
    await expect(menu.getByRole('link', { name: 'Communauté' })).toBeVisible();
    await menu.getByRole('link', { name: 'Messages privés' }).click();
    await expect(page).toHaveURL(/\/communaute\/messages$/);
  });

  test('la déconnexion reste dans le rail avec une adresse longue', async ({ page, isMobile }) => {
    test.skip(isMobile, 'le rail n’existe que sur ordinateur');
    await page.setViewportSize({ width: 1280, height: 620 });
    await page.goto('/mes-animaux');
    const rail = page.locator('.app-shell__rail');
    const logout = rail.getByRole('button', { name: 'Déconnexion' });
    await expect(logout).toBeVisible();
    const [outer, inner] = [(await rail.boundingBox())!, (await logout.boundingBox())!];
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y + inner.height).toBeLessThanOrEqual(620);
  });

  for (const locale of ['fr', 'de', 'it', 'pt'] as const) {
    test(`rien ne dépasse du bord droit (${locale})`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'largeurs de téléphone');
      const prefix = locale === 'fr' ? '' : `/${locale}`;
      for (const path of ['/veterinaires?q=Andenne', '/mes-animaux', '/agenda', '/especes', '/parametres', `/species/${fixture<MockAnimal>('animal').speciesId}`]) {
        await page.goto(prefix + path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        for (const width of [320, 360, 390]) {
          await page.setViewportSize({ width, height: 800 });
          expect(await overflowing(page), `${locale} ${path} à ${width} px`).toEqual([]);
        }
      }
    });
  }

  test('les commandes se touchent sans viser', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'pointeur tactile');
    for (const path of ['/mes-animaux', '/agenda', '/especes', '/parametres', '/hors-ligne']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(await smallTargets(page), path).toEqual([]);
    }
  });
});

test('visiteur : barre du site sur une ligne, champs à 16 px au moins', async ({ page, isMobile }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const header = (await page.getByRole('banner').boundingBox())!;
  expect(header.height).toBeLessThanOrEqual(72);
  if (isMobile) {
    const sizes = await page.locator('input:visible, select:visible').evaluateAll((nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  }
});

test('visiteur dans l’app : « Créer un compte » tient dans la barre haute, dans les six langues', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'largeurs de téléphone');
  await page.setViewportSize({ width: 320, height: 800 });
  for (const prefix of ['', '/en', '/es', '/de', '/it', '/pt']) {
    await page.goto(`${prefix}/mes-animaux`);
    await expect(page.locator('.app-shell__topbar .app-shell__guest-cta')).toBeVisible();
    expect(await overflowing(page), prefix || '/fr').toEqual([]);
    expect((await page.locator('.app-shell__topbar').boundingBox())!.height).toBeLessThanOrEqual(57);
  }
});
