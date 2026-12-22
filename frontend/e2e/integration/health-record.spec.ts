import { test, expect } from '@playwright/test';
import { openAnimal } from '../support/session';

/**
 * Tests du carnet de santé : formulaire lisible, champs visibles, possibilité de cocher le type et de remplir titre/date/notes.
 */
test.describe('Carnet de santé (health record)', () => {
  test.beforeEach(async ({ page }) => {
    await openAnimal(page);
  });

  test('ouvre le modal et affiche tous les champs avec labels visibles', async ({ page }) => {
    // Cliquer sur "Ajouter une entrée" (carnet de santé)
    const addEntryBtn = page.getByRole('button', { name: /ajouter une entrée|add entry/i });
    await addEntryBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Titre du modal
    await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();

    // Type : légende + 3 options (radio)
    const typeLegend = dialog.getByText(/type d'entrée|entry type/i);
    await expect(typeLegend).toBeVisible();
    const radios = dialog.getByRole('radio');
    await expect(radios).toHaveCount(3);

    // Champs de formulaire, chacun relié à son libellé
    await expect(dialog.getByLabel(/titre de l'entrée|entry title/i)).toHaveAttribute('id', 'health-title');
    await expect(dialog.getByLabel(/^date/i)).toHaveAttribute('id', 'health-date');
    await expect(dialog.getByLabel(/^notes/i)).toHaveAttribute('id', 'health-notes');
    for (const id of ['health-title', 'health-date', 'health-notes']) await expect(dialog.locator(`#${id}`)).toBeVisible();

    // Boutons Enregistrer et Annuler
    await expect(dialog.getByRole('button', { name: /enregistrer|save/i })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /annuler|cancel/i })).toBeVisible();
  });

  test('permet de choisir un type (radio), remplir titre et date, et enregistrer', async ({ page }) => {
    const addEntryBtn = page.getByRole('button', { name: /ajouter une entrée|add entry/i });
    await addEntryBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Un vaccin se note dans « Vaccinations » : le type n'est plus proposé ici.
    await expect(dialog.getByRole('radio', { name: /vaccin|vaccine/i })).toHaveCount(0);
    await dialog.getByRole('radio', { name: /opération|surgery/i }).check();

    // Titre propre à ce passage : le compte peut servir plusieurs fois.
    const title = `Stérilisation ${Date.now()}`;
    await dialog.locator('#health-title').fill(title);

    // Remplir la date (aujourd'hui)
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await dialog.locator('#health-date').fill(today);

    // Optionnel : notes
    await dialog.locator('#health-notes').fill('Contrôle dans dix jours');

    // Enregistrer
    await dialog.getByRole('button', { name: /enregistrer|save/i }).click();

    // La fenêtre se ferme et l'entrée se relit dans la rubrique.
    await expect(dialog).not.toBeVisible({ timeout: 5000 });
    const section = page.getByRole('region', { name: /antécédents/i });
    await expect(section.getByRole('heading', { name: title })).toBeVisible();
    await expect(section.getByRole('listitem').filter({ hasText: title }).getByText('Contrôle dans dix jours')).toBeVisible();

    // Relue après rechargement : elle vient bien du serveur.
    await page.reload();
    await expect(section.getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 });
  });
});
