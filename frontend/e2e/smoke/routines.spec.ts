import { expect, fixture, signIn, test, type MockAnimal } from '../support/test';

test.describe('Routines', () => {
  test('ajouter une promenade et la retrouver dans l’agenda', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    api.collections.routines = [
      {
        id: 'routine-e2e-initial',
        animalId: 'animal-e2e-1',
        name: 'Nourrissage',
        type: 'nourrissage',
        frequency: 'daily',
        schedule: { time: '08:00', recurrence: 'daily' },
        active: true,
      },
    ];
    await signIn(page);
    await page.goto('/mes-animaux/animal-e2e-1');

    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    await page.getByRole('button', { name: 'Ajouter une routine' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter une routine' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Type').selectOption('promenade');
    await dialog.getByLabel('Nom de la routine (facultatif)').fill('Promenade de Kaa');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();

    await expect
      .poll(() => api.callsTo('POST', '/users/me/animals/animal-e2e-1/routines').length)
      .toBe(1);
    const [createCall] = api.callsTo('POST', '/users/me/animals/animal-e2e-1/routines');
    expect(createCall.body).toMatchObject({ type: 'promenade', name: 'Promenade de Kaa' });
    await expect(dialog).toBeHidden();

    await page.goto('/agenda');
    await expect(page.getByRole('main')).toContainText('Promenade de Kaa');
  });

  test('ajouter un soin depuis l’agenda, sans ouvrir la fiche', async ({ page, api }) => {
    api.animals = [fixture<MockAnimal>('animal')];
    await signIn(page);
    await page.goto('/agenda');

    await page.getByRole('button', { name: 'Ajouter un soin' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un soin' });
    await dialog.getByLabel('Nom de la routine (facultatif)').fill('Bain tiède');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(dialog).toBeHidden();
    await expect.poll(() => api.callsTo('POST', '/users/me/animals/animal-e2e-1/routines').length).toBe(1);
    await expect(page.getByRole('main')).toContainText('Bain tiède');
  });
});
