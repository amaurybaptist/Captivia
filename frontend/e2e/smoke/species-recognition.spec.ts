import { expect, fixture, signIn, test, type MockAnimal } from '../support/test';

const animals = [
  { key: 5287871, canonicalName: 'Canis familiaris', scientificName: 'Canis familiaris', vernacularName: 'Chien', class: 'Mammalia' },
  { key: 5281802, canonicalName: 'Felis catus', scientificName: 'Felis catus', vernacularName: 'Chat domestique', class: 'Mammalia' },
  { key: 5221172, canonicalName: 'Eublepharis macularius', scientificName: 'Eublepharis macularius', vernacularName: 'Gecko Léopard', class: 'Reptilia' },
];

test.describe('Reconnaître les espèces', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('http://127.0.0.1:4010/species/search**', (route) => route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ results: animals, total: animals.length }),
    }));
  });

  test('catalogue : les photos du chien, du chat et du gecko se chargent avec leurs crédits', async ({ page, api }) => {
    await page.goto('/especes?q=animal');
    const cards = page.getByTestId('species-card');
    await expect(cards).toHaveCount(3);
    for (const animal of animals) {
      const card = cards.filter({ hasText: animal.vernacularName });
      await card.scrollIntoViewIfNeeded();
      const photo = card.getByRole('img');
      await expect(photo).toBeVisible();
      await expect.poll(() => photo.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
      await expect(card.locator('a[rel~="license"]')).toBeVisible();
      await expect(photo).toHaveAttribute('src', /\/images\/animals\//);
    }
    expect(api.calls.filter((call) => call.path.endsWith('/media'))).toHaveLength(0);
  });

  test('ajout : choisir son animal en reconnaissant la photo de son espèce', async ({ page }) => {
    await signIn(page);
    await page.goto('/mes-animaux');
    await page.locator('#animal-species').fill('gecko');
    const choice = page.getByRole('option', { name: /Gecko Léopard/ });
    // L'image est décorative : le nom est écrit à côté.
    const photo = choice.locator('img');
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    // Crédits réunis sous la liste : aucun lien sortant entre deux choix.
    await page.getByText('Crédits des photos').click();
    await expect(page.getByRole('link', { name: 'Viktor Strenada' })).toBeVisible();
    await choice.click();
    await expect(page.getByRole('button', { name: 'Suivant' })).toBeEnabled();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await expect(page.getByRole('heading', { name: "Comment s'appelle-t-il ?" })).toBeVisible();
  });

  test('fiche animal : l’accès à la fiche de l’espèce ouvre la bonne, sans débordement', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    await signIn(page);
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/mes-animaux/animal-e2e-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    // Ordinateur : binôme latin de l'en-tête, lien nommé en entier. Téléphone : menu « Plus » de la barre d'actions.
    const mobile = (page.viewportSize()?.width ?? 1280) < 1024;
    if (mobile) await page.getByRole('button', { name: 'Autres actions pour Kaa' }).locator('visible=true').click();
    const guide = (mobile ? page.getByRole('menuitem', { name: 'Fiche de l’espèce', exact: true }) : page.getByRole('link', { name: 'Fiche de l’espèce : Boa constrictor' })).locator('visible=true');
    await expect(guide).toBeVisible();
    await expect(guide).toHaveAttribute('href', '/species/2435099');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const rect = await guide.boundingBox();
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await guide.click();
    await expect(page).toHaveURL(/\/species\/2435099$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Boa constricteur');
  });
});
