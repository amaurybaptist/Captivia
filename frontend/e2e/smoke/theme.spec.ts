import { expect, signIn, test } from '../support/test';

test.describe('Choix du thème', () => {
  test('en-tête du site : le contrôle visible bascule et garde le choix après rechargement', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const themeButton = page.getByRole('button', { name: /^Thème :/ });
    await expect(themeButton).toBeVisible();
    await themeButton.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'natural');
    await expect(themeButton).toHaveAccessibleName('Thème : Naturel. Passer à Sombre');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim())).toBe('#f6f3ec');
    await themeButton.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia.theme'))).toBe('dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(themeButton).toHaveAccessibleName('Thème : Sombre. Passer à Clair');
    await themeButton.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim())).toMatch(/^#(?:fff|ffffff)$/i);
    await expect.poll(() => page.evaluate(() => {
      const colors = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => meta.content);
      return colors.length > 0 && colors.every((color) => color.toLowerCase() === '#ffffff');
    })).toBe(true);
  });

  test('l’accueil invité garde les teintes d’origine en naturel et devient blanc en clair', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/mes-animaux');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const area = page.locator('[data-place="cat"]').first();
    const tint = () => area.evaluate((node) => getComputedStyle(node).getPropertyValue('--tint').trim());
    const button = page.getByRole('button', { name: /^Thème :/ }).locator('visible=true').first();
    await expect.poll(tint).toMatch(/^#(?:fff|ffffff)$/i);
    await expect(area).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await button.click();
    await expect.poll(tint).toBe('#e8e2ee');
    await button.click();
    await expect.poll(tint).toBe('#2f2220');
  });

  test('paramètres : clair, naturel, sombre et système suivent les choix malgré la préférence système opposée', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await signIn(page);
    await page.goto('/parametres');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Clair', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toMatch(/^(only light|light only)$/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia.theme'))).toBe('light');

    await page.getByRole('button', { name: 'Naturel', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'natural');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'natural');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'natural');
    await page.getByRole('button', { name: 'Sombre', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia.theme'))).toBe('dark');

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByRole('button', { name: 'Système', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('captivia.theme'))).toBe('system');
  });

  test('le choix des paramètres est partagé avec le contrôle app et suit la navigation vers Espèces', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await signIn(page);
    await page.goto('/parametres');

    await page.getByRole('button', { name: 'Sombre', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('link', { name: 'Espèces', exact: true }).click();
    await expect(page).toHaveURL(/\/especes(?:\?.*)?$/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: /^Thème :/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Ouvrir le menu' }).locator('visible=true').first().click();
    await page.getByRole('dialog').getByRole('link', { name: 'Compte', exact: true }).click();
    await expect(page).toHaveURL(/\/parametres(?:\?.*)?$/);
    await expect(page.getByRole('button', { name: 'Clair', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
