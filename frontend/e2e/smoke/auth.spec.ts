import { EMAIL_CHANGE_TOKEN, expect, test, VALID_PASSWORD } from '../support/test';

const EMAIL = 'nouveau@captivia.test';

test.describe('Inscription', () => {
  test('formulaire : cases CGU et âge obligatoires, aucun appel API sans consentement', async ({ page, api }) => {
    await page.goto('/register');

    await expect(page.getByRole('heading', { level: 1, name: 'Un compte pour ne plus rien oublier' })).toBeVisible();
    // L'essai sans compte reste proposé à côté de l'inscription.
    await expect(page.getByRole('button', { name: 'Essayer sans compte' })).toBeVisible();
    const terms = page.getByRole('checkbox', { name: /conditions générales d’utilisation/ });
    const age = page.getByRole('checkbox', { name: /15 ans ou plus/ });
    await expect(terms).not.toBeChecked();
    await expect(age).not.toBeChecked();

    // Le mot de passe se relit (« Afficher ») au lieu de se taper deux fois.
    const password = page.getByLabel('Mot de passe', { exact: true });
    await page.getByLabel('E-mail').fill(EMAIL);
    await password.fill(VALID_PASSWORD);
    await expect(page.getByLabel('Confirmer le mot de passe')).toHaveCount(0);
    await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Créer mon compte' }).click();

    // Message dans la langue de la page (plus la bulle du navigateur), focus sur la case oubliée.
    await expect(page.getByText(/acceptez les conditions d’utilisation/)).toBeVisible();
    await expect(terms).toBeFocused();
    await expect(page).toHaveURL(/\/register$/);
    expect(api.callsTo('POST', '/auth/register')).toHaveLength(0);
  });

  test('mot de passe trop court : le message est sur le champ, aucun appel API', async ({ page, api }) => {
    await page.goto('/register');

    await page.getByLabel('E-mail').fill(EMAIL);
    await page.getByLabel('Mot de passe', { exact: true }).fill('court');
    await page.getByRole('checkbox', { name: /conditions générales d’utilisation/ }).check();
    await page.getByRole('checkbox', { name: /15 ans ou plus/ }).check();
    await page.getByRole('button', { name: 'Créer mon compte' }).click();

    await expect(page.getByText('Trop court : 10 caractères au minimum.')).toBeVisible();
    await expect(page.getByLabel('Mot de passe', { exact: true })).toBeFocused();
    expect(api.callsTo('POST', '/auth/register')).toHaveLength(0);
  });

  test('inscription réussie : consentements envoyés puis redirection vers Mes animaux', async ({ page, api }) => {
    await page.goto('/register');

    await page.getByLabel('E-mail').fill(EMAIL);
    await page.getByLabel('Mot de passe', { exact: true }).fill(VALID_PASSWORD);
    await page.getByRole('checkbox', { name: /conditions générales d’utilisation/ }).check();
    await page.getByRole('checkbox', { name: /15 ans ou plus/ }).check();
    await page.getByRole('button', { name: 'Créer mon compte' }).click();

    await expect(page).toHaveURL(/\/mes-animaux$/);
    await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible();

    const [call] = api.callsTo('POST', '/auth/register');
    expect(call.body).toMatchObject({
      email: EMAIL,
      password: VALID_PASSWORD,
      locale: 'fr',
      acceptTerms: true,
      ageConfirmed: true,
      timezone: expect.any(String),
    });
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe('e2e-register-token');
  });
});

test.describe('Connexion', () => {
  test('champs vides ou adresse incomplète : dit sur le champ, sans appel API', async ({ page, api }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page.getByText('Indiquez votre adresse e-mail.')).toBeVisible();
    await expect(page.getByText('Indiquez votre mot de passe.')).toBeVisible();
    await expect(page.getByLabel('E-mail')).toBeFocused();
    expect(api.callsTo('POST', '/auth/login')).toHaveLength(0);
  });

  test('identifiants incorrects : message d’erreur et session non ouverte', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('E-mail').fill('inconnu@captivia.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais-mot-de-passe');
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'E-mail ou mot de passe incorrect' })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  });

  test('connexion réussie : redirection vers Mes animaux et jeton conservé', async ({ page, api }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Content de vous revoir' })).toBeVisible();

    await page.getByLabel('E-mail').fill('smoke@captivia.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill(VALID_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/mes-animaux$/);
    await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe('e2e-login-token');
    expect(api.callsTo('POST', '/auth/login')[0].body).toMatchObject({ email: 'smoke@captivia.test' });
  });

  test('Mes animaux sans session : essai sans compte ou connexion', async ({ page, api }) => {
    await page.goto('/mes-animaux');

    await expect(page).toHaveURL(/\/mes-animaux$/);
    await expect(page.getByRole('button', { name: 'Essayer sans compte' })).toBeVisible();
    await page.getByRole('link', { name: 'J’ai déjà un compte' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Content de vous revoir' })).toBeVisible();
    // La connexion propose aussi l'essai sans compte.
    await expect(page.getByRole('button', { name: 'Essayer sans compte' })).toBeVisible();
    expect(api.callsTo('POST', '/auth/guest')).toHaveLength(0);
  });
});

test.describe('Page demandée', () => {
  test('sans session : la connexion ramène à la page ouverte', async ({ page }) => {
    await page.goto('/parametres/compte');
    await expect(page).toHaveURL(/\/login\?next=%2Fparametres%2Fcompte$/);
    await page.getByLabel('E-mail').fill('smoke@captivia.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill(VALID_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/parametres\/compte$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Profil et sécurité' })).toBeVisible();
  });
});

test.describe('Nouvelle adresse e-mail', () => {
  test('le lien reçu confirme l’adresse, même après un rechargement', async ({ page, api }) => {
    await page.goto(`/confirmer-adresse?token=${EMAIL_CHANGE_TOKEN}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Adresse changée' })).toBeVisible();
    await expect(page.getByText('neuve@captivia.test est maintenant l’adresse de votre compte.')).toBeVisible();
    // Le jeton ne reste pas dans l'adresse (historique, capture d'écran).
    await expect(page).toHaveURL(/\/confirmer-adresse$/);
    await page.reload();
    await expect(page.getByText('neuve@captivia.test est maintenant l’adresse de votre compte.')).toBeVisible();
    expect(api.callsTo('POST', '/auth/confirm-email-change')).toHaveLength(1);
  });

  test('un lien périmé le dit, sans rien changer', async ({ page }) => {
    await page.goto('/confirmer-adresse?token=perime');
    await expect(page.getByRole('heading', { level: 1, name: 'Ce lien n’est plus valable' })).toBeVisible();
    await expect(page.getByText('L’adresse de votre compte n’a pas changé.')).toBeVisible();
  });
});
