import { expect, fixture, signIn, test, type MockAnimal } from '../support/test';
import { sampleExpenses, sampleReadings } from '../support/tracking-data';

/** Relevés d'habitat et dépenses : de la fiche de l'animal à la première saisie. */
test.describe('Suivi : relevés et dépenses', () => {
  test.beforeEach(async ({ page, api }) => {
    await signIn(page);
    api.animals = [fixture<MockAnimal>('animal')];
  });

  test('noter un relevé depuis la fiche, puis lire la courbe au clavier', async ({ page, api }) => {
    api.readings = sampleReadings();
    await page.goto('/mes-animaux/animal-e2e-1');
    await page.getByRole('region', { name: 'Paramètres de vie' }).getByRole('link', { name: 'Voir et ajouter' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Paramètres de vie' })).toBeVisible();

    await page.getByRole('textbox', { name: /^Humidité/ }).fill('58');
    await page.getByRole('button', { name: 'Enregistrer le relevé' }).click();
    await expect(page.getByText('Relevé enregistré.')).toBeVisible();
    expect(api.callsTo('POST', '/users/me/animals/animal-e2e-1/readings').at(-1)?.body).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), humidity: 58 });

    const chart = page.getByRole('slider', { name: /^Humidité/ });
    await chart.focus();
    await expect(chart).toHaveAttribute('aria-valuetext', /^58/);
    await page.keyboard.press('ArrowLeft');
    await expect(chart).toHaveAttribute('aria-valuetext', /^60/);
  });

  test('noter une dépense depuis la fiche : elle vise cet animal et compte dans le total', async ({ page, api }) => {
    api.expenses = sampleExpenses();
    await page.goto('/mes-animaux/animal-e2e-1');
    await page.getByRole('region', { name: 'Dépenses' }).getByRole('link').click();
    await expect(page).toHaveURL(/\/depenses\/?\?animal=animal-e2e-1$/);

    await page.getByLabel('Montant').fill('12,50');
    await page.getByText('Alimentation', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Ajouter la dépense' }).click();
    await expect(page.getByText(/^C’est noté/)).toBeVisible();
    expect(api.callsTo('POST', '/users/me/expenses').at(-1)?.body).toMatchObject({ amountCents: 1250, category: 'food', animalId: 'animal-e2e-1' });
  });
});
