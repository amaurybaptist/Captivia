import { mockCare, mockDay } from '../support/mock-api';
import { expect, fixture, signIn, test, type MockAnimal } from '../support/test';

/** Ajout d'un animal par le parcours en étapes : espèce, puis nom et naissance. */
async function addKaa(page: import('@playwright/test').Page) {
  await page.locator('#animal-species').fill('boa');
  await page.getByRole('option', { name: /Boa constrictor/ }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('heading', { name: "Comment s'appelle-t-il ?" })).toBeVisible();
  await page.locator('#animal-name').fill('Kaa');
  await page.getByText('Mâle', { exact: true }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
}

test.describe('Mes animaux', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('aujourd’hui sans animal : le parcours du premier animal', async ({ page }) => {
    await page.goto('/mes-animaux');

    await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Son carnet, prêt en trois étapes' })).toBeVisible();
    const steps = page.getByRole('list', { name: 'Ajouter votre animal' });
    await expect(steps.getByRole('listitem')).toHaveCount(3);
    await expect(steps.locator('[aria-current="step"]')).toContainText('Espèce');
    await expect(page.getByText('Étape 1 sur 3')).toBeVisible();
  });

  test('aujourd’hui : soins à cocher d’un geste, oubliés, suite et repères de santé', async ({ page, api }) => {
    api.animals = [{ ...fixture<MockAnimal>('animal'), speciesName: 'Boa constrictor' }];
    api.overview = [
      {
        id: 'animal-e2e-1',
        name: 'Kaa',
        measurements: [{ id: 'w1', weightKg: 2.34, measuredAt: `${mockDay(-41)}T10:00:00.000Z` }],
        medications: [],
        vaccinations: [{ id: 'v1', name: 'Rage', date: `${mockDay(-368)}T00:00:00.000Z`, nextDueDate: `${mockDay(-3)}T00:00:00.000Z` }],
        nextAppointment: null,
      },
    ];
    api.agenda = [
      mockCare(0, '00:01', { title: 'Brumisation', late: true }),
      mockCare(0, '23:59', { title: 'Nourrissage' }),
      mockCare(3, '14:00', { title: 'Dr Martin', type: 'vet_appointment' }),
    ];
    api.missed = [mockCare(-1, '19:00', { title: 'Nettoyage du bac', late: true })];
    await page.goto('/mes-animaux');

    await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible();
    const day = page.getByRole('region', { name: 'Les soins du jour' });
    const feeding = day.getByRole('checkbox', { name: /Nourrissage/ });
    // Visible sans défiler, sur téléphone comme sur ordinateur ; case assez grande pour le pouce.
    await expect(feeding).toBeInViewport();
    await expect(day.getByRole('listitem').filter({ hasText: 'Brumisation' })).toContainText('En retard');
    const target = await day.locator('label').filter({ hasText: 'Nourrissage' }).boundingBox();
    expect(Math.min(target!.width, target!.height)).toBeGreaterThanOrEqual(44);

    await feeding.check();
    await expect(day.getByLabel('1 sur 2 notés')).toBeVisible();
    await expect.poll(() => api.callsTo('PUT', '/users/me/agenda/occurrences').length).toBe(1);
    expect(api.callsTo('PUT', '/users/me/agenda/occurrences')[0].body).toMatchObject({ type: 'routine', sourceId: 'Nourrissage', status: 'done' });

    // Annulation immédiate, depuis la confirmation.
    await page.getByRole('region', { name: 'Confirmations' }).getByRole('button', { name: 'Annuler' }).click();
    await expect(feeding).not.toBeChecked();

    // Journée terminée : elle se voit.
    await feeding.check();
    await day.getByRole('checkbox', { name: /Brumisation/ }).check();
    await expect(day.getByText('Tout est fait pour aujourd’hui.')).toBeVisible();

    // Oubliés : à part, faits ou passés.
    const missed = page.getByRole('region', { name: 'Oubliés ?' });
    await expect(missed).toContainText('Nettoyage du bac');
    await missed.getByRole('button', { name: 'Passé : Nettoyage du bac' }).click();
    await expect(missed).toBeHidden();

    // Ce qui arrive et ce qu'il faut surveiller, avec le geste à côté.
    await expect(page.getByRole('region', { name: 'Ce qui arrive' })).toContainText('Dr Martin');
    const watch = page.getByRole('region', { name: 'À surveiller' });
    await expect(watch).toContainText('Rappel du vaccin Rage de Kaa');
    await expect(watch.getByRole('button', { name: 'Noter une pesée' })).toBeVisible();

    // Carte de l'animal, et 2e animal verrouillé vers Premium sur un compte gratuit.
    await expect(page.getByRole('region', { name: 'Vos animaux' }).getByRole('link', { name: 'Kaa', exact: true })).toHaveAttribute('href', /\/mes-animaux\/animal-e2e-1$/);
    await expect(page.getByRole('link', { name: 'Voir Premium' })).toHaveAttribute('href', /\/parametres\/abonnement$/);
    await expect(page.getByRole('button', { name: 'Ajouter un animal' })).toHaveCount(0);
  });

  test('aujourd’hui : prévient quand aucun rappel ne peut arriver', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    api.unreachable = true;
    await page.goto('/mes-animaux');
    await expect(page.getByText('Vos rappels ne vous parviennent pas encore')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Renvoyer le lien' })).toBeVisible();
  });

  test('liste : animal existant, limite gratuite et lien vers le détail', async ({ page, api }) => {
    api.animals = [{ ...fixture<MockAnimal>('animal'), speciesName: 'Boa constrictor' }];
    await page.goto('/mes-animaux/liste');

    await expect(page.getByRole('heading', { level: 1, name: 'Mes animaux' })).toBeVisible();
    // Carte en <article> : lien étiré sur le nom, lien « carnet » frère (pas de lien imbriqué).
    const card = page.locator('article').filter({ has: page.getByRole('link', { name: 'Kaa' }) });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Boa constrictor');
    await expect(card.getByRole('link', { name: 'Carnet de santé' })).toHaveAttribute(
      'href',
      /\/mes-animaux\/animal-e2e-1\/carnet$/,
    );
    await expect(card.locator('a a, a button')).toHaveCount(0);
    // Compte gratuit : un seul animal ; l'ajout est remplacé par l'emplacement verrouillé (Premium).
    await expect(page.getByRole('button', { name: /Ajouter un animal/ })).toHaveCount(0);
    await expect(page.getByText('Ajouter un deuxième animal')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voir Premium' })).toHaveAttribute('href', /\/parametres\/abonnement$/);

    await card.getByRole('heading', { name: 'Kaa' }).click();
    await expect(page).toHaveURL(/\/mes-animaux\/animal-e2e-1$/);
  });

  test('ajout d’un animal : étapes, premier soin conseillé, puis la journée', async ({ page, api }) => {
    api.collections['routine-templates'] = [{ id: 't1', type: 'nourrissage', name: 'Repas', frequency: 'weekly', schedule: { time: '18:00', days: [1, 4] } }];
    await page.goto('/mes-animaux');
    await expect(page.getByRole('heading', { level: 2, name: 'Son carnet, prêt en trois étapes' })).toBeVisible();

    await addKaa(page);

    // Troisième étape : les soins conseillés pour l'espèce, cochés d'avance.
    await expect(page.getByRole('checkbox', { name: /Repas/ })).toBeChecked();
    await page.getByRole('button', { name: /^Ajouter/ }).click();
    await expect.poll(() => api.callsTo('POST', '/users/me/animals/animal-e2e-1/routines').length).toBe(1);
    expect(api.callsTo('POST', '/users/me/animals/animal-e2e-1/routines')[0].body).toMatchObject({ type: 'nourrissage', frequency: 'weekly', active: true });

    await expect(page.getByRole('link', { name: /Kaa/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Son carnet, prêt en trois étapes' })).toBeHidden();

    const [call] = api.callsTo('POST', '/users/me/animals');
    expect(call.body).toMatchObject({ name: 'Kaa', speciesId: 2435099, sex: 'male' });
    expect(call.headers['authorization']).toMatch(/^Bearer /);
  });

  test('ajout sans espèce choisie : impossible de continuer, aucun envoi', async ({ page, api }) => {
    await page.goto('/mes-animaux');

    // Texte saisi mais aucune espèce sélectionnée dans la liste de suggestions.
    await page.locator('#animal-species').fill('boa');
    await expect(page.getByRole('option', { name: /Boa constrictor/ })).toBeVisible();

    await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled();
    await expect(page.locator('#animal-name')).toHaveCount(0);
    expect(api.callsTo('POST', '/users/me/animals')).toHaveLength(0);
  });

  test('détail d’un animal : fiche chargée avec les données de l’espèce', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/mes-animaux/animal-e2e-1');

    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    expect(api.callsTo('GET', '/users/me/animals/animal-e2e-1')).not.toHaveLength(0);
    expect(api.callsTo('GET', '/species/2435099')).not.toHaveLength(0);
    // Bandeau de synthèse sous l'en-tête, visible sans défiler.
    const summary = page.getByRole('region', { name: 'En bref' });
    await expect(summary).toBeInViewport();
    await expect(summary).toContainText('Prochain rendez-vous');
  });

  test('détail : ajout d’une pesée depuis le menu « Ajouter » (barre sur mobile, en-tête sinon)', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/mes-animaux/animal-e2e-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();

    const bar = page.getByRole('group', { name: 'Actions pour Kaa' });
    const mobile = (page.viewportSize()?.width ?? 1280) < 1024;
    if (mobile) await expect(bar).toBeInViewport();
    else await expect(bar).toBeHidden();
    // Un seul des deux boutons (barre ou en-tête) est exposé à la fois.
    await page.getByRole('button', { name: 'Ajouter au carnet de Kaa' }).click();
    await page.getByRole('menuitem', { name: 'Une pesée' }).click();
    await expect(page.getByRole('dialog', { name: 'Ajouter une mesure' })).toBeVisible();
    await expect(page.getByLabel('Poids', { exact: true })).toBeFocused();
  });

  test('détail : ajout d’une entrée au carnet de santé', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/mes-animaux/animal-e2e-1');
    await page.getByRole('button', { name: 'Suivi médical', exact: true }).click();
    await page.getByRole('region', { name: 'Antécédents' }).getByRole('button', { name: 'Ajouter une entrée' }).first().click();

    const dialog = page.getByRole('dialog', { name: 'Ajouter une entrée' });
    await dialog.getByRole('radio', { name: 'Opération / Intervention chirurgicale' }).check();
    await dialog.getByLabel("Titre de l'entrée").fill('Retrait d’un abcès');
    await dialog.getByLabel('Date', { exact: false }).first().fill('2026-03-05');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Antécédents' })).toContainText('Retrait d’un abcès');
    expect(api.callsTo('POST', '/users/me/animals/animal-e2e-1/health-records').at(0)?.body).toMatchObject({
      type: 'surgery',
      title: 'Retrait d’un abcès',
      date: '2026-03-05',
    });
  });

  test('détail d’un animal inexistant : message « introuvable »', async ({ page }) => {
    await page.goto('/mes-animaux/inconnu');

    // Une fiche absente n'est pas une panne : rien à réessayer, on revient à la liste.
    await expect(page.getByText('Animal introuvable')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Réessayer' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Retour à mes animaux' })).toBeVisible();
  });
});
