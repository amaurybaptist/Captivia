import { test, expect } from '@playwright/test';
import { openAnimal } from './support/session';

/**
 * Vérifie les fenêtres « Antécédents » et « Modifier l'animal » d'une vraie fiche. Demande le site et
 * l'API lancés : `npm run test:modals`, avec `E2E_API_URL` si l'API n'est pas sur
 * http://localhost:3001. Compte : voir `support/session.ts`.
 */
test.describe('Vérification des modals (Carnet de santé + Modifier l\'animal)', () => {
  test('ouverture puis vérification des deux modals', async ({ page }) => {
    await openAnimal(page);

    // --- Modal Antécédents (carnet complet dès la formule gratuite)
    await page.getByRole('button', { name: /ajouter une entrée|add entry/i }).click();
    const healthDialog = page.getByRole('dialog');
    await expect(healthDialog).toBeVisible({ timeout: 5000 });
    await expect(healthDialog.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(healthDialog.locator('#health-title')).toBeVisible();
    await expect(healthDialog.getByRole('button', { name: /enregistrer|save/i })).toBeVisible();
    await healthDialog.getByRole('button', { name: /annuler|cancel/i }).click();
    await expect(healthDialog).not.toBeVisible({ timeout: 3000 });

    // --- Modal Modifier l'animal
    await page.getByRole('button', { name: /autres actions pour|more actions for/i }).click();
    await page.getByRole('menuitem', { name: /modifier l'animal|edit animal/i }).click();

    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible({ timeout: 5000 });
    await expect(editDialog.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(editDialog.locator('#edit-animal-name')).toBeVisible();
    await expect(editDialog.getByRole('button', { name: /enregistrer|save/i })).toBeVisible();
    await expect(editDialog.getByRole('button', { name: /annuler|cancel/i })).toBeVisible();

    await editDialog.getByRole('button', { name: /annuler|cancel/i }).click();
    await expect(editDialog).not.toBeVisible({ timeout: 3000 });
  });
});
