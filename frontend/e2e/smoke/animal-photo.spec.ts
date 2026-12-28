import type { Locator, Page } from '@playwright/test';
import { expect, fixture, runAxe, signIn, signInAsGuest, test, type MockAnimal } from '../support/test';

/** Image synthétique de test (portrait ou paysage), aucune photo personnelle. */
async function sample(page: Page, width: number, height: number) {
  return page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#224488';
    context.fillRect(0, 0, width, height / 2);
    context.fillStyle = '#cc8844';
    context.fillRect(0, height / 2, width, height / 2);
    return canvas.toDataURL('image/png');
  }, { width, height });
}

async function expectUncropped(image: Locator, width: number, height: number) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([width, height]);
  await expect(image).toHaveCSS('object-fit', 'contain');
}

const label = 'Voir la photo entière de Milo';

test('Mes animaux puis sa fiche : portrait entier, visionneuse au toucher, pas de navigation parasite', async ({ page, api, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  const image = await sample(page, 90, 160);
  api.animals = [{ ...fixture<MockAnimal>('animal'), name: 'Milo', photos: [image] }];
  await signIn(page);
  await page.goto('/mes-animaux/liste');
  const trigger = page.getByRole('button', { name: label });
  await expectUncropped(trigger.getByRole('img'), 90, 160);
  const box = await trigger.boundingBox();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Milo, photo de profil' });
  await expect(dialog).toBeVisible();
  await expectUncropped(dialog.getByRole('img'), 90, 160);
  await expect(dialog.getByRole('img')).toHaveAttribute('src', image);
  await expect(page).toHaveURL(/\/mes-animaux\/liste$/);
  await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeFocused();
  expect((await runAxe(page)).filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  const viewport = page.viewportSize()!;
  const bounds = await dialog.getByRole('img').boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.width + bounds!.x).toBeLessThanOrEqual(viewport.width);
  expect(bounds!.height + bounds!.y).toBeLessThanOrEqual(viewport.height);
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.getByRole('link', { name: 'Milo', exact: true }).click();
  await expect(page).toHaveURL(/\/mes-animaux\/animal-e2e-1$/, { timeout: 30_000 });
  const profileTrigger = page.getByRole('button', { name: label });
  await expectUncropped(profileTrigger.getByRole('img'), 90, 160);
  await profileTrigger.click();
  await expectUncropped(dialog.getByRole('img'), 90, 160);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(profileTrigger).toBeFocused();
});

test('Aujourd’hui : photo paysage entière et ouvrable avec un compte invité', async ({ page, api }) => {
  const image = await sample(page, 160, 90);
  api.animals = [{ ...fixture<MockAnimal>('animal'), name: 'Milo', photos: [image] }];
  await signInAsGuest(page);
  await page.goto('/mes-animaux');
  const day = page.getByRole('region', { name: 'Les soins du jour' });
  const trigger = day.getByRole('button', { name: label });
  await expectUncropped(trigger.getByRole('img'), 160, 90);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Milo, photo de profil' });
  await expectUncropped(dialog.getByRole('img'), 160, 90);
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
