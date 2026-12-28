import { expect, runAxe, signIn, test } from '../support/test';

test('animaleries : recherche par code postal, contacts et boutiques en ligne conservées', async ({ page }) => {
  await signIn(page);
  await page.goto('/magasin');
  const directory = page.getByRole('region', { name: 'Animaleries près de chez vous' });
  await expect(directory).toBeVisible();
  await directory.getByRole('searchbox', { name: 'Ville ou code postal' }).fill('5500');
  await directory.getByRole('button', { name: 'Rechercher les animaleries' }).click();
  const result = directory.locator('li').filter({ has: page.getByRole('heading', { name: 'Poils & Plumes Dinant', exact: true }) });
  await expect(result.getByRole('link', { name: /Appeler Poils & Plumes Dinant/ })).toHaveAttribute('href', 'tel:082644500');
  await expect(result.getByRole('link', { name: 'Site internet : Poils & Plumes Dinant' })).toHaveAttribute('href', 'https://www.poilsetplumes.be/dinant');
  await expect(result.getByText('lun.-sam. 09:00-18:00; dim. fermé', { exact: true })).toBeVisible();
  await expect(directory.getByRole('link', { name: /OpenStreetMap/ })).toBeVisible();
  await expect(directory.getByRole('link', { name: 'Télécharger les données OSM (ODbL, JSON)' })).toHaveAttribute('href', '/data/belgium-petshops.json');
  await expect(page.getByRole('heading', { name: 'Boutiques en ligne' })).toBeVisible();
  await expect(page.locator('#shop-country')).toBeVisible();
  await expect(page.locator('#shop-aisle')).toBeVisible();
  await expect(page.locator('#shop-article')).toBeVisible();
  const severe = (await runAxe(page)).filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(severe).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await directory.getByRole('searchbox', { name: 'Ville ou code postal' }).fill('Dinan');
  await directory.getByRole('button', { name: 'Rechercher les animaleries' }).click();
  await directory.getByRole('button', { name: 'Dinant (5500)', exact: true }).click();
  await expect(directory.getByRole('heading', { name: 'Poils & Plumes Dinant' })).toBeVisible();
});
