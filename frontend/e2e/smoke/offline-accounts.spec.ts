import type { BrowserContext, Page } from '@playwright/test';
import { ANNA, BRUNO, GUEST, installAccounts, jwtFor, openSession, tracesOf, userOf, type Account, type AccountsApi } from '../support/accounts';
import { deviceContent } from '../support/device';
import { API_ORIGIN, installMockApi } from '../support/mock-api';
import { expect, test, VALID_PASSWORD } from '../support/test';

/**
 * Cloisonnement (docs/OFFLINE.md § 3) : dans un vrai navigateur, rien d'un compte n'est montré ni
 * lisible sur l'appareil une fois sa session finie, quelle que soit la façon dont elle finit.
 */
test.use({ serviceWorkers: 'allow' });

let accounts: AccountsApi;
test.beforeEach(async ({ page }) => {
  test.slow();
  accounts = await installAccounts(page);
});

/** Ouvre les écrans du compte et remplit tout ce qu'il peut laisser sur l'appareil. */
async function fillDevice(page: Page, account: Account) {
  await page.goto(`/mes-animaux/${account.animalId}`);
  await expect(page.getByRole('heading', { level: 1, name: account.animal })).toBeVisible();
  // La fiche est gardée quelques secondes après son affichage.
  await expect.poll(async () => (await deviceContent(page)).includes(`/mes-animaux/${account.animalId}`), { timeout: 30_000 }).toBe(true);
  await page.evaluate(({ id, animal }) => {
    localStorage.setItem('captivia:agenda-feed-url', JSON.stringify({ userId: id, url: `https://api.test/agenda/${id}.ics` }));
    localStorage.setItem('captivia:habitat:draft:v3', JSON.stringify({ name: `Terrarium de ${animal}` }));
    localStorage.setItem('captivia.habitat-plan.reptiles', JSON.stringify({ note: animal }));
  }, account);
  await page.goto('/mes-animaux');
  await expect(page.getByText(account.care).first()).toBeVisible();
  // Données et adresse de la fiche bien présentes : sans cela, la suite ne prouverait rien.
  await expect
    .poll(async () => {
      const content = await deviceContent(page);
      return [content.includes(`Carnet de ${account.animal}`), content.includes(account.care)];
    })
    .toEqual([true, true]);
}

async function expectNoTrace(page: Page, account: Account) {
  const left = async () => {
    const content = await deviceContent(page);
    return tracesOf(account).filter((trace) => content.includes(trace));
  };
  await expect.poll(left, { timeout: 15_000 }).toEqual([]);
  // Toujours vrai un instant après : aucune écriture en retard.
  await page.waitForTimeout(1_000);
  expect(await left()).toEqual([]);
  const shown = await page.evaluate(() => `${document.title}\n${document.body.innerText}`);
  expect(tracesOf(account).filter((trace) => shown.includes(trace)), 'à l’écran').toEqual([]);
}

async function logout(page: Page, isMobile: boolean) {
  await page.goto('/parametres');
  await pressLogout(page, isMobile);
}

/** Bouton du rail sur ordinateur, de la page « Compte » sur téléphone. */
async function pressLogout(page: Page, isMobile: boolean) {
  await page.locator(isMobile ? 'main' : '.app-shell__rail').getByRole('button', { name: 'Déconnexion' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBeNull();
}

async function login(page: Page, account: Account) {
  await page.goto('/login');
  await submitLogin(page, account);
  await expect(page.getByText(account.care).first()).toBeVisible();
}

async function submitLogin(page: Page, account: Account) {
  await page.getByRole('textbox', { name: 'E-mail' }).fill(account.email!);
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(VALID_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

async function cutNetwork(page: Page, context: BrowserContext) {
  await page.route(`${API_ORIGIN}/**`, (route) => route.abort('internetdisconnected'));
  await context.setOffline(true);
}

test('déconnexion, puis un autre compte : rien du premier, même sans réseau', async ({ page, context, isMobile }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  await logout(page, isMobile);
  await expectNoTrace(page, ANNA);

  await login(page, BRUNO);
  await expect
    .poll(async () => {
      const content = await deviceContent(page);
      return content.includes(BRUNO.care) && content.split('\n').some((line) => line.endsWith('/mes-animaux'));
    }, { timeout: 30_000 })
    .toBe(true);
  await expectNoTrace(page, ANNA);
  await cutNetwork(page, context);
  await page.goto('/mes-animaux');
  await expect(page.getByText(BRUNO.care).first()).toBeVisible();
  await expect(page.locator('[data-connection]')).toContainText('Hors ligne, données du');
  await expect(page.getByText(ANNA.animal)).toHaveCount(0);
});

test('connexion d’un compte par-dessus une session ouverte (invité qui retrouve le sien)', async ({ page }) => {
  await openSession(page, GUEST);
  await fillDevice(page, GUEST);
  await login(page, BRUNO);
  await expectNoTrace(page, GUEST);
});

test('invité devenu compte : même personne, son carnet reste lisible', async ({ page, context }) => {
  await openSession(page, GUEST);
  await fillDevice(page, GUEST);
  await page.route(`${API_ORIGIN}/auth/upgrade`, (route) =>
    route.fulfill({
      status: 201,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ accessToken: jwtFor(GUEST), refreshToken: 'refresh-compte-invite', user: { ...userOf(GUEST), email: 'capucine@captivia.test', isGuest: false } }),
    }),
  );
  await page.goto('/sauvegarder');
  await page.getByRole('textbox', { name: 'E-mail' }).fill('capucine@captivia.test');
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(VALID_PASSWORD);
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: /Créer mon compte|Sauvegarder/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('user') ?? '')).toContain('capucine@captivia.test');
  expect(await deviceContent(page)).toContain('Terrarium de Capucine');
  await cutNetwork(page, context);
  await page.goto('/mes-animaux');
  await expect(page.getByText(GUEST.care).first()).toBeVisible();
});

