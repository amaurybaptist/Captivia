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

const settings = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Réglages de l’habitat' });

/** Les trois dimensions : à côté de la scène au bureau, sous le bouton « Dimensions » sur téléphone. */
async function sizes(page: import('@playwright/test').Page, isMobile: boolean) {
  if (!isMobile) return settings(page);
  const button = page.getByRole('button', { name: 'Dimensions', exact: true });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return page.getByRole('group', { name: 'Dimensions intérieures' });
}

/** Ce que montre la caméra : la place des cotes et des repères posés sur la scène. */
const camera = (page: import('@playwright/test').Page) =>
  page.locator('.habitat-studio-layer').evaluate((layer) => [...layer.children].map((node) => (node as HTMLElement).style.transform).join());
/** Écart entre deux repères : il grandit quand on se rapproche. */
const spread = (page: import('@playwright/test').Page) =>
  page.locator('.habitat-studio-marker').evaluateAll((nodes) => {
    const at = nodes.map((node) => new DOMMatrix((node as HTMLElement).style.transform));
    return Math.max(...at.flatMap((a) => at.map((b) => Math.hypot(a.e - b.e, a.f - b.f))));
  });

type Finger = { x: number; y: number };
/** Un geste tactile réel, en douze pas : `path` donne la place des doigts de 0 à 1. */
async function gesture(page: import('@playwright/test').Page, path: (progress: number) => Finger[]) {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Finger[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map((finger, id) => ({ ...finger, id })) });
  await send('touchStart', path(0));
  for (let step = 1; step <= 12; step += 1) await send('touchMove', path(step / 12));
  await send('touchEnd', []);
  await session.detach();
}

