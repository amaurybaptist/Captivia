import { mockCare, mockDay } from '../support/mock-api';
import { expect, runAxe, signIn, test } from '../support/test';

/** Outils du compte : agenda des soins, abonnement, magasin (lot 4). */
test.describe('Outils du compte', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  const twoAnimals = [
    { id: 'animal-e2e-1', name: 'Kaa', speciesId: 2448340 },
    { id: 'animal-e2e-2', name: 'Pogo', speciesId: 2448407 },
  ];
  const cares = () => [
    mockCare(1, '20:00', { title: 'Nourrissage', detail: '1 rat moyen' }),
    mockCare(2, '09:00', { title: 'Traitement de Pogo', type: 'medication', animalId: 'animal-e2e-2', animalName: 'Pogo' }),
    mockCare(3, '14:00', { title: 'Bilan annuel', type: 'vet_appointment' }),
  ];

  test('agenda en liste : filtres gardés dans l’adresse, période et abonnement calendrier', async ({ page, api }) => {
    api.animals = twoAnimals;
    api.agenda = cares();
    await page.goto('/agenda');
    await expect(page.getByRole('heading', { level: 1, name: 'Agenda des soins' })).toBeVisible();
    const main = page.getByRole('main');
    await expect(main).toContainText('Bilan annuel');
    await expect(main).toContainText('Traitement de Pogo');

    // Animal, puis type : les deux filtres se combinent et survivent à un rechargement.
    const animal = page.getByLabel('Animal', { exact: true });
    await expect(animal.getByRole('option')).toHaveText(['Tous les animaux', 'Kaa', 'Pogo']);
    await animal.selectOption('animal-e2e-1');
    await expect(main).not.toContainText('Traitement de Pogo');
    await page.getByText('Période et type').click();
    await page.getByLabel('Type de soin').selectOption('vet_appointment');
    await expect(page).toHaveURL(/animal=animal-e2e-1/);
    await page.reload();
    await expect(main).toContainText('Bilan annuel');
    await expect(main).not.toContainText('Traitement de Pogo');
    await expect(animal).toHaveValue('animal-e2e-1');
    await animal.selectOption('animal-e2e-2');
    await expect(main).toContainText('Aucun soin ne correspond à ces filtres.');
    await page.getByRole('button', { name: 'Réinitialiser les filtres' }).first().click();
    await expect(main).toContainText('Traitement de Pogo');

    // Période : la roulette se règle au clavier et relance l'appel avec la nouvelle borne.
    const wheel = page.getByRole('spinbutton', { name: 'Durée' });
    if (!(await wheel.isVisible())) await page.getByText('Période et type').click();
    await expect(wheel).toHaveAttribute('aria-valuenow', '7');
    await wheel.press('Home');
    await expect(wheel).toHaveAttribute('aria-valuenow', '1');
    await wheel.press('ArrowUp');
    await expect(wheel).toHaveAttribute('aria-valuenow', '2');
    await expect.poll(() => api.callsTo('GET', '/users/me/agenda').at(-1)?.query.get('to')).toBe(mockDay(1));

    // Abonnement calendrier : aucun lien tant qu'il n'est pas créé.
    const subscription = page.getByRole('region', { name: 'Dans votre calendrier' });
    await expect(subscription.getByText('Aucun lien')).toBeVisible();
    await expect(subscription.getByRole('button', { name: 'Créer mon lien et le copier' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('agenda au mois : vue dans l’adresse, clavier, jour choisi et ancienne adresse', async ({ page, api }) => {
    api.animals = twoAnimals;
    api.agenda = cares();
    await page.goto('/agenda/calendrier');
    await expect(page).toHaveURL(/\/agenda\?vue=mois/);
    const view = page.getByRole('group', { name: 'Affichage' });
    await expect(view.getByRole('button', { name: 'Mois' })).toHaveAttribute('aria-pressed', 'true');

    // Une seule case dans l'ordre de tabulation ; les flèches changent de jour, d'un mois à l'autre au besoin.
    const grid = page.getByRole('grid');
    const current = grid.locator('button[tabindex="0"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAccessibleName(/aujourd’hui/);
    await current.focus();
    await page.keyboard.press('ArrowRight');
    await expect(grid.locator('button[tabindex="0"]')).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`jour=${mockDay(1)}`));
    await expect(page.getByRole('main')).toContainText('Nourrissage');
    expect((await runAxe(page)).filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await view.getByRole('button', { name: 'Liste' }).click();
    await expect(page).not.toHaveURL(/vue=mois/);
  });

  test('rappels : une seule page, l’ancienne adresse y mène, un essai se lance', async ({ page, api }) => {
    await page.goto('/parametres/notifications/avance');
    await expect(page).toHaveURL(/\/parametres\/notifications$/);
    const delivery = page.getByRole('region', { name: 'Où arrivent vos rappels' });
    await expect(delivery).toBeVisible();
    await expect(delivery.getByRole('button', { name: 'Envoyer un essai' })).toBeEnabled();

    await page.getByRole('region', { name: 'Comment vous prévenir' }).getByRole('radio', { name: 'Par e-mail', exact: true }).check();
    await expect.poll(() => api.callsTo('PATCH', '/users/me/notification-preferences').at(-1)?.body).toEqual({ deliveryChannel: 'email' });
  });

  test('hors du français : aucune page des soins ne redemande sans fin', async ({ page, api }) => {
    api.animals = twoAnimals;
    api.agenda = cares();
    let requests = 0;
    page.on('request', () => (requests += 1));
    for (const path of ['/en/mes-animaux', '/en/agenda', '/de/agenda/calendrier', '/en/parametres/notifications/avance', '/en/parametres/grade/rapports']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      requests = 0;
      await page.waitForTimeout(1000);
      expect(requests, path).toBeLessThan(5);
    }
  });

  test('grade : les rapports ont rejoint la page', async ({ page }) => {
    await page.goto('/parametres/grade/rapports');
    await expect(page).toHaveURL(/\/parametres\/grade$/);
    await expect(page.getByRole('progressbar', { name: 'Progression vers le prochain grade' })).toBeVisible();
  });

  test('abonnement : deux formules honnêtes, aucun prix ni bouton d’achat sur le web', async ({ page, api }) => {
    await page.goto('/parametres/abonnement');
    await expect(page.getByRole('heading', { level: 1, name: 'Un carnet pour chacun de vos animaux' })).toBeVisible();

    const free = page.getByRole('article', { name: 'Gratuit' });
    const premium = page.getByRole('article', { name: /Premium/ });
    await expect(free.getByText('Votre formule', { exact: true })).toBeVisible();
    await expect(premium.getByText('Votre formule', { exact: true })).toHaveCount(0);
    await expect(premium.getByText('À venir', { exact: true })).toBeVisible();
    await expect(premium.getByText('Proposé avec l’application mobile, pas encore publiée.')).toBeVisible();
    // Le tarif vient des stores : aucun montant d'abonnement codé en dur, aucun achat sur le site.
    await expect(premium).not.toContainText(/\d+[,.]\d{2}\s?€|€\s?\d/);
    await expect(page.getByRole('button', { name: /s['’]abonner|acheter|payer|restaurer/i })).toHaveCount(0);
    // L'abonnement se prend dans l'app : sans fiche publiée, la page n'annonce aucun store et ne montre aucun marqueur.
    await expect(premium.getByText('Premium arrivera avec l’application mobile')).toBeVisible();
    await expect(premium.getByRole('list', { name: 'Télécharger l’application' })).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText(/À COMPLÉTER|App Store|Google Play/);

    // Comparatif : 1 animal en gratuit, illimité en Premium.
    const table = page.getByRole('table');
    await expect(table.getByRole('row', { name: /Animaux suivis/ })).toContainText('1');
    await expect(table.getByRole('row', { name: /Animaux suivis/ })).toContainText('Illimité');
    expect(api.callsTo('GET', '/users/me/subscription')).toHaveLength(1);
  });

  test('magasin : par pays et par rayon, un article ouvre la recherche ; sans programme actif, aucune mention d’affiliation', async ({ page }) => {
    await page.goto('/magasin?rayon=terrarium');
    await expect(page.getByRole('heading', { level: 1, name: 'Magasins' })).toBeVisible();
    await expect(page.getByLabel('Rayon', { exact: true })).toHaveValue('terrarium');
    await page.getByLabel('Pays').selectOption('BE');
    await page.getByLabel('Article à chercher').fill('thermostat terrarium');
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: /Chercher l’article Amazon/ })).toHaveAttribute('href', 'https://www.amazon.com.be/s?k=thermostat%20terrarium');
    await expect(main).not.toContainText(/affilié|Partenaire Amazon/);
    // Le pays choisi suit la personne sur les listes de matériel.
    await page.goto('/habitat?espece=leopard');
    await expect(page.getByRole('link', { name: 'Amazon : chercher « Thermostat » (nouvel onglet)' })).toHaveAttribute('href', /^https:\/\/www\.amazon\.com\.be\/s\?k=thermostat/);
  });
});
