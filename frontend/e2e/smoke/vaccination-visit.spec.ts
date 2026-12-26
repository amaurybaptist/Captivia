import { expect, test, signIn, fixture, type MockAnimal } from '../support/test';
import { API_ORIGIN } from '../support/mock-api';

test('le vétérinaire peut authentifier une vaccination sans compte avec un code', async ({ page }) => {
  const calls: unknown[] = [];
  await page.route(`${API_ORIGIN}/public/vaccination-visit/**`, async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const suffix = new URL(route.request().url()).pathname.split('/').at(-1);
    if (suffix === 'submit') calls.push(route.request().postDataJSON());
    const body = suffix === 'view' ? { name: 'Max', expiresAt: '2099-01-01T00:00:00Z' } : suffix === 'professional-code' ? { requested: true } : { saved: true, verified: true };
    return route.fulfill({ status: 200, json: body, headers });
  });
  await page.goto('/vaccination#' + 'a'.repeat(64));
  await expect(page.getByText('Max', { exact: true })).toBeVisible();
  await page.locator('#visit-name').fill('Vaccin test');
  await page.locator('#visit-batch').fill('AB12345');
  await page.locator('#visit-email').fill('vet@example.invalid');
  await page.getByRole('button', { name: 'Envoyer le code' }).click();
  await expect(page.getByText(/un code valable 10 minutes/)).toBeVisible();
  await page.locator('#visit-code').fill('12345678');
  await page.getByRole('button', { name: 'Enregistrer la vaccination' }).click();
  await expect(page.getByText('Identité professionnelle vérifiée', { exact: true })).toBeVisible();
  expect(calls).toEqual([expect.objectContaining({ professionalCode: '12345678', batchNumber: 'AB12345' })]);
  expect(new URL(page.url()).hash).toBe('');
});

test('le carnet distingue les actes vérifiés de la déclaration personnelle', async ({ page, api }) => {
  await signIn(page);
  api.animals = [fixture<MockAnimal>('animal')];
  api.collections.vaccinations = [
    { id: 'vaccin-certifie', name: 'Vaccin test A', date: '2026-01-01', nextDueDate: '2099-01-01', batchNumber: 'AB12345', professionalVerifiedAt: '2026-01-01', professionalNumber: '12345', professionalCountry: 'BE', vetName: 'Dr Exemple' },
    { id: 'vaccin-personnel', name: 'Vaccin test B', date: '2026-01-01', batchNumber: 'CD67890' },
  ];
  await page.goto('/mes-animaux/animal-e2e-1/carnet');
  const verified = page.locator('.carnet-vaccine').filter({ hasText: 'Vaccin test A' });
  await expect(verified.getByText('Identité professionnelle vérifiée')).toBeVisible();
  await expect(verified.getByText('BE 12345')).toBeVisible();
  await expect(page.locator('.carnet-vaccine').filter({ hasText: 'Vaccin test B' }).getByText('Déclaration du propriétaire')).toBeVisible();
});

test('les trois onglets présentent les mêmes actes et le carnet imprimable reste complet', async ({ page, api }) => {
  await signIn(page);
  api.animals = [fixture<MockAnimal>('animal')];
  api.collections.vaccinations = [{ id: 'vaccin-clinique', name: 'Vaccin de consultation', date: '2026-01-01', vetName: 'Dr Exemple' }];
  await page.goto('/mes-animaux/animal-e2e-1');
  await expect(page.getByRole('region', { name: 'Dernières vaccinations' })).toContainText('Vaccin de consultation');
  await page.getByRole('button', { name: 'Vaccinations', exact: true }).first().click();
  await expect(page.locator('#vaccins')).toContainText('Vaccin de consultation');
  await expect(page.locator('#vaccins')).toBeVisible();
  await expect(page.locator('#sante')).toBeHidden();
  await page.getByRole('button', { name: 'Suivi médical', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Historique médical' })).toContainText('Vaccin de consultation');
  await expect(page.locator('#vaccins')).toBeHidden();
  await page.goto('/mes-animaux/animal-e2e-1/carnet');
  await expect(page.locator('.carnet-vaccine')).toContainText('Vaccin de consultation');
});