async function openScene(page: import('@playwright/test').Page, species = 'leopard') {
  await page.goto(`/habitat?espece=${species}`);
  await expect(page.locator('figure canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.habitat-studio-marker').first()).toBeVisible({ timeout: 30_000 });
  const box = (await page.locator('.habitat-studio-canvas').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

test.describe('Atelier d’habitat', () => {
  test('scène 3D : elle se dessine sous la CSP réelle, et le plan coté reste à un geste', async ({ page }) => {
    test.slow();
    await page.goto('/habitat?espece=bearded_dragon');
    await expect(page.getByRole('heading', { level: 1, name: 'Atelier d’habitat' })).toBeVisible();
    // Le fixture échoue sur toute violation de CSP : c'est ici qu'un décodeur WebAssembly refusé se verrait.
    await expect(page.locator('figure canvas')).toBeVisible({ timeout: 30_000 });
    const toolbar = page.getByRole('group', { name: 'Affichage de la scène' });
    await expect(toolbar.getByRole('link', { name: 'Modifier le décor · Premium' })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Modifier le décor' })).toHaveCount(0);
    await toolbar.getByRole('button', { name: 'De dessus' }).click();
    await toolbar.getByRole('button', { name: 'Plan coté' }).click();
    await expect(page.locator('figure canvas')).toHaveCount(0);
    await expect(page.getByRole('img', { name: /^Plan vu de dessus/ }).first()).toBeVisible();
  });

  test('cage et enclos : une espèce trouvée par la recherche, sa scène et sa liste', async ({ page }) => {
    test.slow();
    await openScene(page, 'cavia_porcellus');
    await expect(page.getByRole('checkbox', { name: 'Cage', exact: true })).toBeVisible();
    await noSeriousViolations(page);
    const search = settings(page).getByRole('combobox', { name: 'Chercher une espèce' });
    await search.fill('caballus');
    await settings(page).getByRole('option', { name: /Equus caballus/ }).click();
    await expect(settings(page).getByLabel('Espèce', { exact: true })).toHaveValue('equus_caballus');
    await expect(page.getByRole('checkbox', { name: 'Clôture de l’enclos', exact: true })).toBeVisible();
    await expect(page.getByText('La pâture s’y ajoute.')).toBeVisible();
    await expect(page.locator('figure canvas')).toBeVisible();
  });

  test('à la souris : la molette rapproche puis éloigne, et rend la page une fois la cuve entière', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Molette : bureau seulement.');
    test.slow();
    const { x, y } = await openScene(page);
    const whole = await spread(page);
    await page.mouse.move(x, y);
    for (let notch = 0; notch < 3; notch += 1) await page.mouse.wheel(0, -100);
    await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.2);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    for (let notch = 0; notch < 3; notch += 1) await page.mouse.wheel(0, 100);
    await expect.poll(() => spread(page)).toBeCloseTo(whole, 0);
    await page.waitForTimeout(250);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await spread(page)).toBeCloseTo(whole, 0);

    // Sans molette : les deux boutons, au clavier aussi.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Rapprocher' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.2);
  });

  test('au doigt : pincer rapproche, un doigt tourne ou fait défiler, même parti d’un repère', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Gestes tactiles : téléphone seulement.');
    test.slow();
    const { x, y } = await openScene(page);
    const whole = await spread(page);
    await gesture(page, (t) => [{ x, y: y - 30 - t * 30 }, { x, y: y + 30 + t * 30 }]);
    await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.2);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await gesture(page, (t) => [{ x, y: y - 80 + t * 60 }, { x, y: y + 80 - t * 60 }]);
    await expect.poll(() => spread(page)).toBeLessThan(whole * 1.1);

    const marker = (await page.locator('.habitat-studio-marker').nth(4).boundingBox())!;
    const from = { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 };
    const before = await camera(page);
    await gesture(page, (t) => [{ x: from.x + t * 90, y: from.y }]);
    await expect.poll(() => camera(page)).not.toBe(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await gesture(page, (t) => [{ x, y: y + 60 - t * 120 }]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
  });

  test('sur téléphone : les dimensions se règlent avec la cuve à l’écran', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Au bureau, les réglages sont à côté de la scène.');
    test.slow();
    await openScene(page);
    const panel = await sizes(page, isMobile);
    for (const name of ['Longueur', 'Profondeur', 'Hauteur']) await expect(panel.getByRole('slider', { name })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('figure canvas')).toBeInViewport({ ratio: 0.95 });
    await panel.getByRole('slider', { name: 'Longueur' }).fill('60');
    await expect(page.locator('[data-point="measure-width"]')).toHaveText('60 cm');
    await expect(panel).toContainText('Trop petit');
    await noSeriousViolations(page);
    await panel.getByRole('slider', { name: 'Longueur' }).press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.getByRole('button', { name: 'Dimensions', exact: true })).toBeFocused();
  });

  test('sur téléphone, Premium : un décor suit le doigt sans faire défiler la page', async ({ page, api, isMobile }) => {
    test.skip(!isMobile, 'Gestes tactiles : téléphone seulement.');
    test.slow();
    api.user.isPremium = true;
    await signIn(page, { isPremium: true });
    await openScene(page);
    await page.getByRole('group', { name: 'Affichage de la scène' }).getByRole('button', { name: 'De dessus' }).click();
    const marker = page.getByRole('button', { name: /^\d+\. Cachette côté chaud/ });
    await expect(marker).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const place = () => marker.evaluate((node) => node.style.transform);
    const before = await place();
    const width = await page.locator('[data-point="measure-width"]').evaluate((node) => (node as HTMLElement).style.transform);
    const box = (await marker.boundingBox())!;
    // L'entrée dans l'éditeur masque automatiquement les repères, puis le doigt
    // se pose sur le décor lui-même. Ni l'ancien repère ni le détail ne couvrent le mouvement.
    const markers = page.getByRole('button', { name: 'Repères', exact: true });
    await page.getByRole('button', { name: 'Modifier le décor' }).dispatchEvent('click');
    await expect(markers).toHaveAttribute('aria-pressed', 'false');
    await expect(marker).toHaveCount(0);
    await expect(page.locator('.habitat-studio-card')).toHaveCount(0);
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await gesture(page, (t) => [{ x: from.x + t * 10, y: from.y - t * 50 }]);
    await expect(page.locator('.habitat-studio-card')).toHaveCount(0);
    await markers.dispatchEvent('click');
    await expect(marker).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // La caméra n'a pas bougé : la cote est restée en place, le décor non.
    expect(await page.locator('[data-point="measure-width"]').evaluate((node) => (node as HTMLElement).style.transform)).toBe(width);
    await expect.poll(place).not.toBe(before);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia:habitat:draft:v3') ?? '')).toContain('"items":[');
  });

  test('Premium : composer un décor 3D, déplacer, retirer, restaurer et garder le brouillon', async ({ page, api, isMobile }) => {
    test.slow();
    api.user.isPremium = true;
    await signIn(page, { isPremium: true });
    await openScene(page, 'betta');
    const toolbar = page.getByRole('group', { name: 'Affichage de la scène' });
    await toolbar.getByRole('button', { name: 'Modifier le décor' }).click();
    const editor = page.getByRole('region', { name: 'Modifier le décor' });
    const picker = editor.getByRole('combobox', { name: 'Choisir un objet' });
    const original = await picker.locator('option').count();
    await editor.getByRole('button', { name: 'Partir d’un décor vide' }).click();
    expect(await picker.locator('option').count()).toBeLessThan(original);
    const lockedCount = await picker.locator('option').count();
    expect(lockedCount).toBeGreaterThan(1);
    await editor.getByRole('button', { name: 'Roche', exact: true }).click();
    await expect(picker.locator('option')).toHaveCount(lockedCount + 1);
    const id = await picker.inputValue();
    const saved = () => page.evaluate((id) => JSON.parse(localStorage.getItem('captivia:habitat:draft:v3') ?? '{}').items?.find((item: { id: string }) => item.id === id), id);
    await expect.poll(saved).toBeTruthy();
    const before = await saved();
    await editor.getByRole('button', { name: 'Vers la droite' }).click();
    await expect.poll(async () => (await saved())?.position[0]).toBeGreaterThan(before.position[0]);
    await editor.getByRole('button', { name: 'Monter' }).click();
    await expect.poll(async () => (await saved())?.position[1]).toBeGreaterThan(before.position[1]);
    await editor.getByRole('button', { name: 'Tourner' }).click();
    await expect.poll(async () => (await saved())?.rotation).toBeGreaterThan(0);
    await editor.getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(async () => (await saved())?.rotation).toBe(0);
    await editor.getByRole('button', { name: 'Rétablir' }).click();
    await expect.poll(async () => (await saved())?.rotation).toBeGreaterThan(0);
    await expect(page.locator('figure canvas')).toBeVisible();
    const projects = page.getByRole('region', { name: 'Mes projets' });
    await projects.getByLabel('Nom du projet').fill('Décor 3D test');
    await projects.getByRole('button', { name: 'Enregistrer ce projet' }).click();
    await expect(projects.getByRole('status')).toContainText('« Décor 3D test » est enregistré');
    const savedProject = structuredClone(api.habitats[0].snapshot);
    expect(savedProject).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ id, kind: 'rock', rotation: expect.any(Number) })]) });
    if (isMobile && process.env.HABITAT_SCREENSHOT) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: process.env.HABITAT_SCREENSHOT, fullPage: true });
    }
    await page.reload();
    await expect(page.locator('figure canvas')).toBeVisible({ timeout: 30_000 });
    await toolbar.getByRole('button', { name: 'Modifier le décor' }).click();
    await picker.selectOption(id);
    await editor.getByRole('button', { name: 'Retirer' }).click();
    await expect(picker.locator('option')).toHaveCount(lockedCount);
    await editor.getByRole('button', { name: 'Disposition d’origine' }).click();
    await expect(picker.locator('option')).toHaveCount(original);
    expect(api.habitats[0].snapshot).toEqual(savedProject);
    await editor.getByRole('button', { name: 'Annuler' }).click();
    await expect(picker.locator('option')).toHaveCount(lockedCount);
    await projects.getByRole('button', { name: /^Ouvrir/ }).click();
    await expect(picker.locator('option')).toHaveCount(lockedCount + 1);
    await picker.selectOption(id);
    await expect.poll(async () => (await saved())?.rotation).toBeGreaterThan(0);
    await noSeriousViolations(page);
  });

  test('sans WebGL : espèce, taille, avis et liste à cocher, gardés après rechargement', async ({ page, api, isMobile }) => {
    await withoutWebgl(page);
    await page.goto('/habitat');
    await expect(page.getByText('La vue 3D ne fonctionne pas sur cet appareil.')).toBeVisible();
    await expect(page.getByRole('img', { name: /^Plan vu de dessus/ }).first()).toBeVisible();

    const panel = settings(page);
    await panel.getByLabel('Espèce', { exact: true }).selectOption({ label: 'Poisson rouge' });
    await expect(page.getByRole('heading', { level: 2, name: /^Poisson rouge, / })).toBeVisible();

    // Trop petit : l'avis le dit, puis la taille conseillée le corrige.
    const size = await sizes(page, isMobile);
    await size.getByRole('spinbutton', { name: 'Longueur' }).fill('30');
    // Le premier message annoncé du panneau est celui de la recherche d'espèce, vide ici.
    const verdict = panel.getByRole('status').last();
    await expect(verdict).toContainText('Trop petit');
    await panel.getByRole('button', { name: 'Taille minimale' }).click();
    await expect(verdict).toContainText('Minimum publié atteint');
    const width = await size.getByRole('spinbutton', { name: 'Longueur' }).inputValue();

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
    await expect((await sizes(page, isMobile)).getByRole('spinbutton', { name: 'Longueur' })).toHaveValue(width);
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
    await settings(page).getByLabel('Espèce', { exact: true }).selectOption({ label: 'Poisson rouge' });
    await projects.getByLabel('Nom du projet').fill('Bac du salon');
    await projects.getByRole('button', { name: 'Enregistrer ce projet' }).click();
    await expect(projects.getByRole('status')).toContainText('« Bac du salon » est enregistré');
    expect(api.habitats).toHaveLength(1);
    expect(api.habitats[0].snapshot).toMatchObject({ version: 3, speciesId: 'goldfish' });

    await settings(page).getByLabel('Espèce', { exact: true }).selectOption({ label: 'Combattant' });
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

test('oiseaux et reptiles : scène animée, pause et préférence de mouvement réduit', async ({ page }) => {
  test.slow();
  for (const species of ['melopsittacus_undulatus', 'leopard']) {
    await openScene(page, species);
    const canvas = page.locator('figure canvas');
    const pause = page.getByRole('button', { name: 'Figer les animations' });
    await expect(pause).toBeVisible();
    const first = await canvas.screenshot();
    await page.waitForTimeout(1000);
    const second = await canvas.screenshot();
    expect(first.equals(second)).toBe(false);
    await pause.click();
    await expect(page.getByRole('button', { name: 'Relancer les animations' })).toBeVisible();
    // Le défilement mobile et les ombres de contact peuvent encore se stabiliser après le clic.
    await expect.poll(async () => {
      const stopped = await canvas.screenshot();
      await page.waitForTimeout(500);
      return stopped.equals(await canvas.screenshot());
    }, { timeout: 15_000 }).toBe(true);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openScene(page, 'melopsittacus_undulatus');
  await expect(page.getByRole('button', { name: 'Figer les animations' })).toHaveCount(0);
});
