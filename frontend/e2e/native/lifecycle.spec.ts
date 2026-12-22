import type { Page } from '@playwright/test';
import type { BridgeOptions } from '../support/android-bridge';
import { fire, nativeCalls, session, startAndroid, waitForListener } from './native';
import { expect, fixture, test } from '../support/test';

const signedIn = (extra: Record<string, string> = {}): BridgeOptions => ({ preferences: { ...session(), ...extra } });
const cameraResult = { pluginId: 'Camera', methodName: 'getPhoto', success: true, data: { webPath: '/icon.png', format: 'png' } };
const pendingPhoto = (over: object = {}) => ({
  'captivia.photo.pending': JSON.stringify({ userId: fixture<{ id: string }>('user').id, target: { kind: 'animal', id: 'a1' }, at: Date.now(), ...over }),
});

/** L'API simulée ne connaît pas la modification d'un animal : photos reçues. */
async function recordPhotos(page: Page) {
  const photos: string[] = [];
  await page.route('**/users/me/animals/a1', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    photos.push(...(route.request().postDataJSON() as { photos: string[] }).photos);
    await route.fulfill({ status: 200, json: { id: 'a1' }, headers: { 'access-control-allow-origin': '*' } });
  });
  return photos;
}

test.beforeEach(({ api }) => {
  api.animals.push({ id: 'a1', name: 'Mochi', speciesId: 1 });
});

test('photo prise pendant la fermeture de l’app : elle revient à l’animal', async ({ page }) => {
  const photos = await recordPhotos(page);
  await startAndroid(page, signedIn(pendingPhoto()));
  await page.goto('/');
  await waitForListener(page, 'App', 'appRestoredResult');
  await fire(page, 'App', 'appRestoredResult', cameraResult);
  await expect(page).toHaveURL(/\/fr\/mes-animaux\/detail\/?\?id=a1/);
  await expect(page.getByText('Votre photo a été retrouvée', { exact: false })).toBeVisible();
  await expect.poll(() => photos.length).toBe(1);
  expect(photos[0]).toMatch(/^data:image\//);
});

test('photo attendue par un autre compte : ignorée', async ({ page }) => {
  const photos = await recordPhotos(page);
  await startAndroid(page, signedIn(pendingPhoto({ userId: 'quelqu-un-d-autre' })));
  await page.goto('/');
  await waitForListener(page, 'App', 'appRestoredResult');
  await fire(page, 'App', 'appRestoredResult', cameraResult);
  await expect.poll(async () => (await nativeCalls(page, 'Preferences.remove')).some((c) => c.options.key === 'captivia.photo.pending')).toBe(true);
  await expect(page).toHaveURL(/\/fr\/mes-animaux\/?$/);
  expect(photos).toEqual([]);
});

test('carnet : la feuille de partage reçoit un fichier écrit dans le cache', async ({ page }) => {
  await startAndroid(page, signedIn());
  await page.goto('/fr/mes-animaux/a1/carnet');
  await page.getByRole('button', { name: 'Partager le carnet' }).click();
  await expect.poll(async () => (await nativeCalls(page, 'Share.share')).length).toBe(1);
  const [written] = await nativeCalls(page, 'Filesystem.writeFile');
  expect(written.options).toMatchObject({ directory: 'CACHE' });
  expect(Buffer.from(String(written.options.data), 'base64').toString('utf8')).toContain('Mochi');
  const [shared] = await nativeCalls(page, 'Share.share');
  expect(shared.options.files).toEqual([expect.stringContaining(String(written.options.path))]);
});

test('lien du site : ouvert dans l’app, dans la langue du lien', async ({ page }) => {
  await startAndroid(page, signedIn());
  await page.goto('/');
  await waitForListener(page, 'App', 'appUrlOpen');
  await fire(page, 'App', 'appUrlOpen', { url: 'https://captivia.net/de/mes-animaux/a1/carnet' });
  await expect(page).toHaveURL(/\/de\/mes-animaux\/carnet\/?\?id=a1/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('thème sombre : barres du système accordées', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await startAndroid(page, signedIn());
  await page.goto('/');
  await expect(page.getByText('Mochi').first()).toBeVisible();
  await expect.poll(async () => (await nativeCalls(page, 'StatusBar.setStyle')).at(-1)?.options.style).toBe('DARK');
  expect((await nativeCalls(page, 'Appearance.apply')).at(-1)?.options.dark).toBe(true);
});

test('bouton retour à l’accueil : l’app passe en arrière-plan', async ({ page }) => {
  await startAndroid(page, signedIn());
  await page.goto('/');
  await expect(page.getByText('Mochi').first()).toBeVisible();
  await waitForListener(page, 'App', 'backButton');
  await fire(page, 'App', 'backButton', { canGoBack: false });
  await expect.poll(async () => (await nativeCalls(page, 'App.minimizeApp')).length).toBe(1);
});
