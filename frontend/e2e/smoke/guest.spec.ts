import {
  expect,
  fixture,
  GUEST_TOKEN,
  runAxe,
  signInAsGuest,
  TAKEN_EMAIL,
  test,
  UPGRADED_TOKEN,
  VALID_PASSWORD,
  type MockAnimal,
} from '../support/test';

/**
 * Mode invité (« Essayer sans compte ») : l'app s'utilise sans e-mail ni mot de passe avec
 * 1 animal et son carnet ; le 2e animal est verrouillé (compte + Premium) ; la création de
 * compte convertit la session sans perte de données.
 */
test.describe('Mode invité', () => {
  // La page servie est « en attente » : l'accueil la remplace sans erreur d'hydratation (vérifié en
  // fin de test par les garde-fous de `test`).
  test('sans session : /agenda propose l’essai, sans exception', async ({ page }) => {
    await page.goto('/agenda');
    await expect(page.getByRole('button', { name: 'Essayer sans compte' })).toBeVisible();
  });

  test('bandeau d’accueil : quatre animaux, mouvement réduit et boutons intacts', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/parametres');
    const banner = page.getByTestId('guest-welcome-banner');
    await expect(banner).toBeVisible();
    await expect(banner.getByText('Pour tous vos compagnons')).toBeVisible();
    await expect(banner.locator('svg[data-animal-illustration]')).toHaveCount(4);
    for (const animal of ['dog', 'gecko', 'bird', 'fish']) {
      await expect(banner.locator(`[data-animal-illustration="${animal}"]`)).toBeVisible();
    }
    expect(await banner.locator('g, path, ellipse, circle').evaluateAll((nodes) =>
      nodes.every((node) => getComputedStyle(node).animationName === 'none')
    )).toBe(true);
    await expect(page.getByRole('button', { name: 'Essayer sans compte' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'J’ai déjà un compte' })).toBeVisible();
  });

  test('essai sans compte → ajout d’un animal → 2e animal verrouillé', async ({ page, api }) => {
    await page.goto('/mes-animaux');

    // Sans session : le choix, pas une redirection vers la connexion.
    await expect(page.getByRole('heading', { level: 1, name: 'Commencez le carnet de votre animal' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'J’ai déjà un compte' })).toHaveAttribute('href', /\/login$/);
    await page.getByRole('button', { name: 'Essayer sans compte' }).click();

    await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible();
    await expect(page).toHaveURL(/\/mes-animaux$/);
    expect(api.callsTo('POST', '/auth/guest')[0].body).toEqual({ locale: 'fr', timezone: expect.any(String) });
    // Même stockage de session qu'une connexion (access + refresh token).
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(GUEST_TOKEN);
    expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBe('e2e-guest-refresh');
    // Rien à sauvegarder avant le premier animal.
    await expect(page.getByRole('region', { name: 'Sauvegardez vos données' })).toHaveCount(0);

    // Premier animal : le parcours en étapes, directement sur la page (espèce, puis nom).
    await expect(page.getByText('Étape 1 sur 3')).toBeVisible();
    await page.locator('#animal-species').fill('boa');
    await page.getByRole('option', { name: /Boa constrictor/ }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.locator('#animal-name').fill('Kaa');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    // Aucun soin conseillé pour cette espèce dans l'API simulée : l'étape le dit et mène à la journée.
    await page.getByRole('button', { name: 'Voir ma journée' }).click();
    await expect(page.getByRole('region', { name: 'Sauvegardez vos données' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Kaa/ }).first()).toBeVisible();
    const [create] = api.callsTo('POST', '/users/me/animals');
    expect(create.headers['authorization']).toBe(`Bearer ${GUEST_TOKEN}`);

    // Deuxième animal : emplacement verrouillé qui explique la valeur (compte + Premium).
    await expect(page.getByText('Ajouter un deuxième animal')).toBeVisible();
    await expect(page.getByText(/Plusieurs animaux\s: un compte, puis l’abonnement Premium/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Ajouter un animal/ })).toHaveCount(0);
    // Toutes les invitations « Créer un compte » (bandeau, emplacement, en-tête) mènent à la conversion.
    const ctas = page.getByRole('link', { name: 'Créer un compte' });
    expect(await ctas.count()).toBeGreaterThanOrEqual(2);
    for (const link of await ctas.all()) await expect(link).toHaveAttribute('href', /\/sauvegarder$/);
    await expect(page.getByText('Kaa et son carnet ne sont accessibles que depuis cet appareil.', { exact: false })).toBeVisible();
    expect(api.callsTo('POST', '/users/me/animals')).toHaveLength(1);
  });

  test('création de compte depuis l’invité : e-mail pris (409) puis conversion sans rechargement', async ({ page, api }) => {
    await signInAsGuest(page);
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/sauvegarder');

    await expect(page.getByRole('heading', { level: 1, name: 'Gardez votre carnet pour de bon' })).toBeVisible();
    await expect(page.getByText('Kaa et son carnet seront rattachés à votre compte.')).toBeVisible();

    const fill = async (email: string) => {
      await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
      await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(VALID_PASSWORD);
    };

    // Consentements obligatoires : aucun appel sans eux.
    await fill('kaa@captivia.test');
    await page.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(page.getByText(/acceptez les conditions d’utilisation/)).toBeVisible();
    expect(api.callsTo('POST', '/auth/upgrade')).toHaveLength(0);

    await page.getByRole('checkbox', { name: /conditions générales d’utilisation/ }).check();
    await page.getByRole('checkbox', { name: /15 ans ou plus/ }).check();

    // Adresse déjà utilisée : 409, message explicite, et le chemin vers ce compte.
    await fill(TAKEN_EMAIL);
    await page.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(page.getByText(/Un compte existe déjà avec cette adresse/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Se connecter à ce compte' })).toHaveAttribute('href', '/login');
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(GUEST_TOKEN);

    await fill('kaa@captivia.test');
    await page.getByRole('button', { name: 'Créer mon compte' }).click();

    await expect(page.getByText('Compte créé. Un lien de confirmation a été envoyé à kaa@captivia.test.')).toBeVisible();
    const calls = api.callsTo('POST', '/auth/upgrade');
    expect(calls).toHaveLength(2);
    expect(calls[1].headers['authorization']).toBe(`Bearer ${GUEST_TOKEN}`);
    expect(calls[1].body).toMatchObject({
      email: 'kaa@captivia.test',
      password: VALID_PASSWORD,
      locale: 'fr',
      acceptTerms: true,
      ageConfirmed: true,
    });
    // Nouvelle session en place, profil à jour sans rechargement.
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(UPGRADED_TOKEN);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('user'))) ?? '{}')).toMatchObject({
      email: 'kaa@captivia.test',
      isGuest: false,
    });

    // Les données suivent : Mes animaux liste toujours Kaa, sans bandeau invité.
    await page.getByRole('link', { name: 'Retour à mes animaux' }).click();
    await expect(page.getByRole('link', { name: /Kaa/ }).first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Sauvegardez vos données' })).toHaveCount(0);
    // Compte gratuit : le 2e animal mène désormais à Premium.
    await expect(page.getByRole('link', { name: 'Voir Premium' })).toHaveAttribute('href', /\/parametres\/abonnement$/);
  });

  test('actions réservées aux comptes : expliquées, jamais proposées à l’invité', async ({ page, api }) => {
    await signInAsGuest(page);
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/mes-animaux/animal-e2e-1');

    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    await expect(page.getByText(/Avec un compte gratuit, vous pouvez publier un avis de recherche/)).toBeVisible();
    expect(api.callsTo('GET', '/users/me/animals/animal-e2e-1/public-link')).toHaveLength(0);
    expect(api.callsTo('GET', '/users/me/animals/animal-e2e-1/lost-notice')).toHaveLength(0);

    const violations = await runAxe(page);
    expect(violations.filter((v) => v.impact === 'critical')).toEqual([]);
  });

  test('compte existant : l’animal suivi sans compte rejoint le compte à la connexion', async ({ page, api }) => {
    await signInAsGuest(page);
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/login');
    await expect(page.getByText('Kaa vous suit')).toBeVisible();
    await page.getByLabel('E-mail').fill('smoke@captivia.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill(VALID_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/mes-animaux$/);
    await expect(page.getByText('Kaa : carnet rattaché à votre compte.')).toBeVisible();
    const [claim] = api.callsTo('POST', '/auth/claim-guest');
    expect(claim.headers['authorization']).toBe('Bearer e2e-login-token');
    expect(claim.body).toEqual({ guestRefreshToken: 'e2e-guest-refresh' });
  });

  test('compte sans place : rien n’est perdu, le carnet attend dans Compte', async ({ page, api }) => {
    await signInAsGuest(page);
    api.animals = [fixture<MockAnimal>('animal')];
    api.accountFull = true;
    await page.goto('/login');
    await expect(page.getByText('Kaa vous suit')).toBeVisible();
    await page.getByLabel('E-mail').fill('smoke@captivia.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill(VALID_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    // Rien n'a bougé : la session de l'appareil est encore celle de l'invité.
    await expect(page.getByRole('heading', { level: 1, name: 'Kaa ne tient pas encore dans ce compte' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(GUEST_TOKEN);

    await page.getByRole('button', { name: 'Ouvrir mon compte' }).click();
    await expect(page).toHaveURL(/\/mes-animaux$/);
    await page.goto('/parametres/compte');
    const parked = page.getByRole('region', { name: 'Suivi sans compte sur cet appareil' });
    await expect(parked.getByText('Kaa')).toBeVisible();
    await parked.getByRole('button', { name: 'Rattacher à ce compte' }).click();
    await expect(parked.getByText('Votre formule n’a pas de place pour un animal de plus.')).toBeVisible();

    // Une place se libère : le carnet rejoint le compte.
    api.accountFull = false;
    await parked.getByRole('button', { name: 'Rattacher à ce compte' }).click();
    await expect(page.getByText('Kaa : carnet rattaché à votre compte.')).toBeVisible();
    await expect(parked).toHaveCount(0);
  });
});
