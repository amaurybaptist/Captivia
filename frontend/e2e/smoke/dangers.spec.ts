import { expect, test } from '../support/test';

test.describe('Est-ce dangereux pour lui ?', () => {
  test('répond sans compte : numéro visible sans défiler, animal, recherche, adresse partageable', async ({ page }) => {
    await page.goto('/dangers');
    await expect(page.getByRole('heading', { level: 1, name: 'Est-ce dangereux pour lui' })).toBeVisible();
    // Le bloc d'appel tient dans le premier écran, quelle que soit l'heure (centre ouvert ou consigne vétérinaire).
    await expect(page.getByRole('region', { name: /En cas d’ingestion, appelez/ })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Ne le faites pas vomir, ne lui donnez rien.').first()).toBeInViewport();

    await page.getByRole('combobox', { name: /Pour quel animal/ }).selectOption('cat');
    await page.getByRole('searchbox', { name: /Que voulez-vous vérifier/ }).fill('lys');
    await expect(page.getByRole('article')).toContainText('Dangereux pour le chat');
    await expect(page).toHaveURL(/\/dangers\?q=lys&groupe=cat$/);

    await page.reload();
    await expect(page.getByRole('article')).toContainText('Dangereux pour le chat');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('un lien vers une fiche s’ouvre dans la langue du lecteur', async ({ page }) => {
    await page.goto('/en/dangers?fiche=chocolate&groupe=dog');
    await expect(page.getByRole('article')).toContainText('Dangerous for dogs');
  });
});
