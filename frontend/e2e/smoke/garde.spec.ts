import { expect, fixture, runAxe, signIn, test, type MockAnimal } from '../support/test';

const TOKEN = 'g'.repeat(43);
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + offset * 86_400_000));

const sharedView = () => ({
  label: 'Vacances', phase: 'active', today: day(0), timeZone: 'Europe/Paris', startsOn: day(0), endsOn: day(6), canCheck: true,
  instructions: 'Croquettes dans le placard.', contactName: 'Camille', contactPhone: '06 12 34 56 78', vetName: 'Clinique', vetPhone: '01 23 45 67 89',
  animals: [{ id: 'a1', name: 'Moka', speciesId: 2435099, species: null, allergies: 'Poulet', hasPhoto: false }],
  cares: [{ id: 'c1', type: 'routine', kind: null, animalId: 'a1', date: `${day(0)}T07:00:00.000Z`, day: day(0), title: 'Nourrissage', detail: null, status: 'pending', late: false, mine: false }],
  notes: [],
});

test.describe('Lien de garde', () => {
  test('la personne qui garde coche, laisse un mot ; le lien arrêté ne répond plus', async ({ page, api }) => {
    api.sharedView = sharedView();
    const urls: string[] = [];
    page.on('request', (request) => urls.push(request.url()));
    await page.goto(`/garde#${TOKEN}`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vous gardez Moka');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    const box = page.getByRole('checkbox', { name: /Nourrissage, Moka/ });
    await box.check();
    await expect(page.getByText('Nourrissage : coché.')).toBeAttached();
    await box.uncheck();
    await expect(box).not.toBeChecked();
    await page.getByLabel('Votre mot').fill('Tout va bien');
    await page.getByRole('button', { name: 'Envoyer le mot' }).click();
    await expect(page.getByText('Mot envoyé.')).toBeVisible();
    await expect(page.getByRole('link', { name: /Appeler Camille/ })).toHaveAttribute('href', 'tel:0612345678');
    expect((await runAxe(page)).filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))).toEqual([]);

    // Le jeton ne part que dans le corps des requêtes à l'API.
    expect(urls.filter((url) => url.split('#')[0].includes(TOKEN))).toEqual([]);

    api.sharedView = null;
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ce lien ne répond plus' })).toBeVisible();
  });

  test('chez le propriétaire : entrée depuis Aujourd’hui, encart et page des gardes', async ({ page, api }) => {
    await signIn(page);
    api.animals = [fixture<MockAnimal>('animal')];
    api.careShares = [{
      id: 's1', label: 'Vacances', phase: 'active', startsOn: day(0), endsOn: day(6), animals: [{ id: 'animal-e2e-1', name: 'Moka' }],
      instructions: null, contactName: null, contactPhone: null, vetName: null, vetPhone: null, canCheck: true, revokedAt: null,
      lastViewedAt: null, createdAt: new Date().toISOString(), checks: 0, notes: [{ id: 'n1', note: 'Tout va bien', animalId: null, createdAt: new Date().toISOString() }],
    }];
    await page.goto('/mes-animaux');
    await expect(page.getByText('En cours : Vacances')).toBeVisible();
    await page.getByRole('link', { name: 'Voir la garde' }).click();
    await expect(page).toHaveURL(/\/mes-animaux\/garde/);
    await expect(page.getByRole('article', { name: 'Vacances' }).getByText('Pas encore ouvert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Préparer une garde' })).toBeVisible();
  });
});
