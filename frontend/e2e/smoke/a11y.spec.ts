import { expect, runAxe, signIn, signInAsGuest, test, fixture, type MockAnimal } from '../support/test';
import { sampleExpenses, sampleReadings } from '../support/tracking-data';

/** Parcours publics : accessibles sans session. */
const PUBLIC_PAGES = [
  '/',
  '/en',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password?token=e2e',
  '/verifier-email',
  '/confirmer-adresse',
  '/species/2435099',
  '/especes',
  '/habitat',
  '/dangers',
  '/veterinaires?q=Andenne',
  '/garde',
  '/dangers?q=lily&groupe=cat',
  '/guides',
  '/guides?category=reptiles',
  '/guides?category=marine',
  '/jeu',
  '/jeu/habitat',
  '/jeu/habitat?partie=jour',
  '/jeu/dangers',
  '/jeu/qui-suis-je',
  '/jeu/qui-suis-je?partie=jour',
  '/mentions-legales',
  '/confidentialite',
  '/cgu',
  '/sources-et-licences',
  '/sources-et-licences/photos-du-quiz',
  '/transparency',
  '/accessibilite',
  '/suppression-compte',
  '/page-introuvable-axe',
  '/animal-public/kaa-e2e',
];

/** Parcours authentifiés. */
const PRIVATE_PAGES = [
  '/mes-animaux',
  '/mes-animaux/liste',
  '/mes-animaux/garde',
  '/mes-animaux/animal-e2e-1',
  '/agenda',
  '/agenda?vue=mois',
  '/parametres',
  '/parametres/compte',
  '/parametres/notifications',
  '/parametres/grade',
  '/parametres/abonnement',
  '/magasin',
  '/mes-animaux/animal-e2e-1/carnet',
  '/mes-animaux/animal-e2e-1/releves',
  '/depenses',
];

/** Parcours invité (essai sans compte) : premier animal, puis sauvegarde des données. */
const GUEST_PAGES = ['/mes-animaux', '/sauvegarder'];

/** Rendu stable : le contenu principal de chaque page est présent avant l'analyse. */
async function waitForContent(page: import('@playwright/test').Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** Échec sur toute violation « serious » ou « critical » ; les mineures restent annotées dans le rapport. */
async function expectNoSeriousViolations(page: import('@playwright/test').Page, label: string) {
  const violations = await runAxe(page);
  const blocking = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  const others = violations.filter((v) => v.impact !== 'critical' && v.impact !== 'serious');
  if (others.length > 0) {
    test.info().annotations.push({
      type: 'axe',
      description: `${label} : ${others.map((v) => `${v.id} (${v.impact})`).join(', ')}`,
    });
  }
  expect(blocking, `${label} : violations axe sérieuses ou critiques`).toEqual([]);
}

test.describe('Accessibilité (axe-core)', () => {
  test('le contrôle attrape toujours une cible trop petite, où qu’elle soit dans la page', async ({ page }) => {
    await page.goto('/especes');
    await waitForContent(page);
    // React refuse un contenu ajouté avant sa prise en main de la page : il pose alors sa clé sur <main>.
    await page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__reactFiber')));
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.id = 'cibles-trop-petites';
      box.innerHTML = '<button style="width:12px;height:12px;padding:0">a</button><button style="width:12px;height:12px;padding:0">b</button>';
      document.querySelector('main')!.append(box);
    });
    const small = (await runAxe(page)).find((v) => v.id === 'target-size');
    expect(small?.nodes.length).toBe(2);
  });

  for (const path of PUBLIC_PAGES) {
    test(`${path} : aucune violation sérieuse`, async ({ page }) => {
      await page.goto(path);
      await waitForContent(page);
      await expectNoSeriousViolations(page, path);
    });
  }

  test.describe('connecté', () => {
    test.beforeEach(async ({ page, api }) => {
      await signIn(page);
      api.animals = [fixture<MockAnimal>('animal')];
      api.readings = sampleReadings();
      api.expenses = sampleExpenses();
    });

    for (const path of PRIVATE_PAGES) {
      test(`${path} : aucune violation sérieuse`, async ({ page }) => {
        await page.goto(path);
        await waitForContent(page);
        await expectNoSeriousViolations(page, path);
      });
    }
  });

  test.describe('invité', () => {
    test.beforeEach(async ({ page, api }) => {
      await signInAsGuest(page);
      api.animals = [];
    });

    for (const path of GUEST_PAGES) {
      test(`${path} (invité) : aucune violation sérieuse`, async ({ page }) => {
        await page.goto(path);
        await waitForContent(page);
        await expectNoSeriousViolations(page, `${path} (invité)`);
      });
    }
  });

  // Contrastes en sombre : les jetons sont redéfinis sous prefers-color-scheme, on vérifie l'encre.
  test.describe('sombre', () => {
    test.use({ colorScheme: 'dark' });

    test('la page ne s’affiche jamais en clair avant de passer en sombre', async ({ page }) => {
      await page.addInitScript(() => {
        const seen: (string | undefined)[] = [];
        (window as unknown as { themesSeen: typeof seen }).themesSeen = seen;
        const look = () => {
          if (document.querySelector('h1')) seen.push(document.documentElement.dataset.theme);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      for (const path of ['/', '/especes', '/confidentialite']) {
        await page.goto(path);
        await waitForContent(page);
        const seen = await page.evaluate(() => (window as unknown as { themesSeen: string[] }).themesSeen);
        expect(seen.length, path).toBeGreaterThan(0);
        expect([...new Set(seen)], path).toEqual(['dark']);
      }
    });

    for (const path of PUBLIC_PAGES) {
      test(`${path} (sombre) : aucune violation sérieuse`, async ({ page }) => {
        await page.goto(path);
        await waitForContent(page);
        await expectNoSeriousViolations(page, `${path} (sombre)`);
      });
    }

    for (const path of PRIVATE_PAGES) {
      test(`${path} (sombre, connecté) : aucune violation sérieuse`, async ({ page, api }) => {
        await signIn(page);
        api.animals = [fixture<MockAnimal>('animal')];
        api.readings = sampleReadings();
        api.expenses = sampleExpenses();
        await page.goto(path);
        await waitForContent(page);
        await expectNoSeriousViolations(page, `${path} (sombre)`);
      });
    }
  });

  test.describe('thème naturel forcé', () => {
    test.use({ colorScheme: 'dark' });

    for (const path of ['/', '/especes', '/parametres', '/mes-animaux', '/agenda']) {
      test(`${path} (naturel choisi) : aucune violation sérieuse`, async ({ page, api }) => {
        await page.addInitScript(() => localStorage.setItem('captivia.theme', 'natural'));
        if (['/parametres', '/mes-animaux', '/agenda'].includes(path)) {
          await signIn(page);
          api.animals = [fixture<MockAnimal>('animal')];
        }
        await page.goto(path);
        await waitForContent(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'natural');
        await expectNoSeriousViolations(page, `${path} (naturel choisi)`);
      });
    }
  });

  test.describe('thème sombre forcé', () => {
    test.use({ colorScheme: 'light' });

    for (const path of ['/', '/parametres']) {
      test(`${path} (sombre choisi) : aucune violation sérieuse`, async ({ page, api }) => {
        await page.addInitScript(() => localStorage.setItem('captivia.theme', 'dark'));
        if (path === '/parametres') {
          await signIn(page);
          api.animals = [fixture<MockAnimal>('animal')];
        }
        await page.goto(path);
        await waitForContent(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await expectNoSeriousViolations(page, `${path} (sombre choisi)`);
      });
    }
  });
});
