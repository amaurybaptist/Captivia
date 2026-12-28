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

async function expectPhoto(image: Locator, width: number, height: number, fit: 'cover' | 'contain' = 'contain') {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([width, height]);
  await expect(image).toHaveCSS('object-fit', fit);
}

const label = 'Voir la photo entière de Milo';

test('Mes animaux puis sa fiche : couverture ajustable, original entier, pas de navigation parasite', async ({ page, api, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  const image = await sample(page, 90, 160);
  api.animals = [{ ...fixture<MockAnimal>('animal'), name: 'Milo', photos: [image] }];
  await signIn(page);
  await page.goto('/mes-animaux/liste');
  const trigger = page.getByRole('button', { name: label });
  await expectPhoto(trigger.getByRole('img'), 90, 160, 'cover');
  const box = await trigger.boundingBox();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(160);
  if (isMobile) expect(box!.height / box!.width).toBeGreaterThan(0.9);
  const adjust = page.getByRole('button', { name: /Ajuster le cadrage.*Milo/ });
  await adjust.click();
  const editor = page.getByRole('dialog', { name: 'Ajuster la photo' });
  await expect(editor).toBeVisible();
  expect((await runAxe(page)).filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  const vertical = editor.getByRole('slider', { name: 'Position verticale' });
  // Le portrait a de la marge verticale ; le vrai geste de glissement déplace le cadrage.
  const imageInEditor = editor.getByRole('img');
  await expectPhoto(imageInEditor, 90, 160, 'cover');
  const dragBox = await imageInEditor.boundingBox();
  const x = dragBox!.x + dragBox!.width / 2;
  const y = dragBox!.y + dragBox!.height / 2;
  if (isMobile) {
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y+40 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  } else {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y+40, { steps: 6 }); await page.mouse.up();
  }
  await expect.poll(async () => Number(await vertical.inputValue())).toBeLessThan(50);
  // Les curseurs évitent d'imposer un geste précis, souris ou clavier.
  await vertical.focus();
  await page.keyboard.press('Home');
  await expect(vertical).toHaveValue('0');
  await editor.getByRole('slider', { name: 'Agrandissement' }).focus();
  await page.keyboard.press('ArrowRight');
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toBeHidden();
  await expect(adjust).toBeFocused();
  await expect(trigger.getByRole('img')).toHaveCSS('object-position', '50% 0%');
  await page.reload();
  await expect(trigger.getByRole('img')).toHaveCSS('object-position', '50% 0%');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Milo, photo de profil' });
  await expect(dialog).toBeVisible();
  await expectPhoto(dialog.getByRole('img'), 90, 160);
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
  await expectPhoto(profileTrigger.getByRole('img'), 90, 160, 'cover');
  await expect(profileTrigger.getByRole('img')).toHaveCSS('object-position', '50% 0%');
  await profileTrigger.click();
  await expectPhoto(dialog.getByRole('img'), 90, 160);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(profileTrigger).toBeFocused();
  await page.getByRole('button', { name: /Ajuster le cadrage.*Milo/ }).click();
  await editor.getByRole('button', { name: 'Photo entière' }).click();
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expectPhoto(profileTrigger.getByRole('img'), 90, 160);
  await page.reload();
  await expectPhoto(profileTrigger.getByRole('img'), 90, 160);
});

test('Aujourd’hui : couverture paysage et original ouvrable avec un compte invité', async ({ page, api }) => {
  const image = await sample(page, 160, 90);
  api.animals = [{ ...fixture<MockAnimal>('animal'), name: 'Milo', photos: [image] }];
  await signInAsGuest(page);
  await page.goto('/mes-animaux');
  const day = page.getByRole('region', { name: 'Les soins du jour' });
  const trigger = day.getByRole('button', { name: label });
  await expectPhoto(trigger.getByRole('img'), 160, 90, 'cover');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Milo, photo de profil' });
  await expectPhoto(dialog.getByRole('img'), 160, 90);
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
