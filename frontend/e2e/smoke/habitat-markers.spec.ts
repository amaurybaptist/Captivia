import { expect, signIn, test } from '../support/test';

test('repères désactivés et édition : aucun détail ne masque le décor', async ({ page, api, isMobile }) => {
  test.slow();
  api.user.isPremium = true;
  await signIn(page, { isPremium: true });
  await page.goto('/habitat?espece=leopard');
  const scene = page.locator('.habitat-studio-canvas');
  const toolbar = page.getByRole('group', { name: 'Affichage de la scène' });
  const switcher = toolbar.getByRole('button', { name: 'Repères', exact: true });
  const marker = scene.getByRole('button', { name: /^\d+\. Cachette côté chaud/ });
  const detail = page.locator('.habitat-studio-card');
  await expect(scene.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await toolbar.getByRole('button', { name: 'De dessus' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(marker).toBeVisible();
  const box = (await marker.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await marker.click();
  await expect(detail).toBeVisible();
  await switcher.dispatchEvent('click');
  await expect(switcher).toHaveAttribute('aria-pressed', 'false');
  await expect(marker).toHaveCount(0);
  await expect(detail).toHaveCount(0);

  // L'ancien repère et le mesh dessous ne doivent plus ouvrir de détail.
  if (isMobile) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await expect(detail).toHaveCount(0);
  await expect(scene.locator('.habitat-studio-layer > *')).toHaveCount(0);

  // En découvrant l'habitat, les explications restent disponibles.
  await switcher.dispatchEvent('click');
  await expect(marker).toBeVisible();
  await marker.click();
  await expect(detail).toBeVisible();

  // À l'entrée dans l'éditeur, les repères disparaissent automatiquement.
  await toolbar.getByRole('button', { name: 'Modifier le décor' }).dispatchEvent('click');
  await expect(switcher).toHaveAttribute('aria-pressed', 'false');
  await expect(scene.locator('.habitat-studio-layer > *')).toHaveCount(0);
  await expect(detail).toHaveCount(0);
  const editor = page.getByRole('region', { name: 'Modifier le décor' });
  const picker = editor.getByRole('combobox', { name: 'Choisir un objet' });
  const option = picker.locator('option').filter({ hasText: /Cachette en liège/ }).first();
  await picker.selectOption((await option.getAttribute('value'))!);
  await expect(detail).toHaveCount(0);
  const moves = editor.getByRole('button', { name: 'Vers la droite' });
  await moves.click();
  await expect(detail).toHaveCount(0);
  await switcher.dispatchEvent('click');
  await expect(marker).toBeVisible();
  await marker.dispatchEvent('click');
  await expect(detail).toHaveCount(0);
  await switcher.dispatchEvent('click');
  await expect(scene.locator('.habitat-studio-layer > *')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia:habitat:draft:v3') ?? '')).toContain('"items":[');
});
