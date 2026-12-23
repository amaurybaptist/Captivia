import { readFileSync } from 'node:fs';
import { expect, fixture, signIn, test, VALID_PASSWORD } from '../support/test';

test.describe('Paramètres du compte (RGPD)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('export des données : téléchargement du fichier JSON', async ({ page, api }) => {
    await page.goto('/parametres/compte');
    await expect(page.getByRole('heading', { level: 1, name: 'Profil et sécurité' })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exporter mes données' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^captivia-export-\d{4}-\d{2}-\d{2}\.json$/);
    const content = JSON.parse(readFileSync((await download.path()) as string, 'utf8'));
    expect(content).toEqual(fixture('account-export'));
    await expect(page.getByText('Export téléchargé')).toBeVisible();
    expect(api.callsTo('GET', '/users/me/export')).toHaveLength(1);
  });

  test('suppression : la confirmation est exigée, annuler n’envoie rien', async ({ page, api }) => {
    await page.goto('/parametres/compte');

    await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Supprimer définitivement votre compte ?' });
    await expect(dialog).toBeVisible();

    // Mot de passe vide : refus côté client, dit sur le champ.
    const password = dialog.getByLabel('Saisissez votre mot de passe pour confirmer');
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(password).toHaveAccessibleDescription('Le mot de passe est requis.');
    await expect(password).toBeFocused();

    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await expect(dialog).toBeHidden();
    expect(api.callsTo('DELETE', '/users/me')).toHaveLength(0);
    expect(await page.evaluate(() => localStorage.getItem('token'))).not.toBeNull();
  });

  test('suppression : mot de passe incorrect puis confirmation valide', async ({ page, api }) => {
    await page.goto('/parametres/compte');

    await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
    const dialog = page.getByRole('alertdialog');
    const password = dialog.getByLabel('Saisissez votre mot de passe pour confirmer');

    await password.fill('mauvais-mot-de-passe');
    await password.press('Enter');
    await expect(password).toHaveAccessibleDescription('Mot de passe incorrect.');
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).not.toBeNull();

    await password.fill(VALID_PASSWORD);
    await password.press('Enter');

    // Compte supprimé : déconnexion et retour à l'accueil.
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vous les aimez.');
    await expect(page.getByText('Votre compte et toutes vos données ont été supprimés.')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();

    const deletes = api.callsTo('DELETE', '/users/me');
    expect(deletes.map((c) => c.body)).toEqual([{ password: 'mauvais-mot-de-passe' }, { password: VALID_PASSWORD }]);
  });
});

test.describe('Compte : adresse, appareils, langue', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('changer d’adresse : rien ne change avant l’ouverture du lien', async ({ page, api }) => {
    await page.goto('/parametres/compte');
    const profile = page.getByRole('region', { name: 'Profil' });
    await profile.getByRole('button', { name: 'Changer d’adresse' }).click();
    await profile.getByLabel('Nouvelle adresse e-mail').fill('neuve@captivia.test');
    await profile.getByLabel('Mot de passe actuel').fill('mauvais-mot-de-passe');
    await profile.getByRole('button', { name: 'Envoyer le lien' }).click();
    await expect(profile.getByText('Mot de passe incorrect.')).toBeVisible();
    // Un mot de passe refusé n'est pas une session perdue.
    expect(await page.evaluate(() => localStorage.getItem('token'))).not.toBeNull();

    await profile.getByLabel('Mot de passe actuel').fill(VALID_PASSWORD);
    await profile.getByRole('button', { name: 'Envoyer le lien' }).click();
    await expect(profile.getByText('Lien envoyé à neuve@captivia.test')).toBeVisible();
    await expect(profile.getByText('smoke@captivia.test')).toBeVisible();
    expect(api.callsTo('POST', '/auth/change-email')).toHaveLength(2);
  });

  test('appareils : celui-ci est reconnu, un autre se déconnecte', async ({ page, api }) => {
    await page.goto('/parametres/compte');
    const devices = page.getByRole('region', { name: 'Appareils connectés' });
    await expect(devices.getByText('Chrome sur Windows')).toBeVisible();
    await expect(devices.getByText('Cet appareil')).toBeVisible();
    await devices.getByRole('button', { name: 'Déconnecter : Application Captivia sur Android' }).click();
    await expect(devices.getByRole('status')).toHaveText('Application Captivia sur Android : déconnecté.');
    expect(api.callsTo('DELETE', '/auth/sessions/session-tel')).toHaveLength(1);
    expect(api.devices).toHaveLength(1);
  });

  test('langue : enregistrée dans le compte, puis la page change', async ({ page, api }) => {
    await page.goto('/parametres/compte');
    await page.getByRole('region', { name: 'Profil' }).getByLabel('Langue').selectOption('de');
    await page.waitForURL(/\/de\/parametres\/compte$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Profil und Sicherheit' })).toBeVisible();
    expect(api.callsTo('PATCH', '/users/me')[0].body).toEqual({ locale: 'de' });
  });
});
