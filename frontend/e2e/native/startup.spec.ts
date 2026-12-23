import { nativeCalls, session, startAndroid } from './native';
import { expect, test } from '../support/test';

test('premier lancement : l’essai sans compte est proposé, sans attente', async ({ page }) => {
  await startAndroid(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Essayer sans compte' }).first()).toBeVisible();
});

test('session gardée par le téléphone : l’app s’ouvre sur les animaux', async ({ page, api }) => {
  api.animals.push({ id: 'a1', name: 'Mochi', speciesId: 1 });
  await startAndroid(page, { preferences: session() });
  await page.goto('/fr/mes-animaux/');
  await expect(page.getByText('Mochi').first()).toBeVisible();
  expect(await nativeCalls(page, 'Preferences.get')).not.toHaveLength(0);
});

test('pont natif muet : l’app démarre quand même', async ({ page }) => {
  await startAndroid(page, { replies: { 'Preferences.get': { silent: true } } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Essayer sans compte' }).first()).toBeVisible({ timeout: 6_000 });
});
