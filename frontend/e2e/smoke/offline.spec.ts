import type { BrowserContext, Page } from '@playwright/test';
import { API_ORIGIN } from '../support/mock-api';
import { expect, fixture, signIn, test, type MockAgendaItem, type MockAnimal } from '../support/test';

/** Lecture sans réseau (docs/OFFLINE.md), avec le vrai service worker et la vraie base du navigateur. */
test.use({ serviceWorkers: 'allow' });

const today = () => new Date().toLocaleDateString('sv-SE');

async function goOffline(page: Page, context: BrowserContext) {
  // Une route simulée répondrait même sans réseau : l'API est coupée en plus du navigateur.
  await page.route(`${API_ORIGIN}/**`, (route) => route.abort('internetdisconnected'));
  await context.setOffline(true);
}

/** Attend que le service worker ait gardé les pages citées. */
const pagesKept = (page: Page, paths: string[]) =>
  expect
    .poll(
      () =>
        page.evaluate(async (wanted) => {
          for (const name of await caches.keys()) {
            if (!name.startsWith('captivia-pages-')) continue;
            const held = (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
            return wanted.filter((path) => !held.includes(path));
          }
          return wanted;
        }, paths),
      { timeout: 40_000 },
    )
    .toEqual([]);

/** Attend que l'agenda soit écrit sur l'appareil : la page peut être fermée. */
const agendaKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const request = indexedDB.open('captivia-offline');
            request.onsuccess = () => {
              const db = request.result;
              const all = db.transaction('reads').objectStore('reads').getAll();
              all.onsuccess = () => {
                db.close();
                resolve(all.result.some((entry: { pathname: string; body: string }) => entry.pathname === '/users/me/agenda' && entry.body.includes('Brumisation')));
              };
            };
          }),
      ),
    )
    .toBe(true);

test.describe('Hors ligne', () => {
  // Le service worker garde les pages en arrière-plan : laisser du temps à une machine chargée.
  test.slow();

  test.beforeEach(async ({ page, api }) => {
    await signIn(page);
    api.animals = [{ ...fixture<MockAnimal>('animal'), speciesName: 'Boa constrictor' }];
    api.agenda = [
      { animalId: 'animal-e2e-1', animalName: 'Kaa', detail: null, sourceId: 's', id: 'a1', date: new Date().toISOString(), day: today(), allDay: false, type: 'routine', title: 'Brumisation', status: 'pending' },
    ] satisfies MockAgendaItem[];
    api.collections.routines = [
      { id: 'r1', animalId: 'animal-e2e-1', name: 'Brumisation', type: 'autre', frequency: 'daily', schedule: { time: '08:00', recurrence: 'daily' }, active: true },
    ];
  });

  test('les écrans ouverts se relisent, datés ; une écriture est refusée clairement', async ({ page, context }) => {
    await page.goto('/mes-animaux/animal-e2e-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    await pagesKept(page, ['/mes-animaux', '/agenda', '/especes', '/hors-ligne', '/mes-animaux/animal-e2e-1']);
    await page.goto('/mes-animaux');
    await expect(page.getByText('Brumisation').first()).toBeVisible();
    await agendaKept(page);

    await goOffline(page, context);
    await page.reload();
    await expect(page.getByText('Brumisation').first()).toBeVisible();
    await expect(page.locator('[data-connection]')).toContainText(/Hors ligne, données du \d/);

    await page.goto('/mes-animaux/animal-e2e-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Kaa' })).toBeVisible();
    await expect(page.locator('[data-connection]')).toContainText('Hors ligne, données du');

    // Le formulaire reste ouvert, saisie comprise ; rien ne part, ni maintenant ni plus tard.
    await page.getByRole('button', { name: 'Ajouter une routine' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajouter une routine' });
    await dialog.locator('#routine-name').fill('Promenade de Kaa');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Hors ligne : rien n’a été enregistré.' }).first()).toBeVisible();
    await expect(dialog.locator('#routine-name')).toHaveValue('Promenade de Kaa');
  });

  test('une page jamais ouverte mène à une page utile, puis à la page demandée au retour du réseau', async ({ page, context }) => {
    await page.goto('/mes-animaux');
    await pagesKept(page, ['/hors-ligne', '/agenda']);
    await goOffline(page, context);
    await page.goto('/parametres/compte');
    await expect(page.getByRole('heading', { level: 1, name: 'Page non disponible hors ligne' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Agenda' })).toBeVisible();
    await page.unroute(`${API_ORIGIN}/**`);
    await context.setOffline(false);
    await expect(page).toHaveURL(/\/parametres\/compte$/);
  });

  test('la déconnexion efface les données et les pages de l’appareil', async ({ page, isMobile }) => {
    await page.goto('/mes-animaux');
    await pagesKept(page, ['/mes-animaux']);
    const held = () =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('captivia-offline');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const reads = await new Promise<number>((resolve) => {
          const count = db.transaction('reads').objectStore('reads').count();
          count.onsuccess = () => resolve(count.result);
        });
        db.close();
        const pages: string[] = [];
        for (const name of (await caches.keys()).filter((key) => key.startsWith('captivia-pages-'))) {
          for (const request of await (await caches.open(name)).keys()) pages.push(new URL(request.url).pathname);
        }
        return { reads, animals: pages.filter((path) => path.startsWith('/mes-animaux/')) };
      });
    expect((await held()).reads).toBeGreaterThan(0);
    await page.goto('/parametres');
    await page.getByRole(isMobile ? 'main' : 'complementary').getByRole('button', { name: 'Déconnexion' }).first().click();
    await expect.poll(async () => (await held()).reads).toBe(0);
    expect((await held()).animals).toEqual([]);
  });
});
