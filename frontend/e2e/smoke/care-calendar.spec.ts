import { expect, runAxe, signIn, test } from '../support/test';

/** Calendrier des soins (`/agenda/calendrier`) ; la frise `/agenda` est dans tools.spec.ts. */
const TODAY = '2026-10-14';

test.describe('Calendrier des soins', () => {
  test.beforeEach(async ({ page, api }) => {
    await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00Z`));
    api.animals = [
      { id: 'animal-e2e-1', name: 'Kaa', speciesId: 2448340 },
      { id: 'animal-e2e-2', name: 'Pogo', speciesId: 2448407 },
    ];
    const event = (id: string, animalId: string, title: string, day: string, time: string) => ({
      id, sourceKey: id, animalId, kind: 'routine', type: 'nourrissage', title, startsAt: `${day}T${time}:00.000Z`, day, time, allDay: false,
    });
    Object.assign(api.care, {
      today: TODAY,
      animals: [{ id: 'animal-e2e-1', name: 'Kaa' }, { id: 'animal-e2e-2', name: 'Pogo' }],
      events: [event('s1', 'animal-e2e-1', 'Repas de Kaa', TODAY, '19:00'), event('s2', 'animal-e2e-2', 'Repas de Pogo', '2026-10-16', '08:00')],
    });
  });

  test('mois, jour, filtre par animal et clavier', async ({ page, api }) => {
    await signIn(page);
    await page.goto('/agenda/calendrier');
    await expect(page.getByRole('heading', { level: 2, name: /octobre 2026/i })).toBeVisible();
    const today = page.getByRole('button', { name: 'mercredi 14 octobre 2026, 1 soin' });
    await expect(today).toHaveAttribute('aria-current', 'date');
    await expect(page.getByRole('button', { name: /Repas de Kaa, Kaa, 19:00/ })).toBeVisible();

    // Clavier : deux jours plus loin, le soin de l'autre animal.
    await today.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: /jeudi 15 octobre 2026/ })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: /vendredi 16 octobre 2026/ })).toBeFocused();
    await expect(page.getByRole('button', { name: /Repas de Pogo, Pogo, 08:00/ })).toBeVisible();

    await page.getByRole('region', { name: 'Filtres de l’agenda' }).getByLabel('Animal').selectOption({ label: 'Kaa' });
    await expect.poll(() => api.callsTo('GET', '/users/me/care-agenda').at(-1)?.query.get('animalId')).toBe('animal-e2e-1');
    await expect(page.getByRole('button', { name: 'vendredi 16 octobre 2026, 0 soin' })).toBeVisible();

    await page.getByRole('button', { name: 'Mois suivant' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /novembre 2026/i })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const violations = await runAxe(page);
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('ajouter un soin : envoyé à l’API, puis visible au bon jour', async ({ page, api }) => {
    await signIn(page);
    await page.goto('/agenda/calendrier');
    await page.getByRole('button', { name: 'Ajouter un soin' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter un soin' });
    await dialog.getByLabel('Animal').selectOption({ label: 'Pogo' });
    await dialog.getByLabel('Nom du soin').fill('Bain tiède');
    await dialog.getByLabel('Date', { exact: true }).fill('2026-10-20');
    await dialog.getByLabel('Heure', { exact: true }).fill('18:30');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(dialog).toHaveCount(0);
    expect(api.callsTo('POST', '/users/me/animals/animal-e2e-2/routines').at(0)?.body).toMatchObject({
      name: 'Bain tiède',
      frequency: 'once',
      schedule: { date: '2026-10-20', time: '18:30' },
    });
    await expect(page.getByRole('button', { name: 'mardi 20 octobre 2026, 1 soin' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /Bain tiède, Pogo, 18:30/ })).toBeVisible();
  });

  test('sans session : une invitation à se connecter', async ({ page }) => {
    await page.goto('/agenda/calendrier');
    await expect(page.getByRole('main').getByRole('link', { name: 'Se connecter' })).toBeVisible();
  });
});