test('session expirée ou révoquée par le serveur', async ({ page }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  accounts.revoked.add(ANNA.id);
  await page.goto('/agenda');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  await expectNoTrace(page, ANNA);
});

test('session finie pendant que l’app était fermée : effacée au lancement', async ({ page }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  accounts.revoked.add(ANNA.id);
  // Jeton d'accès expiré : le renouvellement, au lancement, est refusé.
  await page.evaluate((token) => localStorage.setItem('token', token), jwtFor(ANNA, 1));
  await page.goto('/mes-animaux');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  await expectNoTrace(page, ANNA);
});

test('effacement interrompu (onglet fermé) : terminé au lancement suivant', async ({ page }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  // État laissé par un onglet fermé entre le retrait du jeton et la fin de l'effacement.
  await page.goto('/cgu');
  await page.evaluate(() => {
    for (const key of ['token', 'refreshToken', 'user', 'captivia:agenda-feed-url', 'captivia:habitat:draft:v3', 'captivia.habitat-plan.reptiles']) localStorage.removeItem(key);
  });
  await page.goto('/cgu');
  await expectNoTrace(page, ANNA);
});

test('suppression du compte', async ({ page }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  await page.goto('/parametres/compte');
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  const password = page.getByRole('alertdialog').getByLabel('Saisissez votre mot de passe pour confirmer');
  await password.fill(VALID_PASSWORD);
  await password.press('Enter');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  await expectNoTrace(page, ANNA);
});

test('deux onglets : la déconnexion puis l’autre compte valent pour les deux', async ({ page, context, isMobile }) => {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  const second = await context.newPage();
  await installMockApi(second);
  await installAccounts(second);
  await second.goto('/mes-animaux');
  await expect(second.getByText(ANNA.care).first()).toBeVisible();

  await logout(page, isMobile);
  await expect(second.getByText(ANNA.care)).toHaveCount(0);
  await expectNoTrace(second, ANNA);

  await login(page, BRUNO);
  await second.bringToFront();
  await expect(second.getByText(BRUNO.care).first()).toBeVisible();
  await expect(second.getByText(ANNA.animal)).toHaveCount(0);
});

test('deux onglets : un autre compte prend la place sans déconnexion', async ({ page, context }) => {
  await openSession(page, GUEST);
  await fillDevice(page, GUEST);
  const second = await context.newPage();
  await installMockApi(second);
  const secondApi = await installAccounts(second);
  await second.goto(`/mes-animaux/${GUEST.animalId}`);
  await expect(second.getByRole('heading', { level: 1, name: GUEST.animal })).toBeVisible();

  await login(page, BRUNO);
  await expect(second.getByText(GUEST.animal)).toHaveCount(0);
  await expectNoTrace(second, GUEST);
  expect(secondApi.writes.filter((write) => write.account === BRUNO.id)).toEqual([]);
});

/** Laisse une lecture du compte en route, puis le déconnecte sans recharger le document. */
async function logoutDuringSlowRead(page: Page, isMobile: boolean) {
  await openSession(page, ANNA);
  await fillDevice(page, ANNA);
  const slow = accounts.hold(ANNA);
  await page.goto('/parametres');
  // Navigation interne : la requête de la page quittée continue dans le même document.
  await page.getByRole('link', { name: /^Aujourd.hui$/ }).locator('visible=true').first().click();
  await slow.arrived;
  await page.getByRole('button', { name: 'Ouvrir le menu' }).locator('visible=true').first().click();
  await page.getByRole('dialog').getByRole('link', { name: 'Compte', exact: true }).click();
  await pressLogout(page, isMobile);
  return slow;
}

test('requête lente finie après la déconnexion', async ({ page, isMobile }) => {
  const slow = await logoutDuringSlowRead(page, isMobile);
  slow.release();
  await expectNoTrace(page, ANNA);
});

test('requête lente finie après l’arrivée d’un autre compte, dans le même document', async ({ page, isMobile }) => {
  const slow = await logoutDuringSlowRead(page, isMobile);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.getByRole('link', { name: 'J’ai déjà un compte' }).locator('visible=true').first().click();
  await submitLogin(page, BRUNO);
  // La connexion ramène à la page quittée (Compte) : ses animaux sont à un clic, sans recharger.
  await page.getByRole('link', { name: 'Aujourd’hui' }).locator('visible=true').first().click();
  await expect(page.getByText(BRUNO.care).first()).toBeVisible();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  slow.release();
  await expectNoTrace(page, ANNA);
  await expect(page.getByText(BRUNO.care).first()).toBeVisible();
  expect(accounts.writes.filter((write) => write.account === ANNA.id)).toEqual([]);
});
