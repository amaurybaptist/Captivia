import { expect, runAxe, signIn, test } from '../support/test';

/** Atelier d'habitat (`/habitat`) : ouvert à tous ; Premium ajoute les projets enregistrés. */
async function noSeriousViolations(page: import('@playwright/test').Page) {
  const violations = await runAxe(page);
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
}

/** Navigateur sans WebGL : l'atelier doit rester entier, avec le plan coté à la place de la scène. */
async function withoutWebgl(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith('webgl') || type === 'webgpu') return null;
      return (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof original;
  });
}

const settings = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Réglages de la cuve' });

test.describe('Atelier d’habitat', () => {
  test('scène 3D : elle se dessine sous la CSP réelle, et le plan coté reste à un geste', async ({ page }) => {
    test.slow();
    await page.goto('/habitat?espece=bearded_dragon');
    await expect(page.getByRole('heading', { level: 1, name: 'Atelier d’habitat' })).toBeVisible();
    // Le fixture échoue sur toute violation de CSP : c'est ici qu'un décodeur WebAssembly refusé se verrait.
    await expect(page.locator('figure canvas')).toBeVisible({ timeout: 30_000 });
    const toolbar = page.getByRole('group', { name: 'Affichage de la scène' });
    await toolbar.getByRole('button', { name: 'De dessus' }).click();
    await toolbar.getByRole('button', { name: 'Plan coté' }).click();
    await expect(page.locator('figure canvas')).toHaveCount(0);
    await expect(page.getByRole('img', { name: /^Plan vu de dessus/ }).first()).toBeVisible();
  });

  test('sans WebGL : espèce, taille, avis et liste à cocher, gardés après rechargement', async ({ page, api }) => {
    await withoutWebgl(page);
    await page.goto('/habitat');
    await expect(page.getByText('La vue 3D ne fonctionne pas sur cet appareil.')).toBeVisible();
    await expect(page.getByRole('img', { name: /^Plan vu de dessus/ }).first()).toBeVisible();

    const panel = settings(page);
    await panel.getByLabel('Espèce').selectOption({ label: 'Poisson rouge' });
    await expect(page.getByRole('heading', { level: 2, name: /^Poisson rouge, / })).toBeVisible();

    // Trop petit : l'avis le dit, puis la taille conseillée le corrige.
    await panel.getByRole('spinbutton', { name: 'Longueur' }).fill('30');
    await expect(panel.getByRole('status')).toContainText('Trop petit');
    await panel.getByRole('button', { name: 'Taille minimale' }).click();
    await expect(panel.getByRole('status')).not.toContainText('Trop petit');
    const width = await panel.getByRole('spinbutton', { name: 'Longueur' }).inputValue();

    const list = page.getByRole('region', { name: 'Tout ce qu’il faut' });
    const total = await list.getByRole('checkbox').count();
    expect(total).toBeGreaterThan(5);
    await list.getByRole('checkbox').first().check();
    await expect(list.getByText(`1 sur ${total} cochés`)).toBeVisible();
    await noSeriousViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // La cuve reste sur l'appareil, sans compte ni appel à l'API.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia:habitat:draft:v3') ?? '')).toContain('"checked":["');
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: /^Poisson rouge, / })).toBeVisible();
    await expect(settings(page).getByRole('spinbutton', { name: 'Longueur' })).toHaveValue(width);
    await expect(page.getByText(`1 sur ${total} cochés`)).toBeVisible();
    expect(api.calls.filter((call) => call.path.startsWith('/users/me/habitats'))).toEqual([]);
  });

  test('Premium : enregistrer un projet, le rouvrir, le supprimer après confirmation', async ({ page, api }) => {
    await withoutWebgl(page);
    api.user.isPremium = true;
    await signIn(page, { isPremium: true });
    await page.goto('/habitat');

    const projects = page.getByRole('region', { name: 'Mes projets' });
    await expect(projects.getByText('Aucun projet enregistré pour le moment.')).toBeVisible();
    await settings(page).getByLabel('Espèce').selectOption({ label: 'Poisson rouge' });
    await projects.getByLabel('Nom du projet').fill('Bac du salon');
    await projects.getByRole('button', { name: 'Enregistrer ce projet' }).click();
    await expect(projects.getByRole('status')).toContainText('« Bac du salon » est enregistré');
    expect(api.habitats).toHaveLength(1);
    expect(api.habitats[0].snapshot).toMatchObject({ version: 3, speciesId: 'goldfish' });

    await settings(page).getByLabel('Espèce').selectOption({ label: 'Combattant' });
    await expect(page.getByRole('heading', { level: 2, name: /^Combattant, / })).toBeVisible();
    await projects.getByRole('button', { name: /^Ouvrir/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: /^Poisson rouge, / })).toBeVisible();

    await projects.getByRole('button', { name: 'Supprimer Bac du salon' }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    expect(api.habitats).toHaveLength(1);
    await projects.getByRole('button', { name: 'Supprimer Bac du salon' }).click();
    await dialog.getByRole('button', { name: 'Supprimer' }).click();
    await expect(projects.getByText('Aucun projet enregistré pour le moment.')).toBeVisible();
    expect(api.habitats).toEqual([]);
  });
});
