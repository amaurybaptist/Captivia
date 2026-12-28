import { expect, runAxe, test } from '../support/test';

test('catégories de l’atelier : filtres séparés sans modifier l’espèce, recherche globale', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  // La sélection fonctionne également sans WebGL, par exemple sur un téléphone peu puissant.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith('webgl') || type === 'webgpu') return null;
      return (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('/habitat?espece=leopard');
  const panel = page.getByRole('complementary', { name: 'Réglages de l’habitat' });
  const categories = panel.getByRole('group', {name:'Type d’habitat'});
  const select = panel.getByLabel('Espèce', { exact: true });
  await expect(categories.getByRole('button', { name: 'Terrarium', exact: true })).toHaveAttribute('aria-pressed','true');
  await categories.getByRole('button', { name: 'Tous les habitats' }).click();
  const all = await select.locator('option').count();
  expect(all).toBeGreaterThan(200);
  await expect(select).toHaveValue('leopard');
  for (const name of ['Terrarium', 'Aquarium', 'Cage', 'Volière', 'Autres installations']) {
    const button = categories.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(select).toHaveValue('leopard');
    expect(await select.locator('option').count()).toBeLessThan(all);
    if (name === 'Cage') await expect(select.locator('option[value=hamster]')).toHaveCount(1);
  }
  await categories.getByRole('button', { name: 'Aquarium', exact: true }).click();
  await select.selectOption('goldfish');
  await expect(select).toHaveValue('goldfish');
  await expect(panel.getByRole('button', { name: 'Aquarium', exact: true })).toHaveAttribute('aria-pressed','true');
  await expect(select.locator('optgroup[label="Espèce actuellement affichée"]')).toHaveCount(0);
  await categories.getByRole('button', { name: 'Cage', exact: true }).click();
  await expect(select).toHaveValue('goldfish');
  await select.selectOption('mustela_putorius_furo');
  await expect(select).toHaveValue('mustela_putorius_furo');
  await categories.getByRole('button', { name: 'Volière', exact: true }).click();
  await expect(select).toHaveValue('mustela_putorius_furo');
  await select.selectOption('psittacula_krameri');
  await expect(select).toHaveValue('psittacula_krameri');
  await categories.getByRole('button', { name: 'Terrarium', exact: true }).click();
  await select.selectOption('leopard');
  await expect(select).toHaveValue('leopard');
  const search = panel.getByRole('combobox', { name: 'Chercher une espèce' });
  await search.fill('cavia');
  await search.press('Enter');
  await expect(select).toHaveValue('cavia_porcellus');
  await expect(categories.getByRole('button', { name: 'Cage', exact: true })).toHaveAttribute('aria-pressed','true');
  await categories.getByRole('button', { name: 'Tous les habitats' }).click();
  await expect(select.locator('option')).toHaveCount(all);
  expect((await runAxe(page)).filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  const overflow = await categories.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(overflow).toBe(false);
});
